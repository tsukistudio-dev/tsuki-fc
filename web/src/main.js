import * as THREE from '../vendor/three.module.js';
import { createStadium, PITCH, PITCH_HALF_L, PITCH_HALF_W, makeBallTexture } from './stadium.js';
import { createPlayerModel, animatePlayer } from './player.js';
import { loadAssets } from './assets.js';
import { Audio } from './audio.js';
import { ReplayBuffer } from './replay.js';
import { createFrontEnd } from './menu.js';
import { TEAMS, FORMATION, DIFFICULTY, HALF_LENGTHS, teamById } from './teams.js';

const params = new URLSearchParams(location.search);
const AUTO = params.get('auto') === '1';
const MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 820;

/* ------------------------------------------------------------------ setup -- */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: !MOBILE, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MOBILE ? 1.6 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 600);
camera.position.set(-4, 17.9, 38);

const ASSETS = await loadAssets();
const stadium = createStadium(scene, { mobile: MOBILE, assets: ASSETS });

/* ------------------------------------------------------------------- kits -- */
/* -------------------------------------------------------------- match config -- */
// Set by the front-end before every match: clubs, half length, difficulty.
let CFG = { home: TEAMS[0], away: TEAMS[1], minutes: 5, diff: DIFFICULTY[1] };

// The level you pick describes the opposition. Your own AI team-mates always
// play at the professional baseline, so a higher level really does make the
// other side harder instead of lifting both teams together.
const BASE_DIFF = DIFFICULTY[1];
function diffFor(team) { return team === teamA ? BASE_DIFF : CFG.diff; }

function kitOf(def) {
  return {
    primary: def.primary, secondary: def.secondary, pattern: def.pattern,
    shorts: def.shorts, sock: def.sock,
    gkPrimary: def.gkPrimary, gkSecondary: def.gkSecondary
  };
}

/* --------------------------------------------------------- player attributes -- */
// PES 2013 "Player ID": every player runs, turns, strikes and controls the ball
// differently. Levers: pace, acceleration, technique, power, mass.
const ROLE_ATTR = {
  GK: { pace: 58, accel: 62, tech: 60, power: 74, mass: 90, gait: 'keeper' },
  CB: { pace: 70, accel: 66, tech: 62, power: 82, mass: 94, gait: 'stopper' },
  LB: { pace: 84, accel: 86, tech: 72, power: 70, mass: 74, gait: 'fullback' },
  RB: { pace: 84, accel: 86, tech: 72, power: 70, mass: 74, gait: 'fullback' },
  CM: { pace: 76, accel: 80, tech: 86, power: 76, mass: 78, gait: 'playmaker' },
  LW: { pace: 92, accel: 94, tech: 88, power: 72, mass: 66, gait: 'winger' },
  RW: { pace: 92, accel: 94, tech: 88, power: 72, mass: 66, gait: 'winger' },
  ST: { pace: 86, accel: 88, tech: 80, power: 94, mass: 82, gait: 'striker' }
};
function attrRng(seed) {
  let s = (seed * 2654435761) % 2147483647 || 7;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

/* ------------------------------------------------------------------ teams -- */
function makeTeam(side, def, isUser) {
  return {
    side, def, kit: kitOf(def), names: def.names, isUser,
    dir: side === 0 ? 1 : -1,       // attacking direction on x
    players: [],
    score: 0,
    hasBall: false
  };
}

let teamA = null, teamB = null, teams = [];

function buildTeam(team) {
  FORMATION.forEach((f, i) => {
    const isGK = f.role === 'GK';
    const base = ROLE_ATTR[f.role] || ROLE_ATTR.CM;
    const arnd = attrRng(team.side * 977 + i * 131 + 7);
    const j = () => Math.round((arnd() - 0.5) * 10);
    const attr = {
      pace: base.pace + j(), accel: base.accel + j(), tech: base.tech + j(),
      power: base.power + j(), mass: base.mass + j(), gait: base.gait
    };
    const model = createPlayerModel(team.kit, { gk: isGK, number: i + 1 });
    model.root.scale.setScalar(1.12);
    scene.add(model.root);
    const p = {
      team, idx: i, role: f.role, isGK,
      name: team.names[i],
      home: { x: f.x, z: f.z },
      pos: new THREE.Vector3(team.dir * f.x, 0, f.z),
      vel: new THREE.Vector3(),
      facing: new THREE.Vector3(team.dir, 0, 0),
      speed: isGK ? 5.2 : 5.4 + (attr.pace / 100) * 2.0,
      accelRate: 5.0 + (attr.accel / 100) * 6.6,
      turnRate: 3.0 + (attr.tech / 100) * 3.4 + ((100 - attr.mass) / 100) * 1.8,
      shotPower: 0.86 + (attr.power / 100) * 0.30,
      tech: attr.tech / 100,
      mass: attr.mass / 100,
      gait: attr.gait,
      attr,
      model,
      kick: 0, dive: null, celebrate: 0,
      cooldown: 0, touchTimer: 0, passTimer: 0, shootTimer: 0, tackleCd: 0,
      recover: 0, lunge: 0, stamina: 1,
      runTimer: 0, runTarget: null, jockey: 0, feint: 0, lastInput: null
    };
    team.players.push(p);
  });
}

// (re)build both sides for a new match
function setupMatch(cfg) {
  CFG = cfg;
  for (const t of teams) for (const p of t.players) scene.remove(p.model.root);
  teamA = makeTeam(0, cfg.home, true);
  teamB = makeTeam(1, cfg.away, false);
  teams = [teamA, teamB];
  buildTeam(teamA);
  buildTeam(teamB);
  replayPlayers = teamA.players.concat(teamB.players);
}
let replayPlayers = [];
setupMatch(CFG);

/* ------------------------------------------------------------------- ball -- */
const ball = {
  mesh: new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 24, 18),
    new THREE.MeshStandardMaterial({ map: ASSETS.ball || makeBallTexture(), roughness: 0.42, metalness: 0.02 })
  ),
  pos: new THREE.Vector3(0, 0.115, 0),
  vel: new THREE.Vector3(),
  owner: null,
  lastTouch: null,
  freeTimer: 0,
  spin: new THREE.Vector3()
};
ball.mesh.castShadow = true;
ball.mesh.position.copy(ball.pos);
scene.add(ball.mesh);

/* ------------------------------------------------------------------ state -- */
const S = {
  phase: 'kickoff',       // kickoff | play | goal | restart | half | full
  clock: 0,               // match seconds (accelerated)
  half: 1,
  restartTimer: 0,
  restartInfo: null,
  goalTimer: 0,
  msgTimer: 0,
  celebrateTimer: 0,
  paused: true,
  possession: [0, 0],
  stats: { shots: 0, saves: 0 },
  possessionLock: 0
};
const MATCH_LENGTH = 45 * 60;     // match seconds per half
let CLOCK_RATE = 9;               // match seconds per real second (set from half length)

let controlled = null;
let input = { x: 0, y: 0, sprint: false, shootHeld: false, charge: 0,
  passHeld: false, passCharge: 0, pressHeld: false, assist: 'assist' };
let lastScorer = null;
let goalCamTimer = 0;
let goalCamTarget = new THREE.Vector3();

/* --------------------------------------------------------- player cursor ---- */
function makeCursor(color, opacity, withName) {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.42, 3),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false })
  );
  cone.rotation.x = Math.PI;
  cone.position.y = 2.5;
  cone.renderOrder = 998;
  g.add(cone);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.86, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacity * 0.85, depthWrite: false, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.renderOrder = 997;
  g.add(ring);

  let spr = null, ctx = null, tex = null, lastName = '';
  if (withName) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 128;
    ctx = canvas.getContext('2d');
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    spr.scale.set(2.6, 0.65, 1);
    spr.position.y = 3.05;
    spr.renderOrder = 999;
    g.add(spr);
  }

  const api = {
    g, cone, spr,
    setName(name) {
      if (!ctx || name === lastName) return;
      lastName = name;
      ctx.clearRect(0, 0, 512, 128);
      ctx.fillStyle = 'rgba(6,16,28,0.78)';
      ctx.beginPath();
      ctx.roundRect(6, 20, 500, 88, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,215,255,0.9)';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#eaf7ff';
      ctx.font = 'bold 54px "Segoe UI",Arial,sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, 256, 66);
      tex.needsUpdate = true;
    }
  };
  scene.add(g);
  return api;
}

const cursor = makeCursor(0x36e0ff, 0.98, true);
const nextCursor = makeCursor(0xffffff, 0.5, false);
let switchFlash = 0;

function updateCursors(dt) {
  if (replayMode || !controlled) { cursor.g.visible = false; nextCursor.g.visible = false; return; }
  cursor.g.visible = true;
  cursor.g.position.set(controlled.pos.x, 0, controlled.pos.z);
  cursor.setName(`${controlled.name}`);
  const t = performance.now() / 1000;
  cursor.cone.position.y = 2.45 + Math.sin(t * 4) * 0.07;
  cursor.cone.rotation.y += dt * 2.5;
  const pop = 1 + switchFlash * 0.9 + Math.sin(t * 6) * 0.05;
  cursor.cone.scale.setScalar(pop);
  switchFlash = Math.max(0, switchFlash - dt * 2.2);

  // next player indicator (who SWITCH would give you)
  const mate = nextSwitchTarget();
  if (mate) {
    nextCursor.g.visible = true;
    nextCursor.g.position.set(mate.pos.x, 0, mate.pos.z);
    nextCursor.cone.position.y = 2.3 + Math.sin(t * 4 + 1) * 0.05;
  } else {
    nextCursor.g.visible = false;
  }
}

function nextSwitchTarget() {
  if (!controlled) return null;
  const t = teamA;
  let best = null, bd = 1e9;
  for (const p of t.players) {
    if (p === controlled || p.isGK) continue;
    const d = Math.hypot(p.pos.x - ball.pos.x, p.pos.z - ball.pos.z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/* ------------------------------------------------------------------- HUD --- */
const el = {
  hud: document.getElementById('hud'),
  scoreH: document.getElementById('scoreH'),
  scoreA: document.getElementById('scoreA'),
  clock: document.getElementById('clock'),
  half: document.getElementById('half'),
  banner: document.getElementById('banner'),
  bannerMain: document.getElementById('bannerMain'),
  bannerSub: document.getElementById('bannerSub'),
  power: document.getElementById('power'),
  powerWrap: document.getElementById('powerWrap'),
  tag: document.getElementById('playerTag'),
  radar: document.getElementById('radar'),
  pauseBtn: document.getElementById('pauseBtn'),
  replayTag: document.getElementById('replayTag'),
  toast: document.getElementById('toast'),
  hintBar: document.getElementById('hintBar')
};
const radarCtx = el.radar.getContext('2d');

let toastTimer = null;
function toast(msg, ms = 1600) {
  if (!el.toast) return;
  el.toast.textContent = msg;
  el.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('on'), ms);
}

const replay = new ReplayBuffer({ seconds: 10, hz: 30, players: 22 });
let replayMode = null;

let bannerTimeout = null;
function showBanner(main, sub, ms = 2200) {
  el.bannerMain.textContent = main;
  el.bannerSub.textContent = sub || '';
  el.banner.classList.add('on');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => el.banner.classList.remove('on'), ms);
}

let lastScreen = { a: -1, b: -1, m: -1, h: -1 };
function updateHUD() {
  el.scoreH.textContent = teamA.score;
  el.scoreA.textContent = teamB.score;
  const shownClock = S.clock + (S.half === 2 ? MATCH_LENGTH : 0);
  const m = Math.floor(shownClock / 60), s = Math.floor(S.clock % 60);
  el.clock.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  el.half.textContent = S.half === 1 ? '1st half' : '2nd half';
  el.tag.textContent = controlled ? `you \u00b7 ${controlled.name}` : '';
  const mm = Math.floor(shownClock / 60);
  if (mm !== lastScreen.m || teamA.score !== lastScreen.a || teamB.score !== lastScreen.b || S.half !== lastScreen.h) {
    lastScreen = { a: teamA.score, b: teamB.score, m: mm, h: S.half };
    stadium.setScore(teamA.score, teamB.score, mm, S.half);
  }
  el.power.style.width = `${Math.round(input.charge * 100)}%`;
  el.powerWrap.classList.toggle('on', input.shootHeld && input.charge > 0.02);
}

function drawRadar() {
  const w = el.radar.width, h = el.radar.height;
  const g = radarCtx;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(18,46,28,0.85)';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(200,230,255,0.35)';
  g.lineWidth = 2;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.beginPath(); g.moveTo(w / 2, 8); g.lineTo(w / 2, h - 8); g.stroke();
  g.beginPath(); g.arc(w / 2, h / 2, 16, 0, 7); g.stroke();
  const X = (x) => 8 + ((x + PITCH_HALF_L) / PITCH.L) * (w - 16);
  const Z = (z) => 8 + ((z + PITCH_HALF_W) / PITCH.W) * (h - 16);
  for (const t of teams) {
    g.fillStyle = t === teamA ? '#4aa3ff' : '#ff6b73';
    for (const p of t.players) {
      g.beginPath(); g.arc(X(p.pos.x), Z(p.pos.z), p.isGK ? 3 : 3.6, 0, 7); g.fill();
    }
  }
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(X(ball.pos.x), Z(ball.pos.z), 3.2, 0, 7); g.fill();
}

/* ------------------------------------------------------------------ input -- */
const keys = {};
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  const k = e.key.toLowerCase();
  if (e.repeat) { keys[k] = true; return; }
  keys[k] = true;
  if (e.key === ' ' && !input.shootHeld) { input.shootHeld = true; input.charge = 0; }
  if (k === 'j' && !input.passHeld) { input.passHeld = true; input.passCharge = 0; }
  if (k === 'k') { input.pressHeld = true; doTackle(); }
  if (k === 'shift') tapSprint();
  if (k === 'm') toggleAssist();
  if (k === 'c') switchPlayer();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (e.key === ' ') { if (input.shootHeld) doShoot(); }
  if (k === 'j') doPass();
  if (k === 'k') input.pressHeld = false;
});

// touch joystick
const stickZone = document.getElementById('stickZone');
const stickBase = document.getElementById('stickBase');
const stickKnob = document.getElementById('stickKnob');
let stickId = null, stickOrigin = { x: 0, y: 0 };

function setKnob(dx, dy) {
  const max = 44;
  const len = Math.hypot(dx, dy);
  const k = len > max ? max / len : 1;
  stickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
}
stickZone.addEventListener('pointerdown', (e) => {
  stickId = e.pointerId;
  stickOrigin = { x: e.clientX, y: e.clientY };
  const r = stickZone.getBoundingClientRect();
  stickBase.style.left = `${e.clientX - r.left - 66}px`;
  stickBase.style.bottom = `${r.bottom - e.clientY - 66}px`;
  stickBase.style.opacity = '0.95';
  try { stickZone.setPointerCapture(e.pointerId); } catch (_) {}
});
stickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickId) return;
  const dx = e.clientX - stickOrigin.x, dy = e.clientY - stickOrigin.y;
  const max = 46;
  const len = Math.hypot(dx, dy) || 1;
  const k = Math.min(1, max / len);
  input.x = (dx * k) / max;
  input.y = (dy * k) / max;
  setKnob(dx * k, dy * k);
});
function endStick(e) {
  if (e.pointerId !== stickId) return;
  stickId = null;
  input.x = 0; input.y = 0;
  setKnob(0, 0);
  stickBase.style.left = '26px';
  stickBase.style.bottom = 'calc(22px + env(safe-area-inset-bottom))';
  stickBase.style.opacity = '0.55';
}
stickZone.addEventListener('pointerup', endStick);
stickZone.addEventListener('pointercancel', endStick);

// action buttons
function bindButton(id, onDown, onUp) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.classList.add('down');
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    onDown && onDown();
  });
  const up = (e) => { b.classList.remove('down'); onUp && onUp(); };
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
}
bindButton('btnPass', () => { input.passHeld = true; input.passCharge = 0; }, () => doPass());
bindButton('btnTackle', () => { input.pressHeld = true; doTackle(); }, () => { input.pressHeld = false; });
bindButton('assistChip', () => toggleAssist());
bindButton('btnShoot', () => { input.shootHeld = true; input.charge = 0; },
  () => { if (input.shootHeld) doShoot(); });
bindButton('btnSprint', () => { input.sprintTouch = true; tapSprint(); }, () => { input.sprintTouch = false; });
bindButton('btnSwitch', () => switchPlayer());

/* -------------------------------------------------------------- match flow -- */
function kickoff(teamIdx) {
  S.phase = 'kickoff';
  S.restartTimer = 1.6;
  S.restartInfo = { type: 'kickoff', team: teamIdx };
  ball.owner = null;
  ball.pos.set(0, 0.115, 0);
  ball.vel.set(0, 0, 0);
  ball.lastTouch = null;
  ball.freeTimer = 0;
  for (const t of teams) {
    for (const p of t.players) {
      const hx = t.dir * p.home.x, hz = p.home.z;
      p.pos.set(hx * 0.55, 0, hz * 0.7);
      p.vel.set(0, 0, 0);
      p.kick = 0; p.dive = null; p.celebrate = 0;
    }
  }
  // the kicking team's striker stands at the ball
  const t = teams[teamIdx];
  const st = t.players.find((p) => p.role === 'ST');
  if (st) { st.pos.set(-t.dir * 1.2, 0, 0.4); }
  const support = t.players.find((p) => p.role === 'CM');
  if (support) support.pos.set(-t.dir * 2.6, 0, -1.6);
  if (S.half === 1 && S.clock < 1) {
    showBanner('KICK OFF', `${CFG.home.name} v ${CFG.away.name}`, 1500);
  }
  Audio.whistle('short');
}

function startMatch(cfg) {
  if (cfg) setupMatch(cfg);
  CLOCK_RATE = 45 / Math.max(1, CFG.minutes);
  S.clock = 0;
  S.half = 1;
  S.phase = 'kickoff';
  S.paused = true;
  S.stats = { shots: [0, 0], onTarget: [0, 0], saves: [0, 0], tackles: [0, 0], poss: [0, 0], passes: [0, 0] };
  S.possession = [0, 0];
  teamA.score = 0; teamB.score = 0;
  teamA.dir = 1; teamB.dir = -1;
  for (const t of teams) for (const p of t.players) p.home.x = Math.abs(p.home.x);
  replay.reset();
  replayMode = null;
  controlled = null;
  kickoff(0);
  el.hud.classList.add('on');
  document.body.classList.remove('cine');
  el.hintBar.textContent = 'Hold pass / shoot for power · hold tackle to jockey · sprint + pass = one-two';
  el.hintBar.classList.add('on');
  updateHUD();
  Audio.resume();
  Audio.startCrowd();
  front.showLineup(CFG.home, CFG.away, () => {
    S.paused = false;
    Audio.whistle('long');
    setTimeout(() => el.hintBar.classList.remove('on'), 3200);
  });
}

function scoreGoal(scorer, team) {
  team.score++;
  S.stats.onTarget[team.side]++;
  lastScorer = scorer;
  S.phase = 'goal';
  S.goalTimer = 1.9;
  goalCamTimer = 1.9;
  goalCamTarget.set(team.dir * PITCH_HALF_L, 1.4, 0);
  showBanner('GOAL!', scorer ? scorer.name : '', 3200);
  Audio.goal();
  if (scorer) {
    scorer.celebrate = 2.8;
    for (const m of team.players) {
      if (m !== scorer && !m.isGK && Math.random() < 0.65) m.celebrate = 1.4 + Math.random();
    }
  }
  updateHUD();
}

/* ------------------------------------------------------------------ replay -- */
function playReplay(frames, speed, onDone) {
  if (!frames || frames.length < 8) { onDone && onDone(); return; }
  replayMode = { frames, t: 0, speed, onDone, dur: frames.length / replay.hz };
  el.replayTag.classList.add('on');
  document.body.classList.add('cine');
  S.paused = true;
  Audio.tense();
}

function endReplay() {
  const done = replayMode && replayMode.onDone;
  replayMode = null;
  el.replayTag.classList.remove('on');
  document.body.classList.remove('cine');
  S.paused = false;
  if (done) done();
}

function updateReplay(dt) {
  const rm = replayMode;
  rm.t += dt * rm.speed;
  const idx = rm.t * replay.hz;
  if (idx >= rm.frames.length - 1) { endReplay(); return; }
  const snap = ReplayBuffer.sample(rm.frames, idx);
  ball.pos.set(snap[0], snap[1], snap[2]);
  ball.mesh.position.copy(ball.pos);
  ball.mesh.rotation.y += dt * 3;
  for (let i = 0; i < replayPlayers.length; i++) {
    const p = replayPlayers[i];
    const f = ReplayBuffer.playerFrame(snap, i);
    p.pos.set(f.x, 0, f.z);
    p.facing.set(Math.sin(f.facing), 0, Math.cos(f.facing));
    p.model.root.position.set(f.x, 0, f.z);
    p.model.root.rotation.y = f.facing;
    animatePlayer(p.model, {
      speed: f.speed, kick: f.kick,
      dive: f.dive > 0.01 ? { dir: 1, t: f.dive } : null,
      celebrate: 0, gait: p.gait
    }, dt);
  }
}

function endHalf() {
  S.phase = 'half';
  S.restartTimer = 3.0;
  Audio.whistle('double');
  showBanner('HALF TIME', `${teamA.score} – ${teamB.score}`, 3000);
}

function endMatch() {
  S.phase = 'full';
  S.paused = true;
  Audio.whistle('full');
  showBanner('FULL TIME', `${teamA.score} – ${teamB.score}`, 2400);
  setTimeout(() => {
    if (S.phase !== 'full') return;
    const p = S.stats.poss;
    const total = p[0] + p[1];
    const hPoss = total > 0.5 ? Math.round((p[0] / total) * 100) : 50;
    front.showFull({
      home: CFG.home.name, away: CFG.away.name,
      hs: teamA.score, as: teamB.score,
      stats: [
        { label: 'Possession', h: `${hPoss}%`, a: `${100 - hPoss}%` },
        { label: 'Shots', h: S.stats.shots[0], a: S.stats.shots[1] },
        { label: 'On target', h: S.stats.onTarget[0], a: S.stats.onTarget[1] },
        { label: 'Saves', h: S.stats.saves[0], a: S.stats.saves[1] },
        { label: 'Tackles', h: S.stats.tackles[0], a: S.stats.tackles[1] }
      ]
    });
  }, 1600);
}

/* --------------------------------------------------------------- mechanics -- */
function nearestPlayer(team, toPos, filter) {
  let best = null, bd = 1e9;
  for (const p of team.players) {
    if (filter && !filter(p)) continue;
    const d = (p.pos.x - toPos.x) ** 2 + (p.pos.z - toPos.z) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function teamOfPlayer(p) { return p.team; }

function canPickup(p) {
  if (ball.freeTimer > 0) return false;
  if (p.passTimer > 0) return false;
  return true;
}

function giveBall(p) {
  if (ball.owner === p) return;
  if (ball.owner && ball.owner.team !== p.team) S.stats.tackles[p.team.side]++;
  S.possessionLock = 0.4;
  ball.owner = p;
  ball.lastTouch = p;
  p.touchTimer = 0.16;
}

function releaseBall(p, vel, lift = 0) {
  ball.owner = null;
  ball.vel.copy(vel);
  ball.vel.y = lift;
  ball.lastTouch = p;
  ball.freeTimer = 0.18;
  p.passTimer = 0.32;
}

function passTo(p, target, power = 1) {
  if (!target) return;
  const lead = 0.16;
  const dest = new THREE.Vector3(
    target.pos.x + target.vel.x * lead,
    0,
    target.pos.z + target.vel.z * lead
  );
  const dir = dest.sub(p.pos); dir.y = 0;
  const dist = dir.length();
  dir.normalize();
  const speed = THREE.MathUtils.clamp(10 + dist * 0.42, 11, 26) * power;
  const vel = dir.clone().multiplyScalar(speed);
  releaseBall(p, vel, dist > 22 ? 2.4 : 0.6);
  p.kick = 1;
  target.expect = 0.9;
}

function aimVector() {
  let ix = input.x, iy = input.y;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (keys['w'] || keys['arrowup']) iy -= 1;
  if (keys['s'] || keys['arrowdown']) iy += 1;
  const l = Math.hypot(ix, iy);
  if (l < 0.25) return null;
  return { x: ix / l, z: iy / l };
}

function toggleAssist() {
  input.assist = input.assist === 'assist' ? 'manual' : 'assist';
  const on = input.assist === 'assist';
  showBanner(on ? 'ASSISTED' : 'MANUAL', on ? 'passes snap to your teammate' : 'you aim and weight every pass', 1500);
  const chip = document.getElementById('assistChip');
  if (chip) { chip.textContent = on ? 'Assist' : 'Manual'; chip.classList.toggle('manual', !on); }
}

function doPass() {
  const power = 0.55 + input.passCharge * 0.9;
  input.passHeld = false; input.passCharge = 0;
  if (S.phase !== 'play' || !controlled) return;
  const p = controlled;
  if (ball.owner !== p) return;
  const aim = aimVector();

  if (input.assist === 'manual') {
    const dir = aim || { x: p.facing.x, z: p.facing.z };
    const dist = 8 + power * 22;
    const vel = new THREE.Vector3(dir.x, 0, dir.z).multiplyScalar(9 + dist * 0.5);
    releaseBall(p, vel, dist > 20 ? 2.1 : 0.5);
    p.kick = 1;
    return;
  }

  // assisted: the best mate inside the cone you are pointing at
  const aimDir = aim || { x: p.facing.x, z: p.facing.z };
  let best = null, bestScore = -1e9;
  for (const mate of p.team.players) {
    if (mate === p) continue;
    const dx = mate.pos.x - p.pos.x, dz = mate.pos.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3 || dist > 42) continue;
    const dirDot = (dx * aimDir.x + dz * aimDir.z) / dist;
    if (dirDot < 0.2) continue;
    let score = dirDot * 3.0 - dist * 0.03;
    score += (mate.pos.x - p.pos.x) * p.team.dir * 0.03;
    for (const opp of p.team === teamA ? teamB.players : teamA.players) {
      const t = ((opp.pos.x - p.pos.x) * dx + (opp.pos.z - p.pos.z) * dz) / (dist * dist);
      if (t > 0.05 && t < 0.95) {
        const px = p.pos.x + dx * t, pz = p.pos.z + dz * t;
        const off = Math.hypot(opp.pos.x - px, opp.pos.z - pz);
        if (off < 2.2) score -= 1.6;
      }
    }
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  if (best) {
    passTo(p, best, power);
    Audio.kick(0.35 + power * 0.35);
    S.stats.passes[p.team.side]++;
    // Sprint + pass: the receiver lays it straight back into your run.
    if (input.sprint && !p.isGK) startOneTwo(p, best);
  }
}

/* --------------------------------------------------------------- one-two --- */
// A proper PES one-two: the man you passed to returns it first time into the
// space you are running into, so the ball comes back to you on the move.
function startOneTwo(passer, receiver) {
  receiver.oneTwo = { back: passer, timer: 1.9 };
  passer.runTimer = 1.9;
  passer.runTarget = new THREE.Vector3(
    passer.pos.x + passer.team.dir * 13,
    0,
    passer.pos.z * 0.55 + (receiver.pos.z - passer.pos.z) * 0.25
  );
  toast('One-two');
}

function tryOneTwo(p) {
  const ot = p.oneTwo;
  if (!ot) return false;
  p.oneTwo = null;
  const passer = ot.back;
  if (!passer || ot.timer <= 0) return false;
  const lead = 0.34;
  const dest = new THREE.Vector3(
    passer.pos.x + passer.vel.x * lead + passer.team.dir * 2.6,
    0,
    passer.pos.z + passer.vel.z * lead
  );
  const dir = dest.sub(p.pos); dir.y = 0;
  const dist = dir.length();
  if (dist < 2) return false;
  dir.normalize();
  releaseBall(p, dir.multiplyScalar(THREE.MathUtils.clamp(11 + dist * 0.55, 12, 24)), dist > 18 ? 1.6 : 0.35);
  p.kick = 1;
  p.passTimer = 0.3;
  passer.runTimer = Math.max(passer.runTimer, 1.4);
  Audio.kick(0.4);
  return true;
}

function doShoot() {
  if (!input.shootHeld) return;
  input.shootHeld = false;
  if (S.phase !== 'play' || !controlled) { input.charge = 0; return; }
  const p = controlled;
  if (ball.owner !== p) { input.charge = 0; return; }
  const goalX = p.team.dir * PITCH_HALF_L;
  const dist = Math.abs(goalX - p.pos.x);
  const power = 0.35 + input.charge * 0.65;
  const aim = aimVector();
  const gk = (p.team === teamA ? teamB : teamA).players.find((q) => q.isGK);
  const gkZ = gk ? gk.pos.z : 0;

  // pressure kills accuracy and power, as in PES 2013
  let pressure = 0;
  for (const o of (p.team === teamA ? teamB : teamA).players) {
    if (o.isGK) continue;
    const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z);
    if (d < 3.2) pressure = Math.max(pressure, 1 - d / 3.2);
  }
  const spread = (1 - p.tech) * 1.5 + pressure * 1.9;

  let aimZ;
  if (input.assist === 'manual') {
    aimZ = THREE.MathUtils.clamp(p.pos.z + (aim ? aim.z : 0) * 30, -11, 11);
  } else {
    const corner = (gkZ > 0 ? -1 : 1) * (2.4 + Math.random() * 0.9);
    aimZ = THREE.MathUtils.clamp(corner + (aim ? aim.z * 1.8 : 0), -3.5, 3.5);
  }
  aimZ += (Math.random() - 0.5) * spread;

  const dir = new THREE.Vector3(goalX - p.pos.x, 0, aimZ - p.pos.z).normalize();
  const speed = (20 + power * 16 - Math.min(6, dist * 0.06)) * p.shotPower * (1 - pressure * 0.12);
  const vel = dir.multiplyScalar(speed);
  const lift = 0.6 + power * 2.6 - Math.min(2.2, dist * 0.03);
  releaseBall(p, vel, Math.max(0.2, lift));
  p.kick = 1;
  p.shootTimer = 0.6;
  input.charge = 0;
  S.stats.shots[p.team.side]++;
  Audio.kick(0.55 + power * 0.45);
  Audio.tense();
}

function doTackle() {
  if (S.phase !== 'play' || !controlled) return;
  const p = controlled;
  if (ball.owner === p) return;
  if (p.recover > 0 || p.tackleCd > 0) return;
  p.tackleCd = 0.8;
  const carrier = ball.owner;
  const dx = (carrier ? carrier.pos.x : ball.pos.x) - p.pos.x;
  const dz = (carrier ? carrier.pos.z : ball.pos.z) - p.pos.z;
  const d = Math.hypot(dx, dz) || 1;
  p.vel.x += (dx / d) * 1.9;
  p.vel.z += (dz / d) * 1.9;
  if (d > 2.2) { p.recover = 0.34; return; }
  if (carrier && carrier.team === p.team) return;
  const spd = Math.hypot(p.vel.x, p.vel.z);
  // Timing matters: the best moment to stick a foot in is just after his touch.
  const touchWindow = carrier ? THREE.MathUtils.clamp(1 - carrier.touchTimer * 3, 0, 1) : 1;
  const facing = carrier
    ? (dx * p.facing.x + dz * p.facing.z) / d
    : 1;
  const chance = THREE.MathUtils.clamp(
    0.30 + touchWindow * 0.24 + facing * 0.12 + p.mass * 0.16 - d * 0.10 - spd * 0.022
    - (carrier ? carrier.tech * 0.10 : 0), 0.10, 0.80);
  if (Math.random() < chance) {
    ball.owner = p; ball.lastTouch = p; p.touchTimer = 0.2; p.tackleCd = 0.45;
    if (carrier) { carrier.recover = 0.42; carrier.touchTimer = 0.2; }
    S.possessionLock = 0.3;
    S.stats.tackles[p.team.side]++;
    switchFlash = 1;
    Audio.tackle();
  } else {
    p.recover = 0.45;
    Audio.tackle();
  }
}

function switchPlayer() {
  if (S.phase !== 'play') return;
  const best = nextSwitchTarget();
  if (best) { controlled = best; switchFlash = 1; }
}

/* ------------------------------------------------------- skill moves ----- */
let lastSprintTap = 0;
function tapSprint() {
  const now = performance.now() / 1000;
  if (now - lastSprintTap < 0.36) {
    lastSprintTap = 0;
    if (S.phase === 'play' && controlled && ball.owner === controlled) knockOn();
    return;
  }
  lastSprintTap = now;
}

// Double-tap sprint: knock the ball past the man and go and get it.
function knockOn() {
  const p = controlled;
  const dir = new THREE.Vector3(p.facing.x, 0, p.facing.z).normalize();
  releaseBall(p, dir.multiplyScalar(11.5), 0.12);
  p.passTimer = 0.14;
  p.kick = 1;
  Audio.kick(0.45);
  toast('Knock-on');
}

/* -------------------------------------------------------------------- AI ---- */
function aiTargetFor(p) {
  const t = p.team;
  const dir = t.dir;
  const attack = t.hasBall;

  // how far up the pitch the ball is, in this team's attacking frame
  const ballAdvance = ball.pos.x * dir;
  const lineShift = THREE.MathUtils.clamp(ballAdvance * 0.6, -30, 26) + (attack ? 7 : -4);

  const atx = THREE.MathUtils.clamp(p.home.x + lineShift, -49, 47);
  const atz = THREE.MathUtils.clamp(p.home.z * 0.92 + ball.pos.z * 0.12, -31, 31);

  const target = new THREE.Vector3(dir * atx, 0, atz);

  // forwards make an extra run when the team is on the front foot
  if (attack && (p.role === 'ST' || p.role === 'LW' || p.role === 'RW')) {
    const push = THREE.MathUtils.clamp(ballAdvance * 0.35, 0, 12);
    target.x += dir * push;
    if (p.role !== 'ST') target.z += Math.sign(p.home.z) * 3;
  }
  return target;
}

function bestPassTarget(p) {
  let best = null, bestScore = -1e9;
  const dir = p.team.dir;
  for (const mate of p.team.players) {
    if (mate === p || mate.isGK) continue;
    const dx = mate.pos.x - p.pos.x, dz = mate.pos.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 5 || dist > 36) continue;
    let score = dx * dir * 0.06 - dist * 0.02;
    let blocked = false;
    for (const opp of (p.team === teamA ? teamB.players : teamA.players)) {
      const tt = ((opp.pos.x - p.pos.x) * dx + (opp.pos.z - p.pos.z) * dz) / (dist * dist);
      if (tt > 0.05 && tt < 0.95) {
        const px = p.pos.x + dx * tt, pz = p.pos.z + dz * tt;
        if (Math.hypot(opp.pos.x - px, opp.pos.z - pz) < 1.9) { blocked = true; break; }
      }
    }
    if (blocked) score -= 4;
    const opp = nearestPlayer(p.team === teamA ? teamB : teamA, mate.pos);
    if (opp) score -= Math.hypot(opp.pos.x - mate.pos.x, opp.pos.z - mate.pos.z) * 0.04;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

function aiShoot(p) {
  S.stats.shots[p.team.side]++;
  Audio.kick(0.75);
  const goalX = p.team.dir * PITCH_HALF_L;
  const dist = Math.abs(goalX - p.pos.x);
  // aim at the far corner more often than straight at the keeper
  const side = Math.sign(p.pos.z) || (Math.random() < 0.5 ? -1 : 1);
  const aimZ = THREE.MathUtils.clamp(side * (1.9 + Math.random() * 1.5) + (Math.random() - 0.5) * 2.6, -2.9, 2.9);
  const dir = new THREE.Vector3(goalX - p.pos.x, 0, aimZ - p.pos.z).normalize();
  const speed = 26 + Math.random() * 7 - Math.min(6, dist * 0.06);
  releaseBall(p, dir.multiplyScalar(speed), 0.8 + Math.random() * 1.6);
  p.kick = 1;
  p.shootTimer = 1.0;
}

function updateAI(p, dt) {
  if (p === controlled && !AUTO) return;
  if (p.isGK) { updateGK(p, dt); return; }

  const t = p.team;
  const oppTeam = t === teamA ? teamB : teamA;
  const dir = t.dir;
  const chaser = nearestPlayer(t, ball.pos, (q) => !q.isGK);
  const isChaser = chaser === p;
  let target = null;
  let speedMul = 0.95;

  if (ball.owner === p) {
    // ---------------- on the ball ----------------
    const D = diffFor(t);
    const goalX = dir * PITCH_HALF_L;
    const distGoal = Math.abs(goalX - p.pos.x);
    const nearestOpp = nearestPlayer(oppTeam, p.pos);
    const pressure = nearestOpp ? Math.hypot(nearestOpp.pos.x - p.pos.x, nearestOpp.pos.z - p.pos.z) : 99;

    // one decision every reaction window, so better levels think faster
    p.think = (p.think || 0) - dt;
    if (p.think <= 0) {
      p.think = D.aiReaction * (0.7 + Math.random() * 0.8);
      const inRange = distGoal < 20 && Math.abs(p.pos.z) < 17;
      const shootUrge = inRange ? 0.16 + (1 - distGoal / 22) * 0.34 + (pressure < 2.2 ? 0.10 : 0) : 0;
      if (p.shootTimer <= 0 && inRange && Math.random() < shootUrge) { aiShoot(p); return; }
      if (p.passTimer <= 0 && (pressure < 4.5 || Math.random() < 0.22)) {
        const mate = bestPassTarget(p);
        if (mate) {
          passTo(p, mate, D.aiPass);
          Audio.kick(0.4);
          if (Math.random() < 0.3) startOneTwo(p, mate);
          return;
        }
      }
    }
    // dribble at goal, bending away from the closest defender
    target = new THREE.Vector3(goalX, 0, THREE.MathUtils.clamp(p.pos.z * 0.8, -13, 13));
    if (nearestOpp && pressure < 7) {
      const away = new THREE.Vector3(p.pos.x - nearestOpp.pos.x, 0, p.pos.z - nearestOpp.pos.z).normalize();
      target.add(away.multiplyScalar(6));
    }
    speedMul = 1.02;
  } else if (t.hasBall) {
    // ---------------- supporting ----------------
    target = aiTargetFor(p);
    speedMul = 0.9;
    const carrier = ball.owner;
    const marker = carrier ? nearestPlayer(oppTeam, carrier.pos) : null;
    const carrierSpace = carrier && marker
      ? Math.hypot(marker.pos.x - carrier.pos.x, marker.pos.z - carrier.pos.z) : 99;
    // with space ahead, the front three attack the gap behind the defence
    if (carrierSpace > 5.5 && (p.role === 'ST' || p.role === 'LW' || p.role === 'RW')) {
      target.x += dir * 7;
      target.z += Math.sign(p.home.z || 1) * 2.5;
      speedMul = 1.0;
    }
  } else {
    // ---------------- defending ----------------
    if (isChaser) {
      target = new THREE.Vector3(ball.pos.x + ball.vel.x * 0.1, 0, ball.pos.z + ball.vel.z * 0.1);
      speedMul = 1.05;
    } else {
      target = aiTargetFor(p);
      // second man presses, others screen the middle
      const second = nearestPlayer(t, ball.pos, (q) => !q.isGK && q !== chaser);
      if (second === p) {
        target.lerp(new THREE.Vector3(ball.pos.x, 0, ball.pos.z), 0.45);
      }
      speedMul = 0.92;
    }
  }

  if (!target) return;
  const to = new THREE.Vector3(target.x - p.pos.x, 0, target.z - p.pos.z);
  const d = to.length();
  if (d > 0.35) {
    to.normalize();
    const sp = p.speed * speedMul * diffFor(p.team).aiSpeed * (d > 5 ? 1 : Math.max(0.35, d / 5));
    steerTo(p, to.x, to.z, sp, dt);
    p.facing.set(to.x, 0, to.z).normalize();
  } else {
    steerTo(p, 0, 0, 0, dt);
  }
}

function updateGK(p, dt) {
  const dirSign = p.team.dir;
  const ownGoalX = -dirSign * PITCH_HALF_L;

  const ballDist = Math.abs(ball.pos.x - ownGoalX);
  const aggression = THREE.MathUtils.clamp(1 - ballDist / 26, 0, 1);
  let targetX = ownGoalX + dirSign * (0.9 + aggression * 2.8);
  let targetZ = THREE.MathUtils.clamp(ball.pos.z * 0.44, -3.2, 3.2);

  const towardGoal = (ball.vel.x * dirSign) < -6;
  if (towardGoal && !p.wasToward) { p.reactTimer = 0.07; p.readErr = (Math.random() - 0.5) * 1.6; }
  p.wasToward = towardGoal;
  p.reactTimer = Math.max(0, (p.reactTimer || 0) - dt);
  let interceptT = 99, zPred = 0;
  if (towardGoal) {
    interceptT = (ownGoalX - ball.pos.x) / ball.vel.x;
    if (interceptT > 0 && interceptT < 2.2) {
      zPred = ball.pos.z + ball.vel.z * interceptT + (p.readErr || 0);
      targetZ = THREE.MathUtils.clamp(zPred, -3.9, 3.9);
      targetX = ownGoalX + dirSign * 0.7;
    }
  }

  if (!p.dive && p.reactTimer <= 0 && towardGoal && interceptT > 0 && interceptT < 0.6 &&
      Math.abs(zPred - p.pos.z) > 0.5 && Math.abs(zPred) < 5.4) {
    p.dive = {
      dir: Math.sign(zPred - p.pos.z) || 1,
      t: 0, dur: 0.5,
      targetZ: THREE.MathUtils.clamp(zPred, -4.3, 4.3)
    };
  }

  if (p.dive) {
    p.dive.t = Math.min(1, p.dive.t + dt / p.dive.dur);
    const slide = 6.4 * dt;
    p.pos.z += THREE.MathUtils.clamp(p.dive.targetZ - p.pos.z, -slide, slide);
    p.pos.x = ownGoalX + dirSign * 0.6;
    if (p.dive.t >= 1) p.dive = null;
  } else {
    const speed = 5.6;
    p.pos.x += THREE.MathUtils.clamp(targetX - p.pos.x, -speed * dt, speed * dt);
    p.pos.z += THREE.MathUtils.clamp(targetZ - p.pos.z, -speed * dt, speed * dt);
  }

  p.vel.set(0, 0, 0);
  p.facing.set(dirSign, 0, 0);

  if (ball.owner) return;

  if (Math.abs(ball.vel.x) < 1) return;
  const tHit = (p.pos.x - ball.pos.x) / ball.vel.x;
  if (tHit < -0.05 || tHit > 0.45) return;
  const zHit = ball.pos.z + ball.vel.z * tHit;
  const yHit = ball.pos.y + ball.vel.y * tHit - 0.5 * 15.5 * tHit * tHit;
  const reachZ = p.dive ? 1.15 : 0.86;
  const reachY = p.dive ? 1.95 : 2.6;
  const headingIn = ball.vel.x * dirSign < -1;
  if (!headingIn) return;

  if (Math.abs(zHit - p.pos.z) < reachZ && yHit > -0.1 && yHit < reachY) {
    const catchIt = Math.random() < 0.56;
    const side = Math.sign(zHit - p.pos.z) || 1;
    if (catchIt) {
      ball.vel.set(0, 0, 0);
      ball.pos.y = 0.9;
      ball.pos.z = p.pos.z;
      ball.freeTimer = 0.5;
      ball.lastTouch = p;
    } else {
      ball.vel.set(dirSign * (8 + Math.random() * 6), 2.4, side * (6 + Math.random() * 6));
      ball.freeTimer = 0.18;
      ball.lastTouch = p;
    }
    S.stats.saves[p.team.side]++;
    const atk = ball.lastTouch && ball.lastTouch.team !== p.team
      ? ball.lastTouch.team.side : (p.team.side === 0 ? 1 : 0);
    S.stats.onTarget[atk]++;
    Audio.save();
    p.dive = null;
  }
}

/* --------------------------------------------------------------- physics ---- */
function stepBall(dt) {
  if (ball.owner) {
    const o = ball.owner;
    const osp = Math.hypot(o.vel.x, o.vel.z);
    const ahead = 0.46 + osp * 0.085 + (o.gait === 'winger' ? 0.07 : 0);
    const tx = o.pos.x + o.facing.x * ahead;
    const tz = o.pos.z + o.facing.z * ahead;
    const rate = 9 + osp * 1.9;
    ball.pos.x += (tx - ball.pos.x) * Math.min(1, dt * rate);
    ball.pos.z += (tz - ball.pos.z) * Math.min(1, dt * rate);
    ball.pos.y = 0.115 + Math.abs(Math.sin(o.model.phase)) * 0.02 * Math.min(1, osp / 6);
    ball.vel.copy(o.vel);
    return;
  }

  ball.vel.y -= 15.5 * dt;
  ball.pos.addScaledVector(ball.vel, dt);

  // ground
  if (ball.pos.y < 0.115) {
    ball.pos.y = 0.115;
    if (ball.vel.y < 0) {
      ball.vel.y = -ball.vel.y * 0.48;
      if (ball.vel.y < 0.6) ball.vel.y = 0;
    }
    // rolling friction
    const fr = Math.exp(-1.05 * dt);
    ball.vel.x *= fr; ball.vel.z *= fr;
  } else {
    const air = Math.exp(-0.14 * dt);
    ball.vel.x *= air; ball.vel.z *= air;
  }

  if (Math.abs(ball.vel.x) < 0.06 && Math.abs(ball.vel.z) < 0.06) { ball.vel.x = 0; ball.vel.z = 0; }

  // spin the mesh
  ball.mesh.rotation.x += ball.vel.z * dt / 0.115;
  ball.mesh.rotation.z -= ball.vel.x * dt / 0.115;
}

function firstTouch(p) {
  if (tryOneTwo(p)) return;
  const inc = Math.hypot(ball.vel.x, ball.vel.z);
  const trap = (p === controlled && input.pressHeld);
  if (trap || inc < 7) { giveBall(p); return; }
  const incoming = Math.atan2(ball.vel.x, ball.vel.z);
  const facing = Math.atan2(p.facing.x, p.facing.z);
  const off = Math.abs(((incoming - facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.PI;
  const spd = Math.hypot(p.vel.x, p.vel.z);
  const chance = THREE.MathUtils.clamp(
    (((inc - 8) / 30) * (1.35 - p.tech) + off * 0.16 + (spd > 5 ? 0.12 : 0)) * 0.55, 0, 0.45);
  if (Math.random() < chance) {
    // heavy touch: the ball runs away and he has to go and get it
    const a = facing + (Math.random() - 0.5) * 1.7;
    const kick = 1.3 + inc * 0.13;
    ball.vel.set(Math.sin(a) * kick, 0.15, Math.cos(a) * kick);
    ball.pos.y = 0.12;
    ball.freeTimer = 0.12;
    p.touchTimer = 0.35;
    return;
  }
  giveBall(p);
}

function handlePickups(dt) {
  ball.freeTimer = Math.max(0, ball.freeTimer - dt);
  for (const t of teams) for (const p of t.players) {
    p.passTimer = Math.max(0, p.passTimer - dt);
    p.tackleCd = Math.max(0, (p.tackleCd || 0) - dt);
    p.shootTimer = Math.max(0, p.shootTimer - dt);
    p.touchTimer = Math.max(0, p.touchTimer - dt);
    p.recover = Math.max(0, (p.recover || 0) - dt);
    p.runTimer = Math.max(0, (p.runTimer || 0) - dt);
  }
  S.possessionLock = Math.max(0, S.possessionLock - dt);
  if (ball.owner) {
    // defending: a man who gets tight and faces the carrier can win it back
    const carrier = ball.owner;
    const opp = carrier.team === teamA ? teamB : teamA;
    for (const d of opp.players) {
      if (d.isGK) continue;
      if (d.tackleCd > 0 || d.recover > 0) continue;
      const dx = carrier.pos.x - d.pos.x, dz = carrier.pos.z - d.pos.z;
      const dd = Math.hypot(dx, dz) || 1;
      if (dd > 1.35) continue;
      const faceOk = (dx * d.facing.x + dz * d.facing.z) / dd > 0.35;
      if (!faceOk || S.possessionLock > 0) continue;
      // he commits: the closer he is and the better the level, the likelier he wins it
      const commit = diffFor(d.team).aiTackle * (0.55 - dd * 0.12) * (0.7 + d.mass * 0.5);
      if (Math.random() < commit * dt * 3.2) {
        ball.owner = d;
        ball.lastTouch = d;
        d.touchTimer = 0.2;
        d.tackleCd = 1.1;
        carrier.recover = 0.35;
        S.possessionLock = 0.55;
        S.stats.tackles[d.team.side]++;
        Audio.tackle();
        break;
      } else if (Math.random() < dt * 0.9) {
        // mistimed: he is beaten and out of the picture for a moment
        d.recover = 0.35;
        d.tackleCd = 0.9;
      }
    }
    return;
  }
  if (ball.freeTimer > 0) return;
  if (ball.pos.y > 1.3) return;

  let best = null, bd = 1e9;
  for (const t of teams) for (const p of t.players) {
    if (p.passTimer > 0) continue;
    const d = Math.hypot(p.pos.x - ball.pos.x, p.pos.z - ball.pos.z);
    if (d < 1.0 && d < bd) { bd = d; best = p; }
  }
  if (best) {
    if (best.isGK) {
      // keeper gathers
      ball.owner = null;
      ball.vel.multiplyScalar(0.1);
      ball.freeTimer = 0.7;
      const dirSign = best.team.dir;
      setTimeout(() => {
        if (S.phase === 'play') {
          const mate = nearestPlayer(best.team, { x: dirSign * 10, z: 0 }, (q) => !q.isGK);
          if (mate) { best.pos.copy(ball.pos); passTo(best, mate, 1); }
        }
      }, 350);
    } else {
      firstTouch(best);
    }
  }
}

function steerTo(p, tx, tz, targetSpeed, dt) {
  const cur = Math.hypot(p.vel.x, p.vel.z);
  const dl = Math.hypot(tx, tz);
  if (dl < 1e-4 || targetSpeed <= 0.01) {
    const dec = p.accelRate * 1.15 * dt;
    const ns = Math.max(0, cur - dec);
    if (cur > 1e-4) { p.vel.x *= ns / cur; p.vel.z *= ns / cur; }
    return;
  }
  const wantA = Math.atan2(tx, tz);
  const curA = cur > 0.08 ? Math.atan2(p.vel.x, p.vel.z) : wantA;
  const diff = ((wantA - curA + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const rate = p.turnRate * (1 - 0.42 * Math.min(1, cur / Math.max(1.5, p.speed)));
  const maxTurn = rate * dt;
  const newA = curA + THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
  let ts = targetSpeed;
  if (Math.abs(diff) > 1.15) ts *= 0.74;          // you have to slow down to turn
  const k = Math.min(1, p.accelRate * dt * (Math.abs(diff) > 1.15 ? 0.62 : 1));
  const ns = cur + (ts - cur) * k;
  p.vel.x = Math.sin(newA) * ns;
  p.vel.z = Math.cos(newA) * ns;
}

function movePlayer(p, dt) {
  const sp = Math.hypot(p.vel.x, p.vel.z);
  p.pos.x += p.vel.x * dt;
  p.pos.z += p.vel.z * dt;
  // keep players on the field (with a little runoff)
  p.pos.x = THREE.MathUtils.clamp(p.pos.x, -PITCH_HALF_L - 6, PITCH_HALF_L + 6);
  p.pos.z = THREE.MathUtils.clamp(p.pos.z, -PITCH_HALF_W - 6, PITCH_HALF_W + 6);
  if (sp > 0.2 && !p.isGK) {
    p.facing.set(p.vel.x / sp, 0, p.vel.z / sp);
  }
  return sp;
}

function checkGoalAndOut() {
  const inGoalMouth = Math.abs(ball.pos.z) < PITCH.GOAL_W / 2 - 0.05 && ball.pos.y < PITCH.GOAL_H - 0.05;
  if (Math.abs(ball.pos.x) > PITCH_HALF_L + 0.12 && inGoalMouth) {
    const scoringTeam = ball.pos.x > 0 ? teamA : teamB;   // +x goal belongs to B
    // teamA attacks +x, so a ball in the +x net is a teamA goal
    const scorer = ball.lastTouch && ball.lastTouch.team === scoringTeam ? ball.lastTouch : null;
    scoreGoal(scorer, scoringTeam);
    return true;
  }
  if (Math.abs(ball.pos.z) > PITCH_HALF_W + 0.2 || Math.abs(ball.pos.x) > PITCH_HALF_L + 0.2) {
    // out of play
    const lastTeam = ball.lastTouch ? ball.lastTouch.team : teamA;
    let awardTeam = lastTeam === teamA ? teamB : teamA;
    let pos;
    if (Math.abs(ball.pos.z) > PITCH_HALF_W) {
      pos = new THREE.Vector3(
        THREE.MathUtils.clamp(ball.pos.x, -PITCH_HALF_L + 1, PITCH_HALF_L - 1), 0.115,
        Math.sign(ball.pos.z) * (PITCH_HALF_W - 0.6)
      );
    } else {
      // behind the goal line: goal kick or corner
      const side = Math.sign(ball.pos.x);
      const defendingTeam = side > 0 ? teamB : teamA;
      if (lastTeam === defendingTeam) {
        // corner to the attacking team
        awardTeam = lastTeam === teamA ? teamB : teamA;
        pos = new THREE.Vector3(side * (PITCH_HALF_L - 0.6), 0.115, Math.sign(ball.pos.z) * (PITCH_HALF_W - 0.6));
      } else {
        awardTeam = defendingTeam;
        pos = new THREE.Vector3(side * (PITCH_HALF_L - 4.5), 0.115, 0);
      }
    }
    beginRestart(awardTeam, pos, 'RESTART');
    return true;
  }
  return false;
}

function beginRestart(team, pos, label) {
  S.phase = 'restart';
  S.restartTimer = 0.9;
  S.restartInfo = { team: teams.indexOf(team), pos: pos.clone(), label };
  ball.owner = null;
  ball.vel.set(0, 0, 0);
  ball.pos.copy(pos);
  ball.freeTimer = 0.2;
  const taker = nearestPlayer(team, pos, (p) => !p.isGK);
  if (taker) {
    taker.pos.set(pos.x - team.dir * 0.7, 0, pos.z);
    taker.vel.set(0, 0, 0);
    giveBall(taker);
  }
}

/* ------------------------------------------------------------------ camera -- */
const camState = { pos: new THREE.Vector3(-4, 17.9, 38), look: new THREE.Vector3(0, 6.5, 0), fov: 34 };

// slow sweep over the pitch behind the title screen
let menuOrbit = true;
let orbitT = 0;
function orbitCam(dt) {
  orbitT += dt * 0.075;
  const r = 74;
  const x = Math.cos(orbitT) * r;
  const z = Math.sin(orbitT) * r * 0.62;
  camState.pos.lerp(new THREE.Vector3(x, 21 + Math.sin(orbitT * 1.7) * 2.5, z), Math.min(1, dt * 1.4));
  camState.look.lerp(new THREE.Vector3(0, 2.5, 0), Math.min(1, dt * 1.4));
  camState.fov += (46 - camState.fov) * Math.min(1, dt * 1.5);
  camera.position.copy(camState.pos);
  camera.lookAt(camState.look);
  if (Math.abs(camera.fov - camState.fov) > 0.01) {
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
  }
}

function updateReplayCamera(dt) {
  const rm = replayMode;
  const prog = Math.min(1, rm.t / Math.max(0.1, rm.dur));
  const b = ball.pos;
  let target, look;
  if (prog < 0.52) {
    const side = Math.sign(b.z) || 1;
    target = new THREE.Vector3(b.x - 8, 3.2, b.z + side * 14);
    look = new THREE.Vector3(b.x + 3, 1.0, b.z);
  } else {
    const gx = (Math.sign(b.x) || 1) * PITCH_HALF_L;
    const sgn = Math.sign(gx);
    target = new THREE.Vector3(gx - sgn * 12, 6.2, b.z * 0.35 + 8);
    look = new THREE.Vector3(b.x, 1.1, b.z);
  }
  camState.pos.lerp(target, Math.min(1, dt * 3.0));
  camState.look.lerp(look, Math.min(1, dt * 4.0));
  camState.fov += (42 - camState.fov) * Math.min(1, dt * 2);
  camera.position.copy(camState.pos);
  camera.lookAt(camState.look);
  if (Math.abs(camera.fov - camState.fov) > 0.01) {
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
  }
}

function updateCamera(dt) {
  if (window.__game && window.__game.freeCam) return;
  if (menuOrbit) { orbitCam(dt); return; }
  if (goalCamTimer > 0) {
    goalCamTimer -= dt;
    const t = 1 - goalCamTimer / 3.4;
    const gx = goalCamTarget.x;
    const side = Math.sign(goalCamTarget.x) || 1;
    const p = new THREE.Vector3(
      gx - side * (10 + t * 8),
      6 + t * 4,
      14 - t * 4
    );
    camState.pos.lerp(p, Math.min(1, dt * 2.4));
    camState.look.lerp(new THREE.Vector3(gx - side * 2, 1.4, 0), Math.min(1, dt * 3));
    camState.fov += (54 - camState.fov) * Math.min(1, dt * 2);
  } else {
    const dir = teamA.dir;
    const bx = ball.pos.x, bz = ball.pos.z;

    // PES-style follow cam: low, behind the play, attacking goal in view
    const cpx = controlled ? controlled.pos.x : bx;
    const cpz = controlled ? controlled.pos.z : bz;
    const anchorX = bx * 0.72 + cpx * 0.28;
    const anchorZ = bz * 0.72 + cpz * 0.28;

    let camX = anchorX - dir * 17.0;
    let camY = 8.2;
    const clampedX = THREE.MathUtils.clamp(camX, -50, 50);
    if (clampedX !== camX) camY += Math.min(4, Math.abs(camX - clampedX) * 0.22);
    camX = clampedX;

    const target = new THREE.Vector3(camX, camY, anchorZ);
    const look = new THREE.Vector3(anchorX + dir * 10, 1.4, anchorZ);
    camState.pos.lerp(target, Math.min(1, dt * 2.6));
    camState.look.lerp(look, Math.min(1, dt * 3.6));
    camState.fov += (50 - camState.fov) * Math.min(1, dt * 2);
  }
  camera.position.copy(camState.pos);
  camera.lookAt(camState.look);
  if (Math.abs(camera.fov - camState.fov) > 0.01) {
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------- loop --- */
let lastT = performance.now();
let acc = 0;
const FIXED = 1 / 60;

function updateControlled(dt) {
  if (AUTO) return;
  if (S.phase !== 'play') { if (controlled) { controlled.vel.multiplyScalar(0.9); } return; }

  // auto switch to whoever is on the ball / nearest
  const t = teamA;
  if (!controlled || controlled.team !== t) controlled = nearestPlayer(t, ball.pos, (p) => !p.isGK);
  if (ball.owner && ball.owner.team === t && ball.owner !== controlled && !ball.owner.isGK) {
    controlled = ball.owner;
  } else if (!ball.owner) {
    const near = nearestPlayer(t, ball.pos, (p) => !p.isGK);
    if (near && near !== controlled) {
      const dc = Math.hypot(controlled.pos.x - ball.pos.x, controlled.pos.z - ball.pos.z);
      const dn = Math.hypot(near.pos.x - ball.pos.x, near.pos.z - ball.pos.z);
      if (dn < dc - 5 || dc > 13) controlled = near;
    }
  }
  if (!controlled) return;

  let ix = input.x, iy = input.y;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (keys['w'] || keys['arrowup']) iy -= 1;
  if (keys['s'] || keys['arrowdown']) iy += 1;
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }

  const sprint = keys['shift'] || input.sprintTouch;
  input.sprint = sprint;
  const hasBall = ball.owner === controlled;
  let base = controlled.speed * (sprint ? 1.42 : 1);
  if (hasBall) base *= input.pressHeld ? 0.66 : 0.92;   // close control slows you down

  // body feint: a hard change of direction on the ball unbalances the man on you
  controlled.feint = Math.max(0, (controlled.feint || 0) - dt);
  if (hasBall && len > 0.5) {
    const nowT = performance.now() / 1000;
    const prev = controlled.lastInput;
    if (prev && nowT - prev.t < 0.30) {
      const dot = ix * prev.x + iy * prev.z;
      if (dot < -0.25 && controlled.feint <= 0) {
        controlled.feint = 0.5;
        controlled.vel.multiplyScalar(0.55);
        for (const o of (controlled.team === teamA ? teamB : teamA).players) {
          if (Math.hypot(o.pos.x - controlled.pos.x, o.pos.z - controlled.pos.z) < 2.6) {
            o.recover = Math.max(o.recover, 0.22);
          }
        }
        toast('Feint');
      }
    }
    controlled.lastInput = { x: ix, z: iy, t: nowT };
  }
  if (controlled.feint > 0) base *= 1.12;

  const pressing = input.pressHeld && !hasBall;
  if (controlled.recover > 0) {
    controlled.recover -= dt;
    steerTo(controlled, 0, 0, 0, dt);
  } else if (pressing) {
    const carrier = ball.owner;
    if (carrier && carrier.team !== controlled.team) {
      const dx = carrier.pos.x - controlled.pos.x, dz = carrier.pos.z - controlled.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const stand = 1.05;
      steerTo(controlled, dx / d, dz / d, d > stand + 0.1 ? base * 0.95 : base * 0.2, dt);
      controlled.facing.set(dx / d, 0, dz / d);
    } else {
      steerTo(controlled, ix, iy, len > 0.08 ? base * 0.9 : 0, dt);
      if (len > 0.15) controlled.facing.set(ix, 0, iy).normalize();
    }
  } else {
    steerTo(controlled, ix, iy, len > 0.08 ? base : 0, dt);
    if (len > 0.15) controlled.facing.set(ix, 0, iy).normalize();
  }

  // charge shot / pass power
  if (input.shootHeld) input.charge = Math.min(1, input.charge + dt * 1.5);
  if (input.passHeld) input.passCharge = Math.min(1, input.passCharge + dt * 2.0);
}

function tick(dt) {
  if (S.paused) return;

  if (S.phase === 'play') {
    S.clock += dt * CLOCK_RATE;
    if (S.clock >= MATCH_LENGTH) {
      if (S.half === 1) {
        S.half = 2;
        S.clock = 0;
        endHalf();
      } else {
        endMatch();
      }
    }
  } else if (S.phase === 'half') {
    S.restartTimer -= dt;
    if (S.restartTimer <= 0) {
      S.phase = 'kickoff';
      S.clock = 0;
      S.restartTimer = 1.4;
      S.restartInfo = { team: 1, type: 'kickoff' };
      // switch ends
      for (const t of teams) t.dir *= -1;
      for (const t of teams) for (const p of t.players) {
        p.pos.set(t.dir * p.home.x * 0.6, 0, p.home.z * 0.7);
        p.vel.set(0, 0, 0);
      }
      ball.pos.set(0, 0.115, 0);
      ball.vel.set(0, 0, 0);
      ball.owner = null;
      showBanner('SECOND HALF', `${teamA.score} – ${teamB.score}`, 2200);
    }
  } else if (S.phase === 'goal') {
    S.goalTimer -= dt;
    if (S.goalTimer <= 0) {
      const conceding = lastScorer && lastScorer.team === teamA ? 1 : 0;
      playReplay(replay.tail(5.5), 0.62, () => kickoff(conceding));
    }
  } else if (S.phase === 'restart') {
    S.restartTimer -= dt;
    if (S.restartTimer <= 0) {
      S.phase = 'play';
    }
  } else if (S.phase === 'kickoff') {
    S.restartTimer -= dt;
    if (S.restartTimer <= 0) S.phase = 'play';
  }

  const playing = S.phase === 'play';

  for (const t of teams) t.hasBall = !!(ball.owner && ball.owner.team === t);

  if (playing) {
    const possTeam = ball.lastTouch ? ball.lastTouch.team.side : (ball.owner ? ball.owner.team.side : -1);
    if (possTeam >= 0) S.stats.poss[possTeam] += dt;
    updateControlled(dt);
    for (const t of teams) for (const p of t.players) updateAI(p, dt);
    for (const t of teams) for (const p of t.players) movePlayer(p, dt);
    stepBall(dt);
    handlePickups(dt);
    checkGoalAndOut();
  } else {
    for (const t of teams) for (const p of t.players) {
      p.vel.multiplyScalar(0.9);
      if (p.isGK) updateGK(p, dt);
      movePlayer(p, dt);
    }
    if (S.phase !== 'goal') stepBall(dt);
  }

  // animation
  for (const t of teams) for (const p of t.players) {
    const speed = Math.hypot(p.vel.x, p.vel.z);
    p.kick = Math.max(0, p.kick - dt * 2.6);
    p.celebrate = Math.max(0, p.celebrate - dt);
    animatePlayer(p.model, {
      speed,
      kick: p.kick,
      dive: p.dive ? { dir: p.dive.dir, t: p.dive.t } : null,
      celebrate: p.celebrate,
      gait: p.gait
    }, dt);
    p.model.root.position.set(p.pos.x, p.pos.y || 0, p.pos.z);
    const targetRot = Math.atan2(p.facing.x, p.facing.z);
    let cur = p.model.root.rotation.y;
    let diff = ((targetRot - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    p.model.root.rotation.y = cur + diff * Math.min(1, dt * 12);
  }

  replay.update(dt, ball, replayPlayers, S.clock);
  ball.mesh.position.copy(ball.pos);
}

function frame(now) {
  requestAnimationFrame(frame);
  window.__frames = (window.__frames || 0) + 1;
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  let guard = 0;
  if (replayMode) {
    updateReplay(dt);
    updateReplayCamera(dt);
  } else {
    while (acc >= FIXED && guard++ < 5) {
      tick(FIXED);
      acc -= FIXED;
    }
    updateCamera(dt);
  }
  updateCursors(dt);
  updateHUD();
  drawRadar();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ start --- */
let matchLive = false;

function applyUserSettings(s) {
  Audio.setMuted(!s.sound);
  Audio.setCrowdVolume(s.crowd / 100);
  if (Audio.sfxBus) Audio.sfxBus.gain.value = s.sfx / 100;
  input.assist = s.assist;
  const chip = document.getElementById('assistChip');
  if (chip) {
    chip.textContent = s.assist === 'assist' ? 'Assist' : 'Manual';
    chip.classList.toggle('manual', s.assist !== 'assist');
  }
}

const front = createFrontEnd({
  onStart: (cfg) => beginMatch(cfg),
  onResume: () => { S.paused = false; },
  onReplay: () => { playReplay(replay.tail(8), 1, () => { S.paused = false; }); },
  onRestart: () => beginMatch(null),
  onAgain: () => beginMatch(null),
  onMenu: () => goMenu(),
  onSettings: (s) => applyUserSettings(s),
  onUiSound: (k) => Audio.ui(k)
});

function beginMatch(cfg) {
  menuOrbit = false;
  matchLive = true;
  startMatch(cfg);
  applyUserSettings(front.settings);
}

function goMenu() {
  matchLive = false;
  menuOrbit = true;
  S.paused = true;
  S.phase = 'menu';
  el.hud.classList.remove('on');
  document.body.classList.remove('cine');
  if (replayMode) {
    replayMode = null;
    el.replayTag.classList.remove('on');
  }
  front.showFront();
}

function openPause() {
  if (!matchLive || replayMode) return;
  if (front.screen === 'panelPause') return;
  S.paused = true;
  const minute = Math.max(1, Math.min(90, Math.round(S.clock / 60) + (S.half === 2 ? 45 : 0)));
  front.showPause({
    home: CFG.home.name, away: CFG.away.name,
    score: `${teamA.score}–${teamB.score}`, minute
  });
}

if (el.pauseBtn) el.pauseBtn.addEventListener('click', openPause);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (front.screen === 'panelPause') { front.hide(); S.paused = false; }
    else openPause();
  }
});

applyUserSettings(front.settings);
front.showFront();

// debug / test hooks
window.__game = {
  S, ball, input, scene, camera, renderer, freeCam: false,
  start: (cfg) => beginMatch(cfg || CFG),
  shoot: () => { input.charge = 1; input.shootHeld = true; doShoot(); },
  pass: () => doPass(),
  setInput: (x, y) => { input.x = x; input.y = y; },
  get controlled() { return controlled; },
  get teams() { return teams; },
  get teamA() { return teamA; },
  get teamB() { return teamB; },
  get front() { return front; },
  get replaying() { return !!replayMode; },
  get menuOrbit() { return menuOrbit; },
  audio: Audio,
  forceGoal: () => { ball.pos.set(teamA.dir * (PITCH_HALF_L + 0.5), 1, 0); },
  step: (secs) => { const n = Math.round(secs * 60); for (let i = 0; i < n; i++) tick(1 / 60); },
  debug: {
    giveBall, releaseBall, playReplay, endReplay,
    setControlled(p) { controlled = p; },
    setPhase(ph) { S.phase = ph; S.restartTimer = 0; },
    playerOf(teamIdx, role) { return teams[teamIdx].players.find((q) => q.role === role && !q.isGK); },
    gkOf(teamIdx) { return teams[teamIdx].players.find((q) => q.isGK); },
    resetBall() { ball.owner = null; ball.vel.set(0, 0, 0); ball.pos.set(0, 0.12, 0); ball.freeTimer = 0; }
  },
  press: (name, down) => {
    if (name === 'shoot') { input.shootHeld = down; if (!down) doShoot(); }
    if (name === 'pass' && down) doPass();
    if (name === 'switch' && down) switchPlayer();
  }
};

kickoff(0);
S.paused = true;
requestAnimationFrame(frame);
