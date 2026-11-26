import { RAPIER } from '../core/Physics.js';
import { LAYOUT } from './layout.js';
import { Bridge } from './Bridge.js';
import { HangingBoulder, Trapdoor } from './Hazards.js';
import { Crate, Barrel } from '../entities/Props.js';
import { Tower } from '../entities/Tower.js';

const GROUND = { kind: 'ground' };

/** Monta a parte física/dinâmica da Fase 1 (refeita a cada reinício). */
export function buildLevel(game) {
  const ph = game.physics;
  const { pit, bridge } = LAYOUT;
  const box = (x0, x1, top, depth = 12) => {
    const hw = (x1 - x0) / 2;
    const desc = RAPIER.ColliderDesc.cuboid(hw, depth / 2, 4).setFriction(0.9);
    desc.setCollisionGroups((0x0001 << 16) | 0xffff);
    ph.fixedCollider(desc, (x0 + x1) / 2, top - depth / 2, 0, GROUND);
  };
  box(LAYOUT.leftEnd, pit.x0, 0);
  box(pit.x1, bridge.x0, 0);
  box(bridge.x1, LAYOUT.rightEnd, 0);
  box(pit.x0, pit.x1, pit.floorY, 9);
  // paredes invisíveis nas pontas do mapa
  const wall = (x) => ph.fixedCollider(RAPIER.ColliderDesc.cuboid(0.5, 30, 4), x, 20, 0, GROUND);
  wall(LAYOUT.spawnX - 6);
  wall(LAYOUT.tower.x + 12);

  game.tower = new Tower(game, 150);
  game.bridge = new Bridge(game);
  game.trapdoor = new Trapdoor(game);
  game.hangers = LAYOUT.boulders.map((cfg) => new HangingBoulder(game, cfg));
  for (const [x, y] of LAYOUT.crates) new Crate(game, x, y);
  for (const [x, y] of LAYOUT.platforms) {
    ph.fixedCollider(RAPIER.ColliderDesc.cuboid(1.05, 0.12, 1.4).setFriction(0.8), x, y, 0, GROUND);
  }
  for (const [x, y] of LAYOUT.barrels) new Barrel(game, x, y);
}
