/* app-guard.js — 2026-12-10 上線環境的防呆(只在外殼 index.html 載入,排在 shell-extras.js 之後)
   1) 返回鍵/返回手勢:遊戲中按返回先問「要離開遊戲嗎?」,不會一滑就整個不見。首頁不攔。
   2) 錯誤紀錄:程式錯誤、圖片載入失敗記在既有的匿名遊玩紀錄(memoryMazeStats.log,最多 60 筆,只存在這台裝置),
      設定 →「匯出遊玩紀錄」就能看到機型、哪個畫面、什麼錯誤。
   3) 聽力房(房 4):第一次進入時提醒開聲音,附「試聽」鈕(iPad/iPhone 靜音鍵開著時網頁聲音會完全聽不到)。
   4) 手機觸控:各頁框關掉長按選字、雙擊縮放、下拉重新整理。
   5) Service Worker(sw.js):只在正式網址(https)啟用,第二次開啟時圖片直接從裝置讀。 */
(() => {
  'use strict';
  if (window.top !== window) return;
  const doc = document, $ = s => doc.querySelector(s);
  const where = () => (window.SoundKit && SoundKit.current) || (($('.screen.active') || {}).id || '').replace('screen-', '') || 'other';

  /* ---- 2 錯誤紀錄 ---- */
  const KEY = 'memoryMazeStats', mem = [];
  function log(kind, msg) {
    if (mem.length >= 60) return;
    const row = { t: new Date().toISOString(), at: where(), kind, msg: String(msg || '').slice(0, 300), view: innerWidth + 'x' + innerHeight };
    mem.push(row);
    const S = window.MemoryMazeStats; if (S && S.addLog) S.addLog(row, navigator.userAgent);
  }
  if (window.MemoryMazeStats) MemoryMazeStats.log = log;
  const hooked = new WeakSet();
  const touch = !!(window.ViewportFit && ViewportFit.touch);
  function hook(w) {
    let d; try { d = w.document; } catch (e) { return; }
    if (!d || !d.documentElement || hooked.has(d)) return; hooked.add(d);
    w.addEventListener('error', e => {
      const t = e.target;
      if (t && t.tagName) { if (/^(IMG|SCRIPT|LINK|AUDIO|VIDEO)$/.test(t.tagName)) log('resource', t.currentSrc || t.src || t.href); }
      else log('js', (e.message || '') + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0));
    }, true);
    w.addEventListener('unhandledrejection', e => log('promise', e.reason && (e.reason.message || e.reason)));
    /* ---- 4 觸控 ---- */
    if (touch && w !== window) {
      const st = d.createElement('style');
      st.textContent = 'html,body{overscroll-behavior:none}body{touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}input,textarea{-webkit-user-select:text;user-select:text}'
        + '*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}'   /* 手機省電:背景模糊很吃 GPU,關掉(底色仍在) */
        + '@media (orientation:landscape){html,body{overflow:hidden}}';   /* 橫放時鎖住頁面拖移,避免畫面被拖歪 */
      (d.head || d.documentElement).appendChild(st);
    }
    /* ---- 3 聽力房 ---- */
    if (/\/room4-hearing\//.test(w.location.pathname)) soundHint(w);
  }
  function walk(w) { hook(w); for (let i = 0; i < w.frames.length; i++) { try { if (w.frames[i].document) walk(w.frames[i]); } catch (e) { } } }
  setInterval(() => walk(window), 1000); walk(window);

  const css = doc.createElement('style');
  css.textContent = '.ag-sound{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:2147482900;display:flex;align-items:center;gap:12px;width:max-content;max-width:94vw;padding:10px 14px;border:3px solid #d9a441;border-radius:12px;background:#1c2340;color:#fff3c4;font:800 17px/1.5 "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;box-shadow:0 0 0 3px #0b1426,0 8px 20px #0008}' +
    '.ag-sound button{flex:none;min-width:72px;min-height:44px;border:2px solid #d9a441;border-radius:8px;background:#2e3a6c;color:#fff3c4;font:inherit;cursor:pointer}';
  doc.head.appendChild(css);
  let hinted = false;
  function soundHint(w) {
    if (hinted) return; hinted = true;
    const b = doc.createElement('div'); b.className = 'ag-sound'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>🔊 這間房要用聽的:請打開聲音、關掉靜音鍵</span><button type="button" data-a="test">試聽</button><button type="button" data-a="ok">知道了</button>';
    b.addEventListener('click', e => {
      const a = e.target.dataset.a;
      if (a === 'test') { try { SoundKit.sfx('success'); } catch (er) { } }
      if (a === 'ok') b.remove();
    });
    doc.body.appendChild(b);
    const t0 = Date.now(), iv = setInterval(() => { if (Date.now() - t0 > 25000 || !b.isConnected || !(w.frameElement && w.frameElement.getClientRects().length && doc.getElementById('screen-map').classList.contains('active'))) { clearInterval(iv); b.remove(); } }, 400);
  }

  /* ---- 4b 小遊戲進行中「物品」鈕會隱藏:外殼的小圖示鈕就退回左下角,不擋題目(樣式在 touch-fit.css) ---- */
  if (touch) setInterval(() => {
    let gd = null; try { gd = doc.getElementById('integrated-game-frame').contentDocument; } catch (e) { }
    const on = !!gd && [...gd.querySelectorAll('[data-achievement-host]')].some(h => { const b = h.shadowRoot && h.shadowRoot.querySelector('.as-button'); return b && b.getClientRects().length && !b.hidden; });
    doc.body.dataset.itemsBtn = on ? '1' : '0';
  }, 300);

  /* ---- 1 返回鍵 ---- */
  let armed = false, asking = false;
  const onHome = () => !!$('#screen-home.active') && !$('.entrance-story,.awakening-story');
  const arm = () => { if (armed || onHome()) return; armed = true; try { history.pushState({ mm: 1 }, ''); } catch (e) { armed = false; } };
  /* 瀏覽器只承認「使用者操作過之後」加進去的紀錄,所以跟著觸控/按鍵補上 */
  const bound = new WeakSet();
  const bind = w => { let d; try { d = w.document; } catch (e) { return; } if (d && !bound.has(d)) { bound.add(d); ['pointerup', 'keyup'].forEach(n => d.addEventListener(n, () => setTimeout(arm, 0), { capture: true, passive: true })); } for (let i = 0; i < w.frames.length; i++) bind(w.frames[i]); };
  setInterval(() => bind(window), 1500); bind(window);
  addEventListener('popstate', () => {
    if (!armed) return; armed = false;
    if (onHome()) { history.back(); return; }      /* 已在首頁:照玩家的意思離開 */
    arm();
    if (asking) return; asking = true;
    const d = doc.createElement('dialog'); d.className = 'app-dialog';
    d.innerHTML = '<h2>要離開遊戲嗎?</h2><p>離開或重新整理網頁後,目前的遊戲進度會清空。</p><div class="dialog-actions"><button class="primary-button" data-a="stay">繼續玩</button> <button class="soft-button" data-a="leave">離開</button></div>';
    d.addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      d.close(); if (a === 'leave') { armed = false; history.go(-2); }
    });
    d.addEventListener('close', () => { asking = false; d.remove(); });
    doc.body.appendChild(d); d.showModal();
  });

  /* ---- 6 手機:玩的時候不讓螢幕自動休眠(休眠會讓聲音被系統暫停、回來後常常沒聲音) ---- */
  if (touch && navigator.wakeLock) {
    let lock = null;
    const hold = () => { if (lock || doc.hidden) return; navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }).catch(() => { }); };
    ['pointerup', 'touchend'].forEach(n => doc.addEventListener(n, hold, { passive: true }));
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) hold(); });
  }

  /* ---- 7 診斷:網址後面加 ?debug=1,畫面上方即時顯示各層尺寸(手機畫面異常時截圖給開發者) ---- */
  if (/[?&]debug=1\b/.test(location.search)) addEventListener('load', () => {
    const box = doc.createElement('pre');
    box.style.cssText = 'position:fixed;left:50%;top:2px;transform:translateX(-50%) scale(var(--dbg,1));transform-origin:top center;z-index:2147483600;margin:0;padding:4px 8px;background:#000d;color:#7cfc9a;font:12px/1.3 monospace;pointer-events:none;white-space:pre';
    doc.body.appendChild(box);
    const probe = doc.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    doc.body.appendChild(probe);
    const sz = w => { try { return Math.round(w.innerWidth) + 'x' + Math.round(w.innerHeight); } catch (e) { return '?'; } };
    const tick = () => {
      const vv = window.visualViewport, ps = getComputedStyle(probe), L = [];
      L.push('inner ' + sz(window) + ' screen ' + screen.width + 'x' + screen.height + ' dpr ' + devicePixelRatio + ' ' + (UAIOS() ? 'iOS' : 'other') + (/CriOS/.test(navigator.userAgent) ? '/Chrome' : ''));
      L.push('visual ' + (vv ? Math.round(vv.width) + 'x' + Math.round(vv.height) + ' scale ' + vv.scale.toFixed(3) : '-') + ' | meta ' + ((doc.querySelector('meta[name=viewport]') || {}).content || '-'));
      L.push('safe T' + ps.paddingTop + ' R' + ps.paddingRight + ' B' + ps.paddingBottom + ' L' + ps.paddingLeft + ' | frameScale ' + (window.ViewportFit ? ViewportFit.frameScale.toFixed(3) : '-') + ' | ' + (matchMedia('(orientation:portrait)').matches ? 'portrait' : 'landscape'));
      const U = ['100vh', '100dvh', '100svh', '100lvh'].map(u => { const d = doc.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1px;visibility:hidden;height:' + u; doc.body.appendChild(d); const h = d.offsetHeight; d.remove(); return u.slice(3) + '=' + h; });
      L.push('units ' + U.join(' ') + ' | shell ' + ['.app-shell', '#integrated-game-frame'].map(q => { const e = doc.querySelector(q), r = e && e.getBoundingClientRect(); return q.replace('#integrated-game-frame', 'frame') + ' ' + (r ? Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) : '-'); }).join(' | '));
      const walk = (w, path, depth) => {
        for (let i = 0; i < w.frames.length && depth < 4; i++) {
          let f, fe; try { f = w.frames[i]; fe = f.frameElement; } catch (e) { continue; }
          if (!fe || !fe.getClientRects().length) continue;
          const r = fe.getBoundingClientRect(), src = (fe.getAttribute('src') || '').split('?')[0].split('/').slice(-2).join('/');
          let z = ''; try { z = f.document.documentElement.style.getPropertyValue('--r1-z'); } catch (e) { }
          L.push(path + '> ' + src + ' box ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' inner ' + sz(f) + (z ? ' r1z ' + z : ''));
          walk(f, path + '  ', depth + 1);
        }
      };
      walk(window, '', 0);
      box.textContent = L.join('\n');
    };
    const UAIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setInterval(tick, 700); tick();
  });

  /* ---- 5 Service Worker ---- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || /[?&]sw=1\b/.test(location.search)))
    addEventListener('load', () => setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => { }), 1500));
})();
