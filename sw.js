const CACHE='leaf-offline-v11';
const CORE=['./','./index.html','./styles.css','./app.js','./pdf-viewer.js','./manifest.webmanifest','./vendor/pdfjs/assets.json'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const oldCaches=await caches.keys();
  await Promise.all(oldCaches.filter(name=>name.startsWith('leaf-offline-')&&name!==CACHE).map(name=>caches.delete(name)));
  const assets=await fetch('./vendor/pdfjs/assets.json').then(response=>{if(!response.ok)throw new Error('PDF viewer assets are unavailable');return response.json()});
  const cache=await caches.open(CACHE);
  await cache.addAll([...CORE,...assets]);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).pathname.startsWith('/api/'))return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request).then(response=>{
    if(new URL(event.request.url).origin===location.origin){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}
    return response;
  }).catch(()=>caches.match('./index.html'))));
});
