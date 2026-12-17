const personId = Number(params.get('id'))
async function profilePage() {
  const p = await read('person?id=' + (personId || user?.id))
  const mine = user?.id === p.id
  let buttons = '',
    settings = ''
  if (mine) {
    buttons = btn('Изменить профиль', 'editProfile', 'primary') + btn('Выйти', 'logout', 'plain')
    if (demo)
      settings =
        '<section class="card"><small>Учебный баланс · симуляция</small><h2>' +
        units(data.balance / 100) +
        '</h2></section>'
    if (seller) settings += await proPanel()
    if (!seller && user.renewal)
      settings +=
        '<section class="card stack">Pro · автопродление за 490 ₽ каждые 30 дней' +
        btn('Отключить автопродление', 'stopRenew') +
        '</section>'
    if (!seller)
      settings +=
        '<section class="card stack"><h3>Подписки</h3>' +
        list(
          data.alerts,
          (a, i) =>
            '<div>' +
            esc(a.term) +
            ' · от ' +
            rub(a.min_budget) +
            btn('Удалить', 'removeAlert:' + i, 'plain') +
            '</div>',
        ) +
        btn('Добавить подписку', 'addAlert') +
        '</section>'
  } else if (seller && user.pro === 'on' && p.role === 'user')
    buttons = btn('В избранные с заметкой', 'note')
  if (mine) {
    buttons += btn(seller ? 'Стать исполнителем' : 'Стать заказчиком', 'switchRole')
    settings += view('accountTools', {
      mail: user.emailConfirmed ? 'Почта подтверждена' : btn('Подтвердить почту', 'code:email'),
    })
    if (!seller) buttons += btn('Добавить работу', 'upload')
  }
  if (!mine && !user && p.listed && p.available) {
    buttons += btn('Пригласить в заказ', 'guestInvite', 'primary')
    actions.guestInvite = () => loginFor('/profile.html?id=' + p.id + '&invite=1', 'seller')
  }
  if (p.listed) {
    buttons += btn('Поделиться', 'shareProfile')
    actions.shareProfile = () => actions.share('/specialist/' + p.id)
  }
  if (!mine && p.listed && seller && p.available)
    buttons += btn('Пригласить в заказ', 'requestWork:' + p.id, 'primary')
  const projects = list(
    p.projects,
    (x) =>
      '<article class="project">' +
      cover(x.id, x.name) +
      '<p class="copy">' +
      esc(x.caption) +
      '</p><small>' +
      esc(x.technology) +
      ' · Добавлено автором</small>' +
      (mine
        ? '<div class="wrap profileTools">' +
          (!seller
            ? btn(
                p.avatar === x.id ? 'Снять аватар' : 'На аватар',
                'portrait:avatar:' + (p.avatar === x.id ? '' : x.id),
              ) +
              btn(
                p.banner === x.id ? 'Снять обложку' : 'На обложку',
                'portrait:banner:' + (p.banner === x.id ? '' : x.id),
              )
            : '') +
          btn('Удалить', 'removeFile:' + x.id, 'plain') +
          '</div>'
        : '') +
      '</article>',
  )
  main.innerHTML = view('person', {
    services: serviceCards(p, mine),
    portrait:
      (p.banner ? '<div class="profileBanner">' + cover(p.banner, 'Обложка') + '</div>' : '') +
      (p.avatar ? '<div class="profileAvatar">' + cover(p.avatar, p.name) + '</div>' : ''),
    role: roles[p.role] + (p.role === 'user' ? (p.available ? ' · Доступен' : ' · Занят') : ''),
    name: esc(p.name),
    bio: esc(p.bio),
    specialty: esc(p.specialty) + (p.rate ? ' · от ' + rub(p.rate) : ''),
    projects: projects ? '<h2>Портфолио</h2>' + projects : '',
    skills: list((p.skills || '').split(',').filter(Boolean), (x) => '<span>' + esc(x) + '</span>'),
    portfolio: outside(p.portfolio),
    completed: p.completed,
    reviews:
      list(
        p.reviews,
        (x) =>
          '<div class="card"><b>' +
          esc(x.name) +
          '</b> · ' +
          date(x.stamp) +
          '<p class="copy">' +
          esc(x.body) +
          '</p></div>',
      ) || '<p>Отзывов пока нет</p>',
    buttons,
    settings,
  })
  showImages()
  if (params.get('service') && user && !mine && p.available && p.services.length) {
    const key = params.get('service')
    params.delete('service')
    history.replaceState(null, '', '/profile.html?id=' + p.id)
    actions.orderService(key)
  }
  if (params.get('invite') === '1' && !mine && p.listed && seller && p.available) {
    params.delete('invite')
    history.replaceState(null, '', '/profile.html?id=' + p.id)
    await actions.requestWork(p.id)
  }
}
actions.editProfile = () => {
  modal(
    'Профиль',
    view('profileForm', {
      name: esc(user.name),
      bio: esc(user.bio),
      skills: esc(user.skills),
      portfolio: esc(user.portfolio),
      categories: options(data.categories, user.exampleCategory),
    }),
  )
  $('#workerFields').hidden = seller
  $('dialog [name=available]').checked = user.available !== false
  form($('dialog form'), async (fields) => {
    await send('profile', { ...fields, available: !!fields.available })
    dialog.close()
    await update()
    header()
    notifications()
  })
}
actions.addAlert = () =>
  confirmForm(
    'Подписка',
    field('Категория или запрос', 'term') + field('Бюджет от', 'min', '0'),
    'Подписаться',
    (x) => send('preference', { term: x.term, min: +x.min }),
  )
actions.removeAlert = async (i) => {
  await send('preference', { term: data.alerts[i].term, remove: true })
  await update()
}
let subscription,
  checkedReturn = false,
  proScroll = false
async function proPanel() {
  const items = list(
    data.privateItems,
    (x, i) =>
      '<section>' +
      (x.kind === 'note'
        ? profileLink(+x.label, x.name || 'Исполнитель № ' + x.label)
        : '<b>' + esc(x.label) + '</b>') +
      '<p class="copy">' +
      esc(x.body) +
      '</p>' +
      btn('Удалить', 'forget:' + i, 'plain') +
      '</section>',
  )
  const enabled =
    items +
    '<small>Откройте профиль исполнителя, чтобы добавить заметку.</small>' +
    btn('Сохранить требования', 'brief') +
    btn('Скачать закрытые заказы CSV', 'csv')
  if (demo)
    return view('pro', {
      actions: user.pro === 'on' ? enabled : btn('Попробовать бесплатно', 'pro:on', 'primary'),
    })
  const returning = !checkedReturn && params.get('payment') === 'return'
  checkedReturn = true
  subscription = returning ? await send('billing', { action: 'sync' }) : await read('billing')
  if (returning) {
    history.replaceState(null, '', '/profile.html#pro')
    if (subscription.active && user.pro !== 'on') setTimeout(update, 0)
  }
  const { active, until, ready, automatic, pending, history: payments } = subscription
  if (!pending && dialog.querySelector('#bankLink')) dialog.close()
  const labels = {
    creating: 'Обрабатывается',
    pending: 'Ожидает оплаты',
    succeeded: 'Оплачено',
    canceled: 'Отменено',
    refunded: 'Возврат',
  }
  const log = list(
    payments,
    (row) =>
      '<div class="payment"><small>' +
      date(row.created_ms, true) +
      (row.ref ? ' · Счёт ' + esc(row.ref.slice(0, 8)) : '') +
      '</small><div class="row">' +
      labels[row.state] +
      '<b>' +
      rub(row.amount / 100) +
      '</b></div>' +
      (row.refunded ? 'Возвращено ' + rub(row.refunded / 100) : '') +
      '</div>',
  )
  let actions = ''
  if (active) actions = enabled + (automatic ? btn('Отключить автопродление', 'stopRenew', 'plain') : '')
  else if (pending)
    actions =
      '<p>Проверяем оплату автоматически. Если вы закрыли страницу оплаты, вернитесь к текущему платежу.</p>' +
      btn('Проверить статус', 'syncPayment') +
      (ready && !payments[0]?.renewal ? btn('Продолжить оплату', 'resumePayment', 'primary') : '')
  else if (ready) actions = btn('Подключить Pro', 'checkout', 'primary')
  else actions = '<div class="unavailable">Оплата пока недоступна. Бесплатные функции работают.</div>'
  if (!active && automatic) actions += btn('Отключить автопродление', 'stopRenew', 'plain')
  if (!proScroll && location.hash === '#pro') {
    proScroll = true
    requestAnimationFrame(() => $('#pro')?.scrollIntoView())
  }
  return view('pro', {
    badge: active ? '<b class="textlink">Активна</b>' : '',
    info: active
      ? '<p>Доступ до ' +
        date(until, true) +
        '. ' +
        (automatic ? 'Затем 490 ₽ каждые 30 дней.' : 'Автопродление выключено.') +
        '</p>'
      : view('benefits'),
    actions,
    history: log ? '<details><summary>История платежей</summary>' + log + '</details>' : '',
  })
}
async function checkout(auto) {
  const result = await send('billing', { action: 'checkout', agree: true, price: 490, auto })
  if (result.url) {
    modal(
      'Счёт Loxito',
      view('invoice', {
        reference: esc(result.invoice.slice(0, 8)),
        amount: rub(result.amount / 100),
        bank: esc(result.url),
      }),
    )
    await update()
    return
  }
  dialog.close()
  await update()
}
actions.resumePayment = () => checkout(subscription.pendingAuto)
actions.checkout = () => {
  const renewal = subscription.canRenew
    ? '<label class="check"><input name="auto" type="checkbox">Сохранить способ оплаты в банке и автоматически продлевать Pro за 490 ₽ каждые 30 дней</label>'
    : ''
  modal('Подписка', view('checkout', { renewal }))
  const el = $('dialog form')
  if (el.elements.auto)
    el.elements.auto.onchange = () =>
      ($('#paymentHint').textContent = el.elements.auto.checked
        ? 'Следующее списание через 30 дней. Отключить можно в профиле.'
        : 'Разовый платёж. Следующих списаний не будет.')
  form(el, (d) => checkout(!!d.auto))
}
actions.stopRenew = async () => {
  if (
    !confirm(
      'Отключить будущие списания? Уже начатый платёж может завершиться. Оплаченный доступ сохранится.',
    )
  )
    return
  await send('billing', { action: 'stop' })
  await update()
}
actions.syncPayment = async () => {
  const state = await send('billing', { action: 'sync' })
  if (!state.pending && dialog.querySelector('#bankLink')) dialog.close()
  await update()
  notice(
    state.active ? 'Pro подключён' : state.pending ? 'Ждём подтверждения банка' : 'Платёж не завершён',
  )
}
actions.pro = async (action) => {
  await send('pro', { action })
  await update()
}
actions.brief = () =>
  confirmForm(
    'Свои требования',
    field('Название шаблона', 'label') + field('Критерии', 'text', '', 'area'),
    'Сохранить',
    (x) => send('pro', { kind: 'brief', ...x }),
  )
actions.note = () =>
  confirmForm('Личная заметка', field('Что запомнить', 'text', '', 'area'), 'Сохранить', (x) =>
    send('pro', { kind: 'note', label: String(personId), ...x }),
  )
actions.forget = async (i) => {
  const { label, kind } = data.privateItems[i]
  await send('pro', { label, kind, remove: true })
  await update()
}
actions.csv = async () => {
  const csv = await send('csv', {})
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  a.download = 'loxito.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
actions.preferences = () => {
  modal('Видимость и уведомления', view('preferences'))
  $('#professional').hidden = seller
  const el = $('dialog form')
  for (const name of ['specialty', 'rate']) el.elements[name].value = user[name] || ''
  for (const name of ['listed', 'muteAlerts']) el.elements[name].checked = !!user[name]
  form(el, async (d) => {
    await send('settings', { ...d, rate: +d.rate, listed: !!d.listed, muteAlerts: !!d.muteAlerts })
    dialog.close()
    await update()
  })
}
actions.requestWork = async (worker) => {
  const jobs = await read('feed?forMatch=1')
  if (!jobs.length)
    return modal(
      'Нужен открытый заказ',
      '<p>Создайте задание и вернитесь к профилю для приглашения.</p>' +
        btn('Создать заказ', 'postJob', 'primary'),
    )
  modal(
    'Пригласить в заказ',
    '<form><select name="job" aria-label="Заказ">' +
      list(jobs, (x) => '<option value="' + x.id + '">' + esc(x.title) + '</option>') +
      '</select><button class="primary">Пригласить</button></form>',
  )
  form($('dialog form'), async (d) => {
    await send('invite?job=' + d.job, { worker: +worker })
    location.href = detail(d.job)
  })
}
actions.saveData = async () => downloadData(JSON.stringify(await read('export'), null, 2), 'loxito.json')
actions.signout = async () => {
  if (confirm('Выйти на всех устройствах?')) {
    await send('signout', { confirm: true })
    sessionStorage.clear()
    location.href = '/'
  }
}
actions.erase = async () => {
  if (confirm('Удалить аккаунт и портфолио без возможности восстановления?')) {
    await send('erase', { confirm: true })
    sessionStorage.clear()
    location.href = '/'
  }
}

// Услуга заполняет предложение. Дальше действует обычный процесс согласования.
function serviceCards(p, mine) {
  const own = mine && !seller
  if (!p.services.length && !own) return ''
  const cards = list(
    p.services,
    (s) =>
      '<article class="card stack"><div class="row"><h3>' +
      esc(s.title) +
      '</h3><strong>' +
      rub(s.price) +
      '</strong></div><small>Срок в днях · ' +
      s.days +
      ' · Раундов правок · ' +
      s.rounds +
      '</small><p class="copy">' +
      esc(s.result) +
      '</p><details><summary>Как проверить</summary><p class="copy">' +
      esc(s.criteria) +
      '</p></details><div class="wrap">' +
      (own
        ? btn('Изменить', 'service:' + s.key) + btn('Удалить', 'deleteService:' + s.key, 'plain')
        : !mine && p.available
          ? btn('Обсудить услугу', 'orderService:' + s.key, 'primary')
          : '') +
      '</div></article>',
  )
  actions.service = (key) => {
    const item = p.services.find((x) => x.key === key)
    modal(item ? 'Изменить услугу' : 'Новая услуга', view('service'))
    const el = $('dialog form')
    if (item) for (const x of el.elements) if (x.name) x.value = item[x.name]
    form(el, async (d) => {
      await send('service', { ...d, key, price: +d.price, days: +d.days, rounds: +d.rounds })
      dialog.close()
      await update()
    })
  }
  actions.deleteService = async (key) => {
    if (!confirm('Снять услугу? Открытые проекты сохранятся.')) return
    await send('service', { key, remove: true })
    await update()
  }
  actions.orderService = (key) => {
    const item = p.services.find((x) => x.key === key)
    if (!item) return notice('Услуга обновлена. Проверьте условия.')
    const path = '/profile.html?id=' + p.id + '&service=' + key
    if (!user) return loginFor(path, 'seller')
    if (!seller) {
      actions.buyAsClient = async () => {
        await send('role', { role: 'seller' })
        location.href = path
      }
      return modal('Нужен режим заказчика', btn('Переключиться и продолжить', 'buyAsClient', 'primary'))
    }
    modal(esc(item.title), view('orderService', { rounds: item.rounds }))
    const el = $('dialog form'),
      draft = 'service-' + user.id + '-' + key
    const values = JSON.parse(sessionStorage.getItem(draft) || 'null') || {
      ...item,
      deadline: localTime(Date.now() + item.days * 86400000),
    }
    for (const x of el.elements) if (x.name) x.value = values[x.name]
    el.oninput = () =>
      sessionStorage.setItem(draft, JSON.stringify(Object.fromEntries(new FormData(el))))
    form(el, async (d) => {
      const r = await send('orderService', {
        ...d,
        worker: p.id,
        key,
        price: +d.price,
        deadline: Date.parse(d.deadline),
      })
      sessionStorage.removeItem(draft)
      location.href = route(r.job, r.worker)
    })
  }
  return (
    '<section class="stack services"><div class="row"><h2>Услуги</h2>' +
    (own && p.services.length < 6 ? btn('Добавить услугу', 'service') : '') +
    '</div>' +
    cards +
    (!p.listed && own
      ? '<small>Профиль закрыт. Публикация доступна в настройках видимости.</small>'
      : '') +
    '</section>'
  )
}
actions.portrait = async (slot, file) => {
  await send('portrait', { slot, file })
  await update()
  if (file)
    document
      .querySelector(slot === 'avatar' ? '.profileAvatar' : '.profileBanner')
      ?.scrollIntoView({ block: 'center' })
  notice(file ? 'Фотография установлена' : 'Фотография снята')
}
