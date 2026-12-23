// Draftline 3D 보조 기능 — 3D → 2D 도면(투상도·숨은선), 3MF 내보내기
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fmt = v => { const r = Math.round(v * 100) / 100; return String(Object.is(r, -0) ? 0 : r); };
const escX = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// ---------------------------------------------------------------- 실루엣 (곡면의 윤곽선)
const adjCache = new WeakMap();
function adjacency(g) {
  let c = adjCache.get(g); if (c) return c;
  const a = g.attributes.position.array, map = new Map(), normals = [];
  const R = v => Math.round(v * 1e4), key = (i) => `${R(a[i])},${R(a[i + 1])},${R(a[i + 2])}`;
  const p = V3(), q = V3(), r = V3(), n = V3(), t = V3();
  for (let i = 0, f = 0; i < a.length; i += 9, f++) {
    p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
    n.subVectors(q, p).cross(t.subVectors(r, p)); const L = n.length(); normals.push(L > 1e-12 ? n.clone().multiplyScalar(1 / L) : null);
    if (L < 1e-12) continue;
    const k = [key(i), key(i + 3), key(i + 6)], P3 = [i, i + 3, i + 6];
    for (let e = 0; e < 3; e++) {
      const k0 = k[e], k1 = k[(e + 1) % 3]; if (k0 === k1) continue;
      const ek = k0 < k1 ? k0 + '|' + k1 : k1 + '|' + k0;
      let o = map.get(ek); if (!o) map.set(ek, o = { i0: P3[e], i1: P3[(e + 1) % 3], f: [] });
      o.f.push(f);
    }
  }
  c = { edges: [...map.values()].filter(o => o.f.length === 2), normals, a };
  adjCache.set(g, c); return c;
}
function silhouettes(g, d) {
  const { edges, normals, a } = adjacency(g), out = [];
  for (const e of edges) {
    const n1 = normals[e.f[0]], n2 = normals[e.f[1]]; if (!n1 || !n2) continue;
    const s1 = n1.dot(d), s2 = n2.dot(d);
    // 곡면의 윤곽: 이웃 면이 비슷한 방향(뒤집힌 조각 삼각형과의 접힘은 제외)
    if (s1 * s2 < 0 && Math.abs(s1 - s2) > 1e-3 && n1.dot(n2) > 0.2) out.push([V3(a[e.i0], a[e.i0 + 1], a[e.i0 + 2]), V3(a[e.i1], a[e.i1 + 1], a[e.i1 + 2])]);
  }
  return out;
}

// ---------------------------------------------------------------- 투상
export const DRAW_VIEWS = {
  front: { d: V3(0, -1, 0), u: V3(1, 0, 0), v: V3(0, 0, 1), label: '정면도' },
  top: { d: V3(0, 0, 1), u: V3(1, 0, 0), v: V3(0, 1, 0), label: '평면도' },
  right: { d: V3(1, 0, 0), u: V3(0, 1, 0), v: V3(0, 0, 1), label: '우측면도' },
  iso: { d: V3(1, -1, 1).normalize(), u: V3(1, 1, 0).normalize(), v: V3(-1, 1, 2).normalize(), label: '등각도' },
};

function mergedBVH(geoms) {
  let n = 0; for (const g of geoms) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3); let o = 0;
  for (const g of geoms) { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new MeshBVH(m);
}

// 한 방향에서 본 보이는 선/숨은 선 (2D 좌표 [x0,y0,x1,y1])
// clip(숫자 k)가 있으면 단면도: p·d > k 쪽(보는 사람 앞)은 잘라 낸 것으로 봄 — 그쪽 선은 버리고, 가림도 자르는 평면 뒤만 셈
function projectView(items, view, bvh, scale, hidden, clip) {
  const { d, u, v } = view, vis = [], hid = [];
  const eps = scale * 1e-4, minHit = scale * 4e-3, ray = new THREE.Ray(), piece = scale / 80, cut = clip != null;
  const P2 = p => [p.dot(u), p.dot(v)];
  const segs = [];
  for (const it of items) { for (const s of it.edges) segs.push(s); for (const s of silhouettes(it.geom, d)) segs.push(s); }
  const raw = [];
  for (let [A, B] of segs) {
    if (cut) {
      const sa = A.dot(d) - clip, sb = B.dot(d) - clip, te = scale * 1e-6;
      if (sa > te && sb > te) continue;
      if (sa > te || sb > te) { const t = sa / (sa - sb), X = A.clone().lerp(B, t); if (sa > te) A = X; else B = X; }
    }
    const L = A.distanceTo(B); if (L < 1e-6) continue;
    const pa = P2(A), pb = P2(B); if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) < 1e-6) continue; // 보는 방향과 나란한 선은 점
    const n = Math.max(1, Math.min(48, Math.ceil(L / piece)));
    let run = null;
    const push = (st, t0, t1) => { const P = A.clone().lerp(B, t0), Q = A.clone().lerp(B, t1); raw.push({ h: st, a: P2(P), b: P2(Q) }); };
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      // 조각 안 세 점의 다수결 (곡면 스침 때문에 생기는 점 같은 잡선 방지)
      let votes = 0;
      for (const f of [0.2, 0.5, 0.8]) { const M = A.clone().lerp(B, t0 + (t1 - t0) * f); ray.origin.copy(M).addScaledVector(d, eps); ray.direction.copy(d); const hit = bvh.raycastFirst(ray, THREE.DoubleSide); if (hit && hit.distance > minHit && (!cut || M.dot(d) + eps + hit.distance < clip - eps)) votes++; }
      const st = votes >= 2;
      if (run && run.st === st) run.t1 = t1; else { if (run) push(run.st, run.t0, run.t1); run = { st, t0, t1 }; }
    }
    if (run) push(run.st, run.t0, run.t1);
  }
  for (const r of raw) if (!r.h) vis.push([...r.a, ...r.b]);
  if (hidden) {
    // 보이는 선과 겹치는 숨은 선은 그리지 않음
    const cell = scale / 40, grid = new Map(), tol = scale * 1.5e-3;
    const ck = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    vis.forEach((s, i) => { const n = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / cell) + 1; for (let k = 0; k <= n; k++) { const x = s[0] + (s[2] - s[0]) * k / n, y = s[1] + (s[3] - s[1]) * k / n; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const key = `${Math.floor(x / cell) + dx},${Math.floor(y / cell) + dy}`; let l = grid.get(key); if (!l) grid.set(key, l = new Set()); l.add(i); } } });
    const onVis = (x, y) => { const l = grid.get(ck(x, y)); if (!l) return false; for (const i of l) { const s = vis[i], dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - s[0]) * dx + (y - s[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); if (Math.hypot(s[0] + dx * t - x, s[1] + dy * t - y) < tol) return true; } return false; };
    for (const r of raw) {
      if (!r.h) continue;
      const n = Math.max(1, Math.ceil(Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) / (scale / 120)));
      let st = null;
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2, x = r.a[0] + (r.b[0] - r.a[0]) * tm, y = r.a[1] + (r.b[1] - r.a[1]) * tm;
        if (onVis(x, y)) { if (st !== null) { hid.push(lerp2(r, st, t0)); st = null; } } else if (st === null) st = t0;
      }
      if (st !== null) hid.push(lerp2(r, st, 1));
    }
  }
  return { vis, hid: dedupe(hid, scale) };
}
// 단면: 평면 p·d = k 와 삼각형의 교선 (바디마다 [x0,y0,x1,y1] 목록, 보기 u·v 좌표)
export function sectionCut(items, view, k) {
  const { d, u, v } = view, out = [];
  for (const it of items) {
    const a = it.geom.attributes.position.array, segs = [], P = [V3(), V3(), V3()], S = [0, 0, 0];
    for (let i = 0; i < a.length; i += 9) {
      let pos = 0;
      for (let j = 0; j < 3; j++) { P[j].set(a[i + 3 * j], a[i + 3 * j + 1], a[i + 3 * j + 2]); S[j] = P[j].dot(d) - k; if (S[j] >= 0) pos++; } // 평면 위 꼭짓점은 앞쪽으로 침 (중복 없음)
      if (pos === 0 || pos === 3) continue;
      const pts = [];
      for (let j = 0; j < 3; j++) { const j2 = (j + 1) % 3, s0 = S[j], s1 = S[j2]; if ((s0 >= 0) !== (s1 >= 0)) { const t = s0 / (s0 - s1), X = P[j].clone().lerp(P[j2], t); pts.push([X.dot(u), X.dot(v)]); } }
      if (pts.length === 2 && Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) > 1e-9) segs.push([...pts[0], ...pts[1]]);
    }
    out.push(segs);
  }
  return out;
}
// 닫힌 교선 묶음 안을 짝수-홀수 규칙으로 빗금 (ang°, 간격 gap) — 교점 수가 홀수인 줄은 건너뜀(열린 메시)
export function hatchFill(segs, ang, gap, max = 4000) {
  if (!segs.length || !(gap > 0)) return [];
  const c = Math.cos(ang * Math.PI / 180), sn = Math.sin(ang * Math.PI / 180);
  const R = (x, y) => [x * c + y * sn, -x * sn + y * c], B = (x, y) => [x * c - y * sn, x * sn + y * c];
  const rs = segs.map(q => [...R(q[0], q[1]), ...R(q[2], q[3])]);
  let y0 = Infinity, y1 = -Infinity; for (const q of rs) { y0 = Math.min(y0, q[1], q[3]); y1 = Math.max(y1, q[1], q[3]); }
  const n = Math.floor((y1 - y0) / gap); if (n > max) return hatchFill(segs, ang, (y1 - y0) / max, max);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const y = y0 + (i + 0.5) * gap; if (y >= y1) break;
    const xs = [];
    for (const q of rs) { const ya = q[1], yb = q[3]; if ((ya <= y) !== (yb <= y)) xs.push(q[0] + (q[2] - q[0]) * (y - ya) / (yb - ya)); }
    if (xs.length % 2) continue;
    xs.sort((p, q) => p - q);
    for (let j = 0; j < xs.length; j += 2) if (xs[j + 1] - xs[j] > 1e-9) out.push([...B(xs[j], y), ...B(xs[j + 1], y)]);
  }
  return out;
}
// 단면 A-A (정면 방향, 평면 Y = y): 자른 면 뒤의 보이는 선 + 자른 면 윤곽(바디마다)
function sectionView(items, bvh, scale, y) {
  const V = DRAW_VIEWS.front, k = -y, pv = projectView(items, V, bvh, scale, false, k), cuts = sectionCut(items, V, k);
  const cut = cuts.flat();
  return { vis: pv.vis, hid: [], cut, cuts, y };
}
// 도면의 투상 선을 모형 좌표(1:1)로 — 스케치로 가져오기·스크립트용
export function drawingViews(items, o = {}) {
  const box = new THREE.Box3(); for (const it of items) { it.geom.computeBoundingBox(); box.union(it.geom.boundingBox); }
  const scale = Math.max(1, box.getSize(V3()).length()), bvh = mergedBVH(items.map(it => it.geom)), views = {};
  for (const k of o.views || ['front', 'top', 'right']) {
    if (k === 'section') { const y = o.sy == null ? (box.min.y + box.max.y) / 2 : +o.sy; views.section = sectionView(items, bvh, scale, y); }
    else views[k] = projectView(items, DRAW_VIEWS[k], bvh, scale, !!o.hidden);
  }
  for (const k in views) views[k].bb = bounds(views[k].vis.concat(views[k].hid, views[k].cut || []));
  return { views, box, scale };
}
// 선분 목록을 끝점끼리 이어 꺾은선으로 (한 직선 위 꼭짓점은 뺌) → [{pts:[[x,y]...], closed}]
// 한 직선 위에 겹치거나 이어진 선분을 하나로 (끝점은 원래 좌표 그대로)
export function mergeCollinear(list, tol, gap = tol) {
  const groups = new Map();
  for (const s of list) {
    let [x0, y0, x1, y1] = s, dx = x1 - x0, dy = y1 - y0; const L = Math.hypot(dx, dy); if (L < tol) continue;
    let th = Math.atan2(dy, dx); const W = 5e-5; // 각도를 [−W, π−W)로 — 거의 수평인 선이 0과 π로 갈리지 않게
    if (th >= Math.PI - W) { th -= Math.PI; [x0, y0, x1, y1] = [x1, y1, x0, y0]; } else if (th < -W) { th += Math.PI; [x0, y0, x1, y1] = [x1, y1, x0, y0]; }
    const c = Math.cos(th), sn = Math.sin(th), off = -x0 * sn + y0 * c, k = Math.round(th / 1e-4) + ',' + Math.round(off / (tol * 20));
    let g = groups.get(k); if (!g) groups.set(k, g = []);
    g.push({ t0: x0 * c + y0 * sn, t1: x1 * c + y1 * sn, a: [x0, y0], b: [x1, y1] });
  }
  const out = [];
  for (const g of groups.values()) {
    g.sort((p, q) => p.t0 - q.t0);
    let cur = null;
    for (const s of g) {
      if (cur && s.t0 <= cur.t1 + gap) { if (s.t1 > cur.t1) { cur.t1 = s.t1; cur.b = s.b; } }
      else { if (cur) out.push([...cur.a, ...cur.b]); cur = { ...s }; }
    }
    if (cur) out.push([...cur.a, ...cur.b]);
  }
  return out;
}
export function chainSegs(list, tol, gap = tol) {
  list = mergeCollinear(list, tol, gap);
  if (gap > tol) { // 가까운 끝점끼리 한 점으로 (열린 메시 단면의 작은 틈)
    const cell = gap, grid = new Map(), reps = [];
    const snap = (x, y) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const r of grid.get((cx + i) + ',' + (cy + j)) || []) if (Math.hypot(r[0] - x, r[1] - y) <= gap) return r;
      const r = [x, y], k = cx + ',' + cy; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(r); reps.push(r); return r;
    };
    list = list.map(s => { const a = snap(s[0], s[1]), b = snap(s[2], s[3]); return [a[0], a[1], b[0], b[1]]; }).filter(s => s[0] !== s[2] || s[1] !== s[3]);
  }
  const q = v => Math.round(v / tol), key = (x, y) => q(x) + ',' + q(y), adj = new Map(), used = new Uint8Array(list.length);
  const add = (k, i) => { let l = adj.get(k); if (!l) adj.set(k, l = []); l.push(i); };
  list.forEach((s, i) => { const a = key(s[0], s[1]), b = key(s[2], s[3]); if (a === b) { used[i] = 1; return; } add(a, i); add(b, i); });
  const other = (i, k) => { const s = list[i]; return key(s[0], s[1]) === k ? [key(s[2], s[3]), [s[2], s[3]]] : [key(s[0], s[1]), [s[0], s[1]]]; };
  const out = [];
  const walk = (k, pts) => { for (;;) { const all = adj.get(k) || []; if (all.length !== 2) break; const i = all.find(j => !used[j]); if (i === undefined) break; used[i] = 1; const [k2, p] = other(i, k); pts.push(p); k = k2; } return k; };
  // 막다른 끝(차수 1)·갈림길부터 먼저, 그다음 남은 고리
  const starts = [...adj.keys()].sort((a, b) => (adj.get(a).length === 2) - (adj.get(b).length === 2));
  for (const k0 of starts) {
    for (;;) {
      const i = (adj.get(k0) || []).find(j => !used[j]); if (i === undefined) break;
      const s = list[i], st = key(s[0], s[1]) === k0 ? [s[0], s[1]] : [s[2], s[3]];
      used[i] = 1; const [k1, p1] = other(i, k0), pts = [st, p1];
      const kEnd = walk(k1, pts);
      out.push({ pts, closed: kEnd === k0 && pts.length > 3 });
    }
  }
  for (const c of out) {
    if (c.closed) c.pts.pop();
    const P = c.pts, keep = [];
    for (let i = 0; i < P.length; i++) {
      if (!c.closed && (i === 0 || i === P.length - 1)) { keep.push(P[i]); continue; }
      const a = keep.length ? keep[keep.length - 1] : P[(i - 1 + P.length) % P.length], b = P[i], n = P[(i + 1) % P.length];
      const cr = (b[0] - a[0]) * (n[1] - a[1]) - (b[1] - a[1]) * (n[0] - a[0]), L = Math.hypot(n[0] - a[0], n[1] - a[1]);
      if (L > 0 && Math.abs(cr) / L < tol * 0.5 && ((b[0] - a[0]) * (n[0] - b[0]) + (b[1] - a[1]) * (n[1] - b[1])) > 0) continue;
      keep.push(b);
    }
    c.pts = keep; if (c.closed && keep.length < 3) c.closed = false;
  }
  return out.filter(c => c.pts.length >= 2);
}
const lerp2 = (r, t0, t1) => [r.a[0] + (r.b[0] - r.a[0]) * t0, r.a[1] + (r.b[1] - r.a[1]) * t0, r.a[0] + (r.b[0] - r.a[0]) * t1, r.a[1] + (r.b[1] - r.a[1]) * t1];
function dedupe(list, scale) {
  const q = v => Math.round(v / (scale * 1e-3)), seen = new Set(), out = [];
  for (const s of list) { const a = `${q(s[0])},${q(s[1])}`, b = `${q(s[2])},${q(s[3])}`, k = a < b ? a + b : b + a; if (a === b || seen.has(k)) continue; seen.add(k); out.push(s); }
  return out;
}
function bounds(lines) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of lines) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); }
  return isFinite(x0) ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 1, y1: 1 };
}

// 점이 솔리드 안에 있는지: 세 방향으로 광선을 쏴 교차 수의 홀짝으로 판정 (다수결)
const INS_DIRS = [V3(1, 0.31, 0.17).normalize(), V3(-0.23, 1, 0.37).normalize(), V3(0.29, -0.21, 1).normalize()];
function insideSolid(bvh, p) {
  let votes = 0; const ray = new THREE.Ray();
  for (const d of INS_DIRS) {
    ray.origin.copy(p); ray.direction.copy(d);
    const hits = bvh.raycast(ray, THREE.DoubleSide).map(h => h.distance).filter(t => t > 1e-6).sort((a, b) => a - b);
    let n = 0, last = -1; for (const t of hits) { if (t - last > 1e-4) n++; last = t; }
    if (n % 2) votes++;
  }
  return votes >= 2;
}
// 같은 축 위의 닫힌 원들 → 구멍 설명 [{p(축 위 기준점), n, r(중심 표시용), lines:[...]}]
function analyzeHoles(circles, bvh, scale) {
  const groups = [];
  for (const c of circles) {
    const n = c.n.clone(); if (n.z < -1e-9 || (Math.abs(n.z) <= 1e-9 && (n.y < -1e-9 || (Math.abs(n.y) <= 1e-9 && n.x < 0)))) n.negate();
    const t = c.c.dot(n), foot = c.c.clone().addScaledVector(n, -t);
    let g = groups.find(g => g.n.dot(n) > 0.999 && g.foot.distanceTo(foot) < Math.max(0.02, c.r * 0.01));
    if (!g) groups.push(g = { n, foot, list: [] });
    if (!g.list.some(e => Math.abs(e.t - t) < 1e-3 && Math.abs(e.r - c.r) < Math.max(0.01, c.r * 0.005))) g.list.push({ t, r: c.r });
  }
  const out = [], f = v => fmt(Math.round(v * 100) / 100);
  for (const g of groups) {
    const u = Math.abs(g.n.x) < 0.9 ? V3(1, 0, 0) : V3(0, 1, 0); u.addScaledVector(g.n, -u.dot(g.n)).normalize();
    const at = (t, rho = 0) => g.foot.clone().addScaledVector(g.n, t).addScaledVector(u, rho);
    const ts = [...new Set(g.list.map(e => Math.round(e.t * 1e3) / 1e3))].sort((a, b) => a - b);
    const radii = [...new Set(g.list.map(e => Math.round(e.r * 1e3) / 1e3))].sort((a, b) => b - a);
    const eps = Math.max(0.02, scale * 2e-4);
    // 구간마다 비어 있는 구멍의 반지름 (0 = 막힘)
    const iv = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      const tm = (ts[i] + ts[i + 1]) / 2; let bore = 0;
      if (!insideSolid(bvh, at(tm))) for (const r of radii) if (!insideSolid(bvh, at(tm, r * 0.9))) { bore = r; break; }
      iv.push({ t0: ts[i], t1: ts[i + 1], bore });
    }
    let maxBore = 0;
    for (let i = 0; i < iv.length;) {
      if (!iv[i].bore) { i++; continue; }
      let j = i; while (j + 1 < iv.length && iv[j + 1].bore) j++;
      const run = iv.slice(i, j + 1); i = j + 1;
      const lo = run[0].t0, hi = run[run.length - 1].t1;
      const openLo = !insideSolid(bvh, at(lo - eps)), openHi = !insideSolid(bvh, at(hi + eps));
      if (!openLo && !openHi) continue; // 속에 갇힌 빈 공간
      // 열린 쪽(관통이면 지름이 큰 쪽)에서부터 단을 나눔
      let segs = []; for (const r of run) { const L = r.t1 - r.t0, last = segs[segs.length - 1]; if (last && Math.abs(last.bore - r.bore) < 1e-3) last.L += L; else segs.push({ bore: r.bore, L }); }
      const through = openLo && openHi;
      if ((openHi && !openLo) || (through && segs[segs.length - 1].bore > segs[0].bore)) segs = segs.reverse();
      const total = hi - lo, last = segs[segs.length - 1], lines = [];
      lines.push(`Ø${f(last.bore * 2)} ${through ? '관통' : '깊이 ' + f(total)}`);
      let depth = 0;
      for (let k = 0; k < segs.length - 1; k++) { depth += segs[k].L; lines.push(`${segs[k].bore > last.bore ? '카운터보어' : '단'} Ø${f(segs[k].bore * 2)} 깊이 ${f(depth)}`); }
      const pref = segs[0].bore; maxBore = Math.max(maxBore, ...segs.map(s => s.bore));
      out.push({ p: at(0), n: g.n, r: pref, lines });
    }
    // 구멍보다 큰 원 = 보스 (바깥 지름)
    for (const r of radii) if (r > maxBore + 1e-3) { out.push({ p: at(0), n: g.n, r, lines: [`Ø${f(r * 2)}`], boss: true }); }
  }
  return out;
}
// 점들에 맞는 원 (평면: 세 점 법선, 원: 최소제곱 Kasa 맞춤)
function fitCircle(P) {
  const a = P[0], m = P[Math.floor(P.length / 3)], c3 = P[Math.floor(2 * P.length / 3)] === m ? P[P.length - 1] : P[Math.floor(2 * P.length / 3)];
  const n = V3().crossVectors(V3().subVectors(m, a), V3().subVectors(c3, a)); if (n.lengthSq() < 1e-14) return null; n.normalize();
  const u = Math.abs(n.x) < 0.9 ? V3(1, 0, 0) : V3(0, 1, 0); u.addScaledVector(n, -u.dot(n)).normalize(); const v = V3().crossVectors(n, u);
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sz = 0, szx = 0, szy = 0; const N = P.length;
  for (const q of P) { const d = V3().subVectors(q, a), x = d.dot(u), y = d.dot(v), z = x * x + y * y; sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sz += z; szx += z * x; szy += z * y; }
  // [sxx sxy sx; sxy syy sy; sx sy N] [A B C]^T = [szx szy sz]
  const M = [[sxx, sxy, sx, szx], [sxy, syy, sy, szy], [sx, sy, N, sz]];
  for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let k = 0; k < 3; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j < 4; j++) M[k][j] -= f * M[i][j]; } }
  const A = M[0][3] / M[0][0], B = M[1][3] / M[1][1], C = M[2][3] / M[2][2], cx = A / 2, cy = B / 2, r = Math.sqrt(Math.max(0, C + cx * cx + cy * cy));
  return { c: a.clone().addScaledVector(u, cx).addScaledVector(v, cy), n, r };
}
// 날카로운 모서리 선분들을 이어 원·원호 찾기 → [{c, n, r, closed, mid}]
function findCircles(items) {
  const out = [], frags = [], allSegs = [];
  for (const it of items) {
    const K = p => `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`, nodes = new Map();
    // 같은 모서리가 양쪽 삼각형에서 두 번 나오므로 한 번만 남김
    // 또 T자 이음매 때문에 긴 선분 위에 다른 선분의 끝점이 놓이면, 그 점에서 잘라 같은 조각으로 만듦
    const ends = []; for (const sg of it.edges) ends.push(sg[0], sg[1]);
    let lo = V3(Infinity, Infinity, Infinity), hi = V3(-Infinity, -Infinity, -Infinity); for (const q of ends) { lo.min(q); hi.max(q); }
    const cs = Math.max(0.5, hi.clone().sub(lo).length() / 60), CK = (x, y, z) => `${x},${y},${z}`, grid = new Map();
    const ci = q => [Math.floor((q.x - lo.x) / cs), Math.floor((q.y - lo.y) / cs), Math.floor((q.z - lo.z) / cs)];
    ends.forEach(q => { const k = CK(...ci(q)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(q); });
    const pieces = [];
    for (const [A, B] of it.edges) {
      const d = V3().subVectors(B, A), L2 = d.lengthSq(); if (L2 < 1e-12) continue;
      const a = ci(A), b = ci(B), ts = [0, 1];
      if ((Math.abs(a[0] - b[0]) + 1) * (Math.abs(a[1] - b[1]) + 1) * (Math.abs(a[2] - b[2]) + 1) <= 64)
        for (let x = Math.min(a[0], b[0]); x <= Math.max(a[0], b[0]); x++) for (let y = Math.min(a[1], b[1]); y <= Math.max(a[1], b[1]); y++) for (let z = Math.min(a[2], b[2]); z <= Math.max(a[2], b[2]); z++)
          for (const q of grid.get(CK(x, y, z)) || []) { const t = V3().subVectors(q, A).dot(d) / L2; if (t > 1e-4 && t < 1 - 1e-4 && A.clone().addScaledVector(d, t).distanceToSquared(q) < 1e-8) ts.push(t); }
      ts.sort((u, v) => u - v);
      for (let k = 1; k < ts.length; k++) if (ts[k] - ts[k - 1] > 1e-5) pieces.push([A.clone().addScaledVector(d, ts[k - 1]), A.clone().addScaledVector(d, ts[k])]);
    }
    const dd = new Set(), segs = [];
    for (const sg of pieces) { const a = K(sg[0]), b = K(sg[1]); if (a === b) continue; const k = a < b ? a + '|' + b : b + '|' + a; if (dd.has(k)) continue; dd.add(k); segs.push(sg); }
    allSegs.push(...segs);
    segs.forEach((sg, i) => { for (const e of [0, 1]) { const k = K(sg[e]); if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push([i, e]); } });
    const used = new Set();
    // 선분 i의 e 끝에서 이어 나감 → {pts, ids, loop}
    const walk = (i, e, excl) => {
      const pts = [], ids = []; let cur = i, end = e, loop = false;
      for (let g = 0; g < 4000; g++) {
        const p = segs[cur][end]; pts.push(p); const l = nodes.get(K(p));
        if (!l || l.length !== 2) break;
        const nx = l.find(([j]) => j !== cur); if (!nx) break;
        if (nx[0] === i) { loop = true; break; }
        if (used.has(nx[0]) || excl.has(nx[0]) || ids.includes(nx[0])) break;
        ids.push(nx[0]); cur = nx[0]; end = 1 - nx[1];
      }
      return { pts, ids, loop };
    };
    segs.forEach((sg, i) => {
      if (used.has(i)) return;
      const f = walk(i, 1, new Set());
      let ids, pts, closedLoop = f.loop;
      if (f.loop) { ids = [i, ...f.ids]; pts = [segs[i][0], ...f.pts]; }
      else { const bw = walk(i, 0, new Set(f.ids)); ids = [...bw.ids.reverse(), i, ...f.ids]; pts = [...bw.pts.reverse(), ...f.pts]; }
      ids.forEach(j => used.add(j));
      if (pts.length < 4) return;
      const closed = closedLoop;
      const P = closed && pts[0].distanceTo(pts[pts.length - 1]) < 1e-3 ? pts.slice(0, -1) : pts;
      const fit = fitCircle(P); if (!fit) return;
      const { c: ctr, n, r } = fit;
      if (!(r > 1e-3) || P.some(q => Math.abs(q.distanceTo(ctr) - r) > Math.max(0.01, r * 0.01) || Math.abs(V3().subVectors(q, ctr).dot(n)) > Math.max(0.01, r * 0.01))) return;
      frags.push({ c: ctr, n, r, pts });
    });
  }
  // 불리언 결과에서는 한 원이 여러 조각으로 끊기므로, 중심·반지름·축이 같은 조각을 모아 덮는 각도로 판정
  const groups = [];
  for (const f of frags) {
    if (f.n.z < -1e-9 || (Math.abs(f.n.z) <= 1e-9 && (f.n.y < -1e-9 || (Math.abs(f.n.y) <= 1e-9 && f.n.x < 0)))) f.n.negate();
    const tol = Math.max(0.02, f.r * 0.01);
    const g = groups.find(g => g.c.distanceTo(f.c) < tol && Math.abs(g.r - f.r) < tol && g.n.dot(f.n) > 0.999);
    if (g) g.list.push(f); else groups.push({ c: f.c, r: f.r, n: f.n, list: [f] });
  }
  // 선분을 가장 많이 설명하는 원부터 확정하고, 이미 쓴 선분은 다른 원(조각을 잘못 맞춘 가짜 원)에 다시 쓰지 않음
  const segIdx = new Map(allSegs.map((sg, i) => [sg, i]));
  for (const g of groups) {
    const tol = Math.max(0.01, g.r * 0.012);
    const on = q => { const d = V3().subVectors(q, g.c); return Math.abs(d.dot(g.n)) < tol && Math.abs(Math.sqrt(Math.max(0, d.lengthSq() - d.dot(g.n) ** 2)) - g.r) < Math.max(0.01, g.r * 0.012); };
    // 원 위 선분을 모아 그 점들로 다시 맞추기를 반복 (짧은 조각 하나로 맞춘 원의 오차를 줄임)
    for (let it = 0; it < 4; it++) {
      g.segs = allSegs.filter(sg => on(sg[0]) && on(sg[1]));
      const P = []; for (const [A, B] of g.segs) P.push(A, B);
      if (P.length < 6) break;
      const f = fitCircle(P); if (!f || !(f.r > 1e-3)) break;
      if (f.n.dot(g.n) < 0) f.n.negate();
      if (f.n.dot(g.n) < 0.999 || f.c.distanceTo(g.c) > g.r * 0.5) break;
      const moved = f.c.distanceTo(g.c) + Math.abs(f.r - g.r); g.c = f.c; g.r = f.r; g.n = f.n;
      if (moved < 1e-5) break;
    }
    g.segs = allSegs.filter(sg => on(sg[0]) && on(sg[1]));
    g.u = V3(Math.abs(g.n.x) < 0.9 ? 1 : 0, Math.abs(g.n.x) < 0.9 ? 0 : 1, 0); g.u.addScaledVector(g.n, -g.u.dot(g.n)).normalize(); g.v = V3().crossVectors(g.n, g.u);
  }
  // 반복 맞춤 뒤 같아진 원은 하나로
  for (let i = groups.length - 1; i >= 0; i--) for (let j = 0; j < i; j++) { const a = groups[j], b = groups[i]; if (a.c.distanceTo(b.c) < Math.max(0.02, a.r * 0.01) && Math.abs(a.r - b.r) < Math.max(0.02, a.r * 0.01) && Math.abs(a.n.dot(b.n)) > 0.999) { groups.splice(i, 1); break; } }
  groups.sort((x, y) => y.segs.length - x.segs.length);
  const usedSeg = new Set();
  for (const g of groups) {
    const ang = q => { const d = V3().subVectors(q, g.c); return Math.atan2(d.dot(g.v), d.dot(g.u)); };
    const bins = new Uint8Array(360), mine = g.segs.filter(sg => !usedSeg.has(segIdx.get(sg)));
    if (mine.length < 3) continue;
    for (const [A, B] of mine) {
      let a0 = ang(A), a1 = ang(B), d = a1 - a0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      const st = Math.min(a0, a0 + d), n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 180)));
      for (let j = 0; j <= n; j++) { const t = st + Math.abs(d) * j / n; bins[((Math.floor(t * 180 / Math.PI) % 360) + 360) % 360] = 1; }
    }
    const cov = bins.reduce((s, x) => s + x, 0);
    if (cov < 25) continue;
    mine.forEach(sg => usedSeg.add(segIdx.get(sg)));
    if (cov >= 280) { out.push({ c: g.c, n: g.n, r: g.r, closed: true, mid: null }); continue; }
    // 원호: 가장 큰 빈 구간을 뺀 나머지가 원호의 범위 → 그 가운데 점
    let gap = 0, gs = 0, run = 0, rs = 0;
    for (let j = 0; j < 720; j++) { if (!bins[j % 360]) { if (!run) rs = j; run++; if (run > gap && run < 360) { gap = run; gs = rs; } } else run = 0; }
    const span = 360 - gap; if (span < 30 || cov < span * 0.5) continue;
    const am = (gs + gap + span / 2) * Math.PI / 180;
    out.push({ c: g.c, n: g.n, r: g.r, closed: false, mid: g.c.clone().addScaledVector(g.u, g.r * Math.cos(am)).addScaledVector(g.v, g.r * Math.sin(am)) });
  }
  return out;
}

const SCALES = [50, 20, 10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500];
const scaleLabel = s => s >= 1 ? `${fmt(s)}:1` : `1:${fmt(1 / s)}`;

// ---------------------------------------------------------------- ISO 286 공차 (치수 구간 3~500 mm, IT5~IT11)
// 구간: 초과 ~ 이하 (0~3, 3~6, …, 400~500) — 값은 µm
const ISO_R = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
const ISO_IT = {
  4: [3, 4, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20],
  5: [4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 23, 25, 27],
  6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36, 40],
  7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57, 63],
  8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89, 97],
  9: [25, 30, 36, 43, 52, 62, 74, 87, 100, 115, 130, 140, 155],
  10: [40, 48, 58, 70, 84, 100, 120, 140, 160, 185, 210, 230, 250],
  11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360, 400]
};
// 축 기초 편차: d~h = 위 치수 허용차 es, k~x = 아래 치수 허용차 ei
const ISO_ES = {
  d: [-20, -30, -40, -50, -65, -80, -100, -120, -145, -170, -190, -210, -230],
  e: [-14, -20, -25, -32, -40, -50, -60, -72, -85, -100, -110, -125, -135],
  f: [-6, -10, -13, -16, -20, -25, -30, -36, -43, -50, -56, -62, -68],
  g: [-2, -4, -5, -6, -7, -9, -10, -12, -14, -15, -17, -18, -20],
  h: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
};
const ISO_EI = {
  k: [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5],
  m: [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21, 23],
  n: [4, 8, 10, 12, 15, 17, 20, 23, 27, 31, 34, 37, 40],
  p: [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62, 68]
};
// 억지 끼움 축 r~x의 ei — 치수 구간이 더 잘게 나뉨 (t는 24 mm 초과부터)
const ISO_R2 = [3, 6, 10, 14, 18, 24, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400, 450, 500];
const ISO_EI2 = {
  r: [10, 15, 19, 23, 23, 28, 28, 34, 34, 41, 43, 51, 54, 63, 65, 68, 77, 80, 84, 94, 98, 108, 114, 126, 132],
  s: [14, 19, 23, 28, 28, 35, 35, 43, 43, 53, 59, 71, 79, 92, 100, 108, 122, 130, 140, 158, 170, 190, 208, 232, 252],
  t: [null, null, null, null, null, null, 41, 48, 54, 66, 75, 91, 104, 122, 134, 146, 166, 180, 196, 218, 240, 268, 294, 330, 360],
  u: [18, 23, 28, 33, 33, 41, 48, 60, 70, 87, 102, 124, 144, 170, 190, 210, 236, 258, 284, 315, 350, 390, 435, 490, 540],
  x: [20, 28, 34, 40, 45, 54, 64, 80, 97, 122, 146, 178, 210, 248, 280, 310, 350, 385, 425, 475, 525, 590, 660, 740, 820]
};
export const FIT_LETTERS = { hole: ['D', 'E', 'F', 'G', 'H', 'JS', 'K', 'M', 'N', 'P', 'R', 'S', 'T', 'U', 'X'], shaft: ['d', 'e', 'f', 'g', 'h', 'js', 'k', 'm', 'n', 'p', 'r', 's', 't', 'u', 'x'] };
// 공차역 하나 ("H7", "g6", "js8") → {code, hole, up, lo} (mm) 또는 오류 문구 문자열
export function isoZone(size, code) {
  const m = /^\s*(JS|js|[A-Za-z])\s*(\d{1,2})\s*$/.exec(String(code || ''));
  if (!m) return `끼워맞춤 기호를 알 수 없습니다: ${code} (기호 예: H7, g6, H7/g6)`;
  const L = m[1], it = +m[2], hole = L === L.toUpperCase(), l = L.toLowerCase();
  if (!(hole ? FIT_LETTERS.hole : FIT_LETTERS.shaft).includes(L)) return `끼워맞춤 기호를 알 수 없습니다: ${code} (구멍 기호 ${FIT_LETTERS.hole.join('·')}, 축 기호 ${FIT_LETTERS.shaft.join('·')})`;
  if (!(it >= 5 && it <= 11)) return `공차 등급은 IT5 ~ IT11만 됩니다: ${code}`;
  if (!(size > 0 && size <= 500)) return `끼워맞춤 표는 0 초과 500 mm 이하 치수만 됩니다 (지금 ${fmt(size)})`;
  const r = ISO_R.findIndex(v => size <= v + 1e-9), IT = ISO_IT[it][r], E = ISO_EI2[l] ? ISO_EI2[l][ISO_R2.findIndex(v => size <= v + 1e-9)] : ISO_EI[l] && ISO_EI[l][r];
  if (E === null) return `t 공차는 24 mm를 넘는 치수에만 있습니다 (지금 ${fmt(size)})`;
  let up, lo;
  if (l === 'js') { const h = it >= 7 && IT % 2 ? (IT - 1) / 2 : IT / 2; up = h; lo = -h; }
  else if (!hole) {
    if (ISO_ES[l]) { up = ISO_ES[l][r]; lo = up - IT; }
    else { lo = l === 'k' && it > 7 ? 0 : E; up = lo + IT; }
  } else {
    // 구멍: D~H는 축 기호를 뒤집음, K·M·N(IT8 이하)·P~X(IT7 이하)는 Δ = ITn − ITn−1 보정
    if (ISO_ES[l]) { lo = -ISO_ES[l][r]; up = lo + IT; }
    else {
      const d = r === 0 ? 0 : IT - ISO_IT[it - 1][r], ei = E;
      up = l === 'k' ? (it <= 8 ? -ei + d : 0) : l === 'm' ? (it <= 8 ? -ei + d : -ei) : l === 'n' ? (it <= 8 ? -ei + d : 0) : (it <= 7 ? -ei + d : -ei);
      lo = up - IT;
    }
  }
  return { code: L + it, hole, up: up / 1000, lo: lo / 1000 };
}
const FIT_KIND = { c: '헐거운 끼워맞춤', t: '중간 끼워맞춤', i: '억지 끼워맞춤' };
// "H7", "g6" 또는 "H7/g6" → {size, zones:[…], pair?:{kind, maxC, minC}} 또는 오류 문구
export function isoFit(size, code) {
  const parts = String(code || '').split('/');
  if (parts.length > 2) return `끼워맞춤 기호를 알 수 없습니다: ${code} (기호 예: H7, g6, H7/g6)`;
  const zones = [];
  for (const p of parts) { const z = isoZone(size, p); if (typeof z === 'string') return z; zones.push(z); }
  const out = { size, code: zones.map(z => z.code).join('/'), zones };
  if (zones.length === 2) {
    const [h, s] = zones;
    if (!h.hole || s.hole) return `끼워맞춤 짝은 구멍/축 순서입니다 (대문자/소문자, 예: H7/g6): ${code}`;
    const maxC = h.up - s.lo, minC = h.lo - s.up;
    out.pair = { kind: minC >= -1e-12 ? 'c' : maxC <= 1e-12 ? 'i' : 't', name: '', maxC: +maxC.toFixed(4), minC: +minC.toFixed(4) };
    out.pair.name = FIT_KIND[out.pair.kind];
  }
  return out;
}
// 치수 허용차 글자: 0 → "0", 그 밖은 부호 + 소수 셋째 자리까지 (끝 0 지움)
export const fmtDev = v => { const r = Math.round(v * 1e4) / 1e4; if (!r) return '0'; return (r > 0 ? '+' : '-') + String(+Math.abs(r).toFixed(4)); };
// 치수 하나의 공차 → {main(본 글자 뒤에 붙일 것), up, lo(쌓아 쓸 위·아래 글자 — 없으면 null), info, err}
export function tolText(val, tol, dia) {
  const base = (dia ? 'Ø' : '') + fmt(val), res = { main: base, up: null, lo: null, info: null, err: '' };
  if (!tol || !tol.t || tol.t === 'none') return res;
  const lim = (u, l) => { res.main = dia ? 'Ø' : ''; res.up = (val + u).toFixed(3); res.lo = (val + l).toFixed(3); res.limOnly = true; };
  if (tol.t === 'pm') {
    const v = +tol.v; if (!(v > 0 && v < 1000)) { res.err = '± 공차는 0보다 큰 값이어야 합니다'; return res; }
    res.info = { up: v, lo: -v, max: +(val + v).toFixed(6), min: +(val - v).toFixed(6) };
    if (tol.show === 'lim') lim(v, -v); else res.main = base + ' ±' + String(+v.toFixed(4));
    return res;
  }
  if (tol.t === 'dev') {
    const u = +tol.up, l = +tol.lo;
    if (![u, l].every(x => isFinite(x) && Math.abs(x) < 1000)) { res.err = '위·아래 치수 허용차는 숫자여야 합니다'; return res; }
    if (u < l) { res.err = '위 치수 허용차가 아래 치수 허용차보다 작습니다'; return res; }
    if (u === l) { res.err = '위·아래 치수 허용차가 같습니다'; return res; }
    res.info = { up: u, lo: l, max: +(val + u).toFixed(6), min: +(val + l).toFixed(6) };
    if (tol.show === 'lim') lim(u, l);
    else if (Math.abs(u + l) < 1e-9) res.main = base + ' ±' + String(+u.toFixed(4));
    else { res.up = fmtDev(u); res.lo = fmtDev(l); }
    return res;
  }
  if (tol.t === 'fit') {
    const f = isoFit(val, tol.fit); if (typeof f === 'string') { res.err = f; return res; }
    res.info = { fit: f.code, zones: f.zones.map(z => ({ code: z.code, up: z.up, lo: z.lo, max: +(val + z.up).toFixed(6), min: +(val + z.lo).toFixed(6) })) };
    if (f.pair) res.info.pair = f.pair;
    if (f.pair || tol.show === 'code') res.main = base + ' ' + f.code;
    else if (tol.show === 'lim') { lim(f.zones[0].up, f.zones[0].lo); res.main = (dia ? 'Ø' : ''); res.tail = ' ' + f.code; }
    else { res.main = base + ' ' + f.code; res.up = fmtDev(f.zones[0].up); res.lo = fmtDev(f.zones[0].lo); res.paren = true; }
    return res;
  }
  res.err = "공차 종류는 'none', 'pm', 'dev', 'fit' 중 하나여야 합니다";
  return res;
}

/**
 * 도면 만들기
 * items: [{ geom, edges }]   (edges: 날카로운 모서리 선분 [[V3,V3]...])
 * info: { title, parts:[{no,name,mat,qty,mass}], date, hidden, iso }
 * 반환: { svg, dxf, scale }
 */
export const DIM_MAX = 40;
// 기하 공차 기호 [키, 이름, 데이텀: 0 = 쓰지 않음(모양 공차) · 1 = 꼭 필요 · 2 = 있어도 없어도]
export const GDT_SYMS = [['str', '진직도', 0], ['flat', '평면도 (평탄도)', 0], ['circ', '진원도', 0], ['cyl', '원통도', 0], ['pline', '선의 윤곽도', 2], ['psurf', '면의 윤곽도', 2], ['par', '평행도', 1], ['perp', '직각도', 1], ['ang', '경사도', 1], ['pos', '위치도', 2], ['conc', '동심도', 1], ['sym', '대칭도', 1], ['run', '원주 흔들림', 1], ['trun', '온 흔들림', 1]];
export const GDT_MAX = 30, GDT_LETTER = /^[A-HJ-NPR-Z]$/;
// 표면 거칠기·용접 기호 — 거칠기 가공 [키, 이름] · 용접 종류 [키, 이름] · 용접 쪽 [키, 이름]
export const SR_PROCS = [['any', '가공 방법 지정 없음'], ['mrr', '제거 가공 필요'], ['nmr', '제거 가공 안 함']];
export const SR_PARAMS = ['Ra', 'Rz'];
export const WELD_TYPES = [['fillet', '필릿'], ['square', 'I형 맞대기'], ['v', 'V형 맞대기'], ['bevel', '베벨형 맞대기']];
export const WELD_SIDES = [['arrow', '화살표 쪽'], ['other', '반대쪽'], ['both', '양쪽']];
export const SYM_MAX = 30;
export function makeDrawing(items, info) {
  const box = new THREE.Box3(); for (const it of items) { it.geom.computeBoundingBox(); box.union(it.geom.boundingBox); }
  const size = box.getSize(V3()), scale = Math.max(1, size.length());
  const bvh = mergedBVH(items.map(it => it.geom));
  const views = {};
  for (const k of ['front', 'top', 'right'].concat(info.iso ? ['iso'] : [])) views[k] = projectView(items, DRAW_VIEWS[k], bvh, scale, info.hidden && k !== 'iso');
  for (const k in views) views[k].bb = bounds(views[k].vis.concat(views[k].hid));
  let sec = null;
  if (info.section) {
    const sy = info.sy == null || info.sy === '' ? (box.min.y + box.max.y) / 2 : +info.sy, tol = scale * 1e-6;
    if (!isFinite(sy) || sy < box.min.y - tol || sy > box.max.y + tol) throw new Error(`단면 위치 Y가 바디 밖입니다 (${fmt(box.min.y)} ~ ${fmt(box.max.y)})`);
    sec = sectionView(items, bvh, scale, sy);
  }

  // 원형 모서리(구멍·보스 테두리, 둥근 모서리) → 보는 방향과 축이 나란한 투상도에 지름·반지름·위치 치수
  const AX = { top: 'z', front: 'y', right: 'x' };
  const feats = { front: { holes: [], arcs: [] }, top: { holes: [], arcs: [] }, right: { holes: [], arcs: [] } };
  const HT = ['front', 'top', 'right'].includes(info.htab) ? info.htab : null; let htabErr = '';
  if (info.htab && !HT) htabErr = "구멍 표 투상은 'front', 'top', 'right' 중 하나여야 합니다";
  if (HT && info.detail === false) htabErr = '구멍 표는 상세 치수를 켜야 만들 수 있습니다';
  if (info.detail !== false) {
    const seen = new Set(), circles = findCircles(items);
    for (const c of circles) {
      if (c.closed) continue;
      for (const k of ['front', 'top', 'right']) {
        const V = DRAW_VIEWS[k]; if (Math.abs(c.n.dot(V.d)) < 0.995) continue;
        const x = c.c.dot(V.u), y = c.c.dot(V.v), key = `${k}|${Math.round(x * 100)}|${Math.round(y * 100)}|${Math.round(c.r * 100)}`;
        if (seen.has(key)) continue; seen.add(key);
        const mx = c.mid.dot(V.u), my = c.mid.dot(V.v); feats[k].arcs.push({ x, y, r: c.r, mx, my });
      }
    }
    // 같은 축 위의 원들을 묶어 구멍(관통·깊이·카운터보어)과 보스를 판정
    for (const h of analyzeHoles(circles.filter(c => c.closed), bvh, scale)) {
      for (const k of ['front', 'top', 'right']) {
        const V = DRAW_VIEWS[k]; if (Math.abs(h.n.dot(V.d)) < 0.995) continue;
        feats[k].holes.push({ x: h.p.dot(V.u), y: h.p.dot(V.v), r: h.r, lines: h.lines, boss: !!h.boss }); break;
      }
    }
  }
  const uniq = (list, k) => { const out = []; for (const h of list) if (!out.some(v => Math.abs(v - h[k]) < 0.01)) out.push(h[k]); return out.sort((a, b) => a - b); };
  const LIM = 8, SP = 7;
  const pos = {};
  for (const k of ['front', 'top', 'right']) { const H = feats[k].holes; let xs = uniq(H, 'x'), ys = uniq(H, 'y'); pos[k] = { xs: xs.length <= LIM ? xs : [], ys: ys.length <= LIM ? ys : [] }; }
  // 바깥 테두리와 같은 위치는 다시 재지 않음
  const trim = (arr, lo, hi) => arr.filter(v => Math.abs(v - lo) > 0.01 && Math.abs(v - hi) > 0.01);
  pos.front.xs = trim(pos.front.xs, views.front.bb.x0, views.front.bb.x1); pos.front.ys = trim(pos.front.ys, views.front.bb.y0, views.front.bb.y1);
  pos.top.xs = trim(pos.top.xs, views.top.bb.x0, views.top.bb.x1); pos.top.ys = trim(pos.top.ys, views.top.bb.y0, views.top.bb.y1);
  pos.right.xs = trim(pos.right.xs, views.right.bb.x0, views.right.bb.x1); pos.right.ys = trim(pos.right.ys, views.right.bb.y0, views.right.bb.y1);
  if (HT && !htabErr && !feats[HT].holes.some(h => !h.boss)) htabErr = `${DRAW_VIEWS[HT].label}에 구멍이 없습니다 — 구멍 축이 보는 방향과 나란한 투상도를 고르세요`;
  if (HT && !htabErr) pos[HT] = { xs: [], ys: [] }; // 구멍 표가 위치를 대신함
  const nFH = pos.front.xs.length + 1, nFV = pos.front.ys.length + 1, nTH = pos.top.xs.length, nTV = pos.top.ys.length + 1, nRH = pos.right.xs.length + 1, nRV = pos.right.ys.length;

  // A3 가로 (420 × 297) — 3각법: 평면도는 정면도 위, 우측면도는 정면도 오른쪽
  const SW = 420, SH = 297, M = 10, TBH = 56;
  const fb = views.front.bb, tb = views.top.bb, rb = views.right.bb;
  const Wf = fb.x1 - fb.x0, Hf = fb.y1 - fb.y0, Ht = tb.y1 - tb.y0, Wr = rb.x1 - rb.x0;
  const left = Math.max(nFV, nTV) * SP + 10, above = nTH * SP + 8, gapTF = 16, below = Math.max(nFH, nRH) * SP + 12, gapFR = 22, rightSide = nRV * SP + 6, gapRS = sec ? rightSide + 16 : 0;
  const availW = SW - 2 * M - left - gapFR - rightSide - 8 - gapRS, availH = SH - 2 * M - TBH - above - gapTF - below;
  const fit = Math.min(availW / Math.max(1e-6, Wf + Wr + (sec ? Wf : 0)), availH / Math.max(1e-6, Hf + Ht));
  const s = SCALES.find(x => x <= fit) || SCALES[SCALES.length - 1];
  const fx = M + left + 4, ty = M + above + 2, fy = ty + s * Ht + gapTF, rx = fx + s * Wf + gapFR;
  const place = { front: { ox: fx, oy: fy, bb: fb, s }, top: { ox: fx, oy: ty, bb: tb, s }, right: { ox: rx, oy: fy, bb: rb, s } };
  if (sec) { views.sec = sec; sec.bb = fb; place.sec = { ox: rx + s * Wr + gapRS, oy: fy, bb: fb, s }; }
  if (views.iso) {
    const ib = views.iso.bb, x0 = Math.max(rx, fx + s * (tb.x1 - tb.x0) + 16), cw = SW - M - 6 - x0, ch = fy - 14 - M - 4;
    const si = Math.min(s, cw / Math.max(1e-6, ib.x1 - ib.x0), ch / Math.max(1e-6, ib.y1 - ib.y0)) * 0.9;
    if (si > 0 && cw > 20) place.iso = { ox: x0 + (cw - si * (ib.x1 - ib.x0)) / 2, oy: M + 6 + (ch - si * (ib.y1 - ib.y0)) / 2, bb: ib, s: si };
  }
  const tx = (p, x, y) => [p.ox + (x - p.bb.x0) * p.s, p.oy + (p.bb.y1 - y) * p.s];

  // 출력 모음 (종이 좌표, mm, y 아래로)
  const out = { vis: [], hid: [], thin: [], center: [], text: [], hatch: [], fill: [] };
  for (const k in place) {
    const p = place[k];
    for (const l of views[k].vis) out.vis.push([...tx(p, l[0], l[1]), ...tx(p, l[2], l[3])]);
    for (const l of views[k].hid) out.hid.push([...tx(p, l[0], l[1]), ...tx(p, l[2], l[3])]);
    const [cx] = tx(p, (p.bb.x0 + p.bb.x1) / 2, 0), [, by] = tx(p, 0, p.bb.y0);
    const ly = k === 'iso' ? tx(p, 0, p.bb.y0)[1] + 6 : k === 'top' ? by + 6 : k === 'sec' ? by + 9 : by + (k === 'front' ? nFH : nRH) * SP + 9;
    out.text.push({ x: cx, y: ly, s: 3, t: k === 'sec' ? '단면 A-A' : DRAW_VIEWS[k].label, a: 'middle' });
  }
  let nHatch = 0;
  if (sec) {
    const p = place.sec, T = l => [...tx(p, l[0], l[1]), ...tx(p, l[2], l[3])];
    for (const l of sec.cut) out.vis.push(T(l));
    sec.cuts.forEach((c, i) => { for (const l of hatchFill(c, i % 2 ? 135 : 45, (2 + (i % 3) * 0.6) / s)) { out.hatch.push(T(l)); nHatch++; } });
    // 평면도에 자르는 선 (일점쇄선 + 굵은 끝 + 보는 방향 화살표 A)
    const [xa, yy] = tx(place.top, tb.x0, sec.y), [xb] = tx(place.top, tb.x1, sec.y), e = 3;
    out.center.push([xa - e, yy, xb + e, yy]); out.vis.push([xa - e, yy, xa + 2, yy], [xb - 2, yy, xb + e, yy]);
    for (const x of [xa - e + 0.6, xb + e - 0.6]) { out.vis.push([x, yy, x, yy - 6], [x, yy - 6, x - 0.9, yy - 3.8], [x, yy - 6, x + 0.9, yy - 3.8]); out.text.push({ x: x + (x < xa ? -2.2 : 2.2), y: yy - 5, s: 3.2, t: 'A', a: 'middle' }); }
  }
  // 치수선 (off: 종이 mm, 부호로 방향)
  const dimH = (p, x0, x1, y, off, val) => { const [a, ya] = tx(p, x0, y), [b] = tx(p, x1, y), yy = ya + off, sg = Math.sign(off); out.thin.push([a, ya + sg * 1.5, a, yy + sg * 1.5], [b, ya + sg * 1.5, b, yy + sg * 1.5]); arrowLine(out, a, yy, b, yy); out.text.push({ x: (a + b) / 2, y: yy - 1.2, s: 3, t: fmt(val), a: 'middle' }); };
  const dimV = (p, y0, y1, x, off, val) => { const [xa, a] = tx(p, x, y0), [, b] = tx(p, x, y1), xx = xa + off, sg = Math.sign(off); out.thin.push([xa + sg * 1.5, a, xx + sg * 1.5, a], [xa + sg * 1.5, b, xx + sg * 1.5, b]); arrowLine(out, xx, a, xx, b); out.text.push({ x: xx - 1.2, y: (a + b) / 2, s: 3, t: fmt(val), a: 'middle', rot: -90 }); };
  // 위치 치수는 왼쪽·아래 모서리 기준(누진), 전체 치수는 가장 바깥
  const P = place, pf = pos.front, pt = pos.top, pr = pos.right;
  pf.xs.forEach((x, i) => dimH(P.front, fb.x0, x, fb.y0, 8 + i * SP, x - fb.x0)); dimH(P.front, fb.x0, fb.x1, fb.y0, 8 + pf.xs.length * SP, Wf);
  pf.ys.forEach((y, i) => dimV(P.front, fb.y0, y, fb.x0, -(8 + i * SP), y - fb.y0)); dimV(P.front, fb.y0, fb.y1, fb.x0, -(8 + pf.ys.length * SP), Hf);
  pt.xs.forEach((x, i) => dimH(P.top, tb.x0, x, tb.y1, -(8 + i * SP), x - tb.x0));
  pt.ys.forEach((y, i) => dimV(P.top, tb.y0, y, tb.x0, -(8 + i * SP), y - tb.y0)); dimV(P.top, tb.y0, tb.y1, tb.x0, -(8 + pt.ys.length * SP), Ht);
  pr.xs.forEach((x, i) => dimH(P.right, rb.x0, x, rb.y0, 8 + i * SP, x - rb.x0)); dimH(P.right, rb.x0, rb.x1, rb.y0, 8 + pr.xs.length * SP, Wr);
  pr.ys.forEach((y, i) => dimV(P.right, rb.y0, y, rb.x1, 8 + i * SP, y - rb.y0));
  // 중심선 · 지름(Ø) · 반지름(R) 지시선 — 같은 크기는 한 번만 "n× Ø" 로
  const tw = t => [...t].reduce((n, ch) => n + (/[가-힣]/.test(ch) ? 2.9 : 1.75), 0);
  const noteBox = (x0, y0, dx, dy, lines) => { const L = 6 + 3.6 * (lines.length - 1), x1 = x0 + dx * L, y1 = y0 + dy * L, w = Math.max(...lines.map(tw)) + 1, sx = dx >= 0 ? 1 : -1;
    return { x0: Math.min(x1, x1 + sx * w), x1: Math.max(x1, x1 + sx * w), y0: y1 - 4, y1: y1 + 3.4 * (lines.length - 1) + 1 }; };
  const ov = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const placedNotes = [];
  // 원 (cx,cy,rp)에 지시선 달기: 네 방향 중 다른 원·글자·도면 밖과 덜 겹치는 쪽
  const noteAt = (p, cx, cy, rp, lines, obstacles) => {
    const q = Math.SQRT1_2, view = { x0: p.ox, x1: p.ox + (p.bb.x1 - p.bb.x0) * p.s, y0: p.oy, y1: p.oy + (p.bb.y1 - p.bb.y0) * p.s };
    let best = null;
    for (const [sx, sy, pref] of [[1, -1, 0], [-1, -1, 0.5], [1, 1, 1], [-1, 1, 1.5]]) {
      const b = noteBox(cx + sx * rp * q, cy + sy * rp * q, sx * q, sy * q, lines), area = (b.x1 - b.x0) * (b.y1 - b.y0);
      let cost = pref + (area - ov(b, view)) * 0.6;
      for (const o of obstacles) cost += ov(b, o) * 3;
      for (const o of placedNotes) cost += ov(b, o) * 4;
      if (!best || cost < best.cost) best = { cost, sx, sy, b };
    }
    placedNotes.push(best.b);
    leader(cx + best.sx * rp * q, cy + best.sy * rp * q, best.sx * q, best.sy * q, lines);
  };
  const leader = (x0, y0, dx, dy, text) => {
    const lines = [].concat(text), L = 6 + 3.6 * (lines.length - 1), x1 = x0 + dx * L, y1 = y0 + dy * L, w = Math.max(...lines.map(tw)) + 1, sx = dx >= 0 ? 1 : -1;
    out.thin.push([x0, y0, x1, y1], [x1, y1, x1 + sx * w, y1]);
    const ah = 2.2, aw = 0.65; out.thin.push([x0, y0, x0 + dx * ah - dy * aw, y0 + dy * ah + dx * aw], [x0, y0, x0 + dx * ah + dy * aw, y0 + dy * ah - dx * aw]);
    lines.forEach((t, i) => out.text.push({ x: x1 + sx * (w / 2), y: i ? y1 + 3.4 * i : y1 - 1, s: i ? 2.7 : 3, t, a: 'middle' }));
  };
  let nHoleNotes = 0;
  for (const k of ['front', 'top', 'right']) {
    const p = P[k], F = feats[k], groups = new Map();
    for (const h of F.holes) {
      const [cx, cy] = tx(p, h.x, h.y), rp = h.r * s, e = rp + 2;
      out.center.push([cx - e, cy, cx + e, cy], [cx, cy - e, cx, cy + e]);
      if (k === HT && !htabErr && !h.boss) continue; // 구멍 표에 들어감
      const g = h.lines.join('|'); if (!groups.has(g)) groups.set(g, []); groups.get(g).push({ cx, cy, rp, r: h.r, lines: h.lines });
    }
    const obst = F.holes.map(h => { const [cx, cy] = tx(p, h.x, h.y), rp = h.r * s; return { x0: cx - rp, x1: cx + rp, y0: cy - rp, y1: cy + rp }; });
    for (const list of groups.values()) {
      const h = list.reduce((a, b) => (Math.abs(b.cx - (p.ox + (p.bb.x1 - p.bb.x0) * p.s / 2)) - b.cy > Math.abs(a.cx - (p.ox + (p.bb.x1 - p.bb.x0) * p.s / 2)) - a.cy ? b : a)); // 바깥쪽 위에 있는 것에 표시
      const lines = h.lines.slice(); lines[0] = (list.length > 1 ? list.length + '× ' : '') + lines[0];
      noteAt(p, h.cx, h.cy, h.rp, lines, obst); nHoleNotes++;
    }
    const ag = new Map();
    for (const a of F.arcs) { const g = Math.round(a.r * 200); if (!ag.has(g)) ag.set(g, []); ag.get(g).push(a); }
    for (const list of ag.values()) {
      const a = list[0], [cx, cy] = tx(p, a.x, a.y), [mx, my] = tx(p, a.mx, a.my), L = Math.hypot(mx - cx, my - cy) || 1;
      leader(mx, my, (mx - cx) / L, (my - cy) / L, `${list.length > 1 ? list.length + '× ' : ''}R${fmt(a.r)}`);
    }
  }

  // 사용자가 더한 치수: 투상도 모델 좌표의 두 점 a·b + 치수선 자리 at, 종류 auto(수평·수직 자동)·h·v·a(정렬)
  const udims = []; let dimErr = '';
  [].concat(info.dims || []).filter(Boolean).slice(0, DIM_MAX).forEach((q, i) => {
    const n = i + 1, bad = m => { if (!dimErr) dimErr = `치수 ${n}: ${m}`; };
    const vk = q.view === 'section' ? 'sec' : q.view, p = ['front', 'top', 'right', 'sec'].includes(vk) ? place[vk] : null;
    if (!['front', 'top', 'right', 'section'].includes(q.view)) return bad("투상은 'front', 'top', 'right', 'section' 중 하나여야 합니다");
    if (!p) return bad('단면도 A-A를 켜야 단면에 단 치수가 보입니다');
    const pt = a => Array.isArray(a) && a.length === 2 && a.every(v => v !== null && v !== '' && isFinite(+v));
    if (!pt(q.a) || !pt(q.b) || !pt(q.at)) return bad('a·b·at은 [x, y] 숫자여야 합니다');
    const [ax, ay] = q.a.map(Number), [bx, by] = q.b.map(Number), [cx, cy] = q.at.map(Number);
    let kind = q.kind == null ? 'auto' : q.kind;
    if (!['auto', 'h', 'v', 'a'].includes(kind)) return bad("종류는 'auto', 'h', 'v', 'a' 중 하나여야 합니다");
    const ex = Math.max(Math.min(ax, bx) - cx, cx - Math.max(ax, bx), 0), ey = Math.max(Math.min(ay, by) - cy, cy - Math.max(ay, by), 0), tiny = scale * 1e-7;
    if (Math.hypot(bx - ax, by - ay) <= tiny) return bad('두 점이 같은 자리입니다');
    if (kind === 'auto') kind = Math.abs(bx - ax) < tiny ? 'v' : Math.abs(by - ay) < tiny ? 'h' : ex > ey ? 'v' : ey > ex ? 'h' : Math.abs(bx - ax) >= Math.abs(by - ay) ? 'h' : 'v';
    const val = kind === 'h' ? Math.abs(bx - ax) : kind === 'v' ? Math.abs(by - ay) : Math.hypot(bx - ax, by - ay);
    if (!(val > tiny)) return bad(kind === 'h' ? '두 점의 가로 거리가 0입니다' : kind === 'v' ? '두 점의 세로 거리가 0입니다' : '두 점이 같은 자리입니다');
    const [pax, pay] = tx(p, ax, ay), [pbx, pby] = tx(p, bx, by), [pcx, pcy] = tx(p, cx, cy);
    // 보조선: 점에서 1 mm 띄워 치수선 너머 1.5 mm까지
    const ext = (x, y, x2, y2) => { const L = Math.hypot(x2 - x, y2 - y); if (L < 1.2) return; const ux = (x2 - x) / L, uy = (y2 - y) / L; out.thin.push([x + ux, y + uy, x2 + ux * 1.5, y2 + uy * 1.5]); };
    let l0, l1, rot;
    if (kind === 'h') { l0 = [pax, pcy]; l1 = [pbx, pcy]; rot = 0; }
    else if (kind === 'v') { l0 = [pcx, pay]; l1 = [pcx, pby]; rot = -90; }
    else {
      const L = Math.hypot(pbx - pax, pby - pay), nx = -(pby - pay) / L, ny = (pbx - pax) / L, off = (pcx - pax) * nx + (pcy - pay) * ny;
      l0 = [pax + nx * off, pay + ny * off]; l1 = [pbx + nx * off, pby + ny * off];
      rot = Math.atan2(pby - pay, pbx - pax) * 180 / Math.PI; if (rot > 90) rot -= 180; if (rot <= -90) rot += 180;
    }
    ext(pax, pay, l0[0], l0[1]); ext(pbx, pby, l1[0], l1[1]); arrowLine(out, l0[0], l0[1], l1[0], l1[1]);
    const th = rot * Math.PI / 180, mx = (l0[0] + l1[0]) / 2 + Math.sin(th) * 1.2, my = (l0[1] + l1[1]) / 2 - Math.cos(th) * 1.2;
    // 공차: 본 글자(값 ±t, 값 H7) + 쌓은 작은 글자(위·아래 치수 허용차 또는 한계 치수) + 꼬리(기호)
    const T = tolText(val, q.tol, q.dia); if (T.err) bad(T.err);
    const RO = rot ? { rot: +rot.toFixed(3) } : {}, dx = Math.cos(th), dy = Math.sin(th), ux = Math.sin(th), uy = -Math.cos(th);
    if (T.up == null) out.text.push(Object.assign({ x: mx, y: my, s: 3, t: T.main, a: 'middle' }, RO));
    else {
      const S2 = T.limOnly ? 2.4 : 2.2, up = T.paren ? `(${T.up})` : T.up, lo = T.paren ? `(${T.lo})` : T.lo, tail = T.tail || '';
      const wM = T.main ? tw(T.main) + 0.4 : 0, wS = Math.max(tw(up), tw(lo)) * S2 / 3, wT = tail ? tw(tail) : 0, W = wM + wS + wT;
      let x0 = mx - dx * W / 2, y0 = my - dy * W / 2;
      if (T.main) out.text.push(Object.assign({ x: x0, y: y0, s: 3, t: T.main, a: 'start' }, RO));
      const sx = x0 + dx * wM, sy2 = y0 + dy * wM, hu = T.limOnly ? 1.9 : 1.5, hl = T.limOnly ? 0.55 : 0.35;
      out.text.push(Object.assign({ x: sx + ux * hu, y: sy2 + uy * hu, s: S2, t: up, a: 'start' }, RO));
      out.text.push(Object.assign({ x: sx - ux * hl, y: sy2 - uy * hl, s: S2, t: lo, a: 'start' }, RO));
      if (tail) out.text.push(Object.assign({ x: sx + dx * wS, y: sy2 + dy * wS, s: 3, t: tail, a: 'start' }, RO));
    }
    const label = T.up == null ? T.main : T.limOnly ? `${T.main}${T.lo}~${T.up}${T.tail || ''}` : `${T.main} ${T.up}/${T.lo}`;
    udims.push(Object.assign({ n, view: q.view, kind, value: +val.toFixed(6), line: [...l0, ...l1].map(v => +v.toFixed(3)), at: [+mx.toFixed(3), +my.toFixed(3)], label }, T.info && !T.err ? { tol: T.info } : {}, T.err ? { err: T.err } : {}));
  });
  // 기하 공차(GD&T): 공차 기입 틀 {k:'fcf', view, p:[x,y](가리킬 자리), at:[x,y](틀 가운데), sym, tol, dia, mc, d:[데이텀…]} · 데이텀 기호 {k:'dat', view, p, at, L}
  const ugdt = []; let gdtErr = ''; const gdtLetters = new Set();
  const gdl = [].concat(info.gdt || []).filter(Boolean).slice(0, GDT_MAX);
  gdl.forEach(q => { if (q.k === 'dat' && typeof q.L === 'string') gdtLetters.add(q.L); });
  const circ0 = (cx, cy, r, n = 32) => { for (let i = 0; i < n; i++) { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI; out.thin.push([cx + r * Math.cos(a0), cy + r * Math.sin(a0), cx + r * Math.cos(a1), cy + r * Math.sin(a1)]); } };
  const gsym = (key, cx, cy) => {
    const s = 1.75, L = (a, b, c, d) => out.thin.push([cx + a * s, cy + b * s, cx + c * s, cy + d * s]), head = (a, b, c, d) => { const ux = c - a, uy = d - b, l = Math.hypot(ux, uy), h = 0.55 / l, w = 0.22 / l; L(c, d, c - ux * h - uy * w, d - uy * h + ux * w); L(c, d, c - ux * h + uy * w, d - uy * h - ux * w); };
    const arc = (oy, r, close) => { const n = 16; for (let i = 0; i < n; i++) { const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n; L(r * Math.cos(a0), oy - r * Math.sin(a0), r * Math.cos(a1), oy - r * Math.sin(a1)); } if (close) L(-r, oy, r, oy); };
    switch (key) {
      case 'str': L(-1, 0, 1, 0); break;
      case 'flat': L(-1, 0.5, 0.6, 0.5); L(0.6, 0.5, 1, -0.5); L(1, -0.5, -0.6, -0.5); L(-0.6, -0.5, -1, 0.5); break;
      case 'circ': circ0(cx, cy, 0.85 * s); break;
      case 'cyl': { circ0(cx, cy, 0.62 * s); const dx = 0.5, dy = -0.866, nx = 0.866, ny = 0.5; for (const k of [-0.62, 0.62]) L(nx * k - dx, ny * k - dy, nx * k + dx, ny * k + dy); break; }
      case 'pline': arc(0.45, 0.9, false); break;
      case 'psurf': arc(0.45, 0.9, true); break;
      case 'par': L(-0.75, 0.9, -0.15, -0.9); L(0.15, 0.9, 0.75, -0.9); break;
      case 'perp': L(0, -0.95, 0, 0.9); L(-1, 0.9, 1, 0.9); break;
      case 'ang': L(-1, 0.9, 1, 0.9); L(-1, 0.9, 0.75, -0.9); break;
      case 'pos': circ0(cx, cy, 0.58 * s); L(-1, 0, 1, 0); L(0, -1, 0, 1); break;
      case 'conc': circ0(cx, cy, 0.9 * s); circ0(cx, cy, 0.48 * s); break;
      case 'sym': L(-1, 0, 1, 0); L(-0.6, -0.5, 0.6, -0.5); L(-0.6, 0.5, 0.6, 0.5); break;
      case 'run': L(-0.7, 0.9, 0.7, -0.9); head(-0.7, 0.9, 0.7, -0.9); break;
      case 'trun': L(-0.95, 0.9, -0.2, -0.9); head(-0.95, 0.9, -0.2, -0.9); L(0.2, 0.9, 0.95, -0.9); head(0.2, 0.9, 0.95, -0.9); L(-0.95, 0.9, 0.2, 0.9); break;
    }
  };
  // 틀·상자 가장자리에서 가리킬 자리까지 지시선 시작점 (가리킬 자리가 상자 안이면 null)
  const edgeTo = (b, x, y) => {
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return null;
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
    if (x < b.x0 && Math.abs(y - my) <= (b.x0 - x) * 2) return [b.x0, my];
    if (x > b.x1 && Math.abs(y - my) <= (x - b.x1) * 2) return [b.x1, my];
    return [Math.max(b.x0 + 1, Math.min(b.x1 - 1, x)), y < b.y0 ? b.y0 : b.y1];
  };
  gdl.forEach((q, i) => {
    const n = i + 1, bad = m => { if (!gdtErr) gdtErr = `기하 공차 ${n}: ${m}`; return m; };
    const vk = q.view === 'section' ? 'sec' : q.view, p = ['front', 'top', 'right', 'sec'].includes(vk) ? place[vk] : null;
    if (!['front', 'top', 'right', 'section'].includes(q.view)) return bad("투상은 'front', 'top', 'right', 'section' 중 하나여야 합니다");
    if (!p) return bad('단면도 A-A를 켜야 단면에 단 기하 공차가 보입니다');
    const pt = a => Array.isArray(a) && a.length === 2 && a.every(v => v !== null && v !== '' && isFinite(+v));
    if (!pt(q.p) || !pt(q.at)) return bad('p·at은 [x, y] 숫자여야 합니다');
    const [pax, pay] = tx(p, +q.p[0], +q.p[1]), at0 = tx(p, +q.at[0], +q.at[1]);
    let pcx = at0[0], pcy = at0[1]; const inPaper = hw => { pcx = Math.max(M + hw + 1, Math.min(SW - M - hw - 1, pcx)); pcy = Math.max(M + 4, Math.min(SH - M - 4, pcy)); }; // 틀·상자는 테두리 안에
    if (q.k === 'dat') {
      const Lt = String(q.L || '');
      if (!GDT_LETTER.test(Lt)) return bad('데이텀 문자는 A~Z 한 글자여야 합니다 (I·O·Q 제외)');
      if (gdl.some((x, j) => j < i && x.k === 'dat' && x.L === Lt)) return bad(`데이텀 ${Lt}이(가) 두 번 있습니다`);
      const h = 2.6; inPaper(h); const b = { x0: pcx - h, y0: pcy - h, x1: pcx + h, y1: pcy + h };
      out.thin.push([b.x0, b.y0, b.x1, b.y0], [b.x1, b.y0, b.x1, b.y1], [b.x1, b.y1, b.x0, b.y1], [b.x0, b.y1, b.x0, b.y0]);
      out.text.push({ x: pcx, y: pcy + 1.15, s: 3.2, t: Lt, a: 'middle' });
      const e = edgeTo(b, pax, pay);
      if (e) {
        const dx = e[0] - pax, dy = e[1] - pay, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, th = Math.min(2.2, l * 0.6), hw = 1.4;
        out.fill.push([pax - uy * hw, pay + ux * hw, pax + uy * hw, pay - ux * hw, pax + ux * th, pay + uy * th]);
        if (l > th) out.thin.push([pax + ux * th, pay + uy * th, e[0], e[1]]);
      }
      ugdt.push({ n, k: 'dat', view: q.view, label: Lt, box: [b.x0, b.y0, b.x1, b.y1].map(v => +v.toFixed(3)) });
      return;
    }
    if (q.k !== 'fcf') return bad("종류(k)는 'fcf'(공차 기입 틀) 또는 'dat'(데이텀)이어야 합니다");
    const S = GDT_SYMS.find(x => x[0] === q.sym); if (!S) return bad('기호(sym)가 올바르지 않습니다');
    const tol = +q.tol; if (!(tol > 0 && tol < 100)) return bad('공차 값은 0보다 크고 100보다 작아야 합니다');
    const ds = [].concat(q.d || []).filter(x => x !== '' && x != null).map(String);
    if (ds.length > 3) return bad('데이텀은 3개까지입니다');
    if (ds.some(x => !GDT_LETTER.test(x))) return bad('데이텀 문자는 A~Z 한 글자여야 합니다 (I·O·Q 제외)');
    if (new Set(ds).size !== ds.length) return bad('같은 데이텀을 두 번 넣었습니다');
    if (S[2] === 0 && ds.length) return bad(`${S[1]}는 모양 공차라 데이텀을 쓰지 않습니다`);
    if (S[2] === 1 && !ds.length) return bad(`${S[1]}에는 데이텀이 하나 이상 있어야 합니다`);
    if (q.mc && !['M', 'L'].includes(q.mc)) return bad("재료 조건은 'M' 또는 'L'이어야 합니다");
    const H = 6, tt = (q.dia ? 'Ø' : '') + String(+tol.toFixed(4)), wT = tw(tt) + 2.2 + (q.mc ? 3.8 : 0), W = H + wT + ds.length * H; inPaper(W / 2);
    const b = { x0: pcx - W / 2, y0: pcy - H / 2, x1: pcx + W / 2, y1: pcy + H / 2 };
    out.thin.push([b.x0, b.y0, b.x1, b.y0], [b.x1, b.y0, b.x1, b.y1], [b.x1, b.y1, b.x0, b.y1], [b.x0, b.y1, b.x0, b.y0]);
    let x = b.x0 + H; out.thin.push([x, b.y0, x, b.y1]);
    gsym(q.sym, b.x0 + H / 2, pcy);
    out.text.push({ x: x + 1.1, y: pcy + 1.05, s: 3, t: tt, a: 'start' });
    if (q.mc) { const mx = x + wT - 2.3; circ0(mx, pcy, 1.55, 24); out.text.push({ x: mx, y: pcy + 0.75, s: 2.1, t: q.mc, a: 'middle' }); }
    x += wT;
    for (const dl of ds) { out.thin.push([x, b.y0, x, b.y1]); out.text.push({ x: x + H / 2, y: pcy + 1.05, s: 3, t: dl, a: 'middle' }); x += H; }
    const e = edgeTo(b, pax, pay);
    if (e) { const dx = pax - e[0], dy = pay - e[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, ah = Math.min(2.2, l / 2), aw = ah * 0.3; out.thin.push([e[0], e[1], pax, pay], [pax, pay, pax - ux * ah - uy * aw, pay - uy * ah + ux * aw], [pax, pay, pax - ux * ah + uy * aw, pay - uy * ah - ux * aw]); }
    const miss = ds.filter(x => !gdtLetters.has(x));
    ugdt.push(Object.assign({ n, k: 'fcf', view: q.view, sym: q.sym, label: `${S[1]} ${tt}${q.mc ? ' ' + q.mc : ''}${ds.length ? ' | ' + ds.join(' | ') : ''}`, box: [b.x0, b.y0, b.x1, b.y1].map(v => +v.toFixed(3)) }, miss.length ? { miss } : {}));
  });
  // 표면 거칠기 기호 {k:'sr', view, p(가리킬 자리), at(기호 끝), ra, par:'Ra'|'Rz', proc} · 용접 기호 {k:'weld', view, p(화살표 끝), at(기준선 시작), type, side, size, len, around, field}
  const usym = []; let symErr = '';
  const syl = [].concat(info.syms || []).filter(Boolean).slice(0, SYM_MAX);
  const arrowAt = (x0, y0, x1, y1, fill) => { // (x0,y0) → (x1,y1) 선 + 끝 화살표
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < 0.3) return;
    const ux = dx / l, uy = dy / l, ah = Math.min(2.2, l / 2), aw = ah * (fill ? 0.32 : 0.3);
    if (fill) { out.fill.push([x1 - ux * ah - uy * aw, y1 - uy * ah + ux * aw, x1 - ux * ah + uy * aw, y1 - uy * ah - ux * aw, x1, y1]); out.thin.push([x0, y0, x1 - ux * ah, y1 - uy * ah]); }
    else out.thin.push([x0, y0, x1, y1], [x1, y1, x1 - ux * ah - uy * aw, y1 - uy * ah + ux * aw], [x1, y1, x1 - ux * ah + uy * aw, y1 - uy * ah - ux * aw]);
  };
  const numOk = (v, lo, hi) => v !== '' && v != null && isFinite(+v) && +v > lo && +v <= hi;
  const nfmt = v => String(+(+v).toFixed(4));
  syl.forEach((q, i) => {
    const n = i + 1, bad = m => { if (!symErr) symErr = `기호 ${n}: ${m}`; return m; };
    const vk = q.view === 'section' ? 'sec' : q.view, p = ['front', 'top', 'right', 'sec'].includes(vk) ? place[vk] : null;
    if (!['front', 'top', 'right', 'section'].includes(q.view)) return bad("투상은 'front', 'top', 'right', 'section' 중 하나여야 합니다");
    if (!p) return bad('단면도 A-A를 켜야 단면에 단 기호가 보입니다');
    const pt = a => Array.isArray(a) && a.length === 2 && a.every(v => v !== null && v !== '' && isFinite(+v));
    if (!pt(q.p) || !pt(q.at)) return bad('p·at은 [x, y] 숫자여야 합니다');
    const [pax, pay] = tx(p, +q.p[0], +q.p[1]); let [ax, ay] = tx(p, +q.at[0], +q.at[1]);
    if (q.k === 'sr') {
      const P = SR_PROCS.find(x => x[0] === (q.proc || 'any')); if (!P) return bad("가공(proc)은 'any', 'mrr', 'nmr' 중 하나여야 합니다");
      const par = q.par || 'Ra'; if (!SR_PARAMS.includes(par)) return bad("거칠기 종류(par)는 'Ra' 또는 'Rz'여야 합니다");
      if (!numOk(q.ra, 0, 1000)) return bad('거칠기 값은 0보다 크고 1000 이하여야 합니다');
      const h = 3.6, t = `${par} ${nfmt(q.ra)}`, ts = 2.5, w = tw(t) * ts / 3;
      ax = Math.max(M + 3, Math.min(SW - M - 6 - w - 1.155 * h, ax)); ay = Math.max(M + 2 * h + 2, Math.min(SH - M - 1, ay));
      const L = (x0, y0, x1, y1) => out.thin.push([ax + x0, ay + y0, ax + x1, ay + y1]);
      L(0, 0, -0.577 * h, -h); L(0, 0, 1.155 * h, -2 * h);
      if (P[0] === 'mrr') L(-0.577 * h, -h, 0.577 * h, -h);
      if (P[0] === 'nmr') circ0(ax, ay - h * 0.62, h * 0.3, 20);
      const tx0 = ax + 0.577 * (h + ts + 0.6) + 0.5, ty0 = ay - h - 0.5;
      out.text.push({ x: tx0, y: ty0, s: ts, t, a: 'start' });
      L(1.155 * h, -2 * h, Math.max(tx0 + w + 0.6, ax + 1.155 * h + 2) - ax, -2 * h);
      if (Math.hypot(pax - ax, pay - ay) > 0.8) arrowAt(ax, ay, pax, pay, false);
      usym.push({ n, k: 'sr', view: q.view, label: `${t} · ${P[1]}`, tip: [+ax.toFixed(3), +ay.toFixed(3)], box: [ax - 0.577 * h, ay - 2 * h, tx0 + w + 0.6, ay].map(v => +v.toFixed(3)) });
      return;
    }
    if (q.k !== 'weld') return bad("종류(k)는 'sr'(표면 거칠기) 또는 'weld'(용접)이어야 합니다");
    const T = WELD_TYPES.find(x => x[0] === q.type); if (!T) return bad("용접 종류(type)는 " + WELD_TYPES.map(x => `'${x[0]}'`).join(', ') + ' 중 하나여야 합니다');
    const S = WELD_SIDES.find(x => x[0] === (q.side || 'arrow')); if (!S) return bad("용접 쪽(side)은 'arrow', 'other', 'both' 중 하나여야 합니다");
    const sz = q.size === '' || q.size == null ? 0 : +q.size, ln = q.len === '' || q.len == null ? 0 : +q.len;
    if (!(isFinite(sz) && sz >= 0 && sz < 1000)) return bad('용접 크기는 0 이상 1000 미만이어야 합니다 (0 = 쓰지 않음)');
    if (!(isFinite(ln) && ln >= 0 && ln < 100000)) return bad('용접 길이는 0 이상이어야 합니다 (0 = 쓰지 않음)');
    const LR = 20, dir = pax > ax + 0.5 ? -1 : 1;
    ax = Math.max(M + (dir < 0 ? LR + 2 : 6), Math.min(SW - M - (dir > 0 ? LR + 2 : 6), ax)); ay = Math.max(M + 7, Math.min(SH - M - 7, ay));
    const xe = ax + dir * LR, sx = ax + dir * 9.5;
    out.thin.push([ax, ay, xe, ay]);
    if (Math.hypot(pax - ax, pay - ay) > 0.8) arrowAt(ax, ay, pax, pay, true);
    const glyph = sg => { const L = (x0, y0, x1, y1) => out.thin.push([sx + x0, ay + sg * y0, sx + x1, ay + sg * y1]);
      switch (q.type) {
        case 'fillet': L(-1.6, 0, -1.6, 3.2); L(-1.6, 3.2, 1.6, 0); break;
        case 'square': L(-0.8, 0, -0.8, 3); L(0.8, 0, 0.8, 3); break;
        case 'v': L(-1.8, 3, 0, 0); L(0, 0, 1.8, 3); break;
        case 'bevel': L(-1.2, 0, -1.2, 3); L(-1.2, 0, 1.6, 3); break;
      }
      const yT = sg > 0 ? ay + 3.1 : ay - 0.9;
      if (sz > 0) out.text.push({ x: sx - 2.4, y: yT, s: 2.5, t: nfmt(sz), a: 'end' });
      if (ln > 0) out.text.push({ x: sx + 2.4, y: yT, s: 2.5, t: nfmt(ln), a: 'start' });
    };
    if (S[0] !== 'other') glyph(1); if (S[0] !== 'arrow') glyph(-1);
    if (q.around) circ0(ax, ay, 1.3, 24);
    if (q.field) { out.thin.push([ax, ay, ax, ay - 4.5]); out.fill.push([ax, ay - 4.5, ax, ay - 2.9, ax + dir * 2.4, ay - 3.7]); }
    usym.push({ n, k: 'weld', view: q.view, tip: [+ax.toFixed(3), +ay.toFixed(3)], label: `${T[1]} · ${S[1]}${sz > 0 ? ' ' + nfmt(sz) : ''}${ln > 0 ? ' × ' + nfmt(ln) : ''}${q.around ? ' · 온 둘레' : ''}${q.field ? ' · 현장' : ''}`, box: [Math.min(ax, xe), ay - 5, Math.max(ax, xe), ay + 4].map(v => +v.toFixed(3)) });
  });
  // 빈 자리 찾기 (구멍 표·풍선): 선·글자·투상도·표제란이 차지한 칸
  const tbx0 = SW - M - 180, tby0 = SH - M - 28, nBom = Math.min(8, info.parts.length), bomTop = nBom ? tby0 - 6 * (nBom + (info.parts.length > nBom ? 1 : 0) + 1) : tby0;
  const noGo = [];
  const occGrid = () => {
    const occ = new Uint8Array(SW * SH);
    const mark = (x0, y0, x1, y1) => { const a = Math.max(0, Math.floor(Math.min(x0, x1))), b = Math.min(SW - 1, Math.floor(Math.max(x0, x1))), c = Math.max(0, Math.floor(Math.min(y0, y1))), d = Math.min(SH - 1, Math.floor(Math.max(y0, y1))); for (let y = c; y <= d; y++) occ.fill(1, y * SW + a, y * SW + b + 1); };
    const markSeg = q => { const n = Math.ceil(Math.hypot(q[2] - q[0], q[3] - q[1])) + 1; for (let i = 0; i <= n; i++) { const x = Math.floor(q[0] + (q[2] - q[0]) * i / n), y = Math.floor(q[1] + (q[3] - q[1]) * i / n); if (x >= 0 && y >= 0 && x < SW && y < SH) occ[y * SW + x] = 1; } };
    for (const k of ['vis', 'hid', 'thin', 'center', 'hatch']) out[k].forEach(markSeg);
    for (const t of out.text) { const w = tw(t.t) * t.s / 3, h = t.s; if (t.rot) mark(t.x - h, t.y - w / 2, t.x + 0.3 * h, t.y + w / 2); else { const x0 = t.a === 'middle' ? t.x - w / 2 : t.x; mark(x0, t.y - h, x0 + w, t.y + 0.3 * h); } }
    for (const k in place) { const p = place[k]; mark(p.ox - 1, p.oy - 1, p.ox + (p.bb.x1 - p.bb.x0) * p.s + 1, p.oy + (p.bb.y1 - p.bb.y0) * p.s + 1); }
    mark(tbx0 - 2, bomTop - 2, SW, SH); mark(M, SH - M - 7, SW, SH); for (const r of noGo) mark(r[0], r[1], r[2], r[3]);
    const W1 = SW + 1, sat = new Int32Array(W1 * (SH + 1));
    for (let y = 0; y < SH; y++) { let run = 0; for (let x = 0; x < SW; x++) { run += occ[y * SW + x]; sat[(y + 1) * W1 + x + 1] = sat[y * W1 + x + 1] + run; } }
    return (x0, y0, x1, y1) => { if (x0 < M + 1 || y0 < M + 1 || x1 > SW - M - 1 || y1 > SH - M - 1) return false; const a = Math.floor(x0), b = Math.min(SW, Math.floor(x1) + 1), c = Math.floor(y0), d = Math.min(SH, Math.floor(y1) + 1); return sat[d * W1 + b] - sat[c * W1 + b] - sat[d * W1 + a] + sat[c * W1 + a] === 0; };
  };
  // 구멍 표: 고른 투상도의 구멍마다 A1, A2… (위 → 아래, 왼쪽 → 오른쪽) — 투상도에는 번호만, 표에 X·Y(투상도 왼쪽 아래 모서리 기준)·크기
  const htab = [];
  if (HT && !htabErr) {
    const p = place[HT], bb = p.bb, Hs = feats[HT].holes.filter(h => !h.boss).sort((a, b) => (Math.round((b.y - a.y) * 100) || Math.round((a.x - b.x) * 100)));
    {
      const MAXR = 30, shown = Hs.slice(0, MAXR);
      shown.forEach((h, i) => { const L = 'A' + (i + 1), [cx, cy] = tx(p, h.x, h.y), rp = h.r * s; out.text.push({ x: cx + rp * 0.72 + 0.6, y: cy - rp * 0.72 - 0.6, s: 2.6, t: L, a: 'start' }); htab.push({ label: L, x: +(h.x - bb.x0).toFixed(4), y: +(h.y - bb.y0).toFixed(4), d: +(h.r * 2).toFixed(4), lines: h.lines.slice() }); });
      const rows = shown.map((h, i) => ['A' + (i + 1), fmt(h.x - bb.x0), fmt(h.y - bb.y0), h.lines.join(' · ')]), head = ['구멍', 'X', 'Y', '크기'], more = Hs.length > MAXR ? `외 ${Hs.length - MAXR}개` : '';
      const S3 = 2.5, cap = `구멍 표 · 기준 ${DRAW_VIEWS[HT].label} 왼쪽 아래 모서리`, cw = [0, 1, 2, 3].map(j => Math.max(tw(head[j]), ...rows.map(r => tw(r[j]))) * S3 / 3 + 3); cw[3] += Math.max(0, tw(cap) * 2.6 / 3 + 1 - cw.reduce((a, b) => a + b, 0)); const W = cw.reduce((a, b) => a + b, 0), RH = 4.6, nR = rows.length + 1 + (more ? 1 : 0), H = RH * nR + 5;
      const free = occGrid(); let best = null;
      for (let y0 = M + 2; y0 + H <= SH - M - 2; y0 += 1) for (let x0 = M + 2; x0 + W <= SW - M - 2; x0 += 1) {
        const dd = (SW - M - 2 - (x0 + W)) ** 2 + (bomTop - 3 - (y0 + H)) ** 2; if (best && dd >= best.dd) continue;
        if (free(x0 - 1.5, y0 - 1.5, x0 + W + 1.5, y0 + H + 1.5)) best = { x0, y0, dd };
      }
      if (!best) { htabErr = '구멍 표를 놓을 빈 자리가 없습니다 — 등각도나 단면도를 끄세요'; out.text.length -= shown.length; htab.length = 0; }
      else {
        const { x0, y0 } = best, x1 = x0 + W;
        out.text.push({ x: x0, y: y0 + 3.2, s: 2.6, t: cap, a: 'start', muted: true });
        const t0 = y0 + 5, yb = t0 + RH * nR;
        out.thin.push([x0, t0, x1, t0], [x0, yb, x1, yb], [x0, t0, x0, yb], [x1, t0, x1, yb]);
        let cx = x0; for (let j = 0; j < 3; j++) { cx += cw[j]; out.thin.push([cx, t0, cx, t0 + RH * (rows.length + 1)]); }
        const row = (vals, i, muted) => { let x = x0; vals.forEach((v, j) => { const num = j === 1 || j === 2; if (v !== '') out.text.push({ x: num ? x + cw[j] - 1.5 : x + 1.5, y: t0 + RH * i + 3.3, s: S3, t: v, a: num ? 'end' : 'start', muted }); x += cw[j]; }); if (i) out.thin.push([x0, t0 + RH * i, x1, t0 + RH * i]); };
        row(head, 0, true); rows.forEach((r, i) => row(r, i + 1, false)); if (more) row([more, '', '', ''], rows.length + 1, true);
        noGo.push([x0 - 1, y0 - 1, x1 + 1, yb + 1]);
      }
    }
  }
  // 부품 번호 풍선: 바디마다 부품표 번호 (같은 번호는 하나만) — 보이는 면 위 점 + 지시선 + 원 안 번호
  const BV = info.balloons ? (info.balloons === true ? 'iso' : info.balloons) : null, balloons = []; let balErr = '';
  if (BV) {
    const bk = !['iso', 'front', 'top', 'right'].includes(BV) ? null : BV === 'iso' && !place.iso ? 'front' : BV;
    if (!bk) balErr = "풍선 투상은 'iso', 'front', 'top', 'right' 중 하나여야 합니다";
    else {
      const p = place[bk], V = DRAW_VIEWS[bk], ray = new THREE.Ray(), eps = scale * 1e-4, minHit = scale * 4e-3, A = V3(), B = V3(), C = V3(), Nn = V3(), M3 = V3();
      const vb = { x0: p.ox, y0: p.oy, x1: p.ox + (p.bb.x1 - p.bb.x0) * p.s, y1: p.oy + (p.bb.y1 - p.bb.y0) * p.s }, vcx = (vb.x0 + vb.x1) / 2, vcy = (vb.y0 + vb.y1) / 2;
      const done = new Set(), anchors = [];
      items.forEach((it, idx) => {
        const no = it.no == null ? idx + 1 : it.no; if (done.has(no)) return;
        const pa = it.geom.attributes.position, ix = it.geom.index, nt = ix ? ix.count / 3 : pa.count / 3, step = Math.max(1, Math.floor(nt / 4000)), pts = [];
        for (let t = 0; t < nt; t += step) {
          const g = k => ix ? ix.getX(t * 3 + k) : t * 3 + k; A.fromBufferAttribute(pa, g(0)); B.fromBufferAttribute(pa, g(1)); C.fromBufferAttribute(pa, g(2));
          Nn.subVectors(B, A).cross(M3.subVectors(C, A)); const ar = Nn.length() / 2; if (ar < 1e-12) continue; Nn.normalize(); if (Nn.dot(V.d) < 0.15) continue;
          M3.copy(A).add(B).add(C).multiplyScalar(1 / 3); ray.origin.copy(M3).addScaledVector(V.d, eps); ray.direction.copy(V.d);
          const hit = bvh.raycastFirst(ray, THREE.DoubleSide); if (hit && hit.distance > minHit) continue;
          pts.push({ x: M3.dot(V.u), y: M3.dot(V.v), a: ar });
        }
        if (!pts.length) return;
        let sa = 0, mx = 0, my = 0; for (const q of pts) { sa += q.a; mx += q.x * q.a; my += q.y * q.a; } mx /= sa; my /= sa;
        const q = pts.reduce((b, c) => ((c.x - mx) ** 2 + (c.y - my) ** 2 < (b.x - mx) ** 2 + (b.y - my) ** 2 ? c : b));
        done.add(no); const [ax, ay] = tx(p, q.x, q.y); anchors.push({ no, name: it.name || '', ax, ay, mx: q.x, my: q.y });
      });
      if (!anchors.length) balErr = '풍선을 달 보이는 바디가 없습니다';
      // 투상도 가운데에서 바깥쪽 방향으로 — 각도 순으로 놓고 서로·글자와 겹치지 않게 조금씩 돌림
      const R = 3.6, free = occGrid(), placed = [];
      anchors.sort((a, b) => Math.atan2(a.ay - vcy, a.ax - vcx) - Math.atan2(b.ay - vcy, b.ax - vcx));
      for (const a of anchors) {
        let th0 = Math.atan2(a.ay - vcy, a.ax - vcx); if (Math.hypot(a.ax - vcx, a.ay - vcy) < 1e-6) th0 = -Math.PI / 4;
        let best = null;
        for (let k = 0; k < 36; k++) {
          const th = th0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 18, dx = Math.cos(th), dy = Math.sin(th);
          const tE = Math.min(dx > 1e-9 ? (vb.x1 - a.ax) / dx : dx < -1e-9 ? (vb.x0 - a.ax) / dx : 1e9, dy > 1e-9 ? (vb.y1 - a.ay) / dy : dy < -1e-9 ? (vb.y0 - a.ay) / dy : 1e9);
          for (const extra of [7, 11, 16]) {
            const bx = a.ax + dx * (Math.max(0, tE) + extra), by = a.ay + dy * (Math.max(0, tE) + extra);
            if (placed.some(o => Math.hypot(o.bx - bx, o.by - by) < 2 * R + 1.2)) continue;
            const ok = free(bx - R - 0.5, by - R - 0.5, bx + R + 0.5, by + R + 0.5), cost = k * 1 + extra * 0.3 + (ok ? 0 : 1000);
            if (!best || cost < best.cost) best = { bx, by, cost };
            if (ok) break;
          }
          if (best && best.cost < 1000 && k > 3) break;
        }
        const { bx, by } = best, L = Math.hypot(bx - a.ax, by - a.ay) || 1, ux = (bx - a.ax) / L, uy = (by - a.ay) / L;
        circ0(bx, by, R, 40); out.thin.push([a.ax, a.ay, bx - ux * R, by - uy * R]);
        const dr = 0.55; out.fill.push([a.ax - dr, a.ay - dr, a.ax + dr, a.ay - dr, a.ax + dr, a.ay + dr], [a.ax - dr, a.ay - dr, a.ax + dr, a.ay + dr, a.ax - dr, a.ay + dr]);
        out.text.push({ x: bx, y: by + 1.25, s: 3.4, t: String(a.no), a: 'middle' });
        placed.push({ bx, by }); balloons.push({ no: a.no, name: a.name, view: bk, at: [+a.mx.toFixed(4), +a.my.toFixed(4)], pos: [+bx.toFixed(3), +by.toFixed(3)] });
      }
      balloons.sort((a, b) => a.no - b.no);
      if (bk !== BV && !balErr) balErr = '등각도가 꺼져 있어 풍선을 정면도에 달았습니다';
    }
  }
  // 클릭으로 치수 점을 고를 때 붙을 자리: 투상도마다 선 끝점 + 원 중심 (모델 좌표 [x, y, …])
  const snaps = {};
  for (const k of ['front', 'top', 'right', 'sec']) {
    if (!place[k]) continue;
    const V = views[k], seen = new Set(), arr = [], q = scale * 1e-5;
    const add = (x, y) => { const key = Math.round(x / q) + ',' + Math.round(y / q); if (seen.has(key) || arr.length >= 40000) return; seen.add(key); arr.push(+x.toFixed(5), +y.toFixed(5)); };
    for (const l of V.vis.concat(V.hid || [], V.cut || [])) { add(l[0], l[1]); add(l[2], l[3]); }
    if (feats[k]) for (const h of feats[k].holes.concat(feats[k].arcs)) add(h.x, h.y);
    snaps[k === 'sec' ? 'section' : k] = arr;
  }

  // 테두리 · 표제란 · 부품표
  const frame =[[M, M, SW - M, M], [SW - M, M, SW - M, SH - M], [SW - M, SH - M, M, SH - M], [M, SH - M, M, M]];
  const tbx = SW - M - 180, tby = SH - M - 28;
  const tbl = [[tbx, tby, SW - M, tby], [tbx, tby, tbx, SH - M], [tbx, tby + 14, SW - M, tby + 14], [tbx + 60, tby, tbx + 60, SH - M], [tbx + 100, tby, tbx + 100, SH - M], [tbx + 140, tby, tbx + 140, SH - M]];
  const cellT = (x, y, label, val) => { out.text.push({ x: x + 2, y: y + 4.2, s: 2.2, t: label, a: 'start', muted: true }); out.text.push({ x: x + 2, y: y + 11, s: 3.4, t: val, a: 'start' }); };
  cellT(tbx, tby, '도면명', info.title || 'Draftline 모델'); cellT(tbx + 60, tby, '척도', scaleLabel(s)); cellT(tbx + 100, tby, '투상법', '3각법'); cellT(tbx + 140, tby, '단위', 'mm');
  cellT(tbx, tby + 14, '작성', 'Draftline'); cellT(tbx + 60, tby + 14, '날짜', info.date || ''); cellT(tbx + 100, tby + 14, '부품 수', String(info.parts.reduce((n, p) => n + p.qty, 0))); cellT(tbx + 140, tby + 14, '크기', `${fmt(size.x)}×${fmt(size.y)}×${fmt(size.z)}`);
  // 부품표 (표제란 위로 쌓음)
  const rows = info.parts.slice(0, 8), rh = 6, cols = [0, 12, 72, 112, 132, 180];
  let py = tby - rh;
  const prow = (vals, head) => { for (let i = 0; i < 5; i++) out.text.push({ x: tbx + cols[i] + 1.5, y: py + 4.3, s: 2.6, t: vals[i], a: 'start', muted: head }); tbl.push([tbx, py, SW - M, py]); for (const c of cols.slice(1, 5)) tbl.push([tbx + c, py, tbx + c, py + rh]); py -= rh; };
  if (rows.length) {
    if (info.parts.length > rows.length) prow(['…', `외 ${info.parts.length - rows.length}종`, '', '', ''], true);
    for (let i = rows.length - 1; i >= 0; i--) { const p = rows[i]; prow([String(p.no), p.name, p.mat, String(p.qty), p.mass], false); }
    prow(['번호', '부품명', '재질', '수량', '질량 (g)'], true);
    tbl.push([tbx, py + rh, tbx, tby]);
  }
  out.text.push({ x: M + 4, y: SH - M - 4, s: 2.6, t: (info.hidden ? '굵은 실선: 보이는 선 · 파선: 숨은 선' : '굵은 실선: 보이는 선') + ' · 일점쇄선: 중심선 · 치수 단위 mm · 위치 치수는 왼쪽·아래 모서리 기준' + (sec ? ' · 빗금: 단면 A-A의 자른 면' : ''), a: 'start', muted: true });

  // 상세도 (부분 확대): 투상도의 원 안을 k배로 키워 빈 자리에 — 원과 글자(B, C, D)는 원래 투상도에
  const details = [], zl = [].concat(info.zoom || []).filter(Boolean).slice(0, 3);
  let zoomErr = '';
  if (zl.length) {
    const occ = new Uint8Array(SW * SH);
    const mark = (x0, y0, x1, y1) => { const a = Math.max(0, Math.floor(Math.min(x0, x1))), b = Math.min(SW - 1, Math.floor(Math.max(x0, x1))), c = Math.max(0, Math.floor(Math.min(y0, y1))), d = Math.min(SH - 1, Math.floor(Math.max(y0, y1))); for (let y = c; y <= d; y++) occ.fill(1, y * SW + a, y * SW + b + 1); };
    const markSeg = q => { const n = Math.ceil(Math.hypot(q[2] - q[0], q[3] - q[1])) + 1; for (let i = 0; i <= n; i++) { const x = Math.floor(q[0] + (q[2] - q[0]) * i / n), y = Math.floor(q[1] + (q[3] - q[1]) * i / n); if (x >= 0 && y >= 0 && x < SW && y < SH) occ[y * SW + x] = 1; } };
    const markText = t => { const w = tw(t.t) * t.s / 3, h = t.s; if (t.rot) mark(t.x - h, t.y - w / 2, t.x + 0.3 * h, t.y + w / 2); else { const x0 = t.a === 'middle' ? t.x - w / 2 : t.x; mark(x0, t.y - h, x0 + w, t.y + 0.3 * h); } };
    for (const k of ['vis', 'hid', 'thin', 'center', 'hatch']) out[k].forEach(markSeg);
    out.text.forEach(markText);
    for (const k in place) { const p = place[k]; mark(p.ox - 1, p.oy - 1, p.ox + (p.bb.x1 - p.bb.x0) * p.s + 1, p.oy + (p.bb.y1 - p.bb.y0) * p.s + 1); }
    mark(tbx - 2, py - 2, SW, SH); for (const r of noGo) mark(r[0], r[1], r[2], r[3]);
    // 합 표 (빈 사각형 검사를 상수 시간에)
    const W1 = SW + 1, sat = new Int32Array(W1 * (SH + 1));
    const build = () => { for (let y = 0; y < SH; y++) { let run = 0; for (let x = 0; x < SW; x++) { run += occ[y * SW + x]; sat[(y + 1) * W1 + x + 1] = sat[y * W1 + x + 1] + run; } } };
    const free = (x0, y0, x1, y1) => { const a = Math.max(0, Math.floor(x0)), b = Math.min(SW, Math.floor(x1) + 1), c = Math.max(0, Math.floor(y0)), d = Math.min(SH, Math.floor(y1) + 1); return sat[d * W1 + b] - sat[c * W1 + b] - sat[d * W1 + a] + sat[c * W1 + a] === 0; };
    // 선분을 원 안쪽만 남기기
    const clipC = (l, cx, cy, r) => {
      const dx = l[2] - l[0], dy = l[3] - l[1], fx = l[0] - cx, fy = l[1] - cy, A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r * r;
      if (A < 1e-18) return C <= 0 ? l : null;
      const D = B * B - 4 * A * C; if (D <= 0) return null;
      const sq = Math.sqrt(D), t0 = Math.max(0, (-B - sq) / (2 * A)), t1 = Math.min(1, (-B + sq) / (2 * A));
      return t1 - t0 > 1e-9 ? [l[0] + dx * t0, l[1] + dy * t0, l[0] + dx * t1, l[1] + dy * t1] : null;
    };
    const circ = (cx, cy, R, n = 96) => { for (let i = 0; i < n; i++) { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI; out.thin.push([cx + R * Math.cos(a0), cy + R * Math.sin(a0), cx + R * Math.cos(a1), cy + R * Math.sin(a1)]); } };
    zl.forEach((z, zi) => {
      if (zoomErr) return;
      const L = 'BCD'[zi], vk = z.view === 'section' ? 'sec' : z.view || 'front', x = +z.x, y = +z.y, r = +z.r, k = +(z.k == null ? 2 : z.k);
      const p = place[vk];
      if (!['front', 'top', 'right', 'sec'].includes(vk)) { zoomErr = `상세도 ${L}: 투상은 'front', 'top', 'right', 'section' 중 하나여야 합니다`; return; }
      if (!p) { zoomErr = `상세도 ${L}: 단면도 A-A를 켜야 단면을 확대할 수 있습니다`; return; }
      if (!isFinite(x) || !isFinite(y)) { zoomErr = `상세도 ${L}: 중심 X·Y는 숫자여야 합니다`; return; }
      if (!(r > 0)) { zoomErr = `상세도 ${L}: 반지름은 0보다 커야 합니다`; return; }
      if (!(k > 1 && k <= 50)) { zoomErr = `상세도 ${L}: 배율은 1보다 크고 50 이하여야 합니다`; return; }
      const V = views[vk], vis = [], hid = [], hat = [];
      for (const l of vk === 'sec' ? V.vis.concat(V.cut) : V.vis) { const c = clipC(l, x, y, r); if (c) vis.push(c); }
      for (const l of V.hid || []) { const c = clipC(l, x, y, r); if (c) hid.push(c); }
      if (vk === 'sec') sec.cuts.forEach((c, i) => { for (const l of hatchFill(c, i % 2 ? 135 : 45, (2 + (i % 3) * 0.6) / (s * k))) { const q = clipC(l, x, y, r); if (q) hat.push(q); } });
      if (!vis.length && !hid.length) { zoomErr = `상세도 ${L}: 원 안에 선이 없습니다 — 중심이나 반지름을 바꾸세요`; return; }
      const R = r * s * k, pr = r * s, [pcx, pcy] = tx(p, x, y), pad = 3, lab = 8;
      if (2 * R + 2 * pad > SH - 2 * M - lab) { zoomErr = `상세도 ${L}: 확대한 원이 종이보다 큽니다 — 반지름이나 배율을 줄이세요`; return; }
      // 원래 투상도: 가는 원 + 글자 B (원 바깥 대각선 네 자리 중 비어 있는 곳, 없으면 오른쪽 위) — 상세도 자리를 찾기 전에 차지
      build();
      let lt = null;
      for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) { const q = { x: pcx + sx * (pr * 0.72 + 2.6), y: pcy + sy * (pr * 0.72 + 1.2) + 1.6, s: 3.4, t: L, a: 'middle' }; if (free(q.x - 1.6, q.y - 3.6, q.x + 1.6, q.y + 0.8)) { lt = q; break; } }
      lt = lt || { x: pcx + pr * 0.72 + 2.6, y: pcy - pr * 0.72 + 0.4, s: 3.4, t: L, a: 'middle' }; out.text.push(lt);
      const n0 = out.thin.length; circ(pcx, pcy, pr, 72); for (let i = n0; i < out.thin.length; i++) markSeg(out.thin[i]);
      markText(lt);
      let best = null; build();
      for (let cy = M + pad + R + 1; cy <= SH - M - pad - lab - R - 1; cy += 2) for (let cx = M + pad + R + 1; cx <= SW - M - pad - R - 1; cx += 2) {
        const dd = (cx - pcx) ** 2 + (cy - pcy) ** 2; if (best && dd >= best.dd) continue;
        if (free(cx - R - pad, cy - R - pad, cx + R + pad, cy + R + pad + lab)) best = { cx, cy, dd };
      }
      if (!best) { out.text.pop(); out.thin.length = n0; zoomErr = `상세도 ${L}: 놓을 빈 자리가 없습니다 — 반지름이나 배율을 줄이거나 등각도를 끄세요`; return; }
      const { cx, cy } = best, T = l => [cx + (l[0] - x) * s * k, cy - (l[1] - y) * s * k, cx + (l[2] - x) * s * k, cy - (l[3] - y) * s * k];
      // 상세도
      vis.forEach(l => out.vis.push(T(l))); hid.forEach(l => out.hid.push(T(l))); hat.forEach(l => out.hatch.push(T(l)));
      circ(cx, cy, R);
      const label = { x: cx, y: cy + R + 6, s: 3, t: `상세 ${L} (${scaleLabel(s * k)})`, a: 'middle' }; out.text.push(label);
      mark(cx - R - pad, cy - R - pad, cx + R + pad, cy + R + pad + lab);
      details.push({ label: L, view: vk === 'sec' ? 'section' : vk, x, y, r, k, scale: scaleLabel(s * k), cx: +cx.toFixed(3), cy: +cy.toFixed(3), R: +R.toFixed(3), pcx: +pcx.toFixed(3), pcy: +pcy.toFixed(3), pr: +pr.toFixed(3), lines: vis.length + hid.length, hatch: hat.length });
    });
  }
  // 투상도 자리 (도면 클릭 → 모델 좌표)
  const vrects = {};
  for (const k of ['front', 'top', 'right', 'sec']) if (place[k]) { const p = place[k]; vrects[k === 'sec' ? 'section' : k] = { ox: p.ox, oy: p.oy, x0: p.bb.x0, y0: p.bb.y0, x1: p.bb.x1, y1: p.bb.y1, s: p.s }; }

  return { svg: toSVG(out, frame, tbl, SW, SH), dxf: toDXF(out, frame, tbl, SH), scale: scaleLabel(s), counts: { vis: out.vis.length, hid: out.hid.length, notes: nHoleNotes, hatch: nHatch, cut: sec ? sec.cut.length : 0 }, sy: sec ? sec.y : null, details, zoomErr, vrects, dims: udims, dimErr, gdt: ugdt, gdtErr, syms: usym, symErr, snaps, htab, htabErr, balloons, balErr };
}
function arrowLine(out, x0, y0, x1, y1) {
  out.thin.push([x0, y0, x1, y1]);
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, ah = Math.min(2.5, L / 3), aw = ah * 0.3;
  for (const [x, y, sx] of [[x0, y0, 1], [x1, y1, -1]]) { const bx = x + ux * ah * sx, by = y + uy * ah * sx; out.thin.push([x, y, bx - uy * aw, by + ux * aw], [x, y, bx + uy * aw, by - ux * aw]); }
}
function toSVG(o, frame, tbl, SW, SH) {
  const r = v => +v.toFixed(3), L = s => `M${r(s[0])} ${r(s[1])}L${r(s[2])} ${r(s[3])}`;
  let h = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SW} ${SH}" width="${SW}mm" height="${SH}mm" font-family="'IBM Plex Sans KR','Noto Sans KR',sans-serif">`;
  h += `<rect width="${SW}" height="${SH}" fill="#fff"/>`;
  h += `<path d="${frame.map(L).join('')}" stroke="#111" stroke-width="0.7" fill="none"/>`;
  h += `<path d="${tbl.map(L).join('')}" stroke="#111" stroke-width="0.35" fill="none"/>`;
  if (o.hid.length) h += `<path d="${o.hid.map(L).join('')}" stroke="#333" stroke-width="0.25" stroke-dasharray="1.6 0.8" fill="none" stroke-linecap="butt"/>`;
  if (o.hatch && o.hatch.length) h += `<path d="${o.hatch.map(L).join('')}" stroke="#555" stroke-width="0.13" fill="none"/>`;
  h += `<path d="${o.vis.map(L).join('')}" stroke="#111" stroke-width="0.5" fill="none" stroke-linecap="round"/>`;
  if (o.center.length) h += `<path d="${o.center.map(L).join('')}" stroke="#2f7d6d" stroke-width="0.18" stroke-dasharray="4 0.8 0.8 0.8" fill="none"/>`;
  h += `<path d="${o.thin.map(L).join('')}" stroke="#2456a6" stroke-width="0.18" fill="none"/>`;
  if (o.fill && o.fill.length) h += `<path d="${o.fill.map(f => `M${r(f[0])} ${r(f[1])}L${r(f[2])} ${r(f[3])}L${r(f[4])} ${r(f[5])}Z`).join('')}" fill="#2456a6" stroke="#2456a6" stroke-width="0.18"/>`;
  for (const t of o.text) h += `<text x="${r(t.x)}" y="${r(t.y)}" font-size="${t.s}" text-anchor="${t.a}" fill="${t.muted ? '#666' : '#111'}"${t.rot ? ` transform="rotate(${t.rot} ${r(t.x)} ${r(t.y)})"` : ''}>${escX(t.t)}</text>`;
  return h + `</svg>`;
}
function toDXF(o, frame, tbl, SH) {
  const out = [], g = (c, v) => { out.push(String(c)); out.push(typeof v === 'number' ? String(+v.toFixed(4)) : v); };
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 3);
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
  g(0, 'LTYPE'); g(2, 'HIDDEN'); g(70, 0); g(3, '_ _ _ _'); g(72, 65); g(73, 2); g(40, 2.4); g(49, 1.6); g(49, -0.8);
  g(0, 'LTYPE'); g(2, 'CENTER'); g(70, 0); g(3, '____ _ ____'); g(72, 65); g(73, 4); g(40, 6.4); g(49, 4); g(49, -0.8); g(49, 0.8); g(49, -0.8);
  g(0, 'ENDTAB'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, 6);
  for (const [n, c, lt] of [['VISIBLE', 7, 'CONTINUOUS'], ['HIDDEN', 8, 'HIDDEN'], ['CENTER', 4, 'CENTER'], ['DIM', 5, 'CONTINUOUS'], ['BORDER', 7, 'CONTINUOUS'], ['HATCH', 8, 'CONTINUOUS']]) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, lt); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  const line = (s, layer) => { g(0, 'LINE'); g(8, layer); g(10, s[0]); g(20, SH - s[1]); g(30, 0); g(11, s[2]); g(21, SH - s[3]); g(31, 0); };
  frame.forEach(s => line(s, 'BORDER')); tbl.forEach(s => line(s, 'BORDER'));
  o.vis.forEach(s => line(s, 'VISIBLE')); o.hid.forEach(s => line(s, 'HIDDEN')); o.center.forEach(s => line(s, 'CENTER')); o.thin.forEach(s => line(s, 'DIM')); (o.hatch || []).forEach(s => line(s, 'HATCH'));
  for (const f of o.fill || []) { g(0, 'SOLID'); g(8, 'DIM'); g(10, f[0]); g(20, SH - f[1]); g(30, 0); g(11, f[2]); g(21, SH - f[3]); g(31, 0); g(12, f[4]); g(22, SH - f[5]); g(32, 0); g(13, f[4]); g(23, SH - f[5]); g(33, 0); }
  for (const t of o.text) { const al = t.a === 'middle' ? 1 : t.a === 'end' ? 2 : 0; g(0, 'TEXT'); g(8, 'DIM'); g(10, t.x); g(20, SH - t.y); g(30, 0); g(40, t.s * 0.8); g(1, t.t); if (t.rot) g(50, -t.rot); if (al) { g(72, al); g(11, t.x); g(21, SH - t.y); g(31, 0); } }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\n');
}

// ---------------------------------------------------------------- 3MF (ZIP, 무압축)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zipStore(files /* [{name, data:Uint8Array}] */) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, sz, true); c.setUint32(24, sz, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + sz;
  }
  const cenSize = cen.reduce((n, a) => n + a.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cenSize, true); e.setUint32(16, off, true);
  const all = [...parts, ...cen, new Uint8Array(e.buffer)], buf = new Uint8Array(all.reduce((n, a) => n + a.length, 0));
  let p = 0; for (const a of all) { buf.set(a, p); p += a.length; }
  return buf;
}
export function make3MF(items /* [{name, geom, color}] */) {
  const enc = new TextEncoder();
  let x = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="ko-KR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Application">Draftline</metadata>\n<resources>\n<basematerials id="1">`;
  for (const it of items) x += `<base name="${escX(it.name)}" displaycolor="${(it.color || '#9aa9b5').toUpperCase()}FF"/>`;
  x += `</basematerials>\n`;
  const chunks = [x];
  items.forEach((it, i) => {
    const a = it.geom.attributes.position.array, map = new Map(), vs = [], ts = [];
    const vid = j => { const k = `${a[j].toFixed(5)},${a[j + 1].toFixed(5)},${a[j + 2].toFixed(5)}`; let v = map.get(k); if (v === undefined) { v = vs.length; map.set(k, v); vs.push(`<vertex x="${+a[j].toFixed(5)}" y="${+a[j + 1].toFixed(5)}" z="${+a[j + 2].toFixed(5)}"/>`); } return v; };
    for (let j = 0; j < a.length; j += 9) { const v1 = vid(j), v2 = vid(j + 3), v3 = vid(j + 6); if (v1 !== v2 && v2 !== v3 && v1 !== v3) ts.push(`<triangle v1="${v1}" v2="${v2}" v3="${v3}"/>`); }
    chunks.push(`<object id="${i + 2}" name="${escX(it.name)}" type="model" pid="1" pindex="${i}"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>\n`);
  });
  chunks.push(`</resources>\n<build>${items.map((_, i) => `<item objectid="${i + 2}"/>`).join('')}</build>\n</model>\n`);
  const files = [
    { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`) },
    { name: '_rels/.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`) },
    { name: '3D/3dmodel.model', data: enc.encode(chunks.join('')) },
  ];
  return zipStore(files);
}

// ---------------------------------------------------------------- CNC 2.5D 공구 경로 (포켓·윤곽) + G-code
// 영역 regs = [{outer:[{x,y}…], holes:[[{x,y}…]…]}] (XY, mm). 부호 거리장(안 = +)을 격자에 한 번 계산하고
// 공구 중심이 갈 수 있는 등고선(포켓 = r, r+s, …, 바깥 윤곽 = −r, 안쪽 윤곽 = +r)을 마칭 스퀘어로 뽑음
export const CAM_RAPID = 5000; // 시간 추정용 급속 이송 mm/min
export const CAM_DEF = { op: 'pocket', side: 'out', climb: true, tool: 6, depth: 5, step: 2, over: 50, feed: 600, plunge: 200, rpm: 10000, safe: 5, top: 0, tabs: 0, tabW: 4, tabH: 1.5, entry: 'plunge', ramp: 3, arcs: false, prev: 0,
  gapBy: 'gap', gap: 0.5, scal: 0.02, ang: 0, zig: true, cross: false, rough: false, rl: 0.3, sd: 0,
  hd: 0, cyc: 'drill', peck: 2, dwell: 0, tip: 118, rh: 1, brk: 0.5, dref: 'full', auto: true, can: true,
  strat: 'lines', zs: 0.5, steep: 45, tp: 1, lh: false };
export const CAM_ENTRIES = ['plunge', 'ramp', 'helix'];
export const CAM_STRATS = ['lines', 'water', 'both'];
// 미터 보통 나사 [지름, 피치] — 탭 드릴 = 지름 − 피치
export const CAM_TAPS = [[2, 0.4], [2.5, 0.45], [3, 0.5], [4, 0.7], [5, 0.8], [6, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [24, 3], [30, 3.5], [36, 4]];
export const camTapFit = d => CAM_TAPS.reduce((b, t) => Math.abs(t[0] - t[1] - d) < Math.abs(b[0] - b[1] - d) - 1e-9 ? t : b);
export const camIsTap = o => o.op === 'drill' && o.cyc === 'tap';
export const camHasArcs = o => !!o.arcs && o.op !== 'drill' && (o.op !== 'surf' || o.strat !== 'lines');
const camCutR = o => camIsTap(o) ? Math.max(o.tool * 0.25, (o.tool - 1.0825 * o.tp) / 2) : o.tool / 2; // 시뮬레이션 반지름 (탭은 나사 골 안쪽까지만)
export function camCheck(o) {
  const q = { ...CAM_DEF, ...o };
  for (const k of ['tool', 'depth', 'step', 'over', 'feed', 'plunge', 'rpm', 'safe', 'top', 'tabs', 'tabW', 'tabH', 'ramp', 'gap', 'scal', 'ang', 'rl', 'sd', 'prev', 'hd', 'peck', 'dwell', 'tip', 'rh', 'brk', 'zs', 'steep', 'tp']) { q[k] = +q[k]; if (!isFinite(q[k])) throw new Error(`CNC 설정 ${k}이(가) 숫자가 아닙니다`); }
  if (!(q.tool > 0 && q.tool <= 100)) throw new Error('공구 지름은 0보다 크고 100 mm 이하여야 합니다');
  const surf = q.op === 'surf', drill = q.op === 'drill';
  q.gapBy = q.gapBy === 'scal' ? 'scal' : 'gap'; q.zig = q.zig !== false; q.cross = q.cross === true; q.rough = q.rough === true;
  q.strat = CAM_STRATS.includes(q.strat) ? q.strat : 'lines'; q.lh = q.lh === true;
  if (surf && q.strat !== 'lines') {
    if (!(q.zs >= 0.01 && q.zs <= q.tool)) throw new Error('높이 간격은 0.01 mm 이상, 공구 지름 이하여야 합니다');
    if (!(q.steep >= 0 && q.steep <= 85)) throw new Error('가파른 기준은 0 ~ 85°여야 합니다');
  }
  if (surf) {
    if (q.gapBy === 'gap' && !(q.gap >= 0.01 && q.gap <= q.tool)) throw new Error('줄 간격은 0.01 mm 이상, 공구 지름 이하여야 합니다');
    if (q.gapBy === 'scal' && !(q.scal >= 0.0001 && q.scal <= q.tool / 2)) throw new Error('남는 높이는 0.0001 mm 이상, 공구 반지름 이하여야 합니다');
    if (!(Math.abs(q.ang) <= 360)) throw new Error('줄 방향은 -360 ~ 360°여야 합니다');
    if (!(q.sd >= 0)) throw new Error('가공 깊이는 0 이상이어야 합니다 (0 = 바디 바닥까지)');
    if (q.rough && !(q.rl >= 0 && q.rl <= 20)) throw new Error('황삭 여유는 0 ~ 20 mm여야 합니다');
  }
  q.cyc = ['peck', 'chip', 'tap'].includes(q.cyc) ? q.cyc : 'drill'; q.dref = q.dref === 'tip' ? 'tip' : 'full'; q.auto = q.auto !== false; q.can = q.can !== false;
  if (drill) {
    if (!(q.tip >= 60 && q.tip <= 180)) throw new Error('드릴 끝 각도는 60 ~ 180°여야 합니다');
    if (!(q.hd >= 0)) throw new Error('구멍 지름은 0 이상이어야 합니다 (0 = 모든 구멍)');
    if (q.cyc === 'tap') {
      if (!(q.tp >= 0.1 && q.tp <= q.tool / 2)) throw new Error('나사 피치는 0.1 mm 이상, 탭 지름의 절반 이하여야 합니다');
      if (!(q.rpm >= 1 && q.rpm <= 5000)) throw new Error('탭 회전수는 1 ~ 5000 rpm이어야 합니다');
    }
    if ((q.cyc === 'peck' || q.cyc === 'chip') && !(q.peck >= 0.01)) throw new Error('펙 깊이는 0.01 mm 이상이어야 합니다');
    if (!(q.dwell >= 0 && q.dwell <= 60)) throw new Error('바닥 머묾은 0 ~ 60초여야 합니다');
    if (!(q.rh > 0 && q.rh <= q.safe)) throw new Error('R 높이는 0보다 크고 안전 높이 이하여야 합니다');
    if (!(q.brk >= 0 && q.brk <= 50)) throw new Error('관통 여유는 0 ~ 50 mm여야 합니다');
  }
  if (!surf && !(q.depth > 0 && q.depth <= 500)) throw new Error('절삭 깊이는 0보다 크고 500 mm 이하여야 합니다');
  const mill = !surf && !drill;
  if ((mill || q.rough && surf) && !(q.step > 0)) throw new Error('한 번 깊이는 0보다 커야 합니다');
  if (mill && q.depth / q.step > 500) throw new Error('깊이 단계가 500개를 넘습니다 — 한 번 깊이를 늘리세요');
  if ((mill || q.rough && surf) && !(q.over >= 5 && q.over <= 95)) throw new Error('스텝오버는 5 ~ 95 %여야 합니다');
  if (!(q.feed > 0) || !(q.plunge > 0)) throw new Error('이송 속도는 0보다 커야 합니다');
  if (!(q.rpm >= 0 && q.rpm <= 100000)) throw new Error('회전수는 0 ~ 100000 rpm이어야 합니다');
  if (!(q.safe > 0 && q.safe <= 200)) throw new Error('안전 높이는 0보다 크고 200 mm 이하여야 합니다');
  q.tabs = Math.round(q.tabs); if (!(q.tabs >= 0 && q.tabs <= 20)) throw new Error('탭 개수는 0 ~ 20개여야 합니다');
  if (mill && q.tabs && !(q.tabW > 0 && q.tabH > 0 && q.tabH < q.depth)) throw new Error('탭 폭은 0보다 크고, 탭 높이는 0보다 크고 절삭 깊이보다 작아야 합니다');
  q.entry = CAM_ENTRIES.includes(q.entry) ? q.entry : 'plunge'; q.arcs = q.arcs === true;
  if (mill && q.entry !== 'plunge' && !(q.ramp >= 0.5 && q.ramp <= 45)) throw new Error('램프 각도는 0.5 ~ 45°여야 합니다');
  if (mill && q.op !== 'profile' && q.prev !== 0 && !(q.prev > q.tool && q.prev <= 100)) throw new Error('앞 공구 지름은 이 공구보다 크고 100 mm 이하여야 합니다 (0 = 전체 가공)');
  q.op = surf || drill || q.op === 'profile' ? q.op : 'pocket'; q.side = q.side === 'in' ? 'in' : 'out'; q.climb = q.climb !== false;
  return q;
}
function camLoopArea(L) { let s = 0; for (let i = 0, n = L.length; i < n; i++) { const a = L[i], b = L[(i + 1) % n]; s += a.x * b.y - b.x * a.y; } return s / 2; }
function camPip(p, L) { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; }
// 부호 거리장 격자
export function camField(regs, pad) {
  const loops = []; for (const r of regs) for (const L of [r.outer, ...(r.holes || [])]) if (L && L.length >= 3) loops.push(L);
  if (!loops.length) throw new Error('가공할 닫힌 윤곽이 없습니다');
  let S = 0; for (const L of loops) S += L.length;
  const ax = new Float64Array(S), ay = new Float64Array(S), dx = new Float64Array(S), dy = new Float64Array(S), il = new Float64Array(S);
  let k = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const L of loops) for (let i = 0; i < L.length; i++) {
    const a = L[i], b = L[(i + 1) % L.length]; ax[k] = a.x; ay[k] = a.y; dx[k] = b.x - a.x; dy[k] = b.y - a.y; const l2 = dx[k] * dx[k] + dy[k] * dy[k]; il[k] = l2 > 0 ? 1 / l2 : 0; k++;
    x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y);
  }
  const maxN = Math.max(20000, Math.min(250000, 6e7 / S));
  const W0 = x1 - x0, H0 = y1 - y0; if (!(W0 > 0 && H0 > 0)) throw new Error('윤곽 크기가 0입니다');
  let cell = Math.max(Math.sqrt((W0 + 2 * pad) * (H0 + 2 * pad) / maxN), Math.max(W0, H0) * 2e-4);
  for (let it = 0; it < 4; it++) { const p = pad + 3 * cell; const c2 = Math.max(Math.sqrt((W0 + 2 * p) * (H0 + 2 * p) / maxN), Math.max(W0, H0) * 2e-4); if (Math.abs(c2 - cell) < 1e-9) break; cell = c2; }
  const p = pad + 3 * cell, gx = x0 - p, gy = y0 - p, nx = Math.ceil((W0 + 2 * p) / cell) + 1, ny = Math.ceil((H0 + 2 * p) / cell) + 1;
  const f = new Float32Array(nx * ny), ins = new Uint8Array(nx * ny), xs = [];
  for (let j = 0; j < ny; j++) { // 안쪽: 영역마다 짝수-홀수 → 합집합
    const y = gy + j * cell;
    for (const r of regs) {
      xs.length = 0;
      for (const L of [r.outer, ...(r.holes || [])]) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y)); }
      xs.sort((u, v) => u - v);
      for (let m = 0; m + 1 < xs.length; m += 2) { const i0 = Math.max(0, Math.ceil((xs[m] - gx) / cell)), i1 = Math.min(nx - 1, Math.floor((xs[m + 1] - gx) / cell)); for (let i = i0; i <= i1; i++) ins[j * nx + i] = 1; }
    }
  }
  for (let j = 0; j < ny; j++) {
    const y = gy + j * cell;
    for (let i = 0; i < nx; i++) {
      const x = gx + i * cell; let best = Infinity;
      for (let s = 0; s < S; s++) {
        const px = x - ax[s], py = y - ay[s]; let t = (px * dx[s] + py * dy[s]) * il[s]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - t * dx[s], ey = py - t * dy[s], d = ex * ex + ey * ey; if (d < best) best = d;
      }
      const d = Math.sqrt(best); f[j * nx + i] = ins[j * nx + i] ? d : -d;
    }
  }
  let max = -Infinity; for (let i = 0; i < f.length; i++) if (f[i] > max) max = f[i];
  const at = (x, y) => { // 쌍선형 보간
    const u = (x - gx) / cell, v = (y - gy) / cell, i = Math.max(0, Math.min(nx - 2, Math.floor(u))), j = Math.max(0, Math.min(ny - 2, Math.floor(v))), s = u - i, t = v - j;
    return (f[j * nx + i] * (1 - s) + f[j * nx + i + 1] * s) * (1 - t) + (f[(j + 1) * nx + i] * (1 - s) + f[(j + 1) * nx + i + 1] * s) * t;
  };
  const area = regs.reduce((s, r) => s + Math.abs(camLoopArea(r.outer)) - (r.holes || []).reduce((h, L) => h + Math.abs(camLoopArea(L)), 0), 0);
  return { gx, gy, cell, nx, ny, f, max, at, area, segs: S, box: [x0, y0, x1, y1] };
}
// 등고선 (닫힌 고리만)
function camSimplify(P, tol) { // 닫힌 고리 Douglas–Peucker
  if (P.length < 4) return P;
  let far = 0, fd = -1; for (let i = 1; i < P.length; i++) { const d = (P[i].x - P[0].x) ** 2 + (P[i].y - P[0].y) ** 2; if (d > fd) { fd = d; far = i; } }
  const dp = (A) => {
    const keep = new Uint8Array(A.length); keep[0] = keep[A.length - 1] = 1; const st = [[0, A.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let mi = -1, md = tol;
      const ux = A[b].x - A[a].x, uy = A[b].y - A[a].y, l = Math.hypot(ux, uy);
      for (let i = a + 1; i < b; i++) { const d = l > 1e-12 ? Math.abs((A[i].x - A[a].x) * uy - (A[i].y - A[a].y) * ux) / l : Math.hypot(A[i].x - A[a].x, A[i].y - A[a].y); if (d > md) { md = d; mi = i; } }
      if (mi >= 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return A.filter((_, i) => keep[i]);
  };
  const A = dp(P.slice(0, far + 1)), B = dp([...P.slice(far), P[0]]);
  return [...A, ...B.slice(1, -1)];
}
export function camContours(F, L) {
  const { gx, gy, cell, nx, ny, f } = F, NH = nx * ny, pt = new Map(), nb = new Map();
  const ep = (id) => { // 변 위 교점
    let q = pt.get(id); if (q) return q;
    let i, j, i2, j2; if (id < NH) { j = Math.floor(id / nx); i = id % nx; i2 = i + 1; j2 = j; } else { const t = id - NH; j = Math.floor(t / nx); i = t % nx; i2 = i; j2 = j + 1; }
    const a = f[j * nx + i] - L, b = f[j2 * nx + i2] - L, s = a / (a - b);
    q = { x: gx + (i + (i2 - i) * s) * cell, y: gy + (j + (j2 - j) * s) * cell }; pt.set(id, q); return q;
  };
  const link = (a, b) => { (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); };
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const v0 = f[j * nx + i] - L, v1 = f[j * nx + i + 1] - L, v2 = f[(j + 1) * nx + i + 1] - L, v3 = f[(j + 1) * nx + i] - L;
    const c = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0); if (c === 0 || c === 15) continue;
    const eB = j * nx + i, eT = (j + 1) * nx + i, eL = NH + j * nx + i, eR = NH + j * nx + i + 1;
    switch (c) {
      case 1: case 14: link(eL, eB); break; case 2: case 13: link(eB, eR); break; case 4: case 11: link(eR, eT); break; case 8: case 7: link(eT, eL); break;
      case 3: case 12: link(eL, eR); break; case 6: case 9: link(eB, eT); break;
      case 5: case 10: { const m = (v0 + v1 + v2 + v3) / 4 > 0; if ((c === 5) === m) { link(eL, eT); link(eB, eR); } else { link(eL, eB); link(eR, eT); } break; }
    }
  }
  const used = new Set(), out = [];
  for (const s of nb.keys()) {
    if (used.has(s)) continue; const ids = [s]; used.add(s); let prev = -1, cur = s, closed = false;
    for (;;) { const n = nb.get(cur).find(x => x !== prev && !used.has(x)); if (n === undefined) { closed = nb.get(cur).includes(s) && ids.length > 2; break; } used.add(n); ids.push(n); prev = cur; cur = n; }
    if (!closed) continue;
    let P = ids.map(ep).filter((q, i, A) => i === 0 || Math.hypot(q.x - A[i - 1].x, q.y - A[i - 1].y) > cell * 1e-4);
    P = camSimplify(P, cell * 0.03); if (P.length < 3) continue;
    let per = 0; for (let i = 0; i < P.length; i++) per += Math.hypot(P[(i + 1) % P.length].x - P[i].x, P[(i + 1) % P.length].y - P[i].y);
    if (per < cell * 6) continue;
    out.push(P);
  }
  return out;
}
// 격자 마디마다 꺾은선들까지의 가장 짧은 거리 (R + 2칸보다 멀면 그 값) — 공구가 지나간 자리 = 거리 ≤ 반지름
function camNear(F, polys, R, D) {
  const { gx, gy, cell, nx, ny } = F, W = R + 2 * cell; D = D || new Float32Array(nx * ny).fill(W);
  for (const { P, closed } of polys) for (let k = 0, n = P.length; k < (closed ? n : Math.max(1, n - 1)); k++) {
    const a = P[k], b = P[(k + 1) % n] || a, dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - W - gx) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x) + W - gx) / cell));
    const j0 = Math.max(0, Math.ceil((Math.min(a.y, b.y) - W - gy) / cell)), j1 = Math.min(ny - 1, Math.floor((Math.max(a.y, b.y) + W - gy) / cell));
    for (let j = j0; j <= j1; j++) { const py = gy + j * cell - a.y;
      for (let i = i0; i <= i1; i++) { const px = gx + i * cell - a.x; let t = l2 > 0 ? (px * dx + py * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - t * dx, ey = py - t * dy, d = Math.sqrt(ex * ex + ey * ey), c = j * nx + i; if (d < D[c]) D[c] = d; } }
  }
  return D;
}
// 표시한 마디(V ≠ 0)까지의 정확한 거리와 가장 가까운 마디 번호 (Felzenszwalb 거리 변환)
function camEdt(V, nx, ny, cell) {
  const INF = 1e12, g = new Float64Array(nx * ny), src = new Int32Array(nx * ny).fill(-1), d = new Float64Array(nx * ny), near = new Int32Array(nx * ny).fill(-1);
  for (let i = 0; i < nx; i++) { // 세로: 가장 가까운 표시
    let l = -1; for (let j = 0; j < ny; j++) { const c = j * nx + i; if (V[c]) l = j; g[c] = l < 0 ? INF : (j - l) * (j - l); src[c] = l < 0 ? -1 : l * nx + i; }
    l = -1; for (let j = ny - 1; j >= 0; j--) { const c = j * nx + i; if (V[c]) l = j; if (l >= 0 && (l - j) * (l - j) < g[c]) { g[c] = (l - j) * (l - j); src[c] = l * nx + i; } }
  }
  const v = new Int32Array(nx), z = new Float64Array(nx + 1);
  for (let j = 0; j < ny; j++) { // 가로: 포물선들의 아래 포락선
    const o = j * nx; let k = -1;
    for (let q = 0; q < nx; q++) {
      if (g[o + q] >= INF) continue; let s = -Infinity;
      while (k >= 0) { const p = v[k]; s = (g[o + q] + q * q - g[o + p] - p * p) / (2 * (q - p)); if (s > z[k]) break; k--; s = -Infinity; }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    if (k < 0) { for (let q = 0; q < nx; q++) d[o + q] = INF; continue; }
    for (let q = 0, m = 0; q < nx; q++) { while (z[m + 1] < q) m++; const p = v[m]; d[o + q] = (q - p) * (q - p) + g[o + p]; near[o + q] = src[o + p]; }
  }
  const D = new Float32Array(nx * ny); for (let c = 0; c < D.length; c++) D[c] = Math.sqrt(d[c]) * cell;
  return { D, near };
}
const camGridAt = (F, A) => (x, y) => { const u = (x - F.gx) / F.cell, v = (y - F.gy) / F.cell, i = Math.max(0, Math.min(F.nx - 2, Math.floor(u))), j = Math.max(0, Math.min(F.ny - 2, Math.floor(v))), s = u - i, t = v - j, c = j * F.nx + i; return (A[c] * (1 - s) + A[c + 1] * s) * (1 - t) + (A[c + F.nx] * (1 - s) + A[c + F.nx + 1] * s) * t; };
// 경로: moves = [{t:'rapid'|'feed'|'plunge', p:[x,y,z]}]
export function camPaths(regs, opt) {
  const o = camCheck(opt), r = o.tool / 2, s = o.tool * o.over / 100;
  const F = camField(regs, o.op === 'profile' && o.side === 'out' ? r : 0);
  const zTop = o.top, zSafe = o.top + o.safe, zBot = o.top - o.depth, nPass = Math.max(1, Math.ceil(o.depth / o.step - 1e-9));
  const zs = []; for (let i = 1; i <= nPass; i++) zs.push(Math.max(zBot, zTop - i * o.step)); zs[zs.length - 1] = zBot;
  const orient = (P, L, highLeft) => { // 높은 거리 쪽이 왼쪽(highLeft)이 되게
    let best = 0, bl = -1; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length], l = Math.hypot(q.x - P[i].x, q.y - P[i].y); if (l > bl) { bl = l; best = i; } }
    const a = P[best], b = P[(best + 1) % P.length], tx = (b.x - a.x) / bl, ty = (b.y - a.y) / bl, h = F.cell * 0.7;
    const left = F.at((a.x + b.x) / 2 - ty * h, (a.y + b.y) / 2 + tx * h) > L;
    return left === highLeft ? P : P.slice().reverse();
  };
  const plen = P => { let s = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; s += Math.hypot(q.x - P[i].x, q.y - P[i].y); } return s; };
  const rot = (P, from) => { let k = 0, bd = Infinity; if (from) for (let i = 0; i < P.length; i++) { const d = (P[i].x - from.x) ** 2 + (P[i].y - from.y) ** 2; if (d < bd) { bd = d; k = i; } } return [...P.slice(k), ...P.slice(0, k)]; };
  const moves = [], pos = { x: NaN, y: NaN, z: zSafe };
  const mv = (t, x, y, z) => { if (Math.abs(x - pos.x) < 1e-9 && Math.abs(y - pos.y) < 1e-9 && Math.abs(z - pos.z) < 1e-9) return; moves.push({ t, p: [x, y, z] }); pos.x = x; pos.y = y; pos.z = z; if (moves.length > 400000) throw new Error('경로가 너무 깁니다 — 스텝오버나 한 번 깊이를 늘리세요'); };
  const travel = (x, y, minL) => { // 다음 시작점으로: 같은 깊이에서 안전하게 이어 갈 수 있으면 이송, 아니면 올렸다가 가공 시작 높이 바로 위까지
    if (isFinite(pos.x) && minL != null && pos.z <= zTop + 1e-9) {
      const d = Math.hypot(x - pos.x, y - pos.y), n = Math.max(2, Math.ceil(d / (F.cell * 0.5))); let ok = true;
      for (let i = 1; i < n && ok; i++) { const t = i / n; if (F.at(pos.x + (x - pos.x) * t, pos.y + (y - pos.y) * t) < minL - F.cell * 0.75) ok = false; }
      if (ok && d <= o.tool * 4) { mv('feed', x, y, pos.z); return; }
    }
    if (isFinite(pos.x)) mv('rapid', pos.x, pos.y, zSafe);
    mv('rapid', x, y, zSafe); mv('rapid', x, y, zTop + Math.min(1, o.safe));
  };
  const goTo = (x, y, z, minL) => { travel(x, y, minL); if (z < pos.z) { mv('plunge', x, y, z); info.plunges++; } else if (z > pos.z) mv('feed', x, y, z); };
  const ring = (P, z) => { for (let i = 1; i <= P.length; i++) { const q = P[i % P.length]; mv('feed', q.x, q.y, z); } };
  const info = { loops: 0, levels: 0, passes: nPass, area: F.area, cell: F.cell, max: F.max, last: null, box: F.box, entry: o.op === 'profile' && o.entry === 'helix' ? 'ramp' : o.entry, ramps: 0, helix: 0, plunges: 0, helixMiss: 0 };
  const tanA = Math.tan(o.ramp * Math.PI / 180);
  // 닫힌 고리 P를 둘레 길이 s0 → s1(여러 바퀴 가능)만큼 따라 이송, 높이 zf(s)
  const walk = (P, s0, s1, zf) => {
    const n = P.length, cum = [0]; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(P[i % n].x - P[i - 1].x, P[i % n].y - P[i - 1].y));
    const per = cum[n]; if (!(per > 1e-9)) return;
    const at = s => { const u = Math.min(per * (1 - 1e-15), Math.max(0, s - Math.floor(s / per) * per)); let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; } const a = P[lo], b = P[(lo + 1) % n], t = (u - cum[lo]) / ((cum[lo + 1] - cum[lo]) || 1); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; };
    for (let lap = Math.floor(s0 / per); ; lap++) for (let i = 1; i <= n; i++) {
      const s = lap * per + cum[i]; if (s <= s0 + 1e-9) continue;
      if (s >= s1 - 1e-9) { const q = at(s1); mv('feed', q.x, q.y, zf(s1)); return; }
      const q = P[i % n]; mv('feed', q.x, q.y, zf(s));
    }
  };
  const perOf = P => { let s = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; s += Math.hypot(q.x - P[i].x, q.y - P[i].y); } return s; };
  // 고리 P의 시작점에서 깊이 z로 들어가 고리를 한 바퀴 깎음. floor = 이 자리에서 이미 깎인 높이(그 위는 빈 공간)
  // s0 = 시작 자리(둘레 길이), 돌려주는 값 = 끝난 자리
  const cutRing = (P, z, floor, s0 = 0) => {
    const per = perOf(P), flat = () => { walk(P, s0, s0 + per, () => z); return s0 % per; };
    if (pos.z <= z + 1e-9) return flat();
    if (o.entry === 'plunge') { mv('plunge', pos.x, pos.y, z); info.plunges++; return flat(); }
    const a = Math.max(z, Math.min(floor, pos.z));
    if (pos.z > a + 1e-9) mv('plunge', pos.x, pos.y, a);
    if (z >= a - 1e-9) return flat();
    const Lr = (a - z) / tanA;
    if (o.entry === 'plunge' || !(per > o.tool * 0.05) || Lr / per > 200) { mv('plunge', pos.x, pos.y, z); info.plunges++; return flat(); }
    walk(P, s0, s0 + Lr, s => a - (s - s0) * tanA); walk(P, s0 + Lr, s0 + Lr + per, () => z); info.ramps++;
    return (s0 + Lr) % per;
  };
  // 포켓 나선 진입 자리: 가장 안쪽 고리 안에서 거리장이 가장 큰 점, 나선 반지름 hr (공구가 벽을 넘지 않게)
  const helixSpot = (g) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of g.P) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const i0 = Math.max(0, Math.floor((x0 - F.gx) / F.cell)), i1 = Math.min(F.nx - 1, Math.ceil((x1 - F.gx) / F.cell)), j0 = Math.max(0, Math.floor((y0 - F.gy) / F.cell)), j1 = Math.min(F.ny - 1, Math.ceil((y1 - F.gy) / F.cell));
    let best = -Infinity, bx = 0, by = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = F.f[j * F.nx + i]; if (v <= best) continue; const p = { x: F.gx + i * F.cell, y: F.gy + j * F.cell }; if (!camPip(p, g.P)) continue; best = v; bx = p.x; by = p.y; }
    const hr = Math.min(r * 0.75, best - r - F.cell);
    return hr >= r * 0.1 ? { x: bx, y: by, hr } : null;
  };
  const helix = (h, floor, z) => { // 시작점 (x+hr, y)에서 나선으로 floor → z, 그 깊이에서 한 바퀴
    const sg = o.climb ? 1 : -1, a = Math.max(z, Math.min(floor, pos.z)), P = (t, zz) => mv('feed', h.x + h.hr * Math.cos(sg * t), h.y + h.hr * Math.sin(sg * t), zz);
    if (pos.z > a + 1e-9) mv('plunge', h.x + h.hr, h.y, a);
    const nRev = Math.max(32, Math.ceil(2 * Math.PI / (2 * Math.acos(Math.max(-1, 1 - 0.004 / h.hr))))), dT = 2 * Math.PI / nRev;
    const T = (a - z) / (h.hr * tanA), N = Math.ceil(T / dT - 1e-9);
    for (let k = 1; k <= N; k++) { const t = Math.min(T, k * dT); P(t, a - t * h.hr * tanA); }
    for (let k = 1; k <= nRev; k++) P(T + k * dT, z);
    info.helix++;
  };
  // 레스트 가공: 지름 o.prev 공구가 들어갈 수 있는 자리는 이미 깎였다고 보고, 남은 곳에 공구가 닿는 고리 구간만 돌기
  const restPaths = () => {
    const { nx, ny, cell, f } = F, Rp = o.prev / 2, N = nx * ny, polys = L => camContours(F, L).map(P => ({ P, closed: true }));
    const left = (R, D) => { const H = new Float32Array(N); for (let c = 0; c < N; c++) H[c] = f[c] >= R ? -R : D[c] - R; return H; }; // > 0 = 반지름 R 공구가 못 깎은 곳
    const Hp = left(Rp, camNear(F, F.max > Rp ? polys(Rp) : [], Rp)), Hr = left(r, camNear(F, polys(r), r));
    const area = H => { let s = 0; for (let c = 0; c < N; c++) { const m = 0.5 - H[c] / cell; s += m <= 0 ? 0 : m >= 1 ? 1 : m; } return Math.max(0, F.area - s * cell * cell); }; // 영역 넓이 − 깎인 넓이
    const tol = Math.max(0.01, cell * 0.15), V = new Uint8Array(N); let nV = 0, hi = 0;
    for (let c = 0; c < N; c++) if (f[c] > 0 && Hp[c] > tol && Hr[c] <= 0) { V[c] = 1; nV++; if (f[c] > hi) hi = f[c]; }
    if (!nV) throw new Error('앞 공구가 남긴 곳이 없습니다 — 레스트 가공이 필요 없습니다');
    // 남은 곳 덩어리 (8방향 이웃)
    const lab = new Int32Array(N).fill(-1), size = [], st = [];
    for (let c0 = 0; c0 < N; c0++) { if (!V[c0] || lab[c0] >= 0) continue; const id = size.length; let n = 0; lab[c0] = id; st.push(c0);
      while (st.length) { const c = st.pop(), i = c % nx, j = (c - i) / nx; n++; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nx || y >= ny) continue; const e = y * nx + x; if (V[e] && lab[e] < 0) { lab[e] = id; st.push(e); } } } size.push(n); }
    const E = camEdt(V, nx, ny, cell), dV = camGridAt(F, E.D), idAt = (x, y) => lab[E.near[Math.max(0, Math.min(ny - 1, Math.round((y - F.gy) / cell))) * nx + Math.max(0, Math.min(nx - 1, Math.round((x - F.gx) / cell)))]];
    const lev = []; for (let L = r; L < F.max - cell * 0.5; L += s) lev.push(L);
    if (F.max - lev[lev.length - 1] > r) lev.push(Math.max(lev[lev.length - 1] + cell, F.max - r * 0.9));
    const near = r + cell, parts = []; // {P, closed, L, id}
    for (const L of lev) {
      if (L > hi + r + cell) break;
      for (const P0 of camContours(F, L)) {
        const P = orient(P0, L, o.climb), Q = [], S = [0]; // 칸 크기로 촘촘히
        for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(l / cell)); for (let k = 0; k < n; k++) Q.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n, v: k === 0 }); }
        const n = Q.length; for (let i = 0; i < n; i++) { const q = Q[i], b = Q[(i + 1) % n]; q.d = dV(q.x, q.y); S.push(S[i] + Math.hypot(b.x - q.x, b.y - q.y)); }
        const on = Q.map(q => q.d < near); if (!on.some(Boolean)) continue;
        const deep = (a, m) => { let bi = a; for (let k = 0; k < m; k++) { const i = (a + k) % n; if (Q[i].d < Q[bi].d) bi = i; } return idAt(Q[bi].x, Q[bi].y); };
        if (on.every(Boolean)) { parts.push({ P, closed: true, L, id: deep(0, n) }); continue; }
        // 닿는 구간을 앞뒤로 조금 늘림(빈 곳에서 내려가고 나오게), 가까운 구간끼리는 이음
        const ext = Math.max(2, Math.ceil(Math.min(r * 0.25, 1) / cell)), runs = []; let i = on.indexOf(false); const i0 = i;
        for (let k = 1; k <= n;) { if (!on[(i0 + k) % n]) { k++; continue; } let m = k; while (m <= n && on[(i0 + m) % n]) m++; const l = runs[runs.length - 1]; if (l && k - l[1] <= 2 * ext + 1) l[1] = m; else runs.push([k, m]); k = m; }
        if (runs.length === 1 && n - (runs[0][1] - runs[0][0]) <= 2 * ext + 1 || runs.length > 1 && runs[0][0] + n - runs[runs.length - 1][1] <= 2 * ext + 1) { const l = runs.pop(); if (!runs.length) { parts.push({ P, closed: true, L, id: deep(0, n) }); continue; } runs[0][0] = l[0] - n; }
        for (const [a, b] of runs) { const O = []; for (let k = a - ext; k < b + ext; k++) { const q = Q[((i0 + k) % n + n) % n]; if (q.v || k === a - ext || k === b + ext - 1) O.push({ x: q.x, y: q.y }); } if (O.length > 1) parts.push({ P: O, closed: false, L, id: deep((i0 + a + 2 * n) % n, b - a) }); }
      }
    }
    if (!parts.length) throw new Error('앞 공구가 남긴 곳이 없습니다 — 레스트 가공이 필요 없습니다');
    const groups = new Map(); for (const g of parts) { if (!groups.has(g.id)) groups.set(g.id, []); groups.get(g.id).push(g); }
    const todo = [...groups.values()], R = info.rest = { prev: o.prev, spots: todo.length, before: area(Hp), air: 0, arcs: parts.filter(g => !g.closed).length };
    // 빈 곳으로만 이어 가기: 공구가 벽 안에 있고, (z에서) 남은 곳에 안 닿거나 (floor에서) 다른 덩어리에 안 닿음
    const clear = (x, y, id) => { const d = Math.hypot(x - pos.x, y - pos.y), n = Math.max(2, Math.ceil(d / (cell * 0.5))); for (let i = 0; i <= n; i++) { const X = pos.x + (x - pos.x) * i / n, Y = pos.y + (y - pos.y) * i / n; if (F.at(X, Y) < r - cell * 0.75) return false; if (dV(X, Y) < near && (id == null || idAt(X, Y) !== id)) return false; } return true; };
    const enter = (x, y, z, floor, id, first) => {
      const d = isFinite(pos.x) ? Math.hypot(x - pos.x, y - pos.y) : Infinity;
      if (d < 1e-6 && pos.z <= zTop) { if (pos.z > z) mv('plunge', x, y, z); return; }
      if (d <= o.tool * 4 && pos.z <= zTop + 1e-9) {
        if (Math.abs(pos.z - z) < 1e-9 && clear(x, y, null)) { mv('feed', x, y, z); return; }
        const zu = floor + Math.min(0.5, o.safe / 2); if (!first && floor < zTop - 1e-9 && zu < zTop && clear(x, y, id)) { mv('feed', pos.x, pos.y, zu); mv('feed', x, y, zu); return; }
      }
      if (isFinite(pos.x)) mv('rapid', pos.x, pos.y, zSafe); mv('rapid', x, y, zSafe); mv('rapid', x, y, zTop + Math.min(1, o.safe));
    };
    let cur = null;
    while (todo.length) { // 가까운 덩어리부터, 덩어리마다 깊이를 끝까지
      let bi = 0, bd = Infinity; if (cur) todo.forEach((G, i) => { const q = G[0].P[0], d = Math.hypot(q.x - cur.x, q.y - cur.y); if (d < bd) { bd = d; bi = i; } });
      const G = todo.splice(bi, 1)[0].sort((a, b) => b.L - a.L); let floor = zTop;
      for (const z of zs) {
        const rest = G.slice(); let first = true;
        while (rest.length) { // 벽에서 먼 고리부터, 같은 겹에서는 가까운 것부터
          let k = 0, kd = Infinity; for (let i = 0; i < rest.length && rest[i].L >= rest[0].L - 1e-9; i++) { const g = rest[i], q = g.closed && isFinite(pos.x) ? rot(g.P, pos)[0] : g.P[0], d = isFinite(pos.x) ? Math.hypot(q.x - pos.x, q.y - pos.y) : i; if (d < kd) { kd = d; k = i; } }
          const g = rest.splice(k, 1)[0];
          if (g.closed) { const P = rot(g.P, isFinite(pos.x) ? pos : null); if (first) enter(P[0].x, P[0].y, z, floor, g.id, floor === zTop); else travel(P[0].x, P[0].y, r); cutRing(P, z, floor); }
          else { enter(g.P[0].x, g.P[0].y, z, floor, g.id, false); if (pos.z > z + 1e-9) { mv('plunge', pos.x, pos.y, z); R.air++; } for (let i = 1; i < g.P.length; i++) mv('feed', g.P[i].x, g.P[i].y, z); }
          first = false; info.loops++;
        }
        floor = z;
      }
      cur = { x: pos.x, y: pos.y };
    }
    const Da = camNear(F, parts, r), Ha = new Float32Array(N); for (let c = 0; c < N; c++) Ha[c] = Math.min(Hp[c], Da[c] - r);
    R.after = area(Ha); info.levels = new Set(parts.map(g => g.L)).size;
    info.ringLen = parts.reduce((t, g) => { let l = g.closed ? plen(g.P) : 0; if (!g.closed) for (let i = 1; i < g.P.length; i++) l += Math.hypot(g.P[i].x - g.P[i - 1].x, g.P[i].y - g.P[i - 1].y); return t + l; }, 0);
  };
  if (o.op === 'pocket' && o.prev > 0) {
    if (F.max < r + F.cell * 0.5) throw new Error('공구가 커서 윤곽 안에 들어가지 않습니다 — 더 작은 공구를 고르세요');
    restPaths();
  } else if (o.op === 'pocket') {
    if (F.max < r + F.cell * 0.5) throw new Error('공구가 커서 윤곽 안에 들어가지 않습니다 — 더 작은 공구를 고르세요');
    const lev = []; for (let L = r; L < F.max - F.cell * 0.5; L += s) lev.push(L);
    if (F.max - lev[lev.length - 1] > r) lev.push(Math.max(lev[lev.length - 1] + F.cell, F.max - r * 0.9));
    const rings = []; // [{P, k, area, kids}]
    lev.forEach((L, k) => { for (const P of camContours(F, L)) rings.push({ P: orient(P, L, o.climb), k, L, A: Math.abs(camLoopArea(P)), kids: [] }); });
    if (!rings.length) throw new Error('공구가 커서 윤곽 안에 들어가지 않습니다 — 더 작은 공구를 고르세요');
    const roots = [];
    for (const g of rings) { // 한 단계 바깥에서 품은 고리 중 가장 작은 것이 부모
      let par = null; for (const h of rings) if (h.k === g.k - 1 && h.A > g.A && camPip(g.P[0], h.P) && (!par || h.A < par.A)) par = h;
      if (!par && g.k > 0) for (const h of rings) if (h.k < g.k && h.A > g.A && camPip(g.P[0], h.P) && (!par || h.k > par.k || (h.k === par.k && h.A < par.A))) par = h;
      (par ? par.kids : roots).push(g);
    }
    // 같은 부모 아래 섬 둘레 고리는 바깥 고리를 품지 않으므로 형제로 남음 — 안쪽부터(후위 순회) 깎음
    roots.sort((a, b) => b.A - a.A);
    for (const root of roots) {
      const list = []; const w2 = (g) => { g.kids.sort((a, b) => b.A - a.A).forEach(w2); list.push(g); }; w2(root);
      const hx = o.entry === 'helix' ? helixSpot(list[0]) : null; if (o.entry === 'helix' && !hx) info.helixMiss++;
      let floor = zTop;
      for (const z of zs) {
        let from = isFinite(pos.x) ? pos : null;
        list.forEach((g, gi) => {
          if (gi === 0 && hx) { travel(hx.x + hx.hr, hx.y, r); helix(hx, floor, z); mv('feed', hx.x, hx.y, z); const P = rot(g.P, hx); mv('feed', P[0].x, P[0].y, z); ring(P, z); }
          else { const P = rot(g.P, from); travel(P[0].x, P[0].y, r); cutRing(P, z, floor); }
          from = pos; info.loops++;
        });
        floor = z;
      }
    }
    info.levels = lev.length; const outer = rings.filter(g => g.k === 0);
    const inner = rings.reduce((m, g) => g.k > m.k ? g : m, rings[0]); const bb = q => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of q.P) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return [c - a, d - b]; };
    info.last = bb(inner); info.first = outer.length ? bb(outer[0]) : null; info.ringLen = rings.reduce((t, g) => t + plen(g.P), 0);
  } else {
    const L = o.side === 'out' ? -r : r;
    if (o.side === 'in' && F.max < r + F.cell * 0.5) throw new Error('공구가 커서 윤곽 안에 들어가지 않습니다 — 더 작은 공구를 고르세요');
    // 바깥 윤곽: 남길 쪽 = 영역(높은 쪽) → 하향(climb)이면 남길 쪽이 오른쪽 = 높은 쪽 오른쪽
    let rings = camContours(F, L).map(P => orient(P, L, o.side === 'out' ? !o.climb : o.climb));
    if (!rings.length) throw new Error('윤곽 경로를 만들 수 없습니다');
    const zt = zBot + o.tabH, tw = o.tabW + o.tool;
    const tabbed = (P, z) => { // 탭 구간은 탭 윗면 높이로
      const n = P.length, cum = [0]; for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(P[i % n].x - P[i - 1].x, P[i % n].y - P[i - 1].y));
      const T = cum[n], iv = []; for (let j = 0; j < o.tabs; j++) { const c = (j + 0.5) * T / o.tabs; iv.push([c - tw / 2, c + tw / 2]); }
      const zAt = d => iv.some(([a, b]) => d > a + 1e-9 && d < b - 1e-9) ? Math.max(z, zt) : z;
      const cuts = [...iv.flat().filter(d => d > 0 && d < T)].sort((a, b) => a - b);
      const out = []; let ci = 0;
      for (let i = 1; i <= n; i++) {
        const a = P[i - 1], b = P[i % n], d0 = cum[i - 1], d1 = cum[i];
        while (ci < cuts.length && cuts[ci] <= d0 + 1e-9) ci++;
        while (ci < cuts.length && cuts[ci] < d1 - 1e-9) { const d = cuts[ci], t = (d - d0) / (d1 - d0), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; out.push([x, y, zAt(d - 1e-6)], [x, y, zAt(d + 1e-6)]); ci++; }
        out.push([b.x, b.y, zAt(Math.max(d0, d1 - 1e-6))]);
      }
      return out;
    };
    const done = new Set(); let from = null;
    while (done.size < rings.length) {
      let bi = -1, bd = Infinity; rings.forEach((P, i) => { if (done.has(i)) return; const q = from ? rot(P, from)[0] : P[0], d = from ? Math.hypot(q.x - from.x, q.y - from.y) : -i; if (d < bd) { bd = d; bi = i; } });
      done.add(bi); const P = rot(rings[bi], from);
      let floor = zTop, sc = 0, here = false;
      for (const z of zs) {
        if (o.tabs && z < zt - 1e-9) { const Q = tabbed(P, z); goTo(P[0].x, P[0].y, Q[Q.length - 1][2], null); for (const q of Q) mv('feed', q[0], q[1], q[2]); here = false; }
        else { if (!here) { travel(P[0].x, P[0].y, null); sc = 0; } sc = cutRing(P, z, floor, sc); here = true; }
        floor = z;
      }
      from = { x: pos.x, y: pos.y }; info.loops++;
    }
    info.levels = 1; info.ringLen = rings.reduce((t, P) => t + plen(P), 0); info.rings = rings.map(P => P.map(q => [q.x, q.y]));
  }
  if (isFinite(pos.x)) mv('rapid', pos.x, pos.y, zSafe);
  const st = { feed: 0, plunge: 0, rapid: 0 }; let prev = null;
  for (const m of moves) { if (prev) st[m.t] += Math.hypot(m.p[0] - prev[0], m.p[1] - prev[1], m.p[2] - prev[2]); prev = m.p; }
  const time = (st.feed / o.feed + st.plunge / o.plunge + st.rapid / CAM_RAPID) * 60; // 초
  return { moves, opt: o, len: st, time, info, zSafe, zTop, zBot };
}
// ---------------------------------------------------------------- CNC 드릴 (구멍 자리마다 G81/G82·G83·G73)
// 구멍 = [{x, y, d, end?(바디에서 잰 끝 높이), thru?, floor?(관통 아래에 있는 벽 높이)}], env = {box, bottom(소재 바닥), clear(이동할 때 피할 높이)}
// 깊이: 바디에서(auto) 관통 = 끝 − 여유 − 원뿔, 막힘 = 끝점이 구멍 바닥에 / 직접 = 시작 높이 − 깊이(− 원뿔)
export const CAM_HOLES = 2000, CAM_PECK_CLR = 0.25;
export function camDrill(holes, opt, env = {}) {
  const o = camCheck({ ...opt, op: 'drill' }), tap = o.cyc === 'tap', r = o.tool / 2, cone = tap ? 0 : r / Math.tan(o.tip * Math.PI / 360); if (tap) o.plunge = o.tp * o.rpm; // 탭: 한 바퀴에 피치만큼
  if (!holes.length) throw new Error('뚫을 구멍이 없습니다'); if (holes.length > CAM_HOLES) throw new Error(`구멍은 ${CAM_HOLES}개까지입니다`);
  const zTop = o.top, zSafe = Math.max(zTop, env.clear ?? -Infinity) + o.safe, zR = zTop + o.rh;
  const H = holes.map(h => { const auto = o.auto && h.end != null, tip = auto ? (h.thru ? h.end - o.brk - cone : h.end + (tap ? o.tp : 0)) : zTop - o.depth - (o.dref === 'full' ? cone : 0); return { x: h.x, y: h.y, d: h.d, tip, thru: auto && !!h.thru, hit: h.floor != null && tip < h.floor - 1e-6 }; });
  if (H.some(h => !(h.tip < zTop - 1e-6))) throw new Error('구멍 깊이가 0입니다 — 가공 시작 높이를 확인하세요');
  // 이동 순서: 왼쪽 아래에서 시작해 가장 가까운 구멍으로, 그다음 엇갈린 길 풀기(2-opt)
  const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), left = H.slice(), P = []; let cur = { x: Math.min(...H.map(h => h.x)), y: Math.min(...H.map(h => h.y)) };
  while (left.length) { let k = 0, b = Infinity; for (let i = 0; i < left.length; i++) { const d = D(cur, left[i]); if (d < b - 1e-9) { b = d; k = i; } } cur = left[k]; P.push(cur); left[k] = left[left.length - 1]; left.pop(); }
  if (P.length <= 400) for (let again = true, g = 0; again && g < 40; g++) { again = false; for (let i = 0; i + 2 < P.length; i++) for (let j = i + 2; j < P.length; j++) { const a = P[i], b = P[i + 1], c = P[j], e = P[j + 1]; if (D(a, c) + (e ? D(b, e) : 0) < D(a, b) + (e ? D(c, e) : 0) - 1e-9) { P.splice(i + 1, j - i, ...P.slice(i + 1, j + 1).reverse()); again = true; } } }
  const moves = [], info = { drill: true, box: env.box || null, entry: 'plunge', holes: P, count: P.length, pecks: 0, cone, thru: 0, big: 0, hit: 0, deep: 0, dwell: 0, small: 0 }; if (tap) info.tap = { p: o.tp, lh: o.lh, feed: o.plunge, eng: [Infinity, -Infinity] };
  const clr = Math.min(CAM_PECK_CLR, o.peck / 2), mv = (t, x, y, z, s) => { moves.push(s ? { t, p: [x, y, z], s } : { t, p: [x, y, z] }); if (moves.length > 400000) throw new Error('경로가 너무 깁니다 — 펙 깊이를 늘리세요'); };
  for (const h of P) {
    const { x, y, tip } = h; mv('rapid', x, y, zSafe); mv('rapid', x, y, zR);
    if (tap) { mv('plunge', x, y, tip); mv('plunge', x, y, zR); h.pecks = 1; } // 바닥에서 거꾸로 돌며 같은 이송으로 나옴
    else if (o.cyc === 'drill') { mv('plunge', x, y, tip); if (o.dwell > 0) { mv('dwell', x, y, tip, o.dwell); info.dwell += o.dwell; } h.pecks = 1; }
    else { // 기계의 고정 사이클처럼 R 높이에서부터 펙 깊이씩
      const n = Math.max(1, Math.ceil((zR - tip) / o.peck - 1e-9)); if (n > 500) throw new Error('펙이 한 구멍에 500번을 넘습니다 — 펙 깊이를 늘리세요'); h.pecks = n;
      for (let k = 1; k <= n; k++) { const z = k === n ? tip : zR - k * o.peck; mv('plunge', x, y, z); if (k < n) { if (o.cyc === 'peck') { mv('rapid', x, y, zR); mv('rapid', x, y, Math.min(zR, z + clr)); } else mv('rapid', x, y, Math.min(zR, z + clr)); } }
    }
    mv('rapid', x, y, zSafe);
    info.pecks += h.pecks; if (h.thru) info.thru++; if (h.hit) info.hit++; if (tap) { const e = (o.tool - h.d) / (1.299038 * o.tp) * 100, E = info.tap.eng; if (e < E[0]) E[0] = e; if (e > E[1]) E[1] = e; if (e < 50) info.big++; if (e > 88) info.small++; } else if (o.tool > h.d + 0.02) info.big++; if (zTop - tip - cone > 3 * o.tool + 1e-6) info.deep++;
  }
  if (!info.box) { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const h of P) { const R = Math.max(h.d / 2, r); b = [Math.min(b[0], h.x - R), Math.min(b[1], h.y - R), Math.max(b[2], h.x + R), Math.max(b[3], h.y + R)]; } info.box = b; }
  const st = { feed: 0, plunge: 0, rapid: 0 }; let prev = null; for (const m of moves) { if (prev && m.t !== 'dwell') st[m.t] += Math.hypot(m.p[0] - prev[0], m.p[1] - prev[1], m.p[2] - prev[2]); prev = m.p; }
  const zBot = Math.min(...P.map(h => h.tip));
  return { moves, opt: o, len: st, time: (st.plunge / o.plunge + st.rapid / CAM_RAPID) * 60 + info.dwell, info, zSafe, zTop, zBot, zR, zStock: env.bottom ?? zBot };
}
// ---------------------------------------------------------------- CNC 3D 표면 가공 (볼 엔드밀, 평행 줄)
// 공구를 위에서 내려 바디에 처음 닿는 높이를 삼각형마다 닫힌 식(면·모서리·꼭짓점)으로 구함 — 격자 근사가 아님.
// 줄을 따라 그 높이를 잇고, 직선으로 이어서 생기는 오차가 CAM_SURF_TOL 안이 되도록 점을 나눔
export const CAM_SURF_TOL = 0.005;
export const camScallop = (r, g) => g >= 2 * r ? r : r - Math.sqrt(r * r - g * g / 4);
export const camGapOf = (r, h) => 2 * Math.sqrt(Math.max(0, 2 * r * h - h * h));
// tri = 삼각형 좌표 9개씩 (mm). R = 가장 큰 접촉 반지름. drop(x, y, R) → 볼 중심 높이 (안 닿으면 −∞), height(x, y) → 바디 윗면 높이
export function camSurfField(tri, R) {
  const N = tri.length / 9, keep = [], nrm = new Float64Array(N * 3); let top = -Infinity, bot = Infinity, X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (let t = 0; t < N; t++) {
    const o = t * 9; for (let k = 0; k < 9; k += 3) { const x = tri[o + k], y = tri[o + k + 1], z = tri[o + k + 2]; if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y; if (z > top) top = z; if (z < bot) bot = z; }
    const ux = tri[o + 3] - tri[o], uy = tri[o + 4] - tri[o + 1], uz = tri[o + 5] - tri[o + 2], vx = tri[o + 6] - tri[o], vy = tri[o + 7] - tri[o + 1], vz = tri[o + 8] - tri[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (!(l > 1e-14) || nz / l < -1e-6) continue; // 아래를 향한 면은 위에서 닿지 않음
    nrm[t * 3] = nx / l; nrm[t * 3 + 1] = ny / l; nrm[t * 3 + 2] = nz / l; keep.push(t);
  }
  if (!keep.length) throw new Error('바디에 위를 향한 면이 없습니다');
  const zmax = new Float64Array(N); for (const t of keep) { const o = t * 9; zmax[t] = Math.max(tri[o + 2], tri[o + 5], tri[o + 8]); }
  keep.sort((a, b) => zmax[b] - zmax[a]);
  const pad = R * 1.001 + 1e-6, W = X1 - X0 + 2 * pad, H = Y1 - Y0 + 2 * pad, cell = Math.max(R, Math.max(W, H) / 256), nx = Math.ceil(W / cell), ny = Math.ceil(H / cell), gx = X0 - pad, gy = Y0 - pad;
  const cl = (v, n) => v < 0 ? 0 : v >= n ? n - 1 : v, start = new Uint32Array(nx * ny + 1), rng = t => { const o = t * 9;
    return [cl(Math.floor((Math.min(tri[o], tri[o + 3], tri[o + 6]) - pad - gx) / cell), nx), cl(Math.floor((Math.max(tri[o], tri[o + 3], tri[o + 6]) + pad - gx) / cell), nx), cl(Math.floor((Math.min(tri[o + 1], tri[o + 4], tri[o + 7]) - pad - gy) / cell), ny), cl(Math.floor((Math.max(tri[o + 1], tri[o + 4], tri[o + 7]) + pad - gy) / cell), ny)]; };
  for (const t of keep) { const [a, b, c, d] = rng(t); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) start[j * nx + i + 1]++; }
  for (let i = 0; i < nx * ny; i++) start[i + 1] += start[i];
  const fill = start.slice(), list = new Uint32Array(start[nx * ny]);
  for (const t of keep) { const [a, b, c, d] = rng(t); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) list[fill[j * nx + i]++] = t; } // 칸 안에서도 높은 삼각형부터
  const F = { box: [X0, Y0, X1, Y1], top, bot, hx: 0, hy: 0, soft: false, n: keep.length };
  const cellOf = (x, y) => { const i = Math.floor((x - gx) / cell), j = Math.floor((y - gy) / cell); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  // 접촉 정보: hx·hy = 닿은 점까지 수평 벡터, soft = 닿은 방향이 면 법선과 12° 안 (날카로운 모서리를 타고 넘는 것이 아님)
  F.drop = (x, y, q) => {
    let best = -Infinity, bt = -1, bx = 0, by = 0, bz = 1, facet = false; const c = cellOf(x, y); if (c < 0) return best;
    for (let k = start[c], e = start[c + 1]; k < e; k++) {
      const t = list[k]; if (zmax[t] + q <= best) break;
      const o = t * 9, nX = nrm[t * 3], nY = nrm[t * 3 + 1], nZ = nrm[t * 3 + 2];
      if (nZ > 1e-9) { // 면
        const px = x - q * nX, py = y - q * nY, ax = tri[o] - px, ay = tri[o + 1] - py, cx = tri[o + 3] - px, cy = tri[o + 4] - py, dx = tri[o + 6] - px, dy = tri[o + 7] - py;
        const s = ax * cy - ay * cx, u = cx * dy - cy * dx, w = dx * ay - dy * ax;
        if (s >= 0 && u >= 0 && w >= 0) { const z = tri[o + 2] + (nX * ax + nY * ay) / nZ + q * nZ; if (z > best) { best = z; bt = t; facet = true; bx = nX; by = nY; bz = nZ; } continue; } // 면에 닿으면 이 삼각형의 모서리는 더 낮음
      }
      for (let v = 0; v < 9; v += 3) {
        const w = v === 6 ? 0 : v + 3, ax = tri[o + v], ay = tri[o + v + 1], az = tri[o + v + 2], dx = x - ax, dy = y - ay, d2 = dx * dx + dy * dy;
        if (d2 <= q * q) { const h = Math.sqrt(q * q - d2), z = az + h; if (z > best) { best = z; bt = t; facet = false; bx = dx / q; by = dy / q; bz = h / q; } }
        const ex = tri[o + w] - ax, ey = tri[o + w + 1] - ay, L2 = ex * ex + ey * ey; if (L2 < 1e-18) continue;
        const L = Math.sqrt(L2), lat = (ex * dy - ey * dx) / L; if (Math.abs(lat) >= q) continue;
        const g = Math.sqrt(q * q - lat * lat), m = (tri[o + w + 2] - az) / L, k1 = Math.sqrt(1 + m * m), s = (dx * ex + dy * ey) / L, sc = s + g * m / k1;
        if (sc < 0 || sc > L) continue;
        const z = az + m * s + g * k1; if (z > best) { best = z; bt = t; facet = false; bx = (dx - ex / L * sc) / q; by = (dy - ey / L * sc) / q; bz = (z - (az + m * sc)) / q; }
      }
    }
    F.off = Math.hypot(bx, by) * q; F.soft = facet || (bt >= 0 && bx * nrm[bt * 3] + by * nrm[bt * 3 + 1] + bz * nrm[bt * 3 + 2] > 0.978);
    return best;
  };
  F.height = (x, y) => {
    let best = -Infinity; const c = cellOf(x, y); if (c < 0) return best;
    for (let k = start[c], e = start[c + 1]; k < e; k++) {
      const t = list[k]; if (zmax[t] <= best) break; const nZ = nrm[t * 3 + 2]; if (!(nZ > 1e-9)) continue;
      const o = t * 9, ax = tri[o] - x, ay = tri[o + 1] - y, cx = tri[o + 3] - x, cy = tri[o + 4] - y, dx = tri[o + 6] - x, dy = tri[o + 7] - y;
      if (ax * cy - ay * cx >= -1e-12 && cx * dy - cy * dx >= -1e-12 && dx * ay - dy * ax >= -1e-12) { const z = tri[o + 2] + (nrm[t * 3] * ax + nrm[t * 3 + 1] * ay) / nZ; if (z > best) { best = z; F.hn = nZ; } }
    }
    return best;
  };
  return F;
}
// 직선 a→b를 따라 높이 f(x, y)(null = 가공 안 함)를 꺾은선 묶음으로: [[[x, y, z]…]…]
function camTrace(ax, ay, bx, by, f, ds) {
  const L = Math.hypot(bx - ax, by - ay), runs = []; if (!(L > 1e-9)) return runs;
  const ux = (bx - ax) / L, uy = (by - ay) / L, n = Math.max(1, Math.ceil(L / ds)), dmin = Math.max(0.002, ds / 512), tol = CAM_SURF_TOL * 0.6, g = s => f(ax + ux * s, ay + uy * s);
  let cur = null;
  const end = () => { if (cur && cur.length) runs.push(cur); cur = null; }, put = (s, z) => { if (!cur) cur = []; const l = cur[cur.length - 1]; if (!l || s - l[0] > 1e-12 || Math.abs(z - l[1]) > 1e-12) cur.push([s, z]); };
  const rec = (s0, z0, s1, z1) => { // s0의 점은 이미 넣었음
    const w = s1 - s0;
    if (w <= dmin) { // 더 나누지 않음: 수직 벽은 높은 쪽으로 돌아서 (형상을 파고들지 않게)
      if (z0 == null) { if (z1 != null) put(s1, z1); return; } if (z1 == null) { end(); return; }
      if (Math.abs(z1 - z0) > tol) { if (z1 < z0) put(s1, z0); else put(s0, z1); }
      put(s1, z1); return;
    }
    const sm = (s0 + s1) / 2, zm = g(sm);
    if (z0 == null && z1 == null && zm == null) return;
    if (z0 != null && z1 != null && zm != null && Math.abs(zm - (z0 + z1) / 2) <= tol) {
      let ok = true; if (w > ds * 0.3) for (const u of [0.23, 0.79]) { const z = g(s0 + w * u); if (z == null || Math.abs(z - (z0 + (z1 - z0) * u)) > tol) { ok = false; break; } }
      if (ok) { put(s1, z1); return; }
    }
    rec(s0, z0, sm, zm); rec(sm, zm, s1, z1);
  };
  let s0 = 0, z0 = g(0); if (z0 != null) put(0, z0);
  for (let i = 1; i <= n; i++) { const s1 = L * i / n, z1 = g(s1); rec(s0, z0, s1, z1); s0 = s1; z0 = z1; }
  end();
  return runs.map(P => { // 한 직선 위의 점 빼기 (Douglas–Peucker, 줄 방향 거리 × 높이)
    const m = P.length, on = new Uint8Array(m), st = [[0, m - 1]]; on[0] = on[m - 1] = 1;
    while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const dx = P[b][0] - P[a][0], dy = P[b][1] - P[a][1], l = Math.hypot(dx, dy) || 1; let bd = CAM_SURF_TOL * 0.4, bi = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - P[a][0]) * dy - (P[i][1] - P[a][1]) * dx) / l; if (d > bd) { bd = d; bi = i; } } if (bi > 0) { on[bi] = 1; st.push([a, bi], [bi, b]); } }
    return P.filter((_, i) => on[i]).map(([s, z]) => [ax + ux * s, ay + uy * s, z]);
  });
}
// 등고선(워터라인) 다듬질: 높이마다 볼 끝 높이 T(x, y) = z인 선을 따라 벽을 돎.
// T를 격자에서 구해 마칭 스퀘어로 선의 자리를 찾은 뒤, 선 위의 점은 정확한 T로 이분해서 구함 (T ≤ z인 쪽 = 파고들지 않는 쪽을 고름)
export const CAM_WATER_LEVELS = 2000;
function camWater(F, o, { zTop, zBot, zSafe, r }, { mv, cut, at, info }) {
  const n = Math.max(1, Math.ceil((zTop - zBot) / o.zs - 1e-9)); if (n > CAM_WATER_LEVELS) throw new Error(`높이 단계가 ${CAM_WATER_LEVELS}개를 넘습니다 — 높이 간격을 늘리세요`);
  const dz = (zTop - zBot) / n, B = F.box, W0 = B[2] - B[0] + 2 * r, H0 = B[3] - B[1] + 2 * r, cell = Math.max(Math.min(r / 2, 1), Math.sqrt(W0 * H0 / 250000)), gx = B[0] - r - cell * 1.37, gy = B[1] - r - cell * 1.41, nx = Math.ceil((W0 + 2.8 * cell) / cell) + 1, ny = Math.ceil((H0 + 2.85 * cell) / cell) + 1;
  const tip = (x, y) => F.drop(x, y, r) - r, T = new Float64Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = tip(gx + i * cell, gy + j * cell);
  const TOL = 0.003, HIT = 4e-4, sinS = Math.sin(o.steep * Math.PI / 180), d0 = Math.min(0.01, r * 0.002), levels = [], D2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = info.water = { levels: n, dz, runs: 0, closed: 0, links: 0, lifts: 0, len: 0, cell }; let pts = 0;
  for (let k = 1; k <= n; k++) {
    const z = k === n ? zBot : zTop - k * dz, e = z + 1e-6, In = (x, y) => tip(x, y) > e, L = []; levels.push(L);
    const bis = (ix, iy, ox, oy) => { while (Math.hypot(ix - ox, iy - oy) > HIT) { const mx = (ix + ox) / 2, my = (iy + oy) / 2; if (In(mx, my)) { ix = mx; iy = my; } else { ox = mx; oy = my; } } return [ox, oy]; };
    const next = new Map(), X = new Map();
    for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
      const a = j * nx + i, c = [a, a + 1, a + nx + 1, a + nx], q = c.map(v => T[v] > e), s = q[0] + q[1] + q[2] + q[3]; if (!s || s === 4) continue;
      const E = [2 * a, 2 * (a + 1) + 1, 2 * (a + nx), 2 * a + 1], st = [], en = []; for (let m = 0; m < 4; m++) { if (q[m] && !q[(m + 1) % 4]) st.push(m); else if (!q[m] && q[(m + 1) % 4]) en.push(m); }
      const mid = st.length < 2 || In(gx + (i + 0.5) * cell, gy + (j + 0.5) * cell);
      for (const m of st) { const t = st.length < 2 ? en[0] : mid ? (m + 1) % 4 : (m + 3) % 4; next.set(E[m], E[t]); // 안쪽(남길 쪽)이 왼쪽
        const u = c[m], v = c[(m + 1) % 4]; X.set(E[m], bis(gx + u % nx * cell, gy + Math.floor(u / nx) * cell, gx + v % nx * cell, gy + Math.floor(v / nx) * cell)); }
    }
    while (next.size) {
      const s0 = next.keys().next().value, P = []; let c = s0; do { P.push(X.get(c)); const t = next.get(c); next.delete(c); c = t; } while (c !== s0 && next.has(c));
      if (c !== s0) continue;
      const Q = [], cutAt = new Set(); // cutAt = 이어 갈 수 없는 자리
      const ref = (A, C, d) => {
        const l = D2(A, C); if (l < 0.02 || d > 9) return; const mx = (A[0] + C[0]) / 2, my = (A[1] + C[1]) / 2, ux = -(C[1] - A[1]) / l, uy = (C[0] - A[0]) / l, h = v => In(mx + ux * v, my + uy * v), a = h(0);
        if (a ? !h(-TOL) : h(TOL)) return; let v = TOL * 2, w = a ? 0 : 0; const g = a ? -1 : 1, lim = Math.max(l, 0.1);
        while (h(g * v) === a) { w = v; v *= 2; if (v > lim) { if (a) cutAt.add(Q.length); return; } }
        const M = a ? bis(mx - ux * w, my - uy * w, mx - ux * v, my - uy * v) : bis(mx + ux * v, my + uy * v, mx + ux * w, my + uy * w); ref(A, M, d + 1); Q.push(M); ref(M, C, d + 1);
      };
      for (let i = 0; i < P.length; i++) { Q.push(P[i]); ref(P[i], P[(i + 1) % P.length], 0); }
      const N = Q.length, len = [], ok = []; let all = true;
      for (let i = 0; i < N; i++) { // 조각마다 닿는 면의 기울기 (안쪽으로 조금 들어간 점에서)
        const A = Q[i], C = Q[(i + 1) % N], l = D2(A, C); len.push(l); let y = !cutAt.has(i + 1);
        if (y && sinS > 0) { y = i ? ok[i - 1] : true; if (l > 1e-9) { const mx = (A[0] + C[0]) / 2, my = (A[1] + C[1]) / 2, ux = -(C[1] - A[1]) / l, uy = (C[0] - A[0]) / l; for (let v = d0; v <= 0.2; v *= 2) if (In(mx + ux * v, my + uy * v)) { y = F.off >= r * sinS - 1e-9; break; } } }
        ok.push(y); if (!y) all = false;
      }
      const add = (R, closed) => { let q = R; if (o.climb) q = q.slice().reverse(); L.push({ P: q, closed, k, z, done: false, b: q.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]) }); pts += q.length; if (pts > 400000) throw new Error('경로가 너무 깁니다 — 높이 간격을 늘리세요'); };
      const thin = (R, a, b, on) => { const st = [[a, b]]; on[a] = on[b] = 1; while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const dx = R[b][0] - R[a][0], dy = R[b][1] - R[a][1], l = Math.hypot(dx, dy); let bd = 0.001, bi = -1; for (let i = a + 1; i < b; i++) { const d = l > 1e-9 ? Math.abs((R[i][0] - R[a][0]) * dy - (R[i][1] - R[a][1]) * dx) / l : D2(R[i], R[a]); if (d > bd) { bd = d; bi = i; } } if (bi > 0) { on[bi] = 1; st.push([a, bi], [bi, b]); } } };
      const slim = R => { const on = new Uint8Array(R.length); thin(R, 0, R.length - 1, on); return R.filter((_, i) => on[i]); };
      const loop = () => add(slim([...Q, Q[0]]), true);
      if (all) { loop(); continue; }
      const st = ok.findIndex((v, i) => v && !ok[(i + N - 1) % N]); if (st < 0) continue;
      const S = []; for (let m = 0; m < N; m++) { const i = (st + m) % N, l = S[S.length - 1]; if (l && l.y === ok[i]) { l.n++; l.l += len[i]; l.hard ||= cutAt.has(i + 1); } else S.push({ y: ok[i], i: m, n: 1, l: len[i], hard: cutAt.has(i + 1) }); } // 가파른 구간·완만한 구간이 번갈아
      for (const g of S) if (!g.y && !g.hard && g.l < r * 0.5) g.y = true; // 짧게 끊긴 곳은 이어서
      if (S.every(g => g.y)) { loop(); continue; }
      const f = S.findIndex((g, i) => g.y && !S[(i + S.length - 1) % S.length].y); let R = null, tl = 0;
      const end = () => { if (R && tl > r * 0.1) add(slim(R), false); R = null; tl = 0; };
      for (let m = 0; m < S.length; m++) { const g = S[(f + m) % S.length]; if (!g.y) { end(); continue; } for (let h = 0; h < g.n; h++) { const i = (st + g.i + h) % N; if (!R) R = [Q[i]]; R.push(Q[(i + 1) % N]); tl += len[i]; } } end();
    }
  }
  // 순서: 벽 하나를 따라 내려가되, 위 높이에 아직 안 깎은 선이 공구 지름 안에 있으면 그것부터
  const near = (a, b, g) => { if (a.b[0] - g > b.b[2] || b.b[0] - g > a.b[2] || a.b[1] - g > b.b[3] || b.b[1] - g > a.b[3]) return false; const sg = (p, q, c) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l)) : 0; return Math.hypot(p[0] + dx * t - c[0], p[1] + dy * t - c[1]); };
    for (const [u, v] of [[a, b], [b, a]]) for (const c of u.P) for (let i = 1; i < v.P.length; i++) if (sg(v.P[i - 1], v.P[i], c) < g) return true; return false; };
  const entry = c => { const p = at(); if (!p) return [0, 0]; let b = Infinity, bi = 0; for (let i = 0, m = c.closed ? c.P.length - 1 : 1; i < m; i++) { const d = D2(c.P[i], p); if (d < b) { b = d; bi = i; } } return [b, bi]; };
  const linkOk = (c, d, i) => { const p = at(); if (!p || p[2] < c.z - 1e-9 || p[2] > c.z + 2.5 * dz || d > Math.max(3 * dz, r)) return 0; const q = c.P[i], m = Math.max(2, Math.ceil(d / Math.min(0.2, r / 8))); let way = 1; for (let u = 1; u < m; u++) { const t = u / m, h = tip(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t); if (h > p[2] + 0.004) return 0; if (h > p[2] + (c.z - p[2]) * t + 0.004) way = 2; } return way; }; // 1 = 비스듬히, 2 = 옆으로 간 뒤 곧게
  let lo = 0, last = null;
  for (;;) {
    while (lo < n && levels[lo].every(c => c.done)) lo++; if (lo >= n) break;
    let pick = null, pi = 0, pd = Infinity, link = 0;
    if (last && last.k < n) for (const c of levels[last.k]) { if (c.done) continue; const [d, i] = entry(c); const w = d < pd && linkOk(c, d, i); if (!w) continue; let free = true; for (let k = lo; k < last.k && free; k++) for (const u of levels[k]) if (!u.done && near(u, c, o.tool)) { free = false; break; } if (free) { pick = c; pi = i; pd = d; link = w; } }
    if (!pick) { for (const c of levels[lo]) { if (c.done) continue; const [d, i] = entry(c); if (d < pd || !pick) { pick = c; pi = i; pd = d; } } link = linkOk(pick, pd, pi); }
    const c = pick, q = c.closed ? [...c.P.slice(pi, -1), ...c.P.slice(0, pi + 1)] : c.P, s = q[0], p = at();
    if (link) { if (link === 2) mv('feed', [s[0], s[1], p[2]]); cut([s[0], s[1], c.z]); W.links++; } else { if (p) { mv('rapid', [p[0], p[1], zSafe]); W.lifts++; } mv('rapid', [s[0], s[1], zSafe]); mv('rapid', [s[0], s[1], zTop + Math.min(1, o.safe)]); mv('plunge', [s[0], s[1], c.z]); }
    for (let i = 1; i < q.length; i++) { W.len += D2(q[i], q[i - 1]); mv('feed', [q[i][0], q[i][1], c.z]); }
    c.done = true; last = c; W.runs++; if (c.closed) W.closed++;
  }
  W.scal = camScallop(r, dz); W.scalS = o.steep >= 1 ? camScallop(r, dz / Math.sin(o.steep * Math.PI / 180)) : null;
}
export function camSurf(tri, opt) {
  const o = camCheck({ ...opt, op: 'surf' }), r = o.tool / 2, rl = o.rough ? o.rl : 0, F = camSurfField(tri, r + rl);
  const zTop = F.top, zSafe = zTop + o.safe, zBot = o.sd > 0 ? Math.max(F.bot, zTop - o.sd) : F.bot; if (!(zTop - zBot > 1e-6)) throw new Error('바디에 깎을 높이가 없습니다');
  const gap = o.gapBy === 'scal' ? camGapOf(r, o.scal) : o.gap, gR = o.tool * o.over / 100, ds = Math.max(0.02, r / 4), B = F.box, pad = r + rl;
  const lines = (deg, g) => { // 줄 목록: 가공 방향 deg, 간격 g 이하로 고르게
    const a = deg * Math.PI / 180, cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2, W = (B[2] - B[0]) / 2, H = (B[3] - B[1]) / 2, c = Math.cos(a), s = Math.sin(a);
    const U = Math.abs(c) * W + Math.abs(s) * H + pad, V = Math.abs(s) * W + Math.abs(c) * H + pad, n = Math.max(1, Math.ceil(2 * V / g - 1e-9)), out = [];
    if (n > 20000 || n * 2 * U / ds > 3e6) throw new Error('줄이 너무 많습니다 — 줄 간격이나 남는 높이를 늘리세요');
    for (let i = 0; i <= n; i++) { const v = -V + 2 * V * i / n; out.push([cx - c * U - s * v, cy - s * U + c * v, cx + c * U - s * v, cy + s * U + c * v]); } out.g = 2 * V / n; return out;
  };
  const moves = [], info = { surf: true, box: B, entry: 'plunge', gap: 0, scallop: 0, lines: 0, runs: 0, levels: 0, links: 0, lifts: 0, roughLen: 0, tris: F.n };
  let pos = null; const mv = (t, p) => { if (pos && Math.abs(p[0] - pos[0]) < 1e-9 && Math.abs(p[1] - pos[1]) < 1e-9 && Math.abs(p[2] - pos[2]) < 1e-9) return; moves.push({ t, p }); pos = p; if (moves.length > 400000) throw new Error('경로가 너무 깁니다 — 줄 간격이나 남는 높이를 늘리세요'); };
  const cut = p => mv(pos[2] - p[2] > 1.7 * Math.hypot(p[0] - pos[0], p[1] - pos[1]) ? 'plunge' : 'feed', p); // 60°보다 가파르게 내려가면 내림 속도
  const pass = (L, f, flink) => { // 줄을 차례로: 지그재그면 다음 줄로 표면을 따라 이어 감
    let flip = false;
    for (const l of L) {
      const R = flip ? camTrace(l[2], l[3], l[0], l[1], f, ds) : camTrace(l[0], l[1], l[2], l[3], f, ds); if (!R.length) continue;
      for (const P of R) {
        if (P.length < 2) continue; const s = P[0]; let ok = false;
        if (pos && o.zig && Math.hypot(s[0] - pos[0], s[1] - pos[1]) <= Math.max(L.g * 3, r)) {
          const K = camTrace(pos[0], pos[1], s[0], s[1], flink, ds);
          if (K.length === 1 && Math.hypot(K[0][0][0] - pos[0], K[0][0][1] - pos[1]) < 1e-6 && Math.hypot(K[0][K[0].length - 1][0] - s[0], K[0][K[0].length - 1][1] - s[1]) < 1e-6) { for (const p of K[0]) cut(p); cut(s); ok = true; info.links++; }
        }
        if (!ok) { if (pos) { mv('rapid', [pos[0], pos[1], zSafe]); info.lifts++; } mv('rapid', [s[0], s[1], zSafe]); mv('rapid', [s[0], s[1], zTop + Math.min(1, o.safe)]); mv('plunge', s); }
        for (let i = 1; i < P.length; i++) cut(P[i]); info.runs++;
      }
      if (o.zig) flip = !flip;
    }
  };
  if (o.rough) { // 황삭: 깊이 단계마다 max(형상 + 여유, 그 높이), 앞 단계에서 이미 닿은 곳은 건너뜀
    const n = Math.max(1, Math.ceil((zTop - zBot) / o.step - 1e-9)), L = lines(o.ang, gR);
    for (let k = 1; k <= n; k++) {
      const z = k === n ? zBot : zTop - k * o.step, prev = zTop - (k - 1) * o.step;
      const tip = (x, y) => { const c = F.drop(x, y, r + rl); return c === -Infinity ? null : c - r; };
      pass(L, (x, y) => { const t = tip(x, y); return t == null || t >= prev - 1e-9 ? null : Math.max(t, z); }, (x, y) => { const t = tip(x, y); return t == null ? null : Math.max(t, z); });
    }
    info.levels = n; let q = null; for (const m of moves) { if (q && m.t !== 'rapid') info.roughLen += Math.hypot(m.p[0] - q[0], m.p[1] - q[1], m.p[2] - q[2]); q = m.p; }
  }
  if (o.strat !== 'lines') camWater(F, o, { zTop, zBot, zSafe, r }, { mv, cut, at: () => pos, info });
  const flatMax = o.strat === 'both' ? r * Math.sin(Math.min(89.5, o.steep + 3) * Math.PI / 180) : Infinity; // 등고선이 맡은 가파른 곳은 줄 가공에서 뺌 (3° 겹침)
  // 다듬질: 닿은 곳이 바디 밖의 날카로운 모서리뿐이면(벽을 타고 넘어감) 줄 간격만큼만 넘어감
  for (const deg of o.strat === 'water' ? [] : o.cross ? [o.ang, o.ang + 90] : [o.ang]) {
    const L = lines(deg, gap); info.gap = Math.max(info.gap, L.g); info.lines += L.length;
    const tip = (x, y) => { const c = F.drop(x, y, r); if (c === -Infinity) return null; return Math.max(c - r, zBot); };
    pass(L, (x, y) => { const z = tip(x, y); if (z == null) return null; if (!F.soft && F.off > L.g && F.height(x, y) === -Infinity) return null; if (F.off > flatMax && z > zBot + 1e-9) return null; return z; }, tip);
  }
  if (o.strat === 'water' && !info.water.runs) throw new Error('이 각도보다 가파른 벽이 없습니다 — 가파른 기준을 낮추세요');
  if (!moves.length) throw new Error('가공할 경로가 없습니다');
  mv('rapid', [pos[0], pos[1], zSafe]);
  info.scallop = camScallop(r, info.gap); info.scallop45 = camScallop(r, info.gap * Math.SQRT2);
  const st = { feed: 0, plunge: 0, rapid: 0 }; let prev = null; for (const m of moves) { if (prev) st[m.t] += Math.hypot(m.p[0] - prev[0], m.p[1] - prev[1], m.p[2] - prev[2]); prev = m.p; }
  return { moves, opt: o, len: st, time: (st.feed / o.feed + st.plunge / o.plunge + st.rapid / CAM_RAPID) * 60, info, zSafe, zTop, zBot, field: F };
}

// G2/G3 원호 맞춤: 이어진 이송(feed) 점들이 한 원(XY) 위에 있고 Z가 각도에 비례하면(나선) 원호 하나로
// 돌려주는 목록: {t, p} 그대로 또는 {t:'arc', p:끝점, c:[cx,cy], cw, n:합친 점 수}
export const CAM_ARC_TOL = 0.005;
export function camArcs(moves, tol = CAM_ARC_TOL) {
  const out = []; let prev = null, i = 0;
  const fit = (Q, a, b) => { // Q[a..b] 원호인가 → {c, R, sw} | null
    const A = Q[a], M = Q[(a + b) >> 1], B = Q[b];
    const ax = A[0], ay = A[1], bx = M[0], by = M[1], cx = B[0], cy = B[1], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-12) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d, R = Math.hypot(ax - ux, ay - uy);
    if (!(R >= 0.05 && R <= 5000)) return null;
    let sw = 0, sg = 0; const th = [0];
    for (let k = a; k < b; k++) {
      const p = Q[k], q = Q[k + 1]; if (Math.abs(Math.hypot(q[0] - ux, q[1] - uy) - R) > tol) return null;
      const t = Math.atan2((p[0] - ux) * (q[1] - uy) - (p[1] - uy) * (q[0] - ux), (p[0] - ux) * (q[0] - ux) + (p[1] - uy) * (q[1] - uy));
      if (Math.abs(t) < 1e-9 || Math.abs(t) > Math.PI / 4) return null;
      const s = Math.sign(t); if (sg && s !== sg) return null; sg = s;
      if (R * (1 - Math.cos(t / 2)) > 4 * tol) return null; // 긴 직선 변(다각형)은 원호로 보지 않음
      sw += t; th.push(sw);
    }
    if (Math.abs(sw) > 2 * Math.PI * (359 / 360)) return null;
    const z0 = Q[a][2], z1 = Q[b][2];
    for (let k = a; k <= b; k++) if (Math.abs(Q[k][2] - (z0 + (z1 - z0) * th[k - a] / sw)) > 1e-3) return null;
    return { c: [ux, uy], R, sw };
  };
  while (i < moves.length) {
    const m = moves[i];
    if (m.t !== 'feed' || !prev) { out.push(m); prev = m.p; i++; continue; }
    let j = i; while (j < moves.length && moves[j].t === 'feed') j++;
    const Q = [prev, ...moves.slice(i, j).map(x => x.p)]; // Q[0] = 앞 점
    let a = 0;
    while (a < Q.length - 1) {
      let best = null, bb = -1;
      if (Q.length - 1 - a >= 3) {
        let lo = a + 3; let f = fit(Q, a, lo);
        if (f) { best = f; bb = lo; let step = 1; // 늘려 가며 가장 긴 원호
          for (let b = lo + 1; b < Q.length; b++) { const g = fit(Q, a, b); if (!g) { if (++step > 2) break; continue; } best = g; bb = b; step = 1; } }
      }
      if (best) { out.push({ t: 'arc', p: Q[bb], c: best.c, cw: best.sw < 0, n: bb - a }); a = bb; }
      else { out.push({ t: 'feed', p: Q[a + 1] }); a++; }
    }
    prev = Q[Q.length - 1]; i = j;
  }
  return out;
}
// 드릴: 고정 사이클(G98 = 구멍 사이는 안전 높이로) 또는 풀어 쓴 G0/G1
function camDrillBlock(res, title, zFrom) {
  const o = res.opt, n3 = camN3, I = res.info, tap = camIsTap(o), pk = !tap && o.cyc !== 'drill', name = tap ? (o.lh ? 'G74' : 'G84') : pk ? (o.cyc === 'peck' ? 'G83' : 'G73') : o.dwell > 0 ? 'G82' : 'G81';
  const head = [`(Draftline CAM - ${tap ? 'tap' : 'drill'} ${I.count} hole${I.count > 1 ? 's' : ""}${title ? ' - ' + String(title).replace(/[()\r\n]/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 60) : ''})`,
    tap ? `(tool M${n3(o.tool)} x ${n3(o.tp)} tap, ${name} ${o.lh ? 'left' : 'right'} hand, feed = pitch x rpm = ${n3(o.plunge)} mm/min, Z = tap tip, needs rigid tapping or a floating holder)` : `(tool D${n3(o.tool)} mm drill, point ${n3(o.tip)} deg, ${o.can ? name : 'no canned cycle'}${pk ? `, ${o.cyc === 'peck' ? 'full retract' : 'chip break'} peck ${n3(o.peck)} mm` : ''}${!pk && o.dwell > 0 ? `, dwell ${n3(o.dwell)} s` : ''}, Z = drill point)`,
    `(top Z${n3(res.zTop)}, bottom Z${n3(res.zBot)}, safe Z${n3(res.zSafe)}, est. ${Math.ceil(res.time)} s)`], L = [];
  if (o.can || tap) {
    L.push(`G0 X${n3(I.holes[0].x)} Y${n3(I.holes[0].y)}`); let z = '';
    I.holes.forEach((h, i) => { const Z = n3(h.tip); L.push(i ? `X${n3(h.x)} Y${n3(h.y)}${Z !== z ? ' Z' + Z : ''}` : `G98 ${name} X${n3(h.x)} Y${n3(h.y)} Z${Z} R${n3(res.zR)}${pk ? ' Q' + n3(o.peck) : name === 'G82' ? ' P' + n3(o.dwell) : ''} F${n3(o.plunge)}`); z = Z; });
    L.push('G80'); return { head, L, arcs: 0 };
  }
  let x = NaN, y = NaN, z = zFrom, g = -1, f = false;
  for (const m of res.moves) {
    if (m.t === 'dwell') { L.push(`G4 P${n3(m.s)}`); continue; }
    const [mx, my, mz] = m.p.map(v => +n3(v)), gc = m.t === 'rapid' ? 0 : 1; let w = '';
    if (mx !== x) w += ` X${n3(mx)}`; if (my !== y) w += ` Y${n3(my)}`; if (mz !== z) w += ` Z${n3(mz)}`; if (!w) continue;
    if (gc && !f) { w += ` F${n3(o.plunge)}`; f = true; }
    L.push(((gc === g ? '' : 'G' + gc) + w).trim()); x = mx; y = my; z = mz; g = gc;
  }
  return { head, L, arcs: 0 };
}
// 설명 줄 3개와 본문 줄(급속 이동으로 시작). zFrom = 시작할 때 공구 높이
function camBlock(res, title, zFrom) {
  if (res.opt.op === 'drill') return camDrillBlock(res, title, zFrom);
  const surf = res.opt.op === 'surf', o = surf ? { ...res.opt, arcs: camHasArcs(res.opt) } : res.opt, wl = surf && res.info.water, n3 = v => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); }, n4 = v => { const r = Math.round(v * 10000) / 10000; return String(Object.is(r, -0) ? 0 : r); };
  const ent = res.info && res.info.entry && res.info.entry !== 'plunge' ? `, entry ${res.info.entry} ${n3(o.ramp)} deg` : '';
  const L = [`(Draftline CAM - ${surf ? (o.strat === 'water' ? '3D waterline' : o.strat === 'both' ? '3D waterline + parallel' : '3D surface') : o.op === 'pocket' ? 'pocket' : 'profile ' + o.side}${title ? ' - ' + String(title).replace(/[()\r\n]/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 60) : ''})`,
    surf ? `(tool D${n3(o.tool)} mm ball end mill${wl ? `, waterline Z step ${n3(wl.dz)} mm on slopes over ${n3(o.steep)} deg` : ''}${o.strat === 'water' ? '' : `, parallel ${n3(o.ang)} deg${o.cross ? ' + ' + n3(o.ang + 90) + ' deg' : ''}, line spacing ${n3(res.info.gap)} mm, scallop ${n4(res.info.scallop)} mm`}${o.rough ? `, roughing ${res.info.levels} levels, allowance ${n3(o.rl)} mm` : ''}, Z = tool tip)` : `(tool D${n3(o.tool)} mm flat end mill, depth ${n3(o.depth)} mm, step ${n3(o.step)} mm${o.op === 'pocket' ? `, stepover ${n3(o.over)}%` : ''}${o.tabs ? `, tabs ${o.tabs} x ${n3(o.tabW)} x ${n3(o.tabH)} mm` : ''}${ent}${res.info.rest ? `, rest after D${n3(o.prev)} mm` : ''})`,
    `(top Z${n3(res.zTop)}, bottom Z${n3(res.zBot)}, safe Z${n3(res.zSafe)}, est. ${Math.ceil(res.time)} s)`];
  const head = L.splice(0);
  let x = NaN, y = NaN, z = zFrom, fr = NaN, g = -1, arcs = 0;
  for (const m of (o.arcs ? camArcs(res.moves, surf ? 0.002 : CAM_ARC_TOL) : res.moves)) {
    const [mx, my, mz] = m.p.map(v => +n3(v));
    if (m.t === 'arc') {
      const gc = m.cw ? 2 : 3; let w = 'G' + gc + ` X${n3(mx)} Y${n3(my)}`; if (mz !== z) w += ` Z${n3(mz)}`;
      w += ` I${n4(m.c[0] - x)} J${n4(m.c[1] - y)}`; if (o.feed !== fr) { w += ` F${n3(o.feed)}`; fr = o.feed; }
      L.push(w); x = mx; y = my; z = mz; g = gc; arcs++; continue;
    }
    const gc = m.t === 'rapid' ? 0 : 1, s = gc === g ? '' : 'G' + gc;
    let w = s; if (mx !== x) w += ` X${n3(mx)}`; if (my !== y) w += ` Y${n3(my)}`; if (mz !== z) w += ` Z${n3(mz)}`;
    if (w === s) continue;
    if (m.t !== 'rapid') { const f = m.t === 'plunge' ? o.plunge : o.feed; if (f !== fr) { w += ` F${n3(f)}`; fr = f; } }
    L.push(w.trim()); x = mx; y = my; z = mz; g = gc;
  }
  return { head, L, arcs };
}
const camN3 = v => { const r = Math.round(v * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };
export function camGcode(res, title) {
  const o = res.opt, B = camBlock(res, title, res.zSafe); camGcode.arcs = B.arcs;
  return [...B.head, 'G21', 'G90', 'G17', 'G94', ...(camHasArcs(o) ? ['G91.1'] : []), `G0 Z${camN3(res.zSafe)}`, `S${Math.round(o.rpm)} ${camSpin(o)}`, ...B.L, 'M5', 'M30', ''].join('\n');
}
// 여러 가공을 차례로: 같은 공구(종류·지름)는 같은 번호, 공구가 바뀌면 M5 → T M6. 가공 사이는 가장 높은 안전 높이로 이동
const camSpin = o => camIsTap(o) && o.lh ? 'M4' : 'M3'; // 왼나사 탭은 거꾸로 돌며 들어감
export const camToolKey = o => camIsTap(o) ? `T${camN3(o.tool)}@${camN3(o.tp)}${o.lh ? 'L' : ''}` : o.op === 'drill' ? `D${camN3(o.tool)}@${camN3(o.tip)}` : (o.op === 'surf' ? 'B' : 'F') + camN3(o.tool);
export const camToolOf = k => { const [d, tip] = k.slice(1).split('@'); if (k[0] === 'T') return { type: 'tap', d: +d, pitch: parseFloat(tip), left: tip.endsWith('L') }; return { type: k[0] === 'B' ? 'ball' : k[0] === 'D' ? 'drill' : 'flat', d: +d, ...(tip ? { tip: +tip } : {}) }; };
export function camTools(list) { const keys = []; for (const r of list) { const k = camToolKey(r.opt || r); if (!keys.includes(k)) keys.push(k); } return keys; }
export function camGcodeAll(list, opt = {}) {
  const keys = camTools(list), Z = camN3(Math.max(...list.map(r => r.zSafe))), T = r => keys.indexOf(camToolKey(r.opt)) + 1; let arcs = 0, tool = 0, rpm = -1;
  const L = [`(Draftline CAM - ${list.length} operations, ${keys.length} tools, est. ${Math.ceil(list.reduce((s, r) => s + r.time, 0))} s without tool changes)`];
  keys.forEach((k, i) => { const t = camToolOf(k); L.push(`(T${i + 1} = D${camN3(t.d)} mm ${t.type === 'tap' ? `tap, pitch ${camN3(t.pitch)}${t.left ? ' left hand' : ''}` : t.type === 'drill' ? `drill, point ${camN3(t.tip)} deg` : t.type + ' end mill'})`); });
  if (keys.length > 1) L.push(opt.g43 ? '(tool lengths come from the machine tool table, G43)' : '(set the tool length after every tool change)');
  L.push('G21', 'G90', 'G17', 'G94', ...(list.some(r => camHasArcs(r.opt)) ? ['G91.1'] : []));
  list.forEach((r, i) => {
    const B = camBlock(r, '', +Z), n = T(r), s = Math.round(r.opt.rpm); arcs += B.arcs;
    L.push(`(--- operation ${i + 1} ---)`, ...B.head);
    if (n !== tool) { if (tool) L.push('M5'); L.push(`${opt.g43 && !tool ? '' : 'G0 Z' + Z}`, `T${n} M6`, ...(opt.g43 ? [`G0 G43 H${n} Z${Z}`] : [`G0 Z${Z}`]), `S${s} ${camSpin(r.opt)}`); }
    else { L.push(`G0 Z${Z}`); if (s !== rpm) L.push(`S${s} ${camSpin(r.opt)}`); }
    tool = n; rpm = s;
    const p = r.moves[0].p; L.push(`G0 X${camN3(p[0])} Y${camN3(p[1])}`, `G0 Z${camN3(p[2])}`, ...B.L.slice(1));
  });
  L.push(`G0 Z${Z}`, 'M5', ...(opt.g43 ? ['G49'] : []), 'M30', '');
  camGcodeAll.arcs = arcs; return L.filter((l, i) => l !== '' || i === L.length - 1).join('\n');
}
// 재료 제거 시뮬레이션: 소재(대상 윤곽 bbox + 공구 지름, 가공 시작 높이 → 바닥) 높이 지도에 평엔드밀을 쓸어 남은 재료
// st = 이전 결과(진행을 늘릴 때 이어서 계산), frac = 가공 길이 기준 진행 0~1
// res.before = 앞서 끝난 가공들(같은 소재) — 그것들을 다 깎은 상태에서 시작
export function camSim(res, frac, st) {
  const prior = res.before || [], o = res.opt, zTop = Math.max(res.zTop, ...prior.map(q => q.zTop)), floorOf = q => q.zStock ?? q.zBot, zBot = Math.min(floorOf(res), ...prior.map(floorOf)), B = res.info.box, pad = Math.max(o.tool, ...prior.map(q => q.opt.tool)) + 1; let r = camCutR(o);
  frac = Math.max(0, Math.min(1, +frac || 0));
  if (!st || st.res !== res || frac < st.frac) {
    const x0 = B[0] - pad, y0 = B[1] - pad, W = B[2] - B[0] + 2 * pad, H = B[3] - B[1] + 2 * pad;
    const cell = o.op === 'drill' ? Math.max(Math.sqrt(W * H / 160000), Math.max(W, H) / 800) : Math.max(Math.sqrt(W * H / 90000), Math.max(W, H) / 600), nx = Math.max(2, Math.round(W / cell)), ny = Math.max(2, Math.round(H / cell)), cx = W / nx, cy = H / ny;
    const h = new Float32Array(nx * ny).fill(zTop);
    let tot = 0; const len = []; let prev = null;
    for (const m of res.moves) { const l = prev && m.t !== 'rapid' ? Math.hypot(m.p[0] - prev[0], m.p[1] - prev[1], m.p[2] - prev[2]) : 0; len.push(l); tot += l; prev = m.p; }
    st = { res, frac: 0, h, nx, ny, x0, y0, cx, cy, W, H, len, tot, k: 0, done: 0, part: 0, tool: null, stock: W * H * (zTop - zBot), zTop, zBot, was: 0 };
    st.fresh = prior.length > 0;
  }
  const { h, nx, ny, x0, y0, cx, cy } = st, M = res.moves;
  const ball = (A, Bp) => { // 볼 엔드밀: 칸마다 구가 지나간 가장 낮은 높이 (이동 거리 s에 대해 볼록 → 닫힌 식)
    if (Math.min(A[2], Bp[2]) >= zTop - 1e-9) return;
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], L = Math.hypot(dx, dy), m = L > 1e-9 ? (Bp[2] - A[2]) / L : 0, w0 = m / Math.sqrt(1 + m * m), za = L > 1e-9 ? A[2] : Math.min(A[2], Bp[2]);
    const i0 = Math.max(0, Math.floor((Math.min(A[0], Bp[0]) - r - x0) / cx - 0.5)), i1 = Math.min(nx - 1, Math.ceil((Math.max(A[0], Bp[0]) + r - x0) / cx - 0.5));
    const j0 = Math.max(0, Math.floor((Math.min(A[1], Bp[1]) - r - y0) / cy - 0.5)), j1 = Math.min(ny - 1, Math.ceil((Math.max(A[1], Bp[1]) + r - y0) / cy - 0.5));
    for (let j = j0; j <= j1; j++) { const py = y0 + (j + 0.5) * cy - A[1];
      for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * cx - A[0], u = L > 1e-9 ? (px * dx + py * dy) / L : 0, e2 = r * r - (px * px + py * py - u * u); if (e2 < 0) continue;
        const e = Math.sqrt(e2), lo = Math.max(0, u - e), hi = Math.min(L, u + e); if (lo > hi) continue;
        const s = Math.max(lo, Math.min(hi, u - e * w0)), z = za + m * s + r - Math.sqrt(Math.max(0, e2 - (u - s) * (u - s))), c = j * nx + i; if (z < h[c]) h[c] = z < zBot ? zBot : z; } }
  };
  const flat = (A, Bp) => { // A→B 직선을 지나는 평엔드밀 (바닥 = 그 자리를 지날 때 가장 낮은 Z)
    if (Math.min(A[2], Bp[2]) >= zTop - 1e-9) return;
    const dx = Bp[0] - A[0], dy = Bp[1] - A[1], d2 = dx * dx + dy * dy;
    const i0 = Math.max(0, Math.floor((Math.min(A[0], Bp[0]) - r - x0) / cx - 0.5)), i1 = Math.min(nx - 1, Math.ceil((Math.max(A[0], Bp[0]) + r - x0) / cx - 0.5));
    const j0 = Math.max(0, Math.floor((Math.min(A[1], Bp[1]) - r - y0) / cy - 0.5)), j1 = Math.min(ny - 1, Math.ceil((Math.max(A[1], Bp[1]) + r - y0) / cy - 0.5));
    for (let j = j0; j <= j1; j++) { const py = y0 + (j + 0.5) * cy - A[1];
      for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * cx - A[0], w2 = px * px + py * py; let z;
        if (d2 < 1e-12) { if (w2 > r * r) continue; z = Math.min(A[2], Bp[2]); }
        else { const wd = px * dx + py * dy, disc = wd * wd - d2 * (w2 - r * r); if (disc < 0) continue; const sq = Math.sqrt(disc); const t0 = Math.max(0, (wd - sq) / d2), t1 = Math.min(1, (wd + sq) / d2); if (t0 > t1) continue; z = Math.min(A[2] + (Bp[2] - A[2]) * t0, A[2] + (Bp[2] - A[2]) * t1); }
        const c = j * nx + i; if (z < h[c]) h[c] = z < zBot ? zBot : z; } }
  };
  let half = 1; // 드릴: 끝이 원뿔 — 곧게만 내려감
  const bore = (A, Bp) => {
    const z0 = Math.min(A[2], Bp[2]); if (z0 >= zTop - 1e-9) return;
    const i0 = Math.max(0, Math.floor((A[0] - r - x0) / cx - 0.5)), i1 = Math.min(nx - 1, Math.ceil((A[0] + r - x0) / cx - 0.5)), j0 = Math.max(0, Math.floor((A[1] - r - y0) / cy - 0.5)), j1 = Math.min(ny - 1, Math.ceil((A[1] + r - y0) / cy - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const e = Math.hypot(x0 + (i + 0.5) * cx - A[0], y0 + (j + 0.5) * cy - A[1]); if (e > r) continue; const z = z0 + e * half, c = j * nx + i; if (z < h[c]) h[c] = z < zBot ? zBot : z; }
  };
  const pick = q => { half = q.op === 'drill' && q.cyc !== 'tap' ? 1 / Math.tan(q.tip * Math.PI / 360) : camIsTap(q) ? 0 : 1; return q.op === 'surf' ? ball : q.op === 'drill' ? bore : flat; };
  if (st.fresh) { // 앞 가공들
    for (const q of prior) { r = camCutR(q.opt); const cut = pick(q.opt); for (let i = 1; i < q.moves.length; i++) if (q.moves[i].t !== 'rapid') cut(q.moves[i - 1].p, q.moves[i].p); }
    r = camCutR(o); st.fresh = false; let s = 0; for (let c = 0; c < h.length; c++) s += zTop - h[c]; st.was = s * cx * cy;
  }
  const stamp = pick(o), goal = frac * st.tot; let k = st.k, done = st.done;
  while (k < M.length) {
    const l = st.len[k]; if (k === 0 || l === 0) { k++; continue; }
    const A = M[k - 1].p, P = M[k].p;
    if (done + l <= goal + 1e-9) { stamp(A, P); done += l; k++; continue; }
    const t = (goal - done) / l; if (t > 0) stamp(A, [A[0] + (P[0] - A[0]) * t, A[1] + (P[1] - A[1]) * t, A[2] + (P[2] - A[2]) * t]);
    st.tool = [A[0] + (P[0] - A[0]) * t, A[1] + (P[1] - A[1]) * t, A[2] + (P[2] - A[2]) * t]; break;
  }
  if (k >= M.length) st.tool = null;
  st.k = k; st.done = done; st.frac = frac;
  let rem = 0; for (let c = 0; c < h.length; c++) rem += zTop - h[c];
  st.removed = rem * cx * cy - st.was; st.remaining = st.stock - rem * cx * cy; st.dev = null;
  if (res.field && k >= M.length) { // 다 깎은 뒤 바디 윗면과 비교 (바디가 있는 칸만, 면에 수직으로 잰 거리)
    let n = 0, sum = 0, max = 0, dig = 0, near = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let z = res.field.height(x0 + (i + 0.5) * cx, y0 + (j + 0.5) * cy); if (z === -Infinity) continue; if (z < zBot) z = zBot; const d = (h[j * nx + i] - z) * res.field.hn; n++; if (d > 0) { sum += d; if (d > max) max = d; } else if (-d > dig) dig = -d; if (d <= 0.1) near++; }
    if (n) st.dev = { avg: sum / n, max, dig, near: near / n * 100 };
  }
  return st;
}

// ---------------------------------------------------------------- 판재 네스팅 (부품 윤곽을 판재에 겹치지 않게 배치)
// 부품 = {ents:[바깥 고리, 구멍…]} — 고리는 {type:'circle', c, r} 또는 닫힌 {type:'pline', pts:[{x, y, b}]}.
// 고리를 실제보다 조금도 작지 않은 다각형으로 바꾸고(볼록한 원호 = 접선 다각형, 오목한 원호 = 현) 볼록 조각으로 나눔 →
// 놓인 부품과 새 부품의 조각 쌍마다 민코프스키 합(+ 간격 원) = 새 부품을 둘 수 없는 자리(NFP) → 그 경계의 꼭짓점·교차점이 놓을 자리 후보
const NS_EPS = 1e-6, NS_CAP = 36;
export const NEST_ROTS = { none: [0], half: [0, 180], quarter: [0, 90, 180, 270], eighth: [0, 45, 90, 135, 180, 225, 270, 315] };
export const NEST_MAX = 1000; // 한 번에 놓을 부품 수
const nsArea = P => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; };
const nsSteps = R => { const c = R / (R + Math.max(0.03, Math.min(0.1, R * 0.004))); return Math.max(16, Math.min(48, Math.ceil(Math.PI / Math.acos(c) / 8) * 8)); };
// 고리의 정확한 넓이 (부호 있음, 원호 구간 포함)
function nsLoopArea(e) {
  if (e.type === 'circle') return Math.PI * e.r * e.r;
  const n = e.pts.length; let s = nsArea(e.pts.map(p => [p.x, p.y]));
  e.pts.forEach((p, i) => { if (!p.b) return; const q = e.pts[(i + 1) % n], th = 4 * Math.atan(p.b), R = Math.hypot(q.x - p.x, q.y - p.y) / 2 / Math.sin(Math.abs(th) / 2); s += Math.sign(p.b) * R * R / 2 * (Math.abs(th) - Math.sin(Math.abs(th))); });
  return s;
}
// 고리 → 재료를 왼쪽에 둔 다각형 (바깥 = 반시계, 구멍 = 시계), 재료 쪽으로 절대 작아지지 않음
function nsRing(e, hole) {
  if (e.type === 'circle') {
    const n = nsSteps(e.r), R = hole ? e.r : e.r / Math.cos(Math.PI / n), out = [];
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * Math.PI * (hole ? -1 : 1); out.push([e.c.x + R * Math.cos(a), e.c.y + R * Math.sin(a)]); }
    return out;
  }
  let P = e.pts.map(p => ({ x: p.x, y: p.y, b: p.b || 0 })); const n = P.length;
  if ((nsLoopArea(e) > 0) === !!hole) P = P.map((_, i) => ({ x: P[n - 1 - i].x, y: P[n - 1 - i].y, b: -P[(2 * n - 2 - i) % n].b }));
  const out = [], put = (x, y) => { const l = out[out.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - y) > 1e-7) out.push([x, y]); };
  P.forEach((p, i) => {
    put(p.x, p.y); if (!p.b) return;
    const q = P[(i + 1) % n], th = 4 * Math.atan(p.b), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 1e-9) return;
    const h = d / 2 / Math.tan(th / 2), cx = (p.x + q.x) / 2 - (q.y - p.y) / d * h, cy = (p.y + q.y) / 2 + (q.x - p.x) / d * h, R = Math.hypot(p.x - cx, p.y - cy);
    const a0 = Math.atan2(p.y - cy, p.x - cx), k = Math.max(1, Math.ceil(Math.abs(th) / (2 * Math.PI / nsSteps(R)) - 1e-9)), st = th / k;
    if (th > 0) { const T = R / Math.cos(st / 2); for (let j = 0; j < k; j++) put(cx + T * Math.cos(a0 + (j + 0.5) * st), cy + T * Math.sin(a0 + (j + 0.5) * st)); }
    else for (let j = 1; j < k; j++) put(cx + R * Math.cos(a0 + j * st), cy + R * Math.sin(a0 + j * st));
  });
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-7) out.pop();
  return nsClean(out);
}
const nsCross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function nsClean(P) { // 한 직선 위의 점 빼기
  let Q = P;
  for (let again = true; again && Q.length > 3;) { const n = Q.length, R = Q.filter((q, i) => { const a = Q[(i + n - 1) % n], b = Q[(i + 1) % n]; return Math.abs(nsCross(a, q, b)) > 1e-9 * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])); }); again = R.length < n && R.length >= 3; if (R.length < 3) break; Q = R; }
  return Q;
}
// 꼭짓점이 너무 많은 윤곽을 바깥쪽으로만 부풀려 줄임: 오목한 꼭짓점 메우기 또는 볼록한 짧은 변을 이웃 변의 교점으로
function nsSimplify(loops, cap) {
  let total = loops.reduce((s, l) => s + l.length, 0); const blocked = new Set();
  const inTri = (p, a, b, c) => { const u = nsCross(a, b, p), v = nsCross(b, c, p), w = nsCross(c, a, p); return (u >= -1e-12 && v >= -1e-12 && w >= -1e-12) || (u <= 1e-12 && v <= 1e-12 && w <= 1e-12); };
  const cut = (a, b, c, d) => nsCross(a, b, c) * nsCross(a, b, d) < 0 && nsCross(c, d, a) * nsCross(c, d, b) < 0;
  for (let guard = 0; total > cap && guard < 5000; guard++) {
    let best = null;
    loops.forEach((L, li) => {
      const n = L.length; if (n < 4) return;
      for (let i = 0; i < n; i++) {
        const a = L[(i + n - 1) % n], p = L[i], q = L[(i + 1) % n], c = L[(i + 2) % n], s = nsCross(a, p, q); let cost, X = null;
        if (s <= 0) cost = -s / 2;
        else {
          if (nsCross(p, q, c) <= 0) continue;
          const d1 = [p[0] - a[0], p[1] - a[1]], d2 = [q[0] - c[0], q[1] - c[1]], det = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(det) < 1e-12) continue;
          const t = ((q[0] - p[0]) * d2[1] - (q[1] - p[1]) * d2[0]) / det, u = ((q[0] - p[0]) * d1[1] - (q[1] - p[1]) * d1[0]) / det; if (t < 0 || u < 0) continue;
          X = [p[0] + t * d1[0], p[1] + t * d1[1]]; cost = Math.abs(nsCross(p, X, q)) / 2;
        }
        if ((!best || cost < best.cost) && !blocked.has(p)) best = { li, i, X, cost, a, p, q };
      }
    });
    if (!best) break;
    const { li, i, X, a, p, q } = best, L = loops[li], T = X ? [p, X, q] : [a, p, q]; let bad = false;
    for (const M of loops) for (let k = 0; k < M.length && !bad; k++) { const v = M[k], w = M[(k + 1) % M.length]; if (v !== a && v !== p && v !== q && inTri(v, ...T)) bad = true; if (X && (cut(p, X, v, w) || cut(X, q, v, w))) bad = true; }
    if (bad) { blocked.add(p); continue; }
    if (X) { if (i + 1 < L.length) L.splice(i, 2, X); else { L.splice(i, 1, X); L.shift(); } } else L.splice(i, 1);
    total--; if (guard % 16 === 0) blocked.clear();
  }
  return loops;
}
function nsHull(P) {
  const S = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = L => { const h = []; for (const p of L) { while (h.length > 1 && nsCross(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return half(S).concat(half(S.slice().reverse()));
}
const nsConvex = P => P.every((q, i) => nsCross(P[(i + P.length - 1) % P.length], q, P[(i + 1) % P.length]) >= -1e-9);
// 다각형(구멍 포함) → 볼록 조각들
function nsPieces(loops) {
  if (loops.length === 1 && nsConvex(loops[0])) return [loops[0]];
  const all = loops.flat(), V = l => l.map(p => new THREE.Vector2(p[0], p[1])), want = loops.reduce((s, l) => s + nsArea(l), 0);
  let T = THREE.ShapeUtils.triangulateShape(V(loops[0]), loops.slice(1).map(V)).map(t => t.map(i => all[i])).map(t => nsArea(t) < 0 ? t.reverse() : t).filter(t => nsArea(t) > 1e-12);
  if (Math.abs(T.reduce((s, t) => s + nsArea(t), 0) - want) > Math.max(1e-6, want * 1e-6)) return loops.length > 1 ? nsPieces([loops[0]]) : [nsHull(loops[0])];
  for (let again = true; again;) { // 맞닿은 조각을 볼록한 동안 합침
    again = false;
    for (let i = 0; i < T.length && !again; i++) for (let j = i + 1; j < T.length && !again; j++) {
      const A = T[i], B = T[j]; let hit = null;
      for (let k = 0; k < A.length && !hit; k++) { const m = B.indexOf(A[(k + 1) % A.length]); if (m >= 0 && B[(m + 1) % B.length] === A[k]) hit = [k, m]; }
      if (!hit) continue; const [k, m] = hit, M = [];
      for (let q = 1; q <= A.length; q++) M.push(A[(k + q) % A.length]); for (let q = 2; q < B.length; q++) M.push(B[(m + q) % B.length]);
      if (nsConvex(M)) { T[i] = M; T.splice(j, 1); again = true; }
    }
  }
  return T.map(nsClean);
}
function nsMink(A, B) { // 볼록 다각형(반시계) 둘의 합
  const low = P => { let k = 0; P.forEach((p, i) => { if (p[1] < P[k][1] - 1e-12 || (Math.abs(p[1] - P[k][1]) <= 1e-12 && p[0] < P[k][0])) k = i; }); return k; };
  const a0 = low(A), b0 = low(B), n = A.length, m = B.length, out = []; let i = 0, j = 0;
  while (i < n || j < m) {
    const a = A[(a0 + i) % n], b = B[(b0 + j) % m]; out.push([a[0] + b[0], a[1] + b[1]]);
    const u = A[(a0 + i + 1) % n], v = B[(b0 + j + 1) % m], c = (u[0] - a[0]) * (v[1] - b[1]) - (u[1] - a[1]) * (v[0] - b[0]);
    if (j >= m) i++; else if (i >= n) j++; else if (c > 1e-12) i++; else if (c < -1e-12) j++; else { i++; j++; }
  }
  return nsClean(out);
}
const nsBox = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; };
const nsRot = a => { const r = a * Math.PI / 180, c = a % 90 ? Math.cos(r) : Math.round(Math.cos(r)), s = a % 90 ? Math.sin(r) : Math.round(Math.sin(r)); return p => [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
// 둘 수 없는 자리: polys(볼록 조각마다 변의 안쪽 법선 식) + segs(합집합의 경계 선분)
function nsNfp(A, B, gap) { // A·B = 볼록 조각 목록, B를 t만큼 옮겼을 때 간격보다 가까운 t의 집합
  const D = []; if (gap > 0) for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * 2 * Math.PI, R = gap / Math.cos(Math.PI / 16); D.push([R * Math.cos(a), R * Math.sin(a)]); }
  const As = gap > 0 ? A.map(a => nsMink(a, D)) : A, Bn = B.map(b => b.map(([x, y]) => [-x, -y])), polys = [];
  for (const a of As) for (const b of Bn) {
    const P = nsMink(a, b), E = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 1e-10) { const nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l; E.push(nx, ny, nx * p[0] + ny * p[1]); } });
    polys.push({ P, E, ...nsBox(P) });
  }
  const segs = [];
  polys.forEach((p, i) => p.P.forEach((a, k) => {
    const b = p.P[(k + 1) % p.P.length], dx = b[0] - a[0], dy = b[1] - a[1], ins = [];
    for (let j = 0; j < polys.length; j++) {
      const q = polys[j]; if (j === i || Math.max(a[0], b[0]) <= q.x0 || Math.min(a[0], b[0]) >= q.x1 || Math.max(a[1], b[1]) <= q.y0 || Math.min(a[1], b[1]) >= q.y1) continue;
      let t0 = 0, t1 = 1; const E = q.E;
      for (let e = 0; e < E.length && t0 < t1; e += 3) { const s = E[e] * a[0] + E[e + 1] * a[1] - E[e + 2] - NS_EPS, d = E[e] * dx + E[e + 1] * dy; if (Math.abs(d) < 1e-12) { if (s <= 0) t1 = -1; } else if (d > 0) t0 = Math.max(t0, -s / d); else t1 = Math.min(t1, -s / d); }
      if (t0 < t1) ins.push([t0, t1]);
    }
    ins.sort((u, v) => u[0] - v[0]); let t = 0; const add = (u, v) => segs.push([a[0] + dx * u, a[1] + dy * u, a[0] + dx * v, a[1] + dy * v]);
    for (const [u, v] of ins) { if (u > t) add(t, u); if (v > t) t = v; } if (t < 1) add(t, 1);
  }));
  return { polys, segs, ...polys.reduce((b, p) => ({ x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }) };
}
// parts = [{ents, qty}], opt = {W, H, gap, margin, rot(NEST_ROTS 키), inHoles, ms}
// → {sheets:[{items:[{part, x, y, ang}], area, util, ux, uy}], unplaced:[{part, n}], util, need, trials}  (점 p → ang만큼 돌린 뒤 (x, y)만큼 옮김, 판재 왼쪽 아래 = 0,0)
export function nestPack(parts, opt) {
  const W = +opt.W, H = +opt.H, gap = +opt.gap || 0, mg = +opt.margin || 0, angs = NEST_ROTS[opt.rot] || NEST_ROTS.quarter, t0 = Date.now(), ms = opt.ms == null ? 1500 : opt.ms;
  // 부품 → 다각형·조각 (자세마다)
  const T = parts.map(p => {
    const area = Math.abs(nsLoopArea(p.ents[0])) - p.ents.slice(1).reduce((s, e) => s + Math.abs(nsLoopArea(e)), 0), outer = nsRing(p.ents[0], false), bb = nsBox(outer);
    return { area, outer, qty: Math.max(0, Math.round(p.qty == null ? 1 : p.qty)), min: Math.min(bb.x1 - bb.x0, bb.y1 - bb.y0), holes: p.ents.slice(1).map(e => nsRing(e, true)) };
  });
  const small = Math.min(...T.filter(t => t.qty).map(t => t.min)); // 가장 작은 부품도 못 드는 구멍은 무시
  const heavy = T.filter(t => t.qty && t.outer.length > 24).length > 10 ? 24 : NS_CAP;
  T.forEach(t => {
    const hs = opt.inHoles === false ? [] : t.holes.filter(h => { const b = nsBox(h); return Math.hypot(b.x1 - b.x0, b.y1 - b.y0) >= small + 2 * gap; });
    const convex = !hs.length && nsConvex(t.outer), loops = [t.outer.slice(), ...hs.map(h => h.slice())];
    const L = convex ? loops : nsSimplify(loops, heavy + hs.length * 8).filter((l, i) => i === 0 || (l.length > 2 && nsArea(l) < -1e-9)), pcs = nsPieces(L);
    t.pose = angs.map(a => { const R = nsRot(a), P = pcs.map(q => q.map(R)), b = nsBox(P.flat()); return { a, P, b, w: b.x1 - b.x0, h: b.y1 - b.y0 }; });
    // 돌려도 같은 모양(원·직사각형·정사각형)이면 자세를 줄임
    const sig = q => q.P.flat().map(p => Math.round((p[0] - q.b.x0) * 1e4) + ',' + Math.round((p[1] - q.b.y0) * 1e4)).sort().join(';'), seen = new Set();
    t.use = t.pose.map((q, i) => i).filter(i => { const k = sig(t.pose[i]); if (seen.has(k)) return false; seen.add(k); return true; });
    t.fit = t.use.filter(i => t.pose[i].w <= W - 2 * mg + NS_EPS && t.pose[i].h <= H - 2 * mg + NS_EPS);
  });
  // 바깥 상자만 보는 자세(T[n + i]) — 원처럼 엇갈리면 오히려 손해인 부품을 바둑판으로 놓아 보는 시도용
  const nT = T.length; for (let i = 0; i < nT; i++) { const t = T[i], B = q => [[[q.b.x0, q.b.y0], [q.b.x1, q.b.y0], [q.b.x1, q.b.y1], [q.b.x0, q.b.y1]]]; T.push({ ...t, pose: t.pose.map(q => ({ ...q, P: B(q) })), fit: t.fit.filter((r, k) => t.fit.findIndex(m => Math.abs(t.pose[m].w - t.pose[r].w) < 1e-4 && Math.abs(t.pose[m].h - t.pose[r].h) < 1e-4) === k), box: true }); }
  const cache = new Map(), nr = angs.length, stp = nr > 1 ? angs[1] : 0;
  const rotNfp = (N, a) => { if (!a) return N; const R = nsRot(a), polys = N.polys.map(p => { const P = p.P.map(R), E = []; for (let e = 0; e < p.E.length; e += 3) { const n = R([p.E[e], p.E[e + 1]]); E.push(n[0], n[1], p.E[e + 2]); } return { P, E, ...nsBox(P) }; });
    return { polys, segs: N.segs.map(s => [...R([s[0], s[1]]), ...R([s[2], s[3]])]), ...nsBox(polys.flatMap(p => p.P)) }; };
  const nfp = (a, ra, b, rb) => { // 돌린 각의 차이가 같으면 돌려서 다시 씀
    const k = `${a}|${ra}|${b}|${rb}`; let N = cache.get(k); if (N) return N;
    if (ra && !T[a].box) N = rotNfp(nfp(a, 0, b, (rb - ra + nr) % nr), ra * stp); else N = nsNfp(T[a].pose[ra].P, T[b].pose[rb].P, gap);
    cache.set(k, N); return N;
  };
  const inside = (L, x, y, skip) => { for (let q = 0; q < L.length; q++) { if (q === skip) continue; const N = L[q], px = x - N.dx, py = y - N.dy; if (px <= N.x0 || px >= N.x1 || py <= N.y0 || py >= N.y1) continue;
    for (const p of N.N.polys) { if (px <= p.x0 || px >= p.x1 || py <= p.y0 || py >= p.y1) continue; const E = p.E; let ok = true; for (let e = 0; e < E.length; e += 3) if (E[e] * px + E[e + 1] * py - E[e + 2] <= NS_EPS) { ok = false; break; } if (ok) return true; } } return false; };
  // 판 하나에서 (부품, 자세)의 후보 자리 — 부품이 놓일 때마다 새 NFP만 더함
  const update = (sh, t, r) => {
    const key = t * 16 + r, q = T[t].pose[r]; let S = sh.st.get(key);
    if (!S) { const X0 = mg - q.b.x0, X1 = W - mg - q.b.x1, Y0 = mg - q.b.y0, Y1 = H - mg - q.b.y1; S = { X0, X1: Math.max(X0, X1), Y0, Y1: Math.max(Y0, Y1), L: [], C: [[X0, Y0], [X0, Math.max(Y0, Y1)], [Math.max(X0, X1), Y0], [Math.max(X0, X1), Math.max(Y0, Y1)]] }; sh.st.set(key, S); }
    const { X0, X1, Y0, Y1, L } = S;
    while (L.length < sh.items.length) {
      const it = sh.items[L.length], N = nfp(it.t, it.r, t, r), e = { N, dx: it.x, dy: it.y, x0: N.x0, y0: N.y0, x1: N.x1, y1: N.y1 };
      S.C = S.C.filter(c => !inside([e], c[0], c[1], -1));
      const near = L.filter(o => o.dx + o.x0 < e.dx + e.x1 && o.dx + o.x1 > e.dx + e.x0 && o.dy + o.y0 < e.dy + e.y1 && o.dy + o.y1 > e.dy + e.y0), seen = new Set(S.C.map(c => Math.round(c[0] * 1e4) + ',' + Math.round(c[1] * 1e4)));
      const cand = (x, y) => {
        if (x < X0 - NS_EPS || x > X1 + NS_EPS || y < Y0 - NS_EPS || y > Y1 + NS_EPS) return; x = Math.max(X0, Math.min(X1, x)); y = Math.max(Y0, Math.min(Y1, y));
        const k = Math.round(x * 1e4) + ',' + Math.round(y * 1e4); if (seen.has(k)) return; if (inside([e], x, y, -1) || inside(near, x, y, -1)) return; seen.add(k); S.C.push([x, y]);
      };
      for (const s of N.segs) {
        const ax = s[0] + e.dx, ay = s[1] + e.dy, bx = s[2] + e.dx, by = s[3] + e.dy, dx = bx - ax, dy = by - ay, lx = Math.min(ax, bx), hx = Math.max(ax, bx), ly = Math.min(ay, by), hy = Math.max(ay, by);
        if (hx < X0 - NS_EPS || lx > X1 + NS_EPS || hy < Y0 - NS_EPS || ly > Y1 + NS_EPS) continue;
        cand(ax, ay); cand(bx, by);
        for (const v of [X0, X1]) if ((ax - v) * (bx - v) < 0) cand(v, ay + dy * (v - ax) / dx);
        for (const v of [Y0, Y1]) if ((ay - v) * (by - v) < 0) cand(ax + dx * (v - ay) / dy, v);
        for (const o of near) {
          const ox = o.dx, oy = o.dy; if (lx > ox + o.x1 || hx < ox + o.x0 || ly > oy + o.y1 || hy < oy + o.y0) continue;
          for (const z of o.N.segs) {
            const cx = z[0] + ox, cy = z[1] + oy, ex = z[2] - z[0], ey = z[3] - z[1]; if (Math.min(cx, cx + ex) > hx || Math.max(cx, cx + ex) < lx || Math.min(cy, cy + ey) > hy || Math.max(cy, cy + ey) < ly) continue;
            const det = dx * ey - dy * ex; if (Math.abs(det) < 1e-12) continue; const u = ((cx - ax) * ey - (cy - ay) * ex) / det, w = ((cx - ax) * dy - (cy - ay) * dx) / det; if (u >= 0 && u <= 1 && w >= 0 && w <= 1) cand(ax + dx * u, ay + dy * u);
          }
        }
      }
      L.push(e);
    }
    return S;
  };
  const list0 = []; for (let i = 0; i < nT; i++) for (let k = 0; k < T[i].qty; k++) list0.push(i);
  if (list0.length > NEST_MAX) throw new Error(`부품은 한 번에 ${NEST_MAX}개까지입니다`);
  const run = (order, axis, first) => {
    const sheets = [], left = new Map(), full = new Map(); // full: 부품 → 앞의 몇 판에 더 못 들어가는지
    for (const t of order) {
      if (!first && Date.now() - t0 > ms) return null;
      if (!T[t].fit.length) { left.set(t, (left.get(t) || 0) + 1); continue; }
      for (let s = full.get(t) || 0; ; s++) {
        if (s === sheets.length) sheets.push({ items: [], st: new Map(), ux: 0, uy: 0 });
        const sh = sheets[s]; let best = null;
        for (const r of T[t].fit) {
          const q = T[t].pose[r], S = update(sh, t, r);
          for (const [x, y] of S.C) {
            const x1 = x + q.b.x1, y1 = y + q.b.y1, a = axis ? y1 : x1, b = axis ? x1 : y1, u = Math.max(axis ? sh.uy : sh.ux, a), d = !best ? -1 : Math.abs(u - best.u) > 1e-4 ? u - best.u : Math.abs(a - best.a) > 1e-4 ? a - best.a : b - best.b; // 쓴 길이 → 부품 끝 → 낮은 자리 순
            if (d < 0) best = { u, a, b, x, y, r, x1, y1 };
          }
        }
        if (!best) { full.set(t, s + 1); continue; }
        sh.items.push({ t, r: best.r, x: best.x, y: best.y }); sh.ux = Math.max(sh.ux, best.x1); sh.uy = Math.max(sh.uy, best.y1); break;
      }
    }
    const l = sheets[sheets.length - 1], miss = [...left.values()].reduce((a, b) => a + b, 0);
    return { sheets, left, cost: miss * 1e6 + sheets.length + (l ? Math.min(l.ux / W, l.uy / H) * 0.999 : 0) };
  };
  const dim = (t, k) => { const q = T[t].pose[0]; return k === 0 ? T[t].area : k === 1 ? Math.max(q.w, q.h) : k === 2 ? q.w : k === 3 ? q.h : q.w * q.h; };
  let best = null, order = null, axis = 0, trials = 0;
  for (const k of [4, 1, 3, 2, 0]) for (const ax of [0, 1]) { const o = list0.slice().sort((a, b) => dim(b, k) - dim(a, k) || a - b), r = run(o, ax, !best); if (!r) break; trials++; if (!best || r.cost < best.cost - 1e-9) { best = r; order = o; axis = ax; } }
  for (const k of [4, 3]) for (const ax of [0, 1]) { const o = list0.map(t => t + nT).sort((a, b) => dim(b, k) - dim(a, k) || a - b), r = run(o, ax, false); if (!r) break; trials++; if (r.cost < best.cost - 1e-9) { best = r; order = null; } }
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const kinds = new Set(list0).size;
  for (let k = 0; k < 60 && kinds > 1 && order && Date.now() - t0 < ms; k++) { // 순서를 조금씩 바꿔 더 나은 배치 찾기
    const o = order.slice(), i = Math.floor(rnd() * o.length), j = Math.floor(rnd() * o.length), v = o.splice(i, 1)[0]; o.splice(j, 0, v); if (rnd() < 0.5) { const a = Math.floor(rnd() * o.length), b = Math.floor(rnd() * o.length); [o[a], o[b]] = [o[b], o[a]]; }
    const ax = rnd() < 0.2 ? 1 - axis : axis, r = run(o, ax, false); if (!r) break; trials++; if (r.cost <= best.cost) { best = r; order = o; axis = ax; }
  }
  const sheets = best.sheets.map(s => { const area = s.items.reduce((a, i) => a + T[i.t].area, 0); return { items: s.items.map(i => ({ part: i.t % nT, x: +i.x.toFixed(6), y: +i.y.toFixed(6), ang: angs[i.r] })), area, util: area / (W * H), ux: s.ux, uy: s.uy }; });
  const need = sheets.reduce((s, q) => s + q.area, 0);
  return { sheets, unplaced: [...best.left].map(([part, n]) => ({ part: part % nT, n })), util: sheets.length ? need / (W * H * sheets.length) : 0, need, trials, areas: T.slice(0, nT).map(t => t.area) };
}
