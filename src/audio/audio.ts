// Audio: a synthesized engine + wind loop, and one-shot SFX. Each SFX uses a
// real file if one is listed in the manifest and present, else a synth sound.

import { Assets } from '../render/assets';
import { Soundscape, SoundscapeId } from './soundscape';

export type SfxId = 'rip_fire' | 'rip_attach' | 'hit' | 'pickup' | 'lap' | 'wreck' | 'jump' | 'whip' | 'smash' | 'crack'
  | 'land' | 'boost' | 'skid' | 'boom';
const SFX_IDS: SfxId[] = ['rip_fire', 'rip_attach', 'hit', 'pickup', 'lap', 'wreck', 'jump', 'whip', 'smash', 'crack', 'land', 'boost', 'skid', 'boom'];
/** per-sound mix level for recorded files (they're all peak-normalised) */
const SFX_GAIN: Record<SfxId, number> = {
  rip_fire: 0.45, rip_attach: 0.5, hit: 0.55, pickup: 0.35, lap: 0.4, wreck: 0.85, jump: 0.35, whip: 0.45,
  smash: 0.7, crack: 0.45, land: 0.5, boost: 0.45, skid: 0.4, boom: 0.6,
};
type LoopId = 'engine_idle' | 'engine_drive' | 'engine_high' | 'loop_boost' | 'loop_wind' | 'loop_scrape' | 'loop_tether';
const LOOP_IDS: LoopId[] = ['engine_idle', 'engine_drive', 'engine_high', 'loop_boost', 'loop_wind', 'loop_scrape', 'loop_tether'];

/** What the player's bike is doing this frame, for the motor and loops. */
export interface EngineState {
  speed: number;
  top: number;
  boosting: boolean;
  active: boolean;
  throttle: number;
  grounded: boolean;
  /** 0..1 grinding along a wall */
  scrape: number;
  /** 0..1 a hot tether on (or from) the player */
  tether: number;
}

/** Simulated gearbox: gear bands as fractions of top speed. */
const GEARS = [0, 0.15, 0.3, 0.46, 0.63, 0.81, 1.0];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  // synth fallback motor
  private engineOsc!: OscillatorNode;
  private engineOsc2!: OscillatorNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  // recorded sounds
  private buffers = new Map<SfxId, AudioBuffer[]>();
  private loops = new Map<LoopId, { src: AudioBufferSourceNode; gain: GainNode }>();
  private engineBus!: GainNode;
  private engineTone!: BiquadFilterNode;
  private rpm = 0;
  private gear = 1;
  private lastEngineT = 0;
  private music: HTMLAudioElement | null = null;
  private musicBus!: GainNode;
  private scape: Soundscape | null = null;
  private starting: Promise<void> | null = null;
  private lastPlayed = new Map<SfxId, number>();
  muted = false;
  /** 0..1, from Settings */
  musicVolume = 0.6;
  /** which level's soundscape to play */
  scapeId: SoundscapeId = 'loop';

  constructor(private assets: Assets) {}

  /** Must be called from a user gesture. Safe to call repeatedly. */
  start(): Promise<void> {
    this.starting ??= this.init();
    return this.starting;
  }

  private async init() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    // a gentle limiter so crashes on top of the motor don't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);

    // ---- synth motor + wind (used when the recorded loops aren't there) ----
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 600;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    this.engineOsc.connect(this.engineFilter); this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource(); wind.buffer = noise; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    wind.start();

    // ---- recorded engine + loops ----
    this.engineTone = ctx.createBiquadFilter(); this.engineTone.type = 'lowpass'; this.engineTone.frequency.value = 6000; this.engineTone.Q.value = 0.5;
    this.engineBus = ctx.createGain(); this.engineBus.gain.value = 0;
    // tame the nasal 1-2 kHz buzz of a pitched-up single and add body down low
    const notch = ctx.createBiquadFilter(); notch.type = 'peaking'; notch.frequency.value = 1350; notch.Q.value = 0.9; notch.gain.value = -7;
    const body = ctx.createBiquadFilter(); body.type = 'lowshelf'; body.frequency.value = 180; body.gain.value = 4;
    this.engineTone.connect(notch); notch.connect(body); body.connect(this.engineBus); this.engineBus.connect(this.master);
    const decode = async (url: string) => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    await Promise.all(LOOP_IDS.map(async (id) => {
      const url = this.assets.audioUrl('audio.loop.' + id);
      if (!url) return;
      try {
        const buf = await decode(url);
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const gain = ctx.createGain(); gain.gain.value = 0;
        src.connect(gain);
        gain.connect(id.startsWith('engine') ? this.engineTone : this.master);
        src.start(0, Math.random() * buf.duration);
        this.loops.set(id, { src, gain });
      } catch { /* synth fallback */ }
    }));

    // one-shots, with up to 4 variants each (wreck, wreck_2, ...)
    await Promise.all(SFX_IDS.flatMap((id) => ['', '_2', '_3', '_4'].map(async (suf) => {
      const url = this.assets.audioUrl('audio.sfx.' + id + suf);
      if (!url) return;
      try {
        const buf = await decode(url);
        const list = this.buffers.get(id) ?? [];
        list.push(buf); this.buffers.set(id, list);
      } catch { /* synth fallback */ }
    })));

    // music: a real track for this level (or the generic race track) if one is
    // in the manifest, otherwise the generated soundscape
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.musicBus.connect(this.master);
    const musicUrl = this.assets.audioUrl('audio.music.' + this.scapeId) ?? this.assets.audioUrl('audio.music.race');
    if (musicUrl) {
      this.music = new Audio(musicUrl);
      this.music.loop = true; this.music.volume = 0.7 * this.musicVolume;
      this.music.play().catch(() => {});
    } else {
      this.scape = new Soundscape(ctx, this.musicBus, this.scapeId);
    }
  }

  setMusicVolume(v: number) {
    this.musicVolume = v;
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2);
    if (this.music) this.music.volume = 0.7 * v;
  }

  /** Mood inputs for the soundscape: night 0..1, intensity 0..1 (derby zone). */
  mood(night: number, intensity = 0) {
    if (!this.scape) return;
    this.scape.setNight(night);
    this.scape.intensity = intensity;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    if (this.music) this.music.muted = this.muted;
  }

  /** Drive the motor and the continuous loops from the player's bike. Call every frame. */
  engine(st: EngineState) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0.001, t - this.lastEngineT)); this.lastEngineT = t;
    const frac = st.speed / Math.max(1, st.top);
    const sm = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

    // --- gearbox -> rpm (0 = idle .. 1 = redline) ---
    const top = GEARS.length - 1;
    while (this.gear < top && frac > GEARS[this.gear] + 0.01) this.gear++;
    while (this.gear > 1 && frac < GEARS[this.gear - 1] - 0.03) this.gear--;
    const band0 = GEARS[this.gear - 1], band1 = GEARS[this.gear];
    let target = this.gear === top && frac > band1
      ? 0.92 + (frac - band1) * 0.5                          // top gear, pushed past by boost/pads
      : 0.3 + 0.62 * Math.min(1, Math.max(0, (frac - band0) / Math.max(0.01, band1 - band0)));
    if (frac < 0.03) target = 0.08 + st.throttle * 0.25;     // sat still: idle / blips
    if (!st.grounded) target = Math.min(1.1, target + st.throttle * 0.18); // wheel spins up in the air
    if (!st.active) target = 0;
    const k = target < this.rpm - 0.15 ? 18 : 7;             // upshifts drop fast
    this.rpm += (target - this.rpm) * Math.min(1, dt * k);
    const rpm = this.rpm;

    const L = this.loops;
    const idle = L.get('engine_idle'), drive = L.get('engine_drive'), high = L.get('engine_high');
    if (drive) {
      // recorded motor: idle tick-over -> riding growl -> turbine whine up top
      const on = st.active ? 1 : 0;
      const thr = 0.55 + 0.45 * st.throttle;
      idle?.gain.gain.setTargetAtTime(on * (1 - sm(0.12, 0.35, rpm)) * 0.9, t, 0.08);
      idle?.src.playbackRate.setTargetAtTime(0.85 + rpm * 1.6, t, 0.05);
      drive.gain.gain.setTargetAtTime(on * sm(0.05, 0.28, rpm) * thr * 0.85, t, 0.06);
      drive.src.playbackRate.setTargetAtTime(0.75 + rpm * 1.05, t, 0.04);
      high?.gain.gain.setTargetAtTime(on * (sm(0.45, 1, rpm) * 0.35 + sm(0.3, 1, frac) * 0.25) * thr, t, 0.08);
      high?.src.playbackRate.setTargetAtTime(0.7 + rpm * 0.7 + (st.boosting ? 0.15 : 0), t, 0.06);
      this.engineTone.frequency.setTargetAtTime(1100 + st.throttle * 2600 + rpm * 1300, t, 0.08);
      this.engineBus.gain.setTargetAtTime(st.active ? 0.55 : 0, t, 0.15);
      this.engineGain.gain.setTargetAtTime(0, t, 0.1);
    } else {
      // synth fallback
      const f = 45 + rpm * 120 + (st.boosting ? 25 : 0);
      this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      this.engineFilter.frequency.setTargetAtTime(400 + rpm * 1600, t, 0.08);
      this.engineGain.gain.setTargetAtTime(st.active ? 0.12 + rpm * 0.06 : 0, t, 0.1);
    }

    const boost = L.get('loop_boost');
    boost?.gain.gain.setTargetAtTime(st.active && st.boosting ? 0.35 : 0, t, st.boosting ? 0.05 : 0.25);
    boost?.src.playbackRate.setTargetAtTime(0.9 + frac * 0.3, t, 0.1);
    const wind = L.get('loop_wind');
    const windAmt = st.active ? Math.max(0, frac - 0.25) * 0.5 + (st.grounded ? 0 : 0.1) : 0;
    if (wind) {
      wind.gain.gain.setTargetAtTime(windAmt, t, 0.15);
      wind.src.playbackRate.setTargetAtTime(0.8 + frac * 0.5, t, 0.2);
      this.windGain.gain.setTargetAtTime(0, t, 0.1);
    } else {
      this.windFilter.frequency.setTargetAtTime(500 + frac * 2500, t, 0.1);
      this.windGain.gain.setTargetAtTime(windAmt * 0.5, t, 0.1);
    }
    const scrape = L.get('loop_scrape');
    scrape?.gain.gain.setTargetAtTime(st.active ? st.scrape * 0.5 : 0, t, 0.04);
    scrape?.src.playbackRate.setTargetAtTime(0.8 + frac * 0.6, t, 0.1);
    const teth = L.get('loop_tether');
    teth?.gain.gain.setTargetAtTime(st.tether * 0.22, t, 0.08);
    teth?.src.playbackRate.setTargetAtTime(0.9 + st.tether * 0.5, t, 0.1);
  }

  play(id: SfxId, vol = 1, pitch = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    // don't stack the same sound many times in one instant
    const now = ctx.currentTime;
    if (now - (this.lastPlayed.get(id) ?? -1) < 0.05) return;
    this.lastPlayed.set(id, now);
    const bufs = this.buffers.get(id);
    const out = ctx.createGain(); out.connect(this.master);
    if (bufs?.length) {
      // a random take, slightly re-pitched, so repeats don't sound canned
      const s = ctx.createBufferSource(); s.buffer = bufs[Math.floor(Math.random() * bufs.length)];
      s.playbackRate.value = pitch * (0.93 + Math.random() * 0.14);
      out.gain.value = vol * SFX_GAIN[id];
      s.connect(out); s.start();
      return;
    }
    out.gain.value = vol;
    if (id === 'land' || id === 'boost' || id === 'skid' || id === 'boom') return; // no synth version
    const t = ctx.currentTime;
    const tone = (type: OscillatorType, f0: number, f1: number, dur: number, g = 0.3, delay = 0) => {
      const o = ctx.createOscillator(); o.type = type;
      const gn = ctx.createGain();
      o.frequency.setValueAtTime(f0, t + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + delay + dur);
      gn.gain.setValueAtTime(g, t + delay);
      gn.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      o.connect(gn); gn.connect(out); o.start(t + delay); o.stop(t + delay + dur + 0.05);
    };
    const noise = (dur: number, g = 0.4, freq = 1200) => {
      const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const s = ctx.createBufferSource(); s.buffer = b;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
      const gn = ctx.createGain(); gn.gain.value = g;
      s.connect(f); f.connect(gn); gn.connect(out); s.start();
    };
    switch (id) {
      case 'rip_fire': tone('square', 1800, 300, 0.12, 0.15); break;
      case 'rip_attach': tone('square', 220, 110, 0.1, 0.25); noise(0.08, 0.3, 3000); break;
      case 'hit': noise(0.25, 0.6, 900); tone('sawtooth', 160, 50, 0.2, 0.25); break;
      case 'pickup': tone('square', 660, 1320, 0.12, 0.15); tone('square', 990, 1980, 0.12, 0.12, 0.08); break;
      case 'lap': [523, 659, 784, 1046].forEach((f, i) => tone('square', f, f, 0.12, 0.12, i * 0.08)); break;
      case 'wreck': noise(0.9, 0.8, 600); tone('sawtooth', 120, 30, 0.8, 0.3); break;
      case 'jump': tone('triangle', 200, 500, 0.15, 0.2); break;
      case 'whip': tone('sawtooth', 300, 1600, 0.25, 0.18); noise(0.2, 0.2, 5000); break;
      case 'smash': noise(0.6, 0.7, 450); noise(0.35, 0.4, 2400); tone('square', 90, 40, 0.4, 0.2); break;
      case 'crack': noise(0.12, 0.35, 1800); break;
    }
  }
}
