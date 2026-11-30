// Capturas da identidade visual oficial em desktop e celular (retrato e paisagem).
// Uso: npm run dev (em outro terminal) e depois: node tests/identity-shots.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://localhost:5173/';
const OUT = path.resolve('tests/screens/identity');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BT_CHANNEL || 'msedge', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
let fails = 0;
const check = (n, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? ` — ${info}` : ''}`); };

const VIEWS = [
  ['desktop', { viewport: { width: 1600, height: 900 } }],
  ['m-landscape', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ['m-portrait', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
];
for (const [name, opts] of VIEWS) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const seen = [];
  await page.exposeFunction('__seenPct', (v) => seen.push(v));
  await page.addInitScript(() => {
    new MutationObserver(() => { const el = document.getElementById('loading-pct'); if (el) window.__seenPct?.(el.textContent); })
      .observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.__BT && document.getElementById('loading').classList.contains('hidden'), null, { timeout: 60000 });
  if (name === 'desktop') check('barra de carregamento avança por etapas reais até 100%', seen.includes('100%') && seen.length >= 3, seen.join(' → '));
  // mostra o loading congelado em 72% só para a captura
  await page.evaluate(() => {
    const l = document.getElementById('loading');
    l.classList.remove('hidden', 'done');
    document.getElementById('loading-fill').style.width = '72%';
    document.getElementById('loading-pct').textContent = '72%';
    l.querySelector('.loading-text').textContent = 'Carregando…';
    document.getElementById('loading-tip').textContent = 'Desenhe o contorno da pedra e arraste para trás para lançar, como um estilingue!';
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}-1-loading.png` });
  await page.evaluate(() => document.getElementById('loading').classList.add('hidden'));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}-2-menu.png` });
  const fonts = await page.evaluate(() => ['Lilita One', 'Nunito', 'Comic Neue'].map((f) => document.fonts.check(`16px "${f}"`)));
  if (name === 'desktop') check('3 fontes oficiais carregadas (Bold, Regular, Comic)', fonts.every(Boolean), JSON.stringify(fonts));
  const icons = await page.evaluate(() => document.querySelectorAll('[data-icon] svg').length);
  check(`${name}: ícones SVG oficiais aplicados`, icons >= 10, `${icons} ícones`);
  await page.evaluate(() => window.__BT.startGame());
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${name}-3-hud.png` });
  // pedra pronta + mira
  await page.evaluate(async () => {
    const g = window.__BT; const T = g.tools; g.waves.state = 'idle';
    const RS = await import('/src/systems/RockShape.js');
    const pts = []; for (let i = 0; i <= 32; i++) pts.push({ x: 1.6 * Math.cos(i / 32 * 6.2832), y: 1.6 * Math.sin(i / 32 * 6.2832) });
    T.createRock(RS.validateStroke(pts, { maxArea: 9, maxVolume: 9, maxMass: 99, maxPieces: 9 }));
    T.rock.state = 'aiming'; T.rock.aim = { sx: g.width * 0.55, sy: g.height * 0.5, cx: g.width * 0.62, cy: g.height * 0.62 };
    g.ui.rockMeter(RS.validateStroke(pts, { maxArea: 9, maxVolume: 9, maxMass: 99, maxPieces: 9 }), (await import('/src/config/gameplay.js')).rockLimits(1));
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}-4-aim.png` });
  await page.evaluate(() => { const g = window.__BT; g.tools.cancelAllRock(); g.onAllWavesCleared(); });
  await page.waitForSelector('#endscreen:not(.hidden)', { timeout: 15000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}-5-victory.png` });
  const clipped = await page.evaluate(() => [...document.querySelectorAll('#endscreen button')].some((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }));
  check(`${name}: botões da vitória cabem na tela`, !clipped);
  check(`${name}: sem erros de JS`, errs.length === 0, errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} falha(s)` : 'tudo ok');
process.exit(fails ? 1 : 0);
