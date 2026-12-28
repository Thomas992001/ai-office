// Shows notices while the page is closed. It keeps nothing and answers for
// nothing, so the page itself always comes fresh from the server.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('push',e=>{
 let n={};try{n=e.data.json().notification||{}}catch{}
 const count=Number(n.app_badge)
 e.waitUntil(Promise.all([
  // Browsers want something to be seen every time, whatever arrived.
  self.registration.showNotification(n.title||'AI 办公室',{body:n.body||'打开查看',lang:'zh-CN',icon:'/icon-192.png',badge:'/badge.png',...(n.tag?{tag:n.tag,renotify:true}:{}),data:{to:n.navigate||'/'}}),
  Number.isSafeInteger(count)?navigator.setAppBadge?.(count).catch(()=>{}):null
 ]))
})
self.addEventListener('notificationclick',e=>{
 e.notification.close()
 const spot=new URL(e.notification.data?.to||'/',location.origin).hash
 e.waitUntil((async()=>{
  // The page that is open already goes there. It keeps drafts and position.
  const pages=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>new URL(c.url).pathname==='/')
  const page=pages.find(c=>c.focused)||pages.find(c=>c.visibilityState==='visible')||pages[0]
  if(page)try{await page.focus();page.postMessage({open:spot.slice(2)});return}catch{}
  await self.clients.openWindow('/'+spot)
 })())
})
