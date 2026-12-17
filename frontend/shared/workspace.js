function guestLinks() {
  return '<button class="plain" data-action="directory">Исполнители</button><button class="plain" data-action="rules">Как это работает</button>'
}
// Действия, общие для ленты, комнаты и профиля.
actions.switchRole = async () => {
  await send('role', { role: seller ? 'user' : 'seller' })
  if (location.hash.startsWith('#join-')) location.reload()
  else location.href = '/'
}
actions.share = async (path = location.href) => {
  const url = new URL(path, location.origin).href
  try {
    await navigator.clipboard.writeText(url)
    notice('Ссылка скопирована', true)
  } catch {
    prompt('Скопируйте ссылку', url)
  }
}
actions.directory = async () => {
  modal('Исполнители', view('directory'))
  const search = $('#directorySearch'),
    saved = $('#savedOnly')
  let seq = 0
  async function listPeople() {
    const serial = ++seq
    const rows = await read(
      'directory?q=' + encodeURIComponent(search.value) + (saved.checked ? '&saved=1' : ''),
    )
    if (serial !== seq || !$('#peopleList')) return
    $('#peopleList').innerHTML =
      list(
        rows,
        (p) =>
          '<article class="card stack">' +
          (p.cover ? cover(p.cover, p.specialty) : '') +
          '<h3>' +
          profileLink(p.id, p.name) +
          '</h3><span>' +
          esc(p.specialty || p.skills) +
          '</span><small>' +
          esc(p.skills) +
          (p.rate ? ' · от ' + rub(p.rate) : '') +
          '</small>' +
          list(
            p.services,
            (s) =>
              '<a class="row serviceLine" href="/profile.html?id=' +
              p.id +
              '&service=' +
              s.key +
              '"><span>' +
              esc(s.title) +
              '</span><b>' +
              rub(s.price) +
              '</b></a>',
          ) +
          '<div class="wrap"><a class="button" href="/profile.html?id=' +
          p.id +
          '">Профиль</a>' +
          (user && p.id !== user.id
            ? btn(
                p.saved ? 'Убрать из избранного' : 'В избранное',
                'bookmark:' + p.id + ':' + p.saved,
                'plain',
              )
            : '') +
          '</div></article>',
      ) ||
      '<p>' +
        (saved.checked
          ? 'Избранных специалистов пока нет.'
          : search.value
            ? 'Нет совпадений. Попробуйте другой навык.'
            : 'Публичных профилей пока нет. Разместите задачу, чтобы получить отклики.') +
        '</p>'
    showImages()
  }
  actions.bookmark = async (person, remove) => {
    await send('bookmark', { person: +person, remove: remove === '1' })
    await listPeople()
  }
  let timer
  search.oninput = () => {
    clearTimeout(timer)
    timer = setTimeout(listPeople, 200)
  }
  saved.onchange = listPeople
  saved.parentElement.hidden = !user
  if (!user || seller) $('#directoryAction').innerHTML = btn('Разместить заказ', 'postJob', 'primary')
  await listPeople()
}
function cover(file, caption) {
  return (
    '<img class="projectImage" data-cover="' + esc(file) + '" alt="' + esc(caption) + '" loading="lazy">'
  )
}
const pictures = new IntersectionObserver((entries) => {
  for (const item of entries)
    if (item.isIntersecting) {
      const img = item.target
      pictures.unobserve(img)
      read('showcase?file=' + img.dataset.cover)
        .then((f) => (img.src = 'data:' + f.mime + ';base64,' + f.content))
        .catch(() => img.remove())
    }
})
function showImages() {
  for (const img of document.querySelectorAll('img[data-cover]:not([src])')) pictures.observe(img)
}
actions.upload = (job, worker) => {
  modal(
    job ? 'Добавить материал' : 'Добавить работу',
    view('upload', {
      about: job
        ? ''
        : field('Что сделали и какой получили результат', 'caption', '', 'area') +
          field('Инструменты и технологии', 'technology', '', 'text', false),
      types: job ? '.jpg,.jpeg,.png,.pdf' : '.jpg,.jpeg,.png',
    }),
  )
  const el = $('dialog form')
  form(el, async (d) => {
    const file = d.file
    if (!file.size || file.size > 1048576) return notice('Выберите непустой файл до 1 МБ')
    const bytes = new Uint8Array(await file.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    await send('material', {
      job: +job || null,
      worker: +worker || null,
      name: file.name,
      content: btoa(binary),
      caption: d.caption,
      technology: d.technology,
    })
    dialog.close()
    await update()
  })
}
actions.removeFile = async (file) => {
  if (!confirm('Удалить файл? Его больше нельзя будет скачать.')) return
  await send('removeFile', { file })
  await update()
}
actions.file = async (file) => {
  const f = await read('download?file=' + file)
  downloadData(
    Uint8Array.from(atob(f.content), (v) => v.charCodeAt(0)),
    f.name,
  )
}
function downloadData(content, name) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
actions.support = () =>
  confirmForm(
    'Поддержка и обжалование',
    field('Опишите ситуацию без паролей и платёжных данных', 'text', '', 'area'),
    'Отправить',
    () =>
      send('support', { text: $('dialog textarea').value }).then(() =>
        notice('Обращение принято', true),
      ),
  )
actions.rules = () =>
  modal(
    'Как работает Loxito',
    view('rules', {
      support: user ? btn('Написать в поддержку', 'support') : btn('Войти для обращения', 'auth:login'),
    }),
  )

function renderFiles(r, j, w) {
  if (!isAdmin)
    $('#materials').innerHTML =
      '<section class="card stack"><div class="row"><h3>Материалы</h3>' +
      (r.canChat ? btn('Добавить файл', 'upload:' + j.id + ':' + w) : '') +
      '</div>' +
      list(
        r.materials,
        (f) =>
          '<div class="row">' +
          btn(esc(f.name) + ' · ' + Math.ceil(f.size / 1024) + ' КБ', 'file:' + f.id, 'plain') +
          (f.owner === user.id ? btn('Удалить', 'removeFile:' + f.id, 'plain') : '') +
          '</div>',
      ) +
      '<small>Только для участников. Удалять файлы может их автор.</small></section>'
}
function recoveryButton() {
  return btn('Забыли пароль?', 'code:reset', 'plain')
}
actions.backup = () => {
  modal(
    'Резервный код',
    '<p>Для восстановления пароля без почты. Новый код отменяет предыдущий.</p><form>' +
      field('Текущий пароль', 'password', '', 'password') +
      '<button class="primary">Создать код</button></form>',
  )
  form($('dialog form'), async (fields) => {
    const { code } = await api('/access', { ...fields, action: 'request', purpose: 'backup' })
    modal(
      'Сохраните код',
      '<p>Код можно использовать один раз в течение года. Храните его как пароль. После закрытия окна код больше не показывается.</p><textarea readonly>' +
        esc(code) +
        '</textarea>' +
        btn('Скачать код', 'saveCode', 'primary'),
    )
    actions.saveCode = () => downloadData(code, 'loxito-recovery.txt')
  })
}
actions.code = async (purpose) => {
  const email = $('dialog[open] [name=email]')?.value || ''
  let available = true
  if (purpose !== 'backup') {
    modal('Восстановление доступа', '<p role="status">Проверяем доступные способы…</p>')
    const status = dialog.querySelector('[role=status]')
    try {
      available = (await api('/access')).mail
    } catch (error) {
      status.innerHTML = btn('Повторить', 'code:' + purpose)
      throw error
    }
    if (!dialog.open || !status.isConnected) return
  }
  if (!available && purpose === 'reset') purpose = 'backup'
  if (!available && purpose === 'email')
    return modal(
      'Подтверждение почты',
      '<p>Письма пока не отправляются. Создайте резервный код для восстановления пароля.</p>' +
        btn('Резервный код', 'backup'),
    )
  const reset = purpose !== 'email'
  const next = () => {
    modal(
      purpose === 'backup' ? 'Восстановить пароль' : 'Код из письма',
      (purpose === 'backup'
        ? '<p>Введите резервный код, который вы сохранили в профиле. Доставка писем для этого не нужна.</p>'
        : '<p>Если аккаунт существует, код придёт на почту. Он действует 15 минут.</p>') +
        '<form>' +
        field('Код', 'token') +
        (reset ? field('Новый пароль', 'password', '', 'password') : '') +
        '<button class="primary">Подтвердить</button></form>',
    )
    form($('dialog form'), async (d) => {
      await api('/access', { ...d, purpose, action: 'confirm' })
      if (reset) {
        actions.auth('login')
        notice('Пароль изменён. Войдите заново.', true)
      } else {
        dialog.close()
        await update()
        notice('Почта подтверждена', true)
      }
    })
  }
  if (purpose === 'backup') return next()
  modal(
    reset ? 'Восстановить пароль' : 'Подтвердить почту',
    '<form>' +
      (reset
        ? field('Электронная почта', 'email', email, 'email')
        : '<p>Отправим код на почту вашего аккаунта.</p>') +
      '<button class="primary">Получить код</button></form>' +
      btn('У меня есть код', 'enterCode', 'plain') +
      (reset ? btn('Резервный код', 'code:backup', 'plain') : ''),
  )
  actions.enterCode = next
  form($('dialog form'), async (d) => {
    await api('/access', { ...d, purpose, action: 'request' })
    next()
  })
}

function fileAction(f) {
  return btn(esc(f.name), 'file:' + f.id, 'plain')
}
