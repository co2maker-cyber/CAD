// 종이 모형 전개도: 닫힌 삼각형 메시 → 평평한 면으로 묶음 → 겹치지 않게 펼친 조각 + 풀칠 날개 + 번호 (three 없음)
// 면은 늘이거나 줄이지 않고 그대로 옮기므로(회전 + 이동) 전개도의 변 길이 = 바디의 변 길이
export const PAPER_FACES = 4000; // 펼칠 수 있는 평평한 면 수
const DEG = Math.PI / 180, SMOOTH = 10 * DEG; // 이보다 덜 꺾인 모서리는 접는 선을 긋지 않고 둥글게 맒
const TRIES = [[0, 1, 0.7], [0, 0.6, 0.7], [1, 1, 0.7], [1, 0.6, 0.7], [0, 0.8, 1.7], [1, 0.8, 1.7], [0, 0.4, 0.7], [1, 0.4, 0.7], [0, 0.4, 1.7], [1, 0.4, 1.7]]; // 날개를 달아 볼 차례: [어느 쪽, 폭 배율, 옆 기울기]
const EPS = 1e-3; // mm — 이만큼까지 겹친 것은 맞닿은 것으로 봄

// 두 삼각형(x,y 여섯 수)이 eps 넘게 겹치는지 (분리축)
export function triHit(A, B, eps = EPS) {
  for (let s = 0; s < 2; s++) {
    const P = s ? B : A;
    for (let e = 0; e < 6; e += 2) {
      const f = (e + 2) % 6; let nx = P[f + 1] - P[e + 1], ny = P[e] - P[f]; const l = Math.hypot(nx, ny); if (l < 1e-9) continue; nx /= l; ny /= l;
      const a0 = A[0] * nx + A[1] * ny, a1 = A[2] * nx + A[3] * ny, a2 = A[4] * nx + A[5] * ny, b0 = B[0] * nx + B[1] * ny, b1 = B[2] * nx + B[3] * ny, b2 = B[4] * nx + B[5] * ny;
      if (Math.min(Math.max(a0, a1, a2), Math.max(b0, b1, b2)) - Math.max(Math.min(a0, a1, a2), Math.min(b0, b1, b2)) <= eps) return false;
    }
  }
  return true;
}
function hull(P) { // 볼록 껍질 (반시계)
  const S = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (S.length < 3) return S;
  const half = L => { const H = []; for (const p of L) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-12) break; H.pop(); } H.push(p); } H.pop(); return H; };
  return [...half(S), ...half(S.reverse())];
}
// 껍질을 감싸는 네모: 변마다 그 변을 눕혀 재고, 용지에 들어가는 것 가운데(없으면 전체에서) 넓이가 가장 작은 것 → {a: 돌릴 각, w, h, x0, y0, fit}
function minRect(H, lim) {
  let best = null; const n = H.length;
  for (let i = -1; i < n; i++) {
    let a = 0; if (i >= 0) { const p = H[i], q = H[(i + 1) % n]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6) continue; a = -Math.atan2(q[1] - p[1], q[0] - p[0]); }
    const c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of H) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = x1 - x0, h = y1 - y0, fit = !lim || (w <= lim[0] && h <= lim[1]) || (h <= lim[0] && w <= lim[1]);
    if (!best || (fit && !best.fit) || (fit === best.fit && w * h < best.w * best.h * (1 - 1e-9))) best = { a, w, h, x0, y0, fit };
  }
  return best;
}
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] >= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, t = a[0], e = a.pop(); if (a.length) { a[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] > a[c][0]) c++; if (a[i][0] >= a[c][0]) break; [a[c], a[i]] = [a[i], a[c]]; i = c; } } return t; }
}

// ---- 메시 → 평평한 면과 접을 수 있는 모서리
export function paperFaces(pos, scale = 1) {
  const nt0 = pos.length / 9; let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  // 같은 자리 꼭짓점 합치기 (원래 크기에서)
  const wt = Math.max(2e-5, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 2e-7), cell = wt * 4, V = [], grid = new Map(), id = new Int32Array(nt0 * 3);
  for (let i = 0; i < nt0 * 3; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], c = p.map((v, k) => Math.round((v - lo[k]) / cell)); let f = -1;
    for (let d = 0; d < 27 && f < 0; d++) { const L = grid.get((c[0] + d % 3 - 1) + ',' + (c[1] + (d / 3 | 0) % 3 - 1) + ',' + (c[2] + (d / 9 | 0) - 1)); if (L) for (const j of L) { const q = V[j]; if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) <= wt) { f = j; break; } } }
    if (f < 0) { f = V.length; V.push(p); const k = c.join(','); (grid.get(k) || grid.set(k, []).get(k)).push(f); }
    id[i] = f;
  }
  for (const p of V) for (let k = 0; k < 3; k++) p[k] = (p[k] - lo[k]) * scale;
  let T = []; for (let t = 0; t < nt0; t++) { const a = id[t * 3], b = id[t * 3 + 1], c = id[t * 3 + 2]; if (a !== b && b !== c && a !== c) T.push(a, b, c); }
  // 맞은편 반쪽 변
  const link = T => {
    const nh = T.length, opp = new Int32Array(nh).fill(-1), many = new Uint8Array(nh), E = new Map(); let open = 0;
    for (let h = 0; h < nh; h++) { const u = T[h], v = T[h - h % 3 + (h + 1) % 3], k = u * 4294967296 + v; (E.get(k) || E.set(k, []).get(k)).push(h); }
    for (const [k, L] of E) { const u = Math.floor(k / 4294967296), v = k - u * 4294967296, M = E.get(v * 4294967296 + u) || []; L.forEach((h, i) => { if (i < M.length) opp[h] = M[i]; else open++; if (L.length > 1) many[h] = 1; }); }
    return { opp, many, open };
  };
  let { opp, many, open } = link(T); if (open) return { open };
  // 이어진 덩어리마다 부피: 음수면 바디 속 빈 곳의 면이라 뺌
  const nt1 = T.length / 3, comp = new Int32Array(nt1).fill(-1), vol = []; let voids = 0;
  for (let s = 0; s < nt1; s++) if (comp[s] < 0) {
    const c = vol.length, st = [s]; comp[s] = c; let v = 0;
    while (st.length) { const t = st.pop(), [p, q, r] = [0, 1, 2].map(e => V[T[t * 3 + e]]); v += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6; for (let e = 0; e < 3; e++) { const o = Math.floor(opp[t * 3 + e] / 3); if (comp[o] < 0) { comp[o] = c; st.push(o); } } }
    vol.push(v);
  }
  if (vol.some(v => v < 0)) { voids = vol.filter(v => v < 0).length; T = T.filter((_, i) => vol[comp[Math.floor(i / 3)]] >= 0); ({ opp, many } = link(T)); }
  const nt = T.length / 3, nh = nt * 3, N = [], area = new Float64Array(nt), len = new Float64Array(nh), high = new Float64Array(nt), nx = h => h - h % 3 + (h + 1) % 3;
  for (let h = 0; h < nh; h++) { const a = V[T[h]], b = V[T[nx(h)]]; len[h] = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map(e => V[T[t * 3 + e]]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    area[t] = l / 2; N.push(l > 0 ? n.map(v => v / l) : [0, 0, 0]); high[t] = l / Math.max(len[t * 3], len[t * 3 + 1], len[t * 3 + 2]);
  }
  // 평평한 면으로 묶기: 넓은 삼각형부터 번져 감. 폭이 없는 삼각형은 가장 긴 변 너머의 면에 붙임
  const face = new Int32Array(nt).fill(-1), F = [], thin = t => high[t] < 2e-3 * scale, ord = Array.from({ length: nt }, (_, t) => t).sort((a, b) => area[b] - area[a]), CA = Math.cos(0.3 * DEG), tol = 3e-3 * scale;
  for (const s of ord) if (face[s] < 0 && !thin(s)) {
    const f = F.length, n = N[s], d = n.reduce((q, v, k) => q + v * V[T[s * 3]][k], 0), st = [s], L = []; face[s] = f;
    while (st.length) {
      const t = st.pop(); L.push(t);
      for (let e = 0; e < 3; e++) { const o = Math.floor(opp[t * 3 + e] / 3); if (face[o] >= 0 || many[t * 3 + e] || thin(o)) continue; const m = N[o]; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < CA || [0, 1, 2].some(i => { const p = V[T[o * 3 + i]]; return Math.abs(p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d) > tol; })) continue; face[o] = f; st.push(o); }
    }
    F.push({ t: L });
  }
  for (let go = true; go;) {
    go = false; for (const t of ord) if (face[t] < 0) { const h = [0, 1, 2].map(e => t * 3 + e).sort((a, b) => len[b] - len[a]).find(h => face[Math.floor(opp[h] / 3)] >= 0); if (h !== undefined) { face[t] = face[Math.floor(opp[h] / 3)]; F[face[t]].t.push(t); go = true; } }
  }
  if (!F.length) return { open: 1 };
  // 면마다 평면 좌표
  const loc = new Float64Array(nh * 2);
  for (const f of F) {
    const n = [0, 0, 0]; f.area = 0; for (const t of f.t) { f.area += area[t]; for (let k = 0; k < 3; k++) n[k] += N[t][k] * area[t]; } const l = Math.hypot(...n); f.n = n.map(v => v / l);
    const i = [0, 1, 2].reduce((b, k) => Math.abs(f.n[k]) < Math.abs(f.n[b]) ? k : b, 0), a = [0, 0, 0]; a[i] = 1; const m = f.n, q = a.map((v, k) => v - m[i] * m[k]), lq = Math.hypot(...q), u = q.map(v => v / lq), w = [m[1] * u[2] - m[2] * u[1], m[2] * u[0] - m[0] * u[2], m[0] * u[1] - m[1] * u[0]];
    f.per = 0; for (const t of f.t) for (let e = 0; e < 3; e++) { const h = t * 3 + e, p = V[T[h]]; loc[h * 2] = p[0] * u[0] + p[1] * u[1] + p[2] * u[2]; loc[h * 2 + 1] = p[0] * w[0] + p[1] * w[1] + p[2] * w[2]; if (face[Math.floor(opp[h] / 3)] !== face[t]) f.per += len[h]; }
    f.hin = [];
  }
  // 두 면이 만나는 모서리 (한 직선 위의 변들만)
  const pair = new Map(); for (let h = 0; h < nh; h++) { const a = face[Math.floor(h / 3)], b = face[Math.floor(opp[h] / 3)]; if (a < b && !many[h]) { const k = a * nt + b; (pair.get(k) || pair.set(k, []).get(k)).push(h); } }
  const bend = h => { // 꺾인 각 (볼록 +)
    const A = F[face[Math.floor(h / 3)]].n, B = F[face[Math.floor(opp[h] / 3)]].n, p = V[T[h]], q = V[T[nx(h)]], c = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], s = c[0] * (q[0] - p[0]) + c[1] * (q[1] - p[1]) + c[2] * (q[2] - p[2]);
    return Math.atan2(Math.hypot(...c), A[0] * B[0] + A[1] * B[1] + A[2] * B[2]) * (s < 0 ? -1 : 1);
  };
  const H = [];
  for (const [k, L] of pair) {
    const a = Math.floor(k / nt), b = k - a * nt, h0 = L.reduce((q, h) => len[h] > len[q] ? h : q), p = V[T[h0]], q = V[T[nx(h0)]], d = q.map((v, i) => (v - p[i]) / (len[h0] || 1));
    const off = v => { const w = v.map((x, i) => x - p[i]), s = w[0] * d[0] + w[1] * d[1] + w[2] * d[2]; return Math.hypot(...w.map((x, i) => x - d[i] * s)); };
    const E = L.filter(h => off(V[T[h]]) < tol && off(V[T[nx(h)]]) < tol), l = E.reduce((s, h) => s + len[h], 0); if (!(len[h0] > 1e-3)) continue;
    const small = Math.min(F[a].per, F[b].per), large = Math.max(F[a].per, F[b].per), ang = bend(h0); if (l < 0.05 * small || (l < 0.02 * large && l < 3)) continue; // 너무 짧은 모서리로는 잇지 않음 (찢어짐)
    const g = { a, b, e: E, len: l, ang }; F[a].hin.push(g); F[b].hin.push(g); H.push(g);
  }
  return { V, T, opp, len, face, F, H, loc, bend, nx, voids, scale };
}

// ---- 펼치기: 면을 하나씩 이어 붙이되 겹치거나 용지를 넘으면 다음 조각으로. lim = [폭, 높이] 또는 null
function unfold(M, lim, mode) {
  const { F, loc, T, nx } = M, pos = new Float64Array(T.length * 2), used = new Int32Array(F.length).fill(-1), hinged = [], pieces = [];
  const seeds = F.map((_, i) => i).sort((a, b) => F[b].area - F[a].area); if (mode.seed) seeds.unshift(seeds[Math.min(mode.seed, seeds.length - 1)]);
  let maxd = 0; for (let i = 0; i < T.length; i++) if (M.len[i] > maxd) maxd = M.len[i]; const A = F.reduce((s, f) => s + f.area, 0), cell = Math.max(maxd / 50, Math.sqrt(A / F.length), 0.5);
  for (const s0 of seeds) {
    if (used[s0] >= 0) continue; let sharp = 0; const pid = pieces.length, pc = { f: [], hull: [], big: false }, grid = new Map(), heap = new Heap();
    const put = (f, c, s, x, y) => { // 겹침·용지 검사 뒤 놓기
      const L = F[f].t, Q = [];
      for (const t of L) { const q = new Float64Array(6); for (let e = 0; e < 3; e++) { const u = loc[(t * 3 + e) * 2], v = loc[(t * 3 + e) * 2 + 1]; q[e * 2] = u * c - v * s + x; q[e * 2 + 1] = u * s + v * c + y; } Q.push(q); }
      const box = q => [Math.min(q[0], q[2], q[4]), Math.min(q[1], q[3], q[5]), Math.max(q[0], q[2], q[4]), Math.max(q[1], q[3], q[5])];
      const cells = (q, fn) => { const b = box(q); for (let i = Math.floor(b[0] / cell); i <= Math.floor(b[2] / cell); i++) for (let j = Math.floor(b[1] / cell); j <= Math.floor(b[3] / cell); j++) if (fn(i + ',' + j)) return true; return false; };
      if (pc.f.length) for (const q of Q) if (cells(q, k => { const G = grid.get(k); return G && G.some(r => triHit(q, r)); })) return false;
      const P = pc.hull.slice(); for (const q of Q) P.push([q[0], q[1]], [q[2], q[3]], [q[4], q[5]]); const H = hull(P);
      if (lim) { const r = minRect(H, lim); if (!r.fit) { if (pc.f.length) return false; pc.big = true; } }
      pc.hull = H; pc.f.push(f); used[f] = pid;
      Q.forEach((q, i) => { pos.set(q, L[i] * 6); cells(q, k => { (grid.get(k) || grid.set(k, []).get(k)).push(q); return false; }); }); return true;
    };
    const depth = new Map([[s0, 0]]), offer = f => { for (const g of F[f].hin) { const o = g.a === f ? g.b : g.a; if (used[o] < 0) heap.push(g.len * (Math.abs(g.ang) < SMOOTH ? 1000 : 1) / (mode.near ? 1 + depth.get(f) : 1), [g, f, o]); } };
    put(s0, 1, 0, 0, 0); offer(s0);
    while (heap.a.length) {
      const [, [g, f, o]] = heap.pop(); if (used[o] >= 0) continue; const bent = Math.abs(g.ang) >= SMOOTH; if (bent && mode.cap && sharp >= mode.cap) continue;
      // 모서리의 가장 먼 두 점을 맞춤 (f 쪽 자리와 o 쪽 평면 좌표)
      let best = -1, i0 = 0, i1 = 0; const E = g.a === f ? g.e : g.e.map(h => M.opp[h]), ends = E.flatMap(h => [[h, nx(M.opp[h])], [nx(h), M.opp[h]]]);
      for (let i = 1; i < ends.length; i++) { const d = Math.hypot(pos[ends[i][0] * 2] - pos[ends[0][0] * 2], pos[ends[i][0] * 2 + 1] - pos[ends[0][0] * 2 + 1]); if (d > best) { best = d; i0 = i; } }
      best = -1; for (let i = 0; i < ends.length; i++) { const d = Math.hypot(pos[ends[i][0] * 2] - pos[ends[i0][0] * 2], pos[ends[i][0] * 2 + 1] - pos[ends[i0][0] * 2 + 1]); if (d > best) { best = d; i1 = i; } }
      const [p, p2] = ends[i0], [q, q2] = ends[i1], ax = pos[q * 2] - pos[p * 2], ay = pos[q * 2 + 1] - pos[p * 2 + 1], bx = loc[q2 * 2] - loc[p2 * 2], by = loc[q2 * 2 + 1] - loc[p2 * 2 + 1], a = Math.atan2(ay, ax) - Math.atan2(by, bx), c = Math.cos(a), s = Math.sin(a);
      const mx = (pos[p * 2] + pos[q * 2]) / 2, my = (pos[p * 2 + 1] + pos[q * 2 + 1]) / 2, ux = (loc[p2 * 2] + loc[q2 * 2]) / 2, uy = (loc[p2 * 2 + 1] + loc[q2 * 2 + 1]) / 2;
      if (put(o, c, s, mx - ux * c + uy * s, my - ux * s - uy * c)) { depth.set(o, depth.get(f) + 1); hinged.push(g); if (bent) sharp++; offer(o); }
    }
    pieces.push(pc);
  }
  return { pos, used, hinged, pieces };
}

const lineSimple = (P, closed, tol = 2e-3) => { // 한 직선 위의 점 빼기
  const n = P.length; if (n < 3) return P; const out = [];
  for (let i = 0; i < n; i++) { if (!closed && (i === 0 || i === n - 1)) { out.push(P[i]); continue; } const a = out.length ? out[out.length - 1] : P[(i + n - 1) % n], b = P[(i + 1) % n], p = P[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-9 || Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / l > tol || (p[0] - a[0]) * dx + (p[1] - a[1]) * dy < 0 || (b[0] - p[0]) * dx + (b[1] - p[1]) * dy < 0) out.push(p); }
  return out;
};
const mergeSegs = S => { // 한 직선 위에서 이어지는 선분 합치기 (모두 같은 직선 위)
  if (S.length < 2) return S; const [a, b] = S.reduce((q, s) => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) > Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) ? s : q), l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], u = p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1];
  const R = S.map(s => [u(s[0]), u(s[1])].sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]), out = [R[0]]; for (const r of R.slice(1)) { const e = out[out.length - 1]; if (r[0] <= e[1] + 1e-3) e[1] = Math.max(e[1], r[1]); else out.push(r); }
  return out.map(r => r.map(t => [a[0] + d[0] * t, a[1] + d[1] * t]));
};

// ---- 조각마다 자를 선·접는 선·풀칠 날개·번호. o = {tab: 날개 폭(0 = 없음), nums, no: 시작 번호, pno: 시작 조각 번호}
function dress(M, U, o) {
  const { T, opp, len, face, nx, V, bend } = M, { pos, used, pieces } = U, nh = T.length, glued = new Uint8Array(nh), P = h => [pos[h * 2], pos[h * 2 + 1]], pieceOf = h => used[face[Math.floor(h / 3)]];
  for (let h = 0; h < nh; h++) if (face[Math.floor(h / 3)] === face[Math.floor(opp[h] / 3)]) glued[h] = 1;
  for (const g of U.hinged) for (const h of g.e) glued[h] = glued[opp[h]] = 1;
  const next = h => { let n = nx(h); for (let k = 0; glued[n] && k < nh; k++) n = nx(opp[n]); return n; };
  const nxt = new Int32Array(nh).fill(-1), prv = new Int32Array(nh).fill(-1); for (let h = 0; h < nh; h++) if (!glued[h]) { nxt[h] = next(h); prv[nxt[h]] = h; }
  const out = pieces.map(p => ({ big: p.big, faces: p.f.length, cut: [], fold: [], text: [], tabs: [], area: 0 })), tris = pieces.map(() => []);
  for (let t = 0; t < nh / 3; t++) { const q = pos.subarray(t * 6, t * 6 + 6), i = used[face[t]]; tris[i].push(q); out[i].area += ((q[2] - q[0]) * (q[5] - q[1]) - (q[3] - q[1]) * (q[4] - q[0])) / 2; }
  // 붙일 변의 묶음: 두 조각에서 모두 이어지고 크게 꺾이지 않는 동안
  const dir = h => { const a = P(h), b = P(nx(h)); return Math.atan2(b[1] - a[1], b[0] - a[0]); }, turn = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const joins = h => { // h 다음 변도 같은 묶음인지 (아주 짧은 변은 건너뛰고 방향을 봄)
    const n = nxt[h]; if (n < 0 || n === h || nxt[opp[n]] !== opp[h]) return false; if (len[h] < 1e-3 || len[n] < 1e-3) return true;
    return Math.abs(turn(dir(h), dir(n))) < 30 * DEG && Math.abs(turn(dir(opp[n]), dir(opp[h]))) < 30 * DEG && Math.sign(bend(h)) === Math.sign(bend(n));
  };
  const done = new Uint8Array(nh), seams = [];
  for (let h = 0; h < nh; h++) if (!glued[h] && !done[h] && !done[opp[h]]) {
    let s = h; for (let p = prv[s]; p >= 0 && p !== h && !done[p] && !done[opp[p]] && p !== opp[s] && joins(p); p = prv[s]) s = p;
    const E = [s]; done[s] = 1; for (let n = nxt[s]; joins(E[E.length - 1]) && n !== s && !done[n] && !done[opp[n]]; n = nxt[n]) { E.push(n); done[n] = 1; }
    seams.push(E);
  }
  const w = o.tab, tabOf = new Map(), stat = { seams: 0, tabs: 0, noTab: 0, noTabLen: 0, cutLen: 0 }, taken = pieces.map(() => []); let no = o.no || 1;
  const D3 = h => { const a = V[T[h]], b = V[T[nx(h)]]; return b.map((v, k) => (v - a[k]) / (len[h] || 1)); };
  // 조각의 변 E에 폭 k의 날개를 달 수 있으면 [바깥 두 점], 아니면 null
  const tryTab = (E, k, slope) => {
    const a = P(E[0]), b = P(nx(E[E.length - 1])), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.8) return null;
    const dx = (b[0] - a[0]) / l, dy = (b[1] - a[1]) / l; let bul = 0; for (const h of E) { const p = P(h); bul = Math.max(bul, (p[0] - a[0]) * dy - (p[1] - a[1]) * dx); } // 바깥 = (dy, −dx)
    const ins = Math.min(k * slope, l * (slope > 1 ? 0.42 : 0.28)), at = (u, v) => [a[0] + dx * u + dy * v, a[1] + dy * u - dx * v], q = [at(ins, bul + k), at(l - ins, bul + k)], c = bul > 1e-6 ? at(0.02, bul + 0.02) : a, d = bul > 1e-6 ? at(l - 0.02, bul + 0.02) : b;
    const Q = [[...c, ...q[0], ...q[1]], [...c, ...q[1], ...d]], Z = [[...a, ...q[0], ...q[1]], [...a, ...q[1], ...b]], pi = pieceOf(E[0]), X = Z.flatMap(t => [t[0], t[2], t[4]]), Y = Z.flatMap(t => [t[1], t[3], t[5]]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
    const hit = Q => r => !(Math.max(r[0], r[2], r[4]) < x0 || Math.min(r[0], r[2], r[4]) > x1 || Math.max(r[1], r[3], r[5]) < y0 || Math.min(r[1], r[3], r[5]) > y1) && Q.some(t => triHit(t, r, 2e-3));
    if (tris[pi].some(hit(Q)) || taken[pi].some(hit(Z))) return null; taken[pi].push(...Z); return q; // 다른 날개와는 밑변(현)까지 넣어 견줌
  };
  for (const E of seams) {
    const L = E.reduce((s, h) => s + len[h], 0), B = E.map(h => opp[h]).reverse(), bent = S => { let s = 0, d = null; for (const h of S) if (len[h] >= 1e-3) { const e = dir(h); if (d !== null) s += Math.abs(turn(d, e)); d = e; } return s; };
    stat.seams++; stat.cutLen += L; const n = no++, h0 = E.reduce((q, h) => len[h] > len[q] ? h : q), conv = bend(h0) >= 0;
    if (w > 0) {
      // 휜 변은 톱니처럼 나눔 (바디에서 꺾인 각을 봄)
      const teeth = [[]]; let l = 0, tn = 0, d = null, all = 0; { let q = null; for (const h of E) if (len[h] >= 1e-3) { const e = D3(h); if (q) all += Math.acos(Math.max(-1, Math.min(1, e[0] * q[0] + e[1] * q[1] + e[2] * q[2]))); q = e; } }
      const goal = Math.max(4, w * 0.8);
      for (const h of E) {
        if (len[h] >= 1e-3) { const e = D3(h); if (d) tn += Math.acos(Math.max(-1, Math.min(1, e[0] * d[0] + e[1] * d[1] + e[2] * d[2]))); d = e; }
        if (all > 6 * DEG && teeth[teeth.length - 1].length && (l >= goal || (tn > 25 * DEG && l >= 2.5))) { teeth.push([]); l = 0; tn = 0; } teeth[teeth.length - 1].push(h); l += len[h];
      }
      if (teeth.length > 1 && l < goal / 2) { const t = teeth.pop(); teeth[teeth.length - 1].push(...t); }
      const flip = bent(E) > bent(B) + 1e-6; // 곧게 펼쳐진 쪽에 닮
      for (const t of teeth) {
        const s1 = t, s2 = t.map(h => opp[h]).reverse(), S = flip ? [s2, s1] : [s1, s2]; let ok = false;
        for (const [s, k, slope] of TRIES) { const q = tryTab(S[s], w * k, slope); if (q) { const tb = { E: S[s], q, conv }; for (const h of S[s]) tabOf.set(h, tb); out[pieceOf(S[s][0])].tabs.push(tb); ok = true; stat.tabs++; break; } }
        const tl = t.reduce((s, h) => s + len[h], 0); if (!ok && tl > 0.8) { stat.noTab++; stat.noTabLen += tl; }
      }
    }
    if (o.nums && L >= 3) for (const S of [E, B]) { // 번호: 묶음 가운데 변의 안쪽
      let l = 0, h = S[0]; for (const e of S) { h = e; if (l + len[e] >= L / 2) break; l += len[e]; } const a = P(h), b = P(nx(h)), t = len[h] ? (L / 2 - l) / len[h] : 0, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      const hh = Math.max(1.4, Math.min(2.4, L * 0.25)); let q = dir(h); const ix = -Math.sin(q), iy = Math.cos(q), cx = x + ix * (hh / 2 + 0.8), cy = y + iy * (hh / 2 + 0.8), s = String(n), tw = s.length * hh * 0.774; if (Math.cos(q) < -1e-6) q += Math.PI;
      out[pieceOf(h)].text.push({ s, h: hh, rot: q, x: cx - Math.cos(q) * tw / 2 + Math.sin(q) * hh / 2, y: cy - Math.sin(q) * tw / 2 - Math.cos(q) * hh / 2, seam: n });
    }
  }
  // 자를 윤곽: 날개가 있으면 그 변 대신 날개를 돌아감
  const seen = new Uint8Array(nh);
  for (let h = 0; h < nh; h++) if (!glued[h] && !seen[h]) {
    let s = h; const t0 = tabOf.get(s); if (t0) s = t0.E[0]; const R = []; let g = s, k = 0;
    do { const t = tabOf.get(g); if (t && t.E[0] === g) { for (const e of t.E) seen[e] = 1; R.push(P(g), t.q[0], t.q[1]); g = nxt[t.E[t.E.length - 1]]; } else { seen[g] = 1; R.push(P(g)); g = nxt[g]; } } while (g !== s && ++k < nh);
    out[pieceOf(s)].cut.push(lineSimple(R, true));
  }
  const fold = { m: 0, v: 0, smooth: 0, len: 0 };
  for (const g of U.hinged) { if (Math.abs(g.ang) < SMOOTH) { fold.smooth++; continue; } fold[g.ang > 0 ? 'm' : 'v']++; for (const s of mergeSegs(g.e.map(h => [P(h), P(nx(h))]))) { fold.len += Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]); out[pieceOf(g.e[0])].fold.push({ p: s, up: g.ang > 0 }); } }
  out.forEach((p, i) => {
    for (const t of p.tabs) p.fold.push({ p: lineSimple([...t.E.map(P), P(nx(t.E[t.E.length - 1]))], false), up: t.conv });
    // 조각 번호: 가장 넉넉한 삼각형 안
    let b = null; for (const q of tris[i]) { const a = Math.hypot(q[4] - q[2], q[5] - q[3]), c = Math.hypot(q[4] - q[0], q[5] - q[1]), d = Math.hypot(q[2] - q[0], q[3] - q[1]), s = a + c + d, r = Math.abs((q[2] - q[0]) * (q[5] - q[1]) - (q[3] - q[1]) * (q[4] - q[0])) / s; if (!b || r > b.r) b = { r, x: (a * q[0] + c * q[2] + d * q[4]) / s, y: (a * q[1] + c * q[3] + d * q[5]) / s }; }
    p.no = (o.pno || 1) + i; if (o.nums && b && b.r > 6) { const s = 'P' + p.no, h = Math.min(6, b.r / 2.5); p.text.push({ s, h, rot: 0, x: b.x - s.length * h * 0.4, y: b.y - h / 2 }); }
    delete p.tabs;
  });
  return { pieces: out, stat, fold, no };
}

// 메시 하나 → 펼친 조각들. o = {scale, lim: [폭, 높이] | null, tab, nums, no, pno, ms}
export function paperUnfold(pos, o) {
  const M = paperFaces(pos, o.scale || 1); if (M.open) return { err: 'open' };
  if (M.F.length > PAPER_FACES) return { err: 'many', n: M.F.length };
  const lim = o.lim ? o.lim.map(v => v - 2 * (o.tab || 0) - 0.01) : null, t0 = Date.now(); let best = null;
  // 여러 방법으로 펼쳐 보고 조각이 적고 날개를 못 단 길이가 짧은 것을 고름 (cap = 한 조각에서 접는 모서리 수 — 공처럼 촘촘한 모양은 나눠야 날개 자리가 생김)
  for (const mode of [{}, { near: true }, { near: true, cap: 24 }, { near: true, cap: 10 }, { near: true, cap: 5 }, { seed: 1 }, { near: true, seed: 1 }, { cap: 40 }, { cap: 12 }, { cap: 5 }, { near: true, seed: 2 }, { near: true, seed: 3 }]) {
    const U = unfold(M, lim, mode), R = dress(M, U, o), rect = U.pieces.reduce((s, p) => { const r = minRect(p.hull, lim); return s + r.w * r.h; }, 0), score = U.pieces.length + R.stat.noTabLen / 18 + R.stat.noTab / 4 + rect / (lim ? lim[0] * lim[1] : 5e4) * 0.5;
    if (!best || score < best.score - 1e-9) best = { R, score }; if (Date.now() - t0 > (o.ms || 1500)) break;
  }
  const { R } = best;
  return { ...R, faces: M.F.length, voids: M.voids, area: M.F.reduce((s, f) => s + f.area, 0) };
}

// ---- 조각을 용지에 모아 놓기 (감싸는 네모를 낮은 자리부터). W, H = 그릴 수 있는 크기 → {sheets: [[{i, a, x, y}]], big: [번호]}
export function paperPack(pieces, W, H, gap = 4) {
  const R = pieces.map((p, i) => { const h = hull(p.cut.flat()), r = minRect(h, [W, H]); return { i, hl: h, ...r }; }), big = R.filter(r => !r.fit).map(r => r.i), sheets = [];
  const put = (sh, r) => { // 하늘선 아래 가장 낮은 자리
    let best = null;
    for (const turn of [0, 1]) {
      const w = (turn ? r.h : r.w) + gap, h = (turn ? r.w : r.h) + gap; if (w > W + gap + 1e-9 || h > H + gap + 1e-9) continue;
      for (let i = 0; i < sh.sky.length; i++) { const x = sh.sky[i][0]; if (x + w > W + gap + 1e-9) break; let y = 0; for (let j = i; j < sh.sky.length && sh.sky[j][0] < x + w - 1e-9; j++) y = Math.max(y, sh.sky[j][1]); if (y + h > H + gap + 1e-9) continue; if (!best || y + h < best.y + best.h - 1e-9 || (Math.abs(y + h - best.y - best.h) < 1e-9 && x < best.x)) best = { x, y, w, h, turn }; }
    }
    if (!best) return false; const { x, y, w, h, turn } = best, e = x + w, last = sh.sky.filter(q => q[0] <= e + 1e-9).pop()[1];
    sh.sky = [...sh.sky.filter(q => q[0] < x - 1e-9), [x, y + h], ...(e < W + gap - 1e-9 && !sh.sky.some(q => Math.abs(q[0] - e) < 1e-9) ? [[e, last]] : []), ...sh.sky.filter(q => q[0] > e - 1e-9 && q[0] < W + gap - 1e-9)];
    const a = r.a + (turn ? Math.PI / 2 : 0), c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, y0 = Infinity; for (const p of r.hl) { x0 = Math.min(x0, p[0] * c - p[1] * s); y0 = Math.min(y0, p[0] * s + p[1] * c); }
    sh.items.push({ i: r.i, a, x: x - x0, y: y - y0 }); return true;
  };
  for (const r of R.filter(r => r.fit).sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h)) if (!sheets.some(s => put(s, r))) { const s = { sky: [[0, 0]], items: [] }; if (put(s, r)) sheets.push(s); else big.push(r.i); }
  return { sheets: sheets.map(s => s.items), big };
}
// 조각을 돌리고 옮긴 도형 (실제 크기 인쇄의 도형 형식). flip = 안쪽 면에 인쇄(산접기 ↔ 골접기)
export function pieceItems(p, a = 0, x = 0, y = 0, flip = false) {
  const c = Math.cos(a), s = Math.sin(a), q = v => [v[0] * c - v[1] * s + x, v[0] * s + v[1] * c + y], path = (P, z) => [...P.map((v, i) => [i ? 'L' : 'M', ...q(v)]), ...(z ? [['Z']] : [])];
  return [...p.cut.map(P => ({ d: path(P, true), k: 'cut' })), ...p.fold.map(f => ({ d: path(f.p), k: f.up !== flip ? 'dash' : 'center' })), ...p.text.map(t => { let r = ((t.rot + a) / DEG % 360 + 360) % 360, [u, v] = q([t.x, t.y]); if (r > 90.001 && r < 269.999) { const w = t.s.length * t.h * 0.774, e = r * DEG; u += Math.cos(e) * w - Math.sin(e) * t.h; v += Math.sin(e) * w + Math.cos(e) * t.h; r = (r + 180) % 360; } return { text: t.s, x: u, y: v, h: t.h, rot: r }; })];
}
