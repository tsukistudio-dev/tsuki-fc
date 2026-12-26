import * as THREE from '../vendor/three.module.js';

export const PITCH = { L: 105, W: 68, GOAL_W: 7.32, GOAL_H: 2.44, GOAL_D: 2.0 };
export const PITCH_HALF_L = PITCH.L / 2;   // 52.5
export const PITCH_HALF_W = PITCH.W / 2;   // 34

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/* ---------------------------------------------------------------- pitch ---- */
function makePitchTexture() {
  const MARGIN = 4;
  const FW = PITCH.L + MARGIN * 2;   // 113 m across texture width
  const FH = PITCH.W + MARGIN * 2;   // 76 m
  const W = 2048, H = Math.round(W * FH / FW);
  const ppm = W / FW;
  const c = cv(W, H), g = c.getContext('2d');

  const X = (m) => (m + FW / 2) * ppm;
  const Z = (m) => (m + FH / 2) * ppm;

  // base + mow stripes (bands along the length)
  g.fillStyle = '#2a6639';
  g.fillRect(0, 0, W, H);
  const band = 5.25; // metres per stripe
  for (let i = 0; i * band < FW; i++) {
    const x0 = X(-FW / 2 + i * band), x1 = X(-FW / 2 + (i + 1) * band);
    g.fillStyle = i % 2 ? '#2f7040' : '#2a6639';
    g.fillRect(x0, 0, x1 - x0 + 1, H);
  }
  // subtle cross-cut so it does not look like flat vector art
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    const r = 3 + Math.random() * 26;
    g.globalAlpha = 0.03 + Math.random() * 0.05;
    g.fillStyle = Math.random() > 0.5 ? '#4f9a5c' : '#1f5330';
    g.beginPath(); g.ellipse(x, y, r, r * 0.42, Math.random() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1;

  // worn patches (goal areas, centre, touchlines)
  const wear = (mx, mz, rx, rz, a) => {
    const grd = g.createRadialGradient(X(mx), Z(mz), 0, X(mx), Z(mz), rx * ppm);
    grd.addColorStop(0, `rgba(120,110,70,${a})`);
    grd.addColorStop(1, 'rgba(120,110,70,0)');
    g.fillStyle = grd;
    g.save(); g.translate(X(mx), Z(mz)); g.scale(1, rz / rx); g.translate(-X(mx), -Z(mz));
    g.beginPath(); g.arc(X(mx), Z(mz), rx * ppm, 0, 7); g.fill(); g.restore();
  };
  wear(-45, 0, 14, 12, 0.20); wear(45, 0, 14, 12, 0.20);
  wear(0, 0, 16, 14, 0.12);
  wear(-38, 22, 8, 6, 0.10); wear(38, -22, 8, 6, 0.10);

  // floodlight pools
  for (const [px, pz] of [[-26, -16], [26, -16], [-26, 16], [26, 16], [0, 0]]) {
    const grd2 = g.createRadialGradient(X(px), Z(pz), 0, X(px), Z(pz), 34 * ppm);
    grd2.addColorStop(0, 'rgba(210,235,255,0.10)');
    grd2.addColorStop(0.55, 'rgba(190,225,255,0.04)');
    grd2.addColorStop(1, 'rgba(190,225,255,0)');
    g.fillStyle = grd2;
    g.save(); g.translate(X(px), Z(pz)); g.scale(1.25, 1); g.translate(-X(px), -Z(pz));
    g.beginPath(); g.arc(X(px), Z(pz), 34 * ppm, 0, 7); g.fill(); g.restore();
  }

  // edge vignette
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.34)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);

  // ---- markings ----
  g.strokeStyle = 'rgba(255,255,255,0.94)';
  g.lineWidth = 0.13 * ppm;
  g.lineCap = 'butt';
  const rect = (x1, z1, x2, z2) => { g.strokeRect(X(x1), Z(z1), X(x2) - X(x1), Z(z2) - Z(z1)); };

  rect(-PITCH_HALF_L, -PITCH_HALF_W, PITCH_HALF_L, PITCH_HALF_W);
  g.beginPath(); g.moveTo(X(0), Z(-PITCH_HALF_W)); g.lineTo(X(0), Z(PITCH_HALF_W)); g.stroke();

  // centre circle + spot
  g.beginPath(); g.arc(X(0), Z(0), 9.15 * ppm, 0, 7); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.94)';
  g.beginPath(); g.arc(X(0), Z(0), 0.22 * ppm, 0, 7); g.fill();

  for (const s of [-1, 1]) {
    const gl = s * PITCH_HALF_L;
    // penalty area 16.5 x 40.32
    rect(s > 0 ? gl - 16.5 : gl, -20.16, s > 0 ? gl : gl + 16.5, 20.16);
    // goal area 5.5 x 18.32
    rect(s > 0 ? gl - 5.5 : gl, -9.16, s > 0 ? gl : gl + 5.5, 9.16);
    // penalty spot
    const px = gl - s * 11;
    g.beginPath(); g.arc(X(px), Z(0), 0.22 * ppm, 0, 7); g.fill();
    // penalty arc (only the part outside the box)
    g.beginPath();
    const start = s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    g.arc(X(px), Z(0), 9.15 * ppm, start + 0.62, start - 0.62, s > 0);
    g.stroke();
    // corner arcs
    for (const zs of [-1, 1]) {
      g.beginPath();
      g.arc(X(gl), Z(zs * PITCH_HALF_W), 1 * ppm,
        s > 0 ? (zs > 0 ? Math.PI : -Math.PI / 2) : (zs > 0 ? Math.PI / 2 : 0),
        s > 0 ? (zs > 0 ? Math.PI * 1.5 : 0) : (zs > 0 ? Math.PI : -Math.PI / 2));
      g.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, FW, FH };
}

/* ---------------------------------------------------------------- crowd ---- */
function makeCrowdTexture(seedHue) {
  const W = 512, H = 512;
  const c = cv(W, H), g = c.getContext('2d');
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, W, H);

  const rowH = 17;
  const palette = [
    '#3f7fd0', '#5b9ae8', '#dfe8f5', '#28374f', '#6f86ab',
    '#cf5058', '#e8c9a0', '#9c3540', '#8fa8c8', '#31496b', '#f2f6ff', '#1d2b42'
  ];
  const skin = ['#d9b28a', '#b98a5f', '#8c6244', '#f0cba4'];
  for (let r = 0; r < H / rowH; r++) {
    const y = r * rowH;
    g.fillStyle = r % 2 ? '#101a2a' : '#0d1626';
    g.fillRect(0, y, W, rowH);
    g.fillStyle = 'rgba(0,0,0,.45)';
    g.fillRect(0, y + rowH - 4, W, 4);

    const step = 9.5 + Math.random() * 1.5;
    for (let x = 2; x < W; x += step) {
      if (Math.random() < 0.07) continue;
      const h = 8 + Math.random() * 4;
      const bx = x + Math.random() * 2;
      const by = y + rowH - 5;
      g.fillStyle = palette[(Math.random() * palette.length) | 0];
      g.beginPath();
      g.ellipse(bx, by - h * 0.42, 3.1, h * 0.46, 0, 0, 7);
      g.fill();
      g.fillStyle = skin[(Math.random() * skin.length) | 0];
      g.beginPath(); g.arc(bx, by - h * 0.92, 2.3, 0, 7); g.fill();
      const rr = Math.random();
      if (rr < 0.06) {
        g.fillStyle = 'rgba(230,245,255,.95)';
        g.fillRect(bx - 1.5, by - h * 1.5, 3, 3);
      } else if (rr < 0.1) {
        g.fillStyle = Math.random() < 0.5 ? '#2f7fe0' : '#e0e8f8';
        g.fillRect(bx - 3.5, by - h * 1.35, 7, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeBoardTexture() {
  const W = 2048, H = 128;
  const c = cv(W, H), g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#0d2440'); grd.addColorStop(1, '#061423');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  const items = ['TSUKI STUDIO', 'MATCH NIGHT', 'TSUKI FC', 'ITCH.IO'];
  const cols = ['#dff0ff', '#8fd3ff', '#ffffff', '#a9c8ff'];
  g.textBaseline = 'middle';
  let x = 0, i = 0;
  while (x < W) {
    g.fillStyle = 'rgba(80,170,255,.20)';
    g.fillRect(x, 0, 4, H);
    g.font = 'bold 52px "Segoe UI",Arial,sans-serif';
    g.fillStyle = cols[i % cols.length];
    g.globalAlpha = 0.92;
    g.fillText(items[i % items.length], x + 34, H / 2 + 2);
    x += g.measureText(items[i % items.length]).width + 120;
    i++;
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeNetTexture() {
  const S = 128;
  const c = cv(S, S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 1.6;
  const step = S / 8;
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(S, i * step); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSkyTexture() {
  const W = 1024, H = 512;
  const c = cv(W, H), g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#0b1e37');
  grd.addColorStop(0.35, '#123457');
  grd.addColorStop(0.62, '#1b4a72');
  grd.addColorStop(0.82, '#26618f');
  grd.addColorStop(1, '#3a7fac');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // faint city glow near the horizon
  for (let i = 0; i < 220; i++) {
    const sx = Math.random() * W, sy = Math.random() * H * 0.55;
    g.fillStyle = `rgba(220,235,255,${0.15 + Math.random() * 0.5})`;
    g.fillRect(sx, sy, 1.4, 1.4);
  }
  const glow = g.createRadialGradient(W * 0.5, H, 40, W * 0.5, H, H * 0.9);
  glow.addColorStop(0, 'rgba(90,140,200,.28)');
  glow.addColorStop(1, 'rgba(90,140,200,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------- stadium ---- */
export function createStadium(scene, opts = {}) {
  const mobile = !!opts.mobile;
  const assets = opts.assets || {};
  const group = new THREE.Group();
  scene.add(group);

  // sky
  scene.background = assets.sky || makeSkyTexture();
  if (assets.sky) assets.sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.fog = new THREE.Fog(0x0c1b2c, 110, 320);

  // ---- pitch ----
  const { tex: procPitch, FW, FH } = makePitchTexture();
  const tex = assets.pitch || procPitch;
  if (assets.pitch) { tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1); }
  const pitchMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.02 });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  group.add(pitch);

  // surround ground (dark asphalt ring)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x0a1119, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  group.add(ground);

  // ---- ad boards ----
  const boardTex = assets.boards || makeBoardTexture();
  const boardMat = new THREE.MeshStandardMaterial({
    map: boardTex, emissive: 0x2a6bb0, emissiveIntensity: 0.55, roughness: 0.45, metalness: 0.1
  });
  const boardH = 0.95, boardY = 0.5;
  const addBoard = (w, x, z, rotY, rep) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, boardH, 0.18), boardMat.clone());
    m.material.map = boardTex.clone();
    m.material.map.needsUpdate = true;
    m.material.map.repeat.set(rep, 1);
    m.position.set(x, boardY, z);
    m.rotation.y = rotY;
    group.add(m);
  };
  addBoard(118, 0, 38.5, 0, 3);
  addBoard(118, 0, -38.5, Math.PI, 3);
  addBoard(78, 56.5, 0, -Math.PI / 2, 2);
  addBoard(78, -56.5, 0, Math.PI / 2, 2);

  // ---- stands ----
  const crowd = assets.crowd || makeCrowdTexture();
  const standMat = (repX) => {
    const t = crowd.clone(); t.needsUpdate = true; t.repeat.set(repX, 1);
    return new THREE.MeshStandardMaterial({
      map: t, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide,
      emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.5
    });
  };
  const concrete = new THREE.MeshStandardMaterial({ color: 0x2b3d4c, roughness: 0.95, emissive: 0x16283a, emissiveIntensity: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2b3a4f, roughness: 0.65, metalness: 0.35, emissive: 0x101c2c, emissiveIntensity: 0.6 });

  function standSide(length, x, z, rotY, rep) {
    const g2 = new THREE.Group();
    const innerH = 1.6;          // front wall
    const tier1Top = 11.5;       // lower bowl
    const tier1Depth = 12;
    const concourse = 13.2;      // walkway band
    const tier2Top = 21.5;       // upper deck
    const tier2Depth = 9;
    const roofY = 23.6;
    const totalDepth = tier1Depth + 1.7 + tier2Depth;

    const crowdMesh = (len, slopeLen, tilt, y, zPos, repX, bright) => {
      const t = crowd.clone(); t.needsUpdate = true; t.repeat.set(repX, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, slopeLen), new THREE.MeshStandardMaterial({
        map: t, roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
        emissive: 0xffffff, emissiveMap: t, emissiveIntensity: bright * 1.25
      }));
      m.rotation.x = -Math.PI / 2 + tilt;
      m.position.set(0, y, zPos);
      return m;
    };

    // lower tier
    const slope1 = Math.hypot(tier1Depth, tier1Top - innerH);
    g2.add(crowdMesh(length, slope1, Math.atan2(tier1Top - innerH, tier1Depth),
      (innerH + tier1Top) / 2, tier1Depth / 2, rep, 0.85));

    // concourse wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(length, concourse - tier1Top + 0.5, 0.6), concrete);
    wall.position.set(0, (tier1Top + concourse) / 2, tier1Depth + 0.5);
    g2.add(wall);

    // upper tier
    const slope2 = Math.hypot(tier2Depth, tier2Top - concourse);
    g2.add(crowdMesh(length, slope2, Math.atan2(tier2Top - concourse, tier2Depth),
      (concourse + tier2Top) / 2, tier1Depth + 1.7 + tier2Depth / 2, rep, 0.9));

    // front wall
    const front = new THREE.Mesh(new THREE.BoxGeometry(length, innerH, 0.5), concrete);
    front.position.set(0, innerH / 2, 0.25);
    g2.add(front);

    // back wall
    const back = new THREE.Mesh(new THREE.BoxGeometry(length, roofY, 1.0), concrete);
    back.position.set(0, roofY / 2, totalDepth);
    g2.add(back);

    // open bowl: no roof, just a lit rim on the back wall
    const rim = new THREE.Mesh(new THREE.BoxGeometry(length, 0.5, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x3a4d66, emissive: 0x2f6ea8, emissiveIntensity: 0.9 }));
    rim.position.set(0, roofY, totalDepth);
    g2.add(rim);

    const led = new THREE.Mesh(new THREE.BoxGeometry(length, 0.2, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xbfe4ff }));
    led.position.set(0, roofY - 0.45, totalDepth - 0.8);
    g2.add(led);


    g2.position.set(x, 0, z);
    g2.rotation.y = rotY;
    group.add(g2);
    return g2;
  }

  // long sides
  standSide(140, 0, 40.5, 0, 7);
  standSide(140, 0, -40.5, Math.PI, 7);
  // ends
  standSide(104, 60.5, 0, Math.PI / 2, 5);
  standSide(104, -60.5, 0, -Math.PI / 2, 5);

  // ---- floodlights ----
  const glowTex = (() => {
    const S = 128, c = cv(S, S), g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(220,240,255,1)');
    grd.addColorStop(0.25, 'rgba(150,205,255,.55)');
    grd.addColorStop(1, 'rgba(90,150,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    return new THREE.CanvasTexture(c);
  })();

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xeaf6ff, emissiveIntensity: 5.0, roughness: 0.3
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.6, metalness: 0.6 });

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tower = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.9, 27, 8), steelMat);
    mast.position.y = 13.5;
    tower.add(mast);
    const head = new THREE.Group();
    head.position.y = 28;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.3), lampMat);
      lamp.position.set((i - 1) * 1.75, j * 1.05 - 1.6, 0);
      head.add(lamp);
    }
    head.rotation.y = Math.atan2(-sx * 60, -sz * 45);
    tower.add(head);
    tower.position.set(sx * 62, 0, sz * 47);
    group.add(tower);
  }

  // ---- jumbotron ----
  const screenCanvas = cv(1024, 576);
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  function drawScreen(a, b, minute, half) {
    const g2 = screenCanvas.getContext('2d');
    g2.fillStyle = '#050a12'; g2.fillRect(0, 0, 1024, 576);
    const grd = g2.createLinearGradient(0, 0, 0, 576);
    grd.addColorStop(0, '#0d1f36'); grd.addColorStop(1, '#050a12');
    g2.fillStyle = grd; g2.fillRect(0, 0, 1024, 576);
    g2.fillStyle = '#1f7bff'; g2.fillRect(0, 0, 1024, 14);
    g2.fillStyle = '#e8434f'; g2.fillRect(0, 562, 1024, 14);
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillStyle = 'rgba(180,215,255,.85)';
    g2.font = 'bold 34px "Segoe UI",Arial,sans-serif';
    g2.fillText('MATCH NIGHT  ·  TSUKI STUDIO', 512, 62);
    g2.font = 'bold 60px "Segoe UI",Arial,sans-serif';
    g2.fillStyle = '#ffffff';
    g2.fillText('TSUKI FC', 230, 250);
    g2.fillStyle = '#ff9aa2';
    g2.fillText('NORTHGATE', 800, 250);
    g2.font = 'bold 170px "Segoe UI",Arial,sans-serif';
    g2.fillStyle = '#ffffff';
    g2.fillText(`${a}  -  ${b}`, 512, 380);
    g2.font = 'bold 56px "Segoe UI",Arial,sans-serif';
    g2.fillStyle = '#8fc2ff';
    g2.fillText(`${String(minute).padStart(2, '0')}'  ${half === 1 ? '1ST HALF' : '2ND HALF'}`, 512, 500);
    screenTex.needsUpdate = true;
  }
  drawScreen(0, 0, 0, 1);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(24.6, 14.2, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x080d15, roughness: 0.7, metalness: 0.4 }));
  frame.position.set(24, 16.5, -38.9);
  group.add(frame);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(22.6, 12.6),
    new THREE.MeshBasicMaterial({ map: screenTex }));
  screen.position.set(24, 16.5, -38.45);
  group.add(screen);
  // screen glow onto the stand
  const screenGlow = new THREE.PointLight(0x6ea8ff, 60, 60, 2);
  screenGlow.position.set(24, 16, -33);
  group.add(screenGlow);

  // ---- atmospheric haze over the stands ----
  const hazeTex = (() => {
    const W = 256, H = 128, c = cv(W, H), g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(150,200,255,0.55)');
    grd.addColorStop(0.6, 'rgba(120,175,240,0.16)');
    grd.addColorStop(1, 'rgba(120,175,240,0)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    return new THREE.CanvasTexture(c);
  })();
  for (const [hx, hz, ry] of [[0, -41, 0], [0, 41, Math.PI], [-61, 0, Math.PI / 2], [61, 0, -Math.PI / 2]]) {
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(150, 34),
      new THREE.MeshBasicMaterial({ map: hazeTex, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    haze.position.set(hx, 22, hz);
    haze.rotation.y = ry;
    group.add(haze);
  }

  // ---- goals ----
  const netTex = makeNetTexture();
  const netMat = (rx, ry) => {
    const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({
      map: t, transparent: true, opacity: 0.75, side: THREE.DoubleSide,
      roughness: 1, depthWrite: false, color: 0xdfeaff
    });
  };
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.35, metalness: 0.1 });

  for (const s of [-1, 1]) {
    const gx = s * PITCH_HALF_L;
    const goal = new THREE.Group();
    const r = 0.07;
    for (const zs of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(r, r, PITCH.GOAL_H, 10), postMat);
      post.position.set(0, PITCH.GOAL_H / 2, zs * PITCH.GOAL_W / 2);
      post.castShadow = true;
      goal.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, PITCH.GOAL_W + r * 2, 10), postMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, PITCH.GOAL_H, 0);
    bar.castShadow = true;
    goal.add(bar);

    // net: back, top, sides
    const back = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.GOAL_W, PITCH.GOAL_H), netMat(12, 5));
    back.position.set(s * PITCH.GOAL_D, PITCH.GOAL_H / 2, 0);
    back.rotation.y = Math.PI / 2;
    goal.add(back);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.GOAL_D, PITCH.GOAL_W), netMat(4, 12));
    top.rotation.x = Math.PI / 2;
    top.position.set(s * PITCH.GOAL_D / 2, PITCH.GOAL_H, 0);
    goal.add(top);
    for (const zs of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.GOAL_D, PITCH.GOAL_H), netMat(4, 5));
      side.position.set(s * PITCH.GOAL_D / 2, PITCH.GOAL_H / 2, zs * PITCH.GOAL_W / 2);
      goal.add(side);
    }
    goal.position.set(gx, 0, 0);
    group.add(goal);
  }

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(0xa9ccff, 0x22392a, 1.5);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xf4f9ff, 2.5);
  key.position.set(38, 62, 26);
  key.castShadow = true;
  const sc = key.shadow.camera;
  sc.left = -78; sc.right = 78; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 190;
  key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x9ec4ff, 0.85);
  fill.position.set(-52, 48, -34);
  scene.add(fill);

  return { group, key, setScore: drawScreen };
}

/* ------------------------------------------------------------ helpers ----- */
export function makeCrestTexture(primary, secondary, initials) {
  const S = 256;
  const c = cv(S, S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  const grd = g.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, primary); grd.addColorStop(1, secondary);
  g.fillStyle = grd;
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 4, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#fff';
  g.font = 'bold 92px "Segoe UI",Arial,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(initials, S / 2, S / 2 + 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeKitTexture(primary, secondary, pattern, number) {
  const W = 256, H = 256;
  const c = cv(W, H), g = c.getContext('2d');
  g.fillStyle = primary; g.fillRect(0, 0, W, H);
  if (pattern === 'stripes') {
    g.fillStyle = secondary;
    for (let i = 0; i < 5; i++) g.fillRect(i * (W / 5) + W / 10, 0, W / 10, H);
  } else if (pattern === 'sash') {
    g.strokeStyle = secondary; g.lineWidth = 34;
    g.beginPath(); g.moveTo(-20, H + 20); g.lineTo(W + 20, -20); g.stroke();
  } else if (pattern === 'hoops') {
    g.fillStyle = secondary;
    for (let i = 0; i < 4; i++) g.fillRect(0, i * (H / 4) + H / 8, W, H / 8);
  } else if (pattern === 'shoulders') {
    g.fillStyle = secondary;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, H * 0.22); g.lineTo(0, H * 0.3); g.fill();
  }
  if (number != null) {
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.font = 'bold 96px "Segoe UI",Arial,sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(number), W / 2, H * 0.56);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeBallTexture() {
  const W = 512, H = 256;
  const c = cv(W, H), g = c.getContext('2d');
  g.fillStyle = '#f4f7fb'; g.fillRect(0, 0, W, H);
  // pentagon-ish patches scattered on the UV sphere
  g.fillStyle = '#141a22';
  const spots = [[0.12, 0.3], [0.3, 0.62], [0.46, 0.24], [0.62, 0.58], [0.78, 0.32], [0.92, 0.66],
                 [0.2, 0.85], [0.55, 0.88], [0.86, 0.9], [0.4, 0.05], [0.72, 0.05]];
  for (const [u, v] of spots) {
    const x = u * W, y = v * H, r = 26;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
