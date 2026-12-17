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
const units = (n) => Number(n).toLocaleString('ru-RU') + ' уч. ед.'
const rub = (n) => Number(n).toLocaleString('ru-RU') + ' ₽'
const roles = { user: 'Исполнитель', seller: 'Заказчик', admin: 'Администратор' }
const states = {
  open: 'Открыт',
  expired: 'Срок истёк',
  paused: 'Приостановлен',
  archived: 'В архиве',
  closed: 'Закрыт',
  assigned: 'Исполнитель выбран',
  changed: 'Условия изменены',
  invited: 'Приглашение',
  sent: 'Отправлен',
  viewed: 'Просмотрен',
  talk: 'Идёт обсуждение',
  offered: 'Предложены условия',
  chosen: 'Выбрали вас',
  lost: 'Выбрали другого',
  rejected: 'Отклонён',
  withdrawn: 'Отозван',
  created: 'Ожидается резерв',
  ready: 'Можно начинать',
  frozen: 'Сумма зарезервирована',
  in_progress: 'В работе',
  submitted: 'На проверке',
  revision: 'На доработке',
  disputed: 'Учебный спор',
  completed: 'Завершена',
  refunded: 'Возврат',
  cancelled: 'Отменена',
}
const demo = document.body.dataset.demo === 'yes'
const params = new URLSearchParams(location.search)
let data = {},
  seller = false,
  refresh = async () => {},
  lastRevision = -1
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
  const v = await r.json().catch(()=>({detail:r.status===413?'Слишком большой объём данных':'Сервер временно недоступен'}))
  if (!r.ok) throw Error(typeof v.detail === 'string' ? v.detail : 'Проверьте введённые данные')
  return v
}
window.onunhandledrejection = (e) => {
  notice(e.reason instanceof TypeError?'Не удалось выполнить действие. Проверьте соединение и повторите.':e.reason.message)
  e.preventDefault()
}
const btn = (text, action, cls = '') =>
  `<button type="button" class="${cls}" data-action="${action}">${text}</button>`
dialog.addEventListener('close', () => {
  const alert = dialog.querySelector('[role=alert]')
  if (alert) document.body.append(alert)
})
const actions = {
  close: () => dialog.close(),
  logout: async () => {
    if (hosted && isAdmin) {
      location.href = '/signout-with-chatgpt?return_to=%2F'
      return
    }
    sessionStorage.removeItem('returnTo')
    await api('/logout', {})
    location.href = '/'
  },
}
document.onclick = (e) => {
  const b = e.target.closest('[data-action]')
  if (b) {
    if (b.disabled) return
    const [key, ...args] = b.dataset.action.split(':')
    if (!actions[key]) return notice('Обновите страницу для продолжения')
    const result = actions[key](...args)
    if (result?.finally) {
      b.disabled = true
      result.finally(() => {
        b.disabled = false
      })
    }
  }
}
function modal(title, body) {
  document.body.append($('[role=alert]'))
  if ($('#incoming')) document.body.append($('#incoming'))
  dialog.innerHTML = `<div class="row"><h2>${title}</h2>${btn('Закрыть', 'close', 'plain')}</div>` + body
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('input:not([type=hidden]),textarea,select')?.focus({ preventScroll: true })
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
function safePath(value) {
  if (!value) return ''
  try {
    const u = new URL(value, location.origin)
    if (
      u.origin === location.origin &&
      /^\/(?:((?:user|seller|contract|order|deal|profile)\.html))?$/.test(u.pathname)
    )
      return u.pathname + u.search + u.hash
  } catch {}
  return ''
}
const date = (v, time = false) =>
  v
    ? new Date(v).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: new Date(v).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
        hour: time ? '2-digit' : undefined,
        minute: time ? '2-digit' : undefined,
      })
    : 'Срок не указан'
const localTime = (ms) =>
  ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
const list = (rows, fn) => rows.map(fn).join('')
const route = (job, worker) => '/contract.html?job=' + job + '&worker=' + worker
const detail = (job) => '/order.html?job=' + job
const profileLink = (id, name) =>
  isAdmin ? esc(name) : '<a class="textlink" href="/profile.html?id=' + id + '">' + esc(name) + '</a>'
const empty = (title, text = '', action = '') =>
  view('empty', { title: esc(title), text: esc(text), action })
const outside = (url, label = 'Посмотреть пример') =>
  url && /^https:\/\//.test(url)
    ? '<a class="textlink" target="_blank" rel="noopener noreferrer" href="' +
      esc(url) +
      '">' +
      label +
      ' ↗</a>'
    : ''
const options = (items, selected) =>
  list(items, (x) => '<option ' + (x === selected ? 'selected' : '') + '>' + esc(x) + '</option>')
const read = (path) => api('/api/' + path)
async function send(path, values = {}) {
  const body = { ...values, nonce: crypto.randomUUID() }
  try {
    return await api('/api/' + path, body)
  } catch (e) {
    if (!(e instanceof TypeError)) throw e
    return api('/api/' + path, body)
  }
}
function confirmForm(title, markup, submit, fn) {
  modal(title, '<form>' + markup + '<button class="primary">' + submit + '</button></form>')
  form($('dialog form'), async (fields) => {
    await fn(fields)
    dialog.close()
    await update()
  })
}
actions.report = (job, w) =>
  confirmForm(
    'Сообщить о проблеме',
    field('Что произошло?', 'text', '', 'area') +
      '<small>Модератор увидит обращение и историю диалога. Площадка не возвращает деньги за прямые заказы.</small>',
    'Отправить жалобу',
    async (fields) => {
      await send('report?job=' + job + '&worker=' + w, fields)
      notice('Жалоба передана', true)
    },
  )
const svg = (path) =>
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  path +
  '"/></svg>'
const icons = {
  bell: svg('M6 9a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8M10 21h4'),
  save: svg('M5 4Q5 3 6 3H18Q19 3 19 4V21L12 16L5 21Z'),
  search: svg('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15L21 21'),
  filter: svg('M3 7H8M12 7H21M3 17H13M17 17H21M8 5H12V9H8ZM13 15H17V19H13Z'),
  arrow: svg('M4 12H20M14 6L20 12L14 18'),
}
