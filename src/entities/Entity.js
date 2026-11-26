import { disposeTree } from '../core/materials.js';

/** Base para tudo que tem corpo físico e/ou objeto 3D. */
export class Entity {
  constructor(game, kind) {
    this.game = game;
    this.kind = kind;
    this.alive = true;
    this.removed = false;
    this.body = null;
    this.collider = null;
    this.object = null;
    this.pv = { x: 0, y: 0, z: 0 }; // velocidade antes do passo de física (para dano por impacto)
    this.impact = null; // { minSpeed, mult } se causa dano ao colidir
    this.attackable = false; // inimigos atacam quando bloqueados por isto
    game.entities.push(this);
  }

  attach(body, collider) {
    this.body = body;
    this.collider = collider;
    if (collider) this.game.physics.register(collider, this);
  }

  pos() { return this.body ? this.body.translation() : this.object.position; }

  syncFromBody() {
    if (!this.body || !this.object) return;
    const t = this.body.translation();
    const r = this.body.rotation();
    this.object.position.set(t.x, t.y, t.z);
    this.object.quaternion.set(r.x, r.y, r.z, r.w);
  }

  fixedUpdate() {}
  update() {}

  /** Remoção adiada para o fim do frame (seguro durante eventos de colisão). */
  remove() {
    if (this.removed) return;
    this.removed = true;
    this.alive = false;
    this.game.queueRemove(this);
  }

  destroyNow() {
    if (this.body) this.game.physics.removeBody(this.body);
    this.body = null;
    this.collider = null;
    if (this.object) {
      this.object.parent?.remove(this.object);
      disposeTree(this.object);
    }
    this.onRemoved?.();
  }
}
