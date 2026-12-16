// Только для локального запуска. На хостинг этот файл не попадает.
actions.demo = (role) => enter({ email: role + '@loxito.test', password: 'LoxitoDemo42' })
function demoButtons() {
  return `<div class="demo">Демо ${btn('Исполнитель', 'demo:user', 'plain')}${btn('Заказчик', 'demo:seller', 'plain')}</div>`
}
