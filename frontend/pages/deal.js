// Комната сделки, действия сторон и чат.
const id = Number(new URLSearchParams(location.search).get('id'))
actions.status = async (status) => {
  if (['completed', 'refunded', 'disputed'].includes(status) && !confirm('Подтвердить действие?'))
    return
  await api('/deals/' + id + '/status', { status }, 'PATCH')
  location.reload()
}
actions.print = () => window.print()
async function dealPage() {
  const path = '/deals/' + id
  const d = (await api('/deals')).find((x) => x.id === id)
  if (!d) {
    main.textContent = 'Сделка недоступна'
    return
  }
  const role = user.role,
    s = d.status
  let buttons = ''
  const add = (name, key) => (buttons += btn(name, 'status:' + key, 'primary'))
  if (role === 'seller' && s === 'created') add('Заморозить сумму', 'frozen')
  if (role === 'user' && s === 'frozen') add('Начать работу', 'in_progress')
  if (s === 'in_progress' && role === 'user' && !d.submitted) add('Сдать работу', 'submitted')
  if (s === 'in_progress' && role === 'seller' && d.submitted) add('Принять работу', 'completed')
  if (d.guarded && !isAdmin && ['frozen', 'in_progress'].includes(s))
    buttons += btn('Открыть спор', 'status:disputed')
  if (isAdmin && s === 'disputed') {
    add('Выплатить исполнителю', 'completed')
    add('Вернуть заказчику', 'refunded')
  }
  if (s === 'completed') buttons += btn('Распечатать акт', 'print')
  main.innerHTML = `<a href="/">В кабинет</a><h1>${esc(d.title)}</h1><div class="grid"><section class="card">
 <small>Демо-сделка № ${id} · ${dealStatus(d)}</small>
 <progress max="4" value="${{ created: 1, frozen: 2, in_progress: 3, disputed: 3, completed: 4, refunded: 4 }[s]}"></progress>
 <h2>${s === 'completed' ? 'Акт выполненных работ' : 'Условия сделки'}</h2>
 <p>Заказчик — ${esc(d.company)}<br>Исполнитель — ${esc(d.specialist)}</p>
 ${[
   ['Бюджет', d.budget],
   [d.guarded ? 'Комиссия 7%' : 'Комиссия 0%', s === 'refunded' ? 0 : d.fee],
   ['Исполнителю', s === 'refunded' ? 0 : d.payout],
 ]
   .map(([k, v]) => `<p class="row">${k}<b>${rub(v)}</b></p>`)
   .join('')}
 <h3>${d.guarded ? 'Гарант loxito' : 'Прямой расчёт без арбитража'}</h3>
 ${d.terms ? `<p>${esc(d.terms)}</p><small>Согласовано ${esc(d.accepted)} UTC</small>` : ''}
 ${isAdmin || !d.guarded || s === 'completed' ? '' : promo(d.budget, d.id)}
 <p>Учебная симуляция без денежных переводов. Документ не является чеком ФНС.</p><div class="wrap">${buttons}</div></section>
 <section class="card chat"><h2>Чат сделки</h2><div id="messages"></div><form>${field('Сообщение', 'body')}<button>Отправить</button></form></section></div>`
  async function refresh() {
    const messages = await api(path + '/messages')
    $('#messages').innerHTML =
      messages.map((m) => `<p><b>${esc(m.name)}</b><br>${esc(m.body)}</p>`).join('') ||
      'Сообщений пока нет'
  }
  form($('.chat form'), async (data) => {
    await api(path + '/messages', data)
    $('.chat form').reset()
    await refresh()
  })
  await refresh()
  setInterval(async () => {
    await refresh()
    const updated = (await api('/deals')).find((x) => x.id === id)
    if (updated && dealStatus(updated) !== dealStatus(d)) location.reload()
  }, 3000)
}
