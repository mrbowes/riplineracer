// Settings screen, generated from SETTINGS_SCHEMA.

import { DEFAULT_SETTINGS, SETTINGS_SCHEMA, Settings, saveSettings } from '../game/settings';

export class SettingsPanel {
  private root = document.getElementById('settings')!;
  private list = document.getElementById('settings-list')!;
  private onClose: (() => void) | null = null;

  constructor(private settings: Settings, private apply: (s: Settings) => void) {
    this.render();
    document.getElementById('settings-back')!.addEventListener('click', () => this.close());
    document.getElementById('settings-reset')!.addEventListener('click', () => {
      Object.assign(this.settings, DEFAULT_SETTINGS);
      this.changed();
      this.render();
    });
  }

  get isOpen() { return !this.root.classList.contains('hidden'); }

  open(onClose?: () => void) {
    this.onClose = onClose ?? null;
    this.render();
    this.root.classList.remove('hidden');
  }

  close() {
    this.root.classList.add('hidden');
    this.onClose?.();
    this.onClose = null;
  }

  /** Re-render (e.g. after the camera was changed with the C key). */
  refresh() { if (this.isOpen) this.render(); }

  private changed() {
    saveSettings(this.settings);
    this.apply(this.settings);
  }

  private render() {
    const s = this.settings as unknown as Record<string, unknown>;
    this.list.innerHTML = '';
    for (const def of SETTINGS_SCHEMA) {
      const row = document.createElement('div');
      row.className = `set-row${def.show === 'fly' ? ' fly-only-row' : def.show === 'touch' ? ' touch-only-row' : ''}`;
      const label = document.createElement('div');
      label.className = 'set-label';
      label.textContent = def.label;
      row.appendChild(label);

      if (def.type === 'range') {
        const val = document.createElement('span');
        val.className = 'set-val';
        const fmt = def.fmt ?? String;
        val.textContent = fmt(s[def.key] as number);
        label.appendChild(val);
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(def.min); input.max = String(def.max); input.step = String(def.step);
        input.value = String(s[def.key]);
        input.addEventListener('input', () => {
          s[def.key] = Number(input.value);
          val.textContent = fmt(Number(input.value));
          this.changed();
        });
        row.appendChild(input);
      } else if (def.type === 'toggle') {
        const b = document.createElement('button');
        const sync = () => { b.textContent = s[def.key] ? def.on : def.off; b.classList.toggle('on', !!s[def.key]); };
        sync();
        b.addEventListener('click', () => { s[def.key] = !s[def.key]; sync(); this.changed(); });
        row.appendChild(b);
      } else {
        const seg = document.createElement('div');
        seg.className = 'seg';
        for (const o of def.options) {
          const b = document.createElement('button');
          b.textContent = o.label;
          b.classList.toggle('on', s[def.key] === o.value);
          b.addEventListener('click', () => {
            s[def.key] = o.value;
            seg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
            b.classList.add('on');
            this.changed();
          });
          seg.appendChild(b);
        }
        row.appendChild(seg);
      }
      this.list.appendChild(row);
    }
  }
}
