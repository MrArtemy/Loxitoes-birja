actions.clients = async () => {
  modal('Свои клиенты', view('client'))
  const links = await read('links')
  if (!$('#activeLinks')) return
  $('#activeLinks').innerHTML = list(
    links,
    (x) =>
      '<div class="row"><span>' +
      esc(x.title) +
      '<br><small>До ' +
      date(x.expires, true) +
      '</small></span>' +
      btn('Отозвать', 'revoke:' + x.hash) +
      '</div>',
  )
  const el = $('#client')
  const key = 'client-' + user.id
  const draft = JSON.parse(sessionStorage.getItem(key) || '{}')
  for (const [name, value] of Object.entries(draft)) el.elements[name].value = value
  el.oninput = () => sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(new FormData(el))))
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  form(el, async (d) => {
    const x = await send('client', {
      ...d,
      price: +d.price,
      deadline: Date.parse(d.deadline),
      rounds: +d.rounds,
      token,
    })
    sessionStorage.removeItem(key)
    const url = location.origin + '/#join-' + token
    modal(
      'Приглашение готово',
      '<p>Скопируйте ссылку сейчас. Её можно использовать один раз до ' +
        date(x.expires, true) +
        '. Условия увидит любой, у кого есть ссылка.</p><input readonly aria-label="Ссылка на проект" value="' +
        esc(url) +
        '">' +
        btn('Скопировать ссылку', 'copyLink', 'primary'),
    )
    actions.copyLink = () => actions.share(url)
  })
}
actions.revoke = async (hash) => {
  await send('cancelLink', { hash })
  await actions.clients()
}
async function joinPage() {
  const token = location.hash.slice(6)
  const x = await send('preview', { token })
  main.removeAttribute('aria-busy')
  main.innerHTML = view('previewClient', {
    title: esc(x.title),
    name: esc(x.name),
    price: rub(x.price),
    deadline: date(x.deadline, true),
    result: esc(x.result),
    criteria: esc(x.criteria),
    rounds: x.rounds,
    action: x.own
      ? 'Вы создали это приглашение.'
      : user && !seller
        ? btn('Переключиться на заказчика', 'switchRole')
        : btn(user ? 'Открыть обсуждение' : 'Войти или зарегистрироваться', 'join', 'primary'),
  })
  actions.join = async () => {
    if (!user) return loginFor('/' + location.hash, 'seller')
    const r = await send('join', { token })
    location.replace(route(r.job, r.worker))
  }
}
window.addEventListener('hashchange', (e) => {
  if (location.hash.startsWith('#join-') || new URL(e.oldURL).hash.startsWith('#join-'))
    location.reload()
})
