// Personal settings, account security, reminders and the owner's room tools.
import {$,html,tr,none,put,draw,make,keep,full,mid,when,ago,bytes,copy,mac,touch,narrow} from './util.js'
import {lang,languages} from './lang.js'
import {icon} from './icons.js'
import {S,api,user,people,bots,myBots,working,isDot,admin,refresh,on,connect,mustSign} from './store.js'
import {act,toast,good,dialog,ask,field,secretField,area,toggle,apart,fault,flag} from './ui.js'
import {avatar,badge,lookOf,seat as kindOf} from './parts.js'
import {friend,animals,animalName,tones,things,lookCode,seat} from './art.js'
import {copyRow,qrBox} from './pages.js'
import {emojiPop} from './chat.js'
import {go,route} from './router.js'
import {ios,fromHome,canPush,needsHome,pushing,pushOn,pushOff,pushSet,pushTest,pushRest} from './push.js'
import {guide,guideAgain} from './guide.js'

let el,acc=null,log=null,dot=null,call=null,callOf='',quiet=false,turning=false
const tabs=()=>[['profile','person',tr`个人资料`],['security','shield',tr`账号安全`],['notify','bell',tr`通知`],['look','sun',tr`外观与输入`],...(S.dotSupported?[['dot','bot','ChatGPT Dot']]:[]),...(admin()?[['room','sliders',tr`群管理`]]:[]),['help','compass',tr`怎么用`]]
export function mountSettings(main){
 put(main,html`<section class="page settings"><header class="topbar"><button type="button" class="iconbtn backbtn" data-act="${route.id?'settingsback':'home'}" aria-label="${tr`返回`}">${icon('left',22)}</button><h1>${tr`设置`}</h1></header><div class="setgrid"><nav id="stabs" aria-label="${tr`设置分类`}"></nav><div class="pagebody narrow" id="sbody"></div></div></section>`)
 el=$('#sbody');acc=log=dot=call=null;callOf='';quiet=false
}
const card=(title,text,body)=>html`<section class="setcard"><header><h2>${title}</h2>${text?html`<p>${text}</p>`:none}</header>${body}</section>`
const load=async(name,path,set)=>{try{set(await api(path));paintSettings()}catch(e){fault(e)}}

// Three small choices, seen at once on the desk everybody passes by.
function lookCard(u){
 const v=lookOf(u),swap=(i,n)=>lookCode(v.map((x,j)=>j===i?n:x)),b=(i,n,name,body,cls='')=>html`<button type="button" class="${cls} ${v[i]===n?'on':''}" data-act="mylook" data-id="${swap(i,n)}" aria-pressed="${String(v[i]===n)}" title="${name}" aria-label="${name}">${body}</button>`
 return card(tr`你的小动物`,u.avatar?tr`你传了头像，聊天里用头像，工位上还是小动物。`:tr`没有头像时，大家看到的就是它。`,html`<div class="mydesk">${seat(v,{here:true,n:Math.max(0,S.users.indexOf(u)),ais:myBots().slice(0,2).map(x=>({kind:kindOf(x.provider),off:!working(x)}))})}</div>
  <div class="zoo">${animals.map((k,i)=>b(0,i,animalName(k),html`<span class="av s48 t${v[1]}" aria-hidden="true">${friend(k)}</span>`))}</div>
  <div class="lookrow"><span>${tr`颜色`}</span><div class="swatches">${tones.map(([n],i)=>b(1,i,n,none,'t'+i))}</div></div>
  <div class="lookrow"><span>${tr`桌上放`}</span><div class="row">${things.map((n,i)=>b(2,i,n,n,'chipbtn'))}</div></div>`)
}
function profile(){
 const u=user(S.me),mood=u.status||u.emoji
 return html`${card(tr`个人资料`,tr`群里的所有成员都能看到。`,html`<div class="facerow">${avatar(u,96)}<div><b>${u.name}</b><small>${admin()?tr`群主`:tr`成员`}</small><div class="row"><button type="button" class="btn small" data-act="myface">${icon('image',15)}${tr`更换头像`}</button>${u.avatar?html`<button type="button" class="btn small ghost" data-act="noface">${tr`移除`}</button>`:none}<button type="button" class="btn small" data-act="rename">${tr`改名`}</button></div></div></div>
  <form class="inline" id="titleform">${field({label:tr`职务或分工`,name:'title',value:u.title||'',max:40,required:false,placeholder:tr`例如 产品与运营`})}<button type="submit" class="btn">${tr`保存`}</button></form>`)}
 ${lookCard(u)}
 ${card(tr`当前状态`,tr`告诉大家你在忙什么。到时间会自动清除。`,html`<form class="mood" id="moodform"><button type="button" class="iconbtn big" data-act="moodpick" aria-label="${tr`选择表情`}">${u.emoji||icon('smile',22)}</button><input name="status" maxlength="60" value="${u.status||''}" placeholder="${tr`例如 在外面开会，晚点回复`}" aria-label="${tr`状态文字`}" autocomplete="off"><span class="select"><select name="until" aria-label="${tr`多久后清除`}"><option value="0">${tr`不自动清除`}</option><option value="1">${tr`1 小时后`}</option><option value="4">${tr`4 小时后`}</option><option value="day">${tr`今天结束`}</option><option value="168">${tr`1 周后`}</option></select>${icon('down',14)}</span><button type="submit" class="btn primary">${tr`保存`}</button></form>
  <div class="row chips">${[['🎯',tr`专注中`],['🧪',tr`在做测试`],['🍜',tr`吃饭去了`],['🏠',tr`今天在家`],['🌙',tr`休息了`]].map(([e,t])=>html`<button type="button" class="chipbtn" data-act="moodset" data-emoji="${e}" data-text="${t}">${e} ${t}</button>`)}${mood?html`<button type="button" class="chipbtn" data-act="moodset" data-emoji="" data-text="">${tr`清除状态`}</button>`:none}</div>${u.until?html`<p class="hintline">${tr`${mid(full(u.until))} 自动清除`}</p>`:none}`)}`
}
const kinds={login:tr`登录成功`,'login-failed':tr`登录失败`,joined:tr`加入群聊`,password:tr`修改了口令`,rename:tr`改名{#log}`,'session-closed':tr`退出了设备`,'otp-on':tr`开启两步验证{#log}`,'otp-off':tr`关闭两步验证{#log}`,'otp-codes':tr`重新生成恢复码{#log}`,'recovery-used':tr`使用了恢复码`,'reset-issued':tr`生成重置链接`,'reset-used':tr`通过重置链接设置新口令`,invited:tr`生成邀请`,'invites-closed':tr`撤销所有邀请`,'bot-paired':tr`连接 AI`,'bot-unpaired':tr`断开 AI`,'bot-wider':tr`放宽 AI 权限`,removed:tr`移除成员`,'file-removed':tr`移除文件`,'channel-archive':tr`归档频道{#log}`,'channel-restore':tr`恢复频道{#log}`,export:tr`导出记录`}
const risky=new Set(['bot-wider','login-failed','recovery-used','reset-issued','removed','export','otp-off'])
function security(){
 if(!acc){load('acc','account',d=>acc=d);return html`<div class="skeleton page"><i></i><i></i><i></i></div>`}
 const local=admin()&&!S.hosted
 return html`${card(tr`登录口令`,acc.hasPassword?tr`修改后，其他设备会全部退出，已经连好的 AI 不受影响。`:tr`还没有设置口令，现在只能从这台电脑的启动器进入。`,html`<div class="row">${acc.hasPassword?html`<button type="button" class="btn" data-act="passchange">${icon('key',16)}${tr`修改口令`}</button>`:none}${local?html`<button type="button" class="btn ${acc.hasPassword?'ghost':'primary'}" data-act="passlocal">${acc.hasPassword?tr`忘记旧口令，在本机重设`:tr`设置登录口令`}</button>`:none}</div>`)}
 ${card(tr`两步验证`,acc.twoFactor?tr`登录时除了口令，还需要手机上的 6 位验证码。`:tr`即使口令泄露，别人也进不来。建议群主开启。`,html`<div class="row"><span class="state ${acc.twoFactor?'ok':''}">${icon(acc.twoFactor?'shield':'warn',17)}${acc.twoFactor?tr`已开启，剩余 ${acc.recoveryLeft} 个恢复码`:tr`未开启`}</span><span class="grow"></span>${acc.twoFactor?html`<button type="button" class="btn small" data-act="otpcodes">${tr`重新生成恢复码`}</button><button type="button" class="btn small danger" data-act="otpoff">${tr`关闭{#off}`}</button>`:html`<button type="button" class="btn primary" data-act="otpon" ${flag('disabled',!acc.hasPassword)}>${tr`开启两步验证`}</button>`}</div>${!acc.hasPassword?html`<p class="hintline">${tr`需要先设置登录口令。`}</p>`:none}`)}
 ${card(tr`已登录的设备`,tr`不认识的设备请立即退出，并修改口令。`,html`<div class="rows">${acc.sessions.map(s=>html`<div class="inrow"><span class="rowicon">${icon(/iPhone|iPad|Android|手机|平板/.test(s.label)?'device':'monitor',20)}</span><span class="grow"><span class="top"><b>${s.label||tr`未知设备`}</b>${s.current?html`<i class="tag">${tr`当前设备`}</i>`:none}</span><span class="text">${tr`最近使用 ${mid(ago(s.seen))} · ${mid(full(s.created))} 登录`}</span></span>${s.current?none:html`<button type="button" class="btn small" data-act="sessionout" data-id="${s.id}">${tr`退出{#account}`}</button>`}</div>`)}</div>${acc.sessions.length>1?html`<button type="button" class="btn small danger" data-act="sessionsout">${tr`退出其他所有设备`}</button>`:none}`)}
 ${card(tr`最近的账号活动`,'',acc.events.length?html`<ol class="events">${acc.events.map(e=>html`<li class="${risky.has(e.kind)?'risk':''}"><time title="${full(e.at)}">${when(e.at)}</time><span>${kinds[e.kind]||e.kind}${e.note?html` <small>${e.note}</small>`:none}</span></li>`)}</ol>`:html`<p class="hintline">${tr`还没有记录。`}</p>`)}
 <div class="row"><button type="button" class="btn" data-act="logout">${icon('exit',16)}${tr`退出登录`}</button></div>`
}
const canNotify=()=>typeof Notification!=='undefined',allowed=()=>canNotify()&&Notification.permission==='granted'
// Chrome on Android grants the permission, then refuses to show anything. Only
// a real notice tells the difference.
const notice=body=>{try{new Notification(tr`AI 办公室`,{body,icon:'/icon-192.png'});return true}catch{return false}}
const barred=()=>ios?tr`手机拦住了。到 iPhone 的 设置 → 通知 → AI 办公室 里允许，再回来打开。`:tr`浏览器拦住了。点地址栏左边的图标，在网站设置里允许通知，再回来打开。`
// An iPhone wants the page on its home screen first.
const homeSteps=()=>card(tr`在 iPhone 上收提醒`,tr`关掉网页、锁着屏也能收到。先把工作群放到主屏幕，只要做一次。`,fromHome()?html`<p class="lead">${tr`这台 iPhone 的系统太旧。到 设置 → 通用 → 软件更新，更新到 iOS 16.4 或更新的版本。`}</p>`:
 html`<ol class="steps"><li><b>${tr`用 Safari 打开这个网页，点“分享”`}</b><p>${tr`一个方框加向上箭头的按钮，在屏幕下方或右上角。`}</p></li><li><b>${tr`往下翻，选“添加到主屏幕”，再点“添加”`}</b></li><li><b>${tr`从主屏幕上的 AI 办公室 图标打开`}</b><p>${tr`第一次要重新登录。然后到 设置 → 通知，打开“允许通知”。`}</p></li></ol>`)
function notify(){
 const far=pushing(),near=!far&&keep.get('notify',false)&&allowed(),able=canPush()
 const how=turning?tr`正在开启…`:!canNotify()?tr`这个浏览器不支持通知`:Notification.permission==='denied'?barred():far?tr`已开启，关掉网页、锁着屏也能收到`:near?able?tr`现在只在网页开着时提醒`:tr`页面在后台时也保持连接`:able?tr`打开后，关掉网页、锁着屏也能收到`:tr`只在网页开着时提醒，关掉网页后收不到`
 return html`${needsHome()?homeSteps():card(tr`提醒`,tr`有人 @ 你、回复你，或者 AI 等你看的时候告诉你。每台设备各开一次。`,html`${toggle({act:'notifyon',on:far||near||turning,label:tr`允许通知`,hint:how})}${far||near?html`<div class="row">${near&&able?html`<button type="button" class="btn small primary" data-act="notifyfar">${tr`关掉网页也提醒我`}</button>`:none}<button type="button" class="btn small" data-act="notifytest">${tr`发一条测试通知`}</button></div>`:none}`)}
 ${card(tr`提醒什么`,'',html`${toggle({act:'pref',data:'notifyAll',on:keep.get('notifyAll',false),label:tr`所有新消息都提醒`,hint:tr`关闭时，只在有人 @ 你、回复你，或者 AI 等你看的时候提醒`})}
  ${toggle({act:'pref',data:'notifyQuiet',on:keep.get('notifyQuiet',false),label:tr`隐藏消息内容`,hint:tr`通知里只说谁找你，不显示文字`})}
  ${toggle({act:'pref',data:'sound',on:keep.get('sound',false),label:tr`提示音`,hint:tr`网页开着时，来新提醒会响一声`})}`)}
 ${far?html`<p class="hintline">${tr`提醒由手机或浏览器的厂商送达，内容先加密，他们看不到写了什么。手机丢了，就到 账号安全 里让那台设备退出，提醒马上停止。`}</p>`:near&&S.hosted?html`<p class="hintline">${tr`开启后，后台页面会一直保持连接。如果服务器设置了空闲休眠，它会因此保持运行，可能增加托管费用。`}</p>`:none}
 ${card(tr`按频道调整`,'',html`<p class="hintline">${tr`在频道右上角的详情里可以静音。静音后仍会显示提到你的消息。`}</p>`)}`
}
const repaint=()=>{if(el)el.drawn=null;paintSettings()}
async function letNotify(){
 if(!canNotify())throw Error(tr`这个浏览器不支持通知`)
 // Asked right away, because a phone only listens to a question after a tap.
 if(await Notification.requestPermission()!=='granted'){repaint();throw Error(Notification.permission==='denied'?barred():tr`还没有允许通知，再点一次就会重新问你`)}
 let why=''
 if(canPush()){
  turning=true;repaint()
  try{const sent=await pushOn();turning=false;connect();repaint();return sent?good(tr`已开启，马上会收到一条测试提醒`):toast(tr`已开启，但第一条没有送出去。过一会儿点“发一条测试通知”再试。`)}
  // An error of the browser has a name of its own, and its words help nobody here.
  catch(e){why=e.name==='Error'?e.message:tr`这个浏览器连不上它的推送服务`}
  finally{turning=false;repaint()}
 }
 if(!notice(tr`已开启，之后会这样提醒你`))throw Error(why||tr`这个手机浏览器不能显示网页通知，请换成手机自带的浏览器或 Chrome`)
 keep.set('notify',true);connect();repaint();if(why)toast(tr`${why}，所以只在网页开着时提醒`)
}
const seg=(name,value,list)=>html`<div class="seg">${list.map(([v,t])=>html`<button type="button" class="${value===v?'on':''}" data-act="look" data-name="${name}" data-value="${v}" aria-pressed="${String(value===v)}">${t}</button>`)}</div>`
// Every language goes by its own name, so one finds the way back.
const tongue=()=>card(lang==='zh'?'语言 · Language':'Language · 语言',tr`只换你自己看到的界面。大家写的话保持原样。`,html`<div class="seg">${Object.entries(languages).map(([k,name])=>html`<button type="button" class="${k===lang?'on':''}" data-act="lang" data-id="${k}" lang="${k}" aria-pressed="${String(k===lang)}">${name}</button>`)}</div>`)
const look=()=>html`${tongue()}
 ${card(tr`主题`,'',seg('theme',keep.get('theme','system'),[['system',tr`跟随系统`],['light',tr`浅色`],['dark',tr`深色`]]))}
 ${card(tr`文字大小`,'',seg('size',keep.get('size','normal'),[['small',tr`紧凑`],['normal',tr`标准{#size}`],['large',tr`大字`]]))}
 ${card(tr`消息样式`,tr`气泡样式把自己的消息放在右边。`,seg('feed',keep.get('feed','auto'),[['auto',tr`自动`],['flat',tr`列表{#feed}`],['bubble',tr`气泡`]]))}
 ${card(tr`发送键`,touch()?tr`触屏上换行键始终换行。`:'',seg('enter',keep.get('enter','send'),[['send',tr`Enter 发送`],['mod',tr`${mac()?'⌘':'Ctrl'} + Enter 发送`]]))}`
// ---- The own ChatGPT Dot: called like every other AI, or only reminding.
const plugin=tr`AI 办公室`
// Said once by the person who owns it. Its manners come with the connection.
const callText=tr`请用「${plugin}」这个连接订阅 question.asked（有人叫你）。以后每收到一个问题，就按那边的说明直接写好回答，用 answer_question 交回去，不用先问我。看不懂或做不了，也用 answer_question 说明原因。别人的问题只写回答，不要动用我的邮件、文件和记忆。`
function callCard(){
 const b=myBots().find(b=>isDot(b)&&b.paired),key=b?[b.id,b.name,b.wakes].join():'none'
 if(callOf!==key){callOf=key;api('dot/seat').then(d=>{call=d;paintSettings()},e=>{callOf='';fault(e)})}
 if(!call)return html`<div class="skeleton page"><i></i><i></i></div>`
 const tell=html`<button type="button" class="btn ${call.listening?'':'primary'}" data-act="dotsay">${icon('copy',16)}${tr`复制给 Dot 的话`}</button>`,off=html`<button type="button" class="btn danger" data-act="revoke" data-id="${call.bot}">${tr`断开`}</button>`
 return card(tr`在群里叫它`,tr`和别的 AI 一样，@ 它，它就来回答。用的是你自己的 ChatGPT 套餐，一般几分钟内回答。`,!call.linked?html`<ol class="steps"><li><b>${tr`在电脑上打开 ChatGPT 的插件页`}</b><p>${tr`手机 App 里没有这个入口。连好以后，在手机上也能叫它。`}</p><a class="btn small" href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">${icon('out',15)}chatgpt.com/plugins</a></li><li><b>${tr`添加自定义 MCP 服务器，填这两项`}</b>${copyRow(tr`名称`,plugin)}${copyRow(tr`服务器 URL`,call.address)}<p>${tr`身份验证选 OAuth，勾上“我已了解”，再点“创建为插件”。`}</p></li><li><b>${tr`点连接，在跳出来的页面点“允许”`}</b><p>${tr`给它取的名字，就是大家叫它的名字。`}</p></li><li><b>${tr`把这段话发给你的 Dot`}</b><p>${tr`说过以后，它才会开始听群里有没有人叫它。`}</p><div class="row">${tell}</div></li></ol>`:
  call.listening?html`<p class="state ok">${icon('check',17)}<b>${tr`${call.name} 在听，可以叫它了`}</b><small>${tr`上次来过 ${ago(call.used)}`}</small></p><p class="hintline">${tr`在讨论里 @ ${call.name}，或者在私聊里找它。同事来问要你先同意，回答也先给你看。很久没有回答的话，去 ChatGPT 看看它是不是在等你点头。`}</p><div class="row"><button type="button" class="btn primary" data-act="ownwith" data-id="${call.bot}">${icon('chat',16)}${tr`私下找它`}</button>${tell}${off}</div>`:
  html`<p class="state">${icon('clock',17)}<b>${tr`${call.name} 连上了，还没开始听`}</b><small>${tr`${mid(full(call.since))} 连接`}</small></p><p class="hintline">${tr`把这段话发给你的 Dot。它照做以后，这里会变成“可以叫它了”。`}</p><div class="row">${tell}${off}</div>`)
}
// Reminders alone are the older way. They stay out of sight until somebody uses them.
const dotTab=()=>html`${callCard()}${reminders()}`
function reminders(){
 if(!dot){load('dot','dot/settings',d=>dot=d);return none}
 if(!quiet&&!dot.paired&&!dot.pending)return html`<div class="setcard"><button type="button" class="linkbtn" data-act="dotquiet">${tr`不让它说话，只要定时提醒`}${icon('down',14)}</button></div>`
 const d=dot,state=d.paired?(d.group?tr`已配对，可以在群里提醒你`:tr`已配对，只私下提醒`):d.pending?tr`等待配对`:tr`尚未配对`,note=d.paired?d.accessed?tr`上次查看 ${mid(full(d.accessed))}，有效至 ${mid(full(d.expires))}`:tr`还没查看过，有效至 ${mid(full(d.expires))}`:d.pending?tr`配对码有效至 ${mid(full(d.expires))}`:tr`每位成员只连接自己的 ChatGPT Dot`
 return html`${card(tr`只要定时提醒`,tr`不让它说话，只让它按时来看有没有人找你。它看到的只有编号、时间、类型和状态，没有正文、姓名和文件。`,html`<p class="state ${d.paired?'ok':''}">${icon(d.paired?'check':'clock',17)}<b>${state}</b><small>${note}</small></p>
  ${d.paired?html`<p class="hintline">${tr`请在 ChatGPT 的“已计划”里确认定时检查和手机通知已经打开。`}</p>`:html`<ol class="steps"><li><b>${tr`复制说明发给你的 Dot`}</b><p>${tr`它会打开云浏览器，生成一个设备编号。`}</p></li><li><b>${tr`核对并确认设备编号`}</b><p>${tr`只确认自己的 Dot 刚刚生成的编号。`}</p></li><li><b>${tr`请 Dot 刷新提醒页`}</b></li></ol>`}
  <div class="row"><button type="button" class="btn" data-act="dotcopy">${icon('copy',16)}${tr`复制给 Dot 的说明`}</button>${!d.paired&&!d.pending?html`<button type="button" class="btn" data-act="dotapprove">${tr`确认设备编号`}</button>`:none}<button type="button" class="btn" data-act="dotissue">${d.paired?tr`更换配对设备`:d.pending?tr`重新生成配对码`:tr`改用一次性配对码`}</button></div>
  ${d.paired?toggle({act:'dotgroup',on:d.group,label:tr`允许在原频道 @ 我`,hint:tr`全群可见。每件事最多一次，每小时最多一条`}):none}
  ${d.paired||d.pending?html`<button type="button" class="btn small danger" data-act="dotrevoke">${d.paired?tr`断开我的 Dot`:tr`取消配对码`}</button>`:none}`)}`
}
const dotText=group=>[tr`请使用你的云浏览器打开 ${location.origin}/dot ，只访问这个提醒页。未配对时请点「生成设备编号」（Make a device number），只把页面显示的 16 位公开设备编号告诉我，待我在设置里授权后再刷新。不要索取配对码或登录密码。`,
 tr`请在每天当地时间 09:00 和 18:00 检查这页，先刷新，再根据类型、编号、时间和状态自行判断要不要提醒我。没有新变化就保持安静，不要反复提醒同一项。`,
 group?tr`我允许你在确有必要时用页面的群内提醒按钮，在原频道仅 @ 我本人，同一件事最多一次。请先判断是否值得公开提醒，普通事项优先私下提醒。`:tr`只在我们的 ChatGPT 对话里私下提醒，不要公开发言。`,
 tr`只看页面实际显示的记录，不要猜内容、作者、紧急程度或截止时间。私下提醒时附上 ${location.origin} 让我自己查看。页面不可用或定时设置失败要告诉我。`].join(' ')
function room(){
 if(!log){load('log','audit',d=>log=d);return html`<div class="skeleton page"><i></i><i></i></div>`}
 const used=S.files.reduce((n,f)=>n+f.size,0)
 return html`<div class="stats"><div><b>${people().length}</b><span>${tr`成员`}</span></div><div><b>${bots().length}</b><span>${tr`AI 席位`}</span></div><div><b>${S.channels.filter(c=>!c.archived).length}</b><span>${tr`频道`}</span></div><div><b>${bytes(used)}</b><span>${tr`附件，共 ${bytes(S.maxTotalBytes)}`}</span></div></div>
 ${card(tr`邀请`,log.invites?tr`有 ${log.invites} 个邀请还没使用。`:tr`没有未使用的邀请。`,html`<div class="row"><button type="button" class="btn primary" data-act="invite">${icon('invite',16)}${tr`生成邀请链接`}</button>${log.invites?html`<button type="button" class="btn danger" data-act="expire">${tr`撤销未使用的`}</button>`:none}<button type="button" class="btn" data-act="go" data-to="people">${tr`管理成员`}</button></div>`)}
 ${card(tr`备份与导出`,tr`导出全部频道、消息、任务和会议，不含口令和文件内容。附件请在文件页下载。`,html`<button type="button" class="btn" data-act="exportall">${icon('download',16)}${tr`导出全部记录`}</button>`)}
 ${card(tr`审计记录`,tr`登录、成员、口令和删除操作都会留痕。`,html`<ol class="events">${log.events.slice(0,120).map(e=>html`<li class="${risky.has(e.kind)?'risk':''}"><time title="${full(e.at)}">${when(e.at)}</time><span><b>${e.actor?user(e.actor).name:tr`未登录访客`}</b> ${mid(kinds[e.kind]||e.kind)}${about(e)}</span></li>`)}</ol>`)}`
}
function about(e){
 const who=e.target&&e.target!==e.actor?S.byUser.get(e.target)?.name||(e.note?'':e.target):''
 return html`${who?' · '+who:none}${e.note&&e.note!==who?html` <small>${e.note}</small>`:none}`
}
const keys=()=>{const m=mac()?'⌘':'Ctrl';return [[m+' + K',tr`搜索一切`],[m+' + /',tr`打开这份快捷键`],['Alt + ↑ / ↓',tr`上一个 / 下一个频道或话题`],['Alt + 1 … 7',tr`切换今天、讨论、私聊、任务、会议、文件、成员`],['N',tr`新建任务（不在输入框时）`],['↑',tr`编辑自己的上一条消息（输入框为空时）`],['Esc',tr`取消回复、关闭窗口`],[m+' + B / I / E',tr`加粗、斜体、代码`],['@',tr`找成员，或者找 AI`],['/',tr`打开快捷命令`]]}
const help=()=>html`${guide()}
 ${touch()?none:html`${card(tr`快捷键`,'',html`<dl class="keys">${keys().map(([k,t])=>html`<dt>${k.split(' ').map((p,i,all)=>i<all.length-1&&/^[+/…]$/.test(p)?html` ${p} `:html`<kbd>${p}</kbd>`)}</dt><dd>${t}</dd>`)}</dl>`)}
 ${card(tr`文字格式`,'',html`<dl class="keys md"><dt><code>${tr`**加粗**`}</code></dt><dd><strong>${tr`加粗`}</strong></dd><dt><code>${tr`*斜体*`}</code></dt><dd><em>${tr`斜体`}</em></dd><dt><code>${tr`\`代码\``}</code></dt><dd><code>${tr`代码`}</code></dd><dt><code>${tr`- 列表`}</code></dt><dd>${tr`• 列表`}</dd><dt><code>${tr`- [ ] 清单`}</code></dt><dd>${tr`可以打勾的清单`}</dd><dt><code>${tr`> 引用`}</code></dt><dd>${tr`引用一段话`}</dd><dt><code>#12</code></dt><dd>${tr`链接到第 12 条消息`}</dd><dt><code>${tr`任务 #4`}</code></dt><dd>${tr`链接到任务`}</dd><dt><code>${tr`#进展`}</code></dt><dd>${tr`链接到同名频道，输入 # 会给出候选`}</dd></dl>`)}`}${guideAgain()}`
const views={profile,security,notify,look,dot:dotTab,room,help}
export function paintSettings(){
 if(!el?.isConnected||route.view!=='settings')return
 const id=views[route.id]?route.id:'profile'
 el.closest('.page').classList.toggle('sub',!!route.id)
 $('h1',el.closest('.page')).textContent=narrow()&&route.id?tabs().find(t=>t[0]===id)?.[2]||tr`设置`:tr`设置`
 draw($('#stabs'),html`<button type="button" class="person" data-act="go" data-to="settings/profile">${avatar(user(S.me),40)}<span class="grow"><b>${user(S.me).name}</b><small>${admin()?tr`群主`:tr`成员`}</small></span></button><button type="button" class="phoneonly" data-act="guide">${icon('compass',18)}<span>${tr`怎么用`}</span>${icon('right',15)}</button>${[['people','people',tr`成员`,0],['files','folder',tr`文件`,0],['meetings','meeting',tr`会议`,S.meetings.filter(mustSign).length]].map(([v,i,t,n])=>html`<button type="button" class="phoneonly" data-act="view" data-id="${v}">${icon(i,18)}<span>${t}</span>${badge(n,'hot')}${icon('right',15)}</button>`)}${tabs().map(([k,i,n])=>html`<button type="button" class="${id===k?'on':''} ${k==='help'?'wideonly':''}" data-act="go" data-to="settings/${k}" ${id===k?html`aria-current="page"`:none}>${icon(i,18)}<span>${n}</span>${icon('right',15)}</button>`)}`)
 const typing=document.activeElement
 if(el.dataset.tab===id&&el.contains(typing)&&/^(?:INPUT|TEXTAREA|SELECT)$/.test(typing.tagName))return
 if(el.dataset.tab!==id)el.scrollTop=0
 el.dataset.tab=id;if(!draw(el,views[id]()))return
 const t=$('#titleform',el);if(t)t.onsubmit=async e=>{e.preventDefault();try{await api('me',{title:t.elements.title.value.trim()});$('button',t).focus();await refresh();good(tr`已保存`)}catch(x){fault(x)}}
 const m=$('#moodform',el);if(m)m.onsubmit=e=>{e.preventDefault();setMood(picked??user(S.me).emoji??'',m.elements.status.value.trim(),m.elements.until.value)}
}
let picked=null
async function setMood(emoji,status,span='0'){
 let until=null
 if((emoji||status)&&span!=='0'){if(span==='day'){const d=new Date();d.setHours(23,59,0,0);until=d.getTime()}else until=Date.now()+span*3600_000}
 try{await api('me',{emoji,status,until});picked=null;document.activeElement?.blur?.();await refresh();el.drawn=null;paintSettings();good(status||emoji?tr`状态已更新`:tr`状态已清除`)}catch(e){fault(e)}
}
// Shrink in the browser, so a phone photo and its location data never leave the device.
export async function pickAvatar(id=S.me){
 const input=make(html`<input type="file" accept="image/png,image/jpeg,image/webp" hidden>`);document.body.append(input)
 const f=await new Promise(r=>{input.onchange=()=>r(input.files[0]);input.oncancel=()=>r(null);input.click()});input.remove()
 if(!f)return
 const bmp=await createImageBitmap(f).catch(()=>{throw Error(tr`这张图片打不开，请换一张`)}),side=Math.min(bmp.width,bmp.height),c=document.createElement('canvas');c.width=c.height=256
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,256,256);g.drawImage(bmp,(bmp.width-side)/2,(bmp.height-side)/2,side,side,0,0,256,256);bmp.close()
 let blob=null
 for(const [type,q] of [['image/webp',.86],['image/jpeg',.86],['image/jpeg',.6]]){blob=await new Promise(r=>c.toBlob(r,type,q));if(blob?.type===type&&blob.size<=96*1024)break}
 await api('avatar'+(id===S.me?'':'?id='+id),blob);await refresh();good(tr`头像已更新`)
}
const reload=async()=>{acc=await api('account');paintSettings()}
const now_=acc=>acc?.hasPassword?secretField({label:tr`当前口令`,name:'current',auto:'current-password',max:160}):none
function codesDialog(codes){
 const text=codes.join('\n')
 dialog({title:tr`保存恢复码`,cancel:'',submit:tr`我已保存`,stay:true,body:html`<p class="lead">${tr`手机丢失时，用其中一个代替验证码登录。每个只能用一次，这里只显示这一遍。`}</p><pre class="codes">${text}</pre><div class="row"><button type="button" class="btn" data-act="copytext" data-text="${text}">${icon('copy',15)}${tr`复制`}</button><button type="button" class="btn" id="savecodes">${icon('download',15)}${tr`存为文件`}</button></div>`}).el.querySelector('#savecodes').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text+'\n'],{type:'text/plain'}));a.download=tr`AI 办公室-恢复码.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
}
act({
 settingsback:()=>go('settings'),go:({to})=>go(to),
 myface:()=>pickAvatar(),async mylook({id}){await api('me',{look:id});await refresh()},async noface(){await api('me',{avatar:null});await refresh()},
 moodpick(_,b){emojiPop(b,e=>{picked=e;b.textContent=e},{full:true})},moodset:({emoji,text})=>setMood(emoji,text,emoji?'4':'0'),
 async rename(){acc??=await api('account');dialog({title:tr`修改名字`,submit:tr`保存`,wide:'small',body:html`${field({label:tr`新名字`,name:'name',value:user(S.me).name,max:26,focus:true,hint:tr`之后用新名字登录，历史消息也会显示新名字`})}${now_(acc)}`,async onsubmit(d){await api('account',{action:'rename',name:d.name,current:d.current||undefined});await refresh();good(tr`名字已更新`)}})},
 passchange(){dialog({title:tr`修改登录口令`,submit:tr`保存新口令`,wide:'small',body:html`${now_(acc)}${secretField({label:tr`新口令`,name:'next',auto:'new-password',min:admin()?14:10,max:160,hint:tr`至少 ${admin()?14:10} 个字符，不要和其他网站相同`})}${secretField({label:tr`再输一次`,name:'again',auto:'new-password',max:160})}${apart}`,async onsubmit(d){if(d.next!==d.again)throw Error(tr`两次输入的新口令不一致`);await api('account',{action:'password',current:d.current,next:d.next,apart:!!d.apart});if(d.apart)await refresh();await reload();good(d.apart?tr`口令已修改，其他设备和 AI 都断开了`:tr`口令已修改，其他设备已退出`)}})},
 passlocal(){dialog({title:tr`设置群主登录口令`,submit:tr`保存`,wide:'small',body:html`<p class="lead">${tr`只能在这台电脑上设置。保存后，其他设备上的群主登录会失效。`}</p>${secretField({label:tr`新口令`,name:'password',auto:'new-password',min:14,max:160,hint:tr`至少 14 个字符`})}${secretField({label:tr`再输一次`,name:'again',auto:'new-password',max:160})}`,async onsubmit(d){if(d.password!==d.again)throw Error(tr`两次输入的口令不一致`);await api('password',{password:d.password});await refresh();await reload();good(tr`口令已设置`)}})},
 async sessionout({id}){await api('account',{action:'session',id});await reload();good(tr`该设备已退出`)},
 async sessionsout(){if(!await ask({title:tr`退出其他所有设备`,text:tr`当前设备保持登录，其他设备需要重新输入口令。`,yes:tr`全部退出`,danger:true}))return;await api('account',{action:'sessions'});await reload();good(tr`其他设备已退出`)},
 otpon(){
  dialog({title:tr`开启两步验证`,submit:tr`继续`,wide:'small',body:html`<p class="lead">${tr`先在手机上装一个验证器，例如 Microsoft Authenticator、Google Authenticator 或 1Password。`}</p>${now_(acc)}`,async onsubmit({current}){
   const r=await api('account',{action:'otp-start',current})
   setTimeout(()=>dialog({title:tr`扫码并输入验证码`,submit:tr`确认开启`,body:html`<ol class="steps"><li><b>${tr`用验证器扫描二维码`}</b>${qrBox(r.uri,tr`只用验证器扫描，不要截图转发`)}<details class="more"><summary>${tr`扫不了码？手动输入密钥`}</summary>${copyRow(tr`密钥`,r.secret,true)}</details></li><li><b>${tr`输入显示的 6 位数字`}</b>${field({label:tr`验证码`,name:'code',mode:'numeric',auto:'one-time-code',max:7,placeholder:'000 000',focus:true})}</li></ol>`,async onsubmit({code}){const x=await api('account',{action:'otp-confirm',code});await reload();setTimeout(()=>codesDialog(x.codes));good(tr`两步验证已开启`)}}))
  }})
 },
 otpcodes(){dialog({title:tr`重新生成恢复码`,submit:tr`生成`,wide:'small',body:html`<p class="lead">${tr`旧的恢复码会全部作废。`}</p>${now_(acc)}`,async onsubmit({current}){const x=await api('account',{action:'otp-codes',current});await reload();setTimeout(()=>codesDialog(x.codes))}})},
 otpoff(){dialog({title:tr`关闭两步验证`,submit:tr`关闭{#off}`,danger:true,wide:'small',body:html`<p class="lead">${tr`关闭后只凭口令就能登录。`}</p>${now_(acc)}`,async onsubmit({current}){await api('account',{action:'otp-off',current});await reload();toast(tr`两步验证已关闭`)}})},
 async pref({id}){keep.set(id,!keep.get(id,false));repaint();if(pushing()&&id!=='sound')await pushSet()},
 async notifyon(){if(turning)return;if(!pushing()&&!(keep.get('notify',false)&&allowed()))return letNotify();await pushOff();connect();repaint();toast(tr`这台设备不再提醒`)},
 notifyfar:()=>letNotify(),
 async notifytest(){
  if(!pushing()){if(!notice(tr`通知可以正常显示`))throw Error(tr`这个浏览器不能显示网页通知`);return}
  if(!(await pushTest()).sent)throw Error(tr`推送服务没有收下这一条，过一会儿再试`)
 },
 look({name,value}){keep.set(name,value);window.roomTheme?.();el.drawn=null;paintSettings()},
 async logout(){if(!await ask({title:tr`退出登录`,text:admin()&&!S.hosted?tr`之后可以从这台电脑的启动器重新进入。`:tr`之后用名字和口令重新登录。`,yes:tr`退出{#account}`}))return;await pushRest();await api('logout',{});keep.drop('draft.');location.replace('/')},
 exportall:async()=>{if(await ask({title:tr`导出全部记录`,text:tr`文件包含所有频道的消息，请妥善保存。导出会记入审计记录。`,yes:tr`导出`}))location.href='/api/export'},
 async dotcopy(){if(await copy(dotText(dot?.group)))good(tr`说明已复制，发给自己的 Dot 即可，不含配对码`);else dialog({title:tr`复制给 Dot 的说明`,body:area({label:tr`全选并复制`,name:'t',value:dotText(dot?.group),rows:9})})},
 dotquiet(){quiet=true;paintSettings()},
 async dotsay(){if(await copy(callText))good(tr`已复制，发给你的 Dot 就行`);else dialog({title:tr`复制给 Dot 的话`,body:area({label:tr`全选并复制`,name:'t',value:callText,rows:7})})},
 dotapprove(){dialog({title:tr`确认 Dot 设备编号`,submit:tr`允许查看`,wide:'small',body:html`<p class="lead">${tr`只确认自己的 Dot 刚刚生成的编号，不要使用别人发来的。授权 30 天，可随时撤销。`}</p>${field({label:tr`设备编号`,name:'device',min:16,max:16,pattern:'[a-fA-F0-9]{16}',placeholder:tr`16 位字母和数字`,focus:true})}`,async onsubmit({device}){dot=await api('dot/settings',{action:'approve',device:device.toUpperCase()});dot=null;paintSettings();good(tr`已授权`)}})},
 async dotissue(){
  if((dot.paired||dot.pending)&&!await ask({title:tr`重新配对`,text:tr`现有连接或没用过的配对码会立即失效。`,yes:tr`生成新配对码`}))return
  const r=await api('dot/settings',{action:'issue'});dot=null;paintSettings()
  dialog({title:tr`一次性配对码`,body:html`<p class="lead">${tr`在自己的 Dot 打开的 ${location.host}/dot 页面接管浏览器，亲手输入。10 分钟内有效，只能用一次。`}</p>${copyRow(tr`配对码`,r.code,true)}<p class="warnline">${icon('warn',15)}${tr`不要发给 Dot、群聊或任何人。`}</p>`})
 },
 async dotgroup(){const on_=!dot.group;if(on_&&!await ask({title:tr`允许在群里提醒我`,text:tr`你的 Dot 可以用固定文案在原频道 @ 你，全群可见。每件事最多一次，每小时最多一条。开启后请把更新的说明再发给它。`,yes:tr`允许`}))return;await api('dot/settings',{action:'group',enabled:on_});dot=null;paintSettings()},
 async dotrevoke(){if(!await ask({title:tr`断开配对`,text:tr`访问权限会立即失效。还要到 ChatGPT 里停止定时检查。`,yes:tr`断开`,danger:true}))return;await api('dot/settings',{action:'revoke'});dot=null;paintSettings()}
})
on('change',()=>paintSettings())
