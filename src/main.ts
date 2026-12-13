import './ui/style.css';
import { Assets } from './render/assets';
import { Game, readParams } from './game/game';
import { TouchControls, isTouchDevice } from './game/touch';
import { CAMERA_ORDER, CAMERA_PRESETS, CameraPreset } from './render/camera';

async function boot() {
  const params = readParams();
  const assets = await Assets.load();
  const container = document.getElementById('game')!;
  const game = new Game(container, assets, params);
  (window as unknown as { ripline: Game }).ripline = game; // handy for debugging in the console
  game.start();

  const nameInput = document.getElementById('name') as HTMLInputElement;
  const btn = document.getElementById('drop-in') as HTMLButtonElement;
  const status = document.getElementById('race-status')!;
  nameInput.value = game.profileName;
  document.getElementById('loading')!.remove();


  const start = document.getElementById('start')!;
  const menu = document.getElementById('menu')!;
  const updateStatus = () => {
    const mins = Math.ceil(game.world.raceRemaining / 60);
    status.textContent = `Race in progress — ${game.world.bikes.length} riders on track — ${mins} min left`;
  };
  // ---- mode (bike / fly) ----
  const fly = params.mode === 'fly';
  document.body.classList.toggle('fly', fly);
  document.getElementById(fly ? 'mode-fly' : 'mode-drive')!.classList.add('active');
  // keep other URL options when switching modes
  const q = new URLSearchParams(location.search);
  q.delete('mode');
  const rest = q.toString();
  (document.getElementById('mode-drive') as HTMLAnchorElement).href = '?' + rest;
  (document.getElementById('mode-fly') as HTMLAnchorElement).href = '?mode=fly' + (rest ? '&' + rest : '');

  // flight pitch direction (saved)
  const pitchBtn = document.getElementById('menu-pitch')!;
  const PITCH_KEY = 'riplineracer.invertPitch';
  const setPitch = (inv: boolean) => {
    game.input.invertPitch = inv;
    pitchBtn.textContent = inv ? 'PITCH: W / TILT BACK = DIVE' : 'PITCH: W / TILT BACK = CLIMB';
    try { localStorage.setItem(PITCH_KEY, inv ? '1' : '0'); } catch { /* ignore */ }
  };
  let savedPitch = '0';
  try { savedPitch = localStorage.getItem(PITCH_KEY) ?? '0'; } catch { /* ignore */ }
  setPitch(savedPitch === '1');
  pitchBtn.addEventListener('click', () => setPitch(!game.input.invertPitch));

  // ---- phone controls ----
  const touch = isTouchDevice() ? new TouchControls() : null;
  if (touch) {
    document.body.classList.add('touch');
    game.input.touch = touch;
    game.input.touchActive = true;
    document.getElementById('touch-settings')!.classList.remove('hidden');
  }

  const go = () => {
    // iOS only shows the motion prompt for a direct tap, so ask before anything async
    if (touch) touch.requestPermission();
    start.classList.add('hidden');
    game.join(nameInput.value.trim());
    touch?.show(true);
  };
  const openMenu = () => { menu.classList.remove('hidden'); game.paused = true; syncMenu(); };
  const resume = () => { menu.classList.add('hidden'); game.paused = false; };
  const leave = () => {
    resume();
    game.leave();
    touch?.show(false);
    updateStatus();
    start.classList.remove('hidden');
  };
  if (touch) touch.onPause = () => { if (game.playerId !== null) openMenu(); };

  // camera preset (saved)
  const camBtn = document.getElementById('menu-camera')!;
  const CAM_KEY = 'riplineracer.camera';
  const setCamera = (p: CameraPreset) => {
    game.renderer.rig.preset = p;
    game.renderer.rig.snap();
    camBtn.textContent = `CAMERA: ${CAMERA_PRESETS[p].label}`;
    try { localStorage.setItem(CAM_KEY, p); } catch { /* ignore */ }
  };
  const nextCamera = () => setCamera(CAMERA_ORDER[(CAMERA_ORDER.indexOf(game.renderer.rig.preset) + 1) % CAMERA_ORDER.length]);
  let savedCam: string | null = null;
  try { savedCam = localStorage.getItem(CAM_KEY); } catch { /* ignore */ }
  setCamera(savedCam && savedCam in CAMERA_PRESETS ? (savedCam as CameraPreset) : 'chase');
  camBtn.addEventListener('click', () => {
    nextCamera();
    // show the new view behind the menu right away
    game.paused = false; game.advance(1 / 60, true); game.paused = true;
  });
  game.input.onCamera = nextCamera;

  // menu: steering settings (phones)
  const steerBtn = document.getElementById('menu-steer')!;
  const invertBtn = document.getElementById('menu-invert')!;
  const sens = document.getElementById('menu-sens') as HTMLInputElement;
  const syncMenu = () => {
    if (!touch) return;
    const denied = touch.tiltPermission === 'denied';
    steerBtn.textContent = denied ? 'STEERING: BUTTONS (motion access denied)' : `STEERING: ${touch.settings.mode === 'tilt' ? 'TILT' : 'BUTTONS'}`;
    invertBtn.textContent = `INVERT TILT: ${touch.settings.invert ? 'ON' : 'OFF'}`;
    sens.value = String(touch.settings.sensitivity);
  };
  steerBtn.addEventListener('click', () => {
    if (!touch) return;
    if (touch.tiltPermission === 'denied') { touch.requestPermission().then(syncMenu); return; }
    touch.settings.mode = touch.settings.mode === 'tilt' ? 'buttons' : 'tilt';
    touch.save(); touch.applyMode(); syncMenu();
  });
  document.getElementById('menu-calibrate')!.addEventListener('click', () => { touch?.calibrate(); resume(); });
  invertBtn.addEventListener('click', () => { if (!touch) return; touch.settings.invert = !touch.settings.invert; touch.save(); syncMenu(); });
  sens.addEventListener('input', () => { if (!touch) return; touch.settings.sensitivity = Number(sens.value); touch.save(); });

  // tap/click an upgrade card to pick it; tap the leaderboard to switch boards
  document.getElementById('offer-cards')!.addEventListener('pointerdown', (e) => {
    const card = (e.target as HTMLElement).closest('[data-pick]') as HTMLElement | null;
    if (card) game.input.queuePick(Number(card.dataset.pick));
  });
  document.getElementById('hud-tr')!.addEventListener('pointerdown', () => game.hud.cycleBoard());

  // ripline buttons show cooldown / locked state
  if (touch) {
    const ripL = touch.root.querySelector('[data-btn="ripL"]')!, ripR = touch.root.querySelector('[data-btn="ripR"]')!;
    const tick = () => {
      const me = game.playerId !== null ? game.world.bike(game.playerId) : undefined;
      if (me) {
        const r = me.rip, active = r.phase === 'attached' || r.phase === 'flying';
        ripL.classList.toggle('cooling', r.phase === 'cooldown');
        ripR.classList.toggle('cooling', r.phase === 'cooldown');
        ripL.classList.toggle('locked', active && r.side < 0);
        ripR.classList.toggle('locked', active && r.side > 0);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  game.input.onEscape = () => {
    if (game.playerId === null) return;
    if (menu.classList.contains('hidden')) openMenu(); else resume();
  };
  document.getElementById('menu-resume')!.addEventListener('click', resume);
  document.getElementById('menu-leave')!.addEventListener('click', leave);
  updateStatus();
  btn.addEventListener('click', go);
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  if (params.autopilot) go();
}

boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;bottom:0;left:0;color:#f55;background:#000;padding:8px">${String(e)}</pre>`);
});
