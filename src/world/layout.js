// Layout da Fase 1 — "A Ponte do Vulcão". Unidades em metros. Plano de jogo: z = 0.
export const LAYOUT = {
  groundY: 0,
  killY: -5.2, // abaixo disso um feijão está na lava
  removeY: -10, // corpos abaixo disso são removidos
  lavaY: -7,
  spawnX: -31,
  escapeX: -30,
  leftEnd: -70,
  rightEnd: 70,
  pit: { x0: -16.5, x1: -13.5, floorY: -3.2 }, // fosso com espinhos sob o alçapão
  bridge: { x0: -7, x1: 7, planks: 9, sag: 1.0, slack: 1.012 },
  tower: { x: 21, radius: 3.4, height: 11 },
  boulders: [
    { anchor: [-21, 11.2], rope: 4.2, radius: 1.15, respawn: 16 },
    { anchor: [11.6, 11.6], rope: 4.4, radius: 1.15, respawn: 16 },
  ],
  trapdoor: { hingeX: -16.5, postX: -13.0, postTop: 3.8, reset: 9 },
  crates: [
    [-11.05, 0.6], [-9.85, 0.6], [-10.45, 1.8],
    [9.7, 0.6], [9.7, 1.8],
  ],
  // andaimes de madeira acima do caminho (inimigos passam por baixo)
  platforms: [[-27.4, 3.6], [15.9, 3.8]],
  // barris de pólvora: [x, y do centro]
  barrels: [[-27.4, 4.4], [-12.7, 0.7], [15.9, 4.6]],
  camera: { x: -2, y: 8.6, z: 42, minX: -11, maxX: 7, minZ: 28, maxZ: 56, lookY: 5.0 },
};

/** Altura do chão sólido (ignora ponte/alçapão). null = sem chão (lava / fosso). */
export function solidGroundY(x) {
  const { pit, bridge } = LAYOUT;
  if (x > bridge.x0 && x < bridge.x1) return null;
  if (x > pit.x0 && x < pit.x1) return null;
  return 0;
}
