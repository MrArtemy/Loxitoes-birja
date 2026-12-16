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
  return offers
    .map((x) =>
      view('offer', {
        job: x.job,
        worker: x.worker,
        status: x.author === user.id ? 'Ожидает ответа' : 'Новый контракт',
        title: esc(x.title),
        partner: esc(seller ? x.specialist : x.company),
      }),
    )
    .join('')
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
  main.innerHTML = view('market', {
    offers: offerList(),
    heading: seller ? 'Мои заказы' : 'Найти работу',
    action: !isWorker()
      ? btn('Разместить заказ', seller ? 'new' : 'auth:register:seller', 'primary')
      : btn('Подписки', 'alerts'),
    directions: directions(),
    orders: btn(
      seller ? 'Заказы' : 'Заказы · ' + jobs.filter((j) => !j.status).length,
      'tab:orders',
    ),
    ideas: btn('Идеи · ' + patterns.length, 'tab:ideas'),
    personal: isWorker() ? btn('Избранное', 'tab:saved') + btn('Мои отклики', 'tab:applied') : '',
    deals: deals.length ? btn('Сделки · ' + deals.length, 'jump') : '',
    sort: isWorker() ? '<option>По совпадению</option>' : '',
    sidebar: user
      ? view('profile', {
          initial: esc(user.name.slice(0, 1).toUpperCase()),
          role: roles[user.role],
          name: esc(user.name),
          skills: user.skills ? tags(user.skills) : '',
          deals: dealList(),
        })
      : view('welcome'),
    shield,
  })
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
  const min = Number($('#min').value)
  const max = Number($('#max').value || Infinity)
  const rows = (ideas ? patterns : jobs).filter((j) => {
    if (!matchesDirection(j, dir)) return false
    const text = [j.title, j.company, j.skills, j.description, j.sector].join(' ').toLowerCase()
    if (!query.split(/\s+/).every((t) => text.includes(t))) return false
    if (ideas) return true
    if (j.budget < min || j.budget > max) return false
    if (mode === 'saved') return prefs.saved.includes(j.id)
    if (mode === 'applied') return j.applied
    return seller || !j.status
  })
  chosen = chosen.filter((id) => jobs.some((j) => j.id === id && !j.status))
  if (!ideas) {
    const sorting = [
      (a, b) => b.id - a.id,
      (a, b) => b.budget - a.budget,
      (a, b) => a.budget - b.budget,
      (a, b) => b.match_score - a.match_score,
    ]
    rows.sort(sorting[sort])
  }
  document
    .querySelectorAll('.tabs button')
    .forEach((el) => el.classList.toggle('active', el.dataset.action === 'tab:' + mode))
  $('#sort').hidden = $('#budgetfilter').hidden = ideas
  $('.surprise').hidden = !ideas || !rows.length
  document.querySelector('[data-action="tab:orders"]').textContent = seller
    ? 'Заказы'
    : 'Заказы · ' + jobs.filter((j) => !j.status).length
  $('#total').textContent = ideas ? 'Шаблоны заданий · ' + rows.length : 'Найдено · ' + rows.length
  const instructions = {
    ideas:
      'Это примеры заданий. ' +
      (seller
        ? 'Выберите шаблон и заполните заказ.'
        : 'Выберите идею, чтобы найти похожие заказы.'),
    saved: 'Здесь собраны заказы, которые вы сохранили.',
    applied: 'Откройте контакты, обсудите условия и отправьте контракт.',
    orders: seller
      ? 'Откройте отклики и предложите контракт исполнителю.'
      : 'Откликнитесь, позвоните заказчику и согласуйте контракт.',
  }
  $('#guide').textContent = instructions[mode]
  $('#comparison').innerHTML =
    chosen.length && !ideas
      ? btn('Сравнить · ' + chosen.length, 'compare', 'primary') + btn('Очистить', 'clear', 'plain')
      : ''
  const list = $('#list')
  if (!rows.length) {
    const headings = {
      ideas: 'Нет таких шаблонов',
      saved: 'В избранном пока пусто',
      applied: 'Вы ещё не откликались',
      orders: 'Нет подходящих заказов',
    }
    list.innerHTML = view('emptyState', {
      heading: headings[mode],
      action:
        isWorker() && mode === 'orders'
          ? btn('Подписаться на новые', 'alerts', 'primary')
          : btn('Смотреть идеи', 'allIdeas'),
    })
    return
  }
  list.innerHTML = ideas ? showPatterns(rows) : rows.slice(0, pageSize).map(jobCard).join('')
  if (rows.length > pageSize)
    list.insertAdjacentHTML('beforeend', btn('Показать ещё', 'more', 'more'))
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
  return view('job', {
    id: j.id,
    initial: esc(j.company.slice(0, 1).toUpperCase()),
    company: esc(j.company),
    budget: rub(j.budget),
    title: esc(j.title),
    description: esc(j.description),
    skills: tags(j.skills),
    match:
      isWorker() && user.skills
        ? '<details><summary>Совпадение ' + j.match_score + '%</summary>' + score(j) + '</details>'
        : '',
    quick: seller
      ? ''
      : view('shortcuts', {
          save: btn(
            prefs.saved.includes(j.id) ? 'В избранном' : 'Сохранить',
            'star:' + j.id,
            'plain',
          ),
          compare: btn(
            chosen.includes(j.id) ? 'Убрать из сравнения' : 'Сравнить',
            'pick:' + j.id,
            'plain',
          ),
          rate: btn('Цена за час', 'rate:' + j.id, 'plain'),
        }),
    footer: jobActions(j),
  })
}

// Сначала проверяем статус заказа, затем роль посетителя.
function jobActions(job) {
  const id = job.id
  if (job.status) {
    if (seller) return states[job.status]
    return deals.some((deal) => deal.job === id) ? 'Вы выбраны' : 'Исполнитель выбран'
  }
  if (seller) return view('ownerActions', { id, count: job.applicants.length })
  if (job.applied) return view('appliedActions', { id, worker: user.id })
  return view('apply', { action: user ? 'apply:' + id : 'auth:login' })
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
    view('contact', {
      initial: esc(j.company.slice(0, 1).toUpperCase()),
      company: esc(j.company),
      title: esc(j.title),
      phone: info.demo
        ? '<p>' +
          (info.phone ? 'Демо-номер · звонки недоступны' : 'Телефон не указан для старого заказа') +
          '</p><b>' +
          esc(info.phone) +
          '</b>'
        : `<a href="tel:${esc(info.phone)}">Позвонить · ${esc(info.phone)}</a>`,
      next: btn('Перейти к контракту', 'hire:' + id + ':' + user.id, 'primary'),
    }),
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
      .map((x) =>
        view('candidate', {
          name: esc(x.name),
          badge: x.verified ? '· Проверен' : '',
          skills: esc(x.skills),
          bio: esc(x.bio),
          reason: x.reason ? score(x) : '',
          action: btn('Предложить контракт', 'hire:' + j + ':' + x.id, 'primary'),
        }),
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
