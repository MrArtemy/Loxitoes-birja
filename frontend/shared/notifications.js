// Колокольчик, история и доставка новых событий.
const bellIcon =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M10 21h4"/></svg>'
function notifications() {
  const box = document.createElement('div')
  box.className = 'mailbox'
  box.innerHTML = `<button id="bell" aria-label="Уведомления" aria-expanded="false" aria-controls="inbox">${bellIcon}<i hidden></i></button>
 <section id="inbox" hidden><div class="row"><h3>Уведомления</h3>${btn('Прочитать все', 'readAll', 'plain')}</div>
 <div id="events"></div><div id="connection">Подключение…</div></section>`
  $('.right').prepend(box)
  const bell = $('#bell'),
    panel = $('#inbox'),
    badge = $('#bell i')
  const pop = document.createElement('div')
  pop.id = 'incoming'
  pop.setAttribute('aria-live', 'polite')
  document.body.append(pop)
  const toggle = (open) => {
    panel.hidden = !open
    bell.setAttribute('aria-expanded', String(open))
  }
  bell.onclick = () => {
    toggle(panel.hidden)
    pop.replaceChildren()
  }
  document.addEventListener('click', (e) => {
    if (!box.contains(e.target)) toggle(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      toggle(false)
      bell.focus()
    }
  })
  let latest = null,
    stream
  const baseTitle = () => document.title.replace(/^\(\d+\) /, '')
  const row = (x) => `<button class="event ${x.seen ? '' : 'unread'}" data-action="event:${x.id}">
 <strong>${esc(x.title)}</strong><div>${esc(x.body)}</div><time>${new Date(x.sent.replace(' ', 'T') + 'Z').toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></button>`
  let items = []
  actions.readAll = async () => {
    if (latest) await api('/notifications/read', { id: latest, all: true })
    pop.replaceChildren()
    stream.close()
    connect()
  }
  actions.event = async (id) => {
    const item = items.find((x) => x.id === +id)
    if (!item) return
    await api('/notifications/read', { id: item.id })
    location.href = item.href
  }
  async function display(data) {
    if (data.uid !== user.id) {
      stream.close()
      location.reload()
      return
    }
    items = data.items
    const fresh = latest === null ? [] : items.filter((x) => x.id > latest && !x.seen)
    latest = items[0]?.id || 0
    badge.hidden = !data.unread
    badge.textContent = data.unread > 99 ? '99+' : data.unread
    document.title = (data.unread ? '(' + data.unread + ') ' : '') + baseTitle()
    $('#inbox button').hidden = !data.unread
    $('#events').innerHTML = items.map(row).join('') || '<p>Здесь появятся отклики и контракты.</p>'
    if (fresh.length) {
      if (panel.hidden) {
        const layer = dialog.open ? dialog : document.body
        layer.append(pop)
        for (const x of fresh.slice(0, 3).reverse()) {
          pop.insertAdjacentHTML('afterbegin', row(x))
          const toast = pop.firstElementChild
          setTimeout(() => toast.remove(), 7000)
        }
      }
      if (typeof refreshMarket === 'function' && $('#list')) await refreshMarket()
    }
  }
  function connect() {
    // На Mac сервер присылает события. На хостинге проверяем их раз в 4 секунды.
    if (!hosted) {
      stream = new EventSource('/notifications/stream')
      stream.onopen = () => ($('#connection').textContent = 'Обновляется автоматически')
      stream.onerror = () => ($('#connection').textContent = 'Восстанавливаем соединение…')
      stream.addEventListener('logout', () => {
        stream.close()
        location.reload()
      })
      stream.onmessage = (e) => display(JSON.parse(e.data))
      return
    }
    let stopped = false,
      clock
    stream = {
      close: () => {
        stopped = true
        clearTimeout(clock)
      },
    }
    const tick = async () => {
      try {
        if (document.hidden) return
        const data = await api('/notifications')
        if (stopped) return
        $('#connection').textContent = 'Обновляется автоматически'
        await display(data)
      } catch (e) {
        $('#connection').textContent = 'Повторяем подключение…'
      } finally {
        if (!stopped) clock = setTimeout(tick, 4000)
      }
    }
    tick()
  }
  connect()
  dialog.addEventListener('close', () => document.body.append(pop))
  window.addEventListener('pagehide', () => stream.close())
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) connect()
  })
}
