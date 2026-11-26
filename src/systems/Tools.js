import * as THREE from 'three';
import { Rock } from '../entities/Props.js';
import { SpikeTrap, buildTrapMesh } from '../entities/Trap.js';
import { LAYOUT } from '../world/layout.js';
import { mat, basic } from '../core/materials.js';

export const TOOLS = [
  { id: 'rock', key: '1', name: 'Pedra', icon: '🪨', cost: 10, cooldown: 0.35, hint: 'Clique para derrubar uma pedra do céu. Esmague os invasores!' },
  { id: 'scissors', key: '2', name: 'Tesoura', icon: '✂️', cost: 0, cooldown: 0, hint: 'Clique ou arraste sobre cordas: ponte, alçapão e pedregulhos pendurados.' },
  { id: 'trap', key: '3', name: 'Espinhos', icon: '📌', cost: 30, cooldown: 0.4, hint: 'Clique no chão para montar espinhos (máx. 3). Fora da ponte e do alçapão.' },
  { id: 'sneeze', key: '4', name: 'Espirro', icon: '🤧', cost: 20, cooldown: 1.0, hint: 'O Rei espirra com o narigão e arremessa tudo na área — até para a lava!' },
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
    this.buildPreviews();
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
    if (id === 'scissors') {
      this.trail.push({ x: ptr.sx, y: ptr.sy, t: performance.now() });
      this.cutAt(ptr.sx, ptr.sy);
      return;
    }
    if (this.cd[id] > 0) return;
    if (g.energy < tool.cost) {
      g.sfx.play('deny');
      g.floater('Sem energia!', ptr.world.x, ptr.world.y + 1, 'bad');
      return;
    }
    let done = false;
    if (id === 'rock') done = this.dropRock(ptr.world.x);
    else if (id === 'trap') done = this.placeTrap(ptr.world.x);
    else if (id === 'sneeze') done = this.sneeze(ptr.world.x, ptr.world.y);
    if (done) {
      g.energy -= tool.cost;
      this.cd[id] = tool.cooldown;
      g.tower.act(id);
      g.stats.toolsUsed++;
    }
  }

  pointerMove(ptr) {
    if (!this.down || this.current !== 'scissors' || this.game.state !== 'playing') return;
    const cur = { x: ptr.sx, y: ptr.sy };
    this.trail.push({ x: cur.x, y: cur.y, t: performance.now() });
    if (this.last) this.cutSwipe(this.last, cur);
    this.last = cur;
  }

  pointerUp() {
    this.down = false;
    this.last = null;
  }

  // ------------------------------------------------------------------ ações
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
    const g = this.game;
    this.hidePreviews();
    if (this.hoverRope) { this.hoverRope.hover = false; this.hoverRope = null; }
    if (g.state !== 'playing' || !ptr.inside) return;
    const id = this.current;
    const wx = ptr.world.x, wy = ptr.world.y;
    if (id === 'rock') {
      const x = Math.max(LAYOUT.spawnX + 1, Math.min(LAYOUT.tower.x - LAYOUT.tower.radius - 0.8, wx));
      const gy = this.groundAt(x);
      this.rockLine.visible = this.rockRing.visible = true;
      this.rockLine.position.set(x, (gy + 19) / 2, 0);
      this.rockLine.scale.y = 19 - gy;
      this.rockRing.position.set(x, gy + 0.06, 0);
      this.rockRing.material = basic(this.ready('rock') ? '#ffe066' : '#ff5a5a', { opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    } else if (id === 'trap') {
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
