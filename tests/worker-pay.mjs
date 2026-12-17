// Проверяем сборку, включая обработчик расписания. Запросы наружу исключены.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { connect } from '../backend/sqlite.mjs'
import worker from '../cloud/web/worker/index.js'
const DB = connect(':memory:')
const folder = new URL('../cloud/web/drizzle/', import.meta.url)
for (const m of JSON.parse(readFileSync(new URL('meta/_journal.json', folder))).entries)
  DB.sql.exec(readFileSync(new URL(m.tag + '.sql', folder), 'utf8'))
const origin = 'https://store.example.org'
const env = {
  DB,
  PRO_ENABLED: '1',
  PRO_RECURRING: '1',
  BANK_MERCHANT: '123456',
  BANK_SERVICE: {
    fetch: async () => {
      throw Error('unexpected bank request')
    },
  },
  BANK_PAY_ORIGIN: 'https://pay.example.org',
  PRO_ORIGIN: origin,
}
const ledger = new Map()
globalThis.fetch = async () => {
  throw Error('unexpected public network call')
}
env.BANK_SERVICE.fetch = async (url, options) => {
  const base = 'https://bank.internal/invoices'
  assert.equal(options.headers['X-Merchant'], env.BANK_MERCHANT)
  if (options.method === 'POST') {
    assert.equal(url, base)
    const { amount, metadata, payment_method_id } = JSON.parse(options.body)
    assert.equal(metadata.order, options.headers['Idempotence-Key'])
    const id = metadata.order
    if (payment_method_id) assert.equal(payment_method_id, 'saved')
    const p = {
      id,
      amount,
      metadata,
      recipient: { account_id: env.BANK_MERCHANT },
      status: payment_method_id ? 'succeeded' : 'pending',
      paid: !!payment_method_id,
      test: false,
      confirmation: { confirmation_url: 'https://pay.example.org/pay' },
      payment_method: { id: 'saved', saved: true },
    }
    ledger.set(id, p)
    return Response.json(p)
  }
  assert.equal(url, base + '/' + url.split('/').pop())
  return Response.json(ledger.get(url.split('/').pop()))
}
let cookie = ''
async function call(path, body, expected = 200) {
  const headers = path.startsWith('/payments/')
    ? {}
    : { cookie, origin, 'content-type': 'application/json' }
  const res = await worker.fetch(
    new Request(origin + path, {
      headers,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify({ ...body, nonce: crypto.randomUUID() }) : undefined,
    }),
    env,
  )
  const data = await res.json()
  assert.equal(res.status, expected, JSON.stringify(data))
  if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
  return data
}
await call('/register', {
  name: 'Ирина',
  email: 'seller@example.org',
  role: 'seller',
  password: 'Example-1234',
})
const path = '/api/billing'
assert.equal(
  (await call(path, { action: 'checkout', agree: true, price: 490, auto: true })).url,
  'https://pay.example.org/pay',
)
const p = [...ledger.values()][0]
const again = await call(path, { action: 'checkout', agree: true, price: 490, auto: true })
assert.equal(again.invoice, p.metadata.order)
assert.equal(again.amount, 49000)
assert.equal((await call(path)).history[0].ref, again.invoice)
assert.equal(ledger.size, 1)
const event = { event: 'payment.succeeded', object: { id: p.id } }
await call('/payments/webhook', event)
assert.equal((await call(path)).active, false)
Object.assign(p, { status: 'succeeded', paid: true })
await call('/payments/webhook', event)
assert.equal((await call(path)).automatic, true)
DB.sql.exec('UPDATE subscriptions SET until_ms=1')
await call('/payments/tick', {}, 403)
await worker.scheduled({}, env)
assert.equal(ledger.size, 2)
assert.equal((await call(path)).active, true)
await call(path, { action: 'stop' })
DB.sql.exec('UPDATE subscriptions SET until_ms=1')
await worker.scheduled({}, env)
assert.equal(ledger.size, 2)
// Ответ на создание потерян, восстанавливаем связь по проверенным метаданным.
DB.sql.prepare("UPDATE charges SET state='creating',provider_id=NULL WHERE provider_id=?").run(p.id)
await call('/payments/webhook', {
  event: 'payment.succeeded',
  object: { id: p.id, metadata: p.metadata },
})
assert.equal(DB.sql.prepare('SELECT provider_id FROM charges WHERE ref=?').get(p.id).provider_id, p.id)
assert.equal((await call(path)).automatic, false)
console.log('PASS Worker · покупка, webhook, расписание, повторное списание, отмена')
await call('/access', { purpose: 'email', action: 'request' }, 503)
let last
env.MAIL_SERVICE = {
  fetch: async (url, init) => {
    last = JSON.parse(init.body)
    return Response.json(true)
  },
}
await call('/access', { purpose: 'email', action: 'request' })
await call('/access', { purpose: 'email', action: 'confirm', token: last.token })
await call('/access', { purpose: 'email', action: 'confirm', token: last.token }, 422)
assert.equal((await call('/api/summary')).me.emailConfirmed, 1)
await call('/access', { purpose: 'reset', action: 'request', email: 'seller@example.org' })
await call('/access', {
  purpose: 'reset',
  action: 'confirm',
  token: last.token,
  password: 'Local-reset-123',
})
assert.equal(await call('/me'), null)
await call('/login', { email: 'seller@example.org', password: 'Local-reset-123' })
await call('/api/erase', { confirm: true }, 409)
console.log('PASS Worker · почтовый адаптер, одноразовый код, отзыв сессии, защита истории оплат')
