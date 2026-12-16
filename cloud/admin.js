const json = (data = null, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
function check(ok, msg = 'Нет доступа', status = 403) {
  if (!ok) throw json({ detail: msg }, status)
}

async function route(r, env) {
  const url = new URL(r.url),
    p = url.pathname
  if (r.method === 'GET' && assets[p]) return asset(p)
  check(r.headers.get('oai-authenticated-user-id') && env.LOXITO_SERVICE)
  if (r.method !== 'GET')
    check(
      r.headers.get('origin') === url.origin &&
        r.headers.get('content-type')?.startsWith('application/json'),
    )
  check(
    /^\/(me|users(\/\d+\/(verify|toggle-block))?|admin\/stats|deals(\/\d+\/(status|messages))?)$/.test(
      p,
    ),
  )
  const res = await fetch('https://loxito.gleamingcrumb32.chatgpt.site' + p, {
    method: r.method,
    headers: { 'x-loxito-service': env.LOXITO_SERVICE, 'Content-Type': 'application/json' },
    body: r.method === 'GET' ? undefined : await r.text(),
    redirect: 'error',
  })
  return json(await res.json(), res.status)
}
