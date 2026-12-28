// Addresses such as #/chat/general/m/12. Back, forward and shared links all work.
import {keep,narrow} from './util.js'

export const route={view:'inbox',id:null,at:0,root:0,panel:null}
const views=new Set(['chat','own','inbox','tasks','files','meetings','people','settings'])
let hook=()=>{}
export const follow=fn=>{hook=fn;addEventListener('hashchange',()=>fn())}
export function read(){
 let parts=[];try{parts=decodeURIComponent(location.hash).replace(/^#\/?/,'').split('/')}catch{}
 const [view,id,kind,more]=parts,ok=views.has(view)
 const r={view:ok?view:'inbox',id:ok&&id||null,at:0,root:0,panel:null}
 if(r.view==='chat'&&id){
  if(kind==='m')r.at=Number(more)||0
  if(kind==='t'){r.root=Number(more)||0;r.panel=r.root?'thread':null}
  if(kind==='info')r.panel='details'
  if(!r.panel&&!narrow()&&keep.get('panel',innerWidth>=1280))r.panel='details'
 }
 return Object.assign(route,r)
}
export function go(path,{replace=false}={}){
 const h='#/'+path
 if(location.hash===h)return hook()
 if(replace){history.replaceState(null,'',h);return hook()}
 location.hash=h
}
