import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from './Entity.js';
import { ownMat } from '../core/materials.js';
import { LAYOUT } from '../world/layout.js';
import { ROCK_DRAW, ROCK_IMPACT } from '../config/gameplay.js';
import { triangulate, convexPieces } from '../systems/RockShape.js';

const COLORS = ['#8d8479', '#7a7067', '#9a8f80'];

/**
 * Pedra criada a partir do desenho do jogador.
 * - Malha: contorno extrudado em Z, com chanfro low-poly (formato preservado).
 * - Física: corpo dinâmico Rapier com um colisor convexo por peça do contorno
 *   (massa e inércia calculadas pelo Rapier a partir do volume real × densidade).
 * - Fica "segurada" (cinemática) na âncora até o lançamento por impulso.
 */
export class DrawnRock extends Entity {
  constructor(game, outline, stats, x, y) {
    super(game, 'rock');
    this.outline = outline;
    this.stats = stats;
    this.held = true;
    this.launched = false;
    const ph = game.physics;
    const half = stats.thickness / 2;

    const body = ph.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, 0).setCcdEnabled(true).setAngularDamping(0.4),
    );
    const tris = triangulate(outline);
    this.pieces = convexPieces(outline, tris);
    this.colliders = [];
    for (const piece of this.pieces) {
      const v = new Float32Array(piece.length * 6);
      piece.forEach((idx, k) => {
        const p = outline[idx];
        v.set([p.x, p.y, -half, p.x, p.y, half], k * 6);
      });
      const desc = RAPIER.ColliderDesc.convexHull(v);
      if (!desc) continue;
      desc.setDensity(ROCK_DRAW.density).setFriction(ROCK_DRAW.friction).setRestitution(ROCK_DRAW.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const col = ph.world.createCollider(desc, body);
      this.colliders.push(col);
      ph.register(col, this);
    }
    this.body = body;
    this.collider = this.colliders[0] || null;

    // malha
    const shape = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y)));
    const bevel = Math.min(half * 0.45, Math.sqrt(stats.area) * 0.12);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: stats.thickness - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8,
      bevelSegments: 1, curveSegments: 1, steps: 1,
    });
    g.translate(0, 0, -(stats.thickness - bevel * 2) / 2);
    g.computeVertexNormals();
    this.color = COLORS[(Math.random() * COLORS.length) | 0];
    this.mat = ownMat(this.color);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.object = new THREE.Group();
    this.object.add(this.mesh);
    this.object.position.set(x, y, 0);
    game.dynamicRoot.add(this.object);

    this.impact = { minSpeed: ROCK_IMPACT.minSpeed, mode: 'energy', k: ROCK_IMPACT.energyToDamage, max: ROCK_IMPACT.maxDamage };
    this.attackable = true;
    this.hp = 25 * Math.max(1, stats.mass / 3.3);
    this.rest = 0;
    this.life = 7;
    this.age = 0;
    this.radius = Math.sqrt(stats.area / Math.PI);
  }

  /** Massa real calculada pelo Rapier. */
  mass() { return this.body ? this.body.mass() : this.stats.mass; }

  /**
   * Converte para corpo dinâmico travado no plano e agenda um impulso físico real.
   * O Rapier só recalcula massa/inércia efetivas dentro do passo de simulação; por isso o
   * impulso é aplicado no passo seguinte (gravidade desligada só nesse 1/60 s).
   */
  launch(ix, iy, spin = 0) {
    if (!this.body || this.launched) return;
    const b = this.body;
    b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.setEnabledTranslations(true, true, false, true);
    b.setEnabledRotations(false, false, true, true);
    b.setGravityScale(0, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.pendingImpulse = { x: ix, y: iy, spin, steps: 0 };
    this.held = false;
    this.launched = true;
  }

  applyPendingImpulse() {
    const j = this.pendingImpulse;
    if (!j) return false;
    if (j.steps++ < 1) return true; // espera um passo para a massa efetiva valer
    const b = this.body;
    b.setLinvel({ x: 0, y: 0, z: 0 }, false);
    b.applyImpulse({ x: j.x, y: j.y, z: 0 }, true);
    b.applyTorqueImpulse({ x: 0, y: 0, z: j.spin }, true);
    b.setGravityScale(1, true);
    this.launchInfo = { impulse: Math.hypot(j.x, j.y), mass: b.mass(), v: b.linvel() };
    this.pendingImpulse = null;
    return false;
  }

  /** Move a pedra segurada (cinemática) — usado para o leve balanço na mão do Rei. */
  holdAt(x, y, angle = 0) {
    if (!this.held || !this.body) return;
    this.body.setNextKinematicTranslation({ x, y, z: 0 });
    this.body.setNextKinematicRotation({ x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) });
  }

  onCollide(other) {
    if (!this.launched) return;
    const sp = Math.hypot(this.pv.x, this.pv.y);
    if (sp > 6 && (other?.kind === 'ground' || other?.kind === 'plank' || other?.kind === 'door')) {
      const p = this.body.translation();
      this.game.particles.dust(p.x, p.y - this.radius, Math.min(14, sp));
      this.game.sfx.play('thud', sp / 18);
      if (sp > 12) this.game.shake(Math.min(0.5, this.radius * sp * 0.012));
    }
  }

  takeDamage(amount) {
    if (!this.alive || this.held) return;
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

  destroyNow() {
    for (const c of this.colliders) this.game.physics.unregister(c);
    super.destroyNow();
  }

  fixedUpdate(dt) {
    if (!this.body || this.held) return;
    if (this.applyPendingImpulse()) return;
    const p = this.body.translation();
    if (p.y < LAYOUT.lavaY + 0.2 || p.y < LAYOUT.removeY) {
      this.game.particles.fire(p.x, LAYOUT.lavaY + 0.3, 10);
      this.game.sfx.play('sizzle');
      this.remove();
      return;
    }
    this.age += dt;
    const v = this.body.linvel();
    if (Math.hypot(v.x, v.y) < 0.6) this.rest += dt; else this.rest = 0;
    if (this.rest > this.life || this.age > 25) this.crumble();
  }

  update() { this.syncFromBody(); }
}
