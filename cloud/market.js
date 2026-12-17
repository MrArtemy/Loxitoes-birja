const bytes = (s) => new TextEncoder().encode(s)
const hex = (arr) => Array.from(new Uint8Array(arr), (n) => n.toString(16).padStart(2, '0')).join('')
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
async function route(r, env) {
  const url = new URL(r.url),
    p = url.pathname,
    m = r.method,
    h = r.headers
  if (m === 'GET' && (['/robots.txt', '/sitemap.xml'].includes(p) || /^\/(jobs|specialist)\//.test(p))) {
    try {
      const data = await market(env.DB, null, 'discovery', { path: p, origin: url.origin }, null)
      if (data.text)
        return new Response(data.text, { headers: { 'content-type': data.type + '; charset=utf-8' } })
      const html = assets[data.page]
        .replace(/<title>[\s\S]*?<\/head>/, () => data.head + '</head>')
        .replace('Загрузка…', () => data.body)
      return asset(data.page, html)
    } catch (e) {
      if (e.status === 404) return json(null, 404)
      throw e
    }
  }
  if (m === 'GET' && assets[p]) {
    if (p === '/' || p.endsWith('.html')) {
      try {
        await env.DB.prepare(
          `INSERT INTO visits(day,views) VALUES(date('now'),1)
            ON CONFLICT(day) DO UPDATE SET views=views+1`,
        )
          .bind()
          .run()
      } catch {
        console.warn('Не удалось записать просмотр')
      }
    }
    return asset(p)
  }
  if (p === '/payments/webhook' && m === 'POST') {
    if (Number(h.get('content-length')) > 48000) return json(null, 413)
    try {
      await billing(env.DB, env).hook(await r.json())
      return json({ ok: true })
    } catch {
      return json(null, 503)
    }
  }
  if (p === '/payments/tick' && m === 'POST') {
    check(env.PRO_CRON_SECRET && h.get('authorization') === 'Bearer ' + env.PRO_CRON_SECRET)
    await billing(env.DB, env).tick()
    return json({ ok: true })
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
    ? {
        id: 0,
        name: 'Модератор',
        role: 'admin',
        scope: h.get('x-loxito-scope'),
        staffId: await digest(h.get('x-loxito-actor') || ''),
      }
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
      admin || (h.get('origin') === url.origin && h.get('content-type')?.startsWith('application/json')),
    )
    check(
      Number(h.get('content-length')) < (p === '/api/material' ? 1450000 : 32000),
      'Слишком много данных',
      413,
    )
  }
  const b = m === 'GET' ? {} : await r.json().catch(() => ({}))
  function field(k, n = 200) {
    const v = typeof b?.[k] === 'string' ? b[k].trim() : ''
    check(v && v.length <= n, 'Проверьте заполнение полей', 422)
    return v
  }
  if (p === '/access' && m === 'GET') return json({ mail: !!env.MAIL_SERVICE?.fetch })
  if (p === '/access' && m === 'POST') {
    check(
      !admin && (b?.purpose === 'backup' || env.MAIL_SERVICE?.fetch),
      'Доставка писем пока не подключена',
      503,
    )
    const purpose = field('purpose'),
      now = Date.now()
    if (purpose === 'backup' && b.action === 'request') {
      check(u)
      const rate = await one(
        'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN until_time<? THEN 1 ELSE hits+1 END,until_time=CASE WHEN until_time<? THEN excluded.until_time ELSE until_time END RETURNING hits',
        'backup:' + id,
        now + 300000,
        now,
        now,
      )
      check(rate.hits <= 6, 'Повторите через пять минут', 429)
      const row = await one('SELECT salt,passhash FROM users WHERE id=? AND blocked=0', id)
      check(
        row?.passhash && (await hashPassword(field('password', 128), row.salt)) === row.passhash,
        'Неверный пароль',
        401,
      )
      const code = rand()
      const results = await db.batch([
        stmt(
          "DELETE FROM auth_codes WHERE uid=? AND purpose='backup' AND EXISTS(SELECT 1 FROM sessions WHERE token=? AND uid=?)",
          id,
          token,
          id,
        ),
        stmt(
          "INSERT INTO auth_codes SELECT ?,uid,'backup',? FROM sessions WHERE token=? AND uid=? AND expires>?",
          await digest(code),
          now + 31536000000,
          token,
          id,
          Date.now(),
        ),
      ])
      check(results[1].meta.changes === 1, 'Войдите снова', 401)
      return json({ code })
    }
    check(['reset', 'email', 'backup'].includes(purpose) && (purpose !== 'email' || u))
    if (b.action === 'request') {
      const email = purpose === 'email' ? u.email : field('email', 254).toLowerCase()
      for (const key of [email, h.get('cf-connecting-ip') || 'shared']) {
        const rate = await one(
          'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN until_time<? THEN 1 ELSE hits+1 END,until_time=CASE WHEN until_time<? THEN excluded.until_time ELSE until_time END RETURNING hits',
          await digest('mail:' + key),
          now + 300000,
          now,
          now,
        )
        check(rate.hits <= (key === email ? 4 : 40), 'Повторите через пять минут', 429)
      }
      const person = await one(
        "SELECT id FROM users WHERE lower(email)=? AND blocked=0 AND role!='admin'",
        email,
      )
      if (person) {
        const code = rand()
        await db.batch([
          stmt(
            'DELETE FROM auth_codes WHERE (uid=? AND purpose=?) OR expires<=?',
            person.id,
            purpose,
            now,
          ),
          stmt(
            'INSERT INTO auth_codes VALUES(?,?,?,?)',
            await digest(code),
            person.id,
            purpose,
            now + 900000,
          ),
        ])
        const response = await env.MAIL_SERVICE.fetch('https://mail.internal/code', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, purpose, token: code }),
        })
        check(response.ok, 'Сервис почты временно недоступен', 503)
      }
      return json(true)
    }
    check(b.action === 'confirm')
    const key = await digest(field('token'))
    const record = await one(
      'SELECT uid FROM auth_codes WHERE hash=? AND purpose=? AND expires>?',
      key,
      purpose,
      now,
    )
    check(record, 'Код истёк или неверен. Запросите новый.', 422)
    const uid = record.uid,
      salt = rand()
    if (purpose === 'email') check(uid === id)
    const pass = purpose !== 'email' ? field('password', 128) : null
    check(!pass || pass.length >= 8, 'Минимум 8 символов', 422)
    const changes = pass
      ? [
          stmt(
            'UPDATE users SET salt=?,passhash=? WHERE id=?',
            salt,
            await hashPassword(pass, salt),
            uid,
          ),
          stmt('DELETE FROM sessions WHERE uid=?', uid),
          stmt('DELETE FROM auth_codes WHERE uid=?', uid),
        ]
      : [stmt("UPDATE users SET profile=json_set(profile,'$.emailConfirmed',1) WHERE id=?", uid)]
    try {
      await run('INSERT INTO revision(value) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM revision)')
      await db.batch([
        stmt(
          'UPDATE revision SET value=CASE WHEN EXISTS(SELECT 1 FROM auth_codes WHERE hash=? AND uid=? AND expires>?) THEN value+1 ELSE -1 END',
          key,
          uid,
          Date.now(),
        ),
        stmt('DELETE FROM auth_codes WHERE hash=?', key),
        ...changes,
      ])
    } catch {
      throw json({ detail: 'Код уже использован или истёк' }, 409)
    }
    return json(true)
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
      check(rate.hits <= (key === email ? 12 : 80), 'Слишком много попыток. Подождите 5 минут.', 429)
    }
    let person = await one('SELECT id,role,salt,passhash,blocked FROM users WHERE lower(email)=?', email)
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
    try {
      await market(db, u, 'erase', {}, { confirm: true, nonce: crypto.randomUUID() }, false, env)
    } catch (e) {
      if (e.status) throw json({ detail: e.message }, e.status)
      throw e
    }
    return sessionReply(null)
  }
  if (p === '/orders' && m === 'GET') return json((await market(db, null, 'feed', {}, null)).rows)
  if (p.startsWith('/api/') && ['GET', 'POST'].includes(m)) {
    try {
      if (m === 'POST') check(b && typeof b === 'object', 'Некорректное тело запроса', 422)
      return json(
        await market(
          db,
          u,
          p.slice(5),
          Object.fromEntries(url.searchParams),
          m === 'POST' ? b : null,
          false,
          env,
        ),
      )
    } catch (error) {
      if (error.status) throw json({ detail: error.message }, error.status)
      throw error
    }
  }
  throw json({ detail: 'Адрес устарел' }, 404)
}
