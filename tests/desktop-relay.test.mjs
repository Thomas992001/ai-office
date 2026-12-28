import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {runClientDrafts} from '../agent-worker.mjs'
import {finalReply,reportedModel,ownsJob} from '../codex-desktop.mjs'

const turnId='turn-1',threadId='thread-1'
const item=(type,detail={})=>({method:'item/completed',params:{threadId,turnId,item:{type,...detail}}})
const final=(detail={})=>item('agentMessage',{phase:'final_answer',text:'for review',...detail})
const done=(status='completed')=>({method:'turn/completed',params:{threadId,turn:{id:turnId,status}}})
test('Only one displayable final from this exact successful turn is usable',()=>{
  const read=(...events)=>finalReply(events,threadId,turnId)
  const foreign=final()
  foreign.params.threadId='unrelated'
  assert.equal(read(foreign,item('reasoning'),item('agentMessage',{phase:'commentary',text:'no'}),final(),done()),'for review')
  for(const events of [[foreign,done()],[final(),done('failed')],[final(),done('interrupted')],
    [final(),final(),done()],[final()],[item('commandExecution'),final(),done()],
    [final({phase:'commentary'}),done()],[final({moderation:{display:{mode:'hide'}}}),done()],
    [final({moderation:{display:{mode:'block'}}}),done()],[final({moderation:{moderated:true}}),done()]]){
    assert.throws(()=>read(...events))
  }
})
test('No guessed model or wrong session model enters the room',()=>{
  const usage={threadUsage:{threadId,groups:[{model:'m1'}]}}
  const route={method:'model/rerouted',params:{turnId,threadId,toModel:'m2'}}
  assert.equal(reportedModel(usage,[],threadId,turnId),'m1')
  assert.equal(reportedModel(null,[route],threadId,turnId),'m2')
  assert.equal(reportedModel(usage,[], 'other',turnId),'')
  assert.equal(reportedModel(null,[route],threadId,'other'),'')
  assert.equal(reportedModel(usage,[route],threadId,turnId),'')
  assert.equal(reportedModel(null,[],threadId,turnId),'')
})
const seat={me:'codex',provider:'codex',token:'DO-NOT-LEAK'}
const make=(id,extra={})=>({id,mode:'chat',version:1,author:'Member',text:'question',channel:'general',
  people:[{id:'other',name:'not-shared'}],details:'secret',...extra})
function bridge(jobs,reply,change=()=>{}){
  const posts=[]
  const state={me:seat.me,users:[
    {id:seat.me,active:1,kind:'bot',owner:'u1',provider:seat.provider},
    {id:'u1',kind:'human',active:1}],
    jobs:jobs.map(j=>({id:j.id,version:j.version,mode:j.mode,status:'queued',bot:seat.me,author:j.id===1?'guest':'u1',reviewer:'u1'}))}
  const call=async(path,b)=>{
    if(path==='state')return state
    assert.equal(path,'worker')
    if(!b)return {jobs}
    posts.push(b)
    change(b)
    return {ok:true}
  }
  return {posts,run:()=>runClientDrafts({seat,select:ownsJob,call,reply,once:true,maxJobs:1})}
}
test('Only owner question and one explicit quote reach local Codex, only the draft can return',async()=>{
  let received
  const {posts,run}=bridge([make(1,{text:'visitor'}),make(2,{context:[
    {author:'First',text:'skip'},{author:'Lee',text:'quote'}]})],async x=>{
    received=JSON.parse(x.input)
    return {model:'',text:'test draft'}
  })
  assert.equal((await run()).submitted,1)
  assert.deepEqual(received,{channel:'general',question:{author:'Member',text:'question'},context:[{author:'Lee',text:'quote'}]})
  assert.deepEqual(posts.map(x=>x.action),['heartbeat','start','draft','heartbeat'])
  assert.deepEqual(posts[2],{action:'draft',id:2,version:1,model:'',text:'test draft'})
})
test('Rejected content and stale versions cannot become drafts or trigger an automatic retry',async()=>{
  const conflict=b=>{if(b.action==='start')throw Object.assign(Error(),{status:409})}
  let called=0
  const answer=async()=>{called++;return {text:seat.token}}
  for(const [job,change] of [[make(1)],[make(2),conflict],[make(3,{mode:'plan'})],
    [make(2,{text:'x'.repeat(9000)})],[make(2,{text:seat.token})]]){
    const {run,posts}=bridge([job],answer,change)
    await run()
    assert.ok(posts.every(b=>b.action!=='draft'))
  }
  assert.equal(called,0)
  const {run,posts}=bridge([make(2)],answer)
  assert.equal((await run()).failed,1)
  assert.equal(called,1)
  assert.equal(posts.at(-1).action,'fail')
})
