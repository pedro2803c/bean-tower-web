import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from './Entity.js';
import { ENEMY_TYPES } from './EnemyTypes.js';
import { createBean, animateBean, BEAN_HEIGHT } from './BeanModel.js';
import { LAYOUT } from '../world/layout.js';
import { basic, geo } from '../core/materials.js';

const FACE_YAW = 0.75; // vira o rosto para a câmera enquanto anda para o lado

export class Enemy extends Entity {
  constructor(game, type, x) {
    super(game, 'enemy');
    const T = ENEMY_TYPES[type];
    this.type = type;
    this.T = T;
    this.hp = this.maxHp = T.hp;
    const s = T.scale;
    this.radius = 0.6 * s;
    this.height = BEAN_HEIGHT * s;
    this.halfH = Math.max(0.05, this.height / 2 - this.radius);

    const ph = game.physics;
    const body = ph.dynamicBody(x, this.height / 2 + 0.1, { rotate: false, angDamp: 0.8, canSleep: false });
    const col = ph.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.halfH, this.radius).setDensity(T.density).setFriction(0.25).setRestitution(0),
      body,
    );
    this.attach(body, col);
    this.mass = body.mass();

    this.parts = createBean({ color: T.color, eyeColor: T.eye, pupilColor: T.pupil, scale: s, kind: type });
    this.object = new THREE.Group();
    this.model = this.parts.root;
    this.model.position.y = -this.height / 2;
    this.model.rotation.y = FACE_YAW;
    this.object.add(this.model);
    this.hpBar = makeHpBar();
    this.hpBar.position.y = this.height / 2 + 0.55;
    this.object.add(this.hpBar);
    game.dynamicRoot.add(this.object);

    this.state = 'walk'; // walk | wait | attack | flee | dead
    this.mode = 'walk';
    this.dir = 1;
    this.stun = 0;
    this.slow = 0;
    this.attackCd = 0.4;
    this.hopCd = Math.random();
    this.flash = 0;
    this.t = Math.random() * 10;
    this.carry = 0;
    this.grounded = false;
    this.deadTime = 0;
    this.cause = null;
    this.stuckRef = x;
    this.stuckTime = 0;
    this.target = null;
    this.lastHitBy = null;
  }

  get x() { return this.body.translation().x; }

  fixedUpdate(dt) {
    if (!this.body) return;
    const p = this.body.translation();
    if (!this.alive) { this.deadFixed(dt, p); return; }

    // Perigos do cenário
    if (p.y < LAYOUT.killY) { this.die('lava'); return; }
    const { pit } = LAYOUT;
    if (p.x > pit.x0 && p.x < pit.x1 && p.y < pit.floorY + this.height * 0.5 + 0.45) { this.die('spikes'); return; }
    if (p.x < -40 || p.x > 40) { this.die('fora'); return; }

    const ph = this.game.physics;
    const v = this.body.linvel();
    this.stun -= dt; this.attackCd -= dt; this.hopCd -= dt; this.slow -= dt;

    const ground = ph.raycast(p.x, p.y, 0, -1, this.height / 2 + 0.22, this.body);
    this.grounded = !!ground && v.y < 4;

    if (this.stun > 0) { this.mode = 'air'; return; }

    const dir = this.state === 'flee' ? -1 : 1;
    this.dir = dir;
    let desired = this.T.speed * dir * (this.slow > 0 ? 0.45 : 1);
    let action = 'walk';
    this.target = null;

    // Chegou na torre?
    const tower = this.game.tower;
    if (dir > 0 && tower && tower.alive && p.x + this.radius >= tower.frontX - 0.35) {
      if (this.T.steal && this.game.energy >= 5 && this.carry === 0) {
        this.steal();
        return;
      }
      action = 'attack';
      this.target = tower;
    }

    // Obstáculo à frente
    if (action === 'walk') {
      const fh = ph.raycast(p.x, p.y - this.halfH * 0.4, dir, 0, this.radius + 0.45, this.body);
      const b = fh?.entity;
      if (b) {
        if (b.kind === 'enemy') {
          if (b.alive) desired *= 0.2; // fila
        } else if (b.attackable && b.alive) {
          if (this.T.jumper && b.kind !== 'tower' && this.grounded) { this.jump(dir, 10.5, 6); return; }
          action = 'attack';
          this.target = b;
        }
      }
    }

    // Buraco à frente? (lava, ponte quebrada, alçapão aberto)
    if (action === 'walk' && this.grounded) {
      const ax = p.x + dir * (this.radius + 0.75);
      // só conta como chão o que está quase no nível dos pés (alçapão caindo ou tábua solta = buraco)
      const gh = ph.raycast(ax, p.y, 0, -1, this.height / 2 + 0.9, this.body);
      if (!gh || gh.entity?.kind === 'enemy') {
        if (this.T.jumper && this.landingAhead(p, dir)) { this.jump(dir, 10.5, 6.2); return; }
        action = 'wait';
        desired = 0;
      }
    }

    // Saltador: pulinhos constantes (passa por cima de espinhos)
    if (this.T.jumper && action === 'walk' && this.grounded && this.hopCd <= 0) {
      const trapAhead = this.game.traps.some((t) => t.alive && (t.x - p.x) * dir > 0 && (t.x - p.x) * dir < 3.2);
      this.jump(dir, trapAhead ? 9.5 : 6.5, this.T.speed * 1.2);
      return;
    }

    if (action === 'attack') {
      desired = 0;
      if (this.attackCd <= 0 && this.target) {
        this.attackCd = this.T.attackRate;
        this.target.takeDamage(this.T.damage, this, 'melee');
        this.game.particles.sparks(p.x + dir * (this.radius + 0.3), p.y, 5);
      }
    }

    // Anti-travamento: se não avança andando, dá um pulo
    if (action === 'walk' && Math.abs(desired) > 0.5) {
      this.stuckTime += dt;
      if (Math.abs(p.x - this.stuckRef) > 0.6) { this.stuckRef = p.x; this.stuckTime = 0; }
      if (this.stuckTime > 2.5 && this.grounded) { this.stuckTime = 0; this.jump(dir, 9, 3); return; }
    } else {
      this.stuckRef = p.x; this.stuckTime = 0;
    }

    const k = this.grounded ? 1 - Math.exp(-14 * dt) : 1 - Math.exp(-1.5 * dt);
    this.body.setLinvel({ x: v.x + (desired - v.x) * k, y: v.y, z: 0 }, true);
    this.mode = !this.grounded ? 'air' : action === 'attack' ? 'attack' : action === 'wait' ? 'idle' : 'walk';
    this.state = this.state === 'flee' ? 'flee' : action;

    // Ladrão fugindo chegou à caverna
    if (this.state === 'flee' && p.x < LAYOUT.escapeX) this.game.onEnemyEscaped(this);
  }

  landingAhead(p, dir) {
    const ph = this.game.physics;
    for (const d of [2.6, 3.4, 4.2]) {
      const h = ph.raycast(p.x + dir * d, p.y + 1, 0, -1, this.height + 2.5, this.body);
      if (h && h.y > p.y - this.height / 2 - 0.8) return true;
    }
    return false;
  }

  jump(dir, vy, vx) {
    this.hopCd = 0.75 + Math.random() * 0.3;
    this.body.setLinvel({ x: dir * vx, y: vy, z: 0 }, true);
    this.mode = 'air';
    this.parts.rig.scale.set(1.15, 0.8, 1.15);
  }

  steal() {
    const amount = Math.min(this.T.steal, Math.floor(this.game.energy));
    this.game.energy -= amount;
    this.carry = amount;
    this.state = 'flee';
    this.game.sfx.play('steal');
    const p = this.body.translation();
    this.game.floater(`-${amount}⚡ roubado!`, p.x, p.y + 1.6, 'bad');
    if (this.parts.sack) this.parts.sack.scale.setScalar(1.6);
  }

  /** Empurrão físico (espirro, explosão). */
  push(ix, iy, stun = 0.8) {
    if (!this.body) return;
    const kb = this.T.knockback;
    this.body.applyImpulse({ x: ix * this.mass * kb, y: iy * this.mass * kb, z: 0 }, true);
    this.stun = Math.max(this.stun, stun * (kb < 0.5 ? 0.4 : 1));
  }

  takeDamage(amount, src, kind = 'hit') {
    if (!this.alive) return;
    amount = Math.round(amount);
    if (amount < 1) return;
    this.hp -= amount;
    this.flash = 0.15;
    this.lastHitBy = kind;
    const p = this.body.translation();
    this.game.floater(`-${amount}`, p.x, p.y + this.height * 0.6, 'dmg');
    this.game.particles.blood(p.x, p.y, this.T.color, Math.min(14, 3 + amount / 8));
    this.game.sfx.play('hit');
    if (kind === 'impact' && amount > 15) this.stun = Math.max(this.stun, 0.45);
    if (this.hp <= 0) this.die(kind === 'impact' ? 'esmagado' : kind);
  }

  die(cause) {
    if (!this.alive) return;
    this.alive = false;
    this.state = 'dead';
    this.cause = cause;
    this.deadTime = 0;
    this.hpBar.visible = false;
    this.game.onEnemyKilled(this, cause);
    if (!this.body) return;
    this.body.setEnabledRotations(false, false, true, true);
    this.body.applyTorqueImpulse({ x: 0, y: 0, z: (Math.random() - 0.5) * 3 * this.mass }, true);
    const p = this.body.translation();
    if (cause === 'lava') {
      this.parts.bodyMat.color.lerp(new THREE.Color('#3a1a10'), 0.6);
    } else if (cause === 'spikes') {
      this.game.particles.blood(p.x, p.y, this.T.color, 18);
      this.game.sfx.play('squish');
    } else {
      this.game.sfx.play('squish');
      if (cause === 'esmagado') this.parts.root.scale.y *= 0.6;
    }
  }

  deadFixed(dt, p) {
    this.deadTime += dt;
    if (this.cause === 'lava') {
      if (p.y < LAYOUT.lavaY + 0.4 && !this.sunk) {
        this.sunk = true;
        this.body.setGravityScale(0.08, true);
        this.body.setLinearDamping(4);
        this.game.particles.fire(p.x, LAYOUT.lavaY + 0.3, 24);
        this.game.particles.smoke(p.x, LAYOUT.lavaY + 0.5, 8);
        this.game.sfx.play('sizzle');
      }
      if (this.sunk && Math.random() < 0.3) this.game.particles.fire(p.x, LAYOUT.lavaY + 0.2, 1, 0.4);
      if (p.y < LAYOUT.lavaY - 1.8 || this.deadTime > 6) this.remove();
    } else if (this.deadTime > 1.5 || p.y < LAYOUT.removeY) {
      this.game.particles.dust(p.x, p.y, 12);
      this.game.particles.blood(p.x, p.y, this.T.color, 8);
      this.remove();
    }
  }

  update(dt) {
    if (!this.body) return;
    this.syncFromBody();
    this.t += dt;
    const targetYaw = this.dir > 0 ? FACE_YAW : -FACE_YAW;
    this.model.rotation.y += (targetYaw - this.model.rotation.y) * Math.min(1, dt * 8);
    // squash & stretch de volta ao normal
    this.parts.rig.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 8));
    if (this.alive) animateBean(this.parts, this.t, this.mode, this.T.speed / 3.2);
    this.flash = Math.max(0, this.flash - dt);
    this.parts.bodyMat.emissive.setScalar(this.flash > 0 ? 0.9 : 0);
    if (this.carry > 0 && this.parts.sack) this.parts.sack.rotation.y += dt * 4;

    const ratio = Math.max(0, this.hp / this.maxHp);
    this.hpBar.visible = this.alive && ratio < 1;
    if (this.hpBar.visible) {
      this.hpBar.quaternion.copy(this.object.quaternion).invert();
      const fill = this.hpBar.userData.fill;
      fill.scale.x = Math.max(0.001, ratio * 1.2);
      fill.material = basic(ratio > 0.5 ? '#6ee75a' : ratio > 0.25 ? '#ffd23c' : '#ff4a3a');
    }
  }
}

function makeHpBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(geo('hp-bg', () => new THREE.PlaneGeometry(1.32, 0.24)), basic('#1a0a14'));
  const fillGeo = geo('hp-fill', () => new THREE.PlaneGeometry(1, 0.14).translate(0.5, 0, 0));
  const fill = new THREE.Mesh(fillGeo, basic('#6ee75a'));
  fill.position.set(-0.6, 0, 0.01);
  g.add(bg, fill);
  g.userData.fill = fill;
  g.visible = false;
  g.renderOrder = 5;
  return g;
}
