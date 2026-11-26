import * as THREE from 'three';
import { mat, geo } from '../core/materials.js';
import { LAYOUT } from './layout.js';

/** Cenário estático: céu, luzes, montanhas, vulcão, terreno, lava e decoração. Construído uma única vez. */
export class Environment {
  constructor(scene, particles) {
    this.scene = scene;
    this.particles = particles;
    this.t = 0;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.buildSky();
    this.buildLights();
    this.buildBackground();
    this.buildTerrain();
    this.buildLava();
    this.buildProps();
    this.eruptT = 0;
  }

  buildSky() {
    const g = new THREE.SphereGeometry(400, 24, 12);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color('#3f8fe0') },
        mid: { value: new THREE.Color('#9fd3ff') },
        bottom: { value: new THREE.Color('#ffc78a') },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
        void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.6, h)) : mix(bottom, mid, smoothstep(-0.05, 0.12, h)); gl_FragColor = vec4(c, 1.0); }`,
    });
    const sky = new THREE.Mesh(g, m);
    this.root.add(sky);
    this.scene.fog = new THREE.Fog('#f4c89a', 90, 260);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight('#cfe8ff', '#7a4a2b', 1.25);
    this.root.add(hemi);
    const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    sun.position.set(-18, 34, 26);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -42; s.right = 42; s.top = 26; s.bottom = -16; s.near = 1; s.far = 120;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    this.root.add(sun, sun.target);
    this.lavaLight = new THREE.PointLight('#ff6a1a', 60, 26, 1.6);
    this.lavaLight.position.set(0, -4.5, 4);
    this.root.add(this.lavaLight);
    this.volcanoLight = new THREE.PointLight('#ff5a10', 0, 200, 1);
    this.volcanoLight.position.set(-14, 34, -88);
    this.root.add(this.volcanoLight);
  }

  buildBackground() {
    const R = this.root;
    // Montanhas em camadas (low-poly, cores pela distância)
    const layers = [
      { z: -150, colors: ['#8c7fb8', '#9a8cc4'], n: 9, h: [40, 70], r: [26, 40] },
      { z: -110, colors: ['#7a6aa8', '#6d5f9c'], n: 8, h: [26, 48], r: [18, 30] },
      { z: -70, colors: ['#5f7d4a', '#6d8b55'], n: 8, h: [14, 26], r: [12, 20] },
    ];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        const h = L.h[0] + rnd() * (L.h[1] - L.h[0]);
        const r = L.r[0] + rnd() * (L.r[1] - L.r[0]);
        const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5 + ((rnd() * 3) | 0), 2), mat(L.colors[i % 2]));
        m.position.set(-150 + (i / (L.n - 1)) * 300 + (rnd() - 0.5) * 20, h / 2 - 12, L.z + (rnd() - 0.5) * 10);
        m.rotation.y = rnd() * 3;
        R.add(m);
        if (L.z <= -110 && h > 45) {
          const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.28, h * 0.28, 5), mat('#f4f0ff'));
          snow.position.set(m.position.x, m.position.y + h * 0.36 + 0.1, m.position.z);
          snow.rotation.y = m.rotation.y;
          R.add(snow);
        }
      }
    }
    // Vulcão
    const v = new THREE.Group();
    v.position.set(-14, -12, -88);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(7, 34, 46, 10, 3), mat('#5a3a34'));
    cone.position.y = 23;
    const p = cone.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > -22 && y < 22) { const k = 1 + Math.sin(i * 1.7) * 0.06; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    }
    cone.geometry.computeVertexNormals();
    const crater = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.5, 1, 10), mat('#ff7a1a', { emissive: '#ff5a00', emissiveIntensity: 1.6 }));
    crater.position.y = 46.2;
    v.add(cone, crater);
    for (const [ang, len] of [[0.3, 30], [-0.5, 24], [1.2, 18]]) {
      const flow = new THREE.Mesh(new THREE.BoxGeometry(2.2, len, 0.6), mat('#ff8a1c', { emissive: '#ff4a00', emissiveIntensity: 1.3 }));
      flow.position.set(Math.sin(ang) * 14, 46 - len / 2 - 2, 14 + Math.cos(ang) * 4);
      flow.rotation.set(-0.55, ang, Math.sin(ang) * 0.4);
      v.add(flow);
    }
    R.add(v);
    this.volcanoTop = new THREE.Vector3(-14, 35, -88);
    this.crater = crater;

    // Nuvens low-poly
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const b = new THREE.Mesh(geo('cloud-blob', () => new THREE.IcosahedronGeometry(1, 0)), mat('#ffffff', { roughness: 1 }));
        b.scale.setScalar(2.2 + rnd() * 2.2);
        b.position.set(j * 2.6 - 4, rnd() * 1.5, rnd() * 2);
        c.add(b);
      }
      c.position.set(-120 + rnd() * 240, 30 + rnd() * 18, -60 - rnd() * 50);
      c.userData.speed = 0.6 + rnd() * 1.2;
      R.add(c);
      this.clouds.push(c);
    }
  }

  buildTerrain() {
    const R = this.root;
    const { pit, bridge } = LAYOUT;
    const dirt = mat('#8a5a3a');
    const dirtDark = mat('#6b4129');
    const grass = mat('#6fc24a');
    const grassDark = mat('#56a63a');
    const block = (x0, x1, top, depth = 12, withGrass = true) => {
      const w = x1 - x0;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, depth, 9, Math.max(1, Math.round(w / 3)), 3, 2), dirt);
      // bordas irregulares (low-poly)
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y < depth / 2 - 0.01) { p.setZ(i, p.getZ(i) + Math.sin(p.getX(i) * 1.3 + y) * 0.35); }
      }
      m.geometry.computeVertexNormals();
      m.position.set((x0 + x1) / 2, top - depth / 2, -0.5);
      m.receiveShadow = true;
      R.add(m);
      // estratos de rocha na face frontal + pedras incrustadas
      const bands = [[1.6, 0.7, '#9a6a44'], [3.4, 0.45, '#6b4129'], [5.6, 1.0, '#a8774e'], [8.2, 0.6, '#5e3a24']];
      for (const [dy, th, col] of bands) {
        if (dy + th / 2 > depth - 0.2) continue;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, th, 0.3), mat(col));
        b.position.set((x0 + x1) / 2, top - dy, 4.05);
        R.add(b);
      }
      const nStones = Math.max(1, Math.round(w / 4));
      for (let i = 0; i < nStones; i++) {
        const s = new THREE.Mesh(geo('face-stone', () => new THREE.DodecahedronGeometry(1, 0)), mat(i % 3 ? '#8d8479' : '#b59a6a'));
        const sz = 0.25 + ((i * 37) % 10) / 22;
        s.position.set(x0 + ((i + 0.5) / nStones) * w + Math.sin(i * 7.1) * 1.2, top - 1.2 - ((i * 53) % 70) / 10 * (depth > 6 ? 1 : 0.3), 4.1);
        s.scale.set(sz * 1.3, sz, sz * 0.6);
        s.rotation.set(i, i * 0.7, 0);
        if (s.position.y > top - depth + 0.4) R.add(s);
      }
      if (withGrass) {
        const gm = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.45, 9.4), grass);
        gm.position.set((x0 + x1) / 2, top - 0.15, -0.5);
        gm.receiveShadow = true;
        R.add(gm);
      }
    };
    block(LAYOUT.leftEnd, pit.x0, 0);
    block(pit.x1, bridge.x0, 0);
    block(bridge.x1, LAYOUT.rightEnd, 0);
    block(pit.x0, pit.x1, pit.floorY, 9, false);
    // paredes internas do fosso de lava (mais escuras)
    const lavaWall = new THREE.Mesh(new THREE.BoxGeometry(bridge.x1 - bridge.x0, 6, 1), dirtDark);
    lavaWall.position.set(0, LAYOUT.lavaY - 1, -4.6);
    R.add(lavaWall);

    // Espinhos no fundo do fosso do alçapão
    const spikeMat = mat('#b9bec7', { metalness: 0.6, roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        const s = new THREE.Mesh(geo('pit-spike', () => new THREE.ConeGeometry(0.18, 1.0, 4)), spikeMat);
        s.position.set(pit.x0 + 0.3 + i * 0.48, pit.floorY + 0.5, -1.1 + j * 1.1);
        R.add(s);
      }
    }

    // Tufos de grama e flores
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 70; i++) {
      const x = LAYOUT.leftEnd + 4 + rnd() * (LAYOUT.rightEnd - LAYOUT.leftEnd - 8);
      if ((x > pit.x0 - 0.5 && x < pit.x1 + 0.5) || (x > bridge.x0 - 0.5 && x < bridge.x1 + 0.5)) continue;
      const z = -4 + rnd() * 3.2 + (rnd() < 0.4 ? 5.8 : 0);
      const tuft = new THREE.Mesh(geo('tuft', () => new THREE.ConeGeometry(0.18, 0.55, 3)), i % 3 ? grassDark : grass);
      tuft.position.set(x, 0.3, z);
      tuft.rotation.z = (rnd() - 0.5) * 0.5;
      R.add(tuft);
      if (i % 4 === 0) {
        const f = new THREE.Mesh(geo('flower', () => new THREE.OctahedronGeometry(0.16)), mat(['#ff5fa2', '#ffe14d', '#ffffff', '#b06bff'][i % 4]));
        f.position.set(x + 0.2, 0.45, z + 0.1);
        R.add(f);
      }
    }
  }

  buildLava() {
    const { bridge, lavaY } = LAYOUT;
    const g = new THREE.PlaneGeometry(bridge.x1 - bridge.x0 + 0.6, 12, 36, 24);
    g.rotateX(-Math.PI / 2);
    this.lavaMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `uniform float time; varying vec2 vUv; varying float vH;
        void main(){ vUv = uv; vec3 p = position;
          float h = sin(p.x*1.3 + time*1.7)*0.12 + cos(p.z*1.7 - time*1.2)*0.1 + sin((p.x+p.z)*2.3 + time*2.5)*0.05;
          p.y += h; vH = h;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
      fragmentShader: `uniform float time; varying vec2 vUv; varying float vH;
        float n(vec2 q){ return sin(q.x)*sin(q.y); }
        void main(){
          vec2 q = vUv*vec2(9.0,7.0);
          float f = n(q + vec2(time*0.4, time*0.25)) + 0.5*n(q*2.1 - vec2(time*0.6, -time*0.3)) + 0.25*n(q*4.3 + time*0.5);
          f = f*0.5 + 0.5 + vH*1.5;
          vec3 dark = vec3(0.55, 0.06, 0.02); vec3 hot = vec3(1.0, 0.45, 0.05); vec3 white = vec3(1.0, 0.92, 0.45);
          vec3 c = mix(dark, hot, smoothstep(0.25, 0.7, f));
          c = mix(c, white, smoothstep(0.82, 1.05, f));
          gl_FragColor = vec4(c, 1.0); }`,
    });
    const lava = new THREE.Mesh(g, this.lavaMat);
    lava.position.set((bridge.x0 + bridge.x1) / 2, lavaY, -1.5);
    this.root.add(lava);
  }

  buildProps() {
    const R = this.root;
    const wood = mat('#6e4420');
    const woodLight = mat('#8f5a2c');
    const { bridge, trapdoor, boulders, spawnX } = LAYOUT;

    // Postes da ponte
    for (const x of [bridge.x0 - 0.35, bridge.x1 + 0.35]) {
      for (const z of [1.5, -1.5]) {
        const post = new THREE.Mesh(geo('bpost', () => new THREE.CylinderGeometry(0.16, 0.2, 1.9, 6)), wood);
        post.position.set(x, 0.3, z);
        post.castShadow = true;
        R.add(post);
        const cap = new THREE.Mesh(geo('bpost-cap', () => new THREE.ConeGeometry(0.24, 0.3, 6)), woodLight);
        cap.position.set(x, 1.38, z);
        R.add(cap);
      }
    }
    // Poste do alçapão
    const tpost = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, trapdoor.postTop + 0.6, 6), wood);
    tpost.position.set(trapdoor.postX, (trapdoor.postTop + 0.6) / 2 - 0.3, -0.4);
    tpost.castShadow = true;
    R.add(tpost);
    const tarm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.22), wood);
    tarm.position.set(trapdoor.postX - 0.3, trapdoor.postTop, -0.2);
    R.add(tarm);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.1), woodLight);
    sign.position.set(trapdoor.postX + 0.15, 1.6, 0.0);
    sign.rotation.z = 0.08;
    R.add(sign);
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), mat('#f3ead2'));
    skull.position.set(trapdoor.postX + 0.15, 1.65, 0.1);
    R.add(skull);

    // Árvore seca segurando o pedregulho A
    const A = boulders[0];
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, A.anchor[1] + 1.5, 6), mat('#5a3d2b'));
    trunk.position.set(A.anchor[0] - 3.4, (A.anchor[1] + 1.5) / 2 - 0.5, -1.2);
    trunk.rotation.z = -0.05;
    trunk.castShadow = true;
    R.add(trunk);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 4.6, 5), mat('#5a3d2b'));
    branch.position.set(A.anchor[0] - 1.4, A.anchor[1] + 0.35, -0.6);
    branch.rotation.set(0.15, 0, -1.35);
    branch.castShadow = true;
    R.add(branch);
    for (const [bx, by, r] of [[-4.2, 2.2, 0.5], [-2.8, 2.9, 0.4]]) {
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 2, 4), mat('#5a3d2b'));
      twig.position.set(A.anchor[0] + bx + 1, A.anchor[1] + by - 1, -1.2);
      twig.rotation.z = r;
      R.add(twig);
    }

    // Guindaste de madeira segurando o pedregulho B
    const B = boulders[1];
    const cpost = new THREE.Mesh(new THREE.BoxGeometry(0.5, B.anchor[1] + 1, 0.5), wood);
    cpost.position.set(B.anchor[0] + 3.0, (B.anchor[1] + 1) / 2 - 0.3, -1.4);
    cpost.castShadow = true;
    R.add(cpost);
    const carm = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.35, 0.35), wood);
    carm.position.set(B.anchor[0] + 1.4, B.anchor[1] + 0.2, -0.7);
    carm.castShadow = true;
    R.add(carm);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 0.25), woodLight);
    brace.position.set(B.anchor[0] + 2.2, B.anchor[1] - 1.1, -1.0);
    brace.rotation.z = -0.7;
    R.add(brace);
    const pulley = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 4, 8), mat('#444', { metalness: 0.5 }));
    pulley.position.set(B.anchor[0], B.anchor[1] - 0.05, 0);
    R.add(pulley);

    // Andaimes com barris de pólvora
    for (const [px, py] of LAYOUT.platforms) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 2.8), woodLight);
      board.position.set(px, py, 0);
      board.castShadow = true; board.receiveShadow = true;
      R.add(board);
      for (const sx of [-0.9, 0.9]) {
        for (const sz of [-1.25, 1.25]) {
          const leg = new THREE.Mesh(geo('scaf-leg', () => new THREE.CylinderGeometry(0.09, 0.11, 1, 5)), wood);
          leg.scale.y = py;
          leg.position.set(px + sx, py / 2, sz);
          leg.castShadow = true;
          R.add(leg);
        }
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.1, py * 1.15, 0.1), wood);
      cross.position.set(px, py / 2, -1.25);
      cross.rotation.z = 0.55;
      R.add(cross);
    }

    // Caverna dos invasores
    const cave = new THREE.Group();
    cave.position.set(spawnX - 3.2, 0, -0.8);
    const rocks = [[0, 3.5, 0, 4.2], [-2.8, 2, 1, 3.2], [2.2, 6, -0.5, 3], [-1, 7.2, -1, 3.4], [3.2, 2.0, 1.2, 2.2]];
    for (const [x, y, z, s] of rocks) {
      const r = new THREE.Mesh(geo('cave-rock', () => new THREE.DodecahedronGeometry(1, 0)), mat('#6a5f66'));
      r.position.set(x, y, z);
      r.scale.set(s, s * 0.9, s);
      r.rotation.set(x, y, z);
      r.castShadow = true;
      cave.add(r);
    }
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(2.3, 9, 0, Math.PI), mat('#120a12'));
    mouth.position.set(2.4, 0.05, 3.6);
    mouth.rotation.y = 0.9;
    mouth.scale.set(1, 1.25, 1);
    cave.add(mouth);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(geo('cave-eye', () => new THREE.SphereGeometry(0.14, 5, 4)), mat('#ff2a2a', { emissive: '#ff0000', emissiveIntensity: 2 }));
      eye.position.set(2.6 + s * 0.35, 1.7, 3.9);
      cave.add(eye);
    }
    R.add(cave);

    // Árvores: lado dos invasores (secas, sombrias) / lado da torre (verdes)
    const tree = (x, z, s, alive) => {
      const t = new THREE.Group();
      const tr = new THREE.Mesh(geo('tree-trunk', () => new THREE.CylinderGeometry(0.22, 0.35, 2.4, 5)), mat(alive ? '#7a4a22' : '#4f3a30'));
      tr.position.y = 1.2;
      tr.castShadow = true;
      t.add(tr);
      if (alive) {
        for (const [yy, rr] of [[2.9, 1.5], [3.9, 1.15], [4.7, 0.75]]) {
          const c = new THREE.Mesh(geo(`tree-c-${rr}`, () => new THREE.ConeGeometry(rr, 1.6, 6)), mat(rr > 1 ? '#3f9c3a' : '#55b544'));
          c.position.y = yy;
          c.castShadow = true;
          t.add(c);
        }
      } else {
        for (const r of [-0.7, 0.6]) {
          const b = new THREE.Mesh(geo('dead-branch', () => new THREE.CylinderGeometry(0.05, 0.12, 1.4, 4)), mat('#4f3a30'));
          b.position.set(r * 0.5, 2.3, 0);
          b.rotation.z = r;
          t.add(b);
        }
      }
      t.position.set(x, 0, z);
      t.scale.setScalar(s);
      R.add(t);
    };
    for (const [x, z, s] of [[-27, -3.5, 1.1], [-19, -3.8, 0.9], [-9.5, -3.6, 0.8], [-36, -3, 1.3]]) tree(x, z, s, false);
    for (const [x, z, s] of [[9.5, -3.4, 1.0], [15.8, -3.8, 1.25], [27, -3.2, 1.3], [31, -2.5, 1.0], [13.5, 4.4, 0.8]]) tree(x, z, s, true);

    // Pedras decorativas
    for (const [x, z, s] of [[-24, 3.8, 0.6], [-5, -3.9, 0.7], [18.5, 3.9, 0.5], [-33.5, 3.5, 0.8], [5.8, -3.7, 0.6]]) {
      const r = new THREE.Mesh(geo('deco-rock', () => new THREE.DodecahedronGeometry(1, 0)), mat('#8d8479'));
      r.position.set(x, s * 0.4, z);
      r.scale.set(s * 1.3, s, s);
      r.castShadow = true;
      R.add(r);
    }
  }

  /** Efeito visual da erupção (as bombas de lava são criadas pelo Game). */
  eruptFx() {
    this.eruptT = 2.5;
    const p = this.volcanoTop;
    for (let i = 0; i < 25; i++) {
      this.particles.emit(p.x, p.y + 12, { pool: 'glow', count: 1, speed: 22, dir: { x: 0, y: 1 }, spread: 0.5, colors: ['#ffb02e', '#ff5a12', '#ffe066'], size: [1.2, 2.4], life: [1.5, 2.5], gravity: 12, drag: 0.3, floor: false, z: p.z, zSpread: 6 });
    }
  }

  update(dt, cameraX = 0) {
    this.t += dt;
    this.lavaMat.uniforms.time.value = this.t;
    this.lavaLight.intensity = 55 + Math.sin(this.t * 7) * 8 + Math.sin(this.t * 13) * 5;
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 140) c.position.x = -140;
    }
    // fumaça do vulcão
    if (Math.random() < 0.25) {
      const p = this.volcanoTop;
      this.particles.emit(p.x + (Math.random() - 0.5) * 6, p.y + 12, { count: 1, speed: 2, dir: { x: 0.3, y: 1 }, spread: 0.4, colors: ['#4b4552', '#5f5866', '#3a3540'], size: [3, 5], life: [4, 6], gravity: -1.5, drag: 0.2, floor: false, grow: true, z: p.z, zSpread: 4 });
    }
    // bolhas e brasas na lava
    if (Math.random() < 0.35) {
      const { bridge, lavaY } = LAYOUT;
      const x = bridge.x0 + Math.random() * (bridge.x1 - bridge.x0);
      this.particles.emit(x, lavaY + 0.2, { pool: 'glow', count: 1 + ((Math.random() * 3) | 0), speed: 3, dir: { x: 0, y: 1 }, spread: 0.6, colors: ['#ffb02e', '#ff6a1a', '#ffe066'], size: [0.12, 0.3], life: [0.6, 1.4], gravity: -1, drag: 1, floor: false, z: -1 + Math.random() * 3 });
    }
    this.eruptT = Math.max(0, this.eruptT - dt);
    this.volcanoLight.intensity = this.eruptT > 0 ? 8000 * (this.eruptT / 2.5) : 0;
    this.crater.material.emissiveIntensity = 1.6 + this.eruptT;
    void cameraX;
  }
}
