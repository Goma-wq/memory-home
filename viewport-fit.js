/* viewport-fit.js — 2026-12-10 手機/平板/筆電矮視窗適配(只在外殼 index.html 載入,放在 <head> 最前面)
   1) 觸控裝置:把 viewport 寬度設成遊戲的設計寬度(至少 1280×620),由瀏覽器整頁等比縮放。
      三層 iframe、滑鼠/觸控座標、vw/vh 全部自動一致,各房間的版面不用另外改。
   2) 後備(瀏覽器不理 viewport,或筆電視窗太矮/太窄):裝扮台與遊戲頁框各自用 transform 縮放,
      比例放在 window.ViewportFit.frameScale,bridge-parent.js 換算地圖小人座標時會用到。
      Android 的 Chrome 在全螢幕時會忽略 viewport 設定(遊戲按門後會自動全螢幕),所以後備縮放是必要的,不是備而不用。
   3) 直拿時維持原本寬度,讓「請轉成橫向」提示正常顯示。 */
(() => {
  'use strict';
  const MIN_W = 1280, MIN_H = 620, CHAR_W = 1180, CHAR_H = 720, FRAME_W = 1280, FRAME_H = 600;
  const root = document.documentElement, meta = document.querySelector('meta[name=viewport]');
  const touch = matchMedia('(pointer:coarse)').matches;
  const phone = touch && Math.min(screen.width, screen.height) < 600;
  if (touch) root.classList.add('mm-touch');
  if (phone) root.classList.add('mm-phone');
  const api = window.ViewportFit = { touch, phone, frameScale: 1, refit: () => fit() };
  const BASE = 'width=device-width, initial-scale=1';
  let cur = meta ? meta.content : '';
  const setMeta = c => { if (meta && c !== cur) { cur = c; meta.content = c; } };
  const size = () => ({ w: root.clientWidth || innerWidth, h: innerHeight });

  function fitMeta() {
    if (!touch) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;          /* 虛擬鍵盤開著時不重算 */
    const portrait = matchMedia('(orientation:portrait)').matches;
    if (portrait) { setMeta(BASE); return; }                        /* 直拿一律顯示「請轉成橫向」 */
    /* 裝置原本的寬度:screen 在 iOS 不會跟著轉向,所以自己依方向取長邊/短邊 */
    const dev = Math.max(screen.width, screen.height), { w, h } = size(), ratio = w / Math.max(1, h);
    const want = Math.round(Math.max(MIN_W, dev, Math.min(MIN_H * ratio, 1800)));
    setMeta('width=' + want);
  }
  function scaleBox(el, minW, minH, w, h) {
    if (!el) return 1;
    const s = Math.min(1, w / minW, h / minH);
    if (s > .995) { ['transform', 'transformOrigin', 'width', 'height', 'right', 'bottom'].forEach(k => { el.style[k] = ''; }); return 1; }
    el.style.transformOrigin = '0 0'; el.style.transform = `scale(${s})`;
    el.style.width = w / s + 'px'; el.style.height = h / s + 'px'; el.style.right = el.style.bottom = 'auto';
    return s;
  }
  /* 外殼樣式的 @media(max-width:1000px) 是舊的單欄版面;現在窄畫面改用整塊縮放,橫向時把這些規則關掉 */
  let narrow = null;
  function narrowRules(off) {
    if (!narrow) {
      narrow = [];
      for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules; } catch (e) { continue; } for (const x of rs) if (x.media && /^\(max-width:\s*1000px\)$/.test(x.media.mediaText)) narrow.push([x, x.media.mediaText]); }
    }
    narrow.forEach(([x, t]) => { const v = off ? 'not all' : t; if (x.media.mediaText !== v) x.media.mediaText = v; });
  }
  function fitBoxes() {
    const { w, h } = size(), portrait = matchMedia('(orientation:portrait)').matches;
    if (document.readyState === 'complete') narrowRules(!portrait);
    /* --mm-ui:整頁被縮小幾倍,固定大小的小按鈕就放大幾倍(手指才按得到);--mm-fs:遊戲頁框的縮放 */
    const dev = portrait ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    root.style.setProperty('--mm-ui', touch ? Math.max(1, Math.min(1.8, w / dev)).toFixed(3) : 1);
    if (portrait && w < 700) { api.frameScale = 1; root.style.setProperty('--mm-fs', 1); return; }
    scaleBox(document.getElementById('screen-character'), CHAR_W, CHAR_H, w, h);
    api.frameScale = scaleBox(document.getElementById('integrated-game-frame'), FRAME_W, FRAME_H, w, h);
    root.style.setProperty('--mm-fs', api.frameScale);
  }
  function fit() { fitMeta(); fitBoxes(); }
  let t = 0; const later = () => { clearTimeout(t); t = setTimeout(fit, 120); };
  addEventListener('resize', later);
  addEventListener('orientationchange', () => { later(); setTimeout(fit, 450); });
  document.addEventListener('focusout', later);
  document.addEventListener('DOMContentLoaded', fit);
  addEventListener('load', fit);
  fitMeta();

  /* iOS 會忽略 user-scalable=no:擋掉雙指縮放手勢(回憶館的圖片檢視器用自己的雙指縮放,不受影響) */
  if (touch) ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
})();
