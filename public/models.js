// Which model an AI of mine uses and how long it thinks. Its client says what
// there is, so no list of models is written down here.
import {$,$$,html,tr,none,put} from './util.js'
import {icon} from './icons.js'
import {S,api,user,refresh} from './store.js'
import {act,pop,toast} from './ui.js'
import {known} from './lang.js'

const depths={none:tr`不多想`,minimal:tr`最快`,low:tr`快`,medium:tr`标准`,high:tr`深入`,xhigh:tr`更深入`,max:tr`最深`,ultra:tr`极限`}
export const depth=e=>depths[e]||e||''
const slow=['xhigh','max','ultra']
const clients={codex:'Codex',claude:'Claude',dot:'ChatGPT'}
const line=(name,effort)=>[name,depth(effort)].filter(Boolean).join(' · ')
const nameIn=(m,id)=>m?.list.find(x=>x.id===id)?.name||id
export const canPick=b=>b.owner===S.me&&!!S.models[b.id]?.list.length
const level=(p,effort)=>p.efforts.includes(effort)?effort:p.effort
// What this AI would use now. Empty as long as its client did not say.
export function modelNow(b){
 const m=S.models[b.id],p=m?.list.find(x=>x.id===m.model)
 return p?line(p.name,level(p,m.effort)):m?.own?line(nameIn(m,m.own.model),m.own.effort):''
}
// Under a draft: the model its service reported, or else the one it was asked for.
export const madeBy=j=>j.model||(j.pick?tr`选用 ${line(nameIn(S.models[j.bot],j.pick.model),j.pick.effort)}`:'')
export const modelChip=(b,cls='chipbtn',lead='')=>html`<button type="button" class="${cls}" data-act="model" data-id="${b.id}" aria-haspopup="menu" title="${tr`换 ${b.name} 的模型`}">${cls==='chipbtn'?icon('spark',14):none}<span>${lead}<span data-model="${b.id}">${modelNow(b)||tr`选模型`}</span></span>${icon('down',13)}</button>`

function open(anchor,id){
 const b=user(id),now=()=>S.models[id],who=clients[b.provider]||tr`客户端{#the}`
 if(!canPick(b))return toast(b.owner!==S.me?tr`只有主管可以换模型`:b.paired?tr`它的客户端还没有报上能用的模型，让客户端上线一次就能选`:tr`先接入，再选模型`,{time:5000})
 const own=now().own,rows=[{id:'',name:tr`跟随 ${who} 的设置`,about:own?tr`现在是 ${line(nameIn(now(),own.model),own.effort)}`:''},...now().list.map(m=>({...m,about:known(m.about)}))]
 const h=pop(anchor,html`<div class="models"><h4>${tr`${b.name} 用什么模型`}</h4><div class="mlist" role="menu" aria-label="${tr`${b.name} 用什么模型`}">${rows.map(r=>html`<button type="button" role="menuitemradio" data-m="${r.id}"><span><b>${r.name}</b>${r.about?html`<small title="${r.about}">${r.about}</small>`:none}</span>${icon('check',16)}</button>`)}</div><div class="depth"></div></div>`,
  {cls:'menu',align:'end',place:(anchor.getBoundingClientRect().top||0)>innerHeight/2?'top':'bottom',title:tr`${b.name} 用什么模型`})
 if(!h)return
 const box=$('.depth',h.el)
 const paint=()=>{
  const {list,model,effort}=now(),p=list.find(x=>x.id===model),levels=p?.efforts||[]
  for(const r of $$('[data-m]',h.el))r.setAttribute('aria-checked',String(r.dataset.m===(p?.id||'')))
  for(const n of $$('[data-model="'+id+'"]'))n.textContent=modelNow(b)
  if(box.dataset.of!==(p?.id||'')){
   box.dataset.of=p?.id||''
   put(box,levels.length>1?html`<label><span>${tr`思考深度`}</span><output></output><input type="range" min="0" max="${levels.length-1}" step="1"></label><p class="ends"><small>${tr`快`}</small><small class="mnote"></small><small>${tr`深`}</small></p>`:
    html`<p class="hintline">${p?tr`这个模型没有思考深度可以调。`:model?tr`之前选的 ${model} 现在没有了，先按 ${who} 的设置来。`:tr`思考深度也跟着 ${who}。选定一个模型，就能在这里调。`}</p>`)
  }
  const bar=$('input',box);if(!bar)return
  const at=level(p,effort),show=word=>{
   const l=levels[bar.value],text=word||depth(l)
   bar.style.setProperty('--at',bar.value/(levels.length-1)*100+'%');bar.setAttribute('aria-valuetext',text)
   $('output',box).textContent=text
   $('.mnote',box).textContent=slow.includes(l)?tr`可能要等几分钟，用量也大`:tr`越深越慢，用量也越多`
  }
  // Some clients do not say which depth they use on their own.
  bar.value=at?levels.indexOf(at):Math.floor((levels.length-1)/2);show(at?'':tr`默认`)
  bar.oninput=()=>show()
  bar.onchange=()=>save(p.id,levels[bar.value])
 }
 // Shown at once. If the room says no, the old choice comes back.
 async function save(model,effort){
  const {model:m,effort:e}=now();Object.assign(now(),{model,effort});paint()
  try{await api('models',{bot:id,model,effort});await refresh()}
  catch(x){if(now())Object.assign(now(),{model:m,effort:e});toast(x.message,{kind:'bad'})}
  // The strip above the writing box was drawn anew, so hold on to its new button.
  if(!h.anchor.isConnected)h.anchor=$('[data-act=model][data-id="'+id+'"]')||h.anchor
  if(h.el.isConnected&&now())paint()
 }
 h.el.addEventListener('click',e=>{
  const r=e.target.closest('[data-m]');if(!r)return
  const p=now().list.find(x=>x.id===r.dataset.m)
  save(r.dataset.m,p?.efforts.includes(now().effort)?now().effort:'')
 })
 paint();h.place();$('[aria-checked=true]',h.el)?.scrollIntoView({block:'nearest'})
}
act({model:({id},el)=>open(el,id)})
