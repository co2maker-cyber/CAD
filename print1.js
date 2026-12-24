// 실제 크기(1:1) 인쇄: 2D 도형을 용지 여러 장에 나눠 SVG 쪽과 PDF로 (three 없음)
// 도형 = {d:[['M',x,y]|['L',x,y]|['C',x1,y1,x2,y2,x,y]|['Z']], k:'cut'|'dash'|'center'|'thin'} 또는 {text, x, y, h, rot} — mm, y는 위로
export const PAPERS = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8] };
export const TILE_MAX = 200, TILE_FOOT = 13; // 아래쪽 띠: 장 번호와 100 mm 자
const TAU = Math.PI * 2, MM = 72 / 25.4;
// 원호 → 베지에 (축 방향 극점과 45° 배수에서 나눠서 끝점만으로 상자가 정확함), sw = 부호 있는 중심각
function arcCmds(cx, cy, r, a0, sw) {
  const out = [], q = Math.PI / 4, s = Math.sign(sw), end = a0 + sw; let a = a0;
  for (let g = 0; g < 20 && s * (end - a) > 1e-9; g++) {
    let b = (s > 0 ? Math.floor(a / q + 1 + 1e-9) : Math.ceil(a / q - 1 - 1e-9)) * q; if (s * (b - end) > -1e-9) b = end;
    const k = 4 / 3 * Math.tan((b - a) / 4) * r, c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(b), s1 = Math.sin(b);
    out.push(['C', cx + r * c0 - k * s0, cy + r * s0 + k * c0, cx + r * c1 + k * s1, cy + r * s1 - k * c1, cx + r * c1, cy + r * s1]); a = b;
  }
  return out;
}
const L = p => ['L', p.x, p.y];
// 스케치 도형 → 경로 (치수·해치 등은 null)
export function entPath(e, splinePts) {
  if (e.type === 'line') return [['M', e.a.x, e.a.y], L(e.b)];
  if (e.type === 'rect') return [['M', e.a.x, e.a.y], ['L', e.b.x, e.a.y], ['L', e.b.x, e.b.y], ['L', e.a.x, e.b.y], ['Z']];
  if (e.type === 'circle') return [['M', e.c.x + e.r, e.c.y], ...arcCmds(e.c.x, e.c.y, e.r, 0, TAU), ['Z']];
  if (e.type === 'arc') { let s = (e.a1 - e.a0) % TAU; if (s <= 1e-12) s += TAU; return [['M', e.c.x + e.r * Math.cos(e.a0), e.c.y + e.r * Math.sin(e.a0)], ...arcCmds(e.c.x, e.c.y, e.r, e.a0, s)]; }
  if (e.type === 'spline') { const P = splinePts(e); return P.length < 2 ? null : [['M', P[0].x, P[0].y], ...P.slice(1).map(L), ...(e.closed ? [['Z']] : [])]; }
  if (e.type !== 'pline' || e.pts.length < 2) return null;
  const P = e.pts, n = P.length, closed = e.closed && (n > 2 || P.some(p => p.b)), out = [['M', P[0].x, P[0].y]];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = P[i], b = P[(i + 1) % n], g = a.b || 0; if (Math.abs(g) < 1e-9) { if (i < n - 1) out.push(L(b)); continue; }
    const m = (1 - g * g) / (4 * g), cx = (a.x + b.x) / 2 - (b.y - a.y) * m, cy = (a.y + b.y) / 2 + (b.x - a.x) * m; // 볼록값 = tan(중심각/4)
    out.push(...arcCmds(cx, cy, Math.hypot(a.x - cx, a.y - cy), Math.atan2(a.y - cy, a.x - cx), 4 * Math.atan(g)));
  }
  if (closed) out.push(['Z']); return out;
}
// 경로 → 꺾은선 (빈 장 찾기용)
function flat(d) {
  const out = []; let x = 0, y = 0, sx = 0, sy = 0;
  for (const c of d) {
    if (c[0] === 'M') { x = sx = c[1]; y = sy = c[2]; } else if (c[0] === 'L') { out.push([x, y, c[1], c[2]]); x = c[1]; y = c[2]; } else if (c[0] === 'Z') { if (x !== sx || y !== sy) out.push([x, y, sx, sy]); x = sx; y = sy; }
    else { let px = x, py = y; for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t, qx = a * x + b * c[1] + e * c[3] + f * c[5], qy = a * y + b * c[2] + e * c[4] + f * c[6]; out.push([px, py, qx, qy]); px = qx; py = qy; } x = c[5]; y = c[6]; }
  }
  return out;
}
export function pathBox(items) { // 끝점의 상자 (arcCmds가 극점에서 나눠 정확함)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const pt = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const it of items) {
    if (it.d) { for (const c of it.d) if (c.length > 1) pt(c[c.length - 2], c[c.length - 1]); }
    else { const a = (it.rot || 0) * Math.PI / 180, w = textLen(it.text, it.h), c = Math.cos(a), s = Math.sin(a); for (const [u, v] of [[0, 0], [w, 0], [w, it.h], [0, it.h]]) pt(it.x + u * c - v * s, it.y + u * s + v * c); }
  }
  return isFinite(x0) ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : null;
}
export const textLen = (s, h) => { let n = 0; for (const c of String(s)) n += c.codePointAt(0) > 0x2e7f ? 1.4 : 0.8; return n * h; }; // 넉넉한 어림 (h = 대문자 높이)
const hits = (s, x0, y0, x1, y1) => { // 선분이 네모에 걸리는지 (Liang–Barsky)
  let a = 0, b = 1; const dx = s[2] - s[0], dy = s[3] - s[1];
  for (const [p, q] of [[-dx, s[0] - x0], [dx, x1 - s[0]], [-dy, s[1] - y0], [dy, y1 - s[1]]]) { if (Math.abs(p) < 1e-12) { if (q < 0) return false; } else { const t = q / p; if (p < 0) a = Math.max(a, t); else b = Math.min(b, t); if (a > b) return false; } }
  return true;
};
export const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const warp = (items, fx, fy, mir) => { // 좌우 뒤집기와 프린터 보정 배율
  const X = x => (mir ? -x : x) * fx, Y = y => y * fy;
  return items.map(it => {
    if (it.d) return { ...it, d: it.d.map(c => c.map((v, i) => i ? (i % 2 ? X(v) : Y(v)) : v)) };
    if (!mir) return { ...it, x: X(it.x), y: Y(it.y) };
    const a = (it.rot || 0) * Math.PI / 180, w = textLen(it.text, it.h) * 0.8; // 글자는 뒤집지 않고 자리만 옮김
    return { ...it, x: X(it.x + w * Math.cos(a)), y: Y(it.y + w * Math.sin(a)), rot: -(it.rot || 0) };
  });
};
// 묶음 하나를 장으로 나눔. o = {W, H(세로로 세운 용지), orient, margin, overlap, mirror, fx, fy, skip}
export function tilePlan(items, o) {
  const bx0 = pathBox(items); if (!bx0) return null;
  const its = warp(items, o.fx || 1, o.fy || 1, o.mirror), B = pathBox(its), m = o.margin, ov = o.overlap;
  const lay = (PW, PH) => {
    const tw = PW - 2 * m, th = PH - 2 * m - TILE_FOOT; if (!(tw - ov >= 20 && th - ov >= 20)) return null;
    const n = (w, t) => w <= t + 1e-6 ? 1 : Math.ceil((w - ov - 1e-6) / (t - ov)), nx = n(B.w, tw), ny = n(B.h, th);
    return { PW, PH, tw, th, nx, ny, sx: tw - ov, sy: th - ov, ox: (nx * (tw - ov) + ov - B.w) / 2, oy: (ny * (th - ov) + ov - B.h) / 2 };
  };
  const lo = Math.min(o.W, o.H), hi = Math.max(o.W, o.H), P = o.orient === 'land' ? null : lay(lo, hi), Q = o.orient === 'port' ? null : lay(hi, lo);
  const g = !P ? Q : !Q ? P : P.nx * P.ny !== Q.nx * Q.ny ? (P.nx * P.ny < Q.nx * Q.ny ? P : Q) : B.w > B.h ? Q : P;
  if (!g) return { small: true };
  if (g.nx * g.ny > 5000) return { ...g, n: g.nx * g.ny, many: true };
  // 그림이 지나가는 장 (빈 장을 빼면 나머지가 서로 떨어질 때는 모두 인쇄)
  const on = Array.from({ length: g.ny }, () => new Array(g.nx).fill(false)), wx = i => B.x0 - g.ox + i * g.sx, wy = j => B.y1 + g.oy - j * g.sy;
  for (const it of its) {
    const S = it.d ? flat(it.d) : (b => [[b.x0, b.y0, b.x1, b.y1], [b.x0, b.y1, b.x1, b.y0]])(pathBox([it]));
    for (const s of S) {
      const c = (v, n, st) => Math.max(0, Math.min(n - 1, Math.floor(v / st))), i0 = c(Math.min(s[0], s[2]) - wx(0) - ov - 1e-6, g.nx, g.sx), i1 = c(Math.max(s[0], s[2]) - wx(0) + 1e-6, g.nx, g.sx), j0 = c(wy(0) - Math.max(s[1], s[3]) - ov - 1e-6, g.ny, g.sy), j1 = c(wy(0) - Math.min(s[1], s[3]) + 1e-6, g.ny, g.sy);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!on[j][i] && hits(s, wx(i), wy(j) - g.th, wx(i) + g.tw, wy(j))) on[j][i] = true;
    }
  }
  const drawn = on.flat().filter(Boolean).length; let keep = on, split = false;
  if (o.skip && drawn < g.nx * g.ny) {
    const seen = on.map(r => r.map(() => false)), st = []; outer: for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (on[j][i]) { st.push([j, i]); seen[j][i] = true; break outer; }
    let k = 0; while (st.length) { const [j, i] = st.pop(); k++; for (const [a, b] of [[j + 1, i], [j - 1, i], [j, i + 1], [j, i - 1]]) if (on[a] && on[a][b] && !seen[a][b]) { seen[a][b] = true; st.push([a, b]); } }
    if (k < drawn) { split = true; keep = null; }
  } else keep = null;
  const sheets = []; for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (!keep || keep[j][i]) sheets.push({ col: i, row: j, label: colName(j) + (i + 1) });
  const has = (j, i) => j >= 0 && i >= 0 && j < g.ny && i < g.nx && (!keep || keep[j][i]);
  return { ...g, m, ov, B, its, sheets, has, split, empty: g.nx * g.ny - sheets.length, w: bx0.w, h: bx0.h, wx, wy };
}
// 장 하나 → 그릴 것 목록 (쪽 좌표 mm, 왼쪽 위가 0,0, y는 아래로). info = {no, total, name, one(배율 글), fx, fy, first}
export function sheetOps(T, s, info) {
  const { m, tw, th, ov } = T, ops = [], X = x => x - T.wx(s.col) + m, Y = y => T.wy(s.row) - y + m, clip = [m, m, tw, th];
  const x0 = T.wx(s.col), y1 = T.wy(s.row), W = { cut: 0.25, dash: 0.2, center: 0.18, thin: 0.15 }, DS = { dash: [3, 1.5], center: [6, 1.5, 1, 1.5] };
  for (const it of T.its) {
    const b = it.box || (it.box = pathBox([it])); if (b.x1 < x0 || b.x0 > x0 + tw || b.y1 < y1 - th || b.y0 > y1) continue;
    if (it.d) ops.push({ d: it.d.map(c => c.map((v, i) => i ? (i % 2 ? X(v) : Y(v)) : v)), w: W[it.k] || 0.25, dash: DS[it.k], clip }); else ops.push({ text: it.text, x: X(it.x), y: Y(it.y), h: it.h, rot: it.rot || 0, clip });
  }
  const ln = (a, b, c, d, w = 0.12, dash) => ops.push({ d: [['M', a, b], ['L', c, d]], w, dash, g: 0.45 }), box = (x, y, w, h) => ops.push({ d: [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']], w: 0.12, g: 0.45 });
  box(m, m, tw, th);
  // 이음선: 겹침의 가운데. 두 장의 같은 자리에 십자 두 개씩 → 십자를 맞춰 붙이거나 선을 따라 잘라 맞댐
  const cross = (x, y) => { ln(x - 4, y, x + 4, y, 0.15); ln(x, y - 4, x, y + 4, 0.15); ops.push({ d: arcOp(x, y, 2), w: 0.15, g: 0.45 }); };
  const seam = (dj, di) => {
    if (!T.has(s.row + dj, s.col + di)) return; const lab = colName(s.row + dj) + (s.col + di + 1), p = di ? (di > 0 ? m + tw - ov / 2 : m + ov / 2) : (dj > 0 ? m + th - ov / 2 : m + ov / 2);
    if (di) { if (ov > 0) ln(p, m, p, m + th, 0.12, [4, 2]); for (const k of [0.25, 0.75]) cross(p, m + th * k); ops.push({ text: lab, x: di > 0 ? p - 9 : p + 3, y: m + th / 2 + 1.2, h: 2.4, rot: 0, g: 0.45 }); }
    else { if (ov > 0) ln(m, p, m + tw, p, 0.12, [4, 2]); for (const k of [0.25, 0.75]) cross(m + tw * k, p); ops.push({ text: lab, x: m + tw / 2 - 2, y: dj > 0 ? p - 2.5 : p + 5, h: 2.4, rot: 0, g: 0.45 }); }
  };
  seam(0, 1); seam(0, -1); seam(1, 0); seam(-1, 0);
  // 아래 띠: 장 이름·번호·부품 이름과 자
  const fy = m + th, R = tw >= 175 ? 100 : 50, rl = R * info.fx, rx = m + tw - rl - 0.2, ry = fy + 9.5;
  ops.push({ text: s.label, x: m, y: fy + 6.5, h: 4, rot: 0, bold: true }, { text: `${info.no} / ${info.total}`, x: m + 4 + s.label.length * 4, y: fy + 6.5, h: 2.6, rot: 0 }, { text: info.one, x: m + 24 + s.label.length * 4, y: fy + 6.5, h: 2.6, rot: 0 });
  const room = tw - rl - 6; let nm = String(info.name || ''); if (textLen(nm, 2.2) > room) { while (nm && textLen(nm + '...', 2.2) > room) nm = [...nm].slice(0, -1).join(''); nm += '...'; } if (nm) ops.push({ text: nm, x: m, y: fy + 11.5, h: 2.2, rot: 0 });
  const rule = (at, n) => { for (let i = 0; i <= n; i++) at(i * 10, i % 5 ? 2 : 3.5); };
  ops.push({ d: [['M', rx, ry], ['L', rx + rl, ry]], w: 0.18 }); rule((v, t) => ops.push({ d: [['M', rx + v * info.fx, ry], ['L', rx + v * info.fx, ry - t]], w: 0.18 }), R / 10); ops.push({ text: `${R} mm`, x: rx + rl / 2 - 5, y: ry - 4.2, h: 2.2, rot: 0 });
  if (info.first && th >= 105 * info.fy) { const vx = m + 1.5, vy = m + th - 1.5, k = info.fy; ops.push({ d: [['M', vx, vy], ['L', vx, vy - 100 * k]], w: 0.18 }); rule((v, t) => ops.push({ d: [['M', vx, vy - v * k], ['L', vx + t, vy - v * k]], w: 0.18 }), 10); ops.push({ text: '100 mm', x: vx + 6.5, y: vy - 45 * k, h: 2.2, rot: 90 }); }
  return ops;
}
const arcOp = (x, y, r) => [['M', x + r, y], ...arcCmds(x, y, r, 0, TAU), ['Z']];
const n3 = v => String(+v.toFixed(3)), escX = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gray = g => { const v = Math.round((g || 0) * 255); return `rgb(${v},${v},${v})`; };
export function sheetSVG(T, ops, id = 'c') { // 폭·높이가 mm인 독립 SVG
  const { PW, PH, m, tw, th } = T; let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(PW)}mm" height="${n3(PH)}mm" viewBox="0 0 ${n3(PW)} ${n3(PH)}"><defs><clipPath id="${id}"><rect x="${n3(m)}" y="${n3(m)}" width="${n3(tw)}" height="${n3(th)}"/></clipPath></defs>`, inC = false;
  for (const o of ops) {
    if (!!o.clip !== inC) { s += inC ? '</g>' : `<g clip-path="url(#${id})">`; inC = !inC; }
    if (o.d) s += `<path d="${o.d.map(c => c[0] + c.slice(1).map(n3).join(' ')).join('')}" fill="none" stroke="${gray(o.g)}" stroke-width="${o.w}"${o.dash ? ` stroke-dasharray="${o.dash.join(' ')}"` : ''} stroke-linejoin="round"/>`;
    else s += `<text x="${n3(o.x)}" y="${n3(o.y)}" font-family="Helvetica,Arial,sans-serif" font-size="${n3(o.h / 0.718)}"${o.bold ? ' font-weight="bold"' : ''} fill="${gray(o.g)}"${o.rot ? ` transform="rotate(${n3(-o.rot)} ${n3(o.x)} ${n3(o.y)})"` : ''} xml:space="preserve">${escX(o.text)}</text>`;
  }
  return s + (inC ? '</g>' : '') + '</svg>';
}
// 쪽 목록 → PDF 글 (모든 글자가 1바이트). outline(글) → 대문자 높이 1 기준 고리 [[x,y]…] (기본 글꼴에 없는 한글 등은 윤곽으로 그림)
export function pagesPDF(pages, outline) {
  const objs = [], add = s => objs.push(s), f = v => String(+v.toFixed(3)), kids = [];
  add('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'); add(null); add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  for (const { T, ops } of pages) {
    const X = x => f(x * MM), Y = y => f((T.PH - y) * MM); let s = '1 j\n', inC = false;
    for (const o of ops) {
      if (!!o.clip !== inC) { s += inC ? 'Q\n' : `q ${X(T.m)} ${Y(T.m + T.th)} ${f(T.tw * MM)} ${f(T.th * MM)} re W n\n`; inC = !inC; }
      const g = f(o.g || 0);
      if (o.d) s += `${g} G ${f(o.w * MM)} w [${(o.dash || []).map(v => f(v * MM)).join(' ')}] 0 d\n` + o.d.map(c => c[0] === 'Z' ? 'h' : c.slice(1).map((v, i) => i % 2 ? Y(v) : X(v)).join(' ') + (c[0] === 'M' ? ' m' : c[0] === 'L' ? ' l' : ' c')).join('\n') + ' S\n';
      else {
        const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), t = String(o.text);
        if (/^[\x20-\x7e\xa0-\xff]*$/.test(t)) s += `${g} g BT /${o.bold ? 'F2' : 'F1'} ${f(o.h / 0.718 * MM)} Tf ${f(c)} ${f(sn)} ${f(-sn)} ${f(c)} ${X(o.x)} ${Y(o.y)} Tm (${t.replace(/[\\()]/g, '\\$&').replace(/[\x80-\xff]/g, ch => '\\' + ch.charCodeAt(0).toString(8))}) Tj ET\n`;
        else { const G = outline ? outline(t) : []; if (G.length) s += `${g} g\n` + G.map(P => P.map((p, i) => { const u = p[0] * o.h, v = p[1] * o.h; return `${X(o.x + u * c - v * sn)} ${Y(o.y - u * sn - v * c)} ${i ? 'l' : 'm'}`; }).join('\n') + ' h').join('\n') + ' f*\n'; }
      }
    }
    if (inC) s += 'Q\n';
    add(`<</Length ${s.length}>>\nstream\n${s}endstream`); const c = objs.length;
    add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${f(T.PW * MM)} ${f(T.PH * MM)}]/Contents ${c} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>>>`); kids.push(objs.length);
  }
  objs[1] = `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`;
  let out = '%PDF-1.4\n'; const at = []; objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
  return out;
}
