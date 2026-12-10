/* stage-gate.js — 2026-12-10 載入閘門(六間房與 game/index.html 的 <head> 最前面載入,要排在 art-ui-guard.js 之前)
   規則:畫面上看得到的圖還沒載好,就先凍結這個頁框(計時器、動畫、對話打字、音訊),
   由外殼的 AssetLoader 顯示載入條;圖都好了才解凍。不再出現「圖還在載、動畫已經在跑」。
   - 只看「現在看得到、而且不是小圖示」的 <img> 與 CSS 背景;已載過的網址不重複等。
   - 120 毫秒內就好的(多半是已預載、在快取裡)不凍結也不顯示,玩家沒有感覺。
   - 凍結用 art-ui-guard.js 既有的 pause()/resume();沒有 guard 的頁框只顯示載入條。
   - 單獨開啟房間頁(沒有外殼)時不作用,行為與以前相同。 */
(() => {
  'use strict';
  if (window.__stageGate) return;
  const L = (() => { try { return window.top !== window && window.top.AssetLoader || null; } catch (e) { return null; } })();
  if (!L || !L.waitFor) return;
  /* guard 之後會換掉計時器,凍結時連我們自己的也會停,所以先留一份原生的 */
  const rawSet = window.setTimeout.bind(window);
  const MIN_AREA = 8000, GRACE = 120, seen = new Set();
  let holding = false, queued = false, scopes = new Set(), holds = 0;

  const shown = el => {
    if (!el.isConnected || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && r.width * r.height < MIN_AREA) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden';
  };
  const usable = u => /^https?:/.test(u) && !seen.has(u);
  function collect() {
    const imgs = [...document.images].filter(i => !i.complete && i.src && usable(i.currentSrc || i.src) && shown(i));
    const urls = new Set(imgs.map(i => i.currentSrc || i.src));
    for (const s of scopes) {
      if (!s.isConnected) continue;
      const list = [s, ...s.querySelectorAll('*')]; if (list.length > 2500) continue;
      for (const el of list) {
        const bg = getComputedStyle(el).backgroundImage;
        if (!bg || bg.indexOf('url(') < 0) continue;
        const us = [...bg.matchAll(/url\("([^"]+)"\)/g)].map(m => m[1]).filter(usable);
        if (us.length && shown(el)) us.forEach(u => urls.add(u));
      }
    }
    scopes.clear();
    return { imgs, urls: [...urls] };
  }
  const settled = i => i.complete ? Promise.resolve() : new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); });

  async function check() {
    queued = false;
    if (holding || !document.body) return;
    const { imgs, urls } = collect(); if (!urls.length) return;
    holding = true; let frozen = null, finished = false;
    const all = L.waitFor(urls, { label: '載入中', delay: 250, cancel: () => !window.frameElement || !window.frameElement.getClientRects().length })
      .then(() => Promise.race([Promise.all(imgs.map(settled)), new Promise(r => rawSet(r, 3000))]));
    await Promise.race([all.then(() => { finished = true; }), new Promise(r => rawSet(r, GRACE))]);
    if (!finished) { const g = window.__auGuard; if (g && !g.isPaused()) { g.pause(); frozen = g; holds++; } }
    try { await all; } catch (e) { }
    urls.forEach(u => seen.add(u));
    if (frozen) frozen.resume();
    holding = false;
    later();      /* 等待期間又換了圖的話再檢查一次 */
  }
  function later() { if (queued) return; queued = true; rawSet(check, 30); }

  const start = () => {
    scopes.add(document.body); check();
    new MutationObserver(ms => {
      let hit = false;
      for (const m of ms) {
        if (m.type === 'childList') { for (const n of m.addedNodes) if (n.nodeType === 1 && n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT') { scopes.add(n); hit = true; } }
        else if (m.attributeName === 'src') hit = true;
        else if (m.target !== document.body && m.target !== document.documentElement) { scopes.add(m.target); hit = true; }
      }
      if (hit) later();
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'hidden', 'open', 'class'] });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.__stageGate = { check, stats: () => ({ holding, holds, seen: seen.size }) };
})();
