const json = (data = null, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
function check(ok, msg = 'Нет доступа', status = 403) {
  if (!ok) throw json({ detail: msg }, status)
}

async function route(r, env) {
  const url = new URL(r.url),
    p = url.pathname
  if (r.method === 'GET' && assets[p]) return asset(p)
  const subject = r.headers.get('oai-authenticated-user-id')
  const allow = (key) =>
    (env[key] || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .includes(subject)
  // Режим единственного владельца допустим только при закрытом доступе Sites.
  const owner =
    allow('LOXITO_OWNERS') ||
    (env.LOXITO_OWNER_ONLY === '1' && !env.LOXITO_OWNERS && !env.LOXITO_MODERATORS)
  check(subject && env.LOXITO_SERVICE && (owner || allow('LOXITO_MODERATORS')))
  if (!owner) check(p !== '/api/step')

  if (r.method !== 'GET')
    check(
      r.headers.get('origin') === url.origin &&
        r.headers.get('content-type')?.startsWith('application/json'),
    )
  check(/^\/(me|api\/(summary|pulse|admin|moderate|room|message|seen|step|read))$/.test(p))
  const res = await fetch('https://loxito.gleamingcrumb32.chatgpt.site' + p + url.search, {
    method: r.method,
    headers: {
      'x-loxito-scope': owner ? 'owner' : 'moderator',
      'x-loxito-actor': subject,
      'x-loxito-service': env.LOXITO_SERVICE,
      'Content-Type': 'application/json',
    },
    body: r.method === 'GET' ? undefined : await r.text(),
    redirect: 'error',
  })
  return json(await res.json(), res.status)
}
