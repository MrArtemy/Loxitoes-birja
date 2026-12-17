// Локальный процесс без сетевого порта. Одна строка JSON — один запрос FastAPI.
import { createInterface } from 'node:readline'
import { market } from '../engine/core.mjs'
import { connect } from './sqlite.mjs'
const db = connect(process.argv[2])
// Локальный просмотр не выполняет финансовых операций.
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const [actor, op, params, body, demo] = JSON.parse(line)
    console.log(JSON.stringify([200, await market(db, actor, op, params, body, demo)]))
  } catch (e) {
    if (!e.status) console.error(e)
    console.log(JSON.stringify([e.status || 500, { detail: e.status ? e.message : 'Ошибка сервера' }]))
  }
}
