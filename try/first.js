// Runs before everything else. It chooses the language, and because the sample room
// starts anew with every visit, it forgets what an earlier one left behind.
(()=>{
 const page=document.documentElement,asked=/^\?(zh|en)$/.exec(location.search)?.[1]
 let want=asked||(/^zh/.test(navigator.language)?'zh':'en')
 try{
  if(asked)localStorage.setItem('room.lang',JSON.stringify(asked))
  want=JSON.parse(localStorage.getItem('room.lang'))||want
  for(const k of Object.keys(localStorage))if(k.startsWith('room.')&&!/\.(?:lang|theme|size|feed|enter)$/.test(k))localStorage.removeItem(k)
 }catch{}
 if(asked)history.replaceState(null,'',location.pathname+location.hash)
 page.lang=want==='zh'?'zh-Hans':want
 // What only one language needs is on its way before the page asks for it.
 for(const f of want==='zh'?['week.zh.js']:['week.en.js','en.js','../server.en.mjs','../demo.en.mjs']){const l=document.createElement('link');l.rel='modulepreload';l.href=f;document.head.append(l)}
 // A browser loads no modules from a folder on the computer.
 if(location.protocol==='file:')addEventListener('DOMContentLoaded',()=>{
  const p=document.createElement('p');p.textContent=want==='zh'?'试玩要从网上打开。在下载好的文件夹里，双击 Open.cmd 就能开一个真的。':'The trial has to be opened from the web. In the folder you have downloaded, Open.cmd starts a real room.'
  document.querySelector('.splash').append(p)
 })
})()
