// Generative ambient soundscapes, one mood per level. Everything is synthesized
// live with WebAudio (no files): slow-gliding pad chords, sparse bells/plucks
// through a long echo and reverb, and environmental textures (sea, wind, rain,
// city hum, foghorns, distant chimes). A real track in the asset manifest
// (audio.music.<level>) replaces it.

export type SoundscapeId = 'loop' | 'sf' | 'tokyo' | 'london' | 'rio' | 'derby' | 'abyss';

type Texture = 'waves' | 'wind' | 'rain' | 'city' | 'neon' | 'foghorn' | 'chime' | 'pulse' | 'bubbles';

interface Preset {
  /** root note, MIDI */
  root: number;
  /** scale degrees in semitones */
  scale: number[];
  /** chords as scale-degree indices (4 voices), cycled slowly */
  chords: number[][];
  chordSeconds: number;
  pad: { wave: OscillatorType; gain: number; cutoff: number; detune: number };
  /** bells / plucks per minute (0 = none), and their character */
  bells: { perMin: number; octave: number; fm: number; decay: number; gain: number };
  echo: { time: number; feedback: number; mix: number };
  reverb: number;
  textures: Partial<Record<Texture, number>>;
}

const P: Record<SoundscapeId, Preset> = {
  // the test loop: warm, sunny, glassy
  loop: {
    root: 50, scale: [0, 2, 4, 7, 9, 11], chords: [[0, 2, 3, 5], [4, 0, 2, 3], [1, 3, 4, 0], [5, 2, 3, 4]], chordSeconds: 14,
    pad: { wave: 'triangle', gain: 0.05, cutoff: 1400, detune: 8 },
    bells: { perMin: 9, octave: 2, fm: 1.5, decay: 3.2, gain: 0.05 },
    echo: { time: 0.45, feedback: 0.4, mix: 0.35 }, reverb: 0.55,
    textures: { waves: 0.07 },
  },
  // San Francisco: airy Lydian fog, foghorns across the bay, wind
  sf: {
    root: 48, scale: [0, 2, 4, 6, 7, 9, 11], chords: [[0, 2, 4, 6], [1, 3, 5, 0], [0, 4, 6, 2], [6, 1, 3, 4]], chordSeconds: 18,
    pad: { wave: 'sine', gain: 0.07, cutoff: 1100, detune: 10 },
    bells: { perMin: 5, octave: 2, fm: 0.8, decay: 4.5, gain: 0.04 },
    echo: { time: 0.62, feedback: 0.45, mix: 0.4 }, reverb: 0.7,
    textures: { waves: 0.05, wind: 0.035, foghorn: 0.05 },
  },
  // Tokyo: night city, minor "in"-scale plucks, neon buzz, distant traffic hum
  tokyo: {
    root: 45, scale: [0, 1, 5, 7, 8], chords: [[0, 2, 3, 4], [1, 2, 4, 0], [3, 0, 2, 4], [4, 1, 2, 3]], chordSeconds: 12,
    pad: { wave: 'sawtooth', gain: 0.04, cutoff: 750, detune: 12 },
    bells: { perMin: 16, octave: 2, fm: 3.5, decay: 1.6, gain: 0.065 },
    echo: { time: 0.375, feedback: 0.5, mix: 0.45 }, reverb: 0.5,
    textures: { city: 0.06, neon: 0.012 },
  },
  // London: grey Dorian drone, steady rain, a far-off clock chime
  london: {
    root: 43, scale: [0, 2, 3, 5, 7, 9, 10], chords: [[0, 2, 4, 6], [3, 5, 0, 2], [6, 1, 3, 5], [4, 6, 1, 3]], chordSeconds: 20,
    pad: { wave: 'triangle', gain: 0.055, cutoff: 650, detune: 6 },
    bells: { perMin: 3, octave: 1, fm: 2.2, decay: 5, gain: 0.035 },
    echo: { time: 0.7, feedback: 0.35, mix: 0.3 }, reverb: 0.75,
    textures: { rain: 0.028, chime: 0.07, wind: 0.02 },
  },
  // Rio: warm golden-hour major pentatonic, soft marimba, rolling surf
  rio: {
    root: 52, scale: [0, 2, 4, 7, 9], chords: [[0, 1, 2, 4], [3, 4, 1, 2], [4, 0, 2, 3], [1, 3, 4, 0]], chordSeconds: 12,
    pad: { wave: 'triangle', gain: 0.045, cutoff: 1600, detune: 7 },
    bells: { perMin: 22, octave: 1, fm: 0, decay: 0.9, gain: 0.05 },
    echo: { time: 0.3, feedback: 0.35, mix: 0.3 }, reverb: 0.45,
    textures: { waves: 0.09, wind: 0.015 },
  },
  // Derby: tense low drone, tritone, a heartbeat that quickens as the zone closes
  derby: {
    root: 38, scale: [0, 1, 3, 6, 7, 10], chords: [[0, 3, 4, 1], [0, 2, 3, 5], [1, 3, 4, 0]], chordSeconds: 10,
    pad: { wave: 'sawtooth', gain: 0.045, cutoff: 520, detune: 14 },
    bells: { perMin: 6, octave: 2, fm: 5, decay: 1.2, gain: 0.03 },
    echo: { time: 0.5, feedback: 0.45, mix: 0.35 }, reverb: 0.5,
    textures: { pulse: 0.16, city: 0.03 },
  },
  // the hidden underwater mode
  abyss: {
    root: 41, scale: [0, 2, 3, 7, 8], chords: [[0, 2, 3, 4], [1, 3, 4, 0]], chordSeconds: 22,
    pad: { wave: 'sine', gain: 0.08, cutoff: 500, detune: 9 },
    bells: { perMin: 4, octave: 2, fm: 1, decay: 5, gain: 0.04 },
    echo: { time: 0.8, feedback: 0.5, mix: 0.45 }, reverb: 0.85,
    textures: { bubbles: 0.05 },
  },
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class Soundscape {
  readonly out: GainNode;
  private p: Preset;
  private padFilter: BiquadFilterNode;
  private voices: { a: OscillatorNode; b: OscillatorNode }[] = [];
  private bellBus: GainNode;
  private wet: GainNode;
  private noise: AudioBuffer;
  private timer: number | null = null;
  private nextChord = 0;
  private chordIdx = 0;
  private nextBell = 0;
  private nextEvent: Partial<Record<Texture, number>> = {};
  private textureGains: Partial<Record<Texture, GainNode>> = {};
  private night = 0.5;
  /** 0..1, e.g. how far the derby zone has closed */
  intensity = 0;

  constructor(private ctx: AudioContext, dest: AudioNode, id: SoundscapeId) {
    this.p = P[id] ?? P.loop;
    const p = this.p, t = ctx.currentTime;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(2.6, t + 0.2, 2.5); // slow fade-in
    this.out.connect(dest);

    // reverb + echo shared by everything
    const verb = ctx.createConvolver(); verb.buffer = this.impulse(4.5);
    this.wet = ctx.createGain(); this.wet.gain.value = p.reverb;
    verb.connect(this.wet); this.wet.connect(this.out);
    const echo = ctx.createDelay(2); echo.delayTime.value = p.echo.time;
    const fb = ctx.createGain(); fb.gain.value = p.echo.feedback;
    const echoTone = ctx.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 2400;
    const echoMix = ctx.createGain(); echoMix.gain.value = p.echo.mix;
    echo.connect(echoTone); echoTone.connect(fb); fb.connect(echo);
    echoTone.connect(echoMix); echoMix.connect(this.out); echoMix.connect(verb);
    this.bellBus = ctx.createGain();
    this.bellBus.connect(this.out); this.bellBus.connect(echo); this.bellBus.connect(verb);

    // pad: 4 voices x 2 detuned oscillators, gliding between chords
    this.padFilter = ctx.createBiquadFilter(); this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = p.pad.cutoff; this.padFilter.Q.value = 0.6;
    const padGain = ctx.createGain(); padGain.gain.value = p.pad.gain;
    this.padFilter.connect(padGain); padGain.connect(this.out); padGain.connect(verb);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = p.pad.cutoff * 0.35;
    lfo.connect(lfoAmt); lfoAmt.connect(this.padFilter.frequency); lfo.start();
    for (let v = 0; v < 4; v++) {
      const a = ctx.createOscillator(), b = ctx.createOscillator();
      a.type = b.type = p.pad.wave;
      a.detune.value = -p.pad.detune; b.detune.value = p.pad.detune;
      const g = ctx.createGain(); g.gain.value = v === 0 ? 0.9 : 0.6;
      // each voice breathes on its own slow cycle
      const vl = ctx.createOscillator(); vl.frequency.value = 0.03 + v * 0.017;
      const vla = ctx.createGain(); vla.gain.value = 0.25;
      vl.connect(vla); vla.connect(g.gain); vl.start();
      a.connect(g); b.connect(g); g.connect(this.padFilter);
      a.start(); b.start();
      this.voices.push({ a, b });
    }
    this.setChord(0, true);

    this.noise = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = this.noise.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    for (const [tex, level] of Object.entries(p.textures) as [Texture, number][]) this.startTexture(tex, level);

    this.nextChord = t + p.chordSeconds;
    this.nextBell = t + 2 + Math.random() * 4;
    this.timer = window.setInterval(() => this.schedule(), 200);
  }

  /** 0 = bright day .. 1 = deep night: darker, wetter at night. */
  setNight(n: number) {
    if (Math.abs(n - this.night) < 0.02) return;
    this.night = n;
    const t = this.ctx.currentTime;
    this.padFilter.frequency.setTargetAtTime(this.p.pad.cutoff * (1.15 - 0.45 * n), t, 3);
    this.wet.gain.setTargetAtTime(this.p.reverb * (0.85 + 0.35 * n), t, 3);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.6);
    setTimeout(() => this.out.disconnect(), 4000);
  }

  // ------------------------------------------------------------------ internals
  private schedule() {
    const t = this.ctx.currentTime, p = this.p;
    if (t >= this.nextChord) {
      this.chordIdx = (this.chordIdx + 1) % p.chords.length;
      this.setChord(this.chordIdx, false);
      this.nextChord = t + p.chordSeconds * (0.85 + Math.random() * 0.3);
    }
    if (p.bells.perMin > 0 && t >= this.nextBell) {
      this.bell(t + 0.05);
      // occasionally a little two- or three-note figure
      if (Math.random() < 0.3) this.bell(t + 0.05 + p.echo.time * (Math.random() < 0.5 ? 0.5 : 1));
      if (Math.random() < 0.12) this.bell(t + 0.05 + p.echo.time * 1.5);
      const mean = 60 / p.bells.perMin;
      this.nextBell = t + mean * (0.4 + Math.random() * 1.2);
    }
    for (const tex of Object.keys(p.textures) as Texture[]) {
      const at = this.nextEvent[tex];
      if (at !== undefined && t >= at) this.textureEvent(tex, t);
    }
  }

  private noteAt(i: number, octave = 0) {
    const s = this.p.scale, n = s.length;
    const o = Math.floor(i / n), k = ((i % n) + n) % n;
    return this.p.root + s[k] + 12 * (o + octave);
  }

  private setChord(idx: number, now: boolean) {
    const ch = this.p.chords[idx], t = this.ctx.currentTime;
    this.voices.forEach((v, i) => {
      // bass voice an octave down, the rest spread upward
      const m = this.noteAt(ch[i % ch.length], i === 0 ? -1 : i === 3 ? 1 : 0);
      const f = mtof(m);
      if (now) { v.a.frequency.value = f; v.b.frequency.value = f; }
      else { v.a.frequency.setTargetAtTime(f, t, 1.6); v.b.frequency.setTargetAtTime(f, t, 1.8); }
    });
  }

  private bell(at: number) {
    const ctx = this.ctx, b = this.p.bells;
    const ch = this.p.chords[this.chordIdx];
    // mostly chord tones, sometimes a passing note
    const deg = Math.random() < 0.7 ? ch[Math.floor(Math.random() * ch.length)] : Math.floor(Math.random() * this.p.scale.length);
    const f = mtof(this.noteAt(deg + (Math.random() < 0.3 ? this.p.scale.length : 0), b.octave));
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = ctx.createGain();
    const vol = b.gain * (0.5 + Math.random() * 0.5) * (1 - this.night * 0.2);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, at + b.decay);
    if (b.fm > 0) {
      const m = ctx.createOscillator(); m.frequency.value = f * (Math.random() < 0.5 ? 2.0 : 3.5);
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * b.fm, at);
      mg.gain.exponentialRampToValueAtTime(1, at + b.decay * 0.5);
      m.connect(mg); mg.connect(o.frequency);
      m.start(at); m.stop(at + b.decay + 0.1);
    }
    const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.4 - 0.7;
    o.connect(g); g.connect(pan); pan.connect(this.bellBus);
    o.start(at); o.stop(at + b.decay + 0.1);
  }

  private noiseSource() {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    s.loopStart = Math.random() * 2; s.start(0, Math.random() * 3);
    return s;
  }

  private startTexture(tex: Texture, level: number) {
    const ctx = this.ctx, t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(this.out);
    this.textureGains[tex] = g;
    const filt = (type: BiquadFilterType, f: number, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    switch (tex) {
      case 'waves': {
        const s = this.noiseSource(), lp = filt('lowpass', 700);
        s.connect(lp); lp.connect(g);
        this.nextEvent.waves = t + 1;
        break;
      }
      case 'wind': {
        const s = this.noiseSource(), bp = filt('bandpass', 500, 1.2);
        const l = ctx.createOscillator(); l.frequency.value = 0.07;
        const la = ctx.createGain(); la.gain.value = 260; l.connect(la); la.connect(bp.frequency); l.start();
        s.connect(bp); bp.connect(g);
        g.gain.setTargetAtTime(level, t, 4);
        break;
      }
      case 'rain': {
        const s = this.noiseSource(), hp = filt('highpass', 1400), lp = filt('lowpass', 7500);
        s.connect(hp); hp.connect(lp); lp.connect(g);
        g.gain.setTargetAtTime(level, t, 3);
        this.nextEvent.rain = t + 0.5; // droplets
        break;
      }
      case 'city': {
        // low traffic rumble + mains hum
        const s = this.noiseSource(), lp = filt('lowpass', 220);
        s.connect(lp); lp.connect(g);
        const hum = ctx.createOscillator(); hum.frequency.value = 50;
        const hg = ctx.createGain(); hg.gain.value = 0.15; hum.connect(hg); hg.connect(g); hum.start();
        g.gain.setTargetAtTime(level, t, 4);
        this.nextEvent.city = t + 6; // passing cars
        break;
      }
      case 'neon': {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
        const hp = filt('highpass', 2500);
        o.connect(hp); hp.connect(g); o.start();
        g.gain.setTargetAtTime(level, t, 4);
        this.nextEvent.neon = t + 5; // flickers
        break;
      }
      case 'foghorn': this.nextEvent.foghorn = t + 8 + Math.random() * 10; break;
      case 'chime': this.nextEvent.chime = t + 15 + Math.random() * 15; break;
      case 'bubbles': this.nextEvent.bubbles = t + 1; break;
      case 'pulse': {
        g.gain.value = 1;
        this.nextEvent.pulse = t + 1;
        break;
      }
    }
  }

  private textureEvent(tex: Texture, t: number) {
    const ctx = this.ctx, level = this.p.textures[tex] ?? 0;
    const g = this.textureGains[tex]!;
    switch (tex) {
      case 'waves': {
        // a swell rolls in and draws back
        const peak = level * (0.6 + Math.random() * 0.6), len = 5 + Math.random() * 5;
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(peak, t, len * 0.25);
        g.gain.setTargetAtTime(level * 0.15, t + len * 0.45, len * 0.3);
        this.nextEvent.waves = t + len;
        break;
      }
      case 'rain': {
        for (let i = 0; i < 3; i++) {
          if (Math.random() < 0.5) continue;
          const at = t + Math.random() * 0.2;
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(1800 + Math.random() * 2600, at);
          o.frequency.exponentialRampToValueAtTime(900, at + 0.05);
          const dg = ctx.createGain(); dg.gain.setValueAtTime(level * 0.25, at); dg.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
          const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1;
          o.connect(dg); dg.connect(pan); pan.connect(this.out); o.start(at); o.stop(at + 0.08);
        }
        this.nextEvent.rain = t + 0.2;
        break;
      }
      case 'city': {
        // a distant car swooshes past
        const s = this.noiseSource(), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2;
        const dur = 3 + Math.random() * 3;
        bp.frequency.setValueAtTime(300, t); bp.frequency.linearRampToValueAtTime(900, t + dur * 0.5); bp.frequency.linearRampToValueAtTime(250, t + dur);
        const cg = ctx.createGain(); cg.gain.setValueAtTime(0, t); cg.gain.linearRampToValueAtTime(level * 0.8, t + dur * 0.5); cg.gain.linearRampToValueAtTime(0, t + dur);
        const pan = ctx.createStereoPanner(); pan.pan.setValueAtTime(-0.8, t); pan.pan.linearRampToValueAtTime(0.8, t + dur);
        s.connect(bp); bp.connect(cg); cg.connect(pan); pan.connect(this.out);
        s.stop(t + dur + 0.1);
        this.nextEvent.city = t + 5 + Math.random() * 9;
        break;
      }
      case 'neon': {
        // a sign flickers
        for (let i = 0; i < 4; i++) g.gain.setTargetAtTime(i % 2 ? level : level * 2.5, t + i * 0.06, 0.012);
        g.gain.setTargetAtTime(level, t + 0.26, 0.02);
        this.nextEvent.neon = t + 6 + Math.random() * 12;
        break;
      }
      case 'foghorn': {
        // two low detuned horns, long and soft
        const f = mtof(this.p.root - 12 + (Math.random() < 0.5 ? 0 : 7));
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0, t); hg.gain.linearRampToValueAtTime(level, t + 1.2);
        hg.gain.setValueAtTime(level, t + 3.4); hg.gain.linearRampToValueAtTime(0, t + 5.5);
        for (const d of [0, 6]) {
          const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
          o.connect(lp); o.start(t); o.stop(t + 5.6);
        }
        lp.connect(hg); hg.connect(this.out); hg.connect(this.wet);
        this.nextEvent.foghorn = t + 35 + Math.random() * 30;
        break;
      }
      case 'chime': {
        // a far-off tower bell: four slow descending strikes
        const notes = [4, 2, 1, 0].map((d) => mtof(this.noteAt(d, 0)));
        notes.forEach((f, i) => {
          const at = t + i * 1.4;
          for (const [mult, amp] of [[1, 1], [2.76, 0.4], [5.4, 0.15]] as const) {
            const o = ctx.createOscillator(); o.frequency.value = f * mult;
            const cg = ctx.createGain(); cg.gain.setValueAtTime(level * amp, at); cg.gain.exponentialRampToValueAtTime(0.0001, at + 4.5);
            o.connect(cg); cg.connect(this.bellBus); o.start(at); o.stop(at + 4.6);
          }
        });
        this.nextEvent.chime = t + 50 + Math.random() * 40;
        break;
      }
      case 'bubbles': {
        const o = ctx.createOscillator(); o.type = 'sine';
        const f0 = 300 + Math.random() * 600;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.08);
        const bg = ctx.createGain(); bg.gain.setValueAtTime(level, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        o.connect(bg); bg.connect(this.bellBus); o.start(t); o.stop(t + 0.12);
        this.nextEvent.bubbles = t + 0.3 + Math.random() * 2.5;
        break;
      }
      case 'pulse': {
        // heartbeat: lub-dub, faster and louder as intensity rises
        const k = this.intensity;
        for (const [dt, a] of [[0, 1], [0.22, 0.6]] as const) {
          const at = t + dt;
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(62, at); o.frequency.exponentialRampToValueAtTime(38, at + 0.25);
          const pg = ctx.createGain(); pg.gain.setValueAtTime(level * a * (0.6 + 0.6 * k), at); pg.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
          o.connect(pg); pg.connect(this.out); o.start(at); o.stop(at + 0.32);
        }
        this.nextEvent.pulse = t + 1.6 - 0.85 * k;
        break;
      }
    }
  }

  /** Stereo reverb tail: decaying noise. */
  private impulse(seconds: number) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }
}
