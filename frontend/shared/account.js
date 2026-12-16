// Вход, регистрация, навигация и выбор роли.
async function enter(data, path = '/login') {
  const role = await api(path, data)
  location.href = role === 'admin' ? '/' : '/' + role + '.html'
}
actions.auth = (mode, role) => {
  if (role !== 'seller' && mode === 'register' && sessionStorage.getItem('template'))
    role = 'seller'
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
  if (reg) $('dialog [name=role]').value = role || 'user'
  form($('dialog form'), (d) => enter(d, '/' + mode))
}
actions.reveal = () => {
  const input = $('dialog [name=password]')
  input.type = input.type === 'text' ? 'password' : 'text'
  $('.reveal').textContent = input.type === 'text' ? 'Скрыть пароль' : 'Показать пароль'
}
function header() {
  const home = hosted || isAdmin ? '<a class="home" href="/">Заказы</a>' : demoButtons()
  $('header').innerHTML = view('header', {
    links: isAdmin
      ? '<a href="/">Администрирование</a>'
      : home + '<a class="nav-guard" href="/user.html#guarantor">Гарант loxito</a>',
    account: user
      ? '<a class="identity" href="/">' + esc(user.name) + '</a>' + btn('Выйти', 'logout', 'plain')
      : btn('Войти', 'auth:login', 'plain') +
        (isAdmin ? '' : btn('Регистрация', 'auth:register', 'primary')),
  })
}
