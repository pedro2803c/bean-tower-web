import * as THREE from 'three';
import { mat, ownMat, geo, shade } from '../core/materials.js';

// Perfil (raio, altura) do corpo de feijão. Altura total ~2.02 na escala 1.
const PROFILE = [
  [0, 0], [0.32, 0.03], [0.52, 0.13], [0.63, 0.33], [0.67, 0.6], [0.66, 0.9],
  [0.61, 1.2], [0.56, 1.45], [0.48, 1.7], [0.34, 1.9], [0.15, 1.99], [0, 2.02],
];
export const BEAN_HEIGHT = 2.02;

export function profileRadius(y) {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r1, y1] = PROFILE[i];
    if (y <= y1) {
      const [r0, y0] = PROFILE[i - 1];
      const t = (y - y0) / (y1 - y0 || 1);
      return r0 + (r1 - r0) * t;
    }
  }
  return 0;
}

/** Ponto na superfície do feijão: altura y, ângulo a (0 = frente +Z), deslocamento para fora. */
function surf(y, a = 0, out = 0) {
  const r = profileRadius(y) + out;
  return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
}

function beanGeometry() {
  return geo('bean-body', () => {
    const pts = PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 11);
    // Leve "barriga" para frente e costas curvadas — formato de feijão.
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const z = p.getZ(i);
      const bend = Math.sin((y / BEAN_HEIGHT) * Math.PI);
      p.setZ(i, z + bend * 0.08 - (z < 0 ? bend * 0.05 : 0));
    }
    g.computeVertexNormals();
    return g;
  });
}

const G = {
  eye: () => geo('eye', () => new THREE.SphereGeometry(0.17, 8, 6)),
  pupil: () => geo('pupil', () => new THREE.SphereGeometry(0.07, 6, 4)),
  lid: () => geo('lid', () => new THREE.SphereGeometry(0.185, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)),
  brow: () => geo('brow', () => new THREE.BoxGeometry(0.36, 0.085, 0.12)),
  noseBulb: () => geo('nose-bulb', () => new THREE.IcosahedronGeometry(0.3, 1)),
  noseBridge: () => geo('nose-bridge', () => new THREE.SphereGeometry(0.19, 7, 5)),
  nostril: () => geo('nostril', () => new THREE.SphereGeometry(0.06, 5, 4)),
  grin: () => geo('grin', () => new THREE.TorusGeometry(0.3, 0.05, 4, 12, Math.PI)),
  mouth: () => geo('mouth', () => new THREE.CircleGeometry(0.3, 12, Math.PI, Math.PI)),
  tooth: () => geo('tooth', () => new THREE.ConeGeometry(0.045, 0.11, 4)),
  foot: () => geo('foot', () => new THREE.SphereGeometry(0.24, 7, 5)),
  arm: () => geo('arm', () => new THREE.CapsuleGeometry(0.09, 0.3, 3, 6)),
  hand: () => geo('hand', () => new THREE.SphereGeometry(0.12, 6, 5)),
};

/**
 * Cria um feijão low-poly com nariz enorme, olhos ameaçadores e sorriso perverso.
 * Origem nos pés; frente do rosto = +Z local.
 */
export function createBean({
  color = '#c4553a', eyeColor = '#fff3b0', pupilColor = '#c81414', noseColor = null,
  scale = 1, kind = 'guerreiro',
} = {}) {
  const root = new THREE.Group();
  const rig = new THREE.Group(); // squash/bob
  root.add(rig);
  root.scale.setScalar(scale);

  const bodyMat = ownMat(color, { roughness: 0.7 });
  const darkMat = mat(shade(color, -0.16), { roughness: 0.8 });
  const body = new THREE.Mesh(beanGeometry(), bodyMat);
  body.castShadow = true;
  rig.add(body);

  // --- Olhos semicerrados com pálpebras e sobrancelhas inclinadas (cara de malvado)
  const eyes = [];
  for (const side of [-1, 1]) {
    const a = side * 0.37;
    const p = surf(1.5, a, -0.05);
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const tan = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));

    const eye = new THREE.Mesh(G.eye(), mat(eyeColor, { roughness: 0.35 }));
    eye.position.copy(p);
    eye.scale.set(1, 0.9, 0.75);
    rig.add(eye);

    const pupil = new THREE.Mesh(G.pupil(), mat(pupilColor, { roughness: 0.3, emissive: pupilColor, emissiveIntensity: 0.35 }));
    pupil.position.copy(p).addScaledVector(n, 0.12).addScaledVector(tan, -side * 0.045);
    pupil.position.y -= 0.035;
    rig.add(pupil);

    const lid = new THREE.Mesh(G.lid(), darkMat);
    lid.position.copy(p);
    lid.rotation.order = 'YXZ';
    lid.rotation.set(0.55, a, side * 0.42);
    lid.scale.set(1.02, 1, 0.85);
    rig.add(lid);

    const brow = new THREE.Mesh(G.brow(), mat('#2a1418'));
    brow.position.copy(p).addScaledVector(n, 0.1);
    brow.position.y += 0.17;
    brow.rotation.order = 'YXZ';
    brow.rotation.set(0, a, side * 0.5);
    rig.add(brow);
    eyes.push({ eye, pupil, lid, brow });
  }

  // --- Nariz grande e exagerado (curvado para baixo)
  const nColor = noseColor || shade(color, 0.04, 0.12);
  const noseMat = mat(nColor, { roughness: 0.6 });
  const nose = new THREE.Group();
  const bridge = new THREE.Mesh(G.noseBridge(), noseMat);
  bridge.position.copy(surf(1.36, 0, 0.05));
  bridge.scale.set(0.85, 1, 1.9);
  bridge.rotation.x = 0.55;
  bridge.castShadow = true;
  const bulb = new THREE.Mesh(G.noseBulb(), noseMat);
  bulb.position.copy(surf(1.16, 0, 0.36));
  bulb.scale.set(1, 0.92, 1.12);
  bulb.castShadow = true;
  nose.add(bridge, bulb);
  for (const side of [-1, 1]) {
    const ns = new THREE.Mesh(G.nostril(), mat('#2a1012'));
    ns.position.copy(bulb.position).add(new THREE.Vector3(side * 0.11, -0.2, 0.08));
    nose.add(ns);
  }
  rig.add(nose);

  // --- Sorriso perverso (torto, com dentes pontudos)
  const mouth = new THREE.Group();
  mouth.position.copy(surf(0.9, 0.06, -0.02));
  mouth.rotation.set(-0.12, 0.06, 0.16);
  const lips = new THREE.Mesh(G.grin(), mat('#3a0e10'));
  lips.rotation.z = Math.PI;
  lips.scale.set(1.15, 0.75, 1);
  const inside = new THREE.Mesh(G.mouth(), mat('#4a0c12', { side: THREE.DoubleSide }));
  inside.scale.set(1.12, 0.62, 1);
  inside.position.z = -0.005;
  mouth.add(inside, lips);
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(G.tooth(), mat('#fffbe8', { roughness: 0.3 }));
    t.position.set(-0.24 + i * 0.12, -0.04, 0.02);
    t.rotation.z = Math.PI;
    mouth.add(t);
  }
  rig.add(mouth);

  // --- Pés e braços
  const feet = [];
  for (const side of [-1, 1]) {
    const f = new THREE.Mesh(G.foot(), darkMat);
    f.position.set(side * 0.27, 0.07, 0.12);
    f.scale.set(1, 0.55, 1.45);
    f.castShadow = true;
    root.add(f);
    feet.push(f);
  }
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.62, 1.0, 0.05);
    pivot.rotation.z = side * 0.35;
    const arm = new THREE.Mesh(G.arm(), bodyMat);
    arm.position.y = -0.22;
    arm.castShadow = true;
    const hand = new THREE.Mesh(G.hand(), darkMat);
    hand.position.y = -0.45;
    pivot.add(arm, hand);
    const grip = new THREE.Group();
    grip.position.y = -0.45;
    pivot.add(grip);
    rig.add(pivot);
    arms.push({ pivot, grip, side });
  }

  const parts = { root, rig, body, bodyMat, eyes, nose, mouth, feet, arms };
  addAccessories(kind, parts, color);
  return parts;
}

function addAccessories(kind, parts, color) {
  const { rig, arms, root } = parts;
  const metal = mat('#9aa3ad', { metalness: 0.5, roughness: 0.4 });
  const darkMetal = mat('#5d6670', { metalness: 0.5, roughness: 0.5 });
  const wood = mat('#7a4a22');
  const right = arms[1].grip;
  const left = arms[0].grip;

  if (kind === 'guerreiro') {
    // Elmo com chifres + espada
    const helm = new THREE.Mesh(geo('helm', () => new THREE.SphereGeometry(0.5, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2)), metal);
    helm.position.y = 1.62; helm.scale.set(1.0, 0.85, 1.0); helm.castShadow = true;
    rig.add(helm);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(geo('horn', () => new THREE.ConeGeometry(0.09, 0.42, 5)), mat('#f3ead2'));
      horn.position.set(s * 0.45, 1.85, 0); horn.rotation.z = -s * 0.8;
      rig.add(horn);
    }
    const blade = new THREE.Mesh(geo('blade', () => new THREE.BoxGeometry(0.08, 0.9, 0.16)), metal);
    blade.position.y = -0.55; blade.castShadow = true;
    const guard = new THREE.Mesh(geo('guard', () => new THREE.BoxGeometry(0.1, 0.07, 0.4)), wood);
    guard.position.y = -0.08;
    right.add(blade, guard);
    right.rotation.x = Math.PI * 0.55;
  } else if (kind === 'ladrao') {
    // Máscara de bandido + saco de roubo + adaga
    const mask = new THREE.Mesh(geo('mask', () => new THREE.CylinderGeometry(0.56, 0.6, 0.24, 12, 1, true)), mat('#16101c', { side: THREE.DoubleSide }));
    mask.position.y = 1.52;
    rig.add(mask);
    const knot = new THREE.Mesh(geo('knot', () => new THREE.ConeGeometry(0.1, 0.35, 4)), mat('#16101c'));
    knot.position.set(0, 1.5, -0.62); knot.rotation.x = -1.9;
    rig.add(knot);
    const sack = new THREE.Mesh(geo('sack', () => new THREE.IcosahedronGeometry(0.42, 0)), mat('#b08850'));
    sack.position.set(0, 1.0, -0.72); sack.castShadow = true;
    rig.add(sack);
    parts.sack = sack;
    const dagger = new THREE.Mesh(geo('dagger', () => new THREE.ConeGeometry(0.06, 0.45, 4)), metal);
    dagger.position.y = -0.25; dagger.rotation.x = Math.PI;
    right.add(dagger);
    right.rotation.x = Math.PI * 0.5;
  } else if (kind === 'tanque') {
    // Capacete de ferro, armadura, escudo e clava com espinhos
    const helm = new THREE.Mesh(geo('tank-helm', () => new THREE.CylinderGeometry(0.42, 0.55, 0.45, 8)), darkMetal);
    helm.position.y = 1.78; helm.castShadow = true;
    rig.add(helm);
    const plate = new THREE.Mesh(geo('plate', () => new THREE.BoxGeometry(0.9, 0.55, 0.3)), metal);
    plate.position.set(0, 0.45, 0.55); plate.rotation.x = -0.1;
    rig.add(plate);
    const shield = new THREE.Mesh(geo('shield', () => new THREE.CylinderGeometry(0.5, 0.5, 0.1, 7)), wood);
    shield.rotation.x = Math.PI / 2; shield.position.set(0, -0.1, 0.25);
    const boss = new THREE.Mesh(geo('boss', () => new THREE.ConeGeometry(0.15, 0.2, 6)), metal);
    boss.rotation.x = Math.PI / 2; boss.position.set(0, -0.1, 0.35);
    left.add(shield, boss);
    const club = new THREE.Mesh(geo('club', () => new THREE.CylinderGeometry(0.2, 0.08, 0.9, 6)), wood);
    club.position.y = -0.4; club.castShadow = true;
    right.add(club);
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(geo('spike-s', () => new THREE.ConeGeometry(0.05, 0.16, 4)), metal);
      const a = (i / 4) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 0.2, -0.75, Math.sin(a) * 0.2);
      sp.rotation.z = -Math.cos(a) * 1.5; sp.rotation.x = Math.sin(a) * 1.5;
      right.add(sp);
    }
    right.rotation.x = Math.PI * 0.6;
  } else if (kind === 'saltador') {
    // Molas nos pés + antena com bolinha
    for (const f of parts.feet) {
      const spring = new THREE.Mesh(geo('spring', () => new THREE.TorusGeometry(0.16, 0.04, 4, 8)), metal);
      for (let i = 0; i < 3; i++) {
        const s = spring.clone();
        s.rotation.x = Math.PI / 2;
        s.position.set(f.position.x, 0.12 + i * 0.1, f.position.z - 0.05);
        root.add(s);
      }
      f.position.y = 0.04;
    }
    parts.rig.position.y = 0.3;
    const ant = new THREE.Mesh(geo('antenna', () => new THREE.CylinderGeometry(0.025, 0.025, 0.55, 4)), darkMetal);
    ant.position.set(0.12, 2.22, -0.05); ant.rotation.z = -0.25;
    const ball = new THREE.Mesh(geo('ant-ball', () => new THREE.IcosahedronGeometry(0.11, 0)), mat('#ff3a6a', { emissive: '#ff3a6a', emissiveIntensity: 0.5 }));
    ball.position.set(0.19, 2.5, -0.05);
    rig.add(ant, ball);
    const scarf = new THREE.Mesh(geo('scarf', () => new THREE.TorusGeometry(0.6, 0.08, 4, 12)), mat('#2f7de1'));
    scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.15;
    rig.add(scarf);
  } else if (kind === 'rei') {
    // Rei Feijão: coroa, capa e cetro
    const crown = new THREE.Group();
    const ring = new THREE.Mesh(geo('crown-ring', () => new THREE.CylinderGeometry(0.4, 0.42, 0.2, 10, 1, true)), mat('#ffcc2e', { metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }));
    crown.add(ring);
    for (let i = 0; i < 6; i++) {
      const pt = new THREE.Mesh(geo('crown-pt', () => new THREE.ConeGeometry(0.08, 0.24, 4)), mat('#ffcc2e', { metalness: 0.6, roughness: 0.3 }));
      const a = (i / 6) * Math.PI * 2;
      pt.position.set(Math.sin(a) * 0.4, 0.2, Math.cos(a) * 0.4);
      crown.add(pt);
      const gem = new THREE.Mesh(geo('gem', () => new THREE.OctahedronGeometry(0.05)), mat(i % 2 ? '#e8174f' : '#2fd2ff', { emissive: i % 2 ? '#e8174f' : '#2fd2ff', emissiveIntensity: 0.6 }));
      gem.position.set(Math.sin(a) * 0.41, 0.02, Math.cos(a) * 0.41);
      crown.add(gem);
    }
    crown.position.y = 1.98; crown.rotation.z = 0.12;
    rig.add(crown);
    const cape = new THREE.Mesh(geo('cape', () => new THREE.CylinderGeometry(0.62, 0.82, 1.3, 10, 1, true, Math.PI * 0.55, Math.PI * 0.9)), mat('#b3122d', { side: THREE.DoubleSide }));
    cape.position.y = 0.85; cape.rotation.y = Math.PI;
    rig.add(cape);
    const scepter = new THREE.Mesh(geo('scepter', () => new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5)), mat('#ffcc2e', { metalness: 0.6, roughness: 0.3 }));
    scepter.position.y = -0.3;
    const orb = new THREE.Mesh(geo('orb', () => new THREE.IcosahedronGeometry(0.13, 0)), mat('#7cff6a', { emissive: '#5cff3a', emissiveIntensity: 0.6 }));
    orb.position.y = 0.2;
    right.add(scepter, orb);
    right.rotation.x = Math.PI * 0.15;
  }
}

/** Animação procedural padrão (andar, atacar, parado, pular). */
export function animateBean(parts, t, mode, speedFactor = 1) {
  const { rig, feet, arms } = parts;
  const baseY = parts.rigBaseY ?? (parts.rigBaseY = rig.position.y);
  if (mode === 'walk') {
    const w = t * 9 * speedFactor;
    rig.position.y = baseY + Math.abs(Math.sin(w)) * 0.12;
    rig.rotation.z = Math.sin(w) * 0.08;
    rig.rotation.x = 0.08;
    feet[0].position.z = 0.12 + Math.sin(w) * 0.25;
    feet[1].position.z = 0.12 - Math.sin(w) * 0.25;
    for (const f of feet) f.userData.by ??= f.position.y;
    feet[0].position.y = feet[0].userData.by + Math.max(0, Math.sin(w)) * 0.12;
    feet[1].position.y = feet[1].userData.by + Math.max(0, -Math.sin(w)) * 0.12;
    arms[0].pivot.rotation.x = Math.sin(w) * 0.6;
    arms[1].pivot.rotation.x = -Math.sin(w) * 0.6;
  } else if (mode === 'attack') {
    const w = t * 7 * speedFactor;
    rig.position.y = baseY;
    rig.rotation.x = 0.15 + Math.max(0, Math.sin(w)) * 0.25;
    rig.rotation.z = 0;
    arms[1].pivot.rotation.x = -1.6 + Math.sin(w) * 1.5;
    arms[0].pivot.rotation.x = 0.3;
  } else if (mode === 'air') {
    rig.rotation.x = -0.15;
    arms[0].pivot.rotation.x = -1.2;
    arms[1].pivot.rotation.x = -1.2;
  } else {
    // idle / esperando: balança e ri de forma maliciosa
    const w = t * 3;
    rig.position.y = baseY + Math.sin(w * 2) * 0.03;
    rig.rotation.z = Math.sin(w) * 0.05;
    rig.rotation.x = 0.04;
    arms[0].pivot.rotation.x = Math.sin(w * 2) * 0.15;
    arms[1].pivot.rotation.x = -Math.sin(w * 2) * 0.15;
  }
}
