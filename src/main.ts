import { LEVELS } from './content/levels';
import { Track } from './sim/track';
import './ui/style.css';
import { Assets } from './render/assets';
import { Game, readParams } from './game/game';
import { TouchControls, isTouchDevice } from './game/touch';
import { CAMERA_ORDER } from './render/camera';
import { Settings, loadSettings, saveSettings } from './game/settings';
import { SettingsPanel } from './ui/settingsPanel';
import { setPalette } from './render/palette';
import { fmtHour } from './render/timeOfDay';

async function boot() {
  const params = readParams();
  // palette must be chosen before any art is generated
  const settings = loadSettings();
  setPalette(new URLSearchParams(location.search).get('palette') ?? settings.palette);
  if (settings.shadows !== 'auto' && !new URLSearchParams(location.search).has('shadows')) params.shadows = settings.shadows === 'on';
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
    status.textContent = game.derby ? `Destruction derby — ${game.world.bikes.length} riders, one life each, the zone closes in. Drop in to join the next round.` : `${fly ? 'Abyss Run' : game.level.place + ' · ' + game.level.name}: race in progress — ${game.world.bikes.length} riders — ${mins} min left — local time ${fmtHour(game.hour)}`;
  };
  document.getElementById('version')!.textContent = __APP_VERSION__;
  // ---- level picker (and the hidden flight mode) ----
  const fly = params.mode === 'fly';
  document.body.classList.toggle('fly', fly);
  const q = new URLSearchParams(location.search);
  q.delete('mode'); q.delete('level');
  const rest = q.toString();
  const levelsEl = document.getElementById('levels')!;
  const flyLink = document.getElementById('mode-fly') as HTMLAnchorElement;
  for (const lv of LEVELS) {
    const a = document.createElement('a');
    a.className = 'mode level' + (params.mode === 'drive' && lv.id === params.level ? ' active' : '');
    a.href = '?level=' + lv.id + (rest ? '&' + rest : '');
    const name = lv.id === 'loop' && settings.palette === 'coastal' ? 'Coast Loop' : lv.name;
    const km = (new Track(lv.track).length / 1000).toFixed(1);
    a.innerHTML = `<span class="lv-place">${lv.place}</span><b>${name}</b><small>${km} km${lv.weather === 'rain' ? ' · rain' : ''}${'' }</small><span class="lv-tier">${'●'.repeat(lv.tier)}${'○'.repeat(4 - lv.tier)}</span>`;
    levelsEl.insertBefore(a, flyLink);
  }
  {
    const a = document.createElement('a');
    a.className = 'mode level derby-card' + (params.mode === 'derby' ? ' active' : '');
    a.href = '?mode=derby' + (rest ? '&' + rest : '');
    a.innerHTML = `<span class="lv-place">Arena</span><b>DERBY</b><small>last rider standing</small><span class="lv-tier">💥</span>`;
    levelsEl.insertBefore(a, flyLink);
  }
  if (fly) flyLink.classList.add('active');
  flyLink.href = '?mode=fly' + (rest ? '&' + rest : '');

  // ---- settings (saved) ----
  const bootPalette = settings.palette, bootShadows = settings.shadows;
  const applySettings = (st: Settings) => {
    if (st.palette !== bootPalette || st.shadows !== bootShadows) { saveSettings(st); location.reload(); return; }
    game.input.settings = st;
    if (game.renderer.rig.preset !== st.camera) { game.renderer.rig.preset = st.camera; game.renderer.rig.snap(); }
    game.renderer.rig.speedLines = st.speedLines;
    game.renderer.mirrorMode = st.mirror;
    game.audio.setMusicVolume(st.musicVolume);
    touch?.applyMode();
  };
  // start the soundscape on the first click / key / tap (browsers need a gesture)
  const wake = () => { game.audio.start().catch(() => {}); };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { once: true, passive: true });

  // ---- phone controls ----
  const touch = isTouchDevice() ? new TouchControls(settings) : null;
  if (touch) {
    document.body.classList.add('touch');
    game.input.touch = touch;
    game.input.touchActive = true;
  }
  applySettings(settings);
  const panel = new SettingsPanel(settings, applySettings);

  const go = () => {
    // iOS only shows the motion prompt for a direct tap, so ask before anything async
    if (touch) touch.requestPermission();
    start.classList.add('hidden');
    game.join(nameInput.value.trim());
    touch?.show(true);
  };
  const openMenu = () => { menu.classList.remove('hidden'); game.paused = true; syncTools(); };
  const resume = () => { menu.classList.add('hidden'); game.paused = false; };
  const leave = () => {
    resume();
    game.leave();
    touch?.show(false);
    updateStatus();
    start.classList.remove('hidden');
  };
  if (touch) touch.onPause = () => { if (game.playerId !== null) openMenu(); };

  // C cycles the camera; keep it in settings
  game.input.onCamera = () => {
    settings.camera = CAMERA_ORDER[(CAMERA_ORDER.indexOf(settings.camera) + 1) % CAMERA_ORDER.length];
    saveSettings(settings); applySettings(settings); panel.refresh();
  };

  // pause menu -> settings; start screen gear -> settings
  document.getElementById('menu-settings')!.addEventListener('click', () => {
    menu.classList.add('hidden');
    panel.open(() => { menu.classList.remove('hidden'); });
  });
  document.getElementById('open-settings')!.addEventListener('click', () => {
    start.classList.add('hidden');
    panel.open(() => start.classList.remove('hidden'));
  });
  document.getElementById('menu-calibrate')!.addEventListener('click', () => { touch?.calibrate(); resume(); });
  // preview camera changes behind the pause menu
  const previewFrame = () => { if (game.paused) { game.paused = false; game.advance(1 / 60, true); game.paused = true; } };
  document.getElementById('settings-list')!.addEventListener('click', previewFrame);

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
    if (panel.isOpen) { panel.close(); return; }
    if (game.playerId === null) return;
    if (menu.classList.contains('hidden')) openMenu(); else resume();
  };
  document.getElementById('menu-resume')!.addEventListener('click', resume);

  // ---- race tools (testing): time of day, clock speed, new race ----
  const rtSlider = document.getElementById('rt-slider') as HTMLInputElement;
  const rtTime = document.getElementById('rt-time')!;
  const syncTools = () => {
    rtSlider.value = String(game.hour);
    rtTime.textContent = fmtHour(game.hour);
    document.querySelectorAll<HTMLButtonElement>('#rt-speed button').forEach((b) => b.classList.toggle('on', Number(b.dataset.mult) === game.timeMult));
  };
  const preview = () => { if (game.paused) { game.paused = false; game.advance(1 / 60, true); game.paused = true; } };
  rtSlider.addEventListener('input', () => { game.setHour(Number(rtSlider.value)); rtTime.textContent = fmtHour(game.hour); preview(); });
  document.querySelectorAll<HTMLButtonElement>('#rt-speed button').forEach((b) => b.addEventListener('click', () => { game.timeMult = Number(b.dataset.mult); syncTools(); }));
  document.getElementById('rt-new')!.addEventListener('click', () => { game.restartRace(); resume(); });
  game.input.onTimeNudge = (h) => { game.setHour(game.hour + h); syncTools(); };
  document.getElementById('menu-resume')!.addEventListener('click', syncTools);

  // gamepad: A = drop in / resume, B = back out of settings / menu
  game.input.onPadConfirm = () => {
    if (panel.isOpen) return;
    if (!start.classList.contains('hidden') && game.playerId === null) { go(); return; }
    if (!menu.classList.contains('hidden')) resume();
  };
  game.input.onPadBack = () => {
    if (panel.isOpen) { panel.close(); return; }
    if (!menu.classList.contains('hidden')) resume();
  };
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
