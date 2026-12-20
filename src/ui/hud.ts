import { ArenaWorld } from '../sim/arenaWorld';
// DOM heads-up display.

import { World } from '../sim/world';
import { Bike, GameEvent, RayHit } from '../sim/types';
import { UPGRADES, UpgradeId } from '../sim/upgrades';
import { CONFIG } from '../sim/config';
import { fmtHour } from '../render/timeOfDay';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const fmtTime = (t: number) => {
  if (!t) return '--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};
const fmtClock = (t: number) => {
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export type BoardMode = 'total' | 'best' | 'ppm';

/** Points per minute since the bike joined (minimum 1 minute so new joiners aren't inflated). */
export const pointsPerMinute = (w: World, b: Bike) => b.scoreBanked / Math.max(1, (w.time - b.joinTime) / 60);

export class Hud {
  mode: BoardMode = 'total';
  private lastUpdate = 0;
  private offerKey = '';

  show(on: boolean) { $('hud').classList.toggle('hidden', !on); }

  cycleBoard() {
    this.mode = this.mode === 'total' ? 'best' : this.mode === 'best' ? 'ppm' : 'total';
  }

  toast(text: string, color = '#fff') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    el.style.color = color;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 1700);
    while ($('toasts').children.length > 4) $('toasts').firstChild?.remove();
  }

  feed(html: string) {
    const el = document.createElement('div');
    el.innerHTML = html;
    $('feed').prepend(el);
    setTimeout(() => el.remove(), 6000);
    while ($('feed').children.length > 6) $('feed').lastChild?.remove();
  }

  handleEvents(w: World, events: GameEvent[], me: number | null) {
    const name = (id: number | null) => {
      const b = id !== null ? w.bike(id) : undefined;
      return b ? `<span style="color:${hex(b.color)}">${b.name}</span>` : 'the track';
    };
    for (const e of events) {
      if (e.type === 'wrecked') {
        const how = e.cause === 'fell' ? 'knocked off' : e.cause === 'line' ? 'clotheslined' : e.cause === 'tether' ? 'reeled in' : 'wrecked';
        if (e.killer !== null) this.feed(`${name(e.killer)} ${how} ${name(e.victim)} <span style="color:#ffcf2b">+${e.points}</span>`);
        else this.feed(`${name(e.victim)} ${e.cause === 'fell' ? 'fell off' : 'crashed'}`);
        if (e.victim === me) {
          $('wrecked').classList.remove('hidden');
          $('wrecked-by').innerHTML = e.killer !== null ? `${how} by ${name(e.killer)}` : e.cause === 'fell' ? 'you fell off the track' : 'you crashed';
        }
        if (e.killer === me) this.toast(`${e.cause === 'fell' ? 'KNOCK-OFF' : 'TAKEDOWN'} +${e.points}`, '#ffcf2b');
      }
      if (e.type === 'respawn' && e.bike === me) $('wrecked').classList.add('hidden');
      if (!('bike' in e) || e.bike !== me) continue;
      switch (e.type) {
        case 'lap':
          this.toast(`LAP ${fmtTime(e.lapTime)}${e.best ? ' BEST!' : ''}`, e.best ? '#55ff7a' : '#fff');
          this.toast(`BANKED +${e.points}${e.clean ? `  CLEAN x${e.multiplier.toFixed(1)}` : ''}`, '#ffcf2b');
          break;
        case 'ripRelease':
          if (e.boost > 0.03) this.toast(`WHIP! +${Math.round(e.boost * 100)}%`, '#6bf3ff');
          break;
        case 'ripSnap': this.toast('LINE SNAPPED', '#ff6b9d'); break;
        case 'pickup': this.toast(e.kind === 'speed' ? 'SPEED BOOST' : 'REPAIR +' + CONFIG.loot.healthAmount, e.kind === 'speed' ? '#ffcf2b' : '#55ff7a'); break;
        case 'upgrade': this.toast(UPGRADES[e.upgrade as UpgradeId]?.name.toUpperCase() ?? e.upgrade, '#ffcf2b'); break;
      }
    }
    for (const e of events) {
      if (e.type === 'damage' && e.attacker === me && e.cause === 'line') this.toast(`LINE HIT +${Math.round(e.amount)}`, '#ff2bd6');
    }
  }

  /** Red pulse + "jump to cut" warning while someone has a line on you. */
  private tetherUi(w: World, me: Bike) {
    let heat = 0;
    for (const o of w.bikes) {
      const r = o.rip;
      if (r.phase === 'attached' && r.anchor?.kind === 'bike' && r.anchor.id === me.id) heat = Math.max(heat, Math.min(1, r.tetherTime / CONFIG.ripline.maxAttachTime));
      if (r.phase === 'flying' && r.anchor?.kind === 'bike' && r.anchor.id === me.id) heat = Math.max(heat, 0.05);
    }
    const el = $('tether-warn');
    el.classList.toggle('hidden', heat <= 0);
    if (heat > 0) el.style.setProperty('--heat', heat.toFixed(2));
  }

  update(w: World, me: Bike | undefined, credits: number) {
    const now = performance.now();
    document.body.classList.toggle('derby', w instanceof ArenaWorld);
    if (w instanceof ArenaWorld) this.derbyUi(w, me);
    else $('h-race').textContent = fmtClock(w.raceRemaining);
    if (!me) return;

    // fast-changing bits every frame
    const speed = Math.hypot(me.vs, me.vd);
    $('h-speed').textContent = String(Math.round(speed * 3.6));
    $('h-health').style.width = `${Math.max(0, (me.health / me.stats.maxHealth) * 100)}%`;
    const bb = $('h-boost');
    bb.style.width = `${me.boostTank * 100}%`;
    bb.classList.toggle('on', me.boosting);
    bb.classList.toggle('low', !me.boosting && me.boostTank < CONFIG.boost.minToStart);
    this.ripUi('rip-q', me, -1);
    this.ripUi('rip-e', me, 1);
    this.offerUi(w, me);
    this.tetherUi(w, me);

    if (now - this.lastUpdate < 100) return;
    this.lastUpdate = now;
    if (w instanceof ArenaWorld) {
      $('h-lap').textContent = String(me.kills);
      $('h-laptime').textContent = fmtTime(w.phase === 'countdown' ? 0 : w.phaseTime);
      $('h-best').textContent = `${w.alive}/${w.bikes.length}`;
      $('h-clean').textContent = String(Math.round(me.health));
      $('h-bounty').textContent = w.zoneShrinking ? 'SHRINKING' : w.zoneCountdown > 0 ? fmtClock(w.zoneCountdown) : '—';
      this.board(w, me);
      return;
    }
    $('h-lap').textContent = String(me.laps + 1);
    $('h-laptime').textContent = fmtTime(w.time - me.lapStartTime);
    $('h-best').textContent = fmtTime(me.bestLap);
    $('h-clean').textContent = `x${Math.min(CONFIG.scoring.cleanMax, 1 + CONFIG.scoring.cleanStep * me.cleanStreak).toFixed(1)}${me.hitThisLap ? ' ✗' : ''}`;
    $('h-bounty').textContent = `$${w.bounty(me)}`;
    $('h-banked').textContent = String(Math.round(me.scoreBanked));
    $('h-unbanked').textContent = `+${Math.round(me.scoreUnbanked)}`;
    $('h-credits').textContent = String(credits);
    const counts = new Map<string, number>();
    for (const u of me.upgrades) counts.set(UPGRADES[u].name, (counts.get(UPGRADES[u].name) ?? 0) + 1);
    $('h-perks').textContent = [...counts].map(([n, c]) => (c > 1 ? `${n} x${c}` : n)).join(' · ');
    this.board(w, me);
  }

  private ripUi(id: string, me: Bike, side: -1 | 1) {
    const el = $(id);
    const r = me.rip;
    const fill = el.querySelector('.fill') as HTMLElement;
    const state = el.querySelector('.state') as HTMLElement;
    const active = (r.phase === 'attached' || r.phase === 'flying') && r.side === side;
    el.classList.toggle('attached', active);
    if (r.phase === 'cooldown') {
      fill.style.transform = `scaleY(${1 - r.cooldown / r.cooldownMax})`;
      state.textContent = r.cooldown.toFixed(1);
    } else if (active) {
      fill.style.transform = 'scaleY(1)';
      state.textContent = r.phase === 'flying' ? '...' : 'LOCKED';
    } else {
      fill.style.transform = r.phase === 'ready' ? 'scaleY(1)' : 'scaleY(0.3)';
      state.textContent = r.phase === 'ready' ? 'READY' : 'BUSY';
    }
  }

  private offerUi(w: World, me: Bike) {
    const o = me.offer;
    $('offer').classList.toggle('hidden', !o);
    if (!o) { this.offerKey = ''; return; }
    const key = o.choices.join(',') + o.expires;
    if (key !== this.offerKey) {
      this.offerKey = key;
      $('offer-cards').innerHTML = o.choices.map((id, i) => {
        const u = UPGRADES[id];
        return `<div class="card" data-pick="${i + 1}"><div class="num">${i + 1}</div><div class="name">${u.name}</div><div class="cat">${u.category}${u.kind === 'instant' ? ' · instant' : ''}</div><div class="desc">${u.description}</div></div>`;
      }).join('');
    }
    const left = Math.max(0, o.expires - w.time) / CONFIG.upgrades.offerTimeout;
    ($('offer-timer').firstElementChild as HTMLElement).style.width = `${left * 100}%`;
  }

  private derbyLabels = false;
  /** Derby: alive count / zone timer up top, a big banner for countdown, zone and the win. */
  private derbyUi(w: ArenaWorld, me: Bike | undefined) {
    if (!this.derbyLabels) {
      this.derbyLabels = true;
      const lbls = document.querySelectorAll('#hud-tl .lbl');
      ['KILLS', 'ROUND', 'ALIVE', 'HEALTH', 'ZONE'].forEach((s, i) => { if (lbls[i]) lbls[i].textContent = s; });
      ($('hud-tc').querySelector('.lbl') as HTMLElement).textContent = 'DESTRUCTION DERBY';
    }
    $('h-race').textContent = `${w.alive} LEFT`;
    let banner = '';
    if (w.phase === 'over' && w.phaseTime > 2.5) banner = '';
    else if (w.phase === 'countdown') banner = String(Math.max(1, Math.ceil(CONFIG.derby.countdown - w.phaseTime)));
    else if (w.phase === 'fight' && w.phaseTime < 1.2) banner = 'SMASH!';
    else if (w.phase === 'over') {
      const win = w.winner !== null ? w.bike(w.winner) : undefined;
      banner = win ? (me && win.id === me.id ? 'YOU WIN!' : `${win.name} WINS`) : 'NO SURVIVORS';
    } else if (me && me.state === 'dead') banner = '<small>OUT — SPECTATING</small>';
    else if (w.zoneShrinking && Math.floor(w.phaseTime * 2) % 2 === 0) banner = '<small>ZONE CLOSING</small>';
    const el = $('derby-banner');
    if (el.innerHTML !== banner) el.innerHTML = banner;
    el.classList.toggle('hidden', !banner);
    if (me?.state === 'dead') $('wrecked').classList.add('hidden');
  }

  private board(w: World, me: Bike) {
    if (w instanceof ArenaWorld) {
      $('lb-title').innerHTML = 'STANDING';
      const alive = w.bikes.filter((b) => b.state !== 'dead').sort((a, b) => b.kills - a.kills || b.health - a.health);
      const out = [...w.outOrder].reverse().map((id) => w.bike(id)).filter((b): b is Bike => !!b);
      const rows = [...alive, ...out].slice(0, 10);
      if (!rows.includes(me)) rows[rows.length - 1] = me;
      $('lb').innerHTML = rows.map((b) => {
        const dead = b.state === 'dead';
        return `<li class="${b === me ? 'me' : ''}${dead ? ' out' : ''}"><span><span style="color:${hex(b.color)}">${b.name}</span></span><span>${dead ? '✗' : '♥' + Math.round(b.health)} · ${b.kills}K</span></li>`;
      }).join('');
      return;
    }
    const titles: Record<BoardMode, string> = { total: 'TOTAL SCORE', best: 'BEST LAP', ppm: 'POINTS / MIN' };
    $('lb-title').innerHTML = `${titles[this.mode]} <small>[TAB]</small>`;
    const all = rank(w, this.mode);
    const rows = all.slice(0, 10);
    if (!rows.some((r) => r.bike === me)) {
      const mine = all.find((r) => r.bike === me);
      if (mine) rows[rows.length - 1] = mine;
    }
    $('lb').innerHTML = rows.map((r) => {
      const pos = all.indexOf(r) + 1;
      return `<li class="${r.bike === me ? 'me' : ''}"><span><span class="pos">${pos}.</span> <span style="color:${hex(r.bike.color)}">${r.bike.name}</span></span><span>${r.label}</span></li>`;
    }).join('');
  }

  /** Mouse-aim crosshair: follows the cursor and says what a shot would latch onto. */
  crosshair(w: World, me: Bike | undefined, aim: { active: boolean; preview: RayHit | null }, mouse: { x: number; y: number; seen: boolean }, enabled: boolean) {
    const el = $('crosshair');
    const on = enabled && !!me && me.state === 'racing' && aim.active && mouse.seen;
    el.classList.toggle('hidden', !on);
    document.body.classList.toggle('aiming', enabled && !!me);
    if (!on || !me) return;
    el.style.transform = `translate(${((mouse.x + 1) / 2) * window.innerWidth}px, ${((1 - mouse.y) / 2) * window.innerHeight}px)`;
    const p = aim.preview;
    el.classList.toggle('lock', !!p);
    el.classList.toggle('rider', p?.kind === 'bike');
    el.classList.toggle('busy', me.rip.phase !== 'ready');
    const label = el.querySelector('.label') as HTMLElement;
    let text = '';
    if (p) {
      const name = p.kind === 'bike' ? (w.bike((p.anchor as { id: number }).id)?.name ?? 'RIDER') : p.kind.toUpperCase();
      text = `${name} ${Math.round(p.dist)}m`;
    }
    if (me.rip.phase === 'cooldown') text = `${me.rip.cooldown.toFixed(1)}s`;
    if (label.textContent !== text) label.textContent = text;
  }

  private lastClock = '';
  /** In-game time of day, next to the race timer. */
  clock(hour: number) {
    const h = ((hour % 24) + 24) % 24;
    const icon = h >= 6.3 && h < 18.8 ? '☀' : h >= 5.3 && h < 6.3 ? '🌅' : h >= 18.8 && h < 20.3 ? '🌇' : '☾';
    const text = `${icon} ${fmtHour(h)}`;
    if (text !== this.lastClock) { this.lastClock = text; $('h-tod').textContent = text; }
  }

  showResults(w: World, nextIn: number) {
    $('results').classList.remove('hidden');
    if (w instanceof ArenaWorld) {
      $('results-title').textContent = 'DERBY OVER';
      const order = [w.winner, ...[...w.outOrder].reverse().filter((id) => id !== w.winner)].filter((id): id is number => id !== null);
      $('results-list').innerHTML = order.slice(0, 12).map((id, i) => {
        const b = w.bike(id)!;
        return `<li><span style="color:${hex(b.color)}">${i === 0 ? '👑 ' : ''}${b.name}</span><span>${b.kills} KO</span></li>`;
      }).join('');
      $('results-next').textContent = `Next round in ${Math.ceil(nextIn)}s`;
      return;
    }
    $('results-list').innerHTML = rank(w, 'total').slice(0, 10)
      .map((r) => `<li><span style="color:${hex(r.bike.color)}">${r.bike.name}</span><span>${r.label}</span></li>`).join('');
    $('results-next').textContent = `Next race starts in ${Math.ceil(nextIn)}s`;
  }
  hideResults() { $('results').classList.add('hidden'); }
}

export function rank(w: World, mode: BoardMode) {
  const list = w.bikes.map((b) => {
    if (mode === 'best') return { bike: b, value: b.bestLap || Infinity, label: fmtTime(b.bestLap) };
    if (mode === 'ppm') { const v = pointsPerMinute(w, b); return { bike: b, value: -v, label: v.toFixed(0) }; }
    return { bike: b, value: -b.scoreBanked, label: String(Math.round(b.scoreBanked)) };
  });
  return list.sort((a, b) => a.value - b.value);
}
