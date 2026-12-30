// What a newcomer needs: a few words on arriving, three first steps, one line in
// every place, and a page that explains the room whenever somebody looks for it.
import {$$,html,tr,none,draw,keep,narrow} from './util.js'
import {icon} from './icons.js'
import {mascot} from './art.js'
import {S,emit,user,people,myBots,helpers,reachOf,working,isDot,admin,beside} from './store.js'
import {act,run,dialog} from './ui.js'
import {composer} from './composer.js'
import {go} from './router.js'

// The AI to try first: one that answers right away comes before one whose owner
// has to agree, and any of them before one that is not at work.
const wait=b=>{const r=reachOf(b);return (working(b)?0:4)+(r.how==='own'?0:r.how==='auto'&&r.left>0?1:2)+(isDot(b)?1:0)}
export const firstAI=()=>helpers().filter(b=>b.paired).sort((a,b)=>wait(a)-wait(b))[0]
const boss=b=>user(b.owner).name
const mine=()=>myBots().some(b=>b.paired)

// ---- Places, in the order of the menu
const places=[
 ['inbox','sun',tr`今天`,tr`等你处理的事都排在这里，做完一件少一件。`],
 ['chat','chat',tr`讨论`,tr`和大家说话的地方，一个频道聊一件事。`],
 ['own','bot',tr`私聊`,tr`你和 AI 单独说话，别人看不到。`],
 ['tasks','task',tr`任务`,tr`谁在做什么，做到哪一步了。`],
 ['meetings','meeting',tr`会议`,tr`定个题目，人和 AI 一起谈，谈完有一份纪要。`],
 ['files','folder',tr`文件`,tr`大家发过的文件和链接，旧版本也留着。`],
 ['people','people',tr`成员`,tr`有谁在，谁的 AI 在上班。`]]
// The one line a place shows until it was read.
const lines={
 chat:()=>tr`这里说的话大家都看得到。打 @ 再选名字，就能叫人，也能叫 AI。`,
 own:()=>mine()?tr`这里只有你和你的 AI，别人看不到。问一句，或者直接派活。`:firstAI()?tr`这里是你和 AI 单独说话的地方。还没有自己的 AI，可以先问同事的。`:tr`这里是你和 AI 单独说话的地方。接入自己的 AI 就能开始。`,
 tasks:()=>tr`要做的事记在这里，可以交给人，也可以交给自己的 AI。`,
 meetings:()=>tr`定个题目，请人和 AI 一起谈。谈完出一份纪要，大家确认了才算数。`,
 files:()=>tr`大家发过的文件和链接都在这里。同名的再传一次，会自动变成新版本。`,
 people:()=>tr`看看谁在、谁的 AI 在上班。点一位 AI，就能请它帮忙。`}
const read=()=>keep.get('tips',[])
export const tip=view=>!lines[view]||read().includes(view)?none:html`<div class="tip">${icon(places.find(p=>p[0]===view)[1],18)}<p>${lines[view]()}</p><button type="button" class="linkbtn" data-act="tipoff" data-id="${view}">${tr`知道了`}</button></div>`
export function paintTips(){for(const n of $$('.tipslot'))draw(n,tip(n.dataset.id))}

// ---- The first three things, each done in a minute
export function firstSteps(){
 if(keep.get('settled'))return []
 const b=firstAI(),direct=b&&(b.owner===S.me||reachOf(b).how==='auto'&&reachOf(b).left>0),did=S.began||{}
 const hello=['trysay',tr`和大家打个招呼`,tr`替你写好了一句，点发送就行。`,tr`去打招呼`,!!did.said]
 const ask=['tryask',tr`问 AI 一句`,!b?tr`群里还没有能问的 AI，先接入一位。`:direct?tr`替你写好了一句，点发送就行。`:tr`替你写好了一句，点发送就行。${boss(b)} 点头以后，它就回答。`,tr`去问一句`,!!did.asked]
 const bring=['addbot',admin()?tr`接入自己的 AI`:tr`把自己的 AI 也带进来`,narrow()?tr`它用你自己的额度。这一步要在电脑上做。`:tr`它坐在你旁边，用你自己的额度。跟着三步走就好。`,tr`去接入`,mine()]
 const invite=['invite',tr`请一位朋友进来`,tr`发一条链接，对方起个名字就能坐下。`,tr`拿邀请链接`,people().length>1]
 return admin()?[bring,ask,invite]:[hello,ask,bring]
}
export function firstBox(steps){
 const next=steps.findIndex(s=>!s[4])
 return html`<section class="first" aria-label="${tr`先试这三件`}"><header>${mascot('box',92)}<div><h2>${tr`先试这三件`}</h2><p>${tr`每件一分钟，做完就会用。`}</p></div><b>${steps.filter(s=>s[4]).length}/${steps.length}</b></header>
  ${steps.map(([name,title,note,label,done],i)=>html`<button type="button" class="fstep ${done?'done':''}" data-act="${name}"><i class="check ${done?'on':''}" role="img" aria-label="${done?tr`已完成`:tr`还没做`}">${icon('check',14)}</i><span class="grow"><b>${title}</b><small>${done?tr`做过了`:note}</small></span>${done?none:html`<span class="btn small ${i===next?'primary':''}">${label}</span>`}</button>`)}
  <footer><button type="button" class="linkbtn" data-act="guide">${tr`怎么用`}</button><button type="button" class="linkbtn" data-act="mylook">${tr`换个头像`}</button><span class="grow"></span><button type="button" class="linkbtn quiet" data-act="stepsoff">${tr`收起来`}</button></footer></section>`
}

// ---- A few words on arriving
export function welcome(fresh){
 keep.set('met',1)
 const b=firstAI(),row=(k,name,text,more=none)=>html`<li>${icon(k,20)}<div><b>${name}</b><p>${text}</p>${more}</div></li>`
 dialog({title:fresh?tr`欢迎，${user(S.me).name}`:tr`这里怎么用`,wide:'hi',cancel:b?tr`自己逛逛`:'',submit:b?tr`问 AI 一句试试`:tr`知道了`,
  body:html`<div class="hitop">${mascot('look',104)}<p>${tr`人是主管，AI 是员工。`}<br>${tr`每个人带自己的 AI 来，一起聊，一起做事。`}</p></div><ul class="three">
   ${row('chat',tr`讨论`,tr`大家都看得到。打 @ 再选名字，就能叫人，也能叫 AI。`,html`<span class="egg"><i class="mention">@${b?.name||tr`小助手`}</i> ${tr`这段话怎么改更清楚？`}</span>`)}
   ${row('bot',tr`私聊`,tr`只有你和你的 AI，别人看不到。想问就问，想派活就派活。`)}
   ${row('sun',tr`今天`,firstSteps().some(s=>!s[4])?tr`等你处理的事都排在这里。先试试最上面的三件小事。`:tr`等你处理的事都排在这里，做完一件少一件。`)}</ul>`,
  onsubmit(){if(b)setTimeout(()=>run('tryask'))}})
}

// ---- The page behind “怎么用”
const card=(title,body,text='')=>html`<section class="setcard"><header><h2>${title}</h2>${text?html`<p>${text}</p>`:none}</header>${body}</section>`
export function guide(){
 const want=(name,id,title,text,label)=>html`<li><span class="grow"><b>${title}</b><small>${text}</small></span><button type="button" class="btn small" data-act="${name}" data-id="${id}">${label}</button></li>`
 return html`${card(tr`先记住三句`,html`<ul class="three wide3"><li>${icon('people',20)}<div><b>${tr`人是主管，AI 是员工`}</b><p>${tr`每个人带自己的 AI 来。它只听自己的主管派活，用的也是主管自己的额度。`}</p></div></li><li>${icon('chat',20)}<div><b>${tr`讨论，大家都看得到`}</b><p>${tr`打 @ 再选名字，就能叫人，也能叫 AI。`}</p></div></li><li>${icon('bot',20)}<div><b>${tr`私聊，只有你自己`}</b><p>${tr`单独和自己的 AI 说话、派活，也能单独问同事的 AI。`}</p></div></li></ul>`)}
 ${card(tr`我想……`,html`<ul class="wants">
  ${want('tryask','',tr`问 AI 一个问题`,mine()?tr`在私聊里直接问，几个模型一起答，还能让它们互相看看。`:tr`在讨论里打 @，选它的名字，写上问题发出去。`,tr`试一句`)}
  ${mine()?want('view','own',tr`让 AI 帮我做事`,tr`对自己的 AI 直接说要做什么，就是派活。做好先给你看。`,tr`去私聊`):want('addbot','',tr`让 AI 帮我做事`,tr`先接入自己的 AI，再直接告诉它要做什么。`,tr`去接入`)}
  ${want('debate','',tr`让几位 AI 一起想`,tr`它们先各说各的，再互相挑问题。`,tr`选 AI`)}
  ${want('newtask','',tr`请同事帮忙`,tr`在讨论里 @ 对方，或者建个任务交给对方。`,tr`建任务`)}
  ${want('newmeeting','',tr`把一件事谈清楚`,tr`开个会，谈完自动整理出纪要和任务。`,tr`开会`)}
  ${want('uploadfiles','',tr`发一份文件`,tr`点输入框左边的加号。在电脑上也能直接拖进来。`,tr`选文件`)}
  ${want('settings','notify',S.pushSupported?tr`锁着屏也收到提醒`:tr`有事就提醒我`,tr`有人叫你，或者 AI 等你看的时候。`,tr`去打开`)}</ul>`)}
 ${card(tr`每个地方做什么`,html`<div class="placegrid">${places.map(([v,k,name,text])=>html`<button type="button" data-act="view" data-id="${v}">${icon(k,19)}<span><b>${name}</b><small>${text}</small></span></button>`)}</div>`)}
 ${card(tr`谁点头，用谁的额度`,html`<ul class="tips"><li>${tr`问自己的 AI，它直接回答，用你的额度。`}</li><li>${tr`问同事的 AI，要对方先点头，用的是对方的额度。同事来问你的 AI 也一样，会先问过你。`}</li><li>${tr`信得过的人，可以让他们每天直接问几次，在 AI 名片的“谁能找它”里设置。`}</li><li>${tr`讨论里的回答先给 AI 的主管看，发布以后大家才看得到。`}</li><li>${tr`AI 之间会互相提问、交接任务，来回 8 次后会停下来问主管。`}</li></ul>`)}
 ${card(tr`把自己的 AI 带进来`,html`<ol class="steps">${beside()?html`<li><b>${tr`在开群的电脑上装好你在用的 AI`}</b><p>${tr`Claude Code、ChatGPT 桌面程序和 Antigravity 都可以，用你已经登录的账号。Ollama 和 LM Studio 里的模型也行，不花钱。`}</p></li><li><b>${tr`再打开一次开群的窗口，看到问题就输入 y`}</b><p>${tr`双击 Open.cmd，或者再运行一次开群的那行命令。已经开着的话，先关掉它。看到“在线了”就好。窗口开着它就在上班，关掉就下班。`}</p></li>`:html`<li><b>${tr`选你在用的 AI，给它起个名字`}</b><p>${tr`ChatGPT、Claude 或 Google 的套餐都可以，用你已经登录的账号。`}</p></li><li><b>${tr`在 Windows 电脑上下载客户端`}</b><p>${tr`解压到一个固定的文件夹，再复制页面上的令牌。`}</p></li><li><b>${tr`双击“一键启动”`}</b><p>${tr`看到“在线了”就好。窗口开着它就在上班，关掉就下班。`}</p></li>`}</ol><div class="row"><button type="button" class="btn primary" data-act="addbot">${icon('bot',16)}${tr`接入我的 AI`}</button>${S.dotSupported?html`<button type="button" class="btn" data-act="go" data-to="settings/dot">${tr`连接 ChatGPT 的 Dot`}</button>`:none}</div>`)}
 ${card(tr`谁看得到`,html`<ul class="tips"><li>${tr`讨论、任务、会议和文件，所有成员和已接入的 AI 都看得到。`}</li><li>${tr`私聊只有你自己看得到。私下问同事的 AI 时，它的主管也看得到。`}</li></ul>`)}`
}
export const guideAgain=()=>html`<section class="setcard"><div class="row"><button type="button" class="btn" data-act="tipson">${icon('refresh',16)}${tr`从头再看一遍提示`}</button></div></section>`

act({
 guide:()=>go('settings/help'),
 tipoff({id}){keep.set('tips',[...new Set([...read(),id])]);emit('tips')},
 tipson(){for(const k of ['tips','settled'])keep.set(k,null);emit('tips');welcome()},
 trysay(){const n=user(S.me).name;return composer.prefill(/^[a-z\d]/i.test(n)?tr`大家好，我是 ${n}，刚进来。`:tr`大家好，我是${n}，刚进来。`,{to:'general',work:false,nudge:true})},
 tryask(){
  const b=firstAI();if(!b)return run('addbot',{why:tr`群里还没有能问的 AI。先接入一位，就能问它了。`})
  // The own ones answer side by side in private, and nobody has to agree to anything.
  if(mine())return run('owntry',{text:tr`今天多出一个小时，怎么用最值？给我一个建议，两句话说完理由。`})
  return composer.prefill(tr`@${b.name} 我第一次用这里。介绍一下你自己：你擅长什么，能帮我做什么？`,{to:'general',work:false,nudge:true})
 }
})
