// CNC 선반: 축 단면 윤곽(z, 반지름) → 단면·드릴·외경·내경·홈·절단 공구 경로와 G-code (화면·three.js와 무관한 계산만)
// 좌표: z = 0이 다듬은 앞면, 소재는 −z 쪽. h = 공구가 다가가는 쪽이 큰 높이(바깥 = 반지름, 안쪽 = −반지름)라 안팎을 같은 코드로 다룸.
// 공구 = 날끝 원(rn) + 왼쪽(척 쪽) 수직 날 + 오른쪽으로 a°로 물러나는 뒷날. 날끝 원 중심이 갈 수 있는 가장 낮은 높이 T(z)를
// 윤곽을 rn만큼 띄운 선·원호, 꼭짓점 원, 뒷날 직선의 위쪽 포락선으로 정확히 구하므로 직선은 직선, 원호는 원호로 나옴.
const D2R = Math.PI / 180, EPS = 1e-7;
export const TURN_INSERTS = { 80: 5, 55: 30, 35: 50 }; // 날 모양(꼭지각) → 뒷날이 물러나는 각 (절입각 95°·93°에 여유 2°)
export const TURN_BARS = [4, 5, 6, 8, 10, 12, 16, 20, 25, 32, 40];
// 미터 보통 나사 피치
export const TURN_PITCH = { 1.6: 0.35, 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 22: 2.5, 24: 3, 27: 3, 30: 3.5, 33: 3.5, 36: 4, 39: 4, 42: 4.5, 45: 4.5, 48: 5, 52: 5, 56: 5.5, 60: 5.5, 64: 6 };
const TIP = 59 * D2R, RAPID = 5000;

// ---- 윤곽 점 → 직선·원호 조각. 원호: 5점 이상이 한 원에 tol 안, 한 걸음 25° 이하·같은 방향
export function turnElems(P, tol = 0.002) {
  const Q = []; for (const p of P) { const q = Q[Q.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5) Q.push(p); }
  const A = []; for (let i = 0; i < Q.length; i++) { // 한 직선 위의 점 빼기
    A.push(Q[i]); while (A.length > 2) { const [a, b, c] = A.slice(-3), l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > 0 && Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l < 2e-4 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) A.splice(-2, 1); else break; }
  }
  const E = [], arc = (i, j) => {
    const [ax, ay] = A[i], [bx, by] = A[(i + j) >> 1], [cx, cy] = A[j], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-12) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy, u = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, v = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d, R = Math.hypot(ax - u, ay - v);
    if (!(R > 0.02 && R < 5000)) return null; let sg = 0; const Ls = [];
    for (let k = i; k < j; k++) {
      const p = A[k], q = A[k + 1], t = Math.atan2((p[0] - u) * (q[1] - v) - (p[1] - v) * (q[0] - u), (p[0] - u) * (q[0] - u) + (p[1] - v) * (q[1] - v)), l = Math.abs(t);
      if (Math.abs(Math.hypot(q[0] - u, q[1] - v) - R) > tol || l < 1e-9 || l > 25 * D2R || (sg && Math.sign(t) !== sg)) return null; sg = Math.sign(t); Ls.push(l);
    }
    const md = Ls.slice().sort((x, y) => x - y)[Ls.length >> 1]; if (Ls.some(l => l > 3 * md && R * (1 - Math.cos(l / 2)) > 0.01)) return null; // 긴 직선 변은 원호로 보지 않음
    return { k: 'A', a: A[i], b: A[j], c: [u, v], R, up: sg > 0 }; // z가 줄어드는 쪽으로 반시계 = 볼록(위로 솟음)
  };
  for (let i = 0; i < A.length - 1;) {
    let best = null, bj = i + 1; for (let j = i + 4, miss = 0; j < A.length && miss < 2; j++) { const g = arc(i, j); if (g) { best = g; bj = j; miss = 0; } else miss++; }
    if (best && Math.max(...[best.a, best.b].map(p => best.up ? best.c[1] - p[1] : p[1] - best.c[1])) > 1e-3) best = null; // z마다 높이가 하나인 원호만
    if (!best) bj = i + 1; E.push(best || { k: 'L', a: A[i], b: A[i + 1] }); i = bj;
  }
  return E;
}
const elH = (e, z) => e.k === 'L' ? (Math.abs(e.b[0] - e.a[0]) < 1e-12 ? Math.max(e.a[1], e.b[1]) : e.a[1] + (e.b[1] - e.a[1]) * (z - e.a[0]) / (e.b[0] - e.a[0])) : e.c[1] + (e.up ? 1 : -1) * Math.sqrt(Math.max(0, e.R * e.R - (z - e.c[0]) ** 2));
function maxOver(E, lo, hi) { // 폭 [lo, hi] 안에서 윤곽의 가장 높은 값
  let m = -Infinity; for (const e of E) { const a = Math.max(lo, e.b[0]), b = Math.min(hi, e.a[0]); if (b - a < 1e-6) continue; m = Math.max(m, elH(e, a), elH(e, b)); if (e.k === 'A' && e.up && e.c[0] > a && e.c[0] < b) m = Math.max(m, e.c[1] + e.R); }
  return m;
}
// ---- 날끝 원 중심의 가장 낮은 높이 T(z): z가 큰 쪽부터 이어지는 조각들
function centerPath(E, rn, ang, shifts, zMin, zMax) {
  const P = [], sa = Math.sin(ang), ca = Math.cos(ang), ta = sa / ca, arcP = (z0, z1, c, R, up) => { if (z1 - z0 > 1e-9) P.push({ k: 'A', z0, z1, c, R, up, f: z => c[1] + (up ? 1 : -1) * Math.sqrt(Math.max(0, R * R - (z - c[0]) ** 2)) }); };
  const vert = ([z, h]) => { if (rn > 0) arcP(z - rn, z + rn, [z, h], rn, true); ray(z, h); }, ray = (z, h) => P.push({ k: 'L', z0: -1e9, z1: z - rn * sa, f: q => h + rn / ca - ta * (z - q) });
  for (const [sz, sh] of shifts) for (const e of E) {
    const a = [e.a[0] + sz, e.a[1] + sh], b = [e.b[0] + sz, e.b[1] + sh]; vert(a); vert(b);
    if (e.k === 'L') { const dz = a[0] - b[0], dh = a[1] - b[1], l = Math.hypot(dz, dh); if (dz < 1e-7) continue; const nz = -dh / l * rn, nh = dz / l * rn, m = dh / dz, z0 = b[0] + nz, h0 = b[1] + nh; P.push({ k: 'L', z0, z1: a[0] + nz, f: q => h0 + m * (q - z0) }); }
    else { const c = [e.c[0] + sz, e.c[1] + sh], R = e.up ? e.R + rn : e.R - rn; if (R > 1e-6) { const s = R / e.R; arcP(c[0] + (b[0] - c[0]) * s, c[0] + (a[0] - c[0]) * s, c, R, e.up); }
      if (e.up) { const t = [c[0] - e.R * sa, c[1] + e.R * ca]; if (t[0] > b[0] && t[0] < a[0]) ray(...t); } }
  }
  const B = [zMin, zMax]; for (const p of P) for (const z of [p.z0, p.z1, ...(p.k === 'A' ? [p.c[0]] : [])]) if (z > zMin && z < zMax) B.push(z); B.sort((a, b) => a - b);
  const out = [], put = (p, a, b) => { const q = out[out.length - 1]; if (q && q.p === p && Math.abs(q.z1 - a) < 1e-9) q.z1 = b; else out.push({ p, z0: a, z1: b }); };
  for (let i = 0; i < B.length - 1; i++) {
    const a = B[i], b = B[i + 1]; if (b - a < 1e-8) continue; const m = (a + b) / 2, act = P.filter(p => p.z0 < m && p.z1 > m); if (!act.length) continue;
    const top = z => { let q = act[0], v = -Infinity; for (const p of act) { const h = p.f(z); if (h > v + 1e-10) { v = h; q = p; } } return q; };
    const rec = (l, r, d) => { const w = r - l, s = [0.001, 0.2, 0.4, 0.6, 0.8, 0.999].map(t => top(l + w * t)); if (s.every(q => q === s[0]) || w < EPS || d > 40) put(s[2], l, r); else { const c = l + w / 2; rec(l, c, d + 1); rec(c, r, d + 1); } }; rec(a, b, 0);
  }
  return out.map(q => ({ ...q, f: q.p.f })).reverse();
}
const pts = (T, z) => { for (const q of T) if (z >= q.z0 - 1e-9 && z <= q.z1 + 1e-9) return q.f(Math.min(q.z1, Math.max(q.z0, z))); return Infinity; };
function below(T, h) { // T(z) < h 인 구간들 [zl, zr], z가 큰 쪽부터
  const X = [], root = (f, a, b) => { const s = f(a) < h; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if ((f(m) < h) === s) a = m; else b = m; } return (a + b) / 2; };
  const put = (l, r) => { const q = X[X.length - 1]; if (q && Math.abs(q[0] - r) < 1e-7) q[0] = l; else X.push([l, r]); };
  for (const q of T) {
    const c = q.p.k === 'A' && q.p.c[0] > q.z0 && q.p.c[0] < q.z1 ? [q.z1, q.p.c[0], q.z0] : [q.z1, q.z0]; // 원호는 꼭대기에서 나누어 한 방향으로
    for (let i = 0; i < c.length - 1; i++) { const r = c[i], l = c[i + 1], br = q.f(r) < h - 1e-7, bl = q.f(l) < h - 1e-7; if (br && bl) put(l, r); else if (br || bl) { const m = root(q.f, l, r); br ? put(m, r) : put(l, m); } }
  }
  return X.filter(q => q[1] - q[0] > 1e-5);
}

// ---- 소재 높이 격자: 공구가 지나간 만큼 낮추고, 급속 이동이 소재를 지나면 기록
function makeStock(z0, z1, h) { const n = Math.min(6000, Math.max(200, Math.ceil((z1 - z0) / 0.02))), dz = (z1 - z0) / n, S = new Float64Array(n + 1); for (let i = 0; i <= n; i++) S[i] = h(z0 + i * dz); return { z0, dz, n, S, hit: 0 }; }
function sweep(G, tool, a, b, rapid) { // a, b = [z, h] (둥근 날 = 원 중심, 넓은 날 = 왼쪽 끝)
  const { z0, dz, n, S } = G, len = Math.hypot(b[0] - a[0], b[1] - a[1]), N = Math.max(1, Math.ceil(len / (dz * 1.5)));
  for (let k = 0; k <= N; k++) {
    const z = a[0] + (b[0] - a[0]) * k / N, h = a[1] + (b[1] - a[1]) * k / N, L = tool.w ? z : z - tool.rn; let i = Math.max(0, Math.ceil((L - z0) / dz + 1e-6));
    if (tool.w) { const e = Math.min(n, Math.floor((z + tool.w - z0) / dz - 1e-6)); for (; i <= e; i++) if (S[i] > h) { if (rapid) G.hit = Math.max(G.hit, S[i] - h); else S[i] = h; } continue; }
    const zt = tool.rn * tool.sa;
    for (; i <= n; i++) { const d = z0 + i * dz - z, y = d < zt ? h - Math.sqrt(Math.max(0, tool.rn * tool.rn - d * d)) : h - tool.rn / tool.ca + tool.ta * d; if (d > zt && y > tool.top) break; if (S[i] > y) { if (rapid) G.hit = Math.max(G.hit, S[i] - y); else S[i] = y; } }
  }
}

// ---- 나사 깎기 (60° 미터 나사). th = {side 'out'|'in', d 호칭(null = 알아서), p 피치(null = 보통), len(null = 원통 끝까지)}, o = 공통 값, env = {E 윤곽, W 반대쪽 윤곽, hs 가장 높은 곳, stock}
// 날 = 끝이 둥근(r) 60° V, 끝에서 옆으로 tw까지. 골 자리는 유효 지름이 맞도록 날끝 반지름에서 구함
const S3 = Math.sqrt(3), vee = (r, d) => d < r * S3 / 2 ? r - Math.sqrt(Math.max(0, r * r - d * d)) : (d - r * S3 / 2) * S3 + r / 2;
function threadPlan(th, o, env) {
  const inn = th.side === 'in', sg = inn ? -1 : 1, { E } = env, runs = [], minor = (d, p) => d - 1.25 * S3 / 2 * p, bad = (err, a, b) => ({ err, side: th.side, a, b });
  for (let i = 0; i < E.length;) { const h = E[i].a[1]; let j = i; while (j < E.length && Math.abs(E[j].a[1] - h) < 0.03 && Math.abs(E[j].b[1] - h) < 0.03) j++; if (j > i) { let m = -Infinity; for (let k = i; k < j; k++) m = Math.max(m, E[k].a[1], E[k].b[1]); if (E[i].a[0] - E[j - 1].b[0] > 0.2) runs.push({ i, j, h: m, d: 2 * Math.abs(m), a: E[i].a[0], b: E[j - 1].b[0] }); i = j; } else i++; }
  // 원통 지름이 호칭 d·피치 p에 맞는지: 바깥은 호칭보다 0.3p까지 가늘게, 안쪽은 골을 뺀 안지름보다 0.3p까지 넓게
  const fit = (q, d, p) => { const w = inn ? q.d - minor(d, p) : d - q.d; return w > -0.05 - 1e-6 && w < 0.3 * p && q.a - q.b > 1.5 * p ? Math.abs(w) : Infinity; };
  let run = null, D = th.d, P = th.p;
  if (D != null) { P ??= TURN_PITCH[D]; if (!(P > 0)) return bad('thpitch', D); run = runs.find(q => fit(q, D, P) < Infinity); }
  else if (P != null) { run = runs.find(q => q.a - q.b > 1.5 * P); if (run) { const e = inn ? run.d + 1.25 * S3 / 2 * P : run.d, s = Math.round(e * 2) / 2; D = fit(run, s, P) < Infinity ? s : +e.toFixed(3); } }
  else for (const q of runs) { let b = Infinity; for (const k in TURN_PITCH) { const f = fit(q, +k, TURN_PITCH[k]); if (f < b) { b = f; D = +k; P = TURN_PITCH[k]; } } if (b < Infinity) { run = q; break; } }
  if (!run) return bad('thcyl', D, D != null && P ? (inn ? minor(D, P) : D) : null);
  const rmax = (inn ? 0.125 : 1 / 6) * S3 / 2 * P, r = o.thr ?? (inn ? S3 / 24 : S3 / 12) * P; if (r > rmax * 1.001) return bad('thnose', r, rmax);
  const rd2 = D / 2 - 0.1875 * S3 * P, root = inn ? -(rd2 + S3 / 4 * P - r) : rd2 - S3 / 4 * P + r, crest = run.h, k = crest - root; if (!(k > 0.2 * P)) return bad('thcyl', D, inn ? minor(D, P) : D); if (!inn && root < 0.3) return bad('thwall', 2 * root);
  const tw = o.thw ?? 0.5 + 0.55 * P; if (vee(r, tw) < k - 1e-6) return bad('thedge', tw, (k - r / 2) / S3 + r * S3 / 2);
  const rpm = Math.min(o.smax, o.thv * 1000 / (Math.PI * D), o.thf / P), g76 = o.thm === 'g76', lx = o.ctl === 'linuxcnc', ta = o.tha === 'radial' ? 0 : Math.tan((g76 && !lx ? 30 : 29.5) * D2R), sh = k * ta;
  // 나사 앞뒤로 이어진 모따기·둥글림은 같이 깎여도 됨, 나머지는 닿으면 안 되는 곳
  let i0 = run.i, i1 = run.j; const slope = e => Math.max(e.a[1], e.b[1]) < crest + 0.03 && (e.k === 'A' || Math.abs(e.a[1] - e.b[1]) > 0.02);
  while (i0 > 0 && slope(E[i0 - 1]) && E[i0 - 1].b[1] >= E[i0 - 1].a[1] - 1e-6) i0--; while (i1 < E.length && slope(E[i1]) && E[i1].b[1] <= E[i1].a[1] + 1e-6) i1++;
  const O = [...E.slice(0, i0), ...E.slice(i1), ...env.stock], zf = E[i0].a[0], N = 24, ds = tw / N, ok = (z, h) => { for (let i = -N; i < N; i++) { const lo = i * ds, near = i < 0 ? -(i + 1) * ds : lo; if (maxOver(O, z + lo, z + lo + ds) > h + vee(r, near) + 0.02) return false; } return true; };
  // 앞쪽 여유: 주축과 이송이 맞물릴 때까지 (3.6·리드·회전수/1800, 적어도 2피치)
  const want = Math.max(2 * P, 3.6 * P * rpm / 1800); let lead = want; const okS = d => { for (let i = 0; i <= 12; i++) if (!ok(zf + (d + sh) * i / 12, root)) return false; return true; }; while (lead > P * 0.99 && !okS(lead)) lead -= 0.05 * P; if (lead < P * 0.99) return bad('thstart', P); const zs = zf + lead;
  // 끝: 뒤에 나사 골보다 깊은 홈이나 빈 곳이 있으면 곧게 나가고, 아니면 45°로 빠져나옴
  run.b = Math.max(run.b, -env.L); const c1 = g76 && lx ? k : Math.max(P, Math.ceil(k / P * 10 - 1e-6) / 10 * P), rsv = g76 && !lx ? sh : 0, okE = (z, c) => { for (let i = 0; i <= 12; i++) if (!ok(z - rsv + c * (1 - i / 12), root + c * i / 12)) return false; return true; };
  let zE = null, c = 0; const over = Math.max(0.5 * P, P * rpm / 1800);
  if (th.len != null) { zE = run.a - th.len; if (zE > run.b - 0.25 * P + 1e-9) c = c1; if (th.len < c + P) return bad('thshort', c + P); if (!okE(zE, c)) { let z = zE; while (z < run.a && !okE(z, z > run.b - 0.25 * P + 1e-9 ? c1 : 0)) z += 0.02 * P; return bad('thlong', Math.max(0, run.a - z)); } }
  else { for (const f of [over, 0.75 * P, 0.5 * P, 0.25 * P]) if (okE(run.b - f, 0)) { zE = run.b - f; break; } if (zE == null) { c = c1; for (let z = run.b; z < run.a - c - P; z += 0.05 * P) if (okE(z, c)) { zE = z; break; } if (zE == null) return bad('thend', c + P); } }
  if (env.W) { const w = maxOver(env.W, Math.max(zE, -env.L), Math.min(zs, 0)); if (w > -Infinity && root + w < 0.3) return bad('thwall', 2 * Math.abs(root)); } // 두 윤곽의 높이는 부호가 반대라 더하면 벽 두께
  // 안전 높이와 바
  let hs = env.hs; if (inn) for (const e of E) if (e.a[0] > zE) hs = Math.max(hs, e.a[1], e.b[1]); const cl = inn ? Math.min(o.clr, -hs * 0.15) : o.clr, safe = hs + cl; let bar = null;
  if (inn) { bar = TURN_BARS.filter(d => d <= -hs * 1.4).pop(); if (!bar) return bad('thbar', -2 * hs); }
  // 깊이 나누기: 깎는 넓이가 고르게 j·√n (마지막 단계가 아주 얇아지지 않게 첫 깊이를 살짝 줄임)
  const lim = g76 && lx ? k : Math.max(k * 0.5, k - o.tha0), j0 = Math.min(lim, o.thj ?? 0.25 * Math.sqrt(P)), j = Math.ceil(lim / Math.sqrt(Math.ceil((lim / j0) ** 2 - 1e-6)) * 1000 - 1e-6) / 1000, ps = []; let d0 = 0, n = 1; const mn = g76 && lx ? 0 : o.thn;
  while (d0 < lim - 2e-3) { let d = j * Math.sqrt(n++); if (d - d0 < mn) d = d0 + mn; d0 = d > lim - 2e-3 ? lim : d; ps.push(d0); if (ps.length > 300) return bad('thpass'); }
  const cuts = ps.length; if (!(g76 && lx)) ps.push(k); for (let i = 0; i < o.ths; i++) ps.push(k);
  const mv = [], go = (t, z, h) => mv.push({ t, z, x: sg * h }); go('rapid', o.clr + Math.max(0, zs + sh - o.clr), safe); go('rapid', zs + sh, safe); const from = mv.length;
  for (const d of ps) { const h = crest - d, s = (k - d) * ta; if (mv[mv.length - 1].z !== zs + s) go('rapid', zs + s, safe); go('rapid', zs + s, h); go('feed', zE + c + s, h); if (c) go('feed', zE + s, Math.min(safe, h + c)); go('rapid', zE + s, safe); go('rapid', zs + s, safe); }
  const to = mv.length; go('rapid', mv[0].z, safe);
  return { D, P, r, root, crest, k, zs, zE, c, safe, rpm, bar, cuts, passes: ps.length, j, lim, mv, from, to, ta, tw, lead, want, inn, sg, len: run.a - zE, sh, off: inn ? run.d - minor(D, P) : D - run.d };
}
// 축 단면에 보이는 나사 골 (한 바퀴에 하나씩)
function carveThread(G, t) { for (let z = t.zs; z >= t.zE - 1e-9; z -= t.P) { const h = t.root + Math.max(0, t.zE + t.c - z); for (let i = Math.max(0, Math.ceil((z - t.P - G.z0) / G.dz)); i <= G.n && G.z0 + i * G.dz <= z + t.P; i++) G.S[i] = Math.min(G.S[i], h + vee(t.r, Math.abs(G.z0 + i * G.dz - z))); } }

// prof = {L, out:[[z, r]…], in:null | {P:[[z, r]…], thru, depth}} — z는 0에서 −L로 줄어드는 순서
// o = {D 소재 지름, Di 소재 안지름, zf, ins, rn1, rn2, ap, ax, az, f1, f2, v1, v2, smax, clr, stop(null = 끝까지), bore, dd(null), dq, fd, nd, bar(null), rb, ab, fb, vb, gw, fg, vg, part, th:[나사…] + 나사 공통 값 thm 'line'|'g76', thv 속도, thf 이송 한계, thj 첫 깊이(null), thn 최소 깊이, tha0 다듬질 여유, ths 되풀이, thr 날끝(null), thw 날 옆 거리(null), tha 'flank'|'radial', thL 왼나사}
export function turnPlan(prof, o) {
  const Rs = o.D / 2, L = prof.L, ang = TURN_INSERTS[o.ins] * D2R, clr = o.clr, warn = [], ops = [], top = Rs + clr;
  const stop = o.stop != null && o.stop < L - 1e-6 ? -o.stop : null, part = o.part && stop == null, zE = stop ?? -L - (part ? o.gw + 0.5 : 0.5); // 왼쪽 끝
  const Eo = turnElems(prof.out), cut = (E, z) => E.flatMap(e => e.a[0] <= z + 1e-7 ? [] : e.b[0] >= z - 1e-7 ? [e] : [{ ...e, b: [z, elH(e, z)] }]);
  const last = prof.out[prof.out.length - 1], E = stop == null ? [...Eo, { k: 'L', a: [-L, last[1]], b: [zE - 1, last[1]] }] : cut(Eo, stop);
  const mk = (id, T, rpm, v, f, tool) => { const q = { id, tool, v, rpm, f, moves: [], note: '' }; ops.push(q); return q; };
  const So = makeStock(zE - o.gw - 2, o.zf + 1, z => z > o.zf ? -Infinity : Rs), blank = z => z > o.zf ? -Infinity : -(o.Di || 0) / 2, Si = makeStock(So.z0, o.zf + 1, blank);
  // 공용: 한 공구로 황삭 단계 + 황삭 마무리 (또는 다듬질 한 번). sg = +1 바깥, −1 안쪽
  const turn = (q, G, EE, sg, rn, a, { shifts, hs, ap, zEnd, wall, zs, face, hf = hs }) => {
    const T = centerPath(EE, rn, a, shifts, zEnd + rn, zs + rn + clr), tool = { rn, sa: Math.sin(a), ca: Math.cos(a), ta: Math.tan(a), top: hs + 1 }, zF = zs + rn + clr, safe = hs + rn + (sg > 0 ? clr : Math.min(clr, -hs * 0.3)); let at = null;
    const go = (t, z, h, arc, f) => { const x = sg * (h - rn), m = { t, z: z - rn, x }; if (arc) { m.arc = { z: arc.c[0] - rn, x: sg * (arc.c[1] - rn), ccw: arc.up === (sg > 0) }; } if (f) m.f = f;
      if (at) { if (arc) { const n = Math.max(2, Math.ceil(Math.hypot(z - at[0], h - at[1]) / 0.1)); let p = at; const w = (p, c) => Math.atan2(p[1] - c[1], p[0] - c[0]), w0 = w(at, arc.c), dw = Math.atan2(Math.sin(w([z, h], arc.c) - w0), Math.cos(w([z, h], arc.c) - w0)); for (let i = 1; i <= n; i++) { const b = w0 + dw * i / n, e = [arc.c[0] + arc.R * Math.cos(b), arc.c[1] + arc.R * Math.sin(b)]; sweep(G, tool, p, e, false); p = e; } } else sweep(G, tool, at, [z, h], t === 'rapid'); }
      at = [z, h]; q.moves.push(m); };
    const trace = (zr, zl) => { for (const p of T) { const r = Math.min(zr, p.z1), l = Math.max(zl, p.z0); if (r - l < 1e-9) continue; const h = p.f(r); if (Math.abs(h - at[1]) > 1e-6 || Math.abs(r - at[0]) > 1e-6) go('feed', r, h); go('feed', l, p.f(l), p.p.k === 'A' ? p.p : null); } };
    const away = () => { // 뒷날(50°까지)이 뒤쪽 턱을 긁지 않게 그보다 가파르게 뺌
      const [z, h] = at; const d = Math.max(0, Math.min(0.5, safe - h)); go('feed', z + 0.6 * d, h + d); };
    const start = () => { if (!at) go('rapid', zF, safe); };
    const low = Math.min(...T.map(p => Math.min(p.f(p.z0), p.f(p.z1), p.p.k === 'A' && !p.p.up && p.p.c[0] > p.z0 && p.p.c[0] < p.z1 ? p.p.c[1] - p.p.R : Infinity))) - rn;
    if (ap) {
      const tot = hs - low, n = Math.ceil(tot / ap - 1e-6); let prev = null, deep = false; q.levels = Math.max(0, n); // deep = 뒤쪽 골짜기 안에 있음 → 앞으로 갈 때 턱 위로
      for (let k = 1; k <= n; k++) {
        const h = hs - tot * k / n + rn, X = below(T, h);
        for (const [zl, zr] of X) {
          start(); const front = zr > T[0].z1 - 1e-6;
          if (front) { if (deep) go('rapid', at[0], safe); deep = false; go('rapid', zF, at[1]); go('rapid', zF, h); go('feed', zl, h); }
          else { // 뒤로 내려가는 곳: 앞 단계 높이에서 윤곽을 따라 비스듬히 내려감
            deep = true; const par = prev && prev.find(p => p[0] <= zr + 1e-6 && p[1] >= zr - 1e-6), zi = par ? par[1] : (below(T, hs + rn).find(p => p[0] <= zr + 1e-6 && p[1] >= zr - 1e-6) || [0, zr])[1], h0 = pts(T, zi);
            go('rapid', at[0], safe); go('rapid', zi, safe); if (safe > h0 + 0.3) go('rapid', zi, h0 + 0.3); trace(zi, zr); go('feed', zl, h);
          }
          away();
        }
        prev = X;
      }
    }
    // 윤곽을 따라 한 번
    for (const [zl, zr] of below(T, hf + rn - 1e-4)) { // hf: 막힌 구멍 바닥은 가운데까지
      start(); const front = zr > T[0].z1 - 1e-6, h0 = pts(T, zr), z0 = front ? zF : zr; go('rapid', at[0], Math.max(at[1], safe)); go('rapid', z0, safe); go('rapid', z0, front ? h0 : Math.min(safe, h0 + 0.3)); go('feed', zr, h0);
      trace(zr, zl); if (wall && zl < zEnd + rn + 1e-5) go('feed', zl, face ?? hs + rn); away();
    }
    if (at) { go('rapid', at[0], Math.max(at[1], safe)); go('rapid', zF, at[1]); go('rapid', zF, safe); }
    return T;
  };
  const tRough = { n: 1, kind: 'turn', ins: o.ins, rn: o.rn1 }, tFin = { n: 2, kind: 'turn', ins: o.ins, rn: o.rn2 }, tb = { kind: 'bore' };
  // 1. 앞면
  if (o.zf > 0) {
    const q = mk('face', null, null, o.v1, o.f1, tRough), n = Math.ceil(o.zf / o.ap - 1e-6), rn = o.rn1, tool = { rn, sa: Math.sin(ang), ca: Math.cos(ang), ta: Math.tan(ang), top: Rs + 1 }; q.levels = n;
    const x1 = (o.Di ? o.Di / 2 - 0.5 : 0) - rn; let at = null; const go = (t, z, x) => { if (at) sweep(So, tool, [at[0] + rn, at[1] + rn], [z + rn, x + rn], t === 'rapid'); at = [z, x]; q.moves.push({ t, z, x }); };
    go('rapid', o.zf + clr, top); for (let k = 1; k <= n; k++) { const z = o.zf * (1 - k / n); go('rapid', z, top); go('feed', z, x1); go('feed', z + 0.5, x1); go('rapid', z + 0.5, top); } go('rapid', clr, top);
    if (o.Di) for (let i = 0; i <= So.n; i++) if (So.z0 + i * So.dz > 1e-9) So.S[i] = -Infinity; // 관 소재: 안쪽 빈 곳까지 깎였으면 앞면이 끝난 것
    for (let i = 0; i <= Si.n; i++) if (Si.z0 + i * Si.dz > 1e-9) Si.S[i] = -Infinity;
  }
  // 2. 드릴
  const bi = o.bore ? prof.in : null; let rd = (o.Di || 0) / 2, zTip = null, rw = 0, ov = 1; // ov = 관통 구멍을 부품 끝 너머로 더 뚫는 길이 (나사 날이 빠질 자리)
  const thI = bi && bi.thru && (o.th || []).find(t => t.side === 'in'); if (thI) { const big = 2 * Math.max(...bi.P.map(p => p[1])), P = thI.p ?? TURN_PITCH[thI.d] ?? Math.max(0.35, ...Object.entries(TURN_PITCH).filter(([d, p]) => d - 1.1 * p < big).map(e => e[1])); ov = Math.max(1, (o.thw ?? 0.5 + 0.55 * P) + 1.4 * P + 0.3); }
  if (bi) {
    const P = bi.P; let i = P.length - 1; if (!bi.thru) while (i > 0 && P[i - 1][1] - P[i][1] > 0.6 * (P[i - 1][0] - P[i][0])) i--; // 바닥(평평하거나 원뿔)을 뺀 벽
    rw = Math.min(...P.slice(0, i + 1).map(p => p[1]));
    if (!rd) {
      const dd = o.dd ?? (2 * rw <= 10 ? Math.floor(2000 * rw + 1e-3) / 1000 : Math.floor(2 * rw - 1)); if (dd > 2 * rw + 1e-3) return { err: 'drill', a: dd, b: 2 * rw }; rd = dd / 2; const cone = rd / Math.tan(TIP);
      zTip = bi.thru ? -L - cone - ov : Math.max(...P.filter(p => p[1] < rd - 1e-3).map(p => p[0] - p[1] / Math.tan(TIP)), -bi.depth);
      const q = mk('drill', null, o.nd, null, o.fd, { n: 3, kind: 'drill', d: dd }); q.moves.push({ t: 'rapid', z: clr, x: 0 });
      let z = 0, first = true; const pk = o.dq > 0 ? o.dq : Infinity; while (z > zTip + 1e-9) { const nz = Math.max(zTip, z - pk); if (!first) q.moves.push({ t: 'rapid', z: z + 0.5, x: 0 }); q.moves.push({ t: 'feed', z: nz, x: 0 }, { t: 'rapid', z: clr, x: 0 }); z = nz; first = false; }
      q.depth = -zTip; for (let i = 0; i <= Si.n; i++) { const zz = Si.z0 + i * Si.dz; if (zz > zTip) Si.S[i] = Math.min(Si.S[i], -Math.min(rd, (zz - zTip) * Math.tan(TIP))); }
    } else if (rd > rw + 1e-3) return { err: 'tube', a: 2 * rd, b: 2 * rw };
  }
  // 3. 바깥
  const zEo = zE, hs = Rs;
  if (Math.max(0, hs - Math.min(...E.map(e => Math.min(e.a[1], e.b[1])))) > 1e-4) {
    turn(mk('rough', null, null, o.v1, o.f1, tRough), So, E, 1, o.rn1, ang, { shifts: [[0, o.ax], [o.az, o.ax]], hs, ap: o.ap, zEnd: zEo + (stop != null ? o.az : 0), wall: stop != null, zs: 0 });
    turn(mk('finish', null, null, o.v2, o.f2, tFin), So, E, 1, o.rn2, ang, { shifts: [[0, 0]], hs, zEnd: zEo, wall: stop != null, zs: 0 });
  }
  // 4. 안쪽
  if (bi) {
    const thru = bi.thru, last = bi.P[bi.P.length - 1], zB = thru ? -L - ov : -bi.depth, Ei = turnElems(bi.P.map(p => [p[0], -p[1]])); if (thru) Ei.push({ k: 'L', a: [-L, -last[1]], b: [-L - ov - 2, -last[1]] });
    let rem = 0; for (const e of Ei) if (e.a[0] - e.b[0] > 1e-6) rem = Math.max(rem, ...[e.a, e.b].map(p => -p[1] - rd)); // 드릴 구멍보다 넓은 곳
    const floor = !thru && zTip != null && (() => { let m = 0; for (const e of Ei) for (const p of [e.a, e.b]) if (p[0] < zTip + rd / Math.tan(TIP) - 1e-6) m = Math.max(m, -p[1] - (p[0] - zTip) * Math.tan(TIP)); return m > 0.05; })();
    if (rem > 1e-3 || floor && rem > -1e-3 && rd > 5) {
      const lim = floor ? rd - 0.3 : rd * 1.4, bar = o.bar ?? TURN_BARS.filter(d => d <= lim).pop();
      if (!bar) warn.push(['nobar', 2 * rd]);
      else if (bar > (floor ? rd : 2 * rd - 0.5)) return { err: floor ? 'barfloor' : 'bar', a: bar, b: floor ? rd : 2 * rd };
      else {
        if (bi.depth > 5 * bar) warn.push(['slender', bi.depth / bar]);
        const T1 = { n: 4, kind: 'bore', bar, rn: o.rb }, a = 30 * D2R, rough = mk('bore', null, null, o.vb, o.fb, T1), face = floor ? o.rb : undefined;
        if (floor) { // 드릴 끝 원뿔: 가운데부터 바깥으로 바닥까지
          const n = Math.max(1, Math.ceil(rd / o.ab)), Tf = centerPath(Ei, o.rb, a, [[0, 0], [o.az, 0]], zB + o.az + o.rb, o.rb + clr), tool = { rn: o.rb, sa: 0.5, ca: Math.cos(a), ta: Math.tan(a), top: 1 }; let at = null; const go = (t, z, r) => { const c = [z + o.rb, -r + o.rb]; if (at) sweep(Si, tool, at, c, t === 'rapid'); at = c; rough.moves.push({ t, z, x: r }); };
          for (let k = 0; k < n; k++) { const r = rd * k / n, z = zTip + r / Math.tan(TIP) + clr * 0.5, X = below(Tf, -r + o.rb).pop(); if (!X) continue; const zl = X[0] - o.rb; if (z - clr * 0.5 - zl < 0.02) continue; if (!at) go('rapid', clr, r); go('rapid', z, at[1] - o.rb === -r ? r : -(at[1] - o.rb)); go('rapid', z, r); go('feed', zl, r); go('rapid', z + (rd / n) / Math.tan(TIP), r); }
          if (at) go('rapid', clr, -(at[1] - o.rb));
        }
        turn(rough, Si, Ei, -1, o.rb, a, { shifts: [[0, o.ax], [o.az, o.ax]], hs: -rd, ap: o.ab, zEnd: zB + (thru ? 0 : o.az), wall: !thru, zs: 0, face, hf: floor ? 0 : -rd });
        turn(mk('borefin', null, null, o.vb, o.fb, T1), Si, Ei, -1, o.rb, a, { shifts: [[0, 0]], hs: -rd, zEnd: zB, wall: !thru, zs: 0, face, hf: floor ? 0 : -rd });
      }
    }
  }
  // 5. 홈 (뒷날이 못 들어간 곳을 넓은 날로)
  const blade = { n: 5, kind: 'groove', w: o.gw }, tw = { w: o.gw };
  const plunge = (q, z, h) => { const g = (t, zz, x) => { const p = q.moves[q.moves.length - 1]; if (p) sweep(So, tw, [p.z, p.x], [zz, x], t === 'rapid'); q.moves.push({ t, z: zz, x }); }; g('rapid', z, top); g('feed', z, h); g('rapid', z, top); };
  const gain = (z, h) => { let s = 0; for (let i = Math.max(0, Math.ceil((z - So.z0) / So.dz)); i <= So.n && So.z0 + i * So.dz <= z + o.gw; i++) s += Math.max(0, So.S[i] - h) * So.dz; return s; };
  if (o.gw > 0) {
    const R = [], zLo = zE; let cur = null;
    for (let i = 0; i <= So.n; i++) { const z = So.z0 + i * So.dz; if (z < zLo || z > 0) continue; const m = maxOver(E, z - 1e-4, z + 1e-4); if (z >= (stop ?? -L) && So.S[i] - m > 0.03) { if (cur && z - cur[1] < 3 * So.dz) cur[1] = z; else R.push(cur = [z, z]); } }
    const V = [...new Set(E.flatMap(e => [e.a[0], e.b[0]]))], P = []; let q = null;
    for (const [a, b] of R) {
      let m = 0; for (let z = a; z <= b + 1e-9; z += So.dz) m = Math.max(m, So.S[Math.round((z - So.z0) / So.dz)] - maxOver(E, z - 1e-4, z + 1e-4)); if (b - a < o.rn2 * 1.05 && m < o.rn2 * 1.05) continue; // 날끝 둥글림만 남은 안쪽 모서리는 그대로
      const C = []; for (const v of V) for (const z of [v, v - o.gw]) if (z > a - o.gw - 0.1 && z < b + 0.1 && z >= zLo - 1e-9) C.push(z);
      const lo = Math.max(zLo, Math.min(a, ...C)), hi = Math.max(b - o.gw, ...C, lo), n = Math.ceil((hi - lo) / (o.gw * 0.8)); for (let i = 1; i < n; i++) C.push(lo + (hi - lo) * i / n);
      P.push(...C);
    }
    for (const z of [...new Set(P.map(v => +v.toFixed(6)))].sort((x, y) => maxOver(E, x, x + o.gw) - maxOver(E, y, y + o.gw) || y - x)) { const h = maxOver(E, z, z + o.gw); if (!isFinite(h) || gain(z, h) < 0.02 * o.gw) continue; q ||= mk('groove', null, null, o.vg, o.fg, blade); plunge(q, z, h); }
  }
  // 남은 곳 (자르기 전)
  const left = (G, EE, rn, z0) => { // v 남은 부피, m·at 가장 많이 남은 두께와 자리(날끝 반지름만큼 남은 안쪽 모서리는 뺌), low 파고든 깊이
    let v = 0, m = 0, at = 0, low = 0, run = null; const end = () => { if (run && !(run.w <= rn * 1.05 && run.m <= rn * 1.05) && run.m > m) { m = run.m; at = run.at; } run = null; };
    const lowest = (z, w) => { let mn = Infinity; for (const e of EE) { const a = Math.max(z - w, e.b[0]), b = Math.min(z + w, e.a[0]); if (b >= a) mn = Math.min(mn, elH(e, a), elH(e, b), e.k === 'L' && Math.abs(e.a[0] - e.b[0]) < 1e-6 ? Math.min(e.a[1], e.b[1]) : Infinity, e.k === 'A' && !e.up && e.c[0] > a && e.c[0] < b ? e.c[1] - e.R : Infinity); } return mn; };
    for (let i = 0; i <= G.n; i++) { const z = G.z0 + i * G.dz; if (z < z0 + 0.03 || z > -0.03) continue; const h = maxOver(EE, z - 1e-3, z + 1e-3), s = G.S[i], d = s - h; if (!isFinite(h)) continue;
      if (d > 0.02 && s - maxOver(EE, z - 0.03, z + 0.03) > 0.02) { v += Math.PI * Math.abs(s * s - h * h) * G.dz; run ||= { w: 0, m: 0, at: z }; run.w += G.dz; if (d > run.m) { run.m = d; run.at = z; } } else end(); low = Math.max(low, lowest(z, 0.03) - s); }
    end(); return { v, m, at, low }; };
  const lo = left(So, E, o.rn2, stop ?? -L), li = bi ? left(Si, turnElems(bi.P.map(p => [p[0], -p[1]])), o.rb, bi.thru ? -L : -bi.depth) : { v: 0, m: 0, low: 0 };
  // 6. 나사
  for (const th of o.th || []) {
    const inn = th.side === 'in', Ei = bi && turnElems(bi.P.map(p => [p[0], -p[1]])); if (inn && (!bi || warn.some(w => w[0] === 'nobar'))) return { err: 'thbore', side: 'in' };
    const EE = inn ? Ei : E, far = z => ({ k: 'L', a: [z, inn ? -rd : Rs], b: [z - 200, inn ? -rd : Rs] });
    const t = threadPlan(th, o, { E: EE, W: inn ? E : Ei, L, hs: inn ? -Infinity : Math.max(...E.map(e => Math.max(e.a[1], e.b[1]))), stock: inn ? (bi.thru ? [far(-L - ov)] : [{ k: 'L', a: [-bi.depth, 0], b: [-bi.depth - 200, 0] }]) : [far(zE)] }); if (t.err) return t;
    const q = mk(inn ? 'threadin' : 'thread', null, t.rpm, null, t.P, { n: inn ? 7 : 6, kind: 'thread', p: t.P, rn: t.r, bar: t.bar }); q.moves = t.mv; q.levels = t.passes; q.th = t; q.left = !!o.thL; carveThread(inn ? Si : So, t);
  }
  // 7. 절단
  if (part) { const q = mk('part', null, null, o.vg, o.fg, blade), x1 = bi && bi.thru ? Math.max(0, bi.P[bi.P.length - 1][1] - 0.3) : 0; q.moves.push({ t: 'rapid', z: clr, x: top }); plunge(q, -L - o.gw, x1); }
  let zMin = 0; for (const q of ops) { if (!q.th) q.moves = q.moves.filter((m, i, A) => !i || Math.abs(m.z - A[i - 1].z) > 1e-6 || Math.abs(m.x - A[i - 1].x) > 1e-6); opTime(q, o); for (const m of q.moves) zMin = Math.min(zMin, m.z); }
  return { ops: ops.filter(q => q.moves.length > 1), time: ops.reduce((s, q) => s + q.time, 0), warn, left: { out: lo.v, outMax: lo.m, outAt: lo.at, in: li.v, inMax: li.m, inAt: li.at }, over: Math.max(lo.low, li.low), hit: Math.max(So.hit, Si.hit), zMin, drill: zTip == null ? null : 2 * rd, So, Si, stop, part, L, opt: o };
}
export const turnRpm = (v, x, o) => Math.min(o.smax, v * 1000 / (2 * Math.PI * Math.max(1e-6, Math.abs(x))));
function opTime(q, o) {
  let t = 0, cut = 0, p = null; for (const m of q.moves) { if (p) { const l = Math.hypot(m.z - p.z, m.x - p.x) * (m.arc ? 1.05 : 1); if (m.t === 'rapid') t += l / RAPID * 60; else { cut += l; for (let i = 0; i < 8; i++) t += l / 8 / (q.f * (q.rpm ? Math.min(q.rpm, o.smax) : turnRpm(q.v, p.x + (m.x - p.x) * (i + 0.5) / 8, o))) * 60; } } p = m; } q.time = t; q.cut = cut;
}
// ---- G-code: 지름 지령 X, 회전당 이송, 날끝 반지름은 경로에 이미 들어 있음(가상 날끝 기준, G40). 숫자에 늘 소수점(X50. — 소수점이 없으면 µm로 읽는 기계가 있음)
const n3 = v => { const r = Math.round(v * 1000) / 1000, s = String(Object.is(r, -0) ? 0 : r); return s.includes('.') ? s : s + '.'; }, n4 = v => { const r = Math.round(v * 10000) / 10000, s = String(Object.is(r, -0) ? 0 : r); return s.includes('.') ? s : s + '.'; };
const OPN = { face: 'facing', drill: 'drilling', rough: 'OD roughing', finish: 'OD finishing', bore: 'boring - rough', borefin: 'boring - finish', groove: 'grooving', thread: 'OD threading', threadin: 'ID threading', part: 'parting off' };
const toolName = t => t.kind === 'turn' ? `turning insert ${t.ins} deg, nose R${n3(t.rn)}` : t.kind === 'drill' ? `drill D${n3(t.d)} 118 deg` : t.kind === 'bore' ? `boring bar D${n3(t.bar)}, nose R${n3(t.rn)}` : t.kind === 'thread' ? `${t.bar ? 'threading bar D' + n3(t.bar) + ', ' : ''}60 deg threading insert, pitch ${n3(t.p)}, nose R${n3(t.rn)}` : `grooving/parting blade W${n3(t.w)}, Z = chuck-side corner`;
// 나사 복합 사이클. Fanuc: G76 P(다듬질 횟수·빠지는 길이 0.1리드·날 각) Q(최소 깊이 µm) R(여유) / X Z P(산 높이 µm) Q(첫 깊이 µm) F. LinuxCNC(G7): I·J·K는 지름 값, R2 = 넓이 고르게
function threadCycle(t, o) {
  const two = n => String(n).padStart(2, '0'), um = v => Math.round(v * 1000); if (o.ctl === 'linuxcnc') return [`G76 P${n4(t.P)} Z${n3(t.zE)} I${n4(2 * t.sg * (t.crest - t.safe))} J${n4(2 * t.j)} R2. K${n4(2 * t.k)} Q${o.tha === 'radial' ? '0.' : '29.5'} H${o.ths}${t.c ? ` E${n4(t.c)} L2` : ''}`];
  return [`G76 P${two(1 + o.ths)}${two(Math.min(99, Math.round(t.c / t.P * 10)))}${o.tha === 'radial' ? '00' : '60'} Q${um(o.thn)} R${n3(t.k - t.lim)}`, `G76 X${n3(2 * t.sg * t.root)} Z${n3(t.zE)} P${um(t.k)} Q${um(t.j)} F${n4(t.P)}`];
}
export function turnGcode(R, name = '') {
  const o = R.opt, lx = o.ctl === 'linuxcnc', T = new Map(); for (const q of R.ops) T.set(q.tool.n, q.tool);
  const asc = s => String(s).replace(/[()\r\n]/g, ' ').replace(/[^\x20-\x7e]/g, '?').slice(0, 60), two = n => String(n).padStart(2, '0');
  const G = [...(lx ? [] : ['%', 'O0001']), `(Draftline CAM - turning${name ? ' - ' + asc(name) : ''})`, `(stock D${n3(o.D)}${o.Di ? ' bore D' + n3(o.Di) : ''}, X = diameter, Z0 = finished front face, stock starts at Z${n3(o.zf)})`, `(deepest Z${n3(R.zMin)} - keep the chuck clear, est. ${Math.ceil(R.time)} s without tool changes)`,
    '(X points at theoretical tool tips - nose radius already in the path, do not add G41/G42)', '(rear-turret arc directions, spindle M3 - check before running)', ...[...T.values()].sort((a, b) => a.n - b.n).map(t => `(T${two(t.n)} = ${toolName(t)})`), ...(lx ? ['G21 G18 G40 G90 G7 G91.1', 'G95'] : ['G21 G18 G40 G99'])];
  const px = n3(o.tx), pz = n3(o.tz); let cur = 0;
  G.push('G97 S' + Math.round(Math.min(500, o.smax)));
  for (const q of R.ops) {
    G.push(`(--- ${OPN[q.id]} ---)`);
    if (q.tool.n !== cur) { if (cur) G.push('M9', 'M5'); G.push(`G0 X${px} Z${pz}`, lx ? `T${q.tool.n} M6 G43` : `T${two(q.tool.n)}${two(q.tool.n)}`); cur = q.tool.n; if (lx) G.push(`G0 X${px} Z${pz}`); }
    if (q.rpm) G.push(`G97 S${Math.round(Math.min(q.rpm, o.smax))} ${q.left ? 'M4' : 'M3'}`); else if (lx) G.push(`G96 D${Math.round(o.smax)} S${Math.round(q.v)} M3`); else G.push(`G50 S${Math.round(o.smax)}`, `G96 S${Math.round(q.v)} M3`);
    G.push('M8'); let x = NaN, z = NaN, g = -1, f = NaN; const t = q.th, cyc = t && o.thm === 'g76';
    if (t) G.push(`(M${n3(t.D)} x ${n3(t.P)}${q.left ? ' left hand - reversed spindle, left-hand tool' : ''}, root D${n3(2 * Math.abs(t.root))}, ${t.passes} passes)`);
    q.moves.forEach((m, i) => {
      if (cyc && i >= t.from && i < t.to) { if (i === t.from) { G.push(`G0 Z${n3(t.zs)}`, ...threadCycle(t, o)); g = -1; x = n3(2 * t.sg * t.safe); z = n3(t.zs); } return; }
      const X = n3(2 * m.x), Z = n3(m.z); if (X === x && Z === z) return; const arc = m.arc && Math.hypot(+Z - +z, (+X - +x) / 2) > 0.02, c = m.t === 'rapid' ? 0 : t ? (lx ? 33 : 32) : arc ? (m.arc.ccw ? 3 : 2) : 1; let w = c === g ? '' : 'G' + c + ' ';
      if (!i) { G.push(`G0 Z${Z}`, `G0 X${X}`); g = 0; x = X; z = Z; return; }
      if (X !== x || arc) w += `X${X} `; if (Z !== z || arc) w += `Z${Z} `; if (arc) w += `I${n4(m.arc.x - +x / 2)} K${n4(m.arc.z - +z)} `; if (c && t) { if (lx || q.f !== f) w += `${lx ? 'K' : 'F'}${n4(q.f)} `; f = q.f; } else if (c && q.f !== f) { w += `F${n4(q.f)} `; f = q.f; }
      G.push(w.trim()); g = c; x = X; z = Z;
    });
    G.push('G97 S' + Math.round(Math.min(500, o.smax)), `G0 ${q.tool.bar || q.tool.kind === 'drill' ? `Z${pz}` : `X${px}`}`);
  }
  G.push('M9', 'M5', `G0 X${px} Z${pz}`, 'M30', ...(lx ? [] : ['%']), ''); return G.join('\n');
}
