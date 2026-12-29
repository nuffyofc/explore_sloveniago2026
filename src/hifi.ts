/** Sound that comes from a place: one or two loudspeakers standing in the room, heard with both ears, duller through glass and walls. */
export type Spot3 = [number, number, number];
export class Speakers {
  readonly input: GainNode; private dull: BiquadFilterNode; private out: GainNode; private wet: GainNode; level = 0.8;
  constructor(readonly ctx: AudioContext, spots: Spot3[], size: 'small' | 'room' | 'open' = 'room') {
    const small = size === 'small', open = size === 'open';
    const c = ctx; this.input = c.createGain(); this.dull = c.createBiquadFilter(); this.dull.type = 'lowpass'; this.dull.frequency.value = 18000; this.dull.Q.value = 0.3; this.out = c.createGain(); this.wet = c.createGain(); this.wet.gain.value = 0.12;
    const split = c.createChannelSplitter(2), stereo = c.createGain(); stereo.channelCount = 2; stereo.channelCountMode = 'explicit'; this.input.connect(stereo).connect(split);
    spots.forEach((p, i) => { const n = new PannerNode(c, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: small ? 1.6 : open ? 9 : 3.2, rolloffFactor: small || open ? 1.1 : 0.8, positionX: p[0], positionY: p[1], positionZ: p[2] }); if (spots.length > 1) split.connect(n, i % 2); else stereo.connect(n); n.connect(this.dull); });
    // short room echo, made on the spot
    const len = Math.floor(c.sampleRate * (open ? 1.6 : 0.9)), b = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4; } const room = c.createConvolver(); room.buffer = b; stereo.connect(room).connect(this.wet).connect(this.dull); this.out.gain.value = 0; this.dull.connect(this.out);
    if (small) { const thin = c.createBiquadFilter(); thin.type = 'highpass'; thin.frequency.value = 220; this.out.connect(thin).connect(c.destination); } else this.out.connect(c.destination);
  }
  /** behind: 0 in the same room, 1 behind a wall. outside: out on the balcony. */
  hear(behind: number, outside: boolean, gone: boolean) { const t = this.ctx.currentTime, f = gone ? 200 : outside ? 1300 : 18000 * (1 - behind) + 3200 * behind; this.dull.frequency.setTargetAtTime(f, t, 0.12); this.out.gain.setTargetAtTime(gone ? 0 : this.level * (outside ? 0.62 : 1 - behind * 0.3), t, 0.12); this.wet.gain.setTargetAtTime(outside ? 0.02 : 0.12, t, 0.2); }
}
export function listen(ctx: AudioContext, p: { x: number; y: number; z: number }, f: { x: number; y: number; z: number }) {
  const l = ctx.listener, t = ctx.currentTime; if (l.positionX) { l.positionX.setTargetAtTime(p.x, t, 0.03); l.positionY.setTargetAtTime(p.y, t, 0.03); l.positionZ.setTargetAtTime(p.z, t, 0.03); l.forwardX.setTargetAtTime(f.x, t, 0.03); l.forwardY.setTargetAtTime(f.y, t, 0.03); l.forwardZ.setTargetAtTime(f.z, t, 0.03); } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
}

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (n: string) => 12 * (Number(n.at(-1)) + 1) + NOTE[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0);
const tune = (s: string) => s.trim().split(/\s+/).map((w) => { const [n, l] = w.split(':'); return { n: n === '-' ? null : midi(n), l: Number(l ?? 1) }; });
/** Old songs, free for everybody, and an endless evening piece. */
const SONGS = {
  bells: { bpm: 176, beat: 4, tune: tune('E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 E5 D5 D5 E5 D5:2 G5:2 E5 E5 E5:2 E5 E5 E5:2 E5 G5 C5:1.5 D5:.5 E5:4 F5 F5 F5:1.5 F5:.5 F5 E5 E5 E5:.5 E5:.5 G5 G5 F5 D5 C5:4'), bass: [48, 48, 48, 48, 53, 48, 50, 55, 48, 48, 48, 48, 53, 48, 55, 48] },
  silent: { bpm: 84, beat: 3, tune: tune('G4:1.5 A4:.5 G4 E4:3 G4:1.5 A4:.5 G4 E4:3 D5:2 D5 B4:3 C5:2 C5 G4:3 A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3 A4:2 A4 C5:1.5 B4:.5 A4 G4:1.5 A4:.5 G4 E4:3 D5:2 D5 F5:1.5 D5:.5 B4 C5:3 E5:3 C5:1.5 G4:.5 E4 G4:1.5 F4:.5 D4 C4:3 -:3'), bass: [48, 48, 48, 48, 55, 55, 48, 48, 53, 53, 48, 48, 53, 53, 48, 48, 55, 55, 48, 48, 48, 55, 48, 48] },
} as const;
export type Song = keyof typeof SONGS | 'evening' | 'party';
/** Plays the songs on a soft electric piano, bass and brushes. */
export class Player {
  song: Song | null = null; private t = 0; private i = 0; private beat = 0; private bus: GainNode; private noise: AudioBuffer;
  constructor(private ctx: AudioContext, to: AudioNode) { this.bus = ctx.createGain(); this.bus.gain.value = 0.55; this.bus.connect(to); this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  play(s: Song | null) { this.song = s; this.i = this.beat = 0; this.t = this.ctx.currentTime + 0.1; this.bus.gain.cancelScheduledValues(0); this.bus.gain.setTargetAtTime(s ? 0.55 : 0, this.ctx.currentTime, 0.08); }
  private key(m: number, t: number, l: number, v: number, pan: number, bell = false) { const c = this.ctx, f = 440 * 2 ** ((m - 69) / 12), p = c.createStereoPanner(); p.pan.value = pan; p.connect(this.bus); for (const [k, a, d] of bell ? [[1, 1, 1], [2.76, 0.35, 0.45], [5.4, 0.12, 0.2]] : [[1, 1, 1], [2, 0.32, 0.6], [7, 0.05, 0.08]]) { const o = c.createOscillator(), g = c.createGain(), L = (l + 0.5) * d; o.frequency.value = f * k; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, t + L); o.connect(g).connect(p); o.start(t); o.stop(t + L + 0.02); } }
  private brush(t: number, v: number, pan: number, f = 6000) { const c = this.ctx, s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.noise; k.type = 'highpass'; k.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.12); p.pan.value = pan; s.connect(k).connect(g).connect(p).connect(this.bus); s.start(t); s.stop(t + 0.15); }
  private kick(t: number) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.26); o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.28); }
  tick() {
    if (!this.song || this.ctx.state !== 'running') return; const now = this.ctx.currentTime; if (this.t < now - 0.5) this.t = now + 0.05;
    while (this.song && this.t < now + 0.35) {
      if (this.song === 'evening') { const q = 60 / 78 / 2, n = this.i++, bar = Math.floor(n / 8) % 8, at = this.t + (n % 2 ? q * 0.22 : 0), C = [[50, 65, 69, 72, 76], [55, 65, 69, 71, 76], [48, 64, 67, 71, 74], [57, 64, 67, 72, 71], [53, 64, 69, 72, 67], [52, 62, 67, 71, 74], [50, 65, 69, 72, 64], [55, 65, 68, 71, 75]][bar], r = Math.random(); if (n % 8 === 0) { this.key(C[0] - 12, at, 1.4, 0.34, 0); C.slice(1).forEach((m, k) => this.key(m, at + k * 0.018, 2.2, 0.085, -0.5 + k * 0.33)); } if (n % 8 === 5) { this.key(C[0] - 5, at, 0.5, 0.22, 0); C.slice(2).forEach((m, k) => this.key(m, at, 0.8, 0.05, 0.4 - k * 0.3)); } if (n % 4 === 2) this.brush(at, 0.05, 0.3); if (n % 2) this.brush(at, 0.02, -0.4, 8500); if (r < 0.34) this.key(C[1 + Math.floor(Math.random() * 4)] + 12, at, 0.9, 0.09, 0.25 + Math.random() * 0.5); this.t += q; continue; }
      if (this.song === 'party') { // sixteenths: four on the floor, off-beat bass and stabs, a small bright line that changes every eight bars
        const q = 60 / 118.2 / 4, n = this.i++, at = this.t, b = n % 16, bar = Math.floor(n / 16), C = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]][bar % 4], full = bar % 16 > 3; if (b % 4 === 0 && bar % 16 !== 15) this.kick(at); if (b % 8 === 4) this.brush(at, 0.16, 0, 1800); if (b % 4 === 2) this.brush(at, 0.07, 0.25, 8000); else if (full) this.brush(at, 0.022, -0.3, 9500);
        if (b % 4 === 2 || b === 15) this.key(C[0] - 24, at, 0.12, 0.42, 0); if (b === 3 || b === 6 || b === 11 || b === 14) C.forEach((m, k) => this.key(m + 12, at, 0.1, 0.055, -0.5 + k * 0.33)); if (full && [0, 3, 6, 8, 10, 13].includes(b)) this.key(C[(b + Math.floor(bar / 8)) % 4] + 24, at, 0.16, 0.06, 0.35 * Math.sin(n), true); this.t += q; continue; }
      const s = SONGS[this.song], q = 60 / s.bpm, n = s.tune[this.i % s.tune.length], bar = this.beat / s.beat; if (n.n !== null) { this.key(n.n + 12, this.t, n.l * q, 0.16, 0.25, true); this.key(n.n, this.t, n.l * q, 0.1, -0.25); }
      for (let b = Math.ceil(this.beat - 1e-6); b < this.beat + n.l - 1e-6; b++) { const at = this.t + (b - this.beat) * q, root = s.bass[Math.floor(b / s.beat) % s.bass.length]; if (b % s.beat === 0) this.key(root - 12, at, q * 2, 0.26, 0); else { this.key(root + 7, at, q, 0.06, -0.4); this.key(root + 16, at, q, 0.05, 0.4); } if (this.song === 'bells') { this.brush(at, 0.035, 0.6, 7500); this.brush(at + q / 2, 0.018, 0.6, 7500); } } void bar;
      this.t += n.l * q; this.beat += n.l; this.i++; if (this.i % s.tune.length === 0) { this.t += q * s.beat; this.beat = 0; }
    }
  }
}
