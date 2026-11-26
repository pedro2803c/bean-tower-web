import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from '../entities/Entity.js';
import { Rope } from './Rope.js';
import { mat, geo } from '../core/materials.js';
import { LAYOUT } from './layout.js';

const Z = { x: 0, y: 0, z: 1 };
const RAIL = new THREE.Vector3(0, 0.95, 1.5);
const _q = new THREE.Quaternion();

/** Tábua da ponte (corpo dinâmico unido por juntas de rotação). */
class Plank extends Entity {
  constructor(game, bridge, index, x, y, angle, width) {
    super(game, 'plank');
    this.bridge = bridge;
    this.index = index;
    const ph = game.physics;
    const body = ph.dynamicBody(x, y, { angDamp: 0.6, linDamp: 0.05, planar: false });
    body.setRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) }, true);
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.cuboid(width / 2, 0.15, 1.6).setDensity(2.6).setFriction(1.0),
      body,
    );
    this.attach(body, col);
    this.object = new THREE.Group();
    const wood = mat(index % 2 ? '#a8692f' : '#bf7d3c');
    const board = new THREE.Mesh(geo(`plank-${width.toFixed(2)}`, () => new THREE.BoxGeometry(width, 0.3, 3.2)), wood);
    board.castShadow = true; board.receiveShadow = true;
    this.object.add(board);
    for (const zs of [1.5, -1.5]) {
      const stake = new THREE.Mesh(geo('stake', () => new THREE.CylinderGeometry(0.06, 0.07, 0.85, 5)), mat('#6e4420'));
      stake.position.set(0, 0.55, zs);
      this.object.add(stake);
    }
    game.dynamicRoot.add(this.object);
    this.hp = 100;
    this.impactResist = 0.45;
  }

  railPoint(out) {
    if (!this.body) return null;
    const t = this.body.translation();
    const r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    return out.copy(RAIL).applyQuaternion(_q).add(t);
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      const p = this.body.translation();
      this.game.particles.chunks(p.x, p.y, ['#bf7d3c', '#6e4420', '#e0a060'], 14);
      this.game.sfx.play('thud', 0.7);
      this.remove();
    }
  }

  fixedUpdate() {
    if (this.body && this.body.translation().y < LAYOUT.lavaY - 0.5) {
      const p = this.body.translation();
      this.game.particles.fire(p.x, LAYOUT.lavaY + 0.3, 8);
      this.remove();
    }
  }

  update() { this.syncFromBody(); }

  onRemoved() { this.bridge.onPlankRemoved(this.index); }
}

/** Ponte suspensa sobre a lava: N tábuas, N+1 amarras cortáveis, reconstrução automática. */
export class Bridge {
  constructor(game) {
    this.game = game;
    this.rebuildDelay = 14;
    this.leftPost = new THREE.Vector3(LAYOUT.bridge.x0 - 0.35, 1.15, 1.5);
    this.rightPost = new THREE.Vector3(LAYOUT.bridge.x1 + 0.35, 1.15, 1.5);
    this.build();
  }

  build() {
    const g = this.game;
    const ph = g.physics;
    const { x0, x1, planks: N, sag, slack } = LAYOUT.bridge;
    const span = x1 - x0;
    const w = span / N;
    const half = (w / 2) * slack;
    const mid = (x0 + x1) / 2;
    const hs = span / 2;
    this.planks = [];
    this.joints = [];
    this.ropes = [];
    this.broken = false;
    this.timer = 0;
    this.disposed = false;

    for (let i = 0; i < N; i++) {
      const cx = x0 + (i + 0.5) * w;
      const t = (cx - mid) / hs;
      const cy = -0.15 - sag * (1 - t * t);
      const slope = (sag * 2 * (cx - mid)) / (hs * hs);
      this.planks.push(new Plank(g, this, i, cx, cy, Math.atan(slope), w * 0.94));
    }
    const rev = (a1, a2, b1, b2) => ph.world.createImpulseJoint(RAPIER.JointData.revolute(a1, a2, Z), b1, b2, true);
    this.joints.push(rev({ x: x0, y: -0.15, z: 0 }, { x: -half, y: 0, z: 0 }, ph.fixedBody, this.planks[0].body));
    for (let i = 1; i < N; i++) {
      this.joints.push(rev({ x: half, y: 0, z: 0 }, { x: -half, y: 0, z: 0 }, this.planks[i - 1].body, this.planks[i].body));
    }
    this.joints.push(rev({ x: half, y: 0, z: 0 }, { x: x1, y: -0.15, z: 0 }, this.planks[N - 1].body, ph.fixedBody));

    for (let k = 0; k <= N; k++) {
      const A = new THREE.Vector3();
      const B = new THREE.Vector3();
      const getA = k === 0 ? () => this.leftPost : () => this.planks[k - 1]?.railPoint(A);
      const getB = k === N ? () => this.rightPost : () => this.planks[k]?.railPoint(B);
      this.ropes.push(new Rope(g, getA, getB, () => this.cutJoint(k), { radius: 0.075, twinZ: true }));
    }
  }

  cutJoint(k) {
    const j = this.joints[k];
    if (j && j.isValid()) this.game.physics.world.removeImpulseJoint(j, true);
    this.joints[k] = null;
    for (const p of this.planks) p?.body?.wakeUp();
    this.markBroken();
    this.game.sfx.play('creak');
  }

  onPlankRemoved(i) {
    if (this.disposed) return;
    this.planks[i] = null;
    this.joints[i] = null;
    this.joints[i + 1] = null;
    this.ropes[i]?.kill();
    this.ropes[i + 1]?.kill();
    for (const p of this.planks) p?.body?.wakeUp();
    this.markBroken();
  }

  markBroken() {
    // tábua solta de tudo: trava no plano para não escapar do corredor
    const ph = this.game.physics;
    this.planks.forEach((p, i) => {
      if (p && p.body && !p.free && !this.joints[i] && !this.joints[i + 1]) { p.free = true; ph.makePlanar(p.body); }
    });
    if (!this.broken) {
      this.broken = true;
      this.timer = this.rebuildDelay;
    }
  }

  enemyOnBridge() {
    const { x0, x1 } = LAYOUT.bridge;
    return this.game.enemies.some((e) => {
      if (!e.alive || !e.body) return false;
      const p = e.body.translation();
      return p.x > x0 - 0.4 && p.x < x1 + 0.4 && p.y > LAYOUT.killY;
    });
  }

  update(dt) {
    for (const r of this.ropes) r.update();
    if (!this.broken) return;
    this.timer -= dt;
    if (this.timer <= 0 && !this.enemyOnBridge()) this.rebuild();
  }

  rebuild() {
    this.disposed = true;
    for (const p of this.planks) if (p && !p.removed) p.remove();
    for (const r of this.ropes) r.dispose();
    this.game.flushRemovals();
    this.build();
    const mid = (LAYOUT.bridge.x0 + LAYOUT.bridge.x1) / 2;
    this.game.particles.dust(mid, 0.3, 30, 1.6);
    this.game.floater('🔨 Ponte reconstruída!', mid, 2.5, 'info');
    this.game.sfx.play('creak');
  }

  /** Texto de contagem para a reconstrução (null se intacta). */
  status() {
    if (!this.broken) return null;
    return Math.max(0, Math.ceil(this.timer));
  }

  dispose() {
    this.disposed = true;
    for (const r of this.ropes) r.dispose();
  }
}
