// Ondas da Fase 1.
export const WAVES = [
  { title: 'Onda 1', sub: 'Os Guerreiros chegaram!', groups: [['guerreiro', 5]], interval: 2.4 },
  { title: 'Onda 2', sub: 'Ladrões querem roubar sua energia!', groups: [['guerreiro', 4], ['ladrao', 3]], interval: 2.0 },
  { title: 'Onda 3', sub: 'Saltadores pulam buracos e espinhos!', groups: [['guerreiro', 4], ['saltador', 3], ['ladrao', 2]], interval: 1.8 },
  { title: 'Onda 4', sub: 'Tanques à vista!', groups: [['tanque', 2], ['guerreiro', 5], ['saltador', 3]], interval: 1.8 },
  { title: 'Onda Final', sub: 'Todos os invasores de uma vez!', groups: [['tanque', 3], ['guerreiro', 6], ['ladrao', 4], ['saltador', 4]], interval: 1.5 },
];

function shuffle(arr, rnd = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class WaveManager {
  constructor(game, waves = WAVES) {
    this.game = game;
    this.waves = waves;
    this.total = waves.reduce((s, w) => s + w.groups.reduce((a, g) => a + g[1], 0), 0);
    this.reset();
  }

  reset() {
    this.index = -1; // onda atual
    this.state = 'idle'; // idle | countdown | spawning | fighting | done
    this.countdown = 0;
    this.queue = [];
    this.timer = 0;
    this.spawned = 0;
    this.fightTime = 0;
  }

  start(delay = 4) {
    this.state = 'countdown';
    this.countdown = delay;
  }

  get waveNumber() { return Math.max(1, this.index + 1 + (this.state === 'countdown' ? 1 : 0)); }

  beginWave() {
    this.index++;
    const w = this.waves[this.index];
    const list = [];
    for (const [type, n] of w.groups) for (let i = 0; i < n; i++) list.push(type);
    shuffle(list);
    // tanques nunca primeiro (dá tempo de reagir)
    const ti = list.indexOf('tanque');
    if (ti === 0 && list.length > 1) [list[0], list[1]] = [list[1], list[0]];
    this.queue = list;
    this.timer = 0.5;
    this.state = 'spawning';
    this.fightTime = 0;
    this.game.onWaveStart(this.index, w);
  }

  skipCountdown() {
    if (this.state !== 'countdown' || this.countdown < 0.5) return false;
    const bonus = Math.round(this.countdown * 2);
    this.countdown = 0;
    return bonus;
  }

  update(dt) {
    switch (this.state) {
      case 'countdown':
        this.countdown -= dt;
        if (this.countdown <= 0) this.beginWave();
        break;
      case 'spawning':
        this.timer -= dt;
        if (this.timer <= 0 && this.queue.length) {
          this.game.spawnEnemy(this.queue.shift());
          this.spawned++;
          this.timer = this.waves[this.index].interval * (0.8 + Math.random() * 0.4);
        }
        if (!this.queue.length) this.state = 'fighting';
        break;
      case 'fighting':
        this.fightTime += dt;
        if (this.game.aliveEnemies() === 0) {
          if (this.index + 1 < this.waves.length) {
            this.state = 'countdown';
            this.countdown = 8;
            this.game.onWaveCleared(this.index);
          } else {
            this.state = 'done';
            this.game.onAllWavesCleared();
          }
        }
        break;
      default:
        break;
    }
  }
}
