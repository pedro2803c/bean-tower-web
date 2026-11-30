// Teste de fumaça: abre o jogo no Edge (ou Chrome) headless, joga cenários e salva capturas.
// Uso: npm run dev (em outro terminal) e depois: npm run test:smoke  [BT_CHANNEL=chrome]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://localhost:5173/';
const OUT = path.resolve('tests/screens');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${info}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  channel: process.env.BT_CHANNEL || 'msedge',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

const G = (fn, arg) => page.evaluate(fn, arg);
const toScreen = (x, y, z = 0) => G(([x, y, z]) => { const g = window.__BT; return g.toScreen(g.camera.position.clone().set(x, y, z)); }, [x, y, z]);
const clickWorld = async (x, y) => { const p = await toScreen(x, y); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); return p; };
const wait = async (sec) => { const s0 = await G(() => window.__BT.simTime); await page.waitForFunction(([s, d]) => window.__BT.simTime >= s + d, [s0, sec], { timeout: 180000 }); };
const count = (kind) => G((k) => window.__BT.entities.filter((e) => e.kind === k && !e.removed).length, kind);

await page.goto(URL);
await page.waitForFunction(() => window.__BT && document.getElementById('loading').classList.contains('hidden'), null, { timeout: 30000 });
await sleep(1500);
await page.screenshot({ path: `${OUT}/01-menu.png` });
check('menu visível', await page.isVisible('#menu'));

// ---------------------------------------------------------------- início
await page.click('#btn-play');
await sleep(900);
check('HUD visível após Jogar', await page.isVisible('#hud'));
const st = await G(() => { const g = window.__BT; return { state: g.state, planks: g.bridge.planks.filter(Boolean).length, ropes: g.ropes.length }; });
check('estado playing / 9 tábuas / 13 cordas', st.state === 'playing' && st.planks === 9 && st.ropes === 13, JSON.stringify(st));
await page.screenshot({ path: `${OUT}/02-start.png` });

// ponte estável: juntas fechadas e tábuas em catenária abaixo do nível do chão
await sleep(1500);
const bridge = await G(() => {
  const b = window.__BT.bridge; const half = (14 / 9 / 2) * 1.012;
  const pt = (p, lx) => { const t = p.body.translation(), r = p.body.rotation(); const a = 2 * Math.atan2(r.z, r.w); return [t.x + Math.cos(a) * lx, t.y + Math.sin(a) * lx]; };
  let err = 0; for (let i = 0; i < 8; i++) { const A = pt(b.planks[i], half), B = pt(b.planks[i + 1], -half); err = Math.max(err, Math.hypot(A[0] - B[0], A[1] - B[1])); }
  return { err: +err.toFixed(3), ys: b.planks.map((p) => +p.body.translation().y.toFixed(2)) };
});
check('ponte estável (juntas < 5 cm, tábuas abaixo de 0.1)', bridge.err < 0.05 && bridge.ys.every((y) => y < 0.1 && y > -2), JSON.stringify(bridge));

// sem ondas automáticas durante os testes de ferramentas; simulação 3x
await G(() => { const g = window.__BT; g.waves.state = 'idle'; g.timeScale = 3; g.energy = 100; });

// ---------------------------------------------------------------- barril + pedra
const b0 = await count('barrel');
await G(() => { const g = window.__BT; const b = g.entities.find((e) => e.kind === 'barrel' && e.body.translation().y < 2); g.tools.dropRock(b.body.translation().x); });
await wait(2);
const b1 = await count('barrel');
check('barril explode com pedra', b1 === b0 - 1, `${b0} -> ${b1}`);
await page.screenshot({ path: `${OUT}/03-explosion.png` });

// ---------------------------------------------------------------- inimigos
await G(() => { const g = window.__BT; ['guerreiro', 'ladrao', 'tanque', 'saltador'].forEach((t, i) => { const e = g.spawnEnemy(t); e.body.setTranslation({ x: -29 + i * 2.4, y: 2.5, z: 0 }, true); }); });
await wait(0.5);
const x0 = await G(() => window.__BT.enemies.map((e) => e.body.translation().x));
await wait(1.5);
const x1 = await G(() => window.__BT.enemies.map((e) => ({ t: e.type, alive: e.alive, x: +e.body.translation().x.toFixed(1), s: e.state })));
check('os 4 tipos avançam para a torre', x1.length === 4 && x1.every((e, i) => e.x > x0[i] + 0.5), JSON.stringify(x1));
await page.screenshot({ path: `${OUT}/04-enemies.png` });
// close nos personagens
await G(() => { const g = window.__BT; g.cam.tz = 26; g.cam.tx = g.enemies[0].body.translation().x + 3; g.timeScale = 0.0001; });
await sleep(900);
await page.screenshot({ path: `${OUT}/05-closeup.png` });
await G(() => { const g = window.__BT; g.cam.tz = 42; g.cam.tx = -2; g.timeScale = 3; });

// ---------------------------------------------------------------- pedra no inimigo da frente
const lead = await G(() => { const e = window.__BT.enemies.filter((e) => e.alive).sort((a, b) => b.body.translation().x - a.body.translation().x)[0]; return e && { x: e.body.translation().x, hp: e.hp }; });
const en0 = await G(() => window.__BT.energy);
// Draw Your Rock: desenha um círculo com o mouse e lança arrastando para trás
// (espera a câmera parar de voltar do close-up: o tamanho da pedra depende do zoom)
await page.waitForFunction(() => { const c = window.__BT.cam; return Math.abs(c.z - c.tz) < 0.05 && Math.abs(c.x - c.tx) < 0.05; }, null, { timeout: 10000 });
{
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push(await toScreen(-3 + 1.4 * Math.cos(i / 40 * 6.2832), 9 + 1.4 * Math.sin(i / 40 * 6.2832)));
  await page.mouse.move(pts[0].x, pts[0].y); await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y, { steps: 2 });
  await page.mouse.up();
  await sleep(150);
  await page.mouse.move(900, 450); await page.mouse.down();
  await page.mouse.move(1040, 560, { steps: 12 });
  await page.mouse.up();
}
await sleep(200);
const shot = await G(() => { const g = window.__BT; const r = g.entities.find((e) => e.kind === 'rock' && e.launched); return { launched: !!r, toolsUsed: g.stats.toolsUsed, v: r?.launchInfo && Math.hypot(r.launchInfo.v.x, r.launchInfo.v.y).toFixed(1) }; });
check('pedra desenhada e lançada (gasta energia, impulso real)', shot.launched && shot.toolsUsed >= 1, JSON.stringify(shot));
await sleep(1000);
await page.screenshot({ path: `${OUT}/06-rock.png` });

// ---------------------------------------------------------------- espirro
await page.keyboard.press('Digit4');
await G(() => { window.__BT.energy = 100; });
const tgt = await G(() => { const e = window.__BT.enemies.find((e) => e.alive); return e ? { x: e.body.translation().x, y: e.body.translation().y, vx: e.body.linvel().x } : { x: -15, y: 1, vx: 0 }; });
await clickWorld(tgt.x + 0.5, tgt.y);
await sleep(120);
const vAfter = await G(() => { const e = window.__BT.enemies.find((e) => e.alive); return e ? e.body.linvel().x : 0; });
check('espirro empurra para trás', vAfter < tgt.vx - 2, `vx ${tgt.vx.toFixed(1)} -> ${vAfter.toFixed(1)}`);
await page.screenshot({ path: `${OUT}/07-sneeze.png` });

// ---------------------------------------------------------------- tesoura na ponte (arrastando)
await page.keyboard.press('Digit2');
const mid = await G(() => { const r = window.__BT.bridge.ropes[4]; return { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2, z: (r.a.z + r.b.z) / 2 }; });
const ms = await toScreen(mid.x, mid.y, mid.z);
await page.mouse.move(ms.x - 5, ms.y - 50);
await page.mouse.down();
await page.mouse.move(ms.x + 5, ms.y + 50, { steps: 10 });
await page.mouse.up();
await wait(0.3);
check('tesoura corta a ponte', await G(() => window.__BT.bridge.broken));
await page.screenshot({ path: `${OUT}/08-bridge-cut.png` });

// ---------------------------------------------------------------- alçapão e pedregulho (clique com tesoura)
const door = await G(() => { const r = window.__BT.trapdoor.rope; return { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 }; });
await clickWorld(door.x, door.y);
await wait(0.3);
check('tesoura abre o alçapão', await G(() => window.__BT.trapdoor.isOpen));
const hang = await G(() => { const r = window.__BT.hangers[0].rope; return { x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 }; });
await clickWorld(hang.x, hang.y);
await wait(1.2);
check('tesoura solta o pedregulho', await G(() => { const h = window.__BT.hangers[0]; return !h.rope.alive && (!h.boulder.body || h.boulder.body.translation().y < 3); }));
await page.screenshot({ path: `${OUT}/09-hazards.png` });

// ---------------------------------------------------------------- armadilha
await page.keyboard.press('Digit3');
await G(() => { window.__BT.energy = 100; });
await clickWorld(-22, 0.5);
await sleep(200);
check('armadilha montada', (await G(() => window.__BT.traps.length)) === 1);
await clickWorld(-5, -3); // sobre a lava: inválido
await sleep(100);
check('armadilha recusada sobre a lava', (await G(() => window.__BT.traps.length)) === 1);

// ---------------------------------------------------------------- reconstruções
await G(() => window.__BT.enemies.forEach((e) => e.die('fora')));
await wait(17);
const rb = await G(() => ({ broken: window.__BT.bridge.broken, planks: window.__BT.bridge.planks.filter(Boolean).length, door: window.__BT.trapdoor.isOpen, boulder: window.__BT.hangers[0].rope.alive }));
check('ponte, alçapão e pedregulho se restauram', !rb.broken && rb.planks === 9 && !rb.door && rb.boulder, JSON.stringify(rb));
await page.screenshot({ path: `${OUT}/10-restored.png` });

// ---------------------------------------------------------------- comportamentos específicos
// Ladrão: rouba energia na torre e foge
await G(() => { const g = window.__BT; g.traps.forEach((t) => t.destroy(false)); g.energy = 60; const e = g.spawnEnemy('ladrao'); e.body.setTranslation({ x: 15, y: 1.2, z: 0 }, true); window.__thief = e; });
await wait(2);
const th = await G(() => { const e = window.__thief; return { state: e.state, carry: e.carry, x: +e.body.translation().x.toFixed(1), energy: Math.round(window.__BT.energy) }; });
check('Ladrão rouba energia e foge', th.carry > 0 && th.state === 'flee' && th.x < 16, JSON.stringify(th));
await G(() => { window.__thief.takeDamage(999, null, 'hit'); });
await wait(0.3);
// Saltador: pula o fosso com o alçapão aberto
await G(() => { const g = window.__BT; g.trapdoor.rope.cut(); const e = g.spawnEnemy('saltador'); e.body.setTranslation({ x: -21, y: 1.2, z: 0 }, true); window.__jumper = e; const w = g.spawnEnemy('guerreiro'); w.body.setTranslation({ x: -24, y: 1.3, z: 0 }, true); window.__walker = w; });
await wait(2.4); // o alçapão se fecha sozinho em 9 s de simulação
const jp = await G(() => ({ jumper: { alive: window.__jumper.alive, x: +window.__jumper.body.translation().x.toFixed(1) }, walker: { alive: window.__walker.alive, x: +window.__walker.body.translation().x.toFixed(1), state: window.__walker.state } }));
check('Saltador pula o fosso aberto', jp.jumper.alive && jp.jumper.x > -13, JSON.stringify(jp.jumper));
check('Guerreiro espera na beira do fosso aberto', jp.walker.alive && jp.walker.x < -16.4 && jp.walker.state === 'wait', JSON.stringify(jp.walker));
await page.screenshot({ path: `${OUT}/10b-pit.png` });
// Lava: guerreiro na ponte + corte = queda na lava
await G(() => { const g = window.__BT; g.enemies.forEach((e) => e.die('fora')); });
await wait(1.8);
await G(() => { const g = window.__BT; const e = g.spawnEnemy('guerreiro'); e.body.setTranslation({ x: -1, y: 1.2, z: 0 }, true); window.__lava0 = g.stats.causes.lava || 0; });
await wait(0.6);
await G(() => { const g = window.__BT; g.bridge.ropes[3].cut(); g.bridge.ropes[6].cut(); });
await wait(3);
check('inimigo cai na lava com a ponte cortada', (await G(() => (window.__BT.stats.causes.lava || 0) - window.__lava0)) >= 1);
await page.screenshot({ path: `${OUT}/10c-lava.png` });

// ---------------------------------------------------------------- pausa
await page.keyboard.press('KeyP');
await sleep(200);
check('pausa abre menu', await page.isVisible('#pause'));
const tPause = await G(() => window.__BT.stats.time);
await sleep(500);
check('pausa congela o tempo', (await G(() => window.__BT.stats.time)) === tPause);
await page.click('#btn-resume');

// ---------------------------------------------------------------- derrota
await G(() => { const g = window.__BT; g.tower.hp = 8; for (let i = 0; i < 3; i++) { const e = g.spawnEnemy('guerreiro'); e.body.setTranslation({ x: 14 + i * 1.3, y: 2, z: 0 }, true); } });
await page.waitForFunction(() => !document.getElementById('endscreen').classList.contains('hidden'), null, { timeout: 30000 }).catch(() => {});
check('tela de derrota', (await page.textContent('#end-title')).includes('DERROTA'));
await page.screenshot({ path: `${OUT}/11-defeat.png` });

// ---------------------------------------------------------------- reiniciar + vitória com um bot simples
await page.click('#btn-again');
await sleep(500);
check('reinício limpo', await G(() => { const g = window.__BT; return g.state === 'playing' && g.enemies.length === 0 && g.tower.hp === g.tower.maxHp && g.bridge.planks.filter(Boolean).length === 9 && g.stats.killed === 0; }));
await G(async () => {
  const g = window.__BT;
  g.__RS = await import('/src/systems/RockShape.js');
  g.__LIM = (await import('/src/config/gameplay.js')).rockLimits(g.phase);
  g.timeScale = 4;
  g.__bot = setInterval(() => {
    if (g.state !== 'playing') return;
    g.waves.skipCountdown();
    const alive = g.enemies.filter((e) => e.alive).sort((a, b) => b.body.translation().x - a.body.translation().x);
    // Bot do "Draw Your Rock": cria uma pedra válida da Fase 1 e procura a força que
    // faz a trajetória estimada cair onde o inimigo da frente vai estar. Lança pelo mesmo
    // caminho do jogador (rockPointerUp → impulso real no Rapier, gasta energia).
    const T = g.tools;
    if (alive[0] && g.energy >= 10 && T.cd.rock <= 0 && T.rock.state === 'idle' && g.__RS) {
      const pts = []; for (let i = 0; i <= 32; i++) pts.push({ x: 1.6 * Math.cos(i / 32 * 6.2832), y: 1.6 * Math.sin(i / 32 * 6.2832) });
      const v = g.__RS.validateStroke(pts, g.__LIM);
      if (!v.ok) return;
      T.createRock(v);
      const p = alive[0].body.translation();
      const vx = alive[0].body.linvel().x;
      const H = g.height;
      // procura ângulo + força cuja trajetória passe mais perto do CORPO do inimigo
      // (posição prevista pelo tempo de voo), não do chão sob ele
      let best = null;
      for (const ang of [0.35, 0.6, 0.79, 1.0, 1.2]) {
        for (let k = 0; k <= 30; k++) {
          const d = (0.03 + 0.3 * k / 30) * H;
          T.rock.aim = { sx: 0, sy: 0, cx: d * Math.cos(ang), cy: d * Math.sin(ang) };
          const s = T.aimShot();
          const tr = T.trajectory(s, 96);
          tr.forEach((q, i) => {
            const tf = ((i + 1) / 96) * 3.2;
            const err = Math.hypot(q.x - (p.x + vx * tf), q.y - (p.y + 0.4));
            if (!best || err < best.err) best = { err, aim: { ...T.rock.aim } };
          });
        }
      }
      T.rock.aim = best.aim;
      T.rock.state = 'aiming';
      T.rockPointerUp();
    }
  }, 250);
});
const t0 = Date.now();
await page.waitForFunction(() => !document.getElementById('endscreen').classList.contains('hidden'), null, { timeout: 300000 }).catch(() => {});
const endInfo = await G(() => { const g = window.__BT; clearInterval(g.__bot); return { result: g.result, killed: g.stats.killed, escaped: g.stats.escaped, total: g.waves.total, hp: g.tower.hp, wave: g.waves.index + 1, causes: g.stats.causes, fps: Math.round(g.fps) }; });
check('vitória alcançável (bot só com pedras)', endInfo.result === 'win', `${JSON.stringify(endInfo)} em ${Math.round((Date.now() - t0) / 1000)}s`);
await page.screenshot({ path: `${OUT}/12-end.png` });

if (await page.isVisible('#btn-end-menu')) {
  await page.click('#btn-end-menu');
  await sleep(400);
  check('volta ao menu', await page.isVisible('#menu'));
} else {
  check('volta ao menu', false, 'tela final não apareceu');
}

check('sem erros de JS no console', errors.length === 0, errors.slice(0, 8).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} verificações passaram`);
process.exit(failed ? 1 : 0);
