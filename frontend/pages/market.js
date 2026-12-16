// Лента, профиль и отклики. Один экран для исполнителя и заказчика.
let jobs, deals, seller, offers
const tags = (s) =>
  s
    .split(',')
    .map((x) => `<span>${esc(x.trim())}</span>`)
    .join('')
const empty = (text) => `<p class="card">${text}</p>`
const score = (x) =>
  `<progress max="100" value="${x.match_score}"></progress><p>${esc(x.reason)}${x.missing ? '<br>Не хватает: ' + esc(x.missing) : ''}</p>`
let prefs = { saved: [], alerts: [] },
  mode = 'orders',
  chosen = [],
  pageSize = 12
const isWorker = () => user?.role === 'user'
actions.tab = (name) => {
  mode = name
  pageSize = 12
  render()
}
actions.more = () => {
  pageSize += 12
  render()
}
function offerList() {
  return `${offers.map((x) => `<a class="offer" href="/contract.html?job=${x.job}&worker=${x.worker}"><div><small>${x.author === user.id ? 'Ожидает ответа' : 'Новый контракт'}</small><h3>${esc(x.title)} · ${esc(seller ? x.specialist : x.company)}</h3></div><b>Открыть</b></a>`).join('')}`
}
async function refreshMarket() {
  const updated = await Promise.all([api('/orders'), api('/contracts'), api('/deals')])
  ;[jobs, offers, deals] = updated
  $('#offers').innerHTML = offerList()
  $('#dealList').innerHTML = dealList()
  render()
}
const dealList = () => deals.map(dealLink).join('') || empty('Сделок пока нет')
async function market() {
  seller = user?.role === 'seller'
  ;[jobs, deals, offers] = await Promise.all([
    api('/orders'),
    user ? api('/deals') : [],
    user ? api('/contracts') : [],
  ])
  if (isWorker()) prefs = await api('/preferences')
  mode = !jobs.some((j) => !j.status) && !seller ? 'ideas' : 'orders'
  main.innerHTML = `
 <div id="offers">${offerList()}</div>
 <div class="row heading"><h1>${seller ? 'Мои заказы' : 'Найти работу'}</h1>
 ${!isWorker() ? btn('Разместить заказ', seller ? 'new' : 'auth:register:seller', 'primary') : btn('Подписки', 'alerts')}</div>
 <div class="finder"><input id="q" type="search" aria-label="Поиск" placeholder="Что вы умеете?"><select id="direction" aria-label="Направление">${directions()}</select>${btn('Сбросить', 'reset', 'plain')}</div>
 <div class="tabs wrap">${btn(seller ? 'Заказы' : 'Заказы · ' + jobs.filter((j) => !j.status).length, 'tab:orders')}${btn('Идеи · ' + patterns.length, 'tab:ideas')}${isWorker() ? btn('Избранное', 'tab:saved') + btn('Мои отклики', 'tab:applied') : ''}${deals.length ? btn('Сделки · ' + deals.length, 'jump') : ''}</div>
 <div class="grid"><section>
 <div class="row toolbar"><b id="total"></b><button type="button" class="surprise" data-action="surprise"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 3L12 10 19 12 12 14 10 21 8 14 1 12 8 10Z M19 1V8 M15.5 4.5H22.5 M20 16V22 M17 19H23"/></svg>Удиви меня</button><select id="sort"  aria-label="Сортировка"><option>Сначала новые</option><option>Дороже</option><option>Дешевле</option>${isWorker() ? '<option>По совпадению</option>' : ''}</select></div>
 <div id="comparison"></div><div id="list"></div></section><aside>
 ${
   user
     ? `<section class="card profile"><div class="account"><i>${esc(user.name.slice(0, 1).toUpperCase())}</i><div><small>${roles[user.role]}</small><h2>${esc(user.name)}</h2></div></div><div class="wrap">${user.skills ? tags(user.skills) : ''}</div>${btn('Редактировать профиль', 'profile')}</section>
 <h2 id="my-deals">Мои сделки</h2><div id="dealList">${dealList()}</div>`
     : `<section class="card start"><img src="/logo.svg" width="38" alt=""><h2>Работайте напрямую</h2><p>Откликнитесь, обсудите условия и оформите контракт.</p>${btn('Создать аккаунт', 'auth:register', 'primary')}</section>`
 }
 <section class="card" id="budgetfilter"><h3>Бюджет, ₽</h3><div class="search"><input id="min" type="number" placeholder="От" aria-label="От"><input id="max" type="number" placeholder="До" aria-label="До"></div></section>
 <a class="promo" href="/user.html#guarantor"><b class="guard-title">${shield} Гарант loxito</b><p>7% за сделку с арбитражем</p></a></aside></div>`
  if (isWorker() && sessionStorage.getItem('saveJob')) {
    const job = +sessionStorage.getItem('saveJob')
    sessionStorage.removeItem('saveJob')
    if (jobs.some((j) => j.id === job)) prefs = await api('/preferences', { job })
  }
  if (isWorker() && sessionStorage.getItem('follow')) {
    $('#direction').value = sessionStorage.getItem('follow')
    sessionStorage.removeItem('follow')
    actions.alerts()
  }
  main.oninput = () => {
    pageSize = 12
    render()
  }
  render()
  const focusJob = Number(new URLSearchParams(location.search).get('project'))
  if (focusJob) {
    history.replaceState(null, '', location.pathname)
    pageSize = jobs.length
    mode = 'orders'
    render()
    const target = $('#job' + focusJob)
    if (target) target.scrollIntoView({ block: 'center' })
    else notice('Заказ уже закрыт или удалён')
  }
  if (user && !seller) sessionStorage.removeItem('template')
  if (seller && sessionStorage.getItem('template') !== null) {
    const i = sessionStorage.getItem('template')
    sessionStorage.removeItem('template')
    if (patterns[i]) actions.template(i)
  }
  const responseId = Number(new URLSearchParams(location.search).get('responses'))
  if (seller && responseId) {
    history.replaceState(null, '', location.pathname)
    if (jobs.some((j) => j.id === responseId && !j.status)) actions.responses(responseId)
    else notice('Заказ закрыт или удалён')
  }
  if (seller && location.hash === '#new') {
    history.replaceState(null, '', location.pathname)
    actions.new()
  }
}
actions.jump = () => $('#my-deals').scrollIntoView({ block: 'center' })
actions.reset = () => {
  for (const k of ['#min', '#max', '#q', '#direction']) $(k).value = ''
  $('#sort').selectedIndex = 0
  actions.tab(mode === 'ideas' ? 'ideas' : 'orders')
}
function render() {
  const ideas = mode === 'ideas',
    query = $('#q').value.trim().toLowerCase(),
    dir = $('#direction').value
  const sort = $('#sort').selectedIndex
  const rows = (ideas ? patterns : jobs).filter((j) => {
    if (!matchesDirection(j, dir)) return false
    const text = [j.title, j.company, j.skills, j.description, j.sector].join(' ').toLowerCase()
    if (!query.split(/\s+/).every((t) => text.includes(t))) return false
    if (ideas) return true
    return (
      j.budget >= +$('#min').value &&
      j.budget <= +($('#max').value || Infinity) &&
      (mode === 'saved'
        ? prefs.saved.includes(j.id)
        : mode === 'applied'
          ? j.applied
          : seller || !j.status)
    )
  })
  chosen = chosen.filter((id) => jobs.some((j) => j.id === id && !j.status))
  if (!ideas)
    rows.sort(
      (a, b) =>
        [b.id - a.id, b.budget - a.budget, a.budget - b.budget, b.match_score - a.match_score][
          sort
        ],
    )
  document
    .querySelectorAll('.tabs button')
    .forEach((el) => el.classList.toggle('active', el.dataset.action === 'tab:' + mode))
  $('#sort').hidden = $('#budgetfilter').hidden = ideas
  $('.surprise').hidden = !ideas || !rows.length
  document.querySelector('[data-action="tab:orders"]').textContent = seller
    ? 'Заказы'
    : 'Заказы · ' + jobs.filter((j) => !j.status).length
  $('#total').textContent = ideas ? 'Шаблоны заданий · ' + rows.length : 'Найдено · ' + rows.length
  $('#comparison').innerHTML =
    chosen.length && !ideas
      ? btn('Сравнить · ' + chosen.length, 'compare', 'primary') + btn('Очистить', 'clear', 'plain')
      : ''
  $('#list').innerHTML =
    (rows.length
      ? ideas
        ? showPatterns(rows)
        : rows.slice(0, pageSize).map(jobCard).join('')
      : `<section class="card"><h3>${ideas ? 'Нет таких шаблонов' : mode === 'saved' ? 'В избранном пока пусто' : mode === 'applied' ? 'Вы ещё не откликались' : 'Нет подходящих заказов'}</h3>
 ${isWorker() && mode === 'orders' ? btn('Подписаться на новые', 'alerts', 'primary') : btn('Смотреть идеи', 'allIdeas')}</section>`) +
    (rows.length > pageSize ? btn('Показать ещё', 'more', 'more') : '')
}
actions.clear = () => {
  chosen = []
  render()
}
actions.allIdeas = () => {
  mode = 'ideas'
  actions.reset()
}
function jobCard(j) {
  return `<article id="job${j.id}" class="card">
 <div class="row"><div class="company"><i>${esc(j.company.slice(0, 1).toUpperCase())}</i>${esc(j.company)}</div><b class="price">${rub(j.budget)}</b></div>
 <h2>${esc(j.title)}</h2><p>${esc(j.description)}</p><div class="wrap">${tags(j.skills)}</div>
 ${isWorker() && user.skills ? '<details><summary>Совпадение ' + j.match_score + '%</summary>' + score(j) + '</details>' : ''}
 ${seller ? '' : `<div class="wrap quick">${btn(prefs.saved.includes(j.id) ? 'В избранном' : 'Сохранить', 'star:' + j.id, 'plain')}${btn(chosen.includes(j.id) ? 'Убрать из сравнения' : 'Сравнить', 'pick:' + j.id, 'plain')}${btn('Цена за час', 'rate:' + j.id, 'plain')}</div>`}
 <footer>${
   j.status
     ? seller
       ? states[j.status]
       : deals.some((d) => d.job === j.id)
         ? 'Вы выбраны'
         : 'Исполнитель выбран'
     : seller
       ? btn('Подобрать топ-3', 'match:' + j.id, 'primary') +
         btn('Отклики · ' + j.applicants.length, 'responses:' + j.id) +
         btn('Удалить', 'remove:' + j.id, 'plain')
       : j.applied
         ? btn('Контакты заказчика', 'contact:' + j.id, 'primary') +
           btn('Контракт', 'hire:' + j.id + ':' + user.id)
         : btn('Откликнуться', user ? 'apply:' + j.id : 'auth:login', 'primary') +
           '<div class="hint">После отклика откроется телефон</div>'
 }</footer></article>`
}
actions.apply = async (id) => {
  await api('/orders/' + id + '/apply', {})
  jobs = await api('/orders')
  render()
  await actions.contact(id)
}
actions.contact = async (id) => {
  const j = jobs.find((x) => x.id == id)
  const info = await api('/orders/' + id + '/contact')
  modal(
    'Отклик отправлен',
    `<div class="contact"><div class="company"><i>${esc(j.company.slice(0, 1).toUpperCase())}</i>${esc(j.company)}</div><h3>${esc(j.title)}</h3>
 ${info.demo ? '<p>' + (info.phone ? 'Демо-номер · звонки недоступны' : 'Телефон не указан для старого заказа') + '</p><b>' + esc(info.phone) + '</b>' : `<a href="tel:${esc(info.phone)}">Позвонить · ${esc(info.phone)}</a>`}
 <p>Обсудите результат, срок и оплату. После разговора отправьте заказчику контракт на согласование.</p>
 ${btn('Перейти к контракту', 'hire:' + id + ':' + user.id, 'primary')}</div>`,
  )
}
actions.remove = async (id) => {
  if (confirm('Удалить заказ и отклики?')) {
    await api('/orders/' + id, {}, 'DELETE')
    location.reload()
  }
}
actions.profile = () => {
  modal(
    'Профиль',
    '<form>' +
      field('Имя или компания', 'name', user.name) +
      (seller ? '' : field('Навыки через запятую', 'skills', user.skills)) +
      field(seller ? 'О компании' : 'Опыт и образование', 'bio', user.bio, 'area', false) +
      '<button class="primary">Сохранить</button></form>',
  )
  form($('dialog form'), async (data) => {
    await api('/me', data, 'PATCH')
    location.reload()
  })
}
function candidates(title, j, people) {
  modal(
    title,
    people
      .map(
        (x) =>
          `<section class="card"><h3>${esc(x.name)} ${x.verified ? '· Проверен' : ''}</h3><p>${esc(x.skills)}<br>${esc(x.bio)}</p>${x.reason ? score(x) : ''}${btn('Предложить контракт', 'hire:' + j + ':' + x.id, 'primary')}</section>`,
      )
      .join('') || 'Пока нет кандидатов',
  )
}
actions.match = async (j) =>
  candidates('Топ-3 исполнителей', j, await api('/orders/' + j + '/match'))
actions.responses = (j) => candidates('Отклики', j, jobs.find((x) => x.id == j).applicants)
actions.hire = (j, w) => {
  location.href = '/contract.html?job=' + j + '&worker=' + w
}
