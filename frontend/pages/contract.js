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
  const mine = proposal?.author === user.id
  modal(
    proposal ? (mine ? 'Ждём ответа' : 'Проверьте контракт') : 'Составить контракт',
    `
 <form id="contract">
 <div class="summary"><small>Заказ № ${job}</small><h3>${esc(order.title)}</h3>
 <div>${esc(order.company)} → ${esc(person)}</div></div>
 ${
   proposal
     ? `<section><b>Результат и срок</b><p>${esc(proposal.terms)}</p></section>`
     : `<label>Результат и срок<textarea name="terms" required maxlength="3000" placeholder="Что передать, когда и как проверить результат">${esc(order.description)}</textarea></label>`
 }
 <section class="modes">
 ${[true, false]
   .filter((on) => !proposal || on === Boolean(proposal.guarded))
   .map(
     (on) => `<label>
 <input type="radio" name="guard" value="${on ? 'on' : 'off'}" ${on || proposal ? 'checked' : ''}>
 <div><b>${on ? 'Гарант loxito · 7%' : 'Прямой расчёт · 0%'}</b>
 <div>${on ? 'Резерв до начала работ и арбитраж при споре.' : 'Стороны рассчитываются сами. Без резерва и арбитража.'}</div></div></label>`,
   )
   .join('')}
 </section>
 <div id="totals" aria-live="polite"></div>
 <div class="hint">Учебный контракт. Подтверждение фиксирует условия на платформе. Платежи и электронная подпись не подключены.</div>
 ${mine ? '' : `<label class="agree"><input required type="checkbox"> Я согласен с условиями и способом расчёта</label>`}
 <div class="wrap">${proposal ? btn(mine ? 'Отозвать' : 'Отклонить', 'decline') : ''}${mine ? '' : `<button class="primary">${proposal ? 'Подтвердить контракт' : 'Отправить контракт'}</button>`}</div>
 </form>`,
  )
  dialog.onclose = back
  const el = $('#contract')
  function update() {
    const fee = el.elements.guard.value === 'on' ? (order.budget * 7) / 100 : 0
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
