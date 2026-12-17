function demoButton(long = false) {
  return btn(long ? 'Выбрать демопрофиль' : 'Демо', 'demoMenu', long ? 'plain' : 'demo')
}
// Это отдельная локальная база. На Worker этот файл не отправляется.
actions.demoMenu = () => {
  const profiles = isAdmin
    ? { admin: 'Модератор' }
    : { seller: 'Заказчик · Бюро Смена', user: 'Исполнитель · Аня', second: 'Исполнитель · Лев' }
  modal(
    'Учебные профили',
    '<p>Используйте обычное и приватное окна для разных ролей. Данные и деньги вымышлены.</p><div class="stack">' +
      Object.entries(profiles)
        .map(([k, v]) => btn(v, 'demo:' + k))
        .join('') +
      '</div>',
  )
}
actions.demo = (role) => {
  if (!params.has('job') && !params.has('id')) sessionStorage.removeItem('returnTo')
  return enter({ email: role + '@loxito.test', password: 'StudioDemo42' })
}
