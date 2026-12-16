// Управление аккаунтами и спорами.
async function dashboard() {
  const stats = await api('/admin/stats'),
    users = await api('/users'),
    deals = await api('/deals')
  const labels = {
    users: 'Аккаунты',
    orders: 'Заказы',
    deals: 'Сделки',
    disputes: 'Споры',
    escrow: 'В эскроу',
    turnover: 'Оборот',
    commission: 'Комиссия 7%',
  }
  main.innerHTML = `<h1>Обзор биржи</h1><div class="metrics">${Object.entries(stats)
    .map(
      ([k, v]) =>
        `<section class="card">${labels[k]}<h2>${['escrow', 'turnover', 'commission'].includes(k) ? rub(v) : v}</h2></section>`,
    )
    .join('')}</div>
 <h2>Арбитраж</h2>${
   deals
     .filter((d) => d.status === 'disputed')
     .map(dealLink)
     .join('') || '<p>Открытых споров нет</p>'
 }
 <h2>Аккаунты</h2><section class="card scroll"><table><thead><tr><th>Имя</th><th>Почта</th><th>Роль</th><th>Проверка</th><th>Доступ</th></tr></thead><tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${roles[u.role]}</td><td>${u.role !== 'user' ? '—' : u.verified ? 'Проверен' : btn('Подтвердить', 'manage:verify:' + u.id)}</td><td>${u.role === 'admin' ? '—' : btn(u.blocked ? 'Разблокировать' : 'Заблокировать', 'manage:toggle-block:' + u.id)}</td></tr>`).join('')}</tbody></table></section>`
}
actions.manage = async (mode, id) => {
  if (confirm('Изменить аккаунт?')) {
    await api('/users/' + id + '/' + mode, {})
    dashboard()
  }
}
