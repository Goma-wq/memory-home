/* sw.js — 2026-12-10 裝置端快取
   - 圖片、音樂:先用裝置上的;存超過 1 天的,用完後在背景跟伺服器核對(沒變只花很小的流量)。
   - 網頁、程式、樣式:一律先問伺服器(改版立刻生效),連不上時才用裝置上的舊版。
   - 換了圖想讓所有人立刻看到新圖:把 VERSION 改掉再上傳,舊快取會整批清掉。 */
const VERSION = '20261212-1', CACHE = 'memory-maze-' + VERSION, DAY = 864e5;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('memory-maze-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function save(req, res) {
  if (!res || res.status !== 200 || res.type !== 'basic') return;
  try { await (await caches.open(CACHE)).put(req, res); } catch (e) { /* 空間不足:不存,照常從網路讀 */ }
}
async function media(e) {
  const hit = await caches.match(e.request, { cacheName: CACHE });
  if (hit) {
    if (Date.now() - Date.parse(hit.headers.get('date') || 0) > DAY) e.waitUntil(fetch(e.request.url, { cache: 'no-cache' }).then(r => save(e.request, r)).catch(() => { }));
    return hit;
  }
  const res = await fetch(e.request); e.waitUntil(save(e.request, res.clone())); return res;
}
async function page(e) {
  try { const res = await fetch(e.request); e.waitUntil(save(e.request, res.clone())); return res; }
  catch (err) { const hit = await caches.match(e.request, { cacheName: CACHE, ignoreSearch: e.request.mode === 'navigate' }); if (hit) return hit; throw err; }
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range')) return;
  if (/\.(png|jpe?g|svg|mp3|wav)$/i.test(u.pathname)) e.respondWith(media(e));
  else if (/(\/|\.(html|js|css|json))$/i.test(u.pathname)) e.respondWith(page(e));
});
