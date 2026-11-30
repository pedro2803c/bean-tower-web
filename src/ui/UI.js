import * as THREE from 'three';
import { TOOLS, TOOL_BY_ID } from '../systems/Tools.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

/** Interface em DOM: menu, HUD, barra de ferramentas, pausa, fim de jogo e textos flutuantes. */
export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: $('hud'), menu: $('menu'), pause: $('pause'), end: $('endscreen'), loading: $('loading'),
      towerBar: $('tower-bar'), towerText: $('tower-text'), energyBar: $('energy-bar'), energyText: $('energy-text'),
      wave: $('wave-text'), enemies: $('enemy-text'), callWave: $('btn-call-wave'),
      banner: $('banner'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'),
      toolbar: $('toolbar'), hint: $('tool-hint'), floaters: $('floaters'), cursor: $('tool-cursor'),
      touch: $('touch-controls'),
      endTitle: $('end-title'), endStats: $('end-stats'), endStars: $('end-stars'), mute: $('btn-mute'),
    };
    this.cache = {};
    this.floaters = [];
    this.bannerT = 0;
    this.buildToolbar();
    this.bind();
  }

  bind() {
    const g = this.game;
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.stopPropagation(); g.sfx.unlock(); g.sfx.play('click'); fn(); });
    click('btn-play', () => g.startGame());
    click('btn-howto', () => $('howto').classList.toggle('hidden'));
    click('btn-resume', () => g.togglePause());
    click('btn-restart', () => this.confirm({
      title: 'Reiniciar fase?', text: 'O progresso desta partida será perdido.', yes: '↻ Reiniciar',
    }).then((ok) => ok && g.restart()));
    click('btn-menu', () => this.confirm({
      title: 'Sair da partida?', text: 'Você volta ao menu principal e perde o progresso da fase.', yes: 'Sair',
    }).then((ok) => ok && g.toMenu()));
    click('btn-rock-cancel', () => g.tools.cancelAllRock());
    click('confirm-yes', () => this.closeConfirm(true));
    click('confirm-no', () => this.closeConfirm(false));
    click('btn-again', () => g.restart());
    click('btn-end-menu', () => g.toMenu());
    click('btn-pause', () => g.togglePause());
    click('btn-mute', () => this.setMuted(g.sfx.toggleMute()));
    click('btn-call-wave', () => g.callWave());
  }

  buildToolbar() {
    this.toolEls = {};
    for (const t of TOOLS) {
      const b = document.createElement('button');
      b.className = 'tool';
      b.dataset.tool = t.id;
      b.dataset.tip = `${t.name} · tecla ${t.key}`;
      b.setAttribute('aria-label', `${t.name} (${t.key})`);
      b.innerHTML = `<span class="key">${t.key}</span><span class="ico">${icon(t.icon)}</span><span class="nm">${t.name}</span><span class="cost">${t.cost ? `${t.cost}${icon('bolt', 'mini')}` : 'grátis'}</span><span class="cd"></span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.game.tools.select(t.id); });
      this.el.toolbar.appendChild(b);
      this.toolEls[t.id] = b;
    }
    this.setTool('rock');
  }

  setTool(id) {
    for (const [k, b] of Object.entries(this.toolEls)) b.classList.toggle('active', k === id);
    this.el.hint.textContent = TOOL_BY_ID[id].hint;
    this.el.cursor.innerHTML = icon(TOOL_BY_ID[id].icon);
  }

  setMuted(m) {
    this.el.mute.innerHTML = icon(m ? 'mute' : 'sound');
    this.toast(m ? '🔇 Som desligado' : '🔊 Som ligado', 'info', 1.4);
  }

  /**
   * Painel de capacidade da pedra desenhada. v = resultado de validateStroke (ou null para esconder).
   * Mostra cada limite da fase e marca em vermelho o que passou — nunca corrige o desenho.
   */
  rockMeter(v, limits) {
    const panel = $('rock-panel');
    if (!panel) return;
    const st = this.game.tools?.rockState;
    if (!v || !v.stats) {
      if (st !== 'ready' && st !== 'aiming') panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');
    $('rock-phase').textContent = `Fase ${this.game.phase}`;
    const s = v.stats;
    const rows = [
      ['area', s.area, limits.maxArea, (x) => (+x.toFixed(2)).toString()],
      ['volume', s.volume, limits.maxVolume, (x) => (+x.toFixed(2)).toString()],
      ['mass', s.mass, limits.maxMass, (x) => (+x.toFixed(1)).toString()],
      ['pieces', s.pieces, limits.maxPieces, (x) => `${x}`],
    ];
    for (const [k, val, max, fmt] of rows) {
      const over = val > max;
      const fill = $(`rm-${k}`);
      fill.style.width = `${Math.min(100, (val / max) * 100)}%`;
      fill.classList.toggle('over', over);
      fill.parentElement.parentElement.classList.toggle('over', over);
      $(`rm-${k}-t`).textContent = `${fmt(val)}/${fmt(max)}`;
    }
    if (st === 'drawing') this.rockStatus(v.ok || v.code !== 'limit' ? 'Feche o contorno e solte' : v.reason, v.code === 'limit' ? 'error' : 'info', true);
  }

  rockStatus(text, type = 'info', quiet = false) {
    const m = $('rock-msg');
    const st = this.game.tools?.rockState;
    const holding = st === 'ready' || st === 'aiming';
    $('btn-rock-cancel')?.classList.toggle('hidden', !holding);
    if (holding) $('rock-panel')?.classList.remove('hidden');
    if (m) { m.textContent = text; m.className = `rock-msg ${type}`; }
    if (!quiet && (type === 'error' || type === 'success')) this.toast(text, type, 1.8);
  }

  /** Confete de celebração na vitória (DOM leve, some sozinho). */
  celebrate(win) {
    const box = $('confetti');
    if (!box) return;
    box.innerHTML = '';
    if (!win) return;
    const colors = ['#FFC629', '#FF7626', '#852FE0', '#E83C43', '#ffffff'];
    for (let i = 0; i < 28; i++) {
      const s = document.createElement('span');
      s.style.left = `${Math.random() * 100}%`;
      s.style.background = colors[i % colors.length];
      s.style.animationDelay = `${Math.random() * 0.5}s`;
      s.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
      s.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
      box.appendChild(s);
    }
  }

  /** Feedback visual quando uma ferramenta é recusada (sem energia). */
  deny(id) {
    const b = this.toolEls[id];
    if (!b) return;
    b.classList.remove('denied');
    void b.offsetWidth;
    b.classList.add('denied');
  }

  /** Notificação curta no topo. type: info | success | warn | error */
  toast(text, type = 'info', dur = 2.2) {
    const box = $('toasts');
    if (!box) return;
    const d = document.createElement('div');
    d.className = `toast ${type}`;
    d.textContent = text;
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 320); }, dur * 1000);
  }

  /** Janela de confirmação. Retorna Promise<boolean>. */
  confirm({ title = 'Tem certeza?', text = '', yes = 'Confirmar', no = 'Cancelar', danger = true } = {}) {
    if (this._confirmResolve) this._confirmResolve(false);
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    $('confirm-yes').textContent = yes;
    $('confirm-no').textContent = no;
    $('confirm-yes').classList.toggle('btn-danger', danger);
    $('confirm').querySelector('.modal').classList.toggle('danger', danger);
    $('confirm').classList.remove('hidden');
    this.confirmOpen = true;
    $('confirm-no').focus({ preventScroll: true });
    return new Promise((res) => { this._confirmResolve = res; });
  }

  closeConfirm(ok) {
    $('confirm').classList.add('hidden');
    this.confirmOpen = false;
    const r = this._confirmResolve;
    this._confirmResolve = null;
    r?.(ok);
  }

  show(name, on) { this.el[name].classList.toggle('hidden', !on); }

  banner(title, sub = '', dur = 2.6) {
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub;
    const b = this.el.banner;
    b.classList.remove('hidden');
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';
    this.bannerT = dur;
  }

  showEnd(win, s) {
    const g = this.game;
    this.el.endTitle.textContent = win ? 'VITÓRIA!' : 'DERROTA...';
    this.el.end.classList.toggle('lose', !win);
    const ratio = g.tower.hp / g.tower.maxHp;
    const stars = win ? (ratio > 0.75 ? 3 : ratio > 0.4 ? 2 : 1) : 0;
    this.el.endStars.innerHTML = `<span class="on">${icon('star')}</span>`.repeat(stars) + `<span class="off">${icon('star')}</span>`.repeat(3 - stars);
    this.celebrate(win);
    const mm = Math.floor(s.time / 60), ss = String(Math.floor(s.time % 60)).padStart(2, '0');
    const causes = Object.entries(s.causes).map(([k, v]) => `${CAUSE_NAMES[k] || k}: ${v}`).join(' · ') || '—';
    this.el.endStats.innerHTML = `
      ${win ? 'A Torre dos Feijões resistiu!' : 'Os invasores tomaram a torre!'}<br>
      Invasores derrotados: <b>${s.killed}</b> / ${g.waves.total} · Fugiram: <b>${s.escaped}</b><br>
      Vida da torre: <b>${Math.ceil(g.tower.hp)}</b> / ${g.tower.maxHp} · Tempo: <b>${mm}:${ss}</b><br>
      Maior combo: <b>x${s.bestCombo}</b><br>
      <small>${causes}</small>`;
    this.show('end', true);
    this.show('hud', false);
  }

  addFloater(text, x, y, cls = 'dmg') {
    const d = document.createElement('div');
    d.className = `floater ${cls}`;
    d.textContent = text;
    this.el.floaters.appendChild(d);
    this.floaters.push({ d, x, y, t: 0 });
    if (this.floaters.length > 40) this.floaters.shift().d.remove();
  }

  set(key, el, prop, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    if (prop === 'text') el.textContent = value;
    else if (prop === 'width') el.style.width = value;
  }

  update(dt) {
    const g = this.game;
    // textos flutuantes presos ao mundo 3D
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      if (f.t > 1.1) { f.d.remove(); this.floaters.splice(i, 1); continue; }
      const s = g.toScreen(_v.set(f.x, f.y, 0));
      f.d.style.left = `${s.x}px`;
      f.d.style.top = `${s.y}px`;
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.el.banner.classList.add('hidden');
    }
    // controles de toque: só aparecem em dispositivos touch e durante a partida
    const showTouch = !!(g.input?.touch && g.state === 'playing');
    if (this.cache.touch !== showTouch) { this.el.touch?.classList.toggle('hidden', !showTouch); this.cache.touch = showTouch; }
    if (g.state !== 'playing' && g.state !== 'paused') return;

    const tw = g.tower;
    const r = tw.hp / tw.maxHp;
    this.set('tw', this.el.towerBar, 'width', `${Math.max(0, r * 100).toFixed(1)}%`);
    this.set('twt', this.el.towerText, 'text', String(Math.ceil(tw.hp)));
    const cls = r > 0.5 ? 'fill hp' : r > 0.25 ? 'fill hp mid' : 'fill hp low';
    if (this.cache.twc !== cls) { this.el.towerBar.className = cls; this.cache.twc = cls; }
    this.set('en', this.el.energyBar, 'width', `${(g.energy / g.maxEnergy) * 100}%`);
    this.set('ent', this.el.energyText, 'text', String(Math.floor(g.energy)));

    const w = g.waves;
    let wt;
    if (w.state === 'countdown') wt = `${w.waves[w.index + 1].title} em ${Math.ceil(w.countdown)}s`;
    else wt = `Onda ${Math.min(w.index + 1, w.waves.length)}/${w.waves.length}`;
    this.set('wave', this.el.wave, 'text', wt);
    this.set('enm', this.el.enemies, 'text', `Inimigos: ${g.aliveEnemies()} vivos · ${g.stats.killed}/${w.total} derrotados${g.stats.escaped ? ` · ${g.stats.escaped} fugiram` : ''}`);
    const showCall = w.state === 'countdown' && w.index >= 0 && w.countdown > 0.5;
    if (this.cache.call !== showCall) { this.el.callWave.classList.toggle('hidden', !showCall); this.cache.call = showCall; }

    for (const t of TOOLS) {
      const b = this.toolEls[t.id];
      const off = g.energy < t.cost;
      if (b._off !== off) { b.classList.toggle('disabled', off); b._off = off; }
      const cd = g.tools.cd[t.id] / (t.cooldown || 1);
      b.lastChild.style.transform = `scaleY(${Math.max(0, Math.min(1, cd))})`;
    }
  }

  moveCursor(x, y, visible) {
    const c = this.el.cursor;
    c.classList.toggle('hidden', !visible);
    if (visible) { c.style.left = `${x}px`; c.style.top = `${y}px`; }
  }
}

export const CAUSE_NAMES = {
  lava: '🔥 Lava', spikes: '📌 Fosso', esmagado: '🪨 Esmagados', explosion: '💥 Explosão', trap: '📌 Espinhos',
  melee: 'Golpes', fora: 'Fora do mapa', hit: 'Golpes',
};
