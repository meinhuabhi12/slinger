// Fully procedural audio: SFX synthesized with WebAudio, adaptive music (drone + combat drums), ambience, reverb.
export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.8; this.musicVolume = 0.6;
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.intensity = 0; this.targetIntensity = 0;
    this.nextBeat = 0; this.step = 0;
    this.chordIdx = 0; this.chordT = 0;
    this.ambientType = null;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVolume * 0.5; this.musicBus.connect(this.master);
    // reverb send
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.8, 2.5);
    this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 0.25;
    this.reverbSend.connect(this.reverb); this.reverb.connect(this.master);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._startMusic();
    if (this.ambientType) this.setAmbient(this.ambientType, true);
  }
  _impulse(dur, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  setMusicVolume(v) { this.musicVolume = v; if (this.musicBus) this.musicBus.gain.value = v * 0.5; }
  setReverb(v) { if (this.reverbSend) this.reverbSend.gain.value = v; }
  setListener(x, y, z, yaw) { const l = this.listener; l.x = x; l.y = y; l.z = z; l.yaw = yaw; }

  // spatial output node for a sound at pos. gameplay 65: opts.maxD (audible range), opts.occ (muffle through walls via
  // this.occluder(listener, pos) -> true when blocked). Sounds behind you get a gentle low-pass so front/back differ.
  // Each spatial sound is noted in this.last (and this.trace[] when a test sets it) for checks.
  _out(pos, vol = 1, maxD = 60, name = '', occ = false) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    let gain = vol, pan = 0, cut = 0, blocked = false, behind = false;
    if (pos) {
      const l = this.listener;
      const dx = pos.x - l.x, dz = pos.z - l.z, dy = (pos.y ?? l.y) - l.y;
      const d = Math.hypot(dx, dy, dz);
      gain *= Math.max(0, 1 - d / maxD) ** 1.6;
      // right vector of listener: yaw=0 looks -Z, right is +X
      const rx = Math.cos(l.yaw), rz = -Math.sin(l.yaw);
      const dh = Math.hypot(dx, dz);
      pan = dh > 0.01 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / dh)) * 0.85 : 0;
      // forward is (-sin yaw, -cos yaw); behind = a duller top end
      if (dh > 0.5 && (dx * -Math.sin(l.yaw) + dz * -Math.cos(l.yaw)) / dh < -0.3) { behind = true; cut = 3800; }
      if (occ && gain >= 0.003 && this.occluder && this.occluder(l, pos)) { blocked = true; gain *= 0.6; cut = 900; }
    }
    if (name) { const l = this.listener; this.last = { name, pan, gain, blocked, behind, x: pos?.x ?? null, z: pos?.z ?? null, lx: l.x, lz: l.z, t: ctx.currentTime }; if (this.trace) this.trace.push(this.last); }
    if (gain < 0.003) return null;
    g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.5; g.connect(f); f.connect(p); }
    else g.connect(p);
    p.connect(this.sfx);
    p.connect(this.reverbSend);
    return g;
  }
  _noiseSrc(t, dur, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    s.start(t, Math.random() * 1.5, dur + 0.1); return s;
  }
  _env(g, t, a, peak, d, sustain = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
  }
  _osc(type, f0, f1, t, dur, out, peak = 0.5, a = 0.005) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain(); this._env(g, t, a, peak, dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + a + 0.05);
    return o;
  }
  _noise(t, dur, out, { type = 'bandpass', f0 = 1000, f1 = f0, q = 1, peak = 0.5, a = 0.005, rate = 1 } = {}) {
    const ctx = this.ctx;
    const s = this._noiseSrc(t, dur + a, rate);
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const g = ctx.createGain(); this._env(g, t, a, peak, dur);
    s.connect(f); f.connect(g); g.connect(out);
  }

  play(name, pos = null, vol = 1, pitch = 1, opts = null) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const fn = this.S[name];
    if (!fn) return;
    const maxD = opts?.maxD ?? (name === 'explosion' || name === 'bell' || name === 'thunder' ? 140 : 60);
    const out = this._out(pos, vol, maxD, name, !!opts?.occ);
    if (!out) return;
    fn.call(this, this.ctx.currentTime + 0.005, out, pitch);
  }

  S = {
    ember(t, o, p) {
      this._noise(t, 0.18, o, { f0: 1800 * p, f1: 400, q: 0.8, peak: 0.5 });
      this._osc('sine', 520 * p, 160, t, 0.16, o, 0.35);
    },
    fireball(t, o, p) {
      this._noise(t, 0.5, o, { type: 'lowpass', f0: 3000, f1: 200, q: 0.5, peak: 0.7, a: 0.02 });
      this._osc('sawtooth', 160 * p, 60, t, 0.4, o, 0.2);
    },
    storm(t, o, p) {
      this._noise(t, 0.12, o, { type: 'highpass', f0: 2500 * p, f1: 5000, q: 0.7, peak: 0.45 });
      this._osc('square', 1800 * p, 300, t, 0.07, o, 0.08);
    },
    thunderclap(t, o, p) {
      this._noise(t, 0.35, o, { type: 'bandpass', f0: 4000, f1: 300, q: 0.6, peak: 0.9 });
      this._osc('sine', 90, 40, t, 0.35, o, 0.7);
    },
    frost(t, o, p) {
      for (let i = 0; i < 3; i++) this._osc('sine', (1600 + i * 700) * p, (1500 + i * 650) * p, t + i * 0.02, 0.25, o, 0.12);
      this._noise(t, 0.2, o, { type: 'highpass', f0: 6000, f1: 3000, q: 0.5, peak: 0.25 });
    },
    lance(t, o, p) {
      this._noise(t, 0.45, o, { type: 'bandpass', f0: 6000, f1: 800, q: 1.2, peak: 0.7 });
      this._osc('triangle', 1200 * p, 200, t, 0.4, o, 0.3);
      for (let i = 0; i < 4; i++) this._osc('sine', 2400 + i * 500, 2300 + i * 450, t + i * 0.03, 0.4, o, 0.08);
    },
    charge(t, o, p) { this._osc('sine', 300 * p, 900 * p, t, 0.6, o, 0.12, 0.05); },
    wrath(t, o) {
      this._noise(t, 1.6, o, { type: 'lowpass', f0: 4000, f1: 80, q: 0.7, peak: 1.0, a: 0.01 });
      this._osc('sine', 120, 28, t, 1.4, o, 1.0);
      this._osc('sawtooth', 240, 60, t, 0.8, o, 0.25);
    },
    explosion(t, o, p) {
      this._noise(t, 1.1, o, { type: 'lowpass', f0: 2600 * p, f1: 60, q: 0.6, peak: 1.0, a: 0.004 });
      this._osc('sine', 110 * p, 30, t, 0.8, o, 0.9);
    },
    hitFlesh(t, o, p) { this._noise(t, 0.12, o, { type: 'lowpass', f0: 900 * p, f1: 150, q: 1, peak: 0.6 }); this._osc('sine', 140 * p, 60, t, 0.1, o, 0.4); },
    hitBone(t, o, p) { this._noise(t, 0.06, o, { type: 'bandpass', f0: 2800 * p, q: 6, peak: 0.6 }); this._osc('square', 900 * p, 500, t, 0.04, o, 0.1); },
    // feel-1: the headshot "ding" and the kill "thump" (feel-spec section 2)
    headTink(t, o, p) { this._osc('square', 2400 * p, 1800 * p, t, 0.04, o, 0.5, 0.002); this._noise(t, 0.03, o, { type: 'bandpass', f0: 4000, q: 4, peak: 0.35, a: 0.002 }); },
    killThump(t, o, p) { this._osc('sine', 120 * p, 45, t, 0.14, o, 0.9, 0.003); this._noise(t, 0.08, o, { type: 'lowpass', f0: 600, f1: 120, q: 0.8, peak: 0.35, a: 0.002 }); },
    hitWall(t, o, p) { this._noise(t, 0.1, o, { type: 'bandpass', f0: 1200 * p, f1: 500, q: 1.5, peak: 0.25 }); },
    zombie(t, o, p) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const f = 70 + Math.random() * 40;
      osc.frequency.setValueAtTime(f * p, t); osc.frequency.linearRampToValueAtTime(f * 0.7 * p, t + 1.2);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 7 + Math.random() * 5;
      const lg = ctx.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(osc.frequency);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500 + Math.random() * 300; bp.Q.value = 4;
      const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 1100; bp2.Q.value = 6;
      const g = ctx.createGain(); this._env(g, t, 0.15, 0.5, 1.1);
      osc.connect(bp); osc.connect(bp2); bp.connect(g); bp2.connect(g); g.connect(o);
      osc.start(t); lfo.start(t); osc.stop(t + 1.4); lfo.stop(t + 1.4);
    },
    rattle(t, o, p) { for (let i = 0; i < 7; i++) this._noise(t + i * 0.045 + Math.random() * 0.02, 0.03, o, { type: 'bandpass', f0: 2000 + Math.random() * 1500, q: 8, peak: 0.4 }); },
    bow(t, o) { this._osc('triangle', 220, 90, t, 0.12, o, 0.3); this._noise(t, 0.15, o, { type: 'highpass', f0: 3000, q: 0.5, peak: 0.2 }); },
    hiss(t, o) { this._noise(t, 0.9, o, { type: 'highpass', f0: 2500, f1: 7000, q: 0.5, peak: 0.6, a: 0.3 }); },
    wail(t, o, p) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(500 * p, t); osc.frequency.linearRampToValueAtTime(900 * p, t + 0.5); osc.frequency.linearRampToValueAtTime(400 * p, t + 1.2);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 25; lfo.connect(lg); lg.connect(osc.frequency);
      const g = ctx.createGain(); this._env(g, t, 0.2, 0.18, 1.0);
      osc.connect(g); g.connect(o); osc.start(t); lfo.start(t); osc.stop(t + 1.3); lfo.stop(t + 1.3);
      this._noise(t, 1.0, o, { type: 'bandpass', f0: 1200, f1: 600, q: 3, peak: 0.12, a: 0.2 });
    },
    roar(t, o) {
      this._osc('sawtooth', 90, 55, t, 1.1, o, 0.6, 0.08);
      this._noise(t, 1.0, o, { type: 'bandpass', f0: 400, f1: 200, q: 2, peak: 0.6, a: 0.08 });
    },
    slam(t, o) { this._osc('sine', 80, 25, t, 0.7, o, 1.0); this._noise(t, 0.6, o, { type: 'lowpass', f0: 1200, f1: 80, peak: 0.8 }); },
    hurt(t, o) { this._osc('sine', 160, 70, t, 0.2, o, 0.7); this._noise(t, 0.15, o, { type: 'lowpass', f0: 800, f1: 200, peak: 0.5 }); },
    // gameplay 65 PvP cues (all synth, a few nodes each)
    foot(t, o, p) { this._noise(t, 0.07, o, { type: 'bandpass', f0: 420 * p, f1: 160, q: 1.2, peak: 0.5, a: 0.003 }); this._noise(t + 0.01, 0.03, o, { type: 'highpass', f0: 2600 * p, q: 0.7, peak: 0.12, a: 0.002 }); },
    inject(t, o, p) { this._osc('sine', 3100 * p, 2900 * p, t, 0.05, o, 0.25, 0.002); this._osc('sine', 4300 * p, 4100 * p, t + 0.06, 0.05, o, 0.15, 0.002); this._noise(t + 0.12, 0.9, o, { type: 'highpass', f0: 3000, f1: 6000, q: 0.6, peak: 0.45, a: 0.15 }); this._osc('triangle', 220 * p, 330 * p, t + 0.2, 0.8, o, 0.08, 0.2); },
    treeOurs(t, o) { [523, 659, 784].forEach((f, i) => this._osc('triangle', f, f, t + i * 0.07, 0.7, o, 0.16, 0.01)); },
    treeTheirs(t, o) { [392, 370, 311].forEach((f, i) => this._osc('sawtooth', f, f * 0.98, t + i * 0.09, 0.6, o, 0.07, 0.01)); this._osc('sine', 98, 82, t, 0.9, o, 0.3, 0.02); },
    treeContest(t, o) { this._osc('square', 880, 880, t, 0.06, o, 0.08, 0.002); this._osc('square', 660, 660, t + 0.12, 0.06, o, 0.08, 0.002); },
    // gameplay 66 Duel ring: a loud two-tone siren, a low wall hum, a sizzle while it burns you
    ringWarn(t, o, p) { [0, 0.28, 0.56].forEach((d, i) => { this._osc('square', (i % 2 ? 660 : 880) * p, (i % 2 ? 660 : 880) * p, t + d, 0.22, o, 0.16, 0.005); this._osc('sine', (i % 2 ? 330 : 440) * p, (i % 2 ? 330 : 440) * p, t + d, 0.22, o, 0.3, 0.005); }); this._noise(t, 0.9, o, { type: 'lowpass', f0: 200, f1: 900, q: 1, peak: 0.4, a: 0.3 }); },
    ringHum(t, o) { this._osc('sawtooth', 55, 58, t, 0.9, o, 0.12, 0.2); this._noise(t, 0.9, o, { type: 'bandpass', f0: 180, q: 3, peak: 0.25, a: 0.2 }); },
    ringBurn(t, o) { this._noise(t, 0.25, o, { type: 'highpass', f0: 2500, f1: 1200, q: 0.7, peak: 0.35, a: 0.01 }); this._osc('sine', 140, 90, t, 0.2, o, 0.3, 0.005); },
    // cast tells, one timbre per element, so an enemy's skill reads by ear before you see it
    tellEmber(t, o, p) { this._noise(t, 0.45, o, { type: 'lowpass', f0: 300 * p, f1: 2200 * p, q: 2, peak: 0.6, a: 0.12 }); this._osc('sawtooth', 70 * p, 140 * p, t, 0.45, o, 0.18, 0.1); },
    tellStorm(t, o, p) { for (let i = 0; i < 5; i++) this._noise(t + i * 0.06, 0.04, o, { type: 'bandpass', f0: (2500 + i * 600) * p, q: 6, peak: 0.45, a: 0.002 }); this._osc('square', 160 * p, 640 * p, t, 0.35, o, 0.08, 0.05); },
    tellFrost(t, o, p) { [1800, 2400, 3200].forEach((f, i) => this._osc('sine', f * p, f * 1.25 * p, t + i * 0.05, 0.4, o, 0.12, 0.01)); this._noise(t, 0.4, o, { type: 'highpass', f0: 5000, q: 0.5, peak: 0.2, a: 0.1 }); },
    tellTide(t, o, p) { this._noise(t, 0.5, o, { type: 'bandpass', f0: 500 * p, f1: 1600 * p, q: 1.5, peak: 0.55, a: 0.15 }); this._osc('sine', 180 * p, 360 * p, t, 0.5, o, 0.15, 0.1); },
    step(t, o, p) { this._noise(t, 0.08, o, { type: 'lowpass', f0: 500 * p, f1: 150, q: 1, peak: 0.22 }); },
    splash(t, o) { this._noise(t, 0.25, o, { type: 'bandpass', f0: 1500, f1: 600, q: 1, peak: 0.3 }); },
    jump(t, o) { this._noise(t, 0.1, o, { type: 'lowpass', f0: 700, f1: 200, peak: 0.2 }); },
    dash(t, o) { this._noise(t, 0.3, o, { type: 'bandpass', f0: 600, f1: 3000, q: 0.8, peak: 0.5, a: 0.02 }); },
    pickup(t, o) { [660, 880, 1320].forEach((f, i) => this._osc('sine', f, f, t + i * 0.06, 0.2, o, 0.2)); },
    switch(t, o, p) { this._osc('sine', 400 * p, 900 * p, t, 0.15, o, 0.2); this._noise(t, 0.15, o, { type: 'bandpass', f0: 2000, q: 2, peak: 0.15 }); },
    empty(t, o) { this._osc('square', 180, 120, t, 0.08, o, 0.08); },
    ui(t, o) { this._osc('sine', 880, 660, t, 0.08, o, 0.15); },
    objective(t, o) { [392, 494, 587, 784].forEach((f, i) => { this._osc('triangle', f, f, t + i * 0.09, 0.9, o, 0.12, 0.01); this._osc('sine', f * 2, f * 2, t + i * 0.09, 0.6, o, 0.05); }); },
    unlock(t, o) { [262, 330, 392, 523, 659].forEach((f, i) => this._osc('triangle', f, f, t + i * 0.08, 1.4, o, 0.12, 0.01)); this._noise(t, 1.2, o, { type: 'highpass', f0: 5000, q: 0.5, peak: 0.1, a: 0.3 }); },
    bell(t, o) {
      const f = 196;
      [[1, 0.6, 5], [2.0, 0.35, 4], [2.4, 0.25, 3], [3.0, 0.2, 2.5], [4.2, 0.12, 2], [5.4, 0.08, 1.5], [0.5, 0.3, 6]].forEach(([m, a, d]) => this._osc('sine', f * m, f * m, t, d, o, a, 0.003));
    },
    thunder(t, o) {
      this._noise(t, 2.5, o, { type: 'lowpass', f0: 1200, f1: 60, q: 0.5, peak: 0.9, a: 0.02 });
      this._noise(t + 0.1, 1.5, o, { type: 'lowpass', f0: 400, f1: 50, q: 0.5, peak: 0.7, a: 0.2 });
    },
    rumble(t, o) { this._noise(t, 2.5, o, { type: 'lowpass', f0: 200, f1: 60, q: 0.5, peak: 0.8, a: 0.4 }); this._osc('sine', 45, 35, t, 2.5, o, 0.5, 0.4); },
    rise(t, o) { this._noise(t, 0.8, o, { type: 'lowpass', f0: 300, f1: 900, q: 1, peak: 0.4, a: 0.2 }); },
    orb(t, o) { this._osc('sine', 300, 600, t, 0.3, o, 0.2); this._osc('triangle', 310, 610, t, 0.3, o, 0.1); },
    death(t, o) { this._osc('sawtooth', 200, 40, t, 1.5, o, 0.4, 0.02); this._noise(t, 1.2, o, { type: 'lowpass', f0: 1000, f1: 80, peak: 0.6 }); },
    ring(t, o) { this._osc('sine', 3150, 3100, t, 2.4, o, 0.05, 0.05); this._osc('sine', 4720, 4700, t + 0.02, 1.6, o, 0.02, 0.05); },
    heart(t, o) { this._osc('sine', 60, 40, t, 0.15, o, 0.7); this._osc('sine', 55, 38, t + 0.18, 0.15, o, 0.5); },
    // heavy lock bolt: thump + metallic ring
    clunk(t, o, p) {
      this._osc('sine', 130 * p, 48, t, 0.22, o, 0.9);
      this._noise(t, 0.09, o, { type: 'bandpass', f0: 1700 * p, f1: 700, q: 2.5, peak: 0.6 });
      this._osc('square', 410 * p, 380 * p, t + 0.01, 0.16, o, 0.05);
      this._osc('sine', 1230 * p, 1180 * p, t + 0.01, 0.35, o, 0.05);
    },
    // hydraulic lift: pressure release, then a pump motor whine and fluid hiss under load
    hydraulic(t, o, p) {
      this._noise(t, 0.55, o, { type: 'highpass', f0: 3200, f1: 6500, q: 0.6, peak: 0.55, a: 0.01 });
      this._osc('sawtooth', 62 * p, 118 * p, t + 0.15, 2.3, o, 0.16, 0.25);
      this._osc('triangle', 124 * p, 236 * p, t + 0.15, 2.3, o, 0.08, 0.25);
      this._noise(t + 0.15, 2.3, o, { type: 'bandpass', f0: 520, f1: 900, q: 1.4, peak: 0.22, a: 0.3 });
      this._noise(t + 2.3, 0.6, o, { type: 'highpass', f0: 4000, f1: 2500, q: 0.5, peak: 0.25, a: 0.02 });
    },
    // vault door: deep motor, grinding seal, rolling mass
    vault(t, o) {
      this._osc('sawtooth', 38, 31, t, 4.2, o, 0.35, 0.4);
      this._osc('sine', 52, 40, t, 4.2, o, 0.5, 0.4);
      this._noise(t, 4.2, o, { type: 'bandpass', f0: 260, f1: 160, q: 2.5, peak: 0.45, a: 0.5 });
      this._noise(t + 0.3, 3.6, o, { type: 'bandpass', f0: 1400, f1: 900, q: 6, peak: 0.08, a: 0.6 });
      this._noise(t + 3.9, 1.0, o, { type: 'lowpass', f0: 500, f1: 60, q: 0.6, peak: 0.7, a: 0.01 });
    },
    // soft glass chime used when a memory surfaces
    // feel-3: soft rising heal chime (pitch set per consecutive heal), Lance charge-ready tink, Beacon mark ping
    healChime(t, o, p) { this._osc('sine', 880 * p, 1320 * p, t, 0.18, o, 0.22, 0.01); this._osc('triangle', 1760 * p, 2640 * p, t + 0.03, 0.14, o, 0.06, 0.01); },
    chargeReady(t, o, p) { this._osc('sine', 3200 * p, 3000 * p, t, 0.06, o, 0.35, 0.002); this._osc('triangle', 4800 * p, 4600 * p, t, 0.05, o, 0.1, 0.002); },
    markPing(t, o, p) { this._osc('sine', 1400 * p, 1650 * p, t, 0.07, o, 0.3, 0.003); },
    iceShatter(t, o, p) { for (let i = 0; i < 6; i++) this._osc('sine', (2200 + Math.random() * 2600) * p, 900 + Math.random() * 800, t + i * 0.018, 0.22, o, 0.12, 0.002); this._noise(t, 0.35, o, { type: 'highpass', f0: 3500, f1: 1200, q: 0.6, peak: 0.55, a: 0.002 }); },
    chime(t, o, p) { [1, 1.5, 2.01, 3.0].forEach((m, i) => this._osc('sine', 660 * p * m, 660 * p * m, t + i * 0.07, 2.6 - i * 0.4, o, 0.12 / (i + 1), 0.01)); },
    // memory whoosh: a swelling breath of air and shimmer
    memory(t, o) {
      this._noise(t, 1.8, o, { type: 'bandpass', f0: 300, f1: 2400, q: 0.9, peak: 0.35, a: 1.2 });
      [523, 659, 784, 1047].forEach((f, i) => this._osc('sine', f, f * 1.01, t + 0.6 + i * 0.12, 2.2, o, 0.05, 0.4));
    },
    shatter(t, o) { for (let i = 0; i < 8; i++) this._osc('sine', 1500 + Math.random() * 3000, 800 + Math.random() * 1000, t + i * 0.025, 0.3, o, 0.1); this._noise(t, 0.6, o, { type: 'highpass', f0: 2000, f1: 800, peak: 0.6 }); },
  };

  // ---------- music ----------
  _startMusic() {
    const ctx = this.ctx;
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0.0;
    this.padFilter = ctx.createBiquadFilter(); this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 700; this.padFilter.Q.value = 0.7;
    this.padFilter.connect(this.padGain); this.padGain.connect(this.musicBus);
    const send = ctx.createGain(); send.gain.value = 0.6; this.padGain.connect(send); send.connect(this.reverbSend);
    this.padOsc = [];
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator(); o.type = i < 3 ? 'sawtooth' : 'triangle';
      o.detune.value = (i % 3 - 1) * 9;
      const g = ctx.createGain(); g.gain.value = i < 3 ? 0.05 : 0.07;
      o.connect(g); g.connect(this.padFilter); o.start();
      this.padOsc.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 300; lfo.connect(lg); lg.connect(this.padFilter.frequency); lfo.start();
    this.drumBus = ctx.createGain(); this.drumBus.gain.value = 0; this.drumBus.connect(this.musicBus);
    this.padGain.gain.setTargetAtTime(0.9, ctx.currentTime, 2);
    this._setChord(0);
    this.nextBeat = ctx.currentTime + 0.5;
  }
  CHORDS = [[146.8, 174.6, 220.0], [116.5, 146.8, 174.6], [98.0, 116.5, 146.8], [110.0, 138.6, 164.8]]; // Dm Bb Gm A
  _setChord(i) {
    const c = this.CHORDS[i % this.CHORDS.length];
    const t = this.ctx.currentTime;
    this.padOsc.forEach((o, k) => {
      const f = k < 3 ? c[k] / 2 : c[k - 3];
      o.frequency.setTargetAtTime(f, t, 0.8);
    });
  }
  setIntensity(v) { this.targetIntensity = v; }
  setMusicMode(mode) { this.musicMode = mode; } // 'menu' | 'game' | 'boss'
  update(dt) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * 0.8);
    this.drumBus.gain.setTargetAtTime(this.intensity * 0.9, ctx.currentTime, 0.3);
    this.chordT += dt;
    const chordLen = this.musicMode === 'boss' ? 4 : 7;
    if (this.chordT > chordLen) { this.chordT = 0; this.chordIdx++; this._setChord(this.chordIdx); }
    // drums scheduler
    const bpm = this.musicMode === 'boss' ? 132 : 104;
    const stepDur = 60 / bpm / 4;
    while (this.nextBeat < ctx.currentTime + 0.15) {
      const t = this.nextBeat, s = this.step % 16;
      if (this.intensity > 0.05) {
        if (s === 0 || s === 6 || s === 10 || (this.musicMode === 'boss' && s === 12)) this._kick(t);
        if (s === 4 || s === 12) this._tom(t, 120);
        if (s === 14 && Math.random() < 0.5) this._tom(t, 90);
        if (s % 2 === 0 && this.intensity > 0.5) this._hat(t);
      }
      this.nextBeat += stepDur; this.step++;
    }
  }
  _kick(t) { this._osc('sine', 110, 40, t, 0.35, this.drumBus, 0.9); }
  _tom(t, f) { this._osc('sine', f, f * 0.6, t, 0.3, this.drumBus, 0.5); this._noise(t, 0.12, this.drumBus, { type: 'lowpass', f0: 1500, f1: 300, peak: 0.25 }); }
  _hat(t) { this._noise(t, 0.04, this.drumBus, { type: 'highpass', f0: 7000, q: 0.5, peak: 0.08 }); }

  // ---------- ambience ----------
  setAmbient(type, force = false) {
    if (this.ambientType === type && !force) return;
    this.ambientType = type;
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (this.amb) { const a = this.amb; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.5); setTimeout(() => { try { a.src.stop(); a.lfo.stop(); } catch (e) {} }, 2500); }
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain(); g.gain.value = 0;
    const lfo = ctx.createOscillator(); const lg = ctx.createGain();
    let level = 0.12;
    if (type === 'wind') { f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 0.6; lfo.frequency.value = 0.13; lg.gain.value = 250; level = 0.16; }
    else if (type === 'cave') { f.type = 'lowpass'; f.frequency.value = 180; lfo.frequency.value = 0.05; lg.gain.value = 60; level = 0.22; }
    else if (type === 'swamp') { f.type = 'bandpass'; f.frequency.value = 2800; f.Q.value = 2; lfo.frequency.value = 3.1; lg.gain.value = 500; level = 0.05; }
    else { f.type = 'lowpass'; f.frequency.value = 300; lfo.frequency.value = 0.2; lg.gain.value = 100; level = 0.18; }
    lfo.connect(lg); lg.connect(f.frequency);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(); lfo.start();
    g.gain.setTargetAtTime(level, ctx.currentTime, 1.5);
    this.amb = { src, g, lfo };
  }
  ambientTick(type, pos) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const o = this._out(pos, 0.25);
    if (!o) return;
    if (type === 'cave') { const f = 1800 + Math.random() * 2500; this._osc('sine', f, f * 0.7, t, 0.12, o, 0.25); }
    else if (type === 'swamp') { const f = 300 + Math.random() * 200; this._osc('square', f, f * 1.3, t, 0.08, o, 0.05); this._osc('square', f, f * 1.3, t + 0.12, 0.08, o, 0.05); }
    else if (type === 'fire') { this._noise(t, 0.05, o, { type: 'bandpass', f0: 3000, q: 3, peak: 0.3 }); }
  }
}
