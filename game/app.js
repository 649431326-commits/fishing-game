'use strict';
/* First Cast — a dawn fishing game in one file.
   Canvas scene, WebAudio beeps, no assets, no network.
   Loop: charge a cast, wait for the dip, strike, then play the tension
   meter to land the fish. Twenty casts to make 300 coins of catch. */

const W = 960, H = 600;
const HORIZON = 302;          // where sky meets water
const GOAL = 300;             // coins of day's worth to win
const TOTAL_CASTS = 20;
const BITE_WINDOW = 0.85;     // seconds to strike once the bobber dips

const canvas = document.getElementById('lake');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const els = {
  hint: $('hint'), toast: $('toast'),
  casts: $('hudCasts'), coins: $('hudCoins'), caught: $('hudCaught'),
  worthVal: $('worthVal'), worthFill: $('worthFill'),
  powerFill: $('powerFill'), powerLabel: $('powerLabel'),
  tensionFill: $('tensionFill'), tensionLabel: $('tensionLabel'),
  log: $('log'), sellBtn: $('sellBtn'), sellVal: $('sellVal'),
  baitBtn: $('baitBtn'), rodBtn: $('rodBtn'),
  title: $('titleCard'), end: $('endCard'), endTitle: $('endTitle'),
  endText: $('endText'), pause: $('pauseCard'),
  startBtn: $('startBtn'), againBtn: $('againBtn'),
  soundBtn: $('soundBtn'), restartBtn: $('restartBtn'),
  stage: $('stage'),
};

/* Seeded RNG (mulberry32): ambient fish and staged frames stay stable,
   while a normal game seeds itself from the clock. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shot = new URLSearchParams(location.search).get('shot');
const rand = mulberry32(shot ? 20261213 : (Date.now() % 2147483647));
const rr = (lo, hi) => lo + rand() * (hi - lo);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* Species: weight range (kg), coins per kg, rarity weight (lower = rarer),
   and the colours the canvas fish is painted with. */
const SPECIES = [
  { name: 'Dawn Minnow',  kg: [0.1, 0.4], price: 18,  w: 30, body: '#b8c9c2', belly: '#eef3e4', fin: '#7e9a90' },
  { name: 'Reed Perch',   kg: [0.3, 1.1], price: 26,  w: 26, body: '#7d9b4e', belly: '#e6e3b8', fin: '#c46a3a' },
  { name: 'Copper Bream', kg: [0.5, 1.8], price: 34,  w: 18, body: '#b07a45', belly: '#ecd3a4', fin: '#7d4f2a' },
  { name: 'Silver Pike',  kg: [0.8, 3.2], price: 44,  w: 12, body: '#9fb4bc', belly: '#eef4f2', fin: '#5d7d88' },
  { name: 'Amber Trout',  kg: [0.6, 2.4], price: 58,  w: 8,  body: '#c98a3d', belly: '#f6e3b4', fin: '#9a4a2e' },
  { name: 'Moon Catfish', kg: [1.5, 5.0], price: 66,  w: 4,  body: '#5d6478', belly: '#c9cdd8', fin: '#3c4254' },
  { name: 'Golden Koi',   kg: [0.9, 2.8], price: 130, w: 2,  body: '#f2a93b', belly: '#ffe9b0', fin: '#e06a28' },
];

function rollFish(power, sweetBait) {
  const weights = SPECIES.map((s, i) => {
    let w = s.w;
    if (sweetBait && i >= 3) w *= 2.4;        // bait smells wonderful to the good ones
    if (power > 0.75 && i >= 4) w *= 2.0;     // deep water, better fish
    return w;
  });
  let total = weights.reduce((a, b) => a + b, 0);
  let pick = rand() * total, idx = 0;
  while (pick > weights[idx]) { pick -= weights[idx]; idx++; }
  const s = SPECIES[idx];
  const kg = Math.round(rr(s.kg[0], s.kg[1]) * 10) / 10;
  return { species: s, index: idx, kg, value: Math.max(2, Math.round(kg * s.price)) };
}

/* ---- sound: tiny WebAudio beeps, nothing to download ---- */
let audioCtx = null;
let muted = !!shot;
function beep(freq, dur, type, gain, slideTo) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain || 0.06, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch (e) { /* silence is also a lake sound */ }
}
const sfx = {
  cast:   () => beep(520, 0.22, 'sine', 0.045, 980),
  splash: () => beep(240, 0.16, 'triangle', 0.05, 120),
  bite:   () => { beep(880, 0.1, 'square', 0.035); setTimeout(() => beep(1174, 0.14, 'square', 0.035), 90); },
  reel:   () => beep(660 + rand() * 160, 0.05, 'triangle', 0.018),
  caught: () => [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'sine', 0.055), i * 110)),
  snap:   () => beep(1400, 0.28, 'sawtooth', 0.05, 180),
  coin:   () => { beep(988, 0.09, 'square', 0.03); setTimeout(() => beep(1319, 0.16, 'square', 0.03), 80); },
  buy:    () => beep(740, 0.14, 'sine', 0.05, 990),
};

/* ---- game state ---- */
const S = {
  phase: 'title',        // title | idle | charging | flying | waiting | bite | reeling | caught | ended
  paused: false,
  time: 0,
  castsLeft: TOTAL_CASTS,
  coins: 0,
  caughtCount: 0,
  log: [],               // fish in the basket, unsold
  sweetBait: false,
  willowRod: false,
  power: 0, powerDir: 1,
  bobber: { x: 318, y: 392 },
  castFrom: { x: 318, y: 392 }, castTo: { x: 620, y: 440 }, flyT: 0,
  waitT: 0, biteT: 0,
  fish: null,            // the one on the line / just landed
  distance: 0, tension: 0, holding: false, struggleSeed: 0,
  caughtT: 0, reelSfxT: 0,
  ripples: [], droplets: [],
  toastT: 0,
};

/* Ambient fish shadows drifting under the surface. */
const shadows = Array.from({ length: 9 }, () => ({
  x: rr(330, 930), y: rr(345, 545), len: rr(34, 78),
  speed: rr(6, 20) * (rand() < 0.5 ? -1 : 1), phase: rr(0, Math.PI * 2),
}));
/* Fixed sparkle seeds so the sun-glitter path does not boil. */
const glitter = Array.from({ length: 90 }, () => ({
  x: rr(-1, 1), y: rand(), len: rr(6, 30), phase: rr(0, Math.PI * 2),
}));
const stars = Array.from({ length: 70 }, () => ({ x: rand() * W, y: rand() * 150, r: rr(0.6, 1.7) }));
const ripplesSeed = Array.from({ length: 46 }, () => ({
  x: rand() * W, y: rr(HORIZON + 14, H - 16), len: rr(18, 64), phase: rr(0, Math.PI * 2),
}));

function logValue() { return S.log.reduce((a, f) => a + f.value, 0); }
function dayWorth() { return S.coins + logValue(); }

let toastTimer = null;
function toast(msg, sticky) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

const HINTS = {
  title: 'Press Enter, or the button, to begin.',
  idle: 'Hold Space or the mouse to charge your cast.',
  charging: 'Release in the golden zone for deep water…',
  flying: 'Away it goes…',
  waiting: 'Watch the bobber. Strike the moment it dips!',
  bite: 'Now! Strike!',
  reeling: 'Hold to reel — ease off when the line sings.',
  caught: 'Into the basket it goes.',
  ended: 'That was the last cast of the dawn.',
};

function refreshPanel() {
  els.casts.textContent = S.castsLeft;
  els.coins.textContent = S.coins;
  els.caught.textContent = S.caughtCount;
  const worth = dayWorth();
  els.worthVal.textContent = worth;
  els.worthFill.style.width = clamp(worth / GOAL * 100, 0, 100) + '%';
  els.hint.textContent = S.paused ? 'Paused — press P to keep fishing.' : HINTS[S.phase];

  const pct = Math.round(S.power * 100);
  els.powerFill.style.width = (S.phase === 'charging' || S.phase === 'waiting' ||
    S.phase === 'bite' || S.phase === 'reeling' ? pct : 0) + '%';
  els.powerLabel.textContent = S.phase === 'charging'
    ? pct + '%' + (S.power > 0.75 ? ' · deep water' : '')
    : (S.phase === 'waiting' || S.phase === 'bite' || S.phase === 'reeling') ? pct + '%' : '—';

  const tpct = Math.round(S.tension * 100);
  els.tensionFill.style.width = tpct + '%';
  els.tensionLabel.textContent =
    S.phase !== 'reeling' ? 'slack' :
    S.tension > 0.78 ? tpct + '% — about to snap!' :
    S.tension > 0.45 ? tpct + '% — hold steady' : tpct + '% — safe';

  if (!S.log.length) {
    els.log.innerHTML = '<li class="empty">Nothing in the basket yet.</li>';
  } else {
    els.log.innerHTML = S.log.map((f) =>
      '<li' + (f.index >= 4 ? ' class="rare"' : '') + '><span class="name">' + f.species.name +
      '</span><span class="kg">' + f.kg.toFixed(1) + ' kg</span>' +
      '<span class="val">' + f.value + 'c</span></li>').join('');
  }
  const canShop = S.phase === 'idle' || S.phase === 'caught';
  els.sellBtn.disabled = !canShop || !S.log.length;
  els.sellVal.textContent = S.log.length ? '(+' + logValue() + 'c)' : '';
  els.baitBtn.disabled = !canShop || S.sweetBait || S.coins < 40;
  els.baitBtn.innerHTML = S.sweetBait
    ? 'Sweet bait — in the water <small>· rarer, quicker</small>'
    : 'Sweet bait — 40c <small>· rarer, quicker bites</small>';
  els.rodBtn.disabled = !canShop || S.willowRod || S.coins < 90;
  els.rodBtn.innerHTML = S.willowRod
    ? 'Willow rod — in hand <small>· slower tension</small>'
    : 'Willow rod — 90c <small>· slower tension</small>';
  els.soundBtn.textContent = 'Sound: ' + (muted ? 'off' : 'on');
}

/* ================= drawing ================= */

function drawFishShape(x, y, len, species, flip, alpha) {
  const hgt = len * 0.42;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -1 : 1, 1);
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  // tail
  ctx.fillStyle = species.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.68, -hgt * 0.62);
  ctx.quadraticCurveTo(-len * 0.58, 0, -len * 0.68, hgt * 0.62);
  ctx.closePath(); ctx.fill();
  // dorsal fin
  ctx.beginPath();
  ctx.moveTo(-len * 0.18, -hgt * 0.42);
  ctx.quadraticCurveTo(len * 0.02, -hgt * 0.95, len * 0.24, -hgt * 0.4);
  ctx.quadraticCurveTo(0, -hgt * 0.28, -len * 0.18, -hgt * 0.42);
  ctx.fill();
  // body
  const grad = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  grad.addColorStop(0, species.body);
  grad.addColorStop(0.62, species.body);
  grad.addColorStop(1, species.belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, len / 2, hgt / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  // pectoral fin
  ctx.fillStyle = species.fin;
  ctx.beginPath();
  ctx.ellipse(len * 0.1, hgt * 0.22, len * 0.13, hgt * 0.16, 0.6, 0, Math.PI * 2);
  ctx.fill();
  // gill arcs
  ctx.strokeStyle = 'rgba(20,30,40,0.35)';
  ctx.lineWidth = Math.max(1, len * 0.02);
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(len * (0.22 - i * 0.09), 0, hgt * (0.4 - i * 0.05), -1.1, 1.1);
    ctx.stroke();
  }
  // scale flecks
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(-len * 0.05 - i * len * 0.13, hgt * 0.05, hgt * 0.3, -0.9, 0.9);
    ctx.stroke();
  }
  // eye + mouth (skipped for translucent underwater shadows)
  if (ctx.globalAlpha < 0.5) { ctx.restore(); return; }
  ctx.fillStyle = '#14202c';
  ctx.beginPath(); ctx.arc(len * 0.36, -hgt * 0.12, Math.max(1.6, len * 0.045), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(len * 0.375, -hgt * 0.17, Math.max(0.7, len * 0.016), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,40,0.5)';
  ctx.beginPath(); ctx.arc(len * 0.47, hgt * 0.08, len * 0.05, 0.4, 2.2); ctx.stroke();
  ctx.restore();
}

function pine(x, baseY, h, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(x - h * 0.03, baseY - h * 0.18, h * 0.06, h * 0.18);
  for (let i = 0; i < 3; i++) {
    const wHalf = h * (0.3 - i * 0.07);
    const yBase = baseY - h * (0.14 + i * 0.26);
    ctx.beginPath();
    ctx.moveTo(x - wHalf, yBase);
    ctx.lineTo(x, yBase - h * 0.42);
    ctx.lineTo(x + wHalf, yBase);
    ctx.closePath(); ctx.fill();
  }
}

function drawScene() {
  const t = S.time;
  // --- sky ---
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, '#16294d');
  sky.addColorStop(0.45, '#3c4d78');
  sky.addColorStop(0.78, '#c96f4a');
  sky.addColorStop(1, '#f2a65a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 2);
  ctx.fillStyle = 'rgba(255,244,214,0.75)';
  for (const s of stars) {
    ctx.globalAlpha = clamp(0.75 - s.y / 170, 0, 0.75);
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // dawn clouds, lit from below
  ctx.fillStyle = 'rgba(247,190,140,0.34)';
  const cloud = (x, y, w) => {
    for (const [dx, dy, r] of [[0, 0, 0.32], [0.3, -0.1, 0.42], [0.62, 0, 0.3], [0.45, 0.08, 0.36]]) {
      ctx.beginPath();
      ctx.ellipse(x + dx * w, y + dy * w * 0.3, r * w * 0.55, r * w * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  cloud(90, 92, 240); cloud(560, 58, 300); cloud(760, 128, 210);
  ctx.fillStyle = 'rgba(70,80,120,0.35)';
  cloud(300, 140, 260);

  const sunX = 688, sunY = HORIZON - 4;

  // --- far hills and pines ---
  const ridge = (base, amp, colour, seedOff) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON);
    for (let x = 0; x <= W; x += 24) {
      const y = base - amp * (0.55 + 0.45 * Math.sin(x * 0.008 + seedOff)) -
        amp * 0.35 * Math.sin(x * 0.021 + seedOff * 2.7);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, HORIZON);
    ctx.closePath(); ctx.fill();
  };
  ridge(HORIZON - 66, 46, '#44557e', 1.3);
  ridge(HORIZON - 30, 34, '#2c3d5c', 4.1);
  // --- sun, rising between the ridges, glow spilling over the shore ---
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 250);
  glow.addColorStop(0, 'rgba(255,214,140,0.9)');
  glow.addColorStop(0.25, 'rgba(255,170,90,0.4)');
  glow.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 270, sunY - 270, 540, 290);
  ctx.fillStyle = '#ffe3a1';
  ctx.beginPath(); ctx.arc(sunX, sunY, 33, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(sunX, sunY, 24, Math.PI, 0); ctx.fill();
  for (let i = 0; i < 26; i++) {
    const x = 14 + i * 37 + Math.sin(i * 7.3) * 9;
    pine(x, HORIZON - 8 - Math.abs(Math.sin(i * 2.9)) * 20, 34 + (i % 5) * 7, '#1d2c46');
  }
  // near shore band
  ctx.fillStyle = '#1a2a42';
  ctx.fillRect(0, HORIZON - 7, W, 9);

  // --- water ---
  const water = ctx.createLinearGradient(0, HORIZON, 0, H);
  water.addColorStop(0, '#d98a58');
  water.addColorStop(0.16, '#77687a');
  water.addColorStop(0.42, '#33506e');
  water.addColorStop(1, '#142c47');
  ctx.fillStyle = water;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  // sun-glitter path
  ctx.lineCap = 'round';
  for (const g of glitter) {
    const y = HORIZON + 8 + g.y * (H - HORIZON - 30);
    const spread = 16 + g.y * 130;
    const x = sunX + g.x * spread + Math.sin(t * 1.4 + g.phase) * 5;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + g.phase));
    ctx.strokeStyle = 'rgba(255,205,120,' + (0.55 * tw * (1 - g.y * 0.55)).toFixed(3) + ')';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - g.len / 2, y);
    ctx.lineTo(x + g.len / 2, y);
    ctx.stroke();
  }
  // drifting ripple strokes
  for (const r of ripplesSeed) {
    const x = ((r.x + t * 7) % (W + 80)) - 40;
    const a = 0.1 + 0.12 * Math.abs(Math.sin(t * 0.9 + r.phase));
    ctx.strokeStyle = 'rgba(214,232,244,' + a.toFixed(3) + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, r.y + Math.sin(t + r.phase) * 1.5);
    ctx.lineTo(x + r.len, r.y + Math.sin(t + r.phase) * 1.5);
    ctx.stroke();
  }

  // ambient fish shadows
  for (const f of shadows) {
    const x = f.x + Math.sin(t * 0.14 + f.phase) * 46 + t * f.speed % 60;
    const y = f.y + Math.sin(t * 0.8 + f.phase) * 4;
    drawFishShape(x, y, f.len, { body: '#0d2036', belly: '#0d2036', fin: '#0d2036' },
      f.speed < 0, 0.34);
  }

  drawReeds(t);
  drawDockAndFisher(t);
  drawLineAndBobber(t);

  // expanding rings + splash droplets
  for (const r of S.ripples) {
    ctx.strokeStyle = 'rgba(230,242,250,' + (0.55 * (1 - r.age / r.life)).toFixed(3) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, 6 + r.age * 46, (6 + r.age * 46) * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(235,246,252,0.9)';
  for (const d of S.droplets) {
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
  }

  if (S.phase === 'title') drawLeapingKoi(t);
  if (S.phase === 'bite') {
    ctx.fillStyle = '#ffe9bb';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8;
    ctx.fillText('!', S.bobber.x, S.bobber.y - 34 - Math.sin(t * 18) * 3);
    ctx.shadowBlur = 0;
  }
}

function drawReeds(t) {
  ctx.lineCap = 'round';
  for (let i = 0; i < 15; i++) {
    const x = 898 + i * 4.6 + Math.sin(i * 3.7) * 5;
    const hgt = 120 + (i % 6) * 22;
    const sway = Math.sin(t * 1.1 + i * 0.8) * 7;
    ctx.strokeStyle = i % 3 ? '#2e4a3a' : '#3c5f45';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.quadraticCurveTo(x + sway * 0.4, H - hgt * 0.6, x + sway, H - hgt);
    ctx.stroke();
    if (i % 4 === 1) {  // cattail head
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x + sway, H - hgt);
      ctx.lineTo(x + sway * 1.05, H - hgt + 26);
      ctx.stroke();
    }
  }
  // a few on the far left too, behind the dock
  for (let i = 0; i < 6; i++) {
    const x = 8 + i * 6;
    const hgt = 90 + (i % 4) * 18;
    ctx.strokeStyle = '#2a4436';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.quadraticCurveTo(x + 4, H - hgt * 0.6, x + Math.sin(t + i) * 5, H - hgt);
    ctx.stroke();
  }
}

const ROD_BASE = { x: 196, y: 414 };
function rodTip(t) {
  const bend = S.phase === 'charging' ? S.power * 26 :
    S.phase === 'reeling' ? 14 + S.tension * 34 :
    S.phase === 'bite' ? 30 : 8;
  return { x: 322 - bend * 0.55, y: 336 + bend + Math.sin(t * 1.6) * 2 };
}

function drawDockAndFisher(t) {
  // posts into the water
  ctx.fillStyle = '#3d2c1e';
  for (const px of [46, 150, 258]) ctx.fillRect(px, 486, 13, 96);
  ctx.fillStyle = 'rgba(10,25,40,0.35)';
  for (const px of [46, 150, 258]) ctx.fillRect(px - 4, 556, 21, 5);
  // deck planks, slight perspective
  const deck = ctx.createLinearGradient(0, 452, 0, 500);
  deck.addColorStop(0, '#8a6844');
  deck.addColorStop(1, '#5f452c');
  ctx.fillStyle = deck;
  ctx.beginPath();
  ctx.moveTo(6, 470); ctx.lineTo(300, 452); ctx.lineTo(322, 486); ctx.lineTo(20, 504);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,26,14,0.55)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 7; i++) {
    const x = 6 + i * 44;
    ctx.beginPath(); ctx.moveTo(x, 470 - i * 2.6); ctx.lineTo(x + 20, 503 - i * 2.6); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(14, 487); ctx.lineTo(310, 469); ctx.stroke();
  // basket waiting for fish
  ctx.fillStyle = '#a37c46';
  ctx.beginPath();
  ctx.moveTo(88, 448); ctx.lineTo(132, 448); ctx.lineTo(124, 478); ctx.lineTo(96, 478);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,48,20,0.7)';
  ctx.lineWidth = 2;
  for (const yy of [456, 465, 473]) { ctx.beginPath(); ctx.moveTo(90, yy); ctx.lineTo(130, yy); ctx.stroke(); }
  ctx.strokeStyle = '#7d5c30';
  ctx.beginPath(); ctx.arc(110, 448, 21, Math.PI, 0); ctx.stroke();
  if (S.log.length) {  // a tail sticking out of the basket
    const top = S.log[S.log.length - 1];
    ctx.save();
    ctx.translate(112, 446); ctx.rotate(-0.7);
    drawFishShape(0, 0, 52, top.species, false, 1);
    ctx.restore();
  }

  // --- the fisher ---
  const fx = 178, feetY = 464;
  ctx.strokeStyle = '#24344c';
  ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx, feetY - 52); ctx.lineTo(fx - 8, feetY); ctx.stroke();       // back leg
  ctx.beginPath(); ctx.moveTo(fx + 4, feetY - 52); ctx.lineTo(fx + 20, feetY - 2); ctx.stroke(); // front leg
  ctx.fillStyle = '#1b1409';
  ctx.fillRect(fx - 16, feetY - 3, 17, 6);
  ctx.fillRect(fx + 14, feetY - 5, 17, 6);
  // coat
  const lean = S.phase === 'charging' ? -S.power * 6 : S.phase === 'reeling' ? -6 - S.tension * 7 : 0;
  ctx.fillStyle = '#31556e';
  ctx.beginPath();
  ctx.moveTo(fx - 17, feetY - 48);
  ctx.quadraticCurveTo(fx - 20 + lean, feetY - 96, fx - 6 + lean, feetY - 112);
  ctx.lineTo(fx + 15 + lean, feetY - 110);
  ctx.quadraticCurveTo(fx + 20, feetY - 78, fx + 16, feetY - 48);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c96f4a';  // scarf
  ctx.fillRect(fx - 7 + lean, feetY - 116, 20, 9);
  // head + straw hat
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath(); ctx.arc(fx + 4 + lean, feetY - 126, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e3c078';
  ctx.beginPath(); ctx.ellipse(fx + 4 + lean, feetY - 134, 27, 7, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(fx + 4 + lean, feetY - 140, 14, 9, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#b3543a';
  ctx.fillRect(fx - 10 + lean, feetY - 137, 28, 4);
  // arms to the rod grip
  ctx.strokeStyle = '#31556e';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(fx + 10 + lean, feetY - 100); ctx.lineTo(ROD_BASE.x, ROD_BASE.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fx + 8 + lean, feetY - 88); ctx.lineTo(ROD_BASE.x + 22, ROD_BASE.y - 13); ctx.stroke();
  ctx.fillStyle = '#e8b98d';
  ctx.beginPath(); ctx.arc(ROD_BASE.x, ROD_BASE.y, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ROD_BASE.x + 22, ROD_BASE.y - 13, 5.5, 0, Math.PI * 2); ctx.fill();

  // --- rod, curved under load ---
  const tip = rodTip(t);
  ctx.strokeStyle = S.willowRod ? '#7d9b4e' : '#6b4a2f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ROD_BASE.x - 14, ROD_BASE.y + 9);
  ctx.quadraticCurveTo(268, 352, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,220,180,0.8)';
  ctx.lineWidth = 1.6;
  for (const u of [0.45, 0.7, 0.9]) {
    const gx = lerp(lerp(ROD_BASE.x, 268, u), lerp(268, tip.x, u), u);
    const gy = lerp(lerp(ROD_BASE.y, 352, u), lerp(352, tip.y, u), u);
    ctx.beginPath(); ctx.arc(gx, gy + 4, 3, 0, Math.PI * 2); ctx.stroke();
  }
  // reel
  ctx.fillStyle = '#2b2b33';
  ctx.beginPath(); ctx.arc(ROD_BASE.x + 8, ROD_BASE.y + 9, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c9a45c';
  ctx.beginPath(); ctx.arc(ROD_BASE.x + 8, ROD_BASE.y + 9, 3.4, 0, Math.PI * 2); ctx.fill();
}

function fishOnLinePos(t) {
  // Where the hooked fish thrashes: between the dock and where it bit,
  // pulled closer as S.distance falls.
  const near = { x: 352, y: 492 };
  const far = S.castTo;
  return {
    x: lerp(near.x, far.x, clamp(S.distance, 0, 1)),
    y: lerp(near.y, far.y, clamp(S.distance, 0, 1)) + Math.sin(t * 9) * 3,
  };
}

function drawLineAndBobber(t) {
  const tip = rodTip(t);
  const inWater = ['waiting', 'bite', 'reeling'].includes(S.phase);
  const target = S.phase === 'reeling' ? fishOnLinePos(t) : S.bobber;
  const sag = S.phase === 'reeling' || S.phase === 'bite' ? 6 :
    S.phase === 'flying' ? 26 : 44;
  ctx.strokeStyle = 'rgba(245,240,220,0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo((tip.x + target.x) / 2, Math.max(tip.y, target.y) + sag, target.x, target.y);
  ctx.stroke();

  if (S.phase === 'reeling' && S.fish) {
    const p = fishOnLinePos(t);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(t * 7) * 0.35 - 0.15);
    drawFishShape(0, 0, 54 + S.fish.kg * 13, S.fish.species, true, 1);
    ctx.restore();
  }
  if (S.phase === 'caught' && S.fish) {
    // held up beside the dock, dripping
    const lift = Math.sin(clamp(S.caughtT / 1.7, 0, 1) * Math.PI);
    ctx.save();
    ctx.translate(330, 452 - lift * 58);
    ctx.rotate(-0.5 + Math.sin(t * 10) * 0.12);
    drawFishShape(0, 0, 62 + S.fish.kg * 14, S.fish.species, false, 1);
    ctx.restore();
  }

  if (S.phase === 'title' || S.phase === 'ended') return;
  // the bobber: red over white
  const dip = S.phase === 'bite' ? 9 : 0;
  const bob = inWater ? Math.sin(t * 2.6) * 2.4 : Math.sin(t * 2) * 3;
  const bx = S.bobber.x, by = S.bobber.y + bob + dip;
  if (S.phase !== 'reeling') {
    ctx.fillStyle = '#f4efe2';
    ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#d63c2e';
    ctx.beginPath(); ctx.arc(bx, by, 8, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(30,30,40,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx - 8, by); ctx.lineTo(bx + 8, by); ctx.stroke();
    ctx.fillStyle = '#f4efe2';
    ctx.fillRect(bx - 1.4, by - 15, 2.8, 8);
  }
}

function drawLeapingKoi(t) {
  // A Golden Koi arcs out of the glitter on the title screen.
  const cycle = (t % 3.6) / 3.6;
  const arc = Math.sin(cycle * Math.PI);
  const x = 560 + cycle * 230;
  const y = 468 - arc * 128;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lerp(-0.85, 0.85, cycle));
  drawFishShape(0, 0, 118, SPECIES[6], false, 1);
  ctx.restore();
  if (arc < 0.25) {  // splash where it left / will land
    ctx.strokeStyle = 'rgba(235,246,252,0.65)';
    ctx.lineWidth = 2;
    for (const sx of [560, 790]) {
      ctx.beginPath();
      ctx.ellipse(sx, 472, 26 + arc * 30, 8 + arc * 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/* ================= gameplay ================= */

function spawnRipple(x, y, life) {
  S.ripples.push({ x, y, age: 0, life: life || 1.4 });
}
function spawnSplash(x, y, n, spread) {
  for (let i = 0; i < n; i++) {
    S.droplets.push({
      x: x + rr(-8, 8), y,
      vx: rr(-spread, spread), vy: rr(-190, -70),
      r: rr(1.4, 3.2), age: 0,
    });
  }
}

function startGame() {
  S.castsLeft = TOTAL_CASTS;
  S.coins = 0;
  S.caughtCount = 0;
  S.log = [];
  S.sweetBait = false;
  S.willowRod = false;
  S.fish = null;
  S.power = 0; S.tension = 0; S.holding = false;
  S.ripples = []; S.droplets = [];
  S.paused = false;
  els.title.classList.add('hidden');
  els.end.classList.add('hidden');
  els.pause.classList.add('hidden');
  S.phase = 'idle';
  restBobber();
  toast('Dawn. Twenty casts — make them count.');
  refreshPanel();
}

function restBobber() {
  const tip = rodTip(S.time);
  S.bobber.x = tip.x + 4;
  S.bobber.y = tip.y + 52;
}

function beginCharge() {
  S.phase = 'charging';
  S.power = 0;
  S.powerDir = 1;
  refreshPanel();
}

function throwCast() {
  S.castsLeft--;
  const p = S.power;
  S.castFrom = { x: S.bobber.x, y: S.bobber.y };
  S.castTo = { x: 372 + p * 498, y: 508 - p * 118 };
  S.flyT = 0;
  S.phase = 'flying';
  sfx.cast();
  refreshPanel();
}

function landBobber() {
  S.bobber.x = S.castTo.x;
  S.bobber.y = S.castTo.y;
  S.phase = 'waiting';
  // Sweet bait brings the bite sooner; far water takes a little longer.
  S.waitT = rr(1.6, 4.6) * (S.sweetBait ? 0.55 : 1) + S.power * 0.8;
  spawnRipple(S.bobber.x, S.bobber.y + 4, 1.8);
  spawnRipple(S.bobber.x, S.bobber.y + 4, 2.6);
  spawnSplash(S.bobber.x, S.bobber.y, 12, 55);
  sfx.splash();
  refreshPanel();
}

function wasteCast(msg) {
  toast(msg);
  S.fish = null;
  S.tension = 0;
  S.holding = false;
  finishCast();
}

function finishCast() {
  if (S.castsLeft <= 0) {
    endDay();
  } else {
    S.phase = 'idle';
    restBobber();
  }
  refreshPanel();
}

function strike() {
  S.fish = rollFish(S.power, S.sweetBait);
  S.distance = 0.3 + S.power * 0.65;
  S.tension = 0.18;
  S.holding = false;
  S.struggleSeed = rr(0, 100);
  S.phase = 'reeling';
  spawnSplash(S.bobber.x, S.bobber.y, 16, 80);
  toast('Hooked! Something ' + (S.fish.kg > 2 ? 'heavy' : 'lively') + ' is on…');
  sfx.splash();
  refreshPanel();
}

function landFish() {
  const f = S.fish;
  S.log.push(f);
  S.caughtCount++;
  S.phase = 'caught';
  S.caughtT = 0;
  S.tension = 0;
  S.holding = false;
  toast(f.species.name + ' — ' + f.kg.toFixed(1) + ' kg, worth ' + f.value + 'c!');
  sfx.caught();
  refreshPanel();
}

function snapLine() {
  const name = S.fish ? S.fish.species.name : 'fish';
  toast('Snap! The ' + name + ' is gone with your hook.');
  sfx.snap();
  S.fish = null;
  S.tension = 0;
  S.holding = false;
  finishCast();
}

function endDay() {
  S.phase = 'ended';
  const worth = dayWorth();
  const won = worth >= GOAL;
  els.endTitle.textContent = won ? 'A fine dawn\'s fishing' : 'The fish keep their secrets';
  els.endText.innerHTML =
    'You caught <strong>' + S.caughtCount + '</strong> fish worth <strong>' + worth +
    ' coins</strong> all told — ' +
    (won ? 'past the ' + GOAL + '-coin goal. The dock shop will talk about this one.'
         : 'short of the ' + GOAL + '-coin goal. Tomorrow the lake resets its luck.');
  els.end.classList.remove('hidden');
  if (won) sfx.caught();
  refreshPanel();
}

/* ---- the one-button verb: press / release ---- */
function press() {
  if (S.paused) return;
  switch (S.phase) {
    case 'idle': beginCharge(); break;
    case 'waiting': wasteCast('Too soon — you struck at a shadow. Cast wasted.'); break;
    case 'bite': strike(); break;
    case 'reeling': S.holding = true; break;
    case 'caught': S.caughtT = Math.max(S.caughtT, 1.65); break;
    default: break;
  }
}
function release() {
  if (S.paused) return;
  if (S.phase === 'charging') throwCast();
  if (S.phase === 'reeling') S.holding = false;
}

/* ---- per-frame update ---- */
function update(dt) {
  S.time += dt;
  for (const r of S.ripples) r.age += dt;
  S.ripples = S.ripples.filter((r) => r.age < r.life);
  for (const d of S.droplets) {
    d.age += dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.vy += 620 * dt;
  }
  S.droplets = S.droplets.filter((d) => d.age < 0.85);

  switch (S.phase) {
    case 'idle':
      restBobber();
      break;
    case 'charging': {
      S.power += S.powerDir * dt * 0.85;
      if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
      if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
      restBobber();
      refreshPanel();
      break;
    }
    case 'flying': {
      S.flyT += dt / 0.72;
      const u = clamp(S.flyT, 0, 1);
      S.bobber.x = lerp(S.castFrom.x, S.castTo.x, u);
      S.bobber.y = lerp(S.castFrom.y, S.castTo.y, u) - Math.sin(u * Math.PI) * 150;
      if (S.flyT >= 1) landBobber();
      break;
    }
    case 'waiting': {
      S.waitT -= dt;
      if (rand() < dt * 0.7) spawnRipple(S.bobber.x + rr(-26, 26), S.bobber.y + rr(-4, 8), 1.6);
      if (S.waitT <= 0) {
        S.phase = 'bite';
        S.biteT = BITE_WINDOW;
        spawnRipple(S.bobber.x, S.bobber.y + 6, 1.2);
        spawnSplash(S.bobber.x, S.bobber.y, 8, 45);
        sfx.bite();
        refreshPanel();
      }
      break;
    }
    case 'bite': {
      S.biteT -= dt;
      if (rand() < dt * 9) spawnRipple(S.bobber.x, S.bobber.y + 8, 1.0);
      if (S.biteT <= 0) wasteCast('Too slow — it spat the hook and left. Cast wasted.');
      break;
    }
    case 'reeling': {
      const struggle = 0.65 + 0.55 * Math.abs(Math.sin(S.time * 2.3 + S.struggleSeed)) +
        (rand() < dt * 0.55 ? rr(0.4, 0.9) : 0);   // sudden lunges
      const heft = 1 + S.fish.kg * 0.12;            // heavier fish, harder work
      if (S.holding) {
        S.distance -= dt * 0.19 / heft;
        S.tension += dt * 0.36 * struggle * heft * (S.willowRod ? 0.6 : 1);
        S.reelSfxT -= dt;
        if (S.reelSfxT <= 0) { sfx.reel(); S.reelSfxT = 0.16; }
        if (rand() < dt * 7) {
          const p = fishOnLinePos(S.time);
          spawnSplash(p.x, p.y, 4, 60);
          spawnRipple(p.x, p.y + 6, 1.1);
        }
      } else {
        S.tension -= dt * 0.6;
        S.distance += dt * 0.028 * heft;            // it takes a little line back
      }
      S.tension = clamp(S.tension, 0, 1.05);
      S.distance = clamp(S.distance, 0, 1);
      if (S.tension >= 1) snapLine();
      else if (S.distance <= 0.02) landFish();
      else refreshPanel();
      break;
    }
    case 'caught': {
      S.caughtT += dt;
      if (S.caughtT >= 1.7) { S.fish = null; finishCast(); }
      break;
    }
    default: break;
  }
}

/* ---- shop ---- */
els.sellBtn.addEventListener('click', () => {
  if (!S.log.length) return;
  const sum = logValue();
  S.coins += sum;
  S.log = [];
  toast('Sold the basket for ' + sum + ' coins.');
  sfx.coin();
  refreshPanel();
});
els.baitBtn.addEventListener('click', () => {
  if (S.sweetBait || S.coins < 40) return;
  S.coins -= 40;
  S.sweetBait = true;
  toast('Sweet bait on the hook. The good fish will notice.');
  sfx.buy();
  refreshPanel();
});
els.rodBtn.addEventListener('click', () => {
  if (S.willowRod || S.coins < 90) return;
  S.coins -= 90;
  S.willowRod = true;
  toast('A willow rod — it bends so the line does not have to.');
  sfx.buy();
  refreshPanel();
});

/* ---- input ---- */
els.startBtn.addEventListener('click', startGame);
els.againBtn.addEventListener('click', startGame);
els.restartBtn.addEventListener('click', startGame);
els.soundBtn.addEventListener('click', () => { muted = !muted; refreshPanel(); });

els.stage.addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) return;
  e.preventDefault();
  press();
});
window.addEventListener('mouseup', release);
els.stage.addEventListener('touchstart', (e) => {
  if (e.target.closest('button')) return;
  e.preventDefault();
  press();
}, { passive: false });
window.addEventListener('touchend', release);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) press();
  } else if (e.code === 'Enter') {
    if (S.phase === 'title' || S.phase === 'ended') startGame();
  } else if (e.code === 'KeyP') {
    if (S.phase !== 'title' && S.phase !== 'ended') {
      S.paused = !S.paused;
      els.pause.classList.toggle('hidden', !S.paused);
      refreshPanel();
    }
  } else if (e.code === 'KeyR') {
    startGame();
  } else if (e.code === 'KeyM') {
    muted = !muted;
    refreshPanel();
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') { e.preventDefault(); release(); }
});
window.addEventListener('blur', () => {
  // Losing focus mid-hold must not leave the reel (or a charge) stuck on:
  // ease off the line, and quietly cancel a charge that never threw.
  S.holding = false;
  if (S.phase === 'charging') {
    S.phase = 'idle';
    S.power = 0;
    restBobber();
    refreshPanel();
  }
});

/* ================= staged frames (?shot=…) =================
   Deterministic scenes for screenshots: frozen, muted, same every load. */
function stagedFish(index, kg) {
  const s = SPECIES[index];
  return { species: s, index, kg, value: Math.max(2, Math.round(kg * s.price)) };
}

function stageShot(name) {
  S.time = 2.35;
  const basket = [stagedFish(1, 0.9), stagedFish(2, 1.4), stagedFish(0, 0.3)];

  if (name === 'title') {
    S.time = 1.05;               // koi mid-leap behind the title
    S.phase = 'title';
  } else if (name === 'cast') {
    els.title.classList.add('hidden');
    S.phase = 'waiting';
    S.castsLeft = 17; S.coins = 64; S.caughtCount = 3; S.log = basket;
    S.power = 0.78;
    S.castTo = { x: 372 + 0.78 * 498, y: 508 - 0.78 * 118 };
    S.bobber = { x: S.castTo.x, y: S.castTo.y };
    S.ripples = [
      { x: S.bobber.x, y: S.bobber.y + 5, age: 0.5, life: 1.8 },
      { x: S.bobber.x, y: S.bobber.y + 5, age: 1.1, life: 2.4 },
      { x: S.bobber.x - 90, y: S.bobber.y + 26, age: 0.8, life: 1.8 },
    ];
  } else if (name === 'bite') {
    els.title.classList.add('hidden');
    S.phase = 'reeling';
    S.castsLeft = 14; S.coins = 64; S.caughtCount = 3; S.log = basket;
    S.power = 0.78;
    S.castTo = { x: 372 + 0.78 * 498, y: 508 - 0.78 * 118 };
    S.bobber = { x: S.castTo.x, y: S.castTo.y };
    S.fish = stagedFish(6, 1.9);         // a Golden Koi on the line
    S.distance = 0.48;
    S.tension = 0.58;                    // firm, but safely under the snap
    S.holding = true;
    const p = fishOnLinePos(S.time);
    S.ripples = [
      { x: p.x, y: p.y + 8, age: 0.3, life: 1.2 },
      { x: p.x, y: p.y + 8, age: 0.75, life: 1.4 },
    ];
    S.droplets = Array.from({ length: 16 }, (_, i) => ({
      x: p.x + Math.sin(i * 2.4) * 34,
      y: p.y - 8 - Math.abs(Math.cos(i * 1.7)) * 42,
      vx: 0, vy: 0, r: 1.6 + (i % 3) * 0.7, age: 0,
    }));
    toast('Hooked! Something heavy is on…', true);
  } else if (name === 'log') {
    els.title.classList.add('hidden');
    S.phase = 'idle';
    S.castsLeft = 9; S.coins = 119; S.caughtCount = 5;
    S.log = [
      stagedFish(1, 0.8),   // Reed Perch   21c
      stagedFish(3, 1.2),   // Silver Pike  53c
      stagedFish(4, 1.8),   // Amber Trout 104c
      stagedFish(5, 3.8),   // Moon Catfish 251c
      stagedFish(6, 1.9),   // Golden Koi  247c  → basket 676c, day's worth 795
    ];
    restBobber();
    toast('Golden Koi — 1.9 kg, worth 247c!', true);
  }
  refreshPanel();
  drawScene();
}

/* ================= boot ================= */
if (shot) {
  stageShot(shot);               // frozen frame, no update loop
} else {
  refreshPanel();
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (!S.paused) update(dt);
    drawScene();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
