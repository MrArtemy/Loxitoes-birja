// Избранное, сравнение, расчёт почасовой ставки и подписки.
actions.star = async (id) => {
  if (!user) {
    sessionStorage.setItem('saveJob', id)
    return actions.auth('register')
  }
  prefs = await api('/preferences', { job: +id, remove: prefs.saved.includes(+id) })
  render()
}
actions.pick = (id) => {
  if (chosen.includes(+id)) chosen = chosen.filter((x) => x !== +id)
  else if (chosen.length < 3) chosen.push(+id)
  else return notice('Можно сравнить до трёх заказов')
  render()
}
actions.compare = () => {
  const selected = jobs.filter((j) => chosen.includes(j.id))
  modal(
    'Сравнение заказов',
    view('compare', {
      items: selected
        .map((j) =>
          view('compareItem', {
            title: esc(j.title),
            company: esc(j.company),
            budget: rub(j.budget),
            net: rub(j.budget * 0.93),
            match: isWorker() ? '<br>Совпадение ' + j.match_score + '%' : '',
            skills: esc(j.skills),
            action: btn('К заказу', 'showJob:' + j.id),
          }),
        )
        .join(''),
    }),
  )
}
actions.showJob = (id) => {
  dialog.close()
  mode = 'orders'
  actions.reset()
  pageSize = Math.max(12, jobs.length)
  render()
  const card = $('#job' + id)
  if (card) card.scrollIntoView({ block: 'center' })
  else notice('Заказ уже закрыт или удалён')
}
actions.rate = (id) => {
  const j = jobs.find((x) => x.id === +id)
  modal('Сколько за час?', view('rate', { title: esc(j.title), budget: rub(j.budget) }))
  const calc = () => {
    const h = +$('#hours').value,
      e = +$('#expenses').value
    $('#estimate').innerHTML =
      h > 0 && e >= 0
        ? [
            ['Напрямую · 2%', 0.98],
            ['С гарантом · 7%', 0.93],
          ]
            .map(
              ([k, v]) =>
                `<p class="row">${k}<b>${rub(Math.round((j.budget * v - e) / h))} / ч</b></p>`,
            )
            .join('')
        : 'Проверьте часы и расходы'
  }
  $('#hours').oninput = $('#expenses').oninput = calc
  calc()
}
actions.followAfterLogin = () => {
  sessionStorage.setItem('follow', $('#direction').value)
  actions.auth('login')
}
actions.alerts = () => {
  if (!user) return actions.auth('register')
  modal(
    'Подписки',
    view('alerts', {
      term: field('Слово или фраза', 'term', $('#q').value || $('#direction').value),
      budget: field('Бюджет от, ₽', 'min', $('#min').value || '0', 'text'),
      subscriptions: prefs.alerts
        .map((x, i) =>
          view('subscription', {
            term: esc(x.term),
            minimum: rub(x.min_budget),
            remove: btn('Удалить', 'unfollow:' + i, 'plain'),
          }),
        )
        .join(''),
    }),
  )
  form($('dialog form'), async (data) => {
    prefs = await api('/preferences', { term: data.term, min: Number(data.min.replace(/\s/g, '')) })
    dialog.close()
    notice('Подписка сохранена', true)
  })
}
actions.unfollow = async (i) => {
  prefs = await api('/preferences', { term: prefs.alerts[i].term, remove: true })
  actions.alerts()
}
