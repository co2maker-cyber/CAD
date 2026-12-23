// Draftline STEP 불러오기 (ISO 10303-21: AP203·AP214·AP242의 B-rep) — 글 → 엔티티 → 곡선·곡면 → 삼각형 메시. three 없이 도는 계산만
// 순서: ① 엔티티 읽기 → ② 단위·조립 구조·색 → ③ 모서리를 한 번만 점으로 나눔(이웃한 면이 같은 점을 씀 → 틈 없음)
//       ④ 면마다 테두리를 곡면의 (u, v)로 펼침(한 바퀴 도는 면은 갈라서 폄) → ⑤ 제약 들로네 삼각분할 + 허용 오차까지 안쪽 점 더하기 → ⑥ 방향 맞추기
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a); return l > 0 ? mul(a, 1 / l) : [0, 0, 1]; }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, perp = d => unit(Math.abs(d[2]) < 0.9 ? cross([0, 0, 1], d) : cross([1, 0, 0], d));
export const STEP_DETAIL = { coarse: { k: 3e-4, ang: 15 }, normal: { k: 8e-5, ang: 7.5 }, fine: { k: 4e-5, ang: 3.75 } };
const TRI_MAX = 300000; // 바디 하나의 삼각형 상한

// ================================================================ ① 엔티티
class Ref { constructor(id) { this.id = id; } }
export function stepText(buf) { // 바이트 → 글 (UTF-8이 아니면 서유럽 글자표)
  if (typeof buf === 'string') return buf;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
function unStr(s) {
  if (!/['\\]/.test(s)) return s;
  return s.replace(/''/g, "'").replace(/\\X2\\([0-9A-Fa-f]*)\\X0\\/g, (_, h) => (h.match(/.{4}/g) || []).map(q => String.fromCharCode(parseInt(q, 16))).join(''))
    .replace(/\\X4\\([0-9A-Fa-f]*)\\X0\\/g, (_, h) => (h.match(/.{8}/g) || []).map(q => { const c = parseInt(q, 16); return c <= 0x10ffff ? String.fromCodePoint(c) : ''; }).join(''))
    .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\P.\\/g, '').replace(/\\\\/g, '\\');
}
class File {
  constructor(txt) {
    this.txt = txt; this.pos = new Map(); this.memo = new Map(); this.byType = new Map();
    let i = txt.search(/\bDATA\s*(\([^;]*\))?\s*;/); if (i < 0 || !/ISO-10303-21/.test(txt.slice(0, 2000))) throw new Error('STEP 파일이 아닙니다 — .stp·.step 파일만 됩니다');
    const n = txt.length; i = txt.indexOf(';', i) + 1;
    const re = /[;'#]|\/\*/g;
    while (i < n) { // 문장 자리만 먼저 찾고 내용은 쓸 때 읽음
      re.lastIndex = i; const m = re.exec(txt); if (!m) break; const c = m[0];
      if (c === '/*') { const e = txt.indexOf('*/', m.index); i = e < 0 ? n : e + 2; continue; }
      if (c !== '#') { if (c === "'") { const e = txt.indexOf("'", m.index + 1); i = e < 0 ? n : e + 1; } else i = m.index + 1; continue; }
      let j = m.index + 1, id = 0; while (j < n) { const d = txt.charCodeAt(j) - 48; if (d < 0 || d > 9) break; id = id * 10 + d; j++; }
      while (txt.charCodeAt(j) <= 32) j++; if (txt[j] !== '=') { i = j; continue; } j++; while (txt.charCodeAt(j) <= 32) j++;
      this.pos.set(id, j); let ty = '', k = j; while (k < n && /[A-Za-z0-9_]/.test(txt[k])) k++; ty = txt.slice(j, k).toUpperCase();
      let e = k; for (;;) { const a = txt.indexOf(';', e); if (a < 0) { e = n; break; } let q = txt.indexOf("'", e), inside = false; while (q >= 0 && q < a) { const r = txt.indexOf("'", q + 1); if (r < 0 || r > a) { inside = true; e = r < 0 ? n : r + 1; break; } q = txt.indexOf("'", r + 1); } if (!inside) { e = a; break; } }
      if (!ty) { for (const x of txt.slice(k, e).replace(/'[^']*'/g, '').matchAll(/([A-Z][A-Z0-9_]+)\s*\(/gi)) this.reg(x[1].toUpperCase(), id); } else this.reg(ty, id);
      i = e + 1;
    }
    if (!this.pos.size) throw new Error('STEP 파일에 내용이 없습니다');
  }
  reg(t, id) { let a = this.byType.get(t); if (!a) this.byType.set(t, a = []); a.push(id); }
  all(...ts) { return ts.flatMap(t => this.byType.get(t) || []); }
  get(r) { // {t, a} 또는 복합 {t:'', c:{이름: 인자}}
    const id = r instanceof Ref ? r.id : r; if (typeof id !== 'number') return null; let e = this.memo.get(id); if (e) return e;
    const p = this.pos.get(id); if (p === undefined) return null; const txt = this.txt; let i = p;
    const ws = () => { for (;;) { while (txt.charCodeAt(i) <= 32) i++; if (txt[i] === '/' && txt[i + 1] === '*') { const q = txt.indexOf('*/', i); if (q < 0) return; i = q + 2; } else return; } };
    const word = () => { let j = i; while (/[A-Za-z0-9_]/.test(txt[j] || '')) j++; const s = txt.slice(i, j).toUpperCase(); i = j; ws(); return s; };
    const val = () => {
      ws(); const c = txt[i];
      if (c === '(') return list(); if (c === '$' || c === '*') { i++; return null; }
      if (c === '#') { let j = i + 1, n = 0, d; while ((d = txt.charCodeAt(j) - 48) >= 0 && d <= 9) { n = n * 10 + d; j++; } i = j; return new Ref(n); }
      if (c === "'") { let j = i + 1; for (;;) { j = txt.indexOf("'", j); if (j < 0) { j = txt.length; break; } if (txt[j + 1] === "'") j += 2; else break; } const s = unStr(txt.slice(i + 1, j)); i = j + 1; return { s }; }
      if (c === '"') { const j = txt.indexOf('"', i + 1); i = j < 0 ? txt.length : j + 1; return null; }
      if (c === '.' && /[A-Za-z_]/.test(txt[i + 1])) { const j = txt.indexOf('.', i + 1), s = txt.slice(i, j + 1).toUpperCase(); i = j + 1; return s; }
      if (/[A-Za-z]/.test(c)) { const ty = word(), a = list(); return { ty, a }; }
      let j = i; while (/[-+0-9.Ee]/.test(txt[j] || '')) j++; if (j === i) throw new Error(`STEP 파일의 #${id} 줄을 읽을 수 없습니다`); const x = +txt.slice(i, j); i = j; return x;
    };
    const list = () => { i++; const a = []; for (;;) { ws(); const c = txt[i]; if (c === undefined) throw new Error(`STEP 파일의 #${id} 줄을 읽을 수 없습니다`); if (c === ')') { i++; return a; } if (c === ',') { i++; continue; } a.push(val()); } };
    if (txt[i] === '(') { i++; const c = {}; for (;;) { ws(); if (txt[i] === ')' || i >= txt.length) break; const w = word(); if (!w) throw new Error(`STEP 파일의 #${id} 줄을 읽을 수 없습니다`); c[w] = list(); } e = { t: '', c, id }; }
    else { const t = word(); e = { t, a: list(), id }; }
    this.memo.set(id, e); return e;
  }
}
const isT = v => v === '.T.', str = v => v && typeof v.s === 'string' ? v.s.replace(/\s+/g, ' ').trim() : '';
const partOf = (e, t) => e ? e.t === t ? e.a : e.c && e.c[t] || null : null;

// ================================================================ 곡선
// {at(t), inv(P) 가까운 매개변수, per(한 바퀴) 또는 0, dom [t0, t1] 또는 null, cuts(t0, t1) 꺾일 수 있는 자리, r(원이면 반지름)}
const expandKnots = (m, k) => { const U = []; k.forEach((x, i) => { for (let j = 0; j < m[i]; j++) U.push(x); }); return U; };
function span(U, p, n, u) { if (u >= U[n]) { let k = n - 1; while (k > p && U[k] >= U[n]) k--; return k; } if (u <= U[p]) { let k = p; while (k < n - 1 && U[k + 1] <= U[p]) k++; return k; } let lo = p, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (u < U[m]) hi = m; else lo = m; } return lo; }
function basis(U, p, k, u) { // 기저 함수 값과 1차 미분
  const N = [1], L = [], R = []; let low = null;
  for (let j = 1; j <= p; j++) { if (j === p) low = N.slice(); L[j] = u - U[k + 1 - j]; R[j] = U[k + j] - u; let s = 0; for (let r = 0; r < j; r++) { const d = R[r + 1] + L[j - r], t = d ? N[r] / d : 0; N[r] = s + R[r + 1] * t; s = L[j - r] * t; } N[j] = s; }
  const D = new Array(p + 1).fill(0); if (p > 0) for (let r = 0; r <= p; r++) { let d = 0; const a = U[k + r] - U[k - p + r], b = U[k + r + 1] - U[k - p + r + 1]; if (r > 0 && a) d += low[r - 1] / a; if (r < p && b) d -= low[r] / b; D[r] = d * p; }
  return [N, D];
}
function nearest1(at, a, b, P, n, hint) { // 곡선 위 가장 가까운 매개변수 — 표본 → 황금 분할
  let bt = a, bd = Infinity; const f = t => { const q = at(t); return (q[0] - P[0]) ** 2 + (q[1] - P[1]) ** 2 + (q[2] - P[2]) ** 2; };
  for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n, d = f(t); if (d < bd) { bd = d; bt = t; } }
  if (hint !== undefined) { const d = f(hint); if (d <= bd) { bd = d; bt = hint; } }
  let h = (b - a) / n;
  for (let it = 0; it < 60 && h > 1e-13 * (Math.abs(b - a) + Math.abs(bt)); it++) { // 가우스-뉴턴이 안 되면 좁혀 감
    const e = Math.max(h * 1e-3, 1e-9 * (b - a)), q = at(bt), q1 = at(clamp(bt + e, a, b)), q0 = at(clamp(bt - e, a, b)), dt = clamp(bt + e, a, b) - clamp(bt - e, a, b), d = mul(sub(q1, q0), 1 / dt), dd = dot(d, d);
    if (dd > 0) { const t = clamp(bt - dot(sub(q, P), d) / dd, a, b), ft = f(t); if (Math.abs(t - bt) < h && ft < bd) { const s = Math.abs(t - bt); bt = t; bd = ft; h = Math.min(h / 2, Math.max(s * 2, 1e-15 * (b - a))); continue; } }
    const l = clamp(bt - h / 2, a, b), r = clamp(bt + h / 2, a, b), fl = f(l), fr = f(r); if (fl < bd) { bt = l; bd = fl; } if (fr < bd) { bt = r; bd = fr; } h /= 2;
  }
  return bt;
}
function bsCurve(p, C, U, W) {
  const n = C.length, dom = [U[p], U[n]], H = C.map((c, i) => { const w = W ? W[i] : 1; return [c[0] * w, c[1] * w, c[2] * w, w]; });
  if (U.length !== n + p + 1) throw new Error('B-스플라인 곡선의 매듭 수가 맞지 않습니다');
  const raw = t => { const k = span(U, p, n, t), [N] = basis(U, p, k, t); let x = 0, y = 0, z = 0, w = 0; for (let j = 0; j <= p; j++) { const h = H[k - p + j], b = N[j]; x += h[0] * b; y += h[1] * b; z += h[2] * b; w += h[3] * b; } return [x / w, y / w, z / w]; };
  const size = Math.max(...C.map(c => dist(c, C[0]))), per = dist(raw(dom[0]), raw(dom[1])) < 1e-7 * size + 1e-9 ? dom[1] - dom[0] : 0;
  const at = per ? t => raw(dom[0] + (((t - dom[0]) % per) + per) % per) : t => raw(clamp(t, dom[0], dom[1])), kn = [...new Set(U)].filter(k => k > dom[0] && k < dom[1]);
  return { at, per, dom, inv: P => nearest1(raw, dom[0], dom[1], P, Math.min(400, Math.max(16, (n - p) * (p + 1) * 2))), deg: p,
    cuts: (a, b) => { const o = []; for (let s = per ? Math.floor((Math.min(a, b) - dom[0]) / per) : 0, e = per ? Math.ceil((Math.max(a, b) - dom[0]) / per) : 0; s <= e; s++) for (const k of per ? [dom[0], ...kn] : kn) o.push(k + s * per); return o; } };
}
// ================================================================ 곡면 — at(u, v), uv(P, 앞 점의 uv), pu·pv(한 바퀴), pole [v 아래, v 위] (한 점으로 모이는 끝, 없으면 null), nat = 몇 칸이면 허용 오차 안인지
function bsSurface(p, q, C, Uu, Uv, W) {
  const n = C.length, m = C[0].length, H = C.map((r, i) => r.map((c, j) => { const w = W ? W[i][j] : 1; return [c[0] * w, c[1] * w, c[2] * w, w]; }));
  if (Uu.length !== n + p + 1 || Uv.length !== m + q + 1) throw new Error('B-스플라인 곡면의 매듭 수가 맞지 않습니다');
  const du = [Uu[p], Uu[n]], dv = [Uv[q], Uv[m]];
  const ev = (u, v, d) => { const k = span(Uu, p, n, u), l = span(Uv, q, m, v), [N, Nd] = basis(Uu, p, k, u), [M, Md] = basis(Uv, q, l, v), S = [0, 0, 0, 0], A = [0, 0, 0, 0], B = [0, 0, 0, 0];
    for (let i = 0; i <= p; i++) { const row = H[k - p + i]; for (let j = 0; j <= q; j++) { const h = row[l - q + j], a = N[i] * M[j]; for (let c = 0; c < 4; c++) S[c] += h[c] * a; if (d) { const b = Nd[i] * M[j], e = N[i] * Md[j]; for (let c = 0; c < 4; c++) { A[c] += h[c] * b; B[c] += h[c] * e; } } } }
    const w = 1 / S[3], P = [S[0] * w, S[1] * w, S[2] * w]; if (!d) return P;
    return [P, [(A[0] - A[3] * P[0]) * w, (A[1] - A[3] * P[1]) * w, (A[2] - A[3] * P[2]) * w], [(B[0] - B[3] * P[0]) * w, (B[1] - B[3] * P[1]) * w, (B[2] - B[3] * P[2]) * w]]; };
  const flat = C.flat(); let size = 0; for (const c of flat) size = Math.max(size, dist(c, flat[0])); const tol = size * 1e-7 + 1e-9;
  const same = (f, g) => { for (let i = 0; i <= 8; i++) if (dist(f(i / 8), g(i / 8)) > tol) return false; return true; }, lu = t => du[0] + (du[1] - du[0]) * t, lv = t => dv[0] + (dv[1] - dv[0]) * t;
  const cu = same(t => ev(du[0], lv(t)), t => ev(du[1], lv(t))), cv = same(t => ev(lu(t), dv[0]), t => ev(lu(t), dv[1]));
  const col = v => { const P = ev(du[0], v); return same(t => ev(lu(t), v), () => P) ? P : null; }, row = u => { const P = ev(u, dv[0]); return same(t => ev(u, lv(t)), () => P) ? P : null; };
  const wrap = (x, d, on) => on ? d[0] + (((x - d[0]) % (d[1] - d[0])) + (d[1] - d[0])) % (d[1] - d[0]) : clamp(x, d[0], d[1]);
  let grid = null, NU = Math.min(600, Math.max(8, (n - p) * 3)), NV = Math.min(600, Math.max(8, (m - q) * 3)); while (NU * NV > 24000) { if (NU > NV) NU = Math.ceil(NU / 1.3); else NV = Math.ceil(NV / 1.3); }
  const newton = (P, u, v) => { let best = Infinity, bu = u, bv = v, lam = 0, ok = false; for (let it = 0; it < 24; it++) { const [S, A, B] = ev(wrap(u, du, cu), wrap(v, dv, cv), true), r = sub(S, P), d = len(r); if (d < best) { if (best - d < 1e-13 * size) { best = d; bu = u; bv = v; ok = true; break; } best = d; bu = u; bv = v; lam *= 0.2; } else { lam = lam ? lam * 5 : 0.05; if (it > 12) break; }
    const a = dot(A, A), b = dot(A, B), c = dot(B, B), e = -dot(A, r), f = -dot(B, r), a2 = a * (1 + lam) + 1e-30, c2 = c * (1 + lam) + 1e-30, D = a2 * c2 - b * b; if (!(Math.abs(D) > 1e-14 * a2 * c2)) { break; }
    let x = (e * c2 - b * f) / D, y = (a2 * f - b * e) / D; const mu = (du[1] - du[0]) / 4, mv = (dv[1] - dv[0]) / 4, s = Math.min(1, mu / Math.abs(x || 1e-300), mv / Math.abs(y || 1e-300));
    u = bu + x * s; v = bv + y * s; if (!cu) u = clamp(u, du[0], du[1]); if (!cv) v = clamp(v, dv[0], dv[1]); if (Math.abs(u - bu) < 1e-13 * (du[1] - du[0]) && Math.abs(v - bv) < 1e-13 * (dv[1] - dv[0])) { ok = true; break; } }
    return [bu, bv, best, ok]; };
  const uv = (P, h) => {
    if (h) { const r = newton(P, h[0], h[1]); if (r[2] < tol * 10 || r[3] && r[2] < size * 1e-4) return r; }
    if (!grid) { grid = []; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const u = lu(i / NU), v = lv(j / NV); grid.push([u, v, ev(u, v)]); } }
    const c = []; for (const g of grid) { const d = dist(g[2], P); if (c.length < 5 || d < c[4][0]) { c.push([d, g]); c.sort((a, b) => a[0] - b[0]); if (c.length > 5) c.pop(); } }
    let best = null; for (const [, g] of c) { const r = newton(P, g[0], g[1]); if (!best || r[2] < best[2]) best = r; if (best[2] < tol) break; }
    if (best[2] > tol * 10 && !(best[3] && best[2] < size * 1e-4)) { // 꺾인 자리(매듭)에서 뉴턴법이 멈춘 경우: 둘레를 좁혀 가며 찾음
      let hu = (du[1] - du[0]) / NU, hv = (dv[1] - dv[0]) / NV; const lim = (x, d, on) => on ? x : clamp(x, d[0], d[1]);
      for (let it = 0; it < 90 && best[2] > tol; it++) { let m = null; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const u = lim(best[0] + i * hu, du, cu), v = lim(best[1] + j * hv, dv, cv), d = dist(S.at(u, v), P); if (d < best[2] && (!m || d < m[2])) m = [u, v, d]; } if (m) { best = m; if (it % 6 === 5) { const r = newton(P, m[0], m[1]); if (r[2] < best[2]) best = r; } } else { hu /= 2; hv /= 2; } } }
    return best;
  };
  const S = { k: 'bspline', at: (u, v) => ev(wrap(u, du, cu), wrap(v, dv, cv)), uv, pu: cu ? du[1] - du[0] : 0, pv: cv ? dv[1] - dv[0] : 0, du, dv, pole: [col(dv[0]), col(dv[1])].map((P, i) => P && { P, v: dv[i] }), num: true };
  const rp = [row(du[0]), row(du[1])];
  return !S.pole[0] && !S.pole[1] && (rp[0] || rp[1]) || (cv && !cu && !S.pole[0] && !S.pole[1]) ? turned({ ...S, rp: rp.map((P, i) => P && { P, v: -du[i] }) }) : S;
}
// (u, v) → (v, −u): 방향을 지키면서 두 축을 바꿔 봄
function turned(S) { return { ...S, at: (a, b) => S.at(-b, a), uv: (P, h) => { const r = S.uv(P, h && [-h[1], h[0]]); return [r[1], -r[0], r[2]]; }, pu: S.pv, pv: S.pu, du: S.dv, dv: S.du && [-S.du[1], -S.du[0]], pole: S.rp ? [S.rp[1], S.rp[0]] : [null, null], ruled: S.ruled === 'v' ? 'u' : S.ruled === 'u' ? 'v' : null, steps: S.steps && (t => { const s = S.steps(t); return [s[1], s[0]]; }) }; }

// ================================================================ 제약 들로네 삼각분할 (평면)
class CDT {
  constructor(x0, y0, x1, y1) { const w = Math.max(x1 - x0, y1 - y0, 1e-9), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = w * 40; this.w = w; this.X = [cx - R, cx + R, cx]; this.Y = [cy - R, cy - R, cy + R]; this.T = [0, 1, 2]; this.N = [-1, -1, -1]; this.C = [0, 0, 0]; this.last = 0; this.nx = 0; }
  or(a, b, x, y) { const X = this.X, Y = this.Y; return (X[b] - X[a]) * (y - Y[a]) - (Y[b] - Y[a]) * (x - X[a]); }
  locate(x, y) { // 점을 품은 삼각형과 그 점이 놓인 변 (−1 = 안쪽)
    const T = this.T, N = this.N; let t = this.last, from = -1;
    for (let it = 0; it < T.length + 10; it++) { let go = -1; const s = it % 3; for (let q = 0; q < 3; q++) { const k = (q + s) % 3, nb = N[t * 3 + k]; if (nb < 0 || nb === from) continue; if (this.or(T[t * 3 + k], T[t * 3 + (k + 1) % 3], x, y) < 0) { go = nb; break; } } if (go < 0) break; from = t; t = go; }
    const eps = 1e-13 * this.w * this.w; let on = -1; for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + (k + 1) % 3], l = Math.hypot(this.X[a] - this.X[b], this.Y[a] - this.Y[b]); if (Math.abs(this.or(a, b, x, y)) <= Math.max(eps * l / this.w, 1e-12 * l * this.w)) on = k; }
    this.last = t; return [t, on];
  }
  set(t, a, b, c, n0, n1, n2, c0, c1, c2) { const i = t * 3; this.T[i] = a; this.T[i + 1] = b; this.T[i + 2] = c; this.N[i] = n0; this.N[i + 1] = n1; this.N[i + 2] = n2; this.C[i] = c0; this.C[i + 1] = c1; this.C[i + 2] = c2; }
  re(n, was, now) { if (n < 0) return; for (let k = 0; k < 3; k++) if (this.N[n * 3 + k] === was) { this.N[n * 3 + k] = now; return; } }
  near(t, x, y, eps) { for (let k = 0; k < 3; k++) { const v = this.T[t * 3 + k]; if (Math.abs(this.X[v] - x) < eps && Math.abs(this.Y[v] - y) < eps) return v; } return -1; }
  insert(x, y, lockEdge, at) { // → 점 번호 (이미 있으면 그 번호의 음수 − 1)
    const [t, on] = at || this.locate(x, y), d = this.near(t, x, y, 1e-11 * this.w); if (d >= 0) return -d - 1; const { T, N, C } = this, i = t * 3; if (on >= 0 && lockEdge && C[i + on] & 1) return null;
    const p = this.X.length; this.X.push(x); this.Y.push(y); const st = [];
    if (on < 0) {
      const a = T[i], b = T[i + 1], c = T[i + 2], n0 = N[i], n1 = N[i + 1], n2 = N[i + 2], c0 = C[i], c1 = C[i + 1], c2 = C[i + 2], u = T.length / 3, v = u + 1;
      this.set(t, a, b, p, n0, u, v, c0, 0, 0); this.set(u, b, c, p, n1, v, t, c1, 0, 0); this.set(v, c, a, p, n2, t, u, c2, 0, 0); this.re(n1, t, u); this.re(n2, t, v); st.push(t, u, v);
    } else {
      const a = T[i + on], b = T[i + (on + 1) % 3], c = T[i + (on + 2) % 3], nb = N[i + (on + 1) % 3], nc = N[i + (on + 2) % 3], cb = C[i + (on + 1) % 3], cc = C[i + (on + 2) % 3], ce = C[i + on], o = N[i + on];
      const t2 = T.length / 3; if (o < 0) { this.set(t, c, a, p, nc, -1, t2, cc, ce, 0); this.set(t2, b, c, p, nb, t, -1, cb, 0, ce); this.re(nb, t, t2); st.push(t, t2); }
      else {
        const j = o * 3; let k = 0; while (N[j + k] !== t || T[j + k] !== b) { if (++k > 2) { k = [0, 1, 2].find(q => N[j + q] === t); break; } } const e = T[j + (k + 2) % 3], na = N[j + (k + 1) % 3], ne = N[j + (k + 2) % 3], ca = C[j + (k + 1) % 3], cd = C[j + (k + 2) % 3], t3 = t2 + 1;
        this.set(t, c, a, p, nc, o, t2, cc, ce, 0); this.set(t2, b, c, p, nb, t, t3, cb, 0, ce); this.set(o, a, e, p, na, t3, t, ca, 0, ce); this.set(t3, e, b, p, ne, t2, o, cd, ce, 0); this.re(nb, t, t2); this.re(ne, o, t3); st.push(t, t2, o, t3);
      }
    }
    this.fix(st, p); return p;
  }
  fix(st, p) { // 새 점 맞은편 변을 들로네가 될 때까지 뒤집음
    const { T, N, C, X, Y } = this; let guard = 0;
    while (st.length && guard++ < 1e5) { const t = st.pop(), i = t * 3; let k = 0; while (k < 3 && T[i + (k + 2) % 3] !== p) k++; if (k > 2 || C[i + k]) continue; const o = N[i + k]; if (o < 0) continue; const j = o * 3; let m = 0; while (m < 3 && N[j + m] !== t) m++; const d = T[j + (m + 2) % 3], a = T[i + k], b = T[i + (k + 1) % 3];
      const ax = X[a] - X[d], ay = Y[a] - Y[d], bx = X[b] - X[d], by = Y[b] - Y[d], cx = X[p] - X[d], cy = Y[p] - Y[d], A = ax * ax + ay * ay, B = bx * bx + by * by, D = cx * cx + cy * cy;
      if (A * (bx * cy - by * cx) - B * (ax * cy - ay * cx) + D * (ax * by - ay * bx) > 1e-12 * (A + B + D) * (Math.abs(bx * cy) + Math.abs(ax * cy) + Math.abs(ax * by) + 1e-300) && this.flip(t, k)) st.push(t, o); }
  }
  flip(t, k) { // t의 k번째 변을 뒤집음 (볼록할 때만)
    const { T, N, C, X, Y } = this, i = t * 3, o = N[i + k], j = o * 3; let m = 0; while (m < 3 && N[j + m] !== t) m++;
    const a = T[i + k], b = T[i + (k + 1) % 3], p = T[i + (k + 2) % 3], d = T[j + (m + 2) % 3]; if (!(this.or(p, a, X[d], Y[d]) > 0) || !(this.or(d, b, X[p], Y[p]) > 0)) return false;
    const n1 = N[i + (k + 1) % 3], n2 = N[i + (k + 2) % 3], c1 = C[i + (k + 1) % 3], c2 = C[i + (k + 2) % 3], m1 = N[j + (m + 1) % 3], m2 = N[j + (m + 2) % 3], d1 = C[j + (m + 1) % 3], d2 = C[j + (m + 2) % 3];
    this.set(t, p, a, d, n2, m1, o, c2, d1, 0); this.set(o, d, b, p, m2, n1, t, d2, c1, 0); this.re(m1, o, t); this.re(n1, t, o); return true;
  }
  around(a) { // 점 a를 품은 삼각형들
    const { T, N } = this; let t = this.last; if (T[t * 3] !== a && T[t * 3 + 1] !== a && T[t * 3 + 2] !== a) t = this.locate(this.X[a], this.Y[a])[0]; if (T[t * 3] !== a && T[t * 3 + 1] !== a && T[t * 3 + 2] !== a) { t = -1; for (let q = 0; q < T.length; q++) if (T[q] === a) { t = (q / 3) | 0; break; } if (t < 0) return []; }
    const out = [], s = t; for (let dir = 0; dir < 2; dir++) { let q = dir ? -1 : s; if (dir) { const k = this.idx(s, a); q = N[s * 3 + (k + 2) % 3]; } while (q >= 0) { out.push(q); const k = this.idx(q, a); q = N[q * 3 + (dir ? (k + 2) % 3 : k)]; if (q === s || out.length > T.length) return out; } } return out;
  }
  idx(t, a) { return this.T[t * 3] === a ? 0 : this.T[t * 3 + 1] === a ? 1 : 2; }
  edge(a, b, depth = 0) { // 변 a–b를 고정 (두 번 넣으면 안팎 판정에서 상쇄)
    if (a === b) return; const { T, N, C, X, Y } = this; const mark = (t, k) => { const v = (C[t * 3 + k] & 1 ? 2 : 1); C[t * 3 + k] = v; const o = N[t * 3 + k]; if (o >= 0) for (let q = 0; q < 3; q++) if (N[o * 3 + q] === t) C[o * 3 + q] = v; };
    const L = Math.hypot(X[a] - X[b], Y[a] - Y[b]), eps = 1e-11 * L * this.w;
    for (let guard = 0; guard < 4000; guard++) {
      const cr = []; let st = -1, sk = -1;
      for (const t of this.around(a)) { const k = this.idx(t, a), p = T[t * 3 + (k + 1) % 3], q = T[t * 3 + (k + 2) % 3]; if (p === b) return mark(t, k); if (q === b) return mark(t, (k + 2) % 3);
        for (const w of [p, q]) if (Math.abs(this.or(a, b, X[w], Y[w])) <= eps && (X[w] - X[a]) * (X[b] - X[a]) + (Y[w] - Y[a]) * (Y[b] - Y[a]) > 0 && Math.hypot(X[w] - X[a], Y[w] - Y[a]) < L) { if (depth > 200) throw new Error('면 테두리가 겹칩니다'); this.edge(a, w, depth + 1); return this.edge(w, b, depth + 1); }
        if (this.or(a, b, X[p], Y[p]) < 0 && this.or(a, b, X[q], Y[q]) > 0) { st = t; sk = (k + 1) % 3; } }
      if (st < 0) throw new Error('면 테두리를 삼각형으로 나눌 수 없습니다');
      let t = st, k = sk, hit = -1; for (let g = 0; g < T.length; g++) { cr.push([t, k]); if (C[t * 3 + k]) { // 이미 고정한 변과 엇갈림 (아주 가까운 두 테두리): 만나는 자리에 점을 넣음
          const p = T[t * 3 + k], q = T[t * 3 + (k + 1) % 3], sp = this.or(a, b, X[p], Y[p]), sq = this.or(a, b, X[q], Y[q]), f = clamp(sp / (sp - sq), 0, 1); if (depth > 200 || !(f >= 0) || !this.onCross || ++this.nx > 4000) throw new Error('면 테두리가 서로 엇갈립니다');
          let v = f < 1e-9 ? p : f > 1 - 1e-9 ? q : -1; if (v < 0) { v = this.insert(X[p] + (X[q] - X[p]) * f, Y[p] + (Y[q] - Y[p]) * f, false, [t, k]); if (v < 0) v = -v - 1; else this.onCross(v); } if (v === a || v === b) throw new Error('면 테두리가 서로 엇갈립니다'); this.edge(a, v, depth + 1); return this.edge(v, b, depth + 1); }
         const o = N[t * 3 + k]; if (o < 0) throw new Error('면 테두리를 삼각형으로 나눌 수 없습니다'); let m = 0; while (N[o * 3 + m] !== t) m++; const d = T[o * 3 + (m + 2) % 3]; if (d === b) break; const s = this.or(a, b, X[d], Y[d]); if (Math.abs(s) <= eps) { hit = d; break; } t = o; k = s > 0 ? (m + 1) % 3 : (m + 2) % 3; }
      if (hit >= 0) { if (depth > 200) throw new Error('면 테두리가 겹칩니다'); this.edge(a, hit, depth + 1); return this.edge(hit, b, depth + 1); }
      let done = false; for (let g = 0; g < cr.length; g++) { const [q, e] = cr[(g + guard) % cr.length]; if (this.flip(q, e)) { done = true; break; } } if (!done) throw new Error('면 테두리를 삼각형으로 나눌 수 없습니다'); this.last = st;
    }
    throw new Error('면 테두리를 삼각형으로 나눌 수 없습니다');
  }
  inside() { const n = this.T.length / 3, L = new Int8Array(n).fill(-1), q = []; for (let t = 0; t < n; t++) if (this.T[t * 3] < 3 || this.T[t * 3 + 1] < 3 || this.T[t * 3 + 2] < 3) { L[t] = 0; q.push(t); break; }
    while (q.length) { const t = q.pop(); for (let k = 0; k < 3; k++) { const o = this.N[t * 3 + k]; if (o >= 0 && L[o] < 0) { L[o] = L[t] ^ (this.C[t * 3 + k] & 1); q.push(o); } } } return L; }
}

// ================================================================ ③④⑤ 솔리드 하나 → 메시
class Mesher {
  constructor(F, angK, detail) { this.F = F; this.angK = angK; this.D = detail; this.curves = new Map(); this.edges = new Map(); this.V = []; this.vid = new Map(); this.kinds = {}; this.bad = []; }
  pt(r) { const a = this.F.get(r).a; return a[1].length === 2 ? [a[1][0], a[1][1], 0] : a[1]; }
  dir(r) { const e = this.F.get(r); return e ? unit(e.a[1].length === 2 ? [...e.a[1], 0] : e.a[1]) : null; }
  place(r) { const e = this.F.get(r), z = e.a[2] ? this.dir(e.a[2]) : [0, 0, 1]; let x = e.a[3] ? this.dir(e.a[3]) : perp(z); if (e.t === 'AXIS2_PLACEMENT_2D') throw new Error('읽을 수 없는 배치'); x = add(x, z, -dot(x, z)); x = len(x) > 1e-9 ? unit(x) : perp(z); return { o: this.pt(e.a[1]), x, y: cross(z, x), z }; }
  vert(P) { this.V.push(P); return this.V.length - 1; }
  ang(r) { return Math.min(this.D.ang * Math.PI / 180, 2 * Math.acos(Math.max(0, 1 - this.tol / Math.max(r, this.tol)))); }
  curve(r) { const id = r.id; let c = this.curves.get(id); if (!c) { c = this.mkCurve(r); this.curves.set(id, c); } return c; }
  mkCurve(r) {
    const e = this.F.get(r); if (!e) throw new Error('곡선이 없습니다'); const a = e.a;
    switch (e.t) {
      case 'LINE': { const o = this.pt(a[1]), v = this.F.get(a[2]), d = mul(this.dir(v.a[1]), +v.a[2] || 1), dd = dot(d, d); return { k: 'line', at: t => add(o, d, t), inv: P => dot(sub(P, o), d) / dd, per: 0, dom: null }; }
      case 'CIRCLE': { const p = this.place(a[1]), R = a[2]; return { k: 'circle', r: R, at: t => add(add(p.o, p.x, R * Math.cos(t)), p.y, R * Math.sin(t)), inv: P => { const w = sub(P, p.o); return Math.atan2(dot(w, p.y), dot(w, p.x)); }, per: TAU, dom: [0, TAU], ang: this.angK }; }
      case 'ELLIPSE': { const p = this.place(a[1]), A = a[2], B = a[3]; return { k: 'ellipse', at: t => add(add(p.o, p.x, A * Math.cos(t)), p.y, B * Math.sin(t)), inv: P => { const w = sub(P, p.o); return Math.atan2(dot(w, p.y) / B, dot(w, p.x) / A); }, per: TAU, dom: [0, TAU], ang: this.angK, cuts: (s, q) => { const o = []; for (let k = Math.ceil(Math.min(s, q) / (Math.PI / 4)); k * Math.PI / 4 < Math.max(s, q); k++) o.push(k * Math.PI / 4); return o; } }; }
      case 'HYPERBOLA': { const p = this.place(a[1]), A = a[2], B = a[3]; return { at: t => add(add(p.o, p.x, A * Math.cosh(t)), p.y, B * Math.sinh(t)), inv: P => Math.asinh(dot(sub(P, p.o), p.y) / B), per: 0, dom: null }; }
      case 'PARABOLA': { const p = this.place(a[1]), f = a[2]; return { at: t => add(add(p.o, p.x, f * t * t), p.y, 2 * f * t), inv: P => dot(sub(P, p.o), p.y) / (2 * f), per: 0, dom: null }; }
      case 'POLYLINE': { const C = a[1].map(q => this.pt(q)); return bsCurve(1, C, [0, ...C.map((_, i) => i), C.length - 1]); }
      case 'SURFACE_CURVE': case 'SEAM_CURVE': case 'INTERSECTION_CURVE': case 'BOUNDED_SURFACE_CURVE': return this.curve(a[1]);
      case 'TRIMMED_CURVE': { const b = this.curve(a[1]), val = q => { const n = q.find(x => x && x.ty === 'PARAMETER_VALUE' || typeof x === 'number'), P = q.find(x => x instanceof Ref); return P && (a[5] === '.CARTESIAN.' || n === undefined) ? b.inv(this.pt(P)) : n !== undefined ? (typeof n === 'number' ? n : n.a[0]) * (b.ang || 1) : b.inv(this.pt(P)); }; let s = val(a[2]), t = val(a[3]); const fw = a[4] !== '.F.'; if (b.per) { if (fw) while (t <= s + 1e-9) t += b.per; else while (t >= s - 1e-9) t -= b.per; } return { ...b, dom: fw ? [s, t] : [t, s], rev: !fw, per: Math.abs(Math.abs(t - s) - b.per) < 1e-9 ? b.per : b.per, trim: true }; }
      case 'COMPOSITE_CURVE': { const S = a[1].map(q => { const s = this.F.get(q), c = this.curve(s.a[2]); if (!c.dom) throw new Error('끝이 없는 곡선 조각은 쓸 수 없습니다'); const fw = isT(s.a[1]) !== !!c.rev; return u => c.at(fw ? c.dom[0] + (c.dom[1] - c.dom[0]) * u : c.dom[1] - (c.dom[1] - c.dom[0]) * u); }), n = S.length, at = t => { const i = clamp(Math.floor(t), 0, n - 1); return S[i](clamp(t - i, 0, 1)); }, per = dist(at(0), at(n)) < 1e-6 ? n : 0; const aw = per ? t => at(((t % n) + n) % n) : at; return { at: aw, per, dom: [0, n], inv: P => nearest1(at, 0, n, P, n * 40), cuts: (s, q) => { const o = []; for (let k = Math.ceil(Math.min(s, q)); k < Math.max(s, q); k++) o.push(k); return o; } }; }
      case 'BEZIER_CURVE': case 'UNIFORM_CURVE': case 'QUASI_UNIFORM_CURVE': case 'B_SPLINE_CURVE_WITH_KNOTS': case '': return this.bCurve(e);
    }
    throw new Error(`읽을 수 없는 곡선: ${e.t}`);
  }
  knots(kind, p, n, wk, off) { // 매듭 벡터
    if (wk) return expandKnots(wk[off], wk[off + 1]); const U = [];
    if (/UNIFORM/.test(kind) && !/QUASI/.test(kind)) { for (let i = 0; i < n + p + 1; i++) U.push(i - p); return U; }
    if (/BEZIER/.test(kind)) { const s = (n - 1) / p; for (let i = 0; i <= s; i++) for (let j = 0; j < p + (i === 0 || i === s ? 1 : 0); j++) U.push(i); return U; }
    for (let i = 0; i < n + p + 1; i++) U.push(clamp(i - p, 0, n - p)); return U;
  }
  bCurve(e) {
    let p, C, W = null, wk = null, off = 0, kind = e.t;
    if (e.c) { const b = e.c.B_SPLINE_CURVE; if (!b) { const t = Object.keys(e.c).find(k => /CURVE$|LINE|CIRCLE/.test(k)); throw new Error(`읽을 수 없는 곡선: ${t || '?'}`); } p = b[0]; C = b[1]; const w = e.c.RATIONAL_B_SPLINE_CURVE; if (w) W = w[0]; wk = e.c.B_SPLINE_CURVE_WITH_KNOTS || null; kind = Object.keys(e.c).find(k => /UNIFORM|BEZIER/.test(k)) || ''; }
    else { p = e.a[1]; C = e.a[2]; if (e.t === 'B_SPLINE_CURVE_WITH_KNOTS') { wk = e.a; off = 6; } }
    C = C.map(q => this.pt(q)); return bsCurve(p, C, this.knots(kind, p, C.length, wk, off), W);
  }
  // 모서리를 점 번호 목록으로 (시작 → 끝)
  edge(r) {
    const id = r.id; let L = this.edges.get(id); if (L) return L; const e = this.F.get(r), a = e.a, v0 = this.vertex(a[1]), v1 = this.vertex(a[2]), P0 = this.V[v0], P1 = this.V[v1], c = this.curve(a[3]), fw = a[4] !== '.F.', closed = v0 === v1 || dist(P0, P1) < this.eps * 1e-3;
    let t0 = c.inv(P0), t1 = closed && c.per ? t0 + (fw ? c.per : -c.per) : c.inv(P1);
    if (c.per && !closed) { if (fw) { while (t1 <= t0) t1 += c.per; while (t1 > t0 + c.per) t1 -= c.per; } else { while (t1 >= t0) t1 -= c.per; while (t1 < t0 - c.per) t1 += c.per; } }
    if (closed && !c.per) { if (c.dom && dist(c.at(c.dom[0]), c.at(c.dom[1])) < this.eps * 10) { t0 = c.dom[0]; t1 = c.dom[1]; } else { this.edges.set(id, L = [v0]); L.zero = true; return L; } }
    const ts = this.split(c, t0, t1, (this.sing || []).filter(P => dist(c.at(c.inv(P)), P) < this.eps).map(P => { let t = c.inv(P); if (c.per) { const lo = Math.min(t0, t1); t = lo + (((t - lo) % c.per) + c.per) % c.per; } return t; }));
    L = [v0]; for (let i = 1; i < ts.length - 1; i++) L.push(this.vert(c.at(ts[i]))); L.push(v1); L.ts = ts; L.c = c; this.edges.set(id, L); return L;
  }
  // 3D에서는 곧아도 (u, v)에서는 휘는 모서리(납작한 원뿔을 가로지르는 선 등)를 더 나눔 — 이웃 면도 같은 점을 쓰도록 삼각형을 만들기 전에
  prep(r) {
    let e = this.F.get(r); while (e.t === 'ORIENTED_FACE') e = this.F.get(e.a[2] instanceof Ref ? e.a[2] : e.a[3]); const a = e.a; if (a.length < 4 || !(a[2] instanceof Ref)) return;
    const S = this.surface(a[2]); (this.sf ||= new Map()).set(e.id, S); if (S.k === 'plane' || S.k === 'sph') return; const uv = S.uv, seen = new Map(), lim = this.tol * 2.2; S.uv = (P, h) => { let q = seen.get(P); if (!q) seen.set(P, q = uv(P, h)); return q; };
    const pole = P => S.pole.some(q => q && dist(q.P, P) < this.eps * 5), near = (x, y, per) => per ? x + per * Math.round((y - x) / per) : x;
    for (const b of a[1]) { const l = this.F.get(this.F.get(b).a[1]); if (l.t !== 'EDGE_LOOP') continue; for (const o of l.a[1]) { const q = this.F.get(o), L = this.edge(q.t === 'ORIENTED_EDGE' ? q.a[3] : o); if (!L.c || S.ruled && L.c.k === 'line' && L.length === 2 && !S.num && Math.abs(near(S.uv(this.V[L[0]])[0], S.uv(this.V[L[1]])[0], S.pu) - S.uv(this.V[L[1]])[0]) < 1e-9) continue; let h = null;
      for (let i = 0, d = 0; i < L.length - 1 && L.length < 4000;) { const A = this.V[L[i]], B = this.V[L[i + 1]]; if (d < 7 && !pole(A) && !pole(B)) { const p = h = S.uv(A, h), q = S.uv(B, p), M = S.at((p[0] + near(q[0], p[0], S.pu)) / 2, (p[1] + near(q[1], p[1], S.pv)) / 2), w = sub(B, A), l2 = dot(w, w), v = sub(M, A), t = l2 > 0 ? clamp(dot(v, w) / l2, 0, 1) : 0, far = S.pu && Math.abs(near(q[0], p[0], S.pu) - p[0]) > S.pu / 5 || S.pv && Math.abs(near(q[1], p[1], S.pv) - p[1]) > S.pv / 5; /* 꼭대기 바로 옆을 스치면 u가 크게 튀므로 나누지 않음 */ if (!far && l2 > 1e4 * this.eps * this.eps && len(add(v, w, -t)) > lim && len(add(v, w, -t)) > lim + 3 * Math.max(dist(S.at(p[0], p[1]), A), dist(S.at(q[0], q[1]), B)) /* 모서리가 곡면에서 떨어져 있으면 나눠도 줄지 않음 */) { const tm = (L.ts[i] + L.ts[i + 1]) / 2; L.ts.splice(i + 1, 0, tm); L.splice(i + 1, 0, this.vert(L.c.at(tm))); d++; continue; } } i++; d = 0; } } }
  }
  split(c, t0, t1, more = []) {
    if (c.k === 'line') return [t0, ...more.filter(t => (t - t0) * (t - t1) < 0), t1];
    const lo = Math.min(t0, t1), hi = Math.max(t0, t1), e = (hi - lo) * 1e-9; let br = [lo, ...(c.cuts ? c.cuts(lo, hi) : []), ...more].filter(t => t > lo + e && t < hi - e).concat(lo, hi).sort((x, y) => x - y); br = br.filter((t, i) => !i || t - br[i - 1] > e);
    if (br[br.length - 1] !== hi) br[br.length - 1] = hi;
    const out = [br[0]];
    for (let i = 1; i < br.length; i++) { const a = br[i - 1], b = br[i];
      if (c.k === 'circle') { const n = Math.max(1, Math.ceil((b - a) / this.ang(c.r) - 1e-6)); for (let k = 1; k <= n; k++) out.push(a + (b - a) * k / n); }
      else { const rec = (a, A, b, B, d) => { const m = (a + b) / 2, M = c.at(m), Q = c.at(a + (b - a) * 0.27), R = c.at(a + (b - a) * 0.73), q = sub(B, A), l = dot(q, q), dv = X => { const w = sub(X, A), s = l > 0 ? clamp(dot(w, q) / l, 0, 1) : 0; return len(add(w, q, -s)); }, f = unit(sub(Q, A)), g = unit(sub(B, R)); if (d < 14 && (d < 1 && c.k !== 'ellipse' && c.deg !== 1 || Math.max(dv(M), dv(Q), dv(R)) > this.tol || l > this.eps * this.eps * 100 && dot(f, g) < Math.cos(this.D.ang * Math.PI / 180))) { rec(a, A, m, M, d + 1); rec(m, M, b, B, d + 1); } else out.push(b); }; if (c.deg === 1) out.push(b); else rec(a, c.at(a), b, c.at(b), 0); } }
    if (t0 > t1) out.reverse(); out[0] = t0; out[out.length - 1] = t1; return out;
  }
  vertex(r) { const e = this.F.get(r), k = e.t === 'VERTEX_POINT' ? e.a[1].id : r.id; let v = this.vid.get(k); if (v === undefined) { v = this.vert(this.pt(e.t === 'VERTEX_POINT' ? e.a[1] : r)); this.vid.set(k, v); } return v; }
  surface(r) {
    const e = this.F.get(r); if (!e) throw new Error('곡면이 없습니다'); const a = e.a;
    const rot = (p, k) => { const nu = S => Math.ceil(TAU / this.ang(S)); return nu(k); };
    switch (e.t) {
      case 'PLANE': { const p = this.place(a[1]); return { k: 'plane', at: (u, v) => add(add(p.o, p.x, u), p.y, v), uv: P => { const w = sub(P, p.o); return [dot(w, p.x), dot(w, p.y)]; }, pu: 0, pv: 0, pole: [null, null] }; }
      case 'CYLINDRICAL_SURFACE': { const p = this.place(a[1]), R = a[2]; return { k: 'cyl', at: (u, v) => add(add(add(p.o, p.x, R * Math.cos(u)), p.y, R * Math.sin(u)), p.z, v), uv: P => { const w = sub(P, p.o); return [Math.atan2(dot(w, p.y), dot(w, p.x)), dot(w, p.z)]; }, pu: TAU, pv: 0, pole: [null, null], ruled: 'v', steps: () => [this.ang(R), 0] }; }
      case 'CONICAL_SURFACE': { const p = this.place(a[1]), R = a[2], k = Math.tan(a[3] * this.angK), va = k ? -R / k : 0, ap = add(p.o, p.z, va), pl = { P: ap, v: va };
        return { k: 'cone', at: (u, v) => { const q = R + v * k; return add(add(add(p.o, p.x, q * Math.cos(u)), p.y, q * Math.sin(u)), p.z, v); }, uv: P => { const w = sub(P, p.o), v = dot(w, p.z), s = R + v * k < 0 ? -1 : 1; return [Math.atan2(s * dot(w, p.y), s * dot(w, p.x)), v]; }, pu: TAU, pv: 0, pole: k > 0 ? [pl, null] : k < 0 ? [null, pl] : [null, null], ruled: 'v', steps: b => [this.ang(Math.max(Math.abs(R + b[2] * k), Math.abs(R + b[3] * k))), 0] }; }
      case 'SPHERICAL_SURFACE': { const p = this.place(a[1]); return this.sphere(p.o, a[2], p.x, p.y, p.z); }
      case 'TOROIDAL_SURFACE': case 'DEGENERATE_TOROIDAL_SURFACE': { const p = this.place(a[1]), R = a[2], q = a[3]; if (q > R && a[4] === '.F.') throw new Error('읽을 수 없는 곡면: 안쪽 토러스'); const vm = q > R * (1 + 1e-9) ? Math.acos(-R / q) : q >= R * (1 - 1e-9) ? Math.PI : 0, pp = s => vm ? { P: add(p.o, p.z, s * q * Math.sin(vm)), v: s * vm } : null;
        return { k: 'tor', at: (u, v) => { const s = R + q * Math.cos(v); return add(add(add(p.o, p.x, s * Math.cos(u)), p.y, s * Math.sin(u)), p.z, q * Math.sin(v)); }, uv: P => { const w = sub(P, p.o), x = dot(w, p.x), y = dot(w, p.y); return [Math.atan2(y, x), Math.atan2(dot(w, p.z), Math.hypot(x, y) - R)]; }, pu: TAU, pv: vm ? 0 : TAU, dv: vm ? [-vm, vm] : null, pole: [pp(-1), pp(1)], shut: true, steps: () => [this.ang(R + q), this.ang(q)], size: 2 * (R + q) }; }
      case 'SURFACE_OF_LINEAR_EXTRUSION': { const c = this.curve(a[1]), v = this.F.get(a[2]), d = this.dir(v.a[1]), x = perp(d), y = cross(d, x), fl = P => [dot(P, x), dot(P, y), 0], c2 = t => fl(c.at(t)), md = c.dom || [-this.size * 50, this.size * 50], n = c.k === 'line' ? 4 : 160, per = c.per && !(c.trim && Math.abs(c.dom[1] - c.dom[0]) < c.per * (1 - 1e-9)) ? c.per : 0;
        return { k: 'ext', at: (u, w) => add(c.at(u), d, w), uv: (P, h) => { const u = nearest1(c2, md[0], md[1], fl(P), n, h && !per ? h[0] : undefined); return [u, dot(sub(P, c.at(u)), d)]; }, pu: per, pv: 0, pole: [null, null], ruled: 'v', num: true, crv: c }; }
      case 'SURFACE_OF_REVOLUTION': { const c = this.curve(a[1]), ax = this.F.get(a[2]), o = this.pt(ax.a[1]), z = ax.a[2] ? this.dir(ax.a[2]) : [0, 0, 1], md = c.dom || [-this.size * 50, this.size * 50], rh = P => { const w = sub(P, o), h = dot(w, z); return [len(add(w, z, -h)), h, 0]; }, c2 = t => rh(c.at(t));
        let ref = null, best = 0; for (let i = 0; i <= 16; i++) { const t = c.dom ? md[0] + (md[1] - md[0]) * i / 16 : c.inv(o) + (i - 8) * this.size / 16, w = sub(c.at(t), o), q = add(w, z, -dot(w, z)); if (len(q) > best) { best = len(q); ref = unit(q); } } if (!ref) throw new Error('회전 곡면의 단면이 축 위에 있습니다'); const y0 = cross(z, ref);
        const turn = (P, u) => { const w = sub(P, o), h = dot(w, z), q = add(w, z, -h), co = Math.cos(u), si = Math.sin(u); return add(add(add(o, z, h), q, co), cross(z, q), si); }, sgn = t => { const w = sub(c.at(t), o); return [dot(w, ref), dot(w, y0)]; };
        const pe = t => c.dom && rh(c.at(t))[0] < this.eps ? { P: c.at(t), v: t } : null, vper = c.per && !(c.trim && Math.abs(c.dom[1] - c.dom[0]) < c.per * (1 - 1e-9)) ? c.per : 0;
        return { k: 'rev', at: (u, v) => turn(c.at(v), u), uv: (P, h) => { const v = nearest1(c2, md[0], md[1], rh(P), c.k === 'line' ? 4 : 160, h && !vper ? h[1] : undefined), w = sub(P, o), s = sgn(v); return [Math.atan2(dot(w, y0), dot(w, ref)) - Math.atan2(s[1], s[0]), v]; }, pu: TAU, pv: vper, dv: c.dom, pole: vper ? [null, null] : [pe(md[0]), pe(md[1])], num: true, shut: !!vper || !!(pe(md[0]) && pe(md[1])), rev: rh }; }
      case 'RECTANGULAR_TRIMMED_SURFACE': { const S = this.surface(a[1]); return isT(a[6]) === isT(a[7]) ? S : { ...S, neg: !S.neg }; }
      case 'CURVE_BOUNDED_SURFACE': return this.surface(a[1]);
      case 'OFFSET_SURFACE': { const S = this.surface(a[1]), d = +a[2], nr = (u, v) => { const b = S.du && S.dv ? [(S.du[1] - S.du[0]) * 1e-5, (S.dv[1] - S.dv[0]) * 1e-5] : [1e-5, 1e-5], P = S.at(u, v), A = sub(S.at(u + b[0], v), S.at(u - b[0], v)), B = sub(S.at(u, v + b[1]), S.at(u, v - b[1])); return [P, unit(cross(A, B))]; }; return { ...S, k: 'off', at: (u, v) => { const [P, n] = nr(u, v); return add(P, n, d); }, pole: S.pole.map(q => q && null), num: true, steps: null, ruled: null }; }
      case 'BEZIER_SURFACE': case 'UNIFORM_SURFACE': case 'QUASI_UNIFORM_SURFACE': case 'B_SPLINE_SURFACE_WITH_KNOTS': case '': {
        let p, q, C, W = null, wk = null, off = 0, kind = e.t;
        if (e.c) { const b = e.c.B_SPLINE_SURFACE; if (!b) throw new Error('읽을 수 없는 곡면: ' + (Object.keys(e.c).find(k => /SURFACE/.test(k)) || '?')); p = b[0]; q = b[1]; C = b[2]; const w = e.c.RATIONAL_B_SPLINE_SURFACE; if (w) W = w[0]; wk = e.c.B_SPLINE_SURFACE_WITH_KNOTS || null; kind = Object.keys(e.c).find(k => /UNIFORM|BEZIER/.test(k)) || ''; }
        else { p = a[1]; q = a[2]; C = a[3]; if (e.t === 'B_SPLINE_SURFACE_WITH_KNOTS') { wk = a; off = 8; } }
        C = C.map(row => row.map(x => this.pt(x))); const Uu = wk ? expandKnots(wk[off], wk[off + 2]) : this.knots(kind, p, C.length, null, 0), Uv = wk ? expandKnots(wk[off + 1], wk[off + 3]) : this.knots(kind, q, C[0].length, null, 0); return bsSurface(p, q, C, Uu, Uv, W); }
    }
    throw new Error(`읽을 수 없는 곡면: ${e.t}`);
  }
  sphere(o, R, x, y, z) { const S = { k: 'sph', o, R, at: (u, v) => add(add(add(o, x, R * Math.cos(v) * Math.cos(u)), y, R * Math.cos(v) * Math.sin(u)), z, R * Math.sin(v)), uv: P => { const w = unit(sub(P, o)); return [Math.atan2(dot(w, y), dot(w, x)), Math.asin(clamp(dot(w, z), -1, 1))]; }, pu: TAU, pv: 0, dv: [-Math.PI / 2, Math.PI / 2], pole: [{ P: add(o, z, -R), v: -Math.PI / 2 }, { P: add(o, z, R), v: Math.PI / 2 }], shut: true, steps: b => [this.ang(R) / Math.max(0.2, Math.cos(b[2] <= 0 && b[3] >= 0 ? 0 : Math.min(Math.abs(b[2]), Math.abs(b[3])))), this.ang(R)], size: 2 * R }; return S; }
  sphereAxes(S, ids) { // 극점이 테두리에서 가장 먼 축들
    const D = []; for (let i = 0; i < 40; i++) { const h = (i + 0.5) / 40, r = Math.sqrt(1 - h * h), t = i * 2.399963; D.push([r * Math.cos(t), r * Math.sin(t), h]); } const Q = ids.map(i => unit(sub(this.V[i], S.o)));
    return D.map(d => [Math.max(0, ...Q.map(q => Math.abs(dot(q, d)))), d]).sort((a, b) => a[0] - b[0]).slice(0, 12).map(([, d]) => { const x = perp(d); return this.sphere(S.o, S.R, x, cross(d, x), d); });
  }
  loop(r) { // 테두리 → 점 번호 목록 (방향 적용)
    const e = this.F.get(r), a = e.a;
    if (e.t === 'POLY_LOOP') return a[1].map(q => this.vertex(q)); if (e.t === 'VERTEX_LOOP') return null;
    const out = []; for (const q of a[1]) { const o = this.F.get(q), L = this.edge(o.t === 'ORIENTED_EDGE' ? o.a[3] : q); if (L.zero) continue; const M = o.t === 'ORIENTED_EDGE' && o.a[4] === '.F.' ? [...L].reverse() : L; for (let i = 0; i < M.length - 1; i++) out.push(M[i]); if (out.end !== undefined && M[0] !== out.end) out.gap = Math.max(out.gap || 0, dist(this.V[M[0]], this.V[out.end])); out.end = M[M.length - 1]; }
    return out;
  }
  // 면 하나 → 삼각형 (점 번호)
  face(r) {
    let e = this.F.get(r), flip = false; while (e.t === 'ORIENTED_FACE') { if (e.a[3] === '.F.' || e.a[4] === '.F.') flip = !flip; e = this.F.get(e.a[2] instanceof Ref ? e.a[2] : e.a[3]); }
    const a = e.a, bounds = a[1].map(b => { const q = this.F.get(b), L = this.loop(q.a[1]); return L && q.a[2] === '.F.' ? L.reverse() : L; }).filter(L => L && L.length > 1);
    let S, same = true;
    if (a.length < 4 || !(a[2] instanceof Ref)) { // 평평한 다각형 면 (faceted B-rep): 뉴얼 법선
      const L = bounds[0]; if (!L) return []; let n = [0, 0, 0]; L.forEach((v, i) => { const p = this.V[v], q = this.V[L[(i + 1) % L.length]]; n = add(n, cross(p, q)); }); const z = unit(n), x = perp(z), y = cross(z, x), o = this.V[L[0]]; S = { k: 'plane', at: (u, v) => add(add(o, x, u), y, v), uv: P => { const w = sub(P, o); return [dot(w, x), dot(w, y)]; }, pu: 0, pv: 0, pole: [null, null] };
    } else { S = this.sf && this.sf.get(e.id) || this.surface(a[2]); same = isT(a[3]); }
    if (S.neg) same = !same; this.kinds[S.k] = (this.kinds[S.k] || 0) + 1;
    const loops = same ? bounds : bounds.map(L => [...L].reverse()); let tri, err;
    const tries = S.k === 'sph' ? this.sphereAxes(S, loops.flat()) : [S];
    for (const Q of tries) { try { tri = this.patch(Q, loops); break; } catch (x) { err = err || x; } }
    if (!tri) throw err; if (same === flip) for (let i = 0; i < tri.length; i += 3) { const t = tri[i]; tri[i] = tri[i + 1]; tri[i + 1] = t; }
    return tri;
  }
  open(S, ids) { // 테두리를 (u, v)로 펼침 → {p: [[u, v, 점 번호]…], nu, nv(바퀴 수)}
    const n = ids.length, near = (x, ref, per) => per ? x + per * Math.round((ref - x) / per) : x, pol = i => { for (let k = 0; k < 2; k++) if (S.pole[k] && dist(S.pole[k].P, this.V[i]) < this.eps * 5) return k + 1; return 0; }, pl = ids.map(pol);
    let raw = [], h = null; for (let i = 0; i < n; i++) { if (pl[i]) { raw.push([0, S.pole[pl[i] - 1].v]); continue; } h = S.uv(this.V[ids[i]], h); raw.push(h); if (S.num) { const d = dist(S.at(h[0], h[1]), this.V[ids[i]]); if (d > this.off) this.off = d; } }
    let s = 0, b = -1; const sd = (x, d, per) => { const q = (((x - d) % per) + per) % per; return Math.min(q, per - q) / per; };
    for (let i = 0; i < n; i++) { if (pl[i]) continue; const q = Math.min(S.pu && S.num ? sd(raw[i][0], S.du ? S.du[0] : 0, S.pu) : 1, S.pv && S.num ? sd(raw[i][1], S.dv ? S.dv[0] : 0, S.pv) : 1); if (q > b + 1e-9) { b = q; s = i; } } if (b < 0) return null;
    const p = [[raw[s][0], raw[s][1], ids[s]]]; let u = raw[s][0], v = raw[s][1];
    for (let k = 1; k <= n; k++) { const i = (s + k) % n;
      if (pl[i]) { const hi = pl[i] === 2; let j = k + 1; while (pl[(s + j) % n]) j++; p.push([u, raw[i][1], ids[i]]); if (S.pu) { let d = raw[(s + j) % n][0] - u; d -= S.pu * Math.floor(d / S.pu); if (d > S.pu - 1e-6 * S.pu) d = 0; d = hi ? d - S.pu : d < 1e-6 * S.pu ? S.pu : d; u += d; } else u = raw[(s + j) % n][0]; p.push([u, raw[i][1], ids[i]]); v = raw[i][1]; k = j - 1; continue; }
      u = near(raw[i][0], u, S.pu); v = near(raw[i][1], v, S.pv); if (k < n) p.push([u, v, ids[i]]); else return { p, nu: S.pu ? Math.round((u - p[0][0]) / S.pu) : 0, nv: S.pv ? Math.round((v - p[0][1]) / S.pv) : 0 }; }
    return { p, nu: S.pu ? Math.round((u - p[0][0]) / S.pu) : 0, nv: 0 };
  }
  patch(S, loops) {
    let L = loops.map(ids => this.open(S, ids)).filter(Boolean);
    if (L.some(q => q.nv) && !L.some(q => q.nu)) { S = turned(S); L = loops.map(ids => this.open(S, ids)).filter(Boolean); }
    if (L.some(q => q.nv && q.nu) || L.some(q => Math.abs(q.nu) > 1)) throw new Error('면 테두리가 곡면을 비스듬히 감습니다');
    const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
    const W = L.filter(q => q.nu), H = L.filter(q => !q.nu).map(q => q.p); let bb = [Infinity, -Infinity, Infinity, -Infinity]; const grow = p => { for (const q of p) { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.max(bb[1], q[0]); bb[2] = Math.min(bb[2], q[1]); bb[3] = Math.max(bb[3], q[1]); } }; L.forEach(q => grow(q.p));
    let poly = [], full = false;
    if (!W.length) { const big = H.reduce((a, p) => Math.abs(area(p)) > Math.abs(a) ? area(p) : a, 0); full = !H.length || (S.shut || S.pu && S.pv) && big < 0; }
    if (full) { if (!(S.pu && (S.pv || S.pole[0] && S.pole[1]))) throw new Error('테두리가 없는 면'); bb = [0, S.pu, ...(S.pv ? [0, S.pv] : [S.pole[0].v, S.pole[1].v])]; } else if (W.length === 1) for (const q of S.pole) if (q) { bb[2] = Math.min(bb[2], q.v); bb[3] = Math.max(bb[3], q.v); }
    const st = this.steps(S, bb), line = (a, b) => { const n = Math.max(1, Math.ceil(Math.max(st[0] ? Math.abs(b[0] - a[0]) / st[0] : 0, st[1] ? Math.abs(b[1] - a[1]) / st[1] : 0) - 1e-6)), o = []; for (let i = 1; i < n; i++) { const u = a[0] + (b[0] - a[0]) * i / n, v = a[1] + (b[1] - a[1]) * i / n; o.push([u, v, this.vert(S.at(u, v))]); } return o; };
    // 구멍이 걸치지 않는 자리에서 가름
    const cov = H.map(p => { let a = Infinity, b = -Infinity; for (const q of p) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); } return [a, b]; }), free = u => !cov.some(([a, b]) => { const d = (((u - a) % S.pu) + S.pu) % S.pu; return d <= b - a + 1e-9 * S.pu; });
    const shift = (p, du, dv = 0) => p.map(q => [q[0] + du, q[1] + dv, q[2]]), back = (p, du, dv = 0) => shift(p, du, dv).reverse();
    if (full) {
      let us = [0]; if (H.length) { us = []; for (let i = 0; i < 360; i++) if (free(S.pu * i / 360)) us.push(S.pu * i / 360); if (!us.length) throw new Error('곡면을 가를 자리가 없습니다'); const mg = u => Math.min(...cov.flat().map(c => { const d = (((u - c) % S.pu) + S.pu) % S.pu; return Math.min(d, S.pu - d); })); us.sort((a, b) => mg(b) - mg(a)); } const u0 = us[0];
      if (S.pv) { let v0 = 0; if (H.length) { const cv = H.map(p => { let a = Infinity, b = -Infinity; for (const q of p) { a = Math.min(a, q[1]); b = Math.max(b, q[1]); } return [a, b]; }), vs = [...Array(360).keys()].map(i => S.pv * i / 360).filter(v => !cv.some(([a, b]) => { const d = (((v - a) % S.pv) + S.pv) % S.pv; return d <= b - a + 1e-9 * S.pv; })); if (!vs.length) throw new Error('곡면을 가를 자리가 없습니다'); v0 = vs[vs.length >> 1]; }
        const c = this.vert(S.at(u0, v0)), A = [u0, v0, c], bt = line(A, [u0 + S.pu, v0]), sd = line(A, [u0, v0 + S.pv]); poly = [A, ...bt, [u0 + S.pu, v0, c], ...shift(sd, S.pu), [u0 + S.pu, v0 + S.pv, c], ...back(bt, 0, S.pv), [u0, v0 + S.pv, c], ...back(sd, 0)]; }
      else { const a = this.vert(S.pole[0].P), b = this.vert(S.pole[1].P), va = S.pole[0].v, vb = S.pole[1].v, sd = line([u0, va], [u0, vb]); poly = [[u0, va, a], [u0 + S.pu, va, a], ...shift(sd, S.pu), [u0 + S.pu, vb, b], [u0, vb, b], ...back(sd, 0)]; }
    } else if (W.length) {
      const rotTo = (q, k) => { const n = q.p.length, o = []; for (let i = 0; i <= n; i++) { const j = (k + i) % n, w = k + i >= n ? q.nu * S.pu : 0; o.push([q.p[j][0] + w, q.p[j][1], q.p[j][2]]); } return o; };
      const pl = W.filter(q => q.nu > 0), mi = W.filter(q => q.nu < 0); if (pl.length > 1 || mi.length > 1) throw new Error('면 테두리가 곡면을 여러 번 감습니다');
      if (pl.length && mi.length) { const A = pl[0], B = mi[0]; let best = null; if (S.pv) { const mv = q => q.p.reduce((s, x) => s + x[1], 0) / q.p.length; let d = mv(B) - mv(A); d = ((d % S.pv) + S.pv) % S.pv + mv(A) - mv(B); B.p = shift(B.p, 0, d); }
        for (let i = 0; i < A.p.length; i++) { if (H.length && !free(A.p[i][0])) continue; for (let j = 0; j < B.p.length; j++) { let d = B.p[j][0] - A.p[i][0]; d -= S.pu * Math.round(d / S.pu); if (!best || Math.abs(d) < best[0] - 1e-12) best = [Math.abs(d), i, j]; } if (best && best[0] < 1e-9 * S.pu) break; } if (!best) throw new Error('곡면을 가를 자리가 없습니다');
        const P = rotTo(A, best[1]); let Q = rotTo(B, best[2]); const e = P[P.length - 1]; Q = shift(Q, S.pu * Math.round((e[0] - Q[0][0]) / S.pu)); const br = line(e, Q[0]); poly = [...P, ...br, ...Q, ...back(br, -S.pu)]; }
      else { const A = W[0], up = A.nu > 0, pq = S.pole[up ? 1 : 0]; if (!pq) throw new Error('한쪽 테두리가 없는 면'); let k = 0; if (H.length) { k = A.p.findIndex(q => free(q[0])); if (k < 0) throw new Error('곡면을 가를 자리가 없습니다'); }
        const P = rotTo(A, k), e = P[P.length - 1], c = this.vert(pq.P), br = line(e, [e[0], pq.v]), du = up ? -S.pu : S.pu; poly = [...P, ...br, [e[0], pq.v, c], [e[0] + du, pq.v, c], ...back(br, du)]; }
    } else { let k = 0, m = -1; H.forEach((p, i) => { const s = Math.abs(area(p)); if (s > m) { m = s; k = i; } }); poly = H.splice(k, 1)[0]; }
    const inP = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
    const rings = [poly]; for (const p of H) { let ok = p; if (S.pu || S.pv) { out: for (const a of [0, 1, -1, 2, -2]) for (const b of S.pv ? [0, 1, -1, 2, -2] : [0]) if (inP(poly, p[0][0] + a * S.pu, p[0][1] + b * S.pv)) { ok = shift(p, a * S.pu, b * S.pv); break out; } } rings.push(ok); }
    bb = [Infinity, -Infinity, Infinity, -Infinity]; grow(poly); return this.tess(S, rings, bb, st);
  }
  steps(S, bb) { // 한 칸 크기 [du, dv] (0 = 곧은 방향)
    if (S.k === 'plane') return [0, 0]; if (S.steps) return S.steps(bb); const cnt = (f) => { let m = 1; for (const s of [0.13, 0.5, 0.87]) { const P = []; for (let i = 0; i <= 32; i++) P.push(f(i / 32, s)); let dv = 0, tn = 0; for (let i = 2; i <= 32; i++) { const a = sub(P[i - 1], P[i - 2]), b = sub(P[i], P[i - 1]), la = len(a), lb = len(b); if (la < 1e-12 || lb < 1e-12) continue; const x = Math.atan2(len(cross(a, b)), dot(a, b)); tn += x; dv = Math.max(dv, x * (la + lb) / 16); } m = Math.max(m, tn / (this.D.ang * Math.PI / 180), 32 * Math.sqrt(dv / this.tol)); } return m; };
    const w = bb[1] - bb[0], h = bb[3] - bb[2], nu = cnt((t, s) => S.at(bb[0] + w * t, bb[2] + h * s)), nv = S.ruled === 'v' ? 0 : cnt((t, s) => S.at(bb[0] + w * s, bb[2] + h * t)); const f = (n, w) => n <= 1.05 ? 0 : w / Math.min(200, Math.ceil(n)); return [f(nu, w), f(nv, h)];
  }
  tess(S, rings, bb, st) {
    const w = bb[1] - bb[0] || 1e-9, h = bb[3] - bb[2] || 1e-9; let sx = 1, sy = 1; if (S.k !== 'plane') { const nx = st[0] ? w / st[0] : 1, ny = st[1] ? h / st[1] : 1; sx = (st[0] ? nx : 1.5) / w; sy = (st[1] ? ny : 1.5) / h; if (st[0] && st[1]) { /* 칸 수 비율 그대로 */ } }
    const m = new CDT(bb[0] * sx, bb[2] * sy, bb[1] * sx, bb[3] * sy), id = [-1, -1, -1], E = [];
    for (const R of rings) { const k = []; for (const q of R) { let i = m.insert(q[0] * sx, q[1] * sy); if (i < 0) i = -i - 1; else id[i] = q[2]; k.push(i); } for (let i = 0; i < k.length; i++) E.push([k[i], k[(i + 1) % k.length]]); }
    const uvOf = i => [m.X[i] / sx, m.Y[i] / sy];
    if (st[0] && st[1]) { // 안쪽 점: 칸마다 하나, 테두리에서 반 칸 넘게 떨어진 곳
      const B = rings.map(R => R.map(q => [q[0] * sx, q[1] * sy])), nx = Math.ceil(w * sx), ny = Math.ceil(h * sy); if (nx * ny > 250000) throw new Error('면이 너무 큽니다');
      const seg = []; for (const R of B) for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length]; seg.push([a[0], a[1], b[0], b[1], Math.min(a[1], b[1]), Math.max(a[1], b[1])]); }
      for (let j = 1; j < ny; j++) { const y = bb[2] * sy + h * sy * j / ny, near = seg.filter(s => s[4] < y + 0.6 && s[5] > y - 0.6), xs = seg.filter(s => s[1] > y !== s[3] > y).map(s => s[0] + (s[2] - s[0]) * (y - s[1]) / (s[3] - s[1])).sort((a, b) => a - b);
        for (let i = 0; i <= nx; i++) { const x = bb[0] * sx + w * sx * (i + (j & 1 ? 0.5 : 0)) / nx; let c = 0; while (c < xs.length && xs[c] < x) c++; if (!(c & 1)) continue; let ok = true; for (const s of near) { if (Math.min(s[0], s[2]) > x + 0.55 || Math.max(s[0], s[2]) < x - 0.55) continue; const dx = s[2] - s[0], dy = s[3] - s[1], l = dx * dx + dy * dy, t = l ? clamp(((x - s[0]) * dx + (y - s[1]) * dy) / l, 0, 1) : 0; if (Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t) < 0.55) { ok = false; break; } } if (!ok) continue; const k = m.insert(x, y); if (k >= 0) id[k] = this.vert(S.at(x / sx, y / sy)); } }
    }
    m.onCross = i => { id[i] = this.vert(S.at(m.X[i] / sx, m.Y[i] / sy)); }; for (const [a, b] of E) m.edge(a, b); if (m.nx) this.crossed = (this.crossed || 0) + 1;
    if (S.k !== 'plane') { // 허용 오차를 넘는 변의 가운데에 점 더하기
      const lim = this.tol * 2.2; let L, added = 0, seen = new Set(); const pv = new Set(); /* 극점(원뿔 꼭대기 등): u가 정해지지 않으므로 맞은편 점의 u를 씀 */ for (const q of S.pole) if (q) rings[0].forEach(x => { if (Math.abs(x[1] - q.v) < 1e-9 * (Math.abs(q.v) + h)) pv.add(x[2]); });
      for (let pass = 0; pass < 7; pass++) { L = m.inside(); const add1 = [], n = m.T.length / 3; for (let t = 0; t < n; t++) { if (!L[t]) continue; for (let k = 0; k < 3; k++) { const o = m.N[t * 3 + k]; if (o < t || m.C[t * 3 + k] || !L[o]) continue; const a = m.T[t * 3 + k], b = m.T[t * 3 + (k + 1) % 3], key = a < b ? a * 1e7 + b : b * 1e7 + a; if (seen.has(key)) continue; const xm = (m.X[a] + m.X[b]) / 2, x = pv.has(id[a]) ? pv.has(id[b]) ? xm : m.X[b] : pv.has(id[b]) ? m.X[a] : xm, y = (m.Y[a] + m.Y[b]) / 2, P = S.at(x / sx, y / sy), A = this.V[id[a]], B = this.V[id[b]], q = sub(B, A), l = dot(q, q), wv = sub(P, A), s = l > 0 ? clamp(dot(wv, q) / l, 0, 1) : 0; if (len(add(wv, q, -s)) > lim) add1.push([x, y, P]); else seen.add(key); } }
        if (!add1.length) break; for (const [x, y, P] of add1) { if (added > 40000) break; const k = m.insert(x, y, true); if (k !== null && k >= 0) { id[k] = this.vert(P); added++; } } }
    }
    const L = m.inside(), out = []; for (let t = 0; t < L.length; t++) if (L[t]) { const a = id[m.T[t * 3]], b = id[m.T[t * 3 + 1]], c = id[m.T[t * 3 + 2]]; if (a < 0 || b < 0 || c < 0) throw new Error('면 테두리가 열려 있습니다'); if (a !== b && b !== c && a !== c) out.push(a, b, c); }
    if (!out.length) throw new Error('넓이가 없는 면'); return out;
  }
  shell(r) { let e = this.F.get(r), rev = false; while (/^ORIENTED_/.test(e.t)) { if (e.a[3] === '.F.') rev = !rev; e = this.F.get(e.a[2] instanceof Ref ? e.a[2] : e.a[1]); } return { faces: e.a[1], rev }; }
}
// 껍질의 삼각형: 같은 자리 점 합치기 → 이웃끼리 방향 맞추기 → 겉은 부피 +, 속 빈 곳은 −
function settle(V, I, tol, want) {
  const key = new Map(), to = new Int32Array(V.length).fill(-1), g = tol * 8, U = [], J = [], hk = (a, b, c) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0;
  const near = P => { const w = P.map(x => { const f = Math.floor(x / g), d = x / g - f; return d < 0.13 ? [f, f - 1] : d > 0.87 ? [f, f + 1] : [f]; }); for (const a of w[0]) for (const b of w[1]) for (const c of w[2]) for (const v of key.get(hk(a, b, c)) || []) if (dist(U[v], P) <= tol) return v; return -1; };
  for (const v of I) if (to[v] < 0) { let k = near(V[v]); if (k < 0) { k = U.length; U.push(V[v]); const h = hk(Math.floor(V[v][0] / g), Math.floor(V[v][1] / g), Math.floor(V[v][2] / g)), l = key.get(h); if (l) l.push(k); else key.set(h, [k]); } to[v] = k; }
  for (let i = 0; i < I.length; i += 3) { const a = to[I[i]], b = to[I[i + 1]], c = to[I[i + 2]]; if (a !== b && b !== c && a !== c) J.push(a, b, c); }
  const E = new Map(), n = J.length / 3, ek = (a, b) => a < b ? a * 67108864 + b : b * 67108864 + a; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const a = ek(J[t * 3 + k], J[t * 3 + (k + 1) % 3]), l = E.get(a); if (l) l.push(t); else E.set(a, [t]); }
  let open = 0; for (const l of E.values()) if (l.length & 1) open++; // 네 면이 만나는 변(스스로 닿은 솔리드)은 틈이 아님
  const f = new Int8Array(n).fill(-1), fw = (t, a, b) => J[t * 3] === a && J[t * 3 + 1] === b || J[t * 3 + 1] === a && J[t * 3 + 2] === b || J[t * 3 + 2] === a && J[t * 3] === b; let turned = 0;
  for (let s = 0; s < n; s++) { if (f[s] >= 0) continue; f[s] = 0; const c = [s]; for (let i = 0; i < c.length; i++) { const t = c[i]; for (let k = 0; k < 3; k++) { const a = J[t * 3 + k], b = J[t * 3 + (k + 1) % 3], l = E.get(ek(a, b)); if (l.length !== 2) continue; const o = l[0] === t ? l[1] : l[0]; if (f[o] < 0) { f[o] = fw(o, a, b) ? 1 - f[t] : f[t]; c.push(o); } } } const m = c.reduce((x, t) => x + f[t], 0), inv = m * 2 > c.length; for (const t of c) if (f[t] !== (inv ? 1 : 0)) { const x = J[t * 3]; J[t * 3] = J[t * 3 + 1]; J[t * 3 + 1] = x; turned++; } }
  let vol = 0; const o = U[0] || [0, 0, 0]; for (let t = 0; t < n; t++) vol += dot(sub(U[J[t * 3]], o), cross(sub(U[J[t * 3 + 1]], o), sub(U[J[t * 3 + 2]], o))) / 6;
  if (want && vol * want < 0) { for (let t = 0; t < n; t++) { const x = J[t * 3]; J[t * 3] = J[t * 3 + 1]; J[t * 3 + 1] = x; } vol = -vol; }
  return { V: U, I: J, open, vol, turned };
}
const SOLIDS = ['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP', 'SHELL_BASED_SURFACE_MODEL', 'FACE_BASED_SURFACE_MODEL'];
function meshSolid(F, id, angK, detail, count) {
  const e = F.get(id), voids = partOf(e, 'BREP_WITH_VOIDS'), nm = str((e.a || partOf(e, 'REPRESENTATION_ITEM') || [])[0]), M = new Mesher(F, angK, detail), surf = /SURFACE_MODEL/.test(e.t);
  const main = e.a ? e.a[1] : (partOf(e, 'MANIFOLD_SOLID_BREP') || [])[0]; if (!main) throw new Error('껍질이 없는 솔리드');
  const shells = surf ? main.map(s => ({ ...M.shell(s), want: 0 })) : [{ ...M.shell(main), want: 1 }, ...(voids ? voids[e.a ? 2 : 0] : []).map(s => ({ ...M.shell(s), want: -1 }))];
  // 크기 → 허용 오차
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; const see = P => { for (let k = 0; k < 3; k++) { if (P[k] < lo[k]) lo[k] = P[k]; if (P[k] > hi[k]) hi[k] = P[k]; } }, edges = new Set(), pts = new Map();
  M.eps = 1e-9; M.tol = 1; M.size = 1; let extra = 0;
  for (const s of shells) for (const f of s.faces) { let q = F.get(f); while (q.t === 'ORIENTED_FACE') q = F.get(q.a[2] instanceof Ref ? q.a[2] : q.a[3]); for (const b of q.a[1]) { const l = F.get(F.get(b).a[1]); if (l.t === 'POLY_LOOP') l.a[1].forEach(p => see(M.pt(p))); else if (l.t === 'EDGE_LOOP') for (const o of l.a[1]) { const oe = F.get(o); edges.add((oe.t === 'ORIENTED_EDGE' ? oe.a[3] : o).id); } } const S = q.a[2] instanceof Ref && F.get(q.a[2]); if (S && /^(SPHERICAL|TOROIDAL|DEGENERATE_TOR)/.test(S.t)) { const p = M.place(S.a[1]), r = Math.abs(S.a[2]) + (S.a[3] > 0 ? S.a[3] : 0); extra = Math.max(extra, 0); pts.set(q.id, [p.o, r]); } }
  for (const i of edges) { const a = F.get(i).a; for (const v of [a[1], a[2]]) { const q = F.get(v); see(M.pt(q.t === 'VERTEX_POINT' ? q.a[1] : v)); } const c = F.get(a[3]); if (c && (c.t === 'CIRCLE' || c.t === 'ELLIPSE') && a[1].id === a[2].id) { const p = M.place(c.a[1]); see(add(p.o, p.x, c.a[2])); see(add(p.o, p.x, -c.a[2])); see(add(p.o, p.y, c.a[2])); see(add(p.o, p.y, -c.a[2])); } }
  if (!(hi[0] >= lo[0]) || Math.hypot(...sub(hi, lo)) < 1e-9) for (const [o, r] of pts.values()) { see(add(o, [r, r, r])); see(add(o, [r, r, r], -1)); }
  if (!(hi[0] >= lo[0])) throw new Error('면이 없는 솔리드'); const size = M.size = Math.max(1e-9, Math.hypot(...sub(hi, lo))); M.tol = size * detail.k; M.eps = size * 1e-6; M.off = 0; M.sing = [];
  for (const s of shells) for (const f of s.faces) { let q = F.get(f); while (q.t === 'ORIENTED_FACE') q = F.get(q.a[2] instanceof Ref ? q.a[2] : q.a[3]); const S = q.a[2] instanceof Ref && F.get(q.a[2]); if (S && (S.t === 'CONICAL_SURFACE')) { const k = M.surface(q.a[2]).pole.find(Boolean); if (k && k.P.every(isFinite)) M.sing.push(k.P); } } // 원뿔 꼭대기를 지나는 모서리는 거기서 나눔
  for (const s of shells) for (const f of s.faces) try { M.prep(f); } catch { /* 면을 만들 때 다시 알림 */ }
  const V = [], I = []; let open = 0, vol = 0, nf = 0;
  for (const s of shells) { const T = []; for (const f of s.faces) { nf++; try { const t = M.face(f); if (s.rev) for (let i = 0; i < t.length; i += 3) { const x = t[i]; t[i] = t[i + 1]; t[i + 1] = x; } for (const x of t) T.push(x); } catch (x) { M.bad.push({ face: f.id, msg: x.message || String(x) }); } if (T.length > TRI_MAX * 3) throw new Error(`삼각형이 너무 많습니다 (${TRI_MAX}개까지)`); if (count) count(); }
    const r = settle(M.V, T, size * 2e-7, s.want), b = V.length; for (const P of r.V) V.push(P); for (const i of r.I) I.push(i + b); open += r.open; vol += r.vol; }
  if (surf && open) { const r = settle(V, I, size * 2e-6, 0); if (r.open < open) { V.length = I.length = 0; for (const P of r.V) V.push(P); for (const i of r.I) I.push(i); open = r.open; } }
  return { id, name: nm, V, I, open, vol, faces: nf, kinds: M.kinds, bad: M.bad, off: M.off, surf, size };
}

// ================================================================ ② 단위·조립·색 → 바디 목록
const matMul = (A, B) => { const M = new Array(12); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) M[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j] + (j === 3 ? A[i * 4 + 3] : 0); return M; };
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], frame = (p, s) => [p.x[0], p.y[0], p.z[0], p.o[0] * s, p.x[1], p.y[1], p.z[1], p.o[1] * s, p.x[2], p.y[2], p.z[2], p.o[2] * s];
const inv = M => { const o = [M[0], M[4], M[8], 0, M[1], M[5], M[9], 0, M[2], M[6], M[10], 0]; for (let i = 0; i < 3; i++) o[i * 4 + 3] = -(o[i * 4] * M[3] + o[i * 4 + 1] * M[7] + o[i * 4 + 2] * M[11]); return o; };
const SI = { '.EXA.': 1e18, '.GIGA.': 1e9, '.MEGA.': 1e6, '.KILO.': 1e3, '.HECTO.': 100, '.DECA.': 10, '.DECI.': 0.1, '.CENTI.': 0.01, '.MILLI.': 1e-3, '.MICRO.': 1e-6, '.NANO.': 1e-9 };
const PRE = { red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], yellow: [1, 1, 0], magenta: [1, 0, 1], cyan: [0, 1, 1], black: [0, 0, 0], white: [1, 1, 1] };
function units(F, rep) { // 표현의 단위 → {len: mm로, ang: 라디안으로}
  const out = { len: 1, ang: 1, known: false }, cx = rep && F.get((rep.a || [])[2]), g = partOf(cx, 'GLOBAL_UNIT_ASSIGNED_CONTEXT'); if (!g) return out;
  const val = (r, d = 0) => { const u = F.get(r); if (!u || d > 4) return 1; const s = partOf(u, 'SI_UNIT'); if (s) return SI[s[s.length - 2]] || 1; const c = partOf(u, 'CONVERSION_BASED_UNIT'); if (c) { const m = F.get(c[1]), a = m && (m.a || partOf(m, 'MEASURE_WITH_UNIT')); if (a) return (typeof a[0] === 'number' ? a[0] : a[0].a[0]) * val(a[1], d + 1); } return 1; };
  for (const r of g[g.length - 1]) { const u = F.get(r); if (partOf(u, 'LENGTH_UNIT')) { out.len = val(r) * 1000; out.known = true; } else if (partOf(u, 'PLANE_ANGLE_UNIT')) out.ang = val(r); } return out;
}
// 파일에 든 바디 목록: [{solid(엔티티 번호), M(3×4, mm), name, color, len, ang}]
export function stepScan(txt) {
  const F = new File(txt), g = r => F.get(r), items = [], used = new Set();
  const color = new Map(), find = (r, d = 0) => { const e = g(r); if (!e || d > 9) return null; if (e.t === 'COLOUR_RGB') return e.a.slice(1, 4); if (e.t === 'DRAUGHTING_PRE_DEFINED_COLOUR' || e.t === 'PRE_DEFINED_COLOUR') return PRE[str(e.a[0]).toLowerCase()] || null; if (/^CURVE_STYLE|^POINT_STYLE|^TEXT_STYLE/.test(e.t)) return null; const a = e.a || Object.values(e.c).flat(); for (const x of a.flat(2)) if (x instanceof Ref) { const c = find(x, d + 1); if (c) return c; } return null; };
  for (const i of F.all('STYLED_ITEM', 'OVER_RIDING_STYLED_ITEM')) { const e = g(i), a = e.a || partOf(e, 'STYLED_ITEM'); if (!a) continue; const k = e.a ? a[2] : a[1]; if (!(k instanceof Ref)) continue; let c = null; for (const s of (e.a ? a[1] : a[0]) || []) c = c || find(s); if (c) color.set(k.id, c); }
  const reps = new Map(), eq = new Map(), kids = new Map(), under = new Map(), push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const i of F.all('SHAPE_DEFINITION_REPRESENTATION')) { const a = g(i).a, p = g(a[0]), d = p && p.a && p.a[2]; if (d instanceof Ref && a[1] instanceof Ref) push(reps, d.id, a[1].id); }
  const rel = (e, d) => { const b = e.a || partOf(e, 'REPRESENTATION_RELATIONSHIP'); return b && b[2] instanceof Ref && b[3] instanceof Ref ? [b[2].id, b[3].id] : null; }, tied = new Set();
  const trans = (e, swap) => { // 관계 → 자식 표현을 부모 자리로 옮기는 행렬
    const p = rel(e), t = partOf(e, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION'), it = t && g(t[0]); if (!p || !it) return { child: p && p[swap ? 1 : 0], M: ID }; if (it.t !== 'ITEM_DEFINED_TRANSFORMATION') return { child: p[swap ? 1 : 0], M: ID };
    const c = p[swap ? 1 : 0], q = p[swap ? 0 : 1], ms = new Mesher(F, 1, STEP_DETAIL.normal), A = frame(ms.place(it.a[swap ? 3 : 2]), units(F, g(c)).len), B = frame(ms.place(it.a[swap ? 2 : 3]), units(F, g(q)).len); return { child: c, M: matMul(B, inv(A)) }; };
  const occ = new Map(); for (const i of F.all('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION')) { const a = g(i).a, d = g(a[1]), o = d && d.a && d.a[2]; tied.add(a[0].id); if (o instanceof Ref) occ.set(o.id, a[0].id); }
  for (const i of F.all('SHAPE_REPRESENTATION_RELATIONSHIP', 'REPRESENTATION_RELATIONSHIP')) { const e = g(i); if (tied.has(i)) continue; const p = rel(e); if (!p) continue; if (partOf(e, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION')) { if (!under.has(p[1]) || !under.get(p[1]).includes(i)) push(under, p[1], i); } else { push(eq, p[0], p[1]); push(eq, p[1], p[0]); } }
  const closure = l => { const s = new Set(l), q = [...s]; while (q.length) for (const n of eq.get(q.pop()) || []) if (!s.has(n)) { s.add(n); q.push(n); } return [...s]; };
  const child = new Set(); for (const i of F.all('NEXT_ASSEMBLY_USAGE_OCCURRENCE')) { const a = g(i).a; if (a[3] instanceof Ref && a[4] instanceof Ref) { push(kids, a[3].id, i); child.add(a[4].id); } }
  const pname = i => { const d = g(i), f = d && d.a && g(d.a[2]), p = f && f.a && g(f.a[2]); return p && p.a ? str(p.a[1]) || str(p.a[0]) : ''; };
  const emit = (rid, M, name, seen, depth) => { // 표현 안의 솔리드
    if (depth > 20 || seen.has(rid)) return; seen.add(rid); const r = g(rid); if (!r || !r.a) return; const u = units(F, r), sol = [];
    for (const x of r.a[1] || []) { const e = g(x); if (!e) continue; if (SOLIDS.includes(e.t) || e.c && SOLIDS.some(k => e.c[k])) sol.push(x.id); else if (e.t === 'MAPPED_ITEM') { const mp = g(e.a[1]), tg = g(e.a[2]); if (!mp || !tg || !/^AXIS2/.test(tg.t)) continue; const ms = new Mesher(F, 1, STEP_DETAIL.normal), A = frame(ms.place(mp.a[0]), units(F, g(mp.a[1])).len), B = frame(ms.place(e.a[2]), u.len); emit(mp.a[1].id, matMul(M, matMul(B, inv(A))), name, new Set(seen), depth + 1); } }
    sol.forEach((id, k) => { used.add(id); const e = g(id), nm = str((e.a || partOf(e, 'REPRESENTATION_ITEM') || [])[0]); let c = color.get(id) || color.get(rid) || null; if (!c) { const n = new Map(); const sh = e.a && g(Array.isArray(e.a[1]) ? e.a[1][0] : e.a[1]); for (const f of sh && sh.a && sh.a[1] || []) { const x = color.get(f.id); if (x) { const s = x.join(); n.set(s, (n.get(s) || 0) + 1); } } let m = 0; for (const [s, q] of n) if (q > m) { m = q; c = s.split(',').map(Number); } } items.push({ solid: id, M, name: name && sol.length > 1 && nm && nm !== name ? `${name} ${nm}` : name || nm, color: c, len: u.len, ang: u.ang, unit: u.known }); });
    for (const i of under.get(rid) || []) { const t = trans(g(i), false); if (t.child !== null) emit(t.child, matMul(M, t.M), name, seen, depth + 1); }
  };
  const walk = (pd, M, depth, path) => { if (depth > 40 || path.includes(pd) || items.length > 5000) return; const mine = closure(reps.get(pd) || []), seen = new Set(); for (const r of mine) emit(r, M, pname(pd), seen, 0);
    for (const i of kids.get(pd) || []) { const a = g(i).a, c = a[4].id, o = occ.get(i); let T = ID; if (o !== undefined) { const e = g(o), p = rel(e), cs = closure(reps.get(c) || []); T = trans(e, p && !cs.includes(p[0]) && cs.includes(p[1])).M; } walk(c, matMul(M, T), depth + 1, [...path, pd]); } };
  for (const i of F.all('PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS')) if (!child.has(i)) walk(i, ID, 0, []);
  const lone = new Set(); for (const [t, l] of F.byType) if (/REPRESENTATION$/.test(t)) for (const r of l) { const e = g(r); if (e.a && Array.isArray(e.a[1]) && e.a[1].some(x => x instanceof Ref && !used.has(x.id) && F.pos.has(x.id) && SOLIDS.includes((g(x) || {}).t))) lone.add(r); } // 제품에 매이지 않은 솔리드
  for (const r of lone) emit(r, ID, '', new Set(), 0); for (const i of F.all(...SOLIDS)) if (!used.has(i)) { used.add(i); items.push({ solid: i, M: ID, name: str((g(i).a || [])[0]), color: null, len: 1, ang: 1, unit: false }); }
  const other = F.all('TESSELLATED_SOLID', 'TESSELLATED_SHELL', 'TRIANGULATED_FACE', 'COMPLEX_TRIANGULATED_FACE', 'CSG_SOLID', 'EXTRUDED_AREA_SOLID').length;
  const ext = !items.length && F.all('DOCUMENT_FILE', 'APPLIED_EXTERNAL_IDENTIFICATION_ASSIGNMENT').length > 0;
  let schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^'{]*)/i.exec(txt.slice(0, 20000)) || [])[1] || ''; schema = schema.trim();
  return { F, items, other, ext, schema, faces: id => { const e = g(id), sh = e.a && (Array.isArray(e.a[1]) ? e.a[1] : [e.a[1], ...(e.t === 'BREP_WITH_VOIDS' ? e.a[2] : [])]); let n = 0; for (const s of sh || []) { let q = g(s); while (q && /^ORIENTED_/.test(q.t)) q = g(q.a[2]); if (q && Array.isArray(q.a[1])) n += q.a[1].length; } return n; } };
}
// 솔리드 하나를 메시로 (좌표는 파일 단위 그대로)
export function stepMesh(scan, it, detail = 'normal', count) { return meshSolid(scan.F, it.solid, it.ang, typeof detail === 'string' ? STEP_DETAIL[detail] : detail, count); }
// 자리를 옮긴 좌표(mm)
export function stepPlace(m, it) { const M = it.M, s = it.len, o = new Float64Array(m.V.length * 3); m.V.forEach((p, i) => { const x = p[0] * s, y = p[1] * s, z = p[2] * s; for (let k = 0; k < 3; k++) o[i * 3 + k] = M[k * 4] * x + M[k * 4 + 1] * y + M[k * 4 + 2] * z + M[k * 4 + 3]; }); return o; }
