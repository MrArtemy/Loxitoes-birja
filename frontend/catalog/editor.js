// Черновики не уходят на сервер до публикации.
actions.new = () => editor({}, 'new')
function editor(j, mode) {
  const editing = mode === 'edit'
  const key = ['order', user.id, mode, j.id || 0].join('-')
  const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
  const initial = saved || {
    ...j,
    deadline: editing ? localTime(j.deadline) : '',
    budget: j.finalPrice || j.budget,
    invite: !!j.chosen,
  }
  const briefs = data.privateItems.filter((x) => x.kind === 'brief')
  modal(
    editing ? 'Изменить условия' : 'Создать заказ',
    view('editor', {
      submit: editing ? 'Обновить условия' : 'Опубликовать заказ',
      categories: options(data.categories),
      templates: briefs.length
        ? '<label>Свои требования<select id="reuse"><option value="">Выберите шаблон</option>' +
          options(briefs.map((x) => x.label)) +
          '</select></label>'
        : '',
      invite: j.chosen
        ? '<label class="check"><input type="checkbox" name="invite"> Пригласить прошлого исполнителя</label>'
        : '',
    }),
  )
  const el = $('#editor'),
    f = el.elements
  for (const x of el.querySelectorAll('[name]')) {
    if (x.type === 'checkbox') x.checked = !!initial[x.name]
    else if (initial[x.name] != null) x.value = initial[x.name]
  }
  if ($('#reuse'))
    $('#reuse').onchange = (e) => {
      const template = briefs.find((x) => x.label === e.target.value)
      if (template) {
        f.criteria.value = template.body
        save()
      }
    }
  function fields() {
    return {
      ...Object.fromEntries(new FormData(el)),
      flexible: f.flexible.checked,
      invite: f.invite?.checked || false,
    }
  }
  function preview() {
    const x = fields()
    if (el.dataset.quick) {
      const brief = localBrief(x.title)
      Object.assign(x, brief, { format: 'remote' })
      $('#draftBrief').textContent = x.title
        ? [brief.category, brief.result, brief.criteria].join(' · ')
        : ''
    }
    $('#city').hidden = x.format !== 'local'
    f.city.required = x.format === 'local'
    $('#preview div').innerHTML = card({
      ...x,
      title: x.title || 'Название заказа',
      budget: Number(x.budget),
      company: user.name,
      deadline: Date.parse(x.deadline),
      state: 'open',
      responses: 0,
    })
    $('#preview a').removeAttribute('href')
  }
  function save() {
    sessionStorage.setItem(key, JSON.stringify(fields()))
    $('#draft').textContent = 'Черновик сохранён в этой вкладке'
    preview()
  }
  actions.clear = () => {
    if (confirm('Очистить черновик?')) {
      sessionStorage.removeItem(key)
      el.reset()
      preview()
    }
  }
  const details = ['category', 'skills', 'description', 'result', 'criteria', 'format', 'flexible']
  function modeFields(quick) {
    for (const name of details) {
      const x = f[name]
      if (!['format', 'flexible'].includes(name)) x.required = !quick
      const label = x.closest('label')
      ;(label.closest('.pair') || label).hidden = quick
    }
    if (!quick && el.dataset.quick && f.title.value) actions.suggest()
    $('#quickHelp').hidden = !quick
    $('#briefHelp').hidden = quick
    el.dataset.quick = quick ? '1' : ''
    preview()
    for (const key of ['quick', 'detailed'])
      el.querySelector('[data-action=' + key + ']').setAttribute(
        'aria-pressed',
        String((key === 'quick') === quick),
      )
  }
  actions.quick = () => modeFields(true)
  actions.detailed = () => modeFields(false)
  actions.suggest = () => {
    const title = f.title.value.trim()
    if (!title) return notice('Сначала укажите, что нужно сделать')
    const brief = localBrief(title)
    for (const [name, value] of Object.entries(brief)) if (!f[name].value) f[name].value = value
    save()
    notice('Уточните формат, размеры и критерии приёмки', true)
  }
  modeFields(false)
  el.oninput = save
  preview()
  form(el, async () => {
    const x = fields()
    if (el.dataset.quick) {
      Object.assign(x, localBrief(x.title), { format: 'remote', flexible: false })
    }
    if (editing && !confirm('Участникам потребуется заново согласовать условия. Продолжить?')) return
    const result = await send(editing ? 'edit?job=' + j.id : 'publish', {
      ...x,
      version: j.version,
      budget: +x.budget,
      deadline: Date.parse(x.deadline),
      invite: x.invite ? j.chosen : null,
    })
    sessionStorage.removeItem(key)
    location.href = detail(result.job)
  })
}

function localBrief(title) {
  const [, category, skills, result, criteria] = [
    [
      /афиш|логотип|макет|баннер|дизайн/i,
      'Дизайн',
      'Дизайн',
      'Макет и исходник в согласованных размерах',
      'Проверить размеры, тексты и читаемость',
    ],
    [
      /сайт|бот|верстк|вёрстк|лендинг|программ/i,
      'Разработка',
      'Разработка',
      'Рабочая версия и инструкция по запуску',
      'Проверить основные действия и работу на телефоне',
    ],
    [
      /ролик|монтаж|видео/i,
      'Видео',
      'Монтаж',
      'Смонтированный ролик',
      'Согласовать длительность, разрешение и звук',
    ],
    [
      /стать|текст|копирайт/i,
      'Тексты',
      'Тексты',
      'Готовый текст в редактируемом формате',
      'Согласовать объём, структуру и аудиторию',
    ],
    [/.*/, 'Другое', 'Другое', title, 'Уточнить критерии до подтверждения условий'],
  ].find((x) => x[0].test(title))
  return { category, skills, description: title, result, criteria }
}
