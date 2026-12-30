import './zh.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {agyDesktop,agyProgram,checkWorkspace,matchModel,turnArgs,checkQuota,finished} from '../antigravity.mjs'
test('it fails closed on missing, malformed, low or wrong-family quota',()=>{
 const group={name:'Gemini Models',buckets:[{window:'weekly',remaining_fraction:1},{window:'5h',remaining_fraction:.4}]}
 const snapshot={status:'SUCCESS',command:{data:{groups:[group]}}}
 assert(checkQuota(snapshot,'gemini'))
 assert(!checkQuota(snapshot,'claude'))
 for(const bad of [null,0,.19,2,'1',NaN,undefined]){
   group.buckets[1].remaining_fraction=bad
   assert(!checkQuota(snapshot,'gemini'))
 }
 assert(!checkQuota({},'gemini'))
 // A free account has a weekly limit and nothing else. A week is never optional.
 const [weekly]=group.buckets,only=(...buckets)=>{group.buckets=buckets;return checkQuota(snapshot,'gemini')}
 assert(only(weekly));assert(!only({...weekly,remaining_fraction:.1}));assert(!only({window:'5h',remaining_fraction:1}));assert(!only())
 assert(!only(weekly,weekly));assert(!only(weekly,{window:'5h',remaining_fraction:1},{window:'5h',remaining_fraction:1}));group.buckets={weekly:1};assert(!checkQuota(snapshot,'gemini'))
})
test('the program is found where its installer puts it, and rules in the way are named',{skip:process.platform!=='win32'},t=>{
 const home=mkdtempSync(join(tmpdir(),'synthetic-agy-'));t.after(()=>rmSync(home,{recursive:true,force:true}))
 const put=(...p)=>{const f=join(home,...p);mkdirSync(join(f,'..'),{recursive:true});writeFileSync(f,'');return f}
 const env={LOCALAPPDATA:join(home,'local'),PATH:join(home,'empty')}
 assert.equal(agyProgram(env),undefined);assert(!agyDesktop(env));assert(!agyDesktop({}))
 // The desktop app is a sign of it and no more.
 for(const name of ['Antigravity','Antigravity IDE']){const f=put('local','Programs',name,name+'.exe');assert(agyDesktop(env),name);assert.equal(agyProgram(env),undefined);rmSync(f);assert(!agyDesktop(env),'an empty folder is left of it')}
 const usual=put('local','agy','bin','agy.exe');assert.equal(agyProgram(env),usual);assert.equal(agyProgram({LOCALAPPDATA:env.LOCALAPPDATA}),usual)
 // What Windows already finds comes first, then nobody has to change anything.
 const path=put('tools','agy.exe');assert.equal(agyProgram({...env,PATH:join(home,'tools')+';relative'}),path)
 // The one its owner named comes before all others.
 const own=put('elsewhere','agy.exe');assert.equal(agyProgram({...env,AI_OFFICE_AGY:own}),own);assert.equal(agyProgram({...env,AI_OFFICE_AGY:join(home,'agy.cmd')}),usual)
 const room=join(home,'room');mkdirSync(room);checkWorkspace(room,home)
 for(const p of [['.gemini','GEMINI.md'],['.gemini','config','plugins','x','rules','a.md'],['.agents','skills','b.md']]){
  const f=put(...p);assert.throws(()=>checkWorkspace(room,home),e=>typeof e.at==='string'&&f.startsWith(e.at));rmSync(join(home,p[0]),{recursive:true})
 }
 checkWorkspace(room,home)
})
test('no credits, no automatic tools, no resume and no key-based fallback',()=>{
 const model='claude-opus-5-5-medium'
 assert(matchModel('claude',model))
 for(const m of [model,'gemini-4-m --new','gemini-api\n','--model'])assert(!matchModel('gemini',m))
 const args=turnArgs(model)
 assert.deepEqual(JSON.parse(args[args.indexOf('--settings')+1]),
  {useG1Credits:false,toolPermission:'strict',allowNonWorkspaceAccess:false,modelProvider:''})
 assert(!args.some(a=>/key|resume|continue|skip-permission|conversation/.test(a)))
 assert(args.includes('--disable-slash-commands'))
})
test('no model invented from the requested model, partial or tool responses not published',()=>{
 const end=(more={})=>JSON.stringify({event:'result',result:{response:'ok',status:'SUCCESS',...more}})
 assert.deepEqual(finished(end(),'claude'),{text:'ok',model:''})
 assert.equal(finished(end({model:'gemini-4-neon'}),'gemini').model,'gemini-4-neon')
 for(const t of [end({model:'gemini-4-neon'}),end({num_turns:2}),end({status:'FAILED'}),end({response:''}),
  end()+'\n'+end(),JSON.stringify({step_update:{step_type:'tool_call'}})+'\n'+end()]){
    assert.throws(()=>finished(t,'claude'))
 }
})
