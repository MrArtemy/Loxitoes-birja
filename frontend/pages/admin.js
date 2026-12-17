const operations = {
  block: 'Заблокировать',
  unblock: 'Разблокировать',
  resolve: 'Ответить',
  spam: 'Исключить спам',
  restore: 'Восстановить',
  assisted: 'С помощью команды',
  verify: 'Подтвердить',
}
const moderate = (action, id) => btn(operations[action], 'moderate:' + action + ':' + id)
const metric = (title, value) => view('metric', { title, value })
const adminDeal = (d) =>
  d.restricted
    ? '<div class="card row"><span>№ ' +
      d.id +
      ' · ' +
      states[d.status] +
      '</span><small>Диалог закрыт</small></div>'
    : '<a class="card row" href="/deal.html?id=' +
      d.id +
      '"><div><small>№ ' +
      d.id +
      ' · ' +
      states[d.status] +
      '</small><h3>' +
      esc(d.title) +
      '</h3>' +
      esc(d.company + ' · ' + d.specialist) +
      '</div><b>Открыть →</b></a>'
const inSearch = (query, ...values) =>
  values.join(' ').toLowerCase().includes(query.trim().toLowerCase())
async function dashboard() {
  const x = await read('admin')
  const done = x.deals.filter((d) => d.status === 'completed')
  const sum = (rows, key) => rub(rows.reduce((n, d) => n + d[key], 0))
  const cases =
    list(
      x.reports,
      (r) =>
        '<section class="card"><small>№ ' +
        r.id +
        ' · ' +
        date(r.stamp, true) +
        '</small><p>' +
        esc(r.reason) +
        '</p><div class="wrap">' +
        (r.decision ? esc(r.decision) : moderate('resolve', r.id)) +
        (r.job
          ? 'Заказ № ' + r.job + moderate('spam', r.job) + moderate('restore', r.job)
          : 'Поддержка · участник № ' + r.actor) +
        '</div></section>',
    ) +
    list(
      x.deals.filter(
        (d) =>
          d.status === 'disputed' ||
          (x.users.some((u) => u.blocked && [d.worker, d.seller].includes(u.id)) &&
            !['completed', 'cancelled', 'refunded'].includes(d.status)),
      ),
      adminDeal,
    )
  const prev = ['#dealSearch', '#userSearch'].map((q) => $(q)?.value || '')
  main.innerHTML = view('dashboard', {
    environment: x.demo ? 'Учебная среда · симуляция' : 'Обзор площадки',
    metrics:
      metric('Участники', x.users.length) +
      metric('Сделки', x.deals.length) +
      metric('Принятые работы', done.length) +
      metric('Согласовано по завершённым', sum(done, 'price')) +
      (x.demo
        ? metric('Учебная комиссия', units(x.commission / 100))
        : metric('Активные Pro', x.activePro) + metric('Оплачено за Pro', rub(x.sales / 100))),
    visits: list(x.visits, (d) => '<p>' + d.day + ' · ' + d.views + '</p>') || 'Пока нет данных',
    analytics: x.demo
      ? '<details class="card"><summary>Журнал учебных операций</summary>' +
        list(
          x.ledger,
          (l) =>
            '<p>№ ' +
            l.deal +
            ' · ' +
            esc(l.kind) +
            ' · ' +
            units(l.cents / 100) +
            ' · ' +
            date(l.stamp, true) +
            '</p>',
        ) +
        '</details>'
      : analytics(x.metrics) +
        '<details class="card"><summary>Приглашения и платежи за всё время</summary><p>Создано ссылок · ' +
        x.external.created +
        ' · открыто проектов · ' +
        x.external.joined +
        ' · отозвано · ' +
        x.external.revoked +
        '</p>' +
        list(
          x.payments,
          (p) =>
            '<p>' +
            {
              pending: 'Ожидание',
              creating: 'Создание',
              canceled: 'Отмена',
              refunded: 'Возврат',
              succeeded: 'Успех',
            }[p.state] +
            ' · ' +
            p.n +
            '</p>',
        ) +
        '</details>',
    cases: cases || '<p>Нет обращений</p>',
    history:
      list(x.history, (h) => {
        const a = JSON.parse(h.payload)
        return (
          '<p>' +
          date(h.stamp, true) +
          ' · ' +
          operations[a.action] +
          ' № ' +
          a.target +
          ' · ' +
          esc(a.reason) +
          (a.staff ? ' · сотрудник ' + esc(a.staff.slice(0, 8)) : '') +
          '</p>'
        )
      }) || 'Нет изменений',
  })
  const search = $('#dealSearch'),
    accounts = $('#userSearch')
  search.value = prev[0]
  accounts.value = prev[1]
  search.oninput = () => {
    $('#allDeals').innerHTML =
      list(
        x.deals.filter((d) => inSearch(search.value, d.id, d.title, d.company, d.specialist)),
        (d) => '<div>' + adminDeal(d) + moderate('assisted', d.job) + '</div>',
      ) +
        list(
          x.threads.filter(
            (a) =>
              !x.deals.some((d) => d.job === a.job && d.worker === a.worker) &&
              inSearch(search.value, a.job, a.title, a.name),
          ),
          (a) =>
            '<a class="card" href="' +
            route(a.job, a.worker) +
            '">' +
            esc(a.title + ' · ' + a.name) +
            ' →</a>',
        ) || 'Нет совпадений'
  }
  accounts.oninput = () =>
    ($('#accounts').innerHTML =
      list(
        x.users.filter((u) => inSearch(accounts.value, u.name, u.email)),
        (u) =>
          '<div class="card row"><div>' +
          esc(u.name) +
          ' · ' +
          roles[u.role] +
          '<p>' +
          esc(u.email) +
          '</p>' +
          esc(u.blocked ? u.reason : '') +
          '</div><div class="wrap">' +
          (x.limited ? '' : moderate(u.blocked ? 'unblock' : 'block', u.id)) +
          '</div></div>',
      ) || 'Нет совпадений')
  search.oninput()
  accounts.oninput()
}
function analytics(m) {
  const labels = {
    'pro-on': 'Начали пробу',
    'pro-off': 'Отключили',
    'pro-hide': 'Отказались',
    'pro-csv': 'Выгрузили CSV',
    'pro-note': 'Создали заметку',
    'pro-brief': 'Сохранили требования',
    'willing-yes': 'Готовы платить',
    'willing-no': 'Не готовы платить',
  }
  return (
    '<h2>От публикации до результата</h2><p>За всё время. Только полные окна наблюдения.</p><div class="metrics">' +
    list(m.rows, ([label, n, total]) =>
      metric(
        label,
        total ? n + ' / ' + total + ' · ' + Math.round((n / total) * 100) + '%' : 'Пока нет данных',
      ),
    ) +
    metric(
      'Медиана первого подходящего отклика',
      m.n ? Math.round(m.median) + ' мин · ' + m.n + ' заказов' : 'Пока нет данных',
    ) +
    '</div><p>Принято за 7 дней без помощи / с командой · ' +
    m.weekly.join(' / ') +
    '</p><details class="card"><summary>Как считаем и проверяем Pro</summary><p>Отклик соответствует навыкам, бюджету, месту и сроку. Ответ — сообщение или решение заказчика. Контракт и приёмку считаем от публикаций, повтор — от первой приёмки. Медиана среди заказов с подходящим откликом. Для Pro считаем людей по каждому действию. Сумма оплат учитывает возвраты, комиссии банка из неё не вычитаются.</p>' +
    list(m.pro, (x) => '<p>' + labels[x.kind] + ' · ' + x.n + '</p>') +
    '</details>'
  )
}
actions.refresh = () => update()
actions.moderate = (action, target) =>
  confirmForm(
    operations[action],
    field('Причина или решение', 'reason', '', 'area'),
    'Подтвердить',
    (x) => send('moderate', { action, target: +target, ...x }),
  )
