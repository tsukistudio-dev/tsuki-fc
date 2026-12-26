import * as THREE from '../vendor/three.module.js';
import { makeKitTexture } from './stadium.js';

const SKINS = [0x8d5a3b, 0xb87a52, 0xd9a173, 0x6b4229, 0xf0c39a, 0xa9694a];
const HAIRS = [0x14100e, 0x2a1a12, 0x4a3220, 0x0d0b0a, 0x6b4a2a, 0x1c1c22, 0x3a2418];

const geoCache = {
  thigh: new THREE.CapsuleGeometry(0.088, 0.26, 4, 8),
  shin: new THREE.CapsuleGeometry(0.072, 0.30, 4, 8),
  upperArm: new THREE.CapsuleGeometry(0.058, 0.20, 4, 8),
  foreArm: new THREE.CapsuleGeometry(0.05, 0.19, 4, 8),
  head: new THREE.SphereGeometry(0.118, 14, 12),
  hand: new THREE.SphereGeometry(0.055, 8, 6),
  boot: new THREE.BoxGeometry(0.105, 0.075, 0.25),
  torso: new THREE.CapsuleGeometry(0.185, 0.34, 4, 12),
  shorts: new THREE.CapsuleGeometry(0.175, 0.16, 4, 10),
  numberPlane: new THREE.PlaneGeometry(0.26, 0.26),
  eye: new THREE.SphereGeometry(0.014, 6, 6)
};

export function createPlayerModel(kit, opts = {}) {
  const rnd = opts.rnd || Math.random;
  const skinColor = opts.skin != null ? opts.skin : SKINS[(rnd() * SKINS.length) | 0];
  const hairColor = opts.hair != null ? opts.hair : HAIRS[(rnd() * HAIRS.length) | 0];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.78, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: opts.gk ? 0x22dd77 : 0x101318, roughness: 0.55 });
  const sockMat = new THREE.MeshStandardMaterial({ color: kit.sock || kit.secondary, roughness: 0.8 });
  const shortMat = new THREE.MeshStandardMaterial({ color: kit.shorts || kit.secondary, roughness: 0.75 });

  const kitTex = opts.kitTexture || makeKitTexture(kit.primary, kit.secondary, kit.pattern, null);
  const kitMat = new THREE.MeshStandardMaterial({ map: kitTex, roughness: 0.72, metalness: 0.02 });
  const gkTex = opts.gkTexture || makeKitTexture(kit.gkPrimary || 0x1ee07a, kit.gkSecondary || 0x0b2a1a, 'shoulders', null);
  const gkMat = new THREE.MeshStandardMaterial({ map: gkTex, roughness: 0.7 });
  const shirtMat = opts.gk ? gkMat : kitMat;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hips = new THREE.Group();
  hips.position.y = 0.92;
  body.add(hips);

  // shorts
  const shorts = new THREE.Mesh(geoCache.shorts, shortMat);
  shorts.scale.set(1, 1, 0.85);
  shorts.position.y = -0.02;
  shorts.castShadow = true;
  hips.add(shorts);

  // ---- legs ----
  const legs = {};
  for (const side of [-1, 1]) {
    const hipJoint = new THREE.Group();
    hipJoint.position.set(side * 0.1, -0.04, 0);
    hips.add(hipJoint);

    const thigh = new THREE.Mesh(geoCache.thigh, skinMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    hipJoint.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.4;
    hipJoint.add(knee);

    const shin = new THREE.Mesh(geoCache.shin, sockMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(geoCache.boot, bootMat);
    boot.position.set(0, -0.4, 0.045);
    boot.castShadow = true;
    knee.add(boot);

    legs[side > 0 ? 'right' : 'left'] = { hipJoint, knee, thigh, shin, boot };
  }

  // ---- torso ----
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.04;
  hips.add(torsoPivot);

  const torso = new THREE.Mesh(geoCache.torso, shirtMat);
  torso.scale.set(1.06, 1, 0.74);
  torso.position.y = 0.31;
  torso.castShadow = true;
  torsoPivot.add(torso);

  // number on the back (local -z is the back when facing +z)
  if (opts.number != null) {
    const numTex = makeKitTexture('#000000', '#000000', 'plain', opts.number);
    numTex.repeat.set(1, 1);
    const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true, opacity: 0.9 });
    const plate = new THREE.Mesh(geoCache.numberPlane, numMat);
    plate.position.set(0, 0.36, -0.15);
    plate.rotation.y = Math.PI;
    torsoPivot.add(plate);
  }

  // shoulders / arms
  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.235, 0.52, 0);
    torsoPivot.add(shoulder);

    const upper = new THREE.Mesh(geoCache.upperArm, shirtMat);
    upper.position.y = -0.12;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.25;
    shoulder.add(elbow);

    const fore = new THREE.Mesh(geoCache.foreArm, skinMat);
    fore.position.y = -0.11;
    fore.castShadow = true;
    elbow.add(fore);

    const hand = new THREE.Mesh(geoCache.hand, skinMat);
    hand.position.y = -0.24;
    elbow.add(hand);

    arms[side > 0 ? 'right' : 'left'] = { shoulder, elbow, upper, fore, hand };
  }

  // neck + head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 8), skinMat);
  neck.position.y = 0.58;
  torsoPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.7;
  torsoPivot.add(headPivot);

  const head = new THREE.Mesh(geoCache.head, skinMat);
  head.scale.set(1, 1.08, 1.02);
  head.castShadow = true;
  headPivot.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.y = 0.012;
  hair.scale.set(1.0, 1.05, 1.04);
  headPivot.add(hair);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(geoCache.eye, new THREE.MeshBasicMaterial({ color: 0x1a1a20 }));
    eye.position.set(side * 0.042, 0.012, 0.105);
    headPivot.add(eye);
  }

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  return {
    root, body, hips, torsoPivot, headPivot,
    legs, arms,
    kit,
    phase: Math.random() * 10,
    height: 1.85
  };
}

// PES 2013 Player ID, animation side: each kind of player has his own gait.
const GAITS = {
  winger:    { cad: 1.22, stride: 0.84, arm: 1.10, lean: 1.12 },
  striker:   { cad: 1.06, stride: 1.02, arm: 1.00, lean: 1.06 },
  fullback:  { cad: 1.12, stride: 0.95, arm: 1.04, lean: 1.02 },
  playmaker: { cad: 0.95, stride: 0.94, arm: 0.92, lean: 0.86 },
  stopper:   { cad: 0.87, stride: 1.08, arm: 0.86, lean: 1.00 },
  keeper:    { cad: 0.85, stride: 0.95, arm: 0.80, lean: 0.72 }
};

/**
 * Procedural locomotion. p = player entity, s = { speed, moving, kick, dive, celebrate, t, gait }
 */
export function animatePlayer(model, st, dt) {
  const { legs, arms, body, torsoPivot, headPivot } = model;
  const speed = st.speed || 0;
  const run = Math.min(1, speed / 6.2);
  const g = GAITS[st.gait] || GAITS.playmaker;
  model.phase += dt * (4.2 + speed * 1.55) * g.cad;

  const ph = model.phase;
  const s = Math.sin(ph), c = Math.cos(ph);

  let lHip = s * 0.92 * run * g.stride;
  let rHip = -s * 0.92 * run * g.stride;
  let lKnee = Math.max(0, -s) * 1.35 * run + 0.06;
  let rKnee = Math.max(0, s) * 1.35 * run + 0.06;

  let lArm = -s * 0.72 * run * g.arm;
  let rArm = s * 0.72 * run * g.arm;
  let lElbow = 0.28 + Math.max(0, s) * 0.9 * run;
  let rElbow = 0.28 + Math.max(0, -s) * 0.9 * run;

  // kick: right leg swings through
  if (st.kick > 0) {
    const k = st.kick;                     // 1 -> 0 over the animation
    const swing = Math.sin((1 - k) * Math.PI); // 0..1..0
    rHip = -1.15 * swing + 0.35 * swing;
    rKnee = 0.15 + 1.0 * (1 - swing) * 0.6;
    lHip = 0.25 * swing;
    lArm = -0.9 * swing;
    rArm = 0.9 * swing;
    torsoPivot.rotation.y = -0.35 * swing;
  } else {
    torsoPivot.rotation.y *= Math.max(0, 1 - dt * 8);
  }

  legs.right.hipJoint.rotation.x = rHip;
  legs.left.hipJoint.rotation.x = lHip;
  legs.right.knee.rotation.x = rKnee;
  legs.left.knee.rotation.x = lKnee;

  arms.right.shoulder.rotation.x = rArm;
  arms.left.shoulder.rotation.x = lArm;
  arms.right.elbow.rotation.x = rElbow;
  arms.left.elbow.rotation.x = lElbow;
  arms.right.shoulder.rotation.z = -0.16 - 0.1 * run;
  arms.left.shoulder.rotation.z = 0.16 + 0.1 * run;

  // torso lean + bob
  const lean = (0.045 + 0.16 * run) * g.lean;
  body.position.y = Math.abs(Math.sin(ph)) * 0.035 * run + (st.hop || 0);
  body.rotation.x = lean;
  body.rotation.z = Math.sin(ph) * 0.035 * run;

  // head steady, slight counter bob
  headPivot.rotation.x = -lean * 0.55;

  // goalkeeper dive
  if (st.dive) {
    const d = st.dive; // { dir:-1|1, t:0..1 }
    body.rotation.z = d.dir * d.t * 1.25;
    body.position.y = -d.t * 0.55 + (st.hop || 0);
    arms.left.shoulder.rotation.z = 0.16 + d.t * 2.2;
    arms.right.shoulder.rotation.z = -0.16 - d.t * 2.2;
    arms.left.shoulder.rotation.x = -0.3;
    arms.right.shoulder.rotation.x = -0.3;
    legs.left.hipJoint.rotation.x = 0.4 * d.t;
    legs.right.hipJoint.rotation.x = 0.4 * d.t;
    legs.left.knee.rotation.x = 0.5;
    legs.right.knee.rotation.x = 0.5;
  } else {
    body.rotation.z = Math.sin(ph) * 0.035 * run;
  }

  if (st.celebrate) {
    const t = st.celebrate;
    arms.left.shoulder.rotation.x = -2.4;
    arms.right.shoulder.rotation.x = -2.4;
    arms.left.shoulder.rotation.z = 0.5;
    arms.right.shoulder.rotation.z = -0.5;
    body.position.y = Math.abs(Math.sin(t * 6)) * 0.18;
    body.rotation.x = -0.1;
  }
}
