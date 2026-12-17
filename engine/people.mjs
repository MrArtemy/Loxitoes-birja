import {
  input,
  link,
  requireThat as check,
  number,
  dealSQL,
  dealData,
  terminal,
  unpack,
} from './core.mjs'
import { categories } from './search.mjs'

export async function people(c) {
  const { id, u, op, write, one, all, put, b, q, event, now } = c
  if (op === 'person' && !write) {
    const pid = number(+q.id)
    const p = unpack(
      await one(
        "SELECT id,name,bio,skills,role,profile FROM users WHERE id=? AND role!='admin' AND blocked=0",
        pid,
      ),
      'profile',
    )
    check(p, 'Профиль недоступен', 404)
    check(c.u || p.listed, 'Профиль закрыт', 404)
    const reviews = await all(
      `SELECT r.body,r.stamp,u.name FROM reviews r JOIN users u ON u.id=r.writer JOIN deals d ON d.id=r.deal JOIN orders o ON o.id=d.job WHERE target=? AND json_extract(o.details,'$.privateTo') IS NULL AND
 (r.stamp<=? OR (SELECT count(*) FROM reviews t WHERE t.deal=r.deal)=2) ORDER BY stamp DESC`,
      pid,
      now - 7 * 86400000,
    )
    const completed = (
      await one(
        "SELECT count(*) n FROM deals JOIN orders ON job=orders.id WHERE ? IN (seller,worker) AND status='completed'",
        pid,
      )
    ).n
    return {
      listed: !!p.listed,
      avatar: p.listed || id === pid ? p.avatar : null,
      banner: p.listed || id === pid ? p.banner : null,
      services: p.listed || id === pid ? p.services || [] : [],
      specialty: p.specialty,
      rate: p.rate,
      projects:
        p.listed || id === pid
          ? await all(
              'SELECT id,caption,technology,name FROM materials WHERE owner=? AND job IS NULL ORDER BY stamp DESC',
              pid,
            )
          : [],
      id: pid,
      name: p.name,
      role: p.role,
      bio: p.bio,
      skills: p.skills,
      portfolio: p.portfolio,
      exampleCategory: p.exampleCategory,
      available: p.available !== false,
      reviews,
      completed,
    }
  }
  check(write && !c.admin)
  if (op === 'profile') {
    const profile = {
      portfolio: link(b.portfolio),
      available: b.available === true,
      exampleCategory: categories.includes(b.exampleCategory) ? b.exampleCategory : '',
    }
    put(
      'UPDATE users SET name=?,bio=?,skills=?,profile=json_patch(profile,?) WHERE id=?',
      input(b.name, 70),
      input(b.bio, 1500, 0),
      c.worker ? input(b.skills, 200, 0) : u.skills || '',
      JSON.stringify(c.worker ? profile : {}),
      id,
    )
    return true
  }
  check(c.seller)
  if (b.action === 'hide' || (c.demo && ['on', 'off'].includes(b.action))) {
    put("UPDATE users SET profile=json_set(profile,'$.pro',?) WHERE id=?", b.action, id)
    event(0, 0, 'pro-' + b.action)
    return true
  }
  check(u.pro === 'on')
  if (op === 'csv') {
    const rows = (await all(dealSQL + ' WHERE o.seller=?', id))
      .map(dealData)
      .filter((d) => terminal.includes(d.status))
    const closed = await all(
      "SELECT id job,title FROM orders WHERE seller=? AND json_extract(details,'$.state')='closed'",
      id,
    )
    function cell(v) {
      let text = String(v ?? '').replace(/[\r\n\t]/g, ' ')
      if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text
      return '"' + text.replaceAll('"', '""') + '"'
    }
    event(0, 0, 'pro-csv')
    const labels = { completed: 'Принят', cancelled: 'Отмена', refunded: 'Возврат' }
    return [
      ['Номер', 'Заказ', 'Исполнитель', 'Цена', 'Статус'],
      ...[...rows, ...closed].map((d) => [
        d.job,
        d.title,
        d.specialist,
        d.price,
        labels[d.status] || 'Закрыт',
      ]),
    ]
      .map((row) => row.map(cell).join(';'))
      .join('\r\n')
  }
  if (c.demo && ['yes', 'no'].includes(b.action)) {
    put("UPDATE users SET profile=json_set(profile,'$.willing',?) WHERE id=?", b.action, id)
    event(0, 0, 'willing-' + b.action)
    return true
  }
  check(['note', 'brief'].includes(b.kind))
  const label = input(b.label, 120)
  if (b.kind === 'note' && !b.remove)
    check(
      /^\d+$/.test(label) &&
        (await one("SELECT id FROM users WHERE id=? AND role='user' AND blocked=0", +label)),
      'Исполнитель недоступен',
      422,
    )
  if (b.remove) put('DELETE FROM private_items WHERE owner=? AND kind=? AND label=?', id, b.kind, label)
  else {
    put('INSERT OR REPLACE INTO private_items VALUES(?,?,?,?)', id, b.kind, label, input(b.text, 1200))
    event(0, 0, 'pro-' + b.kind)
  }
  return true
}
