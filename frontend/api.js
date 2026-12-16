const $=s=>document.querySelector(s), main=$('main'), dialog=$('dialog')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const rub=n=>Number(n).toLocaleString('ru-RU')+' ₽'
const roles={user:'Исполнитель',seller:'Заказчик',admin:'Администратор'}
const states={created:'Создана',frozen:'Сумма заморожена',in_progress:'В работе',submitted:'На проверке',completed:'Завершена',disputed:'Спор',refunded:'Возврат'}
const isAdmin=location.hostname==='admin.loxito.localhost', room=location.pathname==='/deal.html'
let user, timer
function notice(msg,success=false){
 const el=$('[role=alert]'); (dialog.open?dialog:document.body).append(el)
 el.classList.toggle("success",success); el.hidden=false; el.textContent=msg;clearTimeout(timer); timer=setTimeout(()=>el.hidden=true,4000)
}
async function api(url,data,method=data?'POST':'GET'){
 const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(r.status===401 && url==='/me')return null
 const v=await r.json()
 if(!r.ok)throw Error(typeof v.detail==='string'?v.detail:'Проверьте введённые данные')
 return v
}
window.onunhandledrejection=e=>{notice(e.reason.message);e.preventDefault()}
const btn=(text,action,cls='')=>`<button type="button" class="${cls}" data-action="${action}">${text}</button>`
const actions={close:()=>dialog.close(),logout:async()=>{await api('/logout',{});location.href='/' }}
document.onclick=e=>{
 const b=e.target.closest('[data-action]')
 if(b){const [key,...args]=b.dataset.action.split(':');actions[key](...args)}
}
function modal(title,body){
 document.body.append($('[role=alert]'))
 if($('#incoming'))document.body.append($('#incoming'))
 dialog.innerHTML=`<div class="row"><h2>${title}</h2>${btn('Закрыть','close','plain')}</div>`+body
 dialog.showModal()
}
const field=(label,key,value='',type='text',required=true)=>`<label>${label}${type==='area'?`<textarea name="${key}" ${required?'required':''}>${esc(value)}</textarea>`:`<input type="${type}" name="${key}" value="${esc(value)}" ${type==='number'?'min="1"':''} ${type==='password'?'minlength="8" maxlength="128"':''} ${required?'required':''}>`}</label>`
function form(el,fn){
 el.onsubmit=async e=>{e.preventDefault();const b=el.querySelector('button:not([type=button])');b.disabled=true
 try{await fn(Object.fromEntries(new FormData(el)))}finally{b.disabled=false}}
}
async function enter(data,path='/login'){
 const role=await api(path,data)
 location.href=role==='admin'?'/':'/'+role+'.html'
}
actions.demo=role=>enter({email:role+'@loxito.test',password:'LoxitoDemo42'})
actions.auth=(mode,role)=>{
 if(role!=='seller'&&mode==='register'&&sessionStorage.getItem('template'))role='seller'
 const reg=mode==='register'
 modal(reg?'Регистрация':'Вход',`<form class="signin">${reg?`<label>Ваша роль<select name="role"><option value="user">Исполнитель</option><option value="seller" ${role==='seller'?'selected':''}>Заказчик</option></select></label>`+field('Имя или компания','name'):''}
 ${field('Электронная почта','email','','email')}${field('Пароль от 8 символов','password','','password')}
 <button class="primary">${reg?'Создать аккаунт':'Войти'}</button></form>
 ${isAdmin?'':btn(reg?'Уже есть аккаунт? Войти':'Зарегистрироваться',reg?'auth:login':'auth:register','plain')}`)
 $('dialog [name=email]').autocomplete='email'
 const password=$('dialog [name=password]')
 password.autocomplete=reg?'new-password':'current-password'
 password.after(Object.assign(document.createElement('button'),{type:'button',className:'plain reveal',textContent:'Показать пароль',onclick(e){e.preventDefault();password.type=password.type==='text'?'password':'text';this.textContent=password.type==='text'?'Скрыть пароль':'Показать пароль'}}))
 form($('dialog form'),d=>enter(d,'/'+mode))
}
function header(){
 $('header').innerHTML=`<nav><a class="brand" href="/"><img width="36" height="36" alt="" src="/logo.svg">loxito</a>
 ${isAdmin?'<a href="/">Администрирование</a>':`<div class="demo">Демо ${btn('Исполнитель','demo:user','plain')}${btn('Заказчик','demo:seller','plain')}</div><a class="nav-guard" href="/user.html#guarantor">Гарант loxito</a>`}
 <div class="right">${user?`<a class="identity" href="/">${esc(user.name)}</a>`+btn('Выйти','logout','plain'):btn('Войти','auth:login','plain')+(isAdmin?'':btn('Регистрация','auth:register','primary'))}</div></nav>`
}
const dealStatus=d=>states[d.status==='in_progress'&&d.submitted?'submitted':d.status]
const dealLink=d=>`<a class="card row" href="/deal.html?id=${d.id}"><div><small>${dealStatus(d)} · № ${d.id}</small><h3>${esc(d.title)}</h3></div><b>${rub(d.budget)} ↗</b></a>`
const id=Number(new URLSearchParams(location.search).get('id'))
actions.status=async status=>{
 if(['completed','refunded','disputed'].includes(status)&&!confirm('Подтвердить действие?'))return
 await api('/deals/'+id+'/status',{status},'PATCH');location.reload()
}
actions.print=()=>window.print()
async function dealPage(){
 const path='/deals/'+id
 const d=(await api('/deals')).find(x=>x.id===id)
 if(!d){main.textContent='Сделка недоступна';return}
 const role=user.role,s=d.status
 let buttons=''
 const add=(name,key)=>buttons+=btn(name,'status:'+key,'primary')
 if(role==='seller'&&s==='created')add('Заморозить сумму','frozen')
 if(role==='user'&&s==='frozen')add('Начать работу','in_progress')
 if(s==='in_progress'&&role==='user'&&!d.submitted)add('Сдать работу','submitted')
 if(s==='in_progress'&&role==='seller'&&d.submitted)add('Принять работу','completed')
 if(d.guarded&&!isAdmin&&['frozen','in_progress'].includes(s))buttons+=btn('Открыть спор','status:disputed')
 if(isAdmin&&s==='disputed'){add('Выплатить исполнителю','completed');add('Вернуть заказчику','refunded')}
 if(s==='completed')buttons+=btn('Распечатать акт','print')
 main.innerHTML=`<a href="/">← В кабинет</a><h1>${esc(d.title)}</h1><div class="grid"><section class="card">
 <small>Демо-сделка № ${id} · ${dealStatus(d)}</small>
 <progress max="4" value="${({created:1,frozen:2,in_progress:3,disputed:3,completed:4,refunded:4})[s]}"></progress>
 <h2>${s==='completed'?'Акт выполненных работ':'Условия сделки'}</h2>
 <p>Заказчик — ${esc(d.company)}<br>Исполнитель — ${esc(d.specialist)}</p>
 ${[['Бюджет',d.budget],[d.guarded?'Комиссия 7%':'Комиссия 0%',s==='refunded'?0:d.fee],['Исполнителю',s==='refunded'?0:d.payout]].map(([k,v])=>`<p class="row">${k}<b>${rub(v)}</b></p>`).join('')}
 <h3>${d.guarded?'Гарант loxito':'Прямой расчёт без арбитража'}</h3>
 ${d.terms?`<p>${esc(d.terms)}</p><small>Согласовано ${esc(d.accepted)} UTC</small>`:''}
 ${isAdmin||!d.guarded||s==='completed'?'':promo(d.budget,d.id)}
 <p>Учебная симуляция без денежных переводов. Документ не является чеком ФНС.</p><div class="wrap">${buttons}</div></section>
 <section class="card chat"><h2>Чат сделки</h2><div id="messages"></div><form>${field('Сообщение','body')}<button>Отправить</button></form></section></div>`
 async function refresh(){
 const messages=await api(path+'/messages')
 $('#messages').innerHTML=messages.map(m=>`<p><b>${esc(m.name)}</b><br>${esc(m.body)}</p>`).join('')||'Сообщений пока нет'
 }
 form($('.chat form'),async data=>{await api(path+'/messages',data);$('.chat form').reset();await refresh()})
 await refresh()
 setInterval(async()=>{await refresh();const updated=(await api('/deals')).find(x=>x.id===id);if(updated&&dealStatus(updated)!==dealStatus(d))location.reload()},3000)
}
window.onload=async()=>{
 user=await api('/me');header()
 if(user&&!isAdmin)notifications()
 if(!user&&(isAdmin||room||location.pathname==="/contract.html")){main.innerHTML='<h1>'+(isAdmin?'Панель администратора':'Войдите для просмотра сделки')+'</h1>';actions.auth('login');return}
 if(!isAdmin&&location.hash==='#guarantor')return guarantorPage()
 if(location.pathname==="/contract.html")return contractPage()
 if(room)return dealPage()
 if(isAdmin)return dashboard()
 return market()
}

const shield='<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6Z"/><path d="m8 12 3 3 5-6"/></svg>'
function promo(amount,deal){
 const url='/user.html'+(deal?'?deal='+deal+'&amount='+amount:'')+'#guarantor'
 return `<a class="promo" href="${url}"><strong class="guard-title">${shield} Гарант loxito</strong>
 <p>${deal?'Как открыть спор и какие сообщения увидит модератор':'Заказчик проверяет результат до выплаты. Исполнитель видит резерв до начала работы.'}</p>
 <small>${deal?'Правила арбитража':'Как защищена сделка'} →</small></a>`
}
// При переходе между разделами одного документа браузер меняет только хеш.
window.addEventListener('hashchange',()=>location.reload())
function guarantorPage(){
 document.title='Гарант loxito — условия сделки'
 const params=new URLSearchParams(location.search)
 const deal=Number(params.get('deal'))
 const editing=params.get('from')==='editor'&&user?.role==='seller'
 const back=editing?'/seller.html#new':deal>0?'/deal.html?id='+deal:'/'
 const amount=params.get('amount')
 main.innerHTML=`<a class="back" href="${back}">← ${editing?'Вернуться к заказу':deal?'Вернуться к сделке':'К заказам'}</a>
 <div class="protection">
 <section><div class="guard-title">${shield} Гарант loxito</div>
 <h1>Сначала приёмка.<br>Затем выплата.</h1>
 <p>Выберите гаранта в контракте. Сервис loxito резервирует бюджет до начала работы. Если стороны не договорятся, модератор рассмотрит спор до выплаты.</p>
 <div class="warning">Учебный режим. Реальные деньги не списываются и не переводятся.</div></section>
 <section class="card calculator">
 <h2>Расчёт сделки</h2>
 <label>Бюджет, ₽<input id="amount" inputmode="numeric" maxlength="14" value="${/^[1-9]\d{0,8}$/.test(amount)?amount:'50 000'}"></label>
 <div class="choices">${btn('Приёмка','outcome:paid')}${btn('Арбитраж','outcome:dispute')}</div>
 <label id="ruling" hidden>Решение модератора<select><option value="refund">Вернуть бюджет заказчику</option><option value="paid">Выплатить исполнителю</option></select></label>
 <div id="result" aria-live="polite"></div>
 <div class="hint">Расчёт показывает возможный исход и не меняет условия заказа.</div></section></div>
 <h2>Как работает защита</h2>
 <div class="stages">
 <section class="card"><small>01 / Резерв</small><h3>Зафиксируйте условия</h3><p>Запишите в чате сроки, формат и критерии приёмки. Заказчик нажимает «Заморозить сумму», после чего исполнитель может начать работу.</p></section>
 <section class="card"><small>02 / Проверка</small><h3>Передайте результат</h3><p>Отправьте результат в чате и нажмите «Сдать работу». Заказчик сверяет его с условиями. После приёмки исполнителю начисляется 93%, бирже — 7%.</p></section>
 <section class="card"><small>03 / Арбитраж</small><h3>Если возник спор</h3><p>После заморозки и до приёмки любая сторона может нажать «Открыть спор». Модератор видит чат сделки и решает, выплатить исполнителю или вернуть заказчику всю сумму без комиссии.</p></section>
 </div>`
 let dispute=false
 const input=$('#amount'), ruling=$('#ruling select')
 function calculate(){
  const raw=input.value.replace(/\s/g,'')
  $('#ruling').hidden=!dispute
  document.querySelectorAll('.choices button').forEach((b,i)=>b.setAttribute('aria-pressed',String(Boolean(i)===dispute)))
  const out=$('#result')
  if(!/^[1-9]\d{0,8}$/.test(raw)){out.textContent='Укажите целую сумму от 1 до 999 999 999 ₽';return}
  const refund=dispute&&ruling.value==='refund'
  out.innerHTML=[['Комиссия '+(refund?'0%':'7%'),refund?0:raw*7/100],['Исполнителю',refund?0:raw*93/100],['Возврат заказчику',refund?raw:0]].map(([k,v])=>`<div class="row">${k}<b>${rub(v)}</b></div>`).join('')
 }
 actions.outcome=value=>{dispute=value==='dispute';calculate()}
 input.oninput=ruling.onchange=calculate
 calculate()
}

// История, счётчик и всплывающие сообщения используют один поток на вкладку.
const bellIcon='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M10 21h4"/></svg>'
function notifications(){
 const box=document.createElement('div')
 box.className='mailbox'
 box.innerHTML=`<button id="bell" aria-label="Уведомления" aria-expanded="false" aria-controls="inbox">${bellIcon}<i hidden></i></button>
 <section id="inbox" hidden><div class="row"><h3>Уведомления</h3>${btn('Прочитать все','readAll','plain')}</div>
 <div id="events"></div><div id="connection">Подключение…</div></section>`
 $('.right').prepend(box)
 const bell=$('#bell'),panel=$('#inbox'),badge=$('#bell i')
 const pop=document.createElement('div')
 pop.id='incoming';pop.setAttribute('aria-live','polite');document.body.append(pop)
 const toggle=open=>{panel.hidden=!open;bell.setAttribute('aria-expanded',String(open))}
 bell.onclick=()=>{toggle(panel.hidden);pop.replaceChildren()}
 document.addEventListener('click',e=>{if(!box.contains(e.target))toggle(false)})
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){toggle(false);bell.focus()}})
 let latest=null,stream
 const baseTitle=()=>document.title.replace(/^\(\d+\) /,'')
 const row=x=>`<button class="event ${x.seen?'':'unread'}" data-action="event:${x.id}">
 <strong>${esc(x.title)}</strong><div>${esc(x.body)}</div><time>${new Date(x.sent.replace(' ','T')+'Z').toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></button>`
 let items=[]
 actions.readAll=async()=>{if(latest)await api('/notifications/read',{id:latest,all:true});pop.replaceChildren()}
 actions.event=async id=>{
  const item=items.find(x=>x.id===+id)
  if(!item)return
  await api('/notifications/read',{id:item.id})
  location.href=item.href
 }
 function connect(){
  stream=new EventSource('/notifications/stream')
  stream.onopen=()=>$('#connection').textContent='Обновляется автоматически'
  stream.onerror=()=>$('#connection').textContent='Восстанавливаем соединение…'
  stream.addEventListener('logout',()=>{stream.close();location.reload()})
  stream.onmessage=async e=>{
   const data=JSON.parse(e.data)
   if(data.uid!==user.id){stream.close();location.reload();return}
   items=data.items
   const fresh=latest===null?[]:items.filter(x=>x.id>latest&&!x.seen)
   latest=items[0]?.id||0
   badge.hidden=!data.unread;badge.textContent=data.unread>99?'99+':data.unread
   document.title=(data.unread?'('+data.unread+') ':'')+baseTitle()
   $('#inbox button').hidden=!data.unread
   $('#events').innerHTML=items.map(row).join('')||'<p>Здесь появятся отклики и контракты.</p>'
   if(fresh.length){
    if(panel.hidden){
     const layer=dialog.open?dialog:document.body
     layer.append(pop)
     for(const x of fresh.slice(0,3).reverse()){
      pop.insertAdjacentHTML('afterbegin',row(x))
      const toast=pop.firstElementChild
      setTimeout(()=>toast.remove(),7000)
     }
    }
    if(typeof refreshMarket==='function'&&$('#list'))await refreshMarket()
   }
  }
 }
 connect()
 dialog.addEventListener('close',()=>document.body.append(pop))
 window.addEventListener('pagehide',()=>stream.close())
 window.addEventListener('pageshow',e=>{if(e.persisted)connect()})
}
