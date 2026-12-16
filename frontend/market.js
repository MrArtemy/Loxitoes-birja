let jobs,deals,seller,offers
const tags=s=>s.split(',').map(x=>`<span>${esc(x.trim())}</span>`).join('')
const empty=text=>`<p class="card">${text}</p>`
const score=x=>`<progress max="100" value="${x.match_score}"></progress><p>${esc(x.reason)}${x.missing?'<br>Не хватает: '+esc(x.missing):''}</p>`
// Каждая строка задаёт направление, навыки и шесть примеров заданий.
const sectors=[
 ['Дизайн','Figma, Дизайн','Сделать логотип кофейни|Оформить меню кафе|Нарисовать иконки для приложения|Собрать презентацию стартапа|Разработать фирменный стиль|Оформить обложку альбома'],
 ['Разработка','Код, Тестирование','Собрать сайт визитку|Настроить интернет-магазин|Разработать бота для записи|Исправить мобильную вёрстку|Создать приложение для заметок|Подключить каталог к API'],
 ['Тексты','Редактура, Копирайтинг','Написать статью о путешествиях|Составить описания товаров|Отредактировать резюме|Подготовить сценарий подкаста|Написать письмо клиентам|Собрать интервью в статью'],
 ['Фото','Съёмка, Обработка фото','Снять портреты команды|Сфотографировать квартиру|Снять лукбук одежды|Обработать фотографии со свадьбы|Сделать фото блюд для меню|Оцифровать семейный архив'],
 ['Видео','Монтаж, Видео','Смонтировать короткий ролик|Добавить субтитры к лекции|Снять обзор товара|Собрать трейлер мероприятия|Записать видеоинструкцию|Сделать заставку канала'],
 ['Звук','Аудио, Звукозапись','Озвучить рекламу|Очистить запись от шума|Свести музыкальный трек|Записать джингл|Озвучить аудиокнигу|Смонтировать выпуск подкаста'],
 ['Маркетинг','Маркетинг, Аналитика','Составить контент-план|Провести аудит рекламы|Подобрать ключевые слова|Настроить рассылку|Проанализировать конкурентов|Оформить страницу бренда'],
 ['Обучение','Обучение, Наставничество','Объяснить дроби школьнику|Провести урок игры на гитаре|Помочь с разговорным английским|Научить работать в Excel|Провести мастер-класс по акварели|Научить играть в шахматы'],
 ['Переводы','Перевод, Редактура','Перевести инструкцию с английского|Адаптировать сайт на испанский|Перевести меню на китайский|Проверить немецкие субтитры|Перевести деловое письмо|Локализовать интерфейс приложения'],
 ['Аналитика','Excel, Анализ данных','Собрать отчёт по продажам|Очистить таблицу от дублей|Построить диаграммы опроса|Создать калькулятор себестоимости|Настроить сводную таблицу|Сравнить цены поставщиков'],
 ['Помощь по дому','Уборка, Домашние дела','Вымыть окна|Убраться после переезда|Организовать хранение вещей|Погладить одежду|Разобрать кладовую|Почистить ковёр'],
 ['Ремонт','Ремонт, Монтаж','Собрать шкаф|Поклеить обои|Покрасить стены|Отрегулировать дверь|Установить карниз|Заменить ручки на мебели'],
 ['Доставка','Доставка, Логистика','Доставить цветы|Забрать заказ из магазина|Отвезти документы|Доставить торт|Перевезти коробки|Помочь с переездом'],
 ['Животные','Уход за животными','Выгулять собаку|Покормить кота на выходных|Почистить аквариум|Подстричь собаку|Сопроводить питомца к ветеринару|Присмотреть за попугаем'],
 ['Сад и растения','Садоводство, Уход за растениями','Пересадить комнатные растения|Разбить клумбу|Подстричь газон|Собрать урожай яблок|Полить сад в отпуске|Убрать листья на участке'],
 ['Мероприятия','Организация, Работа с гостями','Провести викторину|Украсить зал|Встретить гостей выставки|Помочь на фестивале|Организовать мастер-класс|Составить программу праздника'],
 ['Красота','Стиль, Уход','Сделать причёску для съёмки|Подобрать образ для выступления|Сделать вечерний макияж|Разобрать гардероб|Подобрать аксессуары|Заплести косы'],
 ['Рукоделие','Ручная работа, Шитьё','Сшить шторы|Укоротить джинсы|Связать шарф|Сделать букет из бумаги|Расписать кружку|Сшить чехол для ноутбука'],
 ['Техника','Настройка техники, Поддержка','Подключить принтер|Настроить телевизор|Перенести фото на компьютер|Подключить проектор|Настроить рабочее место|Обучить работе со смартфоном'],
 ['Бизнес','Организация, Документы','Подготовить прайс-лист|Собрать базу поставщиков|Оформить карточки товаров|Проверить остатки на складе|Составить график смен|Разобрать цифровой архив']
]
const patterns=Array.from({length:6},(_,i)=>sectors.map(([sector,skills,names])=>({sector,skills,title:names.split('|')[i]}))).flat()
const symbols=['M4 20L5 15 16 4 20 8 9 19Z M14 6 18 10','M7 6 1 12 7 18 M17 6 23 12 17 18 M14 3 10 21','M5 4H19V20H5Z M8 8H16 M8 12H16 M8 16H13','M2 7H7L9 4H15L17 7H22V20H2Z M16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13','M2 5H16V19H2Z M16 10 22 6V18L16 14','M3 9V15 M8 4V20 M13 7V17 M18 3V21 M22 9V15','M3 15V9H9L20 4V20L9 15Z M6 16L8 21','M2 9 12 4 22 9 12 14Z M6 12V17L12 20 18 17V12 M22 10V17','M3 5H15 M9 2V5 M13 5Q11 14 3 17 M5 9 11 15 M12 21 17 10 22 21 M14 17H20','M3 3V21H22 M7 17V12 M13 17V7 M19 17V4','M2 11 12 3 22 11 M5 9V21H19V9 M10 21V15H14V21','M3 6 7 2 15 10 11 14Z M14 11 22 19 19 22 11 14','M2 5H15V17H2Z M15 9H19L22 13V17H15 M5 17V20H8V17 M17 17V20H20V17','M4 4 9 8H15L20 4V15Q12 25 4 15Z M9 13H9.2 M15 13H15.2','M4 20 15 9 M6 18Q0 4 21 3Q22 23 6 18Z','M3 21 8 7 17 16Z M14 10 20 4 M17 12H22 M11 7V2','M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z','M4 20 16 4Q22 1 20 8L4 20Z M15 9 18 6','M2 4H22V17H2Z M12 17V21 M7 21H17','M2 7H22V20H2Z M9 7V4H15V7 M2 12H22 M12 11V14']
const icon=x=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[sectors.findIndex(a=>a[0]===x)]}"/></svg>`
let prefs={saved:[],alerts:[]},mode='orders',chosen=[],pageSize=12
const isWorker=()=>user?.role==='user'
const directions=()=>'<option value="">Все направления</option>'+sectors.map(([s])=>'<option>'+s+'</option>').join('')
function matchesDirection(j,q){
 if(!q)return true
 if(j.sector)return j.sector===q
 const extra={'Разработка':/javascript|python|html|css|react|fastapi|sql|вёрстк|разработ/i,'Дизайн':/дизайн|figma|ui\/ux/i,'Тексты':/текст|редактур|копирайт/i}
 if(extra[q]?.test(j.title+' '+j.skills))return true
 const sector=sectors.find(x=>x[0]===q)
 return sector&&[q,...sector[1].split(', '),...sector[2].split('|')].some(s=>[j.skills,j.title].join(' ').toLowerCase().includes(s.toLowerCase()))
}
function showPatterns(rows){
 return '<div class="ideas">'+rows.slice(0,pageSize).map(x=>`<section class="idea"><small>${icon(x.sector)}${x.sector}</small><h3>${x.title}</h3>
 <div class="wrap">${btn(seller?'Взять за основу':'Найти заказы','idea:'+patterns.indexOf(x),'plain')}${!user?btn('Разместить','template:'+patterns.indexOf(x),'plain'):''}</div></section>`).join('')+'</div>'
}
actions.idea=i=>{
 if(seller)return actions.template(i)
 const x=patterns[i]
 $('#min').value=$('#max').value=''
 $('#direction').value=x.sector;$('#q').value='';actions.tab('orders')
 if(!jobs.some(j=>!j.status&&matchesDirection(j,x.sector))){
  $('#list').innerHTML=`<section class="card"><small>${x.sector}</small><h2>Пока нет заказов</h2><p>Получайте уведомления по теме «${x.sector}».</p>${btn(user?'Подписаться':'Войти и подписаться',user?'alerts':'followAfterLogin','primary')} ${btn('Все идеи','allIdeas','plain')}</section>`
 }
 $('.heading').scrollIntoView()
}
actions.template=i=>{
 if(!seller){sessionStorage.setItem('template',i);actions.auth('register','seller');dialog.addEventListener('close',()=>sessionStorage.removeItem('template'),{once:true});return}
 const x=patterns[i],key='order-'+user.id
 if(sessionStorage.getItem(key)&&!confirm('Заменить черновик шаблоном?'))return
 sessionStorage.setItem(key,JSON.stringify({title:x.title,skills:x.sector+', '+x.skills,description:x.title+'.\nОбъём работы: \nСрок: \nЧто нужно передать: '}))
 actions.new()
}
actions.tab=name=>{mode=name;pageSize=12;render()}
actions.more=()=>{pageSize+=12;render()}
actions.star=async id=>{
 if(!user){sessionStorage.setItem('saveJob',id);return actions.auth('register')}
 prefs=await api('/preferences',{job:+id,remove:prefs.saved.includes(+id)})
 render()
}
actions.pick=id=>{
 if(chosen.includes(+id))chosen=chosen.filter(x=>x!==+id)
 else if(chosen.length<3)chosen.push(+id)
 else return notice('Можно сравнить до трёх заказов')
 render()
}
actions.compare=()=>{
 const selected=jobs.filter(j=>chosen.includes(j.id))
 modal('Сравнение заказов',`<div id="compare">${selected.map(j=>`<section class="idea"><h3>${esc(j.title)}</h3><div>${esc(j.company)}</div><p>Бюджет <b>${rub(j.budget)}</b><br>С гарантом <b>${rub(j.budget*.93)}</b>${isWorker()?'<br>Совпадение '+j.match_score+'%':''}</p><div>${esc(j.skills)}</div>${btn('К заказу','showJob:'+j.id)}</section>`).join('')}</div>`)
}
actions.showJob=id=>{
 dialog.close();mode='orders';actions.reset();pageSize=Math.max(12,jobs.length);render()
 const card=$('#job'+id)
 if(card)card.scrollIntoView({block:'center'})
 else notice('Заказ уже закрыт или удалён')
}
actions.rate=id=>{
 const j=jobs.find(x=>x.id===+id)
 modal('Сколько за час?',`<h3>${esc(j.title)}</h3><p>Бюджет ${rub(j.budget)}</p><label>Часов на работу<input type="number" step="0.5" id="hours" min="0.5" value="8"></label><label>Мои расходы, ₽<input type="number" min="0" id="expenses" value="0"></label><div id="estimate" aria-live="polite"></div>`)
 const calc=()=>{
  const h=+$('#hours').value,e=+$('#expenses').value
  $('#estimate').innerHTML=h>0&&e>=0?[['Напрямую',1],['С гарантом',.93]].map(([k,v])=>`<p class="row">${k}<b>${rub(Math.round((j.budget*v-e)/h))} / ч</b></p>`).join(''):'Проверьте часы и расходы'
 }
 $('#hours').oninput=$('#expenses').oninput=calc;calc()
}
actions.followAfterLogin=()=>{sessionStorage.setItem('follow',$('#direction').value);actions.auth('login')}
actions.alerts=()=>{
 if(!user)return actions.auth('register')
 modal('Подписки',`<p>Уведомим на сайте, когда появится подходящий заказ.</p><form>${field('Слово или фраза','term',$('#q').value||$('#direction').value)}${field('Бюджет от, ₽','min',$('#min').value||'0','text')}<button class="primary">Подписаться</button></form>
 ${prefs.alerts.map((x,i)=>`<div class="row savedTerm">${esc(x.term)} · от ${rub(x.min_budget)} ${btn('Удалить','unfollow:'+i,'plain')}</div>`).join('')}`)
 form($('dialog form'),async data=>{
  prefs=await api('/preferences',{term:data.term,min:Number(data.min.replace(/\s/g,''))})
  dialog.close();notice('Подписка сохранена',true)
 })
}
actions.unfollow=async i=>{prefs=await api('/preferences',{term:prefs.alerts[i].term,remove:true});actions.alerts()}
function offerList(){return `${offers.map(x=>`<a class="offer" href="/contract.html?job=${x.job}&worker=${x.worker}"><div><small>${x.author===user.id?'Ожидает ответа':'Новый контракт'}</small><h3>${esc(x.title)} · ${esc(seller?x.specialist:x.company)}</h3></div><b>Открыть →</b></a>`).join('')}`}
async function refreshMarket(){
 const updated=await Promise.all([api('/orders'),api('/contracts'),api('/deals')])
 ;[jobs,offers,deals]=updated
 $('#offers').innerHTML=offerList()
 $('#dealList').innerHTML=dealList()
 render()
}
const dealList=()=>deals.map(dealLink).join('')||empty('Сделок пока нет')
async function market(){
 seller=user?.role==='seller'
 ;[jobs,deals,offers]=await Promise.all([api('/orders'),user?api('/deals'):[],user?api('/contracts'):[]])
 if(isWorker())prefs=await api('/preferences')
 mode=!jobs.some(j=>!j.status)&&!seller?'ideas':'orders'
 main.innerHTML=`
 <div id="offers">${offerList()}</div>
 <div class="row heading"><h1>${seller?'Мои заказы':'Найти работу'}</h1>
 ${!isWorker()?btn('Разместить заказ',seller?'new':'auth:register:seller','primary'):btn('Подписки','alerts')}</div>
 <div class="finder"><input id="q" type="search" aria-label="Поиск" placeholder="Что вы умеете?"><select id="direction" aria-label="Направление">${directions()}</select>${btn('Сбросить','reset','plain')}</div>
 <div class="tabs wrap">${btn(seller?'Заказы':'Заказы · '+jobs.filter(j=>!j.status).length,'tab:orders')}${btn('Идеи · '+patterns.length,'tab:ideas')}${isWorker()?btn('Избранное','tab:saved')+btn('Мои отклики','tab:applied'):''}${deals.length?btn('Сделки · '+deals.length,'jump'):''}</div>
 <div class="grid"><section>
 <div class="row toolbar"><b id="total"></b><button type="button" class="surprise" data-action="surprise"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 3L12 10 19 12 12 14 10 21 8 14 1 12 8 10Z M19 1V8 M15.5 4.5H22.5 M20 16V22 M17 19H23"/></svg>Удиви меня</button><select id="sort"  aria-label="Сортировка"><option>Сначала новые</option><option>Дороже</option><option>Дешевле</option>${isWorker()?'<option>По совпадению</option>':''}</select></div>
 <div id="comparison"></div><div id="list"></div></section><aside>
 ${user?`<section class="card profile"><div class="account"><i>${esc(user.name.slice(0,1).toUpperCase())}</i><div><small>${roles[user.role]}</small><h2>${esc(user.name)}</h2></div></div><div class="wrap">${user.skills?tags(user.skills):''}</div>${btn('Редактировать профиль','profile')}</section>
 <h2 id="my-deals">Мои сделки</h2><div id="dealList">${dealList()}</div>`:
 `<section class="card start"><img src="/logo.svg" width="38" alt=""><h2>Работайте напрямую</h2><p>Откликнитесь, обсудите условия и оформите контракт.</p>${btn('Создать аккаунт','auth:register','primary')}</section>`}
 <section class="card" id="budgetfilter"><h3>Бюджет, ₽</h3><div class="search"><input id="min" type="number" placeholder="От" aria-label="От"><input id="max" type="number" placeholder="До" aria-label="До"></div></section>
 <a class="promo" href="/user.html#guarantor"><b class="guard-title">${shield} Гарант loxito</b><p>7% за сделку с арбитражем</p></a></aside></div>`
 if(isWorker()&&sessionStorage.getItem('saveJob')){
  const job=+sessionStorage.getItem('saveJob');sessionStorage.removeItem('saveJob')
  if(jobs.some(j=>j.id===job))prefs=await api('/preferences',{job})
 }
 if(isWorker()&&sessionStorage.getItem('follow')){
  $('#direction').value=sessionStorage.getItem('follow');sessionStorage.removeItem('follow');actions.alerts()
 }
 main.oninput=()=>{pageSize=12;render()};render()
 const focusJob=Number(new URLSearchParams(location.search).get('project'))
 if(focusJob){history.replaceState(null,'',location.pathname);pageSize=jobs.length;mode='orders';render();const target=$('#job'+focusJob);if(target)target.scrollIntoView({block:'center'});else notice('Заказ уже закрыт или удалён')}
 if(user&&!seller)sessionStorage.removeItem('template')
 if(seller&&sessionStorage.getItem('template')!==null){
  const i=sessionStorage.getItem('template');sessionStorage.removeItem('template')
  if(patterns[i])actions.template(i)
 }
 const responseId=Number(new URLSearchParams(location.search).get('responses'))
 if(seller&&responseId){
  history.replaceState(null,'',location.pathname)
  if(jobs.some(j=>j.id===responseId&&!j.status))actions.responses(responseId)
  else notice('Заказ закрыт или удалён')
 }
 if(seller&&location.hash==='#new'){
  history.replaceState(null,'',location.pathname)
  actions.new()
 }
}
actions.jump=()=>$('#my-deals').scrollIntoView({block:'center'})
actions.reset=()=>{for(const k of ['#min','#max','#q','#direction'])$(k).value='';$('#sort').selectedIndex=0;actions.tab(mode==='ideas'?'ideas':'orders')}
function render(){
 const ideas=mode==='ideas',query=$('#q').value.trim().toLowerCase(),dir=$('#direction').value
 const sort=$('#sort').selectedIndex
 const rows=(ideas?patterns:jobs).filter(j=>{
  if(!matchesDirection(j,dir))return false
  const text=[j.title,j.company,j.skills,j.description,j.sector].join(' ').toLowerCase()
  if(!query.split(/\s+/).every(t=>text.includes(t)))return false
  if(ideas)return true
  return j.budget>=+$('#min').value&&j.budget<=+($('#max').value||Infinity)&&
    (mode==='saved'?prefs.saved.includes(j.id):mode==='applied'?j.applied:seller||!j.status)
 })
 chosen=chosen.filter(id=>jobs.some(j=>j.id===id&&!j.status))
 if(!ideas)rows.sort((a,b)=>[b.id-a.id,b.budget-a.budget,a.budget-b.budget,b.match_score-a.match_score][sort])
 document.querySelectorAll('.tabs button').forEach(el=>el.classList.toggle('active',el.dataset.action==='tab:'+mode))
 $('#sort').hidden=$('#budgetfilter').hidden=ideas
 $('.surprise').hidden=!ideas||!rows.length
 document.querySelector('[data-action="tab:orders"]').textContent=seller?'Заказы':'Заказы · '+jobs.filter(j=>!j.status).length
 $('#total').textContent=ideas?'Шаблоны заданий · '+rows.length:'Найдено · '+rows.length
 $('#comparison').innerHTML=chosen.length&&!ideas?btn('Сравнить · '+chosen.length,'compare','primary')+btn('Очистить','clear','plain'):''
 $('#list').innerHTML=(rows.length?(ideas?showPatterns(rows):rows.slice(0,pageSize).map(jobCard).join('')):`<section class="card"><h3>${ideas?'Нет таких шаблонов':mode==='saved'?'В избранном пока пусто':mode==='applied'?'Вы ещё не откликались':'Нет подходящих заказов'}</h3>
 ${isWorker()&&mode==='orders'?btn('Подписаться на новые','alerts','primary'):btn('Смотреть идеи','allIdeas')}</section>`)+(rows.length>pageSize?btn('Показать ещё','more','more'):'')
}
actions.clear=()=>{chosen=[];render()}
actions.allIdeas=()=>{mode='ideas';actions.reset()}
function jobCard(j){
 return `<article id="job${j.id}" class="card">
 <div class="row"><div class="company"><i>${esc(j.company.slice(0,1).toUpperCase())}</i>${esc(j.company)}</div><b class="price">${rub(j.budget)}</b></div>
 <h2>${esc(j.title)}</h2><p>${esc(j.description)}</p><div class="wrap">${tags(j.skills)}</div>
 ${isWorker()&&user.skills?'<details><summary>Совпадение '+j.match_score+'%</summary>'+score(j)+'</details>':''}
 ${seller?'':`<div class="wrap quick">${btn(prefs.saved.includes(j.id)?'В избранном':'Сохранить','star:'+j.id,'plain')}${btn(chosen.includes(j.id)?'Убрать из сравнения':'Сравнить','pick:'+j.id,'plain')}${btn('Цена за час','rate:'+j.id,'plain')}</div>`}
 <footer>${j.status?(seller?states[j.status]:deals.some(d=>d.job===j.id)?'Вы выбраны':'Исполнитель выбран'):seller?
 btn('Подобрать топ-3','match:'+j.id,'primary')+btn('Отклики · '+j.applicants.length,'responses:'+j.id)+btn('Удалить','remove:'+j.id,'plain'):
 j.applied?btn('Контакты заказчика','contact:'+j.id,'primary')+btn('Контракт','hire:'+j.id+':'+user.id):btn('Откликнуться',user?'apply:'+j.id:'auth:login','primary')+'<div class="hint">После отклика откроется телефон</div>'}</footer></article>`
}
actions.apply=async id=>{await api('/orders/'+id+'/apply',{});jobs=await api('/orders');render();await actions.contact(id)}
actions.contact=async id=>{
 const j=jobs.find(x=>x.id==id)
 const info=await api('/orders/'+id+'/contact')
 modal('Отклик отправлен',`<div class="contact"><div class="company"><i>${esc(j.company.slice(0,1).toUpperCase())}</i>${esc(j.company)}</div><h3>${esc(j.title)}</h3>
 ${info.demo?'<p>'+(info.phone?'Демо-номер · звонки недоступны':'Телефон не указан для старого заказа')+'</p><b>'+esc(info.phone)+'</b>':`<a href="tel:${esc(info.phone)}">Позвонить · ${esc(info.phone)}</a>`}
 <p>Обсудите результат, срок и оплату. После разговора отправьте заказчику контракт на согласование.</p>
 ${btn('Перейти к контракту','hire:'+id+':'+user.id,'primary')}</div>`)
}
actions.remove=async id=>{if(confirm('Удалить заказ и отклики?')){await api('/orders/'+id,{},'DELETE');location.reload()}}
// Черновик привязан к заказчику и живёт только в текущей вкладке.
actions.new=()=>{
 const key='order-'+user.id
 const draft=JSON.parse(sessionStorage.getItem(key)||'{}')
 modal('Создать заказ',`<form id="editor" novalidate>
 <section class="brief">
 <label>Название заказа<input autofocus name="title" maxlength="200" placeholder="Например, сверстать сайт студии"></label>
 <label>Описание задачи<textarea name="description" maxlength="3000" placeholder="Что нужно сделать? Укажите требования, срок и результат, который хотите получить."></textarea></label>
 <label>Навыки<input name="skills" maxlength="200" placeholder="Введите через запятую или выберите ниже"></label>
 <div class="wrap suggestions">${['Дизайн','Монтаж','Тексты','Съёмка','Excel','Ремонт','Доставка','Обучение'].map(x=>btn(x,'skill:'+x)).join('')}</div>
 </section>
 <section class="cost">
 <label>Бюджет заказа, ₽<input inputmode="numeric" name="budget" maxlength="14" placeholder="50 000"></label>
 <label>Телефон для откликов<input type="tel" name="phone" maxlength="32" placeholder="+7 (___) ___-__-__"></label>
 <div class="hint">Номер увидят все откликнувшиеся. В общедоступном демо используйте тестовый номер.</div>
 <div class="row">С гарантом · 7% <b id="fee"></b></div>
 <div class="row">Исполнителю <b id="net"></b></div>
 <hr>
 <h3 class="guard-title">${shield} Гарант loxito</h3>
 <p>Бюджет в резерве до приёмки. При возврате комиссия не взимается. Учебный режим.</p>
 <a class="guard-link" id="calcLink" href="/user.html?from=editor#guarantor">Рассчитать выплату →</a>
 </section>
 <div class="editor-bottom"><div id="feedback" aria-live="polite"></div>${btn('Очистить','clearDraft','plain')}<button class="primary">Опубликовать заказ</button></div>
 </form>`)
 const el=$('#editor'),f=el.elements
 for(const name of ['title','description','skills','budget','phone'])f[name].value=draft[name]||''
 const split=()=>f.skills.value.split(',').map(t=>t.trim()).filter(Boolean)
 function update(){
  const raw=f.budget.value.replace(/\s/g,'')
  if(/^\d{1,9}$/.test(raw))f.budget.value=Number(raw).toLocaleString('ru-RU')
  const valid=/^[1-9]\d{0,8}$/.test(raw)
  $('#calcLink').href='/user.html?from=editor'+(valid?'&amount='+raw:'')+'#guarantor'
  $('#fee').textContent=valid?rub(raw*7/100):'—'
  $('#net').textContent=valid?rub(raw*93/100):'—'
  document.querySelectorAll('.suggestions button').forEach(b=>b.setAttribute('aria-pressed',split().some(x=>x.toLowerCase()===b.textContent.toLowerCase())))
 }
 function save(){
  update()
  sessionStorage.setItem(key,JSON.stringify(Object.fromEntries(new FormData(el))))
  $('#feedback').textContent='Черновик сохранён в этой вкладке'
  $('#feedback').className=''
 }
 el.oninput=e=>{e.target.removeAttribute('aria-invalid');save()}
 actions.skill=tag=>{
  const list=split(),index=list.findIndex(x=>x.toLowerCase()===tag.toLowerCase())
  if(index<0)list.push(tag);else list.splice(index,1)
  f.skills.value=list.join(', ');f.skills.removeAttribute('aria-invalid');save()
 }
 actions.clearDraft=()=>{
  if(!confirm('Очистить черновик?'))return
  sessionStorage.removeItem(key);dialog.close();actions.new()
 }
 update()
 if(draft.title)$('#feedback').textContent='Черновик восстановлен'
 form(el,async data=>{
  data.budget=data.budget.replace(/\s/g,'')
  data.skills=[...new Set(split())].join(', ')
  const error=(name,msg)=>{
   if(name){f[name].setAttribute('aria-invalid','true');f[name].focus()}
   $('#feedback').textContent=msg;$('#feedback').className='error'
  }
  if(!data.title.trim())return error('title','Укажите название заказа')
  if(!data.description.trim())return error('description','Опишите задачу')
  if(!data.skills||data.skills.length>200)return error('skills','Укажите навыки в пределах 200 символов')
  if(!/^[1-9]\d{0,8}$/.test(data.budget))return error('budget','Введите целую сумму от 1 до 999 999 999 ₽')
  if(!/^\+?[0-9]{10,15}$/.test(data.phone.replace(/[ ()-]/g,'')))return error('phone','Проверьте номер с кодом страны')
  try{await api('/orders',data)}catch(e){return error(null,e.message)}
  sessionStorage.removeItem(key)
  dialog.close()
  jobs=await api('/orders');mode='orders';actions.reset();notice('Заказ опубликован',true)
 })
}
actions.profile=()=>{
 modal('Профиль','<form>'+field('Имя или компания','name',user.name)+(seller?'':field('Навыки через запятую','skills',user.skills))+field(seller?'О компании':'Опыт и образование','bio',user.bio,'area',false)+'<button class="primary">Сохранить</button></form>')
 form($('dialog form'),async data=>{await api('/me',data,'PATCH');location.reload()})
}
function candidates(title,j,people){
 modal(title,people.map(x=>`<section class="card"><h3>${esc(x.name)} ${x.verified?'· Проверен':''}</h3><p>${esc(x.skills)}<br>${esc(x.bio)}</p>${x.reason?score(x):''}${btn('Предложить контракт','hire:'+j+':'+x.id,'primary')}</section>`).join('')||'Пока нет кандидатов')
}
actions.match=async j=>candidates('Топ-3 исполнителей',j,await api('/orders/'+j+'/match'))
actions.responses=j=>candidates('Отклики',j,jobs.find(x=>x.id==j).applicants)
actions.hire=(j,w)=>{location.href='/contract.html?job='+j+'&worker='+w}

// В каждой подборке перебираем все идеи без повторов.
let pool=[],lastIdea=-1,previousFilter=''
actions.surprise=()=>{
 const dir=$('#direction').value
 const words=$('#q').value.trim().toLowerCase().split(/\s+/)
 const filter=JSON.stringify([dir,words])
 if(filter!==previousFilter||!pool.length){
  previousFilter=filter
  pool=patterns.map((x,i)=>i).filter(i=>{
   const x=patterns[i]
   const text=[x.title,x.skills,x.sector].join(' ').toLowerCase()
   return matchesDirection(x,dir)&&words.every(word=>text.includes(word))
  })
 }
 if(!pool.length)return notice('Нет идей по этому запросу. Измените фильтры.')
 const choices=pool.length>1?pool.filter(i=>i!==lastIdea):pool
 const i=choices[Math.floor(Math.random()*choices.length)],x=patterns[i]
 lastIdea=i
 pool.splice(pool.indexOf(i),1)
 modal('Идея для проекта',`<section class="draw"><small>${icon(x.sector)}${x.sector}</small><h2>${x.title}</h2><div class="wrap">${tags(x.skills)}</div></section>
 <div class="wrap draw-buttons">${btn(seller?'Взять за основу':'Найти заказы','choose:'+i,'primary')}${btn('Ещё идея','surprise')}</div>`)
}
actions.choose=i=>{dialog.close();actions.idea(i)}
