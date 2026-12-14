// Lantern Line shell: screens, input (mouse, touch, keyboard), animation loop,
// enemy-phase pacing, saved campaign progress and the screenshot/test hooks.

import { COLS, ROWS, MISSIONS } from './data.js';
import {
  createBattle, reachableTiles, attackTargets, previewDamage, abilityTiles,
  doMove, doAttack, doAbility, doWait, pushLantern, startEnemyPhase, enemyStep,
  heroAutoAct, simulateBattle, selected, unitAt, lanternAt, heroesAlive, key,
} from './engine.js';
import { drawBattle, drawTitle, drawMissions, OX, OY, TILE, PANEL_X, PANEL_W, tileCenter } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

const view = {
  screen: 'title', battle: null, time: 0, hover: null, cursor: { x: 1, y: 3 },
  abilityMode: false, moveTiles: new Map(), effects: [], slideT: {},
  focusUnit: null, preview: null, hint: '', busy: false, showHelp: false,
  showEnd: false, fps: 0, muted: false, unlocked: 0, completed: [],
  buttons: [], endButtons: [], helpButtons: [],
};

function loadProgress() {
  try {
    const raw = localStorage.getItem('lantern-line-progress');
    if (raw) {
      const p = JSON.parse(raw);
      view.unlocked = Math.min(MISSIONS.length - 1, p.unlocked || 0);
      view.completed = Array.isArray(p.completed) ? p.completed : [];
    }
  } catch (e) { /* private mode: play without saving */ }
}
function saveProgress() {
  try {
    localStorage.setItem('lantern-line-progress',
      JSON.stringify({ unlocked: view.unlocked, completed: view.completed }));
  } catch (e) { /* ignore */ }
}
loadProgress();

// ---------- battle flow ----------

function startMission(idx) {
  view.battle = createBattle(idx);
  view.screen = 'battle';
  view.abilityMode = false;
  view.busy = false;
  view.showEnd = false;
  view.effects = [];
  view.slideT = {};
  view.hint = 'Select a hero: blue tiles = move, red frame = attack. Bright tiles strengthen heroes and burn shadows.';
  refreshSelection();
  sfx.turn();
}

function refreshSelection() {
  const s = view.battle;
  const sel = selected(s);
  view.moveTiles = (sel && sel.side === 'hero' && !sel.moved && !sel.acted && s.phase === 'player')
    ? reachableTiles(s, sel) : new Map();
  updatePreview();
}

function selectHero(u) {
  view.battle.selectedId = u.id;
  view.abilityMode = false;
  view.cursor = { x: u.x, y: u.y };
  refreshSelection();
  sfx.select();
}

function selectNextHero() {
  const s = view.battle;
  const next = heroesAlive(s).find(u => !u.acted);
  if (next) selectHero(next);
  else {
    view.hint = 'Every hero has acted. Press End Turn (E) — the shadows answer.';
    refreshSelection();
  }
}

function drainEvents() {
  const s = view.battle;
  for (const e of s.events.splice(0)) {
    if (e.type === 'damage') {
      const { px, py } = tileCenter(e.x, e.y);
      view.effects.push({ kind: 'float', px, py: py - 44, text: (e.label ? e.label + ' ' : '') + '-' + e.amount, color: e.side === 'hero' ? '#ff9a9a' : '#ffe28a', age: 0, life: 1.15, size: 27 });
      burst(px, py, e.side === 'hero' ? '#ff8a8a' : '#b9a8ff', 10);
      sfx.hit();
    } else if (e.type === 'heal') {
      const { px, py } = tileCenter(e.x, e.y);
      view.effects.push({ kind: 'float', px, py: py - 44, text: '+' + e.amount + ' HP', color: '#9fe8a8', age: 0, life: 1.15, size: 24 });
      sfx.heal();
    } else if (e.type === 'death') {
      const { px, py } = tileCenter(e.x, e.y);
      burst(px, py, e.side === 'hero' ? '#ffc456' : '#8d7bff', 26);
      view.effects.push({ kind: 'ring', px, py, color: e.side === 'hero' ? '#ffc456' : '#9a86ff', age: 0, life: 0.7 });
      sfx.death();
    } else if (e.type === 'attack') {
      const attacker = s.units.find(u => u.id === e.unitId);
      const target = tileCenter(e.x, e.y);
      if (e.ranged && attacker) {
        const from = tileCenter(attacker.x, attacker.y);
        view.effects.push({ kind: 'projectile', x0: from.px, y0: from.py - 18, x1: target.px, y1: target.py - 10, color: e.kind === 'archer' ? '#ffb35c' : '#b6e05c', age: 0, life: 0.32 });
        sfx.shoot();
      } else {
        view.effects.push({ kind: 'ring', px: target.px, py: target.py, color: '#ffffff', age: 0, life: 0.4 });
      }
    } else if (e.type === 'ability') {
      const { px, py } = tileCenter(e.x, e.y);
      view.effects.push({ kind: 'ring', px, py, color: e.kind === 'flare' ? '#ffb35c' : '#d9a0ff', age: 0, life: 0.8 });
      burst(px, py, '#ffd97a', 14);
      sfx.ability();
    } else if (e.type === 'lantern') {
      const { px, py } = tileCenter(e.x, e.y);
      view.effects.push({ kind: 'ring', px, py: py - 14, color: '#ffc456', age: 0, life: 0.9 });
      sfx.lantern();
    } else if (e.type === 'move') {
      view.slideT[e.unitId] = 0;
      sfx.move();
    }
  }
  if (s.winner && !view.showEnd) {
    setTimeout(() => {
      view.showEnd = true;
      if (s.winner === 'won') {
        sfx.win();
        if (!view.completed.includes(s.missionIdx)) view.completed.push(s.missionIdx);
        view.unlocked = Math.max(view.unlocked, Math.min(MISSIONS.length - 1, s.missionIdx + 1));
        saveProgress();
      } else sfx.lose();
    }, 950);
  }
}

function burst(px, py, color, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const sp = 60 + Math.random() * 130;
    view.effects.push({ kind: 'particle', px, py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, r: 2.5 + Math.random() * 3, color, age: 0, life: 0.65 + Math.random() * 0.4 });
  }
}

function afterHeroAction() {
  drainEvents();
  const s = view.battle;
  view.abilityMode = false;
  if (s.winner) { refreshSelection(); return; }
  const sel = selected(s);
  if (sel && sel.acted) selectNextHero();
  else refreshSelection();
}

function endTurn() {
  const s = view.battle;
  if (!s || s.phase !== 'player' || s.winner || view.busy) return;
  view.abilityMode = false;
  view.busy = true;
  startEnemyPhase(s);
  drainEvents();
  sfx.turn();
  const step = () => {
    if (view.screen !== 'battle' || view.battle !== s) return;
    const acted = enemyStep(s);
    drainEvents();
    refreshSelection();
    if (s.phase === 'enemy' && !s.winner) {
      setTimeout(step, acted ? 720 : 200);
    } else {
      view.busy = false;
      if (!s.winner) {
        view.hint = 'Round ' + s.round + ' — your move. Keep heroes in the light.';
        selectNextHero();
        sfx.turn();
      }
    }
  };
  setTimeout(step, 620);
}

// ---------- buttons ----------

function battleButtons() {
  const s = view.battle;
  const sel = selected(s);
  const x = PANEL_X + 18, w = PANEL_W - 36;
  const canAct = s.phase === 'player' && !view.busy && !s.winner && sel && sel.side === 'hero' && !sel.acted;
  const abilityReady = canAct && sel.cd === 0;
  return [
    { id: 'ability', label: view.abilityMode ? '✦ Pick a purple tile…' :
        '✦ Ability (Q)' + (sel && sel.cd > 0 ? ' · CD ' + sel.cd : ''),
      x, y: 508, w: 210, h: 48, disabled: !abilityReady },
    { id: 'wait', label: 'Wait (Space)', x: x + 218, y: 508, w: 210, h: 48, disabled: !canAct },
    { id: 'end', label: s.phase === 'enemy' ? 'Shadows moving…' : '▶ END TURN (E)',
      x, y: 564, w, h: 52, primary: true, disabled: s.phase !== 'player' || view.busy || !!s.winner },
    { id: 'restart', label: '↻ Restart', x, y: 624, w: 103, h: 40, size: 16 },
    { id: 'help', label: '? Help', x: x + 108, y: 624, w: 103, h: 40, size: 16 },
    { id: 'mute', label: view.muted ? '🔇 Muted' : '🔊 Sound', x: x + 216, y: 624, w: 103, h: 40, size: 16 },
    { id: 'menu', label: '☰ Menu', x: x + 324, y: 624, w: 104, h: 40, size: 16 },
  ];
}

function currentButtons() {
  if (view.showHelp) {
    view.helpButtons = [{ id: 'close-help', label: 'Close', x: 520, y: 622, w: 240, h: 52, primary: true }];
    return view.helpButtons;
  }
  if (view.screen === 'title') {
    view.buttons = [
      { id: 'start', label: view.completed.length ? '▶ Continue — Mission ' + (view.unlocked + 1) : '▶ Start Campaign',
        x: 450, y: 548, w: 380, h: 60, primary: true, size: 24 },
      { id: 'missions', label: '☰ Missions', x: 450, y: 622, w: 184, h: 50 },
      { id: 'help', label: '? How to Play', x: 646, y: 622, w: 184, h: 50 },
    ];
    return view.buttons;
  }
  if (view.screen === 'missions') {
    view.buttons = [{ id: 'menu', label: '← Title', x: 520, y: 620, w: 240, h: 52, primary: true }];
    return view.buttons;
  }
  view.buttons = battleButtons();
  if (view.battle.winner && view.showEnd) {
    const s = view.battle;
    view.endButtons = [];
    if (s.winner === 'won' && s.missionIdx < MISSIONS.length - 1) {
      view.endButtons.push({ id: 'next', label: '▶ Next Mission', x: 223, y: 486, w: 340, h: 58, primary: true, size: 23 });
    }
    view.endButtons.push({ id: 'retry', label: s.winner === 'won' ? '↻ Replay Mission' : '↻ Try Again',
      x: 223, y: s.winner === 'won' && s.missionIdx < MISSIONS.length - 1 ? 558 : 486, w: 164, h: 50 });
    view.endButtons.push({ id: 'missions', label: '☰ Missions',
      x: 399, y: s.winner === 'won' && s.missionIdx < MISSIONS.length - 1 ? 558 : 486, w: 164, h: 50 });
    return [...view.endButtons, ...view.buttons];
  }
  return view.buttons;
}

function pressButton(id) {
  const s = view.battle;
  if (id === 'close-help') { view.showHelp = false; sfx.select(); }
  else if (id === 'help') { view.showHelp = true; sfx.select(); }
  else if (id === 'start') startMission(view.unlocked);
  else if (id === 'missions') { view.screen = 'missions'; sfx.select(); }
  else if (id === 'menu') { view.screen = 'title'; view.battle = null; sfx.select(); }
  else if (id === 'next') startMission(Math.min(MISSIONS.length - 1, s.missionIdx + 1));
  else if (id === 'retry' || id === 'restart') startMission(s.missionIdx);
  else if (id === 'mute') toggleMute();
  else if (id === 'end') endTurn();
  else if (id === 'wait') {
    const sel = selected(s);
    if (sel && !sel.acted) { doWait(s, sel); afterHeroAction(); }
  } else if (id === 'ability') useAbilityButton();
}

function useAbilityButton() {
  const s = view.battle;
  const sel = selected(s);
  if (!sel || sel.acted || sel.cd > 0 || s.phase !== 'player' || view.busy) { sfx.denied(); return; }
  if (sel.kind === 'keeper') {
    doAbility(s, sel, sel.x, sel.y);
    afterHeroAction();
  } else {
    view.abilityMode = !view.abilityMode;
    view.hint = view.abilityMode
      ? 'Ability armed: click a purple tile. Esc cancels.'
      : 'Ability cancelled.';
    sfx.select();
  }
}

function toggleMute() {
  view.muted = !view.muted;
  setMuted(view.muted);
  if (!view.muted) sfx.select();
}

// ---------- board input ----------

function tileFromPoint(px, py) {
  const x = Math.floor((px - OX) / TILE);
  const y = Math.floor((py - OY) / TILE);
  return (x >= 0 && y >= 0 && x < COLS && y < ROWS) ? { x, y } : null;
}

function clickTile(tile) {
  const s = view.battle;
  if (!s || s.phase !== 'player' || view.busy || s.winner) return;
  view.cursor = tile;
  const sel = selected(s);
  const clicked = unitAt(s, tile.x, tile.y);

  if (view.abilityMode && sel) {
    if (abilityTiles(s, sel).some(t => t.x === tile.x && t.y === tile.y)) {
      doAbility(s, sel, tile.x, tile.y);
      afterHeroAction();
    } else { view.abilityMode = false; sfx.denied(); }
    return;
  }
  if (clicked && clicked.side === 'hero') { selectHero(clicked); return; }
  if (!sel || sel.side !== 'hero') return;

  const lantern = lanternAt(s, tile.x, tile.y);
  if (lantern && !sel.acted && Math.abs(lantern.x - sel.x) + Math.abs(lantern.y - sel.y) === 1) {
    if (pushLantern(s, sel, lantern)) { afterHeroAction(); return; }
    view.hint = 'That lantern cannot be pushed there — the way is blocked.';
    sfx.denied();
    return;
  }
  if (clicked && clicked.side === 'shadow' && !sel.acted &&
      attackTargets(s, sel).includes(clicked)) {
    doAttack(s, sel, clicked);
    afterHeroAction();
    return;
  }
  if (!sel.moved && !sel.acted && view.moveTiles.has(key(tile.x, tile.y))) {
    doMove(s, sel, tile.x, tile.y);
    drainEvents();
    const targets = attackTargets(s, sel);
    view.hint = targets.length
      ? sel.name + ' can strike: click a red-framed shadow, use Ability (Q), or Wait.'
      : sel.name + ' moved. No shadow in reach — Wait (Space) or push a lantern.';
    refreshSelection();
    return;
  }
  if (clicked) { view.focusUnit = clicked; sfx.select(); }
}

function updatePreview() {
  view.preview = null;
  const s = view.battle;
  if (!s || !view.hover || s.phase !== 'player') return;
  const tile = tileFromPoint(view.hover.x, view.hover.y);
  if (!tile) return;
  const sel = selected(s);
  const hovered = unitAt(s, tile.x, tile.y);
  view.focusUnit = hovered || sel;
  if (sel && sel.side === 'hero' && !sel.acted && hovered && hovered.side === 'shadow' &&
      attackTargets(s, sel).includes(hovered)) {
    const p = previewDamage(s, sel, hovered);
    view.preview = { attacker: sel, target: hovered, total: p.total, parts: p.parts };
  }
}

function pointerPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) * (canvas.width / rect.width),
    y: (ev.clientY - rect.top) * (canvas.height / rect.height),
  };
}

canvas.addEventListener('pointermove', ev => {
  view.hover = pointerPos(ev);
  if (view.screen === 'battle') updatePreview();
});
canvas.addEventListener('pointerdown', ev => {
  const p = pointerPos(ev);
  view.hover = p;
  for (const b of currentButtons()) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      pressButton(b.id);
      return;
    }
  }
  if (view.showHelp) return;
  if (view.screen === 'missions') {
    for (let i = 0; i < MISSIONS.length; i++) {
      const x = 90 + i * 228, y = 230;
      if (p.x >= x && p.x <= x + 208 && p.y >= y && p.y <= y + 330) {
        if (i <= view.unlocked) startMission(i);
        else sfx.denied();
        return;
      }
    }
  }
  if (view.screen === 'battle') {
    const tile = tileFromPoint(p.x, p.y);
    if (tile) clickTile(tile);
  }
});

window.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if ([' ', 'tab', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) ev.preventDefault();
  if (k === 'm') { toggleMute(); return; }
  if (view.showHelp) { if (k === 'escape' || k === 'enter') view.showHelp = false; return; }
  if (view.screen === 'title') {
    if (k === 'enter' || k === ' ') startMission(view.unlocked);
    return;
  }
  if (view.screen !== 'battle') return;
  const s = view.battle;
  if (k === 'arrowup' || k === 'w') view.cursor.y = Math.max(0, view.cursor.y - 1);
  else if (k === 'arrowdown' || k === 's') view.cursor.y = Math.min(ROWS - 1, view.cursor.y + 1);
  else if (k === 'arrowleft' || k === 'a') view.cursor.x = Math.max(0, view.cursor.x - 1);
  else if (k === 'arrowright' || k === 'd') view.cursor.x = Math.min(COLS - 1, view.cursor.x + 1);
  else if (k === 'enter') clickTile({ ...view.cursor });
  else if (k === 'tab') {
    const ready = heroesAlive(s).filter(u => !u.acted);
    if (ready.length) {
      const idx = ready.findIndex(u => u.id === s.selectedId);
      selectHero(ready[(idx + 1) % ready.length]);
    }
  }
  else if (k === 'e') endTurn();
  else if (k === 'q') useAbilityButton();
  else if (k === ' ') pressButton('wait');
  else if (k === 'r') startMission(s.missionIdx);
  else if (k === 'escape') { view.abilityMode = false; }
  // keep hover preview in sync with the keyboard cursor
  const c = tileCenter(view.cursor.x, view.cursor.y);
  view.hover = { x: c.px, y: c.py };
  updatePreview();
});

// ---------- screenshot & test scenes (real game states, posed for the maker) ----------

function poseCover() {
  // Boss-mission tableau: four lanterns lit, every shadow type on the board,
  // Lancer selected with the exact damage forecast on the Gloom Brute.
  startMission(4);
  const s = view.battle;
  const place = (kind, side, x, y, hp) => {
    const u = s.units.find(v => v.kind === kind && v.side === side);
    u.x = x; u.y = y; u.slideX = x; u.slideY = y;
    if (hp) u.hp = hp;
    return u;
  };
  place('warden', 'hero', 3, 3, 26);
  const lancer = place('lancer', 'hero', 5, 3, 19);
  place('archer', 'hero', 2, 2, 20);
  place('keeper', 'hero', 3, 4, 22);
  const brute = place('brute', 'shadow', 6, 3, 24);
  place('wraith', 'shadow', 7, 1, 15);
  place('spitter', 'shadow', 8, 5, 16);
  const shades = s.units.filter(u => u.kind === 'shade');
  shades[0].x = 5; shades[0].y = 0; shades[0].slideX = 5; shades[0].slideY = 0; shades[0].hp = 12;
  shades[1].x = 5; shades[1].y = 5; shades[1].slideX = 5; shades[1].slideY = 5; shades[1].hp = 16;
  s.round = 4;
  s.log = ['The Gloom Brute drinks the light.', 'Lancer can strike — hover shows exact damage.'];
  s.selectedId = lancer.id;
  view.cursor = { x: 5, y: 3 };
  const c = tileCenter(6, 3);
  view.hover = { x: c.px, y: c.py };
  const dmg = previewDamage(s, lancer, brute).total;
  view.effects.push({ kind: 'ring', px: c.px, py: c.py, color: '#ffb35c', age: 0.25, life: 2.5 });
  view.effects.push({ kind: 'float', px: c.px, py: c.py - 52, text: '-' + dmg, color: '#ffe28a', age: 0.1, life: 2.5, size: 30 });
  refreshSelection();
  view.focusUnit = lancer;
}

function poseAbility() {
  startMission(3);
  const s = view.battle;
  const place = (kind, side, x, y, hp) => {
    const u = s.units.find(v => v.kind === kind && v.side === side);
    u.x = x; u.y = y; u.slideX = x; u.slideY = y;
    if (hp) u.hp = hp;
    return u;
  };
  place('warden', 'hero', 3, 4, 26);
  place('lancer', 'hero', 4, 5, 18);
  const archer = place('archer', 'hero', 3, 2, 15);
  place('keeper', 'hero', 2, 3, 20);
  const wraiths = s.units.filter(u => u.kind === 'wraith');
  wraiths[0].x = 6; wraiths[0].y = 2; wraiths[0].slideX = 6; wraiths[0].slideY = 2; wraiths[0].hp = 13;
  wraiths[1].x = 5; wraiths[1].y = 4; wraiths[1].slideX = 5; wraiths[1].slideY = 4; wraiths[1].hp = 18;
  const spitter = s.units.find(u => u.kind === 'spitter');
  spitter.x = 7; spitter.y = 5; spitter.slideX = 7; spitter.slideY = 5;
  const shade = s.units.find(u => u.kind === 'shade');
  shade.x = 8; shade.y = 0; shade.slideX = 8; shade.slideY = 0;
  s.round = 4;
  s.log = ['Wraiths drift through the rubble.', 'Flare Arrow armed — purple tiles burn bright.'];
  s.selectedId = archer.id;
  view.abilityMode = true;
  view.hint = 'Flare Arrow: blast a purple tile for 5 dmg in a cross and light it for 2 rounds.';
  const c = tileCenter(6, 2);
  view.effects.push({ kind: 'ring', px: c.px, py: c.py, color: '#ffb35c', age: 0.25, life: 2.5 });
  view.effects.push({ kind: 'float', px: c.px, py: c.py - 50, text: 'FLARE -5', color: '#ffe28a', age: 0.1, life: 2.5, size: 28 });
  refreshSelection();
}

function poseVictory() {
  startMission(4);
  const s = view.battle;
  for (const u of s.units) {
    if (u.side === 'shadow' && !u.boss) { u.alive = false; u.hp = 0; }
    if (u.boss) { u.alive = false; u.hp = 0; }
  }
  const spots = { warden: [4, 3], lancer: [5, 4], archer: [3, 2], keeper: [4, 4] };
  for (const u of s.units) {
    if (u.side === 'hero') {
      const [x, y] = spots[u.kind];
      u.x = x; u.y = y; u.slideX = x; u.slideY = y; u.hp = Math.max(9, u.hp - 7);
    }
  }
  s.round = 6;
  s.winner = 'won';
  s.phase = 'over';
  view.showEnd = true;
  s.log = ['The Gloom Brute dissolves in the light!', 'Campaign complete — dawn over the ruins.'];
  view.hint = 'All five missions cleared. Replay any night from the Missions screen.';
  if (!view.completed.includes(4)) view.completed.push(4);
  refreshSelection();
}

function runTestMode() {
  const results = {};
  results.sim = MISSIONS.map((_, i) => simulateBattle(i));
  // scripted play: move + attack + end turn through the real input path
  startMission(0);
  const s = view.battle;
  const warden = s.units.find(u => u.kind === 'warden');
  selectHero(warden);
  const dest = [...view.moveTiles.keys()][0].split(',').map(Number);
  clickTile({ x: dest[0], y: dest[1] });
  results.moved = warden.moved && (warden.x === dest[0] && warden.y === dest[1]);
  // teleport a shade next to the archer and attack it via click
  const archer = s.units.find(u => u.kind === 'archer');
  const shade = s.units.find(u => u.kind === 'shade');
  shade.x = archer.x + 1; shade.y = archer.y;
  const hpBefore = shade.hp;
  selectHero(archer);
  clickTile({ x: shade.x, y: shade.y });
  results.attacked = shade.hp < hpBefore && archer.acted;
  // enemy phase, stepped synchronously
  startEnemyPhase(s);
  let guard = 0;
  while (s.phase === 'enemy' && guard++ < 30) enemyStep(s);
  results.enemyPhaseDone = s.phase === 'player' && s.round === 2;
  // win path: auto-play mission 1 to completion through the debug hook
  startMission(0);
  guard = 0;
  while (!view.battle.winner && guard++ < 20) window.__game.autoPlayRound();
  results.winPath = view.battle.winner === 'won';
  results.winRounds = view.battle.round;
  // lose path: heroes at 1 HP who only wait must eventually fall
  const loseBattle = createBattle(0);
  for (const u of loseBattle.units) if (u.side === 'hero') u.hp = 1;
  guard = 0;
  while (!loseBattle.winner && guard++ < 25) {
    for (const u of heroesAlive(loseBattle)) doWait(loseBattle, u);
    startEnemyPhase(loseBattle);
    let steps = 0;
    while (loseBattle.phase === 'enemy' && steps++ < 30) enemyStep(loseBattle);
  }
  results.losePath = loseBattle.winner === 'lost';
  results.loseRounds = loseBattle.round;
  results.errors = window.__errors || [];
  const el = document.createElement('pre');
  el.id = 'test-result';
  el.textContent = 'TESTRESULT ' + JSON.stringify(results);
  document.body.appendChild(el);
  document.title = 'TESTDONE';
}

window.__errors = [];
window.addEventListener('error', ev => window.__errors.push(String(ev.message)));

// Debug / automation hook: inspect state, start missions, auto-play a round.
window.__game = {
  get state() { return view.battle; },
  get screen() { return view.screen; },
  startMission,
  simulate: simulateBattle,
  autoPlayRound() {
    const s = view.battle;
    if (!s || s.winner) return s && s.winner;
    for (const u of heroesAlive(s)) heroAutoAct(s, u);
    drainEvents();
    if (!s.winner) {
      startEnemyPhase(s);
      let guard = 0;
      while (s.phase === 'enemy' && guard++ < 30) enemyStep(s);
      drainEvents();
    }
    refreshSelection();
    return s.winner || ('round ' + s.round);
  },
  forceWin() {
    const s = view.battle;
    for (const u of s.units) if (u.side === 'shadow') { u.alive = false; u.hp = 0; }
    s.winner = 'won'; s.phase = 'over'; view.showEnd = true;
  },
  forceLose() {
    const s = view.battle;
    for (const u of s.units) if (u.side === 'hero') { u.alive = false; u.hp = 0; }
    s.winner = 'lost'; s.phase = 'over'; view.showEnd = true;
  },
};

const shot = params.get('shot');
if (shot === 'cover') poseCover();
else if (shot === 'ability') poseAbility();
else if (shot === 'victory') poseVictory();
else if (shot === 'missions') view.screen = 'missions';
else if (params.get('test') === '1') runTestMode();

// ---------- main loop ----------

let last = performance.now();
let fpsFrames = 0, fpsTime = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  view.time = now;
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 0.5) { view.fps = Math.round(fpsFrames / fpsTime); fpsFrames = 0; fpsTime = 0; }

  for (const e of view.effects) e.age += dt;
  view.effects = view.effects.filter(e => e.age < e.life);
  for (const id of Object.keys(view.slideT)) {
    view.slideT[id] = Math.min(1, view.slideT[id] + dt / 0.34);
  }
  if (view.battle) {
    for (const u of view.battle.units) {
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.2);
      if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - dt * 4.5);
    }
  }
  currentButtons();
  if (view.screen === 'title') drawTitle(ctx, view);
  else if (view.screen === 'missions') drawMissions(ctx, view);
  else drawBattle(ctx, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
