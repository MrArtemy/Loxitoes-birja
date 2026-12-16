const bytes = (s) => new TextEncoder().encode(s)
const hex = (arr) =>
  Array.from(new Uint8Array(arr), (n) => n.toString(16).padStart(2, '0')).join('')
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async (s) => hex(await crypto.subtle.digest('SHA-256', bytes(s)))
async function hashPassword(password, salt) {
  let data = bytes(password)
  // Web Crypto в Workers ограничивает число итераций за один вызов.
  for (let i = 0; i < 6; i++) {
    const key = await crypto.subtle.importKey('raw', data, 'PBKDF2', false, ['deriveBits'])
    data = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: bytes(salt + ':' + i), iterations: 100000, hash: 'SHA-256' },
      key,
      256,
    )
  }
  return hex(data)
}
function sessionReply(role, token = '') {
  const res = json(role)
  res.headers.set(
    'Set-Cookie',
    '__Host-loxito=' +
      token +
      '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' +
      (token ? 604800 : 0),
  )
  return res
}
const json = (data = null, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
function check(ok, msg = 'Нет доступа', status = 403) {
  if (!ok) throw json({ detail: msg }, status)
}
function list(s) {
  return [
    ...new Set(
      s
        .toLowerCase()
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ]
}
function score(j, u) {
  const tags = list(j.skills),
    missing = tags.filter((x) => !list(u.skills).includes(x))
  const count = tags.length - missing.length
  return {
    match_score: Math.min(100, Math.round((100 * count) / Math.max(1, tags.length))),
    missing: missing.join(', '),
    reason: 'Навыки ' + count + '/' + tags.length,
  }
}
async function route(r, env) {
  const url = new URL(r.url),
    p = url.pathname,
    m = r.method,
    h = r.headers
  if (m === 'GET' && assets[p]) {
    if (p === '/' || p.endsWith('.html')) {
      try {
        await env.DB.prepare(`INSERT INTO visits(day,views) VALUES(date('now'),1)
            ON CONFLICT(day) DO UPDATE SET views=views+1`).bind().run()
      } catch { console.warn('Не удалось записать просмотр') }
    }
    return asset(p)
  }
  const admin = Boolean(env.LOXITO_SERVICE && h.get('x-loxito-service') === env.LOXITO_SERVICE)
  const raw = (h.get('cookie') || '').match(/(?:^|; *)__Host-loxito=([a-f0-9]{64})(?:;|$)/)?.[1]
  const token = raw ? await digest(raw) : null
  const db = env.DB
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args)
  const one = (...a) => stmt(...a).first(),
    all = async (...a) => (await stmt(...a).all()).results
  const run = (...a) => stmt(...a).run()
  const u = admin
    ? { id: 0, name: 'Модератор', role: 'admin' }
    : token
      ? await one(
          'SELECT id,name,email,role,verified,blocked,bio,skills,rating FROM users JOIN sessions ON users.id=sessions.uid WHERE token=? AND expires>? AND NOT blocked',
          token,
          Date.now(),
        )
      : null
  // Единственный прежний профиль может установить пароль из своей активной сессии.
  const previous = h.get('oai-authenticated-user-id')
  const legacy =
    !u && previous && (p === '/activate' || p === '/me')
      ? await one(
          'SELECT id,email,role FROM users WHERE subject=? AND passhash IS NULL AND NOT blocked',
          previous,
        )
      : null
  if (m === 'GET' && p === '/me')
    return json(u || (legacy ? { legacy: true, email: legacy.email } : null))
  check(!u?.blocked, 'Доступ приостановлен')
  const id = u?.id || 0,
    seller = u?.role === 'seller',
    worker = u?.role === 'user'
  if (m !== 'GET') {
    check(
      admin ||
        (h.get('origin') === url.origin && h.get('content-type')?.startsWith('application/json')),
    )
    check(Number(h.get('content-length')) < 32000, 'Слишком много данных', 413)
  }
  const b = m === 'GET' ? {} : await r.json().catch(() => ({}))
  function field(k, n = 200) {
    const v = typeof b?.[k] === 'string' ? b[k].trim() : ''
    check(v && v.length <= n, 'Проверьте заполнение полей', 422)
    return v
  }
  if (m === 'POST' && p === '/logout') {
    if (token) await run('DELETE FROM sessions WHERE token=?', token)
    return sessionReply(null)
  }
  if (m === 'POST' && ['/register', '/login', '/activate'].includes(p)) {
    check(!u, 'Сначала выйдите из профиля', 409)
    const email = field('email', 254).toLowerCase(),
      pass = b.password
    check(
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) &&
        typeof pass === 'string' &&
        pass.length >= 8 &&
        pass.length <= 128 &&
        pass.trim(),
      'Укажите почту и пароль от 8 символов',
      422,
    )
    const now = Date.now(),
      ip = h.get('cf-connecting-ip')
    for (const key of [email, ...(ip ? [ip] : [])]) {
      const rate = await one(
        'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN until_time<? THEN 1 ELSE hits+1 END,until_time=CASE WHEN until_time<? THEN excluded.until_time ELSE until_time END RETURNING hits',
        await digest(key),
        now + 300000,
        now,
        now,
      )
      check(
        rate.hits <= (key === email ? 12 : 80),
        'Слишком много попыток. Подождите 5 минут.',
        429,
      )
    }
    let person = await one(
      'SELECT id,role,salt,passhash,blocked FROM users WHERE lower(email)=?',
      email,
    )
    if (p === '/activate') {
      check(legacy && person?.id === legacy.id)
      const salt = rand()
      const result = await run(
        'UPDATE users SET salt=?,passhash=? WHERE id=? AND passhash IS NULL',
        salt,
        await hashPassword(pass, salt),
        legacy.id,
      )
      check(result.meta.changes)
    } else if (p === '/register') {
      check(['seller', 'user'].includes(b.role))
      check(!person, 'Эта почта уже занята', 409)
      const salt = rand(),
        hash = await hashPassword(pass, salt)
      person = await one(
        'INSERT OR IGNORE INTO users(subject,email,name,role,salt,passhash) VALUES(?,?,?,?,?,?) RETURNING id,role',
        'mail:' + (await digest(email)),
        email,
        field('name', 70),
        b.role,
        salt,
        hash,
      )
      check(person, 'Эта почта уже занята', 409)
    } else {
      const candidate = await hashPassword(pass, person?.salt || rand())
      let mismatch = 0
      for (let i = 0; i < 64; i++)
        mismatch |= candidate.charCodeAt(i) ^ (person?.passhash || '').charCodeAt(i)
      check(person?.passhash && !person.blocked && !mismatch, 'Неверная почта или пароль', 401)
    }
    const sid = rand()
    await db.batch([
      stmt('DELETE FROM sessions WHERE expires<?', now),
      stmt('DELETE FROM limits WHERE until_time<?', now),
      stmt('INSERT INTO sessions VALUES(?,?,?)', await digest(sid), person.id, now + 604800000),
    ])
    return sessionReply(person.role, sid)
  }
  if (p === '/me' && m === 'DELETE') {
    check(u && !admin && b.confirm === true)
    const result = await db.batch([
      stmt(
        'DELETE FROM users WHERE id=? AND NOT EXISTS(SELECT 1 FROM orders WHERE seller=?) AND NOT EXISTS(SELECT 1 FROM applications WHERE worker=?) AND NOT EXISTS(SELECT 1 FROM deals WHERE worker=?)',
        id,
        id,
        id,
        id,
      ),
      ...['sessions', 'alerts', 'saved'].map((t) =>
        stmt(
          'DELETE FROM ' + t + ' WHERE uid=? AND NOT EXISTS(SELECT 1 FROM users WHERE id=?)',
          id,
          id,
        ),
      ),
    ])
    check(result[0].meta.changes, 'Сначала завершите работу с заказами', 409)
    return sessionReply(null)
  }
  if (p === '/preferences') {
    check(worker)
    if (m === 'POST') {
      if (b.job) {
        check(Number.isSafeInteger(b.job) && (await one('SELECT id FROM orders WHERE id=?', b.job)))
        await run(
          b.remove
            ? 'DELETE FROM saved WHERE uid=? AND job=?'
            : 'INSERT OR IGNORE INTO saved VALUES(?,?)',
          id,
          b.job,
        )
      } else {
        const term = field('term', 60).toLowerCase()
        if (b.remove) await run('DELETE FROM alerts WHERE uid=? AND term=?', id, term)
        else {
          check(
            Number.isInteger(b.min) && b.min >= 0 && b.min < 1e9,
            'Проверьте минимальную сумму',
            422,
          )
          check(
            (await one('SELECT count(*) n FROM alerts WHERE uid=?', id)).n < 20,
            'Можно сохранить до 20 подписок',
            422,
          )
          await run('INSERT OR REPLACE INTO alerts VALUES(?,?,?)', id, term, b.min)
        }
      }
    }
    return json({
      saved: (await all('SELECT job FROM saved WHERE uid=?', id)).map((x) => x.job),
      alerts: await all('SELECT term,min_budget FROM alerts WHERE uid=?', id),
    })
  }
  if (p === '/orders' && m === 'GET') {
    const rows = await all(
      `SELECT o.id,o.seller,o.title,o.budget,o.description,o.skills,u.name company,d.status,a.applied
   FROM orders o JOIN users u ON u.id=o.seller LEFT JOIN deals d ON d.job=o.id LEFT JOIN applications a ON a.job=o.id AND a.worker=?
   WHERE u.blocked=0 AND ${seller ? 'o.seller=?' : '(d.id IS NULL OR a.applied=1)'} ORDER BY o.id DESC LIMIT 300`,
      id,
      ...(seller ? [id] : []),
    )
    const people = seller
      ? await all(
          'SELECT a.job,u.id,u.name,u.skills,u.bio FROM applications a JOIN users u ON u.id=a.worker JOIN orders o ON o.id=a.job WHERE a.applied=1 AND o.seller=? AND NOT u.blocked',
          id,
        )
      : []
    return json(
      rows.map((j) =>
        seller
          ? { ...j, applicants: people.filter((x) => x.job === j.id) }
          : worker
            ? { ...j, ...score(j, u) }
            : j,
      ),
    )
  }
  check(u, 'Войдите на сайт', 401)
  if (p === '/me' && m === 'PATCH' && !admin) {
    await run(
      'UPDATE users SET name=?,skills=?,bio=? WHERE id=?',
      field('name', 70),
      worker ? field('skills') : '',
      String(b.bio || '').slice(0, 1500),
      id,
    )
    return json()
  }
  if (p === '/orders' && m === 'POST') {
    const phone = field('phone', 32).replace(/[ ()-]/g, '')
    check(seller)
    check(
      /^\+?\d{10,15}$/.test(phone) &&
        /^[1-9]\d{0,8}$/.test(b.budget) &&
        list(field('skills')).length,
      'Проверьте телефон, бюджет и навыки',
      422,
    )
    const title = field('title'),
      description = field('description', 3000)
    const result = await db.batch([
      stmt(
        'INSERT INTO orders(seller,title,description,budget,skills,phone) VALUES(?,?,?,?,?,?)',
        id,
        title,
        description,
        +b.budget,
        b.skills,
        phone,
      ),
      stmt(
        "INSERT INTO notifications(recipient,title,body,href) SELECT DISTINCT uid,'По вашей подписке',?,'/?project='||last_insert_rowid() FROM alerts WHERE min_budget<=? AND instr(?,term)>0",
        title,
        +b.budget,
        [title, b.skills, description, u.name].join(' ').toLowerCase(),
      ),
    ])
    return json(result[0].meta.last_row_id)
  }
  const [, section, num, op] = p.split('/'),
    n = Number(num)
  if (section === 'users') {
    if (p === '/users' && m === 'GET' && admin)
      return json(
        await all('SELECT id,name,email,role,verified,blocked FROM users ORDER BY id DESC'),
      )
    check(m === 'POST' && Number.isSafeInteger(n))
    if (op === 'verify') {
      check(admin)
      await run("UPDATE users SET verified=1 WHERE id=? AND role='user'", n)
    } else {
      check(admin && op === 'toggle-block')
      await db.batch([
        stmt('UPDATE users SET blocked=1-blocked WHERE id=?', n),
        stmt('DELETE FROM sessions WHERE uid=?', n),
      ])
    }
    return json()
  }
  if (p === '/notifications' && m === 'GET') {
    const items = await all(
      'SELECT id,title,body,href,sent,seen FROM notifications WHERE recipient=? ORDER BY id DESC LIMIT 50',
      id,
    )
    return json({
      uid: id,
      items,
      unread: (await one('SELECT count(*) n FROM notifications WHERE recipient=? AND seen=0', id))
        .n,
    })
  }
  if (p === '/notifications/read' && m === 'POST') {
    await run(
      'UPDATE notifications SET seen=1 WHERE recipient=? AND id' + (b.all ? '<=' : '=') + '?',
      id,
      +b.id,
    )
    return json()
  }
  if (p === '/contracts' && m === 'GET')
    return json(
      await all(
        `SELECT a.*,o.title,o.budget,o.seller,w.name specialist,s.name company FROM applications a
  JOIN orders o ON o.id=a.job JOIN users w ON w.id=a.worker JOIN users s ON s.id=o.seller WHERE ? IN (a.worker,o.seller) AND a.author IS NOT NULL AND NOT s.blocked AND NOT w.blocked AND NOT EXISTS(SELECT 1 FROM deals WHERE job=a.job)`,
        id,
      ),
    )
  if (section === 'orders' || section === 'contracts' || (p === '/deals' && m === 'POST')) {
    const job = section === 'deals' ? Number(url.searchParams.get('job')) : n
    const j = await one(
      'SELECT o.* FROM orders o JOIN users u ON u.id=o.seller WHERE o.id=? AND NOT u.blocked AND NOT EXISTS(SELECT 1 FROM deals WHERE job=o.id)',
      job,
    )
    check(j, 'Заказ уже закрыт или удалён', 409)
    const owner = j.seller === id
    // Пишем уведомление в той же транзакции только при изменении строки.
    const alert = (to, title, href) =>
      stmt(
        'INSERT INTO notifications(recipient,title,body,href) SELECT ?,?,?,? WHERE changes()>0',
        to,
        title,
        u.name + ' · ' + j.title,
        href,
      )
    if (section === 'orders') {
      if (op === 'contact' && m === 'GET') {
        check(
          worker &&
            (await one(
              'SELECT 1 FROM applications WHERE job=? AND worker=? AND applied=1',
              job,
              id,
            )),
        )
        return json({ phone: j.phone })
      }
      if (op === 'apply' && m === 'POST') {
        check(worker)
        await db.batch([
          stmt(
            'INSERT INTO applications(job,worker,applied) SELECT ?,?,1 WHERE EXISTS(SELECT 1 FROM orders WHERE id=?) AND NOT EXISTS(SELECT 1 FROM deals WHERE job=?) ON CONFLICT(job,worker) DO UPDATE SET applied=1 WHERE applied=0',
            job,
            id,
            job,
            job,
          ),
          alert(j.seller, 'Новый отклик', '/?responses=' + job),
        ])
        return json()
      }
      check(owner)
      if (op === 'match' && m === 'GET')
        return json(
          (
            await all(
              "SELECT id,name,skills,bio,verified,rating FROM users WHERE role='user' AND NOT blocked",
            )
          )
            .map((x) => ({ ...x, ...score(j, x) }))
            .sort((a, b) => b.match_score - a.match_score)
            .slice(0, 3),
        )
      if (m === 'DELETE') {
        await db.batch([
          stmt(
            'DELETE FROM orders WHERE id=? AND NOT EXISTS(SELECT 1 FROM deals WHERE job=?)',
            job,
            job,
          ),
          stmt(
            'DELETE FROM applications WHERE job=? AND NOT EXISTS(SELECT 1 FROM orders WHERE id=?)',
            job,
            job,
          ),
        ])
        return json()
      }
      check(false)
    }
    const w = Number(section === 'contracts' ? op : url.searchParams.get('worker')),
      to = owner ? w : j.seller
    check(
      m === 'POST' &&
        (owner || w === id) &&
        (await one("SELECT 1 FROM users WHERE id=? AND role='user' AND NOT blocked", w)),
    )
    if (section === 'contracts') {
      check(typeof b.guarded === 'boolean')
      const res = await db.batch([
        stmt(
          `INSERT INTO applications(job,worker,author,terms,guarded,fee_rate,version)
     SELECT ?,?,?,?,?,?,? WHERE (?=1 OR EXISTS(SELECT 1 FROM applications WHERE job=? AND worker=? AND applied=1))
     AND NOT EXISTS(SELECT 1 FROM deals WHERE job=?) AND EXISTS(SELECT 1 FROM orders WHERE id=?)
     ON CONFLICT(job,worker) DO UPDATE SET author=excluded.author,terms=excluded.terms,guarded=excluded.guarded,fee_rate=excluded.fee_rate,version=excluded.version WHERE author IS NULL`,
          job,
          w,
          id,
          field('terms', 3000),
          +b.guarded,
          b.guarded ? 7 : 2,
          crypto.randomUUID(),
          +owner,
          job,
          w,
          job,
          job,
        ),
        alert(to, 'Новый контракт', '/contract.html?job=' + job + '&worker=' + w),
      ])
      check(res[0].meta.changes, 'Предложение уже отправлено или недоступно', 409)
      return json()
    }
    const version = field('version')
    if (b.decline) {
      await db.batch([
        stmt(
          'UPDATE applications SET author=NULL,version=NULL,terms=NULL,fee_rate=NULL,guarded=NULL WHERE job=? AND worker=? AND version=? AND NOT EXISTS(SELECT 1 FROM deals WHERE job=?)',
          job,
          w,
          version,
          job,
        ),
        alert(to, 'Предложение закрыто', '/'),
      ])
      return json()
    }
    check(b.accept === true)
    const res = await db.batch([
      stmt(
        `INSERT OR IGNORE INTO deals(job,worker,status,guarded,terms,fee_rate)
   SELECT job,worker,CASE WHEN guarded THEN 'created' ELSE 'in_progress' END,guarded,terms,fee_rate FROM applications WHERE job=? AND worker=? AND version=? AND author!=?`,
        job,
        w,
        version,
        id,
      ),
      stmt(
        "INSERT INTO notifications(recipient,title,body,href) SELECT ?,'Контракт принят',?,'/deal.html?id='||last_insert_rowid() WHERE changes()>0",
        to,
        u.name + ' · ' + j.title,
      ),
    ])
    check(res[0].meta.changes, 'Контракт уже закрыт или устарел', 409)
    return json(res[0].meta.last_row_id)
  }
  if (p === '/admin/stats' && admin) {
    const totals = await one(`SELECT (SELECT count(*) FROM users WHERE role!='admin') users,
        (SELECT count(*) FROM orders) orders,
        (SELECT count(*) FROM applications WHERE applied=1) responses,
        count(*) deals,total(status='completed') completed,total(status='disputed') disputes,
        total(status='refunded') refunds,
        total(budget) FILTER(WHERE guarded AND status IN ('frozen','in_progress','disputed')) escrow,
        total(budget) FILTER(WHERE status='completed') turnover,
        round(total(budget*coalesce(fee_rate,7*guarded)) FILTER(WHERE status='completed')/100.0,2) commission
        FROM deals JOIN orders ON job=orders.id`)
    const week = await all(`WITH RECURSIVE week(day) AS (
          SELECT date('now','-6 day') UNION ALL SELECT date(day,'+1 day') FROM week WHERE day<date('now')
        ) SELECT day,coalesce(views,0) views FROM week LEFT JOIN visits USING(day) ORDER BY day`)
    return json({ ...totals, week })
  }
  if (section === 'deals') {
    const rows = await all(
      `SELECT d.*,o.title,o.seller,o.budget,w.name specialist,s.name company,CASE WHEN d.status='refunded' THEN 0 ELSE o.budget*coalesce(d.fee_rate,7*d.guarded)/100.0 END fee,
 CASE WHEN d.status='refunded' THEN 0 ELSE o.budget*(100-coalesce(d.fee_rate,7*d.guarded))/100.0 END payout FROM deals d JOIN orders o ON d.job=o.id JOIN users w ON w.id=d.worker JOIN users s ON s.id=o.seller WHERE ? OR ? IN (seller,worker) ORDER BY d.id DESC`,
      +admin,
      id,
    )
    if (p === '/deals' && m === 'GET') return json(rows)
    const d = rows.find((x) => x.id === n)
    check(d)
    if (op === 'messages') {
      if (m === 'GET')
        return json(
          await all(
            "SELECT author,coalesce(name,'Модератор') name,body,sent FROM messages LEFT JOIN users ON author=users.id WHERE deal=? ORDER BY messages.id",
            n,
          ),
        )
      check(m === 'POST')
      await run('INSERT INTO messages(deal,author,body) VALUES(?,?,?)', n, id, field('body', 2000))
      return json()
    }
    check(op === 'status' && m === 'PATCH')
    const s = d.status,
      t = b.status
    const valid = admin
      ? s === 'disputed' && ['completed', 'refunded'].includes(t)
      : (d.guarded && ['frozen', 'in_progress'].includes(s) && t === 'disputed') ||
        (seller && s === 'created' && t === 'frozen') ||
        (worker && s === 'frozen' && t === 'in_progress') ||
        (worker && s === 'in_progress' && t === 'submitted') ||
        (seller && s === 'in_progress' && d.submitted && t === 'completed')
    check(valid, 'Переход недоступен', 409)
    check(
      (
        await run(
          'UPDATE deals SET status=?,submitted=? WHERE id=? AND status=?',
          t === 'submitted' ? s : t,
          t === 'submitted' ? 1 : d.submitted,
          n,
          s,
        )
      ).meta.changes,
      'Статус изменился',
      409,
    )
    return json()
  }
  return json({ detail: 'Страница не найдена' }, 404)
}
