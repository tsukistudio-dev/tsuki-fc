import * as THREE from '../vendor/three.module.js';

/**
 * Every visual surface is a swappable file under /assets.
 * Drop a replacement in with the same name and it is used automatically;
 * if the file is missing the game falls back to the built-in procedural art.
 */
export const ASSETS = {
  pitch:     'assets/pitch.jpg',      // full pitch texture incl. line markings (113m x 76m, 3:2-ish)
  crowd:     'assets/crowd.jpg',      // tileable stadium crowd
  boards:    'assets/boards.jpg',     // tileable LED advertising strip (16:1)
  sky:       'assets/sky.jpg',        // night sky / stadium backdrop
  kitHome:   'assets/kit_home.png',   // Tsuki FC shirt texture (square)
  kitAway:   'assets/kit_away.png',   // Northgate shirt texture (square)
  badgeHome: 'assets/badge_home.png', // crest, square, transparent
  badgeAway: 'assets/badge_away.png',
  ball:      'assets/ball.png'        // ball texture (2:1)
};

function loadTexture(url) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
}

export async function loadAssets() {
  const keys = Object.keys(ASSETS);
  const texs = await Promise.all(keys.map((k) => loadTexture(ASSETS[k])));
  const out = {};
  keys.forEach((k, i) => { out[k] = texs[i]; });
  return out;
}
