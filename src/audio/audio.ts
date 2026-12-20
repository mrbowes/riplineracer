// Audio: a synthesized engine + wind loop, and one-shot SFX. Each SFX uses a
// real file if one is listed in the manifest and present, else a synth sound.

import { Assets } from '../render/assets';
import { Soundscape, SoundscapeId } from './soundscape';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineOsc2!: OscillatorNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private buffers = new Map<string, AudioBuffer>();
  private music: HTMLAudioElement | null = null;
  private musicBus!: GainNode;
  private scape: Soundscape | null = null;
  private starting: Promise<void> | null = null;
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
    this.master.connect(ctx.destination);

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

    // load any real sfx files
    for (const id of ['rip_fire', 'rip_attach', 'hit', 'pickup', 'lap', 'wreck', 'jump', 'whip', 'smash', 'crack']) {
      const url = this.assets.audioUrl('audio.sfx.' + id);
      if (!url) continue;
      try {
        const buf = await (await fetch(url)).arrayBuffer();
        this.buffers.set(id, await ctx.decodeAudioData(buf));
      } catch { /* fall back to synth */ }
    }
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

  engine(speed: number, top: number, boosting: boolean, active: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const r = Math.min(1.8, speed / top);
    const f = 45 + r * 110 + (boosting ? 25 : 0);
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(400 + r * 1600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(active ? 0.12 + r * 0.06 : 0, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(500 + r * 2500, t, 0.1);
    this.windGain.gain.setTargetAtTime(active ? Math.max(0, r - 0.3) * 0.25 : 0, t, 0.1);
  }

  play(id: 'rip_fire' | 'rip_attach' | 'hit' | 'pickup' | 'lap' | 'wreck' | 'jump' | 'whip' | 'smash' | 'crack', vol = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const buf = this.buffers.get(id);
    const out = ctx.createGain(); out.gain.value = vol; out.connect(this.master);
    if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(out); s.start(); return; }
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
