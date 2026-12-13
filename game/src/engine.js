// Lantern Line rules engine: grid, light, movement, combat, abilities, shadow AI.
// Pure logic with no DOM access, so battles can be simulated headlessly.

import { COLS, ROWS, HERO_CLASSES, SHADOW_TYPES, HERO_ORDER, MISSIONS } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

let nextId = 1;
function makeUnit(side, spec, x, y, boss) {
  return {
    id: nextId++, side, kind: spec.kind, name: spec.name, letter: spec.letter,
    x, y, hp: boss ? spec.hp + 8 : spec.hp, maxHp: boss ? spec.hp + 8 : spec.hp,
    move: spec.move, range: spec.range, dmg: spec.dmg,
    color: spec.color, dark: spec.dark,
    cd: 0, cdMax: spec.cdMax || 0, moved: false, acted: false, alive: true,
    boss: !!boss, flash: 0, lunge: 0, lungeDx: 0, lungeDy: 0, slideX: x, slideY: y,
  };
}

export function createBattle(missionIdx) {
  const m = MISSIONS[missionIdx];
  const terrain = [];
  const lanterns = [];
  for (let y = 0; y < ROWS; y++) {
    terrain.push([]);
    for (let x = 0; x < COLS; x++) {
      const g = m.map[y][x];
      terrain[y].push(g === '#' ? 'rubble' : g === '^' ? 'high' : 'stone');
      if (g === 'L') lanterns.push({ x, y, flare: 0 });
    }
  }
  const units = [];
  HERO_ORDER.forEach((kind, i) => {
    const [x, y] = m.heroes[i];
    units.push(makeUnit('hero', HERO_CLASSES[kind], x, y, false));
  });
  for (const [kind, x, y, boss] of m.shadows) {
    units.push(makeUnit('shadow', SHADOW_TYPES[kind], x, y, boss));
  }
  return {
    missionIdx, mission: m, terrain, lanterns, units,
    round: 1, phase: 'player', selectedId: units[0].id,
    log: [m.intro], events: [], winner: null, enemyQueue: [],
  };
}

export const unitAt = (s, x, y) => s.units.find(u => u.alive && u.x === x && u.y === y) || null;
export const lanternAt = (s, x, y) => s.lanterns.find(l => l.x === x && l.y === y) || null;
export const heroesAlive = s => s.units.filter(u => u.alive && u.side === 'hero');
export const shadowsAlive = s => s.units.filter(u => u.alive && u.side === 'shadow');
export const selected = s => s.units.find(u => u.id === s.selectedId && u.alive) || null;

// Light level of a tile: 2 bright (near a lantern or the Keeper), 1 dim, 0 dark.
export function lightAt(s, x, y) {
  let best = 0;
  for (const l of s.lanterns) {
    const d = Math.abs(l.x - x) + Math.abs(l.y - y);
    if (d <= 2) best = Math.max(best, 2);
    else if (d === 3) best = Math.max(best, 1);
  }
  const keeper = s.units.find(u => u.alive && u.kind === 'keeper');
  if (keeper) {
    const d = Math.abs(keeper.x - x) + Math.abs(keeper.y - y);
    if (d <= 1) best = Math.max(best, 2);
    else if (d === 2) best = Math.max(best, 1);
  }
  return best;
}

function passable(s, u, x, y) {
  if (!inBounds(x, y)) return false;
  if (s.terrain[y][x] === 'rubble' && u.kind !== 'wraith') return false;
  if (lanternAt(s, x, y)) return false;
  const occ = unitAt(s, x, y);
  return !occ || occ === u;
}

// Breadth-first reachable tiles for a unit, with path costs. Rubble and lanterns block.
export function reachableTiles(s, u) {
  const seen = new Map([[key(u.x, u.y), 0]]);
  const queue = [{ x: u.x, y: u.y, c: 0 }];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.c >= u.move) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (seen.has(key(nx, ny)) || !passable(s, u, nx, ny)) continue;
      seen.set(key(nx, ny), cur.c + 1);
      queue.push({ x: nx, y: ny, c: cur.c + 1 });
    }
  }
  seen.delete(key(u.x, u.y));
  return seen;
}

export function attackRangeOf(s, u) {
  return u.range + (u.kind === 'archer' && s.terrain[u.y][u.x] === 'high' ? 1 : 0);
}

export function attackTargets(s, u, fromX = u.x, fromY = u.y) {
  const r = u.range + (u.kind === 'archer' && s.terrain[fromY][fromX] === 'high' ? 1 : 0);
  return s.units.filter(t => t.alive && t.side !== u.side &&
    Math.abs(t.x - fromX) + Math.abs(t.y - fromY) <= r &&
    Math.abs(t.x - fromX) + Math.abs(t.y - fromY) >= 1);
}

// Damage preview with every modifier named, so the player sees why a hit lands as it does.
export function previewDamage(s, attacker, target) {
  const parts = [['Base', attacker.dmg]];
  let total = attacker.dmg;
  const aLight = lightAt(s, attacker.x, attacker.y);
  const tLight = lightAt(s, target.x, target.y);
  if (attacker.side === 'hero') {
    if (aLight === 2) { total += 2; parts.push(['In bright light', 2]); }
    if (aLight === 0) { total -= 1; parts.push(['In darkness', -1]); }
    if (tLight === 2) { total += 2; parts.push(['Shadow caught in light', 2]); }
    if (tLight === 0) { total -= 1; parts.push(['Shadow hidden in dark', -1]); }
  } else {
    if (aLight === 0) { total += 2; parts.push(['Striking from darkness', 2]); }
    if (aLight === 2) { total -= 2; parts.push(['Weakened by light', -2]); }
    if (tLight === 2) { total -= 2; parts.push(['Hero guarded by light', -2]); }
    if (attacker.kind === 'shade' && aLight === 0) { total += 1; parts.push(['Shade in its element', 1]); }
  }
  if (s.terrain[attacker.y][attacker.x] === 'high') { total += 2; parts.push(['High ground', 2]); }
  if (s.terrain[target.y][target.x] === 'high') { total -= 1; parts.push(['Target on high ground', -1]); }
  const cover = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
    inBounds(target.x + dx, target.y + dy) && s.terrain[target.y + dy][target.x + dx] === 'rubble');
  if (cover && manhattan(attacker, target) > 1) { total -= 2; parts.push(['Rubble cover', -2]); }
  return { total: Math.max(1, total), parts };
}

function pushLog(s, text) {
  s.log.push(text);
  if (s.log.length > 40) s.log.shift();
}

function checkEnd(s) {
  if (s.winner) return;
  if (heroesAlive(s).length === 0) { s.winner = 'lost'; s.phase = 'over'; pushLog(s, 'The last lantern goes out.'); }
  else if (s.mission.goal === 'boss' && !s.units.some(u => u.boss && u.alive)) {
    s.winner = 'won'; s.phase = 'over'; pushLog(s, 'The Gloom Brute dissolves in the light!');
  } else if (s.mission.goal !== 'survive' && shadowsAlive(s).length === 0) {
    s.winner = 'won'; s.phase = 'over'; pushLog(s, 'Every shadow is gone. The line holds!');
  }
}

function dealDamage(s, attacker, target, amount, label) {
  target.hp -= amount;
  target.flash = 1;
  s.events.push({ type: 'damage', x: target.x, y: target.y, amount, side: target.side, label });
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false;
    s.events.push({ type: 'death', x: target.x, y: target.y, side: target.side, kind: target.kind });
    pushLog(s, target.name + ' falls.');
  }
  checkEnd(s);
}

export function doMove(s, u, x, y) {
  u.slideX = u.x; u.slideY = u.y;
  u.x = x; u.y = y; u.moved = true;
  s.events.push({ type: 'move', unitId: u.id });
  pushLog(s, u.name + ' moves to ' + (lightAt(s, x, y) === 2 ? 'bright ground.' : lightAt(s, x, y) === 0 ? 'the dark.' : 'dim ground.'));
}

export function doAttack(s, attacker, target) {
  const prev = previewDamage(s, attacker, target);
  attacker.acted = true;
  attacker.lunge = 1;
  attacker.lungeDx = Math.sign(target.x - attacker.x);
  attacker.lungeDy = Math.sign(target.y - attacker.y);
  s.events.push({ type: 'attack', unitId: attacker.id, x: target.x, y: target.y, ranged: manhattan(attacker, target) > 1, kind: attacker.kind });
  pushLog(s, attacker.name + ' hits ' + target.name + ' for ' + prev.total + '.');
  dealDamage(s, attacker, target, prev.total);
  if (attacker.kind === 'wraith' && attacker.alive) {
    const healed = Math.min(4, attacker.maxHp - attacker.hp);
    if (healed > 0) { attacker.hp += healed; s.events.push({ type: 'heal', x: attacker.x, y: attacker.y, amount: healed }); }
  }
  if (attacker.kind === 'brute' && target.alive) shoveUnit(s, target, attacker.x, attacker.y, 1);
  return prev;
}

// Push a unit away from (fromX, fromY). Returns tiles actually moved; slam = blocked early.
export function shoveUnit(s, u, fromX, fromY, dist) {
  const dx = Math.sign(u.x - fromX), dy = Math.sign(u.y - fromY);
  if (dx === 0 && dy === 0) return { moved: 0, slam: false };
  let moved = 0, slam = false;
  for (let i = 0; i < dist; i++) {
    const nx = u.x + dx, ny = u.y + dy;
    if (!inBounds(nx, ny) || s.terrain[ny][nx] === 'rubble' || lanternAt(s, nx, ny) || unitAt(s, nx, ny)) {
      slam = true; break;
    }
    u.slideX = u.x; u.slideY = u.y;
    u.x = nx; u.y = ny; moved++;
  }
  if (moved) s.events.push({ type: 'move', unitId: u.id });
  return { moved, slam };
}

// Push a lantern one tile away from a hero standing next to it. Costs the hero's action.
export function pushLantern(s, hero, lantern) {
  const dx = Math.sign(lantern.x - hero.x), dy = Math.sign(lantern.y - hero.y);
  const nx = lantern.x + dx, ny = lantern.y + dy;
  if (!inBounds(nx, ny) || s.terrain[ny][nx] === 'rubble' || unitAt(s, nx, ny) || lanternAt(s, nx, ny)) return false;
  lantern.x = nx; lantern.y = ny;
  hero.acted = true;
  s.events.push({ type: 'lantern', x: nx, y: ny });
  pushLog(s, hero.name + ' pushes the lantern forward. The light moves!');
  return true;
}

// Ability targeting: which tiles may be clicked for this hero's ability right now.
export function abilityTiles(s, u) {
  const tiles = [];
  if (u.cd > 0 || u.acted) return tiles;
  if (u.kind === 'warden') {
    for (const t of shadowsAlive(s)) if (manhattan(u, t) === 1) tiles.push({ x: t.x, y: t.y });
  } else if (u.kind === 'lancer') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 1; i <= 3; i++) {
        const x = u.x + dx * i, y = u.y + dy * i;
        if (!inBounds(x, y)) break;
        tiles.push({ x, y });
      }
    }
  } else if (u.kind === 'archer') {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
      if (manhattan(u, { x, y }) <= 3 && manhattan(u, { x, y }) >= 1) tiles.push({ x, y });
  }
  return tiles;
}

export function doAbility(s, u, tx, ty) {
  if (u.cd > 0 || u.acted) return false;
  u.acted = true;
  u.cd = u.cdMax;
  if (u.kind === 'warden') {
    const t = unitAt(s, tx, ty);
    if (!t || t.side !== 'shadow') return false;
    u.lunge = 1; u.lungeDx = Math.sign(t.x - u.x); u.lungeDy = Math.sign(t.y - u.y);
    const res = shoveUnit(s, t, u.x, u.y, 2);
    let dmg = 4;
    if (res.slam) dmg += 4;
    if (lightAt(s, t.x, t.y) === 0) dmg += 2;
    if (lightAt(s, t.x, t.y) === 2) dmg += 2;
    pushLog(s, 'Warden shoves ' + t.name + (res.slam ? ' into the rubble' : ' back') + ' for ' + dmg + '.');
    s.events.push({ type: 'ability', x: t.x, y: t.y, kind: 'shove' });
    dealDamage(s, u, t, dmg, 'SHOVE');
  } else if (u.kind === 'lancer') {
    const dx = Math.sign(tx - u.x), dy = Math.sign(ty - u.y);
    if ((dx === 0) === (dy === 0)) return false;
    u.lunge = 1; u.lungeDx = dx; u.lungeDy = dy;
    let hit = 0;
    for (let i = 1; i <= 3; i++) {
      const x = u.x + dx * i, y = u.y + dy * i;
      if (!inBounds(x, y)) break;
      s.events.push({ type: 'ability', x, y, kind: 'pierce' });
      const t = unitAt(s, x, y);
      if (t && t.side === 'shadow') { dealDamage(s, u, t, 6, 'PIERCE'); hit++; }
    }
    pushLog(s, 'Lancer thrusts through ' + hit + (hit === 1 ? ' shadow.' : ' shadows.'));
  } else if (u.kind === 'archer') {
    s.events.push({ type: 'ability', x: tx, y: ty, kind: 'flare' });
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = unitAt(s, tx + dx, ty + dy);
      if (t && t.side === 'shadow') dealDamage(s, u, t, 5, 'FLARE');
    }
    if (!lanternAt(s, tx, ty) && s.terrain[ty][tx] !== 'rubble' && !unitAt(s, tx, ty)) {
      s.lanterns.push({ x: tx, y: ty, flare: 2, temp: true });
    }
    pushLog(s, 'Flare arrow bursts — that ground burns bright.');
  } else if (u.kind === 'keeper') {
    s.events.push({ type: 'ability', x: u.x, y: u.y, kind: 'pulse' });
    for (const t of [...s.units]) {
      if (!t.alive || manhattan(u, t) > 2 || t === u) continue;
      if (t.side === 'hero') {
        const healed = Math.min(7, t.maxHp - t.hp);
        t.hp += healed;
        if (healed) s.events.push({ type: 'heal', x: t.x, y: t.y, amount: healed });
      } else {
        shoveUnit(s, t, u.x, u.y, 1);
        dealDamage(s, u, t, 5, 'PULSE');
      }
    }
    const selfHeal = Math.min(4, u.maxHp - u.hp);
    u.hp += selfHeal;
    pushLog(s, 'Radiant Pulse! Allies mend, shadows recoil.');
  }
  checkEnd(s);
  return true;
}

export function doWait(s, u) {
  u.acted = true; u.moved = true;
  pushLog(s, u.name + ' holds position.');
}

export function startEnemyPhase(s) {
  s.phase = 'enemy';
  s.enemyQueue = shadowsAlive(s).map(u => u.id);
  pushLog(s, '— Shadows move —');
}

// One shadow acts: choose the tile + target that hurts most, preferring weak heroes,
// dark ground for itself and bright ground never. Returns the acting unit or null.
export function enemyStep(s) {
  while (s.enemyQueue.length) {
    const nextIdInQueue = s.enemyQueue.shift();
    const u = s.units.find(v => v.id === nextIdInQueue);
    if (!u || !u.alive || s.winner) continue;
    actShadow(s, u);
    return u;
  }
  endRound(s);
  return null;
}

function actShadow(s, u) {
  const reach = reachableTiles(s, u);
  const spots = [{ x: u.x, y: u.y }, ...[...reach.keys()].map(k => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  })];
  let best = null;
  for (const spot of spots) {
    const light = lightAt(s, spot.x, spot.y);
    const saved = { x: u.x, y: u.y };
    u.x = spot.x; u.y = spot.y;
    for (const t of attackTargets(s, u)) {
      const dmg = previewDamage(s, u, t).total;
      let score = dmg * 3 + (dmg >= t.hp ? 60 : 0) + (t.maxHp - t.hp) * 0.7;
      if (t.kind === 'keeper') score += 8;               // snuff the light-bearer
      if (light === 2) score -= 14;                      // bright ground burns
      if (light === 0) score += 5;                       // darkness empowers
      if (s.terrain[spot.y][spot.x] === 'high') score += 4;
      if (u.kind === 'spitter' && manhattan(spot, t) === 1) score -= 8;
      if (!best || score > best.score) best = { score, spot, target: t };
    }
    u.x = saved.x; u.y = saved.y;
  }
  if (best) {
    if (best.spot.x !== u.x || best.spot.y !== u.y) doMove(s, u, best.spot.x, best.spot.y);
    if (best.target.alive) doAttack(s, u, best.target);
    return;
  }
  // No attack in reach: advance on the nearest hero, skirting bright tiles when possible.
  const heroes = heroesAlive(s);
  if (!heroes.length) return;
  let bestSpot = { x: u.x, y: u.y }, bestScore = -Infinity;
  for (const spot of spots) {
    const nearest = Math.min(...heroes.map(h => manhattan(spot, h)));
    let score = -nearest * 10;
    const light = lightAt(s, spot.x, spot.y);
    if (light === 2) score -= u.kind === 'brute' ? 3 : 7;
    if (light === 0) score += 2;
    if (s.terrain[spot.y][spot.x] === 'high') score += 3;
    if (score > bestScore) { bestScore = score; bestSpot = spot; }
  }
  if (bestSpot.x !== u.x || bestSpot.y !== u.y) doMove(s, u, bestSpot.x, bestSpot.y);
  else pushLog(s, u.name + ' lurks in the dark.');
}

function endRound(s) {
  if (s.winner) return;
  if (s.mission.goal === 'survive' && s.round >= s.mission.surviveRounds) {
    s.winner = 'won'; s.phase = 'over';
    pushLog(s, 'Dawn breaks. The steps stayed lit!');
    return;
  }
  s.round++;
  s.phase = 'player';
  for (const l of s.lanterns) if (l.flare > 0) l.flare--;
  s.lanterns = s.lanterns.filter(l => !l.temp || l.flare > 0);
  for (const u of s.units) {
    u.moved = false; u.acted = false;
    if (u.cd > 0) u.cd--;
  }
  const first = heroesAlive(s)[0];
  if (first) s.selectedId = first.id;
  pushLog(s, '— Round ' + s.round + ': your move —');
}

// Simple hero AI used for headless simulation and the auto-play debug hook.
export function heroAutoAct(s, u) {
  if (!u.alive || u.acted) return;
  if (u.kind === 'keeper' && u.cd === 0 &&
      s.units.some(t => t.alive && manhattan(u, t) <= 2 &&
        (t.side === 'shadow' || t.hp < t.maxHp - 4))) {
    doAbility(s, u, u.x, u.y);
    return;
  }
  const reach = reachableTiles(s, u);
  const spots = [{ x: u.x, y: u.y }, ...[...reach.keys()].map(k => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  })];
  let best = null;
  for (const spot of spots) {
    const saved = { x: u.x, y: u.y };
    u.x = spot.x; u.y = spot.y;
    for (const t of attackTargets(s, u)) {
      const dmg = previewDamage(s, u, t).total;
      let score = dmg * 3 + (dmg >= t.hp ? 60 : 0) + (t.boss ? 25 : 0);
      if (lightAt(s, spot.x, spot.y) === 2) score += 6;
      if (!best || score > best.score) best = { score, spot, target: t };
    }
    u.x = saved.x; u.y = saved.y;
  }
  if (best) {
    if (best.spot.x !== u.x || best.spot.y !== u.y) doMove(s, u, best.spot.x, best.spot.y);
    if (best.target.alive) doAttack(s, u, best.target);
    return;
  }
  const shadows = shadowsAlive(s);
  if (!shadows.length) { doWait(s, u); return; }
  let bestSpot = { x: u.x, y: u.y }, bestScore = -Infinity;
  for (const spot of spots) {
    const nearest = Math.min(...shadows.map(t => manhattan(spot, t)));
    let score = -nearest * 10 + (lightAt(s, spot.x, spot.y) === 2 ? 7 : 0);
    if (score > bestScore) { bestScore = score; bestSpot = spot; }
  }
  if (bestSpot.x !== u.x || bestSpot.y !== u.y) doMove(s, u, bestSpot.x, bestSpot.y);
  doWait(s, u);
}

// Full AI-vs-AI battle for balance checks. Returns the outcome; never loops forever.
export function simulateBattle(missionIdx, maxRounds = 40) {
  const s = createBattle(missionIdx);
  let guard = 0;
  while (!s.winner && guard++ < maxRounds) {
    for (const u of heroesAlive(s)) heroAutoAct(s, u);
    if (s.winner) break;
    startEnemyPhase(s);
    let steps = 0;
    while (s.phase === 'enemy' && steps++ < 30) enemyStep(s);
  }
  return {
    winner: s.winner || 'stall', rounds: s.round,
    heroesLeft: heroesAlive(s).length, shadowsLeft: shadowsAlive(s).length,
  };
}
