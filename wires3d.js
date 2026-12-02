// Draftline 전선 배치 + 신호 (경로 계산, 굽힘 검사, 전기 특성, 오실로스코프·신호 발생기 화면)
import * as THREE from 'three';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- 전선 규격
export const WIRE_COLORS = [['red', '빨강', '#d0453a'], ['black', '검정', '#2a2d30'], ['blue', '파랑', '#3d72c8'], ['yellow', '노랑', '#e0b23a'], ['green', '초록', '#3f9a4b'],
  ['white', '흰색', '#e8ecee'], ['orange', '주황', '#e07b24'], ['brown', '갈색', '#8a5a3a'], ['gray', '회색', '#8d979f'], ['purple', '보라', '#8e6fc1']];
export const wireHex = c => (WIRE_COLORS.find(w => w[0] === c) || WIRE_COLORS[0])[2];
// [단면적 sq(mm²), 피복 포함 바깥지름 mm, 표시] — 자동차·기기용 PVC 전선의 대표값
export const GAUGES = [[0.3, 1.4, '0.3 sq (AWG 22)'], [0.5, 1.6, '0.5 sq (AWG 20)'], [0.75, 1.9, '0.75 sq (AWG 18)'], [1.25, 2.3, '1.25 sq (AWG 16)'],
  [2, 2.8, '2 sq (AWG 14)'], [3.5, 3.6, '3.5 sq (AWG 12)'], [5.5, 4.4, '5.5 sq (AWG 10)']];
export const gaugeOf = sq => GAUGES.find(g => g[0] === +sq) || GAUGES[1];
export const wireOD = w => gaugeOf(w.sq)[1];
export const WIRE_DEFAULT = { name: '', from: '', to: '', color: 'red', sq: 0.5, shape: 'smooth', bendK: 6, margin: 10, load: 1e6, pts: [] };

export const RHO_CU = 0.0172;      // 구리 저항률 Ω·mm²/m (20 °C)
export const C_PER_M = 80e-12;     // 전선 1 m당 대지 정전용량 (대표값)
export const C_PROBE = 15e-12;     // 오실로스코프 프로브 입력 용량
export const VEL = 0.66 * 299792458; // PVC 전선 신호 전파 속도

// ---------------------------------------------------------------- 경로
// 반환: { pts:[V3], bend:[반지름 per sample (Infinity=직선)], len }
export function wirePath(w) {
  const P = w.pts.map(p => V3(+p[0], +p[1], +p[2]));
  if (P.length < 2) return { pts: P, bend: P.map(() => Infinity), len: 0, corners: [] };
  const od = wireOD(w), step = Math.max(od * 0.6, 0.5);
  let out = [], corners = [];
  if (w.shape === 'ortho') {
    // 꺾은선 + 모서리마다 굽힘 반지름 R로 둥글림 (구간이 짧으면 R이 줄어듦)
    const Rw = Math.max(od * (+w.bendK || 6), od);
    out.push(P[0].clone());
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      const u = V3().subVectors(a, b), v = V3().subVectors(c, b), lu = u.length(), lv = v.length();
      if (lu < 1e-6 || lv < 1e-6) continue;
      u.divideScalar(lu); v.divideScalar(lv);
      const th = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));   // 두 구간 사이 각
      if (th > Math.PI - 1e-3) { out.push(b.clone()); continue; }  // 거의 일직선
      const half = th / 2, tWant = Rw / Math.tan(half), t = Math.min(tWant, lu * 0.5, lv * 0.5), R = t * Math.tan(half);
      const p1 = b.clone().addScaledVector(u, t), p2 = b.clone().addScaledVector(v, t);
      const bis = V3().addVectors(u, v).normalize(), cen = b.clone().addScaledVector(bis, R / Math.sin(half));
      const s1 = V3().subVectors(p1, cen), s2 = V3().subVectors(p2, cen), ang = s1.angleTo(s2);
      const n = Math.max(3, Math.ceil(ang * R / step));
      const ax = V3().crossVectors(s1, s2).normalize();
      corners.push({ at: b.clone(), R, want: Rw });
      for (let k = 0; k <= n; k++) { const q = s1.clone().applyAxisAngle(ax, ang * k / n).add(cen); q.userData = R; out.push(q); }
    }
    out.push(P[P.length - 1].clone());
    // 직선 구간 촘촘히
    const dense = [out[0]];
    for (let i = 1; i < out.length; i++) {
      const a = out[i - 1], b = out[i], d = a.distanceTo(b), n = (a.userData && b.userData) ? 1 : Math.max(1, Math.ceil(d / (step * 4)));
      for (let k = 1; k <= n; k++) { const q = a.clone().lerp(b, k / n); if (k === n) q.userData = b.userData; dense.push(q); }
    }
    out = dense;
  } else {
    const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
    const L = curve.getLength(), n = Math.min(4000, Math.max(16, Math.ceil(L / step)));
    out = curve.getSpacedPoints(n);
  }
  // 굽힘 반지름: 연속한 세 점의 외접원
  const bend = out.map(() => Infinity);
  for (let i = 1; i < out.length - 1; i++) {
    if (w.shape === 'ortho') { if (out[i].userData) bend[i] = out[i].userData; continue; }
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a);
    const area2 = V3().crossVectors(V3().subVectors(b, a), V3().subVectors(c, a)).length();
    if (area2 > 1e-9) bend[i] = ab * bc * ca / (2 * area2);
  }
  let len = 0; for (let i = 1; i < out.length; i++) len += out[i - 1].distanceTo(out[i]);
  return { pts: out, bend, len, corners };
}

// 경로를 따라가는 곡선 (TubeGeometry용)
export class PolyCurve extends THREE.Curve {
  constructor(pts) { super(); this.p = pts; this.acc = [0]; for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1] + pts[i - 1].distanceTo(pts[i])); }
  getPoint(t, target = new THREE.Vector3()) {
    const L = this.acc[this.acc.length - 1] * Math.max(0, Math.min(1, t)); let lo = 0, hi = this.acc.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.acc[m] < L) lo = m; else hi = m; }
    const seg = this.acc[hi] - this.acc[lo], k = seg > 0 ? (L - this.acc[lo]) / seg : 0;
    return target.copy(this.p[lo]).lerp(this.p[hi], k);
  }
}

// ---------------------------------------------------------------- 전기: 신호가 흐르는 길 찾기
// 전선의 '시작'이 발생기 이름(GEN1…)이면 그 신호, 다른 전선의 '끝'과 같으면 그 전선을 거쳐 옴
export function resolveNet(wires, gens, wid, lenOf) {
  const byTo = new Map(); for (const w of wires) if (w.to) byTo.set(w.to.trim().toLowerCase(), w);
  let w = wires.find(x => x.id === wid), R = 0, C = 0, len = 0; const path = [], seen = new Set();
  while (w && !seen.has(w.id)) {
    seen.add(w.id); path.unshift(w.id);
    const L = lenOf(w) * (1 + (+w.margin || 0) / 100) / 1000; // m
    R += RHO_CU * L / (+w.sq || 0.5); C += C_PER_M * L; len += L;
    const key = (w.from || '').trim().toLowerCase();
    const gi = gens.findIndex(g => g.name.toLowerCase() === key);
    if (gi >= 0) return { gi, R, C, len, path };
    w = byTo.get(key);
  }
  return { gi: -1, R, C, len, path, loop: !!(w && seen.has(w.id)) };
}
// 끝 부하까지 포함한 1차 RC 모델
export function probeModel(net, gen, load) {
  const Rs = gen ? (+gen.rs || 0) : 0, Rc = Rs + net.R, Rl = +load > 0 ? +load : 1e6;
  const G = Rl / (Rc + Rl), Rth = Rc * Rl / (Rc + Rl), tau = Rth * (net.C + C_PROBE);
  return { G, tau, delay: net.len / VEL, Rc, Rl };
}

// ---------------------------------------------------------------- 파형
export const WAVES = [['sine', '사인', 'M1 10C4 -1 7 -1 10 10S16 21 19 10'], ['square', '사각', 'M1 15V5h5v10h5V5h5v10h3'], ['triangle', '삼각', 'M1 15l4.5-10 4.5 10 4.5-10 4.5 10'],
  ['saw', '톱니', 'M1 15L9 5v10l8-10v10'], ['pulse', '펄스', 'M1 15h3V5h2v10h7V5h2v10h4'], ['dc', 'DC', 'M1 8h18'], ['noise', '노이즈', 'M1 10l2-4 1 7 2-9 2 8 1-5 2 6 2-7 2 9 2-5 2 3']];
export const GEN_DEFAULT = () => [
  { name: 'GEN1', on: true, wave: 'square', freq: 1000, amp: 5, offset: 2.5, duty: 50, phase: 0, rs: 50 },
  { name: 'GEN2', on: false, wave: 'sine', freq: 1000, amp: 2, offset: 0, duty: 50, phase: 0, rs: 50 }];
export const SCOPE_DEFAULT = () => ({ ch: [{ probe: 'gen:0' }], time: 'auto', trig: { mode: 'off', ch: 0, level: 2.5 }, meter: false });
const noiseAt = n => { let x = Math.imul(n | 0, 0x9E3779B1) ^ 0x85ebca6b; x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x ^= x >>> 12; return ((x >>> 0) / 4294967296) * 2 - 1; };
export function genValue(g, t) {
  if (!g || !g.on) return 0;
  const A = (+g.amp || 0) / 2, off = +g.offset || 0, f = Math.max(1e-9, +g.freq || 1);
  if (g.wave === 'dc') return off;
  const ph = (((t * f + (+g.phase || 0) / 360) % 1) + 1) % 1, duty = Math.max(0.1, Math.min(99.9, +g.duty || 50)) / 100;
  let s;
  switch (g.wave) {
    case 'sine': s = Math.sin(TAU * ph); break;
    case 'square': case 'pulse': s = ph < duty ? 1 : -1; break;
    case 'triangle': s = ph < 0.5 ? -1 + 4 * ph : 3 - 4 * ph; break;
    case 'saw': s = -1 + 2 * ph; break;
    case 'noise': s = noiseAt(Math.floor(t * f * 50)); break;
    default: s = 0;
  }
  return off + A * s;
}
// 프로브 지점 파형: 발생기 → (지연) → 1차 RC 필터 → 부하 분압
export function sampleProbe(m, t0, T, N) {
  const out = new Float32Array(N), dt = T / Math.max(1, N - 1);
  if (!m || !m.gen || !m.gen.on) return out;
  const src = t => m.G * genValue(m.gen, t - m.delay);
  if (!(m.tau > dt * 0.02)) { for (let i = 0; i < N; i++) out[i] = src(t0 + i * dt); return out; }
  const a = 1 - Math.exp(-dt / m.tau), warm = Math.min(20000, Math.ceil(8 * m.tau / dt));
  let y = m.G * (+m.gen.offset || 0);
  for (let i = -warm; i < N; i++) { const t = t0 + i * dt; y += a * (src(t) - y); if (i >= 0) out[i] = y; }
  return out;
}
export function measure(v, dt) {
  if (!v.length) return null;
  let mx = -Infinity, mn = Infinity, s = 0, s2 = 0;
  for (const x of v) { if (x > mx) mx = x; if (x < mn) mn = x; s += x; s2 += x * x; }
  const avg = s / v.length, rms = Math.sqrt(s2 / v.length), mid = (mx + mn) / 2, hy = (mx - mn) * 0.1;
  let first = -1, last = -1, n = 0, armed = false;
  if (mx - mn > 1e-9) for (let i = 0; i < v.length; i++) { if (v[i] < mid - hy) armed = true; else if (armed && v[i] > mid + hy) { armed = false; if (first < 0) first = i; last = i; n++; } }
  return { max: mx, min: mn, pp: mx - mn, avg, rms, freq: n >= 2 ? (n - 1) / ((last - first) * dt) : NaN };
}

// ---------------------------------------------------------------- 단위 표시
const pref = (v, unit, list = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]) => {
  if (!isFinite(v)) return '—'; if (v === 0) return '0 ' + unit;
  const a = Math.abs(v); for (const [k, p] of list) if (a >= k * 0.9995) { const x = v / k; return `${+x.toPrecision(3)} ${p}${unit}`; }
  const [k, p] = list[list.length - 1]; return `${+(v / k).toPrecision(3)} ${p}${unit}`;
};
export const fmtV = v => pref(v, 'V', [[1, ''], [1e-3, 'm'], [1e-6, 'µ']]);
export const fmtT = v => pref(v, 's', [[1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n']]);
export const fmtF = v => pref(v, 'Hz', [[1e6, 'M'], [1e3, 'k'], [1, '']]);
export const fmtR = v => pref(v, 'Ω', [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm']]);
const nice125 = x => { const e = Math.pow(10, Math.floor(Math.log10(x))), m = x / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
const TIMES = []; for (let e = -6; e <= 0; e++) for (const m of [1, 2, 5]) TIMES.push(m * Math.pow(10, e)); TIMES.push(10);

// ---------------------------------------------------------------- 오실로스코프 · 신호 발생기 화면
const CH_COLORS = ['#7b8cff', '#f2c14e', '#4fd1db', '#ff7aa8'];
const CSS = `
#scopeDock{position:absolute;left:0;right:0;bottom:0;z-index:5;display:flex;flex-direction:column;background:#0b0c10;color:#d9dde6;border-top:1px solid #23252e;font-family:var(--sans);min-height:180px}
#scopeDock .sd-grip{position:absolute;left:0;right:0;top:-4px;height:8px;cursor:ns-resize}
#scopeDock .sd-top{display:flex;align-items:center;gap:8px;padding:0 10px;height:50px;border-bottom:1px solid #1d1f27;flex:none;overflow-x:auto;scrollbar-width:none}
#scopeDock .sd-tab{display:flex;align-items:center;gap:8px;height:100%;padding:0 10px;font-size:14px;font-weight:600;color:#8b90a0;border-bottom:2px solid transparent;white-space:nowrap}
#scopeDock .sd-tab[aria-selected="true"]{color:#fff;border-color:#b69cff}
#scopeDock .sd-tab svg,#scopeDock .sd-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}
#scopeDock .sd-sp{flex:1}
#scopeDock .sd-btn{display:flex;align-items:center;gap:8px;height:34px;padding:0 12px;border:1px solid #262833;border-radius:8px;background:#0f1016;color:#d9dde6;font-size:13px;white-space:nowrap}
#scopeDock .sd-btn:hover{background:#171922}
#scopeDock .sd-btn[aria-pressed="true"]{border-color:#7b8cff;color:#fff;background:#151833}
#scopeDock .sd-btn .k{font-family:var(--mono);font-size:11px;letter-spacing:.12em;color:#6c7183}
#scopeDock .sd-btn .v{font-family:var(--mono)}
#scopeDock .sd-sep{width:1px;height:22px;background:#262833;flex:none}
#scopeDock .sd-chips{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #1d1f27;flex:none;overflow-x:auto;scrollbar-width:none}
#scopeDock .sd-chip{display:flex;align-items:center;gap:8px;height:30px;padding:0 12px;border:1px solid #262833;border-radius:16px;font-family:var(--mono);font-size:13px;color:#aab0c0;white-space:nowrap;background:#0f1016}
#scopeDock .sd-chip i{width:9px;height:9px;border-radius:50%;flex:none}
#scopeDock .sd-chip select{background:transparent;color:inherit;border:0;font:inherit;max-width:180px}
#scopeDock .sd-chip select option{background:#0f1016}
#scopeDock .sd-chip .x{color:#6c7183;padding:0 2px}
#scopeDock .sd-chip .x:hover{color:#ff7a7a}
#scopeDock .sd-add{border-style:dashed;color:#8b90a0}
#scopeDock .sd-body{position:relative;flex:1;min-height:0}
#scopeDock canvas{position:absolute;inset:0;width:100%;height:100%}
#scopeDock .sd-meter{position:absolute;right:10px;top:8px;background:rgba(12,13,18,.92);border:1px solid #262833;border-radius:8px;padding:6px 10px;font-family:var(--mono);font-size:12px;display:grid;gap:2px 14px;font-variant-numeric:tabular-nums;pointer-events:none}
#scopeDock .sd-meter b{font-weight:500;color:#fff}
#scopeDock .sd-meter .h{color:#6c7183}
#scopeDock .sd-pop{position:fixed;z-index:50;min-width:200px;background:#12131a;border:1px solid #2a2c38;border-radius:10px;padding:8px;box-shadow:0 10px 30px rgba(0,0,0,.5);color:#d9dde6;font-size:13px}
#scopeDock .sd-pop button.it{display:block;width:100%;text-align:left;padding:6px 10px;border-radius:6px;font-family:var(--mono)}
#scopeDock .sd-pop button.it:hover,#scopeDock .sd-pop button.it[aria-pressed="true"]{background:#1d2030;color:#fff}
#scopeDock .sd-pop label{display:grid;grid-template-columns:70px 1fr;align-items:center;gap:8px;margin:6px 4px}
#scopeDock input,#scopeDock select.f{background:#0b0c10;color:#e6e9f0;border:1px solid #2a2c38;border-radius:6px;padding:5px 7px;font-family:var(--mono);font-size:13px;width:100%;box-sizing:border-box;min-width:0}
#scopeDock .sd-gen{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;padding:12px;overflow:auto;height:100%;box-sizing:border-box}
#scopeDock .sd-card{border:1px solid #23252e;border-radius:12px;padding:12px;background:#0f1016;display:flex;flex-direction:column;gap:10px}
#scopeDock .sd-card h3{margin:0;font-size:14px;display:flex;align-items:center;gap:8px;font-family:var(--mono)}
#scopeDock .sd-card h3 .sd-sp{flex:1}
#scopeDock .sd-waves{display:flex;flex-wrap:wrap;gap:4px}
#scopeDock .sd-waves button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 8px;border:1px solid #262833;border-radius:8px;font-size:11px;color:#8b90a0;min-width:46px}
#scopeDock .sd-waves button svg{width:22px;height:16px;stroke:currentColor;fill:none;stroke-width:1.5}
#scopeDock .sd-waves button[aria-pressed="true"]{border-color:#7b8cff;color:#fff;background:#151833}
#scopeDock .sd-fl{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 8px;align-items:center;font-size:12px}
#scopeDock .sd-fl span{color:#8b90a0}
#scopeDock .sd-fl em{font-style:normal;color:#6c7183;font-family:var(--mono)}
#scopeDock .sd-sw{position:relative;width:38px;height:20px;border-radius:10px;background:#2a2c38;flex:none}
#scopeDock .sd-sw::after{content:"";position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#8b90a0;transition:.15s}
#scopeDock .sd-sw[aria-pressed="true"]{background:#3a3f88}
#scopeDock .sd-sw[aria-pressed="true"]::after{left:21px;background:#fff}
#scopeDock .sd-prev{height:64px;position:relative;border-radius:8px;background:#07080b;border:1px solid #1d1f27}
#scopeDock .sd-hint{font-size:12px;color:#6c7183;line-height:1.5;margin:0}
`;

export function createScopeDock(stage, api) {
  if (!document.getElementById('scopeCss')) { const st = document.createElement('style'); st.id = 'scopeCss'; st.textContent = CSS; document.head.appendChild(st); }
  const el = document.createElement('div'); el.id = 'scopeDock'; el.className = 'only3d'; el.hidden = true; stage.appendChild(el);
  let tab = 'scope', running = true, t0 = 0, last = 0, raf = 0, hoverX = null, height = 320, pop = null, vr = null, lastMeas = [];
  const S = () => api.get(), sc = () => S().scope, gens = () => S().gens;
  const save = () => api.save();

  function timeWindow() {
    const s = sc(); if (s.time !== 'auto') return +s.time;
    const ch = s.ch.map(c => api.model(c.probe)).find(m => m && m.gen && m.gen.on && m.gen.wave !== 'dc');
    const f = ch ? +ch.gen.freq : 1000; return nice125(4 / Math.max(1e-6, f));
  }
  function header() {
    const s = sc(), tr = s.trig, T = timeWindow();
    const trTxt = tr.mode === 'off' ? 'Off' : `${tr.mode === 'rise' ? '↑' : '↓'} CH${tr.ch + 1} ${fmtV(tr.level)}`;
    return `<div class="sd-grip" title="끌어서 높이 조절"></div><div class="sd-top">
      <button class="sd-tab" data-tab="scope" aria-selected="${tab === 'scope'}"><svg viewBox="0 0 16 16"><path d="M1 8h3l2-5 3 10 2-5h4"/></svg>오실로스코프</button>
      <button class="sd-tab" data-tab="gen" aria-selected="${tab === 'gen'}"><svg viewBox="0 0 16 16"><path d="M1 11V5h4v6h4V5h4v6h2"/></svg>신호 발생기</button>
      <span class="sd-sp"></span>
      ${tab === 'scope' ? `<button class="sd-btn" data-a="meter" aria-pressed="${!!s.meter}"><svg viewBox="0 0 16 16"><path d="M2 12a6 6 0 1112 0"/><path d="M8 12l3-4"/></svg>측정</button><span class="sd-sep"></span>
      <button class="sd-btn" data-a="trig"><span class="k">TRIGGER</span><span class="v">${esc(trTxt)}</span><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></button>
      <button class="sd-btn" data-a="time"><span class="k">TIME</span><span class="v">${s.time === 'auto' ? '자동 ' : ''}${fmtT(T)}</span><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></button>
      <button class="sd-btn" data-a="run" title="${running ? '멈춤' : '계속'}" aria-label="${running ? '멈춤' : '계속'}">${running ? '<svg viewBox="0 0 16 16"><path d="M5 3v10M11 3v10"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 3l9 5-9 5z"/></svg>'}</button>
      <button class="sd-btn" data-a="more" aria-label="더 보기"><svg viewBox="0 0 16 16"><circle cx="3" cy="8" r=".8"/><circle cx="8" cy="8" r=".8"/><circle cx="13" cy="8" r=".8"/></svg></button><span class="sd-sep"></span>` : ''}
      <button class="sd-btn" data-a="close" title="접기" aria-label="접기"><svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 9.5h12M6 6l2 2 2-2"/></svg></button></div>`;
  }
  function chips() {
    const s = sc(), probes = api.probes();
    let h = `<div class="sd-chips">`;
    s.ch.forEach((c, i) => {
      h += `<span class="sd-chip"><i style="background:${CH_COLORS[i]}"></i><select data-ch="${i}" aria-label="CH${i + 1} 측정 위치">${probes.map(p => `<option value="${esc(p.id)}" ${p.id === c.probe ? 'selected' : ''}>CH${i + 1} · ${esc(p.label)}</option>`).join('')}${probes.some(p => p.id === c.probe) ? '' : `<option selected value="${esc(c.probe)}">CH${i + 1} · (없음)</option>`}</select><span class="v" data-live="${i}">—</span>${s.ch.length > 1 ? `<button class="x" data-delch="${i}" aria-label="채널 지우기">×</button>` : ''}</span>`;
    });
    h += `<span class="sd-sp"></span>${s.ch.length < 4 ? `<button class="sd-chip sd-add" data-a="addch">＋ 채널</button>` : ''}</div>`;
    return h;
  }
  function genHTML() {
    let h = `<div class="sd-gen">`;
    gens().forEach((g, i) => {
      const per = g.wave === 'square' || g.wave === 'pulse';
      const [fv, fu] = g.freq >= 1e6 ? [g.freq / 1e6, 1e6] : g.freq >= 1e3 ? [g.freq / 1e3, 1e3] : [g.freq, 1];
      h += `<div class="sd-card"><h3>${esc(g.name)}<span class="sd-sp"></span><span class="sd-hint">${g.on ? '출력 켜짐' : '출력 꺼짐'}</span><button class="sd-sw" data-gon="${i}" aria-pressed="${!!g.on}" aria-label="${esc(g.name)} 출력"></button></h3>
        <div class="sd-waves">${WAVES.map(([k, l, d]) => `<button data-gw="${i}:${k}" aria-pressed="${g.wave === k}"><svg viewBox="0 0 20 20"><path d="${d}"/></svg>${l}</button>`).join('')}</div>
        <div class="sd-fl">
          <span>주파수</span><input data-gf="${i}:freq" inputmode="decimal" value="${+fv.toPrecision(6)}" ${g.wave === 'dc' ? 'disabled' : ''}><select class="f" data-gu="${i}">${[[1, 'Hz'], [1e3, 'kHz'], [1e6, 'MHz']].map(([k, l]) => `<option value="${k}" ${k === fu ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span>진폭</span><input data-gf="${i}:amp" inputmode="decimal" value="${g.amp}" ${g.wave === 'dc' ? 'disabled' : ''}><em>Vpp</em>
          <span>오프셋</span><input data-gf="${i}:offset" inputmode="decimal" value="${g.offset}"><em>V</em>
          ${per ? `<span>듀티</span><input data-gf="${i}:duty" inputmode="decimal" value="${g.duty}"><em>%</em>` : ''}
          <span>위상</span><input data-gf="${i}:phase" inputmode="decimal" value="${g.phase}"><em>°</em>
          <span>출력 저항</span><select class="f" data-gf="${i}:rs">${[[50, '50 Ω'], [600, '600 Ω'], [0, '0 Ω (이상적)']].map(([k, l]) => `<option value="${k}" ${+g.rs === k ? 'selected' : ''}>${l}</option>`).join('')}</select><em></em>
        </div><div class="sd-prev"><canvas data-prev="${i}"></canvas></div></div>`;
    });
    h += `<div class="sd-card"><h3>연결 방법</h3><p class="sd-hint">3D 화면의 <b>전선</b> 도구로 전선을 그리고, 전선의 <b>시작</b>을 <b>GEN1</b>이나 <b>GEN2</b>로 정하면 이 신호가 전선을 따라 흐릅니다. 다른 전선의 <b>끝</b> 이름을 시작으로 적으면 이어서 연결됩니다.</p>
      <p class="sd-hint">오실로스코프 채널에서 전선 끝을 고르면 전선 길이·굵기로 계산한 저항과 정전용량, 끝 부하 저항 때문에 바뀐 파형(감쇠·둔해진 모서리·지연)을 볼 수 있습니다.</p></div></div>`;
    return h;
  }
  function render() {
    closePop();
    el.innerHTML = header() + (tab === 'scope' ? chips() + `<div class="sd-body"><canvas id="sdCv"></canvas>${sc().meter ? '<div class="sd-meter" id="sdMeter"></div>' : ''}</div>` : `<div class="sd-body">${genHTML()}</div>`);
    if (tab === 'gen') drawPreviews(); else frame(true);
  }
  // ---- 팝업 메뉴
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function openPop(anchor, html, bind) {
    closePop(); pop = document.createElement('div'); pop.className = 'sd-pop'; pop.innerHTML = html; el.appendChild(pop);
    const r = anchor.getBoundingClientRect(), pr = pop.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(innerWidth - pr.width - 8, r.right - pr.width)) + 'px';
    pop.style.top = (r.top - pr.height - 6 > 8 ? r.top - pr.height - 6 : r.bottom + 6) + 'px';
    bind(pop);
  }
  document.addEventListener('pointerdown', e => { if (pop && !pop.contains(e.target) && !e.target.closest('[data-a]')) closePop(); }, true);

  el.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    if (t.dataset.delch) { sc().ch.splice(+t.dataset.delch, 1); if (sc().trig.ch >= sc().ch.length) sc().trig.ch = 0; save(); render(); return; }
    if (t.dataset.gon) { const g = gens()[+t.dataset.gon]; g.on = !g.on; save(); render(); return; }
    if (t.dataset.gw) { const [i, k] = t.dataset.gw.split(':'); gens()[+i].wave = k; if (k === 'pulse' && +gens()[+i].duty === 50) gens()[+i].duty = 10; if (k === 'square') gens()[+i].duty = 50; save(); render(); return; }
    const a = t.dataset.a; if (!a) return;
    const s = sc();
    if (a === 'close') { api.toggle(false); return; }
    if (a === 'meter') { s.meter = !s.meter; save(); render(); return; }
    if (a === 'run') { running = !running; render(); return; }
    if (a === 'addch') { const used = new Set(s.ch.map(c => c.probe)), p = api.probes().find(p => !used.has(p.id)) || api.probes()[0]; s.ch.push({ probe: p ? p.id : 'gen:0' }); save(); render(); return; }
    if (a === 'time') {
      if (pop) { closePop(); return; }
      openPop(t, `<button class="it" data-t="auto" aria-pressed="${s.time === 'auto'}">자동 (주기 약 4개)</button>` + TIMES.map(v => `<button class="it" data-t="${v}" aria-pressed="${+s.time === v}">${fmtT(v)} <span style="color:#6c7183">(${fmtT(v / 10)}/칸)</span></button>`).join(''),
        p => { p.style.maxHeight = '320px'; p.style.overflow = 'auto'; p.onclick = ev => { const b = ev.target.closest('[data-t]'); if (!b) return; s.time = b.dataset.t === 'auto' ? 'auto' : +b.dataset.t; save(); render(); }; });
      return;
    }
    if (a === 'trig') {
      if (pop) { closePop(); return; }
      const tr = s.trig;
      openPop(t, `<div style="display:flex;gap:4px;margin-bottom:4px">${[['off', 'Off'], ['rise', '↑ 상승'], ['fall', '↓ 하강']].map(([k, l]) => `<button class="it" style="text-align:center" data-m="${k}" aria-pressed="${tr.mode === k}">${l}</button>`).join('')}</div>
        <label>소스<select class="f" id="trCh">${s.ch.map((c, i) => `<option value="${i}" ${tr.ch === i ? 'selected' : ''}>CH${i + 1}</option>`).join('')}</select></label>
        <label>레벨 (V)<input id="trLv" inputmode="decimal" value="${tr.level}"></label><p class="sd-hint" style="margin:4px">신호가 레벨을 지나는 순간을 화면 가운데에 고정합니다.</p>`,
        p => {
          p.onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) return; tr.mode = b.dataset.m; save(); render(); };
          p.querySelector('#trCh').onchange = ev => { tr.ch = +ev.target.value; save(); el.querySelector('[data-a="trig"] .v').textContent = `${tr.mode === 'off' ? 'Off' : (tr.mode === 'rise' ? '↑' : '↓') + ' CH' + (tr.ch + 1) + ' ' + fmtV(tr.level)}`; };
          p.querySelector('#trLv').onchange = ev => { const v = parseFloat(ev.target.value); if (isFinite(v)) { tr.level = v; save(); } };
        });
      return;
    }
    if (a === 'more') {
      if (pop) { closePop(); return; }
      openPop(t, `<button class="it" data-m="csv">파형 데이터 CSV</button><button class="it" data-m="png">화면 PNG 저장</button><button class="it" data-m="fit">세로 범위 다시 맞춤</button>`, p => {
        p.onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) return; closePop();
          if (b.dataset.m === 'fit') { vr = null; frame(true); }
          if (b.dataset.m === 'png') { const cv = el.querySelector('#sdCv'); if (cv) cv.toBlob(bl => api.download('draftline-scope.png', bl)); }
          if (b.dataset.m === 'csv') api.text('파형 데이터 CSV', '시간과 채널별 전압입니다. 엑셀에 붙여넣거나 .csv로 저장하세요.', csvData(), 'draftline-scope.csv'); };
      });
    }
  });
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.ch !== undefined) { sc().ch[+t.dataset.ch].probe = t.value; vr = null; save(); render(); return; }
    if (t.dataset.gu !== undefined) { const i = +t.dataset.gu, inp = el.querySelector(`[data-gf="${i}:freq"]`), v = parseFloat(inp.value); if (v > 0) { gens()[i].freq = v * +t.value; save(); drawPreviews(); } return; }
    if (t.dataset.gf) {
      const [i, k] = t.dataset.gf.split(':'), g = gens()[+i]; let v = parseFloat(t.value);
      if (!isFinite(v)) { render(); return; }
      if (k === 'freq') { const u = +el.querySelector(`[data-gu="${i}"]`).value; v = Math.max(0.001, Math.min(50e6, v * u)); }
      if (k === 'duty') v = Math.max(0.1, Math.min(99.9, v));
      if (k === 'amp') v = Math.max(0, Math.min(40, v));
      g[k] = v; save(); render();
    }
  });
  el.addEventListener('keydown', e => e.stopPropagation());
  // 높이 조절
  el.addEventListener('pointerdown', e => {
    if (!e.target.classList.contains('sd-grip')) return;
    const y0 = e.clientY, h0 = height; e.target.setPointerCapture(e.pointerId);
    const mv = ev => { height = Math.max(180, Math.min(stage.clientHeight - 80, h0 + y0 - ev.clientY)); layout(); };
    const up = () => { e.target.removeEventListener('pointermove', mv); e.target.removeEventListener('pointerup', up); };
    e.target.addEventListener('pointermove', mv); e.target.addEventListener('pointerup', up);
  });
  el.addEventListener('pointermove', e => { if (e.target.id === 'sdCv') { hoverX = e.offsetX; if (!running) frame(true); } });
  el.addEventListener('pointerleave', () => { hoverX = null; if (!running) frame(true); });
  function layout() { const h = Math.min(height, Math.max(180, stage.clientHeight - 80)); el.style.height = h + 'px'; api.layout(el.hidden ? 0 : h); frame(true); if (tab === 'gen') drawPreviews(); }

  // ---- 그리기
  const fit = cv => { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } return { w: r.width, h: r.height, d }; };
  function drawPreviews() {
    el.querySelectorAll('[data-prev]').forEach(cv => {
      const g = gens()[+cv.dataset.prev], { w, h, d } = fit(cv), c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
      const T = g.wave === 'dc' ? 1 : 2 / g.freq, N = Math.max(2, Math.round(w)), v = []; for (let i = 0; i < N; i++) v.push(genValue({ ...g, on: true }, T * i / (N - 1)));
      let mx = Math.max(...v, 0), mn = Math.min(...v, 0); if (mx - mn < 1e-9) { mx += 1; mn -= 1; } const pad = (mx - mn) * 0.15; mx += pad; mn -= pad;
      const Y = x => h - (x - mn) / (mx - mn) * h;
      c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(0, Y(0)); c.lineTo(w, Y(0)); c.stroke(); c.setLineDash([]);
      c.strokeStyle = g.on ? '#7b8cff' : '#4a4f63'; c.lineWidth = 1.5; c.beginPath(); v.forEach((x, i) => i ? c.lineTo(i / (N - 1) * w, Y(x)) : c.moveTo(0, Y(x))); c.stroke();
      c.fillStyle = '#6c7183'; c.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--mono'); c.fillText(g.wave === 'dc' ? fmtV(g.offset) : `${fmtF(g.freq)} · ${fmtV(g.amp)}pp`, 6, 13);
    });
  }
  function acquire(W) {
    const s = sc(), T = timeWindow(), N = Math.max(200, Math.min(4000, Math.round(W * 2)));
    const models = s.ch.map(c => api.model(c.probe));
    let start = t0;
    if (s.trig.mode !== 'off' && models[s.trig.ch]) {
      // 두 화면 길이를 훑어 레벨을 지나는 첫 순간을 찾아 가운데에 둠
      const m = models[s.trig.ch], M = N * 2, buf = sampleProbe(m, t0 - T / 2, T * 2, M), lv = +s.trig.level, dt = 2 * T / (M - 1);
      for (let i = M / 4 | 0; i < M; i++) {
        const a = buf[i - 1], b = buf[i];
        if (s.trig.mode === 'rise' ? (a < lv && b >= lv) : (a > lv && b <= lv)) { const k = (lv - a) / ((b - a) || 1); start = t0 - T / 2 + (i - 1 + k) * dt - T / 2; break; }
      }
    }
    return { T, N, start, data: models.map(m => sampleProbe(m, start, T, N)), models };
  }
  function frame(force) {
    const cv = el.querySelector('#sdCv'); if (!cv || el.hidden) return;
    const { w, h, d } = fit(cv), c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    const L = 46, B = 22, R = 10, Tp = 10, pw = Math.max(10, w - L - R), ph = Math.max(10, h - Tp - B);
    const s = sc(), A = acquire(pw);
    // 세로 범위 (자동, 흔들리지 않게 넓힐 때만 바로 반영)
    let mx = 0, mn = 0; for (const v of A.data) for (const x of v) { if (x > mx) mx = x; if (x < mn) mn = x; }
    if (mx - mn < 1e-6) { mx = 1; mn = mn < 0 ? mn : 0; }
    const step = nice125((mx - mn) / 8), lo = Math.floor(mn / step - 0.25) * step, hi = Math.ceil(mx / step + 0.25) * step;
    if (!vr || lo < vr.lo || hi > vr.hi || (hi - lo) < (vr.hi - vr.lo) * 0.6) vr = { lo, hi, step };
    const Y = v => Tp + ph - (v - vr.lo) / (vr.hi - vr.lo) * ph, X = i => L + i / (A.N - 1) * pw;
    c.fillStyle = '#07080c'; c.fillRect(0, 0, w, h);
    const mono = getComputedStyle(document.body).getPropertyValue('--mono') || 'monospace';
    c.font = `12px ${mono}`; c.textBaseline = 'middle'; c.textAlign = 'right';
    // 가로 눈금 (전압)
    for (let v = vr.lo; v <= vr.hi + vr.step * 0.01; v += vr.step) {
      const y = Math.round(Y(v)) + 0.5; c.fillStyle = '#8b90a0'; c.fillText(+v.toPrecision(4) + '', L - 12, y);
      c.fillRect(L - 8, y - 0.5, 4, 1);
      c.strokeStyle = 'rgba(160,170,200,.16)'; c.setLineDash([1.5, 4]); c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke();
    }
    // 세로 눈금 (시간 10칸)
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    for (let k = 0; k <= 10; k++) {
      const x = Math.round(L + k / 10 * pw) + 0.5; c.strokeStyle = 'rgba(160,170,200,.16)'; c.beginPath(); c.moveTo(x, Tp); c.lineTo(x, Tp + ph); c.stroke();
      if (k % 2 === 0) { c.fillStyle = '#6c7183'; c.fillText(s.trig.mode !== 'off' ? fmtT((k - 5) / 10 * A.T).replace(/^0 s$/, '0') : fmtT(k / 10 * A.T), x, h - 6); }
    }
    c.setLineDash([]);
    // 가운데 십자선과 작은 눈금
    const cx = Math.round(L + pw / 2) + 0.5, cy = Math.round(Y((vr.lo + vr.hi) / 2)) + 0.5;
    c.strokeStyle = 'rgba(200,210,235,.45)'; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(cx, Tp); c.lineTo(cx, Tp + ph); c.moveTo(L, cy); c.lineTo(L + pw, cy); c.stroke(); c.setLineDash([]);
    c.beginPath(); for (let k = 0; k <= 50; k++) { const x = Math.round(L + k / 50 * pw) + 0.5, len = k % 5 ? 3 : 6; c.moveTo(x, cy - len); c.lineTo(x, cy + len); }
    for (let k = 0; k <= 40; k++) { const y = Math.round(Tp + k / 40 * ph) + 0.5, len = k % 5 ? 3 : 6; c.moveTo(cx - len, y); c.lineTo(cx + len, y); } c.stroke();
    // 트리거 레벨 표시
    if (s.trig.mode !== 'off') { const y = Y(+s.trig.level); c.fillStyle = CH_COLORS[s.trig.ch] || '#fff'; c.beginPath(); c.moveTo(L + pw + R, y); c.lineTo(L + pw + 2, y - 5); c.lineTo(L + pw + 2, y + 5); c.fill(); }
    // 파형
    c.save(); c.beginPath(); c.rect(L, Tp, pw, ph); c.clip();
    A.data.forEach((v, ci) => { c.strokeStyle = CH_COLORS[ci]; c.lineWidth = 1.6; c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i < v.length; i++) { const x = X(i), y = Y(v[i]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); });
    c.restore();
    // 커서
    let cursorI = Math.round((A.N - 1) / 2);
    if (hoverX != null && hoverX >= L && hoverX <= L + pw) {
      cursorI = Math.round((hoverX - L) / pw * (A.N - 1));
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.moveTo(Math.round(hoverX) + 0.5, Tp); c.lineTo(Math.round(hoverX) + 0.5, Tp + ph); c.stroke();
      const lines = [fmtT(s.trig.mode !== 'off' ? (cursorI / (A.N - 1) - 0.5) * A.T : cursorI / (A.N - 1) * A.T)].concat(A.data.map((v, i) => `CH${i + 1} ${fmtV(v[cursorI])}`));
      c.font = `12px ${mono}`; const tw = Math.max(...lines.map(l => c.measureText(l).width)) + 16, bx = hoverX + 10 + tw > w ? hoverX - 10 - tw : hoverX + 10;
      c.fillStyle = 'rgba(15,16,22,.94)'; c.strokeStyle = '#2a2c38'; c.fillRect(bx, Tp + 6, tw, lines.length * 17 + 8); c.strokeRect(bx + 0.5, Tp + 6.5, tw, lines.length * 17 + 8);
      c.textAlign = 'left'; c.textBaseline = 'middle'; lines.forEach((l, i) => { c.fillStyle = i ? CH_COLORS[i - 1] : '#d9dde6'; c.fillText(l, bx + 8, Tp + 18 + i * 17); });
    }
    // 채널 값과 측정
    const dt = A.T / (A.N - 1);
    lastMeas = A.data.map(v => measure(v, dt));
    A.data.forEach((v, i) => { const sp = el.querySelector(`[data-live="${i}"]`); if (sp) sp.textContent = A.models[i] && A.models[i].gen ? fmtV(v[cursorI]) : '신호 없음'; });
    const mt = el.querySelector('#sdMeter');
    if (mt) {
      const cols = A.data.length + 1; mt.style.gridTemplateColumns = `auto repeat(${cols - 1}, auto)`;
      const row = (k, f) => `<span class="h">${k}</span>` + lastMeas.map((m, i) => `<b style="color:${CH_COLORS[i]}">${m ? f(m, A.models[i]) : '—'}</b>`).join('');
      mt.innerHTML = `<span></span>${A.data.map((_, i) => `<span class="h">CH${i + 1}</span>`).join('')}` + row('Vpp', m => fmtV(m.pp)) + row('Vmax', m => fmtV(m.max)) + row('Vmin', m => fmtV(m.min)) + row('평균', m => fmtV(m.avg)) + row('RMS', m => fmtV(m.rms)) + row('주파수', m => fmtF(m.freq))
        + row('전선 저항', (m, md) => md && md.net ? fmtR(md.net.R) : '—') + row('감쇠', (m, md) => md && md.G < 0.9995 ? `${(20 * Math.log10(md.G)).toFixed(2)} dB` : '0 dB') + row('시정수 RC', (m, md) => md ? fmtT(md.tau || 0) : '—') + row('지연', (m, md) => md ? fmtT(md.delay || 0) : '—');
    }
    A.lastData = A; frame.last = A;
  }
  function csvData() {
    const A = frame.last; if (!A) return '';
    const dt = A.T / (A.N - 1); let s = '﻿t(s),' + A.data.map((_, i) => `CH${i + 1}(V)`).join(',') + '\n';
    for (let i = 0; i < A.N; i++) s += (A.start + i * dt).toExponential(6) + ',' + A.data.map(v => v[i].toFixed(5)).join(',') + '\n';
    return s;
  }
  function loop(ts) {
    raf = 0; if (el.hidden || document.body.dataset.workspace !== '3d') { last = 0; return; }
    if (running && tab === 'scope') { const dts = last ? Math.min(0.1, (ts - last) / 1000) : 0; t0 += timeWindow() * 0.35 * dts; frame(); }
    last = ts; raf = requestAnimationFrame(loop);
  }
  addEventListener('resize', () => { if (!el.hidden) layout(); });
  addEventListener('draftline:ws', e => { if (e.detail === '3d' && !el.hidden) { layout(); if (!raf) raf = requestAnimationFrame(loop); } });
  return {
    show(on) {
      el.hidden = !on; if (on) { render(); layout(); if (!raf) raf = requestAnimationFrame(loop); } else { closePop(); api.layout(0); }
    },
    get open() { return !el.hidden; },
    refresh() { if (!el.hidden) { if (tab === 'scope') { const sel = el.querySelector('.sd-chips'); if (sel) sel.outerHTML = chips(); frame(true); } else render(); } },
    channels: () => sc().ch.map((c, i) => ({ probe: c.probe, color: CH_COLORS[i], n: i + 1 })),
  };
}
