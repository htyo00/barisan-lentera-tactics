// Lantern Line renderer: every pixel is drawn with canvas shapes — night ruins,
// lantern glow, class silhouettes, range overlays and the turn-order bar.

import { COLS, ROWS, HERO_CLASSES, SHADOW_TYPES, MISSIONS } from './data.js';
import { lightAt, selected, previewDamage, attackTargets, abilityTiles, unitAt } from './engine.js';

export const W = 1280, H = 800;
export const OX = 28, OY = 94, TILE = 82;
export const PANEL_X = 788, PANEL_W = 464;
export const tileCenter = (x, y) => ({ px: OX + x * TILE + TILE / 2, py: OY + y * TILE + TILE / 2 });

const GOLD = '#ffc456', INK = '#f4ead2', MUTED = '#a9b4d8', PANEL = 'rgba(16,22,44,0.92)';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', bold = true) {
  ctx.font = (bold ? '700 ' : '400 ') + size + 'px Georgia, serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxW, size, color, lineH) {
  ctx.font = '400 ' + size + 'px Georgia, serif';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(ctx, line.trim(), x, yy, size, color, 'left', false);
      line = ''; yy += lineH;
    }
    line += word + ' ';
  }
  if (line.trim()) text(ctx, line.trim(), x, yy, size, color, 'left', false);
  return yy + lineH;
}

export function drawBackdrop(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#101a3d');
  g.addColorStop(0.55, '#0a1026');
  g.addColorStop(1, '#05070f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // stars
  for (let i = 0; i < 90; i++) {
    const sx = (i * 173) % W, sy = (i * 97) % 300;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(time / 900 + i));
    ctx.fillStyle = '#dfe8ff';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  // moon
  const mg = ctx.createRadialGradient(1216, 44, 6, 1216, 44, 76);
  mg.addColorStop(0, 'rgba(240,246,255,0.95)');
  mg.addColorStop(0.25, 'rgba(200,216,255,0.35)');
  mg.addColorStop(1, 'rgba(200,216,255,0)');
  ctx.fillStyle = mg;
  ctx.fillRect(1126, -32, 180, 160);
  ctx.fillStyle = '#eef3ff';
  ctx.beginPath(); ctx.arc(1216, 44, 21, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#101a3d';
  ctx.beginPath(); ctx.arc(1227, 37, 18, 0, Math.PI * 2); ctx.fill();
  // ruined skyline silhouette
  ctx.fillStyle = '#0b1229';
  const towers = [[0, 120, 70], [90, 180, 46], [1120, 150, 60], [1200, 210, 80], [1010, 110, 40]];
  for (const [x, h, w] of towers) ctx.fillRect(x, H - h, w, h);
}

function drawLantern(ctx, px, py, time, flare) {
  const flicker = 1 + Math.sin(time / 130 + px) * 0.08;
  const glow = ctx.createRadialGradient(px, py - 14, 4, px, py - 14, 120 * flicker);
  glow.addColorStop(0, 'rgba(255,205,92,0.55)');
  glow.addColorStop(0.5, 'rgba(255,170,60,0.16)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - 130, py - 144, 260, 260);
  ctx.strokeStyle = '#2c2118';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(px, py + 26); ctx.lineTo(px, py - 26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px - 12, py + 26); ctx.lineTo(px + 12, py + 26); ctx.stroke();
  ctx.fillStyle = flare ? '#fff3c4' : '#ffd97a';
  rr(ctx, px - 11, py - 30, 22, 30, 6); ctx.fill();
  ctx.strokeStyle = '#7a5518'; ctx.lineWidth = 2.5;
  rr(ctx, px - 11, py - 30, 22, 30, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px - 11, py - 15); ctx.lineTo(px + 11, py - 15); ctx.stroke();
  ctx.fillStyle = '#fff8dd';
  ctx.beginPath(); ctx.arc(px, py - 15, 5.5 * flicker, 0, Math.PI * 2); ctx.fill();
}

function hash(x, y) { return ((x * 73856093) ^ (y * 19349663)) % 100 / 100; }

function drawBoard(ctx, s, view) {
  const { time } = view;
  // board frame
  ctx.fillStyle = '#1a1430';
  rr(ctx, OX - 10, OY - 10, COLS * TILE + 20, ROWS * TILE + 20, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,86,0.5)'; ctx.lineWidth = 2;
  rr(ctx, OX - 10, OY - 10, COLS * TILE + 20, ROWS * TILE + 20, 14); ctx.stroke();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = OX + x * TILE, py = OY + y * TILE;
      const light = lightAt(s, x, y);
      const terr = s.terrain[y][x];
      const v = hash(x, y) * 10;
      let fill;
      if (light === 2) fill = `rgb(${118 + v},${88 + v},${44 + v})`;
      else if (light === 1) fill = `rgb(${52 + v},${58 + v},${88 + v})`;
      else fill = `rgb(${22 + v},${27 + v},${52 + v})`;
      ctx.fillStyle = fill;
      ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      // stone cracks / paving
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 8 + hash(y, x) * 30, py + TILE - 10);
      ctx.lineTo(px + TILE / 2, py + TILE / 2 + hash(x, x) * 14);
      ctx.lineTo(px + TILE - 12, py + 12 + hash(y, y) * 20);
      ctx.stroke();
      if (terr === 'high') {
        ctx.fillStyle = light === 2 ? 'rgba(255,224,150,0.35)' : 'rgba(170,190,255,0.20)';
        ctx.beginPath();
        ctx.moveTo(px + 10, py + TILE - 12);
        ctx.lineTo(px + TILE / 2, py + 16);
        ctx.lineTo(px + TILE - 10, py + TILE - 12);
        ctx.closePath(); ctx.fill();
        text(ctx, '▲ HIGH', px + TILE / 2, py + TILE - 14, 12, light === 2 ? '#ffe9b0' : '#b9c8ff', 'center');
      }
      if (terr === 'rubble') {
        const rocks = [[22, 52, 20], [48, 40, 26], [62, 60, 16], [34, 26, 15]];
        for (const [rx, ry, r] of rocks) {
          ctx.fillStyle = light === 2 ? '#7d6a4e' : '#39415f';
          ctx.beginPath();
          ctx.moveTo(px + rx - r, py + ry + r * 0.6);
          ctx.lineTo(px + rx - r * 0.3, py + ry - r);
          ctx.lineTo(px + rx + r * 0.8, py + ry - r * 0.4);
          ctx.lineTo(px + rx + r, py + ry + r * 0.6);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.stroke();
        }
        text(ctx, 'RUBBLE', px + TILE / 2, py + 12, 11, '#c8d2f2', 'center');
      }
      if (light === 2 && terr !== 'rubble') {
        ctx.fillStyle = 'rgba(255,214,110,0.10)';
        ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      }
    }
  }

  // range overlays for the selected hero
  const sel = selected(s);
  if (s.phase === 'player' && sel && sel.side === 'hero' && !view.busy) {
    if (view.abilityMode) {
      for (const t of abilityTiles(s, sel)) {
        const px = OX + t.x * TILE, py = OY + t.y * TILE;
        ctx.fillStyle = 'rgba(200,120,255,0.34)';
        ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
        ctx.strokeStyle = '#d9a0ff'; ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
      }
    } else {
      if (!sel.moved && !sel.acted) {
        for (const k of view.moveTiles.keys()) {
          const [x, y] = k.split(',').map(Number);
          const px = OX + x * TILE, py = OY + y * TILE;
          ctx.fillStyle = 'rgba(80,170,255,0.30)';
          ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
          ctx.fillStyle = 'rgba(190,230,255,0.9)';
          ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 5, 0, Math.PI * 2); ctx.fill();
        }
      }
      if (!sel.acted) {
        for (const t of attackTargets(s, sel)) {
          const px = OX + t.x * TILE, py = OY + t.y * TILE;
          ctx.strokeStyle = '#ff5c5c'; ctx.lineWidth = 4;
          ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
          text(ctx, '⚔ ' + previewDamage(s, sel, t).total, px + TILE / 2, py + 13, 17, '#ffd2d2', 'center');
        }
      }
    }
  }

  // lanterns under units
  for (const l of s.lanterns) {
    const { px, py } = tileCenter(l.x, l.y);
    drawLantern(ctx, px, py, time, l.flare > 0);
  }

  // cursor + hover
  if (view.cursor) {
    const px = OX + view.cursor.x * TILE, py = OY + view.cursor.y * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
    ctx.setLineDash([]);
  }

  // units, back row first
  const sorted = [...s.units].filter(u => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(ctx, s, u, view);
}

function drawUnit(ctx, s, u, view) {
  const { time } = view;
  const bob = Math.sin(time / 420 + u.id * 1.7) * 2.2;
  let { px, py } = tileCenter(u.x, u.y);
  // slide animation toward the logical tile
  const from = tileCenter(u.slideX, u.slideY);
  const t = view.slideT[u.id];
  if (t !== undefined && t < 1) {
    px = from.px + (px - from.px) * t;
    py = from.py + (py - from.py) * t - Math.sin(t * Math.PI) * 10;
  }
  if (u.lunge > 0) { px += u.lungeDx * u.lunge * 16; py += u.lungeDy * u.lunge * 16; }
  const sel = selected(s);
  const isSel = sel && sel.id === u.id && s.phase === 'player';
  const spent = u.side === 'hero' && u.acted;

  // shadow ellipse + selection ring
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(px, py + 30, 26, 8, 0, 0, Math.PI * 2); ctx.fill();
  if (isSel) {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(px, py + 30, 32 + Math.sin(time / 180) * 3, 11, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (u.side === 'hero') {
    ctx.strokeStyle = 'rgba(255,196,86,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(px, py + 30, 29, 10, 0, 0, Math.PI * 2); ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(150,130,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(px, py + 30, 29, 10, 0, 0, Math.PI * 2); ctx.stroke();
  }

  ctx.save();
  ctx.translate(px, py + bob);
  if (spent) ctx.globalAlpha = 0.55;
  if (u.side === 'hero') drawHeroBody(ctx, u, time);
  else drawShadowBody(ctx, u, time);
  ctx.restore();

  if (u.flash > 0) {
    ctx.globalAlpha = u.flash * 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(px, py, 30, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // letter badge
  ctx.fillStyle = u.side === 'hero' ? '#3a2a10' : '#1c1440';
  ctx.beginPath(); ctx.arc(px - 27, py - 30, 12, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.color; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, u.letter, px - 27, py - 29, 15, '#ffffff', 'center');

  if (u.boss) text(ctx, '★ BOSS', px, py - 48, 15, '#ffb3c2', 'center');
  if (spent) text(ctx, '✓', px + 28, py - 30, 20, '#9fe8a8', 'center');
  if (u.side === 'hero' && u.cd > 0) text(ctx, 'CD ' + u.cd, px + 28, py + 18, 13, '#d9a0ff', 'center');

  // HP bar with numbers
  const bw = 62, bx = px - bw / 2, by = py + 36;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  rr(ctx, bx - 2, by - 2, bw + 4, 13, 4); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#62d96b' : frac > 0.25 ? '#ffc456' : '#ff5c5c';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 9, 3); ctx.fill(); }
  text(ctx, u.hp + '/' + u.maxHp, px, by + 4.5, 11.5, '#ffffff', 'center');
}

function drawHeroBody(ctx, u, time) {
  const c = u.color, d = u.dark;
  // cloak
  const g = ctx.createLinearGradient(0, -34, 0, 30);
  g.addColorStop(0, c); g.addColorStop(1, d);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.quadraticCurveTo(24, -18, 22, 28);
  ctx.quadraticCurveTo(0, 34, -22, 28);
  ctx.quadraticCurveTo(-24, -18, 0, -30);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  // belt + trim
  ctx.fillStyle = 'rgba(255,240,200,0.85)';
  ctx.fillRect(-14, 8, 28, 4);
  // head + hood
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -26, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = d;
  ctx.beginPath(); ctx.arc(0, -29, 13, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(-13, -29, 5, 14); ctx.fillRect(8, -29, 5, 14);
  ctx.fillStyle = '#241a10';
  ctx.fillRect(-6, -27, 3.4, 3.4); ctx.fillRect(3, -27, 3.4, 3.4);
  // weapon per class
  ctx.lineCap = 'round';
  if (u.kind === 'warden') {
    ctx.fillStyle = '#c8d4ea';
    ctx.beginPath();
    ctx.moveTo(18, -16); ctx.lineTo(38, -10); ctx.lineTo(38, 14); ctx.lineTo(28, 28); ctx.lineTo(18, 14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5a6a8a'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, '✦', 28, 2, 18, '#8a5a1d', 'center');
    ctx.strokeStyle = '#dfe8ff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-20, 6); ctx.lineTo(-34, -22); ctx.stroke();
  } else if (u.kind === 'lancer') {
    ctx.strokeStyle = '#a8763e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-14, 24); ctx.lineTo(30, -34); ctx.stroke();
    ctx.fillStyle = '#dfe8ff';
    ctx.beginPath(); ctx.moveTo(30, -34); ctx.lineTo(40, -46); ctx.lineTo(36, -28); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#57c7e8';
    ctx.beginPath(); ctx.moveTo(24, -26); ctx.lineTo(38, -20); ctx.lineTo(26, -14); ctx.closePath(); ctx.fill();
  } else if (u.kind === 'archer') {
    ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(24, -4, 24, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = '#f4ead2'; ctx.lineWidth = 1.6;
    const ax = 24 + Math.cos(1.25) * 24, ay = Math.sin(1.25) * 24;
    ctx.beginPath(); ctx.moveTo(ax, -ay); ctx.lineTo(14, -4); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(14, -4); ctx.lineTo(44, -4); ctx.stroke();
    ctx.fillStyle = '#ff8a5c';
    ctx.beginPath(); ctx.arc(46, -4, 4.5 + Math.sin(time / 120) * 1.2, 0, Math.PI * 2); ctx.fill();
  } else if (u.kind === 'keeper') {
    ctx.strokeStyle = '#7a5518'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(20, 26); ctx.lineTo(24, -34); ctx.stroke();
    const glow = ctx.createRadialGradient(24, -40, 2, 24, -40, 42);
    glow.addColorStop(0, 'rgba(255,220,120,0.9)');
    glow.addColorStop(1, 'rgba(255,190,70,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-20, -84, 88, 88);
    ctx.fillStyle = '#ffe28a';
    rr(ctx, 15, -50, 18, 22, 5); ctx.fill();
    ctx.strokeStyle = '#96742a'; ctx.lineWidth = 2.5;
    rr(ctx, 15, -50, 18, 22, 5); ctx.stroke();
    ctx.fillStyle = '#fff8dd';
    ctx.beginPath(); ctx.arc(24, -39, 4.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawShadowBody(ctx, u, time) {
  const c = u.color, d = u.dark;
  const scale = u.kind === 'brute' ? 1.28 : u.kind === 'skitter' ? 0.82 : 1;
  ctx.scale(scale, scale);
  const g = ctx.createLinearGradient(0, -36, 0, 32);
  g.addColorStop(0, d); g.addColorStop(1, '#0a0d22');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.quadraticCurveTo(26, -22, 24, 10);
  // wispy bottom edge
  for (let i = 0; i < 5; i++) {
    const x = 24 - i * 12;
    ctx.quadraticCurveTo(x - 6, 30 + Math.sin(time / 200 + i + u.id) * 4, x - 12, 16);
  }
  ctx.quadraticCurveTo(-26, -22, 0, -34);
  ctx.fill();
  ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.globalAlpha = 0.85; ctx.stroke(); ctx.globalAlpha = 1;
  // glowing eyes
  const eye = u.kind === 'brute' ? '#ff5c5c' : '#cfe0ff';
  ctx.fillStyle = eye;
  ctx.shadowColor = eye; ctx.shadowBlur = 9;
  ctx.beginPath(); ctx.arc(-8, -18, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(8, -18, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  if (u.kind === 'shade') {
    ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, 0); ctx.quadraticCurveTo(-36, 8, -32, 22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.quadraticCurveTo(36, 8, 32, 22); ctx.stroke();
    ctx.fillStyle = '#e8eeff';
    for (const sx of [-32, 32]) {
      ctx.beginPath(); ctx.moveTo(sx - 5, 20); ctx.lineTo(sx, 32); ctx.lineTo(sx + 5, 20); ctx.closePath(); ctx.fill();
    }
  } else if (u.kind === 'skitter') {
    ctx.strokeStyle = c; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(-18, -2 + i * 10); ctx.lineTo(-36, 6 + i * 10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(18, -2 + i * 10); ctx.lineTo(36, 6 + i * 10); ctx.stroke();
    }
    ctx.fillStyle = '#e8eeff';
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-3, 2); ctx.lineTo(1, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3, -8); ctx.lineTo(7, 2); ctx.lineTo(11, -8); ctx.closePath(); ctx.fill();
  } else if (u.kind === 'brute') {
    ctx.fillStyle = d;
    ctx.beginPath(); ctx.arc(-26, -6, 13, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(26, -6, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(-26, -6, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(26, -6, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e8eeff';
    for (let i = 0; i < 4; i++) {
      const x = -12 + i * 8;
      ctx.beginPath(); ctx.moveTo(x, -6); ctx.lineTo(x + 4, 4); ctx.lineTo(x + 8, -6); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = c; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-14, -32); ctx.quadraticCurveTo(-26, -46, -34, -44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, -32); ctx.quadraticCurveTo(26, -46, 34, -44); ctx.stroke();
  } else if (u.kind === 'spitter') {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(0, 6, 13 + Math.sin(time / 260 + u.id) * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#eaffd0';
    ctx.beginPath(); ctx.arc(-4, 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(4, -26, 12, -30); ctx.stroke();
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(14, -31, 5, 0, Math.PI * 2); ctx.fill();
  } else if (u.kind === 'wraith') {
    ctx.strokeStyle = c; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-18, -4); ctx.quadraticCurveTo(-38, -14, -40, -30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(18, -4); ctx.quadraticCurveTo(38, -14, 40, -30); ctx.stroke();
    ctx.fillStyle = 'rgba(216,230,255,0.5)';
    ctx.beginPath(); ctx.arc(0, -24, 15, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0d22';
    ctx.beginPath(); ctx.ellipse(0, -8, 5, 8, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawButton(ctx, b, view) {
  const hover = view.hover && view.hover.x >= b.x && view.hover.x <= b.x + b.w &&
    view.hover.y >= b.y && view.hover.y <= b.y + b.h;
  ctx.fillStyle = b.disabled ? 'rgba(40,46,74,0.75)' : b.primary ? (hover ? '#ffcf6e' : GOLD) : (hover ? '#2a3866' : '#1c2749');
  rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.fill();
  ctx.strokeStyle = b.disabled ? '#3d476e' : b.primary ? '#ffe2a0' : 'rgba(255,196,86,0.55)';
  ctx.lineWidth = 2;
  rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.stroke();
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.size || 19,
    b.disabled ? '#7c87ad' : b.primary ? '#3a2a10' : INK, 'center');
}

function drawTopBar(ctx, view) {
  ctx.fillStyle = 'rgba(10,15,34,0.88)';
  ctx.fillRect(0, 0, W, 78);
  ctx.strokeStyle = 'rgba(255,196,86,0.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 78); ctx.lineTo(W, 78); ctx.stroke();
  drawLantern(ctx, 44, 46, view.time, false);
  text(ctx, 'LANTERN LINE', 78, 30, 27, GOLD);
  text(ctx, 'Barisan Lentera — light is your weapon', 79, 56, 15, MUTED, 'left', false);
  if (view.battle) {
    const s = view.battle;
    const phase = s.winner ? (s.winner === 'won' ? 'VICTORY' : 'DEFEAT')
      : s.phase === 'player' ? 'YOUR TURN' : 'SHADOWS MOVE';
    ctx.fillStyle = s.phase === 'player' && !s.winner ? 'rgba(255,196,86,0.18)' : 'rgba(140,120,255,0.20)';
    rr(ctx, 500, 12, 280, 54, 12); ctx.fill();
    ctx.strokeStyle = s.phase === 'player' && !s.winner ? GOLD : '#9a86ff'; ctx.lineWidth = 2;
    rr(ctx, 500, 12, 280, 54, 12); ctx.stroke();
    text(ctx, phase, 640, 30, 24, s.phase === 'player' && !s.winner ? GOLD : '#c9bcff', 'center');
    text(ctx, 'Round ' + s.round + '  ·  ' + s.mission.objective, 640, 55, 15, INK, 'center', false);
  }
  text(ctx, view.fps ? view.fps + ' FPS' : '', 1168, 24, 14, MUTED, 'right', false);
  text(ctx, view.muted ? '🔇 M' : '🔊 M', 1168, 52, 16, MUTED, 'right');
}

function drawTurnOrder(ctx, s, x, y) {
  text(ctx, 'TURN ORDER', x, y, 16, GOLD);
  text(ctx, s.winner ? 'battle over' : s.phase === 'player' ? 'heroes act first' : 'shadows acting…', x + PANEL_W - 36, y, 14, MUTED, 'right', false);
  const ordered = [...s.units.filter(u => u.side === 'hero'), ...s.units.filter(u => u.side === 'shadow')];
  let cx = x + 20;
  ordered.forEach((u, i) => {
    const cy = y + 34;
    const activePhase = (s.phase === 'player') === (u.side === 'hero');
    ctx.globalAlpha = u.alive ? 1 : 0.25;
    ctx.fillStyle = u.side === 'hero' ? '#3a2a10' : '#1c1440';
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = activePhase && u.alive && !(u.side === 'hero' && u.acted) ? GOLD : u.color;
    ctx.lineWidth = activePhase && u.alive ? 3.5 : 2;
    ctx.stroke();
    text(ctx, u.letter, cx, cy - 4, 17, '#ffffff', 'center');
    // mini hp
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(cx - 15, cy + 9, 30, 5);
    ctx.fillStyle = u.hp / u.maxHp > 0.4 ? '#62d96b' : '#ff5c5c';
    ctx.fillRect(cx - 15, cy + 9, 30 * Math.max(0, u.hp / u.maxHp), 5);
    if (u.side === 'hero' && u.acted && u.alive) text(ctx, '✓', cx + 15, cy - 15, 15, '#9fe8a8', 'center');
    if (!u.alive) text(ctx, '✕', cx, cy, 20, '#ff8a8a', 'center');
    ctx.globalAlpha = 1;
    cx += 44;
    if (i === 3) {
      text(ctx, '▶', cx - 8, cy, 16, MUTED, 'center');
      cx += 14;
    }
  });
}

function drawPanel(ctx, view) {
  const s = view.battle;
  ctx.fillStyle = PANEL;
  rr(ctx, PANEL_X, OY - 10, PANEL_W, ROWS * TILE + 20, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,86,0.45)'; ctx.lineWidth = 2;
  rr(ctx, PANEL_X, OY - 10, PANEL_W, ROWS * TILE + 20, 14); ctx.stroke();
  const x = PANEL_X + 18;
  text(ctx, s.mission.name, x, OY + 16, 21, INK);
  drawTurnOrder(ctx, s, x, OY + 46);

  // selected / hovered unit card
  const focus = view.focusUnit || selected(s);
  const cardY = OY + 128;
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  rr(ctx, x, cardY, PANEL_W - 36, 168, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.5;
  rr(ctx, x, cardY, PANEL_W - 36, 168, 12); ctx.stroke();
  if (focus) {
    const spec = focus.side === 'hero' ? HERO_CLASSES[focus.kind] : SHADOW_TYPES[focus.kind];
    ctx.fillStyle = focus.side === 'hero' ? '#3a2a10' : '#1c1440';
    ctx.beginPath(); ctx.arc(x + 30, cardY + 32, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = focus.color; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, focus.letter, x + 30, cardY + 33, 21, '#ffffff', 'center');
    text(ctx, focus.name + (focus.boss ? ' ★' : ''), x + 62, cardY + 24, 23, INK);
    text(ctx, spec.role || spec.trait, x + 62, cardY + 48, 14.5, MUTED, 'left', false);
    const light = lightAt(s, focus.x, focus.y);
    const lightWord = light === 2 ? '☀ BRIGHT tile' : light === 1 ? '◐ dim tile' : '☾ DARK tile';
    text(ctx, 'HP ' + focus.hp + '/' + focus.maxHp + '   Move ' + focus.move +
      '   Reach ' + focus.range + '   Dmg ' + focus.dmg, x + 18, cardY + 78, 17, '#ffe2a0');
    text(ctx, lightWord + (s.terrain[focus.y][focus.x] === 'high' ? '   ▲ high ground' : ''),
      x + 18, cardY + 102, 16, light === 2 ? GOLD : light === 0 ? '#9a86ff' : MUTED);
    if (focus.side === 'hero') {
      const ready = focus.cd === 0 && !focus.acted;
      text(ctx, '✦ ' + spec.ability + (focus.cd > 0 ? '  — cooldown ' + focus.cd : ready ? '  — READY (Q)' : '  — used'),
        x + 18, cardY + 126, 17, ready ? '#d9a0ff' : '#8d97bd');
      // cooldown pips
      for (let i = 0; i < spec.cdMax; i++) {
        ctx.fillStyle = i < spec.cdMax - focus.cd ? '#d9a0ff' : '#3d476e';
        ctx.beginPath(); ctx.arc(x + 24 + i * 20, cardY + 150, 6, 0, Math.PI * 2); ctx.fill();
      }
      wrapText(ctx, spec.abilityText, x + 18 + spec.cdMax * 20 + 8, cardY + 143,
        PANEL_W - 36 - 18 - spec.cdMax * 20 - 24, 12.5, MUTED, 15);
    } else {
      wrapText(ctx, spec.trait, x + 18, cardY + 128, PANEL_W - 72, 15, '#c9bcff', 19);
    }
  }

  // damage preview / hint box
  const hintY = cardY + 180;
  ctx.fillStyle = 'rgba(255,196,86,0.08)';
  rr(ctx, x, hintY, PANEL_W - 36, 92, 12); ctx.fill();
  if (view.preview) {
    const p = view.preview;
    text(ctx, '⚔ ' + p.attacker.name + ' → ' + p.target.name + ':  ' + p.total + ' dmg' +
      (p.total >= p.target.hp ? '  — KILL!' : ''), x + 16, hintY + 20, 18, '#ffd2d2');
    const parts = p.parts.map(([label, v]) => label + ' ' + (v > 0 ? '+' : '') + v).join(' · ');
    wrapText(ctx, parts, x + 16, hintY + 46, PANEL_W - 68, 14.5, MUTED, 19);
  } else {
    wrapText(ctx, view.hint || 'Select a hero: blue tiles = move, red frame = attack. ' +
      'Bright tiles strengthen heroes and burn shadows. Click a lantern beside a hero to push the light.',
      x + 16, hintY + 22, PANEL_W - 68, 15.5, INK, 21);
  }

  for (const b of view.buttons) drawButton(ctx, b, view);
}

function drawLog(ctx, view) {
  const s = view.battle;
  ctx.fillStyle = 'rgba(12,17,38,0.92)';
  rr(ctx, OX - 10, 682, COLS * TILE + 20, 104, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,86,0.35)'; ctx.lineWidth = 1.5;
  rr(ctx, OX - 10, 682, COLS * TILE + 20, 104, 12); ctx.stroke();
  const lines = s.log.slice(-3);
  lines.forEach((line, i) => {
    text(ctx, line, OX + 6, 706 + i * 24, 16.5, i === lines.length - 1 ? INK : MUTED, 'left', i === lines.length - 1);
  });
  ctx.fillStyle = 'rgba(12,17,38,0.92)';
  rr(ctx, PANEL_X, 682, PANEL_W, 104, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,86,0.35)';
  rr(ctx, PANEL_X, 682, PANEL_W, 104, 12); ctx.stroke();
  const lx = PANEL_X + 18;
  text(ctx, '☀ bright: heroes +2 dmg, shadows −2', lx, 706, 15.5, GOLD, 'left', false);
  text(ctx, '☾ dark: shadows +2 dmg, heroes −1', lx, 730, 15.5, '#c9bcff', 'left', false);
  text(ctx, '▲ high +2 dmg · rubble = cover · Tab/E/Q/Space keys', lx, 754, 15.5, MUTED, 'left', false);
}

function drawEffects(ctx, view) {
  for (const e of view.effects) {
    if (e.kind === 'float') {
      ctx.globalAlpha = Math.max(0, 1 - e.age / e.life);
      text(ctx, e.text, e.px, e.py - e.age * 46, e.size || 26, e.color, 'center');
      ctx.globalAlpha = 1;
    } else if (e.kind === 'ring') {
      ctx.globalAlpha = Math.max(0, 1 - e.age / e.life);
      ctx.strokeStyle = e.color; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(e.px, e.py, 12 + e.age * 130, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.kind === 'particle') {
      ctx.globalAlpha = Math.max(0, 1 - e.age / e.life);
      ctx.fillStyle = e.color;
      ctx.beginPath(); ctx.arc(e.px + e.vx * e.age, e.py + e.vy * e.age + e.age * e.age * 160, e.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    } else if (e.kind === 'projectile') {
      const t = Math.min(1, e.age / e.life);
      const px = e.x0 + (e.x1 - e.x0) * t;
      const py = e.y0 + (e.y1 - e.y0) * t - Math.sin(t * Math.PI) * 34;
      ctx.fillStyle = e.color;
      ctx.shadowColor = e.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

export function drawBattle(ctx, view) {
  drawBackdrop(ctx, view.time);
  drawTopBar(ctx, view);
  drawBoard(ctx, view.battle, view);
  drawPanel(ctx, view);
  drawLog(ctx, view);
  drawEffects(ctx, view);
  const s = view.battle;
  if (s.winner && view.showEnd) drawEndOverlay(ctx, view);
  if (view.showHelp) drawHelp(ctx, view);
}

function drawEndOverlay(ctx, view) {
  const s = view.battle;
  const won = s.winner === 'won';
  ctx.fillStyle = 'rgba(4,6,16,0.55)';
  ctx.fillRect(0, 78, 786, 600);
  const cx = 393;
  drawLantern(ctx, cx, 250, view.time, won);
  text(ctx, won ? '★ VICTORY ★' : 'THE LIGHT FALLS', cx, 360, 54, won ? GOLD : '#c9bcff', 'center');
  const sub = won
    ? (s.missionIdx === MISSIONS.length - 1 ? 'Campaign complete — dawn over the ruins!' : s.mission.name + ' cleared in ' + s.round + ' rounds.')
    : 'The shadows take the ruins… this time.';
  text(ctx, sub, cx, 404, 20, INK, 'center', false);
  const heroes = s.units.filter(u => u.side === 'hero');
  text(ctx, 'Heroes standing: ' + heroes.filter(u => u.alive).length + ' / 4', cx, 440, 18, MUTED, 'center', false);
  for (const b of view.endButtons) drawButton(ctx, b, view);
}

export function drawHelp(ctx, view) {
  ctx.fillStyle = 'rgba(4,6,16,0.78)';
  ctx.fillRect(0, 0, W, H);
  const x = 290, y = 120, w = 700, h = 560;
  ctx.fillStyle = '#121a38';
  rr(ctx, x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, 18); ctx.stroke();
  text(ctx, 'HOW TO PLAY', x + w / 2, y + 44, 34, GOLD, 'center');
  const lines = [
    'Each round: your 4 heroes act, then the shadows answer.',
    'Click a hero — blue tiles are moves, red frames are attacks.',
    'Hover a shadow to preview exact damage and every modifier.',
    '☀ Bright tiles (near lanterns): heroes hit +2, shadows −2.',
    '☾ Dark tiles: shadows hit +2. Position IS the weapon.',
    'Click a lantern beside a hero to push the light forward.',
    'Q = class ability (watch its cooldown pips). Space = wait.',
    'E = end turn · Tab = next hero · Arrows + Enter also work.',
    '▲ High ground +2 dmg. Rubble blocks paths and gives cover.',
    'Win each mission to unlock the next. Progress is saved.',
  ];
  lines.forEach((line, i) => text(ctx, line, x + 44, y + 104 + i * 38, 19.5, INK, 'left', false));
  for (const b of view.helpButtons) drawButton(ctx, b, view);
}

export function drawTitle(ctx, view) {
  drawBackdrop(ctx, view.time);
  // ruined arches
  ctx.strokeStyle = 'rgba(90,110,180,0.35)'; ctx.lineWidth = 16;
  for (const ax of [180, 640, 1100]) {
    ctx.beginPath(); ctx.arc(ax, 560, 150, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax - 150, 560); ctx.lineTo(ax - 150, 800); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax + 150, 560); ctx.lineTo(ax + 150, 800); ctx.stroke();
  }
  // ground glow pool
  const g = ctx.createRadialGradient(640, 640, 30, 640, 640, 520);
  g.addColorStop(0, 'rgba(255,190,80,0.30)');
  g.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(80, 200, 1120, 600);
  drawLantern(ctx, 640, 300, view.time, false);
  text(ctx, 'LANTERN LINE', 640, 140, 84, GOLD, 'center');
  text(ctx, 'B A R I S A N   L E N T E R A', 640, 196, 26, '#ffe2a0', 'center');
  text(ctx, 'A turn-based tactics campaign: 4 lantern-keepers vs the living dark.', 640, 238, 21, INK, 'center', false);
  text(ctx, 'Light is your weapon — bright tiles strengthen heroes and burn shadows.', 640, 268, 19, MUTED, 'center', false);

  // hero line-up vs shadow line-up (drawn with the same unit art)
  const heroKinds = ['warden', 'lancer', 'archer', 'keeper'];
  heroKinds.forEach((kind, i) => {
    const u = { kind, color: HERO_CLASSES[kind].color, dark: HERO_CLASSES[kind].dark, id: i + 1 };
    ctx.save(); ctx.translate(252 + i * 104, 452 + Math.sin(view.time / 420 + i) * 3); ctx.scale(1.25, 1.25);
    drawHeroBody(ctx, u, view.time);
    ctx.restore();
    text(ctx, HERO_CLASSES[kind].name, 252 + i * 104, 512, 16, '#ffe2a0', 'center');
  });
  text(ctx, 'VS', 640, 452, 30, '#ff8a8a', 'center');
  const shadowKinds = ['shade', 'skitter', 'brute', 'spitter', 'wraith'];
  shadowKinds.forEach((kind, i) => {
    const u = { kind, color: SHADOW_TYPES[kind].color, dark: SHADOW_TYPES[kind].dark, id: i + 11 };
    ctx.save(); ctx.translate(718 + i * 86, 452 + Math.sin(view.time / 380 + i * 2) * 3); ctx.scale(1.15, 1.15);
    drawShadowBody(ctx, u, view.time);
    ctx.restore();
    text(ctx, SHADOW_TYPES[kind].name.replace('Gloom ', ''), 718 + i * 86, 512, 15, '#c9bcff', 'center');
  });
  for (const b of view.buttons) drawButton(ctx, b, view);
  text(ctx, 'Keyboard + mouse/touch · 5 missions · progress saved · M = mute', 640, 768, 16, MUTED, 'center', false);
  if (view.showHelp) drawHelp(ctx, view);
}

export function drawMissions(ctx, view) {
  drawBackdrop(ctx, view.time);
  drawTopBar(ctx, { ...view, battle: null });
  text(ctx, 'CAMPAIGN — FIVE NIGHTS', 640, 140, 40, GOLD, 'center');
  text(ctx, 'Clear a mission to unlock the next. The light only grows if you carry it.', 640, 180, 19, MUTED, 'center', false);
  MISSIONS.forEach((m, i) => {
    const x = 90 + i * 228, y = 230, w = 208, h = 330;
    const locked = i > view.unlocked;
    const done = view.completed.includes(i);
    const hover = view.hover && view.hover.x >= x && view.hover.x <= x + w && view.hover.y >= y && view.hover.y <= y + h;
    ctx.fillStyle = locked ? 'rgba(24,28,52,0.85)' : hover ? '#22305e' : '#18224a';
    rr(ctx, x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = done ? '#62d96b' : locked ? '#39415f' : GOLD;
    ctx.lineWidth = 2.5;
    rr(ctx, x, y, w, h, 16); ctx.stroke();
    drawLantern(ctx, x + w / 2, y + 78, view.time + i * 300, done);
    text(ctx, 'MISSION ' + (i + 1), x + w / 2, y + 140, 22, locked ? MUTED : GOLD, 'center');
    const short = m.name.split('—')[1].trim();
    wrapTextCenter(ctx, short, x + w / 2, y + 172, w - 28, 19, INK);
    wrapTextCenter(ctx, m.objective, x + w / 2, y + 226, w - 28, 16, '#ffe2a0');
    text(ctx, locked ? '🔒 locked' : done ? '✓ cleared' : '▶ play', x + w / 2, y + h - 34, 19,
      locked ? MUTED : done ? '#9fe8a8' : GOLD, 'center');
  });
  for (const b of view.buttons) drawButton(ctx, b, view);
}

function wrapTextCenter(ctx, str, cx, y, maxW, size, color) {
  ctx.font = '700 ' + size + 'px Georgia, serif';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(ctx, line.trim(), cx, yy, size, color, 'center');
      line = ''; yy += size + 6;
    }
    line += word + ' ';
  }
  if (line.trim()) text(ctx, line.trim(), cx, yy, size, color, 'center');
}
