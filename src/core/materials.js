import * as THREE from 'three';

// Caches de materiais/geometrias compartilhados (nunca descartados ao reiniciar a fase).
const matCache = new Map();
const geoCache = new Map();

export function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: opts.flat ?? true,
      roughness: opts.roughness ?? 0.85,
      metalness: opts.metalness ?? 0,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: opts.opacity !== undefined,
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
      depthWrite: opts.depthWrite ?? true,
    });
    m.userData.shared = true;
    matCache.set(key, m);
  }
  return m;
}

/** Material próprio (para piscar quando leva dano, etc). */
export function ownMat(color, opts = {}) {
  const m = mat(color, opts).clone();
  m.userData = {};
  return m;
}

export function basic(color, opts = {}) {
  const key = `basic|${color}|${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: opts.opacity !== undefined, opacity: opts.opacity ?? 1, depthWrite: opts.depthWrite ?? true, side: opts.side ?? THREE.FrontSide });
    m.userData.shared = true;
    matCache.set(key, m);
  }
  return m;
}

export function geo(key, factory) {
  let g = geoCache.get(key);
  if (!g) {
    g = factory();
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) if (!m.userData.shared) m.dispose();
    }
  });
}

export function shade(hex, l = -0.12, s = 0) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, s, l);
  return `#${c.getHexString()}`;
}
