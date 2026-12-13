'use strict';
/* First Cast — a dawn fishing game.
   One dock, twenty casts, a catch log and a dock shop.
   Static files only: canvas art, WebAudio sound, no network, no assets.
   The loop: charge a cast (farther = deeper, richer water), strike the
   instant the bobber dips, then fight the tension meter — hold to reel,
   ease off before the line snaps. Every catch is counted in the log;
   the dock shop turns the day's catch into coins, bait and a better rod. */

const canvas = document.getElementById('lake');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const $ = (id) => document.getElementById(id);
const overlay = $('overlay'), toast = $('toast'), hint = $('hint');
const meterWrap = $('meterWrap'), meterFill = $('meterFill');
const meterLabel = $('meterLabel'), meterZone = $('meterZone');

/* ---------- species: name, colours, weight range (kg), coins/kg, rarity ---------- */
const SPECIES = [
  { name: 'Dawn Minnow',   body: '#c8d6c0', fin: '#7d9b76', min: 0.1, max: 0.4, price: 18,  weight: 30 },
  { name: 'Reed Perch',    body: '#a8c686', fin: '#5d7d4a', min: 0.3, max: 1.1, price: 26,  weight: 26 },
  { name: 'Copper Bream',  body: '#d9a05b', fin: '#9c6a30', min: 0.5, max: 1.8, price: 34,  weight: 18 },
  { name: 'Silver Pike',   body: '#b9cdd6', fin: '#6d8a99', min: 0.8, max: 3.2, price: 44,  weight: 12 },
  { name: 'Amber Trout',   body: '#e0b36a', fin: '#b3543e', min: 0.6, max: 2.4, price: 58,  weight: 8 },
  { name: 'Moon Catfish',  body: '#7d8aa8', fin: '#46536e', min: 1.5, max: 5.0, price: 66,  weight: 4 },
  { name: 'Golden Koi',    body: '#f2c14e', fin: '#d97b2f', min: 0.9, max: 2.8, price: 130, weight: 2 },
];
const GOAL_COINS = 300, START_CASTS = 20;
const BAIT_COST = 40, ROD_COST = 90;

/* seeded rng so staged screenshots and the ambient fish are stable */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261213);
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ---------- state ---------- */
const S = {
  phase: 'title',        // title | aim | flying | waiting | bite | reeling | caught | over
  paused: false, sound: true, t: 0,
  casts: START_CASTS, coins: 0, caught: [], soldValue: 0, soldCount: 0,
  bait: false, rod: false,
  power: 0, powerDir: 1, holding: false,
  bobber: null, fish: null, biteAt: 0, biteWindow: 0,
  tension: 0, reelDist: 0, struggle: 0, toastUntil: 0,
};
const DOCK = { x: 150, y: 356 };
const ROD_TIP = { x: 268, y: 252 };
const WATER_Y = 368;

const ambient = Array.from({ length: 9 }, (_, i) => ({
  x: rand(320, 920), y: rand(420, 560), s: rand(0.55, 1.25),
  dir: i % 2 ? 1 : -1, sp: rand(9, 26), ph: rand(0, 6.28),
  spIdx: Math.floor(rand(0, 5)),
}));
/* dawn birds drifting across the sky, purely for the look of the place */
const birds = Array.from({ length: 5 }, (_, i) => ({
  x: rand(80, 900), y: rand(52, 150), sp: rand(11, 22), ph: i * 1.7,
}));

/* ---------- sound (WebAudio, no assets) ---------- */
let audio = null;
function beep(freq, dur, type = 'sine', gain = 0.06, slide = 0) {
  if (!S.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audio.currentTime + dur);
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* sound is decoration */ }
}
const sfx = {
  cast: () => beep(520, 0.28, 'sine', 0.05, 420),
  splash: () => beep(240, 0.18, 'triangle', 0.07, -140),
  bite: () => { beep(880, 0.1, 'square', 0.04); setTimeout(() => beep(880, 0.12, 'square', 0.04), 130); },
  reel: () => beep(330, 0.07, 'triangle', 0.025, 60),
  caught: () => [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'sine', 0.06), i * 110)),
  snap: () => beep(140, 0.3, 'sawtooth', 0.06, -90),
  coin: () => { beep(988, 0.09, 'square', 0.035); setTimeout(() => beep(1319, 0.16, 'square', 0.035), 80); },
};

/* ---------- helpers ---------- */
function showToast(text, ms = 2400) {
  toast.innerHTML = text; toast.hidden = false;
  S.toastUntil = performance.now() + ms;
}
function setHint(text) { hint.textContent = text; }
function dayWorth() { return S.soldValue + S.caught.reduce((a, f) => a + f.value, 0); }
function catchCount() { return S.caught.length + S.soldCount; }

function refreshPanel() {
  $('hudCasts').textContent = `Casts ${S.casts}`;
  $('hudCoins').textContent = `Coins ${S.coins}`;
  $('hudCaught').textContent = `Caught ${catchCount()}`;
  const log = $('log');
  if (!S.caught.length) {
    log.innerHTML = S.soldCount
      ? '<li class="empty">Sold — cast again, the lake is still generous.</li>'
      : '<li class="empty">Nothing yet — the water is waiting.</li>';
  } else {
    log.innerHTML = S.caught.slice().reverse().map((f) =>
      `<li><span>${f.name} · ${f.kg.toFixed(1)} kg</span><span>${f.value}c</span></li>`).join('');
  }
  $('logTotal').textContent =
    `Day's worth so far: ${dayWorth()} coins (goal ${GOAL_COINS})` +
    (S.soldValue ? ` — ${S.soldValue}c already sold` : '');
  const basket = S.caught.reduce((a, f) => a + f.value, 0);
  $('sellBtn').disabled = !S.caught.length;
  $('sellBtn').textContent = S.caught.length ? `Sell all fish — ${basket}c` : 'Sell all fish';
  $('baitBtn').disabled = S.bait || S.coins < BAIT_COST;
  $('baitBtn').textContent = S.bait ? 'Sweet bait — in the water ✓' : `Sweet bait — ${BAIT_COST}c (rarer fish)`;
  $('rodBtn').disabled = S.rod || S.coins < ROD_COST;
  $('rodBtn').textContent = S.rod ? 'Willow rod — in hand ✓' : `Willow rod — ${ROD_COST}c (stronger line)`;
}

function pickFish(depthBonus) {
  const table = SPECIES.map((s, i) => {
    let w = s.weight;
    if (S.bait && i >= 3) w *= 2.2;            // sweet bait draws the rare ones
    if (depthBonus > 0.75 && i >= 4) w *= 1.8; // far casts reach deep water
    return w;
  });
  let roll = rng() * table.reduce((a, b) => a + b, 0);
  let idx = 0;
  while (roll > table[idx]) { roll -= table[idx]; idx++; }
  const sp = SPECIES[idx];
  const kg = rand(sp.min, sp.max);
  return { ...sp, kg, value: Math.max(2, Math.round(kg * sp.price)) };
}

/* ---------- flow ---------- */
function startDay() {
  Object.assign(S, {
    phase: 'aim', paused: false, casts: START_CASTS, coins: 0, caught: [],
    soldValue: 0, soldCount: 0, bait: false, rod: false, bobber: null, fish: null,
    power: 0, holding: false, tension: 0,
  });
  overlay.hidden = true; toast.hidden = true;
  setHint('Hold Space or the mouse to charge your cast — farther reaches deeper, richer water.');
  refreshPanel();
}
function beginCharge() {
  if (S.phase !== 'aim' || S.paused) return;
  S.holding = true; S.power = 0; S.powerDir = 1;
  meterWrap.hidden = false; meterLabel.textContent = 'Cast power — release to throw';
  meterZone.style.left = '62%'; meterZone.style.width = '30%';
}
function releaseCast() {
  if (!S.holding || S.phase !== 'aim') return;
  S.holding = false; meterWrap.hidden = true;
  S.casts--; S.phase = 'flying'; sfx.cast();
  const dist = 140 + S.power * 560;               // px from the rod tip
  S.bobber = { x: ROD_TIP.x, y: ROD_TIP.y, tx: Math.min(925, ROD_TIP.x + dist), t: 0, ripples: [] };
  setHint(S.power > 0.75 ? 'A long cast — deep water, where the rare ones hold.' : 'The line flies…');
  refreshPanel();
}
function landBobber() {
  S.phase = 'waiting'; sfx.splash();
  S.bobber.y = WATER_Y + 26 + S.power * 60;
  S.bobber.ripples = [{ r: 4, a: 0.8 }, { r: 12, a: 0.5 }];
  S.fish = pickFish(S.power);
  S.biteAt = S.t + rand(1.6, 4.2) - (S.bait ? 0.7 : 0);
  setHint('Watch the bobber. The moment it dips and rings — press Space / click to strike!');
}
function strike() {
  if (S.phase === 'waiting') {
    showToast('Too soon — nothing there yet.<br>The cast is spent.');
    sfx.snap(); endCast();
  } else if (S.phase === 'bite') {
    S.phase = 'reeling'; S.tension = 0.35; S.reelDist = 1; S.struggle = rand(0.4, 1);
    meterWrap.hidden = false; meterLabel.textContent = 'Line tension — hold to reel, ease off in the red';
    meterZone.style.left = '30%'; meterZone.style.width = '42%';
    setHint(`A ${S.fish.name} is on! Hold to reel it in; release when the tension nears the red or the line snaps.`);
    sfx.reel();
  }
}
function endCast() {
  S.bobber = null; S.fish = null; meterWrap.hidden = true;
  if (S.casts <= 0) return finishDay();
  S.phase = 'aim';
  setHint(`Hold Space or the mouse to charge cast ${START_CASTS - S.casts + 1} of ${START_CASTS}.`);
  refreshPanel();
}
function landFish() {
  const f = S.fish;
  S.caught.push(f); S.phase = 'caught'; meterWrap.hidden = true; sfx.caught();
  showToast(`Caught: <b>${f.name}</b> — ${f.kg.toFixed(1)} kg, worth ${f.value} coins!<br>` +
    `Catch #${catchCount()} is in the log.`, 3200);
  setHint('In the log it goes. Sell at the dock shop, or cast again.');
  refreshPanel();
  setTimeout(() => { if (S.phase === 'caught') endCast(); }, 1600);
}
function finishDay() {
  S.phase = 'over'; meterWrap.hidden = true;
  const worth = dayWorth();
  const won = worth >= GOAL_COINS;
  overlay.hidden = false;
  overlay.querySelector('h1').textContent = won ? 'A fine dawn!' : 'The light is up';
  overlay.querySelector('.tag').innerHTML =
    `You caught ${catchCount()} fish worth <b>${worth} coins</b>` +
    (won ? ` — past the ${GOAL_COINS}-coin goal. The dock shop applauds.` :
           ` — short of the ${GOAL_COINS}-coin goal. Farther casts, sweet bait, another dawn.`);
  $('startBtn').textContent = 'Fish another dawn';
  setHint(won ? 'Goal reached. Sell the catch, or start a new dawn.' : 'Day over — sell the catch, or start a new dawn.');
  refreshPanel();
}

/* ---------- update ---------- */
function update(dt) {
  S.t += dt;
  if (!toast.hidden && performance.now() > S.toastUntil) toast.hidden = true;
  for (const a of ambient) {
    a.x += a.dir * a.sp * dt;
    if (a.x > 945) a.dir = -1;
    if (a.x < 300) a.dir = 1;
  }
  for (const b of birds) {
    b.x += b.sp * dt;
    if (b.x > W + 40) { b.x = -40; b.y = rand(52, 150); }
  }
  if (S.holding && S.phase === 'aim') {
    S.power += S.powerDir * dt * 0.85;
    if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
    if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
    meterFill.style.width = `${S.power * 100}%`;
  }
  if (S.phase === 'flying' && S.bobber) {
    S.bobber.t += dt * 1.7;
    const t = Math.min(1, S.bobber.t);
    S.bobber.x = ROD_TIP.x + (S.bobber.tx - ROD_TIP.x) * t;
    S.bobber.y = ROD_TIP.y + (WATER_Y + 26 + S.power * 60 - ROD_TIP.y) * t - Math.sin(t * Math.PI) * 130;
    if (t >= 1) landBobber();
  }
  if (S.phase === 'waiting' && S.t >= S.biteAt) {
    S.phase = 'bite'; S.biteWindow = S.t + 0.85; sfx.bite();
    setHint('BITE! Press Space / click NOW to strike!');
  }
  if (S.phase === 'bite' && S.t > S.biteWindow) {
    showToast('It slipped the hook…<br>Strike the instant the bobber dips.');
    sfx.splash(); endCast();
  }
  if (S.phase === 'reeling') {
    S.struggle = clamp(S.struggle + rand(-1, 1) * dt * 1.6, 0.15, 1.3);
    const strength = S.rod ? 0.62 : 1;               // willow rod forgives tension
    if (S.holding) {
      S.reelDist -= dt * (0.16 + (1 - S.struggle) * 0.1);
      S.tension += dt * (0.34 + S.struggle * 0.42) * strength;
      if (Math.random() < 0.25) sfx.reel();
    } else {
      S.tension -= dt * 0.55;
      S.reelDist += dt * 0.035 * S.struggle;         // it takes line back
    }
    S.tension = Math.max(0, S.tension);
    meterFill.style.width = `${Math.min(100, S.tension * 100)}%`;
    if (S.tension >= 1) {
      showToast(`Snap! The ${S.fish.name} took the line with it.`);
      sfx.snap(); endCast();
    } else if (S.reelDist <= 0.12) {
      landFish();
    }
  }
  if (S.bobber) for (const r of S.bobber.ripples) { r.r += dt * 26; r.a -= dt * 0.5; }
}

/* ---------- drawing ---------- */
function drawFishShape(x, y, s, dir, sp, alpha = 1, wiggle = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s); ctx.globalAlpha = alpha;
  const tail = Math.sin(wiggle) * 6;
  ctx.fillStyle = sp.fin;
  ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-44, -14 + tail); ctx.lineTo(-44, 14 + tail); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-2, -13); ctx.lineTo(10, -24); ctx.lineTo(16, -11); ctx.closePath(); ctx.fill();
  ctx.fillStyle = sp.body;
  ctx.beginPath(); ctx.ellipse(0, 0, 32, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 2;
  for (const gx of [-12, 0, 12]) { ctx.beginPath(); ctx.arc(gx, 0, 11, -1.1, 1.1); ctx.stroke(); }
  ctx.fillStyle = '#10202e'; ctx.beginPath(); ctx.arc(20, -4, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(21, -5, 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawBird(x, y, ph) {
  const flap = Math.sin(S.t * 6 + ph) * 5;
  ctx.strokeStyle = 'rgba(24,38,56,.75)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + flap); ctx.quadraticCurveTo(x - 4, y - 4, x, y);
  ctx.quadraticCurveTo(x + 4, y - 4, x + 13, y + flap);
  ctx.stroke();
}
function draw() {
  /* dawn sky */
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, '#31456e'); sky.addColorStop(0.55, '#c97e5d'); sky.addColorStop(1, '#f2c184');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, WATER_Y);
  const sun = ctx.createRadialGradient(690, 330, 8, 690, 330, 150);
  sun.addColorStop(0, 'rgba(255,240,200,.95)'); sun.addColorStop(0.25, 'rgba(255,205,130,.75)'); sun.addColorStop(1, 'rgba(255,180,110,0)');
  ctx.fillStyle = sun; ctx.fillRect(500, 150, 400, 230);
  ctx.fillStyle = '#ffeec2'; ctx.beginPath(); ctx.arc(690, 330, 34, 0, Math.PI * 2); ctx.fill();
  for (const b of birds) drawBird(b.x, b.y + Math.sin(S.t * 0.9 + b.ph) * 4, b.ph);
  /* far hills + pines */
  ctx.fillStyle = '#3d5470';
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 60) ctx.lineTo(x, WATER_Y - 46 - Math.sin(x * 0.011) * 30 - (x % 180 === 0 ? 22 : 0));
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#22384f';
  for (let i = 0; i < 26; i++) {
    const x = 18 + i * 37, h = 34 + ((i * 53) % 30), y = WATER_Y - 6;
    ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x - 11, y); ctx.lineTo(x + 11, y); ctx.closePath(); ctx.fill();
  }
  /* water */
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, '#e8a06b'); water.addColorStop(0.18, '#5d8fa8'); water.addColorStop(1, '#173d57');
  ctx.fillStyle = water; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  ctx.strokeStyle = 'rgba(255,230,190,.5)'; ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const y = WATER_Y + 14 + i * 10, off = Math.sin(S.t * 1.4 + i * 1.7) * 16;
    const cx = 690 + off * (1 + i * 0.12), len = 26 + i * 5;
    ctx.beginPath(); ctx.moveTo(cx - len / 2, y); ctx.lineTo(cx + len / 2, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.16)';
  for (let i = 0; i < 16; i++) {
    const y = WATER_Y + 24 + ((i * 61) % 190), x = (i * 173 + S.t * 14) % (W + 120) - 60;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 26, y - 4, x + 52, y); ctx.stroke();
  }
  /* ambient fish shadows under the surface */
  for (const a of ambient) {
    drawFishShape(a.x, a.y + Math.sin(S.t * 1.6 + a.ph) * 5, a.s, a.dir, SPECIES[a.spIdx], 0.34, S.t * 7 + a.ph);
  }
  /* reeds */
  ctx.strokeStyle = '#2e5238'; ctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const x = 876 + (i % 7) * 13, base = H - 4, sway = Math.sin(S.t * 1.2 + i) * 4;
    ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + sway, base - 70, x + sway * 2, base - 118 - (i * 29) % 40); ctx.stroke();
  }
  /* dock */
  ctx.fillStyle = '#6e4e2e';
  for (let i = 0; i < 6; i++) ctx.fillRect(28 + i * 42, DOCK.y, 38, 13);
  ctx.fillStyle = '#54391f';
  ctx.fillRect(52, DOCK.y + 12, 14, 92); ctx.fillRect(212, DOCK.y + 12, 14, 92);
  ctx.fillStyle = '#7d5a36'; ctx.fillRect(20, DOCK.y - 4, 268, 7);
  /* crate on the dock */
  ctx.fillStyle = '#8a4f35'; ctx.fillRect(58, DOCK.y - 34, 34, 30);
  ctx.fillStyle = '#a86a45'; ctx.fillRect(58, DOCK.y - 34, 34, 7);
  /* fisher (original, simple shapes) */
  const fx = DOCK.x, fy = DOCK.y - 4, lean = S.phase === 'reeling' ? -7 : S.holding ? 5 : 0;
  ctx.strokeStyle = '#2c3e50'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx, fy - 52); ctx.lineTo(fx - 13, fy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fx, fy - 52); ctx.lineTo(fx + 16, fy); ctx.stroke();
  ctx.strokeStyle = '#b3543e'; ctx.lineWidth = 15;
  ctx.beginPath(); ctx.moveTo(fx, fy - 52); ctx.lineTo(fx + lean, fy - 98); ctx.stroke();
  ctx.fillStyle = '#e8b88a'; ctx.beginPath(); ctx.arc(fx + lean + 2, fy - 112, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9c95c';
  ctx.beginPath(); ctx.ellipse(fx + lean + 2, fy - 120, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(fx + lean - 11, fy - 134, 26, 14);
  /* rod + arm */
  const tip = { x: ROD_TIP.x + (S.phase === 'reeling' ? Math.sin(S.t * 22) * 4 : 0), y: ROD_TIP.y - (S.holding ? S.power * 26 : 0) };
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(fx + 14, fy - 84);
  ctx.quadraticCurveTo(fx + 78, fy - 122, tip.x, tip.y); ctx.stroke();
  ctx.strokeStyle = '#b3543e'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(fx + lean, fy - 92); ctx.lineTo(fx + 34, fy - 78); ctx.stroke();
  /* line + bobber + hooked fish */
  if (S.bobber) {
    const b = S.bobber;
    const dip = S.phase === 'bite' ? 13 + Math.sin(S.t * 26) * 4 : Math.sin(S.t * 2.4) * 2.5;
    const by = S.phase === 'flying' ? b.y : b.y + dip;
    ctx.strokeStyle = 'rgba(255,250,235,.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    const sag = S.phase === 'reeling' ? 4 : 46;
    ctx.quadraticCurveTo((tip.x + b.x) / 2, Math.max(tip.y, by) + sag, b.x, by); ctx.stroke();
    if (S.phase !== 'flying') {
      for (const r of b.ripples) {
        if (r.a <= 0) continue;
        ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, r.a)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, r.r * 1.7, r.r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (S.phase === 'bite') {
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.ellipse(b.x, b.y + 5, 26 + i * 20 + Math.sin(S.t * 9) * 4, 7 + i * 5, 0, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = '#fff7e0'; ctx.font = 'bold 34px Georgia'; ctx.textAlign = 'center';
        ctx.fillText('!', b.x, by - 34);
      }
    }
    /* bobber: red over white, the classic */
    ctx.fillStyle = '#d94f3d'; ctx.beginPath(); ctx.arc(b.x, by, 8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fff7e0'; ctx.beginPath(); ctx.arc(b.x, by, 8, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = '#7a2d20'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(b.x, by, 8, 0, Math.PI * 2); ctx.stroke();
    if (S.phase === 'reeling' || S.phase === 'caught') {
      const hx = S.phase === 'caught' ? DOCK.x + 92 : DOCK.x + 96 + S.reelDist * (b.x - DOCK.x - 110);
      const hy = S.phase === 'caught' ? DOCK.y - 58 + Math.sin(S.t * 9) * 7 : WATER_Y + 66 + S.reelDist * 46;
      drawFishShape(hx, hy, 1.15, -1, S.fish, 0.96, S.t * 13);
      if (S.phase === 'reeling') {
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        for (let i = 0; i < 7; i++) {
          ctx.beginPath();
          ctx.arc(hx + Math.sin(S.t * 17 + i * 2.4) * 30, hy - 14 - ((S.t * 60 + i * 13) % 26), 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  /* title-phase showcase: a Golden Koi leaping at first light */
  if (S.phase === 'title') {
    const lx = 560 + Math.sin(S.t * 0.7) * 60, ly = WATER_Y + 88 - Math.abs(Math.sin(S.t * 1.5)) * 66;
    drawFishShape(lx, ly, 1.5, 1, SPECIES[6], 0.98, S.t * 11);
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(lx, WATER_Y + 94, 58, 12, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (S.paused) {
    ctx.fillStyle = 'rgba(8,22,36,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff7e0'; ctx.font = 'bold 46px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('Paused — press P', W / 2, H / 2);
  }
}

/* ---------- input ---------- */
function press() {
  if (S.paused) return;
  if (S.phase === 'title' || S.phase === 'over') return;
  if (S.phase === 'aim') beginCharge();
  else if (S.phase === 'waiting' || S.phase === 'bite') strike();
  else if (S.phase === 'reeling') S.holding = true;
}
function release() {
  if (S.phase === 'aim') releaseCast();
  S.holding = false;
}
canvas.addEventListener('mousedown', press);
window.addEventListener('mouseup', release);
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') { e.preventDefault(); press(); }
  else if (e.key === 'p' || e.key === 'P') { S.paused = !S.paused; }
  else if (e.key === 'r' || e.key === 'R') startDay();
  else if (e.key === 'm' || e.key === 'M') { S.sound = !S.sound; setHint(S.sound ? 'Sound on.' : 'Sound off.'); }
  else if (e.key === 'Enter' && (S.phase === 'title' || S.phase === 'over')) startDay();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') release(); });
$('startBtn').addEventListener('click', startDay);
$('pauseBtn').addEventListener('click', () => { S.paused = !S.paused; });
$('restartBtn').addEventListener('click', startDay);
$('soundBtn').addEventListener('click', () => { S.sound = !S.sound; });

/* ---------- dock shop ---------- */
$('sellBtn').addEventListener('click', () => {
  if (!S.caught.length) return;
  const sum = S.caught.reduce((a, f) => a + f.value, 0);
  S.coins += sum; S.soldValue += sum; S.soldCount += S.caught.length; S.caught = [];
  sfx.coin(); showToast(`Sold for ${sum} coins. The shopkeeper nods approvingly.`);
  refreshPanel();
});
$('baitBtn').addEventListener('click', () => {
  if (S.bait || S.coins < BAIT_COST) return;
  S.coins -= BAIT_COST; S.bait = true; sfx.coin();
  showToast('Sweet bait on the hook — rarer fish, quicker bites.');
  refreshPanel();
});
$('rodBtn').addEventListener('click', () => {
  if (S.rod || S.coins < ROD_COST) return;
  S.coins -= ROD_COST; S.rod = true; sfx.coin();
  showToast('Willow rod in hand — the line forgives a heavier pull.');
  refreshPanel();
});

/* ---------- staged frames for screenshots (?shot=…) ---------- */
function stageShot(name) {
  S.sound = false;
  if (name === 'title') { S.phase = 'title'; S.t = 2.1; }
  if (name === 'cast') {
    startDay(); S.casts = 17; S.coins = 64; S.soldValue = 64; S.soldCount = 3;
    S.phase = 'waiting'; S.power = 0.82;
    S.bobber = { x: 742, y: WATER_Y + 75, tx: 742, t: 1, ripples: [{ r: 16, a: 0.7 }, { r: 30, a: 0.45 }] };
    S.fish = { ...SPECIES[4], kg: 1.6, value: 93 }; S.biteAt = 1e9; S.t = 3.4;
    setHint('Watch the bobber. The moment it dips and rings — press Space / click to strike!');
    refreshPanel();
  }
  if (name === 'bite') {
    startDay(); S.casts = 16; S.coins = 64; S.soldValue = 64; S.soldCount = 3;
    S.phase = 'reeling'; S.power = 0.82; S.holding = true;
    S.bobber = { x: 742, y: WATER_Y + 75, tx: 742, t: 1, ripples: [{ r: 22, a: 0.6 }] };
    S.fish = { ...SPECIES[6], kg: 1.9, value: 247 };
    S.tension = 0.58; S.reelDist = 0.55; S.t = 4.2;
    meterWrap.hidden = false; meterLabel.textContent = 'Line tension — hold to reel, ease off in the red';
    meterZone.style.left = '30%'; meterZone.style.width = '42%';
    meterFill.style.width = '58%';
    setHint('A Golden Koi is on! Hold to reel it in; release when the tension nears the red or the line snaps.');
    refreshPanel();
  }
  if (name === 'log') {
    startDay(); S.casts = 9; S.coins = 118; S.soldValue = 118; S.soldCount = 5; S.bait = true;
    S.caught = [
      { ...SPECIES[1], kg: 0.8, value: 21 },
      { ...SPECIES[3], kg: 2.1, value: 92 },
      { ...SPECIES[4], kg: 1.6, value: 93 },
      { ...SPECIES[5], kg: 3.4, value: 224 },
      { ...SPECIES[6], kg: 1.9, value: 247 },
    ];
    S.phase = 'caught';
    S.bobber = { x: 700, y: WATER_Y + 70, tx: 700, t: 1, ripples: [{ r: 18, a: 0.6 }] };
    S.fish = S.caught[S.caught.length - 1]; S.t = 5.0;
    showToast('Caught: <b>Golden Koi</b> — 1.9 kg, worth 247 coins!<br>Catch #10 is in the log.', 60000);
    setHint('In the log it goes. Sell at the dock shop, or cast again.');
    refreshPanel();
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot); else refreshPanel();

/* ---------- main loop ---------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!S.paused && !shot) update(dt);
  /* staged frame: keep the toast, freeze the scene */
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
