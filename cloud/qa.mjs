import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import app from './web/worker/index.js'
import panel from './admin/worker/index.js'
import assert from 'node:assert/strict'
const db = new DatabaseSync(':memory:')
db.exec(readFileSync('web/drizzle/0000_loxito.sql', 'utf8'))
db.exec(readFileSync('web/drizzle/0001_accounts.sql', 'utf8'))
db.exec(readFileSync('web/drizzle/0002_metrics.sql', 'utf8'))
const cookies = {}
const env = {
  LOXITO_SERVICE: 'local-test',
  DB: {
    prepare(q) {
      return {
        bind(...v) {
          const s = db.prepare(q)
          return {
            first: () => s.get(...v),
            all: () => ({ results: s.all(...v) }),
            run: () => {
              const { changes, lastInsertRowid } = s.run(...v)
              return { meta: { changes, last_row_id: lastInsertRowid } }
            },
          }
        },
      }
    },
    batch: (arr) => arr.map((x) => x.run()),
  },
}
global.fetch = (url, init) => app.fetch(new Request(url, init), env)
async function call(w, p, b, m = b ? 'POST' : 'GET', code = 200) {
  const headers = { 'content-type': 'application/json', origin: 'https://test.local' }
  if (w === 'admin') headers['oai-authenticated-user-id'] = w
  else if (cookies[w]) headers.cookie = cookies[w]
  let r = await (w === 'admin' ? panel : app).fetch(
    new Request('https://test.local' + p, {
      method: m,
      headers,
      body: b ? JSON.stringify(b) : undefined,
    }),
    env,
  )
  if (r.headers.has('set-cookie')) cookies[w] = r.headers.get('set-cookie').split(';')[0]
  const x = await r.json()
  assert.equal(r.status, code, p + JSON.stringify(x))
  return x
}
const s = 'seller',
  w = 'user'
for (const role of [s, w])
  await call(role, '/register', {
    role,
    name: role,
    email: role + '@example.com',
    password: 'Test-12345',
  })
await call(w, '/preferences', { term: 'example', min: 100 })
await call(s, '/orders', {
  title: 'Example',
  description: 'QA',
  phone: '+12025550142',
  skills: 'JS',
  budget: 1000,
})
assert.equal((await call(w, '/notifications')).unread, 1)
await call(w, '/orders/1/contact', null, 'GET', 403)
await call(w, '/orders/1/apply', {})
assert((await call(w, '/orders/1/contact')).phone)
assert.equal((await call(s, '/notifications')).unread, 1)
await call(s, '/contracts/1/2', { guarded: true, terms: 'Hello' })
const [{ version }] = await call(w, '/contracts')
await call(s, '/deals?job=1&worker=2', { accept: true, version }, 'POST', 409)
await call(w, '/deals?job=1&worker=2', { accept: true, version })
await call(s, '/deals/1/status', { status: 'frozen' }, 'PATCH')
await call(w, '/deals/1/status', { status: 'disputed' }, 'PATCH')
await call(s, '/admin/stats', null, 'GET', 404)
assert.equal((await call('admin', '/admin/stats')).disputes, 1)
await call('admin', '/deals/1/status', { status: 'completed' }, 'PATCH')
assert.equal((await call('admin', '/admin/stats')).commission, 70)

// Прямой контракт. Ставку задаёт сервер, пользователь не может её обнулить.
await call(s, '/orders', {
  title: 'Direct',
  description: 'QA',
  phone: '+12025550142',
  skills: 'CSS',
  budget: 10001,
})
await call(w, '/orders/2/apply', {})
await call(w, '/contracts/2/2', { guarded: false, terms: 'Direct', fee_rate: 0 })
const [offer] = await call(s, '/contracts')
assert.equal(offer.fee_rate, 2)
await call(s, '/deals?job=2&worker=2', { accept: true, version: offer.version })
await call(w, '/deals/2/messages', { body: 'Message' })
assert.equal((await call('admin', '/deals/2/messages'))[0].body, 'Message')
await call('other', '/register', {
  name: 'Other',
  role: w,
  email: 'another@example.com',
  password: 'Test-12345',
})
await call('other', '/deals/2/messages', null, 'GET', 403)
await call(w, '/deals/2/status', { status: 'submitted' }, 'PATCH')
await call(s, '/deals/2/status', { status: 'completed' }, 'PATCH')
assert.equal((await call(w, '/deals'))[0].payout, 9800.98)
await app.fetch(new Request('https://test.local/'), env)
const totals = await call('admin', '/admin/stats')
assert.equal(totals.week.length, 7)
assert.equal(totals.week[6].views, 1)
assert.equal(totals.commission, 270.02)
assert.equal(totals.completed, 2)
assert.equal(totals.responses, 2)
// Ранее согласованная прямая сделка сохраняет нулевую ставку.
db.exec('UPDATE deals SET fee_rate=NULL WHERE id=2')
assert.equal((await call(w, '/deals'))[0].fee, 0)
assert.equal((await call('admin', '/admin/stats')).commission, 70)
db.exec("UPDATE deals SET status='refunded' WHERE id=1")
assert.equal((await call('admin', '/admin/stats')).commission, 0)
assert.equal((await call(w, '/deals'))[1].fee, 0)
console.log('QA OK')
