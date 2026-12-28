import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {claudeEnv,claudeOffers,claudePlan,claudeResult,keepClaude} from '../claude-code.mjs'

const session={loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'max'}
const report=(family='sonnet')=>({type:'result',subtype:'success',is_error:false,num_turns:1,stop_reason:'end_turn',
  modelUsage:{['claude-'+family+'-test']:{}},result:'在群里讨论。'})
// One question of its owner, and what the program was started with for it.
async function ask({use,answer=[{type:'system',subtype:'init',tools:[]},report()]}={}){
  const seat={provider:'claude',me:'c',origin:'https://example.invalid',token:'never-forward-this-string-to-the-child'}
  const queued={id:7,version:1,bot:'c',author:'a',reviewer:'a',status:'queued',mode:'chat'},posts=[],runs=[],shown=[]
  const state={me:'c',tasks:[],users:[{id:'a',kind:'human',active:1},{id:'c',kind:'bot',provider:'claude',active:1,owner:'a'}],jobs:[queued]}
  const call=async(path,b)=>{
    if(path==='state')return structuredClone(state)
    if(!b)return {own:true,jobs:queued.status==='queued'?[{id:7,version:1,mode:'chat',author:'Alice',text:'现在可以讨论吗',channel:'general',context:[],...(use?{use}:{})}]:[]}
    posts.push(b);if(b.action==='start')queued.status='working'
    return {}
  }
  const invoke=async(args,input)=>{if(!input)return session;runs.push({args,input});if(answer instanceof Error)throw answer;return answer}
  const result=await keepClaude({seat,call,show:s=>shown.push(s),maxJobs:1,minutes:5,invoke})
  const after=flag=>runs[0].args.includes(flag)?runs[0].args[runs[0].args.indexOf(flag)+1]:null
  return {seat,result,posts,runs,shown,after}
}
test('only a personal plan counts, and no inherited billing or workspace secret goes along',()=>{
  for(const subscriptionType of ['pro','max','ultra'])assert(claudePlan({...session,subscriptionType}))
  for(const k of Object.keys(session))assert(!claudePlan({...session,[k]:null}))
  const env=claudeEnv('test',{Path:'ok',ANTHROPIC_API_KEY:'no',ANTHROPIC_BASE_URL:'no',CLAUDE_CODE_USE_VERTEX:'no',OPENAI_API_KEY:'no',CODEX_HOME:'no'})
  assert.equal(env.Path,'ok')
  assert(!Object.values(env).includes('no'))
  assert.equal(env.CLAUDE_CODE_DISABLE_FAST_MODE,'1')
})
test('one question yields one draft with the reported model, no tools and no token',async()=>{
  const {seat,result,posts,runs,after}=await ask()
  assert.deepEqual([result.submitted,runs.length],[1,1])
  assert(runs[0].args.includes('--safe-mode')&&runs[0].args.includes('--no-session-persistence'))
  assert.equal(after('--tools'),'')
  assert(!JSON.stringify(runs).includes(seat.token))
  assert.equal(JSON.parse(runs[0].input).question.text,'现在可以讨论吗')
  assert.deepEqual(posts.map(b=>b.action),['heartbeat','models','start','draft','heartbeat','leave'])
  assert.equal(posts[3].model,'claude-sonnet-test')
})
test('the picked model and level reach the program, anything else falls back to the default',async()=>{
  const run=async use=>{
    const family=claudeOffers.list.some(m=>m.id===use?.model)?use.model:'sonnet'
    const {result,shown,after}=await ask({use,answer:[report(family)]})
    assert.equal(result.submitted,1);assert(shown.some(s=>s.includes('本条用 '+claudeOffers.list.find(m=>m.id===family).name)))
    return [after('--model'),after('--effort')]
  }
  assert.deepEqual(await run(),['sonnet',null])
  for(const {id,efforts} of claudeOffers.list){
    assert.deepEqual(await run({model:id}),[id,null])
    for(const effort of efforts)assert.deepEqual(await run({model:id,effort}),[id,effort])
  }
  // Fable may be charged on top of the plan without a question, so it is never run.
  for(const model of ['fable','claude-fable-5-2','best','default','--dangerous','opus --x'])assert.deepEqual(await run({model,effort:'max'}),['sonnet',null])
  assert.deepEqual(await run({model:'opus',effort:'ultra'}),['opus',null])
  assert(!JSON.stringify(claudeOffers).toLowerCase().includes('fable'))
})
test('an answer from another model than the picked one is not handed in',async()=>{
  const {result,runs,posts}=await ask({use:{model:'haiku'}})
  assert.deepEqual([result.submitted,runs.length],[0,1]);assert(!posts.some(b=>b.action==='draft'))
})
test('a failure is never tried again or sent to another program',async()=>{
  const {result,runs}=await ask({answer:Error('quota')})
  assert.deepEqual([runs.length,result.failed,result.submitted],[1,1,0])
  for(const x of [{is_error:true},{stop_reason:'max_tokens'},{modelUsage:{}},{num_turns:2}])
    assert.throws(()=>claudeResult({...report(),...x}))
})
