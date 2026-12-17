// Такой же интерфейс запросов и атомарных пачек, как у D1.
import { DatabaseSync } from 'node:sqlite'
export function connect(file) {
  const sql = new DatabaseSync(file)
  sql.exec('PRAGMA busy_timeout=5000')
  return {
    sql,
    prepare(query) {
      return {
        bind(...args) {
          const s = sql.prepare(query)
          return {
            first: () => s.get(...args) ?? null,
            all: () => ({ results: s.all(...args) }),
            run: () => {
              const r = s.run(...args)
              return { meta: { changes: r.changes, last_row_id: r.lastInsertRowid } }
            },
          }
        },
      }
    },
    batch(list) {
      sql.exec('BEGIN IMMEDIATE')
      try {
        const rows = list.map((x) => x.run())
        sql.exec('COMMIT')
        return rows
      } catch (e) {
        sql.exec('ROLLBACK')
        throw e
      }
    },
  }
}
