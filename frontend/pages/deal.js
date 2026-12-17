// До и после принятия используем один диалог пары по заказу.
const roomQuery = room
  ? '?deal=' + Number(params.get('id'))
  : '?job=' + Number(params.get('job')) + '&worker=' + Number(params.get('worker'))
let state,
  events = [],
  cursor = 0
const labels = {
  amend: 'Изменить по согласию',
  approveChange: 'Согласовать изменения',
  dropChange: 'Снять предложение',
  offer: 'Предложить условия',
  accept: 'Принять условия',
  decline: 'Отклонить условия',
  withdraw: 'Отозвать отклик',
  reject: 'Отклонить отклик',
  start: 'Начать работу',
  reserve: 'Создать учебный резерв',
  submit: 'Сдать работу',
  complete: 'Принять работу',
  revise: 'Запросить правки',
  dispute: 'Открыть спор',
  cancel: 'Отказаться до начала',
  proposeCancel: 'Предложить отмену',
  agreeCancel: 'Согласиться на отмену',
  refuseCancel: 'Продолжить сделку',
  remind: 'Напомнить',
  review: 'Оставить отзыв',
  payout: 'Выплатить исполнителю',
  refund: 'Вернуть заказчику',
  intervene: 'Закрыть из-за блокировки',
}
const nextStep = {
  created: 'Заказчик подтверждает учебный резерв. Реальных списаний нет.',
  frozen: 'Сумма зарезервирована в деморежиме. Ждём, когда исполнитель начнёт работу',
  ready: 'Условия согласованы. Исполнитель может начать работу.',
  in_progress: 'Исполнитель готовит результат. Когда всё будет готово, отправьте работу на проверку.',
  submitted: 'Заказчик проверяет результат по критериям.',
  revision: 'Исполнитель вносит исправления по замечаниям.',
  disputed: 'Модератор рассматривает спор. Работа приостановлена.',
  completed: 'Заказчик принял работу. Теперь можно обменяться отзывами.',
  cancelled: 'Сделка закрыта. Новых действий не требуется.',
  refunded: 'Спор решён. Учебная сумма возвращена.',
}
function reason(r) {
  const { deal: d, application: a, offer: o } = r
  if (d) {
    if (d.cancelBy)
      return d.cancelBy === user.id ? 'Ждём ответа на отмену.' : 'Вам предложили отменить сделку.'
    if (d.blocked) return 'Участник заблокирован. Модератор поможет завершить сделку.'
    return (
      (d.status === 'completed' && r.reviewed
        ? 'Отзыв сохранён. Публикация после ответа второй стороны или через 7 дней.'
        : nextStep[d.status]) + (d.status === 'submitted' ? ' Версия № ' + (d.used + 1) : '')
    )
  }
  if (r.job.state === 'paused') return 'Заказчик приостановил подбор. Согласование на паузе.'
  if (o)
    return o.author === user.id
      ? 'Ждём ответа второй стороны.'
      : 'Проверьте цену, срок и результат перед подтверждением.'
  if (['lost', 'withdrawn', 'closed', 'rejected'].includes(a.state))
    return 'Подбор завершён. История сохранена.'
  if (seller && ['invited', 'changed'].includes(a.state)) return 'Ждём нового отклика исполнителя.'
  if (a.state === 'invited' || a.state === 'changed') return 'Откройте заказ и проверьте условия.'
  return seller
    ? 'Напишите исполнителю или предложите условия.'
    : 'Заказчик получил отклик. Можно обсудить детали и предложить условия.'
}
const modeText = (o) =>
  o.guarded
    ? 'Учебные единицы. Денежных переводов нет.'
    : 'Расчёты вне площадки. Loxito не хранит деньги и не гарантирует оплату.'
function terms(r) {
  const { deal: d, offer: o, job: j, application: a } = r
  const t = d || o || {}
  const money = t.simulation || (!d && o?.guarded && demo && !o.legacy) ? units : rub
  return view('agreement', {
    heading: d ? 'Контракт № ' + d.id : o ? 'Предложение' : 'Условия заказа',
    orderLink: isAdmin
      ? 'Заказ № ' + j.id
      : '<a class="textlink" href="' + detail(j.id) + '">Открыть заказ № ' + j.id + '</a>',
    seller: profileLink(j.seller, j.company),
    worker: profileLink(r.worker, r.specialist),
    price: money(t.price || a?.price || j.budget),
    rate: t.rate ?? 0,
    fee: money(t.fee || 0),
    net: money(t.net ?? a?.price ?? j.budget),
    mode: modeText(t),
    result: esc(t.result || t.terms || j.result || j.description),
    criteria: esc(t.criteria || j.criteria || 'Не указаны'),
    rounds: t.rounds ?? 'Обсудите в чате',
  })
}
async function dealPage() {
  const r = (state = await read('room' + roomQuery + '&after=' + cursor))
  const { deal: d, job: j, application: a, offer: o, worker: w } = r
  if (!isAdmin) seller = user.id === j.seller
  const key = 'chat-' + user.id + '-' + j.id + '-' + w
  if (!$('#send')) {
    main.innerHTML = view('room')
    const f = $('#send'),
      input = f.elements.text
    input.value = sessionStorage.getItem(key) || ''
    input.oninput = () => sessionStorage.setItem(key, input.value)
    form(f, async (fields) => {
      await send('message' + roomQuery, fields)
      if (input.value === fields.text) {
        input.value = ''
        sessionStorage.removeItem(key)
      }
      await update()
    })
  }
  if (!isAdmin) renderFiles(r, j, w)
  $('#send').hidden = !r.canChat
  if (!cursor && r.old.length && !events.length)
    events = r.old.map((x) => ({
      kind: 'message',
      actor: x.actor,
      payload: { text: x.body },
      stamp: Date.parse(x.sent.replace(' ', 'T') + 'Z'),
    }))
  events.push(...r.log)
  cursor = r.log.at(-1)?.id || cursor
  const primary = [],
    secondary = []
  if (r.actions.includes('complete'))
    r.actions.sort((x, y) => Number(y === 'complete') - Number(x === 'complete'))
  for (const k of r.actions) {
    let label = labels[k]
    if (k === 'decline' && o?.author === user.id) label = 'Отозвать условия'
    if (k === 'offer' && o) label = 'Встречные условия'
    if (k === 'withdraw' && a.state === 'invited') label = 'Отклонить приглашение'
    const extra = [
      'amend',
      'dropChange',
      'dispute',
      'cancel',
      'remind',
      'proposeCancel',
      'withdraw',
      'reject',
    ].includes(k)
    const target = extra ? secondary : primary
    target.push(btn(label, 'perform:' + k, !extra && !primary.length ? 'primary' : ''))
  }
  if (!isAdmin) {
    if (!d && !seller && ['invited', 'changed'].includes(a.state))
      primary.unshift('<a class="button primary" href="' + detail(j.id) + '">Проверить заказ</a>')
    if (!primary.length && r.canChat)
      primary.push(btn(seller ? 'Написать исполнителю' : 'Написать заказчику', 'write', 'primary'))
    secondary.push(btn('Пожаловаться', 'report:' + j.id + ':' + w, 'plain'))
    if (seller && !j.privateTo && d?.status === 'completed')
      primary.push('<a class="button" href="' + detail(j.id) + '&repeat=1">Повторить заказ</a>')
    if (d?.status === 'completed') secondary.push(btn('Распечатать итог', 'print'))
  }
  const due = d?.deadline || o?.deadline || a?.deadline || j.deadline
  const open = $('#more')?.open
  $('#step').innerHTML = view('stage', {
    title: esc(j.title),
    status: states[d?.status || a?.state],
    deadline:
      (due && due < Date.now() && !['completed', 'cancelled', 'refunded'].includes(d?.status)
        ? 'Срок прошёл · '
        : '') + date(due, true),
    next: reason(r),
    summary:
      '<div class="wrap dealSummary">' +
      rub(d?.price || o?.price || a?.price || j.budget) +
      ' · <a href="#agreement">Условия</a>' +
      (!isAdmin ? '<a href="#materials">Материалы · ' + r.materials.length + '</a>' : '') +
      '</div>' +
      (d?.change ? changeSummary(d.change) : ''),
    actions: primary.join(''),
    extra: secondary.length
      ? '<details id="more"><summary>Другие действия</summary><div class="wrap">' +
        secondary.join('') +
        '</div></details>'
      : '',
  })
  if (open && $('#more')) $('#more').open = true
  $('#agreement').innerHTML =
    terms(r) +
    list(
      r.reviews,
      (x) =>
        '<div class="card"><small>' +
        (x.writer === user.id ? 'Ваш отзыв' : 'Отзыв партнёра') +
        '</small><p>' +
        esc(x.body) +
        '</p></div>',
    )
  const versions = events
    .filter((x) => ['submit', 'revise', 'refund', 'payout', 'intervene'].includes(x.kind))
    .reverse()
  $('#delivery').innerHTML = list(
    versions,
    (e) =>
      '<div class="card"><small>' +
      esc(e.payload.title) +
      ' · ' +
      date(e.stamp, true) +
      '</small><h3>' +
      (e.kind === 'submit' ? 'Версия № ' + e.payload.version : 'Комментарий') +
      '</h3><p class="copy">' +
      esc(e.payload.text) +
      '</p>' +
      outside(e.payload.url, 'Открыть результат') +
      '<p>Критерии · ' +
      esc(e.payload.criteria || d?.criteria || 'Не указаны') +
      (isAdmin
        ? ''
        : list(e.payload.files || [], (f) =>
            r.materials.some((x) => x.id === f.id) ? '<br>' + fileAction(f) : '<br>Файл удалён',
          )) +
      '</p></div>',
  )
  if (a?.approach && !events.some((e) => e.kind === 'applied'))
    $('#agreement').insertAdjacentHTML('beforeend', '<p>' + esc(a.approach) + '</p>')
  const messages = $('#messages')
  const bottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 60
  if (r.log.length || !messages.children.length) {
    const bubbles = events.filter((e) => ['message', 'applied', 'invited'].includes(e.kind))
    messages.innerHTML =
      list(
        bubbles,
        (e) =>
          '<div class="bubble ' +
          (e.actor === user.id ? 'mine' : '') +
          '"><small>' +
          esc(e.actor === w ? r.specialist : e.actor === j.seller ? j.company : 'Модератор') +
          ' · ' +
          date(e.stamp, true) +
          '</small><div class="copy">' +
          esc(e.payload.text || e.payload.approach || 'Приглашение к заказу') +
          '</div>' +
          outside(e.payload.sample) +
          '</div>',
      ) || '<p>Здесь можно уточнить детали.</p>'
    if (bottom) messages.scrollTop = messages.scrollHeight
    $('#history div').innerHTML =
      list(
        events.filter((x) => x.kind !== 'message'),
        (e) => {
          const v = e.payload.offer
          return (
            '<p><small>' +
            date(e.stamp, true) +
            ' · ' +
            esc(e.actor === w ? r.specialist : e.actor === j.seller ? j.company : 'Модератор') +
            '</small><br>' +
            esc(e.payload.title || { applied: 'Отклик', invited: 'Приглашение' }[e.kind] || e.kind) +
            (v
              ? '<br>' +
                rub(v.price) +
                ' · ' +
                date(v.deadline, true) +
                '<br>' +
                esc(v.result) +
                ' · ' +
                esc(v.criteria) +
                ' · правок ' +
                v.rounds
              : '') +
            '</p>'
          )
        },
      ) || '<p>Событий пока нет.</p>'
  }
  const unread =
    data.items?.filter(
      (x) => !x.seen && (x.href === route(j.id, w) || (d && x.href === '/deal.html?id=' + d.id)),
    ) || []
  if (!isAdmin && !document.hidden && ((seller && a?.state === 'sent' && !d) || unread.length))
    await send('seen' + roomQuery, { through: unread[0]?.id || 0 })
}
actions.write = () => $('#send textarea').focus()
actions.print = () => window.print()
actions.perform = async (k) => {
  const { deal: d, job: j, offer: o, application: a } = state
  const base = { version: j.version, offerVersion: o?.version || '', rev: d?.rev, action: k }
  if (k === 'amend') {
    confirmForm(
      'Предложить новые условия',
      field('Цена, ₽', 'price', d.price, 'number') +
        field('Срок', 'deadline', localTime(d.deadline), 'datetime-local') +
        field('Результат', 'result', d.result, 'area') +
        field('Критерии', 'criteria', d.criteria, 'area') +
        '<label>Всего раундов правок<input required type="number" min="' +
        d.used +
        '" max="10" value="' +
        d.rounds +
        '" name="rounds"></label><small>Условия изменятся после подтверждения второй стороной. При переходе на другой этап предложение снимается.</small>',
      'Предложить',
      (x) =>
        send('step' + roomQuery, {
          ...base,
          ...x,
          price: +x.price,
          rounds: +x.rounds,
          deadline: Date.parse(x.deadline),
        }),
    )
    return
  }
  if (k === 'offer') {
    modal(
      labels.offer,
      view('offer', {
        price: o?.price || a.price || j.budget,
        deadline: localTime(o?.deadline || a.deadline || j.deadline),
        result: esc(o?.result || j.result || j.description),
        criteria: esc(o?.criteria || j.criteria),
        rounds: o?.rounds ?? 1,
        reserveOption: demo ? '<option value="demo">Учебный резерв · 7%</option>' : '',
      }),
    )
    const el = $('dialog form')
    if (o?.guarded && demo) el.elements.mode.value = 'demo'
    let generation = 0
    async function calculate() {
      const n = ++generation,
        price = +el.elements.price.value
      if (!price || !el.elements.price.validity.valid) {
        $('#totals').textContent = 'Проверьте цену'
        return
      }
      const estimate = await read(
        'estimate' + roomQuery + '&price=' + price + '&mode=' + el.elements.mode.value,
      )
      if (n !== generation || !el.isConnected) return
      const money = estimate.guarded ? units : rub
      $('#totals').textContent =
        'Заказчик · ' +
        money(price) +
        ' / Исполнитель · ' +
        money(estimate.net) +
        ' / Комиссия · ' +
        money(estimate.fee) +
        '. ' +
        modeText(estimate)
    }
    el.elements.price.oninput = el.elements.mode.onchange = calculate
    calculate()
    form(el, async (x) => {
      await send('offer' + roomQuery, {
        ...base,
        ...x,
        price: +x.price,
        rounds: +x.rounds,
        guarded: x.mode === 'demo',
        deadline: Date.parse(x.deadline),
      })
      dialog.close()
      await update()
    })
    return
  }
  const op = ['accept', 'decline', 'reject', 'withdraw', 'review'].includes(k) ? k : 'step'
  const prompts = {
    submit: 'Результат или комментарий к ссылке',
    revise: 'Что именно нужно исправить?',
    dispute: 'В чём состоит спор?',
    review: 'Как прошло сотрудничество?',
    refund: 'Причина возврата',
    payout: 'Обоснование решения',
    intervene: 'Причина закрытия',
  }
  let body = prompts[k] ? field(prompts[k], 'text', '', 'area') : ''
  if (k === 'approveChange') body = changeSummary(d.change)
  if (k === 'submit') body += field('Ссылка HTTPS, если есть', 'url', '', 'url', false)
  if (k === 'review')
    body += j.privateTo
      ? '<small>Отзыв сохранится внутри проекта. Текст не будет опубликован.</small>'
      : '<small>Отзыв появится после взаимного ответа или через 7 дней.</small>'
  if (k === 'accept')
    body =
      terms(state) +
      '<label class="check"><input type="checkbox" required> Согласен с условиями, сроком ' +
      date(o.deadline, true) +
      ' и проверкой чата при жалобе</label>'
  if (!body) body = '<p>' + esc(j.title) + ' · ' + rub(d?.price || o?.price || j.budget) + '</p>'
  confirmForm(
    k === 'decline' && o?.author === user.id
      ? 'Отозвать условия'
      : k === 'withdraw' && a.state === 'invited'
        ? 'Отклонить приглашение'
        : labels[k],
    body,
    'Подтвердить',
    (x) => send(op + roomQuery, { ...base, ...x }),
  )
}

function changeSummary(x) {
  return (
    '<section class="amend"><strong>' +
    (x.author === user.id ? 'Вы предложили' : 'Предложены новые условия') +
    '</strong><p>' +
    rub(x.price) +
    ' · ' +
    date(x.deadline, true) +
    ' · правок ' +
    x.rounds +
    '</p><p class="copy">' +
    esc(x.result) +
    '</p><p class="copy">' +
    esc(x.criteria) +
    '</p></section>'
  )
}
