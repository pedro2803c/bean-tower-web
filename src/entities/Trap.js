import * as THREE from 'three';
import { mat, geo } from '../core/materials.js';

/** Armadilha de espinhos colocada pelo jogador. Fere e desacelera quem pisar. */
export class SpikeTrap {
  constructor(game, x, y) {
    this.game = game;
    this.x = x;
    this.y = y;
    this.alive = true;
    this.durability = 6; // segundos de uso
    this.tick = 0;
    this.active = 0;
    this.object = buildTrapMesh();
    this.spikes = this.object.userData.spikes;
    this.object.position.set(x, y, 0);
    game.dynamicRoot.add(this.object);
    game.particles.dust(x, y + 0.2, 8);
  }

  update(dt) {
    if (!this.alive) return;
    let touching = false;
    for (const e of this.game.enemies) {
      if (!e.alive || !e.body) continue;
      const p = e.body.translation();
      const foot = p.y - e.height / 2;
      if (Math.abs(p.x - this.x) < 1.0 + e.radius * 0.5 && foot > this.y - 0.5 && foot < this.y + 0.7) {
        touching = true;
        e.slow = 0.3;
        if (this.tick <= 0) e.takeDamage(9, this, 'trap');
      }
    }
    if (touching) {
      if (this.tick <= 0) { this.tick = 0.28; this.game.sfx.play('trap'); }
      this.durability -= dt;
      this.active = 0.3;
    }
    this.tick -= dt;
    this.active -= dt;
    const up = this.active > 0 ? 1 : 0.35;
    for (const s of this.spikes) s.scale.y += (up - s.scale.y) * Math.min(1, dt * 20);
    if (this.durability <= 0) this.destroy(true);
  }

  destroy(fx) {
    if (!this.alive) return;
    this.alive = false;
    if (fx) {
      this.game.particles.chunks(this.x, this.y + 0.3, ['#8a8f99', '#5b3a1e'], 10);
      this.game.sfx.play('thud', 0.5);
    }
    this.object.parent?.remove(this.object);
  }
}

export function buildTrapMesh(ghost = false) {
  const g = new THREE.Group();
  const baseMat = ghost ? mat('#7cff7c', { opacity: 0.45, depthWrite: false }) : mat('#5b3a1e');
  const spikeMat = ghost ? baseMat : mat('#c7ccd4', { metalness: 0.6, roughness: 0.35 });
  const base = new THREE.Mesh(geo('trap-base', () => new THREE.BoxGeometry(2.0, 0.16, 2.4)), baseMat);
  base.position.y = 0.08;
  base.receiveShadow = !ghost;
  g.add(base);
  const spikes = [];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const s = new THREE.Group();
      const cone = new THREE.Mesh(geo('trap-spike', () => new THREE.ConeGeometry(0.13, 0.7, 4).translate(0, 0.35, 0)), spikeMat);
      cone.castShadow = !ghost;
      s.add(cone);
      s.position.set(-0.75 + i * 0.5, 0.14, -0.8 + j * 0.8);
      s.scale.y = ghost ? 1 : 0.35;
      g.add(s);
      spikes.push(s);
    }
  }
  g.userData.spikes = spikes;
  g.userData.baseMat = baseMat;
  return g;
}
