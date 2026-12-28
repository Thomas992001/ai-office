// Which model an AI uses. Its client lists what it can run, only the owner
// picks, and a request keeps the pick it was made with. Nobody else's words can
// make an AI think longer or move it to a dearer model.
import {told} from './words.mjs'

const slug=/^[a-zA-Z0-9][\w.:/-]{0,79}$/,depth=/^[a-z]{2,12}$/
const isSlug=v=>typeof v==='string'&&slug.test(v),isDepth=v=>typeof v==='string'&&depth.test(v)

// Why an answer did not come, as far as a client can tell.
export const reasons=new Set(['quota','login','timeout','model','unsafe','away','key','service','long'])

export function makeModels({db,one,many,run,fail,byId}){
 db.exec(`CREATE TABLE IF NOT EXISTS ai_models(bot TEXT PRIMARY KEY,offers TEXT NOT NULL DEFAULT '[]',
   own TEXT NOT NULL DEFAULT 'null',model TEXT NOT NULL DEFAULT '',effort TEXT NOT NULL DEFAULT '')`)
 const seats='bot=? OR bot IN (SELECT id FROM users WHERE owner=?)'
 const row=bot=>one('SELECT * FROM ai_models WHERE bot=?',bot)
 const good=ok=>fail(ok,'模型清单无效')
 const words=(v,max)=>{good(typeof v==='string'&&v.trim()&&v.length<=max&&v.isWellFormed()&&!/\p{C}/u.test(v));return v.trim()}

 // The client's own list. `own` is what it uses while nobody picked anything.
 function offer(bot,{list,own=null}){
  good(Array.isArray(list)&&list.length<=24)
  const offers=list.map(m=>{
   good(m&&typeof m==='object'&&isSlug(m.id))
   const efforts=m.efforts??[]
   good(Array.isArray(efforts)&&efforts.length<=10&&efforts.every(isDepth))
   return {id:m.id,name:words(m.name??m.id,60),...(m.about?{about:words(m.about,160)}:{}),
    efforts:[...new Set(efforts)],...(efforts.includes(m.effort)?{effort:m.effort}:{})}
  })
  good(new Set(offers.map(m=>m.id)).size===offers.length)
  good(own===null||(typeof own==='object'&&isSlug(own.model)&&(!own.effort||isDepth(own.effort))))
  const self=own&&{model:own.model,...(own.effort?{effort:own.effort}:{})}
  run(`INSERT INTO ai_models(bot,offers,own) VALUES(?,?,?) ON CONFLICT(bot) DO UPDATE SET offers=excluded.offers,own=excluded.own`,
   bot,JSON.stringify(offers),JSON.stringify(self))
  // Requests that still wait may name a model this client does not have.
  for(const j of many("SELECT id,pick FROM ai_jobs WHERE bot=? AND status='queued' AND pick IS NOT NULL",bot))
   run('UPDATE ai_jobs SET pick=? WHERE id=?',keep(offers,JSON.parse(j.pick)),j.id)
 }
 // A pick as text for a request, or null to leave it to the client.
 function keep(offers,pick){
  const m=offers.find(m=>m.id===pick.model)
  return m?JSON.stringify({model:m.id,...(m.efforts.includes(pick.effort)?{effort:pick.effort}:{})}):null
 }
 function choose(me,{bot:id,model='',effort=''}){
  const b=byId(id)
  fail(me.kind==='human'&&b?.kind==='bot'&&b.owner===me.id,'只有这个 AI 的主管可以换模型',403)
  fail(typeof model==='string'&&typeof effort==='string')
  if(model){
   const m=JSON.parse(row(b.id)?.offers||'[]').find(m=>m.id===model)
   fail(m,'这个模型现在不能用，请重新选一个',409)
   fail(!effort||m.efforts.includes(effort),told`${m.name} 没有这一档思考深度`,409)
  }else fail(!effort,'请先选一个模型')
  run('INSERT INTO ai_models(bot,model,effort) VALUES(?,?,?) ON CONFLICT(bot) DO UPDATE SET model=excluded.model,effort=excluded.effort',b.id,model,effort)
 }
 // What a new request takes along. A seat paired again has no list yet, so its
 // pick waits for the next one.
 function pick(bot){
  const r=row(bot);if(!r?.model)return null
  const offers=JSON.parse(r.offers),p={model:r.model,...(r.effort?{effort:r.effort}:{})}
  return offers.length?keep(offers,p):JSON.stringify(p)
 }
 // One of an owner's AIs at the table of their private room: what its client is
 // asked for, and the name it goes by there. No model means the usual one.
 function seat(b,model='',effort=''){
  fail(typeof model==='string'&&typeof effort==='string')
  const offers=JSON.parse(row(b.id)?.offers||'[]')
  if(!model){const p=JSON.parse(pick(b.id)||'null');return {use:p,name:offers.find(m=>m.id===p?.model)?.name||b.name}}
  const m=offers.find(m=>m.id===model);fail(m,'有个模型现在不能用了，请重新选一下',409)
  return {use:{model:m.id,...(m.efforts.includes(effort)?{effort}:m.effort?{effort:m.effort}:{})},name:m.name}
 }
 // A seat paired again has not said yet what it can run.
 function offered(bot,use){const list=JSON.parse(row(bot)?.offers||'[]');return !list.length||list.some(m=>m.id===use.model)}
 // Only the owner sees what their AIs can run and what they picked.
 const mine=me=>Object.fromEntries(many('SELECT m.* FROM ai_models m JOIN users u ON u.id=m.bot WHERE u.owner=? AND u.active=1',me)
  .map(r=>[r.bot,{list:JSON.parse(r.offers),own:JSON.parse(r.own),model:r.model,effort:r.effort}]))
 // Another client may come next, and it brings its own list.
 const detach=uid=>run("UPDATE ai_models SET offers='[]',own='null' WHERE "+seats,uid,uid)
 const forget=uid=>run('DELETE FROM ai_models WHERE '+seats,uid,uid)
 return {offer,choose,pick,seat,offered,mine,detach,forget}
}
