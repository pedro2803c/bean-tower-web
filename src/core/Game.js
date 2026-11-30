import * as THREE from 'three';
import { Physics, STEP, ZERO } from './Physics.js';
import { Sfx } from './Audio.js';
import { Input } from './Input.js';
import { disposeTree } from './materials.js';
import { Particles } from '../systems/Particles.js';
import { Tools } from '../systems/Tools.js';
import { WaveManager } from '../systems/WaveManager.js';
import { Environment } from '../world/Environment.js';
import { buildLevel } from '../world/Level.js';
import { LAYOUT } from '../world/layout.js';
import { Enemy } from '../entities/Enemy.js';
import { LavaBomb } from '../entities/Props.js';
import { UI } from '../ui/UI.js';

const KILL_TEXT = { lava: '🔥 Na lava!', spikes: 'Espetado!', esmagado: 'Esmagado!', explosion: 'BUM!', trap: 'Espetado!' };
const _p = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _ray = new THREE.Raycaster();
const _plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

/** Núcleo do jogo: estados, loop, física em passo fixo, regras de vitória/derrota. */
export class Game {
  constructor(canvas, fxCanvas) {
    this.canvas = canvas;
    this.fx = fxCanvas.getContext('2d');
    this.fxCanvas = fxCanvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 700);
    this.particles = new Particles(this.scene);
    this.env = new Environment(this.scene, this.particles);
    this.dynamicRoot = new THREE.Group();
    this.scene.add(this.dynamicRoot);

    this.sfx = new Sfx();
    this.entities = [];
    this.enemies = [];
    this.traps = [];
    this.ropes = [];
    this.removeQueue = [];
    this.ui = new UI(this);
    this.tools = new Tools(this);
    this.input = new Input(this, canvas);
    this.waves = new WaveManager(this);

    const C = LAYOUT.camera;
    this.cam = { x: C.x, tx: C.x, z: C.z, tz: C.z, shake: 0 };
    this.state = 'menu'; // menu | playing | paused | ended
    this.time = 0;
    this.acc = 0;
    this.maxEnergy = 100;
    this.phase = 1; // fase atual (só existe a Fase 1); define os limites de pedra
    this.timeScale = 1; // usado pelos testes automatizados para acelerar a simulação
    this.simTime = 0;

    this.resetLevel();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.last = performance.now();
    this.fps = 60;
    this.perf = { logic: 0, render: 0 };
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ================================================================ ciclo de fase
  resetLevel() {
    this.tools?.resetRock();
    for (const r of [...this.ropes]) r.dispose();
    this.ropes = [];
    for (const t of this.traps) t.destroy(false);
    for (const c of [...this.dynamicRoot.children]) { this.dynamicRoot.remove(c); disposeTree(c); }
    if (this.physics) this.physics.free();
    this.entities = [];
    this.enemies = [];
    this.traps = [];
    this.removeQueue = [];
    this.particles.clear();
    this.physics = new Physics();
    this.energy = 50;
    this.stats = { killed: 0, escaped: 0, toolsUsed: 0, time: 0, causes: {}, bestCombo: 0 };
    this.combo = { n: 0, t: 0 };
    this.volcanoTimer = 45;
    this.pendingBombs = [];
    this.endTimer = -1;
    this.result = null;
    this.acc = 0;
    buildLevel(this);
    this.waves.reset();
    // assenta a ponte e os objetos antes de começar
    for (let i = 0; i < 90; i++) this.physics.step(() => {});
    for (const e of this.entities) e.update?.(0);
  }

  startGame() {
    this.sfx.unlock();
    this.resetLevel();
    this.state = 'playing';
    this.ui.show('menu', false);
    this.ui.show('pause', false);
    this.ui.show('end', false);
    this.ui.show('hud', true);
    this.tools.select('rock');
    this.ui.setTool('rock');
    this.waves.start(5);
    this.ui.banner('FASE 1', 'A Ponte do Vulcão — defenda a Torre dos Feijões!', 3);
    this.sfx.play('horn');
  }

  restart() { this.startGame(); }

  toMenu() {
    this.resetLevel();
    this.state = 'menu';
    this.ui.show('hud', false);
    this.ui.show('pause', false);
    this.ui.show('end', false);
    this.ui.show('menu', true);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.ui.show('pause', true);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.show('pause', false);
      this.last = performance.now();
    }
  }

  callWave() {
    const bonus = this.waves.skipCountdown();
    if (bonus) {
      this.energy = Math.min(this.maxEnergy, this.energy + bonus);
      this.floater(`+${bonus}⚡ coragem!`, this.tower.frontX - 2, 6, 'energy');
    }
  }

  onKey(code) {
    if (this.ui.confirmOpen) { if (code === 'Escape') this.ui.closeConfirm(false); return; }
    if (code === 'Escape' && this.state === 'playing' && this.tools.cancel()) return;
    if (code === 'Escape' || code === 'KeyP') { this.togglePause(); return; }
    if (code === 'KeyM') { this.ui.setMuted(this.sfx.toggleMute()); return; }
    if (code === 'KeyR' && this.state !== 'menu') { this.restart(); return; }
    if (code === 'Enter' && this.state === 'menu') { this.startGame(); return; }
    if (this.state !== 'playing') return;
    const map = { Digit1: 'rock', Digit2: 'scissors', Digit3: 'trap', Digit4: 'sneeze', Numpad1: 'rock', Numpad2: 'scissors', Numpad3: 'trap', Numpad4: 'sneeze' };
    if (map[code]) this.tools.select(map[code]);
    if (code === 'Space') this.callWave();
  }

  zoom(d) {
    const C = LAYOUT.camera;
    this.cam.tz = Math.max(C.minZ, Math.min(C.maxZ, this.cam.tz + d * 3));
  }

  // ================================================================ eventos de jogo
  spawnEnemy(type) {
    const x = LAYOUT.spawnX + (Math.random() - 0.5) * 0.8;
    const e = new Enemy(this, type, x);
    this.enemies.push(e);
    this.particles.dust(x, 0.5, 12);
    return e;
  }

  aliveEnemies() {
    let n = 0;
    for (const e of this.enemies) if (e.alive && !e.removed) n++;
    return n;
  }

  onEnemyKilled(e, cause) {
    this.stats.killed++;
    this.stats.causes[cause] = (this.stats.causes[cause] || 0) + 1;
    const p = e.body ? e.body.translation() : { x: 0, y: 0 };
    let reward = e.T.reward + e.carry;
    this.combo.n = this.combo.t > 0 ? this.combo.n + 1 : 1;
    this.combo.t = 1.3;
    if (this.combo.n >= 2) {
      reward += this.combo.n * 3;
      this.stats.bestCombo = Math.max(this.stats.bestCombo, this.combo.n);
      this.floater(`COMBO x${this.combo.n}!`, p.x, p.y + 3.2, 'big');
    } else if (KILL_TEXT[cause]) {
      this.floater(KILL_TEXT[cause], p.x, p.y + 2.8, 'big');
    }
    if (this.stats.bestCombo < 1) this.stats.bestCombo = 1;
    this.energy = Math.min(this.maxEnergy, this.energy + reward);
    this.floater(`+${reward}⚡`, p.x, p.y + 1.8, 'energy');
    this.sfx.play('coin');
  }

  onEnemyEscaped(e) {
    if (!e.alive) return;
    e.alive = false;
    this.stats.escaped++;
    const p = e.body.translation();
    this.floater(`Fugiu com ${e.carry}⚡!`, p.x + 2, p.y + 2, 'bad');
    e.remove();
  }

  onWaveStart(i, w) {
    this.ui.banner(w.title.toUpperCase(), w.sub);
    this.sfx.play('horn');
  }

  onWaveCleared() {
    this.energy = Math.min(this.maxEnergy, this.energy + 15);
    this.ui.banner('ONDA SUPERADA!', '+15⚡ · Próxima em 8s (Espaço chama agora)', 2.4);
    this.sfx.play('win');
  }

  onAllWavesCleared() {
    if (this.state !== 'playing') return;
    this.result = 'win';
    this.state = 'ended';
    this.endTimer = 1.6;
    this.ui.banner('VITÓRIA!', 'A torre está a salvo!', 2);
    this.sfx.play('win');
  }

  onTowerDestroyed() {
    if (this.state !== 'playing') return;
    this.result = 'lose';
    this.state = 'ended';
    this.endTimer = 2.4;
    this.sfx.play('lose');
  }

  floater(text, x, y, cls) { this.ui.addFloater(text, x, y, cls); }

  shake(a) { this.cam.shake = Math.min(1.2, Math.max(this.cam.shake, a)); }

  explode(x, y, { radius = 5, damage = 80, impulse = 14, source = null, fire = true, small = false } = {}) {
    const P = this.particles;
    P.fire(x, y, small ? 18 : 45, small ? 0.8 : 1.3);
    P.smoke(x, y, small ? 6 : 16, small ? 1 : 1.6);
    P.sparks(x, y, small ? 8 : 18);
    if (!fire) P.dust(x, y, 10);
    this.sfx.play('explosion');
    this.shake(small ? 0.35 : 0.8);
    for (const e of [...this.entities]) {
      if (e.removed || e === source) continue;
      let px, py;
      if (e.body) { const t = e.body.translation(); px = t.x; py = t.y; }
      else if (e.kind === 'tower') { px = e.frontX; py = Math.min(Math.max(y, 0), LAYOUT.tower.height); }
      else continue;
      const dx = px - x, dy = py - y;
      const d = Math.hypot(dx, dy);
      if (d > radius) continue;
      const f = 1 - d / radius;
      const nx = dx / (d || 1), ny = dy / (d || 1) + 0.6;
      if (e.body && e.body.isDynamic()) {
        if (e.kind === 'enemy') { if (e.alive) e.push(nx * impulse * f, ny * impulse * f, 1.0); }
        else { const m = e.body.mass(); e.body.applyImpulse({ x: nx * impulse * f * m, y: ny * impulse * f * m, z: 0 }, true); }
      }
      if (e.takeDamage) e.takeDamage(damage * f, source, 'explosion');
    }
  }

  erupt() {
    this.env.eruptFx();
    this.sfx.play('rumble');
    this.shake(0.5);
    this.ui.banner('ERUPÇÃO!', 'Bombas de lava caindo!', 1.8);
    const n = 3 + ((Math.random() * 2) | 0);
    for (let i = 0; i < n; i++) this.pendingBombs.push({ t: 1.0 + i * 0.45, x: -30 + Math.random() * 34 });
  }

  // ================================================================ física
  onCollision(h1, h2) {
    const a = this.physics.entityOf(h1);
    const b = this.physics.entityOf(h2);
    if (!a || !b) return;
    this.applyImpact(a, b);
    this.applyImpact(b, a);
    this.fallDamage(a, b);
    this.fallDamage(b, a);
    if (a.onCollide && !a.removed) a.onCollide(b);
    if (b.onCollide && !b.removed) b.onCollide(a);
  }

  applyImpact(src, dst) {
    if (!src.impact || !src.body || src.removed || !dst.takeDamage || dst.removed) return;
    if (dst.kind === 'tower' || (dst.kind === 'enemy' && !dst.alive)) return;
    const va = src.pv;
    const vb = dst.body ? dst.pv : ZERO;
    const rel = Math.hypot(va.x - vb.x, va.y - vb.y);
    if (rel < src.impact.minSpeed) return;
    let dmg;
    if (src.impact.mode === 'energy') {
      // dano pela energia cinética do impacto: k · ½ · m · v²_rel
      const e = 0.5 * src.body.mass() * rel * rel;
      dmg = Math.min(src.impact.max ?? Infinity, e * src.impact.k) * (dst.impactResist ?? 1);
      src.lastImpact = { energy: e, damage: dmg, target: dst.kind, speed: rel };
    } else {
      dmg = src.body.mass() * rel * src.impact.mult * (dst.impactResist ?? 1);
    }
    dst.takeDamage(dmg, src, 'impact');
  }

  fallDamage(e, other) {
    if (e.kind !== 'enemy' || !e.alive || !e.body) return;
    if (other.kind !== 'ground' && other.kind !== 'plank' && other.kind !== 'door') return;
    const vy = -e.pv.y;
    if (vy > 14) e.takeDamage((vy - 14) * 6, other, 'impact');
  }

  fixedStep(h) {
    for (const e of this.entities) if (e.body && !e.removed) e.pv = e.body.linvel();
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.removed) e.fixedUpdate(h);
    }
    this.physics.step((h1, h2) => this.onCollision(h1, h2));
    this.flushRemovals();
  }

  queueRemove(e) { this.removeQueue.push(e); }

  flushRemovals() {
    if (!this.removeQueue.length) return;
    const q = this.removeQueue;
    this.removeQueue = [];
    for (const e of q) e.destroyNow();
    this.entities = this.entities.filter((e) => !e.removed);
    this.enemies = this.enemies.filter((e) => !e.removed);
  }

  simulate(dt) {
    dt *= this.timeScale;
    this.simTime += dt;
    this.acc += dt;
    let steps = 0;
    const maxSteps = Math.ceil(4 * this.timeScale);
    while (this.acc >= STEP && steps < maxSteps) {
      this.fixedStep(STEP);
      this.acc -= STEP;
      steps++;
    }
    if (steps >= maxSteps) this.acc = 0;

    for (const e of this.entities) if (!e.removed) e.update(dt);
    this.bridge.update(dt);
    this.trapdoor.update(dt);
    for (const h of this.hangers) h.update(dt);
    for (const t of this.traps) t.update(dt);
    this.traps = this.traps.filter((t) => t.alive);

    if (this.state === 'playing') {
      this.stats.time += dt;
      this.energy = Math.min(this.maxEnergy, this.energy + 2.8 * dt);
      this.waves.update(dt);
      this.combo.t -= dt;
      this.volcanoTimer -= dt;
      if (this.volcanoTimer <= 0) { this.volcanoTimer = 32 + Math.random() * 12; this.erupt(); }
    }
    for (const b of this.pendingBombs) {
      b.t -= dt;
      if (b.t <= 0) new LavaBomb(this, b.x - 7, 27, 6, -6);
    }
    this.pendingBombs = this.pendingBombs.filter((b) => b.t > 0);
    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.ui.showEnd(this.result === 'win', this.stats);
    }
    this.flushRemovals();
  }

  // ================================================================ render
  toScreen(v) {
    _p.copy(v).project(this.camera);
    return { x: (_p.x * 0.5 + 0.5) * this.width, y: (-_p.y * 0.5 + 0.5) * this.height };
  }

  /** Ponto da tela (px) → ponto no plano de jogo z = 0. */
  screenToPlane(sx, sy) {
    _ndc.set((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.camera);
    const out = new THREE.Vector3();
    _ray.ray.intersectPlane(_plane, out);
    return { x: out.x, y: out.y };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.fxCanvas.width = w * dpr;
    this.fxCanvas.height = h * dpr;
    this.fx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  updateCamera(dt) {
    const C = LAYOUT.camera;
    const c = this.cam;
    if (this.state === 'menu') {
      c.tx = C.x + Math.sin(this.time * 0.12) * 7;
      c.tz = C.z + 4;
    } else if (this.state === 'playing') {
      const inp = this.input;
      const tm = inp.touchMove || {};
      if (inp.held('KeyA', 'ArrowLeft') || tm.left) c.tx -= 20 * dt;
      if (inp.held('KeyD', 'ArrowRight') || tm.right) c.tx += 20 * dt;
      if (inp.held('KeyW', 'ArrowUp') || tm.zoomIn) this.cam.tz = Math.max(C.minZ, c.tz - 25 * dt);
      if (inp.held('KeyS', 'ArrowDown') || tm.zoomOut) this.cam.tz = Math.min(C.maxZ, c.tz + 25 * dt);
      c.tx = Math.max(C.minX, Math.min(C.maxX, c.tx));
    }
    const k = Math.min(1, dt * 6);
    c.x += (c.tx - c.x) * k;
    c.z += (c.tz - c.z) * k;
    c.shake = Math.max(0, c.shake - dt * 1.8);
    const s = c.shake * c.shake;
    const sx = (Math.random() - 0.5) * s * 1.2;
    const sy = (Math.random() - 0.5) * s * 1.2;
    this.camera.position.set(c.x + sx, C.y + (c.z - C.z) * 0.12 + sy, c.z);
    this.camera.lookAt(c.x + sx * 0.5, C.lookY + (c.z - C.z) * 0.05, 0);
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05;
    const t0 = performance.now();
    if (this.state !== 'paused') {
      this.simulate(dt);
      this.particles.update(dt);
      this.env.update(dt);
    }
    this.updateCamera(dt);
    this.input.updateWorld(this.camera);
    this.tools.update(dt, this.input.pointer);
    for (const r of this.ropes) if (r.alive) r.update();
    this.ui.update(dt);
    const p = this.input.pointer;
    this.ui.moveCursor(p.sx, p.sy, this.state === 'playing' && p.inside);
    const t1 = performance.now();
    this.renderer.render(this.scene, this.camera);
    const t2 = performance.now();
    // métricas (ms por frame, média móvel) para testes de desempenho
    this.perf.logic += (t1 - t0 - this.perf.logic) * 0.05;
    this.perf.render += (t2 - t1 - this.perf.render) * 0.05;
    this.fx.clearRect(0, 0, this.width, this.height);
    this.tools.drawTrail(this.fx);
  }
}
