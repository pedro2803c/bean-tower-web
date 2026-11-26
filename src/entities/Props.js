import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from './Entity.js';
import { mat, geo, ownMat } from '../core/materials.js';
import { LAYOUT } from '../world/layout.js';

const EV = () => RAPIER.ActiveEvents.COLLISION_EVENTS;

function rockGeometry(variant) {
  return geo(`rock-${variant}`, () => {
    const g = new THREE.IcosahedronGeometry(1, 0);
    const p = g.attributes.position;
    // deformação determinística por variante (vértices duplicados recebem o mesmo deslocamento)
    const seed = variant * 13.37;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * 4.1 + seed) * Math.cos(y * 3.3 - seed) * Math.sin(z * 5.7 + seed * 0.5);
      const k = 1 + n * 0.22;
      p.setXYZ(i, x * k, y * k * 0.9, z * k);
    }
    g.computeVertexNormals();
    return g;
  });
}

/** Pedra com física (ferramenta Pedra, pedras suspensas, entulho do vulcão). */
export class Rock extends Entity {
  constructor(game, x, y, radius = 0.6, { vx = 0, vy = 0, spin = 0, color = null, density = 3, hp = 25, life = 7, planar = true } = {}) {
    super(game, 'rock');
    const ph = game.physics;
    const body = ph.dynamicBody(x, y, { ccd: true, angDamp: 0.4, planar });
    body.setLinvel({ x: vx, y: vy, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: spin }, true);
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.ball(radius).setDensity(density).setFriction(0.8).setRestitution(0.15).setActiveEvents(EV()),
      body,
    );
    this.attach(body, col);
    this.radius = radius;
    const c = color || ['#8d8479', '#7a7067', '#9a8f80'][(Math.random() * 3) | 0];
    this.mesh = new THREE.Mesh(rockGeometry((Math.random() * 3) | 0), mat(c));
    this.mesh.scale.setScalar(radius);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.object = new THREE.Group();
    this.object.add(this.mesh);
    game.dynamicRoot.add(this.object);
    this.impact = { minSpeed: 4, mult: 1.0 };
    this.attackable = true;
    this.hp = hp;
    this.rest = 0;
    this.life = life; // segundos parada antes de se desfazer
    this.age = 0;
    this.color = c;
  }

  onCollide(other) {
    const sp = Math.hypot(this.pv.x, this.pv.y);
    if (sp > 6 && (other?.kind === 'ground' || other?.kind === 'plank' || other?.kind === 'door')) {
      const p = this.body.translation();
      this.game.particles.dust(p.x, p.y - this.radius, Math.min(14, sp));
      this.game.sfx.play('thud', sp / 18);
      if (sp > 12) this.game.shake(Math.min(0.5, this.radius * sp * 0.012));
    }
  }

  takeDamage(amount) {
    if (!this.alive) return;
    this.hp -= amount;
    if (this.hp <= 0) this.crumble();
  }

  crumble() {
    if (!this.alive) return;
    const p = this.body.translation();
    this.game.particles.chunks(p.x, p.y, [this.color, '#5f574f'], Math.round(6 + this.radius * 8));
    this.game.particles.dust(p.x, p.y, 8);
    this.remove();
  }

  fixedUpdate(dt) {
    if (!this.body) return;
    const p = this.body.translation();
    if (p.y < LAYOUT.lavaY + 0.2) {
      this.game.particles.fire(p.x, LAYOUT.lavaY + 0.3, 10);
      this.game.sfx.play('sizzle');
      this.remove();
      return;
    }
    this.age += dt;
    const v = this.body.linvel();
    if (Math.hypot(v.x, v.y) < 0.6 && !this.hanging) this.rest += dt; else this.rest = 0;
    if (this.rest > this.life || this.age > 25) this.crumble();
  }

  update() { this.syncFromBody(); }
}

/** Pedregulho grande que fica pendurado numa corda. */
export class Boulder extends Rock {
  constructor(game, x, y, radius) {
    // livre de travas enquanto pendurado (travas quebram a junta de corda); travado ao cair
    super(game, x, y, radius, { density: 2.4, hp: 90, life: 5, color: '#6f6a73', planar: false });
    this.kind = 'boulder';
    this.impact = { minSpeed: 4, mult: 1.0 };
    this.hanging = true;
    // faixa de corda amarrada no topo
    const band = new THREE.Mesh(geo('boulder-band', () => new THREE.TorusGeometry(1.0, 0.09, 4, 12)), mat('#b48a52'));
    band.rotation.x = Math.PI / 2;
    band.position.y = radius * 0.55;
    band.scale.setScalar(radius * 0.82);
    this.object.add(band);
  }
}

/** Caixote de madeira destrutível (barricada). */
export class Crate extends Entity {
  constructor(game, x, y, size = 1.2) {
    super(game, 'crate');
    const ph = game.physics;
    const h = size / 2;
    const body = ph.dynamicBody(x, y, { angDamp: 0.5 });
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.cuboid(h, h, h * 1.3).setDensity(0.7).setFriction(0.9).setActiveEvents(EV()),
      body,
    );
    this.attach(body, col);
    this.object = new THREE.Group();
    this.mat = ownMat('#c98d4a');
    const box = new THREE.Mesh(geo('crate-box', () => new THREE.BoxGeometry(1, 1, 1.3)), this.mat);
    box.scale.setScalar(size);
    box.castShadow = true; box.receiveShadow = true;
    this.object.add(box);
    const plankMat = mat('#8a5526');
    for (const zs of [1, -1]) {
      for (const r of [0.75, -0.75]) {
        const p = new THREE.Mesh(geo('crate-diag', () => new THREE.BoxGeometry(1.25, 0.16, 0.06)), plankMat);
        p.scale.setScalar(size);
        p.rotation.z = r;
        p.position.z = zs * size * 0.66;
        this.object.add(p);
      }
    }
    game.dynamicRoot.add(this.object);
    this.hp = this.maxHp = 45;
    this.attackable = true;
    this.impactResist = 0.5;
    this.impact = { minSpeed: 7, mult: 0.6 };
    this.flash = 0;
  }

  takeDamage(amount, src, kind) {
    if (!this.alive) return;
    this.hp -= amount;
    this.flash = 0.12;
    if (kind === 'melee') this.game.sfx.play('hit');
    if (this.hp <= 0) {
      const p = this.body.translation();
      this.game.particles.chunks(p.x, p.y, ['#c98d4a', '#8a5526', '#e0b070'], 16);
      this.game.particles.dust(p.x, p.y, 8);
      this.game.sfx.play('thud', 0.8);
      this.remove();
    }
  }

  fixedUpdate() {
    if (this.body && this.body.translation().y < LAYOUT.removeY) this.remove();
  }

  update(dt) {
    this.syncFromBody();
    this.flash = Math.max(0, this.flash - dt);
    const dmg = 1 - this.hp / this.maxHp;
    this.mat.color.set('#c98d4a').lerp(new THREE.Color('#5a3a1e'), dmg * 0.6);
    this.mat.emissive.setScalar(this.flash > 0 ? 0.6 : 0);
  }
}

/** Barril de pólvora: explode com impacto ou ataques. */
export class Barrel extends Entity {
  constructor(game, x, y) {
    super(game, 'barrel');
    const ph = game.physics;
    const body = ph.dynamicBody(x, y, { angDamp: 0.3 });
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.cylinder(0.65, 0.5).setDensity(0.8).setFriction(0.7).setActiveEvents(EV()),
      body,
    );
    this.attach(body, col);
    this.object = new THREE.Group();
    this.mat = ownMat('#c8321e');
    const drum = new THREE.Mesh(geo('barrel', () => new THREE.CylinderGeometry(0.5, 0.5, 1.3, 9)), this.mat);
    drum.castShadow = true;
    this.object.add(drum);
    for (const yy of [-0.42, 0.42]) {
      const band = new THREE.Mesh(geo('barrel-band', () => new THREE.TorusGeometry(0.51, 0.05, 4, 10)), mat('#3a3a40', { metalness: 0.5 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = yy;
      this.object.add(band);
    }
    const sign = new THREE.Mesh(geo('barrel-sign', () => new THREE.CircleGeometry(0.22, 6)), mat('#ffd23c', { emissive: '#ff9a00', emissiveIntensity: 0.35 }));
    sign.position.set(0, 0, 0.51);
    this.object.add(sign);
    const fuse = new THREE.Mesh(geo('fuse', () => new THREE.CylinderGeometry(0.03, 0.03, 0.3, 4)), mat('#222'));
    fuse.position.set(0.15, 0.78, 0); fuse.rotation.z = -0.4;
    this.object.add(fuse);
    game.dynamicRoot.add(this.object);
    this.hp = 6;
    this.attackable = false; // inimigos empurram, não atacam — quem detona é o jogador
    this.impact = { minSpeed: 8, mult: 0.5 };
    this.fuseTime = -1;
    this.t = Math.random() * 5;
  }

  onCollide() {
    // queda ou arremesso forte detona o barril
    if (!this.alive || this.fuseTime >= 0) return;
    if (Math.hypot(this.pv.x, this.pv.y) > 9) this.fuseTime = 0.02;
  }

  takeDamage(amount, src, kind) {
    if (!this.alive || this.fuseTime >= 0) return;
    this.hp -= amount;
    if (this.hp <= 0) this.fuseTime = kind === 'explosion' ? 0.12 : 0.02;
  }

  fixedUpdate(dt) {
    if (!this.body) return;
    const p = this.body.translation();
    if (p.y < LAYOUT.lavaY + 0.3 && this.fuseTime < 0) this.fuseTime = 0;
    if (this.fuseTime >= 0) {
      this.fuseTime -= dt;
      if (this.fuseTime <= 0) {
        this.remove();
        this.game.explode(p.x, p.y, { radius: 5.2, damage: 90, impulse: 15, source: this });
      }
    }
  }

  update(dt) {
    this.syncFromBody();
    this.t += dt;
    this.mat.emissive.set('#ff3300').multiplyScalar(this.fuseTime >= 0 ? 1 : 0.06 + Math.sin(this.t * 3) * 0.04);
  }
}

/** Bomba de lava cuspida pelo vulcão. */
export class LavaBomb extends Entity {
  constructor(game, x, y, vx, vy) {
    super(game, 'bomb');
    const ph = game.physics;
    const body = ph.dynamicBody(x, y, { ccd: true });
    body.setLinvel({ x: vx, y: vy, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 4 }, true);
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.ball(0.6).setDensity(4).setActiveEvents(EV()),
      body,
    );
    this.attach(body, col);
    this.object = new THREE.Mesh(rockGeometry(1), mat('#ff6a1a', { emissive: '#ff4a00', emissiveIntensity: 1.2 }));
    this.object.scale.setScalar(0.6);
    game.dynamicRoot.add(this.object);
    this.impact = { minSpeed: 3, mult: 0.8 };
  }

  onCollide(other) {
    if (!this.alive || other?.kind === 'bomb') return;
    const p = this.body.translation();
    this.remove();
    this.game.explode(p.x, p.y, { radius: 2.8, damage: 45, impulse: 7, source: this, fire: true, small: true });
  }

  fixedUpdate() {
    if (!this.body) return;
    const p = this.body.translation();
    if (p.y < LAYOUT.lavaY) this.remove();
  }

  update() {
    this.syncFromBody();
    const p = this.object.position;
    this.game.particles.emit(p.x, p.y, { pool: 'glow', count: 1, speed: 1, colors: ['#ffb02e', '#ff5a12'], size: [0.25, 0.45], life: [0.3, 0.5], gravity: -2, floor: false, grow: true });
  }
}
