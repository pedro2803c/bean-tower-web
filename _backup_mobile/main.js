import { initPhysics } from './core/Physics.js';
import { Game } from './core/Game.js';

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch { return false; }
}

async function boot() {
  const loading = document.getElementById('loading');
  const label = loading.querySelector('.loading-text');
  if (!hasWebGL()) {
    label.textContent = 'Este navegador/dispositivo não suporta WebGL. Ative a aceleração de hardware e tente novamente.';
    return;
  }
  try {
    label.textContent = 'Carregando física…';
    await initPhysics();
    label.textContent = 'Montando a torre…';
    const game = new Game(document.getElementById('game'), document.getElementById('fx2d'));
    window.__BT = game; // gancho para testes automatizados / depuração
    loading.classList.add('hidden');
  } catch (err) {
    console.error(err);
    label.textContent = `Erro ao iniciar: ${err.message}. Recarregue a página ou tente outro navegador.`;
  }
}

boot();
