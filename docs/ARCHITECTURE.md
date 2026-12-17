# Как устроен Loxito

Когда вы открываете страницу, [pages.py](../backend/pages.py) выбирает разрешённые для её домена шаблоны и скрипты. [index.html](../frontend/index.html) задаёт каркас. [app.js](../frontend/app.js) получает текущего пользователя, выбирает экран и следит за изменениями. Папка templates содержит HTML с местами для данных. Функции экранирования, запросов и диалогов в [ui.js](../frontend/shared/ui.js).

## Путь одного приглашения

1. [client.html](../frontend/templates/client.html) задаёт форму. [client.js](../frontend/catalog/client.js) генерирует случайную ссылку, сохраняет черновик в текущей вкладке и отправляет условия на POST /api/client.
2. На Mac [app.py](../backend/app.py) определяет пользователя и вызывает локальный процесс [bridge.mjs](../backend/bridge.mjs). В облачной сборке это делает [market.js](../cloud/market.js). Роль берётся из базы. Админка использует собственный домен и ограниченный набор запросов.
3. Оба пути ведут в [core.mjs](../engine/core.mjs). Он проверяет авторизацию и повтор запроса, собирает операции в общую транзакцию. [workspace.mjs](../engine/workspace.mjs) хранит срок и хеш ссылки. Открытие preview только показывает предложение. Join связывает его с одним новым заказом и одним откликом в той же транзакции.
4. После присоединения [conversation.mjs](../engine/conversation.mjs) ведёт общую комнату. [transitions.mjs](../engine/transitions.mjs) отвечает за допустимые переходы и подтверждение изменений. В карточке заказа после согласования приоритет у цены действующего договора. Файлы запрашиваются отдельно. Для скачивания проверяется участие именно в этой паре.
5. [deal.js](../frontend/pages/deal.js) добавляет новые события после последнего известного номера. Имя пользователя и черновик не переносятся между аккаунтами. Номер revision меняется при записи. При большом числе участников общий счётчик и последовательный мост на Mac станут ограничениями.

## Другие точки входа

| Задача | Где менять |
|---|---|
| Категории, разбор запроса, навыки | engine/search.mjs |
| Создание и фильтры | frontend/catalog/editor.js, frontend/pages/market.js, engine/orders.mjs |
| Профиль, отзывы и Pro | frontend/pages/profile.js, engine/people.mjs, engine/billing.mjs |
| Доступность файлов, портфолио, избранное | frontend/shared/workspace.js, engine/workspace.mjs |
| Публичные карточки и sitemap | engine/public.mjs, backend/app.py, cloud/market.js |
| Жалобы и статистика | engine/moderation.mjs, engine/metrics.mjs, frontend/pages/admin.js |
| Обновление схемы | cloud/web/drizzle, журнал meta/_journal.json, backend/app.py |
| Проверка | [Отчёт](TEST_REPORT.md) |

Сборщик cloud/build.py встраивает общие модули в Worker. Результат в worker/index.js не редактируется. Авторизация и раздача HTML имеют два адаптера. На Mac используются локальная SQLite, сессии процесса и локальный ящик для проверки. У Worker собственная D1, таблица sessions, закрытый сервис почты при подключении и отдельные секреты платежей. Данные не синхронизируются между этими средами.

[Справочник состояний](SYSTEM.md) · [Защита данных](SECURITY.md)
