// ============================================================
// BEAN TOWER — CONFIGURAÇÃO DE GAMEPLAY: "DRAW YOUR ROCK"
// Todos os números de balanceamento das pedras desenhadas ficam aqui.
// ============================================================

/**
 * Limites de criação por fase (Regra 1 — limite progressivo).
 *
 * Fase 1 é CALIBRADA a partir da pedra antiga (esfera r = 0,58–0,70 m, densidade 3):
 *   seção 1,06–1,54 m² · volume 0,82–1,44 m³ · massa 2,4–4,3.
 *   O limite permite uma pedra um pouco maior que a maior pedra antiga.
 *
 * Complexidade = nº de partes convexas que o contorno exige (círculo = 1, "L" = 2, estrela = muitas).
 * É também o nº de colisores no Rapier, então limita o custo de física.
 *
 * Fases 2 e 3 ainda NÃO EXISTEM no jogo. Os valores abaixo são PROVISÓRIOS
 * (crescimento linear de referência) e devem ser revistos quando as fases forem criadas.
 */
export const ROCK_PHASE_LIMITS = {
  1: { maxArea: 1.6, maxVolume: 1.7, maxMass: 5.1, maxPieces: 4, provisional: false },
  2: { maxArea: 2.6, maxVolume: 3.4, maxMass: 10.2, maxPieces: 6, provisional: true },
  3: { maxArea: 3.8, maxVolume: 5.8, maxMass: 17.4, maxPieces: 8, provisional: true },
};

export const ROCK_DRAW = {
  // Escala do desenho: 1 m desenhado no plano do cenário = drawScale m de pedra.
  // Desenhar em tamanho real deixaria a pedra da Fase 1 com ~40 px na tela.
  drawScale: 0.4,
  maxVertices: 40,             // teto técnico (geometria/colisores), igual em todas as fases
  minArea: 0.1,                // m² — abaixo disso: "desenho muito pequeno"
  closeGapRatio: 0.3,          // fim do traço precisa estar a até 30% do perímetro do início
  sampleSpacingPx: 5,          // distância mínima entre pontos capturados
  simplifyTolerance: 0.025,    // só remove tremido do ponteiro (2,5% do tamanho), nunca para caber no limite
  // Espessura (eixo Z) proporcional ao tamanho, para a pedra ficar "gordinha" como as antigas
  thicknessFactor: 0.8,        // espessura = fator · √área
  minThickness: 0.3,
  maxThickness: 1.5,
  density: 3,                  // igual à pedra antiga
  friction: 0.8,
  restitution: 0.15,
};

export const ROCK_LAUNCH = {
  // Âncora de lançamento: ao lado do topo da torre, de onde o Rei arremessa.
  anchor: { x: 15.2, y: 13.6 },
  // Arraste (em px de tela, relativo à altura da tela para funcionar igual no celular)
  deadZone: 0.03,              // fração da altura: arraste menor que isso = cancelar mira
  maxDrag: 0.3,                // fração da altura que dá 100% de força
  // Velocidade de referência para a massa de referência. Impulso J = v · √(m · massRef):
  // pedras pesadas saem mais lentas (o peso continua importando) sem ficarem inúteis.
  refMass: 3.3,                // massa da pedra antiga média
  minSpeed: 6,                 // m/s na força mínima (massa de referência)
  maxSpeed: 32,                // m/s na força máxima (massa de referência) — alcança a entrada
  minImpulse: 6,               // limites absolutos do impulso (N·s)
  maxImpulse: 160,
  speedCap: 42,                // teto de velocidade para estabilidade da física
  previewTime: 3.2,            // segundos de trajetória estimada
  cost: 10,                    // energia — mesmo custo da pedra antiga
  cooldown: 0.35,
};

/** Dano por energia de impacto: dano = k · ½ · m · v²_relativa (acima de minSpeed). */
export const ROCK_IMPACT = {
  minSpeed: 4,
  // calibrado para a pedra média antiga (m 3,3) chegar a ~25 m/s → ~80 de dano, como antes
  energyToDamage: 0.078,
  maxDamage: 400,
};

export function rockLimits(phase = 1) {
  return ROCK_PHASE_LIMITS[phase] || ROCK_PHASE_LIMITS[1];
}
