// Создание заказа и сохранение черновика.
// Черновик привязан к заказчику и живёт только в текущей вкладке.
actions.new = () => {
  const key = 'order-' + user.id
  const draft = JSON.parse(sessionStorage.getItem(key) || '{}')
  modal(
    'Создать заказ',
    view('editor', {
      skills: ['Дизайн', 'Монтаж', 'Тексты', 'Съёмка', 'Excel', 'Ремонт', 'Доставка', 'Обучение']
        .map((x) => btn(x, 'skill:' + x))
        .join(''),
      shield,
    }),
  )
  const el = $('#editor'),
    f = el.elements
  for (const name of ['title', 'description', 'skills', 'budget', 'phone'])
    f[name].value = draft[name] || ''
  const split = () =>
    f.skills.value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  function update() {
    const raw = f.budget.value.replace(/\s/g, '')
    if (/^\d{1,9}$/.test(raw)) f.budget.value = Number(raw).toLocaleString('ru-RU')
    const valid = /^[1-9]\d{0,8}$/.test(raw)
    $('#calcLink').href = '/user.html?from=editor' + (valid ? '&amount=' + raw : '') + '#guarantor'
    $('#fee').textContent = valid ? rub((raw * 7) / 100) : '—'
    $('#net').textContent = valid ? rub((raw * 93) / 100) : '—'
    document.querySelectorAll('.suggestions button').forEach((b) =>
      b.setAttribute(
        'aria-pressed',
        split().some((x) => x.toLowerCase() === b.textContent.toLowerCase()),
      ),
    )
  }
  function save() {
    update()
    sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(new FormData(el))))
    $('#feedback').textContent = 'Черновик сохранён в этой вкладке'
    $('#feedback').className = ''
  }
  el.oninput = (e) => {
    e.target.removeAttribute('aria-invalid')
    save()
  }
  actions.skill = (tag) => {
    const list = split(),
      index = list.findIndex((x) => x.toLowerCase() === tag.toLowerCase())
    if (index < 0) list.push(tag)
    else list.splice(index, 1)
    f.skills.value = list.join(', ')
    f.skills.removeAttribute('aria-invalid')
    save()
  }
  actions.clearDraft = () => {
    if (!confirm('Очистить черновик?')) return
    sessionStorage.removeItem(key)
    dialog.close()
    actions.new()
  }
  update()
  if (draft.title) $('#feedback').textContent = 'Черновик восстановлен'
  form(el, async (data) => {
    data.budget = data.budget.replace(/\s/g, '')
    data.skills = [...new Set(split())].join(', ')
    const error = (name, msg) => {
      if (name) {
        f[name].setAttribute('aria-invalid', 'true')
        f[name].focus()
      }
      $('#feedback').textContent = msg
      $('#feedback').className = 'error'
    }
    if (!data.title.trim()) return error('title', 'Укажите название заказа')
    if (!data.description.trim()) return error('description', 'Опишите задачу')
    if (!data.skills || data.skills.length > 200)
      return error('skills', 'Укажите навыки в пределах 200 символов')
    if (!/^[1-9]\d{0,8}$/.test(data.budget))
      return error('budget', 'Введите целую сумму от 1 до 999 999 999 ₽')
    if (!/^\+?[0-9]{10,15}$/.test(data.phone.replace(/[ ()-]/g, '')))
      return error('phone', 'Проверьте номер с кодом страны')
    try {
      await api('/orders', data)
    } catch (e) {
      return error(null, e.message)
    }
    sessionStorage.removeItem(key)
    dialog.close()
    jobs = await api('/orders')
    mode = 'orders'
    actions.reset()
    notice('Заказ опубликован', true)
  })
}
