import { terminal, requireThat as check, input, link, balance, future, number } from './core.mjs'

// Из какого этапа, кто, следующий этап, текст события.
const moves = {
  reserve: [['created'], 'seller', 'frozen', 'Сумма зарезервирована в деморежиме'],
  amend: [['ready', 'in_progress', 'revision'], 'both', null, 'Предложено изменение условий'],
  approveChange: [['ready', 'in_progress', 'revision'], 'both', null, 'Новые условия согласованы'],
  dropChange: [['ready', 'in_progress', 'revision'], 'both', null, 'Предложение изменений снято'],
  start: [['ready', 'frozen'], 'user', 'in_progress', 'Работа начата'],
  submit: [['in_progress', 'revision'], 'user', 'submitted', 'Результат отправлен на проверку'],
  revise: [['submitted'], 'seller', 'revision', 'Нужны правки'],
  complete: [['submitted'], 'seller', 'completed', 'Работа принята'],
  dispute: [
    ['frozen', 'in_progress', 'revision', 'submitted'],
    'both',
    'disputed',
    'Открыт учебный спор',
  ],
  cancel: [['created', 'ready', 'frozen'], 'both', 'cancelled', 'Отказ до старта'],
  proposeCancel: [['in_progress', 'revision', 'submitted'], 'both', null, 'Предложена отмена'],
  agreeCancel: [['in_progress', 'revision', 'submitted'], 'both', 'cancelled', 'Отмена согласована'],
  refuseCancel: [['in_progress', 'revision', 'submitted'], 'both', null, 'Отмена отклонена'],
  remind: [
    ['created', 'ready', 'frozen', 'in_progress', 'revision', 'submitted'],
    'both',
    null,
    'Напоминание о сделке',
  ],
  payout: [['disputed'], 'admin', 'completed', 'Решение в пользу исполнителя'],
  refund: [['disputed'], 'admin', 'refunded', 'Полный учебный возврат'],
  intervene: [
    ['created', 'ready', 'frozen', 'in_progress', 'revision', 'submitted'],
    'admin',
    'cancelled',
    'Закрыто модератором из-за блокировки',
  ],
}
export function available(c, d) {
  if (d.blocked && !c.admin) return []
  const role = c.admin
    ? 'admin'
    : d.seller && d.worker
      ? d.seller === c.id
        ? 'seller'
        : d.worker === c.id
          ? 'user'
          : 'none'
      : c.u.role
  return Object.keys(moves).filter((action) => {
    const [from, who] = moves[action]
    if (!from.includes(d.status) || !(role === who || (who === 'both' && !c.admin))) return false
    if (['amend', 'approveChange', 'dropChange'].includes(action)) {
      if (d.guarded || d.cancelBy) return false
      if (action === 'amend') return !d.change
      return !!d.change && (action === 'dropChange' || d.change.author !== c.id)
    }
    if (action === 'intervene') return d.blocked
    if (action === 'dispute') return d.guarded
    if (action === 'revise') return d.used < d.rounds
    if (action === 'remind') return !d.reminded || c.now - d.reminded > 86400000
    if (action === 'proposeCancel') return !d.cancelBy
    if (['agreeCancel', 'refuseCancel'].includes(action)) return d.cancelBy && d.cancelBy !== c.id
    if (d.cancelBy) return false
    return true
  })
}
async function settle(c, d, next) {
  if (!d.simulation) return
  check(c.demo, 'Откройте исходную учебную среду', 409)
  const amount = d.price * 100
  const post = (uid, kind, cents) =>
    c.put('INSERT INTO ledger VALUES(?,?,?,?,?)', d.id, uid, kind, cents, c.now)
  if (next === 'frozen') {
    check((await balance(c, d.seller)) >= amount, 'Не хватает учебных единиц', 409)
    post(d.seller, 'reserve', -amount)
  } else if (terminal.includes(next) && d.status !== 'created') {
    check(
      await c.one("SELECT deal FROM ledger WHERE deal=? AND kind='reserve'", d.id),
      'Резерв отсутствует',
      409,
    )
    if (next === 'completed') {
      const fee = Math.round((amount * d.rate) / 100)
      post(d.worker, 'payout', amount - fee)
      post(0, 'commission', fee)
    } else post(d.seller, 'return', amount)
  }
}
export async function transition(c, d, signal) {
  const { b, put, id, now } = c
  const action = b.action
  check(
    b.rev === d.rev && available(c, d).includes(action),
    'Этап изменился или действие недоступно',
    409,
  )
  const [, , next, title] = moves[action]
  const payload = { title }
  if (action === 'submit') {
    payload.text = input(b.text, 4000, 5)
    payload.url = link(b.url)
    payload.version = d.used + 1
    payload.files = await c.all(
      "SELECT id,name FROM materials WHERE job=? AND worker=? AND owner=? AND stamp>coalesce((SELECT max(stamp) FROM timeline WHERE job=? AND worker=? AND kind='submit'),0)",
      d.job,
      d.worker,
      id,
      d.job,
      d.worker,
    )
    payload.criteria = d.criteria || ''
  }
  if (['revise', 'dispute', 'payout', 'refund', 'intervene'].includes(action))
    payload.text = input(b.text, 1500, 5)
  await settle(c, d, next)
  const status = next || d.status
  const change = { rev: d.rev + 1, used: d.used + Number(action === 'revise') }
  if (action === 'amend') {
    change.change = {
      author: id,
      price: number(b.price),
      deadline: future(b.deadline),
      criteria: input(b.criteria, 1500),
      result: input(b.result, 1500),
      rounds: number(b.rounds, d.used, 10),
    }
    payload.offer = change.change
  } else if (action === 'approveChange') {
    future(d.change.deadline)
    const { author, ...fields } = d.change
    Object.assign(change, fields)
    payload.offer = d.change
    change.change = null
  } else if (action === 'dropChange' || action === 'proposeCancel' || next) change.change = null
  if (action === 'proposeCancel') change.cancelBy = id
  if (next || action === 'refuseCancel') change.cancelBy = null
  if (action === 'remind') change.reminded = now
  if (terminal.includes(status)) change.finished = now
  put(
    'UPDATE deals SET status=?,submitted=?,agreement=json_patch(agreement,?) WHERE id=?',
    status,
    +(status === 'submitted'),
    JSON.stringify(change),
    d.id,
  )
  signal(action, payload)
  return { status }
}
