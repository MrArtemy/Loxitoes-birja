// В аналитику передаём только события без текстов, контактов и имён.
export async function metrics(c) {
  if (c.demo) return null
  const { all, now } = c,
    day = 86400000
  const jobs =
    await all(`SELECT o.id,o.seller,json_extract(o.details,'$.created') start,json_extract(o.details,'$.assisted') assisted,
 d.status,json_extract(d.agreement,'$.startedAt') agreed,json_extract(d.agreement,'$.finished') finish
 FROM orders o JOIN users u ON o.seller=u.id LEFT JOIN deals d ON d.job=o.id LEFT JOIN users w ON d.worker=w.id
 WHERE u.role!='admin' AND json_extract(o.details,'$.privateTo') IS NULL AND coalesce(json_extract(o.details,'$.spam'),0)=0
 AND coalesce(json_extract(u.profile,'$.staff'),0)=0 AND coalesce(json_extract(w.profile,'$.staff'),0)=0 AND json_extract(o.details,'$.created') IS NOT NULL`)
  const attempts =
    await all(`SELECT t.job,t.worker,t.stamp,json_extract(t.payload,'$.suitable') suitable,
 (SELECT min(e.stamp) FROM timeline e WHERE e.job=t.job AND e.worker=t.worker AND e.actor=o.seller AND e.id>t.id
 AND e.kind IN ('message','reject','offer','accept','decline')) response
 FROM timeline t JOIN orders o ON t.job=o.id JOIN users u ON u.id=t.worker WHERE t.kind='applied' AND coalesce(json_extract(u.profile,'$.staff'),0)=0`)
  const ids = new Set(jobs.map((j) => j.id))
  const mature = jobs.filter((j) => now - j.start >= day)
  const times = mature
    .map((j) =>
      Math.min(...attempts.filter((a) => a.job === j.id && a.suitable).map((a) => a.stamp - j.start)),
    )
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const answers = attempts.filter((a) => ids.has(a.job) && now - a.stamp >= 2 * day)
  const first = new Map()
  for (const j of jobs)
    if (j.status === 'completed' && j.finish)
      first.set(j.seller, Math.min(first.get(j.seller) || Infinity, j.finish))
  const returning = [...first].filter(([, at]) => now - at >= 30 * day)
  const cohort = jobs.filter((j) => now - j.start >= 30 * day)
  const mid = Math.floor(times.length / 2)
  const pro = await all(
    `SELECT kind,count(distinct actor) n FROM timeline JOIN users ON actor=users.id WHERE coalesce(json_extract(profile,'$.staff'),0)=0 AND ( kind LIKE 'pro-%' OR kind LIKE 'willing-%') GROUP BY kind`,
  )
  return {
    rows: [
      ['Подходящий отклик за сутки', times.filter((t) => t <= day).length, mature.length],
      [
        'Личный ответ за 48 часов',
        answers.filter((a) => a.response && a.response - a.stamp <= 2 * day).length,
        answers.length,
      ],
      [
        'Контракт за 30 дней',
        cohort.filter((j) => j.agreed && j.agreed - j.start <= 30 * day).length,
        cohort.length,
      ],
      [
        'Приёмка за 30 дней',
        cohort.filter((j) => j.status === 'completed' && j.finish && j.finish - j.start <= 30 * day)
          .length,
        cohort.length,
      ],
      [
        'Повтор за 30 дней',
        returning.filter(([id, t]) =>
          jobs.some((j) => j.seller === id && j.start > t && j.start <= t + 30 * day),
        ).length,
        returning.length,
      ],
    ],
    median: times.length ? (times[mid] + times[Math.floor((times.length - 1) / 2)]) / 120000 : null,
    n: times.length,
    pro,
    weekly: [false, true].map(
      (flag) =>
        jobs.filter(
          (j) => !!j.assisted === flag && j.status === 'completed' && j.finish >= now - 7 * day,
        ).length,
    ),
  }
}
