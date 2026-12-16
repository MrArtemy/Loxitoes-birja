// Описание защиты сделки и калькулятор комиссии.
const shield =
  '<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z"/><path d="m8 12 3 3 5-6"/></svg>'
function promo(amount, deal) {
  const url = '/user.html' + (deal ? '?deal=' + deal + '&amount=' + amount : '') + '#guarantor'
  return view('promo', {
    url,
    shield,
    description: deal
      ? 'Как открыть спор и какие сообщения увидит модератор'
      : 'Заказчик проверяет результат до выплаты. Исполнитель видит резерв до начала работы.',
    link: deal ? 'Правила арбитража' : 'Как защищена сделка',
  })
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
  main.innerHTML = view('guarantor', {
    back,
    label: editing ? 'Вернуться к заказу' : deal ? 'Вернуться к сделке' : 'К заказам',
    shield,
    amount: /^[1-9]\d{0,8}$/.test(amount) ? amount : '50 000',
  })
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
