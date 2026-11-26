// Simulação isolada da ponte (sem render) para medir o erro das juntas.
import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();

function run({ lockZ = true, rotOnlyZ = true, iters = 10, N = 9, slack = 1.012, sag = 1.0, density = 2.6, spherical = false }) {
  const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
  world.timestep = 1 / 60;
  world.numSolverIterations = iters;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const x0 = -7, x1 = 7, span = 14, w = span / N, half = (w / 2) * slack, hs = 7;
  const planks = [];
  for (let i = 0; i < N; i++) {
    const cx = x0 + (i + 0.5) * w, t = cx / hs;
    const cy = -0.15 - sag * (1 - t * t);
    const ang = Math.atan((sag * 2 * cx) / (hs * hs));
    const d = RAPIER.RigidBodyDesc.dynamic().setTranslation(cx, cy, 0);
    if (lockZ) d.enabledTranslations(true, true, false);
    if (rotOnlyZ) d.enabledRotations(false, false, true);
    const b = world.createRigidBody(d);
    b.setRotation({ x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) }, true);
    world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.47, 0.15, 1.6).setDensity(density), b);
    planks.push(b);
  }
  const J = (a1, a2, b1, b2) => world.createImpulseJoint(spherical ? RAPIER.JointData.spherical(a1, a2) : RAPIER.JointData.revolute(a1, a2, { x: 0, y: 0, z: 1 }), b1, b2, true);
  J({ x: x0, y: -0.15, z: 0 }, { x: -half, y: 0, z: 0 }, fixed, planks[0]);
  for (let i = 1; i < N; i++) J({ x: half, y: 0, z: 0 }, { x: -half, y: 0, z: 0 }, planks[i - 1], planks[i]);
  J({ x: half, y: 0, z: 0 }, { x: x1, y: -0.15, z: 0 }, planks[N - 1], fixed);
  const pt = (b, lx) => { const t = b.translation(), r = b.rotation(); const a = 2 * Math.atan2(r.z, r.w); return [t.x + Math.cos(a) * lx, t.y + Math.sin(a) * lx]; };
  const err = () => {
    let m = 0;
    for (let i = 0; i < N - 1; i++) { const A = pt(planks[i], half), B = pt(planks[i + 1], -half); m = Math.max(m, Math.hypot(A[0] - B[0], A[1] - B[1])); }
    const L = pt(planks[0], -half); m = Math.max(m, Math.hypot(L[0] - x0, L[1] + 0.15));
    return m.toFixed(3);
  };
  const out = [err()];
  for (let s = 1; s <= 240; s++) { world.step(); if (s % 60 === 0) out.push(err()); }
  const ys = planks.map((p) => p.translation().y.toFixed(2)).join(',');
  world.free();
  return `${out.join(' ')}  | y: ${ys}`;
}

console.log('padrão            ', run({}));
console.log('sem travas        ', run({ lockZ: false, rotOnlyZ: false }));
console.log('só trava Z        ', run({ rotOnlyZ: false }));
console.log('esférica          ', run({ spherical: true }));
console.log('iters 30          ', run({ iters: 30 }));
console.log('slack 1.0         ', run({ slack: 1.0 }));
