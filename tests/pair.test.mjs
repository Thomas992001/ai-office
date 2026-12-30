import './zh.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readCode,seatName,starts,welcome,readyAgy,readyClaude,readyCodex} from '../pair.mjs'

// The guided first start. The person, the clipboard, the room and the programs
// are made up, nothing here is installed, opened or paired.
const token='seat_'+'a'.repeat(43),second='seat_'+'b'.repeat(43),home='https://team.example.org'
const refused=Object.assign(Error('no'),{status:401})
function person({clips=[''],yes=()=>true,seats={},...more}={}){
  const got={shown:[],asked:[],opened:[],kept:[],agreed:[],looked:[],wiped:0}
  const next=()=>clips.length>1?clips.shift():clips[0]
  got.opts={show:t=>got.shown.push(t),confirm:async q=>{got.agreed.push(q);return yes(q)},
    ask:async(q,hidden=false)=>{got.asked.push([q,hidden]);if(got.asked.length>20)throw Error('asked forever');return ''},
    look:async(origin,t)=>{got.looked.push([origin,t]);const s=seats[t];if(!s||s instanceof Error)throw s||refused;return {origin,token:t,me:'b1',provider:'gemini',name:'Neon',owner:'Ann',...s}},
    keep:async bot=>{got.kept.push(bot);return 'neon'},use:{clip:async()=>next(),wipe:async()=>{got.wiped++},open:u=>got.opened.push(u)},...more}
  got.go=()=>welcome(got.opts)
  return got
}

test('a token and an address are found in whatever was copied',()=>{
  assert.equal(readCode('  '+token+'\r\n').token,token);assert.equal(readCode('x '+token+'b').token,'','one letter too many is none');assert.equal(readCode('a'+token).token,'')
  assert.deepEqual(readCode('node client.mjs setup b1 '+home),{token:'',origin:home,command:true})
  assert.equal(readCode('https://Team.example.org/#chat/general').origin,home);assert.equal(readCode('http://127.0.0.1:47800/x').origin,'http://127.0.0.1:47800')
  // What is shown to the person is also what is used.
  assert.equal(readCode('https://team.example.org@evil.example/').origin,home)
  for(const none of [undefined,null,'','hello','file:///c:/x','https://'])assert.deepEqual(readCode(none),{token:'',origin:'',command:false})
  assert(['codex','claude','gemini','local'].every(starts));for(const p of ['other','dot','constructor',undefined])assert(!starts(p))
})

test('the same seat of another room is kept under a name of its own',()=>{
  const all=[{alias:'claude',seat:{origin:home,me:'claude'}},{alias:'mine',seat:{origin:home,me:'b1'}}],there=a=>['claude','mine','broken'].includes(a)
  // The same AI again takes its own place, whatever its owner called it.
  assert.equal(seatName({origin:home,me:'claude'},all,there),'claude');assert.equal(seatName({origin:home,me:'b1'},all,there),'mine')
  assert.equal(seatName({origin:home,me:'gemini'},all,there),'gemini')
  const other=seatName({origin:'http://127.0.0.1:47800',me:'claude'},all,there);assert.match(other,/^ai-[0-9a-f]{8}$/)
  // Not over a file that cannot be read right now either, nor with an odd id.
  assert.match(seatName({origin:home,me:'broken'},all,there),/^ai-/);assert.match(seatName({origin:home,me:'../x'},[],()=>false),/^ai-/)
})

test('with the token still in the clipboard there is one question and no other step',async()=>{
  const p=person({clips:[token],room:home,seats:{[token]:{}}})
  assert.equal(await p.go(),'neon');assert.deepEqual([p.asked,p.opened,p.looked,p.wiped],[[],[],[[home,token]],1])
  assert.equal(p.agreed.length,1);assert.match(p.agreed[0],/“Neon”是 Ann 的 AI.*Antigravity 的额度.*你自己的吗/);assert(!JSON.stringify(p.shown).includes(token))
  // A model on this computer has no quota to speak of.
  const free=person({clips:[token],room:home,seats:{[token]:{provider:'local'}}});assert.equal(await free.go(),'neon');assert.match(free.agreed[0],/会用这台电脑上的模型来回答/)
})

test('the first time it leads through the page, and says what is wrong with what was copied',async()=>{
  const p=person({clips:['a picture','some words',home+'/#people','nothing','node client.mjs setup b1 '+home,token,second,second],
    seats:{[token]:{provider:'other',name:'Wrong'},[second]:{}}})
  assert.equal(await p.go(),'neon')
  assert.deepEqual(p.opened,[home]);assert.deepEqual(p.asked.map(a=>a[1]),[false,false,false,true,true,true,true],'only what may be a token is typed unseen')
  const said=p.shown.join('\n');for(const line of [/没有读到网址/,/接入我的 AI/,/用 Antigravity 选 Gemini，用 Ollama 或 LM Studio 选“本地模型”/,/没有读到令牌/,/这是配对命令/,/“Wrong”在网页上选的是“其他 MCP 客户端”/,/接好了“Neon”/])assert.match(said,line)
  assert.deepEqual(p.kept.map(b=>b.token),[second]);assert.equal(p.wiped,1)
  // Some other link in the clipboard is asked about before it is opened, and gets no token.
  const stray=person({clips:['words','https://other.example/x',home,token],seats:{[token]:{}},yes:q=>!q.includes('other.example')})
  assert.equal(await stray.go(),'neon');assert.match(stray.agreed[0],/https:\/\/other\.example，对吗/);assert.deepEqual([stray.opened,stray.looked],[[home],[[home,token]]])
  const old=person({clips:[token,token,second],room:home,seats:{[token]:refused,[second]:{}}});assert.equal(await old.go(),'neon');assert.match(old.shown[0],/已经失效/)
  const away=person({clips:[token,token,token],room:home,seats:{[token]:Error('无法连接工作群。')}});away.opts.look=(n=>async(o,t)=>{if(n++)return {token:t,provider:'codex',name:'N',owner:'A'};throw Error('无法连接工作群。')})(0)
  assert.equal(await away.go(),'neon');assert.match(away.shown[0],/无法连接/,'the same token is tried again')
})

test('what is paired already goes online, whatever is in the clipboard',async()=>{
  for(const [clip,more] of [['words',{}],[token,{known:t=>t===token}]]){
    const p=person({clips:[clip],room:home,ready:true,...more});assert.equal(await p.go(),null);assert.deepEqual([p.shown,p.asked,p.agreed,p.looked,p.wiped],[[],[],[],[],0])
  }
  const dead=person({clips:[token],room:home,ready:true});assert.equal(await dead.go(),null);assert.deepEqual([dead.asked,dead.kept],[[],[]]);assert.match(dead.shown[0],/已经失效/)
  const one=person({clips:[token],room:home,ready:true,seats:{[token]:{}}});assert.equal(await one.go(),'neon');assert.equal(one.agreed.length,1)
})

test('neither another room nor somebody else\'s AI is taken without a yes',async()=>{
  const evil='https://evil.example',p=person({clips:[evil+' '+token],room:home,ready:true,yes:q=>!q.includes(evil),seats:{[token]:{}}})
  assert.equal(await p.go(),null);assert.deepEqual([p.looked,p.kept],[[],[]],'the token goes nowhere before the address was confirmed')
  const theirs=person({clips:[token],room:home,ready:true,yes:()=>false,seats:{[token]:{owner:'Ben'}}});assert.equal(await theirs.go(),null)
  assert.match(theirs.agreed[0],/Ben 的 AI/);assert.match(theirs.shown[0],/只接你自己的 AI/);assert.deepEqual([theirs.kept,theirs.wiped],[[],0])
})

// ---- The programs
function machine({there=false,signed=false,yes=true}={}){
  const done=[],at=env=>env?' in '+env.CLAUDE_CONFIG_DIR:'';let has=there
  const use={agy:()=>has?'agy.exe':undefined,claude:async()=>has?{bin:'claude.exe',profile:'home'}:undefined,claudeThere:()=>has,codex:async()=>has,open:u=>done.push('open '+u),
    install:async u=>{done.push('install '+u);has=machine.works!==false},quiet:async(exe,a,env)=>{done.push('? '+exe+' '+a.join(' ')+at(env));return {ok:signed}},visible:async(exe,a,env)=>{done.push(exe+' '+a.join(' ')+at(env));return true}}
  const shown=[],o={name:'“Neon”',seat:{me:'b1'},show:t=>shown.push(t),confirm:async q=>{done.push('ask');return yes},ask:async()=>{done.push('wait');return ''},use}
  return {o,done,shown}
}
test('a program is installed from its maker after a yes, and signed in once',async()=>{
  for(const [ready,exe,status,login,from] of [[readyAgy,'agy.exe','login --status','login','https://antigravity.google/cli/install.ps1'],[readyClaude,'claude.exe','auth status in home','auth login in home','https://claude.ai/install.ps1']]){
    let m=machine();await ready({...m.o,full:true});assert.deepEqual(m.done,['ask','install '+from,'? '+exe+' '+status,exe+' '+login])
    m=machine({yes:false});await ready({...m.o,full:true});assert.deepEqual(m.done,['ask'],'nothing without a yes')
    m=machine({there:true});await ready({...m.o,full:false});assert.deepEqual(m.done,[],'an ordinary start checks nothing')
    m=machine({there:true,signed:true});await ready({...m.o,full:true});assert.deepEqual(m.done,['? '+exe+' '+status])
    machine.works=false;m=machine();await ready({...m.o,full:true});machine.works=true;assert.deepEqual(m.done,['ask','install '+from]);assert.match(m.shown[0],/没有装成.*https:/)
  }
  let m=machine();await readyCodex({...m.o,full:true});assert.deepEqual(m.done,['open ms-windows-store://pdp/?ProductId=9PLM9XGG6VKS','wait'])
  m=machine({there:true});await readyCodex({...m.o,full:true});assert.deepEqual(m.done,[]);m=machine();await readyCodex(m.o);assert.deepEqual(m.done,[])
})
