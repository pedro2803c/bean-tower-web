import * as THREE from 'three';
import { RAPIER } from '../core/Physics.js';
import { Entity } from './Entity.js';
import { mat, ownMat, geo } from '../core/materials.js';
import { createBean, animateBean } from './BeanModel.js';
import { LAYOUT } from '../world/layout.js';

/** Torre dos Feijões — o objetivo a defender. Tem cara de feijão esculpida e o Rei no topo. */
export class Tower extends Entity {
  constructor(game, maxHp = 150) {
    super(game, 'tower');
    const { x, radius, height } = LAYOUT.tower;
    this.x = x;
    this.frontX = x - radius;
    this.topY = height + 0.8;
    this.hp = this.maxHp = maxHp;
    this.attackable = true;
    this.shakeT = 0;
    this.flash = 0;
    this.fallT = -1;

    const col = game.physics.fixedCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius), x, height / 2, 0, this);
    this.collider = col;

    const root = new THREE.Group();
    root.position.set(x, 0, 0);
    this.object = root;
    this.stoneMat = ownMat('#a39684');
    const stoneDark = mat('#7e7263');
    const body = new THREE.Mesh(geo('tower-body', () => new THREE.CylinderGeometry(radius, radius + 0.5, height, 9, 3)), this.stoneMat);
    body.position.y = height / 2;
    body.castShadow = true; body.receiveShadow = true;
    root.add(body);
    for (const y of [2.2, 6.2, 10.2]) {
      const band = new THREE.Mesh(geo(`tower-band-${y}`, () => new THREE.CylinderGeometry(radius + 0.55 - y * 0.04, radius + 0.6 - y * 0.04, 0.45, 9)), stoneDark);
      band.position.y = y;
      root.add(band);
    }
    const top = new THREE.Mesh(geo('tower-top', () => new THREE.CylinderGeometry(radius + 0.7, radius + 0.3, 0.8, 9)), stoneDark);
    top.position.y = height + 0.4;
    top.castShadow = true;
    root.add(top);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const c = new THREE.Mesh(geo('merlon', () => new THREE.BoxGeometry(0.9, 0.9, 0.9)), this.stoneMat);
      c.position.set(Math.sin(a) * (radius + 0.3), height + 1.25, Math.cos(a) * (radius + 0.3));
      c.rotation.y = a;
      c.castShadow = true;
      root.add(c);
    }
    // Porta (lado dos invasores)
    const door = new THREE.Mesh(geo('tower-door', () => new THREE.CylinderGeometry(1.1, 1.1, 0.4, 8, 1, false, 0, Math.PI)), mat('#3b2414'));
    door.rotation.set(0, 0, Math.PI / 2);
    door.position.set(-radius - 0.25, 1.6, 0);
    door.scale.set(1, 1, 1.6);
    root.add(door);

    // Rosto esculpido: olhos ameaçadores brilhando + narigão de pedra + sorriso
    const face = new THREE.Group();
    face.position.set(0, 7.6, radius + 0.05);
    for (const s of [-1, 1]) {
      const socket = new THREE.Mesh(geo('t-socket', () => new THREE.CircleGeometry(0.62, 7)), mat('#2a1d18'));
      socket.position.set(s * 1.05, 0.9, 0.12);
      socket.rotation.y = s * 0.25;
      const glow = new THREE.Mesh(geo('t-glow', () => new THREE.CircleGeometry(0.28, 6)), mat('#ffb000', { emissive: '#ff8a00', emissiveIntensity: 2 }));
      glow.position.set(s * 1.0, 0.82, 0.2);
      glow.rotation.y = s * 0.25;
      const brow = new THREE.Mesh(geo('t-brow', () => new THREE.BoxGeometry(1.5, 0.32, 0.5)), stoneDark);
      brow.position.set(s * 1.05, 1.55, 0.2);
      brow.rotation.z = s * 0.42;
      face.add(socket, glow, brow);
    }
    const nose = new THREE.Mesh(geo('t-nose', () => new THREE.IcosahedronGeometry(0.95, 1)), this.stoneMat);
    nose.position.set(0, -0.15, 0.85);
    nose.scale.set(0.85, 1, 1.25);
    nose.castShadow = true;
    const noseTop = new THREE.Mesh(geo('t-nose-top', () => new THREE.SphereGeometry(0.5, 6, 5)), this.stoneMat);
    noseTop.position.set(0, 0.6, 0.45);
    noseTop.scale.set(0.9, 1.3, 1.2);
    const grin = new THREE.Mesh(geo('t-grin', () => new THREE.TorusGeometry(1.3, 0.16, 4, 12, Math.PI)), mat('#2a1d18'));
    grin.rotation.z = Math.PI + 0.12;
    grin.position.set(0, -1.15, 0.2);
    grin.scale.set(1, 0.55, 1);
    face.add(nose, noseTop, grin);
    root.add(face);

    // Janelas com feijõezinhos espiando
    this.peekers = [];
    for (const [wx, wy, wa] of [[-1.7, 3.8, -0.55], [1.9, 4.6, 0.6]]) {
      const win = new THREE.Group();
      win.position.set(Math.sin(wa) * (radius + 0.25), wy, Math.cos(wa) * (radius + 0.25));
      win.rotation.y = wa;
      const hole = new THREE.Mesh(geo('t-win', () => new THREE.PlaneGeometry(1.0, 1.2)), mat('#1d120c'));
      const bean = createBean({ color: '#e0b23c', eyeColor: '#ffffff', pupilColor: '#111111', scale: 0.38, kind: 'none' });
      bean.root.position.set(0, -0.6, -0.15);
      win.add(hole, bean.root);
      root.add(win);
      this.peekers.push(bean);
      void wx;
    }

    // Bandeira com o símbolo do feijão
    const pole = new THREE.Mesh(geo('t-pole', () => new THREE.CylinderGeometry(0.07, 0.07, 4.2, 5)), mat('#5b3a1e'));
    pole.position.set(1.8, height + 2.9, -1.4);
    root.add(pole);
    this.flag = new THREE.Mesh(geo('t-flag', () => new THREE.PlaneGeometry(2.0, 1.2, 6, 1).translate(1.0, 0, 0)), mat('#d6262d', { side: THREE.DoubleSide }));
    this.flag.position.set(1.85, height + 4.3, -1.4);
    root.add(this.flag);
    const emblem = new THREE.Mesh(geo('t-emblem', () => new THREE.CircleGeometry(0.32, 7)), mat('#ffd23c', { side: THREE.DoubleSide }));
    emblem.position.set(1.0, 0, 0.02);
    emblem.scale.set(0.8, 1.15, 1);
    this.flag.add(emblem);

    game.dynamicRoot.add(root);

    // Rei Feijão (jogador) no topo
    this.king = createBean({ color: '#e8b23a', eyeColor: '#ffffff', pupilColor: '#1a1a1a', scale: 1.35, kind: 'rei', noseColor: '#f08a5a' });
    this.king.root.position.set(-0.4, this.topY, 0.6);
    this.king.root.rotation.y = -0.85;
    root.add(this.king.root);
    this.kingAct = 0;
    this.kingActType = null;
    this.t = 0;
  }

  get alive() { return this.hp > 0; }
  set alive(v) { /* controlado pelo hp */ }

  /** Ponta do nariz do Rei (origem do espirro). */
  kingNose() {
    const p = new THREE.Vector3();
    this.king.nose.children[1].getWorldPosition(p);
    return p;
  }

  act(type) {
    this.kingAct = type === 'sneeze' ? 0.7 : 0.35;
    this.kingActType = type;
  }

  takeDamage(amount, src, kind) {
    if (kind !== 'melee' && kind !== 'explosion' || this.hp <= 0) return;
    if (kind === 'explosion') amount *= 0.25;
    amount = Math.round(amount);
    if (amount < 1) return;
    this.hp = Math.max(0, this.hp - amount);
    this.shakeT = 0.25;
    this.flash = 0.12;
    this.game.sfx.play('tower');
    this.game.floater(`-${amount}`, this.frontX, 2.5 + Math.random() * 2, 'bad');
    this.game.particles.chunks(this.frontX, 1 + Math.random() * 3, ['#a39684', '#7e7263'], 4, 0.6);
    if (this.hp <= 0) this.collapse();
  }

  collapse() {
    this.fallT = 0;
    this.game.particles.dust(this.x, 2, 40, 2.5);
    this.game.particles.smoke(this.x, 6, 30, 2);
    this.game.sfx.play('explosion');
    this.game.shake(1.2);
    this.game.onTowerDestroyed();
  }

  update(dt) {
    this.t += dt;
    const o = this.object;
    // tremor ao levar dano
    this.shakeT = Math.max(0, this.shakeT - dt);
    o.position.x = this.x + (this.shakeT > 0 ? (Math.random() - 0.5) * 0.25 : 0);
    this.flash = Math.max(0, this.flash - dt);
    this.stoneMat.emissive.set(this.flash > 0 ? '#ff3020' : '#000000').multiplyScalar(this.flash > 0 ? 0.5 : 0);
    // fumaça/fogo conforme o dano
    const r = this.hp / this.maxHp;
    if (r < 0.5 && Math.random() < (r < 0.25 ? 0.5 : 0.15)) this.game.particles.smoke(this.x - 1 + Math.random() * 2, LAYOUT.tower.height + 1, 1, 0.6);
    if (r < 0.25 && Math.random() < 0.3) this.game.particles.fire(this.frontX + 0.5, 4 + Math.random() * 4, 1, 0.4);
    // desmoronamento
    if (this.fallT >= 0) {
      this.fallT += dt;
      o.position.y = -Math.min(9, this.fallT * this.fallT * 3);
      o.rotation.z = Math.min(0.5, this.fallT * 0.25);
      if (Math.random() < 0.6) this.game.particles.dust(this.x + (Math.random() - 0.5) * 6, 0.5, 2, 1.5);
    }
    // bandeira tremulando
    this.flag.rotation.y = Math.sin(this.t * 3) * 0.25;
    this.flag.scale.y = 1 + Math.sin(this.t * 5) * 0.05;
    // feijões espiando
    this.peekers.forEach((b, i) => { b.root.position.y = -0.6 + Math.max(0, Math.sin(this.t * 1.3 + i * 2)) * 0.25; });

    // Rei: animação conforme a ferramenta
    const k = this.king;
    this.kingAct = Math.max(0, this.kingAct - dt);
    if (this.kingAct > 0) {
      if (this.kingActType === 'sneeze') {
        const tt = 0.7 - this.kingAct;
        k.rig.rotation.x = tt < 0.3 ? -tt * 1.3 : -0.39 + (tt - 0.3) * 3.5;
        k.nose.scale.setScalar(tt < 0.3 ? 1 + tt : 1.3 - (tt - 0.3));
      } else {
        animateBean(k, this.t, 'attack', 1.6);
      }
    } else {
      animateBean(k, this.t, 'idle');
      k.nose.scale.setScalar(1);
    }
  }
}
