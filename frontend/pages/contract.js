// Подготовка и согласование условий.
// У контракта свой URL, поэтому предложение можно повторно открыть из кабинета.
async function contractPage() {
  const params = new URLSearchParams(location.search)
  const job = Number(params.get('job')),
    worker = Number(params.get('worker'))
  const proposal = (await api('/contracts')).find((x) => x.job === job && x.worker === worker)
  const order = (await api('/orders')).find((x) => x.id === job)
  const back = () => {
    location.href = '/'
  }
  if (
    !order ||
    order.status ||
    (!proposal && user.role === 'user' && (!order.applied || worker !== user.id))
  ) {
    main.innerHTML = '<h2>Заказ недоступен</h2><a href="/">В кабинет</a>'
    return
  }
  const person =
    proposal?.specialist ||
    (user.role === 'user'
      ? user.name
      : [...order.applicants, ...(await api('/orders/' + job + '/match'))].find(
          (x) => x.id === worker,
        )?.name)
  if (!person) {
    main.innerHTML = '<a href="/">Кандидат недоступен. Вернуться в кабинет</a>'
    return
  }
  main.innerHTML = '<h1>Контракт</h1><a href="/">Вернуться в кабинет</a>'
  // Старые контракты без сохранённой ставки остаются на прежних условиях.
  function rate(guarded) {
    if (proposal) return proposal.fee_rate ?? (proposal.guarded ? 7 : 0)
    return guarded ? 7 : 2
  }
  const mine = proposal?.author === user.id
  modal(
    proposal ? (mine ? 'Ждём ответа' : 'Проверьте контракт') : 'Составить контракт',
    view('contract', {
      job,
      title: esc(order.title),
      company: esc(order.company),
      person: esc(person),
      terms: proposal
        ? view('conditions', { text: esc(proposal.terms) })
        : view('writeTerms', { description: esc(order.description) }),
      modes: [true, false]
        .filter((on) => !proposal || on === Boolean(proposal.guarded))
        .map((on) =>
          view('method', {
            value: on ? 'on' : 'off',
            label: (on ? 'Гарант loxito' : 'Прямой расчёт') + ' · ' + rate(on) + '%',
            description: on
              ? 'Резерв до начала работ и арбитраж при споре.'
              : 'Стороны рассчитываются сами. Без резерва и арбитража.',
          }),
        )
        .join(''),
      consent: mine ? '' : view('consent'),
      decline: proposal ? btn(mine ? 'Отозвать' : 'Отклонить', 'decline') : '',
      submit: mine
        ? ''
        : view('submit', { title: proposal ? 'Подтвердить контракт' : 'Отправить контракт' }),
    }),
  )
  dialog.onclose = back
  const el = $('#contract')
  el.querySelector('input[name=guard]').checked = true
  function update() {
    const fee = (order.budget * rate(el.elements.guard.value === 'on')) / 100
    $('#totals').innerHTML = [
      ['Бюджет', order.budget],
      ['Комиссия', fee],
      ['Исполнителю', order.budget - fee],
    ]
      .map(([k, v]) => `<div class="row">${k}<b>${rub(v)}</b></div>`)
      .join('')
  }
  update()
  el.onchange = update
  const endpoint = '/deals?job=' + job + '&worker=' + worker
  actions.decline = async () => {
    await api(endpoint, { version: proposal.version, decline: true })
    back()
  }
  if (!mine)
    form(el, async (data) => {
      if (proposal) {
        const deal = await api(endpoint, { version: proposal.version, accept: true })
        location.href = '/deal.html?id=' + deal
      } else {
        await api('/contracts/' + job + '/' + worker, {
          terms: data.terms,
          guarded: data.guard === 'on',
        })
        location.reload()
      }
    })
}
