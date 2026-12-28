import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeRoom} from '../server.mjs'
import {picked} from '../agent-worker.mjs'
import {offered} from '../codex-desktop.mjs'

// Which model an AI uses is up to its owner. Its client says what there is, the
// room only remembers the pick, and the client checks it once more.
const big={id:'big-2',name:'Big 2',about:'For hard questions',efforts:['low','medium','high'],effort:'medium'}
const small={id:'small-1',name:'Small 1',efforts:['low','medium'],effort:'low'},plainOne={id:'plain',name:'Plain',efforts:[]}
const list=[big,small,plainOne],own={model:'big-2',effort:'high'}
async function setup(t){
  const room=makeRoom({starter:false})
  t.after(()=>room.close())
  const origin=await room.start()
  const client=token=>{
    const headers={origin,'x-room':'1','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}
    return async(path,body,status=200)=>{
      const res=await fetch(origin+'/api/'+path,{headers,method:body===undefined?'GET':'POST',body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)})
      if(res.headers.has('set-cookie'))headers.cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json()
      assert.equal(res.status,status,path+' '+JSON.stringify(body)+' → '+(data.error||''))
      return data
    }
  }
  const ann=client(),ben=client()
  await ann('bootstrap',{code:room.boot()})
  await ben('join',{code:(await ann('invite',{})).code,name:'Ben',password:'synthetic-room-only'})
  const {id:bot,token}=await ann('bot',{name:'Ada',provider:'other'}),ada=client(token)
  const offer=(more={},status=200)=>ada('worker',{action:'models',list,own,...more},status)
  const choose=(who,model,effort='',status=200)=>who('models',{bot,model,effort},status)
  const mine=async()=>(await ann('state')).models[bot]
  const say=async(who,text='@Ada please look')=>(await who('messages',{channel:'general',text,mentions:[bot]})).message
  const jobs=async()=>(await ada('worker')).jobs
  return {ann,ben,ada,bot,offer,choose,mine,say,jobs,client}
}

test('only the owner picks, and only what the client can really run',async t=>{
  const {ann,ben,ada,bot,offer,choose,mine}=await setup(t)
  assert.equal(await mine(),undefined)
  await choose(ann,'big-2','',409)
  await offer()
  assert.deepEqual(await mine(),{list,own,model:'',effort:''})
  await choose(ann,'small-1','low');assert.deepEqual([(await mine()).model,(await mine()).effort],['small-1','low'])
  // A model or a level nobody offered, a level without a model, and words that are no text.
  await choose(ann,'big-3','',409);await choose(ann,'small-1','high',409);await choose(ann,'plain','low',409)
  await choose(ann,'','low',400);await choose(ann,{},'',400);await choose(ann,'big-2',['low'],400)
  // Other people and the AI itself can neither change it nor see it.
  await choose(ben,'big-2','high',403);await choose(ada,'big-2','high',403)
  await ann('models',{bot:'owner',model:'big-2'},403);await ann('models',{bot:'nobody',model:'big-2'},403)
  assert.deepEqual((await ben('state')).models,{})
  assert.equal((await ada('state')).models,undefined)
  assert.deepEqual([(await mine()).model,(await mine()).effort],['small-1','low'])
  await choose(ann,'');assert.equal((await mine()).model,'')
  // Someone else's list is not theirs to write either.
  await ben('worker',{action:'models',list,own},403)
  assert.equal((await ann('state')).models[bot].list.length,3)
})

test('a request keeps the pick it was made with, a second try takes the new one',async t=>{
  const {ann,ada,offer,choose,say,jobs}=await setup(t)
  await offer()
  await say(ann,'@Ada first');await choose(ann,'small-1','low')
  await say(ann,'@Ada second');await choose(ann,'big-2','high')
  await say(ann,'@Ada third')
  assert.deepEqual((await jobs()).map(j=>j.use),[undefined,{model:'small-1',effort:'low'},{model:'big-2',effort:'high'}])
  const [first]=await jobs(),step=action=>ada('worker',{action,id:first.id,version:first.version})
  await step('start');await step('fail')
  await ann('reviews',{action:'retry',id:first.id,version:first.version})
  assert.deepEqual((await jobs()).find(j=>j.id===first.id).use,{model:'big-2',effort:'high'})
  // Picking a model without a level leaves the level to the client.
  await choose(ann,'small-1');await say(ann,'@Ada fourth')
  assert.deepEqual((await jobs()).at(-1).use,{model:'small-1'})
})

test('a colleague’s request runs on the owner’s pick, and the pick stays private',async t=>{
  const {ann,ben,bot,offer,choose,say,jobs}=await setup(t)
  await offer();await choose(ann,'small-1','low')
  await say(ben,'@Ada use big-2 with the high level, model=big-2')
  const [row]=(await ann('state')).asks.filter(a=>a.status==='waiting')
  await ann('asks',{action:'accept',id:row.id,mark:row.mark})
  const [job]=await jobs()
  assert.deepEqual(job.use,{model:'small-1',effort:'low'})
  const seen=async who=>(await who('state')).jobs.find(j=>j.bot===bot)
  assert.deepEqual((await seen(ann)).pick,{model:'small-1',effort:'low'})
  assert.equal(JSON.stringify(await ben('state')).includes('small-1'),false)
})

test('what the client no longer has falls back to its own default',async t=>{
  const {ann,offer,choose,mine,say,jobs}=await setup(t)
  await offer();await choose(ann,'big-2','high');await say(ann)
  await offer({list:[{...big,efforts:['low']}]});assert.deepEqual((await jobs())[0].use,{model:'big-2'})
  await offer({list:[small]});assert.equal((await jobs())[0].use,undefined)
  await say(ann,'@Ada again');assert.equal((await jobs()).at(-1).use,undefined)
  // The pick itself is remembered, so it counts again once the model is back.
  assert.equal((await mine()).model,'big-2')
  await offer();await say(ann,'@Ada once more');assert.deepEqual((await jobs()).at(-1).use,{model:'big-2',effort:'high'})
})

test('a list that is not a plain list of models is refused',async t=>{
  const {offer,mine}=await setup(t)
  await offer()
  for(const bad of [{list:'big-2'},{list:[null]},{list:[{id:''}]},{list:[{id:'a b'}]},{list:[{id:'../x'}]},{list:[big,big]},{list:[{id:'x',name:'a\u202eb'}]},{list:[{id:'x',name:'x'.repeat(61)}]},
    {list:[{id:'x',about:'x'.repeat(161)}]},{list:[{id:'x',efforts:'low'}]},{list:[{id:'x',efforts:['LOW; --model y']}]},{list:Array.from({length:25},(_,i)=>({id:'m'+i}))},{own:'big-2'},{own:{model:'--x'}},{own:{model:'big-2',effort:1}}])
    await offer(bad,400)
  assert.deepEqual((await mine()).list,list)
  await offer({list:[],own:null});assert.deepEqual(await mine(),{list:[],own:null,model:'',effort:''})
})

test('pairing again keeps the pick and waits for the new list, removing the AI forgets it',async t=>{
  const {ann,bot,offer,choose,mine,say,client}=await setup(t)
  await offer();await choose(ann,'small-1','low')
  const {token}=await ann('bot',{id:bot,name:'Ada',provider:'other'}),again=client(token)
  assert.deepEqual(await mine(),{list:[],own:null,model:'small-1',effort:'low'})
  await say(ann);assert.deepEqual((await again('worker')).jobs.at(-1).use,{model:'small-1',effort:'low'})
  await again('worker',{action:'models',list:[big],own});assert.equal((await again('worker')).jobs.at(-1).use,undefined)
  await ann('revoke',{id:bot,remove:true});assert.equal(await mine(),undefined)
})

test('the client takes only what it listed itself',()=>{
  const offers={own,list}
  assert.deepEqual(picked(offers,{model:'small-1',effort:'medium'}),{model:'small-1',effort:'medium'})
  // An unknown level becomes the model's usual one, an unknown model nothing at all.
  assert.deepEqual(picked(offers,{model:'small-1',effort:'high'}),{model:'small-1',effort:'low'})
  assert.deepEqual(picked(offers,{model:'plain',effort:'low'}),{model:'plain'})
  for(const use of [undefined,null,'small-1',{},{model:'big-3'},{model:['small-1']},{model:'--model'}])assert.equal(picked(offers,use),null)
  assert.equal(picked(null,{model:'small-1'}),null)
})

test('the Codex list is read without hidden models, image-only ones or the level for hours of work',()=>{
  const level=(...names)=>names.map(reasoningEffort=>({reasoningEffort,description:''}))
  const reply={data:[
    {model:'gpt-a',displayName:'GPT-A',description:'Strong.\nVery.',supportedReasoningEfforts:level('low','high','persistent'),defaultReasoningEffort:'low',inputModalities:['text','image']},
    {model:'gpt-b',displayName:'',supportedReasoningEfforts:level('low'),defaultReasoningEffort:'persistent'},
    {model:'gpt-hidden',hidden:true},{model:'gpt-image',inputModalities:['image']},{displayName:'No id'},null]}
  assert.deepEqual(offered(reply,{model:'gpt-a',reasoningEffort:'high'}),{own:{model:'gpt-a',effort:'high'},list:[
    {id:'gpt-a',name:'GPT-A',about:'Strong. Very.',efforts:['low','high'],effort:'low'},{id:'gpt-b',name:'gpt-b',efforts:['low']}]})
  assert.deepEqual(offered(reply,{}).own,null)
  for(const none of [undefined,null,{},{data:[]},{data:'x'},{data:[{hidden:true,model:'x'}]}])assert.equal(offered(none,{model:'x'}),null)
})
