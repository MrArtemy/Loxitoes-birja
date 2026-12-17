import {
  requireThat as check,
  number,
  input,
  dealSQL,
  dealData,
  getOrder,
  balance,
  roomURL,
} from './core.mjs'
import { details } from './orders.mjs'
import { metrics } from './metrics.mjs'

export async function moderation(c) {
  const { admin, op, write, one, all, b, event, put, notify } = c
  check(admin)
  if (op === 'admin' && !write) {
    const users = await all(
      "SELECT id,name,email,role,verified,blocked,json_extract(profile,'$.blockReason') reason FROM users WHERE role!='admin'",
    )
    const limited = c.u.scope === 'moderator'
    for (const user of users) {
      if (limited) user.email = ''
    }
    const reports = await all('SELECT * FROM reports ORDER BY id DESC')
    const history = await all(
      "SELECT stamp,payload FROM timeline WHERE kind='moderate' ORDER BY id DESC LIMIT 100",
    )
    const deals = (await all(dealSQL + ' ORDER BY d.id DESC')).map(dealData)
    const threads = await all(
      'SELECT a.job,a.worker,o.title,u.name FROM applications a JOIN orders o ON o.id=a.job JOIN users u ON u.id=a.worker ORDER BY a.rowid DESC',
    )
    const visits = await all("SELECT day,views FROM visits WHERE day>=date('now','-6 day') ORDER BY day")
    const ledger = c.demo ? await all('SELECT * FROM ledger ORDER BY stamp DESC') : []
    const allowed = (job, worker) =>
      c.demo || reports.some((r) => !r.decision && r.job === job && r.worker === worker)
    const restricted = deals.map((d) => {
      if (
        allowed(d.job, d.worker) ||
        d.status === 'disputed' ||
        users.some((x) => x.blocked && [d.worker, d.seller].includes(x.id))
      )
        return d
      const { id, job, worker, seller, company, specialist, status, price } = d
      return {
        id,
        job,
        worker,
        seller,
        company,
        specialist,
        status,
        price,
        restricted: true,
        title: 'Проект № ' + job,
      }
    })
    return {
      limited,
      external: await one(
        'SELECT count(*) created,count(job) joined,coalesce(sum(revoked),0) revoked FROM invitations',
      ),
      payments: await all('SELECT state,count(*) n FROM charges GROUP BY state'),
      activePro: (await one('SELECT count(*) n FROM subscriptions WHERE until_ms>?', c.now)).n,
      sales: (
        await one("SELECT coalesce(sum(amount-refunded),0) n FROM charges WHERE state='succeeded'")
      ).n,
      users,
      reports,
      history,
      deals: restricted,
      threads: threads.filter((t) => allowed(t.job, t.worker)),
      visits,
      ledger,
      demo: c.demo,
      metrics: await metrics(c),
      commission: await balance(c, 0),
    }
  }
  check(write && op === 'moderate')
  if (c.u.scope === 'moderator') check(['resolve', 'spam', 'restore', 'assisted'].includes(b.action))
  const reason = input(b.reason, 800, 4),
    target = number(b.target)
  if (b.action === 'resolve') {
    const r = await one('SELECT * FROM reports WHERE id=? AND decision IS NULL', target)
    check(r)
    put('UPDATE reports SET decision=? WHERE id=?', reason, target)
    notify(r.actor, 'Ответ по жалобе', reason, r.job ? '/order.html?job=' + r.job : '/profile.html')
  } else if (['spam', 'restore', 'assisted'].includes(b.action)) {
    const j = await getOrder(c, target)
    if (b.action === 'assisted') j.assisted = true
    else j.spam = b.action === 'spam'
    put('UPDATE orders SET details=? WHERE id=?', details(j), target)
  } else {
    const u = await one("SELECT * FROM users WHERE id=? AND role!='admin'", target)
    check(u)
    {
      check(['block', 'unblock'].includes(b.action))
      const block = b.action === 'block'
      put(
        "UPDATE users SET blocked=?,profile=json_set(profile,'$.blockReason',?) WHERE id=?",
        +block,
        reason,
        target,
      )
      put('DELETE FROM sessions WHERE uid=?', target)
      if (block) put('UPDATE subscriptions SET method=NULL,canceled_ms=? WHERE uid=?', c.now, target)
      if (block)
        for (const d of await all(
          dealSQL +
            " WHERE ? IN (o.seller,d.worker) AND d.status NOT IN ('completed','cancelled','refunded')",
          target,
        )) {
          notify(
            target === d.worker ? d.seller : d.worker,
            'Участник заблокирован. Обратитесь к модератору',
            d.title,
            roomURL(d.job, d.worker),
          )
        }
    }
  }
  event(0, 0, 'moderate', { action: b.action, target, reason, staff: c.u.staffId })
  return true
}
