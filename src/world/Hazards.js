import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from '../entities/Entity.js';
import { Boulder } from '../entities/Props.js';
import { Rope } from './Rope.js';
import { mat, geo } from '../core/materials.js';
import { LAYOUT } from './layout.js';

const _q = new THREE.Quaternion();

/** Pedregulho pendurado: corte a corda e ele esmaga quem estiver embaixo. Reaparece depois. */
export class HangingBoulder {
  constructor(game, cfg) {
    this.game = game;
    this.cfg = cfg;
    this.anchor = new THREE.Vector3(cfg.anchor[0], cfg.anchor[1], 0);
    this.top = new THREE.Vector3();
    this.timer = 0;
    this.rope = new Rope(game, () => this.anchor, () => this.topPoint(), () => this.drop(), { radius: 0.09 });
    this.spawn();
  }

  topPoint() {
    const b = this.boulder;
    if (!b || !b.body || !b.hanging) return null;
    const t = b.body.translation();
    const r = b.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    return this.top.set(0, this.cfg.radius * 0.8, 0).applyQuaternion(_q).add(t);
  }

  spawn() {
    const { anchor, rope, radius } = this.cfg;
    const y = anchor[1] - rope - radius * 0.8;
    this.boulder = new Boulder(this.game, anchor[0], y, radius);
    this.joint = this.game.physics.world.createImpulseJoint(
      RAPIER.JointData.rope(rope, { x: anchor[0], y: anchor[1], z: 0 }, { x: 0, y: radius * 0.8, z: 0 }),
      this.game.physics.fixedBody, this.boulder.body, true,
    );
    this.rope.restore();
    this.game.particles.dust(anchor[0], y, 10);
  }

  drop() {
    if (this.joint && this.joint.isValid()) this.game.physics.world.removeImpulseJoint(this.joint, true);
    this.joint = null;
    if (this.boulder) {
      this.boulder.hanging = false;
      if (this.boulder.body) {
        this.game.physics.makePlanar(this.boulder.body);
        this.boulder.body.wakeUp();
      }
    }
    this.timer = this.cfg.respawn;
  }

  update(dt) {
    // Se o pedregulho pendurado for destruído (explosão), a corda some e ele reaparece depois
    if (this.rope.alive && (!this.boulder || this.boulder.removed)) {
      this.rope.kill();
      this.joint = null;
      this.timer = this.cfg.respawn;
    }
    this.rope.update();
    if (!this.rope.alive) {
      this.timer -= dt;
      if (this.timer <= 0) this.spawn();
    }
  }

  /** Segundos até reaparecer (null se pendurado). */
  status() { return this.rope.alive ? null : Math.max(0, Math.ceil(this.timer)); }
}

/** Alçapão sobre o fosso de espinhos, segurado por uma corda. */
class Door extends Entity {
  constructor(game, x, y, hw) {
    super(game, 'door');
    const ph = game.physics;
    const body = ph.dynamicBody(x, y, { angDamp: 0.5, canSleep: true, planar: false });
    // não colide com o terreno (grupo 1), só com feijões e objetos
    const groups = (0x0004 << 16) | 0xfffe;
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hw, 0.15, 1.6).setDensity(1.5).setFriction(1.0).setCollisionGroups(groups),
      body,
    );
    this.attach(body, col);
    this.object = new THREE.Group();
    const board = new THREE.Mesh(geo('door-board', () => new THREE.BoxGeometry(hw * 2, 0.3, 3.2)), mat('#8b5a2b'));
    board.castShadow = true; board.receiveShadow = true;
    this.object.add(board);
    for (const xs of [-0.9, 0, 0.9]) {
      const strip = new THREE.Mesh(geo('door-strip', () => new THREE.BoxGeometry(0.12, 0.32, 3.22)), mat('#4b3020'));
      strip.position.x = xs * hw;
      this.object.add(strip);
    }
    const ring = new THREE.Mesh(geo('door-ring', () => new THREE.TorusGeometry(0.18, 0.04, 4, 8)), mat('#555', { metalness: 0.5 }));
    ring.position.set(hw - 0.15, 0.18, 1.5);
    this.object.add(ring);
    game.dynamicRoot.add(this.object);
  }

  update() { this.syncFromBody(); }
}

export class Trapdoor {
  constructor(game) {
    this.game = game;
    const { pit, trapdoor } = LAYOUT;
    this.hw = (pit.x1 - pit.x0 - 0.1) / 2;
    this.center = new THREE.Vector3(pit.x0 + this.hw + 0.02, -0.15, 0);
    this.post = new THREE.Vector3(trapdoor.postX, trapdoor.postTop, 0);
    this.endLocal = new THREE.Vector3(this.hw - 0.1, 0.15, 0);
    this.end = new THREE.Vector3();
    this.timer = 0;
    this.rope = new Rope(game, () => this.post, () => this.endPoint(), () => this.open(), { radius: 0.085 });
    this.build();
  }

  endPoint() {
    const b = this.door?.body;
    if (!b) return null;
    const t = b.translation();
    const r = b.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    return this.end.copy(this.endLocal).applyQuaternion(_q).add(t);
  }

  build() {
    const ph = this.game.physics;
    const { pit } = LAYOUT;
    this.door = new Door(this.game, this.center.x, this.center.y, this.hw);
    const b = this.door.body;
    this.hinge = ph.world.createImpulseJoint(
      RAPIER.JointData.revolute({ x: pit.x0, y: 0, z: 0 }, { x: pit.x0 - this.center.x, y: 0.15, z: 0 }, { x: 0, y: 0, z: 1 }),
      ph.fixedBody, b, true,
    );
    const endW = this.endLocal.clone().add(this.center);
    const len = endW.distanceTo(this.post);
    this.ropeJoint = ph.world.createImpulseJoint(
      RAPIER.JointData.rope(len, { x: this.post.x, y: this.post.y, z: 0 }, { x: this.endLocal.x, y: this.endLocal.y, z: 0 }),
      ph.fixedBody, b, true,
    );
    this.rope.restore();
    this.isOpen = false;
  }

  open() {
    if (this.ropeJoint && this.ropeJoint.isValid()) this.game.physics.world.removeImpulseJoint(this.ropeJoint, true);
    this.ropeJoint = null;
    this.door?.body?.wakeUp();
    this.isOpen = true;
    this.timer = LAYOUT.trapdoor.reset;
    this.game.sfx.play('creak');
  }

  update(dt) {
    this.rope.update();
    if (!this.isOpen) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      // fecha: recria a porta na posição original
      this.door.remove();
      this.game.flushRemovals();
      this.build();
      this.game.sfx.play('creak');
    }
  }

  status() { return this.isOpen ? Math.max(0, Math.ceil(this.timer)) : null; }
}
