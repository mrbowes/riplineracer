// Phone controls: tilt-to-steer (hold the phone sideways like a steering wheel)
// plus on-screen buttons.
//
// Tilt uses the gravity vector from `devicemotion`, measured in the plane of the
// screen. Rotating the phone like a wheel rotates gravity in that plane; we take
// the angle relative to a calibrated "level" pose. Because it's relative, it works
// in either landscape direction and on both iOS and Android (whose sign
// conventions differ by 180 degrees, which calibration cancels out).

import { wrapAngle } from '../shared/math';

export const isTouchDevice = () =>
  typeof window !== 'undefined' &&
  (('ontouchstart' in window) || navigator.maxTouchPoints > 0) &&
  window.matchMedia?.('(pointer: coarse)').matches;

export type SteerMode = 'tilt' | 'buttons';

export interface TouchSettings {
  mode: SteerMode;
  sensitivity: number;   // 0.5 .. 2
  invert: boolean;
  autoGas: boolean;
}

const KEY = 'riplineracer.touch.v1';
const MAX_ANGLE = (28 * Math.PI) / 180;  // full lock at 28 degrees of wheel rotation
const DEADZONE = (2.5 * Math.PI) / 180;

type Btn = 'left' | 'right' | 'up' | 'down' | 'brake' | 'jump' | 'ripL' | 'ripR' | 'drift' | 'boost';

export class TouchControls {
  settings: TouchSettings;
  tiltAvailable = false;
  tiltPermission: 'unknown' | 'granted' | 'denied' = 'unknown';
  private angle: number | null = null;      // current gravity angle in screen plane
  private neutral: number | null = null;
  private tipAngle: number | null = null;    // how upright the screen is (flight pitch)
  private tipNeutral: number | null = null;
  private smoothedPitch = 0;
  private smoothed = 0;
  private held = new Map<Btn, Set<number>>();
  readonly root: HTMLElement;
  onPause: (() => void) | null = null;

  constructor() {
    this.settings = { mode: 'tilt', sensitivity: 1, invert: false, autoGas: true, ...this.load() };
    this.root = document.getElementById('touch')!;
    this.bindButtons();
    window.addEventListener('devicemotion', (e) => this.onMotion(e));
    // after an orientation change the old "level" no longer applies
    window.addEventListener('orientationchange', () => setTimeout(() => this.calibrate(), 400));
  }

  private load(): Partial<TouchSettings> {
    try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ } }

  show(on: boolean) {
    this.root.classList.toggle('hidden', !on);
    this.applyMode();
  }

  applyMode() {
    const useButtons = this.settings.mode === 'buttons' || this.tiltPermission === 'denied';
    this.root.classList.toggle('buttons-mode', useButtons);
  }

  /**
   * Ask for motion-sensor access. MUST be called synchronously inside a tap
   * handler (iOS only shows the prompt for a direct user gesture).
   */
  requestPermission(): Promise<void> {
    const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    if (DM && typeof DM.requestPermission === 'function') {
      return DM.requestPermission()
        .then((r) => { this.tiltPermission = r === 'granted' ? 'granted' : 'denied'; })
        .catch(() => { this.tiltPermission = 'denied'; })
        .finally(() => { this.applyMode(); this.calibrateSoon(); });
    }
    // Android / older iOS: no prompt needed; we'll know once events arrive
    this.tiltPermission = 'granted';
    this.calibrateSoon();
    return Promise.resolve();
  }

  private calibrateSoon() {
    this.neutral = null; // set from the next reading
    this.tipNeutral = null;
  }

  /** Make the current pose "straight ahead". */
  calibrate() { this.neutral = this.angle; this.tipNeutral = this.tipAngle; this.smoothed = 0; this.smoothedPitch = 0; }

  private onMotion(e: DeviceMotionEvent) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null) return;
    const gx = g.x ?? 0, gy = g.y ?? 0;
    // Too flat (screen facing the sky): the in-plane gravity is too small to read
    if (Math.hypot(gx, gy) < 2.5) return;
    this.tiltAvailable = true;
    // Rotating the phone clockwise (top edge to the right) increases this angle.
    this.angle = Math.atan2(gy, gx);
    if (this.neutral === null) this.neutral = this.angle;
    // 0 = screen flat, 90deg = screen upright. Sign-convention independent.
    this.tipAngle = Math.atan2(Math.hypot(gx, gy), Math.abs(e.accelerationIncludingGravity?.z ?? 0));
    if (this.tipNeutral === null) this.tipNeutral = this.tipAngle;
  }

  /** Steering from tilt in [-1, 1], or null if tilt isn't usable. */
  tiltSteer(dt: number): number | null {
    if (this.settings.mode !== 'tilt' || this.tiltPermission === 'denied') return null;
    if (this.angle === null || this.neutral === null) return null;
    let a = wrapAngle(this.angle - this.neutral);
    if (this.settings.invert) a = -a;
    const mag = Math.max(0, Math.abs(a) - DEADZONE);
    let s = Math.sign(a) * Math.min(1, (mag / (MAX_ANGLE - DEADZONE)) * this.settings.sensitivity);
    // gentle curve: precise near center, full lock at the edges
    s = Math.sign(s) * Math.pow(Math.abs(s), 1.3);
    this.smoothed += (s - this.smoothed) * Math.min(1, dt * 18);
    return this.smoothed;
  }

  /** Flight pitch from tipping the phone: top edge toward you = climb. */
  tiltPitch(dt: number): number | null {
    if (this.settings.mode !== 'tilt' || this.tiltPermission === 'denied') return null;
    if (this.tipAngle === null || this.tipNeutral === null) return null;
    // pulling the top edge toward you flattens the screen (smaller angle) = climb, like a yoke
    const a = this.tipNeutral - this.tipAngle;
    const mag = Math.max(0, Math.abs(a) - DEADZONE);
    let s = Math.sign(a) * Math.min(1, (mag / ((22 * Math.PI) / 180)) * this.settings.sensitivity);
    s = Math.sign(s) * Math.pow(Math.abs(s), 1.3);
    this.smoothedPitch += (s - this.smoothedPitch) * Math.min(1, dt * 18);
    return this.smoothedPitch;
  }

  isHeld(b: Btn) { return (this.held.get(b)?.size ?? 0) > 0; }

  private bindButtons() {
    this.root.querySelectorAll<HTMLElement>('[data-btn]').forEach((el) => {
      const b = el.dataset.btn as Btn;
      this.held.set(b, new Set());
      const down = (e: PointerEvent) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        this.held.get(b)!.add(e.pointerId);
        el.classList.add('down');
      };
      const up = (e: PointerEvent) => {
        this.held.get(b)!.delete(e.pointerId);
        if (!this.isHeld(b)) el.classList.remove('down');
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    });
    document.getElementById('touch-pause')?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onPause?.(); });
  }
}
