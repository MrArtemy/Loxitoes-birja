"""loxito — локальная учебная биржа."""
import asyncio, json
from fastapi.responses import StreamingResponse
import hashlib, secrets, sqlite3, os, re, time
from pathlib import Path
from contextlib import contextmanager
from fastapi import FastAPI, Request, Response, HTTPException, Depends
from pages import PUBLIC, files_for_site
from fastapi.middleware.cors import CORSMiddleware

root = Path(__file__).resolve().parent
db = os.getenv('DATABASE', str(root/'database.db'))
public = 'loxito.localhost'
admin = 'admin.loxito.localhost'
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=['http://'+h+':8000' for h in (public,admin)], allow_methods=['*'], allow_headers=['*'])
sessions = {}

@contextmanager
def connection():
    c = sqlite3.connect(db)
    c.row_factory = sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()

def password(value, salt):
    return hashlib.pbkdf2_hmac('sha256',value.encode(),salt.encode(),600000).hex()

def init_db():
    with connection() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS visits(day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,salt TEXT,pw TEXT,role TEXT,skills TEXT,rating REAL DEFAULT 0,verified INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0,bio TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,seller INTEGER,title TEXT,description TEXT,budget INTEGER,skills TEXT);
        CREATE TABLE IF NOT EXISTS applications(job INTEGER,worker INTEGER,PRIMARY KEY(job,worker));
        CREATE TABLE IF NOT EXISTS deals(id INTEGER PRIMARY KEY,job INTEGER UNIQUE,worker INTEGER,status TEXT,submitted INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS saved(uid INTEGER,job INTEGER,PRIMARY KEY(uid,job));
        CREATE TABLE IF NOT EXISTS alerts(uid INTEGER,term TEXT,min_budget INTEGER,PRIMARY KEY(uid,term));
        CREATE TABLE IF NOT EXISTS notifications(
            id INTEGER PRIMARY KEY AUTOINCREMENT, recipient INTEGER NOT NULL,
            title TEXT, body TEXT, href TEXT, seen INTEGER DEFAULT 0,
            sent TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE INDEX IF NOT EXISTS inbox ON notifications(recipient,id);
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,deal INTEGER,author INTEGER,body TEXT,sent TEXT DEFAULT CURRENT_TIMESTAMP);
        """)
        # Обновляем существующие базы без сброса заказов.
        extra={'orders':["phone TEXT DEFAULT ''"],
               'applications':['applied INTEGER DEFAULT 1','author INTEGER','terms TEXT','guarded INTEGER','version TEXT','fee_rate INTEGER'],
               'deals':['guarded INTEGER DEFAULT 1',"terms TEXT DEFAULT ''",'accepted TEXT','fee_rate INTEGER']}
        for table, columns in extra.items():
            existing={row['name'] for row in c.execute(f'PRAGMA table_info({table})')}
            for column in columns:
                if column.split()[0] not in existing:
                    c.execute(f'ALTER TABLE {table} ADD COLUMN {column}')
        if c.execute('SELECT count(*) FROM users').fetchone()[0]:
            return
        key = secrets.token_urlsafe(12)
        with open(root/'admin.key','w',encoding='utf8') as f:
            f.write(key)
        for i,(name,role,skills,rating,verified) in enumerate([
            ('Илья Соколов','user','Python, SQL, FastAPI',4.8,0),
            ('Студия Форма','seller','',4.9,1),('Модератор','admin','',0,0),
            ('Елена Орлова','user','Python, Django, SQL',4.6,1),
            ('Михаил Котов','user','HTML, CSS, JavaScript',4.7,1),
            ('Анна Волкова','user','Figma, UI/UX',4.9,1),
            ('Павел Юдин','user','Редактура, Тексты',4.4,0)],1):
            salt = secrets.token_hex(16)
            pw = key if i==3 else 'LoxitoDemo42' if i<=2 else secrets.token_urlsafe()
            email = (role if i<=3 else str(i))+'@loxito.test'
            c.execute('INSERT INTO users(name,email,salt,pw,role,skills,rating,verified) VALUES(?,?,?,?,?,?,?,?)',
                      (name,email,salt,password(pw,salt),role,skills,rating,verified))
        c.executemany('INSERT INTO orders(seller,title,description,budget,skills) VALUES(2,?,?,?,?)',[
            ('Сбор статистики продаж','Собрать отчёт по продажам за месяц и выгрузить его в CSV.',18000,'Python, SQL'),
            ('Дизайн приложения для путешествий','Спроектировать поиск маршрутов, карту и экран бронирования. Передать макеты и компоненты в Figma.',54000,'Figma, UI/UX'),
            ('Вёрстка сайта архитектурного бюро','Сверстать адаптивную главную страницу и галерею проектов по готовым макетам.',32000,'HTML, CSS, JavaScript'),
            ('API для сервиса доставки','Разработать методы создания заказа и отслеживания доставки. Подготовить схему базы данных и тесты.',68000,'Python, FastAPI, SQL')])
        c.execute("INSERT INTO deals(job,worker,status) VALUES(1,1,'in_progress')")
        c.execute("INSERT INTO messages(deal,author,body) VALUES(1,2,'Илья, добавьте в отчёт разбивку по городам, пожалуйста.')")

init_db()

# Разделяем сайты до обработки запросов. Роль всегда читаем из базы.
@app.middleware('http')
async def sites(r:Request, call_next):
    host = r.url.hostname
    if host not in (public,admin,'127.0.0.1','localhost'):
        return Response(status_code=400)
    if r.method not in ('GET','OPTIONS') and r.headers.get('origin') != str(r.base_url).rstrip('/'):
        return Response(status_code=403)
    r.state.admin = host == admin
    result = await call_next(r)
    result.headers['Cache-Control']='no-store'
    result.headers['X-Frame-Options']='DENY'
    if r.url.path!='/docs':
        result.headers['Content-Security-Policy']="default-src 'self'; frame-ancestors 'none'; base-uri 'none'"
    return result

def check(ok, msg='Нет доступа', code=403):
    if not ok:
        raise HTTPException(code,msg)

def field(data,k,n=200):
    s=data.get(k)
    check(isinstance(s,str) and 0<len(s.strip())<=n,'Проверьте заполнение полей',422)
    return s.strip()

def account(r:Request):
    uid,host,end=sessions.get(r.cookies.get('sid'),(0,None,0))
    check(host==r.url.hostname and end>time.time(),'Войдите в аккаунт',401)
    with connection() as c:
        u=c.execute('SELECT id,name,email,role,skills,rating,verified,bio FROM users WHERE id=? AND blocked=0',(uid,)).fetchone()
        check(u and (u['role']=='admin')==r.state.admin,'Доступ закрыт',401)
        return dict(u)

me=Depends(account)

@app.get('/me')
def profile(u=me):
    return u

@app.post('/register')
@app.post('/login')
def login(r:Request,res:Response,data:dict):
    email=field(data,'email').lower()
    pw=field(data,'password',128)
    with connection() as c:
        if r.url.path=='/register':
            role=field(data,'role')
            check(not r.state.admin and role in ('user','seller'))
            check(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email) and len(pw)>=8,'Проверьте почту и пароль (от 8 символов)',422)
            salt=secrets.token_hex(16)
            try:
                c.execute('INSERT INTO users(name,email,salt,pw,role,skills) VALUES(?,?,?,?,?,?)',
                          (field(data,'name',70),email,salt,password(pw,salt),role,''))
            except sqlite3.IntegrityError:
                raise HTTPException(409,'Почта уже занята')
        a=c.execute('SELECT * FROM users WHERE email=?',(email,)).fetchone()
        check(a and not a['blocked'] and (a['role']=='admin')==r.state.admin and secrets.compare_digest(password(pw,a['salt']),a['pw']),'Проверьте почту, пароль и доступ к сайту',401)
        token=secrets.token_urlsafe(32)
        sessions.pop(r.cookies.get('sid'),None)
        sessions[token]=(a['id'],r.url.hostname,time.time()+43200)
        res.set_cookie('sid',token,httponly=True,samesite='strict',max_age=43200)
        return a['role']

@app.post('/logout')
def logout(r:Request,res:Response):
    sessions.pop(r.cookies.get('sid'),None)
    res.delete_cookie('sid')

@app.patch('/me')
def edit(data:dict,u=me):
    with connection() as c:
        skills=field(data,'skills') if u['role']=='user' else ''
        c.execute('UPDATE users SET name=?,skills=?,bio=? WHERE id=?',(field(data,'name',70),skills,str(data.get('bio',''))[:1500],u['id']))

@app.get('/users')
def users(u=me):
    check(u['role']=='admin')
    with connection() as c:
        return c.execute('SELECT id,name,email,role,verified,blocked FROM users').fetchall()

@app.post('/users/{uid}/verify')
def verify(uid:int,data:dict,u=me):
    check(u['role']=='admin')
    with connection() as c:
        c.execute("UPDATE users SET verified=1 WHERE id=? AND role='user'",(uid,))

@app.post('/users/{uid}/toggle-block')
def block(uid:int,u=me):
    check(u['role']=='admin' and uid!=u['id'])
    with connection() as c:
        c.execute('UPDATE users SET blocked=1-blocked WHERE id=?',(uid,))
        for k,v in sessions.copy().items():
            if v[0]==uid:
                sessions.pop(k,None)

def tags(s):
    return {t.strip().casefold() for t in s.split(',') if t.strip()}

def score(job,user):
    needed=tags(job['skills'])
    common=needed & tags(user['skills'])
    points=100*len(common)/max(len(needed),1)
    return dict(match_score=round(points),
        reason=f"Навыки {len(common)}/{len(needed)}",
        missing=', '.join(sorted(needed-common)))

# Уведомление и действие сохраняются в одной транзакции.
def notify(c,recipient,title,actor,order,href):
    c.execute("INSERT INTO notifications(recipient,title,body,href) VALUES(?,?,?,?)",
              (recipient,title,f"{actor['name']} · {order['title']}",href))

@app.post('/notifications/read')
def read_notifications(data:dict,u=me):
    last=data.get('id')
    check(type(last) is int and 0<last<2**63,'Неверный номер',422)
    with connection() as c:
        condition='id<=?' if data.get('all') is True else 'id=?'
        c.execute(f'UPDATE notifications SET seen=1 WHERE recipient=? AND {condition}',(u['id'],last))

@app.get('/preferences')
@app.post('/preferences')
def preferences(data:dict|None=None,u=me):
    check(u['role']=='user')
    uid=u['id']
    with connection() as c:
        if data and 'job' in data:
            j=data['job']
            check(type(j) is int and c.execute('SELECT id FROM orders WHERE id=?',(j,)).fetchone())
            sql='DELETE FROM saved WHERE uid=? AND job=?' if data.get('remove') else 'INSERT OR IGNORE INTO saved VALUES(?,?)'
            c.execute(sql,(uid,j))
        elif data:
            term=field(data,'term',60).lower()
            if data.get('remove'):
                c.execute('DELETE FROM alerts WHERE uid=? AND term=?',(uid,term))
            else:
                value=data.get('min')
                check(type(value) is int and 0<=value<10**9,'Проверьте минимальную сумму',422)
                check(c.execute('SELECT count(*) FROM alerts WHERE uid=?',(uid,)).fetchone()[0]<20,'Лимит подписок — 20',422)
                c.execute('INSERT OR REPLACE INTO alerts VALUES(?,?,?)',(uid,term,value))
        return dict(saved=[x[0] for x in c.execute('SELECT job FROM saved WHERE uid=?',(uid,))],
            alerts=[dict(x) for x in c.execute('SELECT term,min_budget FROM alerts WHERE uid=?',(uid,))])

@app.get('/notifications/stream')
async def stream(r:Request,u=me):
    # EventSource восстанавливает соединение сам. При переподключении
    # сразу передаём счётчик и актуальную историю для текущей сессии.
    async def events():
        previous=None
        tick=0
        while not await r.is_disconnected():
            try:
                account(r)
            except HTTPException:
                yield 'event: logout\ndata: {}\n\n'
                return
            with connection() as c:
                c.execute('BEGIN')
                state=tuple(c.execute("""SELECT max(id),count(*) FILTER(WHERE seen=0)
                  FROM notifications WHERE recipient=?""",(u['id'],)).fetchone())
                if state!=previous:
                    items=[dict(x) for x in c.execute("""SELECT id,title,body,href,seen,sent
                      FROM notifications WHERE recipient=? ORDER BY id DESC LIMIT 50""",(u['id'],))]
            if state!=previous:
                payload=dict(uid=u['id'],unread=state[1],items=items)
                yield 'data: '+json.dumps(payload,ensure_ascii=False)+'\n\n'
                previous=state
            elif tick%24==0:
                yield ': keepalive\n\n'
            tick+=1
            await asyncio.sleep(0.5)
    return StreamingResponse(events(),media_type='text/event-stream',headers={'X-Accel-Buffering':'no'})

@app.get('/orders')
def orders(r:Request):
    u=account(r) if r.cookies.get('sid') and r.cookies['sid'] in sessions else None
    with connection() as c:
        rows=c.execute("""SELECT o.id,o.seller,o.title,o.description,o.budget,o.skills,u.name company,d.status FROM orders o JOIN users u ON o.seller=u.id
        LEFT JOIN deals d ON d.job=o.id WHERE u.blocked=0 ORDER BY o.id DESC""")
        out=[]
        for row in rows:
            j=dict(row)
            j['applicants']=[dict(x) for x in c.execute('SELECT id,name,skills,bio FROM applications JOIN users ON worker=id WHERE applied=1 AND job=? AND blocked=0',(j['id'],))]
            if u and u['role']=='seller' and j['seller']==u['id']:
                out.append(j)
            elif not u or u['role']=='user':
                j['applied']=bool(u and any(x['id']==u['id'] for x in j.pop('applicants')))
                j.pop('applicants',None)
                if u:
                    j.update(score(j,u))
                if not j['status'] or j['applied']:
                    out.append(j)
        return out

@app.post('/orders')
def create(data:dict,u=me):
    check(u['role']=='seller')
    b=data.get('budget')
    check(str(b).isascii() and str(b).isdigit() and len(str(b))<=9 and int(b)>0 and tags(field(data,'skills')),'Укажите бюджет и навыки',422)
    phone=re.sub(r'[ ()-]','',field(data,'phone',32))
    check(re.fullmatch(r'\+?[0-9]{10,15}',phone),'Укажите телефон с кодом страны',422)
    with connection() as c:
        job=c.execute('INSERT INTO orders(seller,title,description,budget,skills,phone) VALUES(?,?,?,?,?,?)',(u['id'],field(data,'title'),field(data,'description',3000),int(b),data['skills'],phone)).lastrowid
        text=' '.join([data['title'],data['skills'],data['description'],u['name']]).lower()
        for row in c.execute('SELECT DISTINCT uid FROM alerts WHERE min_budget<=? AND instr(?,term)>0',(int(b),text)):
            notify(c,row['uid'],'По вашей подписке',u,data,f'/?project={job}')
        return job

def available(c,j):
    row=c.execute('SELECT * FROM orders WHERE id=? AND NOT EXISTS(SELECT 1 FROM deals WHERE job=orders.id)',(j,)).fetchone()
    check(row,'Заказ недоступен',409)
    return row

@app.post('/orders/{j}/apply')
def apply(j:int,u=me):
    check(u['role']=='user')
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        order=available(c,j)
        changed=c.execute('INSERT INTO applications(job,worker) VALUES(?,?) ON CONFLICT(job,worker) DO UPDATE SET applied=1 WHERE applied=0',(j,u['id']))
        if changed.rowcount:
            notify(c,order['seller'],'Новый отклик',u,order,f'/?responses={j}')

@app.delete('/orders/{j}')
def remove(j:int,u=me):
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        check(available(c,j)['seller']==u['id'])
        c.execute('DELETE FROM applications WHERE job=?',(j,))
        c.execute('DELETE FROM orders WHERE id=?',(j,))

@app.get('/orders/{j}/match')
def match(j:int,u=me):
    with connection() as c:
        job=available(c,j)
        check(job['seller']==u['id'])
        people=c.execute("SELECT id,name,skills,rating,verified,bio FROM users WHERE role='user' AND blocked=0")
        return sorted([{**p,**score(job,p)} for p in people],key=lambda p:-p['match_score'])[:3]

@app.get('/orders/{j}/contact')
def contact(j:int,u=me):
    check(u['role']=='user')
    with connection() as c:
        row=c.execute("""SELECT phone,seller FROM orders JOIN applications ON job=orders.id
            JOIN users ON seller=users.id WHERE applied=1 AND job=? AND worker=? AND blocked=0
            AND NOT EXISTS(SELECT 1 FROM deals WHERE deals.job=orders.id AND deals.worker!=?)""",(j,u['id'],u['id'])).fetchone()
        check(row)
        return dict(phone=row['phone'] or ('+1 202 555 0142' if row['seller']==2 else ''),demo=not row['phone'])

@app.get('/contracts')
def contracts(u=me):
    with connection() as c:
        return c.execute("""SELECT a.*,o.title,o.budget,o.seller,w.name specialist,s.name company
         FROM applications a JOIN orders o ON o.id=a.job JOIN users w ON w.id=a.worker JOIN users s ON s.id=o.seller
         WHERE a.author IS NOT NULL AND ? IN (a.worker,o.seller) AND NOT w.blocked AND NOT s.blocked
         AND NOT EXISTS(SELECT 1 FROM deals d WHERE d.job=a.job)""",(u['id'],)).fetchall()

# Сначала один участник предлагает условия. Только второй может их принять.
@app.post('/contracts/{job}/{worker}')
def propose(job:int,worker:int,data:dict,u=me):
    check(type(data.get('guarded')) is bool,'Выберите способ расчёта',422)
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        order=available(c,job)
        check(u['id'] in (order['seller'],worker))
        check(c.execute("SELECT id FROM users WHERE id=? AND role='user' AND blocked=0",(worker,)).fetchone())
        if u['id']==order['seller']:
            c.execute('INSERT OR IGNORE INTO applications(job,worker,applied) VALUES(?,?,0)',(job,worker))
        changed=c.execute("""UPDATE applications SET author=?,terms=?,guarded=?,fee_rate=?,version=?
           WHERE job=? AND worker=? AND author IS NULL AND (applied OR ?=?)""",
           (u['id'],field(data,'terms',3000),data['guarded'],7 if data['guarded'] else 2,secrets.token_hex(12),job,worker,u['id'],order['seller']))
        check(changed.rowcount,'Обновите список предложений',409)
        recipient=worker if u['id']==order['seller'] else order['seller']
        notify(c,recipient,'Новый контракт',u,order,f'/contract.html?job={job}&worker={worker}')

@app.post('/deals')
def deal(job:int,worker:int,data:dict,u=me):
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        order=available(c,job)
        check(u['id'] in (order['seller'],worker))
        a=c.execute("""SELECT a.* FROM applications a JOIN users ON author=users.id
          WHERE job=? AND worker=? AND version=? AND blocked=0""",(job,worker,field(data,'version'))).fetchone()
        check(a,'Предложение устарело',409)
        recipient=worker if u['id']==order['seller'] else order['seller']
        if data.get('decline') is True:
            title='Контракт отозван' if a['author']==u['id'] else 'Контракт отклонён'
            notify(c,recipient,title,u,order,'/')
            c.execute('UPDATE applications SET author=NULL,terms=NULL,fee_rate=NULL,guarded=NULL,version=NULL WHERE job=? AND worker=?',(job,worker))
            return
        check(a['author']!=u['id'] and data.get('accept') is True)
        deal_id=c.execute("""INSERT INTO deals(job,worker,status,guarded,terms,fee_rate,accepted)
          VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)""",(job,worker,'created' if a['guarded'] else 'in_progress',a['guarded'],a['terms'],a['fee_rate'])).lastrowid
        notify(c,recipient,'Контракт принят',u,order,f'/deal.html?id={deal_id}')
        return deal_id

query="""SELECT d.*,o.title,o.seller,o.budget,w.name specialist,s.name company,
CASE WHEN d.status='refunded' THEN 0 ELSE o.budget*coalesce(d.fee_rate,7*d.guarded)/100.0 END fee,
 CASE WHEN d.status='refunded' THEN 0 ELSE o.budget*(100-coalesce(d.fee_rate,7*d.guarded))/100.0 END payout FROM deals d JOIN orders o ON d.job=o.id
JOIN users w ON w.id=d.worker JOIN users s ON s.id=o.seller"""

@app.get('/deals')
def deals(u=me):
    with connection() as c:
        return c.execute(query+' WHERE ? OR ? IN (seller,worker) ORDER BY d.id DESC',(u['role']=='admin',u['id'])).fetchall()

def access(c,i,u):
    d=c.execute(query+' WHERE d.id=?',(i,)).fetchone()
    check(d and (u['role']=='admin' or u['id'] in (d['seller'],d['worker'])))
    return d

@app.patch('/deals/{i}/status')
def transition(i:int,data:dict,u=me):
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        d=access(c,i,u)
        old,new,role=d['status'],field(data,'status'),u['role']
        # Отдельно отмечаем сдачу работы до приёмки.
        if role=='user' and old=='in_progress' and new=='submitted':
            c.execute('UPDATE deals SET submitted=1 WHERE id=?',(i,))
            return
        allowed=(role=='seller' and old=='created' and new=='frozen' or
                 role=='user' and old=='frozen' and new=='in_progress' or
                 role=='seller' and old=='in_progress' and d['submitted'] and new=='completed' or
                 d['guarded'] and role!='admin' and old in ('frozen','in_progress') and new=='disputed' or
                 role=='admin' and old=='disputed' and new in ('completed','refunded'))
        check(allowed,'Недопустимый переход',409)
        c.execute('UPDATE deals SET status=? WHERE id=?',(new,i))

@app.get('/deals/{i}/messages')
def messages(i:int,u=me):
    with connection() as c:
        access(c,i,u)
        return c.execute('SELECT author,name,body,sent FROM messages JOIN users ON author=users.id WHERE deal=? ORDER BY messages.id',(i,)).fetchall()

@app.post('/deals/{i}/messages')
def send(i:int,data:dict,u=me):
    with connection() as c:
        access(c,i,u)
        c.execute('INSERT INTO messages(deal,author,body) VALUES(?,?,?)',(i,u['id'],field(data,'body',2000)))

@app.get('/admin/stats')
def stats(u=me):
    check(u['role']=='admin')
    with connection() as c:
        totals = dict(c.execute("""SELECT (SELECT count(*) FROM users WHERE role!='admin') users,
        (SELECT count(*) FROM orders) orders,
        (SELECT count(*) FROM applications WHERE applied=1) responses,
        count(*) deals,total(status='completed') completed,total(status='disputed') disputes,
        total(status='refunded') refunds,
        total(budget) FILTER(WHERE guarded AND status IN ('frozen','in_progress','disputed')) escrow,
        total(budget) FILTER(WHERE status='completed') turnover,
        round(total(budget*coalesce(fee_rate,7*guarded)) FILTER(WHERE status='completed')/100.0,2) commission
        FROM deals JOIN orders ON job=orders.id""").fetchone())
        totals['week'] = c.execute("""WITH RECURSIVE week(day) AS (
          SELECT date('now','-6 day') UNION ALL SELECT date(day,'+1 day') FROM week WHERE day<date('now')
        ) SELECT day,coalesce(views,0) views FROM week LEFT JOIN visits USING(day) ORDER BY day""").fetchall()
        return totals

# Страницы и ресурсы подключаем последними, после маршрутов API.



@app.get('/{file:path}')
def page(r: Request, file: str):
    url = '/' + file
    if not r.state.admin and url in PUBLIC:
        try:
            with connection() as c:
                c.execute("""INSERT INTO visits(day,views) VALUES(date('now'),1)
            ON CONFLICT(day) DO UPDATE SET views=views+1""")
        except sqlite3.Error:
            pass  # Сбой счётчика не должен мешать загрузке страницы.
    body = files_for_site(r.state.admin, only=url).get(url)
    check(body is not None, 'Нет страницы', 404)
    types = {'.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml'}
    return Response(body, media_type=types.get(Path(file).suffix, 'text/html'))
