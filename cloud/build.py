import os
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
from pathlib import Path
import json,re
for admin in (False,):
 root=Path('admin' if admin else 'web')
 assets={}
 for f in Path('../frontend').iterdir():
  if f.name not in ['logo.svg','style.css','api.js','deal.html']+(['admin.html','admin.js'] if admin else ['user.html','seller.html','market.js','contract.js','contract.html']):continue
  s=f.read_text()
  if f.name=='api.js':
   s=s.replace("location.hostname==='admin.loxito.localhost'",str(admin).lower())
   s=s[:s.index('actions.demo=')]+s[s.index('actions.auth='):]
   s=re.sub('<div class="demo">.*?</div>','<a class="home" href="/">Заказы</a>',s)
   s=s.replace("user=await api('/me');header()", """user=await api('/me')
 if(user?.legacy){
  const email=user.email
  user=null;header()
  main.innerHTML=`<section class="card onboard"><h2>Сохранить прежний профиль</h2><p>Задайте пароль для входа по почте.</p><form>`+field('Почта','email',email,'email')+field('Новый пароль','password','','password')+'<button class="primary">Сохранить пароль</button></form></section>'
  form($('.onboard form'),data=>enter(data,'/activate'))
  return
 }
 header()""")
   a=s.index("  stream=new EventSource")
   e=s.index("   if(data.uid",a)
   s=s[:a]+"""  let stopped=false,clock
  stream={close:()=>{stopped=true;clearTimeout(clock)}}
  const tick=async()=>{
   try{
   if(document.hidden)return
   const data=await api('/notifications')
   if(stopped)return
   $('#connection').textContent='Обновляется автоматически'
"""+s[e:]
   s=s.replace("  }\n }\n connect()","""   }catch(e){$('#connection').textContent='Повторяем подключение…'}
   finally{if(!stopped)clock=setTimeout(tick,4000)}
  }
  tick()
 }
 connect()""")
   s=s.replace("all:true});pop.replaceChildren()", "all:true});pop.replaceChildren();stream.close();connect()")
  if f.name=='market.js':
   s=s.replace('В общедоступном демо используйте тестовый номер.','Для учебных заказов используйте тестовый номер.').replace("||empty('Заказов по этим условиям нет')","""||(jobs.length?empty('Заказов по этим условиям нет'):empty(seller?'Опубликуйте первый заказ. Укажите задачу, бюджет и навыки.':'Пока нет открытых заказов. Новые проекты появятся здесь.'))""")

   s=s.replace("const valid=/","const valid=/")
  if f.name=='style.css':
   s+="""
body{font-size:16px}.onboard{max-width:530px;margin:6vh auto}
select{appearance:none;padding-right:30px;background-position:95% center}
.search select,select{appearance:auto}
@media(max-width:850px){nav{justify-content:space-between}.home,.nav-guard{order:3;font-size:14px}.right{max-width:64%}.right button{font-size:13px}.nav-guard{margin-left:0}}
@media(max-width:600px){.right{margin-left:auto}.home{flex-basis:50%}input,textarea,select,.search>*{font-size:16px}.intro h1{font-size:clamp(22px,6.6vw,32px)}.card{padding:16px}.scroll td,.scroll th{padding:8px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
"""
  s=s.replace(' →','').replace(' ↗','').replace('← ','').replace(' ↓','')
  assets['/'+f.name]=s

 assets['/']=assets['/admin.html' if admin else '/user.html']
 parts=['pre','proxy','footer'] if admin else ['server','footer']
 (root/'worker/index.js').write_text('const assets='+json.dumps(assets,ensure_ascii=False)+';\n'+'\n'.join(Path(k).read_text() for k in parts))
