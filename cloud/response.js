function asset(p) {
  const type =
    { css: 'text/css', html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml' }[
      p.split('.').pop()
    ] || 'text/html'
  return new Response(assets[p], {
    headers: {
      'content-type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  })
}
export default {
  async fetch(r, env) {
    try {
      return await route(r, env)
    } catch (e) {
      if (e instanceof Response) return e
      console.error(e.message)
      return json({ detail: 'Ошибка сервера. Повторите попытку.' }, 500)
    }
  },
}
