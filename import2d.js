// Draftline 2D 도면 불러오기: DXF·SVG 글자 → 스케치 도형 (화면·저장과 떨어진 순수 변환)
// 파일 내용은 좌표·글자만 읽고 문서에 넣지 않음 (SVG는 DOMParser로 읽기만 함 — 스크립트·바깥 그림은 실행·요청되지 않음)
(function () {
  'use strict';
  const TAU = Math.PI * 2, RAD = Math.PI / 180, MAX = 20000, DEPTH = 16;
  const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, px: 25.4 / 96, pt: 25.4 / 72 };
  // DXF $INSUNITS → 단위 이름 또는 mm 배율
  const INS = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 8: 25.4e-6, 9: 0.0254, 10: 914.4, 13: 1e-3, 14: 100 };
  // ---- 행렬 [a b c d e f]: x' = ax + cy + e, y' = bx + dy + f
  const ID = [1, 0, 0, 1, 0, 0];
  const mmul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
  const av = (m, p) => ({ x: m[0] * p.x + m[2] * p.y, y: m[1] * p.x + m[3] * p.y });
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const norm = a => ((a % TAU) + TAU) % TAU;
  const E = (c, u, v, t0, t1) => ({ k: 'E', c, u, v, t0, t1 }), L = (a, b) => ({ k: 'L', a, b });
  const ellPt = (s, t) => P(s.c.x + s.u.x * Math.cos(t) + s.v.x * Math.sin(t), s.c.y + s.u.y * Math.cos(t) + s.v.y * Math.sin(t));

  // ---- 도형 모으기
  function Sink(opt) {
    this.scale = opt.scale; this.tol = opt.tol; this.textW = opt.textW || ((s, h) => s.length * h * 0.6);
    this.out = []; this.skipped = {}; this.full = false; this.work = 0;
  }
  Sink.prototype = {
    skip(n, k = 1) { n = String(n).slice(0, 24); this.skipped[n] = (this.skipped[n] || 0) + k; },
    put(e, at) {
      if (this.full) return;
      if (this.out.length >= MAX) { this.full = true; return; }
      const ok = v => typeof v === 'number' ? isFinite(v) && Math.abs(v) < 1e9 : v && typeof v === 'object' ? Object.values(v).every(ok) : true;
      if (!ok(e)) { this.skip('NaN'); return; }
      e.lay = at.lay; e.color = at.color; if (at.dim) e.dim = true; this.out.push(e);
    },
    // 구간 목록(직선·타원호·함수 곡선) → 선·원호·원·폴리선
    path(segs, closed, M, at) {
      if (this.full) return;
      M = mmul([this.scale, 0, 0, this.scale, 0, 0], M);
      const V = []; let end = null; // V: {x, y, b}
      const add = (a, b, bulge) => { if (!V.length) V.push(P(a.x, a.y)); if (dist(V[V.length - 1], b) < 1e-9) return; if (bulge) V[V.length - 1].b = bulge; V.push(P(b.x, b.y)); end = b; };
      for (const s of segs) {
        if (s.k === 'L') { add(ap(M, s.a), ap(M, s.b)); continue; }
        if (s.k === 'E') {
          const q = { c: ap(M, s.c), u: av(M, s.u), v: av(M, s.v) }, r = Math.hypot(q.u.x, q.u.y), r2 = Math.hypot(q.v.x, q.v.y), sw = s.t1 - s.t0;
          if (r < 1e-9 && r2 < 1e-9 || Math.abs(sw) < 1e-12) continue;
          if (Math.abs(r - r2) <= 1e-7 * r && Math.abs(q.u.x * q.v.x + q.u.y * q.v.y) <= 1e-7 * r * r) {
            const o = Math.sign(q.u.x * q.v.y - q.u.y * q.v.x) || 1, full = Math.abs(Math.abs(sw) - TAU) < 1e-9;
            if (segs.length === 1) {
              if (full) { this.put({ type: 'circle', c: q.c, r }, at); return; }
              const a = ellPt(q, s.t0), b = ellPt(q, s.t1), A = p => norm(Math.atan2(p.y - q.c.y, p.x - q.c.x));
              const ccw = o * sw > 0; this.put({ type: 'arc', c: q.c, r, a0: A(ccw ? a : b), a1: A(ccw ? b : a) }, at); return;
            }
            const n = Math.max(1, Math.ceil(Math.abs(sw) / Math.PI - 1e-9));
            for (let i = 0; i < n; i++) add(ellPt(q, s.t0 + sw * i / n), ellPt(q, s.t0 + sw * (i + 1) / n), Math.tan(o * sw / n / 4));
            continue;
          }
          const n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2) - 1e-9));
          for (let i = 0; i < n; i++) this.curve(t => ellPt(q, t), s.t0 + sw * i / n, s.t0 + sw * (i + 1) / n, add);
          continue;
        }
        this.curve(t => ap(M, s.f(t)), s.t0, s.t1, add);
      }
      if (V.length < 2 || !end) return;
      if (dist(V[0], V[V.length - 1]) < 1e-6 && V.length > 2) { V.pop(); closed = true; }
      this.poly(V, closed, at);
    },
    // 곡선을 원호 조각으로 (세 점을 지나는 원호가 허용 오차 안이 될 때까지 반으로)
    curve(f, t0, t1, add) {
      const tol = this.tol, rec = (a, pa, b, pb, d) => {
        if (this.work++ > 4e6) { this.full = true; return; }
        const pm = f((a + b) / 2), g = bulge3(pa, pm, pb), D = arcDist(pa, pb, g);
        let ok = d >= 1 && Math.abs(g) < 0.45;
        if (ok) for (const k of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) if (!(D(f(a + (b - a) * k)) <= tol)) { ok = false; break; }
        if (ok || d >= 14) { const c = dist(pa, pb); add(pa, pb, Math.abs(g) * c / 2 < tol * 0.02 ? 0 : g); return; }
        const m = (a + b) / 2; rec(a, pa, m, pm, d + 1); rec(m, pm, b, pb, d + 1);
      };
      rec(t0, f(t0), t1, f(t1), 0);
    },
    poly(V, closed, at) {
      if (V.length > 1e5) { this.skip('POLYLINE'); return; }
      if (closed && V.length === 2) {
        const [p, q] = V; if (!p.b && !q.b) closed = false;
        else {
          const A = bulgeC(p, q, p.b), B = bulgeC(q, p, q.b);
          if (A && B && dist(A.c, B.c) < 1e-6 * A.r + 1e-9 && Math.sign(p.b) === Math.sign(q.b)) { this.put({ type: 'circle', c: A.c, r: A.r }, at); return; }
          V = [...halve(p, q), ...halve(q, p)];
        }
      }
      if (V.length === 2) {
        const [p, q] = V, A = p.b && bulgeC(p, q, p.b);
        if (!A) { this.put({ type: 'line', a: P(p.x, p.y), b: P(q.x, q.y) }, at); return; }
        const g = z => norm(Math.atan2(z.y - A.c.y, z.x - A.c.x));
        this.put({ type: 'arc', c: A.c, r: A.r, a0: g(p.b > 0 ? p : q), a1: g(p.b > 0 ? q : p) }, at); return;
      }
      if (!closed) delete V[V.length - 1].b;
      if (closed && V.length === 4 && isRect(V)) { this.put({ type: 'rect', a: P(V[0].x, V[0].y), b: P(V[2].x, V[2].y) }, at); return; }
      this.put({ type: 'pline', pts: V, closed: !!closed }, at);
    },
    text(s, p, h, rot, M, at, ha = 0, va = 0) { // ha 0 왼쪽 · 1 가운데 · 2 오른쪽, va 0 밑줄 · 1 아래 · 2 가운데 · 3 위 (여러 줄은 위에서부터)
      s = String(s).split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 500); if (!s || !(h > 0)) return;
      M = mmul([this.scale, 0, 0, this.scale, 0, 0], M);
      const d = av(M, P(Math.cos(rot), Math.sin(rot))), u = av(M, P(-Math.sin(rot), Math.cos(rot))), dl = Math.hypot(d.x, d.y); if (!(dl > 0)) return;
      const H = h * Math.abs(d.x * u.y - d.y * u.x) / dl; if (!(H > 1e-6)) return;
      const D = P(d.x / dl, d.y / dl), N = P(-D.y, D.x), q = ap(M, p), w = this.textW(s, H), k = s.split('\n').length - 1;
      const dx = -w * ha / 2, dy = va === 3 ? -H : va === 2 ? (k * 1.5 * H - H) / 2 : va === 1 ? k * 1.5 * H : 0;
      this.put({ type: 'text', p: P(q.x + D.x * dx + N.x * dy, q.y + D.y * dx + N.y * dy), s, h: H, rot: Math.atan2(D.y, D.x) / RAD }, at);
    },
  };
  function bulge3(a, m, b) { // a → m → b를 지나는 원호의 볼록값
    const ux = m.x - a.x, uy = m.y - a.y, vx = b.x - m.x, vy = b.y - m.y, cr = ux * vy - uy * vx, dt = ux * vx + uy * vy;
    if (Math.hypot(ux, uy) < 1e-12 || Math.hypot(vx, vy) < 1e-12) return 0;
    return Math.tan(Math.atan2(cr, dt) / 2); // 접힌 각 = 중심각의 반
  }
  function bulgeC(a, b, g) { if (!g) return null; const c = dist(a, b); if (c < 1e-12) return null; const k = (1 - g * g) / (4 * g); return { c: P((a.x + b.x) / 2 - k * (b.y - a.y), (a.y + b.y) / 2 + k * (b.x - a.x)), r: c * (1 + g * g) / (4 * Math.abs(g)) }; }
  function arcDist(a, b, g) {
    const A = Math.abs(g) > 1e-7 && bulgeC(a, b, g); if (A) return p => Math.abs(dist(p, A.c) - A.r);
    const l = dist(a, b); if (l < 1e-12) return p => dist(p, a); return p => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / l;
  }
  function halve(p, q) {
    if (!p.b) return [P(p.x, p.y)];
    const h = Math.tan(Math.atan(p.b) / 2), dx = q.x - p.x, dy = q.y - p.y, m = P((p.x + q.x) / 2 + dy * p.b / 2, (p.y + q.y) / 2 - dx * p.b / 2);
    return [{ x: p.x, y: p.y, b: h }, { x: m.x, y: m.y, b: h }];
  }
  function isRect(V) {
    if (V.some(q => q.b)) return false; const [a, b, c, d] = V, e = 1e-7 * (1 + dist(a, c)), eq = (x, y) => Math.abs(x - y) < e;
    return !eq(a.x, c.x) && !eq(a.y, c.y) && (eq(a.y, b.y) && eq(b.x, c.x) && eq(c.y, d.y) && eq(d.x, a.x) || eq(a.x, b.x) && eq(b.y, c.y) && eq(c.x, d.x) && eq(d.y, a.y));
  }

  // ---- 색: 도면 색 번호(0 기본 · 1 빨강 · 2 노랑 · 3 초록 · 4 청록 · 5 보라)에 가장 가까운 색조
  function hueColor(r, g, b) {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b); if (hi - lo < 40) return 0;
    const d = hi - lo, h = 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return h < 30 || h >= 345 ? 1 : h < 80 ? 2 : h < 160 ? 3 : h < 255 ? 4 : 5;
  }
  function aciColor(n) {
    n = Math.abs(n); if (n >= 1 && n <= 6) return [1, 2, 3, 4, 4, 5][n - 1]; if (n < 10 || n > 249) return 0;
    const h = Math.floor(n / 10 - 1) * 15; return h < 30 || h >= 345 ? 1 : h < 80 ? 2 : h < 160 ? 3 : h < 255 ? 4 : 5;
  }

  // ================= DXF
  function decode(buf) {
    if (typeof buf === 'string') return buf;
    const u = new Uint8Array(buf), head = String.fromCharCode(...u.subarray(0, 22));
    if (head.startsWith('AutoCAD Binary DXF')) throw new Error('이진 DXF는 읽지 못합니다 — CAD에서 ASCII DXF로 다시 저장해 주세요');
    if (/^AC10\d\d/.test(head)) throw new Error('DWG 파일은 읽지 못합니다 — CAD에서 DXF로 저장해 주세요');
    if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u);
    if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (_) { /* 옛 문자 코드 */ }
    const cp = (/\$DWGCODEPAGE\s+3\s+(\S+)/i.exec(new TextDecoder('latin1').decode(u.subarray(0, 60000))) || [])[1] || '';
    const enc = { 949: 'euc-kr', 1361: 'euc-kr', 932: 'shift_jis', 936: 'gbk', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1253: 'windows-1253', 1254: 'windows-1254' }[(/(\d+)$/.exec(cp) || [])[1]] || 'windows-1252';
    return new TextDecoder(enc).decode(u);
  }
  const uni = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const dtext = s => uni(s).replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n)).replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoOkK]/g, '').replace(/%%%/g, '%');
  const mtext = s => dtext(s).replace(/\\\\/g, '\u0001').replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\S([^;]*);/g, (_, t) => t.replace(/[#^]/g, '/')).replace(/\\[ACcFfHQTWp][^;]*;/g, '').replace(/\\[LlOoKkNX]/g, '').replace(/[{}]/g, '').replace(/\u0001/g, '\\');

  function readDXF(text) {
    const ln = text.split(/\r\n|\n|\r/), n = ln.length >> 1; let i = 0;
    const code = k => parseInt(ln[2 * k], 10), val = k => ln[2 * k + 1];
    const D = { head: {}, layers: new Map(), blocks: new Map(), ents: [], lt: new Map() };
    const rec = () => { // 지금 자리(코드 0)의 항목 하나
      const e = { t: val(i).trim().toUpperCase(), g: [] }; i++;
      while (i < n && code(i) !== 0) { const c = code(i); if (isNaN(c)) throw new Error('DXF 형식이 올바르지 않습니다'); e.g.push([c, val(i)]); i++; }
      return e;
    };
    const list = end => { // ENTITIES 또는 블록 안쪽
      const out = [];
      while (i < n) {
        const t = val(i).trim().toUpperCase(); if (end.includes(t)) break;
        const e = rec();
        if (e.t === 'POLYLINE' || e.t === 'INSERT' && num(e, 66)) { e.sub = []; while (i < n && !['SEQEND', ...end].includes(val(i).trim().toUpperCase()) && ['VERTEX', 'ATTRIB'].includes(val(i).trim().toUpperCase())) e.sub.push(rec()); if (i < n && val(i).trim().toUpperCase() === 'SEQEND') rec(); }
        out.push(e);
      }
      return out;
    };
    while (i < n && !(code(i) === 0 && val(i).trim().toUpperCase() === 'SECTION')) i++;
    if (i >= n) throw new Error('DXF 형식이 올바르지 않습니다');
    while (i < n) {
      const t = val(i).trim().toUpperCase(); if (t === 'EOF') break;
      if (t !== 'SECTION') { i++; while (i < n && code(i) !== 0) i++; continue; }
      i++; const name = code(i) === 2 ? val(i).trim().toUpperCase() : ''; i++;
      if (name === 'HEADER') { let k = null; while (i < n && code(i) !== 0) { if (code(i) === 9) k = val(i).trim().toUpperCase(); else if (k && !(k in D.head)) D.head[k] = val(i).trim(); i++; } }
      else {
        while (i < n && code(i) !== 0) i++;
        if (name === 'ENTITIES') { for (const e of list(['ENDSEC', 'EOF'])) D.ents.push(e); }
        else if (name === 'BLOCKS') while (i < n && !['ENDSEC', 'EOF'].includes(val(i).trim().toUpperCase())) { const b = rec(); if (b.t !== 'BLOCK') continue; const L0 = list(['ENDBLK', 'ENDSEC', 'EOF']); D.blocks.set(str(b, 2).toUpperCase(), { x: num(b, 10), y: num(b, 20), ents: L0 }); }
        else if (name === 'TABLES') while (i < n && !['ENDSEC', 'EOF'].includes(val(i).trim().toUpperCase())) { const r = rec(); if (r.t === 'LAYER') { const f = num(r, 70), c = num(r, 62, 7), nm = uni(str(r, 2)); D.layers.set(nm.toUpperCase(), { name: nm, color: aciColor(c), show: c >= 0 && !(f & 1), lt: ltype(str(r, 6)) }); } }
      }
      while (i < n && !(code(i) === 0 && ['ENDSEC', 'EOF'].includes(val(i).trim().toUpperCase()))) i++;
      if (i < n && val(i).trim().toUpperCase() === 'ENDSEC') i++;
      while (i < n && code(i) !== 0) i++;
    }
    return D;
  }
  const ltype = s => /CENT|DASHDOT|DIVIDE|PHANTOM/i.test(s) ? 'center' : /DASH|HIDDEN|DOT/i.test(s) ? 'dash' : 'solid';
  const get = (e, c) => { for (const g of e.g) if (g[0] === c) return g[1]; };
  const num = (e, c, d = 0) => { const v = parseFloat(get(e, c)); return isFinite(v) ? v : d; };
  const str = (e, c) => { const v = get(e, c); return v == null ? '' : v.trim(); };
  const nums = (e, c) => e.g.filter(g => g[0] === c).map(g => parseFloat(g[1]) || 0);
  const pts = (e, c) => { const x = nums(e, c), y = nums(e, c + 10); return x.map((v, i) => P(v, y[i] || 0)); };

  function nurbs(deg, U, C, W) { // 절점 구간마다 함수 곡선
    const segs = [];
    for (let k = deg; k < C.length; k++) {
      const a = U[k], b = U[k + 1]; if (!(b - a > 1e-12)) continue;
      const f = t => {
        const d = []; for (let j = 0; j <= deg; j++) { const q = C[k - deg + j], w = W ? W[k - deg + j] : 1; d.push([q.x * w, q.y * w, w]); }
        for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) { const i0 = k - deg + j, den = U[i0 + deg - r + 1] - U[i0], s = den ? (t - U[i0]) / den : 0; for (let c = 0; c < 3; c++) d[j][c] = d[j - 1][c] * (1 - s) + d[j][c] * s; }
        return P(d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]);
      };
      segs.push(deg === 1 ? L(f(a), f(b)) : { k: 'F', f, t0: a, t1: b });
    }
    return segs;
  }
  function parseDXF(text, sinkOf, unit) {
    const D = readDXF(text), iu = Math.round(+D.head.$INSUNITS || 0);
    const auto = INS[iu] || (!iu && D.head.$MEASUREMENT != null && +D.head.$MEASUREMENT === 0 ? 'in' : null), known = !!INS[iu];
    const u = unit && unit !== 'auto' ? unit : auto || 'mm', S = sinkOf(typeof u === 'number' ? u : MM[u]);
    const layer = nm => { const k = nm.toUpperCase(); let l = D.layers.get(k); if (!l) { l = { name: nm || '0', color: 0, show: true, lt: 'solid' }; D.layers.set(k, l); } return l; };
    const run = (ents, M, up, depth, dim) => {
      for (const e of ents) {
        if (S.full) return;
        if (num(e, 67) === 1 || num(e, 60) === 1) continue; // 배치(종이) 공간 · 숨긴 객체
        const nm = uni(str(e, 8)) || '0', own = nm === '0' && up ? up.lay : layer(nm), c = num(e, 62, 256);
        if (c < 0) continue;
        const at = { lay: own, color: c === 256 || get(e, 62) == null ? -1 : c === 0 ? (up ? up.color : -1) : aciColor(c), dim: !!dim };
        const nx = num(e, 210), ny = num(e, 220), nz = num(e, 230, 1), flat = Math.abs(nx) < 1e-6 && Math.abs(ny) < 1e-6;
        if (!flat && !['LINE', 'SPLINE', 'POINT'].includes(e.t)) { S.skip(e.t + ' 3D'); continue; }
        const O = nz < 0 ? mmul(M, [-1, 0, 0, 1, 0, 0]) : M, c0 = () => P(num(e, 10), num(e, 20));
        switch (e.t) {
          case 'LINE': S.path([L(c0(), P(num(e, 11), num(e, 21)))], false, M, at); break;
          case 'CIRCLE': { const r = num(e, 40); S.path([E(c0(), P(r, 0), P(0, r), 0, TAU)], true, O, at); break; }
          case 'ARC': { const r = num(e, 40), a = num(e, 50) * RAD, sw = norm(num(e, 51) * RAD - a) || TAU; S.path([E(c0(), P(r, 0), P(0, r), a, a + sw)], false, O, at); break; }
          case 'ELLIPSE': { const m = P(num(e, 11), num(e, 21)), k = num(e, 40, 1) * (nz < 0 ? -1 : 1), a = num(e, 41), b = num(e, 42, TAU), full = Math.abs(Math.abs(b - a) - TAU) < 1e-6, sw = full ? TAU : norm(b - a) || TAU; S.path([E(c0(), m, P(-m.y * k, m.x * k), a, a + sw)], full, M, at); break; }
          case 'LWPOLYLINE': case 'POLYLINE': {
            let V, fl = num(e, 70);
            if (e.t === 'POLYLINE') { if (fl & 80) { S.skip('POLYLINE mesh'); break; } V = (e.sub || []).filter(v => !(num(v, 70) & 16)).map(v => ({ x: num(v, 10), y: num(v, 20), b: num(v, 42) })); }
            else { V = []; for (const [k, v] of e.g) { const q = parseFloat(v) || 0; if (k === 10) V.push({ x: q, y: 0, b: 0 }); else if (V.length && k === 20) V[V.length - 1].y = q; else if (V.length && k === 42) V[V.length - 1].b = q; } }
            V = V.filter((v, i) => !i || dist(v, V[i - 1]) > 1e-12); const segs = [], m = V.length, cl = !!(fl & 1);
            for (let i = 0; i < (cl ? m : m - 1); i++) { const a = V[i], b = V[(i + 1) % m], A = a.b && bulgeC(a, b, a.b); if (A) { const s = Math.atan2(a.y - A.c.y, a.x - A.c.x); segs.push(E(A.c, P(A.r, 0), P(0, A.r), s, s + 4 * Math.atan(a.b))); } else if (dist(a, b) > 1e-12) segs.push(L(a, b)); }
            if (segs.length === 1) S.path(segs, false, O, at); else if (segs.length) S.path(segs, cl, O, at); break;
          }
          case 'SPLINE': {
            const deg = Math.round(num(e, 71, 3)), C = pts(e, 10), U = nums(e, 40), W = nums(e, 41), F = pts(e, 11), cl = !!(num(e, 70) & 1);
            if (C.length > deg && deg >= 1 && deg <= 11 && U.length >= C.length + deg + 1) S.path(nurbs(deg, U, C, W.length === C.length && W.every(w => w > 0) ? W : null), false, M, at);
            else if (F.length > 1) { const K = mmul([S.scale, 0, 0, S.scale, 0, 0], M), Q = F.map(q => ap(K, q)); if (cl && dist(Q[0], Q[Q.length - 1]) < 1e-6) Q.pop(); S.put(Q.length > 2 ? { type: 'spline', pts: Q, closed: cl } : { type: 'line', a: Q[0], b: Q[1] }, at); }
            else S.skip('SPLINE'); break;
          }
          case 'SOLID': case 'TRACE': case '3DFACE': { const q = [10, 11, 12, 13].filter(k => get(e, k) != null).map(k => P(num(e, k), num(e, k + 10))); if (e.t !== '3DFACE' && q.length === 4) q.splice(2, 2, q[3], q[2]); const V = q.filter((p, i) => dist(p, q[(i + 1) % q.length]) > 1e-12); if (V.length > 2) S.path(V.map((p, i) => L(p, V[(i + 1) % V.length])), true, O, at); break; }
          case 'LEADER': { const q = pts(e, 10); S.path(q.slice(1).map((p, i) => L(q[i], p)), false, O, { ...at, dim: true }); break; }
          case 'TEXT': case 'ATTRIB': { if (e.t === 'ATTRIB' && num(e, 70) & 1) break; const h = num(e, 72), v = num(e, e.t === 'TEXT' ? 73 : 74), al = (h || v) && get(e, 11) != null && h !== 3 && h !== 5; S.text(dtext(get(e, 1) || ''), al ? P(num(e, 11), num(e, 21)) : c0(), num(e, 40, 2.5), num(e, 50) * RAD, O, at, al ? (h === 4 ? 1 : h) : 0, al ? (h === 4 ? 2 : v) : 0); break; }
          case 'MTEXT': { const a = Math.round(num(e, 71, 1)) - 1, r = get(e, 11) != null ? Math.atan2(num(e, 21), num(e, 11)) : num(e, 50) * RAD; S.text(mtext(e.g.filter(g => g[0] === 3).map(g => g[1]).join('') + (get(e, 1) || '')), c0(), num(e, 40, 2.5), r, O, at, a % 3, 3 - Math.floor(a / 3)); break; }
          case 'INSERT': case 'DIMENSION': {
            const B = D.blocks.get(str(e, 2).toUpperCase()); if (!B || depth >= DEPTH) { S.skip(e.t); break; }
            if (e.t === 'DIMENSION') { run(B.ents, M, at, depth + 1, true); break; }
            const r = num(e, 50) * RAD, cs = Math.cos(r), sn = Math.sin(r), sx = num(e, 41, 1) || 1, sy = num(e, 42, 1) || 1, nc = Math.max(1, Math.min(1000, num(e, 70, 1))), nr = Math.max(1, Math.min(1000, num(e, 71, 1))), dx = num(e, 44), dy = num(e, 45), p = c0();
            for (let j = 0; j < nr && !S.full; j++) for (let k = 0; k < nc && !S.full; k++) { if (S.work++ > 4e6) S.full = true; run(B.ents, mmul(O, mmul([cs, sn, -sn, cs, p.x, p.y], [sx, 0, 0, sy, k * dx - B.x * sx, j * dy - B.y * sy])), at, depth + 1, dim); }
            if (e.sub) run(e.sub.filter(x => x.t === 'ATTRIB'), M, at, depth + 1, dim); break;
          }
          case 'POINT': case 'VIEWPORT': case 'ATTDEF': break;
          default: S.skip(e.t);
        }
      }
    };
    run(D.ents, ID, null, 0, false);
    return { S, unit: u, known };
  }

  // ================= SVG
  const LEN = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*([a-zA-Z%]*)\s*$/;
  function len(v, ref, fs = 16) { // 사용자 단위(px)로
    const m = LEN.exec(v == null ? '' : v); if (!m) return null; const n = +m[1], u = m[2].toLowerCase();
    return u === '' || u === 'px' ? n : u === '%' ? n / 100 * (ref || 0) : u === 'em' || u === 'rem' ? n * fs : u === 'q' ? n * 0.25 / MM.px : MM[u] && u !== 'ft' ? n * MM[u] / MM.px : null;
  }
  const NUMS = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g, list = s => (String(s || '').match(NUMS) || []).map(Number);
  function xform(s) {
    let M = ID;
    for (const m of String(s || '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
      const a = list(m[2]), r = (a[0] || 0) * RAD;
      M = mmul(M, m[1] === 'matrix' ? (a.length === 6 ? a : ID) : m[1] === 'translate' ? [1, 0, 0, 1, a[0] || 0, a[1] || 0] : m[1] === 'scale' ? [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]
        : m[1] === 'rotate' ? mmul(mmul([1, 0, 0, 1, a[1] || 0, a[2] || 0], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -(a[1] || 0), -(a[2] || 0)]) : m[1] === 'skewX' ? [1, 0, Math.tan(r), 1, 0, 0] : [1, Math.tan(r), 0, 1, 0, 0]);
    }
    return M;
  }
  function arcSeg(a, b, rx, ry, phi, large, sweep) { // SVG 끝점 표기 → 중심 표기
    rx = Math.abs(rx); ry = Math.abs(ry); if (dist(a, b) < 1e-12) return null; if (!rx || !ry) return L(a, b);
    const c = Math.cos(phi), s = Math.sin(phi), dx = (a.x - b.x) / 2, dy = (a.y - b.y) / 2, x = c * dx + s * dy, y = -s * dx + c * dy;
    const l = x * x / (rx * rx) + y * y / (ry * ry); if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const k = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x) / (rx * rx * y * y + ry * ry * x * x)));
    const X = k * rx * y / ry, Y = -k * ry * x / rx, t0 = Math.atan2((y - Y) / ry, (x - X) / rx), t1 = Math.atan2((-y - Y) / ry, (-x - X) / rx); let d = norm(t1 - t0); if (!sweep && d) d -= TAU;
    return E(P(c * X - s * Y + (a.x + b.x) / 2, s * X + c * Y + (a.y + b.y) / 2), P(rx * c, rx * s), P(-ry * s, ry * c), t0, t0 + d);
  }
  function subpaths(d) { // path의 d → [{segs, closed}] (잘못된 곳부터는 버림 — SVG 규칙)
    const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([\s,]+)|(.)/g, out = []; let pos = 0, bad = false;
    const next = () => { while (pos < d.length) { re.lastIndex = pos; const m = re.exec(d); if (!m || m[4]) { bad = true; return null; } if (m[3]) { pos = re.lastIndex; continue; } return m; } return null; };
    const n = () => { const m = next(); if (!m || m[1]) { bad = true; return NaN; } pos += m[0].length; return +m[2]; };
    const flag = () => { const m = next(); if (!m || m[1] || !/[01]/.test(d[pos])) { bad = true; return NaN; } return +d[pos++]; }; // 깃발은 붙여 쓸 수 있음
    let cur = P(0, 0), st = P(0, 0), sub = null, cmd = '', c2 = null, q1 = null;
    const open = () => { if (!sub) { sub = { segs: [], closed: false }; out.push(sub); } return sub.segs; };
    while (!bad) {
      const m = next(); if (!m) break;
      if (m[1]) { cmd = m[1]; pos++; } else if (!cmd || cmd === 'z' || cmd === 'Z') break;
      if (!out.length && !/[Mm]/.test(cmd)) break;
      const r = cmd === cmd.toLowerCase(), o = r ? cur : P(0, 0), pt = () => { const x = n(), y = n(); return P(o.x + x, o.y + y); }, C = cmd.toUpperCase(); let nc = null, nq = null, p;
      if (C === 'Z') { if (sub) { if (dist(cur, st) > 1e-12) sub.segs.push(L(cur, st)); sub.closed = true; } sub = null; cur = st; }
      else if (C === 'M') { p = pt(); if (bad) break; cur = st = p; sub = { segs: [], closed: false }; out.push(sub); cmd = r ? 'l' : 'L'; }
      else if (C === 'L' || C === 'H' || C === 'V') { p = C === 'L' ? pt() : C === 'H' ? P(o.x + n(), cur.y) : P(cur.x, o.y + n()); if (bad) break; open().push(L(cur, p)); cur = p; }
      else if (C === 'C' || C === 'S') { const a = C === 'C' ? pt() : c2 ? P(2 * cur.x - c2.x, 2 * cur.y - c2.y) : cur, b = pt(); p = pt(); if (bad) break; const s = cur, e = p; open().push({ k: 'F', t0: 0, t1: 1, f: t => { const u = 1 - t, A = u * u * u, B = 3 * u * u * t, Q = 3 * u * t * t, T = t * t * t; return P(A * s.x + B * a.x + Q * b.x + T * e.x, A * s.y + B * a.y + Q * b.y + T * e.y); } }); nc = b; cur = p; }
      else if (C === 'Q' || C === 'T') { const a = C === 'Q' ? pt() : q1 ? P(2 * cur.x - q1.x, 2 * cur.y - q1.y) : cur; p = pt(); if (bad) break; const s = cur, e = p; open().push({ k: 'F', t0: 0, t1: 1, f: t => { const u = 1 - t; return P(u * u * s.x + 2 * u * t * a.x + t * t * e.x, u * u * s.y + 2 * u * t * a.y + t * t * e.y); } }); nq = a; cur = p; }
      else if (C === 'A') { const rx = n(), ry = n(), ph = n() * RAD, lg = flag(), sw = flag(); p = pt(); if (bad) break; const s = arcSeg(cur, p, rx, ry, ph, !!lg, !!sw); if (s) open().push(s); cur = p; }
      c2 = nc; q1 = nq;
    }
    return out;
  }
  function rgb(s) {
    s = String(s || '').trim().toLowerCase(); if (!s || s === 'none' || s === 'transparent' || s.startsWith('url')) return null;
    let m = /^#([0-9a-f]{3,8})$/.exec(s); if (m) { const h = m[1].length < 6 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
    m = /^rgba?\(([^)]*)\)/.exec(s); if (m) { const a = list(m[1]); return m[1].includes('%') ? a.slice(0, 3).map(v => v * 2.55) : a.slice(0, 3); }
    return { red: [255, 0, 0], green: [0, 128, 0], lime: [0, 255, 0], blue: [0, 0, 255], cyan: [0, 255, 255], aqua: [0, 255, 255], magenta: [255, 0, 255], fuchsia: [255, 0, 255], yellow: [255, 255, 0], orange: [255, 165, 0], purple: [128, 0, 128] }[s] || [0, 0, 0];
  }
  function parseSVG(text, sinkOf, unit) {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
    if (!root || doc.getElementsByTagName('parsererror').length || root.localName !== 'svg') throw new Error('SVG 형식이 올바르지 않습니다');
    const vb = list(root.getAttribute('viewBox')), hasVB = vb.length === 4 && vb[2] > 0 && vb[3] > 0, rw = root.getAttribute('width'), rh = root.getAttribute('height');
    const real = v => /(mm|cm|in|pt|pc|q)\s*$/i.test(v || ''), pc = v => v == null || /%\s*$/.test(v) || v === 'auto';
    const w = pc(rw) ? null : len(rw), h = pc(rh) ? null : len(rh), kx = hasVB && w > 0 ? w / vb[2] : 0, ky = hasVB && h > 0 ? h / vb[3] : 0, k0 = kx && ky ? Math.min(kx, ky) : kx || ky || 1;
    const known = real(rw) || real(rh), auto = !unit || unit === 'auto', S = sinkOf(auto ? k0 * MM.px : MM[unit]);
    const H = hasVB ? vb[1] + vb[3] : h || 0, M0 = [1, 0, 0, -1, hasVB ? -vb[0] : 0, H];
    // <style>의 간단한 규칙 (이름·.클래스·#아이디)
    const rules = []; for (const st of doc.getElementsByTagName('style')) for (const m of st.textContent.replace(/\/\*[\s\S]*?\*\//g, '').slice(0, 2e5).matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const s of m[1].split(',')) { const q = /^\s*([a-zA-Z]+)?(?:([.#])([\w-]+))?\s*$/.exec(s); if (q && (q[1] || q[2])) rules.push({ tag: q[1], kind: q[2], id: q[3], css: m[2], w: q[2] === '#' ? 2 : q[2] ? 1 : 0 }); }
    rules.sort((a, b) => a.w - b.w);
    const byId = new Map(); for (const e of doc.querySelectorAll('[id]')) if (!byId.has(e.id)) byId.set(e.id, e);
    const styleOf = (el, up) => {
      const o = { ...up, display: '' }, put = (k, v) => { v = v.replace(/!important/, '').trim(); if (k in o && v !== 'inherit') o[k] = v; };
      for (const k of ['stroke', 'fill', 'display', 'visibility', 'font-size', 'text-anchor', 'stroke-dasharray', 'opacity']) if (el.hasAttribute(k)) put(k, el.getAttribute(k));
      const cl = (el.getAttribute('class') || '').split(/\s+/), css = rules.filter(r => (!r.tag || r.tag === el.localName) && (!r.kind || (r.kind === '#' ? r.id === el.id : cl.includes(r.id)))).map(r => r.css); css.push(el.getAttribute('style') || '');
      for (const c of css) for (const d of c.split(';')) { const i = d.indexOf(':'); if (i > 0) put(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1)); }
      return o;
    };
    const layers = new Map(), INK = 'http://www.inkscape.org/namespaces/inkscape';
    const layerOf = (nm, show) => { let l = layers.get(nm); if (!l) { l = { name: nm, color: 0, show, lt: 'solid' }; layers.set(nm, l); } return l; };
    const none = layerOf('', true), HIDE = new Set(['defs', 'clipPath', 'mask', 'marker', 'pattern', 'style', 'script', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'filter', 'namedview', 'symbol']);
    const walk = (el, M, up, lay, depth, used) => {
      if (S.full || depth > 200 || S.work++ > 4e6) { if (depth <= 200) S.full = true; return; }
      const tag = el.localName, st = styleOf(el, up); if (HIDE.has(tag) && !(used && tag === 'symbol')) return;
      const isLay = tag === 'g' && el.getAttributeNS(INK, 'groupmode') === 'layer';
      if (isLay) { lay = layerOf((el.getAttributeNS(INK, 'label') || el.id || 'SVG').slice(0, 40), st.display !== 'none'); } else if (st.display === 'none') return;
      if (el.hasAttribute('transform')) M = mmul(M, xform(el.getAttribute('transform')));
      const A = (k, ref) => len(el.getAttribute(k), ref) || 0, vw = hasVB ? vb[2] : w, vh = hasVB ? vb[3] : h, col = rgb(st.stroke) || rgb(st.fill), at = { lay, color: col ? hueColor(...col) : -1 }, vis = st.visibility !== 'hidden' && st.visibility !== 'collapse';
      const kids = () => { for (const c of el.children) walk(c, M, st, lay, depth + 1, 0); };
      switch (tag) {
        case 'svg': if (el !== root) { const v = list(el.getAttribute('viewBox')), W = len(el.getAttribute('width'), vw), G = len(el.getAttribute('height'), vh); M = mmul(M, [1, 0, 0, 1, A('x', vw), A('y', vh)]); if (v.length === 4 && v[2] > 0 && v[3] > 0) { const a = W ? W / v[2] : 0, b = G ? G / v[3] : 0, s = a && b ? Math.min(a, b) : a || b || 1; M = mmul(M, [s, 0, 0, s, (a && b ? (W - v[2] * s) / 2 : 0) - v[0] * s, (a && b ? (G - v[3] * s) / 2 : 0) - v[1] * s]); } } kids(); break;
        case 'g': case 'a': case 'symbol': kids(); break;
        case 'switch': { const c = el.children[0]; if (c) walk(c, M, st, lay, depth + 1, 0); break; }
        case 'use': { const t = byId.get(String(el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '').replace(/^#/, '')); if (!t || (used | 0) >= DEPTH || t.contains(el)) { S.skip('use'); break; } S.uses = (S.uses | 0) + 1; if (S.uses > 20000) { S.full = true; break; } walk(t, mmul(M, [1, 0, 0, 1, A('x', vw), A('y', vh)]), st, lay, depth + 10, (used | 0) + 1); break; }
        case 'path': if (vis) for (const s of subpaths(el.getAttribute('d') || '')) if (s.segs.length) S.path(s.segs, s.closed, M, at); break;
        case 'line': if (vis) S.path([L(P(A('x1', vw), A('y1', vh)), P(A('x2', vw), A('y2', vh)))], false, M, at); break;
        case 'polyline': case 'polygon': if (vis) { const v = list(el.getAttribute('points')), q = []; for (let i = 0; i + 1 < v.length; i += 2) q.push(P(v[i], v[i + 1])); const s = q.slice(1).map((p, i) => L(q[i], p)), cl = tag === 'polygon' && q.length > 2; if (cl) s.push(L(q[q.length - 1], q[0])); S.path(s, cl, M, at); } break;
        case 'circle': case 'ellipse': if (vis) { const rx = tag === 'circle' ? A('r', vw) : A('rx', vw) || A('ry', vh), ry = tag === 'circle' ? rx : A('ry', vh) || rx; if (rx > 0 && ry > 0) S.path([E(P(A('cx', vw), A('cy', vh)), P(rx, 0), P(0, ry), 0, TAU)], true, M, at); } break;
        case 'rect': if (vis) {
          const x = A('x', vw), y = A('y', vh), a = A('width', vw), b = A('height', vh); if (!(a > 0 && b > 0)) break;
          const rx = Math.min(a / 2, el.hasAttribute('rx') ? A('rx', vw) : A('ry', vh)), ry = Math.min(b / 2, el.hasAttribute('ry') ? A('ry', vh) : A('rx', vw)), q = (cx, cy, t) => E(P(cx, cy), P(rx, 0), P(0, ry), t, t + Math.PI / 2), s = [];
          if (rx > 0 && ry > 0) { const e = (p, r) => { if (dist(p, r) > 1e-9) s.push(L(p, r)); }; e(P(x + rx, y), P(x + a - rx, y)); s.push(q(x + a - rx, y + ry, -Math.PI / 2)); e(P(x + a, y + ry), P(x + a, y + b - ry)); s.push(q(x + a - rx, y + b - ry, 0)); e(P(x + a - rx, y + b), P(x + rx, y + b)); s.push(q(x + rx, y + b - ry, Math.PI / 2)); e(P(x, y + b - ry), P(x, y + ry)); s.push(q(x + rx, y + ry, Math.PI)); }
          else s.push(L(P(x, y), P(x + a, y)), L(P(x + a, y), P(x + a, y + b)), L(P(x + a, y + b), P(x, y + b)), L(P(x, y + b), P(x, y)));
          S.path(s, true, M, at);
        } break;
        case 'text': if (vis) {
          const fs = len(st['font-size'], 16) || 16, rows = [], sp = [...el.querySelectorAll('tspan')].filter(t => t.hasAttribute('x') || t.hasAttribute('y')), own = [...el.childNodes].filter(c => c.nodeType === 3 || !sp.includes(c)).map(c => c.textContent).join('').replace(/\s+/g, ' ').trim();
          const x = list(el.getAttribute('x'))[0] || 0, y = list(el.getAttribute('y'))[0] || 0; if (own) rows.push([own, x, y]);
          let py = y; for (const t of sp) { const c = t.textContent.replace(/\s+/g, ' ').trim(); if (t.hasAttribute('y')) py = list(t.getAttribute('y'))[0] ?? py; else py += len(t.getAttribute('dy'), 0, fs) || 0; if (c) rows.push([c, t.hasAttribute('x') ? list(t.getAttribute('x'))[0] || 0 : x, py]); }
          const F = mmul(M, [1, 0, 0, -1, 0, 0]); for (const [s, a, b] of rows) S.text(s, P(a, -b), fs * 0.72, 0, F, at, st['text-anchor'] === 'middle' ? 1 : st['text-anchor'] === 'end' ? 2 : 0, 0);
        } break;
        default: S.skip(tag || '?');
      }
    };
    walk(root, M0, { stroke: '', fill: '', display: '', visibility: '', 'font-size': '16', 'text-anchor': '', 'stroke-dasharray': '', opacity: '' }, none, 0, 0);
    return { S, unit: auto ? null : unit, known, perUnit: S.scale };
  }

  // ================= 뒤처리
  const ends = e => e.type === 'line' ? [e.a, e.b] : e.type === 'arc' ? [P(e.c.x + e.r * Math.cos(e.a0), e.c.y + e.r * Math.sin(e.a0)), P(e.c.x + e.r * Math.cos(e.a1), e.c.y + e.r * Math.sin(e.a1))] : e.type === 'pline' && !e.closed ? [e.pts[0], e.pts[e.pts.length - 1]] : null;
  // 똑같은 도형(방향만 다른 것 포함)은 하나만
  function dedupe(list) {
    const seen = new Set(), out = [], q = v => Math.round(v * 1e4), k = p => q(p.x) + ',' + q(p.y);
    for (const e of list) {
      let s; if (e.type === 'line' || e.type === 'rect') s = [k(e.a), k(e.b)].sort().join('|'); else if (e.type === 'circle') s = k(e.c) + '|' + q(e.r); else if (e.type === 'arc') { const [a, b] = ends(e); s = [k(e.c), q(e.r), k(a), k(b)].join('|'); }
      else if (e.type === 'text') s = k(e.p) + '|' + e.s + '|' + q(e.h) + '|' + q(e.rot); else { const f = e.pts.map(p => k(p) + (p.b ? ':' + q(p.b) : '')).join(';'), n = e.pts.length, r = e.pts.map((_, i) => { const p = e.pts[n - 1 - i], b = i < n - 1 ? e.pts[n - 2 - i].b : e.pts[n - 1].b; return k(p) + (b ? ':' + q(-b) : ''); }).join(';'); s = (f < r ? f : r) + (e.closed ? 'z' : ''); }
      s = e.type + e.lay.name + '|' + s; if (seen.has(s)) continue; seen.add(s); out.push(e);
    }
    return out;
  }
  // 끝점이 맞닿은 선·원호·열린 폴리선을 하나로 — 한 점에 딱 두 끝만 모인 곳만 (갈래에서는 끊음)
  function joinEnds(list, gap, S) {
    const N = [], cell = new Map(), key = (x, y) => x + ',' + y, node = p => {
      const i = Math.floor(p.x / gap), j = Math.floor(p.y / gap); let best = -1, bd = gap;
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const n of cell.get(key(a, b)) || []) { const d = dist(N[n].p, p); if (d <= bd) { bd = d; best = n; } }
      if (best < 0) { best = N.length; N.push({ p, e: [] }); const k = key(i, j); if (cell.has(k)) cell.get(k).push(best); else cell.set(k, [best]); }
      return best;
    };
    const G = new Map(); list.forEach((e, i) => { const q = ends(e); if (!q) return; const n = q.map(node); if (n[0] === n[1] && e.type === 'line') return; G.set(i, n); N[n[0]].e.push(i); N[n[1]].e.push(i); });
    const used = new Set(), out = [], same = (a, b) => a.lay === b.lay && a.color === b.color && !!a.dim === !!b.dim;
    const run = e => e.type === 'line' ? [P(e.a.x, e.a.y), P(e.b.x, e.b.y)] : e.type === 'arc' ? (() => { const [a, b] = ends(e), sw = norm(e.a1 - e.a0) || TAU; if (sw < Math.PI * 1.2) { a.b = Math.tan(sw / 4); return [a, b]; } const t = e.a0 + sw / 2, m = P(e.c.x + e.r * Math.cos(t), e.c.y + e.r * Math.sin(t)); a.b = m.b = Math.tan(sw / 8); return [a, m, b]; })() : e.pts.map(p => ({ ...p }));
    const rev = V => V.map((_, i) => { const p = V[V.length - 1 - i], b = i < V.length - 1 ? V[V.length - 2 - i].b : 0; const o = P(p.x, p.y); if (b) o.b = -b; return o; });
    const step = (i, n) => { const L0 = N[n].e; if (L0.length !== 2 || L0[0] === L0[1]) return -1; const o = L0[0] === i ? L0[1] : L0[0]; return used.has(o) || !same(list[o], list[i]) ? -1 : o; };
    let joined = 0;
    list.forEach((e, i) => {
      if (used.has(i)) return; used.add(i); if (!G.has(i)) { out.push(e); return; }
      let V = run(e), [n0, n1] = G.get(i), cnt = 1, closed = n0 === n1 && N[n0].e.length === 2;
      const grow = (last, end) => { let o; while (!closed && (o = step(last, end)) >= 0) { used.add(o); cnt++; const g = G.get(o), W = g[0] === end ? run(list[o]) : rev(run(list[o])); const t = V[V.length - 1]; if (W[0].b) t.b = W[0].b; for (let k = 1; k < W.length; k++) V.push(W[k]); end = g[0] === end ? g[1] : g[0]; last = o; if (end === n0 && N[end].e.length === 2) closed = true; } return end; };
      const e1 = grow(i, n1); if (!closed) { V = rev(V); const k = n0; n0 = e1; grow(i, k); V = rev(V); }
      if (cnt < 2 && !(closed && V.length > 2)) { out.push(e); return; }
      joined += cnt; if (closed) V.pop();
      const at = { lay: e.lay, color: e.color, dim: e.dim }, k0 = S.out.length; S.poly(V, closed, at); out.push(...S.out.splice(k0));
    });
    return { list: out, joined };
  }
  function boxOf(list, textW) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    const arc = (c, r, a, sw) => { add(c.x + r * Math.cos(a), c.y + r * Math.sin(a)); add(c.x + r * Math.cos(a + sw), c.y + r * Math.sin(a + sw)); for (let k = 0; k < 4; k++) if (norm(k * Math.PI / 2 - a) < sw) add(c.x + r * Math.cos(k * Math.PI / 2), c.y + r * Math.sin(k * Math.PI / 2)); };
    for (const e of list) {
      if (e.type === 'line' || e.type === 'rect') { add(e.a.x, e.a.y); add(e.b.x, e.b.y); } else if (e.type === 'circle') { add(e.c.x - e.r, e.c.y - e.r); add(e.c.x + e.r, e.c.y + e.r); } else if (e.type === 'arc') arc(e.c, e.r, e.a0, norm(e.a1 - e.a0) || TAU);
      else if (e.type === 'text') { const r = e.rot * RAD, w = textW ? textW(e.s, e.h) : 0; add(e.p.x, e.p.y); add(e.p.x + w * Math.cos(r), e.p.y + w * Math.sin(r)); add(e.p.x - e.h * Math.sin(r), e.p.y + e.h * Math.cos(r)); }
      else e.pts.forEach((p, i) => { add(p.x, p.y); const q = e.pts[(i + 1) % e.pts.length], A = p.b && (e.closed || i < e.pts.length - 1) && bulgeC(p, q, p.b); if (A) { const s = p.b > 0 ? p : q; arc(A.c, A.r, Math.atan2(s.y - A.c.y, s.x - A.c.x), 4 * Math.atan(Math.abs(p.b))); } });
    }
    return x0 <= x1 ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : null;
  }
  // 파일(글자 또는 바이트) → {fmt, ents, layers, box, …}. opt: {name, unit:'auto'|mm|cm|m|in|ft|px|pt, scale, join, gap, text, dims, layers:Set 이름, textW}
  function read(data, opt = {}) {
    const k = opt.scale == null ? 1 : +opt.scale; if (!(k > 0 && k <= 1e6)) throw new Error('배율은 0보다 커야 합니다');
    const gap = opt.gap == null ? 0.01 : +opt.gap; if (!(gap > 0 && gap <= 10)) throw new Error('이을 간격은 0보다 크고 10 이하여야 합니다');
    if (opt.unit && opt.unit !== 'auto' && !MM[opt.unit]) throw new Error('모르는 단위입니다 — ' + opt.unit);
    const text = decode(data).replace(/^\uFEFF/, ''), svg = /^\s*(<\?xml|<!--|<!DOCTYPE|<svg|<\w+:svg)/i.test(text);
    if (!svg && /^\s*</.test(text)) throw new Error('SVG 형식이 올바르지 않습니다');
    const sinkOf = u => new Sink({ scale: u * k, tol: 0.005, textW: opt.textW }), R = (svg ? parseSVG : parseDXF)(text, sinkOf, opt.unit), S = R.S;
    const layers = new Map(), kinds = { text: 0, dim: 0 };
    for (const e of S.out) { const l = layers.get(e.lay.name) || { ...e.lay, count: 0 }; l.count++; layers.set(e.lay.name, l); if (e.dim) kinds.dim++; else if (e.type === 'text') kinds.text++; }
    const on = opt.layers ? n => opt.layers.has(n) : n => layers.get(n).show;
    let list = S.out.filter(e => on(e.lay.name) && (opt.text !== false || e.type !== 'text' || e.dim) && (opt.dims !== false || !e.dim)); const n0 = list.length; list = dedupe(list); const dup = n0 - list.length;
    let joined = 0; if (opt.join !== false) { const full = S.full; S.out = []; S.full = false; const J = joinEnds(list, gap, S); list = J.list; joined = J.joined; S.full = full; }
    return { fmt: svg ? 'svg' : 'dxf', ents: list, layers: [...layers.values()], kinds, box: boxOf(list, opt.textW), unit: R.unit, known: R.known, scale: S.scale, dup, joined, skipped: S.skipped, full: S.full, on };
  }
  window.DLImport = { read, MM, MAX };
})();
