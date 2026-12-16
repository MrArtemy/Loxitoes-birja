// Панель загружает данные только с закрытого домена администратора.
async function dashboard() {
  const [stats, users, deals] = await Promise.all([
    api('/admin/stats'),
    api('/users'),
    api('/deals'),
  ])
  const metrics = [
    ['Аккаунты', stats.users],
    ['Заказы', stats.orders],
    ['Отклики', stats.responses],
    ['Сделки', stats.deals],
    ['Завершены', stats.completed],
    ['Возвраты', stats.refunds],
    ['Споры', stats.disputes],
    ['В резерве', rub(stats.escrow)],
    ['Оборот', rub(stats.turnover)],
    ['Комиссия', rub(stats.commission)],
  ]
  const peak = Math.max(1, ...stats.week.map((day) => day.views))
  main.innerHTML = view('dashboard', {
    metrics: metrics.map(([title, value]) => view('metric', { title, value })).join(''),
    views: stats.week.reduce((sum, day) => sum + day.views, 0),
    chart: stats.week
      .map((day) =>
        view('day', {
          date: day.day.slice(5).split('-').reverse().join('.'),
          views: day.views,
          peak,
        }),
      )
      .join(''),
    disputes:
      deals
        .filter((d) => d.status === 'disputed')
        .map(dealLink)
        .join('') || '<p>Открытых споров нет</p>',
  })
  function showDeals() {
    const query = $('#dealSearch').value.trim().toLowerCase().replace(/^№\s*/, '')
    $('#allDeals').innerHTML =
      deals
        .filter((d) =>
          [d.id, d.title, d.company, d.specialist, dealStatus(d)]
            .join(' ')
            .toLowerCase()
            .includes(query),
        )
        .map((d) =>
          view('adminDeal', {
            id: d.id,
            title: esc(d.title),
            people: esc(d.company + ' · ' + d.specialist),
            status: dealStatus(d),
          }),
        )
        .join('') || '<p>Сделок не найдено</p>'
  }
  function showUsers() {
    const query = $('#userSearch').value.trim().toLowerCase()
    $('#accounts').innerHTML =
      users
        .filter((u) => [u.name, u.email].join(' ').toLowerCase().includes(query))
        .map(accountRow)
        .join('') || '<tr><td colspan="5">Нет совпадений</td></tr>'
  }
  $('#dealSearch').oninput = showDeals
  $('#userSearch').oninput = showUsers
  showDeals()
  showUsers()
}
function accountRow(u) {
  return view('user', {
    name: esc(u.name),
    email: esc(u.email),
    role: roles[u.role],
    verification:
      u.role !== 'user'
        ? '—'
        : u.verified
          ? 'Проверен'
          : btn('Подтвердить', 'manage:verify:' + u.id),
    access:
      u.role === 'admin'
        ? '—'
        : btn(u.blocked ? 'Разблокировать' : 'Заблокировать', 'manage:toggle-block:' + u.id),
  })
}
actions.refresh = dashboard
actions.manage = async (mode, id) => {
  if (confirm('Изменить аккаунт?')) {
    await api('/users/' + id + '/' + mode, {})
    await dashboard()
  }
}
