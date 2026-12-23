// G-code 읽기: .nc 등의 글 → 공구가 지나간 선분·시간·공구별 합계 (three 없이 도는 계산만)
// 밀링(G17/18/19 원호, 고정 사이클), 선반(지름 지령 X, G96, G90·G92·G94 단일 사이클), 3D 프린터(E 축)를 읽음.
// 모르는 코드는 조용히 넘기지 않고 bad에 모음. 시작 위치·G28·G53처럼 어디인지 알 수 없는 자리에서 떠나는 급속 이동은 그리지 않음.

export const GC_RAPID = 5000, GC_MAX = 2e6, GC_TOL = 0.005;
const PECK = 0.25, TAU = 2 * Math.PI, A = 65;

// 그대로 넘겨도 경로가 달라지지 않는 코드 (×10)
const QUIET = new Set([90, 150, 400, 430, 431, 432, 490, 500, 505, 540, 550, 560, 570, 580, 590, 591, 592, 593, 610, 611, 640, 670, 690, 800, 940, 950, 930, 960, 970, 980, 990, 170, 180, 190, 200, 210, 700, 710, 900, 910, 901, 911, 51, 520, 530]);

class Buf { // 늘어나는 배열
  constructor(T, n = 4096) { this.a = new T(n); this.n = 0; }
  push(v) { if (this.n === this.a.length) this.grow(); this.a[this.n++] = v; }
  grow() { const b = new this.a.constructor(this.a.length * 2); b.set(this.a); this.a = b; }
  done() { return this.a.slice(0, this.n); }
}

// 설명 글에서 공구 지름·종류 (T1 = D6 mm flat end mill, T1 D=6. CR=0. - ball end mill …)
function toolFrom(c, u) {
  const m = /(?:^|[^A-Z])D(?:IA(?:METER)?)?\s*[=:]?\s*(\d*\.?\d+)/i.exec(c), tap = /\bM(\d+(?:\.\d+)?)\s*[x×]\s*[\d.]+.*\btap\b/i.exec(c), d = tap ? +tap[1] : m ? +m[1] * (/\bmm\b/i.test(c) ? 1 : u) : 0;
  const type = /\btap\b|탭/i.test(c) ? 'tap' : /\bball|볼 ?엔드/i.test(c) ? 'ball' : /drill|\bspot|\bcenter\b|드릴/i.test(c) ? 'drill' : 'flat', q = /(?:point|taper\s*=?)\s*(\d+(?:\.\d+)?)/i.exec(c);
  return d > 0 ? { d, type, tip: q && +q[1] >= 30 && +q[1] < 180 ? +q[1] : 118 } : null;
}

export function gcodeKind(text) { // 기계 종류 짐작
  const s = text.replace(/\([^)\n]*\)?|;[^\n]*/g, '').toUpperCase();
  if (/\bG0?1\b[^\n]*[XY][^\n]*E\s*-?[\d.]/.test(s) && /M10[49]|M8[23]|M140|G28|G92\s*E/.test(s)) return 'print';
  if (!/Y\s*[-+.\d]/.test(s) && /X\s*[-+.\d]/.test(s) && /Z\s*[-+.\d]/.test(s) && /G9[67](?!\d)|G50\s*S|G0?7(?!\d)|T\d{4}|[UW]\s*[-+.\d]/.test(s)) return 'lathe';
  return 'mill';
}

export function readGcode(text, opt = {}) {
  text = String(text); const kind = opt.kind && opt.kind !== 'auto' ? opt.kind : gcodeKind(text), lathe = kind === 'lathe', print = kind === 'print';
  const rapid = opt.rapid > 0 ? opt.rapid : GC_RAPID, change = opt.change > 0 ? opt.change : 0, MAX = opt.max || GC_MAX;
  const lines = text.split(/\r\n|\r|\n/), up = text.toUpperCase(), bare = up.replace(/\([^)\n]*\)?|;[^\n]*/g, '');
  const linux = /G0*[78](?!\d)|G95(?!\d)|G96[^\n]*D/.test(bare), hasM6 = /M0?6(?!\d)/.test(bare), has = [/X\s*[-+.\d]/, /Y\s*[-+.\d]/, /Z\s*[-+.\d]/].map(r => r.test(bare));
  const inch0 = opt.unit === 'inch' || (opt.unit !== 'mm' && /G20(?!\d)/.test(bare) && !(/G21(?!\d)/.test(bare) && bare.search(/G21(?!\d)/) < bare.search(/G20(?!\d)/)));
  const pos = new Buf(Float32Array, 65536), kd = new Buf(Uint8Array), ln = new Buf(Uint32Array), tl = new Buf(Uint8Array), fd = new Buf(Float32Array), te = new Buf(Float64Array), du = new Buf(Float32Array);
  const bad = new Map(), note = new Map(), hit = (M, k, L) => { const q = M.get(k); if (q) q.n++; else M.set(k, { n: 1, line: L + 1 }); };
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], tools = [], defs = new Map(); let loose = null;
  const len = { cut: 0, rapid: 0 }; let time = 0, tCut = 0, tRapid = 0, tWait = 0, changes = 0, stops = 0, fil = 0, top = -Infinity, full = false, ended = false;
  // 이름표: O 프로그램·N 줄 번호
  const Omap = new Map(), Nmap = new Map();
  for (let i = 0; i < lines.length; i++) { let m = /^\s*[O:]\s*(\d+)/i.exec(lines[i]); if (m && !Omap.has(+m[1])) Omap.set(+m[1], i); m = /^\s*\/?\s*N\s*(\d+)/i.exec(lines[i]); if (m && !Nmap.has(+m[1])) Nmap.set(+m[1], i); }
  // 상태
  let u = inch0 ? 25.4 : 1, abs = true, plane = lathe ? 18 : 17, ijAbs = false, ijSet = false, fmode = lathe && !linux ? 'rev' : 'min', F = NaN, S = NaN, css = false, smax = NaN, dia = true, motion = -1, ret98 = true, eAbs = true, E = 0, cur = null, sel = 0, zi = NaN;
  let p = [NaN, lathe ? 0 : NaN, NaN]; const off = [0, 0, 0]; const cy = { Z: NaN, R: NaN, Q: NaN, P: 0 }, wcs = new Set(), W = new Float64Array(26), dot = new Uint8Array(26), H = k => !Number.isNaN(W[k.charCodeAt(0) - A]), V = k => W[k.charCodeAt(0) - A];
  let L = 0; // 지금 줄
  const setTool = n => { if (cur && cur.n === n) return; cur = tools.find(t => t.n === n); if (!cur) { cur = { n, i: Math.min(255, tools.length), d: 0, type: 'flat', tip: 118, time: 0, cut: 0, zMin: Infinity, f: [Infinity, 0], s: [Infinity, 0] }; tools.push(cur); } };
  const wait = s => { if (s > 0) { time += s; tWait += s; if (cur) cur.time += s; } };
  const grow = q => { const P = lathe ? [q[2], q[0], 0] : q; for (let k = 0; k < 3; k++) { if (P[k] < box[k]) box[k] = P[k]; if (P[k] > box[k + 3]) box[k + 3] = P[k]; } };
  const rpmAt = r => css ? Math.min(smax > 0 ? smax : 1e9, S * (u === 1 ? 1000 : 304.8) / (TAU * Math.max(1e-3, Math.abs(r)))) : S;
  function put(a, b, k, sec, f) { // 선분 하나
    if (kd.n >= MAX) { full = true; return; } if (!cur) setTool(0);
    if (lathe) { pos.push(a[2]); pos.push(a[0]); pos.push(0); pos.push(b[2]); pos.push(b[0]); pos.push(0); } else for (const q of [a, b]) for (let i = 0; i < 3; i++) pos.push(q[i]);
    time += sec; kd.push(k); ln.push(L); tl.push(cur.i); fd.push(f || 0); te.push(time); du.push(sec); cur.time += sec; if (k) tCut += sec; else tRapid += sec;
  }
  // 이송 시간(초)과 mm/min. 이송이 없으면 0초로 세고 알림
  function feedSec(l, r0, r1, thread) {
    if (!(F > 0)) { if (l > 0) hit(note, 'nofeed', L); return [0, 0]; }
    if (fmode === 'inv' && !thread) { const s = 60 / F; return [s, s > 0 ? l / s * 60 : 0]; }
    if (fmode !== 'rev' && !thread) return [l / (F * u) * 60, F * u];
    if (!(S > 0)) { if (l > 0) hit(note, 'nospeed', L); return [0, 0]; }
    if (!css || Math.abs(r1 - r0) < 1e-9) { const f = F * u * rpmAt(r1); return [l / f * 60, f]; }
    let s = 0; for (let i = 0; i < 8; i++) s += l / 8 / (F * u * rpmAt(r0 + (r1 - r0) * (i + 0.5) / 8)) * 60; return [s, l / s * 60];
  }
  const know = q => { for (let i = 0; i < 3; i++) if (Number.isNaN(q[i])) { if (has[i] && !lathe) hit(note, 'start', L); q[i] = 0; } };
  function cutStat(l, f, a, b) { len.cut += l; cur.cut += l; cur.zMin = Math.min(cur.zMin, a[2], b[2]); if (f > 0) { cur.f[0] = Math.min(cur.f[0], f); cur.f[1] = Math.max(cur.f[1], f); } if (S > 0 && !css) { cur.s[0] = Math.min(cur.s[0], S); cur.s[1] = Math.max(cur.s[1], S); } grow(a); grow(b); }
  function go(q, k, o = {}) { // 곧은 이동 (k 0 급속, 1 이송)
    if (k && (!print || o.ext)) know(p); const a = p, l = Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]); p = q;
    if (Number.isNaN(l)) { for (let i = 0; i < 3; i++) if (!has[i] && Number.isNaN(q[i])) q[i] = 0; return; } if (l < 1e-9 && fmode !== 'inv') return;
    if (print) { const f = F > 0 ? F * u : rapid, s = l / f * 60; if (!(F > 0)) hit(note, 'nofeed', L); if (o.ext) { put(a, q, 1, s, f); cutStat(l, f, a, q); } else { put(a, q, 0, s, f); len.rapid += l; } return; }
    if (!k) { len.rapid += l; put(a, q, 0, l / rapid * 60, 0); return; }
    const [s, f] = feedSec(l, a[0], q[0], o.thread); put(a, q, 1, s, f); cutStat(l, f, a, q);
  }
  const AX = { 17: [0, 1, 2], 18: [2, 0, 1], 19: [1, 2, 0] }, IJK = ['I', 'J', 'K'];
  function arc(q, ccw, ext) {
    know(p); know(q); const s = p, [a, b, c] = AX[plane], ka = IJK[a], kb = IJK[b]; let ca, cb;
    const chord = Math.hypot(q[a] - s[a], q[b] - s[b]);
    if (H(ka) || H(kb)) {
      const ia = H(ka) ? V(ka) * u : 0, ib = H(kb) ? V(kb) * u : 0, miss = (x, y) => Math.abs(Math.hypot(q[a] - x, q[b] - y) - Math.hypot(s[a] - x, s[b] - y)), tol = R => Math.max(0.02, R * 0.002);
      const rel = [s[a] + ia, s[b] + ib], ab = [(H(ka) ? ia : s[a]) + off[a], (H(kb) ? ib : s[b]) + off[b]];
      let C = ijAbs ? ab : rel; if (!ijSet && !ijAbs && miss(...rel) > tol(Math.hypot(ia, ib)) && miss(...ab) < tol(Math.hypot(s[a] - ab[0], s[b] - ab[1]))) { ijAbs = true; C = ab; hit(note, 'ijabs', L); }
      if (miss(...C) > tol(Math.hypot(s[a] - C[0], s[b] - C[1]))) hit(note, 'arc', L);
      [ca, cb] = C;
    } else if (H('R')) {
      const R = V('R') * u, h2 = R * R - chord * chord / 4; if (chord < 1e-9 || h2 < -Math.max(0.02, Math.abs(R) * 0.002) * Math.abs(R)) { hit(note, 'arc', L); go(q, 1, { ext }); return; }
      const h = Math.sqrt(Math.max(0, h2)) * ((ccw ? 1 : -1) * (R < 0 ? -1 : 1)); ca = (s[a] + q[a]) / 2 - h * (q[b] - s[b]) / chord; cb = (s[b] + q[b]) / 2 + h * (q[a] - s[a]) / chord;
    } else { hit(note, 'arc', L); go(q, 1, { ext }); return; }
    const r0 = Math.hypot(s[a] - ca, s[b] - cb), r1 = Math.hypot(q[a] - ca, q[b] - cb), t0 = Math.atan2(s[b] - cb, s[a] - ca); let sw = Math.atan2(q[b] - cb, q[a] - ca) - t0;
    if (!(r0 > 1e-9)) { hit(note, 'arc', L); go(q, 1, { ext }); return; }
    if (chord < 1e-6) sw = ccw ? TAU : -TAU; else if (ccw) { while (sw <= 1e-12) sw += TAU; } else while (sw >= -1e-12) sw -= TAU;
    if (!lathe && !print && V('P') >= 2 && Number.isInteger(V('P')) && V('P') <= 1000) sw += Math.sign(sw) * TAU * (V('P') - 1);
    const R = Math.max(r0, r1), n = Math.min(20000, Math.max(1, Math.ceil(Math.abs(sw) / Math.min(Math.PI / 12, 2 * Math.acos(Math.max(-1, 1 - Math.min(1, GC_TOL / R))))))), l = Math.hypot(Math.abs(sw) * (r0 + r1) / 2, q[c] - s[c]);
    const [sec, f] = print ? [l / (F > 0 ? F * u : rapid) * 60, F > 0 ? F * u : rapid] : feedSec(l, s[0], q[0]); let v = s;
    if (!cur) setTool(0);
    for (let i = 1; i <= n; i++) { const w = i === n ? q : [0, 0, 0]; if (i < n) { const t = t0 + sw * i / n, r = r0 + (r1 - r0) * i / n; w[a] = ca + r * Math.cos(t); w[b] = cb + r * Math.sin(t); w[c] = s[c] + (q[c] - s[c]) * i / n; } put(v, w, print && !ext ? 0 : 1, sec / n, f); v = w; }
    p = q; if (print && !ext) { len.rapid += l; return; } cutStat(l, f, s, q);
    const lo = Math.min(t0, t0 + sw), hi = Math.max(t0, t0 + sw); for (let k = Math.ceil(lo / (Math.PI / 2)), m = 0; k * Math.PI / 2 <= hi && m < 4; k++, m++) { const w = [0, 0, 0]; w[a] = ca + r0 * Math.cos(k * Math.PI / 2); w[b] = cb + r0 * Math.sin(k * Math.PI / 2); w[c] = s[c]; grow(w); if (c !== 2) cur.zMin = Math.min(cur.zMin, w[2]); }
  }
  // 이 줄이 가리키는 자리 (안 쓴 축은 그대로)
  function target() {
    const q = p.slice(); for (let i = 0; i < 3; i++) { if (lathe && i === 1) continue; const k = 'XYZ'[i], m = lathe && i === 0 && dia ? 0.5 : 1; if (H(k)) q[i] = abs ? V(k) * u * m + off[i] : (Number.isNaN(p[i]) ? 0 : p[i]) + V(k) * u * m; }
    if (lathe) { if (H('U')) q[0] = (p[0] || 0) + V('U') * u * (dia ? 0.5 : 1); if (H('W')) q[2] = (p[2] || 0) + V('W') * u; } return q;
  }
  function dwell(ms) { if (H('X') && lathe) return V('X'); if (H('U') && lathe) return V('U'); if (H('S') && print) return V('S'); const v = V('P'); if (!(v > 0)) return 0; return print || ms || (!dot[15] && v >= 50) ? v / 1000 : v; }
  // 구멍 고정 사이클 (XY 평면, Z로)
  function drill(g) {
    if (plane !== 17 || g === 87) { hit(bad, 'G' + g, L); return; }
    const start = Number.isNaN(p[2]) ? 0 : p[2]; if (Number.isNaN(zi)) zi = start;
    if (H('Z')) cy.Z = V('Z') * u; if (H('R')) cy.R = V('R') * u; if (H('Q')) cy.Q = Math.abs(V('Q') * u); if (H('P')) cy.P = dwell();
    if (Number.isNaN(cy.Z)) { hit(note, 'cycle', L); return; }
    const rep = Math.max(1, Math.min(10000, Math.floor(H('L') ? V('L') : H('K') ? V('K') : 1)));
    for (let i = 0; i < rep && !full; i++) {
      const q = p.slice(); for (const [k, j] of [['X', 0], ['Y', 1]]) if (H(k)) q[j] = abs ? V(k) * u + off[j] : (Number.isNaN(p[j]) ? 0 : p[j]) + V(k) * u;
      const z0 = Number.isNaN(p[2]) ? zi : p[2], R = Number.isNaN(cy.R) ? z0 : abs ? cy.R + off[2] : zi + cy.R, Z = abs ? cy.Z + off[2] : R + cy.Z, at = z => [q[0], q[1], z];
      if (z0 < R - 1e-9) go([p[0], p[1], R], 0); go([q[0], q[1], p[2]], 0); go(at(R), 0);
      if ((g === 83 || g === 73) && cy.Q > 1e-6) { const clr = Math.min(PECK, cy.Q / 2); let d = R; for (let n = 0; d > Z + 1e-9 && n < 1e5 && !full; n++) { const e = Math.max(Z, d - cy.Q); if (n && g === 83) go(at(Math.min(R, d + clr)), 0); go(at(e), 1); d = e; if (d > Z + 1e-9) go(at(g === 83 ? R : Math.min(R, d + clr)), 0); } } else go(at(Z), 1);
      if (g !== 81 && g !== 73 && g !== 83) wait(cy.P || 0);
      if (g === 84 || g === 74 || g === 85 || g === 89) go(at(R), 1); else go(at(R), 0);
      if (ret98 && zi > R) go(at(zi), 0);
    }
  }
  // 선반 단일 사이클: G90 바깥·안지름, G94 앞면, G92 나사
  let box1 = null; function turnCycle(g) {
    const s = p.slice(), q = target(), old = motion === g && box1 && !G.some(x => x === g * 10) ? box1 : null; if (old) { if (!H('X') && !H('U')) q[0] = old.q[0]; if (!H('Z') && !H('W')) q[2] = old.q[2]; } // 이어지는 줄은 안 쓴 값을 기억
    const r = H('R') ? V('R') * u : old ? old.r : 0; box1 = { r, q: q.slice() };
    if (g === 94) { go([s[0], 0, q[2] + r], 0); go([q[0], 0, q[2]], 1); go([q[0], 0, s[2]], 1); go(s.slice(), 0); }
    else { go([q[0] + r, 0, s[2]], 0); go([q[0], 0, q[2]], 1, { thread: g === 92 }); go([s[0], 0, q[2]], g === 92 ? 0 : 1); go(s.slice(), 0); }
  }
  // 나사 복합 사이클 G76: Fanuc 두 줄(P·Q는 점이 없으면 1/1000 mm) 또는 LinuxCNC 한 줄(I·J·K는 지름 방식이면 지름 값)
  let g76 = { m: 1, r: 0, a: 60, q: 0, d: 0 }; function threadCycle() {
    const mic = k => V(k) * u * (dot[k.charCodeAt(0) - A] ? 1 : u === 1 ? 0.001 : 0.0001), s = p.slice(); let x1, ze, k, j, tan, out, D = [], lead, deg = 2;
    if (linux) {
      if (!(V('P') > 0 && H('Z') && V('J') > 0 && V('K') > 0 && H('I'))) return false; know(p); const h = dia ? 0.5 : 1; ze = target()[2]; k = V('K') * u * h; j = V('J') * u * h; lead = V('P') * u; const I = V('I') * u * h, sg = I < 0 ? 1 : -1; if (H('R')) deg = V('R'); else deg = 1; if (!(deg >= 1)) return false;
      x1 = s[0] + I - sg * k; tan = H('Q') ? Math.tan(V('Q') * Math.PI / 180) : 0; out = H('E') && V('L') >= 2 ? V('E') * u : 0; for (let n = 1; n < 2000; n++) { const d = j * n ** (1 / deg); if (d >= k - 1e-6) break; D.push(d); } D.push(k); for (let n = 0; n < (V('H') || 0) && n < 100; n++) D.push(k);
    } else {
      if (!H('X') && !H('Z') && !H('U') && !H('W')) { if (H('P')) { const v = Math.round(V('P')); g76.m = Math.max(1, Math.floor(v / 10000)); g76.r = Math.floor(v / 100) % 100; g76.a = v % 100; } if (H('Q')) g76.q = mic('Q'); if (H('R')) g76.d = V('R') * u; return true; }
      if (!(V('P') > 0 && V('Q') > 0 && F > 0) || (H('R') && Math.abs(V('R')) > 1e-9)) return false; know(p); const q = target(); x1 = q[0]; ze = q[2]; k = mic('P'); j = mic('Q'); lead = F * u; tan = Math.tan(g76.a * Math.PI / 360); out = g76.r * 0.1 * lead;
      let d = 0; for (let n = 1; d < k - g76.d - 1e-6 && n < 2000; n++) { d = Math.min(k - g76.d, Math.max(d + g76.q, j * Math.sqrt(n))); D.push(d); } for (let n = 0; n < g76.m; n++) D.push(k);
    }
    const up = s[0] >= x1 ? 1 : -1, dir = ze <= s[2] ? 1 : -1, f = F; F = lead / u;
    for (const d of D) { const z = (k - d) * tan * dir, x = x1 + up * (k - d), e = Math.min(out, Math.abs(s[0] - x)); go([s[0], 0, s[2] + z], 0); go([x, 0, s[2] + z], 0); go([x, 0, ze + z + out * dir], 1, { thread: true }); if (out) go([x + up * e, 0, ze + z], 1, { thread: true }); go([s[0], 0, ze + z], 0); go([s[0], 0, s[2] + z], 0); }
    go(s, 0); F = f; return true;
  }
  const RX = /([A-Z])\s*([-+]?)\s*(\d+\.?\d*|\.\d+)|(\S)/g, G = [], M = [], stack = []; let i = 0, steps = 0;
  const ret = () => { const t = stack[stack.length - 1]; if (--t.rep > 0) i = t.from; else { stack.pop(); i = t.back; if (t.home) go(t.home, 0); } };
  while (!full && !ended) {
    if (stack.length && stack[stack.length - 1].to != null && i > stack[stack.length - 1].to) { ret(); continue; }
    if (i >= lines.length) { if (stack.length && stack[stack.length - 1].to == null) { ret(); continue; } break; }
    if (++steps > 5e6) { full = true; break; } L = i++; let s = lines[L]; if (!s) continue;
    if (s.indexOf('(') >= 0 || s.indexOf(';') >= 0) {
      const c = []; s = s.replace(/\(([^)]*)\)?|;(.*)$/g, (_, a, b) => { c.push(a || b || ''); return ' '; });
      for (const x of c) { const z = /^\s*top Z(-?[\d.]+)/.exec(x); if (z) top = Math.max(top, +z[1]); const t = toolFrom(x, u); if (!t) continue; const m = /\bT\s*0*(\d+)\b/i.exec(x); if (m) { const n = lathe && +m[1] >= 100 ? Math.floor(+m[1] / 100) : +m[1]; if (!defs.has(n)) defs.set(n, t); } else if (!loose && /tool|mill|drill|tap|공구/i.test(x)) loose = t; }
    }
    s = s.toUpperCase().trim(); if (!s || s[0] === '%' || s[0] === '/' && opt.skip) continue; if (s[0] === '/') s = s.slice(1);
    if (/[#\[=]|\b(IF|WHILE|GOTO|DO\d|END\d|CALL)\b|^O\s*(<|\d+\s+[A-Z]{2})/.test(s)) { hit(bad, '#', L); continue; }
    if (/^[O:]\s*\d+/.test(s)) { if (stack.length === 0 && steps > 1 && (motion >= 0 || kd.n)) break; s = s.replace(/^[O:]\s*\d+/, ''); }
    if (print && !/^\s*(N\s*\d+\s*)?[GMT]\s*\d/.test(s)) continue; // 펌웨어 매크로 이름
    W.fill(NaN); dot.fill(0); G.length = M.length = 0; let junk = false; RX.lastIndex = 0; let m;
    while ((m = RX.exec(s))) { if (m[4]) { if (m[4] === '*' && print) break; junk = true; continue; } const v = +(m[2] + m[3]), k = m[1].charCodeAt(0) - A; if (m[1] === 'G') G.push(Math.round(v * 10)); else if (m[1] === 'M') M.push(Math.round(v)); else { W[k] = v; dot[k] = m[3].indexOf('.') >= 0 ? 1 : 0; } }
    if (junk) hit(bad, '?', L);
    // 방식 바꾸기
    const word = H('X') || H('Y') || H('Z') || (lathe && (H('U') || H('W'))); let mv = -1, one = 0, cyc = 0;
    for (const g of G) {
      if (g === 0 || g === 10 || g === 20 || g === 30 || g === 330 || g === 320) mv = g / 10; else if (!lathe && (g === 730 || g === 740 || g === 760 || (g >= 810 && g <= 890)) && g % 10 === 0) { mv = g / 10; if (motion < 70) { zi = NaN; cy.Z = cy.R = cy.Q = NaN; cy.P = 0; } }
      else if (g === 800) { motion = -1; } else if (g === 200 || (g === 700 && !lathe)) u = opt.unit === 'mm' ? 1 : 25.4; else if (g === 210 || (g === 710 && !lathe)) u = opt.unit === 'inch' ? 25.4 : 1;
      else if (lathe && !linux && word && (g === 900 || g === 920 || g === 940)) { cyc = g / 10; }
      else if (g === 900) abs = true; else if (g === 910) abs = false; else if (g === 901) { ijAbs = true; ijSet = true; } else if (g === 911) { ijAbs = false; ijSet = true; }
      else if (g === 170 || g === 180 || g === 190) plane = g / 10; else if (g === 930) fmode = 'inv'; else if (g === 940) fmode = 'min'; else if (g === 950) fmode = 'rev';
      else if (g === 980) { if (lathe && !linux) fmode = 'min'; else ret98 = true; } else if (g === 990) { if (lathe && !linux) fmode = 'rev'; else ret98 = false; }
      else if (g === 960) { css = true; if (H('D')) smax = V('D'); } else if (g === 970) css = false; else if (g === 70 && lathe) dia = true; else if (g === 80 && lathe) dia = false;
      else if (g === 40 || g === 280 || g === 300 || g === 530 || g === 920 || g === 520 || (lathe && (g === 500 || (g >= 700 && g <= 760)))) one = g;
      else if (g >= 540 && g <= 593) wcs.add(g); else if (g === 410 || g === 420) hit(note, 'comp', L);
      else if (print && (g === 100 || g === 110 || g === 290)) { one = -1; } else if (g === 50 && H('P') && !word || g === 80 || g === 70) { } else if (g === 100 || !QUIET.has(g)) { hit(bad, 'G' + g / 10, L); one = -1; }
    }
    if (H('F')) F = V('F'); if (one === 500 || (one === 920 && lathe && !word)) { if (H('S')) smax = V('S'); } else if (H('S') && !print) S = V('S');
    if (H('T')) { sel = lathe && V('T') >= 100 ? Math.floor(V('T') / 100) : V('T'); if ((lathe && !M.includes(6)) || !hasM6) { if (!cur || cur.n !== sel) { if (cur || kd.n) { changes++; wait(change); } setTool(sel); } } }
    let end = false, call = 0;
    for (const c of M) { if (c === 6) { if (cur && cur.n !== sel) { changes++; wait(change); } setTool(sel); } else if (c === 0 || c === 1) stops++; else if (c === 2 || c === 30) end = true; else if (c === 98 || c === 99) call = c; else if (print && c === 82) eAbs = true; else if (print && c === 83) eAbs = false; }
    for (const k of ['A', 'B', 'C']) if (H(k) && !lathe && !print) hit(bad, k, L);
    // 움직임
    if (one === 40) wait(dwell());
    else if (one === 280 || one === 300) { // 기계 원점: 중간 점까지 간 뒤는 어디인지 모름
      if (print) { const all = !G.includes(300) && !/[XYZ]/.test(s.replace(/^.*?G\s*28/, '')); for (let k = 0; k < 3; k++) if (all || s.indexOf('XYZ'[k]) >= 0) { p = p.slice(); p[k] = 0; off[k] = 0; } if (all) p = [0, 0, 0]; }
      else { if (word) go(target(), 0); p = p.slice(); for (let k = 0; k < 3; k++) if (!(lathe && k === 1) && (!word || H('XYZ'[k]) || (lathe && H(k ? 'W' : 'U')))) p[k] = NaN; hit(note, 'home', L); }
    }
    else if (one === 530) { if (word) { p = p.slice(); for (let k = 0; k < 3; k++) if (H('XYZ'[k])) p[k] = NaN; hit(note, 'home', L); if (mv >= 0) motion = mv; } }
    else if (one === 920) { if (print && H('E')) E = V('E'); if (word) { p = p.slice(); for (let k = 0; k < 3; k++) if (H('XYZ'[k])) { const v = V('XYZ'[k]) * u * (lathe && !k && dia ? 0.5 : 1); if (Number.isNaN(p[k])) { p[k] = v; off[k] = 0; } else off[k] = p[k] - v; } } }
    else if (one === 520) { for (let k = 0; k < 3; k++) if (H('XYZ'[k])) off[k] = V('XYZ'[k]) * u * (lathe && !k && dia ? 0.5 : 1); }
    else if (lathe && one === 760) { if (!threadCycle()) hit(bad, 'G76', L); motion = -1; }
    else if (lathe && one >= 700 && one < 760) { // 복합 사이클은 못 만듦 — 다듬질(G70)만 윤곽 줄을 따라감
      const a = Nmap.get(V('P')), b = Nmap.get(V('Q'));
      if (one === 700 && a != null && b != null && b >= a && stack.length < 8) { stack.push({ from: a, to: b, back: i, rep: 1, home: p.slice() }); i = a; motion = -1; }
      else { if (one !== 700 && a === undefined && !H('X') && !H('Z') && !H('P')) { /* 두 줄로 쓰는 사이클의 첫 줄 */ } else hit(bad, 'G' + one / 10, L); if (one !== 700 && b != null && b >= i) i = b + 1; }
    }
    else if (one === -1) { }
    else if (cyc) { motion = cyc; turnCycle(cyc); }
    else {
      if (mv >= 0) { if (mv < 70) zi = NaN; motion = mv; }
      if (motion >= 90) { if (word) turnCycle(motion); }
      else if (motion >= 70) { if (word) drill(motion); }
      else if (print) {
        let dE = 0; if (H('E') && motion >= 0) { dE = eAbs ? V('E') - E : V('E'); E = eAbs ? V('E') : E + V('E'); if (dE > 0) fil += dE; }
        if (word || (motion >= 2 && (H('I') || H('J')))) { const q = target(); if (motion >= 2) arc(q, motion === 3, dE > 1e-9); else if (motion >= 0) go(q, 1, { ext: dE > 1e-9 }); } else if (dE && F > 0) wait(Math.abs(dE) / F * 60);
      }
      else if (word || ((motion === 2 || motion === 3) && (H('I') || H('J') || H('K')))) {
        if (motion === 2 || motion === 3) arc(target(), motion === 3); else if (motion === 33 || motion === 32) { const f = F; if (H('K')) F = V('K'); go(target(), 1, { thread: true }); F = f; } else if (motion >= 0) go(target(), motion); else hit(note, 'nomode', L);
      }
    }
    if (call === 98) { // 하위 프로그램 (같은 파일 안)
      let n = V('P'), r = H('L') ? V('L') : 1; if (!Omap.has(n) && n > 9999) { r = Math.floor(n / 10000); n %= 10000; } const at = Omap.get(n);
      if (at == null || stack.length >= 8) hit(bad, 'M98', L); else if (r > 0) { stack.push({ from: at + 1, back: i, rep: r }); i = at + 1; }
    } else if (call === 99) { if (stack.length) ret(); else ended = true; }
    if (end) ended = true;
  }
  for (const t of tools) { const q = defs.get(t.n) || (tools.length === 1 ? loose || (defs.size === 1 ? [...defs.values()][0] : null) : null); if (q) Object.assign(t, q); t.known = !!q; if (t.zMin === Infinity) t.zMin = null; for (const k of ['f', 's']) if (t[k][0] === Infinity) t[k] = null; }
  if (wcs.size > 1) note.set('wcs', { n: wcs.size, line: 0 });
  const list = Q => [...Q].map(([k, v]) => ({ k, ...v }));
  return { kind, inch: inch0, lines, n: kd.n, pos: pos.done(), cut: kd.done(), line: ln.done(), tool: tl.done(), feed: fd.done(), tEnd: te.done(), dur: du.done(), time, t: { cut: tCut, rapid: tRapid, wait: tWait }, len, box: box[0] === Infinity ? null : box, tools: tools.filter(t => t.time > 0 || t.cut > 0), all: tools, changes, stops, filament: fil, bad: list(bad), note: list(note), full, last: L + 1, top: top === -Infinity ? null : top };
}

// 시각 t(초) → {i: 그 선분(-1 = 시작 전), f: 선분 안 비율, p}
export function gcodeAt(R, t) {
  if (!R.n) return { i: -1, f: 0, p: [0, 0, 0] }; let a = 0, b = R.n - 1; while (a < b) { const m = (a + b) >> 1; if (R.tEnd[m] >= t) b = m; else a = m + 1; }
  const f = t >= R.tEnd[a] ? 1 : Math.max(0, R.dur[a] > 0 ? 1 - (R.tEnd[a] - t) / R.dur[a] : 0), P = R.pos, o = a * 6; return { i: a, f, p: [0, 1, 2].map(k => P[o + k] + (P[o + 3 + k] - P[o + k]) * f) };
}

// 소재 윗면보다 낮은 곳에서 옆으로 가는 급속 이동 (밀링)
export function gcodeLow(R, zTop) {
  let n = 0, line = 0, last = -1; const P = R.pos;
  for (let i = 0; i < R.n; i++) { if (R.cut[i]) continue; const o = i * 6; if (Math.min(P[o + 2], P[o + 5]) < zTop - 1e-3 && Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1]) > 0.01) { if (R.line[i] !== last) { n++; last = R.line[i]; } if (!line) line = R.line[i] + 1; } }
  return n ? { n, line } : null;
}

// 처음 보일 소재 윗면: Draftline이 적어 둔 값(top Z), 없으면 절삭이 0 아래로 내려가면 0, 아니면 절삭이 지나는 가장 높은 곳
export function gcodeTop(R) {
  if (R.top != null) return R.top; if (!R.box) return 0; if (R.box[2] < -1e-6) return 0; let z = -Infinity; const P = R.pos; for (let i = 0; i < R.n; i++) if (R.cut[i]) { const o = i * 6; if (Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1]) > 0.01) z = Math.max(z, P[o + 2], P[o + 5]); } return z === -Infinity ? R.box[5] : z;
}

// 재료 제거 시뮬레이션용: 공구가 바뀔 때마다 끊은 구간들 (extras3d.js camSim이 읽는 모양)
export const GC_SIM_MAX = 300000;
export function gcodeSections(R, zTop) {
  const S = [], P = R.pos, bot = Math.min(R.box[2], zTop - 0.01); let q = null, pad = 0; const D = i => R.all[i].d > 0 ? R.all[i].d : 6;
  for (let i = 0; i < R.n; i++) {
    const o = i * 6, a = [P[o], P[o + 1], P[o + 2]], b = [P[o + 3], P[o + 4], P[o + 5]];
    if (!q || q.tool !== R.tool[i]) { q = { tool: R.tool[i], i0: i, moves: [{ t: 'rapid', p: a }], at: [] }; S.push(q); }
    const l = q.moves[q.moves.length - 1].p; if (l[0] !== a[0] || l[1] !== a[1] || l[2] !== a[2]) q.moves.push({ t: 'rapid', p: a });
    q.moves.push({ t: R.cut[i] ? 'feed' : 'rapid', p: b }); q.i1 = i;
  }
  const big = Math.max(...S.map(s => D(s.tool))) + 1; let len = 0;
  for (const s of S) {
    const t = R.all[s.tool], d = D(s.tool); pad = Math.max(pad, d + 1); const e = big - pad, B = R.box; // 칸 격자가 구간마다 같게
    s.opt = { op: t.type === 'ball' ? 'surf' : t.type === 'drill' || t.type === 'tap' ? 'drill' : 'pocket', cyc: t.type === 'tap' ? 'tap' : 'drill', tool: d, tp: 0, tip: t.tip || 118 }; s.info = { box: [B[0] - e, B[1] - e, B[3] + e, B[4] + e], cone: t.type === 'drill' ? d / 2 / Math.tan((t.tip || 118) * Math.PI / 360) : 0.01 };
    s.zTop = zTop; s.zBot = bot; len = 0; s.cum = new Float64Array(s.i1 - s.i0 + 2); for (let i = s.i0; i <= s.i1; i++) { const o = i * 6; if (R.cut[i]) len += Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]); s.cum[i - s.i0 + 1] = len; } s.tot = len;
  }
  S.forEach((s, i) => { s.before = S.slice(0, i); }); return S;
}
