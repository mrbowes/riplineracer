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

  const mins = Math.ceil(game.world.raceRemaining / 60);
  status.textContent = `Race in progress — ${game.world.bikes.length} riders on track — ${mins} min left`;

  const go = () => {
    document.getElementById('start')!.classList.add('hidden');
    game.join(nameInput.value.trim());
  };
  btn.addEventListener('click', go);
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  if (params.autopilot) go();
}

boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;bottom:0;left:0;color:#f55;background:#000;padding:8px">${String(e)}</pre>`);
});
