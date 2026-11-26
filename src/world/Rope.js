import * as THREE from 'three';
import { geo, ownMat } from '../core/materials.js';

const UP = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/**
 * Corda visual que pode ser cortada com a Tesoura.
 * getA/getB devolvem pontos do mundo (THREE.Vector3) a cada frame; onCut solta a junta física.
 */
export class Rope {
  constructor(game, getA, getB, onCut, { radius = 0.07, color = '#c9a46a', twinZ = null } = {}) {
    this.game = game;
    this.getA = getA;
    this.getB = getB;
    this.onCut = onCut;
    this.alive = true;
    this.hover = false;
    this.radius = radius;
    this.color = new THREE.Color(color);
    this.mat = ownMat(color, { roughness: 0.9 });
    const g = geo('rope-cyl', () => new THREE.CylinderGeometry(1, 1, 1, 5, 1));
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.castShadow = true;
    game.dynamicRoot.add(this.mesh);
    this.twinZ = twinZ;
    if (twinZ !== null) {
      this.twin = new THREE.Mesh(g, this.mat);
      game.dynamicRoot.add(this.twin);
    }
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
    game.ropes.push(this);
    this.update();
  }

  place(mesh, a, b) {
    _d.subVectors(b, a);
    const len = _d.length();
    if (len < 1e-4) { mesh.visible = false; return; }
    mesh.visible = true;
    mesh.position.copy(a).addScaledVector(_d, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    mesh.scale.set(this.radius, len, this.radius);
  }

  update() {
    const A = this.alive ? this.getA() : null;
    const B = this.alive ? this.getB() : null;
    if (!A || !B) {
      this.mesh.visible = false;
      if (this.twin) this.twin.visible = false;
      return;
    }
    this.a.copy(A);
    this.b.copy(B);
    this.place(this.mesh, this.a, this.b);
    if (this.twin) {
      _v.set(this.a.x, this.a.y, -this.a.z);
      _w.set(this.b.x, this.b.y, -this.b.z);
      this.place(this.twin, _v, _w);
    }
    this.mat.color.copy(this.color);
    if (this.hover) this.mat.color.set('#ff4040');
    this.mat.emissive.set(this.hover ? '#661010' : '#000000');
  }

  /** Corte pelo jogador (com efeitos). */
  cut() {
    if (!this.alive) return false;
    const mid = this.a.clone().lerp(this.b, 0.5);
    this.kill();
    const g = this.game;
    g.particles.emit(mid.x, mid.y, { count: 10, speed: 3, colors: ['#c9a46a', '#8f6a38'], size: [0.08, 0.18], life: [0.6, 1.1], gravity: 14 });
    g.sfx.play('snip');
    g.floater('SNIP!', mid.x, mid.y + 0.6, 'info');
    this.onCut?.();
    return true;
  }

  /** Remove sem efeitos (ex.: a tábua presa nela quebrou). */
  kill() {
    this.alive = false;
    this.hover = false;
    this.mesh.visible = false;
    if (this.twin) this.twin.visible = false;
  }

  restore() { this.alive = true; }

  dispose() {
    this.kill();
    this.mesh.parent?.remove(this.mesh);
    this.twin?.parent?.remove(this.twin);
    this.mat.dispose();
    const i = this.game.ropes.indexOf(this);
    if (i >= 0) this.game.ropes.splice(i, 1);
  }
}
