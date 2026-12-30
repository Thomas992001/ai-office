// Runs before the first paint, so a dark page never flashes white.
(()=>{
 const dark=matchMedia('(prefers-color-scheme:dark)'),small=matchMedia('(max-width:819px)')
 const read=k=>{try{return JSON.parse(localStorage.getItem('room.'+k))}catch{return null}}
 const apply=()=>{
  const want=read('theme')||'system',night=want==='dark'||(want==='system'&&dark.matches),feed=read('feed')||'auto',root=document.documentElement
  root.dataset.theme=night?'dark':'light'
  root.dataset.size=read('size')||'normal'
  root.dataset.bubbles=feed==='bubble'||(feed==='auto'&&small.matches)?'on':'off'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',small.matches?night?'#181d27':'#ffffff':night?'#10141b':'#edf0f5')
 }
 // The language has to be known before the page is built from it.
 const own=read('lang'),page=document.documentElement
 if(/^[a-z]{2}$/.test(own))page.lang=own==='zh'?'zh-Hans':own
 if(!/^zh/.test(page.lang)){const l=document.createElement('link');l.rel='modulepreload';l.href=new URL(page.lang.slice(0,2)+'.js',document.currentScript.src);document.head.append(l)}
 apply();dark.addEventListener('change',apply);small.addEventListener('change',apply);window.roomTheme=apply
})()
