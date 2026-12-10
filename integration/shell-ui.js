/* 外殼通用 UI：全螢幕切換鈕（BUG-003 / ART-001）與直立手機「請轉橫向」提示（BUG-005 / ART-003）。
   按鈕放在 iframe 之外的最上層，首頁、角色建立、遊戲、片尾都可使用。 */
(()=>{
  const root=document.documentElement;
  const canFs=!!(root.requestFullscreen||root.webkitRequestFullscreen);
  const fsElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;

  if(canFs){
    const btn=document.createElement('button');
    btn.id='shell-fullscreen';btn.className='shell-fullscreen';btn.type='button';
    const img=document.createElement('img');img.alt='';img.draggable=false;btn.appendChild(img);
    const sync=()=>{
      const on=!!fsElement();
      img.src=`assets/ui-shell/icon-fullscreen-${on?'exit':'enter'}.png`;
      const label=on?'離開全螢幕':'進入全螢幕';
      btn.setAttribute('aria-label',label);btn.title=label;btn.setAttribute('aria-pressed',String(on));
    };
    btn.onclick=()=>{
      try{
        const p=fsElement()?(document.exitFullscreen||document.webkitExitFullscreen).call(document):(root.requestFullscreen||root.webkitRequestFullscreen).call(root);
        if(p&&p.catch)p.catch(()=>{});
      }catch(e){}
    };
    document.addEventListener('fullscreenchange',sync);document.addEventListener('webkitfullscreenchange',sync);
    sync();document.body.appendChild(btn);
  }

  /* iPhone / 部分瀏覽器沒有網頁全螢幕功能:同一顆按鈕改成教玩家「加到主畫面」,從主畫面開啟就是全螢幕(沒有網址列) */
  const standalone=window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches||navigator.standalone===true;
  if(!canFs&&!standalone){
    const btn=document.createElement('button');
    btn.id='shell-fullscreen';btn.className='shell-fullscreen';btn.type='button';
    const img=document.createElement('img');img.alt='';img.draggable=false;img.src='assets/ui-shell/icon-fullscreen-enter.png';btn.appendChild(img);
    btn.setAttribute('aria-label','如何全螢幕');btn.title='如何全螢幕';
    let deferred=null;
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;});
    btn.onclick=()=>{
      if(deferred){deferred.prompt();deferred=null;return;}
      const d=document.createElement('dialog');d.className='app-dialog';
      const ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),inChrome=/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
      if(ios&&inChrome){
        d.innerHTML='<h2>想要全螢幕玩嗎?</h2><p>iPhone / iPad 的 Chrome 沒有全螢幕功能(這是 iOS 的限制)。</p><p>請改用 <b>Safari</b> 開啟本頁,再點下方「分享」圖示 →「加入主畫面」,之後從主畫面圖示開啟,就是沒有網址列的全螢幕。</p><div class="dialog-actions"><button class="soft-button" type="button" data-a="copy">複製網址</button> <button class="primary-button" type="button" data-a="ok">知道了</button></div>';
        d.addEventListener('click',e=>{const a=e.target.dataset&&e.target.dataset.a;if(a==='copy'){try{navigator.clipboard.writeText(location.href.split('#')[0]);e.target.textContent='已複製,請到 Safari 貼上';}catch(er){e.target.textContent=location.href;}}if(a==='ok')d.close();});
        d.addEventListener('close',()=>d.remove());document.body.appendChild(d);d.showModal();return;
      }
      d.innerHTML='<h2>想要全螢幕玩嗎?</h2><p>這個瀏覽器不能直接切換全螢幕。請這樣做:</p><p><b>iPhone / iPad(Safari)</b>:點下方「分享」圖示 →「加入主畫面」,之後從主畫面的圖示開啟遊戲,就是沒有網址列的全螢幕。</p><p><b>Android(Chrome)</b>:點右上角「⋮」→「加到主畫面」或「安裝應用程式」。</p><div class="dialog-actions"><button class="primary-button" type="button">知道了</button></div>';
      d.querySelector('button').onclick=()=>d.close();
      d.addEventListener('close',()=>d.remove());
      document.body.appendChild(d);d.showModal();
    };
    document.body.appendChild(btn);
  }

  /* 直立小螢幕提示：只提醒，可按「仍要繼續」關閉，本次開啟網頁期間不再出現 */
  const mq=window.matchMedia('(orientation:portrait) and (max-width:700px)');
  let dismissed=false;
  const hint=document.createElement('div');
  hint.id='rotate-hint';hint.className='rotate-hint';hint.hidden=true;hint.setAttribute('role','dialog');hint.setAttribute('aria-modal','true');hint.setAttribute('aria-label','請將裝置轉成橫向');
  hint.innerHTML='<div class="rotate-hint-card"><img src="assets/ui-shell/icon-rotate-device.png" alt="" draggable="false"><p>請將裝置轉成橫向</p><small>橫向畫面才能完整玩遊戲</small><button type="button" class="soft-button">仍要繼續</button></div>';
  document.body.appendChild(hint);
  /* 43 號(2026-11-28):直立手機時頁面會被撐成約 945×2046、提示跑到畫面外 → 提示出現時先把遊戲畫面收起來(不佔版面),轉回橫向或按「仍要繼續」就恢復 */
  const update=()=>{hint.hidden=dismissed||!mq.matches;document.documentElement.classList.toggle('rotate-hint-on',!hint.hidden)};
  hint.querySelector('button').onclick=()=>{dismissed=true;update()};
  (mq.addEventListener?mq.addEventListener('change',update):mq.addListener(update));
  update();
})();
