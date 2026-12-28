// Dialogs, menus, toasts and the one click handler of the page.
import {$,$$,html,tr,none,put,make,clamp,narrow} from './util.js'
import {icon} from './icons.js'
import {mascot} from './art.js'

const acts=new Map()
// Views register what a `data-act` does. One listener serves the whole page.
export const act=(map)=>{for(const [k,fn] of Object.entries(map))acts.set(k,fn)}
export async function run(name,data={},el=null,e=null){
 const fn=acts.get(name)
 if(!fn)return
 try{await fn(data,el,e)}catch(err){fault(err)}
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]')
 if(!el||el.disabled||el.getAttribute('aria-disabled')==='true')return
 if(el.tagName==='A'&&(e.metaKey||e.ctrlKey||e.shiftKey))return
 if(el.tagName!=='INPUT')e.preventDefault()
 run(el.dataset.act,{...el.dataset},el,e)
})

let tray
export function toast(text,{kind='',action,label,time=3200}={}){
 if(!tray){tray=make(html`<div class="toasts" popover="manual" role="status" aria-live="polite"></div>`);document.body.append(tray)}
 const t=make(html`<div class="toast ${kind}">${kind==='bad'?icon('warn',17):kind==='good'?icon('check',17):none}<span>${text}</span>${label?html`<button type="button">${label}</button>`:none}</div>`)
 const drop=()=>{t.remove();if(!tray.childElementCount&&tray.matches(':popover-open'))tray.hidePopover()}
 if(label)$('button',t).onclick=()=>{drop();action()}
 while(tray.childElementCount>2)tray.firstElementChild.remove()
 tray.append(t)
 // Re-open so a message is never hidden behind a newer dialog.
 try{if(tray.matches(':popover-open'))tray.hidePopover();tray.showPopover()}catch{}
 if(time)setTimeout(drop,label?Math.max(time,7000):time)
 return drop
}
export const good=t=>toast(t,{kind:'good'})
export function fault(err){
 const open=$$('dialog[open]').at(-1),note=open&&$('.formerr',open)
 if(note&&open.contains(document.activeElement)){note.textContent=err.message;note.hidden=false;note.scrollIntoView({block:'nearest'});return}
 toast(err.message||tr`出了点问题，请重试`,{kind:'bad',time:4600})
}

// `submit` turns the dialog into a form. The handler may return false to stay open.
// `stay` keeps a window with something shown only once from closing by accident,
// also when the page beneath it changes its width.
export function dialog({title,body=none,submit,danger=false,cancel=tr`取消`,onsubmit,wide='',foot=none,onclose,stay=false}){
 const el=make(html`<dialog class="dlg ${wide} ${stay?'keep':''}" aria-label="${title}"><form method="dialog" novalidate>
  <header><h2>${title}</h2><button type="button" class="iconbtn" data-close aria-label="${tr`关闭`}">${icon('close',20)}</button></header>
  <div class="dlgbody"><p class="formerr" role="alert" hidden></p>${body}</div>
  ${submit||foot!==none?html`<footer>${foot}<span class="grow"></span>${submit?html`${cancel?html`<button type="button" class="btn" data-close>${cancel}</button>`:none}<button type="submit" class="btn ${danger?'danger solid':'primary'}">${submit}</button>`:none}</footer>`:none}
 </form></dialog>`)
 document.body.append(el)
 const form=$('form',el),err=$('.formerr',el),h={el,form,body:$('.dlgbody',el),close(v){h.value=v;if(el.open)el.close()},
  set(b){put(h.body,html`<p class="formerr" role="alert" hidden></p>${b}`)}}
 form.onsubmit=async e=>{
  e.preventDefault()
  if(h.busy)return
  if(!onsubmit)return h.close()
  const bad=form.querySelector(':invalid')
  if(bad){bad.focus();bad.closest('.field')?.classList.add('bad');bad.reportValidity();return}
  const b=form.querySelector('[type=submit]'),note=$('.formerr',el)
  h.busy=true;b?.classList.add('busy');note.hidden=true
  try{if(await onsubmit(Object.fromEntries(new FormData(form)),h)!==false)h.close()}
  catch(x){note.textContent=x.message;note.hidden=false;note.scrollIntoView({block:'nearest'})}
  finally{h.busy=false;b?.classList.remove('busy')}
 }
 let down=null
 el.addEventListener('pointerdown',e=>{down=e.target})
 el.addEventListener('click',e=>{if(e.target.closest('[data-close]')||(e.target===el&&down===el&&!stay&&!dirty(form)))h.close()})
 if(stay)el.addEventListener('cancel',e=>e.preventDefault())
 el.addEventListener('close',()=>{el.remove();onclose?.(h.value)})
 el.showModal()
 const first=$('[autofocus]',el);if(first&&!(narrow()&&/^(?:INPUT|TEXTAREA)$/.test(first.tagName)))first.focus()
 return h
}
// Clicking beside a half-filled form should not throw the words away.
const dirty=form=>[...form.elements].some(i=>/^(?:INPUT|TEXTAREA)$/.test(i.tagName)&&!['checkbox','radio','hidden'].includes(i.type)&&!i.readOnly&&i.value!==i.defaultValue)
export const ask=({title,text,yes=tr`确认`,danger=false,body=none})=>new Promise(done=>{
 let ok=false
 dialog({title,body:html`${text?html`<p class="lead">${text}</p>`:none}${body}`,submit:yes,danger,wide:'small',onsubmit:()=>{ok=true},onclose:()=>done(ok)})
})

export const field=({label,name,value='',type='text',hint,placeholder='',max,min,required=true,auto='off',pattern,mode,focus=false,list,note})=>html`<label class="field"><span>${label}</span>
 <input name="${name}" type="${type}" value="${value}" placeholder="${placeholder}" ${attr('maxlength',max)} ${attr('minlength',min)} ${flag('required',required)} autocomplete="${auto}" ${attr('pattern',pattern)} ${attr('inputmode',mode)} ${flag('autofocus',focus)} ${attr('list',list)} ${attr('aria-describedby',note)}>${hint?html`<small>${hint}</small>`:none}</label>`
export const area=({label,name,value='',hint,placeholder='',max,rows=4,required=false,focus=false})=>html`<label class="field"><span>${label}</span><textarea name="${name}" rows="${rows}" placeholder="${placeholder}" ${attr('maxlength',max)} ${flag('required',required)} ${flag('autofocus',focus)}>
${value}</textarea>${hint?html`<small>${hint}</small>`:none}</label>`
export const options=(list,value)=>list.map(([v,t])=>html`<option value="${v}" ${flag('selected',String(v)===String(value??''))}>${t}</option>`)
export const choose=({label,name,list,value,hint})=>html`<label class="field"><span>${label}</span><span class="select"><select name="${name}">${options(list,value)}</select>${icon('down',15)}</span>${hint?html`<small>${hint}</small>`:none}</label>`
export const secretField=({hint,...o})=>html`<div class="field"><div class="secret">${field({...o,type:'password',note:hint&&o.name+'-note'})}<button type="button" class="iconbtn" data-act="reveal" aria-label="${tr`显示口令`}">${icon('eye',18)}</button></div>${hint?html`<small id="${o.name}-note">${hint}</small>`:none}</div>`
// After a break-in, what was connected from the account has to go as well.
export const apart=html`<div class="checks apart"><label><input type="checkbox" name="apart"><span>${tr`顺便断开我的 AI 和 Dot`}<small>${tr`怀疑别人进过这个账号时才勾，之后要重新连接`}</small></span></label></div>`
export const flag=(name,on)=>on?html` ${name}`:none
export const attr=(name,v)=>v==null||v===''?none:html`${name}="${v}"`
export const toggle=({act:a,on,label,hint,data=''})=>html`<button type="button" role="switch" aria-checked="${String(!!on)}" class="switchrow" data-act="${a}" data-id="${data}"><span>${label}${hint?html`<small>${hint}</small>`:none}</span><i class="switch"></i></button>`
// The cat keeps the page company where there is nothing to list yet.
const pets={box:132,look:112,mail:112,nap:168,sit:104,head:92}
export const empty=(k,title,text='',more=none)=>html`<div class="empty">${pets[k]?mascot(k,pets[k],k==='nap'?'asleep':''):html`<span class="emptyicon">${icon(k,26)}</span>`}<strong>${title}</strong>${text?html`<p>${text}</p>`:none}${more}</div>`
act({reveal(_,el){const i=$('input',el.parentElement),show=i.type==='password';i.type=show?'text':'password';put(el,icon(show?'hide':'eye',18));el.setAttribute('aria-label',show?tr`隐藏口令`:tr`显示口令`)}})

let open=null
export const closePop=()=>{open?.close()}
// Anchored on wide screens, a bottom sheet on phones.
export function pop(anchor,content,{place='bottom',align='start',cls='',onclose,title}={}){
 const again=open?.anchor===anchor&&open.cls===cls
 closePop()
 if(again)return null
 const sheet=narrow(),el=make(html`<div class="pop ${sheet?'sheet':''} ${cls}" popover="manual">${sheet?html`<i class="grip"></i>${title?html`<h3>${title}</h3>`:none}`:none}${content}</div>`)
 const host=anchor.closest?.('dialog[open]')||document.body
 host.append(el)
 const h={el,anchor,cls,place(){
  if(sheet)return
  const a=h.anchor.getBoundingClientRect?.()||h.anchor,b=el.getBoundingClientRect(),gap=6,w=innerWidth,v=innerHeight
  let top=place==='bottom'?a.bottom+gap:place==='top'?a.top-b.height-gap:a.top,left=place==='right'?a.right+gap:align==='end'?a.right-b.width:a.left
  if(place==='bottom'&&top+b.height>v-8&&a.top-b.height-gap>8)top=a.top-b.height-gap
  if(place==='top'&&top<8)top=Math.min(a.bottom+gap,v-b.height-8)
  el.style.top=clamp(top,8,Math.max(8,v-b.height-8))+'px';el.style.left=clamp(left,8,Math.max(8,w-b.width-8))+'px'
 },close(){if(open!==h)return;open=null;off();el.remove();veil?.remove();h.anchor.setAttribute?.('aria-expanded','false');onclose?.()}}
 const veil=sheet?make(html`<div class="veil" popover="manual"></div>`):null
 if(veil){host.insertBefore(veil,el);veil.showPopover();veil.onclick=()=>h.close()}
 const outside=e=>{if(!el.contains(e.target)&&!(h.anchor.contains?.(e.target)))h.close()}
 const key=e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();h.close();h.anchor.focus?.()}
  if(!['ArrowDown','ArrowUp'].includes(e.key)||!el.classList.contains('menu')||/^(?:SELECT|INPUT)$/.test(e.target.tagName))return
  const items=$$('button:not([disabled])',el);if(!items.length)return
  e.preventDefault();const i=items.indexOf(document.activeElement);items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
 }
 const off=()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);removeEventListener('resize',h.close)}
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true)
 if(!sheet)addEventListener('resize',h.close)
 open=h;el.showPopover();h.place();anchor.setAttribute?.('aria-expanded','true')
 return h
}
// Items: [icon, label, fn, {danger, hint, on, off}] or '-' for a divider.
export function menu(anchor,items,{align='start',place='bottom',head=none,title}={}){
 const rows=items.filter(Boolean),h=pop(anchor,html`${head}<div role="menu">${rows.map((r,i)=>r==='-'?html`<hr>`:html`<button type="button" role="menuitem" class="${r[3]?.danger?'danger':''}" data-i="${i}" ${flag('disabled',r[3]?.off)}>${typeof r[0]==='string'?icon(r[0],17):r[0]}<span>${r[1]}${r[3]?.hint?html`<small>${r[3].hint}</small>`:none}</span>${r[3]?.on?icon('check',16):none}</button>`)}</div>`,{align,place,cls:'menu',title})
 if(!h)return null
 h.el.addEventListener('click',async e=>{const b=e.target.closest('[data-i]');if(!b)return;h.close();try{await rows[b.dataset.i][2]()}catch(err){fault(err)}})
 return h
}
