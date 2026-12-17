(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const bannerText = document.getElementById('bannerText');
  const timerText = document.getElementById('timerText');
  const prankCountEl = document.getElementById('prankCount');
  const wifeStatusEl = document.getElementById('wifeStatus');
  const rageFill = document.getElementById('rageFill');
  const wifeCard = document.getElementById('wifeCard');
  const muteBtn = document.getElementById('muteBtn');
  const invSlots = document.getElementById('invSlots');
  const startModal = document.getElementById('startModal');
  const endModal = document.getElementById('endModal');
  const endTitle = document.getElementById('endTitle');
  const endDesc = document.getElementById('endDesc');
  const endPranks = document.getElementById('endPranks');
  const endTime = document.getElementById('endTime');

  const houseBg = new Image(); let bgOk = false;
  houseBg.onload = () => bgOk = true;
  houseBg.src = './assets/house_bg.webp';

  function cutoutCanvas(srcCanvas) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const x = srcCanvas.getContext('2d');
    try {
      const id = x.getImageData(0, 0, w, h), d = id.data;
      const bgR = d[0], bgG = d[1], bgB = d[2];
      const vis = new Uint8Array(w * h), q = [];
      const isBg = (idx) => {
        const p = idx * 4, r = d[p], g = d[p + 1], b = d[p + 2];
        return (Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) < 85) || (r > 235 && g > 235 && b > 235);
      };
      for (let i = 0; i < w; i++) {
        if (isBg(i)) { vis[i] = 1; q.push(i); }
        const bi = (h - 1) * w + i;
        if (isBg(bi)) { vis[bi] = 1; q.push(bi); }
      }
      for (let j = 0; j < h; j++) {
        const li = j * w, ri = j * w + w - 1;
        if (!vis[li] && isBg(li)) { vis[li] = 1; q.push(li); }
        if (!vis[ri] && isBg(ri)) { vis[ri] = 1; q.push(ri); }
      }
      for (let head = 0; head < q.length; head++) {
        const cur = q[head]; d[cur * 4 + 3] = 0;
        const cx = cur % w, cy = (cur - cx) / w;
        const nb = [cx > 0 ? cur - 1 : -1, cx < w - 1 ? cur + 1 : -1, cy > 0 ? cur - w : -1, cy < h - 1 ? cur + w : -1];
        for (const n of nb) if (n >= 0 && !vis[n] && isBg(n)) { vis[n] = 1; q.push(n); }
      }
      x.putImageData(id, 0, 0);
    } catch {}
    return srcCanvas;
  }

  function loadCutout(src, onReady) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      onReady(cutoutCanvas(c));
    };
    img.src = src;
  }

  let heroSprite = null, wifeSprite = null, heroWalk = null;
  loadCutout('./assets/hero.jpg', s => heroSprite = s);
  loadCutout('./assets/wife.jpg', s => wifeSprite = s);

  const bust = '?t=' + Date.now();
  fetch('./assets/hero_walk.json' + bust).then(r => r.json()).then(meta => {
    const img = new Image();
    img.onload = () => {
      const n = Math.max(1, meta.frames || 1);
      const fw = Math.floor(img.width / n), fh = img.height;
      const frames = [];
      for (let k = 0; k < n; k++) {
        const c = document.createElement('canvas'); c.width = fw; c.height = fh;
        c.getContext('2d').drawImage(img, k * fw, 0, fw, fh, 0, 0, fw, fh);
        frames.push(cutoutCanvas(c));
      }
      heroWalk = { frames, w: fw, h: fh };
    };
    img.src = './assets/hero_walk.png' + bust;
  }).catch(() => {});

  // --- Звук и музыка (надёжный запуск при первом жесте) ---
  let muted = false, audioCtx = null, masterGain = null, bgmGain = null;
  let bgmTimer = null, bgmStep = 0;

  const VOL = {
    step: 0.08,
    bgm: 0.24,
    pickup: 0.30,
    hint: 0.26,
    hide: 0.40,
    door: 0.44,
    lure: 0.50,
    install: 0.48,
    laugh: 0.54,
    combo: 0.65,
    start: 0.52,
    prank: 0.84,
    angry: 0.86,
    caught: 0.86
  };

  const sfxPool = {
    start: ['./assets/audio/levelstart.mp3'],
    win: ['./assets/audio/applause.mp3'],
    combo: ['./assets/audio/applause.mp3'],
    install: ['./assets/audio/install2.mp3'],
    door: ['./assets/audio/door_open1.mp3'],
    hide: ['./assets/audio/door_close1.mp3'],
    unhide: ['./assets/audio/door_open1.mp3'],
    pickup: ['./assets/audio/give_take1.mp3'],
    hint: ['./assets/audio/small2.mp3', './assets/audio/small3.mp3'],
    laugh: ['./assets/audio/wod_laugh1.mp3'],
    caught: ['./assets/audio/na_shout1.mp3'],
    angry: ['./assets/audio/na_shout1.mp3', './assets/audio/na_aaa_hurt1.mp3'],
    prank_armchair: ['./assets/audio/na_aaa_hurt1.mp3', './assets/audio/big1.mp3'],
    prank_tv: ['./assets/audio/medium1.mp3', './assets/audio/medium2.mp3'],
    prank_microwave: ['./assets/audio/verybig1.mp3', './assets/audio/verybig2.mp3'],
    prank_fridge: ['./assets/audio/big2.mp3', './assets/audio/big3.mp3'],
    prank_bath: ['./assets/audio/big1.mp3', './assets/audio/medium3.mp3'],
    prank_portrait: ['./assets/audio/verybig3.mp3', './assets/audio/na_shout1.mp3']
  };

  function vibe(pattern) {
    try { if (!muted && navigator.vibrate) navigator.vibrate(pattern); } catch {}
  }

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 6;
      masterGain = audioCtx.createGain();
      masterGain.gain.value = muted ? 0 : 1;
      bgmGain = audioCtx.createGain();
      bgmGain.gain.value = VOL.bgm;
      bgmGain.connect(masterGain);
      masterGain.connect(comp);
      comp.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }

  function duckBgm(sec = 2.0) {
    if (!audioCtx || !bgmGain) return;
    const t = audioCtx.currentTime;
    bgmGain.gain.cancelScheduledValues(t);
    bgmGain.gain.setTargetAtTime(VOL.bgm * 0.35, t, 0.08);
    bgmGain.gain.setTargetAtTime(VOL.bgm, t + sec, 0.35);
  }

  function playTone(freq, dur, vol, type = 'triangle', toBgm = false, filterHz = 1400) {
    if (muted || !audioCtx || audioCtx.state !== 'running') return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass'; f.frequency.setValueAtTime(filterHz, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(f); f.connect(g); g.connect(toBgm ? bgmGain : masterGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function startBgm() {
    ensureAudio();
    if (bgmTimer) return;
    const bass = [130.8, 0, 155.6, 0, 146.8, 0, 116.5, 123.5, 130.8, 0, 196.0, 0, 174.6, 0, 155.6, 0];
    const lead = [0, 392.0, 0, 466.2, 0, 523.3, 466.2, 0, 0, 392.0, 0, 349.2, 0, 392.0, 0, 311.1];
    bgmTimer = setInterval(() => {
      if (muted || state !== 'playing') return;
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const b = bass[bgmStep % bass.length], l = lead[bgmStep % lead.length];
      if (b) playTone(b, 0.19, 0.34, 'triangle', true, 700);
      if (l) playTone(l, 0.13, 0.15, 'sine', true, 1300);
      bgmStep++;
    }, 235);
  }

  function playStepSound() {
    if (muted || !audioCtx) return;
    playTone(82 + Math.random() * 18, 0.045, VOL.step, 'sine', false, 280);
  }

  function playPhoneRing() {
    ensureAudio();
    if (muted || !audioCtx) return;
    [0, 0.14, 0.28].forEach(d => setTimeout(() => {
      if (!muted) {
        playTone(880, 0.08, VOL.lure * 0.28, 'sine', false, 1800);
        playTone(1120, 0.08, VOL.lure * 0.2, 'triangle', false, 1800);
      }
    }, d * 1000));
    vibe([14, 40, 14]);
  }

  function playSfx(k, customVol) {
    if (muted) return;
    ensureAudio();
    if (k === 'phone') return playPhoneRing();

    const volMap = {
      start: VOL.start, win: VOL.prank, combo: VOL.combo, install: VOL.install,
      door: VOL.door, hide: VOL.hide, unhide: VOL.hide, pickup: VOL.pickup,
      hint: VOL.hint, laugh: VOL.laugh, caught: VOL.caught, angry: VOL.angry
    };
    const vol = customVol ?? (k.startsWith('prank_') ? VOL.prank : (volMap[k] ?? 0.45));

    if (k === 'pickup' || k === 'door') vibe(10);
    else if (k === 'hide' || k === 'unhide') vibe(14);
    else if (k === 'install') vibe(16);
    else if (k.startsWith('prank_') || k === 'angry') { duckBgm(2.4); vibe([25, 35, 25]); }
    else if (k === 'caught') { duckBgm(2.2); vibe([35, 45, 40]); }

    const list = sfxPool[k];
    if (!list || !list.length) return playTone(440, 0.1, vol * 0.25);
    const src = list[Math.floor(Math.random() * list.length)];
    const a = new Audio(src);
    a.volume = Math.min(1, Math.max(0.02, vol));
    a.play().catch(() => playTone(k === 'caught' ? 210 : 480, 0.12, vol * 0.25));
  }

  muteBtn.onclick = () => {
    muted = !muted;
    muteBtn.textContent = muted ? '🔇' : '🔊';
    if (!muted) startBgm();
    if (masterGain && audioCtx) masterGain.gain.setTargetAtTime(muted ? 0 : 1, audioCtx.currentTime, 0.04);
  };

  // --- Мир (1200 x 620) ---
  const WORLD_W = 1200, WORLD_H = 620;
  const FLOOR_Y = [278, 578];
  const STAIR_LINKS = [{ x0: 455, x1: 485 }, { x0: 875, x1: 890 }];

  function roomAt(x, f) {
    if (f === 0) return x < 595 ? 'living' : 'kitchen';
    return x < 340 ? 'bath' : 'hall';
  }

  let state = 'menu', elapsed = 0, angerHeat = 0, rating = 0, pranksDone = 0, combo = 0, shakeT = 0;
  let camX = 0, autoFollow = true, camTargetWifeT = 0;
  let selectedItem = null, inventory = [], floats = [], particles = [], fxAnims = [], exitOpen = false, bannerTimer = null;
  let player, wife, containers, targets, hideouts, phone;

  if (wifeCard) {
    wifeCard.style.cursor = 'pointer';
    wifeCard.onclick = () => {
      if (state !== 'playing') return;
      camTargetWifeT = 2.6;
      setBanner('Смотрим за женой 👀', 1.5);
    };
  }

  function setBanner(msg, holdSec = 2.8) {
    bannerText.textContent = msg;
    clearTimeout(bannerTimer);
    if (holdSec > 0) {
      bannerTimer = setTimeout(() => {
        if (state === 'playing') {
          bannerText.textContent = exitOpen
            ? 'Все пакости сработали! Беги к двери ВЫХОД справа!'
            : 'Бери предметы из мебели и ставь пакости — не попадись!';
        }
      }, holdSec * 1000);
    }
  }
  function fmtTime(s) {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  function spawnParticles(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = 45 + Math.random() * 130;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 55, color, life: 0.75 + Math.random() * 0.55, r: 3 + Math.random() * 5 });
    }
  }
  function addFx(type, x, y, dur = 1.6) { fxAnims.push({ type, x, y, t: 0, dur }); }
  function addFloat(x, y, text, color = '#fde68a') { floats.push({ x, y, text, color, life: 1.8 }); }
  function say(ent, text, sec = 2.2) { ent.bubble = text; ent.bubbleT = sec; }

  function resetGame() {
    elapsed = 0; angerHeat = 0; rating = 0; pranksDone = 0; combo = 0; shakeT = 0;
    exitOpen = false; camTargetWifeT = 0; selectedItem = null; inventory = [];
    floats = []; particles = []; fxAnims = [];

    player = {
      x: 1080, floor: 1, targetX: 1080, targetFloor: 1, speed: 168, walkDist: 0,
      facing: -1, hiding: false, hideId: null, action: null, anim: 0, stepT: 0,
      onArrive: null, bubble: '', bubbleT: 0
    };
    wife = {
      x: 215, floor: 0, speed: 118, facing: 1, anim: 0,
      schedule: [
        { x: 215,  floor: 0, status: 'Отдыхает в кресле',    wait: 4.0, targetId: 'armchair' },
        { x: 95,   floor: 0, status: 'Смотрит телевизор',    wait: 3.8, targetId: 'tv' },
        { x: 675,  floor: 0, status: 'Греет еду на кухне',   wait: 4.0, targetId: 'microwave' },
        { x: 1090, floor: 0, status: 'Заглядывает в хол-к',  wait: 3.8, targetId: 'fridge' },
        { x: 155,  floor: 1, status: 'Идёт в ванную',        wait: 4.2, targetId: 'bath' },
        { x: 725,  floor: 1, status: 'Смотрит на портрет',   wait: 3.6, targetId: 'portrait' }
      ],
      step: 0, timer: 2.5, busy: false, reacting: 0, reactType: null,
      lure: null, spotGrace: 0, bubble: '', bubbleT: 0
    };

    // Только логичные укрытия: шкаф в прихожей, штора в гостиной, ванна в ванной
    hideouts = [
      { id: 'wardrobe', floor: 1, x: 625, yOff: 150, label: 'Шкаф' },
      { id: 'bathtub',  floor: 1, x: 115, yOff: 112, label: 'Ванна' },
      { id: 'curtain',  floor: 0, x: 295, yOff: 150, label: 'Штора' }
    ];

    // Телефон-отвлекалка в прихожей
    phone = { floor: 1, x: 775, yOff: 92, ringing: 0, cd: 0 };

    // Предметы в мебели (показываем их иконки на контейнере, чтобы было сразу понятно, что внутри!)
    containers = [
      { id: 'drawer',      name: 'Комод',       floor: 1, x: 1015, yOff: 55,  opened: false, item: { id: 'pins',   name: 'Кнопки', icon: '📌' } },
      { id: 'medkit',      name: 'Аптечка',     floor: 1, x: 55,   yOff: 125, opened: false, item: { id: 'soap',   name: 'Мыло',   icon: '🧼' } },
      { id: 'bookshelf',   name: 'Книжный шк.', floor: 0, x: 525,  yOff: 90,  opened: false, item: { id: 'glue',   name: 'Клей',   icon: '🧴' } },
      { id: 'kitchen_cab', name: 'Шкафчик',     floor: 0, x: 785,  yOff: 55,  opened: false, item: { id: 'egg',    name: 'Яйцо',   icon: '🥚' } },
      { id: 'stove',       name: 'Плита',       floor: 0, x: 1015, yOff: 55,  opened: false, item: { id: 'cheese', name: 'Сыр',    icon: '🧀' } },
      { id: 'table_hall',  name: 'Тумба',       floor: 1, x: 830,  yOff: 55,  opened: false, item: { id: 'marker', name: 'Маркер', icon: '🖊️' } }
    ];

    // 6 пакостей (включая пакость с мылом в ванной и логичные фразы)
    targets = [
      { id: 'armchair',  name: 'Кресло',        icon: '💺', floor: 0, x: 215,  yOff: 65,  need: 'pins',   armed: false, done: false, sfx: 'hurt',    color: '#ef4444', fx: 'sparks',  phrase: 'АЙ!! КНОПКИ НА КРЕСЛЕ!! 😂' },
      { id: 'tv',        name: 'Телевизор',     icon: '📺', floor: 0, x: 85,   yOff: 55,  need: 'glue',   armed: false, done: false, sfx: 'medium',  color: '#facc15', fx: 'shock',   phrase: 'ЭЙ! ЧТО С ТЕЛЕВИЗОРОМ?! 📺' },
      { id: 'microwave', name: 'Микроволновка', icon: '🍲', floor: 0, x: 675,  yOff: 88,  need: 'egg',    armed: false, done: false, sfx: 'verybig', color: '#f97316', fx: 'boom',    phrase: 'БАХ! ВСЯ КУХНЯ В ЯЙЦЕ! 🥚' },
      { id: 'fridge',    name: 'Холодильник',   icon: '🧊', floor: 0, x: 1095, yOff: 95,  need: 'cheese', armed: false, done: false, sfx: 'shout',   color: '#a3e635', fx: 'stink',   phrase: 'ФУУ! ЧТО ТАК ВОНЯЕТ ВНУТРИ?! 🧀' },
      { id: 'bath',      name: 'Коврик ванны',  icon: '🧼', floor: 1, x: 175,  yOff: 38,  need: 'soap',   armed: false, done: false, sfx: 'big',     color: '#38bdf8', fx: 'bubbles', phrase: 'ОЙ-ЁЙ! ПОСКОЛЬЗНУЛАСЬ!! 🫧' },
      { id: 'portrait',  name: 'Портрет',       icon: '🖼️', floor: 1, x: 725,  yOff: 135, need: 'marker', armed: false, done: false, sfx: 'shout',   color: '#c084fc', fx: 'sparks',  phrase: 'КТО ПРИРИСОВАЛ МНЕ УСЫ?! 🥸' }
    ];

    camX = clampCam(player.x - 200);
    updateHUD();
    renderInventory();
    setBanner('Тапай по предметам в мебели, ставь пакости и веселись!', 0);
  }

  function updateHUD() {
    rageFill.style.width = Math.min(100, angerHeat) + '%';
    prankCountEl.textContent = `${pranksDone}/${targets.length} · ${rating}%`;
    timerText.textContent = fmtTime(elapsed);
    if (wife.reacting > 0) wifeStatusEl.textContent = combo >= 2 ? 'КИПИТ!! 🌋' : 'В ЯРОСТИ! 🤬';
    else if (wife.lure) wifeStatusEl.textContent = 'Идёт к телефону 📞';
    else wifeStatusEl.textContent = wife.schedule[wife.step]?.status || 'Патрулирует';
  }

  function renderInventory() {
    invSlots.innerHTML = '';
    if (!inventory.length) {
      invSlots.innerHTML = '<div class="inv-empty">Тапни по мебели с иконкой предмета...</div>';
      return;
    }
    inventory.forEach(item => {
      const btn = document.createElement('button');
      btn.className = 'inv-slot' + (selectedItem === item.id ? ' selected' : '');
      btn.innerHTML = `<span class="ico">${item.icon}</span><span>${item.name}</span>`;
      btn.onclick = () => { selectedItem = (selectedItem === item.id) ? null : item.id; renderInventory(); };
      invSlots.appendChild(btn);
    });
  }

  let drag = { active: false, startX: 0, camStart: 0, moved: false };
  function getScale() { return canvas.height / WORLD_H; }
  function clampCam(x) {
    const viewW = canvas.width / getScale();
    return Math.max(0, Math.min(Math.max(0, WORLD_W - viewW), x));
  }
  function screenToWorld(cx, cy) {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const s = getScale();
    return { wx: ((cx - rect.left) * dpr) / s + camX, wy: ((cy - rect.top) * dpr) / s };
  }

  canvas.addEventListener('pointerdown', e => {
    if (state !== 'playing') return;
    ensureAudio();
    drag = { active: true, startX: e.clientX, camStart: camX, moved: false };
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag.active || state !== 'playing') return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 8) {
      drag.moved = true; autoFollow = false; camTargetWifeT = 0;
      const s = getScale() / (window.devicePixelRatio || 1);
      camX = clampCam(drag.camStart - dx / s);
    }
  });
  canvas.addEventListener('pointerup', e => {
    if (!drag.active) return;
    const wasTap = !drag.moved;
    drag.active = false;
    if (wasTap && state === 'playing') handleTap(e.clientX, e.clientY);
  });

  function sendPlayer(tx, tf, onArrive) {
    player.action = null; player.targetX = tx; player.targetFloor = tf; player.onArrive = onArrive;
  }

  function handleTap(cx, cy) {
    const { wx, wy } = screenToWorld(cx, cy);
    const tf = wy < WORLD_H * 0.5 ? 0 : 1;
    autoFollow = true; camTargetWifeT = 0;

    if (player.hiding) {
      player.hiding = false; player.hideId = null;
      playSfx('unhide'); say(player, 'Тихо выходим...', 1.2);
      return;
    }

    if (exitOpen && tf === 1 && wx > 1090) {
      sendPlayer(1140, 1, () => finishGame(true));
      return;
    }

    // Двери перехода между этажами
    for (const st of STAIR_LINKS) {
      const doorX = tf === 0 ? st.x0 : st.x1;
      if (Math.abs(wx - doorX) < 42) {
        const destFloor = tf === 0 ? 1 : 0;
        sendPlayer(destFloor === 0 ? st.x0 : st.x1, destFloor, null);
        return;
      }
    }

    // Телефон-отвлекалка
    if (tf === 1 && Math.abs(wx - phone.x) < 44) {
      if (phone.cd > 0) { setBanner('Телефон недавно звонил, дай ей передохнуть...', 1.5); return; }
      sendPlayer(phone.x, 1, () => {
        phone.ringing = 4.2; phone.cd = 12.0;
        wife.lure = { x: phone.x, floor: 1, timer: 3.6, phrase: 'Алло?! Кто звонит?!' };
        playSfx('phone');
        addFx('waves', phone.x, FLOOR_Y[1] - phone.yOff, 2.5);
        say(player, 'Дзинь-дзинь! ☎️', 1.6);
        setBanner('Телефон звонит! Жена идёт в прихожую!', 2.2);
      });
      return;
    }

    // Укрытия
    for (const h of hideouts) {
      if (h.floor === tf && Math.abs(wx - h.x) < 48) {
        sendPlayer(h.x, h.floor, () => {
          player.hiding = true; player.hideId = h.id;
          playSfx('hide');
          setBanner(`Спрятался (${h.label}). Тапни экран, чтобы выйти!`, 2.0);
        });
        return;
      }
    }

    // Контейнеры с предметами
    for (const c of containers) {
      if (!c.opened && c.floor === tf && Math.abs(wx - c.x) < 48) {
        sendPlayer(c.x, c.floor, () => {
          c.opened = true;
          inventory.push(c.item); selectedItem = c.item.id;
          playSfx('pickup'); renderInventory();
          spawnParticles(c.x, FLOOR_Y[c.floor] - c.yOff, '#6ee7b7', 10);
          say(player, `Ха! ${c.item.icon} ${c.item.name}!`, 1.7);
          addFloat(c.x, FLOOR_Y[c.floor] - 85, `+ ${c.item.icon} ${c.item.name}`, '#6ee7b7');
        });
        return;
      }
    }

    // Цели пакостей
    for (const t of targets) {
      if (!t.armed && !t.done && t.floor === tf && Math.abs(wx - t.x) < 52) {
        if (inventory.some(i => i.id === t.need)) {
          selectedItem = t.need; renderInventory();
          sendPlayer(t.x, t.floor, () => {
            player.action = { type: 'prank', target: t, timer: 1.0, max: 1.0 };
            playSfx('install'); say(player, 'Хи-хи...', 1.0);
          });
        } else {
          const src = containers.find(c => c.item.id === t.need);
          setBanner(`Нужен ${src.item.icon} ${src.item.name} — найди в «${src.name}»!`, 2.6);
          playSfx('hint');
        }
        return;
      }
    }

    sendPlayer(Math.max(45, Math.min(WORLD_W - 45, wx)), tf, null);
  }

  function nearestStair(x, floor) {
    const a = STAIR_LINKS[0], b = STAIR_LINKS[1];
    const ax = floor === 0 ? a.x0 : a.x1, bx = floor === 0 ? b.x0 : b.x1;
    return Math.abs(x - ax) < Math.abs(x - bx) ? a : b;
  }

  function moveEntity(ent, dt, destX, destFloor, isPlayer) {
    if (ent.floor !== destFloor) {
      const st = nearestStair(ent.x, ent.floor);
      const sx = ent.floor === 0 ? st.x0 : st.x1;
      const dx = sx - ent.x;
      if (Math.abs(dx) > 6) {
        const stepPx = ent.speed * dt;
        ent.facing = Math.sign(dx);
        ent.x += ent.facing * stepPx;
        if (isPlayer) ent.walkDist = (ent.walkDist || 0) + stepPx;
        ent.anim += dt * 11;
        if (isPlayer) { ent.stepT -= dt; if (ent.stepT <= 0) { playStepSound(); ent.stepT = 0.27; } }
        return false;
      } else {
        ent.floor = destFloor; ent.x = destFloor === 0 ? st.x0 : st.x1;
        playSfx('door');
        return false;
      }
    }
    const dx = destX - ent.x;
    if (Math.abs(dx) > 6) {
      const stepPx = ent.speed * dt;
      ent.facing = Math.sign(dx);
      ent.x += ent.facing * stepPx;
      if (isPlayer) ent.walkDist = (ent.walkDist || 0) + stepPx;
      ent.anim += dt * 11;
      if (isPlayer) { ent.stepT -= dt; if (ent.stepT <= 0) { playStepSound(); ent.stepT = 0.27; } }
      return false;
    }
    ent.x = destX;
    return true;
  }

  function finishGame(win) {
    state = 'ended';
    endTitle.textContent = win ? (rating >= 100 ? 'БЛЕСТЯЩЕ! 😄' : 'ПОБЕДА! 😂') : 'ПОЙМАЛИ! 😡';
    endDesc.textContent = win
      ? `Рейтинг шоу: ${rating}%! Все пакости сработали, побег удался!`
      : 'Жена: «Попался, вредитель! Вон из моего дома!»';
    endPranks.textContent = `${pranksDone}/${targets.length}`;
    endTime.textContent = fmtTime(elapsed);
    endModal.classList.remove('hidden');
    playSfx(win ? 'win' : 'caught');
  }

  function update(dt) {
    if (state !== 'playing') return;
    elapsed += dt;
    if (shakeT > 0) shakeT -= dt;
    if (camTargetWifeT > 0) camTargetWifeT -= dt;
    if (player.bubbleT > 0) player.bubbleT -= dt;
    if (wife.bubbleT > 0) wife.bubbleT -= dt;
    if (phone.ringing > 0) phone.ringing -= dt;
    if (phone.cd > 0) phone.cd -= dt;

    if (angerHeat > 0 && wife.reacting <= 0) {
      angerHeat = Math.max(0, angerHeat - dt * 4.2);
      if (angerHeat === 0) combo = 0;
    }
    if (angerHeat > 45 && Math.random() < dt * 4) {
      particles.push({ x: wife.x + (Math.random() - 0.5) * 24, y: FLOOR_Y[wife.floor] - 115, vx: (Math.random() - 0.5) * 18, vy: -35, color: 'rgba(239,68,68,0.7)', life: 0.55, r: 4 });
    }

    if (!player.hiding) {
      if (player.action && player.action.type === 'prank') {
        player.action.timer -= dt;
        if (player.action.timer <= 0) {
          const t = player.action.target;
          t.armed = true;
          inventory = inventory.filter(i => i.id !== t.need);
          selectedItem = null; renderInventory();
          player.action = null;
          playSfx('laugh');
          spawnParticles(t.x, FLOOR_Y[t.floor] - t.yOff, '#fbbf24', 12);
          say(player, 'Готово! Уходим!', 1.6);
          setBanner(`Пакость на «${t.name}» готова! Прячься!`, 2.2);
        }
      } else {
        const arrived = moveEntity(player, dt, player.targetX, player.targetFloor, true);
        if (arrived && player.onArrive) { const cb = player.onArrive; player.onArrive = null; cb(); }
      }
    }

    if (wife.reacting > 0) {
      wife.reacting -= dt; wife.busy = false;
      if (wife.reacting <= 0) wife.reactType = null;
    } else if (wife.lure) {
      const arrived = moveEntity(wife, dt, wife.lure.x, wife.lure.floor, false);
      wife.busy = arrived;
      if (arrived) {
        if (wife.lure.timer > 3.3) say(wife, wife.lure.phrase, 2.2);
        wife.lure.timer -= dt;
        if (wife.lure.timer <= 0) wife.lure = null;
      }
    } else {
      const job = wife.schedule[wife.step];
      const arrived = moveEntity(wife, dt, job.x, job.floor, false);
      wife.busy = arrived;
      if (arrived) {
        const trg = targets.find(t => t.id === job.targetId);
        if (trg && trg.armed && !trg.done) {
          trg.done = true; trg.armed = false; pranksDone++;
          combo = angerHeat > 5 ? combo + 1 : 1;
          angerHeat = 100; rating = Math.min(100, rating + 17 + (combo >= 2 ? 6 : 2));
          wife.reacting = 2.8; wife.reactType = trg.id; shakeT = 0.6; camTargetWifeT = 2.6;
          playSfx('prank_' + trg.id);
          setTimeout(() => playSfx('angry'), 320);
          addFx(trg.fx, trg.x, FLOOR_Y[trg.floor] - trg.yOff, 2.2);
          if (combo >= 2) { playSfx('combo'); addFloat(wife.x, FLOOR_Y[wife.floor] - 145, `🔥 КОМБО x${combo}!`, '#fde047'); }
          spawnParticles(wife.x, FLOOR_Y[wife.floor] - 70, trg.color, 26);
          say(wife, trg.phrase, 2.8); setBanner(trg.phrase, 3.0);
          if (pranksDone >= targets.length) { exitOpen = true; setBanner('Все 6 пакостей сработали! Беги к двери ВЫХОД справа!', 0); }
        } else {
          wife.timer -= dt;
          if (wife.timer <= 0) { wife.step = (wife.step + 1) % wife.schedule.length; wife.timer = wife.schedule[wife.step].wait; }
        }
      }
    }

    if (!player.hiding && player.floor === wife.floor && wife.reacting <= 0) {
      if (roomAt(player.x, player.floor) === roomAt(wife.x, wife.floor)) {
        const limit = wife.busy ? 1.2 : 0.35;
        wife.spotGrace += dt;
        if (wife.spotGrace >= limit) finishGame(false);
      } else wife.spotGrace = Math.max(0, wife.spotGrace - dt * 2);
    } else wife.spotGrace = 0;

    const viewW = canvas.width / getScale();
    if (camTargetWifeT > 0) camX += (clampCam(wife.x - viewW * 0.5) - camX) * Math.min(1, dt * 6);
    else if (autoFollow) camX += (clampCam(player.x - viewW * 0.5) - camX) * Math.min(1, dt * 6);

    floats = floats.filter(f => { f.y -= 26 * dt; f.life -= dt; return f.life > 0; });
    particles = particles.filter(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; p.life -= dt; return p.life > 0; });
    fxAnims = fxAnims.filter(a => { a.t += dt; return a.t < a.dur; });
    updateHUD();
  }

  // --- Мягкие предметные бейджи (без навязчивых «современных» иконок) ---
  function drawItemBadge(x, y, emoji, borderCol, highlight = false, armed = false) {
    ctx.save();
    ctx.translate(x, y);
    if (highlight || armed) {
      const pulse = 3 + Math.sin(elapsed * 7) * 3;
      ctx.strokeStyle = armed ? '#ef4444' : '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 17 + pulse, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = armed ? 'rgba(254,243,199,0.96)' : 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = borderCol; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 0, 1);
    ctx.restore();
  }

  function drawBubble(x, y, text) {
    ctx.save();
    ctx.font = 'bold 12.5px system-ui, sans-serif';
    const w = Math.min(240, ctx.measureText(text).width + 20);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - 28, w, 25, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111827'; ctx.textAlign = 'center';
    ctx.fillText(text, x, y - 11, w - 12);
    ctx.restore();
  }

  function drawFx(a) {
    const p = a.t / a.dur;
    ctx.save();
    if (a.type === 'boom') {
      ctx.fillStyle = `rgba(249,115,22,${1 - p})`;
      ctx.beginPath(); ctx.arc(a.x, a.y, 15 + p * 75, 0, Math.PI * 2); ctx.fill();
    } else if (a.type === 'waves') {
      const r = 14 + ((a.t * 50) % 44);
      ctx.strokeStyle = `rgba(56,189,248,${1 - r / 58})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, Math.PI * 2); ctx.stroke();
    } else if (a.type === 'bubbles') {
      for (let i = 0; i < 7; i++) {
        ctx.strokeStyle = 'rgba(186,230,253,0.92)'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(a.x + Math.sin(a.t * 6 + i) * 30, a.y - p * 65 - i * 8, 6 + (i % 3) * 3, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (a.type === 'stink') {
      ctx.fillStyle = `rgba(163,230,53,${0.75 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(a.x, a.y - p * 35, 22 + Math.sin(a.t * 16) * 5, 0, Math.PI * 2); ctx.fill();
    } else if (a.type === 'shock') {
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(a.x - 18, a.y - 12); ctx.lineTo(a.x, a.y); ctx.lineTo(a.x - 8, a.y + 10); ctx.lineTo(a.x + 18, a.y + 18); ctx.stroke();
    }
    ctx.restore();
  }

  function drawChar(ent, sprite, fallbackCol, label, isWife) {
    const y = FLOOR_Y[ent.floor];
    const moving = Math.abs((ent.targetX ?? ent.x) - ent.x) > 8 || (isWife && !ent.busy && ent.reacting <= 0);
    const useWalk = !isWife && heroWalk && heroWalk.frames.length > 0;
    const bob = useWalk ? 0 : (moving ? Math.abs(Math.sin(ent.anim)) * 6 : Math.sin(elapsed * 2.5) * 1.5);
    let jumpY = 0, tilt = moving ? Math.sin(ent.anim) * 0.06 : 0;
    if (isWife && ent.reacting > 0) {
      if (ent.reactType === 'armchair' || ent.reactType === 'bath') jumpY = -Math.abs(Math.sin(elapsed * 16)) * 42;
      else tilt = Math.sin(elapsed * 24) * 0.14;
    }

    ctx.save();
    ctx.translate(ent.x, y - bob + jumpY);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(0, bob - jumpY, 26, 7, 0, 0, Math.PI * 2); ctx.fill();

    const activeSprite = useWalk
      ? heroWalk.frames[moving ? (Math.floor((ent.walkDist || 0) / 14) % heroWalk.frames.length) : 0]
      : sprite;
    ctx.rotate(useWalk ? 0 : tilt);
    ctx.scale(useWalk ? -ent.facing : ent.facing, 1);
    if (activeSprite) {
      const h = isWife ? 116 : 114;
      const w = h * (activeSprite.width / activeSprite.height);
      ctx.drawImage(activeSprite, -w / 2, -h, w, h);
    } else {
      ctx.fillStyle = fallbackCol;
      ctx.beginPath(); ctx.roundRect(-20, -90, 40, 90, 14); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(label, 0, -42);
    }
    ctx.restore();
    if (ent.bubbleT > 0 && ent.bubble) drawBubble(ent.x, y - 126 + jumpY, ent.bubble);
  }

  function drawRadar() {
    const dpr = window.devicePixelRatio || 1;
    const rw = 112 * dpr, rh = 54 * dpr;
    const rx = canvas.width - rw - 10 * dpr, ry = 10 * dpr;
    ctx.save();
    ctx.fillStyle = 'rgba(15,12,24,0.84)';
    ctx.strokeStyle = 'rgba(148,163,184,0.4)'; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.roundRect(rx, ry, rw, rh, 8 * dpr); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(rx, ry + rh / 2); ctx.lineTo(rx + rw, ry + rh / 2);
    ctx.moveTo(rx + rw * 0.5, ry); ctx.lineTo(rx + rw * 0.5, ry + rh / 2);
    ctx.moveTo(rx + rw * 0.28, ry + rh / 2); ctx.lineTo(rx + rw * 0.28, ry + rh);
    ctx.stroke();

    const toRx = (wx) => rx + (wx / WORLD_W) * rw;
    const toRy = (fl) => ry + (fl === 0 ? rh * 0.25 : rh * 0.75);
    for (const t of targets) {
      if (!t.armed) continue;
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(toRx(t.x), toRy(t.floor), 3 * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = player.hiding ? '#67e8f9' : '#38bdf8';
    ctx.beginPath(); ctx.arc(toRx(player.x), toRy(player.floor), 4 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = wife.reacting > 0 ? '#ef4444' : '#f43f5e';
    ctx.beginPath(); ctx.arc(toRx(wife.x), toRy(wife.floor), 4.5 * dpr, 0, Math.PI * 2); ctx.fill();

    const s = getScale(), viewW = canvas.width / s;
    if (wife.floor === player.floor && (wife.x < camX || wife.x > camX + viewW)) {
      const left = wife.x < camX;
      const bx = left ? 10 * dpr : canvas.width - 54 * dpr, by = canvas.height * 0.46;
      ctx.fillStyle = 'rgba(225,29,72,0.88)';
      ctx.beginPath(); ctx.roundRect(bx, by, 44 * dpr, 24 * dpr, 12 * dpr); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${11 * dpr}px system-ui`; ctx.textAlign = 'center';
      ctx.fillText(left ? '◀ 👩' : '👩 ▶', bx + 22 * dpr, by + 16 * dpr);
    }
    ctx.restore();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr); canvas.height = Math.floor(rect.height * dpr);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const s = getScale();
    ctx.save();
    ctx.scale(s, s);
    ctx.translate(-camX + (shakeT > 0 ? (Math.random() - 0.5) * 10 : 0), shakeT > 0 ? (Math.random() - 0.5) * 8 : 0);

    if (bgOk) ctx.drawImage(houseBg, 0, 0, WORLD_W, WORLD_H);
    else { ctx.fillStyle = '#2b2435'; ctx.fillRect(0, 0, WORLD_W, WORLD_H); }

    // Двери перехода между этажами
    ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
    for (const st of STAIR_LINKS) {
      ctx.fillStyle = 'rgba(20,16,28,0.72)';
      ctx.beginPath(); ctx.roundRect(st.x0 - 22, FLOOR_Y[0] - 148, 44, 20, 8); ctx.fill();
      ctx.beginPath(); ctx.roundRect(st.x1 - 22, FLOOR_Y[1] - 148, 44, 20, 8); ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.fillText('⬇ Этаж', st.x0, FLOOR_Y[0] - 134);
      ctx.fillText('⬆ Этаж', st.x1, FLOOR_Y[1] - 134);
    }

    // Укрытия (только шкаф, ванна, штора)
    for (const h of hideouts) {
      const fy = FLOOR_Y[h.floor];
      const isHere = player.hiding && player.hideId === h.id;
      if (isHere) {
        ctx.fillStyle = '#111'; ctx.fillRect(h.x - 10, fy - 105, 20, 12);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.x - 4, fy - 99, 3, 0, Math.PI * 2); ctx.arc(h.x + 4, fy - 99, 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(14,116,144,0.92)'; ctx.beginPath(); ctx.roundRect(h.x - 42, fy - h.yOff - 24, 84, 20, 8); ctx.fill();
        ctx.fillStyle = '#fef08a'; ctx.font = 'bold 10.5px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('Тапни: Выйти', h.x, fy - h.yOff - 10);
      } else {
        ctx.fillStyle = 'rgba(20,16,28,0.68)'; ctx.beginPath(); ctx.roundRect(h.x - 32, fy - h.yOff - 12, 64, 18, 7); ctx.fill();
        ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 10.5px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(`🙈 ${h.label}`, h.x, fy - h.yOff);
      }
    }

    // Телефон-отвлекалка
    const sh = phone.ringing > 0 ? Math.sin(elapsed * 40) * 4 : 0;
    drawItemBadge(phone.x + sh, FLOOR_Y[1] - phone.yOff, '☎️', phone.ringing > 0 ? '#ef4444' : '#38bdf8', phone.ringing > 0, false);

    // Дверь ВЫХОД
    if (exitOpen) {
      const hy = FLOOR_Y[1];
      ctx.fillStyle = 'rgba(16,185,129,0.92)'; ctx.beginPath(); ctx.roundRect(1095, hy - 155, 84, 26, 13); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('ВЫХОД ➔', 1137, hy - 138);
    }

    // Предметы в мебели (видна иконка самого предмета)
    for (const c of containers) {
      if (c.opened) continue;
      const fy = FLOOR_Y[c.floor], bob = Math.sin(elapsed * 4 + c.x) * 2.5;
      drawItemBadge(c.x, fy - c.yOff + bob, c.item.icon, '#10b981', false, false);
    }

    // Цели пакостей (иконка объекта + подсветка, когда нужный предмет уже у тебя)
    for (const t of targets) {
      if (t.done) continue;
      const fy = FLOOR_Y[t.floor];
      const canUse = !t.armed && inventory.some(i => i.id === t.need);
      drawItemBadge(t.x, fy - t.yOff, t.icon, t.armed ? '#ef4444' : '#f59e0b', canUse, t.armed);
    }

    // Персонажи
    if (!player.hiding) {
      drawChar(player, heroSprite, '#3b82f6', 'Я', false);
      if (player.action && player.action.type === 'prank') {
        const pct = 1 - player.action.timer / player.action.max, fy = FLOOR_Y[player.floor];
        ctx.fillStyle = 'rgba(15,12,24,0.85)'; ctx.beginPath(); ctx.roundRect(player.x - 30, fy - 124, 60, 8, 4); ctx.fill();
        ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.roundRect(player.x - 30, fy - 124, 60 * pct, 8, 4); ctx.fill();
      }
    }
    drawChar(wife, wifeSprite, '#ec4899', 'Ж', true);
    if (wife.spotGrace > 0.1) {
      ctx.fillStyle = '#ef4444'; ctx.font = 'bold 26px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('!', wife.x, FLOOR_Y[wife.floor] - 124);
    }

    for (const a of fxAnims) drawFx(a);
    for (const p of particles) { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    for (const f of floats) { ctx.fillStyle = f.color; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText(f.text, f.x, f.y); }

    ctx.restore();
    if (state === 'playing') drawRadar();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; update(dt); draw();
    requestAnimationFrame(loop);
  }

  document.getElementById('startBtn').onclick = () => {
    startModal.classList.add('hidden'); resetGame(); state = 'playing'; startBgm(); playSfx('start');
  };
  document.getElementById('retryBtn').onclick = () => {
    endModal.classList.add('hidden'); resetGame(); state = 'playing'; startBgm(); playSfx('start');
  };

  resetGame();
  requestAnimationFrame(loop);
})();
