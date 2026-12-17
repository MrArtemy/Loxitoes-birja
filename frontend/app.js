// Страница назначает свою функцию refresh. Формы в диалоге при обновлении остаются открыты.
let loading = Promise.resolve()
function update() {
  loading = loading
    .catch(() => {})
    .then(async () => {
      if (user && !isAdmin) {
        const previous = data.items ? data.items[0]?.id || 0 : undefined
        data = await read(
          'summary' + (room || location.pathname === '/contract.html' ? '?compact=1' : ''),
        )
        lastRevision = data.rev
        if (user.role !== data.me.role) return location.reload()
        user = data.me
        notifications()
        const recent = data.items[0]
        if (previous !== undefined && recent?.id > previous && !recent.seen && !dialog.open)
          notice(recent.title, true)
      } else lastRevision = (await read('pulse')).rev
      try {
        await refresh()
      } catch (e) {
        lastRevision = -1
        throw e
      }
    })
  return loading
}
async function watch() {
  try {
    if (!document.hidden) {
      const pulse = await read('pulse')
      if (pulse.uid !== (user?.id ?? -1)) {
        if (pulse.uid === -1 && user && !isAdmin)
          sessionStorage.setItem('returnTo', safePath(location.pathname + location.search))
        return location.reload()
      }
      if (
        pulse.rev !== lastRevision ||
        (user?.pro === 'on' && user.expires && user.expires <= Date.now())
      )
        await update()
      $('#connection').hidden = true
    }
  } catch {
    $('#connection').hidden = false
    lastRevision = -1
  }
  setTimeout(watch, hosted ? 3500 : 1200)
}
async function start() {
  try {
    user = await api('/me')
    if (user?.legacy) {
      const email = user.email
      user = null
      main.innerHTML = '<h1>Сохранить прежний профиль</h1>'
      modal(
        'Задайте пароль',
        '<form>' +
          field('Почта', 'email', email, 'email') +
          field('Пароль', 'password', '', 'password') +
          '<button>Сохранить</button></form>',
      )
      form($('dialog form'), (d) => enter(d, '/activate'))
      return
    }
    seller = user?.role === 'seller'
    header()
    const alias = location.pathname.match(/^\/(jobs|specialist)\/(\d+)$/)
    if (alias) {
      const job = alias[1] === 'jobs'
      params.set(job ? 'job' : 'id', alias[2])
      history.replaceState(null, '', (job ? '/order.html?job=' : '/profile.html?id=') + alias[2])
    }
    const path = location.pathname
    const old = params.get('project') || params.get('responses')
    if (old && /^\d+$/.test(old)) return location.replace(detail(old))
    if (location.hash === '#guarantor')
      modal(
        'Условия расчёта',
        '<p>Прямой заказ бесплатный. Стороны рассчитываются самостоятельно. Loxito не хранит деньги и не гарантирует оплату.</p>',
      )
    if (
      !user &&
      (isAdmin || room || path === '/contract.html' || (path === '/profile.html' && !params.get('id')))
    ) {
      sessionStorage.setItem('returnTo', path + location.search)
      main.innerHTML = empty(
        'Войдите, чтобы продолжить',
        'Вернём вас на эту страницу.',
        btn('Войти', 'auth:login', 'primary'),
      )
      actions.auth('login')
      return
    }
    if (!isAdmin && path === '/' && location.hash.startsWith('#join-')) {
      await joinPage()
      return
    }
    if (room || path === '/contract.html') refresh = dealPage
    else if (isAdmin) refresh = dashboard
    else if (path === '/profile.html') refresh = profilePage
    else if (path === '/order.html') refresh = orderPage
    else refresh = market
    await update()
    main.removeAttribute('aria-busy')
    if (location.hash === '#new' && seller && typeof actions.new === 'function') {
      history.replaceState(null, '', '/')
      actions.new()
    }
    if (path === '/order.html' && params.get('repeat') && seller && currentOrder.chosen)
      actions.manage('repeat')
    if (path === '/order.html' && params.get('apply') && user?.role === 'user' && currentOrder?.canApply)
      actions.apply()
    if (path === '/profile.html' && !seller && params.get('alerts') === '1') {
      history.replaceState(null, '', '/profile.html')
      actions.addAlert()
    }
    watch()
  } catch (e) {
    main.removeAttribute('aria-busy')
    main.innerHTML = empty(
      'Страница недоступна',
      e.message,
      btn('Повторить', 'retry') + ' <a href="/">К заказам</a>',
    )
  }
}
actions.retry = () => location.reload()
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && user && (room || location.pathname === '/contract.html')) update()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) update()
})
start()
