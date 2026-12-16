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
    `<div id="compare">${selected.map((j) => `<section class="idea"><h3>${esc(j.title)}</h3><div>${esc(j.company)}</div><p>Бюджет <b>${rub(j.budget)}</b><br>С гарантом <b>${rub(j.budget * 0.93)}</b>${isWorker() ? '<br>Совпадение ' + j.match_score + '%' : ''}</p><div>${esc(j.skills)}</div>${btn('К заказу', 'showJob:' + j.id)}</section>`).join('')}</div>`,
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
  modal(
    'Сколько за час?',
    `<h3>${esc(j.title)}</h3><p>Бюджет ${rub(j.budget)}</p><label>Часов на работу<input type="number" step="0.5" id="hours" min="0.5" value="8"></label><label>Мои расходы, ₽<input type="number" min="0" id="expenses" value="0"></label><div id="estimate" aria-live="polite"></div>`,
  )
  const calc = () => {
    const h = +$('#hours').value,
      e = +$('#expenses').value
    $('#estimate').innerHTML =
      h > 0 && e >= 0
        ? [
            ['Напрямую', 1],
            ['С гарантом', 0.93],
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
    `<p>Уведомим на сайте, когда появится подходящий заказ.</p><form>${field('Слово или фраза', 'term', $('#q').value || $('#direction').value)}${field('Бюджет от, ₽', 'min', $('#min').value || '0', 'text')}<button class="primary">Подписаться</button></form>
 ${prefs.alerts.map((x, i) => `<div class="row savedTerm">${esc(x.term)} · от ${rub(x.min_budget)} ${btn('Удалить', 'unfollow:' + i, 'plain')}</div>`).join('')}`,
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
