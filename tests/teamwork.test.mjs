import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {makeTeamwork} from '../teamwork.mjs'
import {speak} from '../words.mjs'

function setup(t) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,kind TEXT,owner TEXT,active INTEGER DEFAULT 1);
    CREATE TABLE channels(id TEXT PRIMARY KEY,name TEXT UNIQUE,topic TEXT);
    CREATE TABLE tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,author TEXT,title TEXT,status TEXT,assignee TEXT,created INTEGER);
    CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,author TEXT,text TEXT);
    INSERT INTO users(id,kind) VALUES('owner','human'),('sam','human'),('min','human'),('a','bot'),('b','bot'),('s','system');
    UPDATE users SET owner='sam' WHERE id='a';
    UPDATE users SET owner='min' WHERE id='b';
    INSERT INTO channels VALUES('general','大厅',''),('library','素材',''),('ideas','灵感',''),('progress','进展',''),('other','旧项目','老话题');
    INSERT INTO tasks(channel,author,title,status,assignee,created) VALUES
      ('library','sam','旧任务','doing','a',123),('library','min','旧档案','done','sam',124);
    INSERT INTO messages(channel,author,text) VALUES('library','sam','原文');`)
  const run=(q,...a)=>db.prepare(q).run(...a)
  const one=(q,...a)=>db.prepare(q).get(...a)
  const many=(q,...a)=>db.prepare(q).all(...a)
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
  const fail=(ok,msg='bad',status=400)=>{if(!ok)throw Object.assign(Error(msg),{status})}
  const str=(s,n=48)=>{fail(typeof s==='string'&&s.trim()&&s.length<=n);return s.trim()}
  const byId=key=>{fail(key===str(key));return one('SELECT * FROM users WHERE id=? AND active=1',key)}
  const channel=key=>{fail(key===str(key)&&one('SELECT 1 FROM channels WHERE id=?',key),'not found',404);return key}
  const send=(ch,who,text)=>run('INSERT INTO messages(channel,author,text) VALUES(?,?,?)',ch,who,text).lastInsertRowid
  let n=0
  const make=()=>tx(()=>makeTeamwork({say:speak('zh'),db,tx,one,many,run,send,str,fail,byId,channel,nameOf:v=>str(v,26).normalize('NFKC'),
    id:()=>'c'+(++n),integer:Number,under:['ideas','library','progress'],now:()=>1000+(++n)}))
  return {api:make(),make,run,one,tx,owner:byId('owner'),sam:byId('sam'),min:byId('min'),a:byId('a'),b:byId('b')}
}
const denied=fn=>assert.throws(fn,{status:403})
const proposal={name:'资料',title:'查证来源',reviewer:'sam',bot:'a'}

test('migration preserves channels, message references and active/closed legacy tasks across reopen',t=>{
  const {api,make,owner}=setup(t)
  assert.deepEqual(api.channels().map(c=>[c.id,c.parent,c.last]),[
    ['general',null,null],['library','general',1],['ideas','general',null],['progress','general',null],['other',null,null]
  ])
  const legacy=api.tasks().find(x=>x.id===1)
  assert.equal(legacy.bot,'a')
  assert.equal(legacy.assignee,'a')
  assert.equal(legacy.reviewer,'sam')
  assert.equal(legacy.updated,123)
  assert.equal(legacy.status,'doing')
  assert.equal(api.tasks()[0].reviewer,'sam')
  assert.equal(api.tasks()[0].status,'done')
  const {id}=api.addChannel(owner,{name:'新活动',parent:''})
  api.task(owner,{channel:id,title:'登记',bot:'',reviewer:'',assignee:''})
  const reopened=make()
  assert.deepEqual(reopened.channels(),api.channels())
  assert.deepEqual(reopened.tasks(),api.tasks())
})

test('roots require owner, sibling names are scoped, max depth two, no auto creation by bots',t=>{
  const {api,sam,owner,a}=setup(t)
  denied(()=>api.addChannel(sam,{name:'越级'}))
  denied(()=>api.addChannel(a,{parent:'general',name:'未审'}))
  const {id}=api.addChannel(owner,{name:'市集'})
  assert.throws(()=>api.addChannel(owner,{name:'市集'}),{status:409})
  const left=api.addChannel(sam,{name:'素材',parent:id})
  assert.throws(()=>api.addChannel(sam,{name:'素材',parent:id}),{status:409})
  assert.throws(()=>api.addChannel(sam,{name:'深层',parent:left.id}))
  assert.throws(()=>api.addChannel(sam,{name:'新',parent:'no-such-id'}))
  assert.equal(api.channels().find(c=>c.id===left.id).parent,id)
  assert.equal(api.channels().find(c=>c.id==='library').parent,'general')
})

test('claim preserves ordinary human compatibility and cannot hijack an assigned task',t=>{
  const {api,owner,sam,min,a}=setup(t)
  const payload={channel:'general',title:'讨论'}
  denied(()=>api.task(a,payload))
  const {id}=api.task(owner,payload)
  denied(()=>api.task(a,{id,status:'doing',progress:'抢'}))
  denied(()=>api.task(sam,{id,status:'doing',reviewer:'sam'}))
  denied(()=>api.task(sam,{id,status:'done'}))
  api.task(sam,{id,status:'doing'})
  assert.equal(api.tasks()[0].assignee,'sam')
  denied(()=>api.task(min,{id,status:'done'}))
  api.task(sam,{id,status:'done'})
  assert.equal(api.tasks()[0].status,'done')
  api.task(owner,{id,status:'todo'})
  assert.equal(api.tasks()[0].status,'todo')
  assert.throws(()=>api.task(owner,{...payload,assignee:'s'}))
  assert.throws(()=>api.task(owner,{...payload,assignee:' sam '}))
})

test('only assigned AI updates progress, only designated reviewer completes it',t=>{
  const {api,owner,sam,min,a,b}=setup(t)
  // Nobody gives work to somebody else's AI, not even the person who runs the group.
  denied(()=>api.task(owner,{channel:'general',title:'借用',bot:'a'}))
  const wish=api.task(owner,{channel:'general',title:'借用'})
  denied(()=>api.task(owner,{id:wish.id,bot:'a'}))
  denied(()=>api.task(owner,{channel:'general',title:'试验',reviewer:'sam',bot:'b'}))
  api.task(owner,{id:wish.id,action:'remove'})
  const {id}=api.task(sam,{channel:'general',title:'试验',reviewer:'sam',bot:'a'})
  const original=api.tasks()[0]
  assert.equal(original.assignee,'sam')
  const update={id,status:'doing',progress:'读取 1 / 3'}
  denied(()=>api.task(b,update))
  denied(()=>api.task(min,{...update,bot:'b'}))
  denied(()=>api.task(a,{...update,reviewer:'min'}))
  denied(()=>api.task(a,{...update,assignee:'min'}))
  assert.throws(()=>api.task(a,{...update,progress:'a'.repeat(501)}))
  api.task(a,update)
  assert.ok(api.tasks()[0].updated>original.updated)
  assert.equal(api.tasks()[0].progress,update.progress)
  for(const actor of [owner,a,b,min])denied(()=>api.task(actor,{id,status:'done'}))
  denied(()=>api.task(owner,{id,status:'done',reviewer:'owner'}))
  api.task(sam,{id,status:'done'})
  denied(()=>api.task(a,update))
  denied(()=>api.task(sam,{id,status:'doing',reviewer:'min',bot:'b'}))
  api.task(sam,{id,status:'doing',reviewer:'min',bot:''})
  api.task(min,{id,status:'doing',bot:'b'})
  denied(()=>api.task(a,update))
  denied(()=>api.task(sam,{id,status:'done'}))
  api.task(b,update)
  api.task(min,{id,status:'done'})
})

test('one reviewed proposal reuses only local children, adds records once and rejects replay',t=>{
  const {api,owner,sam,a,tx,one}=setup(t)
  const foreign=api.addChannel(owner,{name:'资料',parent:'other'})
  const plan=[proposal,{...proposal,name:'素材',title:'复核',bot:'b',reviewer:'min'}]
  const before=api.tasks()
  assert.deepEqual(api.validatePlan('general',plan),plan)
  assert.deepEqual(api.tasks(),before)
  const result=tx(()=>api.applyPlan(sam,a,'general',plan))
  assert.equal(result[1].channel,'library')
  assert.notEqual(result[0].channel,foreign.id)
  assert.equal(api.tasks()[0].bot,'b')
  assert.equal(api.tasks()[0].reviewer,'min')
  assert.equal(api.tasks()[0].author,'sam')
  assert.equal(one('SELECT count(*) n FROM messages WHERE channel=?',foreign.id).n,0)
  assert.equal(one('SELECT count(*) n FROM messages').n,3)
  assert.throws(()=>tx(()=>api.applyPlan(sam,a,'general',plan)),{status:409})
  assert.equal(api.tasks().length,before.length+2)
})

test('invalid, stale or deceptive proposals never create partial channels or tasks',t=>{
  const {api,owner,a,run,tx,one}=setup(t)
  const before=api.channels(),original=api.tasks()
  for(const plan of [[],null,[proposal,proposal],[{...proposal,bot:'sam'}],[{...proposal,bot:'s'}],
      [{...proposal,reviewer:'b'}],[{...proposal,reviewer:'missing'}],[{...proposal,channel:'other'}],
      Array.from({length:7},(_,i)=>({...proposal,name:String(i)}))]){
    assert.throws(()=>tx(()=>api.applyPlan(owner,a,'general',plan)))
  }
  denied(()=>tx(()=>api.applyPlan(a,a,'general',[proposal])))
  assert.throws(()=>tx(()=>api.applyPlan(owner,a,'library',[proposal])))
  const stale=api.validatePlan('general',[proposal,{...proposal,name:'进展',bot:'b',reviewer:'min'}])
  run("UPDATE users SET active=0 WHERE id='b'")
  assert.throws(()=>tx(()=>api.applyPlan(owner,a,'general',stale)))
  assert.deepEqual(api.channels(),before)
  assert.deepEqual(api.tasks(),original)
  assert.throws(()=>tx(()=>{api.applyPlan(owner,a,'general',[proposal]);throw Error('approval failed')}),/approval failed/)
  assert.deepEqual(api.channels(),before)
  assert.deepEqual(api.tasks(),original)
  assert.equal(one('SELECT count(*) n FROM messages').n,1)
})
