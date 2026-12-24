// Player settings (controls, camera, effects), saved in the browser.
// The settings panel is generated from SETTINGS_SCHEMA, so adding a setting is
// one entry here plus wherever it's read.

import type { CameraPreset } from '../render/camera';

export interface Settings {
  /** X: left/right steering sensitivity (all inputs) */
  steerSens: number;
  /** Y: climb/dive sensitivity (flight) */
  pitchSens: number;
  /** How quickly keyboard steering ramps to full lock (higher = snappier) */
  steerResponse: number;
  /** 0..1: how much the bike follows bends on its own */
  turnAssist: number;
  invertPitch: boolean;
  /** Phone: tilt or on-screen arrow steering */
  tiltMode: 'tilt' | 'buttons';
  invertTilt: boolean;
  autoGas: boolean;
  camera: CameraPreset;
  speedLines: boolean;
  /** rear-view mirror: in first person only, always, or never */
  mirror: 'first' | 'always' | 'off';
  palette: 'coastal' | 'neon';
  /** Ripline buttons: hold to stay latched, or press once to latch / again to let go */
  ripMode: 'hold' | 'toggle';
  /** Ambient music / soundscape volume 0..1 */
  musicVolume: number;
  /** Real-time shadows. auto = on for computers, off for phones */
  shadows: 'auto' | 'on' | 'off';
}

export const DEFAULT_SETTINGS: Settings = {
  steerSens: 0.75,
  pitchSens: 0.75,
  steerResponse: 7,
  turnAssist: 0.6,
  invertPitch: false,
  tiltMode: 'tilt',
  invertTilt: false,
  autoGas: true,
  camera: 'chase',
  speedLines: true,
  mirror: 'first',
  palette: 'coastal',
  ripMode: 'hold',
  shadows: 'auto',
  musicVolume: 0.6,
};

type Show = 'all' | 'fly' | 'touch';
export type SettingDef =
  | { key: keyof Settings; type: 'range'; label: string; min: number; max: number; step: number; show: Show; fmt?: (v: number) => string }
  | { key: keyof Settings; type: 'toggle'; label: string; on: string; off: string; show: Show }
  | { key: keyof Settings; type: 'choice'; label: string; options: { value: string; label: string }[]; show: Show };

const pct = (v: number) => `${Math.round(v * 100)}%`;

export const SETTINGS_SCHEMA: SettingDef[] = [
  { key: 'steerSens', type: 'range', label: 'STEERING SENSITIVITY (X)', min: 0.3, max: 1.5, step: 0.05, show: 'all', fmt: pct },
  { key: 'pitchSens', type: 'range', label: 'CLIMB / DIVE SENSITIVITY (Y)', min: 0.3, max: 1.5, step: 0.05, show: 'fly', fmt: pct },
  { key: 'ripMode', type: 'choice', label: 'RIPLINE BUTTON', options: [{ value: 'hold', label: 'HOLD TO STAY LATCHED' }, { value: 'toggle', label: 'TOGGLE (CLICK / CLICK)' }], show: 'all' },
  { key: 'turnAssist', type: 'range', label: 'TURN ASSIST (bike follows bends by itself)', min: 0, max: 1, step: 0.05, show: 'all', fmt: (v) => (v >= 0.99 ? '100% · full auto' : v <= 0.01 ? '0% · all you' : pct(v)) },
  { key: 'steerResponse', type: 'range', label: 'KEYBOARD STEERING RESPONSE', min: 3, max: 20, step: 1, show: 'all', fmt: (v) => (v <= 5 ? `${v} · smooth` : v >= 14 ? `${v} · instant` : String(v)) },
  { key: 'invertPitch', type: 'toggle', label: 'CLIMB / DIVE', on: 'INVERTED (W / tilt back = dive)', off: 'NORMAL (W / tilt back = climb)', show: 'fly' },
  { key: 'tiltMode', type: 'choice', label: 'PHONE STEERING', options: [{ value: 'tilt', label: 'TILT' }, { value: 'buttons', label: 'BUTTONS' }], show: 'touch' },
  { key: 'invertTilt', type: 'toggle', label: 'TILT STEERING', on: 'INVERTED', off: 'NORMAL', show: 'touch' },
  { key: 'autoGas', type: 'toggle', label: 'AUTO GAS (PHONE)', on: 'ON', off: 'OFF', show: 'touch' },
  { key: 'camera', type: 'choice', label: 'CAMERA', options: [
    { value: 'close', label: 'CLOSE' }, { value: 'chase', label: 'CHASE' }, { value: 'high', label: 'HIGH' },
    { value: 'far', label: 'FAR' }, { value: 'sky', label: 'SKY' }, { value: 'first', label: 'FIRST PERSON' },
  ], show: 'all' },
  { key: 'musicVolume', type: 'range', label: 'MUSIC / SOUNDSCAPE VOLUME', min: 0, max: 1, step: 0.05, show: 'all', fmt: (v) => (v <= 0.01 ? 'OFF' : pct(v)) },
  { key: 'mirror', type: 'choice', label: 'REAR-VIEW MIRROR', options: [{ value: 'first', label: 'FIRST PERSON' }, { value: 'always', label: 'ALWAYS' }, { value: 'off', label: 'OFF' }], show: 'all' },
  { key: 'speedLines', type: 'toggle', label: 'SPEED LINES', on: 'ON', off: 'OFF', show: 'all' },
  { key: 'shadows', type: 'choice', label: 'SHADOWS (reloads the page)', options: [{ value: 'auto', label: 'AUTO' }, { value: 'on', label: 'ON' }, { value: 'off', label: 'OFF (faster)' }], show: 'all' },
  { key: 'palette', type: 'choice', label: 'COLOR PALETTE (reloads the page)', options: [{ value: 'coastal', label: 'COASTAL PASTEL' }, { value: 'neon', label: 'NEON NIGHT' }], show: 'all' },
];

const KEY = 'riplineracer.settings.v1';

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...s, ...JSON.parse(raw) };
    // carry over settings saved by earlier versions
    const cam = localStorage.getItem('riplineracer.camera');
    if (cam) s.camera = cam as CameraPreset;
    if (localStorage.getItem('riplineracer.invertPitch') === '1') s.invertPitch = true;
    const touch = JSON.parse(localStorage.getItem('riplineracer.touch.v1') ?? '{}');
    if (touch.mode) s.tiltMode = touch.mode;
    if (typeof touch.invert === 'boolean') s.invertTilt = touch.invert;
    if (typeof touch.autoGas === 'boolean') s.autoGas = touch.autoGas;
  } catch { /* storage unavailable */ }
  return s;
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
