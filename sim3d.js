// Draftline 구조 해석 (선형 정적 FEA·열팽창 응력 + 고유 진동수 + 선형 좌굴 + 피로 수명 추정 + 정상 상태·과도 열전도 + 위상 최적화) — 복셀(정육면체 8절점) 요소, 자코비 전처리 공액경사법, 웹 워커에서 계산
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 재질 역학 성질: E 탄성계수(MPa=N/mm²), nu 푸아송비, sy 항복(인장)강도 MPa, k 열전도율 W/m·K, a 선팽창 계수 1/K, c 비열 J/kg·K — 대표값
export const MECH = {
  steel: { E: 200000, nu: 0.29, sy: 250, k: 50, a: 12e-6, c: 475, n: '구조용 강 (SS275 급)' },
  al: { E: 69000, nu: 0.33, sy: 275, k: 167, a: 23.6e-6, c: 896, n: '알루미늄 6061-T6' },
  brass: { E: 100000, nu: 0.34, sy: 200, k: 109, a: 19e-6, c: 380, n: '황동' },
  copper: { E: 117000, nu: 0.34, sy: 70, k: 391, a: 17e-6, c: 385, n: '구리 (어닐링)' },
  abs: { E: 2200, nu: 0.35, sy: 40, k: 0.17, a: 90e-6, c: 1400, n: 'ABS' },
  pla: { E: 3500, nu: 0.36, sy: 50, k: 0.13, a: 68e-6, c: 1800, n: 'PLA (3D 프린팅)' },
  wood: { E: 11000, nu: 0.3, sy: 40, k: 0.12, a: 5e-6, c: 1700, n: '나무 (결 방향)' },
  ss: { E: 193000, nu: 0.29, sy: 215, k: 16, a: 17.3e-6, c: 500, n: '스테인리스강 (STS304)' },
  ti: { E: 114000, nu: 0.34, sy: 880, k: 6.7, a: 8.6e-6, c: 526, n: '티타늄 합금 (Ti-6Al-4V)' },
  nylon: { E: 2800, nu: 0.39, sy: 70, k: 0.25, a: 80e-6, c: 1700, n: '나일론 (PA6)' },
  petg: { E: 2100, nu: 0.38, sy: 50, k: 0.2, a: 68e-6, c: 1200, n: 'PETG (3D 프린팅)' },
  glass: { E: 70000, nu: 0.22, sy: 50, k: 1.0, a: 9e-6, c: 840, n: '유리 (인장 파괴)' },
  rubber: { E: 5, nu: 0.45, sy: 15, k: 0.16, a: 160e-6, c: 1900, n: '고무' },
};

// 피로 성질 (매끈한 시험편, 완전 양진 R = −1, 대표값 MPa): su 인장강도, s3 = 10³회에 견디는 진폭, se = nk회에 견디는 진폭, lim = 그 아래면 무한 수명(피로 한도)인 재질
// 유리(정적 피로)·고무(큰 변형)는 S-N 직선으로 어림할 수 없어 없음
export const FAT = {
  steel: { su: 410, s3: 369, se: 205, nk: 1e6, lim: true },
  ss: { su: 520, s3: 468, se: 240, nk: 1e6, lim: true },
  ti: { su: 950, s3: 800, se: 510, nk: 1e7, lim: true },
  al: { su: 310, s3: 240, se: 97, nk: 5e8 },
  brass: { su: 340, s3: 270, se: 100, nk: 1e8 },
  copper: { su: 220, s3: 175, se: 70, nk: 1e8 },
  wood: { su: 60, s3: 40, se: 16, nk: 1e7 },
  abs: { su: 40, s3: 28, se: 10, nk: 1e7 },
  pla: { su: 50, s3: 30, se: 8, nk: 1e7 },
  petg: { su: 50, s3: 30, se: 10, nk: 1e7 },
  nylon: { su: 75, s3: 48, se: 20, nk: 1e7 },
};
export const FAT_MAX = 1e10; // 피로 한도가 없는 재질은 이보다 긴 수명을 숫자로 말하지 않음
// 재질 + 표면 계수 ks → S-N 직선(바스퀸 σa = σf'·(2N)^b). 표면은 긴 수명 쪽(nk)만 낮추고 10³회 쪽은 그대로
export function fatCurve(key, ks = 1) {
  const m = FAT[key]; if (!m) return null;
  const se = m.se * ks, b = Math.log10(se / m.s3) / (Math.log10(m.nk) - 3), sf = m.s3 / Math.pow(2e3, b);
  return { su: m.su, se, nk: m.nk, lim: !!m.lim, b, sf,
    strength: N => m.lim && N >= m.nk ? se : sf * Math.pow(2 * N, b),
    life: s => s <= 0 || (m.lim && s <= se) ? Infinity : 0.5 * Math.pow(s / sf, 1 / b) };
}
// 최대 응력 S가 하중비 R(= 최소 ÷ 최대, −1 ≤ R < 1)로 되풀이될 때: 진폭·평균·등가 완전 양진 진폭·수명·목표 횟수 N에서의 안전율(하중을 몇 배까지)
export function fatEval(C, S, R, mean, N) {
  const sa = S * (1 - R) / 2, sm = S * (1 + R) / 2, x = sm / C.su, Sn = C.strength(N);
  const den = mean === 'goodman' ? 1 - x : mean === 'gerber' ? 1 - x * x : 1;
  const broke = S >= C.su || den <= 0, sar = den > 0 ? sa / den : Infinity;
  const a = sa / Sn; let n;
  if (!(S > 0)) n = Infinity;
  else if (mean === 'goodman') n = 1 / (a + x);
  else if (mean === 'gerber') n = 2 / (a + Math.sqrt(a * a + 4 * x * x)); // n·a + (n·x)² = 1
  else n = 1 / a;
  n = Math.min(n, C.su / Math.max(1e-12, S)); // 한 번에 부러지는 하중을 넘지 않게
  return { sa, sm, sar, life: broke ? 0 : C.life(sar), n };
}

// ---- 변동 하중 (크기가 다른 하중 여러 개): 마이너 누적 손상 D = Σ n / N, 합이 한계(보통 1)에 닿으면 끝
export const FAT_ROWS = 40; // 하중 표의 줄 수 상한
// S = 지금 하중(비율 1)의 응력, rows = [{hi, lo, n}] (하중 비율, n = 표 한 바퀴의 횟수), o = {mean, below, crit, pass}
// below = 피로 한도보다 작은 하중을 세는 법: 'haibach'(기울기를 눕힌 직선 2k − 1) | 'line'(직선 그대로) | 'none'(안 셈). 모든 하중이 피로 한도 아래면 어느 쪽이든 무한 수명
// → {life 표를 몇 바퀴, n 하중을 몇 배로 키워도 pass 바퀴를 견디는지, D 한 바퀴의 손상, cyc 한 바퀴의 횟수, rows[{sa, sm, sar, N, d, low}]}
export function fatSpectrum(C, S, rows, o, lifeOnly) {
  const k = -1 / C.b, R = rows.map(r => ({ a: (r.hi - r.lo) / 2, m: Math.abs(r.hi + r.lo) / 2, n: r.n })), pk = R.reduce((a, r) => Math.max(a, r.a + r.m), 0), crit = o.crit || 1;
  const eq = (r, s) => { const x = r.m * s / C.su, den = o.mean === 'goodman' ? 1 - x : o.mean === 'gerber' ? 1 - x * x : 1; return (r.a + r.m) * s >= C.su || den <= 0 ? Infinity : r.a * s / den; };
  const count = (sar, over) => {
    if (sar === Infinity) return 0; if (sar <= 0) return Infinity;
    if (C.lim && sar <= C.se) return !over || o.below === 'none' ? Infinity : o.below === 'line' ? 0.5 * Math.pow(sar / C.sf, 1 / C.b) : C.nk * Math.pow(sar / C.se, 1 - 2 * k);
    return 0.5 * Math.pow(sar / C.sf, 1 / C.b);
  };
  const at = s => { const q = R.map(r => eq(r, s)), over = q.some(v => v > C.se); let D = 0; const N = q.map((v, i) => { const c = count(v, over); D += c === 0 ? Infinity : R[i].n / c; return c; }); return { q, N, D }; };
  const x = at(S), life = x.D === 0 ? Infinity : x.D === Infinity ? 0 : crit / x.D; if (lifeOnly) return life;
  let n = Infinity;
  if (S > 0) {
    let lo = 0, hi = C.su / (S * pk); const ok = f => at(S * f).D * o.pass <= crit;
    if (ok(hi * (1 - 1e-12))) lo = hi; else for (let i = 0; i < 80 && hi - lo > 1e-12 * hi; i++) { const f = (lo + hi) / 2; if (ok(f)) lo = f; else hi = f; }
    n = lo;
  }
  return { life, n, D: x.D, cyc: R.reduce((a, r) => a + r.n, 0), rows: R.map((r, i) => ({ sa: r.a * S, sm: r.m * S, sar: x.q[i], N: x.N[i], d: x.N[i] === 0 ? Infinity : r.n / x.N[i], low: x.N[i] < 1e3 })) };
}
// 레인플로 세기 (ASTM E1049, 되풀이되는 이력): 하중 이력 → 닫힌 사이클 [[최대, 최소, 횟수]…]. 가장 큰 값에서 시작하게 돌려 놓아 반쪽 사이클이 남지 않음
export function rainflow(v) {
  if (v.length < 2) return [];
  let k = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[k]) k = i;
  const t = []; // 꺾이는 점만
  for (let i = 0; i <= v.length; i++) { const x = v[(k + i) % v.length], n = t.length; if (n && x === t[n - 1]) continue; if (n > 1 && (t[n - 1] - t[n - 2]) * (x - t[n - 1]) > 0) t[n - 1] = x; else t.push(x); }
  const s = [], m = new Map();
  for (const x of t) {
    s.push(x);
    while (s.length > 2) { const n = s.length, a = s[n - 3], b = s[n - 2]; if (Math.abs(s[n - 1] - b) < Math.abs(b - a)) break; const key = Math.max(a, b) + '|' + Math.min(a, b); m.set(key, (m.get(key) || 0) + 1); s.splice(n - 3, 2); }
  }
  return [...m].map(([q, n]) => [...q.split('|').map(Number), n]).sort((a, b) => (b[0] - b[1]) - (a[0] - a[1]));
}
// 사이클 종류가 max보다 많으면 눈금에 맞춰 합침 — 최대는 올리고 최소는 내려서 손상이 줄지 않게 (안전 쪽)
export function groupCycles(L, max = FAT_ROWS) {
  if (L.length <= max) return L;
  let lo = Infinity, hi = -Infinity; for (const q of L) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[0]); }
  for (let k = 64; k > 1; k--) {
    const st = (hi - lo) / k, m = new Map();
    for (const [a, b, n] of L) { const key = Math.ceil((a - lo) / st - 1e-9) + '|' + Math.floor((b - lo) / st + 1e-9); m.set(key, (m.get(key) || 0) + n); }
    if (m.size <= max) return [...m].map(([q, n]) => { const [a, b] = q.split('|').map(Number); return [lo + a * st, lo + b * st, n]; }).sort((a, b) => (b[0] - b[1]) - (a[0] - a[1]));
  }
  return [[hi, lo, L.reduce((a, q) => a + q[2], 0)]];
}

// ---------------------------------------------------------------- 복셀화
// 바디 메시를 한 변 h인 정육면체 격자로: 각 (x,y) 기둥마다 +Z 광선 한 번으로 안쪽 구간을 채움
export function voxelize(geom, target) { return voxelizeMulti([geom], target); }
// 여러 바디를 한 격자에: 칸마다 바디 번호(mat = 1부터, 0 = 빈 칸). 겹친 칸은 앞 바디가 가짐
// 격자 크기를 정하는 값: 바디 부피 합 vol, 가장 얇은 바디의 가장 얇은 방향 thin (수렴 검사도 씀)
export function gridBase(geoms) {
  const gs = geoms.map(g0 => { const g = g0.clone(); g.computeBoundingBox(); return g; });
  const bb = gs[0].boundingBox.clone(); gs.forEach(g => bb.union(g.boundingBox));
  const size = bb.getSize(V3());
  let vol = 0, thin = Infinity;
  for (const g of gs) {
    const a = g.attributes.position.array, sz = g.boundingBox.getSize(V3()); let v = 0;
    for (let i = 0; i < a.length; i += 9) v += (a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6])) / 6;
    vol += Math.abs(v) || sz.x * sz.y * sz.z; thin = Math.min(thin, sz.x, sz.y, sz.z);
  }
  return { gs, bb, size, vol, thin };
}
export function voxelizeMulti(geoms, target) {
  const { gs, bb, size, vol, thin } = gridBase(geoms);
  let h = Math.cbrt(vol / target);
  // 가장 얇은 바디의 가장 얇은 방향에도 최소 2칸
  h = Math.min(h, Math.max(1e-3, thin / 2));
  let nx = Math.max(1, Math.round(size.x / h)), ny = Math.max(1, Math.round(size.y / h)), nz = Math.max(1, Math.round(size.z / h));
  while (nx * ny * nz > 2.5e6) { h *= 1.15; nx = Math.max(1, Math.round(size.x / h)); ny = Math.max(1, Math.round(size.y / h)); nz = Math.max(1, Math.round(size.z / h)); }
  const hx = size.x / nx, hy = size.y / ny, hz = size.z / nz; // 바운딩 박스에 정확히 맞춤 (거의 정육면체)
  const mat = new Uint8Array(nx * ny * nz), ray = new THREE.Ray(), counts = gs.map(() => 0);
  const jx = hx * 1.37e-4, jy = hy * 2.11e-4; // 모서리·꼭짓점을 정확히 스치는 광선을 피함
  gs.forEach((g, bi) => {
    const bvh = new MeshBVH(g), gb = g.boundingBox;
    const i0 = Math.max(0, Math.floor((gb.min.x - bb.min.x) / hx) - 1), i1 = Math.min(nx - 1, Math.ceil((gb.max.x - bb.min.x) / hx) + 1);
    const j0 = Math.max(0, Math.floor((gb.min.y - bb.min.y) / hy) - 1), j1 = Math.min(ny - 1, Math.ceil((gb.max.y - bb.min.y) / hy) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = bb.min.x + (i + 0.5) * hx + jx, y = bb.min.y + (j + 0.5) * hy + jy;
      ray.origin.set(x, y, bb.min.z - 1); ray.direction.set(0, 0, 1);
      const ts = bvh.raycast(ray, THREE.DoubleSide).map(h => h.point.z).sort((a, b) => a - b), zs = [];
      for (const t of ts) if (!zs.length || t - zs[zs.length - 1] > 1e-5) zs.push(t);
      for (let q = 0; q + 1 < zs.length; q += 2) {
        const k0 = Math.max(0, Math.ceil((zs[q] - bb.min.z) / hz - 0.5)), k1 = Math.min(nz - 1, Math.floor((zs[q + 1] - bb.min.z) / hz - 0.5));
        for (let k = k0; k <= k1; k++) { const c = i + nx * (j + ny * k); if (!mat[c]) { mat[c] = bi + 1; counts[bi]++; } }
      }
    }
  });
  const solid = new Uint8Array(mat.length); for (let c = 0; c < mat.length; c++) solid[c] = mat[c] ? 1 : 0;
  return { nx, ny, nz, hx, hy, hz, origin: bb.min.clone(), solid, mat, counts, count: counts.reduce((s, v) => s + v, 0) };
}
// 서로 이어진 칸 덩어리(꼭짓점만 닿아도 이어짐 — 절점을 나누므로). 덩어리마다 칸 목록 대신 [칸 번호 하나, 바디 번호 Set]
export function voxelGroups(G) {
  const { nx, ny, nz, mat } = G, seen = new Uint8Array(mat.length), out = [], st = [];
  for (let c0 = 0; c0 < mat.length; c0++) {
    if (!mat[c0] || seen[c0]) continue;
    const grp = { cells: [], bodies: new Set() }; seen[c0] = 1; st.push(c0);
    while (st.length) {
      const c = st.pop(); grp.cells.push(c); grp.bodies.add(mat[c] - 1);
      const i = c % nx, j = Math.floor(c / nx) % ny, k = Math.floor(c / (nx * ny));
      for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj, d = k + dk; if (a < 0 || b < 0 || d < 0 || a >= nx || b >= ny || d >= nz) continue;
        const n = a + nx * (b + ny * d); if (mat[n] && !seen[n]) { seen[n] = 1; st.push(n); }
      }
    }
    out.push(grp);
  }
  return out;
}
// 칸의 꼭짓점 절점 8개
export function cellNodes(G, c) {
  const i = c % G.nx, j = Math.floor(c / G.nx) % G.ny, k = Math.floor(c / (G.nx * G.ny)), out = [];
  for (let q = 0; q < 8; q++) out.push(nodeId(G, i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1)));
  return out;
}
export const nodeId = (G, i, j, k) => i + (G.nx + 1) * (j + (G.ny + 1) * k);
export const nodePos = (G, id) => { const nx1 = G.nx + 1, ny1 = G.ny + 1, i = id % nx1, j = Math.floor(id / nx1) % ny1, k = Math.floor(id / (nx1 * ny1)); return V3(G.origin.x + i * G.hx, G.origin.y + j * G.hy, G.origin.z + k * G.hz); };
// 솔리드 복셀에 붙은 격자 절점 표시
export function usedNodes(G) {
  const used = new Uint8Array((G.nx + 1) * (G.ny + 1) * (G.nz + 1));
  for (let k = 0; k < G.nz; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) if (G.solid[i + G.nx * (j + G.ny * k)])
    for (let c = 0; c < 8; c++) used[nodeId(G, i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))] = 1;
  return used;
}
// 고른 평면 조각(삼각형 목록) 위·가까이에 있는 절점
// 절점이 맡는 면적의 비율: 절점을 둘러싼 8칸 중 솔리드 칸 수 (판 면의 안쪽 4, 모서리 2, 꼭짓점 1)
export function nodeWeight(G, id) {
  const nx1 = G.nx + 1, ny1 = G.ny + 1, i = id % nx1, j = Math.floor(id / nx1) % ny1, k = Math.floor(id / (nx1 * ny1)); let n = 0;
  for (let c = 0; c < 8; c++) { const a = i - (c & 1), b = j - ((c >> 1) & 1), d = k - ((c >> 2) & 1); if (a >= 0 && b >= 0 && d >= 0 && a < G.nx && b < G.ny && d < G.nz && G.solid[a + G.nx * (b + G.ny * d)]) n++; }
  return n;
}
// 압력을 절점 힘으로 나누는 비율: 축에 수직인 면은 그 면을 이루는 칸 면마다 네 꼭짓점에 1/4씩(정확한 등가 절점 힘), 기울어진 면은 nodeWeight
export function patchShare(G, ids, n) {
  const ax = [n.x, n.y, n.z].findIndex(v => Math.abs(v) > 0.9999), w = new Map();
  if (ax >= 0) {
    const set = new Set(ids), nx1 = G.nx + 1, ny1 = G.ny + 1, D = [G.nx, G.ny, G.nz], up = n.getComponent(ax) > 0, a1 = (ax + 1) % 3, a2 = (ax + 2) % 3;
    const sol = c => c.every((v, i) => v >= 0 && v < D[i]) && !!G.solid[c[0] + G.nx * (c[1] + G.ny * c[2])];
    for (const id of ids) {
      const p = [id % nx1, Math.floor(id / nx1) % ny1, Math.floor(id / (nx1 * ny1))], q = [];
      for (let t = 0; t < 4; t++) { const c = p.slice(); c[a1] += t & 1; c[a2] += t >> 1; q.push(nodeId(G, c[0], c[1], c[2])); }
      const cin = p.slice(), cout = p.slice(); if (up) cin[ax]--; else cout[ax]--;
      if (!sol(cin) || sol(cout) || !q.every(g => set.has(g))) continue;
      for (const g of q) w.set(g, (w.get(g) || 0) + 1);
    }
  }
  if (!w.size) for (const id of ids) w.set(id, Math.max(1, nodeWeight(G, id)));
  let s = 0; for (const v of w.values()) s += v;
  return [...w].map(([id, v]) => [id, v / s]);
}
export function nodesOnPatch(G, used, tris, plane) {
  const h = Math.max(G.hx, G.hy, G.hz), out = [], tri = new THREE.Triangle(), cp = V3(), T = [];
  for (let i = 0; i < tris.length; i += 9) T.push([V3(tris[i], tris[i + 1], tris[i + 2]), V3(tris[i + 3], tris[i + 4], tris[i + 5]), V3(tris[i + 6], tris[i + 7], tris[i + 8])]);
  // 평면에 가장 가까운 절점 층만 (평면에서 0.6h 안)
  for (let id = 0; id < used.length; id++) {
    if (!used[id]) continue; const p = nodePos(G, id), d = plane.n.dot(V3().subVectors(p, plane.p)); if (Math.abs(d) > 0.6 * h) continue;
    const q = p.clone().addScaledVector(plane.n, -d);
    for (const t of T) { tri.set(t[0], t[1], t[2]); tri.closestPointToPoint(q, cp); if (cp.distanceToSquared(q) < (0.55 * h) ** 2) { out.push(id); break; } }
  }
  return out;
}

// 원통 면(구멍 안쪽·축 옆면) 위의 격자 절점: 면 바로 앞의 빈 칸에 닿은 절점 가운데 고른 원통 조각 가까이에 있는 것
// cyl = {o, d, r, inner, z0, z1, tris:[x,y,z…]} → [{id, n:[nx,ny,nz](축에서 절점 쪽 단위 벡터)}]
export function nodesOnCylinder(G, used, cyl) {
  const h = Math.max(G.hx, G.hy, G.hz), nx1 = G.nx + 1, ny1 = G.ny + 1, out = [], tri = new THREE.Triangle(), cp = V3(), w = V3(), c = V3(), T = [], a = cyl.tris;
  for (let i = 0; i < a.length; i += 9) T.push([V3(a[i], a[i + 1], a[i + 2]), V3(a[i + 3], a[i + 4], a[i + 5]), V3(a[i + 6], a[i + 7], a[i + 8])]);
  const rho = p => { w.subVectors(p, cyl.o); return w.addScaledVector(cyl.d, -w.dot(cyl.d)).length(); };
  for (let id = 0; id < used.length; id++) {
    if (!used[id]) continue; const p = nodePos(G, id), z = c.subVectors(p, cyl.o).dot(cyl.d); if (z < cyl.z0 - 0.6 * h || z > cyl.z1 + 0.6 * h) continue;
    const q = rho(p); if (Math.abs(q - cyl.r) > 0.95 * h || q < 1e-9) continue;
    const n = w.clone().multiplyScalar(1 / q), i = id % nx1, j = Math.floor(id / nx1) % ny1, k = Math.floor(id / (nx1 * ny1)); let edge = false;
    for (let s = 0; s < 8 && !edge; s++) {
      const ci = i - (s & 1), cj = j - ((s >> 1) & 1), ck = k - ((s >> 2) & 1); if (ci >= 0 && cj >= 0 && ck >= 0 && ci < G.nx && cj < G.ny && ck < G.nz && G.solid[ci + G.nx * (cj + G.ny * ck)]) continue;
      c.set(G.origin.x + (ci + 0.5) * G.hx, G.origin.y + (cj + 0.5) * G.hy, G.origin.z + (ck + 0.5) * G.hz);
      const zc = c.clone().sub(cyl.o).dot(cyl.d), rc = rho(c); if (zc > cyl.z0 && zc < cyl.z1 && (cyl.inner ? rc < cyl.r : rc > cyl.r)) edge = true;
    }
    if (!edge) continue;
    for (const t of T) { tri.set(t[0], t[1], t[2]); tri.closestPointToPoint(p, cp); if (cp.distanceToSquared(p) < h * h) { out.push({ id, n: [n.x, n.y, n.z] }); break; } }
  }
  return out;
}

// 축에 나란하지 않은 방향만 막는 절점(핀): pin = [격자 절점, nx, ny, nz, …] (단위 벡터, 같은 절점이 여러 번 나와도 됨)
// 절점마다 막는 방향들을 정규 직교로 만들어 투영 행렬 P = I − Σbbᵀ. 변위·잔차를 늘 P로 투영하면 그 방향 변위가 정확히 0 (벌점 강성 없이)
// 이미 막힌 축(고정·롤러)은 먼저 뺌. 반환 {idx: 압축 절점, P: 9개씩, C: 축이 아닌 막는 방향의 Σbbᵀ}
function pinProj(pin, map, free) {
  const by = new Map();
  for (let i = 0; i < pin.length; i += 4) { const m = map[pin[i]]; if (m < 0) continue; if (!by.has(m)) by.set(m, []); by.get(m).push([pin[i + 1], pin[i + 2], pin[i + 3]]); }
  const idx = [], P = [], C = [];
  for (const [m, dirs] of by) {
    const B = [], own = []; for (let a = 0; a < 3; a++) if (!free[3 * m + a]) B.push([0, 1, 2].map(b => b === a ? 1 : 0));
    for (const n of dirs) {
      if (B.length === 3) break; const v = n.slice(); for (const b of B) { const s = v[0] * b[0] + v[1] * b[1] + v[2] * b[2]; for (let a = 0; a < 3; a++) v[a] -= s * b[a]; }
      const l = Math.hypot(v[0], v[1], v[2]); if (l < 1e-6) continue; const b = v.map(x => x / l); B.push(b); own.push(b);
    }
    if (!own.length) continue;
    if (B.length === 3) { free[3 * m] = free[3 * m + 1] = free[3 * m + 2] = 0; continue; }
    idx.push(m); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { P.push((r === c ? 1 : 0) - B.reduce((s, b) => s + b[r] * b[c], 0)); C.push(own.reduce((s, b) => s + b[r] * b[c], 0)); }
  }
  return { idx: Int32Array.from(idx), P: Float64Array.from(P), C: Float64Array.from(C) };
}

// ---------------------------------------------------------------- 풀이 (워커에서 실행 — 메인 스레드 대체용으로도 씀)
function solverMain(inp, progress) {
  const { nx, ny, nz, hx, hy, hz, solid, fixed, loadNodes, loadVec } = inp;
  // 재질: mat(칸마다 1부터의 번호)이 있으면 번호마다 Es·nus·sys, 없으면 E·nu 하나
  const mat = inp.mat || null, Es = inp.Es || [inp.E], nus = inp.nus || [inp.nu], sys = inp.sys || [inp.sy || 1], nm = Es.length;
  // 8절점 육면체 강성 (2×2×2 가우스), 국부 절점 순서: c → (c&1, c>>1&1, c>>2&1)
  const Dof = (E, nu) => { const lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu));
    return [[lam + 2 * mu, lam, lam, 0, 0, 0], [lam, lam + 2 * mu, lam, 0, 0, 0], [lam, lam, lam + 2 * mu, 0, 0, 0], [0, 0, 0, mu, 0, 0], [0, 0, 0, 0, mu, 0], [0, 0, 0, 0, 0, mu]]; };
  // 열팽창: als(재질마다 선팽창 계수 1/K) + dTn(격자 절점마다 온도 변화 °C) 또는 dTu(고르게 같은 온도 변화). ε_th = α·ΔT·[1,1,1,0,0,0]
  const als = inp.als || null, dTn = inp.dTn || null, dTu = +inp.dTu || 0, thermo = !!als && (!!dTn || dTu !== 0);
  const dTat = g => dTn ? dTn[g] : dTu;
  const Ds = Es.map((E, m) => Dof(E, nus[m]));
  const sg = [-1, 1], gp = 1 / Math.sqrt(3);
  const Bat = (xi, eta, ze) => { // 6×24
    const B = Array.from({ length: 6 }, () => new Float64Array(24));
    for (let c = 0; c < 8; c++) {
      const a = sg[c & 1], b = sg[(c >> 1) & 1], d = sg[(c >> 2) & 1];
      const dx = a * (1 + b * eta) * (1 + d * ze) / 8 * 2 / hx, dy = b * (1 + a * xi) * (1 + d * ze) / 8 * 2 / hy, dz = d * (1 + a * xi) * (1 + b * eta) / 8 * 2 / hz;
      const o = 3 * c; B[0][o] = dx; B[1][o + 1] = dy; B[2][o + 2] = dz; B[3][o] = dy; B[3][o + 1] = dx; B[4][o + 1] = dz; B[4][o + 2] = dy; B[5][o] = dz; B[5][o + 2] = dx;
    }
    return B;
  };
  const detJ = hx * hy * hz / 8, GB = [], GN = [];
  for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) { GB.push(Bat(xi, eta, ze)); GN.push(Array.from({ length: 8 }, (_, c) => (1 + sg[c & 1] * xi) * (1 + sg[(c >> 1) & 1] * eta) * (1 + sg[(c >> 2) & 1] * ze) / 8)); }
  const Kes = Ds.map(D => {
    const Ke = new Float64Array(576);
    for (const B of GB) {
      const DB = Array.from({ length: 6 }, (_, r) => { const row = new Float64Array(24); for (let c = 0; c < 24; c++) { let s = 0; for (let k = 0; k < 6; k++) s += D[r][k] * B[k][c]; row[c] = s; } return row; });
      for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) { let s = 0; for (let k = 0; k < 6; k++) s += B[k][r] * DB[k][c]; Ke[r * 24 + c] += s * detJ; }
    }
    return Ke;
  });
  // 요소 → 압축 절점 번호
  const nx1 = nx + 1, ny1 = ny + 1, map = new Int32Array(nx1 * ny1 * (nz + 1)).fill(-1), elems = [], emats = [];
  let nn = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + nx * (j + ny * k);
    if (!solid[cell]) continue;
    emats.push(mat ? Math.min(nm - 1, Math.max(0, mat[cell] - 1)) : 0);
    const e = new Int32Array(8);
    for (let c = 0; c < 8; c++) { const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1))); if (map[g] < 0) map[g] = nn++; e[c] = map[g]; }
    elems.push(e);
  }
  const ne = elems.length, ndof = 3 * nn, EL = new Int32Array(ne * 8), EM = Uint8Array.from(emats); elems.forEach((e, i) => EL.set(e, i * 8));
  const free = new Uint8Array(ndof).fill(1);
  for (const g of fixed) { const m = map[g]; if (m >= 0) free[3 * m] = free[3 * m + 1] = free[3 * m + 2] = 0; }
  for (const q of inp.rol || []) { const m = map[Math.floor(q / 3)]; if (m >= 0) free[3 * m + q % 3] = 0; } // 롤러: 한 축만 막음
  // 핀(원통 면): 절점마다 막는 방향을 투영으로 지움
  const pin = inp.pin && inp.pin.length ? pinProj(inp.pin, map, free) : null;
  const proj = v => { if (!pin) return; for (let q = 0; q < pin.idx.length; q++) { const m = 3 * pin.idx[q], o = q * 9, P = pin.P, a = v[m], b = v[m + 1], c = v[m + 2]; for (let r = 0; r < 3; r++) v[m + r] = P[o + 3 * r] * a + P[o + 3 * r + 1] * b + P[o + 3 * r + 2] * c; } };
  const f = new Float64Array(ndof);
  loadNodes.forEach((g, i) => { const m = map[g]; if (m >= 0) for (let d = 0; d < 3; d++) f[3 * m + d] += loadVec[3 * i + d]; });
  // 자중(관성력): bf = 재질 번호마다 칸 하나의 힘 벡터 N → 꼭짓점 8개에 1/8씩
  if (inp.bf) for (let e = 0; e < ne; e++) for (let c = 0; c < 8; c++) for (let d = 0; d < 3; d++) f[3 * EL[e * 8 + c] + d] += inp.bf[3 * EM[e] + d] / 8;
  // 건 하중의 합 (열 하중은 스스로 평형이라 빼고 셈)
  const loadSum = [0, 0, 0]; for (let i = 0; i < ndof; i++) loadSum[i % 3] += f[i];
  // 열 하중 f_e = ∫ Bᵀ D ε_th dV (가우스 점의 ΔT = 절점 ΔT 보간). D·[1,1,1,0,0,0] = (3λ+2μ)·[1,1,1,0,0,0] = E/(1−2ν)
  let fth = 0;
  if (thermo) {
    const gT = new Float64Array(8); let e3 = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!solid[i + nx * (j + ny * k)]) continue;
      const e = e3++, em = EM[e], kb = als[Math.min(als.length - 1, em)] * Es[em] / (1 - 2 * nus[em]);
      let any = false; for (let c = 0; c < 8; c++) { gT[c] = dTat((i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))); if (gT[c]) any = true; }
      if (!any || !kb) continue;
      for (let q = 0; q < 8; q++) {
        const B = GB[q], N = GN[q]; let t = 0; for (let c = 0; c < 8; c++) t += N[c] * gT[c];
        const sth = kb * t * detJ; if (!sth) continue;
        for (let c = 0; c < 8; c++) { const m = 3 * EL[e * 8 + c]; f[m] += B[0][3 * c] * sth; f[m + 1] += B[1][3 * c + 1] * sth; f[m + 2] += B[2][3 * c + 2] * sth; }
      }
    }
    for (let i = 0; i < ndof; i++) if (free[i]) fth += f[i] * f[i];
  }
  const fAll = f.slice(); // 반력 = K u − f (막기 전의 전체 하중)
  for (let i = 0; i < ndof; i++) if (!free[i]) f[i] = 0;
  proj(f);
  const diag = new Float64Array(ndof);
  for (let e = 0; e < ne; e++) { const Ke = Kes[EM[e]]; for (let c = 0; c < 8; c++) { const m = EL[e * 8 + c]; for (let d = 0; d < 3; d++) diag[3 * m + d] += Ke[(3 * c + d) * 25]; } }
  const ue = new Float64Array(24), ye = new Float64Array(24);
  const Kraw = (x, y) => {
    y.fill(0);
    for (let e = 0; e < ne; e++) {
      const o = e * 8, Ke = Kes[EM[e]];
      for (let c = 0; c < 8; c++) { const m = 3 * EL[o + c]; ue[3 * c] = x[m]; ue[3 * c + 1] = x[m + 1]; ue[3 * c + 2] = x[m + 2]; }
      for (let r = 0; r < 24; r++) { let s = 0; const rr = r * 24; for (let c = 0; c < 24; c++) s += Ke[rr + c] * ue[c]; ye[r] = s; }
      for (let c = 0; c < 8; c++) { const m = 3 * EL[o + c]; y[m] += ye[3 * c]; y[m + 1] += ye[3 * c + 1]; y[m + 2] += ye[3 * c + 2]; }
    }
  };
  const Kmul = (x, y) => { Kraw(x, y); for (let i = 0; i < ndof; i++) if (!free[i]) y[i] = 0; proj(y); };
  // 자코비 전처리 공액경사법
  const u = new Float64Array(ndof), r = f.slice(), z = new Float64Array(ndof), p = new Float64Array(ndof), Ap = new Float64Array(ndof);
  for (let i = 0; i < ndof; i++) z[i] = free[i] && diag[i] ? r[i] / diag[i] : 0;
  proj(z); p.set(z);
  let rz = 0; for (let i = 0; i < ndof; i++) rz += r[i] * z[i];
  const fn = Math.sqrt(f.reduce((s, v) => s + v * v, 0)) || 1, maxIt = Math.min(20000, 4 * Math.cbrt(ndof) * 40 + 500);
  let it = 0, res = 1;
  // inp.given = 이미 아는 격자 절점 변위(하중 조합) → 풀지 않고 응력만 다시 계산
  if (inp.given) { for (let g = 0; g < map.length; g++) { const m = map[g]; if (m >= 0) for (let d = 0; d < 3; d++) u[3 * m + d] = inp.given[3 * g + d]; } res = 0; }
  else for (; it < maxIt; it++) {
    Kmul(p, Ap);
    let pAp = 0; for (let i = 0; i < ndof; i++) pAp += p[i] * Ap[i];
    if (!(pAp > 0)) break;
    const al = rz / pAp; let rr = 0;
    for (let i = 0; i < ndof; i++) { u[i] += al * p[i]; r[i] -= al * Ap[i]; rr += r[i] * r[i]; }
    res = Math.sqrt(rr) / fn;
    if (res < 1e-7) break;
    for (let i = 0; i < ndof; i++) z[i] = free[i] && diag[i] ? r[i] / diag[i] : 0;
    proj(z);
    let rz2 = 0; for (let i = 0; i < ndof; i++) rz2 += r[i] * z[i];
    const be = rz2 / rz; rz = rz2;
    for (let i = 0; i < ndof; i++) p[i] = z[i] + be * p[i];
    if (it % 25 === 0) progress(it, res);
  }
  // 받침 반력: 막힌 절점마다 받침이 바디를 미는 힘 K u − f (격자 절점 번호 + X·Y·Z N)
  const held = new Set(); for (const g of fixed) held.add(g); for (const q of inp.rol || []) held.add(Math.floor(q / 3)); for (let i = 0; i < (inp.pin || []).length; i += 4) held.add(inp.pin[i]);
  const rN = Int32Array.from([...held].filter(g => map[g] >= 0)), rV = new Float64Array(rN.length * 3);
  Kraw(u, Ap); rN.forEach((g, i) => { const m = 3 * map[g]; for (let d = 0; d < 3; d++) rV[3 * i + d] = Ap[m + d] - fAll[m + d]; });
  // 응력: 요소 꼭짓점 8곳에서 계산 → 절점마다 이웃 요소 값을 평균 (표면 섬유 응력을 잡기 위해 중심값 대신 꼭짓점값)
  const Bc = []; for (let c = 0; c < 8; c++) Bc.push(Bat(sg[c & 1], sg[(c >> 1) & 1], sg[(c >> 2) & 1]));
  const vonMises = (B, ue, D, eth = 0, out) => {
    const eps = new Float64Array(6); for (let a = 0; a < 6; a++) { let s = 0; for (let c = 0; c < 24; c++) s += B[a][c] * ue[c]; eps[a] = a < 3 ? s - eth : s; }
    const sig = new Float64Array(6); for (let a = 0; a < 6; a++) { let s = 0; for (let b = 0; b < 6; b++) s += D[a][b] * eps[b]; sig[a] = s; }
    if (out) for (let a = 0; a < 6; a++) out[a] = sig[a];
    const [sx, sy, sz, txy, tyz, tzx] = sig; return Math.sqrt(0.5 * ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2) + 3 * (txy * txy + tyz * tyz + tzx * tzx));
  };
  // 절점 값: 모든 요소 평균(NV) + 재질 번호별 평균(NVk — 서로 다른 재질이 만나는 경계에서 각 재질 쪽 응력을 따로 봄)
  const vm = new Float32Array(ne), NV = new Float32Array(map.length), cnt = new Uint16Array(map.length);
  const NVk = new Float32Array(nn * nm), cntk = new Uint16Array(nn * nm);
  const NS = inp.comp ? new Float32Array(nn * nm * 6) : null, s6 = NS ? new Float64Array(6) : undefined; // inp.comp = 응력 성분 6개도 (충격 해석이 시각마다 겹쳐 씀)
  let e2 = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!solid[i + nx * (j + ny * k)]) continue;
    const e = e2++, em = EM[e], D = Ds[em];
    for (let c = 0; c < 8; c++) { const m = 3 * EL[e * 8 + c]; ue[3 * c] = u[m]; ue[3 * c + 1] = u[m + 1]; ue[3 * c + 2] = u[m + 2]; }
    let acc = 0;
    for (let c = 0; c < 8; c++) {
      const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)));
      const v = vonMises(Bc[c], ue, D, thermo ? als[Math.min(als.length - 1, em)] * dTat(g) : 0, s6); acc += v;
      NV[g] += v; cnt[g]++; const q = map[g] * nm + em; NVk[q] += v; cntk[q]++; if (NS) for (let a = 0; a < 6; a++) NS[q * 6 + a] += s6[a];
    }
    vm[e] = acc / 8;
  }
  for (let g = 0; g < NV.length; g++) if (cnt[g]) NV[g] /= cnt[g];
  for (let q = 0; q < NVk.length; q++) if (cntk[q]) { NVk[q] /= cntk[q]; if (NS) for (let a = 0; a < 6; a++) NS[q * 6 + a] /= cntk[q]; }
  // 격자 절점별 변위 (전체 격자 크기 배열)
  const U = new Float32Array(map.length * 3);
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m >= 0) { U[3 * g] = u[3 * m]; U[3 * g + 1] = u[3 * m + 1]; U[3 * g + 2] = u[3 * m + 2]; } }
  // 최대 응력: 절점 평균값 중 최대 (고정면·핀 바로 위 절점의 구속 특이 응력은 제외). 재질별 최대·항복 대비 비율도
  const fx = new Uint8Array(map.length); for (const g of fixed) fx[g] = 1; for (let i = 0; i < (inp.pin || []).length; i += 4) fx[inp.pin[i]] = 1;
  let maxVm = 0; for (let g = 0; g < NV.length; g++) if (cnt[g] && !fx[g] && NV[g] > maxVm) maxVm = NV[g];
  const maxK = new Float64Array(nm); let maxR = 0;
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m < 0 || fx[g]) continue;
    for (let q = 0; q < nm; q++) { const o = m * nm + q; if (!cntk[o]) continue; const v = NVk[o]; if (v > maxK[q]) maxK[q] = v; const r = v / sys[q]; if (r > maxR) maxR = r; } }
  let maxU = 0; for (let m = 0; m < nn; m++) { const d = Math.hypot(u[3 * m], u[3 * m + 1], u[3 * m + 2]); if (d > maxU) maxU = d; }
  return { U, NV, cnt, vm, maxVm, maxU, it, res, ne, nn, nm, map, NVk, cntk, maxK: Array.from(maxK), maxR, sys: Array.from(sys), NS, thermo, fth: Math.sqrt(fth), rN, rV, loadSum };
}

// ---------------------------------------------------------------- 고유 진동수 (모드) 해석
// K φ = λ M φ 의 가장 낮은 고유값 몇 개: 부분 공간 반복(Bathe) — 블록 자코비 PCG로 K X̄ = M X를 풀고(앞 반복의 리츠 벡터로 웜 스타트)
// 작은 일반 고유값 문제(콜레스키 + 자코비 회전)로 리츠 값·벡터를 얻음. 질량은 집중 질량(칸 질량 ρh³을 꼭짓점 8개에 1/8씩)
// 단위: 길이 mm, 힘 N, 탄성계수 MPa, 밀도 t/mm³(= g/cm³ × 1e-9) → λ = ω² (1/s²), f = √λ / 2π Hz
function modalMain(inp, progress) {
  const { nx, ny, nz, hx, hy, hz, solid, fixed } = inp;
  const mat = inp.mat || null, Es = inp.Es, nus = inp.nus, rhos = inp.rhos || Es.map(() => 1e-9), nm = Es.length;
  // 좌굴(inp.buck): 정적 풀이의 격자 절점 변위 inp.Ug로 가우스 점 응력 σ → 기하 강성 Kg (절점 쌍마다 ∫∇Naᵀ σ ∇Nb dV × I3).
  // (K + λ·Kg)φ = 0 ⇔ G φ = θ K φ (G = −Kg, θ = 1/λ) — 질량 대신 G를 쓰고 리츠 단계에서 K 쪽을 콜레스키, 가장 큰 θ부터 = 가장 작은 하중 배수 λ
  const buck = !!inp.buck, Ug = inp.Ug || null;
  const als = inp.als || null, dTn = inp.dTn || null, dTu = +inp.dTu || 0, thermo = buck && !!als && (!!dTn || dTu !== 0);
  const nMode = Math.max(1, Math.min(12, inp.nModes | 0 || 4)), P = nMode + 4;
  const sg = [-1, 1], gp = 1 / Math.sqrt(3), detJ = hx * hy * hz / 8;
  const hexKe = (E, nu) => {
    const lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu));
    const D = [[lam + 2 * mu, lam, lam, 0, 0, 0], [lam, lam + 2 * mu, lam, 0, 0, 0], [lam, lam, lam + 2 * mu, 0, 0, 0], [0, 0, 0, mu, 0, 0], [0, 0, 0, 0, mu, 0], [0, 0, 0, 0, 0, mu]];
    const Ke = new Float64Array(576);
    for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) {
      const B = Array.from({ length: 6 }, () => new Float64Array(24));
      for (let c = 0; c < 8; c++) {
        const a = sg[c & 1], b = sg[(c >> 1) & 1], d = sg[(c >> 2) & 1];
        const dx = a * (1 + b * eta) * (1 + d * ze) / 4 / hx, dy = b * (1 + a * xi) * (1 + d * ze) / 4 / hy, dz = d * (1 + a * xi) * (1 + b * eta) / 4 / hz;
        const o = 3 * c; B[0][o] = dx; B[1][o + 1] = dy; B[2][o + 2] = dz; B[3][o] = dy; B[3][o + 1] = dx; B[4][o + 1] = dz; B[4][o + 2] = dy; B[5][o] = dz; B[5][o + 2] = dx;
      }
      for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) { let s = 0; for (let k = 0; k < 6; k++) { let db = 0; for (let q = 0; q < 6; q++) db += D[k][q] * B[q][c]; s += B[k][r] * db; } Ke[r * 24 + c] += s * detJ; }
    }
    return Ke;
  };
  const Kes = Es.map((E, m) => hexKe(E, nus[m]));
  // 절점 압축 번호 + 27칸 블록 저장(이웃 절점 오프셋마다 3×3)
  const nx1 = nx + 1, ny1 = ny + 1, map = new Int32Array(nx1 * ny1 * (nz + 1)).fill(-1);
  let nn = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (solid[i + nx * (j + ny * k)])
    for (let c = 0; c < 8; c++) { const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1))); if (map[g] < 0) map[g] = nn++; }
  const ndof = 3 * nn, KB = new Float64Array(nn * 243), NB = new Int32Array(nn * 27).fill(-1), md = new Float64Array(ndof);
  const loc = new Int32Array(8); let ne = 0, mass = 0;
  // 좌굴: 가우스 점 8곳의 형상 함수 기울기(dN) — 격자가 고르므로 모든 칸에 같음
  const GBk = buck ? new Float64Array(nn * 27) : null, gpN = [], gpD = [], gK = new Float64Array(64), ueB = new Float64Array(24), gTb = new Float64Array(8);
  let sMin = 0;
  if (buck) for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) {
    const d = new Float64Array(24), N = new Float64Array(8);
    for (let c = 0; c < 8; c++) { const a = sg[c & 1], b = sg[(c >> 1) & 1], e = sg[(c >> 2) & 1];
      d[3 * c] = a * (1 + b * eta) * (1 + e * ze) / 4 / hx; d[3 * c + 1] = b * (1 + a * xi) * (1 + e * ze) / 4 / hy; d[3 * c + 2] = e * (1 + a * xi) * (1 + b * eta) / 4 / hz;
      N[c] = (1 + a * xi) * (1 + b * eta) * (1 + e * ze) / 8; }
    gpD.push(d); gpN.push(N);
  }
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + nx * (j + ny * k); if (!solid[cell]) continue; ne++;
    const em = mat ? Math.min(nm - 1, Math.max(0, mat[cell] - 1)) : 0, Ke = Kes[em], me = rhos[em] * hx * hy * hz;
    mass += me;
    for (let c = 0; c < 8; c++) loc[c] = map[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))];
    if (buck) { // 이 칸의 기하 강성 (8×8 스칼라)
      const E = Es[em], nu = nus[em], lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu)), al = thermo ? als[Math.min(als.length - 1, em)] : 0;
      let anyT = false;
      for (let c = 0; c < 8; c++) { const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1))); for (let d = 0; d < 3; d++) ueB[3 * c + d] = Ug[3 * g + d]; gTb[c] = thermo ? (dTn ? dTn[g] : dTu) : 0; if (gTb[c]) anyT = true; }
      gK.fill(0);
      for (let q = 0; q < 8; q++) {
        const d = gpD[q]; let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gzx = 0;
        for (let c = 0; c < 8; c++) { const ux = ueB[3 * c], uy = ueB[3 * c + 1], uz = ueB[3 * c + 2], dx = d[3 * c], dy = d[3 * c + 1], dz = d[3 * c + 2];
          exx += dx * ux; eyy += dy * uy; ezz += dz * uz; gxy += dy * ux + dx * uy; gyz += dz * uy + dy * uz; gzx += dz * ux + dx * uz; }
        if (anyT) { let t = 0; for (let c = 0; c < 8; c++) t += gpN[q][c] * gTb[c]; t *= al; exx -= t; eyy -= t; ezz -= t; }
        const tr = lam * (exx + eyy + ezz), sx = tr + 2 * mu * exx, sy = tr + 2 * mu * eyy, sz = tr + 2 * mu * ezz, txy = mu * gxy, tyz = mu * gyz, tzx = mu * gzx;
        sMin = Math.min(sMin, sx, sy, sz);
        for (let a = 0; a < 8; a++) { const ax = d[3 * a], ay = d[3 * a + 1], az = d[3 * a + 2], wx = (sx * ax + txy * ay + tzx * az) * detJ, wy = (txy * ax + sy * ay + tyz * az) * detJ, wz = (tzx * ax + tyz * ay + sz * az) * detJ;
          for (let b = 0; b < 8; b++) gK[a * 8 + b] += wx * d[3 * b] + wy * d[3 * b + 1] + wz * d[3 * b + 2]; }
      }
    }
    for (let c1 = 0; c1 < 8; c1++) {
      const n1 = loc[c1]; for (let d = 0; d < 3; d++) md[3 * n1 + d] += me / 8;
      for (let c2 = 0; c2 < 8; c2++) {
        const s = ((c2 & 1) - (c1 & 1) + 1) + 3 * (((c2 >> 1) & 1) - ((c1 >> 1) & 1) + 1) + 9 * (((c2 >> 2) & 1) - ((c1 >> 2) & 1) + 1);
        NB[n1 * 27 + s] = loc[c2]; const o = (n1 * 27 + s) * 9;
        for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) KB[o + r * 3 + q] += Ke[(3 * c1 + r) * 24 + 3 * c2 + q];
        if (buck) GBk[n1 * 27 + s] -= gK[c1 * 8 + c2]; // G = −Kg
      }
    }
  }
  const free = new Uint8Array(ndof).fill(1);
  for (const g of fixed) { const m = map[g]; if (m >= 0) free[3 * m] = free[3 * m + 1] = free[3 * m + 2] = 0; }
  for (const q of inp.rol || []) { const m = map[Math.floor(q / 3)]; if (m >= 0) free[3 * m + q % 3] = 0; } // 롤러: 한 축만 막음
  const pin = inp.pin && inp.pin.length ? pinProj(inp.pin, map, free) : null; // 핀(원통 면): 절점마다 반지름 방향만 막음
  let nFree = 0; for (let i = 0; i < ndof; i++) nFree += free[i];
  if (nFree < P) throw new Error('고정되지 않은 절점이 너무 적습니다');
  // 고정 자유도의 행·열을 지움 (벡터의 고정 자유도는 늘 0)
  for (let n = 0; n < nn; n++) for (let s = 0; s < 27; s++) {
    const m = NB[n * 27 + s]; if (m < 0) continue; const o = (n * 27 + s) * 9;
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) if (!free[3 * n + r] || !free[3 * m + q]) KB[o + r * 3 + q] = 0;
  }
  // 핀 절점: 블록을 P K P로 투영하고, 막힌 방향에는 서로 얽히지 않는 대각 강성만 남김 → 양의 정부호가 유지되고 멀티그리드도 그대로 씀
  const projB = X => { if (!pin) return; const P9 = pin.P; for (let q = 0; q < pin.idx.length; q++) for (let j = 0; j < P; j++) { const m = 3 * pin.idx[q], o = q * 9, a = X[m * P + j], b = X[(m + 1) * P + j], c = X[(m + 2) * P + j]; for (let r = 0; r < 3; r++) X[(m + r) * P + j] = P9[o + 3 * r] * a + P9[o + 3 * r + 1] * b + P9[o + 3 * r + 2] * c; } };
  if (pin) {
    const at = new Int32Array(nn).fill(-1); pin.idx.forEach((m, q) => at[m] = q); const T = new Float64Array(9), P9 = pin.P;
    for (let n = 0; n < nn; n++) for (let s = 0; s < 27; s++) {
      const m = NB[n * 27 + s]; if (m < 0 || (at[n] < 0 && at[m] < 0)) continue; const o = (n * 27 + s) * 9, k0 = n === m ? (KB[o] + KB[o + 4] + KB[o + 8]) / 3 : 0;
      if (at[n] >= 0) { const a = at[n] * 9; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) T[r * 3 + q] = P9[a + 3 * r] * KB[o + q] + P9[a + 3 * r + 1] * KB[o + 3 + q] + P9[a + 3 * r + 2] * KB[o + 6 + q]; for (let e = 0; e < 9; e++) KB[o + e] = T[e]; }
      if (at[m] >= 0) { const a = at[m] * 9; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) T[r * 3 + q] = KB[o + 3 * r] * P9[a + q] + KB[o + 3 * r + 1] * P9[a + 3 + q] + KB[o + 3 * r + 2] * P9[a + 6 + q]; for (let e = 0; e < 9; e++) KB[o + e] = T[e]; }
      if (n === m) for (let e = 0; e < 9; e++) KB[o + e] += k0 * pin.C[at[n] * 9 + e];
    }
  }
  if (buck && !(sMin < 0)) throw new Error('압축 응력이 없어 좌굴하지 않습니다 — 하중이 부재를 누르도록(압축) 방향을 바꿔 보세요');
  // 좌굴: Y = G X (고정 자유도는 0)
  const Gmul = (X, Y) => {
    Y.fill(0);
    for (let n = 0; n < nn; n++) for (let s = 0; s < 27; s++) {
      const m = NB[n * 27 + s]; if (m < 0) continue; const w = GBk[n * 27 + s]; if (!w) continue;
      for (let d = 0; d < 3; d++) { if (!free[3 * n + d] || !free[3 * m + d]) continue; const y0 = (3 * n + d) * P, x0 = (3 * m + d) * P; for (let j = 0; j < P; j++) Y[y0 + j] += w * X[x0 + j]; }
    }
    projB(Y);
  };
  // ---- 기하 멀티그리드 (격자를 축마다 반으로, 3선형 보간, 갈러킨 RᵀKR) — 블록 PCG의 전처리로 V-사이클 하나
  const gi = new Int32Array(nn * 3);
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m < 0) continue; gi[3 * m] = g % nx1; gi[3 * m + 1] = Math.floor(g / nx1) % ny1; gi[3 * m + 2] = Math.floor(g / (nx1 * ny1)); }
  const mkLevel = (nn, NB, KB, gi, dims, act) => {
    const n3 = 3 * nn, inv = new Float64Array(n3);
    for (let n = 0; n < nn; n++) for (let d = 0; d < 3; d++) { const v = KB[(n * 27 + 13) * 9 + d * 4]; inv[3 * n + d] = act[3 * n + d] && v > 0 ? 1 / v : 0; }
    return { nn, NB, KB, gi, dims, inv, act: inv.map(v => v > 0 ? 1 : 0), T: new Float64Array(n3 * P), Rr: new Float64Array(n3 * P), X: new Float64Array(n3 * P), B: new Float64Array(n3 * P) };
  };
  const levels = [mkLevel(nn, NB, KB, gi, [nx1, ny1, nz + 1], free)];
  const par = (i, nE) => nE < 2 ? [[i, 1]] : i % 2 === 0 ? [[i / 2, 1]] : [[(i - 1) / 2, 0.5], [(i + 1) / 2, 0.5]];
  while (true) {
    const F = levels[levels.length - 1];
    if (3 * F.nn <= 1500) break;
    const [fx, fy, fz] = F.dims, ex = fx - 1, ey = fy - 1, ez = fz - 1;
    if (ex < 2 && ey < 2 && ez < 2) break;
    const cx = ex < 2 ? fx : Math.ceil(ex / 2) + 1, cy = ey < 2 ? fy : Math.ceil(ey / 2) + 1, cz = ez < 2 ? fz : Math.ceil(ez / 2) + 1;
    const cmap = new Map(), cgi = [], Pc = new Int32Array(F.nn * 8).fill(-1), Pw = new Float64Array(F.nn * 8);
    for (let n = 0; n < F.nn; n++) {
      const A = par(F.gi[3 * n], ex), Bq = par(F.gi[3 * n + 1], ey), C = par(F.gi[3 * n + 2], ez); let e = 0;
      for (const [a, wa] of A) for (const [b, wb] of Bq) for (const [c, wc] of C) {
        const key = a + cx * (b + cy * c); let id = cmap.get(key);
        if (id === undefined) { id = cgi.length / 3; cmap.set(key, id); cgi.push(a, b, c); }
        Pc[n * 8 + e] = id; Pw[n * 8 + e] = wa * wb * wc; e++;
      }
    }
    const cn = cgi.length / 3; if (cn >= F.nn * 0.8) break;
    const CG = Int32Array.from(cgi), CNB = new Int32Array(cn * 27).fill(-1), CKB = new Float64Array(cn * 243);
    for (let n = 0; n < F.nn; n++) for (let s = 0; s < 27; s++) {
      const m = F.NB[n * 27 + s]; if (m < 0) continue; const o = (n * 27 + s) * 9;
      let nz2 = false; for (let t = 0; t < 9; t++) if (F.KB[o + t]) { nz2 = true; break; } if (!nz2) continue;
      for (let ea = 0; ea < 8; ea++) { const I = Pc[n * 8 + ea]; if (I < 0) break; const wa = Pw[n * 8 + ea];
        for (let eb = 0; eb < 8; eb++) { const J = Pc[m * 8 + eb]; if (J < 0) break; const w = wa * Pw[m * 8 + eb];
          const cs = (CG[3 * J] - CG[3 * I] + 1) + 3 * (CG[3 * J + 1] - CG[3 * I + 1] + 1) + 9 * (CG[3 * J + 2] - CG[3 * I + 2] + 1);
          CNB[I * 27 + cs] = J; const co = (I * 27 + cs) * 9; for (let t = 0; t < 9; t++) CKB[co + t] += w * F.KB[o + t]; } }
    }
    F.Pc = Pc; F.Pw = Pw;
    levels.push(mkLevel(cn, CNB, CKB, CG, [cx, cy, cz], new Uint8Array(3 * cn).fill(1)));
  }
  // 가장 거친 격자: 밀집 콜레스키 (쓰는 자유도만)
  const LC = levels[levels.length - 1], cAct = [];
  for (let i = 0; i < 3 * LC.nn; i++) if (LC.inv[i] > 0) cAct.push(i);
  const na = cAct.length, cPos = new Int32Array(3 * LC.nn).fill(-1); cAct.forEach((d, k) => cPos[d] = k);
  const CH = new Float64Array(na * na);
  for (let n = 0; n < LC.nn; n++) for (let s = 0; s < 27; s++) {
    const m = LC.NB[n * 27 + s]; if (m < 0) continue; const o = (n * 27 + s) * 9;
    for (let r = 0; r < 3; r++) { const a = cPos[3 * n + r]; if (a < 0) continue; for (let q = 0; q < 3; q++) { const b = cPos[3 * m + q]; if (b >= 0) CH[a * na + b] += LC.KB[o + r * 3 + q]; } }
  }
  const cOk = new Uint8Array(na);
  for (let j = 0; j < na; j++) {
    let s = CH[j * na + j]; for (let k = 0; k < j; k++) s -= CH[j * na + k] * CH[j * na + k];
    const d0 = LC.KB[(Math.floor(cAct[j] / 3) * 27 + 13) * 9 + (cAct[j] % 3) * 4];
    if (!(s > 1e-10 * d0)) { CH[j * na + j] = 1; for (let i = j + 1; i < na; i++) CH[i * na + j] = 0; continue; }
    cOk[j] = 1; const l = Math.sqrt(s); CH[j * na + j] = l;
    for (let i = j + 1; i < na; i++) { let t = CH[i * na + j]; for (let k = 0; k < j; k++) t -= CH[i * na + k] * CH[j * na + k]; CH[i * na + j] = t / l; }
  }
  const cTmp = new Float64Array(na);
  const coarseSolve = (B, X) => {
    X.fill(0);
    for (let c = 0; c < P; c++) {
      for (let k = 0; k < na; k++) { let s = cOk[k] ? B[cAct[k] * P + c] : 0; for (let t = 0; t < k; t++) s -= CH[k * na + t] * cTmp[t]; cTmp[k] = cOk[k] ? s / CH[k * na + k] : 0; }
      for (let k = na - 1; k >= 0; k--) { let s = cTmp[k]; for (let t = k + 1; t < na; t++) s -= CH[t * na + k] * cTmp[t]; cTmp[k] = cOk[k] ? s / CH[k * na + k] : 0; }
      for (let k = 0; k < na; k++) X[cAct[k] * P + c] = cTmp[k];
    }
  };
  // 블록 곱 Y = K X (열 P개를 섞어 둔 배열: X[dof*P + j]) — K 블록을 한 번 읽어 모든 열에 씀
  const Kmul = (Lv, X, Y) => {
    const { nn, NB, KB, act } = Lv; Y.fill(0);
    for (let n = 0; n < nn; n++) {
      const y0 = 3 * n * P, y1 = y0 + P, y2 = y1 + P;
      for (let s = 0; s < 27; s++) {
        const m = NB[n * 27 + s]; if (m < 0) continue; const o = (n * 27 + s) * 9, x0 = 3 * m * P, x1 = x0 + P, x2 = x1 + P;
        const a = KB[o], b = KB[o + 1], c = KB[o + 2], d = KB[o + 3], e = KB[o + 4], f = KB[o + 5], g = KB[o + 6], h = KB[o + 7], q = KB[o + 8];
        for (let j = 0; j < P; j++) { const u = X[x0 + j], v = X[x1 + j], w = X[x2 + j]; Y[y0 + j] += a * u + b * v + c * w; Y[y1 + j] += d * u + e * v + f * w; Y[y2 + j] += g * u + h * v + q * w; }
      }
    }
    for (let i = 0; i < 3 * nn; i++) if (!act[i]) for (let j = 0; j < P; j++) Y[i * P + j] = 0;
  };
  const OM = 0.6;
  const smooth = (Lv, B, X) => { Kmul(Lv, X, Lv.T); const { inv, T } = Lv; for (let i = 0; i < 3 * Lv.nn; i++) { const w = OM * inv[i]; if (!w) continue; for (let j = 0, t = i * P; j < P; j++, t++) X[t] += w * (B[t] - T[t]); } };
  const vcycle = (l, B, X) => {
    const Lv = levels[l]; if (l === levels.length - 1) { coarseSolve(B, X); return; }
    const { inv, Rr, T, Pc, Pw } = Lv, n3 = 3 * Lv.nn, C = levels[l + 1];
    for (let i = 0; i < n3; i++) { const w = OM * inv[i]; for (let j = 0, t = i * P; j < P; j++, t++) X[t] = w * B[t]; }
    smooth(Lv, B, X);
    Kmul(Lv, X, T); for (let t = 0; t < n3 * P; t++) Rr[t] = B[t] - T[t];
    C.B.fill(0);
    for (let n = 0; n < Lv.nn; n++) for (let e = 0; e < 8; e++) { const I = Pc[n * 8 + e]; if (I < 0) break; const w = Pw[n * 8 + e];
      for (let d = 0; d < 3; d++) { const f0 = (3 * n + d) * P, c0 = (3 * I + d) * P; for (let j = 0; j < P; j++) C.B[c0 + j] += w * Rr[f0 + j]; } }
    vcycle(l + 1, C.B, C.X);
    for (let n = 0; n < Lv.nn; n++) for (let e = 0; e < 8; e++) { const I = Pc[n * 8 + e]; if (I < 0) break; const w = Pw[n * 8 + e];
      for (let d = 0; d < 3; d++) { if (!inv[3 * n + d]) continue; const f0 = (3 * n + d) * P, c0 = (3 * I + d) * P; for (let j = 0; j < P; j++) X[f0 + j] += w * C.X[c0 + j]; } }
    smooth(Lv, B, X); smooth(Lv, B, X);
  };
  const L0 = levels[0], N = ndof * P;
  const R = new Float64Array(N), Z = new Float64Array(N), Pv = new Float64Array(N), AP = new Float64Array(N);
  let cgTotal = 0;
  // 블록 PCG: K X = B (X는 초기값을 받아 덮어씀), 열마다 따로 수렴, 전처리 = V-사이클
  const pcg = (B, X, tol, maxIt) => {
    Kmul(L0, X, AP);
    const rz = new Float64Array(P), bn = new Float64Array(P), on = new Uint8Array(P).fill(1);
    for (let i = 0; i < N; i++) { R[i] = free[(i / P) | 0] ? B[i] - AP[i] : 0; bn[i % P] += B[i] * B[i]; }
    vcycle(0, R, Z); Pv.set(Z);
    for (let i = 0; i < N; i++) rz[i % P] += R[i] * Z[i];
    for (let j = 0; j < P; j++) bn[j] = Math.sqrt(bn[j]) || 1;
    const pAp = new Float64Array(P), rr = new Float64Array(P), al = new Float64Array(P), rz2 = new Float64Array(P);
    let it = 0;
    for (; it < maxIt; it++) {
      Kmul(L0, Pv, AP); pAp.fill(0);
      for (let i = 0; i < N; i++) pAp[i % P] += Pv[i] * AP[i];
      for (let j = 0; j < P; j++) al[j] = on[j] && pAp[j] > 0 ? rz[j] / pAp[j] : 0;
      rr.fill(0);
      for (let i = 0; i < N; i++) { const j = i % P; X[i] += al[j] * Pv[i]; R[i] -= al[j] * AP[i]; rr[j] += R[i] * R[i]; }
      let any = 0; for (let j = 0; j < P; j++) { if (on[j] && (Math.sqrt(rr[j]) / bn[j] < tol || !(pAp[j] > 0))) on[j] = 0; any |= on[j]; }
      if (!any) { it++; break; }
      vcycle(0, R, Z); rz2.fill(0);
      for (let i = 0; i < N; i++) rz2[i % P] += R[i] * Z[i];
      for (let j = 0; j < P; j++) { const be = on[j] && rz[j] ? rz2[j] / rz[j] : 0; rz[j] = rz2[j]; al[j] = be; }
      for (let i = 0; i < N; i++) { const j = i % P; Pv[i] = on[j] ? Z[i] + al[j] * Pv[i] : 0; }
    }
    cgTotal += it; return it;
  };
  // 작은 대칭 행렬 고유값 (자코비 회전) — A(n×n, 행 우선) → {w, V(열 = 고유 벡터)}
  const jacobiEig = (A, n) => {
    const V = new Float64Array(n * n); for (let i = 0; i < n; i++) V[i * n + i] = 1;
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0, tot = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = A[i * n + j] ** 2; tot += v; if (i !== j) off += v; }
      if (off <= 1e-30 * tot) break;
      for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q]; if (Math.abs(apq) < 1e-300) continue;
        const th = (A[q * n + q] - A[p * n + p]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = A[k * n + p], akq = A[k * n + q]; A[k * n + p] = c * akp - s * akq; A[k * n + q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = A[p * n + k], aqk = A[q * n + k]; A[p * n + k] = c * apk - s * aqk; A[q * n + k] = s * apk + c * aqk; }
        for (let k = 0; k < n; k++) { const vkp = V[k * n + p], vkq = V[k * n + q]; V[k * n + p] = c * vkp - s * vkq; V[k * n + q] = s * vkp + c * vkq; }
      }
    }
    return { w: Array.from({ length: n }, (_, i) => A[i * n + i]), V };
  };
  // 시작 벡터: 오른쪽 변 Y = 방향 X·Y·Z로 민 질량(무게로 처지는 모양) + 의사 난수
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5;
  const X = new Float64Array(N), Y = new Float64Array(N), Xb = new Float64Array(N);
  for (let i = 0; i < ndof; i++) for (let j = 0; j < P; j++) Y[i * P + j] = free[i] ? (buck ? 1 : md[i]) * (j < 3 ? (i % 3 === j ? 1 : 0) : rnd()) : 0;
  projB(Y);
  const GX = buck ? new Float64Array(N) : null;
  const maxIt = Math.min(20000, 4 * Math.cbrt(ndof) * 40 + 500), lamOld = new Float64Array(P).fill(0);
  let lam = new Float64Array(P), outer = 0, conv = false;
  for (outer = 1; outer <= 60; outer++) {
    if (outer > 1) for (let j = 0; j < P; j++) { const s = buck ? lam[j] : lam[j] > 0 ? 1 / lam[j] : 0; for (let i = 0; i < ndof; i++) Xb[i * P + j] = X[i * P + j] * s; }
    const nIt = pcg(Y, Xb, outer === 1 ? 1e-6 : 1e-8, maxIt); if (inp.dbg) inp.dbg(outer, nIt);
    // 축소 행렬: Kr = X̄ᵀ Y (K X̄ ≈ Y), Mr = X̄ᵀ M X̄ — 좌굴이면 Mr = X̄ᵀ G X̄ 이고 둘의 자리를 바꿈(콜레스키는 늘 양의 정부호인 K 쪽)
    let Kr = new Float64Array(P * P), Mr = new Float64Array(P * P);
    if (buck) {
      // 좌굴: G가 거의 0인 쪽(응력이 없는 부분)의 열은 아주 작아져 리츠 행렬이 특이해지므로, 열마다 크기를 맞추고(0이면 난수로 바꿈) Y = K X̄를 정확히 다시 구함
      const nr = new Float64Array(P); for (let i = 0; i < N; i++) nr[i % P] += Xb[i] * Xb[i];
      const top = Math.max(...nr);
      for (let j = 0; j < P; j++) { const z = !(nr[j] > 1e-24 * top); const k = z ? 0 : 1 / Math.sqrt(nr[j]); for (let i = 0; i < ndof; i++) Xb[i * P + j] = free[i] ? (z ? rnd() : Xb[i * P + j] * k) : 0; }
      projB(Xb); Kmul(L0, Xb, Y); Gmul(Xb, GX);
    }
    for (let i = 0; i < ndof; i++) { if (!free[i]) continue; const o = i * P, mi = md[i];
      for (let a = 0; a < P; a++) { const xa = Xb[o + a]; if (!xa) continue; for (let b = a; b < P; b++) { Kr[a * P + b] += xa * Y[o + b]; Mr[a * P + b] += xa * (buck ? GX[o + b] : mi * Xb[o + b]); } } }
    if (buck) { const t = Kr; Kr = Mr; Mr = t; }
    // 위 삼각만 계산했으므로 대칭으로 채움 (Y는 K X̄의 근사라 그대로 두면 살짝 비대칭)
    for (let a = 0; a < P; a++) for (let b = 0; b < a; b++) { Kr[a * P + b] = Kr[b * P + a]; Mr[a * P + b] = Mr[b * P + a]; }
    // Mr = L Lᵀ (콜레스키)
    const L = new Float64Array(P * P);
    for (let a = 0; a < P; a++) for (let b = 0; b <= a; b++) {
      let s = Mr[a * P + b]; for (let k = 0; k < b; k++) s -= L[a * P + k] * L[b * P + k];
      if (a === b) { if (!(s > 0)) throw new Error('고유 벡터 계산이 불안정합니다 — 격자를 바꿔 보세요'); L[a * P + a] = Math.sqrt(s); } else L[a * P + b] = s / L[b * P + b];
    }
    // C = L⁻¹ Kr L⁻ᵀ
    const T = new Float64Array(P * P), C = new Float64Array(P * P);
    for (let c = 0; c < P; c++) for (let a = 0; a < P; a++) { let s = Kr[a * P + c]; for (let k = 0; k < a; k++) s -= L[a * P + k] * T[k * P + c]; T[a * P + c] = s / L[a * P + a]; }
    for (let r = 0; r < P; r++) for (let a = 0; a < P; a++) { let s = T[r * P + a]; for (let k = 0; k < a; k++) s -= L[a * P + k] * C[r * P + k]; C[r * P + a] = s / L[a * P + a]; }
    for (let a = 0; a < P; a++) for (let b = a + 1; b < P; b++) { const v = (C[a * P + b] + C[b * P + a]) / 2; C[a * P + b] = C[b * P + a] = v; }
    const { w, V } = jacobiEig(C, P), ord = w.map((v, i) => i).sort((a, b) => buck ? w[b] - w[a] : w[a] - w[b]);
    // Q = L⁻ᵀ V (정렬한 순서)
    const Q = new Float64Array(P * P);
    for (let jj = 0; jj < P; jj++) { const j = ord[jj]; for (let a = P - 1; a >= 0; a--) { let s = V[a * P + j]; for (let k = a + 1; k < P; k++) s -= L[k * P + a] * Q[k * P + jj]; Q[a * P + jj] = s / L[a * P + a]; } }
    lam = Float64Array.from(ord.map(i => w[i]));
    // X = X̄ Q, Y = M X
    for (let i = 0; i < ndof; i++) { const o = i * P; for (let jj = 0; jj < P; jj++) { let s = 0; for (let a = 0; a < P; a++) s += Xb[o + a] * Q[a * P + jj]; X[o + jj] = free[i] ? s : 0; Y[o + jj] = X[o + jj] * md[i]; } }
    if (buck) Gmul(X, Y);
    const big = Math.max(1e-300, Math.abs(lam[0]));
    let worst = 0; for (let j = 0; j < nMode; j++) worst = Math.max(worst, Math.abs(lam[j] - lamOld[j]) / Math.max(buck ? 1e-9 * big : 1e-30, Math.abs(lam[j])));
    lamOld.set(lam);
    progress(outer, worst, Array.from(lam.slice(0, nMode)).map(v => buck ? (v > 0 ? 1 / v : Infinity) : Math.sqrt(Math.max(0, v)) / (2 * Math.PI)));
    if (outer > 2 && worst < 1e-6) { conv = true; break; }
  }
  // 같은 주파수 쌍(정사각 단면 보의 두 굽힘처럼)은 두 벡터가 아무 방향으로나 섞여 나오므로, 유효 질량이 가장 큰 축에 맞춰 돌려 놓음
  const gam = j => { const g = [0, 0, 0]; for (let i = 0; i < ndof; i++) g[i % 3] += X[i * P + j] * md[i]; return g; };
  for (let j = 0; j + 1 < nMode && !buck; j++) {
    if (Math.abs(lam[j + 1] - lam[j]) > 1e-3 * Math.abs(lam[j])) continue;
    const ga = gam(j), gb = gam(j + 1); let d = 0; for (let q = 1; q < 3; q++) if (ga[q] ** 2 + gb[q] ** 2 > ga[d] ** 2 + gb[d] ** 2) d = q;
    const th = Math.atan2(gb[d], ga[d]), c = Math.cos(th), s = Math.sin(th);
    for (let i = 0; i < ndof; i++) { const a = X[i * P + j], b = X[i * P + j + 1]; X[i * P + j] = c * a + s * b; X[i * P + j + 1] = -s * a + c * b; }
    j++;
  }
  // 결과: 모드마다 격자 절점 변위(최대 1로 맞춤), 주파수, 방향별 유효 질량 비율
  const freqs = [], eff = [], U = [];
  for (let j = 0; j < nMode; j++) {
    let mx = 0, at = 0; for (let n = 0; n < nn; n++) { const d = Math.hypot(X[3 * n * P + j], X[(3 * n + 1) * P + j], X[(3 * n + 2) * P + j]); if (d > mx) { mx = d; at = n; } }
    const big = [0, 1, 2].reduce((b, d) => Math.abs(X[(3 * at + d) * P + j]) > Math.abs(X[(3 * at + b) * P + j]) ? d : b, 0), sgn = X[(3 * at + big) * P + j] < 0 ? -1 : 1;
    const G = new Float32Array(map.length * 3), k = mx ? sgn / mx : 0;
    for (let g = 0; g < map.length; g++) { const m = map[g]; if (m >= 0) for (let d = 0; d < 3; d++) G[3 * g + d] = X[(3 * m + d) * P + j] * k; }
    // X는 M에 대해 정규화되어 있음(φᵀMφ = 1) → 유효 질량 = (φᵀ M r)²
    const ef = gam(j);
    if (buck) { if (!(lam[j] > 0)) break; freqs.push(1 / lam[j]); U.push(G); continue; }
    eff.push(ef.map(v => v * v / mass)); freqs.push(Math.sqrt(Math.max(0, lam[j])) / (2 * Math.PI)); U.push(G);
  }
  if (buck) { if (!freqs.length) throw new Error('압축 응력이 없어 좌굴하지 않습니다 — 하중이 부재를 누르도록(압축) 방향을 바꿔 보세요'); return { buckle: true, factors: freqs, U, map, ne, nn, outer, cg: cgTotal, conv }; }
  return { modal: true, freqs, eff, U, map, mass, ne, nn, outer, cg: cgTotal, conv };
}

// ---------------------------------------------------------------- 선형 좌굴
// 정적 풀이(같은 고정면·하중·열 하중)로 응력을 구한 뒤 modalMain의 좌굴 갈래로 하중 배수 λ(임계 하중 = λ × 건 하중)와 좌굴 모양
function buckleMain(inp, progress) {
  const st = solverMain(inp, (it, res) => progress(0, res));
  const out = modalMain(Object.assign({}, inp, { buck: true, Ug: st.U, modal: false }), (it, res, f) => progress(it, res, f));
  out.st = { maxVm: st.maxVm, maxU: st.maxU, it: st.it, maxR: st.maxR, maxK: st.maxK, rN: st.rN, rV: st.rV };
  return out;
}

// ---------------------------------------------------------------- 주파수 응답 (사인파로 흔드는 힘에 대한 정상 상태 진폭)
// M ü + C u̇ + K u = f·cos(ωt), 모드마다 감쇠비 ζ. 정적 풀이 u_s + 모드 중첩 + 정적 보정(모드 가속도법):
//   u(ω) = u_s + Σ φ_j c_j (H_j − 1),  H_j = 1 / (1 − r² + 2iζr), r = ω/ω_j,  c_j = φ_jᵀ M u_s / φ_jᵀ M φ_j  (= φ_jᵀ f / ω_j² m_j, K φ = ω² M φ이므로)
// 구하지 않은 높은 모드도 정적 몫은 u_s에 들어 있어 0 Hz에서 정적 처짐과 똑같음. 뒤의 계산(harmCurve 등)은 풀이 없이 감쇠·주파수만 바꿔 다시 할 수 있음
function harmMain(inp, progress) {
  const st = solverMain(inp, (it, res) => progress(0, res));
  const md = modalMain(Object.assign({}, inp, { harm: false, modal: true }), (it, res, f) => progress(it, res, f));
  const { nx, ny, nz, solid, mat, rhos } = inp, nx1 = nx + 1, ny1 = ny + 1, map = md.map, m = new Float64Array(map.length), ve = inp.hx * inp.hy * inp.hz / 8;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + nx * (j + ny * k); if (!solid[cell]) continue; const w = rhos[mat ? Math.min(rhos.length - 1, Math.max(0, mat[cell] - 1)) : 0] * ve;
    for (let c = 0; c < 8; c++) m[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))] += w;
  }
  const us = st.U, c = md.U.map(F => { let a = 0, b = 0; for (let g = 0; g < m.length; g++) { if (!m[g]) continue; for (let d = 0; d < 3; d++) { const v = F[3 * g + d]; a += m[g] * v * us[3 * g + d]; b += m[g] * v * v; } } return b ? a / b : 0; });
  return { harm: true, us, U: md.U, freqs: md.freqs, c, map, mass: md.mass, ne: md.ne, nn: md.nn, outer: md.outer, cg: md.cg, conv: md.conv, st: { maxVm: st.maxVm, maxU: st.maxU, maxR: st.maxR, rN: st.rN, rV: st.rV } };
}
// 모드마다 c_j (H_j − 1)의 [실수, 허수]
export const harmCoef = (R, f, z) => R.freqs.map((fj, j) => { const r = f / fj, a = 1 - r * r, b = 2 * z * r, q = a * a + b * b; return [R.c[j] * (a / q - 1), -R.c[j] * b / q]; });
// 한 점이 타원을 그리며 흔들릴 때 가장 멀리 간 거리(타원의 긴 반지름)
export const harmAmp = (a, b, c, x, y, z) => { const A = a * a + b * b + c * c, B = x * x + y * y + z * z, C = a * x + b * y + c * z; return Math.sqrt((A + B) / 2 + Math.sqrt((A - B) ** 2 / 4 + C * C)); };
// 정적 값과 모드 값(점마다 3개씩)을 합쳐 {re, im}
export function harmSum(us, U, C) {
  const re = Float32Array.from(us), im = new Float32Array(us.length);
  U.forEach((F, j) => { const [a, b] = C[j]; for (let i = 0; i < re.length; i++) { re[i] += a * F[i]; im[i] += b * F[i]; } });
  return { re, im };
}
// 주파수마다 가장 크게 흔들리는 절점의 진폭
export function harmCurve(R, fs, z) {
  if (!R.pk) { const ids = []; for (let g = 0; g < R.map.length; g++) if (R.map[g] >= 0) ids.push(g); const take = F => { const o = new Float64Array(ids.length * 3); ids.forEach((g, i) => { for (let d = 0; d < 3; d++) o[3 * i + d] = F[3 * g + d]; }); return o; }; R.pk = { ids, us: take(R.us), U: R.U.map(take) }; }
  const { ids, us, U } = R.pk, n = U.length, amp = new Float64Array(fs.length), at = new Int32Array(fs.length), v = new Float64Array(6);
  fs.forEach((f, k) => {
    const C = harmCoef(R, f, z); let best = -1, bi = 0;
    for (let i = 0; i < ids.length; i++) {
      for (let d = 0; d < 3; d++) { const o = 3 * i + d; let a = us[o], b = 0; for (let j = 0; j < n; j++) { const q = U[j][o]; a += C[j][0] * q; b += C[j][1] * q; } v[d] = a; v[3 + d] = b; }
      const w = harmAmp(v[0], v[1], v[2], v[3], v[4], v[5]); if (w > best) { best = w; bi = i; }
    }
    amp[k] = best; at[k] = ids[bi];
  });
  return { amp, at };
}
// 그 주파수에서 한 번 흔들리는 동안 절점마다 가장 큰 폰 미제스 응력. 폰 미제스²은 cos·sin의 이차식이라 위상 0°·90°·45°의 세 값이면 최댓값이 나옴
export function harmStress(inp, R, f, z) {
  const { re, im } = harmSum(R.us, R.U, harmCoef(R, f, z)), run = (a, b) => solverMain(Object.assign({}, inp, { als: null, given: re.map((v, i) => a * v + b * im[i]) }), () => {});
  const A = run(1, 0), B = run(0, 1), D = run(Math.SQRT1_2, -Math.SQRT1_2), nm = A.nm, top = (a, b, d) => { a *= a; b *= b; const q = 2 * d * d - a - b; return Math.sqrt((a + b) / 2 + Math.sqrt((a - b) ** 2 + q * q) / 2); };
  const NVk = A.NVk.map((v, i) => top(v, B.NVk[i], D.NVk[i])), NV = A.NV.map((v, i) => top(v, B.NV[i], D.NV[i])), fx = new Uint8Array(A.map.length);
  for (const g of inp.fixed) fx[g] = 1; for (let i = 0; i < (inp.pin || []).length; i += 4) fx[inp.pin[i]] = 1;
  const maxK = new Array(nm).fill(0); let maxVm = 0, maxR = 0, at = -1;
  for (let g = 0; g < fx.length; g++) { const m = A.map[g]; if (m < 0 || fx[g]) continue; maxVm = Math.max(maxVm, NV[g]);
    for (let q = 0; q < nm; q++) if (A.cntk[m * nm + q]) { const v = NVk[m * nm + q]; maxK[q] = Math.max(maxK[q], v); if (v / A.sys[q] > maxR) { maxR = v / A.sys[q]; at = g; } } }
  return { map: A.map, nm, cntk: A.cntk, cnt: A.cnt, NVk, NV, U: A.U, maxVm, maxK, maxR, at };
}

// ---------------------------------------------------------------- 충격·시간 이력 (잠깐 걸렸다 사라지는 힘에 흔들리는 모양)
// 주파수 응답과 같은 풀이(harmMain: 정적 u_s + 모드)에서 시간만 따라감: u(t) = u_s g(t) + Σ φ_j c_j (d_j(t) − g(t)),
//   d̈ + 2ζω_j ḋ + ω_j² d = ω_j² g(t). 구하지 않은 높은 모드는 힘을 그대로 따라간다고 봄(정적 몫). g는 0 ~ 1의 펄스
// 펄스 모양: half 반사인 · tri 삼각 · rect 사각 · saw 톱니(끝에서 가장 큼) · step 갑자기 걸고 그대로 · ramp 서서히 걸고 그대로. side < 0 = 끊기는 곳의 왼쪽 값
export function shockPulse(shape, td, t, side = 1) {
  if (t < 0 || (t === 0 && side < 0)) return 0;
  const u = t / td, on = side < 0 ? u <= 1 : u < 1;
  return shape === 'half' ? (u < 1 ? Math.sin(Math.PI * u) : 0) : shape === 'tri' ? (u < 1 ? 1 - Math.abs(2 * u - 1) : 0) : shape === 'rect' ? (on ? 1 : 0) : shape === 'saw' ? (on ? u : 0) : shape === 'ramp' ? Math.min(1, u) : 1;
}
// 시각 눈금: 펄스 동안은 촘촘히(끝과 가운데가 눈금에 놓임), 그 뒤는 가장 높은 모드 주기의 1/24 (많으면 성기게)
export function shockTimes(freqs, td, total) {
  const dt = Math.min(1 / Math.max(...freqs) / 24, td / 48), n1 = 2 * Math.min(1000, Math.max(16, Math.ceil(td / dt / 2))), n2 = total > td ? Math.min(8000, Math.max(1, Math.ceil((total - td) / dt))) : 0, ts = new Float64Array(n1 + n2 + 1);
  for (let i = 1; i <= n1; i++) ts[i] = td * i / n1; for (let i = 1; i <= n2; i++) ts[n1 + i] = td + (total - td) * i / n2;
  return ts;
}
// 모드마다 d_j(t): 눈금 사이에서 g가 곧다고 보면 정확한 식 (감쇠비 z < 1). 반환 {g(왼쪽 값), D[모드][시각]}
export function shockModal(freqs, z, shape, td, ts) {
  const n = ts.length, g = new Float64Array(n), D = freqs.map(() => new Float64Array(n)); for (let k = 1; k < n; k++) g[k] = shockPulse(shape, td, ts[k], -1);
  freqs.forEach((f, j) => {
    const w = 2 * Math.PI * f, wd = w * Math.sqrt(1 - z * z), d = D[j]; let x = 0, v = 0;
    for (let k = 0; k < n - 1; k++) {
      const h = ts[k + 1] - ts[k], p0 = shockPulse(shape, td, ts[k], 1), p1 = g[k + 1], al = (p1 - p0) / h, A = x - p0 + 2 * z * al / w, B = (v + z * w * A - al) / wd, e = Math.exp(-z * w * h), c = Math.cos(wd * h), s = Math.sin(wd * h);
      x = p1 - 2 * z * al / w + e * (A * c + B * s); v = al + e * ((wd * B - z * w * A) * c - (z * w * B + wd * A) * s); d[k + 1] = x;
    }
  });
  return { g, D };
}
// 떨어뜨림 → 펄스: 높이 h(mm)에서 떨어진 속도 v = √(2Gh)가 펄스 동안 −e·v가 됨(e = 되튐). 펄스 넓이 = v(1 + e)에서 가장 큰 가속도가 정해짐
// 멈추는 시간 td(초) 또는 멈추는 거리 stop(mm)을 주면 나머지를 구함. 거리 = 속도가 0이 될 때까지 더 내려간 길이
const DROP_K = { half: 2 / Math.PI, tri: 0.5, rect: 1, saw: 0.5 }, DROP_G = 9806.65; // mm/s²
export function dropPulse(shape, h, e, { td, stop }) {
  const v = Math.sqrt(2 * DROP_G * h), K = DROP_K[shape], A = u => shape === 'half' ? (1 - Math.cos(Math.PI * u)) / 2 : shape === 'tri' ? (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2) : shape === 'rect' ? u : u * u;
  let a = 0, b = 1; if (e > 0) for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if ((1 + e) * A(m) < 1) a = m; else b = m; } // 속도가 0이 되는 때
  let c = 0; const N = 400; for (let i = 0; i <= N; i++) c += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * (1 - (1 + e) * A(b * i / N)); c *= b / N / 3;
  if (stop != null) td = stop / (v * c);
  return { v, dv: v * (1 + e), td, g: v * (1 + e) / (K * td) / DROP_G, stop: v * td * c };
}
// 충격 응답 스펙트럼: 고유 진동수가 f인 1자유도계가 이 펄스를 받을 때의 최댓값(가만히 걸었을 때 = 1). ω²·상대 변위 기준(등가 정적 가속도)
// → 주파수마다 {max, prim: 펄스가 걸린 동안, res: 펄스가 끝난 뒤}
export function shockSpectrum(shape, z, td, fs) {
  return fs.map(f => {
    const S = new Set([0, td]), n1 = Math.min(2000, Math.max(64, Math.ceil(td * f * 32))); for (let i = 1; i < n1; i++) S.add(td * i / n1);
    for (const t0 of [0, td / 2]) for (let i = 1; i <= 64; i++) { const t = t0 + i / 32 / f; if (t < td) S.add(t); }
    for (let i = 1; i <= 96; i++) S.add(td + 1.5 * i / 96 / f);
    const ts = Float64Array.from(S).sort(), d = shockModal([f], z, shape, td, ts).D[0]; let prim = 0, res = 0;
    for (let k = 0; k < ts.length; k++) { const v = Math.abs(d[k]); if (ts[k] <= td) { if (v > prim) prim = v; } if (ts[k] >= td && v > res) res = v; }
    return { f, max: Math.max(prim, res), prim, res };
  });
}
// 시각 k의 [정적 몫, 모드 몫…]
export const shockCoef = (R, T, k) => [T.g[k], ...R.c.map((c, j) => c * (T.D[j][k] - T.g[k]))];
const shockPk = R => { if (!R.pk) { const ids = []; for (let g = 0; g < R.map.length; g++) if (R.map[g] >= 0) ids.push(g); const take = F => { const o = new Float64Array(ids.length * 3); ids.forEach((g, i) => { for (let d = 0; d < 3; d++) o[3 * i + d] = F[3 * g + d]; }); return o; }; R.pk = { ids, us: take(R.us), U: R.U.map(take) }; } return R.pk; };
// 시각마다 가장 많이 움직인 절점의 변위 크기
export function shockCurve(R, T, ks) {
  const { ids, us, U } = shockPk(R), amp = new Float64Array(ks.length), at = new Int32Array(ks.length), m = ids.length * 3, u = new Float64Array(m);
  ks.forEach((k, q) => {
    const C = shockCoef(R, T, k); for (let i = 0; i < m; i++) u[i] = C[0] * us[i]; U.forEach((F, j) => { const a = C[j + 1]; if (a) for (let i = 0; i < m; i++) u[i] += a * F[i]; });
    let best = -1, bi = 0; for (let i = 0; i < m; i += 3) { const w = u[i] * u[i] + u[i + 1] * u[i + 1] + u[i + 2] * u[i + 2]; if (w > best) { best = w; bi = i / 3; } }
    amp[q] = Math.sqrt(best); at[q] = ids[bi];
  });
  return { amp, at };
}
// 정적 변위와 모드마다 절점 응력 성분(막힌 절점 제외) — 응력은 변위에 선형이라 시각마다 겹치기만 하면 됨
export function shockBasis(inp, R) {
  const run = u => solverMain(Object.assign({}, inp, { als: null, given: u, comp: true }), () => {}), A = run(R.us), L = [A.NS, ...R.U.map(F => run(F).NS)], nm = A.nm, fx = new Uint8Array(A.map.length);
  for (const g of inp.fixed) fx[g] = 1; for (let i = 0; i < (inp.pin || []).length; i += 4) fx[inp.pin[i]] = 1;
  const qs = [], node = [], ys = []; for (let g = 0; g < fx.length; g++) { const m = A.map[g]; if (m < 0 || fx[g]) continue; for (let k = 0; k < nm; k++) if (A.cntk[m * nm + k]) { qs.push(m * nm + k); node.push(g); ys.push(A.sys[k]); } }
  return { S: L.map(F => { const o = new Float32Array(qs.length * 6); qs.forEach((q, i) => { for (let a = 0; a < 6; a++) o[6 * i + a] = F[6 * q + a]; }); return o; }), node: Int32Array.from(node), ys: Float32Array.from(ys) };
}
const vm6 = (s, o) => Math.sqrt(0.5 * ((s[o] - s[o + 1]) ** 2 + (s[o + 1] - s[o + 2]) ** 2 + (s[o + 2] - s[o]) ** 2) + 3 * (s[o + 3] ** 2 + s[o + 4] ** 2 + s[o + 5] ** 2));
// 시각마다 가장 큰 응력(MPa)과 항복 대비 비율. 절점이 많으면 "가장 클 수 있는 값"이 큰 8000곳만 봄
export function shockStressCurve(B, R, T, ks) {
  const nb = B.S.length, n = B.node.length, top = new Float64Array(nb); for (const k of ks) shockCoef(R, T, k).forEach((c, b) => { if (Math.abs(c) > top[b]) top[b] = Math.abs(c); });
  let ids = Array.from({ length: n }, (_, i) => i);
  if (n > 8000) { const bd = new Float64Array(n); for (let b = 0; b < nb; b++) if (top[b]) for (let i = 0; i < n; i++) bd[i] += top[b] * vm6(B.S[b], 6 * i) / B.ys[i]; ids.sort((x, y) => bd[y] - bd[x]); ids = ids.slice(0, 8000); }
  const m = ids.length, P = B.S.map(F => { const o = new Float64Array(m * 6); ids.forEach((i, j) => { for (let a = 0; a < 6; a++) o[6 * j + a] = F[6 * i + a]; }); return o; }), s = new Float64Array(m * 6), vm = new Float64Array(ks.length), ratio = new Float64Array(ks.length), at = new Int32Array(ks.length);
  ks.forEach((k, q) => {
    const C = shockCoef(R, T, k); s.fill(0); for (let b = 0; b < nb; b++) { const c = C[b], F = P[b]; if (c) for (let i = 0; i < s.length; i++) s[i] += c * F[i]; }
    let bv = 0, br = -1, bi = 0; for (let j = 0; j < m; j++) { const v = vm6(s, 6 * j), r = v / B.ys[ids[j]]; if (v > bv) bv = v; if (r > br) { br = r; bi = j; } }
    vm[q] = bv; ratio[q] = br; at[q] = B.node[ids[bi]];
  });
  return { vm, ratio, at };
}
// 그 시각의 폰 미제스 응력 (풀이 없이 변위에서)
export function shockStress(inp, R, T, k) {
  const C = shockCoef(R, T, k), u = Float32Array.from(R.us, v => C[0] * v); R.U.forEach((F, j) => { const a = C[j + 1]; for (let i = 0; i < u.length; i++) u[i] += a * F[i]; });
  const A = solverMain(Object.assign({}, inp, { als: null, given: u }), () => {}), nm = A.nm, fx = new Uint8Array(A.map.length);
  for (const g of inp.fixed) fx[g] = 1; for (let i = 0; i < (inp.pin || []).length; i += 4) fx[inp.pin[i]] = 1;
  const maxK = new Array(nm).fill(0); let maxVm = 0, maxR = 0, at = -1;
  for (let g = 0; g < fx.length; g++) { const m = A.map[g]; if (m < 0 || fx[g]) continue; maxVm = Math.max(maxVm, A.NV[g]);
    for (let q = 0; q < nm; q++) if (A.cntk[m * nm + q]) { const v = A.NVk[m * nm + q]; maxK[q] = Math.max(maxK[q], v); if (v / A.sys[q] > maxR) { maxR = v / A.sys[q]; at = g; } } }
  return { map: A.map, nm, cntk: A.cntk, cnt: A.cnt, NVk: A.NVk, NV: A.NV, U: A.U, maxVm, maxK, maxR, at };
}

// ---------------------------------------------------------------- 정상 상태 열전도 (스칼라 — 절점마다 온도 하나)
// 입력: 격자 + ks(재질마다 열전도율 W/mm·K) + fixed/fixT(고정 온도 절점·°C) + qNodes/qVals(절점 열 입력 W) + h(대류 계수 W/mm²·K, 0 = 없음)·tamb(주위 온도)
// 대류는 빈 칸(또는 격자 밖)과 맞닿은 칸 면마다(고정 온도·열 입력 면 제외) 넓이 × h를 네 꼭짓점에 1/4씩 (집중). 풀이 = 자코비 전처리 공액경사법
function thermalMain(inp, progress) {
  const { nx, ny, nz, hx, hy, hz, solid } = inp;
  const mat = inp.mat || null, ks = inp.ks, nm = ks.length, h = +inp.h || 0, Ta = +inp.tamb || 0;
  const sg = [-1, 1], gp = 1 / Math.sqrt(3), detJ = hx * hy * hz / 8, Ke = new Float64Array(64);
  for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) {
    const D = [];
    for (let c = 0; c < 8; c++) { const a = sg[c & 1], b = sg[(c >> 1) & 1], d = sg[(c >> 2) & 1]; D.push([a * (1 + b * eta) * (1 + d * ze) / 4 / hx, b * (1 + a * xi) * (1 + d * ze) / 4 / hy, d * (1 + a * xi) * (1 + b * eta) / 4 / hz]); }
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) Ke[a * 8 + b] += (D[a][0] * D[b][0] + D[a][1] * D[b][1] + D[a][2] * D[b][2]) * detJ;
  }
  const nx1 = nx + 1, ny1 = ny + 1, map = new Int32Array(nx1 * ny1 * (nz + 1)).fill(-1);
  let nn = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (solid[i + nx * (j + ny * k)])
    for (let c = 0; c < 8; c++) { const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1))); if (map[g] < 0) map[g] = nn++; }
  const KB = new Float64Array(nn * 27), NB = new Int32Array(nn * 27).fill(-1), cv = new Float64Array(nn), q = new Float64Array(nn), loc = new Int32Array(8);
  const isS = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && solid[i + nx * (j + ny * k)];
  // 고정 온도·열 입력 절점 4개로만 된 칸 면은 대류에서 뺌 (그 면은 방열판·히터에 닿아 있으므로)
  const bc = new Uint8Array(map.length); for (const g of inp.fixed || []) bc[g] = 1; for (const g of inp.qNodes || []) bc[g] = 1;
  let ne = 0, convA = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + nx * (j + ny * k); if (!solid[cell]) continue; ne++;
    const kk = ks[mat ? Math.min(nm - 1, Math.max(0, mat[cell] - 1)) : 0];
    for (let c = 0; c < 8; c++) loc[c] = map[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))];
    for (let c1 = 0; c1 < 8; c1++) for (let c2 = 0; c2 < 8; c2++) {
      const s = ((c2 & 1) - (c1 & 1) + 1) + 3 * (((c2 >> 1) & 1) - ((c1 >> 1) & 1) + 1) + 9 * (((c2 >> 2) & 1) - ((c1 >> 2) & 1) + 1);
      NB[loc[c1] * 27 + s] = loc[c2]; KB[loc[c1] * 27 + s] += kk * Ke[c1 * 8 + c2];
    }
    if (h > 0) for (let ax = 0; ax < 3; ax++) for (const sd of [0, 1]) {
      const di = ax === 0 ? 2 * sd - 1 : 0, dj = ax === 1 ? 2 * sd - 1 : 0, dk = ax === 2 ? 2 * sd - 1 : 0;
      if (isS(i + di, j + dj, k + dk)) continue;
      let all = true; for (let c = 0; c < 8; c++) if (((c >> ax) & 1) === sd && !bc[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))]) { all = false; break; }
      if (all) continue;
      const A = ax === 0 ? hy * hz : ax === 1 ? hx * hz : hx * hy; convA += A;
      for (let c = 0; c < 8; c++) if (((c >> ax) & 1) === sd) cv[loc[c]] += h * A / 4;
    }
  }
  const qN = inp.qNodes || [], qV = inp.qVals || [];
  for (let t = 0; t < qN.length; t++) { const m = map[qN[t]]; if (m >= 0) q[m] += qV[t]; }
  const fx = new Uint8Array(nn), T = new Float64Array(nn), fixed = inp.fixed || [], fT = inp.fixT || [];
  let tSum = 0, nf = 0;
  for (let t = 0; t < fixed.length; t++) { const m = map[fixed[t]]; if (m < 0) continue; fx[m] = 1; T[m] = fT[t]; tSum += fT[t]; nf++; }
  if (!inp.tr && !nf && !(h > 0)) throw new Error('온도를 정할 조건이 없습니다 — 고정 온도면을 고르거나 대류를 켜세요');
  const t0 = nf ? tSum / nf : Ta;
  for (let n = 0; n < nn; n++) if (!fx[n]) T[n] = t0;
  const inv = new Float64Array(nn);
  for (let n = 0; n < nn; n++) { const d = KB[n * 27 + 13] + cv[n]; inv[n] = !fx[n] && d > 0 ? 1 / d : 0; }
  // A x = (Kc + C) x
  const Amul = (X, Y) => {
    for (let n = 0; n < nn; n++) { let s = cv[n] * X[n]; const o = n * 27; for (let t = 0; t < 27; t++) { const m = NB[o + t]; if (m >= 0) s += KB[o + t] * X[m]; } Y[n] = s; }
  };
  if (inp.tr) return transient();
  // 과도(시간) 열전도: M dT/dt = b − A T. M = 절점마다 모은 열용량(ρc·부피/8 — 온도가 처음 범위 밖으로 튀지 않음), 시간 적분 = 2차 L-안정 SDIRK(γ = 1 − 1/√2),
  // 첫 간격만 뒤로 오일러 16번(처음에 온도가 갑자기 바뀌는 것을 눌러 줌). inp.rcs = 재질마다 ρc J/mm³·K,
  // inp.tr = {total 초(0 = 알아서: 끄는 시각 + 시정수 × 5), N 간격 수, T0 시작 온도, off 열 입력을 끄는 시각(0 = 계속), ground 온도 기준이 있는지}
  function transient() {
    const tr = inp.tr, N = tr.N, T0 = tr.T0, V8 = hx * hy * hz / 8, M = new Float64Array(nn), W = new Float64Array(nn);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cell = i + nx * (j + ny * k); if (!solid[cell]) continue;
      const rc = inp.rcs[mat ? Math.min(nm - 1, Math.max(0, mat[cell] - 1)) : 0];
      for (let c = 0; c < 8; c++) { const m = map[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))]; M[m] += rc * V8; W[m] += V8; }
    }
    const r = new Float64Array(nn), z = new Float64Array(nn), p = new Float64Array(nn), Ap = new Float64Array(nn), di = new Float64Array(nn), B = new Float64Array(nn), Y = new Float64Array(nn);
    let its = 0, worst = 0;
    // (m·M + g·A) x = B 를 고정 절점은 x = 0으로 두고 풂 (x = 처음 짐작)
    const cg = (x, m, g, tol, floor) => {
      Amul(x, Ap); let bb = 0, rz = 0, rr = 0;
      for (let n = 0; n < nn; n++) {
        if (fx[n]) { r[n] = z[n] = p[n] = di[n] = 0; x[n] = 0; continue; }
        di[n] = 1 / (m * M[n] + g * (KB[n * 27 + 13] + cv[n])); r[n] = B[n] - m * M[n] * x[n] - g * Ap[n]; z[n] = p[n] = di[n] * r[n]; bb += B[n] * B[n]; rr += r[n] * r[n]; rz += r[n] * z[n];
      }
      const lim = Math.max(tol * Math.sqrt(bb), floor); let i = 0;
      for (; i < 60000 && Math.sqrt(rr) > lim; i++) {
        Amul(p, Ap); let pq = 0; for (let n = 0; n < nn; n++) if (!fx[n]) { Ap[n] = m * M[n] * p[n] + g * Ap[n]; pq += p[n] * Ap[n]; }
        if (!(pq > 0)) break;
        const al = rz / pq; let r2 = 0; rr = 0;
        for (let n = 0; n < nn; n++) if (!fx[n]) { x[n] += al * p[n]; r[n] -= al * Ap[n]; z[n] = di[n] * r[n]; r2 += r[n] * z[n]; rr += r[n] * r[n]; }
        const be = r2 / rz; rz = r2; for (let n = 0; n < nn; n++) p[n] = z[n] + be * p[n];
      }
      its += i; if (bb > 0) worst = Math.max(worst, Math.sqrt(rr) / Math.max(Math.sqrt(bb), floor / tol));
      return x;
    };
    const rhs = (X, w) => { Amul(X, Y); for (let n = 0; n < nn; n++) B[n] = fx[n] ? 0 : w * q[n] + cv[n] * Ta - Y[n]; };
    const norm = () => { let a = 0; for (let n = 0; n < nn; n++) a += B[n] * B[n]; return Math.sqrt(a); };
    for (let n = 0; n < nn; n++) if (!fx[n]) T[n] = T0;
    const off = tr.off > 0 ? tr.off : 0, stat = X => { let hi = -Infinity, lo = Infinity, a = 0, w = 0, e = 0; for (let n = 0; n < nn; n++) { const v = X[n]; if (v > hi) hi = v; if (v < lo) lo = v; a += W[n] * v; w += W[n]; e += M[n] * (v - T0); } return [hi, lo, a / w, e]; };
    // 정상 상태(오래 둔 뒤)와 가장 느린 시정수 τ: A⁻¹M 거듭 곱하기, 레일리 몫
    let steady = null, tau = 0;
    if (tr.ground) {
      const far = w => { rhs(T, w); const x = cg(new Float64Array(nn), 0, 1, 1e-10, 0); for (let n = 0; n < nn; n++) x[n] += T[n]; return x; };
      let S = far(1), v = new Float64Array(nn), top = 0; for (let n = 0; n < nn; n++) if (!fx[n]) { v[n] = S[n] - T0; top = Math.max(top, Math.abs(v[n])); }
      if (!(top > 1e-9)) for (let n = 0; n < nn; n++) v[n] = fx[n] ? 0 : 1;
      if (off) S = far(0);
      steady = stat(S);
      for (let k = 0; k < 12; k++) {
        let nv = 0; for (let n = 0; n < nn; n++) { B[n] = fx[n] ? 0 : M[n] * v[n]; nv = Math.max(nv, Math.abs(v[n])); }
        if (!(nv > 0)) break;
        const u = cg(new Float64Array(nn), 0, 1, 1e-8, 0); let a = 0, b = 0; for (let n = 0; n < nn; n++) { a += u[n] * M[n] * u[n]; b += u[n] * M[n] * v[n]; }
        const t2 = a / b, done = Math.abs(t2 - tau) < 1e-4 * t2; tau = t2; v = u; let m = 0; for (let n = 0; n < nn; n++) m = Math.max(m, Math.abs(v[n])); for (let n = 0; n < nn; n++) v[n] /= m || 1;
        if (done) break;
      }
    }
    let total = +tr.total || 0;
    if (!(total > 0)) {
      if (!(tau > 0)) throw new Error('온도의 기준(고정 온도면·대류)이 없어 걸리는 시간을 알아서 정할 수 없습니다 — 계산할 시간을 넣으세요');
      const x = off + 5 * tau, un = x < 120 ? 1 : x < 7200 ? 60 : x < 172800 ? 3600 : 86400, y = x / un, e = Math.pow(10, Math.floor(Math.log10(y)));
      total = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(m => m * e >= y * (1 - 1e-9)) * e * un;
      if (off) total = off * N / Math.max(1, Math.floor(off * N / total)); // 끄는 순간이 시각 하나와 딱 맞게 (꼭대기 온도를 놓치지 않게)
    }
    const ht = total / N, ts = new Float64Array(N + 1), hi = new Float64Array(N + 1), lo = new Float64Array(N + 1), av = new Float64Array(N + 1), en = new Float64Array(N + 1), frames = new Float32Array((N + 1) * nn);
    const save = s => { ts[s] = s * ht; const a = stat(T); hi[s] = a[0]; lo[s] = a[1]; av[s] = a[2]; en[s] = a[3]; frames.set(T, s * nn); };
    const on = (a, b) => off ? Math.max(0, Math.min(b, off) - a) / (b - a) : 1; // 그 간격에서 열 입력이 켜져 있는 비율
    save(0);
    const gam = 1 - Math.SQRT1_2, k1 = new Float64Array(nn), k2 = new Float64Array(nn), X = new Float64Array(nn);
    rhs(T, 1); let big = norm(); const FL = () => 1e-10 * big, TOL = 1e-8;
    for (let s = 1; s <= N; s++) {
      const a = (s - 1) * ht;
      if (s === 1) for (let u = 0; u < 16; u++) { const d = ht / 16; rhs(T, on(a + u * d, a + (u + 1) * d)); cg(k1, 1, d, TOL, FL()); for (let n = 0; n < nn; n++) T[n] += d * k1[n]; }
      else for (const [d, w] of off > a + 1e-9 * ht && off < a + ht * (1 - 1e-9) ? [[off - a, 1], [a + ht - off, 0]] : [[ht, on(a, a + ht)]]) { // 끄는 시각이 간격 안이면 거기서 나눔
        rhs(T, w); big = Math.max(big, norm()); cg(k1, 1, gam * d, TOL, FL());
        for (let n = 0; n < nn; n++) { X[n] = T[n] + (1 - gam) * d * k1[n]; if (s === 2) k2[n] = k1[n]; }
        rhs(X, w); cg(k2, 1, gam * d, TOL, FL());
        for (let n = 0; n < nn; n++) T[n] += d * ((1 - gam) * k1[n] + gam * k2[n]);
      }
      save(s); progress(s, 0, N);
    }
    if (!(worst < 1e-5) || !isFinite(hi[N])) throw new Error('온도 계산이 수렴하지 않았습니다 — 조건(대류 계수·고정 온도)을 확인하세요');
    return { thermal: true, tr: true, map, frames, ts, hi, lo, av, en, total, tau, steady, off, T0, ne, nn, it: its, res: worst };
  }
  const R = new Float64Array(nn), Z = new Float64Array(nn), P = new Float64Array(nn), AP = new Float64Array(nn);
  Amul(T, AP);
  let bn = 0;
  for (let n = 0; n < nn; n++) { R[n] = fx[n] ? 0 : q[n] + cv[n] * Ta - AP[n]; bn += (q[n] + cv[n] * Ta) ** 2 + (fx[n] ? 0 : AP[n] ** 2); }
  bn = Math.sqrt(bn) || 1;
  let rz = 0; for (let n = 0; n < nn; n++) { Z[n] = inv[n] * R[n]; P[n] = Z[n]; rz += R[n] * Z[n]; }
  const maxIt = Math.min(60000, Math.max(2000, 60 * Math.cbrt(nn) * 10)), tol = inp.tol || 1e-10;
  let it = 0, res = 0;
  for (; it < maxIt; it++) {
    let rr = 0; for (let n = 0; n < nn; n++) rr += R[n] * R[n];
    res = Math.sqrt(rr) / bn; if (res < tol) break;
    Amul(P, AP); let pAp = 0; for (let n = 0; n < nn; n++) { if (fx[n]) AP[n] = 0; pAp += P[n] * AP[n]; }
    if (!(pAp > 0)) break;
    const al = rz / pAp; let rz2 = 0;
    for (let n = 0; n < nn; n++) { T[n] += al * P[n]; R[n] -= al * AP[n]; Z[n] = inv[n] * R[n]; rz2 += R[n] * Z[n]; }
    const be = rz2 / rz; rz = rz2;
    for (let n = 0; n < nn; n++) P[n] = Z[n] + be * P[n];
    if (it % 200 === 0) progress(it, res);
  }
  if (!(res < 1e-6)) throw new Error('온도 계산이 수렴하지 않았습니다 — 조건(대류 계수·고정 온도)을 확인하세요');
  // 고정 절점에서 들어오는 열(W, + = 고정면에서 바디로 들어옴) = (Kc T)ᵢ + cᵢ(Tᵢ − Ta) − qᵢ — 고정 절점 순서대로
  const react = new Float64Array(fixed.length);
  for (let t = 0; t < fixed.length; t++) {
    const m = map[fixed[t]]; if (m < 0) continue;
    let s = cv[m] * (T[m] - Ta) - q[m]; const o = m * 27; for (let u = 0; u < 27; u++) { const w = NB[o + u]; if (w >= 0) s += KB[o + u] * T[w]; }
    react[t] = s;
  }
  // 같은 절점이 고정 목록에 두 번 있으면 한 번만 셈 (앞의 것에)
  const seen = new Set(); for (let t = 0; t < fixed.length; t++) { if (seen.has(fixed[t])) react[t] = 0; seen.add(fixed[t]); }
  let qconv = 0, qin = 0, tmin = Infinity, tmax = -Infinity, at = -1, atMin = -1;
  for (let n = 0; n < nn; n++) { qconv += cv[n] * (T[n] - Ta); qin += q[n]; }
  const Tg = new Float32Array(map.length);
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m < 0) continue; const v = T[m]; Tg[g] = v; if (v > tmax) { tmax = v; at = g; } if (v < tmin) { tmin = v; atMin = g; } }
  return { thermal: true, T: Tg, map, tmin, tmax, at, atMin, react, qconv, qin, convA, ne, nn, it, res };
}

// ---------------------------------------------------------------- 위상 최적화 (SIMP 밀도법)
// 요소 밀도 ρ(0~1), E = E₀(εmin + ρᵖ(1 − εmin)), p = 3 — 컴플라이언스(fᵀu, 작을수록 단단함)를 줄이며 부피 = 목표 비율.
// 밀도 필터(반지름 rmin 칸, 원뿔 가중치) → 최적성 기준(OC) 갱신(이동 한계 0.2, η = 0.5, 라그랑주 승수 이분법).
// 고정·하중 절점에 닿은 칸은 늘 1(남김). 강성은 절점 27이웃 3×3 블록으로 매 반복 다시 조립, 자코비 PCG — 앞 반복 변위로 웜 스타트
function topoMain(inp, progress) {
  const { nx, ny, nz, hx, hy, hz, solid, fixed, loadNodes, loadVec } = inp;
  const mat = inp.mat || null, Es = inp.Es, nus = inp.nus, nm = Es.length;
  const vf = +inp.vf, maxLoop = Math.max(1, Math.min(200, inp.iters | 0 || 40)), pen = +inp.penal || 3, rmin = +inp.rmin || 1.5, EMIN = 1e-3;
  if (!(vf > 0 && vf < 1)) throw new Error('남길 부피는 1% ~ 99%여야 합니다');
  const sg = [-1, 1], gp = 1 / Math.sqrt(3), detJ = hx * hy * hz / 8;
  const hexKe = (E, nu) => {
    const lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu));
    const D = [[lam + 2 * mu, lam, lam, 0, 0, 0], [lam, lam + 2 * mu, lam, 0, 0, 0], [lam, lam, lam + 2 * mu, 0, 0, 0], [0, 0, 0, mu, 0, 0], [0, 0, 0, 0, mu, 0], [0, 0, 0, 0, 0, mu]];
    const Ke = new Float64Array(576);
    for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) {
      const B = Array.from({ length: 6 }, () => new Float64Array(24));
      for (let c = 0; c < 8; c++) {
        const a = sg[c & 1], b = sg[(c >> 1) & 1], d = sg[(c >> 2) & 1];
        const dx = a * (1 + b * eta) * (1 + d * ze) / 4 / hx, dy = b * (1 + a * xi) * (1 + d * ze) / 4 / hy, dz = d * (1 + a * xi) * (1 + b * eta) / 4 / hz;
        const o = 3 * c; B[0][o] = dx; B[1][o + 1] = dy; B[2][o + 2] = dz; B[3][o] = dy; B[3][o + 1] = dx; B[4][o + 1] = dz; B[4][o + 2] = dy; B[5][o] = dz; B[5][o + 2] = dx;
      }
      for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) { let s = 0; for (let k = 0; k < 6; k++) { let db = 0; for (let q = 0; q < 6; q++) db += D[k][q] * B[q][c]; s += B[k][r] * db; } Ke[r * 24 + c] += s * detJ; }
    }
    return Ke;
  };
  const Kes = Es.map((E, m) => hexKe(E, nus[m]));
  const nx1 = nx + 1, ny1 = ny + 1, map = new Int32Array(nx1 * ny1 * (nz + 1)).fill(-1), cellE = new Int32Array(nx * ny * nz).fill(-1);
  const EL = [], EM = [], EC = [];
  let nn = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cell = i + nx * (j + ny * k); if (!solid[cell]) continue;
    cellE[cell] = EC.length; EC.push(cell); EM.push(mat ? Math.min(nm - 1, Math.max(0, mat[cell] - 1)) : 0);
    for (let c = 0; c < 8; c++) { const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1))); if (map[g] < 0) map[g] = nn++; EL.push(map[g]); }
  }
  const ne = EC.length, ndof = 3 * nn, E8 = Int32Array.from(EL);
  // 이웃 블록 번호: 요소 안 두 절점의 상대 위치 (c1 → c2) → 27칸 중 하나
  const SL = new Int32Array(64); for (let c1 = 0; c1 < 8; c1++) for (let c2 = 0; c2 < 8; c2++) SL[c1 * 8 + c2] = ((c2 & 1) - (c1 & 1) + 1) + 3 * (((c2 >> 1) & 1) - ((c1 >> 1) & 1) + 1) + 9 * (((c2 >> 2) & 1) - ((c1 >> 2) & 1) + 1);
  const NB = new Int32Array(nn * 27).fill(-1);
  for (let e = 0; e < ne; e++) for (let c1 = 0; c1 < 8; c1++) for (let c2 = 0; c2 < 8; c2++) NB[E8[e * 8 + c1] * 27 + SL[c1 * 8 + c2]] = E8[e * 8 + c2];
  const free = new Uint8Array(ndof).fill(1), nflag = new Uint8Array(map.length);
  for (const g of fixed) { nflag[g] = 1; const m = map[g]; if (m >= 0) free[3 * m] = free[3 * m + 1] = free[3 * m + 2] = 0; }
  const f = new Float64Array(ndof);
  loadNodes.forEach((g, i) => { nflag[g] = 1; const m = map[g]; if (m >= 0) for (let d = 0; d < 3; d++) f[3 * m + d] += loadVec[3 * i + d]; });
  for (let i = 0; i < ndof; i++) if (!free[i]) f[i] = 0;
  const fn = Math.sqrt(f.reduce((s, v) => s + v * v, 0)) || 1;
  // 고정·하중 절점에 닿은 칸 = 늘 남김
  const pas = new Uint8Array(ne); let npas = 0;
  for (let e = 0; e < ne; e++) {
    const cell = EC[e], i = cell % nx, j = Math.floor(cell / nx) % ny, k = Math.floor(cell / (nx * ny));
    for (let c = 0; c < 8; c++) if (nflag[(i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)))]) { pas[e] = 1; npas++; break; }
  }
  if (npas >= vf * ne) throw new Error(`고정면·하중면에 닿은 칸만으로 ${Math.round(100 * npas / ne)}%라 목표 부피 ${Math.round(100 * vf)}%를 맞출 수 없습니다 — 남길 부피를 늘리거나 격자를 촘촘하게 하세요`);
  // 밀도 필터 (원뿔 가중치 rmin − 거리, 칸 단위 — 칸 크기가 거의 같으므로 가장 큰 변을 1로)
  const hm = Math.max(hx, hy, hz), sx = hx / hm, sy = hy / hm, sz = hz / hm, R = Math.ceil(rmin);
  const Hp = new Int32Array(ne + 1), Hi = [], Hw = [];
  for (let e = 0; e < ne; e++) {
    const cell = EC[e], i = cell % nx, j = Math.floor(cell / nx) % ny, k = Math.floor(cell / (nx * ny));
    for (let dk = -R; dk <= R; dk++) for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const a = i + di, b = j + dj, c = k + dk; if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue;
      const o = cellE[a + nx * (b + ny * c)]; if (o < 0) continue;
      const w = rmin - Math.hypot(di * sx, dj * sy, dk * sz); if (w > 0) { Hi.push(o); Hw.push(w); }
    }
    Hp[e + 1] = Hi.length;
  }
  const HI = Int32Array.from(Hi), HW = Float64Array.from(Hw), Hs = new Float64Array(ne);
  for (let e = 0; e < ne; e++) for (let t = Hp[e]; t < Hp[e + 1]; t++) Hs[e] += HW[t];
  const filt = (x, out) => { for (let e = 0; e < ne; e++) { if (pas[e]) { out[e] = 1; continue; } let s = 0; for (let t = Hp[e]; t < Hp[e + 1]; t++) s += HW[t] * x[HI[t]]; out[e] = s / Hs[e]; } };
  // 조립·풀이
  const KB = new Float64Array(nn * 243), diag = new Float64Array(ndof);
  const assemble = sc => {
    KB.fill(0);
    for (let e = 0; e < ne; e++) {
      const Ke = Kes[EM[e]], s = sc[e], o8 = e * 8;
      for (let c1 = 0; c1 < 8; c1++) { const n1 = E8[o8 + c1]; for (let c2 = 0; c2 < 8; c2++) { const o = (n1 * 27 + SL[c1 * 8 + c2]) * 9, ko = 3 * c1 * 24 + 3 * c2;
        KB[o] += s * Ke[ko]; KB[o + 1] += s * Ke[ko + 1]; KB[o + 2] += s * Ke[ko + 2]; KB[o + 3] += s * Ke[ko + 24]; KB[o + 4] += s * Ke[ko + 25]; KB[o + 5] += s * Ke[ko + 26]; KB[o + 6] += s * Ke[ko + 48]; KB[o + 7] += s * Ke[ko + 49]; KB[o + 8] += s * Ke[ko + 50]; } }
    }
    for (let n = 0; n < nn; n++) for (let d = 0; d < 3; d++) { const v = KB[(n * 27 + 13) * 9 + d * 4]; diag[3 * n + d] = free[3 * n + d] && v > 0 ? 1 / v : 0; }
  };
  const Kmul = (x, y) => {
    for (let n = 0; n < nn; n++) {
      let a = 0, b = 0, c = 0; const o27 = n * 27;
      for (let s = 0; s < 27; s++) { const m = NB[o27 + s]; if (m < 0) continue; const o = (o27 + s) * 9, x0 = x[3 * m], x1 = x[3 * m + 1], x2 = x[3 * m + 2];
        a += KB[o] * x0 + KB[o + 1] * x1 + KB[o + 2] * x2; b += KB[o + 3] * x0 + KB[o + 4] * x1 + KB[o + 5] * x2; c += KB[o + 6] * x0 + KB[o + 7] * x1 + KB[o + 8] * x2; }
      y[3 * n] = free[3 * n] ? a : 0; y[3 * n + 1] = free[3 * n + 1] ? b : 0; y[3 * n + 2] = free[3 * n + 2] ? c : 0;
    }
  };
  const r = new Float64Array(ndof), z = new Float64Array(ndof), p = new Float64Array(ndof), Ap = new Float64Array(ndof);
  let totIt = 0;
  const pcg = (u, tol, cap) => {
    Kmul(u, Ap); for (let i = 0; i < ndof; i++) r[i] = free[i] ? f[i] - Ap[i] : 0;
    let rz = 0; for (let i = 0; i < ndof; i++) { z[i] = diag[i] * r[i]; p[i] = z[i]; rz += r[i] * z[i]; }
    let it = 0, res = 1;
    for (; it < cap; it++) {
      let rr = 0; for (let i = 0; i < ndof; i++) rr += r[i] * r[i]; res = Math.sqrt(rr) / fn; if (res < tol) break;
      Kmul(p, Ap); let pAp = 0; for (let i = 0; i < ndof; i++) pAp += p[i] * Ap[i]; if (!(pAp > 0)) break;
      const al = rz / pAp; let rz2 = 0;
      for (let i = 0; i < ndof; i++) { u[i] += al * p[i]; r[i] -= al * Ap[i]; z[i] = diag[i] * r[i]; rz2 += r[i] * z[i]; }
      const be = rz2 / rz; rz = rz2; for (let i = 0; i < ndof; i++) p[i] = z[i] + be * p[i];
    }
    totIt += it; return res;
  };
  const cap = Math.min(20000, 4 * Math.cbrt(ndof) * 40 + 500);
  const ue = new Float64Array(24);
  // 요소마다 ueᵀ Ke ue (재질 E 포함, 밀도 배율 전)
  const energy = (u, ce) => {
    for (let e = 0; e < ne; e++) {
      const Ke = Kes[EM[e]], o8 = e * 8;
      for (let c = 0; c < 8; c++) { const m = 3 * E8[o8 + c]; ue[3 * c] = u[m]; ue[3 * c + 1] = u[m + 1]; ue[3 * c + 2] = u[m + 2]; }
      let s = 0; for (let a = 0; a < 24; a++) { let t = 0; const ra = a * 24; for (let b = 0; b < 24; b++) t += Ke[ra + b] * ue[b]; s += ue[a] * t; }
      ce[e] = s;
    }
  };
  const maxDisp = u => { let m = 0; for (let n = 0; n < nn; n++) { const d = Math.hypot(u[3 * n], u[3 * n + 1], u[3 * n + 2]); if (d > m) m = d; } return m; };
  const comp = u => { let c = 0; for (let i = 0; i < ndof; i++) c += f[i] * u[i]; return c; };
  // 기준: 꽉 찬 바디
  const sc = new Float64Array(ne).fill(1), u = new Float64Array(ndof);
  assemble(sc); let res0 = pcg(u, 1e-7, cap);
  const c0 = comp(u), u0 = maxDisp(u);
  if (!(c0 > 0) || !isFinite(c0)) throw new Error('꽉 찬 바디의 변형을 계산하지 못했습니다 — 고정면과 하중면을 확인하세요');
  // 처음 밀도: 남길 칸을 빼고 고르게
  const x = new Float64Array(ne), xP = new Float64Array(ne), xn = new Float64Array(ne), xt = new Float64Array(ne), ce = new Float64Array(ne), dc = new Float64Array(ne), dv = new Float64Array(ne), dcx = new Float64Array(ne), dvx = new Float64Array(ne);
  const xa = (vf * ne - npas) / (ne - npas);
  for (let e = 0; e < ne; e++) x[e] = pas[e] ? 1 : xa;
  filt(x, xP);
  const hist = [], vols = []; let change = 1, loop = 0, c = 0;
  const mean = a => { let s = 0; for (let e = 0; e < ne; e++) s += a[e]; return s / ne; };
  for (; loop < maxLoop; loop++) {
    for (let e = 0; e < ne; e++) sc[e] = EMIN + Math.pow(xP[e], pen) * (1 - EMIN);
    assemble(sc); pcg(u, loop < 3 ? 1e-6 : 1e-5, cap);
    energy(u, ce); c = 0;
    for (let e = 0; e < ne; e++) { c += sc[e] * ce[e]; dc[e] = pas[e] ? 0 : -pen * Math.pow(xP[e], pen - 1) * (1 - EMIN) * ce[e]; dv[e] = pas[e] ? 0 : 1; }
    hist.push(c); vols.push(mean(xP));
    // 필터 연쇄 법칙: ∂/∂xᵢ = Σⱼ Hⱼᵢ / Hsⱼ · ∂/∂x̃ⱼ (H는 대칭)
    for (let e = 0; e < ne; e++) { let a = 0, b = 0; for (let t = Hp[e]; t < Hp[e + 1]; t++) { const j = HI[t]; a += HW[t] * dc[j] / Hs[j]; b += HW[t] * dv[j] / Hs[j]; } dcx[e] = a; dvx[e] = b; }
    // OC 갱신 — 부피는 필터 뒤 밀도로 맞춤
    let l1 = 0, l2 = 1e9; const mv = 0.2;
    let dmax = 0; for (let e = 0; e < ne; e++) dmax = Math.max(dmax, -dcx[e]); l2 = Math.max(1e-30, dmax) * 1e3;
    for (let t = 0; t < 80 && (l2 - l1) / (l1 + l2) > 1e-5; t++) {
      const lm = 0.5 * (l1 + l2);
      for (let e = 0; e < ne; e++) {
        if (pas[e]) { xn[e] = 1; continue; }
        const be = Math.sqrt(Math.max(0, -dcx[e]) / (Math.max(1e-30, dvx[e]) * lm)), v = x[e] * be;
        xn[e] = Math.max(0, Math.max(x[e] - mv, Math.min(1, Math.min(x[e] + mv, v))));
      }
      filt(xn, xt);
      if (mean(xt) > vf) l1 = lm; else l2 = lm;
    }
    change = 0; for (let e = 0; e < ne; e++) { change = Math.max(change, Math.abs(xn[e] - x[e])); x[e] = xn[e]; }
    filt(x, xP);
    progress(loop + 1, c / c0, mean(xP), change);
    if (loop >= 5 && change < 0.01) { loop++; break; }
  }
  // 마지막 밀도로 한 번 더 풀어 결과 컴플라이언스·변위
  for (let e = 0; e < ne; e++) sc[e] = EMIN + Math.pow(xP[e], pen) * (1 - EMIN);
  assemble(sc); const resF = pcg(u, 1e-7, cap);
  const cF = comp(u), uF = maxDisp(u);
  let gray = 0; for (let e = 0; e < ne; e++) gray += 4 * xP[e] * (1 - xP[e]);
  const dens = new Float32Array(nx * ny * nz), pc = new Uint8Array(nx * ny * nz);
  for (let e = 0; e < ne; e++) { dens[EC[e]] = xP[e]; pc[EC[e]] = pas[e]; }
  return { topo: true, dens, pas: pc, hist, vols, c0, c: cF, u0, u: uF, vol: mean(xP), vf, loops: loop, change, gray: gray / ne, ne, nn, npas, it: totIt, res: Math.max(res0, resF) };
}

let worker = null;
function makeWorker() {
  // 정적 풀이(solverMain)와 모드 풀이(modalMain) 둘 다 — inp.modal로 고름. 큰 배열은 복사 없이 넘김
  const src = `const pinProj = ${pinProj.toString()};
const solverMain = ${solverMain.toString()};
const modalMain = ${modalMain.toString()};
const buckleMain = ${buckleMain.toString()};
const harmMain = ${harmMain.toString()};
const thermalMain = ${thermalMain.toString()};
const topoMain = ${topoMain.toString()};
const bufs = o => { const s = new Set(); for (const v of Object.values(o)) { if (v && v.buffer instanceof ArrayBuffer) s.add(v.buffer); else if (Array.isArray(v)) for (const w of v) if (w && w.buffer instanceof ArrayBuffer) s.add(w.buffer); } return [...s]; };
onmessage = ev => { try { const out = ev.data.topo ? topoMain(ev.data, (it, res, f, ch) => postMessage({ progress: true, it, res, f, ch })) : ev.data.thermal ? thermalMain(ev.data, (it, res, f) => postMessage({ progress: true, it, res, f })) : ev.data.harm ? harmMain(ev.data, (it, res, f) => postMessage({ progress: true, it, res, f })) : ev.data.buckle ? buckleMain(ev.data, (it, res, f) => postMessage({ progress: true, it, res, f })) : ev.data.modal ? modalMain(ev.data, (it, res, f) => postMessage({ progress: true, it, res, f })) : solverMain(ev.data, (it, res) => postMessage({ progress: true, it, res })); postMessage({ done: true, out }, bufs(out)); } catch (err) { postMessage({ error: String(err && err.message || err) }); } };`;
  return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
}
export function cancelSolve() { if (worker) { worker.terminate(); worker = null; } }
// 워커가 안 되는 환경이면 메인 스레드에서 계산
export { solverMain, modalMain, buckleMain, harmMain, thermalMain, topoMain };
export function solve(inp, onProgress) {
  return new Promise((resolve, reject) => {
    cancelSolve();
    try { worker = makeWorker(); } catch (_) { worker = null; }
    const main = inp.topo ? topoMain : inp.thermal ? thermalMain : inp.harm ? harmMain : inp.buckle ? buckleMain : inp.modal ? modalMain : solverMain;
    if (!worker) { setTimeout(() => { try { resolve(main(inp, onProgress)); } catch (e) { reject(e); } }, 30); return; }
    worker.onmessage = ev => {
      const d = ev.data;
      if (d.progress) onProgress(d.it, d.res, d.f, d.ch);
      else if (d.done) { worker.terminate(); worker = null; resolve(d.out); }
      else if (d.error) { worker.terminate(); worker = null; reject(new Error(d.error)); }
    };
    worker.onerror = e => { worker.terminate(); worker = null; try { resolve(main(inp, onProgress)); } catch (err) { reject(err); } e.preventDefault && e.preventDefault(); };
    worker.postMessage(inp);
  });
}

// ---------------------------------------------------------------- 결과를 바디 표면에
// 표면 꼭짓점 위치에서 절점 값(응력·변위)을 3선형 보간 (값 없는 절점은 빼고 가중 평균)
export function sampleField(G, R, p, mk) {
  const per = mk != null && R.NVk, nm = R.nm || 1;
  const fx = (p.x - G.origin.x) / G.hx, fy = (p.y - G.origin.y) / G.hy, fz = (p.z - G.origin.z) / G.hz;
  const i = Math.min(G.nx - 1, Math.max(0, Math.floor(fx))), j = Math.min(G.ny - 1, Math.max(0, Math.floor(fy))), k = Math.min(G.nz - 1, Math.max(0, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), ty = Math.min(1, Math.max(0, fy - j)), tz = Math.min(1, Math.max(0, fz - k));
  let w = 0, s = 0, ux = 0, uy = 0, uz = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = (c >> 2) & 1, g = nodeId(G, i + a, j + b, k + d);
    let v;
    if (per) { const m = R.map[g]; if (m < 0 || !R.cntk[m * nm + mk]) continue; v = R.NVk[m * nm + mk]; }
    else { if (!R.cnt[g]) continue; v = R.NV[g]; }
    const wt = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (d ? tz : 1 - tz) + 1e-6;
    w += wt; s += wt * v; ux += wt * R.U[3 * g]; uy += wt * R.U[3 * g + 1]; uz += wt * R.U[3 * g + 2];
  }
  if (!w) return null;
  return { vm: s / w, u: V3(ux / w, uy / w, uz / w) };
}
// 모드 모양처럼 절점 벡터만 있는 결과를 표면 점에서 3선형 보간 (map[g] < 0인 빈 절점은 뺌)
export function sampleVec(G, U, map, p) {
  const fx = (p.x - G.origin.x) / G.hx, fy = (p.y - G.origin.y) / G.hy, fz = (p.z - G.origin.z) / G.hz;
  const i = Math.min(G.nx - 1, Math.max(0, Math.floor(fx))), j = Math.min(G.ny - 1, Math.max(0, Math.floor(fy))), k = Math.min(G.nz - 1, Math.max(0, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), ty = Math.min(1, Math.max(0, fy - j)), tz = Math.min(1, Math.max(0, fz - k));
  let w = 0, ux = 0, uy = 0, uz = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = (c >> 2) & 1, g = nodeId(G, i + a, j + b, k + d); if (map[g] < 0) continue;
    const wt = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (d ? tz : 1 - tz) + 1e-6;
    w += wt; ux += wt * U[3 * g]; uy += wt * U[3 * g + 1]; uz += wt * U[3 * g + 2];
  }
  return w ? V3(ux / w, uy / w, uz / w) : null;
}
// 절점 스칼라(온도 등)를 표면 점에서 3선형 보간 (map[g] < 0인 빈 절점은 뺌)
export function sampleScalar(G, S, map, p) {
  const fx = (p.x - G.origin.x) / G.hx, fy = (p.y - G.origin.y) / G.hy, fz = (p.z - G.origin.z) / G.hz;
  const i = Math.min(G.nx - 1, Math.max(0, Math.floor(fx))), j = Math.min(G.ny - 1, Math.max(0, Math.floor(fy))), k = Math.min(G.nz - 1, Math.max(0, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), ty = Math.min(1, Math.max(0, fy - j)), tz = Math.min(1, Math.max(0, fz - k));
  let w = 0, s = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = (c >> 1) & 1, d = (c >> 2) & 1, g = nodeId(G, i + a, j + b, k + d); if (map[g] < 0) continue;
    const wt = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (d ? tz : 1 - tz) + 1e-6;
    w += wt; s += wt * S[g];
  }
  return w ? s / w : null;
}
// 파랑 → 청록 → 초록 → 노랑 → 빨강
export function heat(t) {
  t = Math.min(1, Math.max(0, t));
  const stops = [[0, [0.17, 0.33, 0.86]], [0.25, [0.1, 0.72, 0.85]], [0.5, [0.25, 0.78, 0.33]], [0.75, [0.98, 0.8, 0.15]], [1, [0.86, 0.15, 0.12]]];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [t0, a] = stops[i - 1], [t1, b] = stops[i], k = (t - t0) / (t1 - t0); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  return stops[4][1];
}
