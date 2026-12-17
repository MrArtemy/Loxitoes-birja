// Вход, регистрация, навигация и выбор роли.
async function enter(data, path = '/login') {
  const role = await api(path, data)
  const target =
    sessionStorage.getItem('returnTo') ||
    (['/order.html', '/contract.html', '/deal.html'].includes(location.pathname)
      ? location.pathname + location.search
      : '')
  sessionStorage.removeItem('returnTo')
  const next = role === 'admin' ? '/' : safePath(target) || '/'
  if (next === location.pathname + location.search + location.hash) return location.reload()
  location.href = next
}
actions.auth = (mode, role) => {
  const reg = mode === 'register'
  modal(
    reg ? 'Регистрация' : 'Вход',
    view('signin', {
      registration: reg ? view('registration') : '',
      autocomplete: reg ? 'new-password' : 'current-password',
      submit: reg ? 'Создать аккаунт' : 'Войти',
      switchMode: isAdmin
        ? ''
        : btn(
            reg ? 'Уже есть аккаунт? Войти' : 'Зарегистрироваться',
            reg ? 'auth:login' : 'auth:register',
            'plain',
          ),
    }),
  )
  if (!reg && !isAdmin) $('dialog form').insertAdjacentHTML('afterend', recoveryButton())
  if (reg)
    $('dialog [name=role]').value =
      role ||
      (sessionStorage.getItem('returnTo')?.includes('invite=1') ||
      sessionStorage.getItem('returnTo')?.includes('service=') ||
      sessionStorage.getItem('returnTo')?.startsWith('/#')
        ? 'seller'
        : 'user')
  if (demo) $('dialog form').insertAdjacentHTML('afterend', demoButton(true))
  form($('dialog form'), (d) => enter(d, '/' + mode))
}
actions.postJob = () => {
  if (user) location.href = '/#new'
  else loginFor('/#new', 'seller')
}
actions.reveal = () => {
  const input = $('dialog [name=password]')
  input.type = input.type === 'text' ? 'password' : 'text'
  $('.reveal').textContent = input.type === 'text' ? 'Скрыть пароль' : 'Показать пароль'
}
function header() {
  const tab =
    params.get('tab') || (room ? 'deals' : location.pathname === '/contract.html' ? 'messages' : 'feed')
  let links = '',
    account = ''
  if (demo) account += demoButton()
  if (!user) {
    account += btn('Войти', 'auth:login', 'plain')
    if (!isAdmin) links = guestLinks()
    if (!isAdmin) account += btn('Регистрация', 'auth:register', 'primary')
  } else {
    if (!isAdmin) {
      const tabs = seller
        ? { feed: 'Мои заказы', people: 'Исполнители' }
        : { feed: 'Найти работу', responses: 'Отклики' }
      tabs.deals = 'Сделки'
      tabs.messages = 'Сообщения'
      links = Object.entries(tabs)
        .map(
          ([key, title]) =>
            '<a class="' +
            (tab === key && location.pathname !== '/profile.html' ? 'selected' : '') +
            '" href="/?tab=' +
            key +
            '">' +
            title +
            '</a>',
        )
        .join('')
      if (seller && !demo) account += '<a class="pro-link" href="/profile.html#pro">Pro</a>'
      account +=
        bellButton() +
        '<a class="identity" href="/profile.html"><span>' +
        esc(user.name[0]) +
        '</span><b>' +
        esc(user.name.split(' ')[0]) +
        '</b></a>'
    } else account += btn('Выйти', 'logout')
  }
  $('header').innerHTML = view('header', { links, account })
}
function loginFor(path, role) {
  sessionStorage.setItem('returnTo', safePath(path) || '/')
  actions.auth('register', role)
}
