import * as THREE from 'three';
import { solidGroundY, LAYOUT } from '../world/layout.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Pool de partículas low-poly em InstancedMesh (2 draw calls no total). */
class Pool {
  constructor(scene, geometry, max, lit) {
    const material = lit
      ? new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })
      : new THREE.MeshBasicMaterial();
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, _c.set('#ffffff'));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.max = max;
    this.items = [];
  }

  add(p) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push(p);
  }

  update(dt) {
    const arr = this.items;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy -= p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vy *= damp; p.vz *= damp;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor) {
        const gy = solidGroundY(p.x);
        const fy = gy === null ? LAYOUT.lavaY - 2 : gy;
        if (p.y < fy + p.size * 0.5 && Math.abs(p.z) < 3.5) {
          p.y = fy + p.size * 0.5;
          p.vy = Math.abs(p.vy) * 0.3;
          p.vx *= 0.6; p.vz *= 0.6;
          p.spin *= 0.5;
        }
      }
      p.rot += p.spin * dt;
      arr[w++] = p;
    }
    arr.length = w;
    for (let i = 0; i < w; i++) {
      const p = arr[i];
      const t = p.age / p.life;
      const sc = p.size * (p.grow ? 0.5 + t * 1.2 : 1) * (t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      _p.set(p.x, p.y, p.z);
      _e.set(p.rot, p.rot * 0.7, p.rot * 0.3);
      _q.setFromEuler(_e);
      _s.setScalar(Math.max(0.001, sc));
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
      this.mesh.setColorAt(i, p.color);
    }
    this.mesh.count = w;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { this.items.length = 0; this.mesh.count = 0; }
}

export class Particles {
  constructor(scene) {
    this.glow = new Pool(scene, new THREE.IcosahedronGeometry(0.5, 0), 900, false); // fogo, faíscas, espirro
    this.chips = new Pool(scene, new THREE.BoxGeometry(1, 1, 1), 500, true); // lascas, poeira, fumaça
  }

  /**
   * Emite partículas.
   * opts: count, speed, spread(0..1 cone), dir {x,y}, colors [], size [min,max], life [min,max],
   *       gravity, drag, pool 'glow'|'chips', floor, grow, jitter(posição), z
   */
  emit(x, y, opts = {}) {
    const {
      count = 10, speed = 5, dir = null, spread = 1, colors = ['#ffffff'], size = [0.15, 0.3],
      life = [0.5, 1], gravity = 15, drag = 1.5, pool = 'chips', floor = true, grow = false,
      jitter = 0.2, z = 0, zSpread = 0.8,
    } = opts;
    const target = pool === 'glow' ? this.glow : this.chips;
    for (let i = 0; i < count; i++) {
      let vx, vy, vz;
      if (dir) {
        const ang = Math.atan2(dir.y, dir.x) + (Math.random() - 0.5) * spread * Math.PI;
        const sp = speed * (0.5 + Math.random() * 0.7);
        vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp; vz = (Math.random() - 0.5) * speed * 0.4;
      } else {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const sp = speed * (0.4 + Math.random() * 0.8);
        vx = Math.sin(ph) * Math.cos(th) * sp; vy = Math.abs(Math.cos(ph)) * sp * 0.9 + sp * 0.2; vz = Math.sin(ph) * Math.sin(th) * sp * 0.6;
      }
      target.add({
        x: x + (Math.random() - 0.5) * jitter * 2,
        y: y + (Math.random() - 0.5) * jitter * 2,
        z: z + (Math.random() - 0.5) * zSpread,
        vx, vy, vz,
        age: 0,
        life: life[0] + Math.random() * (life[1] - life[0]),
        size: size[0] + Math.random() * (size[1] - size[0]),
        color: new THREE.Color(colors[(Math.random() * colors.length) | 0]),
        gravity, drag, floor, grow,
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  // Presets
  dust(x, y, n = 10, k = 1) {
    this.emit(x, y, { count: n, speed: 3.5 * k, colors: ['#d8c39a', '#bfa87d', '#efe0c0'], size: [0.25, 0.5], life: [0.5, 1.0], gravity: 2, drag: 3, grow: true });
  }
  chunks(x, y, colors, n = 10, k = 1) {
    this.emit(x, y, { count: n, speed: 7 * k, colors, size: [0.15, 0.4], life: [0.9, 1.6], gravity: 22, drag: 0.4 });
  }
  fire(x, y, n = 20, k = 1) {
    this.emit(x, y, { pool: 'glow', count: n, speed: 8 * k, colors: ['#ffdd55', '#ff8a1c', '#ff4a12', '#fff2a8'], size: [0.3, 0.7], life: [0.3, 0.8], gravity: -4, drag: 3, grow: true, floor: false });
  }
  smoke(x, y, n = 10, k = 1) {
    this.emit(x, y, { pool: 'glow', count: n, speed: 2.5 * k, colors: ['#7a7480', '#5f5a66', '#9a94a0'], size: [0.5, 1.0], life: [0.9, 1.8], gravity: -3, drag: 2, grow: true, floor: false });
  }
  sparks(x, y, n = 8) {
    this.emit(x, y, { pool: 'glow', count: n, speed: 9, colors: ['#fff6a0', '#ffd23c'], size: [0.08, 0.16], life: [0.2, 0.45], gravity: 18, drag: 1 });
  }
  blood(x, y, color, n = 12) {
    // "Gosma de feijão": pedaços da cor do feijão
    this.emit(x, y, { count: n, speed: 6, colors: [color, '#fff4dc'], size: [0.15, 0.32], life: [0.6, 1.2], gravity: 20, drag: 0.6 });
  }

  update(dt) { this.glow.update(dt); this.chips.update(dt); }
  clear() { this.glow.clear(); this.chips.clear(); }
}
