import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import app from './web/worker/index.js'
import panel from './admin/worker/index.js'
import assert from 'node:assert/strict'
const db = new DatabaseSync(':memory:')
db.exec(readFileSync('web/drizzle/0000_loxito.sql', 'utf8'))
db.exec(readFileSync('web/drizzle/0001_accounts.sql', 'utf8'))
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
console.log('QA OK')
