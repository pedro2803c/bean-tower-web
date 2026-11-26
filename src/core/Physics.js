import RAPIER from '@dimforge/rapier3d-compat';

export { RAPIER };

let ready = null;
export function initPhysics() {
  if (!ready) ready = RAPIER.init();
  return ready;
}

export const STEP = 1 / 60;
const ZERO = { x: 0, y: 0, z: 0 };

/**
 * Wrapper do mundo Rapier. Todos os corpos dinâmicos ficam no plano z = 0
 * (translação Z travada, rotação só no eixo Z): física 3D real em um corredor lateral.
 */
export class Physics {
  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 10;
    this.events = new RAPIER.EventQueue(true);
    this.byCollider = new Map(); // collider handle -> entidade
    this.fixedBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  register(collider, entity) { this.byCollider.set(collider.handle, entity); }
  unregister(collider) { if (collider) this.byCollider.delete(collider.handle); }
  entityOf(handle) { return this.byCollider.get(handle); }

  /**
   * Corpo dinâmico. planar=true trava Z e as rotações X/Y (corredor lateral).
   * ATENÇÃO: no Rapier 0.21 travas de eixo quebram juntas — corpos presos por juntas
   * (tábuas, alçapão, pedregulho pendurado) usam planar=false; as juntas já os mantêm no plano.
   */
  dynamicBody(x, y, { rotate = true, ccd = false, linDamp = 0, angDamp = 0.2, canSleep = true, planar = true } = {}) {
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, 0)
      .setLinearDamping(linDamp)
      .setAngularDamping(angDamp)
      .setCanSleep(canSleep)
      .setCcdEnabled(ccd);
    if (planar) {
      desc.enabledTranslations(true, true, false);
      if (rotate) desc.enabledRotations(false, false, true);
      else desc.lockRotations();
    }
    return this.world.createRigidBody(desc);
  }

  /** Trava no plano um corpo que estava livre (ex.: pedregulho depois que a corda é cortada). */
  makePlanar(body) {
    const t = body.translation();
    body.setTranslation({ x: t.x, y: t.y, z: 0 }, false);
    const r = body.rotation();
    const a = 2 * Math.atan2(r.z, r.w);
    body.setRotation({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }, false);
    const v = body.linvel();
    body.setLinvel({ x: v.x, y: v.y, z: 0 }, false);
    const w = body.angvel();
    body.setAngvel({ x: 0, y: 0, z: w.z }, false);
    body.setEnabledTranslations(true, true, false, true);
    body.setEnabledRotations(false, false, true, true);
  }

  fixedCollider(desc, x, y, z = 0, entity = null) {
    desc.setTranslation(x, y, z);
    const c = this.world.createCollider(desc, this.fixedBody);
    if (entity) this.register(c, entity);
    return c;
  }

  removeBody(body) {
    if (!body || !body.isValid()) return;
    for (let i = 0; i < body.numColliders(); i++) this.unregister(body.collider(i));
    this.world.removeRigidBody(body);
  }

  raycast(ox, oy, dx, dy, maxToi, excludeBody, predicate) {
    const ray = new RAPIER.Ray({ x: ox, y: oy, z: 0 }, { x: dx, y: dy, z: 0 });
    const hit = this.world.castRay(
      ray, maxToi, true,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined, undefined, excludeBody,
      predicate,
    );
    if (!hit) return null;
    return {
      toi: hit.timeOfImpact,
      x: ox + dx * hit.timeOfImpact,
      y: oy + dy * hit.timeOfImpact,
      collider: hit.collider,
      entity: this.byCollider.get(hit.collider.handle) || null,
    };
  }

  step(onCollision) {
    this.world.step(this.events);
    this.events.drainCollisionEvents((h1, h2, started) => {
      if (started) onCollision(h1, h2);
    });
  }

  free() {
    this.byCollider.clear();
    this.events.free();
    this.world.free();
  }
}

export { ZERO };
