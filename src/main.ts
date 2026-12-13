import './ui/style.css';
import { Assets } from './render/assets';
import { Game, readParams } from './game/game';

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
  const go = () => {
    start.classList.add('hidden');
    game.join(nameInput.value.trim());
  };
  const openMenu = () => { menu.classList.remove('hidden'); game.paused = true; };
  const resume = () => { menu.classList.add('hidden'); game.paused = false; };
  const leave = () => {
    resume();
    game.leave();
    updateStatus();
    start.classList.remove('hidden');
  };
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
