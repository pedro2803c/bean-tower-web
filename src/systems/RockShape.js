// Geometria do "Draw Your Rock": validação do contorno e medidas físicas.
// Trabalha com pontos 2D {x, y} no plano do cenário (z = 0).
import * as THREE from 'three';
import { ROCK_DRAW } from '../config/gameplay.js';

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2; // positivo = anti-horário
}

export function centroid(pts) {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  a /= 2;
  if (Math.abs(a) < 1e-9) return { x: pts[0].x, y: pts[0].y };
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function perimeter(pts, closed = false) {
  let s = 0;
  const n = pts.length;
  for (let i = 0; i < n - (closed ? 0 : 1); i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    s += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return s;
}

function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker num polígono fechado (remove apenas pontos colineares/tremidos). */
export function simplifyClosed(pts, eps) {
  if (pts.length < 4) return pts.slice();
  // começa pelo par de pontos mais distantes para não depender de onde o traço começou
  let i0 = 0, i1 = 0, best = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > best) { best = d; i1 = i; }
  }
  const rdp = (list) => {
    if (list.length < 3) return list;
    let idx = 0, dmax = 0;
    const a = list[0], b = list[list.length - 1];
    for (let i = 1; i < list.length - 1; i++) {
      const d = segDist(list[i], a, b);
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (dmax <= eps) return [a, b];
    const l = rdp(list.slice(0, idx + 1));
    const r = rdp(list.slice(idx));
    return l.slice(0, -1).concat(r);
  };
  const A = pts.slice(i0, i1 + 1);
  const B = pts.slice(i1).concat([pts[0]]);
  const out = rdp(A).slice(0, -1).concat(rdp(B).slice(0, -1));
  return out;
}

function properIntersect(a, b, c, d) {
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function selfIntersects(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // arestas vizinhas pelo fechamento
      if (properIntersect(a, b, pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Medidas físicas da pedra gerada a partir de um contorno (já em escala de pedra). */
export function measure(pts, cfg = ROCK_DRAW) {
  const area = Math.abs(polygonArea(pts));
  const thickness = Math.max(cfg.minThickness, Math.min(cfg.maxThickness, cfg.thicknessFactor * Math.sqrt(area)));
  const volume = area * thickness;
  let pieces = 1;
  try { pieces = convexPieces(pts, triangulate(pts)).length; } catch { pieces = pts.length; }
  return { area, thickness, volume, mass: volume * cfg.density, vertices: pts.length, pieces };
}

/**
 * Valida um traço do jogador (pontos no plano do cenário, tamanho desenhado).
 * NÃO altera o formato para caber nos limites: só reporta o que excedeu.
 * Retorna { ok, reason, code, outline (escala de pedra, centrado), stats, over:{...} }
 */
export function validateStroke(raw, limits, cfg = ROCK_DRAW) {
  const res = { ok: false, reason: '', code: '', outline: null, stats: null, over: {} };
  if (!raw || raw.length < 6) { res.code = 'short'; res.reason = 'Desenhe o contorno da pedra'; return res; }
  const per = perimeter(raw);
  const gap = Math.hypot(raw[0].x - raw.at(-1).x, raw[0].y - raw.at(-1).y);
  if (gap > per * cfg.closeGapRatio) { res.code = 'open'; res.reason = 'Feche o contorno (volte ao início)'; return res; }

  // escala de pedra, centrada no centróide
  const c = centroid(raw);
  let pts = raw.map((p) => ({ x: (p.x - c.x) * cfg.drawScale, y: (p.y - c.y) * cfg.drawScale }));
  const size = Math.sqrt(Math.max(1e-6, Math.abs(polygonArea(pts))));
  pts = simplifyClosed(pts, cfg.simplifyTolerance * Math.max(size, 0.3));
  // remove pontos duplicados
  pts = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-4; });
  if (pts.length < 3) { res.code = 'short'; res.reason = 'Desenho muito pequeno'; return res; }
  if (polygonArea(pts) < 0) pts.reverse(); // anti-horário
  const c2 = centroid(pts);
  pts = pts.map((p) => ({ x: p.x - c2.x, y: p.y - c2.y }));

  const stats = measure(pts, cfg);
  res.outline = pts;
  res.stats = stats;
  if (selfIntersects(pts)) { res.code = 'cross'; res.reason = 'O contorno não pode se cruzar'; return res; }
  if (stats.vertices > cfg.maxVertices) { res.code = 'detail'; res.reason = 'Contorno detalhado demais'; return res; }
  if (stats.area < cfg.minArea) { res.code = 'small'; res.reason = 'Desenho muito pequeno'; return res; }
  res.over = {
    area: stats.area > limits.maxArea,
    volume: stats.volume > limits.maxVolume,
    mass: stats.mass > limits.maxMass,
    pieces: stats.pieces > limits.maxPieces,
  };
  const labels = { area: 'área', volume: 'volume', mass: 'massa', pieces: 'complexidade' };
  const bad = Object.keys(res.over).filter((k) => res.over[k]);
  if (bad.length) {
    res.code = 'limit';
    res.reason = `Acima da capacidade: ${bad.map((k) => labels[k]).join(', ')}`;
    return res;
  }
  res.ok = true;
  return res;
}

/** Triângulos do contorno (índices), usados para os colisores convexos. */
export function triangulate(pts) {
  const contour = pts.map((p) => new THREE.Vector2(p.x, p.y));
  return THREE.ShapeUtils.triangulateShape(contour, []);
}

/**
 * Junta triângulos vizinhos em peças convexas (Hertel–Mehlhorn simplificado):
 * menos colisores, mesma forma exata.
 */
export function convexPieces(pts, tris) {
  let polys = tris.map((t) => t.slice());
  const isConvex = (poly) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = pts[poly[i]], b = pts[poly[(i + 1) % poly.length]], c = pts[poly[(i + 2) % poly.length]];
      const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cr) < 1e-9) continue;
      const s = Math.sign(cr);
      if (!sign) sign = s; else if (s !== sign) return false;
    }
    return true;
  };
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < polys.length; i++) {
      for (let j = i + 1; j < polys.length; j++) {
        const A = polys[i], B = polys[j];
        // aresta compartilhada (u,v) em A e (v,u) em B
        for (let a = 0; a < A.length; a++) {
          const u = A[a], v = A[(a + 1) % A.length];
          const b = B.findIndex((x, k) => x === v && B[(k + 1) % B.length] === u);
          if (b < 0) continue;
          const rotA = A.slice(a + 1).concat(A.slice(0, a + 1));           // começa em v, termina em u
          const rotB = B.slice(b + 1).concat(B.slice(0, b + 1));           // começa em u, termina em v
          const cand = rotA.concat(rotB.slice(1, -1));
          if (isConvex(cand)) {
            polys[i] = cand;
            polys.splice(j, 1);
            merged = true;
            break outer;
          }
        }
      }
    }
  }
  return polys;
}
