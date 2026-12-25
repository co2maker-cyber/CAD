// Draftline STEP 내보내기 (ISO 10303-21, AP214) — 삼각형 메시 → 평면·원통·원뿔·구·토러스 면으로 된 B-rep. three 없이 도는 계산만
// 순서: ① 꼭짓점 합치기 → ② 같은 평면의 삼각형을 한 조각(facet)으로 → ③ 조각들이 이루는 곡면 알아보기 → ④ 한 바퀴 도는 곡면은 나눔
//       ⑤ 꼭짓점을 닿은 면들의 정확한 교점으로 옮김 → ⑥ 면 사이 모서리를 직선·원호·스플라인으로 → ⑦ STEP 글로 쓰기
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a); return l > 0 ? mul(a, 1 / l) : [0, 0, 0]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const perp = d => unit(Math.abs(d[2]) < 0.9 ? cross([0, 0, 1], d) : cross([1, 0, 0], d)), TAU = Math.PI * 2, RAD = Math.PI / 180;
const STEP_ANG = 15.6 * RAD; // 이웃 조각이 이보다 많이 꺾이면 곡면이 아니라 각진 모서리로 봄 (한 바퀴 24각형부터 곡면)
const CPX = { cyl: 0, cone: 1, sph: 2, tor: 3 }, THIN = 0.02, WIDE = 0.05; // mm: 이보다 가는 조각은 법선을 믿지 않음 (WIDE = 불리언 부스러기가 섞인 메시)
const FACETS = 400;
export const STEP_MAX = 60000; // 면 개수 상한

// n×n 연립방정식 (가우스 소거, 특이하면 null)
function linSolve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-13)) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function lsq(rows, rhs) { // 최소제곱 (정규 방정식)
  const n = rows[0].length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  rows.forEach((r, k) => { for (let i = 0; i < n; i++) { b[i] += r[i] * rhs[k]; for (let j = 0; j < n; j++) A[i][j] += r[i] * r[j]; } });
  return linSolve(A, b);
}

// ---------------------------------------------------------------- 곡면: 부호 있는 거리와 법선
// {k:'plane', n, d} {k:'cyl', o, a, r} {k:'cone', o(꼭대기), a(벌어지는 쪽), t(반각)} {k:'sph', o, r} {k:'tor', o, a, R, r}
function surfEval(S, p) {
  if (S.k === 'plane') return { f: dot(S.n, p) - S.d, n: S.n };
  const w = sub(p, S.o);
  if (S.k === 'sph') { const l = len(w); return { f: l - S.r, n: l > 1e-12 ? mul(w, 1 / l) : [0, 0, 1] }; }
  const h = dot(w, S.a), rv = add(w, S.a, -h), rho = len(rv), e = rho > 1e-12 ? mul(rv, 1 / rho) : perp(S.a);
  if (S.k === 'cyl') return { f: rho - S.r, n: e };
  if (S.k === 'cone') { const c = Math.cos(S.t), s = Math.sin(S.t); return { f: rho * c - h * s, n: add(mul(e, c), S.a, -s) }; }
  const x = rho - S.R, l = Math.hypot(x, h); return { f: l - S.r, n: l > 1e-12 ? add(mul(e, x / l), S.a, h / l) : e };
}
// 여러 곡면 위에 함께 놓이는 가장 가까운 점 (감쇠 가우스-뉴턴 — 거의 접하는 면끼리는 같은 방향으로 보아 옆으로 미끄러지지 않게)
function snapTo(Ss, p) {
  let q = p;
  for (let it = 0; it < 40; it++) {
    const A = [[1e-5, 0, 0], [0, 1e-5, 0], [0, 0, 1e-5]], b = [0, 0, 0];
    const U = []; for (const S of Ss) { const e = surfEval(S, q); for (const u of U) { const c = dot(u, e.n); if (Math.abs(c) > 0.998) { e.n = c > 0 ? u : mul(u, -1); break; } } U.push(e.n); for (let i = 0; i < 3; i++) { b[i] -= e.n[i] * e.f; for (let j = 0; j < 3; j++) A[i][j] += e.n[i] * e.n[j]; } }
    const d = linSolve(A, b); if (!d) break; q = add(q, d); if (len(d) < 1e-10) break;
  }
  return q;
}
const resid = (Ss, p) => Math.max(0, ...Ss.map(S => Math.abs(surfEval(S, p).f)));

// ---------------------------------------------------------------- 메시 → 면
// 깨끗한 메시(정리된 것 base)로 먼저, 틈이나 잘게 남은 면이 있으면 부스러기를 정리한 메시로도 해 보고 나은 쪽
export function brepBest(raw, base, opt = {}) {
  const score = r => r.sheets.length * 1e6 + r.faces.length + (r.moved > 0.12 || r.off > 0.03 ? 3e5 : 0), sure = r => !r.sheets.length && r.moved < 0.05 && r.off < 0.02, big = raw.length > 9 * 30000;
  const flat = () => { // 정확한 곡면 없이 작은 평면만: 모양이 메시 그대로라 가장 안전
    let b = base && brepOf(base, { ...opt, curved: false }); for (const tau of [0.004, 0.012]) { if (b && !b.sheets.length) break; const r = brepOf(cleanMesh(raw, tau).pos, { ...opt, curved: false }); if (!b || score(r) < score(b)) b = r; } return b;
  };
  if (opt.curved === false) return flat();
  const a = base && brepOf(base, opt); if (a && sure(a) && !a.cnt.facet) return a;
  let best = a; if (!(a && a.cnt.facet > 3000)) for (const tau of [0.012, 0.02]) { const r = brepOf(cleanMesh(raw, tau).pos, { ...opt, rough: true }); if (!best || score(r) < score(best)) best = r; if ((!best.sheets.length && !best.cnt.facet) || best.cnt.facet > FACETS || big) break; }
  // 나사산·비틀린 곡면처럼 대부분 곡면으로 바꾸지 못한 바디나 꼭짓점이 많이 옮겨진 결과는 작은 평면으로
  if (best.cnt.facet > FACETS || best.moved > 0.12 || best.off > 0.03 || best.sheets.length) { const f = flat(); if (!f.sheets.length || best.sheets.length) return f; }
  return best;
}
export function brepOf(pos, opt = {}) {
  // ① 꼭짓점 합치기
  const V = [], F = [], cell = opt.weld || 2e-5, grid = new Map();
  const vid = i => {
    const p = [pos[i], pos[i + 1], pos[i + 2]], k = p.map(x => Math.floor(x / cell / 2));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of grid.get(`${k[0] + a},${k[1] + b},${k[2] + c}`) || []) if (dist(V[j], p) < cell) return j;
    const key = k.join(); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(V.length); V.push(p); return V.length - 1;
  };
  for (let i = 0; i + 8 < pos.length; i += 9) { const t = [vid(i), vid(i + 3), vid(i + 6)]; if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) F.push(...t); }
  const nT = F.length / 3; if (!nT) throw new Error('삼각형이 없습니다');
  // 반쪽 변: h = 삼각형·3 + e, F[h] → F[nx(h)]
  const nx = h => h % 3 === 2 ? h - 2 : h + 1, tw = new Int32Array(F.length).fill(-1), em = new Map(), EK = (a, b) => a * 67108864 + b;
  for (let h = 0; h < F.length; h++) { const k = EK(F[h], F[nx(h)]), l = em.get(k); if (l) l.push(h); else em.set(k, [h]); }
  const N = [], A = new Float64Array(nT), thin = new Uint8Array(nT), ht = new Float64Array(nT);
  for (let t = 0; t < nT; t++) { const [a, b, c] = [V[F[t * 3]], V[F[t * 3 + 1]], V[F[t * 3 + 2]]], m = cross(sub(b, a), sub(c, a)), l = len(m); A[t] = l / 2; N.push(l > 0 ? mul(m, 1 / l) : [0, 0, 0]); ht[t] = l / Math.max(dist(a, b), dist(b, c), dist(c, a)); thin[t] = ht[t] < 0.01 ? 1 : 0; }
  // 맞은편 변 짝짓기 — 한 변에 삼각형이 넷 이상 모이면(불리언이 남긴 접힌 조각) 법선이 가장 비슷한 것끼리
  let open = 0; for (const [k, l] of em) { const u = Math.floor(k / 67108864), v = k - u * 67108864, m = em.get(EK(v, u)); if (!m || u > v) continue; const c = []; for (const a of l) for (const b of m) c.push([l.length > 1 || m.length > 1 ? dot(N[a / 3 | 0], N[b / 3 | 0]) : 1, a, b]); c.sort((x, y) => y[0] - x[0]); for (const [, a, b] of c) if (tw[a] < 0 && tw[b] < 0) { tw[a] = b; tw[b] = a; } }
  for (let h = 0; h < F.length; h++) if (tw[h] < 0) open++;
  // ② 평면 조각
  const fc = new Int32Array(nT).fill(-1), P = [], order = Array.from(A.keys()).sort((x, y) => A[y] - A[x]), rough = !!opt.rough, ptol = rough ? 4e-3 : 1.6e-3;
  for (const s of order) {
    if (fc[s] >= 0) continue; const id = P.length, n = N[s], d = dot(n, V[F[s * 3]]), T = [s]; fc[s] = id;
    if (A[s] > 1e-12) for (let q = 0; q < T.length; q++) for (let e = 0; e < 3; e++) { const g = tw[T[q] * 3 + e]; if (g < 0) continue; const j = g / 3 | 0; if (fc[j] >= 0 || (!thin[j] && dot(N[j], n) < (rough && ht[j] < 0.3 ? 0.995 : 0.99999)) || [0, 1, 2].some(k => Math.abs(dot(n, V[F[j * 3 + k]]) - d) > ptol)) continue; fc[j] = id; T.push(j); }
    P.push({ T, n, d, area: 0 });
  }
  for (const f of P) {
    let m = [0, 0, 0], a = 0; for (const t of f.T) { m = add(m, N[t], A[t]); a += A[t]; } f.area = a;
    const vs = new Set(); for (const t of f.T) for (let k = 0; k < 3; k++) vs.add(F[t * 3 + k]); f.vs = [...vs];
    if (f.T.length > 1 && len(m) > 0) { f.n = unit(m); let d = 0; for (const t of f.T) for (let k = 0; k < 3; k++) d += A[t] * dot(f.n, V[F[t * 3 + k]]) / 3; if (a > 0) f.d = d / a; }
    f.c = [0, 0, 0]; if (a > 0) { for (const t of f.T) for (let k = 0; k < 3; k++) f.c = add(f.c, V[F[t * 3 + k]], A[t] / 3 / a); } else f.c = V[f.vs[0]];
    f.nb = new Map(); let L = 0; for (const v of f.vs) L = Math.max(L, dist(V[v], V[f.vs[0]])); f.w = L > 0 ? a / L : 0; // 조각 폭 어림 — 아주 가늘면 법선을 믿지 않음
  }
  for (let h = 0; h < F.length; h++) if (tw[h] >= 0) { const a = fc[h / 3 | 0], b = fc[tw[h] / 3 | 0]; if (a !== b) P[a].nb.set(b, (P[a].nb.get(b) || 0) + dist(V[F[h]], V[F[nx(h)]])); }
  // ③ 곡면 알아보기
  const sid = new Int32Array(P.length).fill(-1), S = [];
  if (opt.curved !== false) findSurfs(P, V, sid, S, rough);
  const al = P.map((_, i) => i); if (rough) joinSlivers(P, V, sid, S, al);
  // ④ 면(region) = 같은 곡면·같은 몫의 이어진 조각
  const part = new Int32Array(P.length); S.forEach((s, k) => splitSurf(s, k, P, V, sid, part));
  const rg = new Int32Array(P.length).fill(-1), R = [];
  for (let i = 0; i < P.length; i++) {
    if (rg[i] >= 0 || al[i] !== i) continue; const id = R.length, q = [i]; rg[i] = id;
    if (sid[i] >= 0) for (let k = 0; k < q.length; k++) for (const j of P[q[k]].nb.keys()) if (rg[j] < 0 && sid[j] === sid[i] && part[j] === part[i]) { rg[j] = id; q.push(j); }
    R.push({ s: sid[i] >= 0 ? S[sid[i]] : { k: 'plane', n: P[i].n, d: P[i].d }, P: q });
  }
  for (let i = 0; i < P.length; i++) if (al[i] !== i) { const r = rg[al[i]]; rg[i] = r; R[r].P.push(i); }
  const reg = h => rg[fc[h / 3 | 0]];
  // ⑤ 꼭짓점마다 닿은 면들의 교점
  const at = V.map(() => new Set()); for (let h = 0; h < F.length; h++) at[F[h]].add(R[reg(h)].s);
  let moved = 0, off = 0; const Q = V.map((p, i) => { const Ss = [...at[i]]; if (!Ss.length) return p; const q = snapTo(Ss, p), m = dist(p, q), lim = Math.max(0.02, ...Ss.map(s => s.sag || 0)) * 8; if (m > lim) { off = Math.max(off, resid(Ss, p)); return p; } moved = Math.max(moved, m); off = Math.max(off, resid(Ss, q)); return q; });
  // ⑥ 테두리 고리와 모서리
  const isB = h => tw[h] < 0 || reg(tw[h]) !== reg(h), pairOf = h => { const a = reg(h), b = tw[h] < 0 ? -1 : reg(tw[h]); return a < b ? EK(a + 1, b + 1) : EK(b + 1, a + 1); };
  const nextB = h => { let g = nx(h), c = 0; while (!isB(g)) { g = nx(tw[g]); if (c++ > 1e6) throw new Error('메시 이음이 잘못되었습니다'); } return g; };
  const bh = []; for (let h = 0; h < F.length; h++) if (isB(h)) bh.push(h);
  const inc = new Map(); for (const h of bh) for (const v of [F[h], F[nx(h)]]) { let l = inc.get(v); if (!l) inc.set(v, l = []); if (tw[h] < 0 || h < tw[h]) l.push(h); }
  const node = new Set(); for (const [v, l] of inc) if (l.length !== 2 || pairOf(l[0]) !== pairOf(l[1])) node.add(v);
  const loops = R.map(() => []), seen = new Uint8Array(F.length);
  for (const h0 of bh) if (!seen[h0]) { const L = []; let h = h0; do { seen[h] = 1; L.push(h); h = nextB(h); } while (h !== h0 && !seen[h]); loops[reg(h0)].push(L); }
  // 모서리 하나: 꼭짓점 사슬 → 곡선 (안 맞으면 나눌 꼭짓점들을 node에 더하고 다시)
  let edges, faces, again = true;
  for (let round = 0; again && round < 6; round++) {
    again = false; edges = []; faces = R.map(r => ({ s: r.s, P: r.P, loops: [] })); const eOf = new Map();
    for (let r = 0; r < R.length; r++) for (const L of loops[r]) {
      let k0 = L.findIndex(h => node.has(F[h])); const whole = k0 < 0; if (whole) k0 = 0;
      const M = [...L.slice(k0), ...L.slice(0, k0)], out = []; let i = 0;
      while (i < M.length) {
        let j = i + 1; while (j < M.length && !node.has(F[M[j]])) j++;
        const H = M.slice(i, j); i = j;
        const t = tw[H[0]]; if (t >= 0 && eOf.has(t)) { out.push([eOf.get(t), false]); continue; }
        const vs = [...H.map(h => F[h]), F[nx(H[H.length - 1])]], a = R[r].s, b = t < 0 ? null : R[reg(t)].s;
        const c = curveOf(vs.map(v => Q[v]), a, b, round > 3);
        if (!c) { for (const v of vs) node.add(v); again = true; }
        const id = edges.length; edges.push({ v0: vs[0], v1: vs[vs.length - 1], c, pts: vs.length }); for (const h of H) eOf.set(h, id); out.push([id, true]);
      }
      faces[r].loops.push(out);
    }
  }
  // 껍질: 이어진 면 묶음, 부피 부호로 겉·속(빈 곳) 구분
  const sh = new Int32Array(R.length).fill(-1), shells = [], adj = R.map(() => new Set()); for (const h of bh) if (tw[h] >= 0) adj[reg(h)].add(reg(tw[h]));
  for (let i = 0; i < R.length; i++) if (sh[i] < 0) { const q = [i]; sh[i] = shells.length; for (let k = 0; k < q.length; k++) for (const j of adj[q[k]]) if (sh[j] < 0) { sh[j] = shells.length; q.push(j); } shells.push({ f: q, vol: 0, open: false }); }
  for (let t = 0; t < nT; t++) shells[sh[rg[fc[t]]]].vol += dot(V[F[t * 3]], cross(V[F[t * 3 + 1]], V[F[t * 3 + 2]])) / 6;
  for (let h = 0; h < F.length; h++) if (tw[h] < 0) shells[sh[reg(h)]].open = true;
  const solids = shells.filter(s => !s.open && s.vol > 0).map(s => ({ out: s, voids: [] })), sheets = shells.filter(s => s.open);
  for (const s of shells) if (!s.open && !(s.vol > 0)) { // 빈 곳은 그것을 품은 가장 작은 겉껍질에
    const p = V[F[P[R[s.f[0]].P[0]].T[0] * 3]]; let best = null;
    for (const o of solids) if (inShell(p, o.out, R, P, F, V) && (!best || o.out.vol < best.out.vol)) best = o;
    if (best) best.voids.push(s); else sheets.push(s);
  }
  const cnt = { plane: 0, cyl: 0, cone: 0, sph: 0, tor: 0, facet: 0 };
  for (const f of faces) { if (f.s.k !== 'plane') cnt[f.s.k]++; else cnt.plane++; f.rev = f.s.k !== 'plane' && f.s.inner; }
  // 곡면을 이루지만 알아보지 못한 작은 평면 조각 수 (이웃과 완만하게 꺾인 면이 둘 이상)
  for (let i = 0; i < P.length; i++) if (sid[i] < 0) { let n = 0; for (const j of P[i].nb.keys()) { const c = dot(P[i].n, P[j].n); if (sid[j] < 0 && c > Math.cos(STEP_ANG) && c < 0.999999) n++; } if (n > 1) cnt.facet++; }
  return { V: Q, faces, edges, solids, sheets, cnt, open, moved, off, tris: nT };
}
function inShell(p, s, R, P, F, V) { // 점에서 비스듬한 광선이 껍질을 뚫는 횟수
  const d = unit([0.5377, 0.2113, 0.8162]); let n = 0;
  for (const r of s.f) for (const i of R[r].P) for (const t of P[i].T) { const a = V[F[t * 3]], e1 = sub(V[F[t * 3 + 1]], a), e2 = sub(V[F[t * 3 + 2]], a), q = cross(d, e2), D = dot(e1, q); if (Math.abs(D) < 1e-15) continue; const w = sub(p, a), u = dot(w, q) / D; if (u < 0 || u > 1) continue; const c = cross(w, e1), v = dot(d, c) / D; if (v < 0 || u + v > 1) continue; if (dot(e2, c) / D > 0) n++; }
  return n % 2 === 1;
}

// ---------------------------------------------------------------- 곡면 알아보기
// 씨앗 조각과 완만하게 이어진 이웃 둘(양옆)에서 원통·원뿔·토러스·구를 어림한 뒤, 들어맞는 이웃으로 넓혀 가장 넓게 설명하는 것을 고름
function findSurfs(P, V, sid, S, rough) {
  const TH = rough ? WIDE : THIN;
  const bend = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(P[a].n, P[b].n)))), near = i => { if (!rough) return P[i].nb; const m = new Map(), seen = new Set([i]), q = [...P[i].nb]; for (let k = 0; k < q.length && k < 400; k++) { const [j, l] = q[k]; if (seen.has(j)) continue; seen.add(j); if (P[j].w >= WIDE) { m.set(j, l); continue; } if (dist(P[j].c, P[i].c) < 1e9) for (const [x, y] of P[j].nb) if (!seen.has(x)) q.push([x, Math.min(l, y)]); } return m; }, // 가는 부스러기 너머의 이웃까지
    soft = i => [...near(i)].filter(([j, l]) => { if (sid[j] >= 0 || !(l > 1e-3) || P[j].w < TH) return false; const w = bend(i, j); return w > (rough ? 0.015 : 1e-3) && w < STEP_ANG && w * Math.min(P[i].w, P[j].w) > (rough ? 1e-3 : 2e-4); }).sort((x, y) => y[1] - x[1]).map(x => x[0]);
  const seeds = P.map((_, i) => i).filter(i => P[i].area > 1e-7 && P[i].w > TH).sort((x, y) => P[y].area - P[x].area), dead = new Uint8Array(P.length);
  // 토러스·구의 한 줄만 원통·원뿔로 떼어 내지 않게: 넓이 대부분이 완만하게 이어진 이웃으로 둘러싸인 줄은 첫 차례에 미뤄 둠
  const strip = c => { if (c.S.k !== 'cyl' && c.S.k !== 'cone') return false; let a = 0, b = 0; for (const i of c.set) { if (P[i].w < TH) continue; const m = near(i); for (const [j, l] of m) { if (c.set.has(j) || P[j].w < TH) continue; const w = bend(i, j); a += l; if (w > 0.01 && w < STEP_ANG) b += l; } } return b > 0.35 * a; };
  const t0 = Date.now(), lim = rough ? 6000 : 4000; for (const turn of [0, 1]) { dead.fill(0); for (const s of seeds) {
    if (Date.now() - t0 > lim) break; // 나사산처럼 맞는 곡면이 없는 조각이 수만 개일 때
    if (sid[s] >= 0 || dead[s]) continue; const nb = soft(s).slice(0, 8); if (nb.length < 2) continue;
    let best = null; const take = c => { if (c && (!best || c.area > best.area * (CPX[c.S.k] > CPX[best.S.k] ? 1.03 : CPX[c.S.k] < CPX[best.S.k] ? 0.97 : 1.001))) best = c; }; // 비슷하면 단순한 곡면으로
    for (let i = 0; i < nb.length; i++) for (let j = i + 1; j < nb.length; j++) {
      const a = nb[i], b = nb[j], wa = bend(s, a), wb = bend(s, b); if (Math.abs(wa - wb) > (rough ? 0.01 + 0.6 * Math.min(wa, wb) : 0.004 + 0.04 * Math.min(wa, wb))) continue;
      if (bend(a, b) < (rough ? 0.85 * (wa + wb) : 1.9 * Math.min(wa, wb))) continue; // 양옆이어야 함
      for (const ring of ringFit(P, V, s, a, b, rough ? Math.max(wa, wb) : (wa + wb) / 2, rough)) {
        take(grow(ring, s, P, V, sid));
        for (const t of torusFit(ring, P, V, s, nb.filter(x => x !== a && x !== b))) take(grow(t, s, P, V, sid));
      }
    }
    if (nb.length > 2) { const q = sphereFit(P, V, [s, ...nb], rough); if (q) q.rough = rough; take(grow(q, s, P, V, sid)); }
    if (!best) { dead[s] = 1; continue; } if (!turn && strip(best)) { let n = 0; for (const i of best.set) if (n++ % 3) dead[i] = 1; dead[s] = 1; continue; }
    const k = S.length; tidySurf(best.S, best.set, P); S.push(best.S); for (const i of best.set) sid[i] = k;
  } }
  if (!rough) return;
  // 따로 찾았지만 같은 원통인 것은 넓은 쪽 값으로 하나로 (축을 관통한 구멍의 양쪽 등)
  const A0 = S.map((_, k) => P.reduce((a, f, i) => a + (sid[i] === k ? f.area : 0), 0)), ord = S.map((_, i) => i).sort((x, y) => A0[y] - A0[x]);
  for (let a = 0; a < ord.length; a++) for (let b = a + 1; b < ord.length; b++) {
    const p = S[ord[a]], q = S[ord[b]]; if (p === q || p.k !== 'cyl' || q.k !== 'cyl' || p.inner !== q.inner || Math.abs(p.r - q.r) > 5e-3 || Math.abs(dot(p.a, q.a)) < 0.9999) continue;
    const L = P.map((_, i) => i).filter(i => sid[i] === ord[b]); if (!L.length || !L.every(i => Math.abs(surfEval(p, P[i].c).f) < p.sag * 1.1 + 8e-3)) continue; for (const i of L) sid[i] = ord[a];
  }
  // 큰 곡면이 작은 곡면·남은 조각 가운데 자기에게 들어맞는 것을 마저 가져감
  const ar = S.map((_, k) => P.reduce((a, f, i) => a + (sid[i] === k ? f.area : 0), 0));
  for (const k of ar.map((_, i) => i).sort((x, y) => ar[y] - ar[x])) {
    const q = P.map((_, i) => i).filter(i => sid[i] === k); if (!q.length) continue;
    for (let h = 0; h < q.length; h++) for (const j of P[q[h]].nb.keys()) if (sid[j] !== k && (sid[j] < 0 || ar[sid[j]] < ar[k] * 0.3) && fits(S[k], P[j], V, 0.012)) { sid[j] = k; q.push(j); }
  }
}
// 세 조각(가운데 s, 양옆 a·b)의 평면이 접하는 원통 또는 원뿔
function ringFit(P, V, s, a, b, w, rough) {
  const n0 = P[s].n, na = P[a].n, nb = P[b].n, up = unit(cross(na, nb)), tip = unit(cross(sub(na, n0), sub(nb, n0))), out = []; // 법선 끝 세 점이 놓인 평면의 법선 = 원뿔 축
  if (Math.abs(dot(n0, up)) < 2e-3) out.push(ringSurf(up, [s, a, b], P, V, w, 'cyl'));
  if (len(tip) > 0.5 && Math.abs(dot(n0, tip)) > 2e-3) out.push(ringSurf(tip, [s, a, b], P, V, w, 'cone'));
  if (rough) { // 법선이 흔들리는 메시: 축을 X·Y·Z나 조각의 긴 변 방향으로 놓아 본 것도 후보에
    const T = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], vs = P[s].vs; let b2 = 0, e = null; for (let i = 0; i < vs.length && i < 40; i++) for (let j = 0; j < i; j++) { const d = sub(V[vs[i]], V[vs[j]]), l = len(d); if (l > b2) { b2 = l; e = mul(d, 1 / l); } }
    for (const A of [...T, e]) for (const [q, k] of [[up, 'cyl'], [tip, 'cone']]) { if (!A || len(q) < 0.5 || (k === 'cone' && A === e)) continue; const c = dot(A, q); if (Math.abs(c) < 0.95 || (k === 'cyl' && Math.abs(dot(n0, A)) > 0.02) || (k === 'cone' && Math.abs(dot(n0, A)) < 0.02)) continue; const r = ringSurf(c < 0 ? mul(A, -1) : A, [s, a, b], P, V, w, k); if (r) { r.fix = A !== e; out.push(r); } }
  }
  for (const r of out) if (r) r.rough = rough;
  return out.filter(Boolean);
}
function ringSurf(ax, L, P, V, w, kind) {
  let sw = 0, sc = 0; for (const i of L) { sw += P[i].w; sc += P[i].w * dot(P[i].n, ax); } const c = sc / (sw || 1), step = 2 * Math.asin(Math.min(0.5, Math.sin(w / 2) / Math.sqrt(Math.max(1e-6, 1 - c * c))));
  const wt = L.map(i => P[i].w + 1e-6); // 가는 조각은 법선이 흔들리므로 폭만큼 믿음; w = 이웃 법선 사이 각, step = 축 둘레 각
  if (kind === 'cyl') { // 원통: n·o + s·ra = d
    const u = perp(ax), v = cross(ax, u), x = lsq(L.map((i, k) => mul([dot(P[i].n, u), dot(P[i].n, v), 1], wt[k])), L.map((i, k) => P[i].d * wt[k])); if (!x) return null;
    const ra = Math.abs(x[2]); if (!(ra > 1e-4) || ra > 1e5) return null;
    const r = ra / Math.cos(step / 2); return { k: 'cyl', o: add(mul(u, x[0]), v, x[1]), a: ax, r, inner: x[2] < 0, step, w, sag: r - ra };
  }
  if (Math.abs(c) > (L.length === 3 && w > 0.015 ? 0.99995 : 0.999995)) return null;
  const o = lsq(L.map((i, k) => mul(P[i].n, wt[k])), L.map((i, k) => P[i].d * wt[k])); if (!o) return null; // 원뿔: 모든 평면이 꼭대기를 지남
  const h = dot(sub(P[L[0]].c, o), ax), a = h < 0 ? mul(ax, -1) : ax, ca = h < 0 ? -c : c, H = Math.abs(h); if (!(H > 1e-6) || H > 1e5) return null;
  const cosw = Math.cos(step / 2), tn = Math.abs(ca) / Math.sqrt(1 - c * c), th = Math.atan(tn / cosw); // 조각 평면은 안쪽 원뿔에 접함
  const vs = new Set(L.flatMap(i => P[i].vs)); let rm = 0; for (const q of vs) { const z = dot(sub(V[q], o), a); rm = Math.max(rm, z * Math.tan(th)); }
  return { k: 'cone', o, a, t: th, inner: ca > 0, step, w, sag: rm * (1 - cosw) };
}
function circle2(p) { // 세 점 이상을 지나는 원 (최소제곱)
  const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length, x = lsq(p.map(q => [q[0] - mx, q[1] - my, 1]), p.map(q => (q[0] - mx) ** 2 + (q[1] - my) ** 2)); if (!x) return null;
  const r2 = x[2] + (x[0] / 2) ** 2 + (x[1] / 2) ** 2; return r2 > 0 ? [mx + x[0] / 2, my + x[1] / 2, Math.sqrt(r2)] : null;
}
function torusFit(ring, P, V, s, others) {
  const out = [], rh = i => P[i].vs.map(v => { const w = sub(V[v], ring.o), h = dot(w, ring.a); return [len(add(w, ring.a, -h)), h]; });
  for (const o of others) {
    const p = [...rh(s), ...rh(o)], c = circle2(p); if (!c || !(c[2] > 1e-3) || c[2] > 1e4 || c[0] < 1e-3) continue;
    if (p.some(q => Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - c[2]) > (ring.rough ? 8e-3 : 2e-3))) continue;
    const S = { k: 'tor', o: add(ring.o, ring.a, c[1]), a: ring.a, R: c[0], r: c[2], step: ring.step, fix: ring.fix, rough: ring.rough }, w = Math.acos(Math.min(1, dot(P[s].n, P[o].n))); S.step2 = w; S.inner = dot(surfEval(S, P[s].c).n, P[s].n) < 0;
    const w0 = sub(P[s].c, ring.o), rho = len(add(w0, ring.a, -dot(w0, ring.a)));
    S.sag = Math.min(c[0] + c[2], 2.5 * rho) * (1 - Math.cos(ring.step / 2)) + c[2] * (1 - Math.cos(w / 2)); if (S.R > S.r * 1.0001) out.push(S);
  }
  return out;
}
function sphereFit(P, V, L, rough) {
  const vs = [...new Set(L.flatMap(i => P[i].vs))], m = mul(vs.reduce((s, v) => add(s, V[v]), [0, 0, 0]), 1 / vs.length), x = lsq(vs.map(v => [...sub(V[v], m), 1]), vs.map(v => { const w = sub(V[v], m); return dot(w, w); })); if (!x) return null;
  const c = [x[0] / 2, x[1] / 2, x[2] / 2], r2 = x[3] + dot(c, c); if (!(r2 > 1e-6) || r2 > 1e10) return null; const o = add(m, c), r = Math.sqrt(r2);
  if (vs.some(v => Math.abs(dist(V[v], o) - r) > (rough ? 8e-3 : 2e-3))) return null;
  let w = 0; for (const i of L) w = Math.max(w, Math.acos(Math.min(1, dot(P[i].n, P[L[0]].n)))); const S = { k: 'sph', o, r, step: w }; S.inner = dot(surfEval(S, P[L[0]].c).n, P[L[0]].n) < 0; S.sag = 2 * r * (1 - Math.cos(w / 2)); return S;
}
function fits(S, f, V, slack = 0) {
  const e = surfEval(S, f.c), c = (S.inner ? -1 : 1) * dot(e.n, f.n), w = S.k === 'tor' ? Math.hypot(S.step, S.step2) : S.k === 'sph' ? S.step * 1.45 : S.step;
  if (f.w > (S.rough ? WIDE : THIN) && c < Math.cos(w / 2 * 1.1 + (S.rough ? 0.04 : 0.01))) return false; const lim = S.sag * 1.1 + (S.rough ? 6e-3 : 2e-3); if (Math.abs(e.f) > lim) return false; for (const v of f.vs) { const q = surfEval(S, V[v]); if (Math.abs(q.f) > lim + slack) return false; if (S.k === 'cone' && dot(sub(V[v], S.o), S.a) < -1e-3) return false; }
  return !(S.k === 'sph' && f.vs.some(v => dist(V[v], f.c) > S.r * S.step * 1.6)); // 원통 한 줄은 구에도 들어맞으므로 길쭉한 조각은 뺌
}
function chordOf(S, p) { const w = sub(p, S.o), rho = S.a ? len(add(w, S.a, -dot(w, S.a))) : S.r, c = 2 * rho * Math.sin(S.step / 2); return S.k === 'tor' ? Math.min(c, 2 * S.r * Math.sin(S.step2 / 2)) : c; } // 온전한 조각의 폭
function grow(S, s, P, V, sid) {
  if (!S || P[s].w < 0.2 * chordOf(S, P[s].c)) return null; let set = null, last = null;
  for (let pass = 0, n0 = 0; pass < (S.rough ? 25 : 8); pass++) {
    if (!fits(S, P[s], V)) return pass ? last : null; set = new Set([s]); const q = [s];
    for (let k = 0; k < q.length; k++) for (const j of P[q[k]].nb.keys()) { if (set.has(j) || sid[j] >= 0 || !fits(S, P[j], V)) continue;  set.add(j); q.push(j); }
    if (set.size < (S.k === 'cyl' || S.k === 'cone' ? 3 : 6)) return last;
    if (pass && set.size <= n0) break; n0 = set.size; const c = rate(S, set, P, V); if (c && (!last || c.area > last.area)) last = c; const r = S.rough ? refitV(S, [...set], P, V) : refit(S, [...set], P, V); if (!r) break; S = r;
  }
  const c = rate(S, set, P, V); return c && (!last || c.area >= last.area * 0.999) ? c : last;
}
function tubeRows(S, set, P, V) { // 관 둘레로 두 줄뿐이면 점 셋을 지나는 원은 늘 있으므로(통 + 완만한 원뿔), 줄 길이가 고르고 휜 양이 작을 때만 토러스로 봄
  const R = []; for (const i of set) { if (P[i].w < (S.rough ? WIDE : THIN)) continue; const a = Math.asin(Math.max(-1, Math.min(1, dot(P[i].n, S.a)))); let r = R.find(x => Math.abs(x.a - a) < S.step2 * 0.3); if (!r) { R.push(r = { a, l: 0 }); if (R.length > 2) return true; }
    let lo = Infinity, hi = -Infinity; for (const v of P[i].vs) { const w = sub(V[v], S.o), h = dot(w, S.a), q = h * Math.cos(a) - len(add(w, S.a, -h)) * Math.sin(a) * (dot(P[i].n, sub(add(w, S.a, -h), [0, 0, 0])) < 0 ? -1 : 1); lo = Math.min(lo, q); hi = Math.max(hi, q); } r.l = Math.max(r.l, hi - lo); }
  return R.length === 2 && Math.abs(R[0].l / R[1].l - 1) < 0.05 && S.r * (1 - Math.cos(S.step2 / 2)) < 0.2;
}
function rate(S, set, P, V) {
  let area = 0; for (const i of set) area += P[i].area;
  // 잘리지 않은 조각(꼭짓점이 모두 곡면 위)이 절반은 되어야 함 — 우연히 꺾인 면 몇 개를 곡면으로 잘못 보지 않게
  let n = 0, m = 0; const lim = S.rough ? 4.5e-3 : 2e-3 + 0.02 * S.sag; for (const i of set) if (P[i].w > (S.rough ? WIDE : THIN)) { n++; let q = 0; for (const v of P[i].vs) if (Math.abs(surfEval(S, V[v]).f) < lim) q++; if (q === P[i].vs.length || (S.rough && q > 2)) m++; }
  if (n < 4 || m < 3 || m < n * (S.rough ? 0.55 : 0.4) || S.step > 16.5 * RAD) return null;
  if (S.k === 'tor' && !tubeRows(S, set, P, V)) return null;
  if (S.k === 'cone' && set.size * S.step < 6) { let all = true, mx = 0; for (const i of set) { let at = false; for (const v of P[i].vs) { if (dist(V[v], S.o) < 5e-3) at = true; else mx = Math.max(mx, Math.abs(surfEval(S, V[v]).f)); } if (!at) all = false; } if (all && mx > 0.25 * S.sag) return null; } // 한 점에서 퍼지는 부채꼴(네모 → 원)은 기운 원뿔이라 곧은 원뿔에 맞지 않음
  return { S, set, area };
}
// 넓힌 조각 모두로 다시 맞춤
function refit(S, L, P, V) {
  if (S.k === 'cyl' || S.k === 'cone') {
    const G = L.filter(i => P[i].area > 1e-5 && P[i].area > S.sag * 0.01).slice(0, 4000); if (G.length < 3) return null;
    let ax; if (S.k === 'cyl') { const g = G.slice().sort((x, y) => P[y].w - P[x].w).slice(0, 200); let b = 0; for (const i of g) { const c = cross(P[g[0]].n, P[i].n), l = len(c); if (l > b) { b = l; ax = mul(c, 1 / l); } } } else { const u = lsq(G.map(i => mul(P[i].n, P[i].w)), G.map(i => P[i].w)); if (u) ax = unit(u); }
    if (!ax) return null; if (dot(ax, S.a) < 0) ax = mul(ax, -1); if (dot(ax, S.a) < 0.9999) return null;
    const on = new Set(G), W = []; for (const i of G) if (P[i].w > THIN) for (const [j, l] of P[i].nb) if (j > i && on.has(j) && P[j].w > THIN && l > 1e-2) W.push(Math.acos(Math.min(1, dot(P[i].n, P[j].n)))); W.sort((x, y) => x - y); const wm = W.length > 4 ? W[W.length >> 1] : S.w;
    const r = ringSurf(ax, G, P, V, Math.abs(wm - S.w) < 0.2 * S.w ? wm : S.w, S.k); return r && r.inner === S.inner ? r : null;
  }
  // 구·토러스: 표면에 정확히 놓인 꼭짓점(잘리지 않은 것)으로 가우스-뉴턴
  const vs = [...new Set(L.flatMap(i => P[i].vs))].filter(v => Math.abs(surfEval(S, V[v]).f) < 1e-3 + S.sag * 0.02).slice(0, 5000); if (vs.length < 12) return null;
  let T = { ...S, o: [...S.o] };
  for (let it = 0; it < 8; it++) {
    const rows = [], rhs = [], u = T.a && perp(T.a), v = T.a && cross(T.a, u);
    for (const i of vs) { const e = surfEval(T, V[i]); rhs.push(-e.f); if (T.k === 'sph') rows.push([-e.n[0], -e.n[1], -e.n[2], -1]); else { const w = sub(V[i], T.o), h = dot(w, T.a), er = unit(add(w, T.a, -h)), t = cross(w, e.n); rows.push([-e.n[0], -e.n[1], -e.n[2], -dot(e.n, er), -1, -dot(t, u), -dot(t, v)].map((x, k) => k > 4 ? -x : x)); } }
    const x = lsq(rows, rhs); if (!x) return null; T.o = add(T.o, x);
    if (T.k === 'sph') T.r += x[3]; else { T.R += x[3]; T.r += x[4]; T.a = unit(add(T.a, cross(add(mul(u, x[5]), v, x[6]), T.a), -1)); }
    if (Math.max(...x.map(Math.abs)) < 1e-9) break;
  }
  return Math.abs(T.r - S.r) < 0.05 * S.r && dist(T.o, S.o) < 0.05 * S.r + 0.01 && vs.every(i => Math.abs(surfEval(T, V[i]).f) < 2.5e-3 + S.sag * 0.02) ? T : null;
}
// 부스러기가 섞인 메시: 곡면에 가까운 꼭짓점만으로 다시 맞춤 (수치 미분 가우스-뉴턴, fix면 축 방향은 그대로)
function refitV(S, L, P, V) {
  const far = S.sag * 0.5 + 3e-3, vs = [...new Set(L.filter(i => P[i].w > THIN).flatMap(i => P[i].vs))]; if (vs.length < 8) return null;
  const st = vs.length > 260 ? vs.length / 260 : 1, U = []; for (let i = 0; i < vs.length; i += st) U.push(vs[Math.floor(i)]);
  const put = (T, x) => { const Q = { ...T, o: add(T.o, x) }; let k = 3; if (T.k === 'cone') Q.t = T.t + x[k++]; else Q.r = T.r + x[k++]; if (T.k === 'tor') Q.R = T.R + x[k++]; if (T.a && !T.fix) { const u = perp(T.a), v = cross(T.a, u); Q.a = unit(add(add(T.a, u, x[k]), v, x[k + 1])); } return Q; };
  const n = 4 + (S.k === 'tor' ? 1 : 0) + (S.a && !S.fix ? 2 : 0); let T = S;
  for (let it = 0; it < 8; it++) {
    const cut = it < 2 ? far : Math.max(2.5e-3, far * 0.4), rows = [], rhs = [];
    for (const v of U) { const f = surfEval(T, V[v]).f; if (Math.abs(f) > cut) continue; const r = []; for (let k = 0; k < n; k++) { const x = new Array(n).fill(0); x[k] = 1e-5; r.push((surfEval(put(T, x), V[v]).f - f) / 1e-5); } rows.push(r); rhs.push(-f); }
    if (rows.length < n + 3) return null; for (let k = 0; k < n; k++) { const x = new Array(n).fill(0); x[k] = 1e-3; rows.push(x); rhs.push(0); }
    const x = lsq(rows, rhs); if (!x || x.some(q => !isFinite(q))) return null; T = put(T, x); if (Math.max(...x.map(Math.abs)) < 1e-8) break;
  }
  if (!(T.r > 1e-3 || T.k === 'cone') || (T.k === 'cone' && !(T.t > 0.01 && T.t < 1.56)) || (T.k === 'tor' && !(T.R > T.r))) return null;
  return T;
}
// 알아본 곡면과 넓은 평면에 붙은 가는 부스러기는 가장 잘 맞는 이웃 면에 넣음
function joinSlivers(P, V, sid, S, al) {
  const surf = i => sid[i] >= 0 ? S[sid[i]] : { k: 'plane', n: P[i].n, d: P[i].d }, root = i => { while (al[i] !== i) i = al[i]; return i; }, solid = i => sid[i] >= 0 || P[i].w >= WIDE;
  for (let pass = 0; pass < 6; pass++) {
    let n = 0; for (let i = 0; i < P.length; i++) {
      if (sid[i] >= 0 || al[i] !== i || P[i].w >= WIDE) continue; let b = -1, bd = 0.03;
      for (const j of P[i].nb.keys()) { const r = root(j); if (r === i || !solid(r)) continue; const s = surf(r); let d = 0; for (const v of P[i].vs) d = Math.max(d, Math.abs(surfEval(s, V[v]).f)); if (d < bd) { bd = d; b = r; } }
      if (b < 0) continue; n++; if (sid[b] >= 0) sid[i] = sid[b]; else al[i] = b;
    }
    if (!n) break;
  }
}
// 거의 딱 떨어지는 값은 그 값으로 (Ø6 구멍이 5.99999가 되지 않게)
function tidySurf(S, set, P) {
  const near = S.rough ? 2.5e-3 : 1e-3, tilt = S.rough ? 6e-4 : 2e-5;
  const rd = x => { const y = Math.round(x * 1e4) / 1e4, z = Math.round(x * 100) / 100; return Math.abs(x - z) < near ? z : Math.abs(x - y) < 2e-5 ? y : x; }; // 불리언을 거친 메시는 0.001 mm쯤 흔들림
  if (S.a) { const m = S.a.map(Math.abs), k = m.indexOf(Math.max(...m)); if (Math.hypot(...m.filter((_, i) => i !== k)) < tilt) { if (S.k === 'cyl') { let c = [0, 0, 0], w = 0; for (const i of set) { c = add(c, P[i].c, P[i].area); w += P[i].area; } S.o = add(S.o, S.a, dot(sub(mul(c, 1 / w), S.o), S.a)); } S.a = S.a.map((x, i) => i === k ? Math.sign(x) : 0); } }
  if (S.k !== 'cyl' || S.a.filter(x => x === 0).length === 2) S.o = S.o.map(x => rd(x));
  for (const k of ['r', 'R']) if (S[k]) S[k] = rd(S[k]); if (S.t) { const d = S.t / RAD, y = Math.round(d * 1e3) / 1e3; if (Math.abs(d - y) < 2e-4) S.t = y * RAD; }
}
// ④ 반 바퀴를 넘는 곡면은 이음매 없이 쓰려고 조각 경계에서 나눔
function splitSurf(S, k, P, V, sid, part) {
  const L = []; for (let i = 0; i < P.length; i++) if (sid[i] === k) L.push(i);
  if (S.k === 'sph') { // 구: 여덟 조각까지
    const m = unit(L.reduce((s, i) => add(s, unit(sub(P[i].c, S.o)), P[i].area), [0, 0, 0])); if (len(m) > 0.5 && L.every(i => dot(unit(sub(P[i].c, S.o)), m) > 0.3)) return;
    const val = new Map(); for (const i of L) for (const v of P[i].vs) val.set(v, (val.get(v) || 0) + 1); let top = -1, tv = 11; for (const [v, n] of val) if (n > tv) { tv = n; top = v; } // 극점 = 조각이 많이 모인 꼭짓점
    S.a = top >= 0 ? unit(sub(V[top], S.o)) : [0, 0, 1];
  }
  const u = perp(S.a), v = cross(S.a, u), ang = p => { const w = sub(p, S.o); return Math.atan2(dot(w, v), dot(w, u)); };
  const cut = (angle, n, max) => { // 가운데 각도들의 빈틈을 찾아 n조각으로
    const a = L.map(i => ((angle(P[i].c) % TAU) + TAU) % TAU), s = [...a].sort((x, y) => x - y); let g = s[0] + TAU - s[s.length - 1], st = s[0]; for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > g) { g = s[i] - s[i - 1]; st = s[i]; }
    const span = TAU - g; if (span < max) return L.map(() => 0);
    if (g < 0.5) { let b = Infinity, q = 0; for (const i of L.slice(0, 50)) for (const w of P[i].vs) { const e = Math.abs(surfEval(S, V[w]).f), x = sub(V[w], S.o); if (e < b - 1e-6 && len(cross(x, S.a)) > 1e-3) { b = e; q = angle(V[w]); } } st = q; return a.map(x => Math.min(n - 1, Math.floor((((x - st) % TAU) + TAU) % TAU / (TAU / n)))); }
    return a.map(x => Math.min(n - 1, Math.floor((((x - st + 1e-9) % TAU) + TAU) % TAU / (span / n + 1e-6))));
  };
  const c1 = cut(ang, S.k === 'sph' ? 4 : 2, 3.3), c2 = S.k === 'tor' ? cut(p => { const w = sub(p, S.o), h = dot(w, S.a); return Math.atan2(h, len(add(w, S.a, -h)) - S.R); }, 2, 3.3) : S.k === 'sph' ? L.map(i => dot(sub(P[i].c, S.o), S.a) > 0 ? 1 : 0) : L.map(() => 0);
  L.forEach((i, j) => part[i] = c1[j] + 4 * c2[j]);
}

// ---------------------------------------------------------------- 모서리 곡선
// 반환 {k:'line'} | {k:'circ', c, n(시작 → 끝이 반시계), r} | {k:'spl', p:[점…], t:[접선…]} | null(더 잘게 나눠야 함)
function curveOf(L, A, B, last) {
  const p0 = L[0], p1 = L[L.length - 1], closed = L.length > 2 && dist(p0, p1) < 1e-9;
  const flat = !B || (A.k === 'plane' && B.k === 'plane') || (B.k === 'plane' && A.k === 'plane');
  const dev = () => { const d = unit(sub(p1, p0)), m = dist(p0, p1); let w = 0; for (const q of L) { const e = sub(q, p0), t = Math.min(m, Math.max(0, dot(e, d))); w = Math.max(w, len(add(e, d, -t))); } return w; };
  if (flat) return L.length < 3 || last ? { k: 'line' } : closed || dev() > 2e-3 ? null : { k: 'line' };
  // 두 곡면(같은 곡면을 나눈 자리면 곡면 + 자르는 평면) 위로 고르게 다시 찍은 점
  let C = [A, B];
  if (A === B) {
    // 나눈 자리는 같은 곡면 위라 조금 옮겨도 모양이 그대로 → 부스러기 때문에 들쭉날쭉해도 양 끝을 잇는 한 곡선으로
    const h = q => dot(sub(q, A.o), A.a), wide = 0.06; if (closed) return null;
    if (A.a && Math.abs(h(p1) - h(p0)) < 1e-4 && L.every(q => Math.abs(h(q) - h(p0)) < wide)) C = [A, { k: 'plane', n: A.a, d: dot(A.a, p0) }];
    else { const m = L.length > 2 ? L[L.length >> 1] : add(p0, sub(p1, p0), 0.5), n = unit(cross(sub(p1, p0), surfEval(A, m).n)); if (L.length > 2 && !last && (len(n) < 0.5 || L.some(q => Math.abs(dot(n, sub(q, p0))) > wide))) return null; C = [A, { k: 'plane', n, d: dot(n, p0) }]; }
    if (L.length > 2) { const d = unit(sub(p1, p0)); let t = -1; L = L.filter((q, i) => { const x = dot(sub(q, p0), d); if (i && i < L.length - 1 && (x <= t + 1e-3 || x >= dist(p0, p1) - 1e-3)) return false; t = x; return true; }); } // 되돌아가는 점 빼기
  }
  if (A !== B && L.length > 3) { // 부스러기 때문에 곡선 위에서 되돌아가는 점 빼기: 교선의 접선 방향으로 나아간 길이가 늘어나는 점만
    const T = []; let ok = true; for (const q of L) { let t = cross(surfEval(A, q).n, surfEval(B, q).n); if (len(t) < 0.05) { ok = false; break; } t = unit(t); if (T.length && dot(t, T[T.length - 1]) < 0) t = mul(t, -1); T.push(t); }
    if (ok) { const g = [0]; for (let i = 1; i < L.length; i++) g.push(g[i - 1] + dot(sub(L[i], L[i - 1]), unit(add(T[i], T[i - 1])))); const sg = Math.sign(g[g.length - 1]) || 1, end = Math.abs(g[g.length - 1]); let m = 0; L = L.filter((_, i) => { if (!i || i === g.length - 1) return true; const x = g[i] * sg; if (x < m + 1e-3 || x > end - 1e-3) return false; m = x; return true; }); }
  }
  const cum = [0]; let turn = 0, pd = null; for (let i = 1; i < L.length; i++) { const l = dist(L[i], L[i - 1]); cum.push(cum[i - 1] + l); if (l > 0.03) { const d = mul(sub(L[i], L[i - 1]), 1 / l); if (pd) { const w = Math.acos(Math.min(1, Math.max(-1, dot(d, pd)))); if (w > 0.6 && !last && L.length > 2) return null; turn += w; } pd = d; } }
  const T = cum[cum.length - 1]; if (T < 1e-7) return { k: 'line' };
  const n = Math.min(400, Math.max(4, Math.ceil((turn + 0.27) / 0.12))), X = []; let j = 1;
  for (let i = 0; i <= n; i++) { if (i === 0) { X.push(p0); continue; } if (i === n) { X.push(p1); continue; } const s = T * i / n; while (j < L.length - 1 && cum[j] < s) j++; const f = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1), q = add(L[j - 1], sub(L[j], L[j - 1]), f), z = snapTo(C, q); X.push(dist(z, q) < 0.05 * T + 8 * Math.max(A.sag || 0, B.sag || 0) + 0.01 ? z : q); }
  const tol = Math.max(3e-5, 2 * Math.max(resid(C, p0), resid(C, p1), resid(C, X[n >> 1])));
  if (!closed) { const d = unit(sub(p1, p0)); if (X.every(q => { const e = sub(q, p0); return len(add(e, d, -dot(e, d))) < tol; })) return { k: 'line' }; }
  // 원: 축에 수직인 평면 위면 축을 중심으로, 아니면 세 점으로
  const m = X[n >> 1], cand = [];
  for (const Z of C) if (Z.a && Z.k !== 'sph') { const h = dot(sub(p0, Z.o), Z.a); if (Math.abs(dot(sub(m, Z.o), Z.a) - h) < tol) { const c = add(Z.o, Z.a, h); cand.push([c, Z.a, dist(c, p0)]); } }
  { const q = X[closed ? Math.round(n / 3) : n >> 1], e = closed ? X[Math.round(n * 2 / 3)] : p1, u = sub(q, p0), w = sub(e, p0), z = cross(u, w), zz = dot(z, z); if (zz > 1e-18) { const c = add(p0, add(mul(cross(z, u), dot(w, w)), mul(cross(w, z), dot(u, u))), 1 / (2 * zz)); cand.push([c, unit(z), dist(c, p0)]); } }
  for (const [c, nn, r] of cand) if (r < 1e5 && r > 1e-6 && X.every(q => { const e = sub(q, c), h = dot(e, nn); return Math.abs(h) < tol && Math.abs(len(add(e, nn, -h)) - r) < tol; })) { const s = dot(cross(sub(X[0], c), sub(X[1], c)), nn); return { k: 'circ', c, n: s < 0 ? mul(nn, -1) : nn, r }; }
  // 그 밖(원통끼리 만나는 곡선, 비스듬히 자른 타원 등): 정확한 접선을 쓴 3차 스플라인
  const t = X.map((q, i) => { const a = X[Math.max(0, i - 1)], b = X[Math.min(n, i + 1)], g = unit(closed && (i === 0 || i === n) ? sub(X[1], X[n - 1]) : sub(b, a)), z = cross(surfEval(C[0], q).n, surfEval(C[1], q).n), l = len(z); if (l < 0.02) return g; const e = mul(z, 1 / l); return dot(e, g) < 0 ? mul(e, -1) : e; });
  for (let i = 1; i <= n; i++) if (dot(t[i], t[i - 1]) < 0.7 && !last && L.length > 2) return null;
  return { k: 'spl', p: X, t };
}

// ---------------------------------------------------------------- STEP 글
const num = x => { let s = String(+(+x).toFixed(9)); if (s === '-0') s = '0'; if (/e/i.test(s)) { const [m, e] = s.split(/e/i); return (m.includes('.') ? m : m + '.') + 'E' + e; } return s.includes('.') ? s : s + '.'; };
// 글자: 아스키가 아니면 \X2\…\X0\ (UTF-16 16진수)
export function stepStr(s) { return "'" + String(s).replace(/[\x00-\x1f]/g, ' ').replace(/[^\x20-\x7e]+|['\\]/g, c => c === "'" ? "''" : c === '\\' ? '\\\\' : '\\X2\\' + [...Array(c.length).keys()].map(i => c.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join('') + '\\X0\\') + "'"; }
// items = [{name, color '#rrggbb', brep}], 반환 = STEP 파일 글
export function writeStep(items, o = {}) {
  const out = []; let id = 0; const E = s => { out.push(`#${++id}=${s};`); return '#' + id; };
  const pc = new Map(), pt = p => { const k = `CARTESIAN_POINT('',(${p.map(num).join(',')}))`; let r = pc.get(k); if (!r) pc.set(k, r = E(k)); return r; }, dc = new Map(), dir = d => { const k = `DIRECTION('',(${unit(d).map(num).join(',')}))`; let r = dc.get(k); if (!r) dc.set(k, r = E(k)); return r; };
  const ax = (p, z, x) => { const X = unit(add(x, z, -dot(x, z))); return E(`AXIS2_PLACEMENT_3D('',${pt(p)},${dir(z)},${dir(X)})`); };
  const app = E(`APPLICATION_CONTEXT('automotive design')`); E(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pctx = E(`PRODUCT_CONTEXT('',${app},'mechanical')`), dctx = E(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const product = name => { const n = stepStr(name), p = E(`PRODUCT(${n},${n},'',(${pctx}))`); E(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`); const d = E(`PRODUCT_DEFINITION('design','',${E(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${dctx})`); return { d, s: E(`PRODUCT_DEFINITION_SHAPE('','',${d})`) }; };
  const mm = E(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`), ra = E(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`), sr = E(`(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())`);
  const tol = Math.min(0.01, Math.max(1e-4, ...items.map(q => q.brep.off * 1.5))), un = E(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(${num(tol)}),${mm},'distance_accuracy_value','')`);
  const ctx = E(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${un})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${ra},${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);
  const org = () => ax([0, 0, 0], [0, 0, 1], [1, 0, 0]), styled = [], parts = [];
  for (const it of items) {
    let sheet = false; const b = it.brep, vp = new Map(), vert = v => { let r = vp.get(v); if (!r) vp.set(v, r = E(`VERTEX_POINT('',${pt(b.V[v])})`)); return r; };
    const line = (p, q) => { const l = dist(p, q); return E(`LINE('',${pt(p)},${E(`VECTOR('',${dir(l > 1e-12 ? sub(q, p) : [1, 0, 0])},1.)`)})`); };
    const ec = b.edges.map(e => {
      const p = b.V[e.v0], q = b.V[e.v1], c = e.c || { k: 'line' }; let g;
      if (c.k === 'line') g = line(p, q); else if (c.k === 'circ') g = E(`CIRCLE('',${ax(c.c, c.n, sub(p, c.c))},${num(c.r)})`);
      else { // C1 3차: 매듭마다 겹침 2
        const n = c.p.length - 1, C = [c.p[0]], K = [0]; for (let i = 0; i < n; i++) { const l = dist(c.p[i], c.p[i + 1]) || 1e-9; K.push(K[i] + l); C.push(add(c.p[i], c.t[i], l / 3), add(c.p[i + 1], c.t[i + 1], -l / 3)); } C.push(c.p[n]);
        g = E(`B_SPLINE_CURVE_WITH_KNOTS('',3,(${C.map(pt).join(',')}),.UNSPECIFIED.,${dist(p, q) < 1e-9 ? '.T.' : '.F.'},.F.,(${K.map((_, i) => i && i < n ? 2 : 4).join(',')}),(${K.map(num).join(',')}),.UNSPECIFIED.)`);
      }
      return E(`EDGE_CURVE('',${vert(e.v0)},${vert(e.v1)},${g},.T.)`);
    });
    const face = f => {
      const S = f.s, bp = f.loops.map(L => L.flatMap(([e, w]) => { const q = b.edges[e], c = q.c; return [b.V[w ? q.v0 : q.v1], ...(c && c.k === 'spl' ? c.p : c && c.k === 'circ' ? arcPts(c, b.V[q.v0], b.V[q.v1]) : [])]; }));
      let g; // 이음매(각도 0)가 면에서 먼 쪽에 오게
      const mid = S.k !== 'plane' && unit(add([0, 0, 0], (q => mul(q.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / q.length))(bp.flat().map(p => sub(p, S.o)))));
      const ref = a => { const m = add(mid, a, -dot(mid, a)); return len(m) > 1e-3 ? mul(m, -1) : perp(a); };
      if (S.k === 'plane') g = E(`PLANE('',${ax(mul(S.n, S.d), S.n, perp(S.n))})`);
      else if (S.k === 'cyl') g = E(`CYLINDRICAL_SURFACE('',${ax(S.o, S.a, ref(S.a))},${num(S.r)})`);
      else if (S.k === 'cone') { const hs = bp.flat().map(p => dot(sub(p, S.o), S.a)), h = Math.max(...hs); g = E(`CONICAL_SURFACE('',${ax(add(S.o, S.a, h), S.a, ref(S.a))},${num(h * Math.tan(S.t))},${num(S.t)})`); }
      else if (S.k === 'sph') g = E(`SPHERICAL_SURFACE('',${ax(S.o, len(mid) > 0.5 ? perp(mid) : [0, 0, 1], len(mid) > 0.5 ? mul(mid, -1) : [1, 0, 0])},${num(S.r)})`);
      else g = E(`TOROIDAL_SURFACE('',${ax(S.o, S.a, ref(S.a))},${num(S.R)},${num(S.r)})`);
      const size = bp.map(L => { let w = 0; for (const p of L) w = Math.max(w, dist(p, L[0])); return w; }), big = size.indexOf(Math.max(...size));
      const bd = f.loops.map((L, i) => E(`${i === big ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'}('',${E(`EDGE_LOOP('',(${L.map(([e, w]) => E(`ORIENTED_EDGE('',*,*,${ec[e]},${w ? '.T.' : '.F.'})`)).join(',')}))`)},.T.)`));
      return E(`ADVANCED_FACE('',(${bd.join(',')}),${g},${f.rev ? '.F.' : '.T.'})`);
    };
    const shell = (s, k) => E(`${k}('',(${s.f.map(i => face(b.faces[i])).join(',')}))`), rgb = /^#?([0-9a-f]{6})$/i.exec(it.color || ''), body = [], n = b.solids.length + (b.sheets.length ? 1 : 0), name = i => stepStr(n > 1 ? `${it.name} ${i + 1}` : it.name);
    b.solids.forEach((s, i) => { const cs = shell(s.out, 'CLOSED_SHELL'); body.push(s.voids.length ? E(`BREP_WITH_VOIDS(${name(i)},${cs},(${s.voids.map(v => E(`ORIENTED_CLOSED_SHELL('',*,${shell(v, 'CLOSED_SHELL')},.T.)`)).join(',')}))`) : E(`MANIFOLD_SOLID_BREP(${name(i)},${cs})`)); });
    if (b.sheets.length) { sheet = true; body.push(E(`SHELL_BASED_SURFACE_MODEL(${name(n - 1)},(${b.sheets.map(s => shell(s, 'OPEN_SHELL')).join(',')}))`)); }
    const pr = product(it.name || 'Body'), o0 = org(), rp = E(`${sheet ? 'SHAPE_REPRESENTATION' : 'ADVANCED_BREP_SHAPE_REPRESENTATION'}('',(${[o0, ...body].join(',')}),${ctx})`); E(`SHAPE_DEFINITION_REPRESENTATION(${pr.s},${rp})`); parts.push({ pr, o0, rp, name: it.name });
    if (rgb) { const v = parseInt(rgb[1], 16), c = E(`COLOUR_RGB('',${[v >> 16, v >> 8 & 255, v & 255].map(x => num(+(x / 255).toFixed(6))).join(',')})`), st = E(`PRESENTATION_STYLE_ASSIGNMENT((${E(`SURFACE_STYLE_USAGE(.BOTH.,${E(`SURFACE_SIDE_STYLE('',(${E(`SURFACE_STYLE_FILL_AREA(${E(`FILL_AREA_STYLE('',(${E(`FILL_AREA_STYLE_COLOUR('',${c})`)}))`)})`)}))`)})`)}))`); for (const q of body) styled.push(E(`STYLED_ITEM('color',(${st}),${q})`)); }
  }
  if (parts.length > 1) { // 바디가 여럿이면 조립품 하나 아래 부품들로 (이름과 색이 부품마다 남음)
    const top = product(o.name || 'Draftline'), os = parts.map(org), rep = E(`SHAPE_REPRESENTATION('',(${[org(), ...os].join(',')}),${ctx})`); E(`SHAPE_DEFINITION_REPRESENTATION(${top.s},${rep})`);
    parts.forEach((q, i) => { const n = E(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}',${stepStr(q.name || '')},'',${top.d},${q.pr.d},$)`), s = E(`PRODUCT_DEFINITION_SHAPE('','',${n})`), t = E(`ITEM_DEFINED_TRANSFORMATION('','',${q.o0},${os[i]})`), r = E(`(REPRESENTATION_RELATIONSHIP('','',${q.rp},${rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${t}) SHAPE_REPRESENTATION_RELATIONSHIP())`); E(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${r},${s})`); });
  }
  if (styled.length) E(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${ctx})`);
  const ts = (o.date || new Date()).toISOString().slice(0, 19);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Draftline model'),'2;1');\nFILE_NAME(${stepStr(o.file || 'draftline.stp')},'${ts}',(''),(''),'Draftline','Draftline','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${out.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
function arcPts(c, p, q) { const u = unit(sub(p, c.c)), v = cross(c.n, u), w = sub(q, c.c); let a = Math.atan2(dot(w, v), dot(w, u)); if (a < 1e-9) a += TAU; return [1, 2, 3].map(i => add(c.c, add(mul(u, Math.cos(a * i / 4)), v, Math.sin(a * i / 4)), c.r)); }

// ---------------------------------------------------------------- 불리언이 남긴 부스러기 정리
// 아주 짧은 변은 접고, 폭이 거의 없는 삼각형은 없애며 맞은편을 쪼개고(T자 이음), 열린 변 위에 놓인 열린 꼭짓점에서 삼각형을 나눔. 닫힌 곳은 닫힌 채로 남음
export function cleanMesh(pos, tau = 0.012, ms = 2500) {
  let V = [], T = []; { const g = new Map(), c = 1e-5, S = 2097152, key = (x, y, z) => (x * S + y) * S + z, id = i => { // 격자 칸 번호는 해시라 겹칠 수 있어 같은 칸인지 좌표로 다시 봄
      const x = Math.round(pos[i] / c), y = Math.round(pos[i + 1] / c), z = Math.round(pos[i + 2] / c);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const l = g.get(key(x + a, y + b, z + d)); if (l) for (const j of l) { const q = V[j]; if (Math.round(q[0] / c) === x + a && Math.round(q[1] / c) === y + b && Math.round(q[2] / c) === z + d) return j; } }
      const k = key(x, y, z), l = g.get(k); if (l) l.push(V.length); else g.set(k, [V.length]); V.push([pos[i], pos[i + 1], pos[i + 2]]); return V.length - 1; };
    for (let i = 0; i + 8 < pos.length; i += 9) T.push([id(i), id(i + 3), id(i + 6)]); }
  const t0 = Date.now(), table = n => { let k = 1024; while (k < n * 2) k *= 2; return new Int32Array(k).fill(-1); }, mix = (a, b, c) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791); h ^= h >>> 15; return Math.imul(h, 0x2c1b3c6d) >>> 7; };
  const tidy = () => { // 넓이 없는 삼각형과 앞뒤로 겹친 쌍 빼기
    const H = table(T.length), M = H.length - 1, G = []; // G = [작은 순서 꼭짓점 3, 앞면 첫 삼각형, 뒷면 첫 삼각형, 앞면 수 − 뒷면 수]
    for (const t of T) {
      let [a, b, c] = t; if (a === b || b === c || a === c) continue; let up = true, x; if (a > b) { x = a; a = b; b = x; up = !up; } if (b > c) { x = b; b = c; c = x; up = !up; } if (a > b) { x = a; a = b; b = x; up = !up; }
      let h = mix(a, b, c) & M, q; while ((q = H[h]) >= 0 && !(G[q][0] === a && G[q][1] === b && G[q][2] === c)) h = (h + 1) & M;
      if (q < 0) { H[h] = G.length; G.push([a, b, c, up ? t : null, up ? null : t, up ? 1 : -1]); } else { const e = G[q]; if (up) { e[3] = e[3] || t; e[5]++; } else { e[4] = e[4] || t; e[5]--; } }
    }
    T = []; for (const e of G) if (e[5] > 0) T.push(e[3]); else if (e[5] < 0) T.push(e[4]);
  };
  const merge = L => { // [[거리, u, v]…] 짧은 것부터 합침
    const par = new Map(), find = p => { while (par.has(p)) p = par.get(p); return p; }; let n = 0; L.sort((x, y) => x[0] - y[0]);
    for (const [, u, v] of L) { const a = find(u), b = find(v); if (a === b || dist(V[a], V[b]) > tau) continue; par.set(Math.max(a, b), Math.min(a, b)); n++; }
    if (n) { T = T.map(t => t.map(find)); tidy(); } return n;
  };
  // 방향 있는 변 표: 변 번호 e마다 U[e] → W[e], 그 변을 쓰는 삼각형은 F[e]에서 X로 이어진 목록 (삼각형 번호 × 3 + 자리)
  const edges = () => {
    const n = T.length * 3, H = table(n), M = H.length - 1, U = new Int32Array(n), W = new Int32Array(n), F = new Int32Array(n), L = new Int32Array(n), C = new Int32Array(n), X = new Int32Array(n).fill(-1); let k = 0;
    const slot = (u, v) => { let h = mix(u, v, 0) & M, q; while ((q = H[h]) >= 0 && !(U[q] === u && W[q] === v)) h = (h + 1) & M; return h; };
    for (let i = 0; i < T.length; i++) for (let e = 0; e < 3; e++) { const u = T[i][e], v = T[i][(e + 1) % 3], h = slot(u, v), q = H[h], x = i * 3 + e; if (q < 0) { H[h] = k; U[k] = u; W[k] = v; F[k] = L[k] = x; C[k++] = 1; } else { X[L[q]] = x; L[q] = x; C[q]++; } }
    return { n: k, U, W, C, at: (u, v) => H[slot(u, v)], tris: q => { const r = []; if (q >= 0) for (let x = F[q]; x >= 0; x = X[x]) r.push((x / 3) | 0); return r; } };
  };
  const openOf = m => { const B = []; for (let q = 0; q < m.n; q++) { const u = m.U[q], v = m.W[q], r = m.at(v, u), c = r < 0 ? 0 : m.C[r]; if (c < m.C[q]) for (const i of m.tris(q).slice(c)) B.push([u, v, i]); } return B; };
  const fill = () => { // 남은 가는 구멍 (넓은 구멍은 원래 열린 메시이므로 그대로)
    const nxt = new Map(); for (const [u, v] of B) { let l = nxt.get(v); if (!l) nxt.set(v, l = []); l.push(u); } let n = 0;
    for (const s of [...nxt.keys()]) while ((nxt.get(s) || []).length) {
      const L = [s], at = new Map([[s, 0]]); let c = s; // 가다가 만난 꼭짓점에서 작은 고리부터 떼어 냄
      while (true) { const l = nxt.get(c); if (!l || !l.length) break; const w = l.pop(); if (at.has(w)) { const R = L.splice(at.get(w)); for (const v of R) at.delete(v); if (R.length > 2) { let m = [0, 0, 0], P = 0; for (let i = 0; i < R.length; i++) { m = add(m, cross(sub(V[R[i]], V[R[0]]), sub(V[R[(i + 1) % R.length]], V[R[0]]))); P += dist(V[R[i]], V[R[(i + 1) % R.length]]); } if (len(m) / P < 4 * tau) { ear(R); n++; } } L.push(w); at.set(w, L.length - 1); c = w; if (w === s && L.length === 1) break; continue; } at.set(w, L.length); L.push(w); c = w; }
    }
    if (n) tidy(); return n;
  };
  const ear = R => { R = [...R]; while (R.length > 3) { let b = 0, bd = Infinity; for (let i = 0; i < R.length; i++) { const d = dist(V[R[(i + R.length - 1) % R.length]], V[R[(i + 1) % R.length]]); if (d < bd) { bd = d; b = i; } } T.push([R[(b + R.length - 1) % R.length], R[b], R[(b + 1) % R.length]]); R.splice(b, 1); } T.push(R); }; // 가장 짧은 대각선부터
  tidy(); let B = [];
  for (let it = 0; it < 60 && Date.now() - t0 < ms; it++) {
    let ch = 0, m = edges(); const S = []; for (let q = 0; q < m.n; q++) { const u = m.U[q], v = m.W[q], d = dist(V[u], V[v]); if (d < tau) S.push([d, u, v]); } if (S.length) ch += merge(S);
    // 폭 없는 삼각형: 가장 긴 변을 맞은편 꼭짓점에서 쪼갬
    m = edges(); const dead = new Set(), add3 = [];
    if (it < 14) T.forEach((t, i) => { // 같은 자리를 서로 쪼개며 돌지 않게 앞쪽 차례에만
      if (dead.has(i)) return; const l = [0, 1, 2].map(e => dist(V[t[e]], V[t[(e + 1) % 3]])), e = l.indexOf(Math.max(...l)), u = t[e], v = t[(e + 1) % 3], w = t[(e + 2) % 3], h = len(cross(sub(V[v], V[u]), sub(V[w], V[u]))) / l[e]; if (h > tau * 0.7) return;
      const r = m.tris(m.at(v, u)).filter(j => j !== i && !dead.has(j)); if (r.length !== 1 || m.C[m.at(u, v)] !== 1) return; const n = T[r[0]], x = n[(n.indexOf(v) + 2) % 3]; if (x === w) return;
      dead.add(i); dead.add(r[0]); add3.push([v, w, x], [w, u, x]); ch++;
    });
    if (dead.size) { T = [...T.filter((_, i) => !dead.has(i)), ...add3]; tidy(); }
    // 열린 변 위의 열린 꼭짓점
    B = openOf(edges()); if (B.length) {
      const bv = [...new Set(B.flatMap(b => [b[0], b[1]]))].sort((a, b) => V[a][0] - V[b][0]), bx = bv.map(v => V[v][0]), low = x => { let a = 0, b = bx.length; while (a < b) { const c = (a + b) >> 1; if (bx[c] < x) a = c + 1; else b = c; } return a; }, cut = new Map(), near = [];
      if (it < 24 || it % 3 === 0) for (const tt of [1e-4, 2e-3, tau]) {
        for (const [u, v, i] of B) {
          if (cut.has(i)) continue; const d = sub(V[v], V[u]), L2 = dot(d, d), hit = []; for (let j = low(Math.min(V[u][0], V[v][0]) - tt); j < bv.length && bx[j] <= Math.max(V[u][0], V[v][0]) + tt; j++) { const w = bv[j]; if (w === u || w === v) continue; const q = sub(V[w], V[u]), k = dot(q, d) / L2; if (k <= 0 || k >= 1 || len(add(q, d, -k)) > tt || T[i].includes(w)) continue; hit.push([k, w]); }
          if (hit.length) cut.set(i, [u, v, hit.sort((a, b) => a[0] - b[0]).map(h => h[1])]);
        }
        if (cut.size) break;
      }
      if (cut.size) { const N = []; T.forEach((t, i) => { const c = cut.get(i); if (!c) { N.push(t); return; } const x = t[(t.indexOf(c[0]) + 2) % 3], L = [c[0], ...c[2], c[1]]; for (let j = 0; j + 1 < L.length; j++) N.push([L[j], L[j + 1], x]); }); T = N; tidy(); ch += cut.size; }
      else { for (let i = 0; i < bv.length; i++) for (let j = i + 1; j < bv.length && bx[j] - bx[i] <= tau; j++) { const d = dist(V[bv[i]], V[bv[j]]); if (d <= tau) near.push([d, bv[i], bv[j]]); } if (near.length) ch += merge(near); if (!ch || it > 24) ch += fill(); }
    }
    if (!ch) break;
  }
  B = openOf(edges()); const out = new Float64Array(T.length * 9); T.forEach((t, i) => t.forEach((v, j) => out.set(V[v], i * 9 + j * 3))); return { pos: out, open: B.length, tris: T.length };
}
