// Описание защиты сделки и калькулятор комиссии.
const shield =
  '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z"/><path d="m8 12 3 3 5-6"/></svg>'
function promo(amount, deal) {
  const url = '/user.html' + (deal ? '?deal=' + deal + '&amount=' + amount : '') + '#guarantor'
  return `<a class="promo" href="${url}"><strong class="guard-title">${shield} Гарант loxito</strong>
 <p>${deal ? 'Как открыть спор и какие сообщения увидит модератор' : 'Заказчик проверяет результат до выплаты. Исполнитель видит резерв до начала работы.'}</p>
 <small>${deal ? 'Правила арбитража' : 'Как защищена сделка'}</small></a>`
}
// При переходе между разделами одного документа браузер меняет только хеш.
window.addEventListener('hashchange', () => location.reload())
function guarantorPage() {
  document.title = 'Гарант loxito — условия сделки'
  const params = new URLSearchParams(location.search)
  const deal = Number(params.get('deal'))
  const editing = params.get('from') === 'editor' && user?.role === 'seller'
  const back = editing ? '/seller.html#new' : deal > 0 ? '/deal.html?id=' + deal : '/'
  const amount = params.get('amount')
  main.innerHTML = `<a class="back" href="${back}">${editing ? 'Вернуться к заказу' : deal ? 'Вернуться к сделке' : 'К заказам'}</a>
 <div class="protection">
 <section><div class="guard-title">${shield} Гарант loxito</div>
 <h1>Сначала приёмка.<br>Затем выплата.</h1>
 <p>Выберите гаранта в контракте. Сервис loxito резервирует бюджет до начала работы. Если стороны не договорятся, модератор рассмотрит спор до выплаты.</p>
 <div class="warning">Учебный режим. Реальные деньги не списываются и не переводятся.</div></section>
 <section class="card calculator">
 <h2>Расчёт сделки</h2>
 <label>Бюджет, ₽<input id="amount" inputmode="numeric" maxlength="14" value="${/^[1-9]\d{0,8}$/.test(amount) ? amount : '50 000'}"></label>
 <div class="choices">${btn('Приёмка', 'outcome:paid')}${btn('Арбитраж', 'outcome:dispute')}</div>
 <label id="ruling" hidden>Решение модератора<select><option value="refund">Вернуть бюджет заказчику</option><option value="paid">Выплатить исполнителю</option></select></label>
 <div id="result" aria-live="polite"></div>
 <div class="hint">Расчёт показывает возможный исход и не меняет условия заказа.</div></section></div>
 <h2>Как работает защита</h2>
 <div class="stages">
 <section class="card"><small>01 / Резерв</small><h3>Зафиксируйте условия</h3><p>Запишите в чате сроки, формат и критерии приёмки. Заказчик нажимает «Заморозить сумму», после чего исполнитель может начать работу.</p></section>
 <section class="card"><small>02 / Проверка</small><h3>Передайте результат</h3><p>Отправьте результат в чате и нажмите «Сдать работу». Заказчик сверяет его с условиями. После приёмки исполнителю начисляется 93%, бирже — 7%.</p></section>
 <section class="card"><small>03 / Арбитраж</small><h3>Если возник спор</h3><p>После заморозки и до приёмки любая сторона может нажать «Открыть спор». Модератор видит чат сделки и решает, выплатить исполнителю или вернуть заказчику всю сумму без комиссии.</p></section>
 </div>`
  let dispute = false
  const input = $('#amount'),
    ruling = $('#ruling select')
  function calculate() {
    const raw = input.value.replace(/\s/g, '')
    $('#ruling').hidden = !dispute
    document
      .querySelectorAll('.choices button')
      .forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(i) === dispute)))
    const out = $('#result')
    if (!/^[1-9]\d{0,8}$/.test(raw)) {
      out.textContent = 'Укажите целую сумму от 1 до 999 999 999 ₽'
      return
    }
    const refund = dispute && ruling.value === 'refund'
    out.innerHTML = [
      ['Комиссия ' + (refund ? '0%' : '7%'), refund ? 0 : (raw * 7) / 100],
      ['Исполнителю', refund ? 0 : (raw * 93) / 100],
      ['Возврат заказчику', refund ? raw : 0],
    ]
      .map(([k, v]) => `<div class="row">${k}<b>${rub(v)}</b></div>`)
      .join('')
  }
  actions.outcome = (value) => {
    dispute = value === 'dispute'
    calculate()
  }
  input.oninput = ruling.onchange = calculate
  calculate()
}
