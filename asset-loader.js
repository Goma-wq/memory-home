/* 2026-11-28(43 號)上線前載入效能:圖片排隊下載。
   以前首頁一打開就同時下載約 40 MB(三種體型的行走服裝、裝扮台人物、片尾長者…),首頁背景要跟它們搶頻寬。
   現在:首頁的圖由瀏覽器照常載入;其餘的圖排隊,首頁畫好後才依「接下來最快會用到」的順序,同時最多下載 4 張。
   - 網址完全不改(含 ?v=),所以跟正式使用時是同一個快取。
   - 正在用到的圖(need)會插隊到最前面,不必等排隊。
   - 2026-12-10:畫面開始前一律用 waitFor 等圖載好(載入閘門),進房前等 roomCritical(n),進房後 enterRoom(n) 背景下載該房其餘的圖。
   - 單張逾時 30 秒重試,最多 3 次;都失敗就回報錯誤(呼叫端原本就有退路,遊戲不會卡住)。 */
window.AssetLoader = (() => {
  const TOUCH = !!(window.ViewportFit && ViewportFit.touch);
  const MAX = 4, TIMEOUT = 30000, TRIES = 3;
  /* 數字越小越先下載。intro0 = 片頭第一個畫面 */
  const PRIO = { now: 0, intro0: 1, intro: 2, introhall: 3, atlas: 4, walk: 5, inroom: 5.5, room: 6, ending: 7 };
  const dead = new Set();   /* 重試 3 次仍失敗的圖 */
  const boosted = new Set(), jobs = new Map(), queue = [];
  let active = 0, released = false, loaded = 0;
  const abs = u => new URL(u, document.baseURI).href;
  const prio = g => boosted.has(g) ? 0 : (PRIO[g] ?? PRIO[g.split("-")[0]] ?? 6);

  /* 遊戲或房間的頁框正在載入:背景下載(裝扮、房間、片尾)先讓路,把頻寬留給玩家正在等的畫面(最多讓 60 秒) */
  let busyAt = 0;
  function frameBusy() {
    let b = false;
    const walk = d => { for (const f of d.querySelectorAll("iframe")) { const u = f.getAttribute("src"); if (!u || u === "about:blank") continue; const c = f.contentDocument; if (!c) continue; if (c.readyState !== "complete") b = true; walk(c); } };
    try { walk(document); } catch (e) { }
    if (!b) { busyAt = 0; return false; }
    if (!busyAt) busyAt = Date.now();
    return Date.now() - busyAt < 60000;
  }
  setInterval(() => { if (queue.length && active < MAX) pump(); }, 500);

  function pump() {
    while (active < MAX && queue.length) {
      let best = -1, bp = 1e9;
      for (let i = 0; i < queue.length; i++) { const p = prio(queue[i].group); if (p < bp) { bp = p; best = i; } }
      if (bp > 0 && !released) return;          // 背景下載等首頁畫好
      if (bp >= 4 && frameBusy()) return;
      const j = queue.splice(best, 1)[0]; active++;
      fetchImg(j.url, j.group).then(j.resolve, e => { jobs.delete(j.url); dead.add(j.url); j.reject(e); })
        .finally(() => { active--; loaded++; j.done = true; setTimeout(() => { j.promise = null; }, 0); pump(); });   /* 不留著圖(手機記憶體);之後再要就從瀏覽器快取拿 */
    }
  }
  function fetchImg(url, group) {
    return new Promise((resolve, reject) => {
      let n = 0;
      const go = () => {
        n++;
        const im = new Image(); let over = false;
        const t = setTimeout(() => { over = true; im.src = ""; retry(new Error("逾時:" + url)); }, TIMEOUT);
        im.onload = () => { if (over) return; clearTimeout(t); Promise.resolve(im.decode && !(TOUCH && prio(group || 'now') >= PRIO.room) ? im.decode() : 0).catch(() => { }).then(() => resolve(im)); };
        im.onerror = () => { if (over) return; clearTimeout(t); retry(new Error("載入失敗:" + url)); };
        im.src = url;
      };
      const retry = e => n < TRIES ? setTimeout(go, 600 * n) : reject(e);
      go();
    });
  }
  /* 取得一張圖(已解碼的 <img>)。同一網址只下載一次;group 用來排先後。 */
  function img(url, group = "now") {
    const u = abs(url);
    let j = jobs.get(u);
    if (j) {
      if (j.done && !j.promise) return fetchImg(u);
      if (!j.done && prio(group) < prio(j.group)) { j.group = group; pump(); }
      return j.promise;
    }
    j = { url: u, group, done: false };
    j.promise = new Promise((res, rej) => { j.resolve = res; j.reject = rej; });
    jobs.set(u, j); queue.push(j); pump();
    return j.promise;
  }
  const prefetch = (urls, group) => Promise.all(urls.map(u => img(u, group).catch(() => null)));
  /* 某一組現在就要用:插隊 */
  function need(group) { boosted.add(group); pump(); }
  function release() { if (released) return; released = true; pump(); }
  /* 某些網址下載進度(0~1),給載入畫面用 */
  function progress(urls) {
    const list = urls.map(abs); if (!list.length) return 1;
    return list.filter(u => { const j = jobs.get(u); return j && j.done; }).length / list.length;
  }

  /* 載入閘門(2026-12-10 改寫):這個畫面要用的圖「全部載好並解碼」才 resolve,不再等 8 秒就硬播。
     - delay 毫秒內就好:不顯示任何東西。
     - 超過 patience 還沒好:出現「先繼續」,由玩家決定要不要等。
     - 下載失敗(已自動重試 3 次):出現「重試」「先繼續」,8 秒沒有人按就自動繼續,不會卡死。
     - 玩家放棄等待或失敗過的圖記在 gaveUp,之後不再為它擋畫面。
     - cancel():回傳 true 就立刻結束等待(例如玩家按了跳過)。 */
  let box = null, hideT = 0, held = [];
  let asked = false;
  const gaveUp = new Set(), waits = new Set();
  const hold = ims => { held.push(...ims); if (held.length > 24) held = held.slice(-24); };   /* 留住剛解碼的圖,畫面貼上時不必重新解碼 */
  const css = () => {
    if (document.getElementById("al-css")) return;
    const st = document.createElement("style"); st.id = "al-css";
    st.textContent = '.al-loading{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:#050b18d9}.al-loading[hidden]{display:none}' +
      '.al-card{min-width:280px;max-width:88vw;padding:18px 26px;background:#0d1b31;border:3px solid #c89443;box-shadow:0 0 0 3px #050b18,0 10px 30px #0008;text-align:center;color:#fff0c0;font-family:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}' +
      '.al-label{margin:0 0 12px;font-size:20px;font-weight:700;letter-spacing:.08em}.al-bar{height:14px;border:2px solid #c89443;background:#050b18;padding:2px}.al-bar i{display:block;height:100%;width:0;background:repeating-linear-gradient(90deg,#f4bb4f 0 10px,#e0a23c 10px 12px);transition:width .2s}' +
      '.al-pct{display:block;margin-top:8px;font-size:14px;opacity:.85}.al-acts{display:flex;gap:12px;justify-content:center;margin-top:14px}.al-acts[hidden]{display:none}' +
      '.al-acts button{min-width:104px;min-height:48px;padding:6px 16px;border:3px solid #c89443;background:#1b3358;color:#fff0c0;font:inherit;font-size:18px;font-weight:700;cursor:pointer}.al-acts button[hidden]{display:none}';
    document.head.appendChild(st);
  };
  function render() {
    const w = [...waits].filter(x => x.visible).pop();
    if (!w) { if (box && !box.hidden) { clearTimeout(hideT); hideT = setTimeout(() => { if (![...waits].some(x => x.visible)) box.hidden = true; }, 120); } return; }
    css(); clearTimeout(hideT);
    if (!box) {
      box = document.createElement("div"); box.className = "al-loading"; box.setAttribute("role", "status");
      box.innerHTML = '<div class="al-card"><p class="al-label"></p><div class="al-bar"><i></i></div><small class="al-pct"></small><div class="al-acts" hidden><button type="button" class="al-retry">重試</button><button type="button" class="al-go">先繼續</button><button type="button" class="al-skip">跳過</button></div></div>';
      document.body.appendChild(box);
      ["pointerdown", "click", "keydown"].forEach(n => box.addEventListener(n, e => e.stopPropagation()));
      box.querySelector(".al-retry").onclick = () => box._w && box._w.retry();
      box.querySelector(".al-skip").onclick = () => box._w && box._w.onSkip && box._w.onSkip();
      box.querySelector(".al-go").onclick = () => box._w && box._w.skip();
    }
    box._w = w; box.hidden = false;
    const p = Math.round(progress(w.urls) * 100);
    box.querySelector(".al-label").textContent = w.failed ? "網路不穩,有圖片沒載到" : w.slow ? "網路有點慢,請再等一下" : w.label;
    box.querySelector(".al-bar i").style.width = p + "%"; box.querySelector(".al-pct").textContent = p + "%";
    box.querySelector(".al-acts").hidden = !(w.slow || w.failed || w.onSkip); box.querySelector(".al-go").hidden = !(w.slow || w.failed); box.querySelector(".al-skip").hidden = !w.onSkip; box.querySelector(".al-retry").hidden = !w.failed;
  }
  function waitFor(urls, { group = "now", label = "載入中", delay = 500, patience = 20000, cancel = null, onSkip = null } = {}) {
    urls = [...new Set(urls.filter(Boolean).map(abs))].filter(u => !gaveUp.has(u) && !(asked && dead.has(u)));
    if (!urls.length) return Promise.resolve();
    return new Promise(done => {
      const t0 = performance.now(); let over = false, run = 0, failT = 0;
      const w = { urls, label, onSkip, visible: false, slow: false, failed: false, retry() { asked = false; dead.clear(); w.failed = false; clearTimeout(failT); attempt(); render(); }, skip() { if (w.failed) asked = true; urls.forEach(u => { const j = jobs.get(u); if (!j || !j.done) gaveUp.add(u); }); finish(); } };
      const finish = () => { if (over) return; over = true; clearInterval(tick); clearTimeout(failT); waits.delete(w); render(); done(); };
      const attempt = () => {
        const k = ++run;
        Promise.all(urls.map(u => img(u, group).then(im => im, () => null))).then(ims => {
          if (over || k !== run) return;
          if (ims.every(Boolean)) { hold(ims); finish(); return; }
          if (asked) { w.skip(); } else { w.failed = true; w.visible = true; render(); failT = setTimeout(w.skip, 8000); }   /* 已經問過一次就不再每個畫面都問 */
          try { const bad = urls.filter((u, i) => !ims[i]); window.MemoryMazeStats && MemoryMazeStats.log && MemoryMazeStats.log("image", bad.slice(0, 3).join(" ")); } catch (e) { }
        });
      };
      const tick = setInterval(() => {
        try { if (cancel && cancel()) return finish(); } catch (e) { }
        const ms = performance.now() - t0;
        if (ms > delay) w.visible = true; if (ms > patience) w.slow = true;
        if (w.visible) render();
      }, 120);
      waits.add(w); attempt();
    });
  }

  /* 背景預載順序:片頭(門口 → 角色 → 大廳)→ 裝扮台人物 → 三種體型行走服裝 → 房 1;進地圖後房 2~6;進房間 7 後再預載片尾 */
  const E3 = "assets/ending/v3/ending-v3-", ENDING = [
    ...["think", "mirror", "hospital", "surgery", "dress", "temple"].flatMap(f => [E3 + f + "-a.png", E3 + f + "-b.png"]),
    "game/room2-action/assets/room2-main.png", E3 + "hall.png", E3 + "door-left.png", E3 + "door-right.png", E3 + "newyear.png",
    ...["1", "2", "3"].flatMap(n => [E3 + "elder" + n + "-run.png", E3 + "elder" + n + "-cheer.png"]), E3 + "banner.png"];
  /* 房間的大圖(實測各房進入時下載、30 KB 以上的圖;網址與房間頁框裡用的完全相同)。
     房 1 最大(約 22 MB,10 Mbps 要等 16 秒),在片頭/裝扮台期間背景先下載;房 2~6 等進到地圖再下載。
     清單只影響「先下載」,房間改圖後清單沒跟上也不會出錯(只是那張圖回到進房才下載)。 */
  const G = "game/", AF = G + "assets/art-final/", R1 = G + "room1-v8/assets/";
  const ROOM1 = [AF + "rooms/room1-vision-rest.png", R1 + "scene-dining.png", AF + "npc/npc1-chat.png", AF + "npc/npc1-talk.png", AF + "npc/npc1-remind.png",
    ...["cataract-assessment-home", "cane-room-topdown-clean", "cane-water-spill", "cane-rug-curled-clean", "safety-story-01", "macular-story-01", "presbyopia-story-01", "cataract-story-01"].map(f => R1 + f + ".png")];
  /* 進房前一定要載好的圖(背景、該房老人、玩家人物);房 1 的見上面 ROOM1 */
  const CRIT = {
    1: [AF + "rooms/room1-vision-rest.png", AF + "npc/npc1-chat.png", AF + "npc/npc1-talk.png", AF + "npc/npc1-remind.png"],
    2: [AF + "rooms/room2-mobility-bathroom.png", AF + "npc/npc2-chat.png", AF + "npc/npc2-remind.png"],
    3: [AF + "rooms/room3-nutrition-kitchen.png", G + "room3-nutrition/assets/food-realistic-pixel.png", G + "room3-nutrition/assets/food-atlas.png", AF + "npc/npc3-chat.png", AF + "npc/npc3-remind.png"],
    4: [AF + "rooms/room4-hearing-livingroom.png", AF + "npc/npc1-chat.png", AF + "npc/npc1-remind.png"],
    5: [AF + "rooms/room5-cognition-hallway.png", AF + "npc/npc2-chat.png", AF + "npc/npc2-remind.png"],
    6: [G + "room6-depression/assets/room.png", AF + "npc/npc1-chat.png", AF + "npc/npc1-remind.png"]
  };
  const ROOMS = [...new Set([2, 3, 4, 5, 6].flatMap(n => CRIT[n])), ...["left", "center", "right"].map(k => `assets/ending/ending-elder-${k}-clean.png`)];   /* 後三張:通關畫面的三位老人(game/shared/room-clear.js) */
  const MAP_BG = AF + "map/night-map.png";   /* 地圖底圖:醒來動畫開始前就要好,動畫一結束就看到地圖 */
  const bodyNow = () => { try { return state.base || 0; } catch (e) { return 0; } };
  const roomCritical = n => [...(CRIT[n] || []), `assets/art-production/characters/${["body01-slim", "body02-round", "body03-strong"][bodyNow()]}/atlas/paper-doll-atlas-v2.png`];
  /* 進了某間房:該房其餘的圖(小遊戲、故事、解謎)與這個體型的通關圖排進背景下載,優先於其他房 */
  function enterRoom(n) {
    const b = ["slim", "round", "strong"][bodyNow()];
    prefetch([...((window.ROOM_ASSETS || {})[n] || []), `${AF}clear/room${n}-clear-${b}.png`, `${AF}clear/room${n}-clear-${b}-b.png`], "inroom");
  }
  function plan() {
    try { const A = window.PrologueScenes && PrologueScenes.ART; if (A) { img(A.gate.dark, "intro0").catch(() => { }); img(A.gate.lit, "intro").catch(() => { }); img(A.gate.open, "intro").catch(() => { }); ["dark", "half", "lit"].forEach(k => img(A.hall[k], "introhall").catch(() => { })); } } catch (e) { }
    img(MAP_BG, "introhall").catch(() => { });
    try { window.SoundKit && SoundKit.preloadCinematic && SoundKit.preloadCinematic("intro"); } catch (e) { }   /* 片頭配樂 1 MB,先下載 */
    try { window.PrologueCast && PrologueCast.preload(); } catch (e) { }
    try { typeof MapWalker !== "undefined" && MapWalker.prefetch && MapWalker.prefetch(); } catch (e) { }   /* MapWalker 是全域 const,不在 window 上 */
    /* 裝扮台人物圖:先只下載(處理圖要等裝扮台出現,見下方 atelier 閘門) */
    prefetch(["body01-slim", "body02-round", "body03-strong"].map(f => `assets/art-production/characters/${f}/atlas/paper-doll-atlas-v2.png`), "atlas");
    prefetch(ROOM1, "room");
    const map = document.getElementById("screen-map");
    /* 房 2~6:進地圖後,等第一個房間頁框載完(或最多 40 秒)才開始,不跟房間本身的載入搶頻寬 */
    if (map) {
      let done = false;
      const roomLoaded = () => { try { const d = document.getElementById("integrated-game-frame")?.contentDocument; return [...(d ? d.querySelectorAll("iframe") : [])].some(f => /room/i.test(f.getAttribute("src") || "") && f.contentDocument && f.contentDocument.readyState === "complete"); } catch (e) { return false; } };
      const f = () => {
        if (done || !map.classList.contains("active")) return; done = true;
        const t0 = Date.now(), poll = setInterval(() => { if (roomLoaded() || Date.now() - t0 > 40000) { clearInterval(poll); prefetch(ROOMS, "room"); } }, 2000);
      };
      new MutationObserver(f).observe(map, { attributes: true, attributeFilter: ["class"] }); f();
    }
    /* 房間 7(恢復色彩)開始 → 背景預載片尾 */
    let endingQueued = false;
    const poll = setInterval(() => {
      try {
        const d = document.getElementById("integrated-game-frame")?.contentDocument;
        if (d && d.querySelector("#endingScreen.active")) { endingQueued = true; clearInterval(poll); try { window.SoundKit && SoundKit.preloadCinematic && SoundKit.preloadCinematic("ending"); } catch (e) { } prefetch(ENDING, "ending"); }
      } catch (e) { }
    }, 3000);
  }
  /* 閘門:某些圖下載後還要在主執行緒做像素處理(裝扮台人物上色、三種體型行走服裝),一次 0.4~0.6 秒。
     為了不讓首頁與片頭動畫頓一下,這些處理等到「裝扮台(或地圖、片尾)出現」才做;下載仍照上面的順序先在背景完成。 */
  const gates = {};
  function gate(n) { const g = gates[n] || (gates[n] = {}); if (!g.p) g.p = new Promise(r => { g.r = r; if (g.open) r(); }); return g.p; }
  function open(n) { gate(n); gates[n].open = true; gates[n].r(); }
  [["screen-character", "atlas"], ["screen-map", ""], ["screen-finish", ""]].forEach(([id, grp]) => {
    const el = document.getElementById(id); if (!el) return;
    const f = () => { if (el.classList.contains("active")) { open("atelier"); if (grp) need(grp); } };
    new MutationObserver(f).observe(el, { attributes: true, attributeFilter: ["class"] }); f();
  });
  function release0() { if (released) return; release(); plan(); }
  /* 首頁畫好(window load)後才開始背景下載;最晚 30 秒也開始(網路很慢時不跟首頁搶頻寬) */
  if (document.readyState === "complete") setTimeout(release0, 300);
  else { window.addEventListener("load", () => setTimeout(release0, 300), { once: true }); setTimeout(release0, 30000); }

  return { img, prefetch, need, release: release0, gate, open, waitFor, progress, ENDING, CRIT, roomCritical, enterRoom, MAP_BG, get stats() { return { queued: queue.length, active, loaded, released }; } };
})();
