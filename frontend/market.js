let jobs,deals,seller,offers
const tags=s=>s.split(',').map(x=>`<span>${esc(x.trim())}</span>`).join('')
const empty=text=>`<p class="card">${text}</p>`
const score=x=>`<small>Совпадение ${x.match_score}%</small><progress max="100" value="${x.match_score}"></progress><p>${esc(x.reason)}${x.missing?'<br>Стоит изучить — '+esc(x.missing):''}</p>`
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
 jobs=await api('/orders'); deals=user?await api('/deals'):[]
 offers=user?await api('/contracts'):[]
 main.innerHTML=`${!user?'<section class="intro"><div><small>Биржа проектов loxito</small><h1>Найдите проект.<br>Договоритесь напрямую.</h1><p>Откликнитесь, позвоните заказчику и закрепите условия в контракте.</p>'+btn('Создать аккаунт','auth:register','primary')+'</div><div class="orbit" aria-hidden="true"><i></i><i></i><i></i><img src="/logo.svg" alt=""></div></section>':''}
 <div id="offers">${offerList()}</div>
 <div class="row section-heading"><h1>${seller?'Мои заказы':'Лента заказов'} <em id="total"></em></h1>${seller?btn('Создать заказ','new','primary'):''}</div>
 ${deals.length?`<button class="jump" data-action="jump">Мои сделки · ${deals.length} ↓</button>`:''}
 <div class="grid"><section><div class="search"><input id="q" aria-label="Поиск" placeholder="Проект, навык или компания"><select id="sort" aria-label="Сортировка"><option>Сначала новые</option><option>Дороже</option><option>Дешевле</option>${user&&!seller?'<option>По совпадению</option>':''}</select></div>
 <div class="wrap filters">${['Все','Разработка','Дизайн','Тексты',...(user&&!seller?['Мои отклики']:[])].map((x,i)=>btn(x,'filter:'+i,i?'':'active')).join('')}</div>
 <div id="list"></div></section><aside>
 ${user?`<section class="card profile"><div class="account"><i>${esc(user.name.split(' ').map(s=>s[0]).join('').slice(0,2).toUpperCase())}</i><div><small>${roles[user.role]}</small><h2>${esc(user.name)}</h2></div></div><p>${esc(user.bio)}</p><div class="wrap">${user.skills?tags(user.skills):''}</div>
 ${seller?'':user.verified?'<p class="green">Проверка пройдена</p>':btn('Пройти мини-тест','test','primary')}${btn('Редактировать профиль','profile')}</section>
 <h2 id="my-deals">Мои сделки</h2><div id="dealList">${dealList()}</div>`:
 `<section class="card accent"><small>Подбор заказов</small><h2>Что подходит вам?</h2><p>Укажите навыки в профиле. У каждого заказа появится процент совпадения и список недостающих навыков.</p>${btn('Создать профиль','auth:register','primary')}</section>`}
 <section class="card"><h3>Бюджет, ₽</h3><div class="search"><input id="min" type="number" placeholder="От" aria-label="От"><input id="max" type="number" placeholder="До" aria-label="До"></div>${btn('Сбросить фильтры','reset','plain')}</section>
 ${promo()}</aside></div>`
 main.oninput=render;render()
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
actions.jump=()=>$('#my-deals').scrollIntoView()
let category=0
actions.filter=n=>{category=+n;render()}
actions.reset=()=>{for(const k of ['#min','#max','#q'])$(k).value='';$('#sort').selectedIndex=0;actions.filter(0)}
function render(){
 document.querySelectorAll('.filters button').forEach((el,i)=>el.classList.toggle('active',category===i))
 const sort=$('#sort').selectedIndex
 const list=jobs.filter(j=>{
 const text=[j.title,j.company,j.skills,j.description].join(' ').toLowerCase()
 return text.includes($('#q').value.trim().toLowerCase())&&j.budget>=+$('#min').value&&j.budget<=+($('#max').value||Infinity)&&
 [!j.status||seller,/python|html|css|java|sql|разработ/.test(text)&&!j.status,/figma|дизайн/.test(text)&&!j.status,/текст|редактур/.test(text)&&!j.status,j.applied][category]
 }).sort((a,b)=>[b.id-a.id,b.budget-a.budget,a.budget-b.budget,b.match_score-a.match_score][sort])
 $('#total').textContent=list.length
 $('#list').innerHTML=list.map(j=>`<article class="card">
 <div class="row"><div class="company"><i>${esc(j.company.slice(0,1).toUpperCase())}</i>${esc(j.company)}</div><b class="price">${rub(j.budget)}</b></div>
 <h2>${esc(j.title)}</h2><p>${esc(j.description)}</p><div class="wrap">${tags(j.skills)}</div>
 ${user&&!seller?'<details><summary>Совпадение '+j.match_score+'%</summary>'+score(j)+'</details>':''}
 <footer>${j.status?(seller?states[j.status]:deals.some(d=>d.job===j.id)?'Вы выбраны':'Исполнитель выбран'):seller?
 btn('Подобрать топ-3','match:'+j.id,'primary')+btn('Отклики · '+j.applicants.length,'responses:'+j.id)+btn('Удалить','remove:'+j.id,'plain'):
 j.applied?btn('Контакты заказчика','contact:'+j.id,'primary')+btn('Контракт','hire:'+j.id+':'+user.id):btn('Откликнуться',user?'apply:'+j.id:'auth:login','primary')+'<div class="hint">После отклика откроется телефон</div>'}</footer></article>`).join('')||empty('Заказов по этим условиям нет')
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
 <div class="wrap suggestions">${['Python','HTML','CSS','JavaScript','Figma','UI/UX','SQL','Тексты'].map(x=>btn(x,'skill:'+x)).join('')}</div>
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
  actions.reset()
  jobs=await api('/orders');render();notice('Заказ опубликован',true)
 })
}
actions.profile=()=>{
 modal('Профиль','<form>'+field('Имя или компания','name',user.name)+(seller?'':field('Навыки через запятую','skills',user.skills))+field(seller?'О компании':'Опыт и образование','bio',user.bio,'area',false)+'<button class="primary">Сохранить</button></form>')
 form($('dialog form'),async data=>{await api('/me',data,'PATCH');location.reload()})
}
actions.test=()=>{
 const questions=[['Какой тег создаёт ссылку?','div','a','img'],['Что вернёт Python для 2 ** 3?','6','5','8'],['Как выбрать строки в SQL?','SELECT','INSERT','UPDATE']]
 modal('Основы разработки','<form>'+questions.map(([q,...opts],i)=>`<label>${q}<select name="q${i}" required><option value="">Выберите ответ</option>${opts.map((a,k)=>`<option value="${k}">${a}</option>`).join('')}</select></label>`).join('')+'<button>Проверить ответы</button></form>')
 form($('dialog form'),async data=>{await api('/users/'+user.id+'/verify',{answers:Object.values(data)});location.reload()})
}
function candidates(title,j,people){
 modal(title,people.map(x=>`<section class="card"><h3>${esc(x.name)} ${x.verified?'· Проверен':''}</h3><p>${esc(x.skills)}<br>${esc(x.bio)}</p>${x.reason?score(x):''}${btn('Предложить контракт','hire:'+j+':'+x.id,'primary')}</section>`).join('')||'Пока нет кандидатов')
}
actions.match=async j=>candidates('Топ-3 исполнителей',j,await api('/orders/'+j+'/match'))
actions.responses=j=>candidates('Отклики',j,jobs.find(x=>x.id==j).applicants)
actions.hire=(j,w)=>{location.href='/contract.html?job='+j+'&worker='+w}
