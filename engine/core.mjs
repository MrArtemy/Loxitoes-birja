import { discovery } from './public.mjs'
import { workspace } from './workspace.mjs'
import { billing } from './billing.mjs'
import { categories, legacyCategory } from './search.mjs'
import { orders } from './orders.mjs'
import { conversation } from './conversation.mjs'
import { people } from './people.mjs'
import { moderation } from './moderation.mjs'

export function requireThat(ok, message = 'Нет доступа', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
export function input(value, max = 200, min = 1) {
  const s = typeof value === 'string' ? value.trim() : ''
  requireThat(s.length >= min && s.length <= max, 'Проверьте длину и заполнение полей', 422)
  return s
}
export function number(value, min = 1, max = 999999999) {
  requireThat(
    Number.isSafeInteger(value) && value >= min && value <= max,
    'Проверьте число или сумму',
    422,
  )
  return value
}
export function future(value) {
  requireThat(
    Number.isSafeInteger(value) && value > Date.now() && value < 4102444800000,
    'Укажите будущий срок до 2100 года',
    422,
  )
  return value
}
export function link(value) {
  if (!value) return ''
  try {
    const u = new URL(input(value, 600))
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href
  } catch {}
  requireThat(false, 'Нужна корректная ссылка HTTPS', 422)
}
export const terminal = ['completed', 'refunded', 'cancelled']
export const unpack = (row, key) => {
  if (!row) return null
  const { [key]: raw, ...base } = row
  return { ...base, ...JSON.parse(raw || '{}') }
}
export const roomURL = (job, worker) => '/contract.html?job=' + job + '&worker=' + worker
export const jobURL = (job) => '/order.html?job=' + job

// Обе базы поддерживают атомарный batch. Конфликт общей версии откатывает ВСЮ пачку.
// В пилоте запись редкая. Повторно читаем объект и проверяем права после конфликта.
export async function market(db, actor, op, q, b, demo = false, env = {}) {
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args)
  const one = (...args) => stmt(...args).first()
  const all = async (...args) => (await stmt(...args).all()).results
  const id = actor?.id ?? -1,
    admin = actor?.role === 'admin',
    seller = actor?.role === 'seller',
    worker = actor?.role === 'user'
  const write = b !== null,
    now = Date.now()
  if (op === 'discovery' && !write) return discovery({ one, all, q, now })
  if (op === 'categories' && !write) return categories
  if (!['feed', 'job', 'person', 'directory', 'preview', 'showcase', 'pulse'].includes(op))
    requireThat(actor, 'Войдите в аккаунт', 401)
  if (write && op !== 'preview')
    requireThat(
      actor && typeof b === 'object' && typeof b.nonce === 'string' && /^[\w-]{8,90}$/.test(b.nonce),
      'Повторите действие',
      422,
    )
  if (op === 'billing') {
    const subscribed = worker && (await one('SELECT 1 FROM subscriptions WHERE uid=?', id))
    requireThat(
      !demo && (seller || (subscribed && (!write || b.action === 'stop' || b.action === 'sync'))),
    )
    const service = billing(db, env)
    if (!write) return service.status(id)
    if (b.action === 'stop') return service.stop(id)
    if (b.action === 'sync') return service.sync(id)
    requireThat(
      b.action === 'checkout' && b.agree === true && b.price === 490,
      'Подтвердите стоимость подписки',
      422,
    )
    return service.begin(id, b.auto)
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    let counter = await one('SELECT value FROM revision')
    if (!counter) {
      await stmt('INSERT INTO revision(value) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM revision)').run()
      counter = await one('SELECT value FROM revision')
    }
    const rev = counter.value
    if (op === 'pulse' && !write) return { rev, uid: id }
    const todo = []
    const put = (...args) => todo.push(stmt(...args))
    if (write && op !== 'preview') {
      const prior = await one('SELECT result FROM receipts WHERE uid=? AND nonce=?', id, b.nonce)
      if (prior) return JSON.parse(prior.result)
    }
    const u = admin
      ? {
          id,
          role: 'admin',
          name: 'Модератор',
          scope: actor.scope || 'owner',
          staffId: actor.staffId || String(id),
        }
      : unpack(
          await one('SELECT id,name,role,skills,bio,profile FROM users WHERE id=? AND blocked=0', id),
          'profile',
        )
    if (u && !admin && !demo) {
      const subscription = await one(
        'SELECT until_ms,method IS NOT NULL automatic FROM subscriptions WHERE uid=?',
        id,
      )
      u.renewal = !!subscription?.automatic
      u.pro = subscription?.until_ms > now ? 'on' : u.pro === 'hide' ? 'hide' : 'off'
      u.expires = subscription?.until_ms || null
    }
    if (actor && !admin) requireThat(u?.role === actor.role, 'Роль изменилась. Обновите страницу.', 409)
    if (actor) requireThat(u, 'Доступ приостановлен', 403)
    const event = (job, w, kind, payload = {}) =>
      put(
        'INSERT INTO timeline(job,worker,actor,kind,payload,stamp) VALUES(?,?,?,?,?,?)',
        job,
        w,
        id,
        kind,
        JSON.stringify(payload),
        now,
      )
    function notify(uid, title, body, href) {
      if (uid === id || !uid) return
      if (title === 'По вашей подписке') {
        put(
          "INSERT INTO notifications(recipient,title,body,href) SELECT id,?,?,? FROM users WHERE id=? AND coalesce(json_extract(profile,'$.muteAlerts'),0)=0",
          title,
          body,
          href,
          uid,
        )
        return
      }
      if (title === 'Новое сообщение')
        put(
          'DELETE FROM notifications WHERE recipient=? AND href=? AND title=? AND seen=0',
          uid,
          href,
          title,
        )
      put(
        'INSERT INTO notifications(recipient,title,body,href,seen,sent) VALUES(?,?,?,?,0,CURRENT_TIMESTAMP)',
        uid,
        title,
        body,
        href,
      )
    }
    async function limit(kind, max, span = 60000) {
      const row = await one(
        'SELECT count(*) n FROM timeline WHERE actor=? AND kind=? AND stamp>?',
        id,
        kind,
        now - span,
      )
      requireThat(row.n < max, 'Слишком часто. Попробуйте позже', 429)
    }
    const ctx = {
      id,
      u,
      admin,
      seller,
      worker,
      one,
      all,
      put,
      event,
      notify,
      limit,
      op,
      q,
      b: b || {},
      write,
      now,
      demo,
      rev,
    }
    let result
    if (
      [
        'directory',
        'service',
        'orderService',
        'portrait',
        'bookmark',
        'client',
        'preview',
        'cancelLink',
        'join',
        'links',
        'role',
        'signout',
        'erase',
        'export',
        'material',
        'download',
        'removeFile',
        'showcase',
        'settings',
        'support',
      ].includes(op)
    )
      result = await workspace(ctx)
    else if (op === 'summary' && !write) result = await summary(ctx)
    else if (op === 'read' && write) {
      put(
        'UPDATE notifications SET seen=1 WHERE recipient=? AND id' + (b.all ? '<=' : '=') + '?',
        id,
        number(b.id),
      )
      result = true
    } else if (
      [
        'feed',
        'job',
        'publish',
        'edit',
        'manage',
        'apply',
        'invite',
        'candidates',
        'preference',
        'responses',
      ].includes(op)
    )
      result = await orders(ctx)
    else if (
      [
        'estimate',
        'room',
        'message',
        'seen',
        'offer',
        'accept',
        'decline',
        'withdraw',
        'reject',
        'step',
        'review',
        'report',
      ].includes(op)
    )
      result = await conversation(ctx)
    else if (['profile', 'person', 'pro', 'csv'].includes(op)) result = await people(ctx)
    else if (['admin', 'moderate'].includes(op)) result = await moderation(ctx)
    else requireThat(false, 'Неизвестный адрес', 404)
    if (!write || !todo.length) return result
    // CHECK(value>=0) не даст провести запись на устаревших данных.
    todo.unshift(stmt('UPDATE revision SET value=CASE WHEN value=? THEN value+1 ELSE -1 END', rev))
    put('INSERT INTO receipts VALUES(?,?,?,?)', id, b.nonce, JSON.stringify(result), now)
    try {
      await db.batch(todo)
      return result
    } catch (e) {
      if ((await one('SELECT value FROM revision')).value === rev) throw e
    }
  }
  requireThat(false, 'Данные меняются. Повторите ещё раз', 409)
}

export const orderSQL = `SELECT o.id,o.seller,o.title,o.description,o.budget,o.skills,o.details,u.name company,u.blocked,
 d.id deal,d.worker chosen,d.status stage,d.submitted,d.agreement,
 (SELECT count(*) FROM applications a WHERE a.job=o.id AND a.applied=1) responses
 FROM orders o JOIN users u ON u.id=o.seller LEFT JOIN deals d ON d.job=o.id`
export function orderData(row) {
  if (!row) return null
  const { agreement, submitted, ...j } = unpack(row, 'details')
  j.category ||= legacyCategory(j)
  j.version ||= 1
  if (j.stage === 'in_progress' && submitted) j.stage = 'submitted'
  j.state = j.archived ? 'archived' : j.deal ? 'assigned' : j.state || 'open'
  if (j.state === 'open' && j.deadline < Date.now()) j.state = 'expired'
  j.finalPrice = JSON.parse(agreement || '{}').price || null
  return j
}
export async function getOrder(c, job) {
  const j = orderData(await c.one(orderSQL + ' WHERE o.id=?', job))
  requireThat(j, 'Заказ удалён или ссылка устарела', 404)
  if (j.privateTo)
    requireThat(c.admin || j.seller === c.id || j.privateTo === c.id, 'Нет такого заказа', 404)
  return j
}
export function dealData(row) {
  if (!row) return null
  const d = unpack(row, 'agreement')
  if (d.submitted && d.status === 'in_progress') d.status = 'submitted'
  d.price ??= d.budget
  d.rate = d.fee_rate ?? (d.guarded ? 7 : 0)
  d.rounds ??= 1
  d.used ??= 0
  d.rev ??= 1
  const zero = ['refunded', 'cancelled'].includes(d.status)
  d.fee = zero ? 0 : Math.round(d.price * d.rate) / 100
  d.net = zero ? 0 : d.price - d.fee
  return d
}
export const dealSQL = `SELECT d.*,o.title,o.seller,o.budget,s.name company,w.name specialist FROM deals d JOIN orders o ON o.id=d.job JOIN users s ON s.id=o.seller JOIN users w ON w.id=d.worker`
export function responseData(row) {
  if (!row) return null
  const a = unpack(row, 'reply')
  a.state ||= a.author ? 'offered' : 'sent'
  if (a.author && !a.offer)
    a.offer = {
      author: a.author,
      version: a.version,
      result: a.terms,
      rate: a.fee_rate ?? (a.guarded ? 7 : 0),
      guarded: !!a.guarded,
      legacy: true,
    }
  return a
}
export async function balance(c, uid) {
  if (!c.demo) return null
  return (await c.one('SELECT coalesce(sum(cents),0) n FROM ledger WHERE uid=?', uid)).n
}
async function summary(c) {
  const { id, u, one, all, seller, admin, rev, demo } = c
  const items = await all(
    'SELECT id,title,body,href,seen,sent FROM notifications WHERE recipient=? ORDER BY id DESC LIMIT 50',
    id,
  )
  const unread = (await one('SELECT count(*) n FROM notifications WHERE recipient=? AND seen=0', id)).n
  if (c.q.compact === '1') return { rev, items, unread, me: u, demo }
  const deals = (await all(dealSQL + ' WHERE ? IN (seller,worker) ORDER BY d.id DESC', id)).map(dealData)
  const threads = (
    await all(
      `SELECT a.*,o.title,o.seller,s.name company,w.name specialist,CASE WHEN d.worker=a.worker THEN d.id END deal,
 (SELECT count(*) FROM notifications n WHERE n.recipient=? AND n.seen=0 AND n.href='/contract.html?job='||a.job||'&worker='||a.worker) unread
 FROM applications a JOIN orders o ON o.id=a.job JOIN users s ON s.id=o.seller JOIN users w ON w.id=a.worker LEFT JOIN deals d ON d.job=a.job
 WHERE ? IN (o.seller,a.worker) ORDER BY a.rowid DESC`,
      id,
      id,
    )
  ).map(responseData)
  for (const a of threads)
    if (a.deal) {
      a.state = 'chosen'
      a.offer = null
      a.author = null
      a.price = deals.find((d) => d.id === a.deal)?.price
    } else if (a.state === 'sent' && a.sent && c.now - a.sent >= 86400000) a.needsAnswer = true
  const count = (await one('SELECT count(*) n FROM orders WHERE seller=?', id)).n
  const alerts = await all('SELECT term,min_budget FROM alerts WHERE uid=?', id)
  const saved = (await all('SELECT job FROM saved WHERE uid=?', id)).map((x) => x.job)
  return {
    rev,
    items,
    unread,
    deals,
    threads,
    alerts,
    saved,
    me: u,
    categories,
    count,
    demo,
    balance: await balance(c, id),
    privateItems:
      seller && u.pro === 'on'
        ? await all(
            "SELECT kind,label,body,(SELECT name FROM users WHERE id=label AND kind='note') name FROM private_items WHERE owner=?",
            id,
          )
        : [],
  }
}
