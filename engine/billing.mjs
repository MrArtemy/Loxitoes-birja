// Подписка ведётся в Loxito. Провайдер получает только запрос на конкретный платёж.
// В браузер не передаются ни платёжный токен, ни ключ магазина.
import { requireThat as check } from './core.mjs'
const proAmount = 49000
const proPeriod = 30 * 86400000
const pendingSQL = "state IN ('creating','pending')"
export function billingReady(env) {
  return Boolean(
    env.PRO_ENABLED === '1' &&
      /^\d+$/.test(env.BANK_MERCHANT || '') &&
      typeof env.BANK_SERVICE?.fetch === 'function' &&
      /^https:\/\/[a-z\d.-]+$/i.test(env.BANK_PAY_ORIGIN || '') &&
      /^https:\/\/[a-z\d.-]+$/i.test(env.PRO_ORIGIN || ''),
  )
}
export function gateway(env) {
  return async function payment(path, request, key) {
    const headers = { 'X-Merchant': env.BANK_MERCHANT }
    if (request) {
      headers['Idempotence-Key'] = key
      headers['Content-Type'] = 'application/json'
    }
    const resp = await env.BANK_SERVICE.fetch('https://bank.internal/invoices' + path, {
      method: request ? 'POST' : 'GET',
      headers,
      body: request ? JSON.stringify(request) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8500),
    })
    check(resp.ok, 'Платёжная система недоступна. Проверим статус автоматически.', 502)
    return resp.json()
  }
}
export function billing(db, env, provider = gateway(env), clock = Date.now) {
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args)
  const one = (...args) => stmt(...args).first()
  const run = (...args) => stmt(...args).run()
  const rows = async (...args) => (await stmt(...args).all()).results
  const ready = billingReady(env)
  const byRef = (ref) => one('SELECT * FROM charges WHERE ref=?', ref)
  const sub = (uid) => one('SELECT * FROM subscriptions WHERE uid=?', uid)
  const open = (uid) => one('SELECT * FROM charges WHERE uid=? AND ' + pendingSQL, uid)
  async function status(uid) {
    const s = await sub(uid),
      now = clock()
    const current = await open(uid)
    const history = await rows(
      'SELECT ref,state,created_ms,amount,paid_ms,refunded,renewal FROM charges WHERE uid=? ORDER BY created_ms DESC LIMIT 10',
      uid,
    )
    return {
      ready,
      price: proAmount / 100,
      days: 30,
      canRenew: ready && env.PRO_RECURRING === '1',
      active: s?.until_ms > now,
      until: s?.until_ms || null,
      automatic: !!s?.method,
      pendingAuto: !!current?.recurring,
      pending: !!current,
      history,
    }
  }
  async function stop(uid) {
    const now = clock()
    await db.batch([
      stmt(
        `INSERT INTO subscriptions(uid,canceled_ms) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET method=NULL,canceled_ms=excluded.canceled_ms`,
        uid,
        now,
      ),
      stmt('UPDATE revision SET value=value+1'),
    ])
    return status(uid)
  }
  function checkInvoice(p, ref, amount) {
    check(
      p.metadata?.order === ref &&
        p.recipient?.account_id === env.BANK_MERCHANT &&
        p.test === false &&
        p.amount?.currency === 'RUB' &&
        p.amount.value === (amount / 100).toFixed(2),
      'Платёж не прошёл проверку',
      409,
    )
  }
  // Ни возврат браузера, ни данные webhook не являются доказательством оплаты.
  async function verify(ref, candidate) {
    const charge = await byRef(ref)
    if (!ready || !charge) return
    const id = charge.provider_id || candidate
    if (!id) return
    const p = await provider('/' + encodeURIComponent(id))
    check(p.id === id, 'Неверный номер платежа', 409)
    checkInvoice(p, ref, charge.amount)
    // Вебхук мог опередить ответ на создание счёта или прийти после обрыва связи.
    if (!charge.provider_id) {
      await run(
        "UPDATE charges SET provider_id=?,state='pending',updated_ms=? WHERE ref=? AND state='creating'",
        id,
        clock(),
        ref,
      )
      if ((await byRef(ref))?.provider_id !== id) return
      charge.state = 'pending'
    }
    const now = clock()
    let next = p.status
    if (next === 'succeeded') check(p.paid === true, 'Оплата не подтверждена', 409)
    if (charge.state === 'succeeded' && next !== 'succeeded') return
    if (!['succeeded', 'canceled'].includes(next)) {
      await run("UPDATE charges SET updated_ms=? WHERE ref=? AND state='pending'", now, ref)
      return
    }
    const refunded = p.refunded_amount ? Math.round(Number(p.refunded_amount.value) * 100) : 0
    check(
      Number.isSafeInteger(refunded) &&
        refunded >= 0 &&
        refunded <= charge.amount &&
        (!p.refunded_amount || p.refunded_amount.currency === 'RUB'),
      'Неизвестная сумма возврата',
      409,
    )
    if (refunded === charge.amount) next = 'refunded'
    if (
      ['refunded', 'canceled'].includes(charge.state) ||
      (charge.state === 'succeeded' && next !== 'refunded' && refunded <= charge.refunded)
    )
      return
    const uid = charge.uid
    const effects = []
    const first = next === 'succeeded' && charge.state === 'pending'
    if (first) {
      const token =
        charge.recurring && p.payment_method?.saved === true && typeof p.payment_method.id === 'string'
          ? p.payment_method.id
          : null
      effects.push(
        stmt(
          `INSERT INTO subscriptions(uid,until_ms,method,consent_ms,last_charge) VALUES(?,?,?,?,?)
 ON CONFLICT(uid) DO UPDATE SET until_ms=excluded.until_ms,last_charge=excluded.last_charge,
 method=CASE WHEN coalesce(canceled_ms,0)>=? THEN NULL ELSE excluded.method END,
 consent_ms=coalesce(excluded.consent_ms,consent_ms)`,
          uid,
          now + proPeriod,
          token,
          charge.recurring && !charge.renewal ? charge.created_ms : null,
          ref,
          charge.created_ms,
        ),
      )
    } else if (next === 'refunded') {
      effects.push(
        stmt(
          'UPDATE subscriptions SET until_ms=?,method=NULL WHERE uid=? AND last_charge=?',
          now,
          uid,
          ref,
        ),
      )
    } else if (next === 'canceled' && charge.renewal) {
      effects.push(stmt('UPDATE subscriptions SET method=NULL WHERE uid=? AND until_ms<=?', uid, now))
    }
    const title =
      next === 'refunded'
        ? 'Платёж за Pro возвращён'
        : next === 'canceled'
          ? 'Оплата Pro не прошла'
          : first
            ? 'Подписка Pro активна'
            : 'Частичный возврат за Pro'
    // Предусловие внутри той же транзакции защищает от второго webhook и одновременного опроса.
    try {
      await db.batch([
        stmt(
          'UPDATE revision SET value=CASE WHEN EXISTS(SELECT 1 FROM charges WHERE ref=? AND state=? AND refunded=?) THEN value+1 ELSE -1 END',
          ref,
          charge.state,
          charge.refunded,
        ),
        stmt(
          `UPDATE charges SET state=?,updated_ms=?,paid_ms=coalesce(paid_ms,?),refunded=? WHERE ref=? AND state=? AND refunded=?`,
          next,
          now,
          next === 'canceled' ? null : now,
          refunded,
          ref,
          charge.state,
          charge.refunded,
        ),

        ...effects,
        stmt(
          "INSERT INTO notifications(recipient,title,body,href) VALUES(?,?,?,'/profile.html#pro')",
          uid,
          title,
          'Управление подпиской',
        ),
      ])
    } catch (e) {
      if ((await byRef(ref)).state !== next) throw e
    }
  }
  async function create(row) {
    // За пределами окна идемпотентности не повторяем неопределённое списание.
    check(
      clock() - row.created_ms < 23 * 3600000,
      'Проверяем предыдущую попытку. Нового списания не будет.',
      409,
    )
    const body = {
      amount: { value: (row.amount / 100).toFixed(2), currency: 'RUB' },
      capture: true,
      description: 'Loxito Pro · 30 дней',
      metadata: { order: row.ref },
    }
    if (row.renewal) {
      if (env.PRO_RECURRING !== '1') return
      const s = await sub(row.uid)
      if (
        !s?.method ||
        s.until_ms > clock() ||
        !(await one("SELECT 1 FROM users WHERE id=? AND blocked=0 AND role!='admin'", row.uid))
      ) {
        await run(
          "UPDATE charges SET state='canceled',updated_ms=? WHERE ref=? AND state='creating'",
          clock(),
          row.ref,
        )
        return
      }
      body.payment_method_id = s.method
    } else {
      body.confirmation = {
        type: 'redirect',
        return_url: env.PRO_ORIGIN + '/profile.html?payment=return#pro',
      }
      if (row.recurring) body.save_payment_method = true
    }
    const p = await provider('', body, row.ref)
    checkInvoice(p, row.ref, row.amount)
    check(
      typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(p.id),
      'Не получен номер платежа',
      502,
    )
    await run(
      "UPDATE charges SET provider_id=?,state='pending',updated_ms=? WHERE ref=? AND state='creating'",
      p.id,
      clock(),
      row.ref,
    )
    return p
  }
  async function begin(uid, auto, renewal = false) {
    check(ready, 'Приём оплаты ещё не подключён', 503)
    check(
      typeof auto === 'boolean' && (!auto || env.PRO_RECURRING === '1'),
      'Автопродление недоступно',
      422,
    )
    const now = clock(),
      ref = crypto.randomUUID()
    const already = await open(uid)
    if (!already) {
      const count = await one(
        'SELECT count(*) n FROM charges WHERE uid=? AND created_ms>?',
        uid,
        now - 3600000,
      )
      check(count.n < 6, 'Слишком много попыток оплаты. Повторите позднее', 429)
      await run(
        `INSERT OR IGNORE INTO charges(ref,uid,state,created_ms,updated_ms,recurring,renewal,amount,consent_version)
 SELECT ?,u.id,'creating',?,?,?,?,?,? FROM users u LEFT JOIN subscriptions s ON s.uid=u.id
 WHERE u.id=? AND (u.role='seller' OR (?=1 AND u.role='user')) AND u.blocked=0 AND coalesce(s.until_ms,0)<=?
 AND (?=0 OR s.method IS NOT NULL)`,
        ref,
        now,
        now,
        +auto,
        +renewal,
        proAmount,
        auto ? '490-RUB-30d-v1' : null,
        uid,
        +renewal,
        now,
        +renewal,
      )
    }
    const row = await open(uid)
    check(row, 'Подписка уже активна или недоступна', 409)
    check(
      row.recurring === +auto && row.renewal === +renewal,
      'Ранее начат другой платёж. Проверьте его статус.',
      409,
    )
    const p = row.provider_id
      ? await provider('/' + encodeURIComponent(row.provider_id))
      : await create(row)
    if (!p) return {}
    if (row.provider_id) check(p.id === row.provider_id, 'Неверный номер платежа', 409)
    checkInvoice(p, row.ref, row.amount)
    if (p.status !== 'pending') {
      await verify(row.ref)
      return status(uid)
    }
    if (renewal) return {}
    let target
    try {
      target = new URL(p.confirmation?.confirmation_url)
    } catch {}
    check(
      target?.protocol === 'https:' &&
        target.origin === env.BANK_PAY_ORIGIN &&
        !target.username &&
        !target.password,
      'Ожидаем подтверждения оплаты',
      409,
    )
    return { url: target.href, invoice: row.ref, amount: row.amount }
  }
  async function sync(uid) {
    const current = await open(uid)
    if (current && ready) {
      if (current.provider_id) await verify(current.ref)
      else if (!current.renewal) await create(current)
    }
    return status(uid)
  }
  async function hook(event) {
    check(ready, 'Оплата недоступна', 503)
    if (!['payment.succeeded', 'payment.canceled', 'refund.succeeded'].includes(event?.event)) return
    const id = event.event === 'refund.succeeded' ? event.object?.payment_id : event.object?.id
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return
    const row = await one('SELECT ref FROM charges WHERE provider_id=?', id)
    if (row) return verify(row.ref)
    const ref = event.object?.metadata?.order
    if (typeof ref === 'string' && ref.length === 36 && (await byRef(ref))?.state === 'creating')
      await verify(ref, id)
  }
  async function tick() {
    if (!ready) return
    const now = clock()
    const pending = await rows(
      'SELECT * FROM charges WHERE ' + pendingSQL + ' AND updated_ms<? ORDER BY updated_ms LIMIT 12',
      now - 60000,
    )
    for (const x of pending) {
      try {
        if (x.provider_id) await verify(x.ref)
        else await create(x)
      } catch {
        await run('UPDATE charges SET updated_ms=? WHERE ref=?', now, x.ref)
        console.warn('Платёж ожидает повторной проверки')
      }
    }
    if (env.PRO_RECURRING !== '1') return
    const due = await rows(
      `SELECT s.uid FROM subscriptions s JOIN users u ON u.id=s.uid WHERE s.method IS NOT NULL AND u.blocked=0 AND u.role!='admin' AND s.until_ms<=? AND NOT EXISTS(SELECT 1 FROM charges c WHERE c.uid=s.uid AND ${pendingSQL}) ORDER BY s.until_ms LIMIT 10`,
      now,
    )
    for (const x of due) {
      try {
        await begin(x.uid, true, true)
      } catch {
        console.warn('Продление ожидает проверки')
      }
    }
  }
  return { status, stop, begin, verify, sync, hook, tick }
}
