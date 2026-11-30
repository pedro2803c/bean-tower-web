import * as THREE from 'three';
import { Rock } from '../entities/Props.js';
import { SpikeTrap, buildTrapMesh } from '../entities/Trap.js';
import { LAYOUT, solidGroundY } from '../world/layout.js';
import { mat, basic } from '../core/materials.js';
import { DrawnRock } from '../entities/DrawnRock.js';
import { validateStroke } from './RockShape.js';
import { ROCK_DRAW, ROCK_LAUNCH, rockLimits } from '../config/gameplay.js';

export const TOOLS = [
  { id: 'rock', key: '1', name: 'Pedra', icon: 'rock', cost: ROCK_LAUNCH.cost, cooldown: ROCK_LAUNCH.cooldown, hint: 'Desenhe o contorno da pedra · depois arraste para trás e solte para lançar.' },
  { id: 'scissors', key: '2', name: 'Tesoura', icon: 'scissors', cost: 0, cooldown: 0, hint: 'Clique ou arraste sobre cordas: ponte, alçapão e pedregulhos pendurados.' },
  { id: 'trap', key: '3', name: 'Espinhos', icon: 'spikes', cost: 30, cooldown: 0.4, hint: 'Clique no chão para montar espinhos (máx. 3). Fora da ponte e do alçapão.' },
  { id: 'sneeze', key: '4', name: 'Espirro', icon: 'sneeze', cost: 20, cooldown: 1.0, hint: 'O Rei espirra com o narigão e arremessa tudo na área — até para a lava!' },
];
export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t]));

const MAX_TRAPS = 3;
const SNEEZE_R = 4.5;
const _v = new THREE.Vector3();

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segIntersect(a, b, c, d) {
  const cross = (ux, uy, vx, vy) => ux * vy - uy * vx;
  const rX = b.x - a.x, rY = b.y - a.y, sX = d.x - c.x, sY = d.y - c.y;
  const den = cross(rX, rY, sX, sY);
  if (Math.abs(den) < 1e-6) return false;
  const t = cross(c.x - a.x, c.y - a.y, sX, sY) / den;
  const u = cross(c.x - a.x, c.y - a.y, rX, rY) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class Tools {
  constructor(game) {
    this.game = game;
    this.current = 'rock';
    this.cd = { rock: 0, scissors: 0, trap: 0, sneeze: 0 };
    this.down = false;
    this.last = null;
    this.trail = [];
    this.hoverRope = null;
    // Draw Your Rock: idle | drawing | ready | aiming
    this.rock = { state: 'idle', stroke: [], strokePx: [], live: null, held: null, aim: null, reject: null, t: 0 };
    this.buildPreviews();
  }

  // ================================================================ DRAW YOUR ROCK
  get rockState() { return this.rock.state; }

  /** Cancela o passo atual da pedra. Retorna true se havia algo para cancelar. */
  cancel() {
    const R = this.rock;
    if (R.state === 'aiming') { R.state = 'ready'; R.aim = null; this.game.ui.rockStatus?.('Mira cancelada — arraste de novo para lançar', 'info'); return true; }
    if (R.state === 'drawing') { R.state = 'idle'; R.stroke = []; R.strokePx = []; R.live = null; this.game.ui.rockMeter?.(null); return true; }
    if (R.state === 'ready') { this.discardRock(); this.game.ui.rockStatus?.('Pedra descartada', 'info'); return true; }
    return false;
  }

  discardRock() {
    const R = this.rock;
    if (R.held && !R.held.removed) {
      const p = R.held.body.translation();
      this.game.particles.dust(p.x, p.y, 6);
      R.held.remove();
    }
    R.held = null; R.aim = null; R.state = 'idle';
    this.game.ui.rockMeter?.(null);
  }

  rockPointerDown(ptr) {
    const g = this.game;
    const R = this.rock;
    if (R.state === 'ready') {
      R.aim = { sx: ptr.sx, sy: ptr.sy, cx: ptr.sx, cy: ptr.sy };
      R.state = 'aiming';
      return;
    }
    if (R.state !== 'idle') return;
    if (this.cd.rock > 0) return;
    if (g.energy < TOOL_BY_ID.rock.cost) {
      g.sfx.play('deny');
      g.floater('Sem energia!', ptr.world.x, ptr.world.y + 1, 'bad');
      g.ui.deny?.('rock');
      return;
    }
    R.state = 'drawing';
    R.strokePx = [{ x: ptr.sx, y: ptr.sy }];
    R.live = null;
    R.reject = null;
  }

  rockPointerMove(ptr) {
    const R = this.rock;
    if (R.state === 'drawing') {
      const last = R.strokePx.at(-1);
      if (Math.hypot(ptr.sx - last.x, ptr.sy - last.y) < ROCK_DRAW.sampleSpacingPx) return;
      R.strokePx.push({ x: ptr.sx, y: ptr.sy });
      if (R.strokePx.length > 600) R.strokePx.shift();
      // validação ao vivo (como se o traço fechasse agora) para o medidor de capacidade
      if (R.strokePx.length % 3 === 0) {
        const w = this.strokeWorld();
        R.live = validateStroke(w.concat([w[0]]), rockLimits(this.game.phase));
        this.game.ui.rockMeter?.(R.live, rockLimits(this.game.phase));
      }
    } else if (R.state === 'aiming') {
      R.aim.cx = ptr.sx; R.aim.cy = ptr.sy;
    }
  }

  rockPointerUp() {
    const g = this.game;
    const R = this.rock;
    if (R.state === 'drawing') {
      const limits = rockLimits(g.phase);
      const v = validateStroke(this.strokeWorld(), limits);
      g.ui.rockMeter?.(v, limits);
      if (!v.ok) {
        R.reject = { px: R.strokePx.slice(), t: 1.6, reason: v.reason };
        R.state = 'idle';
        g.sfx.play('deny');
        g.ui.rockStatus?.(v.reason, 'error');
        return;
      }
      return this.createRock(v);
    }
    if (R.state === 'aiming') {
      const shot = this.aimShot();
      if (!shot.valid) {
        R.state = 'ready'; R.aim = null;
        g.ui.rockStatus?.('Mira cancelada — arraste mais longe para lançar', 'info');
        return;
      }
      const tool = TOOL_BY_ID.rock;
      if (g.energy < tool.cost) {
        R.state = 'ready'; R.aim = null;
        g.sfx.play('deny'); g.ui.deny?.('rock');
        g.ui.rockStatus?.('Sem energia para lançar', 'error');
        return;
      }
      const rock = R.held;
      rock.launch(shot.jx, shot.jy, -shot.dirX * 0.6 * shot.mass);
      g.energy -= tool.cost;
      this.cd.rock = tool.cooldown;
      g.tower.act('rock');
      g.stats.toolsUsed++;
      g.sfx.play('snip');
      this.lastShot = shot;
      R.held = null; R.aim = null; R.state = 'idle';
      g.ui.rockMeter?.(null);
    }
  }

  /**
   * O traço é guardado em pixels de tela (o que o jogador vê) e só convertido para o plano
   * do cenário aqui, com a câmera atual: mover a câmera durante o desenho não deforma a pedra.
   */
  strokeWorld() {
    return this.rock.strokePx.map((p) => this.game.screenToPlane(p.x, p.y));
  }

  /** Passo 3: gera geometria 3D + corpo físico e segura a pedra na âncora. */
  createRock(v) {
    const g = this.game;
    const A = ROCK_LAUNCH.anchor;
    const rock = new DrawnRock(g, v.outline, v.stats, A.x, A.y);
    this.rock.held = rock;
    this.rock.state = 'ready';
    this.rock.t = 0;
    g.particles.dust(A.x, A.y, 10);
    g.sfx.play('click');
    g.ui.rockStatus?.('Pedra pronta! Arraste para trás e solte para lançar', 'success');
    return rock;
  }

  /** Calcula o lançamento a partir do arraste (direção oposta, força pela distância). */
  aimShot() {
    const g = this.game;
    const R = this.rock;
    const L = ROCK_LAUNCH;
    const rock = R.held;
    if (!rock || !R.aim) return { valid: false };
    const dx = R.aim.cx - R.aim.sx, dy = R.aim.cy - R.aim.sy;
    const drag = Math.hypot(dx, dy);
    const H = g.height || 900;
    const dead = L.deadZone * H, full = L.maxDrag * H;
    const valid = drag >= dead;
    const power = Math.max(0, Math.min(1, (drag - dead) / Math.max(1, full - dead)));
    // tela: y para baixo. Lançamento = oposto ao arraste → (−dx, +dy) no mundo
    const dirX = drag > 0 ? -dx / drag : -1, dirY = drag > 0 ? dy / drag : 0;
    const m = rock.stats.mass;
    const vRef = L.minSpeed + (L.maxSpeed - L.minSpeed) * power;
    let J = vRef * Math.sqrt(m * L.refMass);
    J = Math.max(L.minImpulse, Math.min(L.maxImpulse, J));
    J = Math.min(J, L.speedCap * m);
    const speed = J / m;
    return { valid, power, drag, dirX, dirY, jx: dirX * J, jy: dirY * J, impulse: J, speed, mass: m };
  }

  /** Trajetória balística estimada (mesma gravidade do mundo Rapier, sem colisões). */
  trajectory(shot, n = 40) {
    const A = this.rock.held ? this.rock.held.body.translation() : ROCK_LAUNCH.anchor;
    const gy = this.game.physics.world.gravity.y;
    const pts = [];
    const T = ROCK_LAUNCH.previewTime;
    for (let i = 1; i <= n; i++) {
      const t = (i / n) * T;
      const x = A.x + shot.dirX * shot.speed * t;
      const y = A.y + shot.dirY * shot.speed * t + 0.5 * gy * t * t;
      const ground = solidGroundY(x);
      pts.push({ x, y });
      if (y < (ground ?? LAYOUT.lavaY)) break;
    }
    return pts;
  }

  updateRock(dt) {
    const R = this.rock;
    if (R.reject) { R.reject.t -= dt; if (R.reject.t <= 0) { R.reject = null; if (R.state === 'idle') this.game.ui.rockMeter?.(null); } }
    if (R.held && R.held.removed) { R.held = null; if (R.state === 'ready' || R.state === 'aiming') R.state = 'idle'; }
    if (R.held && (R.state === 'ready' || R.state === 'aiming')) {
      R.t += dt;
      const A = ROCK_LAUNCH.anchor;
      R.held.holdAt(A.x, A.y + Math.sin(R.t * 3) * 0.08, Math.sin(R.t * 1.7) * 0.06);
    }
  }

  drawRockUI(ctx) {
    const g = this.game;
    const R = this.rock;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const path = (pts, close) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (close) ctx.closePath();
    };
    if (R.state === 'drawing' && R.strokePx.length > 1) {
      const bad = R.live && !R.live.ok && R.live.code === 'limit';
      ctx.strokeStyle = '#22082e'; ctx.lineWidth = 9; path(R.strokePx); ctx.stroke();
      ctx.strokeStyle = bad ? '#ff5a5a' : '#ffd23f'; ctx.lineWidth = 5; path(R.strokePx); ctx.stroke();
      // linha de fechamento
      ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.7)';
      path([R.strokePx.at(-1), R.strokePx[0]]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(R.strokePx[0].x, R.strokePx[0].y, 6, 0, 7); ctx.fill();
    }
    if (R.reject) {
      const k = Math.min(1, R.reject.t / 0.6);
      ctx.globalAlpha = k;
      ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 5; ctx.setLineDash([10, 7]);
      path(R.reject.px, true); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(232,50,60,.18)'; ctx.fill();
      ctx.globalAlpha = 1;
    }
    if ((R.state === 'ready' || R.state === 'aiming') && R.held && !R.held.removed) {
      const p = R.held.body.translation();
      const s = g.toScreen(_v.set(p.x, p.y, 0));
      const rad = 18 + 26 * Math.sqrt(R.held.stats.area);
      if (R.state === 'ready') {
        ctx.strokeStyle = `rgba(255,210,63,${0.55 + 0.35 * Math.sin(R.t * 5)})`; ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      } else {
        const shot = this.aimShot();
        // elástico do arraste
        ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3;
        path([{ x: R.aim.sx, y: R.aim.sy }, { x: R.aim.cx, y: R.aim.cy }]); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(R.aim.sx, R.aim.sy, 5, 0, 7); ctx.fill();
        if (shot.valid) {
          const col = shot.power < 0.5 ? `rgb(${Math.round(120 + 270 * shot.power)},220,80)` : `rgb(255,${Math.round(220 - 300 * (shot.power - 0.5))},60)`;
          // trajetória estimada
          const traj = this.trajectory(shot);
          traj.forEach((w, i) => {
            const q = g.toScreen(_v.set(w.x, w.y, 0));
            ctx.globalAlpha = 1 - i / (traj.length + 4);
            ctx.fillStyle = '#22082e'; ctx.beginPath(); ctx.arc(q.x, q.y, 5.5, 0, 7); ctx.fill();
            ctx.fillStyle = col; ctx.beginPath(); ctx.arc(q.x, q.y, 3.8, 0, 7); ctx.fill();
          });
          ctx.globalAlpha = 1;
          // seta de direção/força
          const len = rad + 20 + 90 * shot.power;
          const ex = s.x + shot.dirX * len, ey = s.y - shot.dirY * len;
          ctx.strokeStyle = '#22082e'; ctx.lineWidth = 11; path([{ x: s.x, y: s.y }, { x: ex, y: ey }]); ctx.stroke();
          ctx.strokeStyle = col; ctx.lineWidth = 6; path([{ x: s.x, y: s.y }, { x: ex, y: ey }]); ctx.stroke();
          const ang = Math.atan2(ey - s.y, ex - s.x);
          ctx.fillStyle = col; ctx.strokeStyle = '#22082e'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(ex + Math.cos(ang) * 14, ey + Math.sin(ang) * 14);
          ctx.lineTo(ex + Math.cos(ang + 2.4) * 14, ey + Math.sin(ang + 2.4) * 14);
          ctx.lineTo(ex + Math.cos(ang - 2.4) * 14, ey + Math.sin(ang - 2.4) * 14); ctx.closePath(); ctx.stroke(); ctx.fill();
          // indicador de força
          const bx = s.x - 40, by = s.y + rad + 14;
          ctx.fillStyle = 'rgba(10,2,18,.75)'; ctx.strokeStyle = '#22082e'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.roundRect(bx, by, 80, 12, 6); ctx.fill(); ctx.stroke();
          ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(bx + 2, by + 2, 76 * Math.max(0.04, shot.power), 8, 4); ctx.fill();
          ctx.font = '900 13px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
          ctx.lineWidth = 4; ctx.strokeStyle = '#22082e';
          const label = `${Math.round(shot.power * 100)}% · ${shot.speed.toFixed(0)} m/s`;
          ctx.strokeText(label, s.x, by + 28); ctx.fillStyle = '#fff'; ctx.fillText(label, s.x, by + 28);
        } else {
          ctx.font = '900 13px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
          ctx.lineWidth = 4; ctx.strokeStyle = '#22082e';
          ctx.strokeText('solte aqui para cancelar', R.aim.sx, R.aim.sy - 14); ctx.fillStyle = '#fff'; ctx.fillText('solte aqui para cancelar', R.aim.sx, R.aim.sy - 14);
        }
      }
    }
    ctx.restore();
  }

  buildPreviews() {
    const s = this.game.scene;
    this.preview = new THREE.Group();
    s.add(this.preview);
    // Pedra: linha de mira + alvo no chão
    this.rockLine = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 4), basic('#ffffff', { opacity: 0.35, depthWrite: false }));
    this.rockRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 16), basic('#ffe066', { opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    this.rockRing.rotation.x = -Math.PI / 2;
    // Espinhos: fantasma
    this.trapGhost = buildTrapMesh(true);
    this.badMat = mat('#ff4a4a', { opacity: 0.45, depthWrite: false });
    this.goodMat = this.trapGhost.userData.baseMat;
    // Espirro: círculo de área
    this.sneezeRing = new THREE.Mesh(new THREE.RingGeometry(SNEEZE_R - 0.15, SNEEZE_R, 40), basic('#c8ff9a', { opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    this.sneezeFill = new THREE.Mesh(new THREE.CircleGeometry(SNEEZE_R, 40), basic('#c8ff9a', { opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    this.preview.add(this.rockLine, this.rockRing, this.trapGhost, this.sneezeRing, this.sneezeFill);
    this.hidePreviews();
  }

  hidePreviews() {
    for (const c of this.preview.children) c.visible = false;
  }

  select(id) {
    if (!TOOL_BY_ID[id] || this.current === id) return;
    if (this.current === 'rock' && this.rock.state !== 'idle') this.cancelAllRock();
    this.current = id;
    this.game.sfx.play('click');
    this.game.ui.setTool(id);
  }

  ready(id) {
    const t = TOOL_BY_ID[id];
    return this.cd[id] <= 0 && this.game.energy >= t.cost;
  }

  groundAt(x) {
    const ph = this.game.physics;
    const hit = ph.raycast(x, 25, 0, -1, 40, undefined, (c) => {
      const k = ph.byCollider.get(c.handle)?.kind;
      return k === 'ground' || k === 'plank' || k === 'door';
    });
    return hit ? hit.y : LAYOUT.lavaY;
  }

  trapValid(x) {
    const { pit, bridge, tower } = LAYOUT;
    const okX = (x > LAYOUT.spawnX + 2 && x < pit.x0 - 1.1) || (x > pit.x1 + 1.1 && x < bridge.x0 - 1.1) || (x > bridge.x1 + 1.1 && x < tower.x - tower.radius - 1.3);
    if (!okX) return false;
    if (this.game.traps.filter((t) => t.alive).length >= MAX_TRAPS) return false;
    return !this.game.traps.some((t) => t.alive && Math.abs(t.x - x) < 2.3);
  }

  // ------------------------------------------------------------------ input
  pointerDown(ptr) {
    const g = this.game;
    if (g.state !== 'playing') return;
    this.down = true;
    this.last = { x: ptr.sx, y: ptr.sy };
    const id = this.current;
    const tool = TOOL_BY_ID[id];
    if (id === 'rock') { this.rockPointerDown(ptr); return; }
    if (id === 'scissors') {
      this.trail.push({ x: ptr.sx, y: ptr.sy, t: performance.now() });
      this.cutAt(ptr.sx, ptr.sy);
      return;
    }
    if (this.cd[id] > 0) return;
    if (g.energy < tool.cost) {
      g.sfx.play('deny');
      g.floater('Sem energia!', ptr.world.x, ptr.world.y + 1, 'bad');
      g.ui.deny?.(id);
      return;
    }
    let done = false;
    if (id === 'trap') done = this.placeTrap(ptr.world.x);
    else if (id === 'sneeze') done = this.sneeze(ptr.world.x, ptr.world.y);
    if (done) {
      g.energy -= tool.cost;
      this.cd[id] = tool.cooldown;
      g.tower.act(id);
      g.stats.toolsUsed++;
    }
  }

  pointerMove(ptr) {
    if (this.current === 'rock' && this.game.state === 'playing') { this.rockPointerMove(ptr); return; }
    if (!this.down || this.current !== 'scissors' || this.game.state !== 'playing') return;
    const cur = { x: ptr.sx, y: ptr.sy };
    this.trail.push({ x: cur.x, y: cur.y, t: performance.now() });
    if (this.last) this.cutSwipe(this.last, cur);
    this.last = cur;
  }

  pointerUp() {
    if (this.current === 'rock' && this.game.state === 'playing') this.rockPointerUp();
    this.down = false;
    this.last = null;
  }

  /** Zera o estado sem tocar em entidades (usado ao recriar a fase). */
  resetRock() {
    this.rock = { state: 'idle', stroke: [], strokePx: [], live: null, held: null, aim: null, reject: null, t: 0 };
    this.cd.rock = 0;
    this.game.ui?.rockMeter?.(null);
  }

  cancelAllRock() {
    const R = this.rock;
    if (R.held) this.discardRock();
    R.state = 'idle'; R.stroke = []; R.strokePx = []; R.live = null; R.aim = null;
    this.game.ui.rockMeter?.(null);
  }

  // ------------------------------------------------------------------ ações
  /** LEGADO: pedra caindo do céu (sistema antigo). O jogador não usa mais; mantida para os testes automatizados. */
  dropRock(x) {
    x = Math.max(LAYOUT.spawnX + 1, Math.min(LAYOUT.tower.x - LAYOUT.tower.radius - 0.8, x));
    const r = 0.58 + Math.random() * 0.12;
    new Rock(this.game, x, 19, r, { vy: -6, spin: (Math.random() - 0.5) * 6 });
    return true;
  }

  placeTrap(x) {
    if (!this.trapValid(x)) {
      this.game.sfx.play('deny');
      const n = this.game.traps.filter((t) => t.alive).length;
      this.game.floater(n >= MAX_TRAPS ? 'Máximo de 3 armadilhas' : 'Não dá para montar aqui', x, 2, 'bad');
      return false;
    }
    this.game.traps.push(new SpikeTrap(this.game, x, this.groundAt(x)));
    this.game.sfx.play('trap');
    return true;
  }

  sneeze(x, y) {
    const g = this.game;
    const nose = g.tower.kingNose();
    const dirX = Math.sign(x - nose.x) || -1;
    // rajada visual do nariz até o alvo
    const dx = x - nose.x, dy = y - nose.y;
    const len = Math.hypot(dx, dy) || 1;
    for (let i = 0; i < 40; i++) {
      const t = Math.random();
      g.particles.emit(nose.x + dx * t * 0.3, nose.y + dy * t * 0.3, {
        pool: 'glow', count: 1, speed: len * 1.6, dir: { x: dx / len, y: dy / len }, spread: 0.12,
        colors: ['#eaffd6', '#c8ff9a', '#ffffff', '#a6f08a'], size: [0.25, 0.55], life: [0.45, 0.75], gravity: 0, drag: 1.2, floor: false, grow: true,
      });
    }
    g.particles.emit(x, y, { pool: 'glow', count: 30, speed: 10, colors: ['#eaffd6', '#c8ff9a', '#ffffff'], size: [0.3, 0.6], life: [0.4, 0.8], gravity: 0, drag: 3, floor: false, grow: true });
    g.floater('ATCHIM!', nose.x - 1, nose.y + 1.4, 'big');
    g.sfx.play('sneeze');
    g.shake(0.35);
    // empurra tudo que tem corpo dinâmico na área
    for (const e of g.entities) {
      if (e.removed || !e.body || !e.body.isDynamic()) continue;
      const p = e.body.translation();
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > SNEEZE_R) continue;
      const f = Math.sqrt(1 - d / SNEEZE_R);
      const ix = dirX * 13 * f;
      const iy = 7.5 * f;
      if (e.kind === 'enemy') {
        if (e.alive) e.push(ix, iy, 1.2);
      } else {
        const m = e.body.mass();
        e.body.applyImpulse({ x: ix * m * 0.8, y: iy * m * 0.8, z: 0 }, true);
      }
    }
    return true;
  }

  cutAt(sx, sy) {
    let best = null, bestD = 16;
    for (const r of this.game.ropes) {
      if (!r.alive || !r.mesh.visible) continue;
      const [a, b] = this.screenSeg(r);
      const d = segDist(sx, sy, a.x, a.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = r; }
    }
    if (best) best.cut();
  }

  cutSwipe(p0, p1) {
    for (const r of this.game.ropes) {
      if (!r.alive || !r.mesh.visible) continue;
      const [a, b] = this.screenSeg(r);
      if (segIntersect(p0, p1, a, b) || segDist(p1.x, p1.y, a.x, a.y, b.x, b.y) < 6) r.cut();
    }
  }

  screenSeg(rope) {
    const g = this.game;
    return [g.toScreen(rope.a), g.toScreen(rope.b)];
  }

  // ------------------------------------------------------------------ frame
  update(dt, ptr) {
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    this.updateRock(dt);
    const g = this.game;
    this.hidePreviews();
    if (this.hoverRope) { this.hoverRope.hover = false; this.hoverRope = null; }
    if (g.state !== 'playing' || !ptr.inside) return;
    const id = this.current;
    const wx = ptr.world.x, wy = ptr.world.y;
    // a Pedra desenha a própria interface no canvas 2D (drawRockUI)
    if (id === 'trap') {
      const ok = this.trapValid(wx) && this.ready('trap');
      this.trapGhost.visible = true;
      this.trapGhost.position.set(wx, this.groundAt(wx), 0);
      this.trapGhost.traverse((o) => { if (o.isMesh) o.material = ok ? this.goodMat : this.badMat; });
    } else if (id === 'sneeze') {
      this.sneezeRing.visible = this.sneezeFill.visible = true;
      this.sneezeRing.position.set(wx, wy, 0.2);
      this.sneezeFill.position.set(wx, wy, 0.19);
    } else if (id === 'scissors' && !this.down) {
      let best = null, bestD = 16;
      for (const r of g.ropes) {
        if (!r.alive || !r.mesh.visible) continue;
        const [a, b] = this.screenSeg(r);
        const d = segDist(ptr.sx, ptr.sy, a.x, a.y, b.x, b.y);
        if (d < bestD) { bestD = d; best = r; }
      }
      if (best) { best.hover = true; this.hoverRope = best; }
    }
    void _v;
  }

  drawTrail(ctx) {
    this.drawRockUI(ctx);
    const now = performance.now();
    this.trail = this.trail.filter((p) => now - p.t < 180);
    if (this.trail.length < 2) return;
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1], b = this.trail[i];
      const k = 1 - (now - b.t) / 180;
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * k})`;
      ctx.lineWidth = 2 + 6 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
}
