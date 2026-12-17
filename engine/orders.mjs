import {
  requireThat as check,
  input,
  number,
  future,
  link,
  orderSQL,
  orderData,
  getOrder,
  terminal,
  roomURL,
  jobURL,
  responseData,
  unpack,
} from './core.mjs'
import { interpretQuery, categories, overlap, tags, matches } from './search.mjs'

function fields(b) {
  check(
    categories.includes(b.category) &&
      ['remote', 'local'].includes(b.format) &&
      tags(input(b.skills)).length,
    'Выберите категорию, формат и навыки',
    422,
  )
  return {
    title: input(b.title, 120),
    description: input(b.description, 3000),
    skills: input(b.skills),
    budget: number(b.budget),
    category: b.category,
    format: b.format,
    city: b.format === 'local' ? input(b.city, 80) : '',
    result: input(b.result, 1200),
    criteria: input(b.criteria, 1200),
    deadline: future(b.deadline),
    flexible: b.flexible === true,
  }
}
export function details(j) {
  const {
    category,
    format,
    city,
    result,
    criteria,
    deadline,
    flexible,
    version,
    state,
    created,
    archived,
    spam,
    assisted,
    privateTo,
  } = j
  return JSON.stringify({
    category,
    format,
    city,
    result,
    criteria,
    deadline,
    flexible,
    version,
    state,
    created,
    archived,
    spam,
    assisted,
    privateTo,
  })
}
export function saveReply(c, a) {
  const { job, worker, author, terms, guarded, version, fee_rate, applied, ...data } = a
  const o = a.offer
  c.put(
    `INSERT INTO applications(job,worker,applied,author,terms,guarded,version,fee_rate,reply)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(job,worker) DO UPDATE SET applied=excluded.applied,author=excluded.author,
 terms=excluded.terms,guarded=excluded.guarded,version=excluded.version,fee_rate=excluded.fee_rate,reply=excluded.reply`,
    job,
    worker,
    +!!applied,
    o?.author ?? null,
    o?.result ?? null,
    o ? +o.guarded : null,
    o?.version ?? null,
    o?.rate ?? null,
    JSON.stringify(data),
  )
}
export async function finishOthers(c, j, chosen, state) {
  const rows = await c.all('SELECT * FROM applications WHERE job=? AND worker!=?', j.id, chosen)
  for (const row of rows) {
    const a = responseData(row)
    if (['withdrawn', 'rejected', 'closed', 'lost'].includes(a.state)) continue
    a.state = state === 'edited' ? (a.applied ? 'changed' : 'invited') : state
    if (a.offer)
      c.event(j.id, a.worker, 'superseded', { title: 'Условия больше не действуют', offer: a.offer })
    a.offer = null
    saveReply(c, a)
    const title = {
      edited: 'Условия изменены. Проверьте заказ',
      closed: 'Заказ закрыт',
      lost: 'Выбрали другого исполнителя',
    }[state]
    c.event(j.id, a.worker, 'decision', { title })
    c.notify(a.worker, title, j.title, roomURL(j.id, a.worker))
  }
}
function controls(j, c) {
  if (j.seller !== c.id) return []
  if (j.privateTo)
    return (terminal.includes(j.stage) || j.state === 'closed') && !j.archived
      ? ['archive']
      : j.deal
        ? []
        : ['close']
  const actions = ['repeat']
  if (j.deal) {
    if (terminal.includes(j.stage) && !j.archived) actions.push('archive')
  } else if (j.state === 'closed') actions.push('archive')
  else if (!j.archived)
    actions.push(
      'edit',
      ...(j.state === 'expired' ? [] : [j.state === 'paused' ? 'resume' : 'pause']),
      'close',
    )
  return actions
}
function expose(j, c) {
  j.actions = controls(j, c)
  if (j.seller !== c.id && !c.admin) {
    delete j.chosen
    delete j.finalPrice
    delete j.stage
    delete j.deal
    delete j.assisted
    delete j.spam
  }
  delete j.blocked
  return j
}
async function feed(c) {
  const { q, id, seller, all } = c
  const mine = seller && q.public !== '1'
  if (
    !mine &&
    !q.q &&
    !q.category &&
    !q.format &&
    !q.saved &&
    !q.min &&
    !q.max &&
    !q.sort &&
    q.forMatch !== '1'
  ) {
    // Выбираем только текущую страницу, не загружаем весь каталог в JS.
    const where =
      " WHERE u.blocked=0 AND d.id IS NULL AND json_extract(o.details,'$.privateTo') IS NULL AND coalesce(json_extract(o.details,'$.state'),'open')='open' AND coalesce(json_extract(o.details,'$.archived'),0)=0 AND coalesce(json_extract(o.details,'$.spam'),0)=0 AND coalesce(json_extract(o.details,'$.deadline'),4102444800000)>?"
    const start = Math.min(1e9, Math.max(0, Math.floor(+q.start || 0)))
    const count = await c.one(
      'SELECT count(*) n FROM orders o JOIN users u ON u.id=o.seller LEFT JOIN deals d ON d.job=o.id' +
        where,
      c.now,
    )
    const page = await all(orderSQL + where + ' ORDER BY o.id DESC LIMIT 12 OFFSET ?', c.now, start)
    return {
      categories,
      total: count.n,
      rows: page.map((row) => expose(orderData(row), c)),
      demo: c.demo,
    }
  }
  const search = interpretQuery(q.q || '')
  const rows = await all(
    orderSQL +
      (mine
        ? ' WHERE o.seller=?'
        : " WHERE u.blocked=0 AND d.id IS NULL AND json_extract(o.details,'$.privateTo') IS NULL") +
      ' ORDER BY o.id DESC',
    ...(mine ? [id] : []),
  )
  const saved = new Set((await all('SELECT job FROM saved WHERE uid=?', id)).map((x) => x.job))
  const list = rows.map(orderData).filter((j) => {
    if (mine ? (q.archive === '1' ? !j.archived : j.archived) : j.state !== 'open' || j.spam)
      return false
    return (
      (!q.category || q.category === j.category) &&
      (!q.format || q.format === j.format) &&
      (!q.saved || saved.has(j.id)) &&
      j.budget >= Number(q.min || 0) &&
      j.budget <= Number(q.max || 1e9) &&
      j.budget <= search.ceiling &&
      (!search.days || (j.deadline && j.deadline <= c.now + search.days * 86400000)) &&
      matches(j, search.words)
    )
  })
  if (q.sort === 'price') list.sort((a, b) => b.budget - a.budget)
  if (q.sort === 'deadline') list.sort((a, b) => (a.deadline || Infinity) - (b.deadline || Infinity))
  if (seller && q.forMatch === '1')
    return list
      .filter((j) => !j.privateTo && j.state === 'open')
      .map((j) => ({ id: j.id, title: j.title }))
  const start = Math.max(0, Math.floor(Number(q.start) || 0))
  return {
    categories,
    total: list.length,
    rows: list.slice(start, start + 12).map((j) => expose(j, c)),
    demo: c.demo,
  }
}
async function candidates(c, j) {
  const people = await c.all(
    `SELECT u.id,u.name,u.bio,u.skills,u.profile,a.reply,a.applied,
 (SELECT group_concat(m.technology) FROM materials m WHERE m.owner=u.id AND m.job IS NULL AND json_extract(u.profile,'$.listed')=1) examples,
 (SELECT count(*) FROM deals t JOIN orders work ON work.id=t.job WHERE t.status='completed' AND t.worker=u.id AND json_extract(work.details,'$.category')=? AND json_extract(work.details,'$.privateTo') IS NULL) relevant,
 (SELECT count(*) FROM deals d WHERE d.status='completed' AND d.worker=u.id) completed
 FROM users u LEFT JOIN applications a ON a.job=? AND a.worker=u.id WHERE u.role='user' AND u.blocked=0`,
    j.category,
    j.id,
  )
  return people
    .filter((x) => x.id !== c.id)
    .map((row) => {
      const {
        id,
        name,
        bio,
        skills,
        available = true,
        portfolio = '',
        completed,
        exampleCategory,
      } = unpack(row, 'profile')
      const profile = JSON.parse(row.profile)
      const proven = overlap(j, { skills: row.examples || '' }).skills
      const fits = !!profile.rate && profile.rate <= j.budget
      const reason = [
        'Принимает приглашения',
        proven.length ? 'В портфолио есть ' + proven.join(', ') : '',
        row.relevant ? 'Принято работ в категории · ' + row.relevant : '',
        fits ? 'Стартовая цена в бюджете' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      const match = overlap(j, {
          ...row,
          skills: [row.skills, profile.specialty, ...proven].filter(Boolean).join(','),
        }),
        state = row.reply ? JSON.parse(row.reply).state || 'sent' : ''
      return {
        id,
        name,
        bio,
        skills,
        portfolio,
        match,
        reason,
        fitScore: Number(!!proven.length) + Number(!!row.relevant) + Number(fits),
        completed,
        state,
        available,
        similar: !!portfolio && exampleCategory === j.category,
      }
    })
    .filter((p) => p.available && p.match.skills.length)
    .sort(
      (a, b) =>
        b.match.skills.length - a.match.skills.length ||
        b.fitScore - a.fitScore ||
        Number(b.similar) - Number(a.similar) ||
        b.completed - a.completed,
    )
}
export async function orders(c) {
  const { op, q, b, write, id, u, seller, worker, all, one, put, event, notify, now } = c
  if (op === 'feed' && !write) return feed(c)
  if (op === 'preference' && write) {
    check(worker)
    if (b.job) {
      await getOrder(c, number(b.job))
      put(
        b.remove ? 'DELETE FROM saved WHERE uid=? AND job=?' : 'INSERT OR IGNORE INTO saved VALUES(?,?)',
        id,
        b.job,
      )
    } else {
      const term = input(b.term, 60)
      if (b.remove) put('DELETE FROM alerts WHERE uid=? AND term=?', id, term)
      else {
        check(
          (await one('SELECT count(*) n FROM alerts WHERE uid=?', id)).n < 20,
          'Лимит подписок — 20',
          422,
        )
        put('INSERT OR REPLACE INTO alerts VALUES(?,?,?)', id, term, number(b.min, 0))
      }
    }
    return true
  }
  if (op === 'publish' && write) {
    check(seller)
    const data = fields(b)
    await c.limit('published', 8)
    const job = (
      await one(
        "SELECT max(coalesce((SELECT seq FROM sqlite_sequence WHERE name='orders'),0),coalesce(max(id),0))+1 id FROM orders",
      )
    ).id
    const j = { ...data, id: job, seller: id, created: now, state: 'open', version: 1 }
    put(
      'INSERT INTO orders(id,seller,title,description,budget,skills,details) VALUES(?,?,?,?,?,?,?)',
      job,
      id,
      j.title,
      j.description,
      j.budget,
      j.skills,
      details(j),
    )
    event(job, 0, 'published', data)
    const alerted = new Set()
    for (const a of await all('SELECT * FROM alerts WHERE min_budget<=?', j.budget)) {
      if (matches({ ...j, company: u.name }, a.term) && !alerted.has(a.uid)) {
        notify(a.uid, 'По вашей подписке', j.title, jobURL(job))
        alerted.add(a.uid)
      }
    }
    if (b.invite) check(b.invite !== id)
    if (b.invite) await invite(c, j, number(b.invite))
    return { job }
  }
  const job = number(Number(q.job)),
    j = await getOrder(c, job),
    owner = seller && j.seller === id
  if (op === 'job' && !write) {
    const a = worker
      ? responseData(await one('SELECT * FROM applications WHERE job=? AND worker=?', job, id))
      : null
    if (!owner && !c.admin && !a && (j.state !== 'open' || j.blocked || j.spam))
      return { closed: true, id: job, state: j.state }
    if (worker && j.chosen === id) {
      j.myDeal = j.deal
      j.agreedPrice = j.finalPrice
    }
    if (owner)
      j.history = (
        await all(
          "SELECT payload,stamp FROM timeline WHERE job=? AND kind='previous' ORDER BY id DESC",
          job,
        )
      ).map((x) => ({ ...JSON.parse(x.payload), stamp: x.stamp }))
    return {
      ...expose(j, c),
      response: a,
      canApply:
        worker &&
        id !== j.seller &&
        !j.privateTo &&
        !j.blocked &&
        !j.spam &&
        j.state === 'open' &&
        (!a || ['invited', 'withdrawn', 'changed'].includes(a.state)),
    }
  }
  if (op === 'responses' && !write) {
    check(owner || c.admin)
    return (
      await all(
        'SELECT a.*,u.name,u.skills FROM applications a JOIN users u ON a.worker=u.id WHERE job=?',
        job,
      )
    ).map(responseData)
  }
  if (op === 'candidates' && !write) {
    check(!j.privateTo)
    check(owner && j.state === 'open')
    return candidates(c, j)
  }
  check(write)
  if (['manage', 'edit'].includes(op)) {
    check(owner)
    const action = op === 'edit' ? 'edit' : b.action
    check(
      j.version === b.version && controls(j, c).includes(action) && action !== 'repeat',
      'Обновите заказ. Действие уже недоступно',
      409,
    )
    if (action === 'edit') {
      event(job, 0, 'previous', j)
      Object.assign(j, fields(b), { version: j.version + 1, state: 'open' })
      put(
        'UPDATE orders SET title=?,description=?,skills=?,budget=? WHERE id=?',
        j.title,
        j.description,
        j.skills,
        j.budget,
        job,
      )
      await finishOthers(c, j, 0, 'edited')
    } else if (action === 'archive') j.archived = true
    else {
      j.state = { pause: 'paused', resume: 'open', close: 'closed' }[action]
      if (action === 'close') await finishOthers(c, j, 0, 'closed')
      if (action === 'resume' && j.deadline) future(j.deadline)
    }
    put('UPDATE orders SET details=? WHERE id=?', details(j), job)
    event(job, 0, action)
    return { job }
  }
  check(j.state === 'open' && !j.spam && !j.blocked, 'Приём откликов закрыт', 409)
  if (op === 'invite') {
    check(!j.privateTo && b.worker !== id)
    check(owner)
    return invite(c, j, number(b.worker))
  }
  check(op === 'apply' && worker && id !== j.seller && !j.privateTo)
  const prev = responseData(await one('SELECT * FROM applications WHERE job=? AND worker=?', job, id))
  check(
    !prev || ['withdrawn', 'invited', 'changed'].includes(prev.state),
    'Отклик уже отправлен или отклонён',
    409,
  )
  check(b.version === j.version, 'Заказ изменился. Проверьте условия', 409)
  await c.limit('applied', 12)
  const price = number(b.price),
    deadline = future(b.deadline)
  check(!j.deadline || deadline <= j.deadline, 'Срок позже указанного в заказе', 422)
  check(price <= j.budget || j.flexible, 'Цена превышает бюджет', 422)
  check(j.format !== 'local' || b.onsite === true, 'Подтвердите возможность приехать', 422)
  const match = overlap(j, u)
  const a = {
    job,
    worker: id,
    price,
    deadline,
    approach: input(b.approach, 800, 3),
    sample: link(b.sample),
    applied: 1,
    state: 'sent',
    sent: now,
    orderVersion: j.version,
    suitable: match.total > 0 && match.skills.length === match.total,
  }
  saveReply(c, a)
  event(job, id, 'applied', a)
  notify(j.seller, 'Новый отклик', j.title, roomURL(job, id))
  return { job, worker: id }
}
async function invite(c, j, w) {
  const row = await c.one(
    "SELECT profile FROM users WHERE id=? AND (role='user' OR json_extract(profile,'$.listed')=1) AND blocked=0",
    w,
  )
  check(row && JSON.parse(row.profile).available !== false, 'Исполнитель недоступен', 409)
  check(
    !(await c.one('SELECT job FROM applications WHERE job=? AND worker=?', j.id, w)),
    'Приглашение или отклик уже есть',
    409,
  )
  saveReply(c, { job: j.id, worker: w, state: 'invited', applied: 0 })
  c.event(j.id, w, 'invited')
  c.notify(w, 'Вас приглашают', j.title, jobURL(j.id))
  return true
}
