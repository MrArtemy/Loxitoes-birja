import { readFileSync } from 'node:fs'
import { connect } from '../backend/sqlite.mjs'
import app from './web/worker/index.js'
import panel from './admin/worker/index.js'
import assert from 'node:assert/strict'
const local = process.env.TEST_URL
const demo = Boolean(process.env.TEST_DEMO)
const db = connect(local ? process.env.DATABASE : ':memory:')
const sql = db.sql
if (!local) {
  for (const m of JSON.parse(readFileSync('web/drizzle/meta/_journal.json')).entries)
    sql.exec(readFileSync('web/drizzle/' + m.tag + '.sql', 'utf8'))
}
const env = {
  LOXITO_SERVICE: 'fake-service',
  LOXITO_OWNERS: 'owner',
  LOXITO_MODERATORS: 'support',
  DB: db,
}
import { request } from 'node:http'
async function http(req) {
  const url = new URL(req.url),
    body = await req.text()
  return new Promise((resolve, reject) => {
    const out = request(
      {
        host: '127.0.0.1',
        port: url.port,
        path: url.pathname + url.search,
        method: req.method,
        headers: { ...Object.fromEntries(req.headers), host: url.host },
      },
      (res) => {
        let result = ''
        res.setEncoding('utf8')
        res.on('data', (t) => (result += t))
        res.on('end', () =>
          resolve(new Response(result, { status: res.statusCode, headers: res.headers })),
        )
      },
    )
    out.on('error', reject)
    out.end(body)
  })
}
global.fetch = (url, init) => app.fetch(new Request(url, init), env)
const cookies = {}
async function call(w, p, body, expected = 200) {
  const admin = w === 'admin'
  const origin = local
    ? admin
      ? local.replace('loxito.', 'admin.loxito.')
      : local
    : 'https://test.local'
  const headers = { 'content-type': 'application/json', origin }
  if (!local && admin) headers['oai-authenticated-user-id'] = 'owner'
  if (cookies[w]) headers.cookie = cookies[w]
  const req = new Request(origin + p, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify({ nonce: crypto.randomUUID(), ...body }) : undefined,
  })
  const res = local ? await http(req) : await (admin ? panel : app).fetch(req, env)
  if (res.headers.get('set-cookie')) cookies[w] = res.headers.get('set-cookie').split(';')[0]
  const data = await res.json()
  assert.equal(res.status, expected, p + JSON.stringify(data).slice(0, 320))
  return data
}
const s = 'seller',
  w = 'user',
  v = 'other'
const api = (who, action, b, status) => call(who, '/api/' + action, b, status)
if (local)
  await call('admin', '/login', {
    email: 'admin@loxito.test',
    password: demo ? 'StudioDemo42' : readFileSync(process.env.DATABASE.replace('.db', '.key'), 'utf8'),
  })
if (!demo) assert.equal((await api('guest', 'feed')).total, 0)
const ids = {}
for (const name of [s, w, v]) {
  await call(name, '/register', {
    name,
    email: name + '@example.com',
    role: name === s ? s : w,
    password: 'Example-1234',
  })
  ids[name] = (await call(name, '/me')).id
}
const deadline = Date.now() + 86400000
const spec = {
  title: 'Афиша концерта',
  budget: 5000,
  skills: 'Figma',
  format: 'remote',
  flexible: true,
  category: 'Дизайн',
  result: 'Афиша',
  criteria: 'Два формата',
  description: 'Квадрат и вертикаль',
  deadline,
}
const offer = {
  deadline,
  price: 4500,
  result: 'Две афиши',
  criteria: 'Исходники',
  rounds: 1,
  version: 1,
}
const reply = { deadline, price: 4500, approach: 'Сделаю макет в Figma', version: 1 }
await api(w, 'profile', { name: 'Иван', skills: 'Figma, JS', available: true })
await api(w, 'preference', { term: 'Дизайн', min: 0 })
await api(s, 'publish', { ...spec, deadline: 1 }, 422)
const { job } = await api(s, 'publish', spec)
assert((await api(w, 'summary')).items.some((x) => x.title === 'По вашей подписке'))
assert.equal(
  (await api(s, 'candidates?job=' + job)).some((p) => p.id === ids[v]),
  false,
)
await api(w, 'edit?job=' + job, spec, 403)
const query = '?job=' + job + '&worker=' + ids[w]
const other = '?job=' + job + '&worker=' + ids[v]
await api(w, 'apply' + query, reply)
await api(w, 'apply' + query, reply, 409)
await api(v, 'apply' + other, reply)
await api(v, 'room' + query, null, 403)
await api(w, 'review' + query, { text: 'Фейк' }, 409)
await api(s, 'seen' + query, {})
await api(w, 'message' + query, { text: 'Первое сообщение' })
const msg = { text: 'Пример', nonce: crypto.randomUUID() }
await api(w, 'message' + query, msg)
await api(w, 'message' + query, msg)
assert.equal((await api(s, 'room' + query)).log.filter((e) => e.kind === 'message').length, 2)
assert.equal((await api(s, 'summary')).items.filter((x) => x.title === 'Новое сообщение').length, 1)
await api(w, 'offer' + query, { ...offer, price: 5000 })
const old = (await api(s, 'room' + query)).offer.version
await api(s, 'offer' + query, { ...offer, offerVersion: old })
await api(s, 'accept' + query, { version: 1, offerVersion: old }, 409)
const version = (await api(w, 'room' + query)).offer.version
await api(s, 'accept' + query, { version: 1, offerVersion: version }, 409)
await api(w, 'accept' + query, { version: 1, offerVersion: version })
assert.equal((await api(v, 'room' + other)).application.state, 'lost')
const room = () => api(w, 'room' + query)
assert.equal((await room()).deal.price, 4500)
assert.equal((await room()).deal.fee, 0)
const step = (who, action, rev, text, status) => api(who, 'step' + query, { action, rev, text }, status)
await step(w, 'start', 1)
await step(w, 'submit', 2, ' ', 422)
await step(w, 'submit', 2, 'Первый вариант')
await step(s, 'revise', 3, 'Добавьте квадрат')
await step(w, 'submit', 4, 'Обе версии')
await step(s, 'revise', 5, 'Ещё правки', 409)
await step(s, 'complete', 5)
await step(s, 'complete', 5, undefined, 409)
assert.equal((await room()).log.filter((x) => x.kind === 'submit').length, 2)
await api(w, 'review' + query, { text: 'Отлично' })
assert.equal((await api(v, 'person?id=' + ids[s])).reviews.length, 0)
await api(s, 'review' + query, { text: 'Спасибо' })
assert.equal((await api(v, 'person?id=' + ids[s])).reviews.length, 1)
await api(w, 'review' + query, { text: 'Опять' }, 409)
const next = (await api(s, 'publish', { ...spec, skills: 'JavaScript' })).job
assert.equal(
  (await api(s, 'candidates?job=' + next)).find((x) => x.id === ids[w]).match.skills.length,
  1,
)
const accepts = []
for (const user of [w, v]) {
  const path = '?job=' + next + '&worker=' + ids[user]
  await api(user, 'apply' + path, reply)
  await api(user, 'offer' + path, offer)
  const o = (await api(s, 'room' + path)).offer
  accepts.push(() => api(s, 'accept' + path, { version: 1, offerVersion: o.version }))
}
const results = await Promise.allSettled(accepts.map((f) => f()))
assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
assert.match(results.find((x) => x.status === 'rejected').reason.message, /409|выбран/)
assert.equal(sql.prepare('SELECT count(*) n FROM deals WHERE job=?').get(next).n, 1)
if (demo) await api(s, 'pro', { action: 'on' })
else {
  await api(s, 'pro', { action: 'on' }, 403)
  await api(w, 'billing', null, 403)
  await api(s, 'billing', { action: 'checkout', agree: true, price: 490, auto: false }, 503)
  assert.equal((await api(s, 'billing')).active, false)
  sql.prepare('INSERT INTO subscriptions(uid,until_ms) VALUES(?,?)').run(ids[s], Date.now() + 86400000)
}
await api(s, 'pro', { kind: 'note', label: String(ids[w]), text: 'private-note' })
assert(!JSON.stringify(await api(w, 'summary')).includes('private-note'))
await api(w, 'report' + query, { text: 'Прошу проверить' })
assert.equal((await api('admin', 'admin')).reports.length, 1)
await api(v, 'admin', null, 403)
await api('admin', 'moderate', { action: 'block', target: ids[v], reason: 'Тестовая причина' })
assert.equal((await api('admin', 'admin')).users.find((x) => x.id === ids[v]).blocked, 1)
if (demo) {
  for (const dispute of [false, true]) {
    const j = (await api(s, 'publish', { ...spec, budget: 10000 })).job
    const path = '?job=' + j + '&worker=' + ids[w]
    await api(w, 'apply' + path, reply)
    await api(w, 'offer' + path, { ...offer, price: 10000, guarded: true })
    await api(s, 'accept' + path, {
      version: 1,
      offerVersion: (await api(s, 'room' + path)).offer.version,
    })
    const reserve = { action: 'reserve', rev: 1, nonce: crypto.randomUUID() }
    const before = (await api(s, 'summary')).balance
    await api(s, 'step' + path, reserve)
    await api(s, 'step' + path, reserve)
    assert.equal((await api(s, 'summary')).balance, before - 1000000)
    await api(w, 'step' + path, { action: 'start', rev: 2 })
    if (dispute) {
      await api(w, 'step' + path, { action: 'dispute', rev: 3, text: 'Разногласия' })
      await api('admin', 'step' + path, { action: 'refund', rev: 4, text: 'Полный возврат' })
      assert.equal((await api(s, 'summary')).balance, before)
    } else {
      await api(w, 'step' + path, { action: 'submit', rev: 3, text: 'Два макета' })
      await api(s, 'step' + path, { action: 'complete', rev: 4 })
    }
    assert.equal((await api(w, 'summary')).balance, 930000)
    assert.equal((await api('admin', 'admin')).commission, 70000)
  }
}
console.log('PASS', local ? 'FastAPI' : 'Worker', demo ? 'demo' : 'pilot')

// Старые данные не имеют новой даты и структуры. Читаем их без перезаписи.
const oldOrder = sql.prepare(
  'INSERT INTO orders(seller,title,skills,budget,description,phone) VALUES(?,?,?,?,?,?)',
)
for (const rate of [null, 2, 7]) {
  const j = oldOrder.run(
    ids[s],
    'Заказ прежней версии',
    'CSS',
    10000,
    'Тест',
    'SECRET-PHONE',
  ).lastInsertRowid
  const d = sql
    .prepare(
      "INSERT INTO deals(job,worker,status,submitted,guarded,fee_rate) VALUES(?,?,'in_progress',1,?,?)",
    )
    .run(j, ids[w], +(rate === 7), rate).lastInsertRowid
  sql.prepare("INSERT INTO messages(deal,author,body) VALUES(?,?,'Первое сообщение')").run(d, ids[s])
  const path = '?deal=' + d
  const room = await api(s, 'room' + path)
  assert.equal(room.old[0].body, 'Первое сообщение')
  assert.equal(room.deal.status, 'submitted')
  assert.equal(room.deal.fee, 100 * (rate || 0))
  await api(s, 'step' + path, { rev: 1, action: 'complete' })
  assert.equal((await api(w, 'room' + path)).deal.status, 'completed')
}
const distant = oldOrder.run(
  ids[s],
  'Ёлка   Adobe Photoshop',
  'JS',
  4500,
  'Тест',
  'SECRET-PHONE',
).lastInsertRowid
for (let n = 0; n < 301; n++) oldOrder.run(ids[s], 'Проверка ' + n, 'CSS', 4200, 'текст', 'SECRET-PHONE')
const page = await api(w, 'feed?q=' + encodeURIComponent('елка Photoshop JavaScript'))
assert.equal(page.rows[0].id, distant)
assert.equal(page.total, 1)
assert(!JSON.stringify(page).includes('SECRET-PHONE'))
assert.equal((await api('guest', 'job?job=' + distant)).id, distant)
assert.equal((await api('guest', 'job?job=' + distant)).created, undefined)
await call(w, '/orders/' + distant + '/contact', null, 404)
const testJob = (await api(s, 'publish', { ...spec, title: '=SUM(A1)' })).job
const path = '?job=' + testJob + '&worker=' + ids[w]
await api(s, 'invite?job=' + testJob, { worker: ids[w] })
assert.equal((await api(w, 'room' + path)).application.state, 'invited')
await api(w, 'apply' + path, reply)
await api(w, 'offer' + path, offer)
const stale = (await api(s, 'room' + path)).offer
await api(s, 'edit' + path, { ...spec, title: '=SUM(A1)', version: 1 })
await api(s, 'accept' + path, { version: 1, offerVersion: stale.version }, 409)
await api(s, 'manage' + path, { action: 'pause', version: 2 })
await api(w, 'apply' + path, { ...reply, version: 2 }, 409)
await api(s, 'manage' + path, { action: 'resume', version: 2 })
await api(w, 'apply' + path, { ...reply, version: 2 })
await api(s, 'manage' + path, { action: 'close', version: 2 })
const csv = await api(s, 'csv', {})
assert(csv.includes("'=SUM(A1)"))
await api(s, 'manage' + path, { action: 'archive', version: 2 })
assert((await api(s, 'feed?archive=1')).rows.some((x) => x.id === testJob))
await api(w, 'csv', {}, 403)
console.log('PASS legacy · тарифы, сдача, 300+, подписки, редактирование, CSV')

// Защита старого предложения, взаимная отмена, одноразовое решение и отчёты.
const oldJob = oldOrder.run(ids[s], 'Старый договор', 'Figma', 10000, 'Тест', 'HIDDEN').lastInsertRowid
sql
  .prepare(
    "INSERT INTO applications(job,worker,author,terms,guarded,version,fee_rate,applied) VALUES(?,?,?,'Старые условия',0,'v1',2,1)",
  )
  .run(oldJob, ids[w], ids[s])
const legacyPath = '?job=' + oldJob + '&worker=' + ids[w]
assert.equal((await api(w, 'room' + legacyPath)).offer.net, 9800)
await api(w, 'accept' + legacyPath, { version: 1, offerVersion: 'v1' })
assert.equal((await api(w, 'room' + legacyPath)).deal.fee, 200)
await api(w, 'step' + legacyPath, { rev: 1, action: 'start' })
await api(w, 'step' + legacyPath, { rev: 2, action: 'proposeCancel' })
await api(w, 'step' + legacyPath, { rev: 3, action: 'agreeCancel' }, 409)
await api(s, 'step' + legacyPath, { rev: 3, action: 'refuseCancel' })
await api(s, 'step' + legacyPath, { rev: 4, action: 'proposeCancel' })
await api(w, 'step' + legacyPath, { rev: 5, action: 'agreeCancel' })
assert.equal((await api(w, 'room' + legacyPath)).deal.status, 'cancelled')
await api(w, 'step' + legacyPath, { rev: 6, action: 'submit', text: 'После отмены' }, 409)
const firstReport = (await api('admin', 'admin')).reports[0]
await api('admin', 'moderate', {
  action: 'resolve',
  target: firstReport.id,
  reason: 'Проверено модератором',
})
assert((await api(w, 'summary')).items.some((x) => x.title === 'Ответ по жалобе'))
if (!demo) {
  const at = Date.now() - 40 * 86400000
  sql.prepare("UPDATE orders SET details=json_set(details,'$.created',?) WHERE id=?").run(at, job)
  sql.prepare("UPDATE timeline SET stamp=? WHERE job=? AND kind='applied'").run(at + 600000, job)
  sql
    .prepare("UPDATE timeline SET stamp=? WHERE job=? AND kind='offer' AND actor=?")
    .run(at + 1200000, job, ids[s])
  const metrics = (await api('admin', 'admin')).metrics
  assert.deepEqual(metrics.rows[0].slice(1), [1, 1])
  assert.deepEqual(metrics.rows[1].slice(1), [1, 2])
  assert.equal(metrics.median, 10)
  await api('admin', 'moderate', { action: 'spam', target: job, reason: 'Проверка спама' })
  assert.equal((await api('admin', 'admin')).metrics.rows[0][2], 0)
}
console.log('PASS сохранение старых предложений · отмена · модерация · метрики')

// Один сценарий на обоих серверах. Только временная база.
if (!demo) {
  const token = () => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
  const brief = {
    title: 'Приватный макет',
    result: 'Афиша',
    criteria: 'Два варианта',
    price: 3000,
    rounds: 1,
    deadline: Date.now() + 86400000,
  }
  const key = token()
  await api(w, 'client', { ...brief, token: key })
  const [pending] = await api(w, 'links')
  await api(s, 'cancelLink', { hash: pending.hash }, 403)
  await api(w, 'cancelLink', { hash: pending.hash })
  await api('guest', 'preview', { token: key }, 404)
  const next = token()
  await api(w, 'client', { ...brief, token: next })
  assert.equal((await api('guest', 'preview', { token: next })).title, brief.title)
  await api(w, 'join', { token: next }, 403)
  const project = await api(s, 'join', { token: next })
  await api(s, 'join', { token: next }, 404)
  const suffix = '?job=' + project.job + '&worker=' + project.worker
  await api('guest', 'job' + suffix, null, 404)
  await api('admin', 'room' + suffix, null, 403)
  await api(s, 'material', { ...project, name: 'not.png', content: btoa('no png') }, 422)
  await api(w, 'material', { ...project, name: 'example.html', content: btoa('<span>test</span>') }, 422)
  assert.equal((await api('guest', 'feed?q=' + encodeURIComponent(brief.title))).total, 0)
  const current = await api(s, 'room' + suffix)
  await api(s, 'accept' + suffix, { version: 1, offerVersion: current.offer.version })
  await api(w, 'role', { role: 'seller' })
  await api(w, 'step' + suffix, { action: 'complete', rev: 1 }, 409)
  await api(w, 'step' + suffix, { action: 'amend', ...brief, price: 4200, rev: 1 })
  await api(w, 'step' + suffix, { action: 'approveChange', rev: 2 }, 409)
  assert.equal((await api(s, 'room' + suffix)).deal.price, 3000)
  await api(s, 'step' + suffix, { action: 'approveChange', rev: 2 })
  assert.equal((await api(w, 'room' + suffix)).deal.price, 4200)
  await api(w, 'step' + suffix, { action: 'start', rev: 3 })
  await api(w, 'role', { role: 'user' })
  await api(s, 'step' + suffix, { action: 'submit', text: 'Проверка', rev: 4 }, 409)
  await api(w, 'role', { role: 'admin' }, 403)
  await api(w, 'settings', { listed: true, specialty: 'Дизайнер', rate: 2000 })
  await api(w, 'service', {
    title: 'Монтаж подкаста',
    price: 3400,
    rounds: 2,
    days: 2,
    result: 'Аудио',
    criteria: 'Чистый звук',
  })
  const item = (await api('guest', 'person?id=' + ids[w])).services[0]
  assert.equal(item.price, 3400)
  const request = { ...brief, worker: ids[w], key: item.key }
  const opened = await api(s, 'orderService', request)
  const sq = '?job=' + opened.job + '&worker=' + ids[w]
  const proposal = (await api(w, 'room' + sq)).offer
  assert.equal(proposal.author, ids[s])
  assert.equal(proposal.price, brief.price)
  await api(s, 'accept' + sq, { version: 1, offerVersion: proposal.version }, 409)
  await api(w, 'accept' + sq, { version: 1, offerVersion: proposal.version })
  await api('guest', 'job' + sq, null, 404)
  await api(w, 'service', { key: item.key, remove: true })
  await api(s, 'orderService', request, 409)
  console.log('PASS услуга, закрытое предложение, принятие второй стороной и снятие услуги')
  await api(w, 'signout', { confirm: true })
  assert.equal(await call(w, '/me'), null)
  console.log('PASS приватность, отзыв ссылки, права после смены роли, ограничения файлов и выход')
}
if (!local) {
  for (const [actor, status] of [
    ['stranger', 403],
    ['support', 200],
  ]) {
    const res = await panel.fetch(
      new Request('https://admin.example.org/api/admin', {
        headers: { 'oai-authenticated-user-id': actor },
      }),
      env,
    )
    assert.equal(res.status, status)
    if (status === 200) assert((await res.json()).users.every((x) => !x.email))
  }
  const privatePanel = { ...env, LOXITO_OWNERS: '', LOXITO_MODERATORS: '', LOXITO_OWNER_ONLY: '1' }
  for (const actor of ['', 'owner']) {
    const headers = actor ? { 'oai-authenticated-user-id': actor } : {}
    const res = await panel.fetch(
      new Request('https://admin.example.org/api/admin', { headers }),
      privatePanel,
    )
    assert.equal(res.status, actor ? 200 : 403)
  }
  console.log('PASS список сотрудников и скрытие почты от поддержки')
}
if (!demo) {
  await call('fresh', '/register', {
    name: 'Удаление',
    role: 'user',
    email: 'remove@example.org',
    password: 'Example-1234',
  })
  assert.equal((await api('fresh', 'export')).profile.email, 'remove@example.org')
  const createCode = () =>
    call('fresh', '/access', { purpose: 'backup', action: 'request', password: 'Example-1234' })
  const resetCode = (token, status) =>
    call(
      'guest',
      '/access',
      { purpose: 'backup', action: 'confirm', token, password: 'Changed-1234' },
      status,
    )
  const oldCode = await createCode(),
    newCode = await createCode()
  await resetCode(oldCode.code, 422)
  await resetCode(newCode.code, 200)
  await resetCode(newCode.code, 422)
  assert.equal(await call('fresh', '/me'), null)
  await call('fresh', '/login', { email: 'remove@example.org', password: 'Changed-1234' })
  console.log('PASS одноразовый резервный код и выход со всех устройств')
  await api('fresh', 'erase', { confirm: true })
  assert.equal(await call('fresh', '/me'), null)
  await call('fresh', '/login', { email: 'remove@example.org', password: 'Example-1234' }, 401)
  console.log('PASS экспорт и удаление свободного аккаунта')
}
