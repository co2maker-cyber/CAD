// QR 코드: 글 → 칸 배열 (ISO/IEC 18004, 버전 1 ~ 40), 칸 배열 → 윤곽 고리. three 없이 도는 계산만
export const QR_LEVELS = ['L', 'M', 'Q', 'H'];
export const QR_MAX = 300; // 글자 수
const PER = { // 블록마다 오류 복원 바이트 수 (버전 1부터)
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLK = { // 블록 수
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};
const FMT = { L: 1, M: 0, Q: 3, H: 2 }, ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const rawBits = v => { let n = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; } return n; };
const dataBytes = (v, ec) => (rawBits(v) >> 3) - PER[ec][v - 1] * BLK[ec][v - 1];
// GF(256), 0x11D
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
function rsGen(n) { let g = [1]; for (let i = 0; i < n; i++) { const h = new Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, EXP[i]); }); g = h; } return g.slice(1); }
function rsRest(data, g) { const r = new Array(g.length).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); for (let i = 0; i < g.length; i++) r[i] ^= mul(g[i], f); } return r; }
const alignPos = v => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, N = 17 + 4 * v, st = v === 32 ? 26 : Math.ceil((4 * v + 4) / (n * 2 - 2)) * 2, L = [6]; for (let p = N - 7; L.length < n; p -= st) L.splice(1, 0, p); return L; };
const MASKS = [(r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => r * c % 2 + r * c % 3 === 0, (r, c) => (r * c % 2 + r * c % 3) % 2 === 0, (r, c) => ((r + c) % 2 + r * c % 3) % 2 === 0];

// → { v 버전, N 한 변 칸 수, ec, mask, mode, bytes 글 바이트 수, on(r, c) } — 가장 작은 버전. force: 시험용 무늬 번호
export function qrEncode(text, ec = 'M', force = -1) {
  const s = String(text ?? ''); if (!s) throw new Error('QR 코드에 넣을 글을 입력하세요');
  if (!PER[ec]) throw new Error('QR 오류 복원 단계는 L · M · Q · H 가운데 하나여야 합니다');
  const mode = /^\d+$/.test(s) ? 'num' : [...s].every(c => ALNUM.includes(c)) ? 'alnum' : 'byte', raw = [...new TextEncoder().encode(s)], cnt = mode === 'byte' ? raw.length : s.length;
  const body = mode === 'num' ? Math.floor(cnt / 3) * 10 + [0, 4, 7][cnt % 3] : mode === 'alnum' ? (cnt >> 1) * 11 + (cnt % 2) * 6 : cnt * 8;
  const lenBits = v => ({ num: [10, 12, 14], alnum: [9, 11, 13], byte: [8, 16, 16] })[mode][v < 10 ? 0 : v < 27 ? 1 : 2];
  let v = 1; while (v <= 40 && 4 + lenBits(v) + body > dataBytes(v, ec) * 8) v++; if (v > 40) throw new Error('글이 QR 코드 하나에 넣기에 너무 깁니다');
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
  put({ num: 1, alnum: 2, byte: 4 }[mode], 4); put(cnt, lenBits(v));
  if (mode === 'num') for (let i = 0; i < cnt; i += 3) { const q = s.slice(i, i + 3); put(+q, q.length * 3 + 1); }
  else if (mode === 'alnum') for (let i = 0; i < cnt; i += 2) { const a = ALNUM.indexOf(s[i]); if (i + 1 < cnt) put(a * 45 + ALNUM.indexOf(s[i + 1]), 11); else put(a, 6); }
  else for (const b of raw) put(b, 8);
  const cap = dataBytes(v, ec); put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const D = []; for (let i = 0; i < bits.length; i += 8) D.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xEC; D.length < cap; p ^= 0xEC ^ 0x11) D.push(p);
  // 블록으로 나눠 복원 바이트를 붙이고 번갈아 섞음
  const nb = BLK[ec][v - 1], ne = PER[ec][v - 1], sh = Math.floor(cap / nb), nl = cap % nb, g = rsGen(ne), B = []; let at = 0;
  for (let i = 0; i < nb; i++) { const d = D.slice(at, at += sh + (i >= nb - nl ? 1 : 0)); B.push({ d, e: rsRest(d, g) }); }
  const W = []; for (let i = 0; i <= sh; i++) for (const b of B) if (i < b.d.length) W.push(b.d[i]); for (let i = 0; i < ne; i++) for (const b of B) W.push(b.e[i]);
  // 정해진 무늬
  const N = 17 + 4 * v, M = new Uint8Array(N * N), F = new Uint8Array(N * N), set = (r, c, x) => { M[r * N + c] = x ? 1 : 0; F[r * N + c] = 1; };
  for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [r0, c0] of [[3, 3], [3, N - 4], [N - 4, 3]]) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const r = r0 + i, c = c0 + j, q = Math.max(Math.abs(i), Math.abs(j)); if (r >= 0 && c >= 0 && r < N && c < N) set(r, c, q !== 2 && q !== 4); }
  const A = alignPos(v), z = A.length - 1; A.forEach((r0, a) => A.forEach((c0, b) => { if (a === 0 && b === 0 || a === 0 && b === z || a === z && b === 0) return; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r0 + i, c0 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); }));
  const format = k => {
    const x = FMT[ec] << 3 | k; let r = x; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >>> 9) * 0x537; const q = (x << 10 | r) ^ 0x5412, b = i => q >>> i & 1;
    for (let i = 0; i <= 5; i++) set(i, 8, b(i)); set(7, 8, b(6)); set(8, 8, b(7)); set(8, 7, b(8)); for (let i = 9; i < 15; i++) set(8, 14 - i, b(i));
    for (let i = 0; i < 8; i++) set(8, N - 1 - i, b(i)); for (let i = 8; i < 15; i++) set(N - 15 + i, 8, b(i)); set(N - 8, 8, 1);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >>> 11) * 0x1F25; const q = v << 12 | r; for (let i = 0; i < 18; i++) { const a = N - 11 + i % 3, b = Math.floor(i / 3); set(b, a, q >>> i & 1); set(a, b, q >>> i & 1); } }
  // 데이터: 오른쪽 아래부터 두 칸씩 위아래로
  let i = 0; for (let c = N - 1; c >= 1; c -= 2) { if (c === 6) c = 5; for (let k = 0; k < N; k++) for (let j = 0; j < 2; j++) { const x = c - j, up = (c + 1 & 2) === 0, r = up ? N - 1 - k : k; if (!F[r * N + x] && i < W.length * 8) { M[r * N + x] = W[i >>> 3] >>> 7 - (i & 7) & 1; i++; } } }
  const flip = k => { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!F[r * N + c] && MASKS[k](r, c)) M[r * N + c] ^= 1; };
  let best = force; if (best < 0) { let lo = Infinity; for (let k = 0; k < 8; k++) { flip(k); format(k); const p = penalty(M, N); if (p < lo) { lo = p; best = k; } flip(k); } }
  flip(best); format(best);
  return { v, N, ec, mask: best, mode, bytes: raw.length, on: (r, c) => M[r * N + c] === 1 };
}
function penalty(M, N) {
  let p = 0, dark = 0; const pat = [1, 0, 1, 1, 1, 0, 1];
  for (const T of [(a, b) => M[a * N + b], (a, b) => M[b * N + a]]) for (let a = 0; a < N; a++) {
    let run = 1; for (let b = 1; b <= N; b++) { if (b < N && T(a, b) === T(a, b - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } }
    const at = b => b >= 0 && b < N ? T(a, b) : 0;
    for (let b = 0; b + 7 <= N; b++) { if (!pat.every((x, i) => T(a, b + i) === x)) continue; if ([1, 2, 3, 4].every(i => !at(b - i)) || [7, 8, 9, 10].every(i => !at(b + i))) p += 40; }
  }
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const x = M[r * N + c]; dark += x; if (r && c && x === M[(r - 1) * N + c] && x === M[r * N + c - 1] && x === M[(r - 1) * N + c - 1]) p += 3; }
  return p + 10 * Math.max(0, Math.ceil(Math.abs(dark * 20 - N * N * 10) / (N * N)) - 1);
}
// 켜진 칸을 변끼리 이어 윤곽 고리로: 모서리만 맞닿은 두 칸은 cut칸만큼 깎아 떼어 놓음 (한 점에서 만나는 면이 생기지 않게)
// → { outers: [{ P, holes: [번호…], up: 품은 구멍 번호 또는 −1 }], holes: [{ P, up: 품은 바깥 번호, in: [바깥 번호…] }] } — P는 모두 반시계, 칸 단위, x 오른쪽 · y 위 · 가운데가 0
export function qrLoops(on, N, cut = 0.1) {
  const at = (x, y) => x >= 0 && y >= 0 && x < N && y < N && on(N - 1 - y, x), W = N + 1, E = new Set(), h = N / 2, DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // 변 = 시작점 × 4 + 방향(0 → 1 ↑ 2 ← 3 ↓), 칸이 왼쪽
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (at(x, y)) { if (!at(x, y - 1)) E.add((y * W + x) * 4); if (!at(x + 1, y)) E.add((y * W + x + 1) * 4 + 1); if (!at(x, y + 1)) E.add(((y + 1) * W + x + 1) * 4 + 2); if (!at(x - 1, y)) E.add(((y + 1) * W + x) * 4 + 3); }
  const cell = (x, y, dx, dy) => at(x + (dx < 0 ? -1 : 0), y + (dy < 0 ? -1 : 0)), outers = [], holes = [];
  while (E.size) {
    const e0 = E.values().next().value, P = []; let e = e0, A = 0;
    do {
      E.delete(e); let d = e % 4; const p = (e - d) / 4, x = p % W + DX[d], y = Math.floor(p / W) + DY[d], l = (d + 1) % 4, L = cell(x, y, DX[d] + DX[l], DY[d] + DY[l]), R = cell(x, y, DX[d] - DX[l], DY[d] - DY[l]), X = x - h, Y = y - h;
      if (!L) { if (R) P.push([X - cut * DX[d], Y - cut * DY[d]], [X + cut * DX[l], Y + cut * DY[l]]); else P.push([X, Y]); d = l; } else if (R) { P.push([X, Y]); d = (d + 3) % 4; }
      e = (y * W + x) * 4 + d;
    } while (e !== e0);
    P.forEach((a, i) => { const b = P[(i + 1) % P.length]; A += a[0] * b[1] - a[1] * b[0]; });
    if (A > 0) outers.push({ P, A, holes: [], up: -1 }); else holes.push({ P: P.reverse(), A: -A, up: -1, in: [] });
  }
  const inside = ([x, y], P) => { let w = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) w = !w; } return w; };
  const own = (q, L) => { let k = -1; L.forEach((o, i) => { if (o.A > q.A && (k < 0 || o.A < L[k].A) && inside(q.P[0], o.P)) k = i; }); return k; };
  holes.forEach((q, i) => { q.up = own(q, outers); outers[q.up].holes.push(i); });
  outers.forEach((q, i) => { q.up = own(q, holes); if (q.up >= 0) holes[q.up].in.push(i); });
  return { outers, holes };
}
