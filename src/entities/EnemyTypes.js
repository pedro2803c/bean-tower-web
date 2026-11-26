// Estatísticas dos invasores da Fase 1.
export const ENEMY_TYPES = {
  guerreiro: {
    name: 'Feijão Guerreiro', color: '#c4553a', eye: '#fff3b0', pupil: '#c81414',
    scale: 1.1, hp: 60, speed: 3.2, density: 1.0,
    damage: 6, attackRate: 1.0, reward: 8, knockback: 1, jumper: false,
  },
  ladrao: {
    name: 'Feijão Ladrão', color: '#7d4bb0', eye: '#fff7d6', pupil: '#16a34a',
    scale: 0.92, hp: 32, speed: 5.6, density: 0.9,
    damage: 3, attackRate: 0.8, reward: 12, knockback: 1.2, jumper: false, steal: 25,
  },
  tanque: {
    name: 'Feijão Tanque', color: '#5f7d3c', eye: '#ffe08a', pupil: '#b80000',
    scale: 1.55, hp: 260, speed: 1.5, density: 1.6,
    damage: 16, attackRate: 1.6, reward: 30, knockback: 0.35, jumper: false,
  },
  saltador: {
    name: 'Feijão Saltador', color: '#e3a21f', eye: '#ffffff', pupil: '#d11a6a',
    scale: 1.0, hp: 42, speed: 3.8, density: 0.9,
    damage: 4, attackRate: 0.7, reward: 12, knockback: 1.1, jumper: true,
  },
};
