// Старт приложения. После проверки сессии открываем нужный экран.
window.onload = async () => {
  user = await api('/me')
  if (user?.legacy) {
    const email = user.email
    user = null
    header()
    main.innerHTML =
      `<section class="card onboard"><h2>Сохранить прежний профиль</h2><p>Задайте пароль для входа по почте.</p><form>` +
      field('Почта', 'email', email, 'email') +
      field('Новый пароль', 'password', '', 'password') +
      '<button class="primary">Сохранить пароль</button></form></section>'
    form($('.onboard form'), (data) => enter(data, '/activate'))
    return
  }
  header()
  if (user && !isAdmin) notifications()
  if (!user && (isAdmin || room || location.pathname === '/contract.html')) {
    main.innerHTML =
      '<h1>' + (isAdmin ? 'Панель администратора' : 'Войдите для просмотра сделки') + '</h1>'
    actions.auth('login')
    return
  }
  if (!isAdmin && typeof guarantorPage === 'function' && location.hash === '#guarantor')
    return guarantorPage()
  if (location.pathname === '/contract.html') return contractPage()
  if (room) return dealPage()
  if (isAdmin) return dashboard()
  return market()
}
