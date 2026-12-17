import { requireThat as check, input, number, future, roomURL } from './core.mjs'
import { saveReply } from './orders.mjs'
import { legacyCategory, normalize } from './search.mjs'

// Секрет приглашения остаётся в ссылке. В базе только SHA-256.
async function invitationKey(token) {
  check(typeof token === 'string' && /^[a-f0-9]{64}$/.test(token), 'Ссылка недействительна', 404)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
}
export async function workspace(c) {
  const { id, u, op, write, one, all, put, event, notify, q, b, now, limit } = c
  check(!c.admin)
  if (op === 'directory' && !write) {
    const rows = await all(
      `SELECT id,name,bio,skills,json_extract(profile,'$.services') services,json_extract(profile,'$.specialty') specialty,json_extract(profile,'$.rate') rate,
 (SELECT id FROM materials m WHERE m.owner=u.id AND job IS NULL ORDER BY stamp DESC LIMIT 1) cover,
 (SELECT count(*) FROM deals d WHERE d.worker=u.id AND status='completed') completed,
 EXISTS(SELECT 1 FROM bookmarks WHERE owner=? AND specialist=u.id) saved
 FROM users u WHERE role!='admin' AND blocked=0 AND json_extract(profile,'$.listed')=1 AND coalesce(json_extract(profile,'$.available'),1)=1 ORDER BY id DESC`,
      id,
    )
    return rows
      .map((x) => ({ ...x, services: JSON.parse(x.services || '[]') }))
      .filter(
        (x) =>
          (!q.saved || x.saved) &&
          normalize(
            [x.name, x.specialty, x.skills, x.bio, ...x.services.map((v) => v.title)]
              .filter(Boolean)
              .join(' '),
          ).includes(normalize(q.q)),
      )
      .slice(0, 60)
  }
  if ((op === 'preview' && write) || (op === 'join' && write)) {
    const key = await invitationKey(b.token)
    const link = await one(
      'SELECT i.*,u.name FROM invitations i JOIN users u ON u.id=i.owner WHERE hash=? AND revoked=0 AND job IS NULL AND expires>? AND blocked=0',
      key,
      now,
    )
    check(link, 'Приглашение использовано, отозвано или истекло', 404)
    const brief = JSON.parse(link.brief)
    if (op === 'preview')
      return { ...brief, name: link.name, expires: link.expires, own: id === link.owner }
    check(c.seller && id !== link.owner, 'Войдите как заказчик')
    const w = link.owner
    return startPrivate(c, w, brief, key)
  }
  if (op === 'links' && !write)
    return all(
      "SELECT hash,expires,json_extract(brief,'$.title') title FROM invitations WHERE owner=? AND expires>? AND job IS NULL AND revoked=0 ORDER BY created DESC",
      id,
      now,
    )
  if (['material', 'download', 'removeFile', 'showcase'].includes(op)) return material(c)
  if (op === 'export' && !write)
    return {
      profile: await one('SELECT name,email,role,skills,bio FROM users WHERE id=?', id),
      orders: await all(
        'SELECT id,title,description,budget,skills,details FROM orders WHERE seller=?',
        id,
      ),
      applications: await all('SELECT job,reply FROM applications WHERE worker=?', id),
      events: await all('SELECT job,kind,payload,stamp FROM timeline WHERE actor=?', id),
      reviews: await all('SELECT body,stamp FROM reviews WHERE writer=?', id),
      payments: await all('SELECT state,amount,refunded,created_ms FROM charges WHERE uid=?', id),
      notes: await all('SELECT label,body FROM private_items WHERE owner=?', id),
    }
  check(write)
  if (op === 'service') {
    check(c.worker)
    const services = u.services || []
    const existing = services.find((x) => x.key === b.key)
    if (b.key) check(existing, 'Услуга уже изменилась', 409)
    const next = services.filter((x) => x.key !== b.key)
    if (!b.remove) {
      check(next.length < 6, 'Можно разместить до шести услуг', 422)
      next.unshift({
        key: crypto.randomUUID(),
        title: input(b.title, 90),
        price: number(b.price),
        days: number(b.days, 1, 365),
        result: input(b.result, 900),
        criteria: input(b.criteria, 900),
        rounds: number(b.rounds, 0, 10),
      })
    }
    put(
      'UPDATE users SET profile=json_patch(profile,?) WHERE id=?',
      JSON.stringify({ services: next }),
      id,
    )
    return true
  }
  if (op === 'orderService') {
    const w = number(b.worker)
    check(c.seller && w !== id)
    await limit('requestedService', 6, 3600000)
    const row = await one('SELECT profile FROM users WHERE id=? AND blocked=0', w)
    const p = JSON.parse(row?.profile || '{}')
    const service = p.services?.find((x) => x.key === b.key)
    check(
      service && p.listed && p.available !== false,
      'Услуга больше недоступна. Обновите профиль',
      409,
    )
    event(0, 0, 'requestedService')
    return startPrivate(c, w, {
      ...service,
      price: number(b.price),
      deadline: future(b.deadline),
      result: input(b.result, 1200),
      criteria: input(b.criteria, 1200),
    })
  }
  if (op === 'portrait') {
    check(c.worker && ['avatar', 'banner'].includes(b.slot))
    if (b.file)
      check(
        await one(
          'SELECT 1 FROM materials WHERE owner=? AND job IS NULL AND id=?',
          id,
          input(b.file, 40),
        ),
      )
    put(
      'UPDATE users SET profile=json_patch(profile,?) WHERE id=?',
      JSON.stringify({ [b.slot]: b.file || null }),
      id,
    )
    return true
  }
  if (op === 'client') {
    check(c.worker)
    await limit('invitation', 10, 3600000)
    const brief = {
      title: input(b.title, 120),
      price: number(b.price),
      deadline: future(b.deadline),
      result: input(b.result, 1200),
      criteria: input(b.criteria, 1200),
      rounds: number(b.rounds, 0, 10),
    }
    const key = await invitationKey(b.token),
      expires = Math.min(brief.deadline, now + 7 * 86400000)
    put(
      'INSERT INTO invitations(hash,owner,brief,expires,created) VALUES(?,?,?,?,?)',
      key,
      id,
      JSON.stringify(brief),
      expires,
      now,
    )
    event(0, id, 'invitation')
    return { expires }
  }
  if (op === 'cancelLink') {
    check(
      await one(
        'SELECT 1 FROM invitations WHERE hash=? AND owner=? AND job IS NULL',
        input(b.hash, 64),
        id,
      ),
    )
    put('UPDATE invitations SET revoked=1 WHERE hash=? AND owner=?', b.hash, id)
    return true
  }
  if (op === 'bookmark') {
    const pid = number(b.person)
    check(
      pid !== id &&
        (await one(
          "SELECT id FROM users WHERE id=? AND blocked=0 AND json_extract(profile,'$.listed')=1",
          pid,
        )),
    )
    put(
      b.remove
        ? 'DELETE FROM bookmarks WHERE owner=? AND specialist=?'
        : 'INSERT OR IGNORE INTO bookmarks VALUES(?,?)',
      id,
      pid,
    )
    return true
  }
  if (op === 'settings') {
    const patch = { muteAlerts: b.muteAlerts === true }
    if (c.worker)
      Object.assign(patch, {
        listed: b.listed === true,
        specialty: input(b.specialty, 100, 0),
        rate: number(b.rate, 0),
      })
    put('UPDATE users SET profile=json_patch(profile,?) WHERE id=?', JSON.stringify(patch), id)
    return true
  }
  if (op === 'support') {
    await limit('reported', 3, 3600000)
    put(
      'INSERT INTO reports(actor,job,worker,reason,stamp) VALUES(?,0,?,?,?)',
      id,
      id,
      input(b.text, 1200, 5),
      now,
    )
    event(0, id, 'reported')
    return true
  }
  if (op === 'role') {
    check(['user', 'seller'].includes(b.role))
    put("UPDATE users SET role=? WHERE id=? AND role!='admin'", b.role, id)
    return true
  }
  check(['signout', 'erase'].includes(op) && b.confirm === true)
  put('DELETE FROM sessions WHERE uid=?', id)
  if (op === 'erase') {
    check(!c.demo)
    check(
      !(await one(
        `SELECT 1 FROM orders WHERE seller=? UNION ALL SELECT 1 FROM applications WHERE worker=? UNION ALL SELECT 1 FROM charges WHERE uid=? UNION ALL SELECT 1 FROM deals WHERE worker=?`,
        id,
        id,
        id,
        id,
      )),
      'Аккаунт связан с заказами или оплатой. Обратитесь в поддержку.',
      409,
    )
    for (const table of ['alerts', 'saved', 'subscriptions', 'auth_codes'])
      put('DELETE FROM ' + table + ' WHERE uid=?', id)
    for (const table of ['materials', 'invitations', 'private_items', 'bookmarks'])
      put('DELETE FROM ' + table + ' WHERE owner=?', id)
    put('DELETE FROM bookmarks WHERE specialist=?', id)
    put('DELETE FROM notifications WHERE recipient=?', id)
    put('DELETE FROM receipts WHERE uid=?', id)
    const cloud = await one("SELECT name FROM pragma_table_info('users') WHERE name='subject'")
    const wipe = cloud ? "passhash=NULL,subject='removed:'||id" : 'pw=NULL'
    put(
      "UPDATE users SET name='Удалённый пользователь',blocked=1,email=NULL,bio='',skills='',profile='{}',salt=NULL," +
        wipe +
        ' WHERE id=?',
      id,
    )
  }
  return true
}

async function material(c) {
  const { id, op, write, q, b, one, put, now, limit, event, notify } = c
  const adding = op === 'material'
  check(write === (adding || op === 'removeFile'))
  const row = adding
    ? null
    : await one('SELECT * FROM materials WHERE id=?', input(write ? b.file : q.file, 40))
  check(adding || row, 'Файл недоступен', 404)
  const job = adding ? (b.job ? number(b.job) : null) : row.job
  const worker = adding ? (job ? number(b.worker) : id) : row.worker
  if (job) {
    const project = await one(
      `SELECT seller,a.applied,d.id deal,json_extract(a.reply,'$.state') state FROM orders o JOIN applications a ON a.job=o.id JOIN users s ON s.id=o.seller JOIN users w ON w.id=a.worker LEFT JOIN deals d ON d.job=o.id AND d.worker=a.worker WHERE o.id=? AND a.worker=? AND s.blocked=0 AND w.blocked=0`,
      job,
      worker,
    )
    check(project && [worker, project.seller].includes(id) && op !== 'showcase')
    if (adding)
      check(
        project.deal ||
          (project.applied && !['withdrawn', 'closed', 'lost', 'rejected'].includes(project.state)),
      )
    if (adding) {
      event(job, worker, 'file', { title: 'Добавлен материал' })
      notify(
        worker === id ? project.seller : worker,
        'Новый файл',
        'Откройте материалы проекта',
        roomURL(job, worker),
      )
    }
  } else if (!adding)
    check(
      row.owner === id ||
        (op === 'showcase' &&
          (await one(
            "SELECT id FROM users WHERE id=? AND blocked=0 AND json_extract(profile,'$.listed')=1",
            row.owner,
          ))),
    )
  if (!write) return { name: row.name, content: row.content, mime: row.mime }
  if (!adding) {
    check(row.owner === id)
    put('DELETE FROM materials WHERE id=? AND owner=?', row.id, id)
    if (!job)
      for (const slot of ['avatar', 'banner'])
        if (c.u[slot] === row.id)
          put(
            'UPDATE users SET profile=json_patch(profile,?) WHERE id=?',
            JSON.stringify({ [slot]: null }),
            id,
          )
    if (job) event(job, worker, 'removed', { title: 'Автор удалил файл' })
    return true
  }
  await limit('uploaded', 15)
  const name = input(b.name, 120),
    content = input(b.content, 1400000)
  check(
    /^[\p{L}\p{N} ()_.-]+$/u.test(name) &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(content) &&
      content.length % 4 === 0,
    'Проверьте имя и формат файла',
    422,
  )
  const raw = atob(content)
  check(raw.length <= 1048576, 'Лимит файла — 1 МБ', 413)
  const png =
    raw.startsWith('\x89PNG\r\n\x1a\n') &&
    raw.slice(12, 16) === 'IHDR' &&
    raw.slice(-8, -4) === 'IEND' &&
    /\.png$/i.test(name)
  const jpg = raw.startsWith('\xff\xd8\xff') && raw.endsWith('\xff\xd9') && /\.jpe?g$/i.test(name)
  const pdf = job && raw.startsWith('%PDF-') && raw.trimEnd().endsWith('%%EOF') && /\.pdf$/i.test(name)
  check(png || jpg || pdf, 'Нужен PNG, JPEG или PDF для проекта', 422)
  const quota = await one(
    'SELECT coalesce(sum(size),0) total,count(*) n FROM materials WHERE owner=?',
    id,
  )
  check(
    quota.total + raw.length <= 10 * 1048576 && quota.n < 40,
    'Удалите старые файлы. Лимит 40 файлов и 10 МБ.',
    413,
  )
  const file = crypto.randomUUID()
  put(
    'INSERT INTO materials VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    file,
    id,
    job,
    worker,
    name,
    png ? 'image/png' : jpg ? 'image/jpeg' : 'application/pdf',
    raw.length,
    content,
    now,
    job ? '' : input(b.caption, 600),
    job ? '' : input(b.technology, 150, 0),
  )
  event(0, id, 'uploaded')
  return { file }
}

async function startPrivate(c, w, brief, key = null) {
  const { id, one, now, put, event, notify } = c
  const job = (
    await one(
      "SELECT max(coalesce((SELECT seq FROM sqlite_sequence WHERE name='orders'),0),coalesce(max(id),0))+1 n FROM orders",
    )
  ).n
  const { title, price, deadline, result, criteria, rounds } = brief
  const details = {
    privateTo: w,
    version: 1,
    category: legacyCategory({ title, skills: '' }),
    format: 'remote',
    state: 'open',
    created: now,
    deadline,
    result,
    criteria,
  }
  put(
    'INSERT INTO orders(id,seller,title,description,budget,skills,details) VALUES(?,?,?,?,?,?,?)',
    job,
    id,
    title,
    result,
    price,
    '',
    JSON.stringify(details),
  )
  if (key) put('UPDATE invitations SET job=? WHERE hash=?', job, key)
  const offer = {
    author: key ? w : id,
    price,
    deadline,
    result,
    criteria,
    rounds,
    guarded: false,
    rate: 0,
    version: crypto.randomUUID(),
    orderVersion: 1,
  }
  saveReply(c, {
    job,
    worker: w,
    price,
    deadline,
    text: result,
    applied: 1,
    sent: now,
    state: 'offered',
    offer,
  })
  event(job, w, key ? 'joined' : 'serviceRequest', {
    title: key ? 'Клиент открыл проект' : 'Заказчик предложил условия по услуге',
    offer,
  })
  notify(w, key ? 'Клиент открыл проект' : 'Новый запрос по услуге', title, roomURL(job, w))
  return { job, worker: w }
}
