// Draftline 영상 저장: 캔버스 프레임 → MP4(H.264) 또는 WebM(VP9·VP8) 파일
// 프레임마다 시각을 정해 넣으므로 계산이 느려도 영상 속도는 일정함. WebCodecs가 없으면 MediaRecorder로 실시간 녹화.

const cat = (...a) => { const L = a.map(x => x instanceof Uint8Array ? x : typeof x === 'string' ? Uint8Array.from(x, c => c.charCodeAt(0)) : Uint8Array.from(x)); const o = new Uint8Array(L.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of L) { o.set(x, p); p += x.length; } return o; };
const be = (v, n) => { const o = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { o[i] = v % 256; v = Math.floor(v / 256); } return o; };
const u16 = v => be(v, 2), u32 = v => be(v < 0 ? v + 4294967296 : v, 4);

// ---- MP4 (samples: [{data, key, ts(마이크로초)}], 디코딩 순서)
const box = (type, ...a) => { const d = cat(...a); return cat(u32(d.length + 8), type, d); };
const full = (type, ver, flags, ...a) => box(type, [ver], be(flags, 3), ...a);
const NCLX = { bt709: 1, bt470bg: 5, smpte170m: 6, 'iec61966-2-1': 13, rgb: 0 };
const nclx = cs => cs && cs.primaries && cs.transfer && cs.matrix ? [NCLX[cs.primaries] ?? 2, NCLX[cs.transfer] ?? 2, NCLX[cs.matrix] ?? 2, cs.fullRange ? 1 : 0] : null;
export function muxMP4({ w, h, fps, desc, color }, samples) {
  const TS = fps * 512, D = 512, n = samples.length, dur = n * D, MAT = cat(u32(65536), u32(0), u32(0), u32(0), u32(65536), u32(0), u32(0), u32(0), u32(1073741824));
  const cts = samples.map((s, i) => Math.round(s.ts * TS / 1e6) - i * D), order = cts.some(v => v), keys = samples.map((s, i) => s.key ? i + 1 : 0).filter(Boolean), c = nclx(color);
  const colr = c ? box('colr', 'nclx', u16(c[0]), u16(c[1]), u16(c[2]), [c[3] ? 128 : 0]) : [];
  const avc1 = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(w), u16(h), u32(72 << 16), u32(72 << 16), u32(0), u16(1), new Uint8Array(32), u16(24), [255, 255], box('avcC', desc), colr);
  const moov = off => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(TS), u32(dur), u32(65536), u16(256), new Uint8Array(10), MAT, new Uint8Array(24), u32(2)),
    box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(dur), new Uint8Array(16), MAT, u32(w * 65536), u32(h * 65536)),
      box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(TS), u32(dur), u16(0x55c4), u16(0)), full('hdlr', 0, 0, u32(0), 'vide', new Uint8Array(12), 'Draftline\0'),
        box('minf', full('vmhd', 0, 1, new Uint8Array(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1), u32(n), u32(D)), full('stss', 0, 0, u32(keys.length), ...keys.map(u32)),
            order ? full('ctts', 1, 0, u32(n), ...cts.flatMap(v => [u32(1), u32(v)])) : [],
            full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), full('stsz', 0, 0, u32(0), u32(n), ...samples.map(s => u32(s.data.length))), full('stco', 0, 0, u32(1), u32(off)))))));
  const ftyp = box('ftyp', 'isom', u32(512), 'isomiso2avc1mp41'), size = samples.reduce((s, x) => s + x.data.length, 0), head = ftyp.length + moov(0).length + 8; // moov를 앞에 — 받는 동안에도 재생됨
  return new Blob([ftyp, moov(head), u32(size + 8), 'mdat', ...samples.map(s => s.data)], { type: 'video/mp4' });
}

// ---- WebM
const el = (id, ...a) => { const d = cat(...a), idb = be(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1); const s = new Uint8Array(8); s.set(be(d.length, 7), 1); s[0] = 1; return cat(idb, s, d); };
const uint = v => { let n = 1; while (v >= 256 ** n) n++; return be(v, n); };
const f64 = v => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; };
export function muxWebM({ w, h, fps, codec, color }, samples) {
  const ms = s => Math.round(s.ts / 1000), c = nclx(color);
  const groups = []; for (const s of samples) { if (s.key || !groups.length || ms(s) - ms(groups[groups.length - 1][0]) > 30000) groups.push([]); groups[groups.length - 1].push(s); }
  const clusters = groups.map(g => { const t0 = ms(g[0]); return el(0x1f43b675, el(0xe7, uint(t0)), ...g.map(s => el(0xa3, [0x81], u16(ms(s) - t0), [s.key ? 128 : 0], s.data))); });
  const info = el(0x1549a966, el(0x2ad7b1, uint(1000000)), el(0x4489, f64(samples.length * 1000 / fps)), el(0x4d80, 'Draftline'), el(0x5741, 'Draftline'));
  const tracks = el(0x1654ae6b, el(0xae, el(0xd7, [1]), el(0x73c5, [1]), el(0x83, [1]), el(0x9c, [0]), el(0x86, codec === 'vp8' ? 'V_VP8' : 'V_VP9'), el(0x23e383, uint(Math.round(1e9 / fps))),
    el(0xe0, el(0xb0, uint(w)), el(0xba, uint(h)), c ? el(0x55b0, el(0x55b1, uint(c[2])), el(0x55b9, [c[3] ? 2 : 1]), el(0x55ba, uint(c[1])), el(0x55bb, uint(c[0]))) : [])));
  const cues = base => { let p = base; return el(0x1c53bb6b, ...groups.map((g, i) => { const q = p; p += clusters[i].length; return el(0xbb, el(0xb3, be(ms(g[0]), 4)), el(0xb7, el(0xf7, [1]), el(0xf1, be(q, 5)))); })); };
  const pre = info.length + tracks.length, len = cues(0).length, body = [info, tracks, cues(pre + len), ...clusters];
  const head = el(0x1a45dfa3, el(0x4286, [1]), el(0x42f7, [1]), el(0x42f2, [4]), el(0x42f3, [8]), el(0x4282, 'webm'), el(0x4287, [4]), el(0x4285, [2]));
  const total = body.reduce((s, x) => s + x.length, 0), seg = cat(be(0x18538067, 4), [1], be(total, 7));
  return new Blob([head, seg, ...body], { type: 'video/webm' });
}

// ---- 고를 수 있는 형식: [코덱 문자열, 확장자]
const CODECS = [['avc1.640034', 'mp4'], ['avc1.640028', 'mp4'], ['avc1.4d0028', 'mp4'], ['avc1.42e028', 'mp4'], ['vp09.00.40.08', 'webm'], ['vp8', 'webm']];
const MR = [['video/mp4;codecs=avc1.42E01E', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm'], ['video/mp4', 'mp4']];
export const videoRate = (w, h, fps) => Math.round(w * h * fps * 0.12);
export async function videoFormats(w, h, fps) {
  const out = [];
  if (typeof VideoEncoder === 'function' && typeof VideoFrame === 'function') for (const [codec, ext] of CODECS) {
    const c = { codec, width: w, height: h, bitrate: videoRate(w, h, fps), framerate: fps, latencyMode: 'quality' }; if (ext === 'mp4') c.avc = { format: 'avc' };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) out.push({ ext, codec, config: c }); } catch (_) { }
  }
  if (typeof MediaRecorder === 'function' && HTMLCanvasElement.prototype.captureStream) for (const [mime, ext] of MR) if (MediaRecorder.isTypeSupported(mime)) out.push({ ext, mime, live: true });
  return out;
}
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const wait = ms => new Promise(r => setTimeout(r, ms));

// draw(i) = i번째 프레임을 그려 캔버스를 돌려줌 (바로 다음 줄에서 읽음), on(끝난 프레임 수) → false면 그만둠. 돌려줌: {blob, ext} 또는 null(그만둠)
export async function encodeVideo({ w, h, fps, n, draw, on, formats }) {
  let last = null;
  for (const F of formats) {
    try { return await (F.live ? encodeLive : encodeFrames)(F, { w, h, fps, n, draw, on }); }
    catch (e) { if (e && e.fatal) throw e.cause; last = e; } // 이 형식이 안 되면(인코더 오류) 다음 형식으로
  }
  throw last || new Error('이 브라우저는 영상 만들기를 지원하지 않습니다 — 최신 크롬·엣지·사파리·파이어폭스에서 열어 주세요');
}
const frame = (draw, i) => { try { return draw(i); } catch (cause) { throw Object.assign(new Error('draw'), { fatal: true, cause }); } }; // 모델 계산 오류는 형식을 바꿔도 같음
async function encodeFrames(F, { w, h, fps, n, draw, on }) {
  const S = []; let desc = null, color = null, err = null;
  const enc = new VideoEncoder({ error: e => { err = e; }, output: (c, m) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); S.push({ data, key: c.type === 'key', ts: c.timestamp }); const d = m && m.decoderConfig; if (d) { if (d.description) desc = new Uint8Array(ArrayBuffer.isView(d.description) ? d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength) : d.description); if (d.colorSpace) color = d.colorSpace; } } });
  try {
    enc.configure(F.config);
    for (let i = 0; i < n; i++) {
      const f = new VideoFrame(frame(draw, i), { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps), alpha: 'discard' });
      try { enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); } finally { f.close(); }
      if (on(i + 1) === false) return null;
      await breathe(); while (enc.encodeQueueSize > 4 && !err) await wait(2);
      if (err) throw err;
    }
    await enc.flush(); if (err) throw err;
  } finally { if (enc.state !== 'closed') enc.close(); }
  if (S.length !== n || (F.ext === 'mp4' && !desc)) throw new Error(`영상 프레임 ${n}개 가운데 ${S.length}개만 만들어졌습니다`);
  return { ext: F.ext, blob: F.ext === 'mp4' ? muxMP4({ w, h, fps, desc, color }, S) : muxWebM({ w, h, fps, codec: F.codec, color }, S) };
}
async function encodeLive(F, { w, h, fps, n, draw, on }) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), st = cv.captureStream(fps), parts = [];
  const rec = new MediaRecorder(st, { mimeType: F.mime, videoBitsPerSecond: videoRate(w, h, fps) }); let err = null; rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; rec.onerror = e => { err = e.error || new Error('MediaRecorder'); };
  const done = new Promise(r => { rec.onstop = r; });
  try {
    let t0 = 0;
    for (let i = 0; i < n; i++) {
      g.drawImage(frame(draw, i), 0, 0, w, h); if (!i) { rec.start(); t0 = performance.now(); }
      if (on(i + 1) === false) return null;
      await wait(Math.max(0, t0 + (i + 1) * 1000 / fps - performance.now())); if (err) throw err;
    }
  } finally { if (rec.state !== 'inactive') rec.stop(); st.getTracks().forEach(t => t.stop()); }
  await done; if (err || !parts.length) throw err || new Error('MediaRecorder');
  return { ext: F.ext, live: true, blob: new Blob(parts, { type: F.mime.split(';')[0] }) };
}
