function asset(p, rendered) {
  const type =
    { css: 'text/css', html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml' }[
      p.split('.').pop()
    ] || 'text/html'
  return new Response(rendered || assets[p], {
    headers: {
      ...(!rendered && (p.endsWith('.html') || assets['/admin.html'])
        ? { 'X-Robots-Tag': 'noindex' }
        : {}),
      'content-type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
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
