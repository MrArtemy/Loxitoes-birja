function bellButton() {
  return (
    '<button class="icon" aria-label="Уведомления" data-action="inbox">' +
    icons.bell +
    '<i id="badge" hidden></i></button>'
  )
}
function notifications() {
  const badge = $('#badge')
  badge.hidden = !data.unread
  badge.textContent = data.unread
  document.title = (data.unread ? '(' + data.unread + ') ' : '') + 'loxito'
  if ($('#events')) showEvents()
}
function showEvents() {
  $('#events').innerHTML =
    list(data.items, (x) =>
      view('event', {
        id: x.id,
        state: x.seen ? '' : 'new',
        title: esc(x.title),
        body: esc(x.body),
        time: date(x.sent.replace(' ', 'T') + 'Z', true),
      }),
    ) || '<p>Новых событий пока нет</p>'
}
actions.inbox = () => {
  modal('Уведомления', view('inbox'))
  showEvents()
}
actions.readAll = async () => {
  if (data.items.length) await send('read', { id: data.items[0].id, all: true })
  await update()
}
actions.event = async (id) => {
  const item = data.items.find((x) => x.id === +id)
  await send('read', { id: +id })
  location.href = safePath(item.href) || '/'
}
