const prefix='forest-lexicon-v', cacheId=prefix+'3';
const files=['./','./index.html','./pc.html','./mobile.html','./assets/forest.webp','./assets/icon.svg','./assets/open.png','./assets/icon-192.png','./assets/icon-512.png','./assets/apple-touch-icon.png','./assets/pretendard.woff2','./style.css','./icons.js','./app.js','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheId);
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const id of await caches.keys())if(id.startsWith(prefix)&&id!==cacheId)await caches.delete(id);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
  e.respondWith((async()=>{
    const cache=await caches.open(cacheId);
    const saved=await cache.match(req,{ignoreSearch:true});
    return saved||fetch(req);
  })());
});
