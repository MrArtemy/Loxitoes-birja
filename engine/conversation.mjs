import {
  getOrder,
  dealSQL,
  dealData,
  responseData,
  roomURL,
  number,
  future,
  input,
  requireThat as check,
  terminal,
} from './core.mjs'
import { saveReply, finishOthers } from './orders.mjs'
import { available, transition } from './transitions.mjs'

function quote(o, j) {
  if (!o) return null
  const price = o.price ?? j.budget,
    fee = Math.round(price * o.rate) / 100
  return { ...o, price, fee, net: price - fee }
}
export async function conversation(c) {
  const { op, id, admin, q, b, one, all, put, now, write, notify, event } = c
  const row = q.deal ? await one(dealSQL + ' WHERE d.id=?', number(+q.deal)) : null
  if (q.deal) check(row, 'Сделка не найдена', 404)
  const job = row?.job || number(+q.job),
    w = row?.worker || number(+q.worker)
  const j = await getOrder(c, job),
    owner = id === j.seller
  check(admin || owner || id === w)
  const person = await one('SELECT name,blocked FROM users WHERE id=?', w)
  const d = dealData(row || (await one(dealSQL + ' WHERE d.job=? AND d.worker=?', job, w)))
  const a = responseData(await one('SELECT * FROM applications WHERE job=? AND worker=?', job, w))
  if (op === 'report' && write) {
    check(!admin && (d || a || id === w))
    await c.limit('reported', 4)
    put(
      'INSERT INTO reports(actor,job,worker,reason,stamp) VALUES(?,?,?,?,?)',
      id,
      job,
      w,
      input(b.text, 1200, 5),
      now,
    )
    event(job, w, 'reported')
    return true
  }
  check(person && (d || a), 'Диалог недоступен', 404)
  if (d) d.blocked = !!(j.blocked || person.blocked)
  if (admin && !c.demo)
    check(
      d?.blocked ||
        d?.status === 'disputed' ||
        (await one('SELECT 1 FROM reports WHERE job=? AND worker=? AND decision IS NULL', job, w)),
      'Доступ только по открытой жалобе или спору',
    )
  const href = roomURL(job, w)
  const active = a && !['invited', 'rejected', 'withdrawn', 'closed', 'lost'].includes(a.state)
  const open =
    active &&
    !j.deal &&
    j.state === 'open' &&
    !person.blocked &&
    !j.blocked &&
    !j.spam &&
    a.state !== 'changed'
  const o = quote(a?.offer, j)
  function signal(kind, payload) {
    event(job, w, kind, payload)
    for (const target of [w, j.seller]) notify(target, payload.title, j.title, href)
  }
  function reply(state, offer = null) {
    a.state = state
    a.offer = offer
    if (owner && !a.answered) a.answered = now
    saveReply(c, a)
  }
  if (op === 'estimate' && !write) {
    check(open && !admin)
    const guarded = q.mode === 'demo' && c.demo
    return quote({ price: number(+q.price), guarded, rate: guarded ? 7 : 0 }, j)
  }
  if (op === 'room' && !write) {
    const after = number(+(q.after || 0), 0, Number.MAX_SAFE_INTEGER)
    const log = (
      await all(
        `SELECT id,actor,kind,payload,stamp FROM timeline WHERE job=? AND worker=? AND id>? AND kind!='reported' ORDER BY id`,
        job,
        w,
        after,
      )
    ).map((x) => ({ ...x, payload: JSON.parse(x.payload) }))
    const old =
      d && !after
        ? await all('SELECT author actor,body,sent FROM messages WHERE deal=? ORDER BY id', d.id)
        : []
    const reviewed = d && (await one('SELECT writer FROM reviews WHERE deal=? AND writer=?', d.id, id))
    const canChat = admin || (!person.blocked && !j.blocked && (!!d || !!active))
    const actions = d ? available(c, d) : []
    if (d?.status === 'completed' && !reviewed && !admin) actions.push('review')
    if (!admin && !d) {
      if (open) actions.push('offer')
      if (open && o && o.author !== id) actions.unshift('accept')
      if (o && active && !j.deal) actions.push('decline')
      if ((active || a.state === 'invited') && !j.deal) actions.push(owner ? 'reject' : 'withdraw')
    }
    if (!owner && !admin) {
      delete j.chosen
      delete j.finalPrice
      delete j.deal
      delete j.stage
    }
    return {
      job: j,
      worker: w,
      materials: await all(
        'SELECT id,name,size,owner,stamp,mime FROM materials WHERE job=? AND worker=? ORDER BY stamp DESC',
        job,
        w,
      ),
      specialist: person.name,
      application: a,
      offer: d ? null : o,
      deal: d,
      actions,
      canChat,
      log,
      old,
      demo: c.demo,
      reviews:
        d && j.privateTo && !admin && reviewed
          ? await all(
              'SELECT writer,body FROM reviews WHERE deal=? AND ((SELECT count(*) FROM reviews WHERE deal=?)=2 OR writer=? OR stamp<=?)',
              d.id,
              d.id,
              id,
              now - 604800000,
            )
          : [],
      reviewed: !!reviewed,
      rev: c.rev,
    }
  }
  check(write)
  if (op === 'seen') {
    if (!admin && d)
      put(
        'UPDATE notifications SET seen=1 WHERE recipient=? AND href=? AND id<=?',
        id,
        '/deal.html?id=' + d.id,
        number(b.through || 0, 0),
      )
    if (owner && a?.state === 'sent' && !d) {
      a.state = 'viewed'
      saveReply(c, a)
      signal('viewed', { title: 'Отклик просмотрен' })
    }
    put(
      'UPDATE notifications SET seen=1 WHERE recipient=? AND href=? AND id<=?',
      id,
      href,
      number(b.through || 0, 0),
    )
    return true
  }
  if (op === 'message') {
    check(admin || (!person.blocked && !j.blocked && (d || active)))
    await c.limit('message', 35)
    if (!admin && !d && !a.offer && a.state !== 'changed') reply('talk')
    signal('message', { title: 'Новое сообщение', text: input(b.text, 2000) })
    return true
  }
  if (op === 'step' && d) return transition(c, d, signal)
  if (op === 'review') {
    check(d?.status === 'completed' && !admin, 'Отзывы доступны после приёмки', 409)
    check(
      !(await one('SELECT writer FROM reviews WHERE deal=? AND writer=?', d.id, id)),
      'Отзыв уже сохранён',
      409,
    )
    put(
      'INSERT INTO reviews VALUES(?,?,?,?,?)',
      d.id,
      id,
      owner ? w : j.seller,
      input(b.text, 1200, 4),
      now,
    )
    signal('review', { title: 'Оставлен отзыв' })
    return true
  }
  check(!admin && !j.deal && a, 'Исполнитель уже выбран', 409)
  check(
    b.version === j.version && (o?.version || '') === (b.offerVersion || ''),
    'Условия изменились. Проверьте новую версию',
    409,
  )
  if (['reject', 'withdraw'].includes(op)) {
    check((active || a.state === 'invited') && owner === (op === 'reject'))
    const invited = a.state === 'invited'
    a.applied = 0
    reply(owner ? 'rejected' : 'withdrawn')
    signal(op, {
      title: invited ? 'Приглашение отклонено' : owner ? 'Отклик отклонён' : 'Отклик отозван',
    })
    return true
  }
  if (op === 'decline' && o) {
    reply('talk')
    signal('decline', { offer: o, title: id === o.author ? 'Условия отозваны' : 'Условия отклонены' })
    return true
  }
  check(open, 'Согласование приостановлено', 409)
  if (op === 'offer') {
    const guarded = b.guarded === true
    check(!guarded || c.demo, 'Учебный резерв доступен только в локальной демонстрации', 422)
    const offer = {
      author: id,
      price: number(b.price),
      deadline: future(b.deadline),
      result: input(b.result, 1500),
      criteria: input(b.criteria, 1500),
      rounds: number(b.rounds, 0, 10),
      guarded,
      rate: guarded ? 7 : 0,
      version: crypto.randomUUID(),
      orderVersion: j.version,
    }
    if (o) event(job, w, 'superseded', { title: 'Предыдущие условия заменены', offer: o })
    reply('offered', offer)
    signal('offer', { title: o ? 'Встречные условия' : 'Предложены условия', offer })
    return true
  }
  check(
    op === 'accept' && o && o.author !== id,
    'Подтвердить актуальные условия может только вторая сторона',
    409,
  )
  if (o.deadline) future(o.deadline)
  const agreement = { ...o, simulation: !!(o.guarded && c.demo && !o.legacy), startedAt: now, rev: 1 }
  const deal = (await one('SELECT coalesce(max(id),0)+1 n FROM deals')).n
  put(
    'INSERT INTO deals(id,job,worker,status,guarded,terms,fee_rate,accepted,agreement) VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP,?)',
    deal,
    job,
    w,
    o.guarded ? 'created' : 'ready',
    +o.guarded,
    o.result || '',
    o.rate,
    JSON.stringify(agreement),
  )
  reply('chosen')
  await finishOthers(c, j, w, 'lost')
  signal('accept', { title: 'Контракт заключён', offer: o })
  return { deal }
}
