// Проверки без реального магазина и сетевых вызовов. Денежные средства не списываются.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { connect } from '../backend/sqlite.mjs'
import { billing, billingReady } from '../engine/billing.mjs'
import { market, link, dealData } from '../engine/core.mjs'
import { normalize, overlap, tags } from '../engine/search.mjs'
import { available } from '../engine/transitions.mjs'
const checks = []
function test(label, actual, expected = true) {
  assert.deepEqual(actual, expected, checks.length + 1 + ' ' + label)
  checks.push(label)
}
async function rejects(label, fn, code) {
  await assert.rejects(
    async () => fn(),
    (err) => err.status === code,
  )
  checks.push(label)
}
const env = {
  PRO_ENABLED: '1',
  PRO_RECURRING: '1',
  BANK_MERCHANT: '123456',
  BANK_SERVICE: {
    fetch: async () => {
      throw Error('unexpected bank request')
    },
  },
  BANK_PAY_ORIGIN: 'https://pay.example.org',
  PRO_ORIGIN: 'https://shop.example.org',
}
const DB = connect(':memory:'),
  sql = DB.sql
const folder = new URL('../cloud/web/drizzle/', import.meta.url)
for (const m of JSON.parse(readFileSync(new URL('meta/_journal.json', folder))).entries)
  sql.exec(readFileSync(new URL(m.tag + '.sql', folder), 'utf8'))
for (let i = 1; i <= 16; i++)
  sql
    .prepare('INSERT INTO users(subject,name,role) VALUES(?,?,?)')
    .run('local-' + i, 'Имя ' + i, i === 2 ? 'user' : 'seller')
const day = 86400000
let now = Date.now(),
  failOnce = false
const payments = new Map(),
  requests = []
async function bank(path, body, key) {
  if (path) return structuredClone(payments.get(path.slice(1)))
  requests.push({ body, key })
  const id = 'id-' + key
  if (!payments.has(id))
    payments.set(id, {
      id,
      status: 'pending',
      paid: false,
      test: false,
      metadata: body.metadata,
      recipient: { account_id: env.BANK_MERCHANT },
      amount: body.amount,
      confirmation: { confirmation_url: 'https://pay.example.org/pay/' + key },
    })
  if (failOnce) {
    failOnce = false
    throw Object.assign(Error('offline'), { status: 502 })
  }
  return structuredClone(payments.get(id))
}
const service = billing(DB, env, bank, () => now)
const latest = () => [...payments.values()].at(-1)
const state = (uid) => service.status(uid)
const success = (p) =>
  Object.assign(p, { status: 'succeeded', paid: true, payment_method: { saved: true, id: 'opaque' } })
const hook = (p) => service.hook({ event: 'payment.succeeded', object: { id: p.id } })
const who = (id = 1) => ({ id, role: id === 2 ? 'user' : 'seller' })
const call = (id, op, b) =>
  market(DB, id ? who(id) : null, op, {}, b ? { nonce: crypto.randomUUID(), ...b } : null, false, env)
const row = (uid) => sql.prepare('SELECT * FROM subscriptions WHERE uid=?').get(uid)
const notifications = (uid) =>
  sql.prepare('SELECT count(*) n FROM notifications WHERE recipient=?').get(uid).n
// 1–10
test('Без параметров приём отключён', billingReady({}), false)
test('Нужен явный флаг включения', billingReady({ ...env, PRO_ENABLED: '0' }), false)
test('Без банковского подключения оплата закрыта', billingReady({ ...env, BANK_SERVICE: null }), false)
test('Неверный номер магазина отклонён', billingReady({ ...env, BANK_MERCHANT: 'invalid' }), false)
test(
  'Небезопасный адрес возврата отклонён',
  billingReady({ ...env, PRO_ORIGIN: 'http://localhost' }),
  false,
)
test(
  'Адрес с подменой хоста отклонён',
  billingReady({ ...env, PRO_ORIGIN: 'https://a.org@b.org' }),
  false,
)
test('Заполненная конфигурация доступна', billingReady(env))
await rejects('Гость не может оплатить', () => call(null, 'billing', {}), 401)
await rejects('Исполнитель не видит счета заказчика', () => call(2, 'billing'), 403)
await rejects('Нельзя активировать Pro старой кнопкой', () => call(1, 'pro', { action: 'on' }), 403)
// 11–20
await rejects(
  'Без согласия нет заказа',
  () => call(1, 'billing', { action: 'checkout', price: 490 }),
  422,
)
await rejects(
  'Сумму нельзя подменить из браузера',
  () => call(1, 'billing', { action: 'checkout', price: 1, agree: true }),
  422,
)
await rejects('Нет магазина — нет оплаты', () => billing(DB, {}, bank).begin(1, false), 503)
await rejects(
  'Нет допуска к повторным списаниям',
  () => billing(DB, { ...env, PRO_RECURRING: '0' }, bank).begin(1, true),
  422,
)
await rejects('Строковое согласие недопустимо', () => service.begin(1, 'yes'), 422)
test('До подтверждения вызовов банка нет', requests.length, 0)
test('Профиль без покупок неактивен', (await state(1)).active, false)
test('Базовый период — тридцать дней', (await state(1)).days, 30)
test('Тариф в профиле — 490 рублей', (await state(1)).price, 490)
test(
  'Слушатель платежей не хранит данные карты',
  JSON.stringify(await state(1)).includes('method'),
  false,
)
// 21–30
const url = await service.begin(1, false),
  p1 = latest()
test('Счёт ведёт на разрешённый адрес банка', url.url.startsWith('https://pay.example.org/'))
test('Оплата в рублях', requests[0].body.amount.currency, 'RUB')
test('Точная сумма в запросе', requests[0].body.amount.value, '490.00')
test('Одностадийное списание', requests[0].body.capture)
test('Для разовой оплаты нет сохранения способа', requests[0].body.save_payment_method === undefined)
test(
  'Возврат всегда ведёт в заданный профиль',
  requests[0].body.confirmation.return_url,
  env.PRO_ORIGIN + '/profile.html?payment=return#pro',
)
test('Номер заказа привязан к ключу повтора', p1.metadata.order, requests[0].key)
test('В ожидании нет Pro', (await state(1)).active, false)
test('Ожидание показано в кабинете', (await state(1)).pending)
test('Второй клик возвращает прежнюю ссылку', await service.begin(1, false), url)
// 31–40
test('Повтор клика не создаёт ещё одно списание', requests.length, 1)
await rejects('Согласие нельзя заменить в открытом счёте', () => service.begin(1, true), 409)
await hook(p1)
test('Уведомление без подтверждения банка не даёт доступ', (await state(1)).active, false)
await service.hook({ event: 'payment.succeeded', object: { id: 'unknown' } })
test('Неизвестный платёж игнорируется', notifications(1), 0)
success(p1)
for (const [title, field, value] of [
  ['Чужой номер заказа', 'metadata', { order: 'unknown' }],
  ['Другой магазин', 'recipient', { account_id: '789' }],
  ['Тестовая транзакция', 'test', true],
  ['Сумма меньше тарифа', 'amount', { currency: 'RUB', value: '1.00' }],
  ['Неверная валюта', 'amount', { currency: 'USD', value: '490.00' }],
  ['Нет подтверждения paid', 'paid', false],
]) {
  const saved = p1[field]
  p1[field] = value
  await rejects(title, () => hook(p1), 409)
  p1[field] = saved
}
// 41–50
test('Все невалидные ответы оставили доступ закрытым', (await state(1)).active, false)
await Promise.all([hook(p1), hook(p1)])
test('Подтверждённый разовый платёж открывает Pro', (await state(1)).active)
test('Срок отсчитывается от подтверждения', row(1).until_ms, now + 30 * day)
test('Токен разовой оплаты не сохраняется', row(1).method, null)
test('При гонке приходит одно уведомление', notifications(1), 1)
await hook(p1)
test('Повтор успеха не удваивает период', row(1).until_ms, now + 30 * day)
await rejects('Нельзя купить дубль в активном периоде', () => service.begin(1, false), 409)
test('История содержит один счёт', (await state(1)).history.length, 1)
test('После успеха ожидание снимается', (await state(1)).pending, false)
test('Соседний пользователь остаётся без доступа', (await state(3)).active, false)
// 51–60
await service.begin(3, true)
const p3 = success(latest())
test('Для автопродления запрошено сохранение метода', requests.at(-1).body.save_payment_method)
await service.sync(3)
test('Проверка при возврате открывает Pro без webhook', (await state(3)).active)
test('Сохранён токен провайдера', row(3).method, 'opaque')
test('Согласие имеет дату', row(3).consent_ms, now)
test('Данные способа оплаты скрыты от клиента', JSON.stringify(await state(3)).includes('opaque'), false)
now += 29 * day
await service.tick()
test('До срока списаний нет', payments.size, 2)
now += day
test('Разовая подписка заканчивается в срок', (await state(1)).active, false)
await Promise.all([service.tick(), service.tick()])
test('Два фоновых запуска создают один новый платёж', payments.size, 3)
test('Продление использует сохранённый метод', requests.at(-1).body.payment_method_id, 'opaque')
test('Повторный платёж не требует перехода покупателя', requests.at(-1).body.confirmation === undefined)
// 61–70
const renewal = success(latest())
now += 61000
await service.tick()
test('Планировщик подтверждает пропущенный webhook', (await state(3)).active)
test('У продления новый оплаченный период', row(3).until_ms, now + 30 * day)
test('Оплата помечена как повторная', (await state(3)).history[0].renewal, 1)
await service.stop(3)
test('Отмена отключает автопродление', (await state(3)).automatic, false)
test('Отключение не обрывает оплаченный срок', (await state(3)).active)
now += 30 * day
await service.tick()
test('После отключения новых списаний нет', payments.size, 3)
await service.begin(4, true)
const p4 = success(latest())
p4.payment_method.saved = false
await hook(p4)
test('Если банк не сохранил метод, автопродление выключено', (await state(4)).automatic, false)
test('Если метод не сохранён, оплаченный доступ сохраняется', (await state(4)).active)
await service.begin(5, true)
const p5 = latest()
p5.status = 'canceled'
await service.hook({ event: 'payment.canceled', object: { id: p5.id } })
test('Отменённая транзакция не активирует доступ', (await state(5)).active, false)
test('Отмена снимает открытый счёт', (await state(5)).pending, false)
// 71–80
await service.begin(6, true)
const p6 = success(latest())
await hook(p6)
const refund = () => service.hook({ event: 'refund.succeeded', object: { payment_id: p6.id } })
p6.refunded_amount = { value: '50.00', currency: 'RUB' }
await refund()
test('Частичный возврат фиксируется в копейках', (await state(6)).history[0].refunded, 5000)
test('Частичный возврат не закрывает весь срок', (await state(6)).active)
p6.refunded_amount.value = '490.00'
await refund()
test('Полный возврат прекращает доступ', (await state(6)).active, false)
test('Возврат прекращает автопродление', (await state(6)).automatic, false)
const count = notifications(6)
await refund()
test('Повтор возврата не дублирует уведомление', notifications(6), count)
failOnce = true
await rejects('Обрыв при создании не подтверждает оплату', () => service.begin(7, false), 502)
const key = requests.at(-1).key
await service.begin(7, false)
test('После тайм-аута используется тот же ключ', requests.at(-1).key, key)
test('Потерянный ответ не создаёт второй счёт', (await state(7)).history.length, 1)
const p7 = latest()
p7.confirmation.confirmation_url = 'https://pay.example.org.unknown.org/pay'
await rejects('Похожий посторонний домен запрещён', () => service.begin(7, false), 409)
p7.confirmation.confirmation_url = 'http://pay.example.org/pay'
await rejects('Незашифрованный переход запрещён', () => service.begin(7, false), 409)
// 81–90
test('Лишние пробелы в поиске', normalize('  графика   сайта '), 'графика сайта')
test('Ё и Е совпадают', normalize('Ёлка'), 'елка')
test('Короткое название JS', normalize('JS'), 'javascript')
test('Adobe Photoshop и Photoshop совпадают', normalize('Adobe Photoshop'), 'photoshop')
test('Дубли навыков объединяются', tags('JS, js, JavaScript').length, 1)
test(
  'Смежные профессии не приравнены',
  overlap({ skills: 'Монтаж' }, { skills: 'Дизайн' }).skills.length,
  0,
)
test(
  'Считается число совпавших навыков',
  overlap({ skills: 'Figma, JS, CSS' }, { skills: 'javaScript, CSS' }).skills.length,
  2,
)
await rejects('HTTP-ссылка на работу запрещена', () => link('http://example.org'), 422)
await rejects('Встроенный пароль в ссылке запрещён', () => link('https://login:pass@example.org/'), 422)
test('Разрешена ссылка HTTPS', link('https://example.org/work'), 'https://example.org/work')
// 91–100
test(
  'Старая сдача переводится на проверку',
  dealData({ submitted: 1, status: 'in_progress', budget: 5000 }).status,
  'submitted',
)
test('Используется договорная цена', dealData({ agreement: '{"price":4500}', budget: 5000 }).net, 4500)
test('Старые 2% сохраняются', dealData({ budget: 5000, fee_rate: 2 }).fee, 100)
test('Старые 7% сохраняются', dealData({ budget: 5000, guarded: 1 }).fee, 350)
test('Возврат без комиссии', dealData({ budget: 5000, guarded: 1, status: 'refunded' }).fee, 0)
const allowed = (role, status, extra = {}) =>
  available({ admin: role === 'admin', u: { role }, now, id: 1 }, { status, ...extra })
test('Заказчик не может сдать работу', allowed('seller', 'in_progress').includes('submit'), false)
test(
  'Исполнитель не может принять свою работу',
  allowed('user', 'submitted').includes('complete'),
  false,
)
test(
  'Исчерпанные правки не предлагаются',
  allowed('seller', 'submitted', { rounds: 1, used: 1 }).includes('revise'),
  false,
)
test('Спор блокирует обычные переходы', allowed('seller', 'disputed').length, 0)
test('У завершённого договора нет повторных операций', allowed('admin', 'completed').length, 0)
assert.equal(checks.length, 100)
assert.equal(new Set(checks).size, 100)
writeFileSync(
  new URL('../docs/100.md', import.meta.url),
  '# Loxito · 100 проверок\n\nПройдено 100 из 100. Ответы платёжного провайдера воспроизводятся в памяти, без внешнего магазина и реальных переводов. Команда для повторения — `node tests/hundred.mjs`.\n\n' +
    checks.map((name, i) => i + 1 + '. ✓ ' + name).join('\n') +
    '\n',
)
console.log('PASS', checks.length, '/ 100')
