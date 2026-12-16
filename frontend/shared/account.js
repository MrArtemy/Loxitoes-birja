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
    `<form class="signin">${reg ? `<label>Ваша роль<select name="role"><option value="user">Исполнитель</option><option value="seller" ${role === 'seller' ? 'selected' : ''}>Заказчик</option></select></label>` + field('Имя или компания', 'name') : ''}
 ${field('Электронная почта', 'email', '', 'email')}${field('Пароль от 8 символов', 'password', '', 'password')}
 <button class="primary">${reg ? 'Создать аккаунт' : 'Войти'}</button></form>
 ${isAdmin ? '' : btn(reg ? 'Уже есть аккаунт? Войти' : 'Зарегистрироваться', reg ? 'auth:login' : 'auth:register', 'plain')}`,
  )
  $('dialog [name=email]').autocomplete = 'email'
  const password = $('dialog [name=password]')
  password.autocomplete = reg ? 'new-password' : 'current-password'
  password.after(
    Object.assign(document.createElement('button'), {
      type: 'button',
      className: 'plain reveal',
      textContent: 'Показать пароль',
      onclick(e) {
        e.preventDefault()
        password.type = password.type === 'text' ? 'password' : 'text'
        this.textContent = password.type === 'text' ? 'Скрыть пароль' : 'Показать пароль'
      },
    }),
  )
  form($('dialog form'), (d) => enter(d, '/' + mode))
}
function header() {
  $('header').innerHTML =
    `<nav><a class="brand" href="/"><img width="36" height="36" alt="" src="/logo.svg">loxito</a>
 ${isAdmin ? '<a href="/">Администрирование</a>' : `${hosted ? '<a class="home" href="/">Заказы</a>' : demoButtons()}<a class="nav-guard" href="/user.html#guarantor">Гарант loxito</a>`}
 <div class="right">${user ? `<a class="identity" href="/">${esc(user.name)}</a>` + btn('Выйти', 'logout', 'plain') : btn('Войти', 'auth:login', 'plain') + (isAdmin ? '' : btn('Регистрация', 'auth:register', 'primary'))}</div></nav>`
}
