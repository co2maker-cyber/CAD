// Draftline 구조 해석 (선형 정적 FEA) — 복셀(정육면체 8절점) 요소, 자코비 전처리 공액경사법, 웹 워커에서 계산
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 재질 역학 성질: E 탄성계수(MPa=N/mm²), nu 푸아송비, sy 항복(인장)강도 MPa — 대표값
export const MECH = {
  steel: { E: 200000, nu: 0.29, sy: 250, n: '구조용 강 (SS275 급)' },
  al: { E: 69000, nu: 0.33, sy: 275, n: '알루미늄 6061-T6' },
  brass: { E: 100000, nu: 0.34, sy: 200, n: '황동' },
  copper: { E: 117000, nu: 0.34, sy: 70, n: '구리 (어닐링)' },
  abs: { E: 2200, nu: 0.35, sy: 40, n: 'ABS' },
  pla: { E: 3500, nu: 0.36, sy: 50, n: 'PLA (3D 프린팅)' },
  wood: { E: 11000, nu: 0.3, sy: 40, n: '나무 (결 방향)' },
  ss: { E: 193000, nu: 0.29, sy: 215, n: '스테인리스강 (STS304)' },
  ti: { E: 114000, nu: 0.34, sy: 880, n: '티타늄 합금 (Ti-6Al-4V)' },
  nylon: { E: 2800, nu: 0.39, sy: 70, n: '나일론 (PA6)' },
  petg: { E: 2100, nu: 0.38, sy: 50, n: 'PETG (3D 프린팅)' },
  glass: { E: 70000, nu: 0.22, sy: 50, n: '유리 (인장 파괴)' },
  rubber: { E: 5, nu: 0.45, sy: 15, n: '고무' },
};

// ---------------------------------------------------------------- 복셀화
// 바디 메시를 한 변 h인 정육면체 격자로: 각 (x,y) 기둥마다 +Z 광선 한 번으로 안쪽 구간을 채움
export function voxelize(geom, target) { return voxelizeMulti([geom], target); }
// 여러 바디를 한 격자에: 칸마다 바디 번호(mat = 1부터, 0 = 빈 칸). 겹친 칸은 앞 바디가 가짐
export function voxelizeMulti(geoms, target) {
  const gs = geoms.map(g0 => { const g = g0.clone(); g.computeBoundingBox(); return g; });
  const bb = gs[0].boundingBox.clone(); gs.forEach(g => bb.union(g.boundingBox));
  const size = bb.getSize(V3());
  let vol = 0, thin = Infinity;
  for (const g of gs) {
    const a = g.attributes.position.array, sz = g.boundingBox.getSize(V3()); let v = 0;
    for (let i = 0; i < a.length; i += 9) v += (a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6])) / 6;
    vol += Math.abs(v) || sz.x * sz.y * sz.z; thin = Math.min(thin, sz.x, sz.y, sz.z);
  }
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

// ---------------------------------------------------------------- 풀이 (워커에서 실행 — 메인 스레드 대체용으로도 씀)
function solverMain(inp, progress) {
  const { nx, ny, nz, hx, hy, hz, solid, fixed, loadNodes, loadVec } = inp;
  // 재질: mat(칸마다 1부터의 번호)이 있으면 번호마다 Es·nus·sys, 없으면 E·nu 하나
  const mat = inp.mat || null, Es = inp.Es || [inp.E], nus = inp.nus || [inp.nu], sys = inp.sys || [inp.sy || 1], nm = Es.length;
  // 8절점 육면체 강성 (2×2×2 가우스), 국부 절점 순서: c → (c&1, c>>1&1, c>>2&1)
  const Dof = (E, nu) => { const lam = E * nu / ((1 + nu) * (1 - 2 * nu)), mu = E / (2 * (1 + nu));
    return [[lam + 2 * mu, lam, lam, 0, 0, 0], [lam, lam + 2 * mu, lam, 0, 0, 0], [lam, lam, lam + 2 * mu, 0, 0, 0], [0, 0, 0, mu, 0, 0], [0, 0, 0, 0, mu, 0], [0, 0, 0, 0, 0, mu]]; };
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
  const detJ = hx * hy * hz / 8, GB = [];
  for (const xi of [-gp, gp]) for (const eta of [-gp, gp]) for (const ze of [-gp, gp]) GB.push(Bat(xi, eta, ze));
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
  const f = new Float64Array(ndof);
  loadNodes.forEach((g, i) => { const m = map[g]; if (m >= 0) for (let d = 0; d < 3; d++) f[3 * m + d] += loadVec[3 * i + d]; });
  for (let i = 0; i < ndof; i++) if (!free[i]) f[i] = 0;
  const diag = new Float64Array(ndof);
  for (let e = 0; e < ne; e++) { const Ke = Kes[EM[e]]; for (let c = 0; c < 8; c++) { const m = EL[e * 8 + c]; for (let d = 0; d < 3; d++) diag[3 * m + d] += Ke[(3 * c + d) * 25]; } }
  const ue = new Float64Array(24), ye = new Float64Array(24);
  const Kmul = (x, y) => {
    y.fill(0);
    for (let e = 0; e < ne; e++) {
      const o = e * 8, Ke = Kes[EM[e]];
      for (let c = 0; c < 8; c++) { const m = 3 * EL[o + c]; ue[3 * c] = x[m]; ue[3 * c + 1] = x[m + 1]; ue[3 * c + 2] = x[m + 2]; }
      for (let r = 0; r < 24; r++) { let s = 0; const rr = r * 24; for (let c = 0; c < 24; c++) s += Ke[rr + c] * ue[c]; ye[r] = s; }
      for (let c = 0; c < 8; c++) { const m = 3 * EL[o + c]; y[m] += ye[3 * c]; y[m + 1] += ye[3 * c + 1]; y[m + 2] += ye[3 * c + 2]; }
    }
    for (let i = 0; i < ndof; i++) if (!free[i]) y[i] = 0;
  };
  // 자코비 전처리 공액경사법
  const u = new Float64Array(ndof), r = f.slice(), z = new Float64Array(ndof), p = new Float64Array(ndof), Ap = new Float64Array(ndof);
  for (let i = 0; i < ndof; i++) z[i] = free[i] && diag[i] ? r[i] / diag[i] : 0;
  p.set(z);
  let rz = 0; for (let i = 0; i < ndof; i++) rz += r[i] * z[i];
  const fn = Math.sqrt(f.reduce((s, v) => s + v * v, 0)) || 1, maxIt = Math.min(20000, 4 * Math.cbrt(ndof) * 40 + 500);
  let it = 0, res = 1;
  for (; it < maxIt; it++) {
    Kmul(p, Ap);
    let pAp = 0; for (let i = 0; i < ndof; i++) pAp += p[i] * Ap[i];
    if (!(pAp > 0)) break;
    const al = rz / pAp; let rr = 0;
    for (let i = 0; i < ndof; i++) { u[i] += al * p[i]; r[i] -= al * Ap[i]; rr += r[i] * r[i]; }
    res = Math.sqrt(rr) / fn;
    if (res < 1e-7) break;
    for (let i = 0; i < ndof; i++) z[i] = free[i] && diag[i] ? r[i] / diag[i] : 0;
    let rz2 = 0; for (let i = 0; i < ndof; i++) rz2 += r[i] * z[i];
    const be = rz2 / rz; rz = rz2;
    for (let i = 0; i < ndof; i++) p[i] = z[i] + be * p[i];
    if (it % 25 === 0) progress(it, res);
  }
  // 응력: 요소 꼭짓점 8곳에서 계산 → 절점마다 이웃 요소 값을 평균 (표면 섬유 응력을 잡기 위해 중심값 대신 꼭짓점값)
  const Bc = []; for (let c = 0; c < 8; c++) Bc.push(Bat(sg[c & 1], sg[(c >> 1) & 1], sg[(c >> 2) & 1]));
  const vonMises = (B, ue, D) => {
    const eps = new Float64Array(6); for (let a = 0; a < 6; a++) { let s = 0; for (let c = 0; c < 24; c++) s += B[a][c] * ue[c]; eps[a] = s; }
    const sig = new Float64Array(6); for (let a = 0; a < 6; a++) { let s = 0; for (let b = 0; b < 6; b++) s += D[a][b] * eps[b]; sig[a] = s; }
    const [sx, sy, sz, txy, tyz, tzx] = sig; return Math.sqrt(0.5 * ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2) + 3 * (txy * txy + tyz * tyz + tzx * tzx));
  };
  // 절점 값: 모든 요소 평균(NV) + 재질 번호별 평균(NVk — 서로 다른 재질이 만나는 경계에서 각 재질 쪽 응력을 따로 봄)
  const vm = new Float32Array(ne), NV = new Float32Array(map.length), cnt = new Uint16Array(map.length);
  const NVk = new Float32Array(nn * nm), cntk = new Uint16Array(nn * nm);
  let e2 = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!solid[i + nx * (j + ny * k)]) continue;
    const e = e2++, em = EM[e], D = Ds[em];
    for (let c = 0; c < 8; c++) { const m = 3 * EL[e * 8 + c]; ue[3 * c] = u[m]; ue[3 * c + 1] = u[m + 1]; ue[3 * c + 2] = u[m + 2]; }
    let acc = 0;
    for (let c = 0; c < 8; c++) {
      const v = vonMises(Bc[c], ue, D); acc += v; const g = (i + (c & 1)) + nx1 * ((j + ((c >> 1) & 1)) + ny1 * (k + ((c >> 2) & 1)));
      NV[g] += v; cnt[g]++; const q = map[g] * nm + em; NVk[q] += v; cntk[q]++;
    }
    vm[e] = acc / 8;
  }
  for (let g = 0; g < NV.length; g++) if (cnt[g]) NV[g] /= cnt[g];
  for (let q = 0; q < NVk.length; q++) if (cntk[q]) NVk[q] /= cntk[q];
  // 격자 절점별 변위 (전체 격자 크기 배열)
  const U = new Float32Array(map.length * 3);
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m >= 0) { U[3 * g] = u[3 * m]; U[3 * g + 1] = u[3 * m + 1]; U[3 * g + 2] = u[3 * m + 2]; } }
  // 최대 응력: 절점 평균값 중 최대 (고정면 바로 위 절점의 구속 특이 응력은 제외). 재질별 최대·항복 대비 비율도
  const fx = new Uint8Array(map.length); for (const g of fixed) fx[g] = 1;
  let maxVm = 0; for (let g = 0; g < NV.length; g++) if (cnt[g] && !fx[g] && NV[g] > maxVm) maxVm = NV[g];
  const maxK = new Float64Array(nm); let maxR = 0;
  for (let g = 0; g < map.length; g++) { const m = map[g]; if (m < 0 || fx[g]) continue;
    for (let q = 0; q < nm; q++) { const o = m * nm + q; if (!cntk[o]) continue; const v = NVk[o]; if (v > maxK[q]) maxK[q] = v; const r = v / sys[q]; if (r > maxR) maxR = r; } }
  let maxU = 0; for (let m = 0; m < nn; m++) { const d = Math.hypot(u[3 * m], u[3 * m + 1], u[3 * m + 2]); if (d > maxU) maxU = d; }
  return { U, NV, cnt, vm, maxVm, maxU, it, res, ne, nn, nm, map, NVk, cntk, maxK: Array.from(maxK), maxR, sys: Array.from(sys) };
}

let worker = null;
function makeWorker() {
  const src = `const solverMain = ${solverMain.toString()};
onmessage = ev => { try { const out = solverMain(ev.data, (it, res) => postMessage({ progress: true, it, res })); postMessage({ done: true, out }, [out.U.buffer, out.NV.buffer, out.vm.buffer, out.cnt.buffer, out.map.buffer, out.NVk.buffer, out.cntk.buffer]); } catch (err) { postMessage({ error: String(err && err.message || err) }); } };`;
  return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
}
export function cancelSolve() { if (worker) { worker.terminate(); worker = null; } }
// 워커가 안 되는 환경이면 메인 스레드에서 계산
export function solve(inp, onProgress) {
  return new Promise((resolve, reject) => {
    cancelSolve();
    try { worker = makeWorker(); } catch (_) { worker = null; }
    if (!worker) { setTimeout(() => { try { resolve(solverMain(inp, onProgress)); } catch (e) { reject(e); } }, 30); return; }
    worker.onmessage = ev => {
      const d = ev.data;
      if (d.progress) onProgress(d.it, d.res);
      else if (d.done) { worker.terminate(); worker = null; resolve(d.out); }
      else if (d.error) { worker.terminate(); worker = null; reject(new Error(d.error)); }
    };
    worker.onerror = e => { worker.terminate(); worker = null; try { resolve(solverMain(inp, onProgress)); } catch (err) { reject(err); } e.preventDefault && e.preventDefault(); };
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
// 파랑 → 청록 → 초록 → 노랑 → 빨강
export function heat(t) {
  t = Math.min(1, Math.max(0, t));
  const stops = [[0, [0.17, 0.33, 0.86]], [0.25, [0.1, 0.72, 0.85]], [0.5, [0.25, 0.78, 0.33]], [0.75, [0.98, 0.8, 0.15]], [1, [0.86, 0.15, 0.12]]];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [t0, a] = stops[i - 1], [t1, b] = stops[i], k = (t - t0) / (t1 - t0); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  return stops[4][1];
}
