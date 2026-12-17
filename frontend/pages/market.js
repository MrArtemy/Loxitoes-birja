const tab = params.get('tab') || 'feed'
const storageKey = () => 'filters-' + (user?.id || 'guest') + '-' + tab
let restored = false
// У каждой вкладки и роли свои фильтры. При возврате важнее параметры текущей ссылки.
function restoreFilters() {
  const navigation = performance.getEntriesByType('navigation')[0]
  if (!params.has('tab') || params.size !== 1 || navigation?.type === 'back_forward') return
  const previous = new URLSearchParams(sessionStorage.getItem(storageKey()) || '')
  for (const key of [...filterKeys, 'start']) if (previous.has(key)) params.set(key, previous.get(key))
}
window.addEventListener('pagehide', () => {
  if ($('#list')) sessionStorage.setItem('scroll-' + storageKey(), String(window.scrollY))
})
let currentOrder,
  feedRequest = 0
const titles = {
  feed: 'Найти работу',
  responses: 'Отклики',
  deals: 'Сделки',
  messages: 'Сообщения',
  people: 'Исполнители',
  saved: 'Сохранённые',
  archive: 'Архив',
}
const entry = (href, status, title, description = '', action = 'Открыть') =>
  view('entry', {
    href: esc(href),
    status: esc(status),
    title: esc(title),
    description: esc(description),
    action,
  })
const jobIcon = {
  Дизайн: ['lilac', 'M12 3L3 7 12 11 21 7ZM3 12L12 16 21 12M3 17L12 21 21 17'],
  Видео: ['peach', 'M3 5H21V19H3ZM10 9V15L15 12Z'],
  Разработка: ['green', 'M7 7L2 12 7 17M17 7L22 12 17 17M14 4L10 20'],
}
function card(j) {
  const [color, path] = jobIcon[j.category] || ['blue', 'M3 7H21V20H3ZM8 7V4H16V7M3 12H21']
  return view('card', {
    ...parts(j),
    href: j.deal ? '/deal.html?id=' + j.deal : detail(j.id),
    id: j.id,
    color,
    icon: svg(path),
    company: esc(j.company),
    budget: rub(j.finalPrice || j.agreedPrice || j.budget),
    responses:
      seller && j.deal
        ? states[j.stage] + ' →'
        : j.state !== 'open'
          ? states[j.state]
          : 'Отклики · ' + j.responses,
    save:
      user?.role === 'user'
        ? '<button class="icon bookmark" aria-label="Сохранить заказ" aria-pressed="' +
          data.saved.includes(j.id) +
          '" data-action="save:' +
          j.id +
          '">' +
          icons.save +
          '</button>'
        : '',
  })
}
function parts(j) {
  return {
    title: esc(j.title),
    description: esc(j.description),
    category: esc(j.category),
    skills: list(j.skills.split(','), (s) => '<span>' + esc(s.trim()) + '</span>'),
    format: j.format === 'local' ? esc(j.city) : j.format === 'remote' ? 'Удалённо' : 'Формат не указан',
    date: j.deadline ? 'До ' + date(j.deadline, true) : date(),
    created: j.created ? date(j.created) : 'Дата неизвестна',
  }
}
function thread(a) {
  const seller = a.seller === user.id
  const caption =
    seller && a.needsAnswer
      ? 'Больше суток без ответа'
      : a.state === 'chosen' && seller
        ? 'Контракт заключён'
        : a.state === 'offered'
          ? a.author === user.id
            ? 'Ждём ответа'
            : 'Проверьте условия'
          : states[a.state]
  return entry(
    route(a.job, a.worker),
    caption + (a.unread ? ' · Новое' : ''),
    a.title,
    (seller ? a.specialist : a.company) + (a.price ? ' · ' + rub(a.price) : ''),
    'В диалог',
  )
}
function dealRow(d) {
  const seller = d.seller === user.id
  return entry(
    '/deal.html?id=' + d.id,
    states[d.status],
    d.title,
    rub(d.price) + ' · ' + (seller ? d.specialist : d.company),
    'К сделке',
  )
}
function tasks() {
  if (!user || tab !== 'feed') return ''
  const rows = data.deals
    .filter(
      (d) =>
        (d.cancelBy && d.cancelBy !== user.id) ||
        (d.seller === user.id ? ['created', 'submitted'] : ['ready', 'frozen', 'revision']).includes(
          d.status,
        ),
    )
    .map(dealRow)
  for (const a of data.threads) {
    if (a.deal || ['rejected', 'withdrawn', 'closed', 'lost'].includes(a.state)) continue
    if (
      (a.author && a.author !== user.id) ||
      (a.seller === user.id && a.state === 'sent') ||
      (a.worker === user.id && ['changed', 'invited'].includes(a.state))
    )
      rows.push(thread(a))
  }
  return rows.length
    ? '<h2>Ждут вашего ответа</h2><div class="stack">' + rows.slice(0, 3).join('') + '</div>'
    : ''
}
async function market() {
  const feed = ['feed', 'saved', 'archive'].includes(tab)
  if (!$('#content')) {
    const heading = !user
      ? 'Открытые заказы'
      : seller && tab === 'feed'
        ? 'Мои заказы'
        : titles[tab] || 'Кабинет'
    main.innerHTML = view('market', {
      intro: user ? '' : view('intro', { arrow: icons.arrow }),
      heading,
      action:
        seller && feed
          ? '<div class="wrap"><a href="/?tab=archive">Архив</a>' +
            btn('+ Создать заказ', 'new', 'primary') +
            '</div>'
          : user && !seller && feed
            ? btn('Пригласить клиента', 'clients')
            : seller && tab === 'people'
              ? btn('Все специалисты', 'directory')
              : '',
    })
  }
  $('#tasks').innerHTML = tasks()
  const content = $('#content')
  if (!feed && user) {
    if (tab === 'people' && seller) return peoplePage()
    const rows =
      tab === 'deals'
        ? data.deals.map(dealRow)
        : data.threads.filter((a) => tab !== 'messages' || a.state !== 'invited').map(thread)
    if (tab === 'messages')
      for (const d of data.deals)
        if (!data.threads.some((a) => a.job === d.job && a.worker === d.worker)) rows.push(dealRow(d))
    content.innerHTML =
      '<div class="stack">' +
      (rows.join('') || empty('Здесь пока пусто', '', '<a class="button" href="/">К заказам</a>')) +
      '</div>'
    return
  }
  if (!$('#list')) {
    restoreFilters()
    const categories = data.categories || (await read('categories'))
    content.innerHTML = view('feed', {
      categories: options(categories),
      search: icons.search,
      filter: icons.filter,
      saved:
        user && !seller
          ? '<a class="button icon" aria-label="Сохранённые" href="/?tab=' +
            (tab === 'saved' ? 'feed' : 'saved') +
            '">' +
            icons.save +
            '</a>'
          : '',
    })
    for (const key of filterKeys) {
      const el = $('#' + key)
      el.value = params.get(key) || ''
      el.oninput = () => {
        clearTimeout(timerFilter)
        timerFilter = setTimeout(() => loadFeed(0), 200)
      }
    }
  }
  await loadFeed(+params.get('start') || 0)
  if (!restored && performance.getEntriesByType('navigation')[0]?.type === 'back_forward')
    scrollTo(0, Number(sessionStorage.getItem('scroll-' + storageKey())))
  restored = true
  $('#pro').replaceChildren()
  if (seller && data.count >= 2 && !['hide', 'on'].includes(user.pro))
    $('#pro').innerHTML =
      '<div class="card"><h3>loxito Pro</h3><p>Заметки, шаблоны и CSV. 490 ₽ за 30 дней.</p><a class="button" href="/profile.html#pro">Подробнее</a>' +
      btn('Скрыть', 'hidePro', 'plain') +
      '</div>'
}
let timerFilter
const filterKeys = ['q', 'category', 'format', 'min', 'max', 'sort']
async function loadFeed(start) {
  const seq = ++feedRequest
  for (const key of filterKeys) {
    const val = $('#' + key).value
    if (val) params.set(key, val)
    else params.delete(key)
  }
  params.set('start', start)
  params.delete('forMatch')
  params.delete('saved')
  params.delete('archive')
  if (tab === 'saved') params.set('saved', 1)
  if (tab === 'archive') params.set('archive', 1)
  if (start === 0) params.delete('start')
  sessionStorage.setItem(storageKey(), params.toString())
  history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash)
  if (
    +params.get('min') < 0 ||
    +params.get('max') < 0 ||
    (params.has('max') && +params.get('min') > +params.get('max'))
  ) {
    $('#results').textContent = 'Проверьте бюджет'
    $('#list').innerHTML = empty(
      'Проверьте диапазон',
      'Минимальная сумма должна быть не больше максимальной.',
      btn('Сбросить фильтры', 'reset'),
    )
    return
  }
  let f
  try {
    f = await read('feed?' + params)
  } catch (e) {
    $('#list').innerHTML = empty('Не удалось получить заказы', e.message, btn('Повторить', 'retry'))
    return
  }
  if (seq !== feedRequest) return
  if (start > 0 && !f.rows.length) return loadFeed(0)
  const filtered = filterKeys.slice(0, -1).some((k) => params.has(k))
  $('#results').textContent = 'Найдено заказов · ' + f.total
  $('#subscribe').innerHTML =
    user && !seller && (filtered || !f.total) ? btn('Подписаться на заказы', 'subscribe') : ''
  const blank = filtered
    ? empty('Нет совпадений', 'Попробуйте другие условия.', btn('Сбросить фильтры', 'reset'))
    : empty(
        tab === 'saved' ? 'Нет сохранённых заказов' : 'Заказов пока нет',
        seller ? 'Опубликуйте первую задачу.' : 'Новые заказы появятся здесь.',
        !user ? btn('Разместить заказ', 'create') : '',
      )
  const firstVisit = !f.total && !filtered && tab === 'feed'
  if (firstVisit && !user) $('#results').textContent = ''
  $('#list').innerHTML =
    (f.rows.length ? list(f.rows, card) : firstVisit && !user ? view('startHere') : blank) +
    '<div class="wrap">' +
    (start ? btn('← Назад', 'page:' + (start - 12)) : '') +
    (start + 12 < f.total ? btn('Дальше →', 'page:' + (start + 12)) : '') +
    '</div>'
}
actions.page = async (start) => {
  await loadFeed(+start)
  $('#catalog').scrollIntoView()
}
actions.reset = () => {
  for (const key of filterKeys) $('#' + key).value = ''
  loadFeed(0)
}
actions.filters = () => {
  const el = $('#filters')
  modal('Поиск заказов', '<div id="drawer"></div>' + btn('Показать заказы', 'close', 'primary'))
  $('#drawer').append(el)
  const restore = () => {
    if (el.parentElement?.id === 'drawer') $('aside').prepend(el)
  }
  dialog.addEventListener('close', restore, { once: true })
  dialog.querySelector('#subscribe button')?.addEventListener('click', restore, { once: true })
}
actions.subscribe = () => {
  if ($('#drawer #filters')) $('aside').prepend($('#filters'))
  confirmForm(
    'Подписка',
    field('Категория или запрос', 'term', $('#q').value || $('#category').value) +
      field('Бюджет от', 'min', $('#min').value || '0'),
    'Подписаться',
    (d) => send('preference', { term: d.term, min: +d.min }),
  )
}
actions.save = async (id) => {
  await send('preference', { job: +id, remove: data.saved.includes(+id) })
  await update()
}
actions.create = () =>
  modal(
    'Найти исполнителя',
    btn('Разместить заказ', 'postJob', 'primary') + btn('Посмотреть специалистов', 'directory'),
  )
actions.postJob = () => (user ? actions.new() : loginFor('/#new', 'seller'))
actions.hidePro = async () => {
  await send('pro', { action: 'hide' })
  $('#pro').replaceChildren()
  await update()
}
actions.back = () => {
  if (
    document.referrer.startsWith(location.origin + '/') &&
    ['/', '/user.html', '/seller.html'].includes(new URL(document.referrer).pathname)
  )
    history.back()
  else location.href = '/'
}
async function orderPage() {
  const j = (currentOrder = await read('job?job=' + Number(params.get('job'))))
  if (j.closed) {
    main.innerHTML = empty(
      'Набор закрыт',
      'Этот заказ больше не принимает отклики.',
      '<a href="/">К заказам</a>',
    )
    return
  }
  let buttons = ''
  if (!user || j.canApply)
    buttons = btn(
      j.response?.state === 'invited' ? 'Принять приглашение' : 'Откликнуться',
      'apply',
      'primary',
    )
  if (j.deal || j.myDeal)
    buttons += '<a class="button primary" href="/deal.html?id=' + (j.deal || j.myDeal) + '">К сделке</a>'
  else if (j.response)
    buttons +=
      '<a class="button" href="' +
      route(j.id, user.id) +
      '">' +
      states[j.response.state] +
      ' · Диалог</a>'
  if (j.response?.state === 'invited') buttons += btn('Отклонить приглашение', 'declineInvite', 'plain')
  if (seller && !j.privateTo && j.state === 'open' && j.seller === user.id)
    buttons += '<a class="button primary" href="/?tab=people&job=' + j.id + '">Подобрать исполнителя</a>'
  const names = {
    edit: 'Изменить',
    pause: 'Приостановить',
    resume: 'Возобновить',
    archive: 'В архив',
    close: 'Закрыть без выбора',
    repeat: 'Повторить заказ',
  }
  buttons += list(j.actions, (k) => btn(names[k], 'manage:' + k))
  if (user && !seller) buttons += btn('Пожаловаться', 'report:' + j.id + ':' + user.id, 'plain')
  if (!j.privateTo && j.state === 'open') {
    buttons += btn('Поделиться', 'shareOrder', 'plain')
    actions.shareOrder = () => actions.share('/jobs/' + j.id)
  }
  main.innerHTML = view('details', {
    ...parts(j),
    buttons,
    state: states[j.state],
    budget: rub(j.finalPrice || j.agreedPrice || j.budget),
    company: profileLink(j.seller, j.company),
    criteria: esc(j.criteria || 'Обсудите в чате'),
    result: esc(j.result || 'Уточните у заказчика'),
    flexible: j.flexible ? 'Можно предложить другую цену' : 'В пределах бюджета',
  })
  if (j.history?.length)
    main.insertAdjacentHTML(
      'beforeend',
      '<details class="card"><summary>Предыдущие версии заказа</summary>' +
        list(
          j.history,
          (h) =>
            '<h3>' +
            esc(h.title) +
            ' · ' +
            rub(h.budget) +
            '</h3><p>' +
            esc([h.description, h.result, h.criteria, h.skills, date(h.deadline, true)].join(' · ')) +
            '</p>',
        ) +
        '</details>',
    )
  if (user?.id === j.seller && seller && !j.deal) {
    const rows = await read('responses?job=' + j.id)
    const applied = rows.filter((x) => x.applied)
    const compare =
      applied.length < 2
        ? ''
        : '<details class="card"><summary>Сравнить предложения · ' +
          applied.length +
          '</summary>' +
          list(
            applied,
            (x) =>
              '<div class="compare"><b>' +
              profileLink(x.worker, x.name) +
              '</b><span>' +
              rub(x.price || j.budget) +
              '</span><span>' +
              date(x.deadline, true) +
              '</span><small>' +
              esc(x.skills) +
              '</small><p>' +
              esc(x.approach) +
              '</p>' +
              outside(x.sample) +
              '</div>',
          ) +
          '</details>'
    $('#responses').innerHTML =
      '<h2>Отклики и приглашения</h2>' +
      compare +
      '<div class="stack">' +
      (list(rows, (a) => {
        const differences = []
        if (a.price && a.price !== j.budget) differences.push('Цена ' + rub(a.price))
        if (a.deadline && a.deadline !== j.deadline) differences.push('Срок ' + date(a.deadline, true))
        return (
          '<div class="card"><small>' +
          states[a.state] +
          '</small><h3>' +
          profileLink(a.worker, a.name) +
          '</h3><p>' +
          esc(a.approach) +
          '</p><strong>' +
          esc(differences.join(' · ') || (a.price ? 'По условиям заказа' : '')) +
          '</strong><div class="wrap">' +
          outside(a.sample) +
          '<a class="button" href="' +
          route(j.id, a.worker) +
          '">В диалог →</a></div></div>'
        )
      }) || '<p>Пока никто не ответил.</p>') +
      '</div>'
  }
}
actions.apply = () => {
  const j = currentOrder
  if (!user) return loginFor(detail(j.id) + '&apply=1', 'user')
  modal(
    'Ваш отклик',
    view('reply', {
      budget: j.budget,
      max: j.flexible ? 999999999 : j.budget,
      deadline: localTime(j.deadline),
      onsite:
        j.format === 'local'
          ? '<label><input type="checkbox" name="onsite" required> Смогу приехать</label>'
          : '',
    }),
  )
  form($('dialog form'), async (d) => {
    await send('apply?job=' + j.id, {
      ...d,
      price: +d.price,
      deadline: Date.parse(d.deadline),
      version: j.version,
      onsite: !!d.onsite,
    })
    location.href = route(j.id, user.id)
  })
}
actions.manage = async (action) => {
  const j = currentOrder
  if (action === 'edit' || action === 'repeat') return editor(j, action)
  if (!confirm('Подтвердить изменение заказа?')) return
  await send('manage?job=' + j.id, { action, version: j.version })
  await update()
}
async function peoplePage() {
  const jobs = await read('feed?forMatch=1')
  if (!jobs.length) {
    $('#content').innerHTML = empty(
      'Сначала создайте заказ',
      'Мы подберём людей по его навыкам.',
      btn('Создать заказ', 'new', 'primary'),
    )
    return
  }
  const j = jobs.find((x) => x.id === +params.get('job')) || jobs[0]
  const rows = await read('candidates?job=' + j.id)
  $('#content').innerHTML =
    '<label>Подбор для заказа<select id="which">' +
    list(
      jobs,
      (x) =>
        '<option value="' +
        x.id +
        '" ' +
        (x.id === j.id ? 'selected' : '') +
        '>' +
        esc(x.title) +
        '</option>',
    ) +
    '</select></label><div class="stack">' +
    (list(
      rows,
      (x) =>
        '<section class="card"><h2>' +
        profileLink(x.id, x.name) +
        '</h2><p>Совпали ' +
        x.match.skills.length +
        ' из ' +
        x.match.total +
        ' навыков · ' +
        esc(x.match.skills.join(', ')) +
        '</p>' +
        '<small>' +
        esc(x.reason) +
        '</small>' +
        outside(x.portfolio) +
        (x.state
          ? '<a class="button" href="' + route(j.id, x.id) + '">' + states[x.state] + '</a>'
          : btn('Пригласить', 'invite:' + j.id + ':' + x.id, 'primary')) +
        '</section>',
    ) || empty('Совпадений нет', 'Среди доступных исполнителей пока нет людей с такими навыками.')) +
    '</div>'
  $('#which').onchange = (e) => (location.href = '/?tab=people&job=' + e.target.value)
}
actions.invite = async (job, w) => {
  await send('invite?job=' + job, { worker: +w })
  await update()
}

actions.declineInvite = async () => {
  if (!confirm('Отклонить приглашение?')) return
  await send('withdraw?job=' + currentOrder.id + '&worker=' + user.id, { version: currentOrder.version })
  await update()
}
actions.follow = () => loginFor('/profile.html?alerts=1', 'user')
