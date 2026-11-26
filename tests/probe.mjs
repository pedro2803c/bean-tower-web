// Sonda de depuração: executa uma expressão JS na página a cada intervalo e imprime o resultado.
// Uso: node tests/probe.mjs "<expr>" [vezes] [intervaloMs] [setupExpr]
import { chromium } from 'playwright-core';

const [expr, times = '5', every = '500', setup = ''] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.text()); });
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => window.__BT, null, { timeout: 30000 });
if (setup) await page.evaluate(setup);
for (let i = 0; i < +times; i++) {
  console.log(i, JSON.stringify(await page.evaluate(expr)));
  await new Promise((r) => setTimeout(r, +every));
}
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await browser.close();
