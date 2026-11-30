import * as THREE from 'three';

const PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

/** Mouse + teclado. Converte o ponteiro para um ponto no plano de jogo (z = 0). */
export class Input {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.keys = new Set();
    this.pointer = { sx: 0, sy: 0, ndc: new THREE.Vector2(), world: new THREE.Vector3(), inside: false };
    this.ray = new THREE.Raycaster();
    // estado dos controles de toque (botões de câmera/zoom no celular)
    this.touchMove = { left: false, right: false, zoomIn: false, zoomOut: false };
    this.touch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    document.body.classList.toggle('touch', this.touch);
    this.wireTouch();

    // Só um ponteiro controla a ferramenta (evita que um 2º dedo estrague o desenho/mira).
    this.activeId = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) { game.tools.cancel?.(); return; } // botão direito cancela
      if (e.button !== 0) return;
      if (this.activeId !== null && this.activeId !== e.pointerId) return;
      this.activeId = e.pointerId;
      this.move(e);
      canvas.setPointerCapture?.(e.pointerId);
      game.sfx.unlock();
      this.updateWorld(game.camera);
      game.tools.pointerDown(this.pointer);
    });
    window.addEventListener('pointermove', (e) => {
      if (this.activeId !== null && e.pointerId !== this.activeId) return;
      this.move(e);
      this.updateWorld(game.camera);
      game.tools.pointerMove(this.pointer);
    });
    window.addEventListener('pointerup', (e) => {
      if (this.activeId !== null && e.pointerId !== this.activeId) return;
      this.activeId = null;
      game.tools.pointerUp();
    });
    // toque interrompido pelo sistema (notificação, gesto): cancela o gesto em andamento
    window.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this.activeId) return;
      this.activeId = null;
      if (game.tools.rockState === 'drawing' || game.tools.rockState === 'aiming') game.tools.cancel();
      game.tools.pointerUp();
    });
    canvas.addEventListener('pointerleave', () => { this.pointer.inside = false; });
    canvas.addEventListener('pointerenter', () => { this.pointer.inside = true; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); game.zoom(Math.sign(e.deltaY)); }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.repeat && !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
      game.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // Liga os botões de toque (câmera e zoom) e mantém o pressionar contínuo.
  wireTouch() {
    const root = document.getElementById('touch-controls');
    if (!root) return;
    const set = (k, v) => { if (k in this.touchMove) this.touchMove[k] = v; };
    for (const btn of root.querySelectorAll('[data-tc]')) {
      const key = btn.dataset.tc;
      const down = (e) => { e.preventDefault(); e.stopPropagation(); set(key, true); btn.classList.add('pressed'); };
      const up = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } set(key, false); btn.classList.remove('pressed'); };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  move(e) {
    const r = this.canvas.getBoundingClientRect();
    const p = this.pointer;
    p.sx = e.clientX - r.left;
    p.sy = e.clientY - r.top;
    p.inside = p.sx >= 0 && p.sy >= 0 && p.sx <= r.width && p.sy <= r.height && e.target === this.canvas;
    p.ndc.set((p.sx / r.width) * 2 - 1, -(p.sy / r.height) * 2 + 1);
  }

  updateWorld(camera) {
    this.ray.setFromCamera(this.pointer.ndc, camera);
    this.ray.ray.intersectPlane(PLANE, this.pointer.world);
  }

  held(...codes) { return codes.some((c) => this.keys.has(c)); }
}
