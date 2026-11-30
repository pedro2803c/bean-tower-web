// Fontes oficiais (locais, empacotadas pelo Vite):
// BEAN TOWER BOLD = Lilita One · REGULAR = Nunito · COMIC = Comic Neue
import '@fontsource/lilita-one/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/800.css';
import '@fontsource/comic-neue/700.css';
import { initPhysics } from './core/Physics.js';
import { Game } from './core/Game.js';
import { hydrateIcons } from './ui/icons.js';

// Dicas verdadeiras sobre o jogo (nada de promessas que ainda não existem).
const TIPS = [
  'Desenhe o contorno da pedra e arraste para trás para lançar, como um estilingue!',
  'Pedras maiores são mais pesadas: saem mais devagar, mas batem com mais força.',
  'Corte a corda da ponte com a Tesoura e mande os invasores direto para a lava!',
  'Barris de pólvora explodem com qualquer pancada forte. Use isso!',
  'O Saltador pula buracos e espinhos. Recebe ele com uma pedrada no ar!',
  'O Ladrão rouba energia e foge. Derrube-o antes que escape!',
  'Atchim! O Espirro do Rei arremessa tudo na área, até para a lava.',
  'Chamar a próxima onda antes da hora dá energia bônus de coragem.',
];

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch { return false; }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

async function boot() {
  hydrateIcons();
  const loading = document.getElementById('loading');
  const label = loading.querySelector('.loading-text');
  const fill = document.getElementById('loading-fill');
  const pct = document.getElementById('loading-pct');
  const bar = loading.querySelector('.loading-bar');
  const tipEl = document.getElementById('loading-tip');
  let tipI = Math.floor(Math.random() * TIPS.length);
  tipEl.textContent = TIPS[tipI];
  const tipTimer = setInterval(() => { tipI = (tipI + 1) % TIPS.length; tipEl.textContent = TIPS[tipI]; }, 3500);
  // progresso REAL: cada etapa concluída avança a barra
  const progress = (p, text) => {
    fill.style.width = `${p}%`;
    pct.textContent = `${Math.round(p)}%`;
    bar.setAttribute('aria-valuenow', String(Math.round(p)));
    if (text) label.textContent = text;
  };

  if (!hasWebGL()) {
    clearInterval(tipTimer);
    label.textContent = 'Este navegador/dispositivo não suporta WebGL. Ative a aceleração de hardware e tente novamente.';
    return;
  }
  try {
    progress(5, 'Afiando as fontes…');
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
    progress(20, 'Acordando a física…');
    await nextFrame();
    await initPhysics();
    progress(55, 'Montando a torre…');
    await nextFrame();
    const game = new Game(document.getElementById('game'), document.getElementById('fx2d'));
    window.__BT = game; // gancho para testes automatizados / depuração
    progress(90, 'Chamando os invasores…');
    await nextFrame();
    progress(100, 'Pronto!');
    clearInterval(tipTimer);
    loading.classList.add('done');
    setTimeout(() => loading.classList.add('hidden'), 350);
  } catch (err) {
    clearInterval(tipTimer);
    console.error(err);
    label.textContent = `Erro ao iniciar: ${err.message}. Recarregue a página ou tente outro navegador.`;
  }
}

boot();
