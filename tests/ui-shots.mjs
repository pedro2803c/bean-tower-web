// Capturas das telas do design system (desktop e celular) + checagem de navegação da confirmação.
// Uso: npm run dev (em outro terminal) e depois: node tests/ui-shots.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://localhost:5173/';
const OUT = path.resolve('tests/screens/ui');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BT_CHANNEL || 'msedge', headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
let fails = 0;
const check = (n, ok) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); };
const ready = (p) => p.waitForFunction(() => window.__BT && document.getElementById('loading').classList.contains('hidden'), null, { timeout: 60000 });

// Desktop
{
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await ready(p);
  await p.click('#btn-howto'); await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/d-howto.png` });
  await p.click('#btn-play'); await p.waitForTimeout(800);
  await p.keyboard.press('KeyP'); await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/d-pause.png` });
  await p.click('#btn-menu'); await p.waitForTimeout(500);
  check('confirmação aparece ao sair', await p.isVisible('#confirm'));
  await p.screenshot({ path: `${OUT}/d-confirm.png` });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  check('Esc cancela confirmação e mantém pausa', !(await p.isVisible('#confirm')) && await p.isVisible('#pause'));
  await p.click('#btn-menu'); await p.click('#confirm-yes'); await p.waitForTimeout(400);
  check('confirmar volta ao menu', await p.isVisible('#menu'));
  await p.click('#btn-play'); await p.waitForTimeout(500);
  await p.evaluate(() => { const g = window.__BT; g.tower.takeDamage(99999, null, 'melee'); });
  await p.waitForSelector('#endscreen:not(.hidden)', { timeout: 20000 });
  await p.waitForTimeout(800);
  check('derrota em vermelho', await p.evaluate(() => document.getElementById('endscreen').classList.contains('lose')));
  await p.screenshot({ path: `${OUT}/d-defeat.png` });
  check('sem erros de JS', errs.length === 0);
  if (errs.length) console.log(errs);
  await p.close();
}
// Celular retrato e paisagem (toque)
for (const [name, vp] of [['m-portrait', { width: 390, height: 844 }], ['m-landscape', { width: 844, height: 390 }]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(URL); await ready(p);
  await p.screenshot({ path: `${OUT}/${name}-menu.png` });
  await p.tap('#btn-play'); await p.waitForTimeout(3500);
  await p.screenshot({ path: `${OUT}/${name}-hud.png` });
  const overlap = await p.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const a = r('#toolbar'), b = r('.tc-pan'), c = r('.tc-zoom');
    const hit = (x, y) => x && y && y.width && !(x.right <= y.left || x.left >= y.right || x.bottom <= y.top || x.top >= y.bottom);
    const inView = a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight;
    return { hitPan: hit(a, b), hitZoom: hit(a, c), inView };
  });
  check(`${name}: barra de ferramentas visível e sem sobrepor controles`, overlap.inView && !overlap.hitPan && !overlap.hitZoom);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} falha(s)` : 'tudo ok');
process.exit(fails ? 1 : 0);
