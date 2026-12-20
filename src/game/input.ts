// Keyboard + mouse + gamepad -> InputState.
//
// Keyboard:  W/S or Up/Down = throttle/brake, A/D or Left/Right = steer,
//            Space = jump, Q/E = ripline left/right (hold), Shift = boost, Right mouse or F = power turn,
//            Left mouse = aimed ripline (hold), 1/2/3 = pick upgrade, Tab = cycle leaderboard, M = mute, Esc = menu
// Gamepad (standard layout):
//            left stick steer (and climb/dive when flying), right stick aims the ripline,
//            X = aimed ripline, LB/RB = auto ripline left/right, RT throttle, LT brake,
//            A jump, B power turn, Y boost, D-pad left/up/right = pick upgrade 1/2/3,
//            Start = pause menu, Back/View = camera. In menus: A confirm, B back.

import { InputState, emptyInput } from '../sim/types';
import { TouchControls } from './touch';
import { DEFAULT_SETTINGS, Settings } from './settings';

export class Input {
  private keys = new Set<string>();
  private rightMouse = false;
  private leftMouse = false;
  /** Mouse position in normalized device coords (-1..1), for ripline aiming */
  readonly mouse = { x: 0, y: 0.15, seen: false };
  private smoothSteer = 0;
  private pickQueued = 0;
  onTab: (() => void) | null = null;
  onMute: (() => void) | null = null;
  onEscape: (() => void) | null = null;
  onCamera: (() => void) | null = null;
  /** testing: [ / ] nudge the time of day */
  onTimeNudge: ((hours: number) => void) | null = null;
  onAny: (() => void) | null = null;
  touch: TouchControls | null = null;
  onPadConfirm: (() => void) | null = null;
  onPadBack: (() => void) | null = null;
  /** true while the right stick is steering the aim reticle */
  padAiming = false;
  private padPrev: boolean[] = [];
  private padAimHold = 0;
  // toggle-mode latches for the ripline buttons
  private rawPrev = { aim: false, left: false, right: false };
  private latch = { aim: false, left: false, right: false };
  private latchAge = 0;
  touchActive = false;
  /** Flight controls: W/S pitch, auto-thrust, Space air-brake. */
  flyMode = false;
  /** Shared, live settings object (sensitivity, inversion, ...). */
  settings: Settings = { ...DEFAULT_SETTINGS };

  /** Pick an upgrade card (from a tap/click on the card). */
  queuePick(n: number) { this.pickQueued = n; }

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'Tab') this.onTab?.();
        if (e.code === 'KeyM') this.onMute?.();
        if (e.code === 'Escape') this.onEscape?.();
        if (e.code === 'KeyC') this.onCamera?.();
        if (e.code === 'BracketLeft') this.onTimeNudge?.(-1);
        if (e.code === 'BracketRight') this.onTimeNudge?.(1);
        if (e.code === 'Digit1') this.pickQueued = 1;
        if (e.code === 'Digit2') this.pickQueued = 2;
        if (e.code === 'Digit3') this.pickQueued = 3;
      }
      this.keys.add(e.code);
      this.onAny?.();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rightMouse = false; this.leftMouse = false; });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('mousedown', (e) => {
      if (e.button === 2) this.rightMouse = true;
      if (e.button === 0) this.leftMouse = true;
      this.onAny?.();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.rightMouse = false;
      if (e.button === 0) this.leftMouse = false;
    });
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
      this.mouse.seen = true;
      this.padAiming = false;
    });
  }

  private k(...codes: string[]) { return codes.some((c) => this.keys.has(c)); }

  /**
   * Toggle mode: once the line is gone (missed, snapped, wrecked), clear the
   * latch so the next press fires again instead of "releasing" nothing.
   */
  syncRipline(lineActive: boolean) {
    if (lineActive || this.latchAge < 3) return;
    this.latch = { aim: false, left: false, right: false };
  }

  /**
   * Per-frame gamepad work that must run even while paused: menu buttons and
   * moving the aim reticle with the right stick.
   */
  pollPad(dt: number) {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = pads.find((p) => !!p);
    if (!gp) return;
    const pressed = gp.buttons.map((b) => b.pressed);
    const edge = (i: number) => pressed[i] && !this.padPrev[i];
    if (edge(9)) this.onEscape?.();   // Start
    if (edge(8)) this.onCamera?.();   // Back / View
    if (edge(0)) this.onPadConfirm?.();
    if (edge(1)) this.onPadBack?.();
    this.padPrev = pressed;

    // right stick = twin-stick style aim reticle
    const rx = gp.axes[2] ?? 0, ry = gp.axes[3] ?? 0;
    const mag = Math.hypot(rx, ry);
    const k = Math.min(1, dt * 16);
    if (mag > 0.2) {
      this.padAiming = true;
      this.padAimHold = 0.35;
      this.mouse.x += (rx * 0.85 - this.mouse.x) * k;
      this.mouse.y += (-ry * 0.75 + 0.1 - this.mouse.y) * k;
      this.mouse.seen = true;
    } else if (this.padAiming) {
      // let go of the stick: reticle drifts back to just ahead of the bike
      this.padAimHold -= dt;
      if (this.padAimHold <= 0) {
        this.mouse.x += (0 - this.mouse.x) * k;
        this.mouse.y += (0.1 - this.mouse.y) * k;
      }
    }
    if (gp.buttons[2]?.pressed && !this.padAiming) { this.padAiming = true; this.mouse.seen = true; this.mouse.x = 0; this.mouse.y = 0.1; }
  }

  read(dt: number): InputState {
    const inp = emptyInput();
    let steer = (this.k('KeyD', 'ArrowRight') ? 1 : 0) - (this.k('KeyA', 'ArrowLeft') ? 1 : 0);
    // keyboard steering ramps in over ~0.1s so taps are gentle
    this.smoothSteer += (steer - this.smoothSteer) * Math.min(1, dt * this.settings.steerResponse);
    if (steer === 0 && Math.abs(this.smoothSteer) < 0.05) this.smoothSteer = 0;
    inp.steer = this.smoothSteer;
    if (this.flyMode) {
      inp.pitch = (this.k('KeyW', 'ArrowUp') ? 1 : 0) - (this.k('KeyS', 'ArrowDown') ? 1 : 0);
      inp.brake = this.k('Space') ? 1 : 0;
      inp.throttle = inp.brake ? 0 : 1;
    } else {
      inp.throttle = this.k('KeyW', 'ArrowUp') ? 1 : 0;
      inp.brake = this.k('KeyS', 'ArrowDown') ? 1 : 0;
      inp.jump = this.k('Space');
    }
    inp.powerTurn = this.rightMouse || this.k('KeyF');
    inp.boost = this.k('ShiftLeft', 'ShiftRight');
    inp.ripLeft = this.k('KeyQ');
    inp.ripRight = this.k('KeyE');
    // left mouse (or gamepad X) fires the aimed ripline (aim angles are filled in by Game)
    inp.aimFire = this.leftMouse && !this.touchActive;
    inp.pick = this.pickQueued;
    this.pickQueued = 0;

    // phone: tilt (or on-screen arrows) + buttons
    const t = this.touch;
    if (t && this.touchActive) {
      const tilt = t.tiltSteer(dt);
      const btnSteer = (t.isHeld('right') ? 1 : 0) - (t.isHeld('left') ? 1 : 0);
      if (btnSteer !== 0) inp.steer = btnSteer;
      else if (tilt !== null) inp.steer = tilt;
      if (this.flyMode) {
        const btnPitch = (t.isHeld('up') ? 1 : 0) - (t.isHeld('down') ? 1 : 0);
        const tp = t.tiltPitch(dt);
        if (btnPitch !== 0) inp.pitch = btnPitch;
        else if (tp !== null) inp.pitch = tp;
      }
      const brake = t.isHeld('brake');
      if (brake) inp.brake = 1;
      if (this.settings.autoGas && !brake) inp.throttle = 1;
      inp.jump ||= t.isHeld('jump');
      inp.ripLeft ||= t.isHeld('ripL');
      inp.ripRight ||= t.isHeld('ripR');
      inp.powerTurn ||= t.isHeld('drift');
      inp.boost ||= t.isHeld('boost');
    }

    // gamepad (merged with keyboard)
    const pads = navigator.getGamepads?.() ?? [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] ?? 0;
      if (Math.abs(ax) > 0.15) inp.steer = ax;
      const ay = gp.axes[1] ?? 0;
      if (this.flyMode && Math.abs(ay) > 0.15) inp.pitch = -ay;
      const b = (i: number) => gp.buttons[i]?.pressed ?? false;
      const v = (i: number) => gp.buttons[i]?.value ?? 0;
      inp.throttle = Math.max(inp.throttle, v(7));
      inp.brake = Math.max(inp.brake, v(6));
      if (!this.flyMode) inp.jump ||= b(0);
      if (this.flyMode && inp.brake > 0.2) inp.throttle = 0;
      inp.ripLeft ||= b(4);
      inp.ripRight ||= b(5);
      inp.aimFire ||= b(2);
      inp.powerTurn ||= b(1);
      inp.boost ||= b(3);
      if (b(14)) inp.pick = 1; else if (b(12)) inp.pick = 2; else if (b(15)) inp.pick = 3;
      if (b(0) || v(7) > 0.2) this.onAny?.();
      break;
    }
    // ripline buttons: hold (default) or toggle (press to latch, press again to let go)
    if (this.settings.ripMode === 'toggle') {
      const raw = { aim: inp.aimFire, left: inp.ripLeft, right: inp.ripRight };
      for (const k of ['aim', 'left', 'right'] as const) {
        if (raw[k] && !this.rawPrev[k]) { this.latch[k] = !this.latch[k]; this.latchAge = 0; }
      }
      this.rawPrev = raw;
      this.latchAge++;
      inp.aimFire = this.latch.aim; inp.ripLeft = this.latch.left; inp.ripRight = this.latch.right;
    }

    if (this.flyMode && this.settings.invertPitch) inp.pitch = -inp.pitch;
    // X / Y sensitivity (applies to keyboard, gamepad and tilt alike)
    inp.steer = Math.max(-1, Math.min(1, inp.steer * this.settings.steerSens));
    inp.pitch = Math.max(-1, Math.min(1, inp.pitch * this.settings.pitchSens));
    inp.turnAssist = this.settings.turnAssist;
    return inp;
  }
}
