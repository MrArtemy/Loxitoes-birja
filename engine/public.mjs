// Карта сайта и открытые карточки используют тот же источник данных, что поиск.
import { requireThat as check } from './core.mjs'
const xmlEscape = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export async function discovery(c) {
  const { q, one, all, now } = c
  const path = q.path || ''
  const origin = xmlEscape(q.origin)
  if (path === '/robots.txt')
    return {
      type: 'text/plain',
      text:
        'User-agent: *\nDisallow: /api/\nDisallow: /contract.html\nDisallow: /deal.html\nDisallow: /profile.html\nSitemap: ' +
        origin +
        '/sitemap.xml\n',
    }
  const jobSQL = `FROM orders o JOIN users u ON u.id=o.seller LEFT JOIN deals d ON d.job=o.id WHERE u.blocked=0 AND d.id IS NULL AND json_extract(o.details,'$.privateTo') IS NULL AND coalesce(json_extract(o.details,'$.state'),'open')='open' AND coalesce(json_extract(o.details,'$.archived'),0)=0 AND coalesce(json_extract(o.details,'$.spam'),0)=0 AND coalesce(json_extract(o.details,'$.deadline'),4102444800000)>?`
  const personSQL = "FROM users WHERE blocked=0 AND role!='admin' AND json_extract(profile,'$.listed')=1"
  if (path === '/sitemap.xml') {
    const links = [
      '/',
      ...(await all('SELECT o.id ' + jobSQL + ' LIMIT 24000', now)).map((x) => '/jobs/' + x.id),
      ...(await all('SELECT id ' + personSQL + ' LIMIT 24000')).map((x) => '/specialist/' + x.id),
    ]
    return {
      type: 'application/xml',
      text:
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        links.map((x) => '<url><loc>' + origin + x + '</loc></url>').join('') +
        '</urlset>',
    }
  }
  const m = path.match(/^\/(jobs|specialist)\/([1-9]\d{0,8})$/)
  check(m, 'Страница не найдена', 404)
  const job = m[1] === 'jobs'
  const item = job
    ? await one('SELECT o.title,o.description,o.budget ' + jobSQL + ' AND o.id=?', now, +m[2])
    : await one('SELECT name title,bio description,skills ' + personSQL + ' AND id=?', +m[2])
  check(item, 'Страница недоступна', 404)
  const title = xmlEscape(item.title),
    desc = xmlEscape(
      (job ? item.budget + ' ₽ · ' : item.skills + ' · ') + (item.description || ''),
    ).slice(0, 240)
  return {
    page: job ? '/order.html' : '/profile.html',
    head:
      '<title>' +
      title +
      ' · Loxito</title><link rel="canonical" href="' +
      origin +
      path +
      '"><meta name="description" content="' +
      desc +
      '"><meta property="og:title" content="' +
      title +
      '"><meta property="og:description" content="' +
      desc +
      '"><meta property="og:url" content="' +
      origin +
      path +
      '">',
    body: '<h1>' + title + '</h1><p>' + desc + '</p>',
  }
}
