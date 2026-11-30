// Testes do "Draw Your Rock" com entrada real (mouse e toque via CDP) no Edge/Chrome headless.
// Uso: npm run dev (em outro terminal) e depois: node tests/rock-draw.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://localhost:5173/';
const OUT = path.resolve('tests/screens/rock');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BT_CHANNEL || 'msedge', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const results = [];
const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? ` — ${info}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setup(page) {
  await page.goto(URL);
  await page.waitForFunction(() => window.__BT && document.getElementById('loading').classList.contains('hidden'), null, { timeout: 60000 });
  await page.evaluate(() => window.__BT.startGame());
  await page.evaluate(() => { const g = window.__BT; g.waves.state = 'idle'; g.energy = 100; g.volcanoTimer = 1e9; });
  await sleep(300);
}
const G = (page, fn, arg) => page.evaluate(fn, arg);
const scr = (page, x, y) => G(page, ([x, y]) => { const g = window.__BT; return g.toScreen(g.camera.position.clone().set(x, y, 0)); }, [x, y]);

/** Contorno no plano do cenário: lista de pontos de mundo → pontos de tela. */
async function shapeScreen(page, worldPts) {
  const out = [];
  for (const [x, y] of worldPts) out.push(await scr(page, x, y));
  return out;
}
const circle = (cx, cy, r, n = 48) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)]);
const star = (cx, cy, r1, r2, k) => Array.from({ length: 2 * k + 1 }, (_, i) => { const r = i % 2 ? r2 : r1; const a = (i / (2 * k)) * Math.PI * 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
// interpola para gerar movimento contínuo (como um dedo/mouse real)
function densify(pts, step = 6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

async function mouseDraw(page, worldPts) {
  const pts = densify(await shapeScreen(page, worldPts));
  await page.mouse.move(pts[0].x, pts[0].y);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y);
  await page.mouse.up();
  await sleep(120);
}
async function mouseDrag(page, from, to, release = true) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const p of densify([from, to], 10).slice(1)) await page.mouse.move(p.x, p.y);
  if (release) await page.mouse.up();
}
const rockState = (page) => G(page, () => window.__BT.tools.rock.state);
const rockCount = (page) => G(page, () => window.__BT.entities.filter((e) => e.kind === 'rock' && !e.removed).length);
const panelOver = (page) => G(page, () => [...document.querySelectorAll('#rock-panel .bar-row')].map((r) => r.classList.contains('over')));

// ===================================================================== DESKTOP (mouse)
{
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await setup(page);
  const limits = await G(page, () => ({ phase: window.__BT.phase }));

  // --- Regra 1: validação
  await mouseDraw(page, circle(-3, 8, 0.6).slice(0, 26));
  check('contorno aberto é recusado', (await rockState(page)) === 'idle' && (await rockCount(page)) === 0);

  await mouseDraw(page, [[-5, 7], [-2, 10], [-2, 7], [-5, 10], [-5, 7]]);
  check('contorno que se cruza é recusado', (await rockState(page)) === 'idle' && (await rockCount(page)) === 0);

  // grande demais: círculo desenhado r = 2,6 m → pedra ≈ 3,4 m² (limite Fase 1 = 1,6)
  const en0 = await G(page, () => window.__BT.energy);
  await mouseDraw(page, circle(-3, 8, 2.6));
  const bigInfo = await G(page, () => ({ st: window.__BT.tools.rock.state, msg: document.getElementById('rock-msg').textContent, panel: !document.getElementById('rock-panel').classList.contains('hidden') }));
  const over = await panelOver(page);
  check('pedra acima da área é recusada (sem redimensionar)', bigInfo.st === 'idle' && (await rockCount(page)) === 0 && over[0] === true, JSON.stringify({ ...bigInfo, over }));
  await page.screenshot({ path: `${OUT}/01-over-limit.png` });
  check('recusa não gasta energia', Math.abs((await G(page, () => window.__BT.energy)) - en0) < 2);

  // complexidade: estrela de 12 pontas → muitas partes convexas (limite 4)
  await mouseDraw(page, star(-3, 8, 1.6, 0.8, 12));
  const ov2 = await panelOver(page);
  check('pedra complexa demais é recusada', (await rockCount(page)) === 0 && ov2[3] === true, JSON.stringify(ov2));

  // --- desenho válido (forma côncava em "L") → geração 3D + física
  const L = [[-5, 6.5], [-2.6, 6.5], [-2.6, 7.6], [-3.9, 7.6], [-3.9, 9.6], [-5, 9.6], [-5, 6.5]];
  await mouseDraw(page, L);
  const made = await G(page, () => {
    const g = window.__BT; const r = g.tools.rock.held;
    return r && { st: g.tools.rock.state, pieces: r.pieces.length, colliders: r.colliders.length, verts: r.outline.length, area: r.stats.area, mass: r.stats.mass, kinematic: r.body.isKinematic(), concave: r.pieces.length > 1 };
  });
  check('desenho válido gera pedra 3D com física', made && made.st === 'ready' && made.colliders >= 2 && made.kinematic, JSON.stringify(made));
  check('formato côncavo preservado (várias peças convexas, 6 vértices)', made && made.concave && made.verts === 6);
  await sleep(300);
  await page.screenshot({ path: `${OUT}/02-ready.png` });

  // --- cancelamentos
  const rockScr = await G(page, () => { const g = window.__BT; const p = g.tools.rock.held.body.translation(); return g.toScreen(g.camera.position.clone().set(p.x, p.y, 0)); });
  await mouseDrag(page, { x: 900, y: 500 }, { x: 910, y: 505 }); // menor que a zona morta
  check('soltar dentro da zona morta cancela a mira', (await rockState(page)) === 'ready');
  await mouseDrag(page, { x: 900, y: 500 }, { x: 1100, y: 600 }, false);
  check('arrastar entra em mira', (await rockState(page)) === 'aiming');
  await page.screenshot({ path: `${OUT}/03-aiming.png` });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  check('Esc cancela a mira antes do lançamento', (await rockState(page)) === 'ready' && (await G(page, () => window.__BT.state)) === 'playing');
  await page.mouse.click(800, 400, { button: 'right' });
  check('botão direito descarta a pedra (sem gastar energia)', (await rockState(page)) === 'idle' && Math.abs((await G(page, () => window.__BT.energy)) - en0) < 3);
  await sleep(200);

  // --- câmera andando durante o desenho (A/D) não pode deformar a pedra
  await page.keyboard.down('KeyD');
  await mouseDraw(page, circle(-3, 8, 1.4));
  await page.keyboard.up('KeyD');
  check('mover a câmera durante o desenho não deforma a pedra', (await rockState(page)) === 'ready', await G(page, () => document.getElementById('rock-msg').textContent));
  await page.mouse.click(800, 400, { button: 'right' });
  await G(page, () => { const g = window.__BT; g.cam.tx = -2; g.cam.x = -2; });
  await sleep(300);

  // --- lançamento: direção oposta ao arraste, impulso físico real
  await mouseDraw(page, circle(-3, 8, 1.4));
  check('círculo válido fica pronto', (await rockState(page)) === 'ready');
  const enA = await G(page, () => window.__BT.energy);
  await mouseDrag(page, { x: 900, y: 500 }, { x: 1080, y: 650 }, false); // arrasta para direita/baixo
  const pred = await G(page, () => { const t = window.__BT.tools; const s = t.aimShot(); return { s, traj: t.trajectory(s, 60), anchor: t.rock.held.body.translation() }; });
  check('pré-visualização da trajetória calculada', pred.traj.length > 5 && pred.s.valid, `${pred.traj.length} pontos, força ${(pred.s.power * 100).toFixed(0)}%`);
  check('direção oposta ao arraste (esquerda e para cima)', pred.s.dirX < 0 && pred.s.dirY > 0);
  await page.screenshot({ path: `${OUT}/04-trajectory.png` });
  const t0 = await G(page, () => window.__BT.simTime);
  await page.mouse.up();
  await page.waitForFunction(() => { const r = window.__BT.entities.find((e) => e.kind === 'rock' && e.launchInfo); return !!r; }, null, { timeout: 5000 });
  const li = await G(page, () => { const r = window.__BT.entities.find((e) => e.kind === 'rock' && e.launchInfo); return { ...r.launchInfo, statsMass: r.stats.mass, dyn: r.body.isDynamic() }; });
  const vMeas = Math.hypot(li.v.x, li.v.y);
  check('impulso real: v = J / m (Rapier)', li.dyn && Math.abs(vMeas - li.impulse / li.mass) / vMeas < 0.03, `J ${li.impulse.toFixed(1)} · m ${li.mass.toFixed(2)} (desenho ${li.statsMass.toFixed(2)}) · v ${vMeas.toFixed(2)} m/s`);
  check('massa do Rapier = volume × densidade do desenho', Math.abs(li.mass - li.statsMass) / li.statsMass < 0.03);
  check('energia gasta só no lançamento', (await G(page, () => window.__BT.energy)) < enA - 5);
  // posição real vs prevista após 0,5 s de simulação (antes de bater em algo)
  await page.waitForFunction((t) => window.__BT.simTime > t + 0.55, t0, { timeout: 5000 });
  const real = await G(page, () => { const r = window.__BT.entities.find((e) => e.kind === 'rock' && e.launchInfo); const p = r.body.translation(); return { x: p.x, y: p.y, tl: r.age }; });
  const tl = real.tl; // tempo desde o impulso (age conta depois do impulso)
  const gy = -22;
  const px = pred.anchor.x + li.v.x * tl, py = pred.anchor.y + li.v.y * tl + 0.5 * gy * tl * tl;
  check('trajetória real segue a prevista (física, não animação)', Math.hypot(real.x - px, real.y - py) < 0.6, `erro ${Math.hypot(real.x - px, real.y - py).toFixed(2)} m em ${tl.toFixed(2)} s`);
  await sleep(400);
  await page.screenshot({ path: `${OUT}/05-flight.png` });

  // --- influência da massa e limites de força (mesmo arraste)
  const shots = await G(page, async () => {
    const g = window.__BT; const t = g.tools;
    const RS = await import('/src/systems/RockShape.js');
    const mk = (r) => { const pts = []; for (let i = 0; i < 40; i++) pts.push({ x: r * Math.cos(i / 40 * 6.283), y: r * Math.sin(i / 40 * 6.283) }); pts.push(pts[0]); return RS.validateStroke(pts, { maxArea: 99, maxVolume: 99, maxMass: 99, maxPieces: 99 }); };
    const res = {};
    for (const [name, r] of [['leve', 0.9], ['pesada', 1.75]]) {
      t.cancelAllRock(); t.cd.rock = 0;
      t.createRock(mk(r));
      t.rock.state = 'aiming';
      const H = g.height;
      for (const [k, d] of [['min', 0.031], ['max', 0.9]]) {
        t.rock.aim = { sx: 0, sy: 0, cx: d * H * 0.7071, cy: d * H * 0.7071 };
        res[`${name}-${k}`] = t.aimShot();
      }
    }
    t.cancelAllRock();
    return res;
  });
  const sl = shots['leve-max'], sp = shots['pesada-max'];
  check('pedra pesada sai mais lenta e com mais impulso (peso importa)', sp.speed < sl.speed && sp.impulse > sl.impulse, `leve ${sl.mass.toFixed(2)}kg ${sl.speed.toFixed(1)}m/s J${sl.impulse.toFixed(0)} · pesada ${sp.mass.toFixed(2)}kg ${sp.speed.toFixed(1)}m/s J${sp.impulse.toFixed(0)}`);
  const cfg = await G(page, async () => (await import('/src/config/gameplay.js')).ROCK_LAUNCH);
  const all = Object.values(shots);
  check('força limitada entre mínimo e máximo', all.every((s) => s.impulse >= cfg.minImpulse - 1e-6 && s.impulse <= cfg.maxImpulse + 1e-6 && s.speed <= cfg.speedCap + 1e-6) && shots['leve-max'].power === 1 && shots['leve-min'].power < 0.02);

  // --- dano por energia de impacto
  const dmg = await G(page, async () => {
    const g = window.__BT; const t = g.tools;
    const RS = await import('/src/systems/RockShape.js');
    const pts = []; for (let i = 0; i < 40; i++) pts.push({ x: 1.4 * Math.cos(i / 40 * 6.283), y: 1.4 * Math.sin(i / 40 * 6.283) }); pts.push(pts[0]);
    const e = g.spawnEnemy('tanque');
    e.body.setTranslation({ x: -20, y: 1, z: 0 }, true);
    for (let i = 0; i < 10; i++) g.fixedStep(1 / 60);
    const hp0 = e.hp;
    t.cancelAllRock(); t.cd.rock = 0;
    const rock = t.createRock(RS.validateStroke(pts, { maxArea: 99, maxVolume: 99, maxMass: 99, maxPieces: 99 }));
    t.rock.held = null; t.rock.state = 'idle';
    rock.launch(0, 0); // vira dinâmica; reposiciona acima do inimigo
    rock.pendingImpulse = null; rock.body.setGravityScale(1, true);
    const ep = e.body.translation();
    rock.body.setTranslation({ x: ep.x, y: ep.y + 3.2, z: 0 }, true);
    rock.body.setLinvel({ x: 0, y: -18, z: 0 }, true);
    for (let i = 0; i < 40 && !rock.lastImpact; i++) g.fixedStep(1 / 60);
    return { hp0, hp1: e.hp, alive: e.alive, imp: rock.lastImpact, mass: rock.body?.mass() };
  });
  const expect = dmg.imp && 0.5 * dmg.mass * dmg.imp.speed ** 2 * 0.078;
  check('dano = k · ½ · m · v² no impacto', dmg.imp && Math.abs(dmg.imp.damage - expect) < 0.5 && (dmg.hp0 - dmg.hp1 >= dmg.imp.damage - 0.5 || !dmg.alive), JSON.stringify({ ...dmg, expect: expect && +expect.toFixed(1) }));
  check('sem erros de JS (desktop)', errs.length === 0, errs.join(' | '));
  await page.close();
}

// ===================================================================== CELULAR PAISAGEM (toque real via CDP)
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await setup(page);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
  const pts = densify(await shapeScreen(page, circle(-3, 9, 1.4)), 5);
  await touch('touchStart', pts[0]);
  for (const p of pts.slice(1)) await touch('touchMove', p);
  await page.screenshot({ path: `${OUT}/m-01-drawing.png` });
  await touch('touchEnd');
  await sleep(200);
  check('toque: desenho cria a pedra', (await rockState(page)) === 'ready');
  const panelVisible = await G(page, () => {
    const r = document.getElementById('rock-panel').getBoundingClientRect();
    return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
  });
  check('toque: painel de capacidade cabe na tela em paisagem', panelVisible);
  const a = { x: 430, y: 170 }, b = { x: 560, y: 270 };
  await touch('touchStart', a);
  for (const p of densify([a, b], 8).slice(1)) await touch('touchMove', p);
  check('toque: arrastar mira', (await rockState(page)) === 'aiming');
  await page.screenshot({ path: `${OUT}/m-02-aiming.png` });
  await touch('touchEnd');
  await page.waitForFunction(() => window.__BT.entities.some((e) => e.kind === 'rock' && e.launchInfo), null, { timeout: 5000 }).catch(() => {});
  const launched = await G(page, () => { const r = window.__BT.entities.find((e) => e.kind === 'rock' && e.launchInfo); return r && r.launchInfo.v.x < 0; });
  check('toque: soltar lança a pedra', !!launched);
  // 2º dedo não interfere no desenho (espera o recarregamento de 0,35 s da pedra anterior)
  await page.waitForFunction(() => window.__BT.tools.cd.rock <= 0 && window.__BT.tools.rock.state === 'idle', null, { timeout: 5000 });
  const pts2 = densify(await shapeScreen(page, circle(-3, 9, 1.2)), 5);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts2[0].x, y: pts2[0].y, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts2[0].x, y: pts2[0].y, id: 1 }, { x: 60, y: 60, id: 2 }] });
  for (const p of pts2.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y, id: 1 }, { x: 60, y: 60, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: 60, y: 60, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(200);
  check('toque: segundo dedo não estraga o desenho', (await rockState(page)) === 'ready', await G(page, () => window.__BT.tools.rock.state + ' · ' + document.getElementById('rock-msg').textContent));
  check('sem erros de JS (celular)', errs.length === 0, errs.join(' | '));
  await ctx.close();
}

await browser.close();
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} verificações passaram`);
process.exit(ok === results.length ? 0 : 1);
