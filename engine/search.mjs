export const categories = [
  'Дизайн',
  'Разработка',
  'Тексты',
  'Фото',
  'Видео',
  'Звук',
  'Маркетинг',
  'Обучение',
  'Переводы',
  'Аналитика',
  'Помощь по дому',
  'Ремонт',
  'Доставка',
  'Животные',
  'Сад и растения',
  'Мероприятия',
  'Красота',
  'Рукоделие',
  'Техника',
  'Бизнес',
  'Другое',
]
// Это один словарь для выдачи, подписок и подбора.
export function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .replaceAll('ё', 'е')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\bjs\b/g, 'javascript')
    .replace(/\badobe photoshop\b/g, 'photoshop')
}
export function tags(text = '') {
  return [...new Set(text.split(',').map(normalize).filter(Boolean))]
}
export function matches(order, q) {
  const haystack = normalize(
    [
      order.category,
      order.skills,
      order.title,
      order.description,
      order.result,
      order.city,
      order.company,
    ].join(' '),
  )
  return normalize(q)
    .split(' ')
    .every((word) => haystack.includes(word))
}
export function overlap(order, person) {
  const need = tags(order.skills),
    have = tags(person.skills)
  const skills = need.filter((skill) => have.includes(skill))
  return { skills, total: need.length }
}
export function legacyCategory(row) {
  const text = normalize(row.title + ' ' + row.skills)
  if (/дизайн|figma|ui\/ux/.test(text)) return 'Дизайн'
  if (/javascript|python|html|css|react|fastapi|sql|верстк|разработ/.test(text)) return 'Разработка'
  if (/текст|редактур|копирайт/.test(text)) return 'Тексты'
  return categories.find((c) => text.includes(normalize(c))) || 'Другое'
}

// Явные ограничения распознаются локально, без отправки текста наружу.
export function interpretQuery(value) {
  let ceiling = 1e9,
    days = 0
  const words = normalize(value)
    .replace(/до\s*(\d+)\s*(?:рублей|рубля|руб|₽|р\.)?/gu, (_, n) => {
      ceiling = +n
      return ' '
    })
    .replace(/за\s+(один|два|три|\d+)\s*д(?:ня|ней|ень)/gu, (_, n) => {
      days = { один: 1, два: 2, три: 3 }[n] || +n
      return ' '
    })
    .replace(/[,!?]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        ![
          'нужен',
          'нужна',
          'нужно',
          'ищу',
          'который',
          'сделает',
          'сделать',
          'с',
          'бюджетом',
          'бюджет',
        ].includes(w),
    )
    .map((w) => ({ дизайнер: 'дизайн', афишу: 'афиш', сайта: 'сайт', разработчик: 'разработ' })[w] || w)
    .join(' ')
  return { ceiling, days, words }
}
