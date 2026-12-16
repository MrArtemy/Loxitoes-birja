// Общие функции для форм, кнопок, запросов к серверу и сообщений.
const $ = (s) => document.querySelector(s),
  main = $('main'),
  dialog = $('dialog')
const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
// Берём разметку из templates/*.html и заменяем {{имя}}.
// Текст от пользователя сначала пропускаем через esc(), готовые кнопки вставляем как HTML.
function view(name, values = {}) {
  const html = document.getElementById('tpl-' + name).innerHTML
  return html.replace(/{{(\w+)}}/g, (_, key) => values[key] ?? '').trim()
}
const rub = (n) => Number(n).toLocaleString('ru-RU') + ' ₽'
const roles = { user: 'Исполнитель', seller: 'Заказчик', admin: 'Администратор' }
const states = {
  created: 'Создана',
  frozen: 'Сумма заморожена',
  in_progress: 'В работе',
  submitted: 'На проверке',
  completed: 'Завершена',
  disputed: 'Спор',
  refunded: 'Возврат',
}
const hosted = document.body.dataset.hosted === 'yes'
const isAdmin = document.body.dataset.admin === 'yes',
  room = location.pathname === '/deal.html'
let user, timer
function notice(msg, success = false) {
  const el = $('[role=alert]')
  ;(dialog.open ? dialog : document.body).append(el)
  el.classList.toggle('success', success)
  el.hidden = false
  el.textContent = msg
  clearTimeout(timer)
  timer = setTimeout(() => (el.hidden = true), 4000)
}
async function api(url, data, method = data ? 'POST' : 'GET') {
  const r = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (r.status === 401 && url === '/me') return null
  const v = await r.json()
  if (!r.ok) throw Error(typeof v.detail === 'string' ? v.detail : 'Проверьте введённые данные')
  return v
}
window.onunhandledrejection = (e) => {
  notice(e.reason.message)
  e.preventDefault()
}
const btn = (text, action, cls = '') =>
  `<button type="button" class="${cls}" data-action="${action}">${text}</button>`
const actions = {
  close: () => dialog.close(),
  logout: async () => {
    if (hosted && isAdmin) {
      location.href = '/signout-with-chatgpt?return_to=%2F'
      return
    }
    await api('/logout', {})
    location.href = '/'
  },
}
document.onclick = (e) => {
  const b = e.target.closest('[data-action]')
  if (b) {
    const [key, ...args] = b.dataset.action.split(':')
    actions[key](...args)
  }
}
function modal(title, body) {
  document.body.append($('[role=alert]'))
  if ($('#incoming')) document.body.append($('#incoming'))
  dialog.innerHTML =
    `<div class="row"><h2>${title}</h2>${btn('Закрыть', 'close', 'plain')}</div>` + body
  dialog.showModal()
}
const field = (label, key, value = '', type = 'text', required = true) =>
  `<label>${label}${type === 'area' ? `<textarea name="${key}" ${required ? 'required' : ''}>${esc(value)}</textarea>` : `<input type="${type}" name="${key}" value="${esc(value)}" ${type === 'number' ? 'min="1"' : ''} ${type === 'password' ? 'minlength="8" maxlength="128"' : ''} ${required ? 'required' : ''}>`}</label>`
function form(el, fn) {
  el.onsubmit = async (e) => {
    e.preventDefault()
    const b = el.querySelector('button:not([type=button])')
    b.disabled = true
    try {
      await fn(Object.fromEntries(new FormData(el)))
    } finally {
      b.disabled = false
    }
  }
}
const dealStatus = (d) => states[d.status === 'in_progress' && d.submitted ? 'submitted' : d.status]
const dealLink = (d) =>
  `<a class="card row" href="/deal.html?id=${d.id}"><div><small>${dealStatus(d)} · № ${d.id}</small><h3>${esc(d.title)}</h3></div><b>${rub(d.budget)}</b></a>`
