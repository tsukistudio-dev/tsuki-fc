/**
 * Goal replays.
 *
 * The match loop pushes a compact snapshot of every player and the ball 30
 * times a second into a ring buffer. When a goal goes in, the last few seconds
 * are played back with a cinematic camera while the live simulation is frozen.
 *
 * Nothing here re-simulates physics: playback is pure interpolation of recorded
 * positions, so a replay can never disagree with what the player just saw.
 */

const FIELDS = 6;   // x, z, facing, speed, kick, dive

export class ReplayBuffer {
  constructor({ seconds = 10, hz = 30, players = 22 } = {}) {
    this.hz = hz;
    this.maxFrames = Math.round(seconds * hz);
    this.playerCount = players;
    this.stride = players * FIELDS + 4;   // + ball x,y,z,clock
    this.frames = [];
    this.acc = 0;
    this.clock = 0;
  }

  reset() {
    this.frames.length = 0;
    this.acc = 0;
  }

  /** Called every fixed step; samples at `hz`. */
  update(dt, ball, players, matchClock) {
    this.acc += dt;
    const step = 1 / this.hz;
    if (this.acc < step) return;
    this.acc = Math.min(this.acc - step, step);

    const f = new Float32Array(this.stride);
    f[0] = ball.pos.x; f[1] = ball.pos.y; f[2] = ball.pos.z;
    f[3] = matchClock;
    let o = 4;
    for (let i = 0; i < this.playerCount; i++) {
      const p = players[i];
      f[o++] = p.pos.x;
      f[o++] = p.pos.z;
      f[o++] = Math.atan2(p.facing.x, p.facing.z);
      f[o++] = Math.hypot(p.vel.x, p.vel.z);
      f[o++] = p.kick || 0;
      f[o++] = p.dive ? p.dive.t : 0;
    }
    this.frames.push(f);
    while (this.frames.length > this.maxFrames) this.frames.shift();
  }

  /** Frames covering the last `seconds`, oldest first. */
  tail(seconds) {
    const n = Math.min(this.frames.length, Math.round(seconds * this.hz));
    return this.frames.slice(this.frames.length - n);
  }

  /** Interpolated snapshot at fractional frame index `i` within `frames`. */
  static sample(frames, i) {
    if (!frames.length) return null;
    const i0 = Math.max(0, Math.min(frames.length - 1, Math.floor(i)));
    const i1 = Math.min(frames.length - 1, i0 + 1);
    const t = Math.max(0, Math.min(1, i - i0));
    const a = frames[i0], b = frames[i1];
    const out = new Float32Array(a.length);
    for (let k = 0; k < a.length; k++) out[k] = a[k] + (b[k] - a[k]) * t;
    return out;
  }

  static playerFrame(snap, idx) {
    const o = 4 + idx * FIELDS;
    return {
      x: snap[o], z: snap[o + 1], facing: snap[o + 2],
      speed: snap[o + 3], kick: snap[o + 4], dive: snap[o + 5]
    };
  }
}
