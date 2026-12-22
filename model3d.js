// Draftline 3D 모델 작업공간: 스케치 프로파일 → 파라메트릭 피처 → 솔리드 바디
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import { makeDrawing, make3MF, drawingViews, chainSegs, DIM_MAX, isoFit, isoZone, fmtDev, tolText, FIT_LETTERS, GDT_SYMS, GDT_MAX, GDT_LETTER, SR_PROCS, SR_PARAMS, WELD_TYPES, WELD_SIDES, SYM_MAX, camPaths, camGcode, camCheck, CAM_DEF, CAM_RAPID, camSim } from './extras3d.js';
import { MeshBVH } from 'three-mesh-bvh';
import { WIRE_COLORS, wireHex, GAUGES, gaugeOf, wireOD, WIRE_DEFAULT, wirePath, PolyCurve, resolveNet, probeModel, GEN_DEFAULT, SCOPE_DEFAULT, createScopeDock, fmtR, fmtT, RHO_CU } from './wires3d.js';
import { MECH, FAT_MAX, fatCurve, fatEval, voxelize, voxelizeMulti, voxelGroups, cellNodes, usedNodes, nodesOnPatch, patchShare, nodeWeight, nodePos, solve, cancelSolve, sampleField, sampleVec, sampleScalar, solverMain, modalMain, buckleMain, thermalMain, topoMain, heat } from './sim3d.js';

const D = window.Draftline;
const KEY = 'draftline.model.v1';
const $ = s => document.querySelector(s);
const V2 = (x, y) => new THREE.Vector2(x, y), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => { const r = Math.round(v * 100) / 100; return String(Object.is(r, -0) ? 0 : r); };

const host = $('#view3d'), panel = $('#panel3d'), tl = $('#timeline');

// ---------------------------------------------------------------- 상태
const NAMES = { extrude: '돌출', revolve: '회전', sweep: '스윕', loft: '로프트', box: '상자', cylinder: '원통', sphere: '구', cone: '원뿔', torus: '토러스', boolean: '결합', move: '이동', pattern: '패턴', mate: '조립 맞춤', mirror: '대칭', scale: '배율', split: '분할', mold: '금형 분리', fillet3d: '모깎기', chamfer3d: '모따기', shell: '쉘', infill: '속 채움', hole: '구멍', boss: '보스·훅', vent: '통풍구', pushpull: '밀기·당기기', taper: '구배', rib: '리브', sheet: '판금', frame: '용접 구조물', pipe: '배관', flange: '판금 플랜지', wrap: '감아 새기기', cthread: '원통 나사산', remove: '지우기', wedge: '쐐기', pyramid: '피라미드', tube: '튜브', hemisphere: '반구', relief: '이미지 입체', bolt: '볼트', nut: '너트', washer: '와셔', gear: '평기어', hgear: '헬리컬 기어', rack: '랙 기어', bevel: '베벨 기어', coil: '스프링', text3d: '3D 문자', mesh: '불러온 메시', place: '배치', copy: '복제', group: '그룹' };
const ICON = { extrude: '⬆', revolve: '↻', sweep: '↝', loft: '▽', box: '▣', cylinder: '◎', sphere: '●', cone: '▲', torus: '◯', boolean: '⊕', move: '✥', pattern: '⁞', mate: '⫤', mirror: '⇋', scale: '⤢', split: '⫽', mold: '◫', fillet3d: '◜', chamfer3d: '◸', shell: '▢', infill: '⌬', hole: '⌾', boss: '⊥', vent: '▤', pushpull: '⇕', taper: '⟋', rib: '◿', sheet: '⌐', frame: '⌗', pipe: '⤳', flange: '⌙', wrap: '⟲', cthread: '≋', remove: '✕', wedge: '◺', pyramid: '△', tube: '⊚', hemisphere: '◓', relief: '▦', bolt: '╤', nut: '⬡', washer: '◍', gear: '⚙', hgear: '⛭', rack: '⑄', bevel: '⛮', coil: '➰', text3d: '𝐓', mesh: '⬢', place: '✥', copy: '⧉', group: '⊞' };
const DEFAULTS = {
  extrude: { profiles: [], plane: 'XY', offset: 0, distance: 20, dir: 'one', op: 'new', target: '' },
  revolve: { profiles: [], plane: 'XY', offset: 0, axis: 'X', angle: 360, op: 'new', target: '' },
  sweep: { profiles: [], path: [], plane: 'XY', offset: 0, p3: '', anchor: 'center', twist: 0, scale: 1, op: 'new', target: '' },
  pipe: { p3: '', d: 10, t: 1, op: 'new', target: '' },
  loft: { profiles: [], plane: 'XY', offset: 0, height: 30, spine: [], guide: [], gflip: false, gaxis: 'xy', op: 'new', target: '' },
  box: { w: 40, d: 30, h: 20, x: 0, y: 0, z: 0, op: 'new', target: '' },
  cylinder: { r: 15, h: 30, x: 0, y: 0, z: 0, op: 'new', target: '' },
  sphere: { r: 20, x: 0, y: 0, z: 20, op: 'new', target: '' },
  cone: { r1: 20, r2: 0, h: 30, x: 0, y: 0, z: 0, op: 'new', target: '' },
  torus: { R: 30, r: 6, x: 0, y: 0, z: 6, op: 'new', target: '' },
  boolean: { target: '', tools: [], op: 'cut', keep: false },
  move: { body: '', dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0 },
  pattern: { body: '', kind: 'rect', nx: 3, dx: 30, ny: 1, dy: 30, nz: 1, dz: 30, n: 6, angle: 360, axis: 'z', cx: 0, cy: 0, cz: 0, ax: 0, ay: 0, az: 1, path: [], plane: 'XY', pd: 0, align: true, skip: '', dsrc: 'axes', e1: null, e2: null, f1: false, f2: false, ae: null, grow: 0, more: [], src: 'body', feats: [] },
  mate: { body: '', ref: '', kind: 'face', fa: null, fb: null, gap: 0, rot: 0, flip: false, joint: 'none', jmin: 0, jmax: 90, jlink: '', jratio: 1, joff: 0 },
  mirror: { body: '', plane: 'YZ', offset: 0, merge: true },
  scale: { body: '', mode: 'uni', s: 2, sx: 1, sy: 1, sz: 1, ref: 'center', px: 0, py: 0, pz: 0, copy: false },
  split: { body: '', plane: 'XY', offset: 10 },
  mold: { body: '', dir: 'z', dx: 0, dy: 0, dz: 1, ref: 'auto', h0: 0, ms: 20, mt: 20, mb: 20, shrink: 0, open: 0, keep: true },
  fillet3d: { body: '', edges: [], r: 3, vr: false, r2: 1, vpts: '', vmode: 'lin', vflip: false },
  chamfer3d: { body: '', edges: [], d: 2 },
  shell: { body: '', t: 2, faces: [], dir: 'in' },
  infill: { body: '', kind: 'honey', cell: 8, wall: 1, skin: 2, dir: 'z', open: 'none' },
  hole: { body: '', pts: [], kind: 'simple', size: 'M6', d: 6.4, depth: 10, thru: false, tip: true, cd: 11, cdepth: 6.4, cang: 90, p: 1, thread: true },
  boss: { body: '', pts: [], kind: 'boss', size: 'M3', d: 7, h: 10, hd: 2.5, hdep: 8, ribs: 4, rt: 1.2, rl: 4, rh: 7, ang: 0, l: 12, t: 2, tt: 1.2, w: 8, hk: 1, la: 30, ra: 90 },
  vent: { body: '', pts: [], kind: 'slot', area: 'rect', aw: 40, ah: 24, ad: 30, m: 2, sw: 2, sl: 0, dir: 'x', hd: 3, stag: true, rib: 1.5, ang: 0, thru: true, depth: 2 },
  pushpull: { body: '', faces: [], dist: 5 },
  taper: { body: '', faces: [], dir: 'z', dx: 0, dy: 0, dz: 1, ang: 3, ref: 'min', h0: 0 },
  rib: { profiles: [], path: [], plane: 'XZ', offset: 0, thick: 3, mode: 'para', side: 'auto', op: 'join', target: '' },
  sheet: { profiles: [], path: [], plane: 'XZ', offset: 0, thick: 2, width: 40, br: 2, kf: 0.44, side: 'pos', dir: 'one', op: 'new', target: '' },
  frame: { profiles: [], path: [], plane: 'XY', offset: 0, sec: 'rect', sw: 40, sh: 40, st: 3, srot: 0, joint: 'miter', op: 'new', target: '' },
  flange: { body: '', edges: [], len: 20, ang: 90, bs: true, br: 2, fside: 'pos', relief: 'rect', rw: 2, rd: 2 },
  cthread: { body: '', at: null, size: 'auto', p: 1, len: 0, off: 0, flip: false, left: false },
  wrap: { body: '', at: null, src: 'text', txt: 'Draftline', ch: 6, font: 'sans', bold: true, profiles: [], h: 1, sink: false, ang: 0, dz: 0 },
  remove: { body: '' },
  wedge: { w: 30, d: 20, h: 20, x: 0, y: 0, z: 0, op: 'new', target: '' },
  pyramid: { w: 30, h: 25, x: 0, y: 0, z: 0, op: 'new', target: '' },
  tube: { r: 15, r2: 10, h: 20, x: 0, y: 0, z: 0, op: 'new', target: '' },
  hemisphere: { r: 15, x: 0, y: 0, z: 0, op: 'new', target: '' },
  relief: { grid: null, width: 60, base: 1, height: 3, invert: true, x: 0, y: 0, z: 0, op: 'new', target: '' },
  bolt: { d: 6, l: 20, s: 10, k: 4, p: 1, socket: false, thread: true, flip: false, x: 0, y: 0, z: 0, op: 'new', target: '' },
  nut: { d: 6, s: 10, h: 5.2, p: 1, thread: true, x: 0, y: 0, z: 0, op: 'new', target: '' },
  washer: { d: 6.4, d2: 12, h: 1.6, x: 0, y: 0, z: 0, op: 'new', target: '' },
  gear: { m: 2, n: 20, h: 8, bore: 6, pa: 20, bl: 0, rz: 0, x: 0, y: 0, z: 0, op: 'new', target: '' },
  hgear: { m: 2, n: 20, h: 12, bore: 6, pa: 20, beta: 20, left: false, dbl: false, bl: 0, rz: 0, x: 0, y: 0, z: 0, op: 'new', target: '' },
  rack: { m: 2, n: 11, h: 8, hb: 5, pa: 20, beta: 0, left: false, bl: 0, x: 0, y: 0, z: 0, op: 'new', target: '' },
  bevel: { m: 2, n: 20, n2: 30, sig: 90, h: 8, hb: 3, bore: 6, pa: 20, bl: 0, pair: false, rz: 0, x: 0, y: 0, z: 0, op: 'new', target: '' },
  coil: { d: 20, wd: 2, p: 5, turns: 6, left: false, sq: false, closed: false, ground: false, x: 0, y: 0, z: 0, op: 'new', target: '' },
  text3d: { txt: 'Draftline', ch: 10, h: 2, font: 'sans', bold: true, align: 'center', side: 'top', sink: false, rz: 0, x: 0, y: 0, z: 0, op: 'new', target: '' },
  mesh: { src: '', fname: '', fext: 'stl', scale: 1, yup: false, fill: false, keep: 100, x: 0, y: 0, z: 0, op: 'new', target: '' },
  place: { moves: {} },
  copy: { body: '', dx: 10, dy: 10, dz: 0 },
  group: { target: '', solids: [], holes: [] },
};
const PROFILED = ['extrude', 'revolve', 'sweep', 'loft', 'rib', 'sheet', 'frame'];
const pathOnly = t => t === 'rib' || t === 'sheet' || t === 'frame'; // 프로파일 없이 스케치 선(경로)만 쓰는 피처   // 스케치 평면을 쓰는 피처 (리브는 프로파일 없이 경로만)
const PRIMS = ['box', 'cylinder', 'sphere', 'cone', 'torus', 'wedge', 'pyramid', 'tube', 'hemisphere', 'relief', 'bolt', 'nut', 'washer', 'gear', 'hgear', 'rack', 'bevel', 'coil', 'text3d', 'mesh'];
const MATERIALS = [['steel', '강철', 7.85], ['al', '알루미늄', 2.70], ['brass', '황동', 8.50], ['copper', '구리', 8.96], ['abs', 'ABS', 1.04], ['pla', 'PLA', 1.24], ['ss', '스테인리스강', 7.93], ['ti', '티타늄', 4.51], ['nylon', '나일론', 1.14], ['petg', 'PETG', 1.27], ['wood', '나무', 0.60], ['glass', '유리', 2.50], ['rubber', '고무', 1.20]];
// 사실적 렌더링용 겉모습 (c 없음 = 바디 색 사용)
const APPEAR = { steel: { c: '#a9b0b7', m: 1, r: 0.34 }, al: { c: '#d3d7db', m: 1, r: 0.42 }, brass: { c: '#c9a24a', m: 1, r: 0.38 }, copper: { c: '#c47a4c', m: 1, r: 0.32 }, abs: { m: 0, r: 0.45 }, pla: { m: 0, r: 0.35 }, wood: { c: '#a8743f', m: 0, r: 0.72 }, glass: { c: '#eef6f8', glass: true }, rubber: { c: '#2b2e31', m: 0, r: 0.9 } };
// 재질 → [키, 이름, 밀도 g/cm³] — 'custom'이면 props.dens (직접 입력)
const DENS_MAX = 50;
const densOk = v => isFinite(+v) && +v > 0 && +v <= DENS_MAX;
function matOfP(p) { p = p || {}; if (p.mat === 'custom') return ['custom', '직접 입력', densOk(p.dens) ? +p.dens : 1]; return MATERIALS.find(m => m[0] === p.mat) || MATERIALS[0]; }
const BODY_COLORS = ['#9aa9b5', '#c9773f', '#5b8fc7', '#6aa36f', '#c8a64a', '#8e6fc1'];

const emptyState = () => ({ features: [], vars: {}, configs: [], wplanes: [], nextWp: 1, paths3: [], nextP3: 1, cfg: '', nextFid: 1, props: {}, wires: [], nextWid: 1, sig: { gens: GEN_DEFAULT(), scope: SCOPE_DEFAULT() } });
let state = emptyState();
let undoS = [], redoS = [];
let bodies = [];             // [{id, name, geom}]
let errors = {};             // fid → 메시지
let beforeIds = {};          // fid → 그 피처 직전의 바디 목록
let patMarks = [];           // 편집 중인 패턴의 복사본 번호 표시 {num, p, off}
let draftTool = null;        // 편집 중인 잘라내기/교차 도구 형상 (미리보기)
let infillDraft = null; // 속 채움 편집 중: 칸 수·부피 (안내 문구용)
let moldDraft = null; // 금형 분리 편집 중: {info, under: 언더컷 면 삼각형, m} — 안내 문구·빨간 표시용
let scaleDraft = null; // 배율 편집 중: {a: 바꾸기 전 크기, b: 바꾼 뒤 크기, k: [x,y,z], p: 기준점} — 안내 문구용
let mateDraft = null, mateMeshes = []; // 맞춤 편집 중: 움직일 바디의 옮기기 전 형상·행렬, 화면 클릭용 메시
let pickGeom = null, pickSegs = [], draftEdges = [], pickLines = null, draftFaces = [], pickMesh = null; // 모깎기·모따기 모서리 고르기
let editing = null;          // {feat, isNew}
let loftPick = 'spine';      // 로프트 편집 중 화면에서 선을 누르면 넣을 곳 (중심선 | 가이드)
let selBody = null, selSet = new Set();
function selectOnly(id) { selBody = id || null; selSet = new Set(id ? [id] : []); }
function toggleSel(id) { if (selSet.has(id)) { selSet.delete(id); if (selBody === id) selBody = [...selSet].pop() || null; } else { selSet.add(id); selBody = id; } }
let regions = [], regionsByKey = new Map(), sketchLinesCache = [];
let view = { display: 'edges', sketch: true, section: false, secAxis: 'z', secPos: 0, snap: 1, explode: 0, exMode: 'radial', exSeq: false, exLines: true, draftDir: 'z', draftAng: 1, thMin: 1, thMax: 5, clGap: 0, clTouch: false, prDir: 'z', prAng: 45, prLayer: 0.2, prGrid: 2, prSup: true, prSlice: 0, prInfill: 20, prSpeed: 50, prMat: 'pla' };
let clash = null;            // 간섭 검사 결과 {pairs:[{a,b,V,geom}], geoms:{id:geom}}
let measure = { on: false, pts: [] };
let dirty = true;
let memo = [];
function hashStr(str) { let h1 = 0x811c9dc5, h2 = 0x1234567; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822507); } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + str.length; }

// ---------------------------------------------------------------- 변수 표 (치수 칸에 이름 붙은 변수·수식)
// state.vars = {이름: 수식 문자열}. 피처의 숫자 칸(DEFAULTS 값이 숫자인 칸)에 숫자가 아닌 글자가 있으면 수식으로 보고 regen 전에 계산
const VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VAR_FUNCS = { sin: a => Math.sin(a * DEG), cos: a => Math.cos(a * DEG), tan: a => Math.tan(a * DEG), asin: a => Math.asin(a) / DEG, acos: a => Math.acos(a) / DEG, atan: a => Math.atan(a) / DEG, atan2: (y, x) => Math.atan2(y, x) / DEG,
  sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, pow: Math.pow, hypot: Math.hypot, exp: Math.exp, ln: Math.log, log10: Math.log10 };
const VAR_CONSTS = { pi: Math.PI, PI: Math.PI, e: Math.E };
const varReserved = n => n in VAR_FUNCS || n in VAR_CONSTS;
// 수식을 토막 → 재귀 하강. get(이름)이 변수 값을 돌려줌(없으면 오류). eval·Function을 쓰지 않음
function evalExpr(src, get) {
  const s = String(src), toks = [], re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(\*\*|[-+*/%^(),]))/y;
  let m, at = 0;
  while (at < s.length) {
    if (/^\s*$/.test(s.slice(at))) break;
    re.lastIndex = at; m = re.exec(s); if (!m) throw new Error(`수식을 읽을 수 없습니다: ${s}`);
    toks.push(m[1] != null ? { n: +m[1] } : m[2] != null ? { id: m[2] } : { op: m[3] === '**' ? '^' : m[3] }); at = re.lastIndex;
  }
  if (!toks.length) throw new Error(`수식을 읽을 수 없습니다: ${s}`);
  let i = 0;
  const bad = () => { throw new Error(`수식을 읽을 수 없습니다: ${s}`); };
  const peek = o => toks[i] && toks[i].op === o;
  const expr = () => { let v = term(); while (peek('+') || peek('-')) { const o = toks[i++].op, w = term(); v = o === '+' ? v + w : v - w; } return v; };
  const term = () => { let v = unary(); while (peek('*') || peek('/') || peek('%')) { const o = toks[i++].op, w = unary(); v = o === '*' ? v * w : o === '/' ? v / w : v % w; } return v; };
  const unary = () => { if (peek('-')) { i++; return -unary(); } if (peek('+')) { i++; return unary(); } return power(); };
  const power = () => { const b = atom(); if (peek('^')) { i++; return Math.pow(b, unary()); } return b; };
  const atom = () => {
    const t = toks[i++]; if (!t) bad();
    if (t.n != null) return t.n;
    if (t.op === '(') { const v = expr(); if (!peek(')')) bad(); i++; return v; }
    if (t.id != null) {
      if (peek('(')) {
        const fn = VAR_FUNCS[t.id]; if (!fn) throw new Error(`없는 함수: ${t.id}`);
        i++; const args = []; if (!peek(')')) { args.push(expr()); while (peek(',')) { i++; args.push(expr()); } }
        if (!peek(')')) bad(); i++; return fn(...args);
      }
      if (t.id in VAR_CONSTS && !(state.vars && t.id in state.vars)) return VAR_CONSTS[t.id];
      return get(t.id);
    }
    bad();
  };
  const v = expr(); if (i < toks.length) bad();
  if (!isFinite(v)) throw new Error(`수식 결과가 숫자가 아닙니다: ${s}`);
  return v;
}
let varCache = { key: null, vals: new Map(), errs: new Map() };
// 변수 값 모두 계산 (순환 참조·없는 이름은 그 변수의 오류로)
function varValues() {
  const vars = state.vars || {}, key = JSON.stringify(vars);
  if (varCache.key === key) return varCache;
  const vals = new Map(), errs = new Map(), stack = [];
  const get = n => {
    if (vals.has(n)) return vals.get(n);
    if (!(n in vars)) throw new Error(`없는 이름: ${n}`);
    if (stack.includes(n)) throw new Error(`순환 참조: ${[...stack.slice(stack.indexOf(n)), n].join(' → ')}`);
    if (errs.has(n)) throw new Error(errs.get(n));
    stack.push(n);
    try { const v = evalExpr(vars[n], get); vals.set(n, v); return v; }
    finally { stack.pop(); }
  };
  for (const n of Object.keys(vars)) { try { get(n); } catch (err) { if (!vals.has(n)) errs.set(n, err.message); stack.length = 0; } }
  varCache = { key, vals, errs }; return varCache;
}
// 수식 하나 계산 (피처 칸·스크립트용). 숫자면 그대로
function exprValue(v) {
  if (typeof v === 'number') return v;
  const s = String(v).trim(); if (s !== '' && isFinite(+s)) return +s;
  const vv = varValues();
  return evalExpr(s, n => { if (vv.vals.has(n)) return vv.vals.get(n); if (vv.errs.has(n)) throw new Error(`변수 ${n}: ${vv.errs.get(n)}`); throw new Error(`없는 이름: ${n}`); });
}
const numOk = v => isFinite(+v) || isExpr(v), numV = v => isExpr(v) ? v.trim() : +v; // 숫자 또는 수식
const isExpr = v => typeof v === 'string' && v.trim() !== '' && v.trim() !== '-' && !isFinite(+v);
function exprKeys(f) { const d = DEFAULTS[f.type] || {}; return Object.keys(f).filter(k => (typeof d[k] === 'number' || k === 'frot') && isExpr(f[k])); }
// 피처의 수식 칸을 계산한 얕은 복사본 (배열은 같은 것 — 면·자리 클릭은 원본을 고침). 오류가 있으면 throw = true일 때만 던짐
function resolveFeat(f, thr) {
  const ks = exprKeys(f), lk = f.type === 'mate' && f.jlink && f.joint && f.joint !== 'none'; if (!ks.length && !lk) return f;
  const out = { ...f };
  for (const k of ks) {
    try { out[k] = exprValue(f[k]); }
    catch (err) { if (thr) { const d = fieldDefs(f).find(x => x.k === k); throw new Error(`${d && d.l ? d.l : k} = ${f[k]} — ${err.message}`); } out[k] = NaN; }
  }
  if (lk) { try { out[jointKey(f)] = jointEff(f); } catch (err) { if (thr) throw err; out[jointKey(f)] = NaN; } } // 연동 관절: 앞 관절 값 × 비율 + 더할 값
  return out;
}
const rv = f => { try { return resolveFeat(f, false); } catch (_) { return f; } };
// 대화상자 아래 안내: 수식 칸의 계산 값과 쓸 수 있는 변수
function varHintText(f) {
  const ks = exprKeys(f), names = Object.keys(state.vars || {}), vv = varValues(), parts = [];
  if (ks.length) parts.push('수식 칸: ' + ks.map(k => { const d = fieldDefs(f).find(x => x.k === k); let v; try { v = fmt(+exprValue(f[k]).toFixed(6)); } catch (_) { v = '?'; } return `${d && d.l ? d.l : k} = ${v}`; }).join(' · '));
  if (names.length) parts.push('변수 목록: ' + names.slice(0, 12).map(n => vv.vals.has(n) ? `${n} = ${fmt(+vv.vals.get(n).toFixed(6))}` : `${n} = ?`).join(', ') + (names.length > 12 ? ' …' : '') + ' — 숫자 칸에 이름이나 수식(예: L*2)을 쓸 수 있습니다');
  return parts.join('\n');
}
function cleanVars(v) {
  const out = {}; if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [n, e] of Object.entries(v).slice(0, 200)) if (VAR_NAME.test(n) && !varReserved(n) && (typeof e === 'string' || typeof e === 'number')) out[n] = String(e).slice(0, 200);
  return out;
}
// 이름 바꾸기: 변수 수식과 피처 칸의 수식에서 그 이름을 모두 바꿈
function renameVar(a, b) {
  const re = new RegExp(`(^|[^A-Za-z0-9_.])${a}(?![A-Za-z0-9_])(?!\\s*\\()`, 'g'), sub = s => s.replace(re, (m0, p) => p + b);
  const nv = {}; for (const [n, e] of Object.entries(state.vars)) nv[n === a ? b : n] = sub(e); state.vars = nv;
  for (const f of state.features) for (const k of exprKeys(f)) f[k] = sub(f[k]);
  for (const c of state.configs || []) { const nc = {}; for (const [n, e] of Object.entries(c.vals)) nc[n === a ? b : n] = sub(e); c.vals = nc; }
  for (const w of state.wplanes || []) { for (const k of ['off', 'ang']) if (isExpr(w[k])) w[k] = sub(w[k]); w.pts = w.pts.map(x => isExpr(x) ? sub(x) : x); }
  for (const w of state.paths3 || []) { if (isExpr(w.br)) w.br = sub(w.br); w.pts = w.pts.map(q => q.map(x => isExpr(x) ? sub(x) : x)); }
  stkRename(sub); // 공차 누적
  if (D.renameVar) D.renameVar(a, b); // 2D 구동 치수의 수식도
}
const varUses = n => { const re = new RegExp(`(^|[^A-Za-z0-9_.])${n}(?![A-Za-z0-9_])(?!\\s*\\()`); return state.features.filter(f => exprKeys(f).some(k => re.test(f[k]))).length; };
let varMsg = '';
function varsHTML() {
  const vars = state.vars || {}, names = Object.keys(vars), vv = varValues();
  let h = `<section><h2>변수 표</h2>`;
  if (!names.length) h += `<p class="hint">치수 칸에 숫자 대신 변수 이름이나 수식(예: L*2)을 쓸 수 있습니다. 변수를 추가해 보세요.</p>`;
  else {
    h += `<div class="vars">`;
    names.forEach((n, i) => {
      const err = vv.errs.get(n), u = varUses(n), u2 = D.varUses ? D.varUses(n) : 0;
      h += `<input data-vn="${i}" value="${esc(n)}" aria-label="변수 이름" autocomplete="off" spellcheck="false"><input data-ve="${i}" value="${esc(vars[n])}" aria-label="수식" autocomplete="off" spellcheck="false"><button class="btn" data-vdel="${i}" aria-label="변수 지우기" title="변수 지우기">✕</button>`;
      h += `<span class="vres${err ? ' err' : ''}">${err ? esc(err) : `= ${fmt(+vv.vals.get(n).toFixed(6))}`}${u ? ` · 피처 ${u}개에서 씀` : ''}${u2 ? ` · 스케치 치수 ${u2}개에서 씀` : ''}</span>`;
    });
    h += `</div>`;
  }
  if (varMsg) h += `<p class="hint" style="color:var(--danger,#d0453a)">${esc(varMsg)}</p>`;
  h += `<div class="row" style="margin-top:8px"><button class="btn" id="varAdd">변수 추가</button></div>
    <p class="hint" style="margin-top:6px">쓸 수 있는 것: + − * / ^ ( ) · sin cos tan(°) sqrt abs min max round · pi — 이름은 영문자로 시작</p></section>`;
  return h;
}
function varNewName() { const vars = state.vars || {}; for (const n of ['L', 'W', 'H', 'T', 'D', 'R']) if (!(n in vars)) return n; let i = 1; while (('v' + i) in vars) i++; return 'v' + i; }
function varEdit(t) {
  state.vars ||= {}; const names = Object.keys(state.vars); varMsg = '';
  if (t.dataset.vn != null) {
    const a = names[+t.dataset.vn], b = t.value.trim(); if (a == null || a === b) { renderPanel(); return; }
    if (!VAR_NAME.test(b)) varMsg = '변수 이름은 영문자로 시작하고 영문자·숫자·_만 쓸 수 있습니다';
    else if (varReserved(b)) varMsg = '함수·상수 이름(sin, pi 등)은 변수 이름으로 쓸 수 없습니다';
    else if (b in state.vars) varMsg = '같은 이름의 변수가 이미 있습니다';
    if (varMsg) { renderPanel(); return; }
    checkpoint(); renameVar(a, b);
  } else if (t.dataset.ve != null) {
    const n = names[+t.dataset.ve], e = t.value.trim(); if (n == null || state.vars[n] === e) return;
    if (e === '') { varMsg = '수식이 비어 있습니다'; renderPanel(); return; }
    checkpoint(); state.vars[n] = e;
  } else return;
  persist(); regen(); renderPanel();
}

// ---------------------------------------------------------------- 설계 표 (변수 값 묶음 = 구성)
// state.configs = [{name, vals:{변수 이름: 수식}}], state.cfg = 지금 적용한 구성 이름('' = 없음). 구성에 없는 변수는 지금 값 그대로
const CFG_MAX = 50;
function cleanConfigs(v) {
  const out = [], seen = new Set(); if (!Array.isArray(v)) return out;
  for (const c of v.slice(0, CFG_MAX)) {
    if (!c || typeof c !== 'object') continue;
    const name = String(c.name ?? '').trim().slice(0, 40); if (!name || seen.has(name)) continue; seen.add(name);
    out.push({ name, vals: cleanVars(c.vals) });
  }
  return out;
}
const cfgOf = n => (state.configs || []).find(c => c.name === n);
const cfgVars = c => { const v = state.vars || {}, out = { ...v }; for (const [n, e] of Object.entries(c.vals)) if (n in v) out[n] = e; return out; };
function withVars(vars, fn) { const keep = state.vars; state.vars = vars; try { return fn(); } finally { state.vars = keep; } }
const cfgValues = c => withVars(cfgVars(c), () => varValues());
// 지금 변수 값이 그 구성과 같은가 (구성에 없는 변수는 따지지 않음)
const cfgSame = c => { const v = state.vars || {}; return Object.entries(c.vals).every(([n, e]) => !(n in v) || String(v[n]) === String(e)); };
function cfgNewName() { const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; for (const a of L) if (!cfgOf(a)) return a; let i = 2; for (;;) { for (const a of L) if (!cfgOf(a + i)) return a + i; i++; } }
function applyConfig(c) { state.vars ||= {}; for (const [n, e] of Object.entries(c.vals)) if (n in state.vars) state.vars[n] = e; state.cfg = c.name; }
function delVar(n) { delete state.vars[n]; for (const c of state.configs || []) delete c.vals[n]; }
// 구성별 부피·크기: 구성마다 변수를 바꿔 모델을 다시 계산한 뒤 화면 상태를 그대로 되돌림
let cfgStat = { key: null, rows: new Map(), ms: 0 }, cfgMsg = '';
const cfgKey = () => hashStr(JSON.stringify(D.getEnts()) + '|' + JSON.stringify(state.features) + '|' + JSON.stringify(state.vars) + '|' + JSON.stringify(state.configs) + '|' + JSON.stringify([state.wplanes || [], state.paths3 || []]) + '|' + JSON.stringify(Object.entries(state.props).map(([k, v]) => [k, !!(v && v.hole)])));
function modelSummary() {
  let V = 0, n = 0; const bb = new THREE.Box3();
  for (const b of bodies) { if (state.props[b.id] && state.props[b.id].hole) continue; const mp = massProps(b.geom); V += Math.abs(mp.V); bb.union(mp.bb); n++; }
  return { V, n, size: n ? bb.getSize(V3()).toArray() : [0, 0, 0], err: Object.keys(errors).length };
}
function configStats() {
  if (editing) return '피처 편집 중에는 계산할 수 없습니다';
  if (!(state.configs || []).length) return '구성이 없습니다';
  const save = { regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo }, lf = new Map(liveFace), ho = new Map(holderOf);
  const t0 = performance.now(), rows = new Map();
  try {
    for (const c of state.configs) { memo = save.memo; withVars(cfgVars(c), () => { buildModel(); rows.set(c.name, modelSummary()); }); }
  } finally {
    ({ regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo } = save);
    liveFace.clear(); lf.forEach((v, k) => liveFace.set(k, v)); holderOf.clear(); ho.forEach((v, k) => holderOf.set(k, v));
  }
  cfgStat = { key: cfgKey(), rows, ms: performance.now() - t0 }; return '';
}
function configsHTML() {
  const names = Object.keys(state.vars || {}), cs = state.configs || [];
  if (!names.length && !cs.length) return '';
  if (state.cfg && !cfgOf(state.cfg)) state.cfg = '';
  let h = `<section><h2>설계 표</h2>`;
  if (!cs.length) h += `<p class="hint">지금 변수 값을 구성으로 저장해 두고 골라서 모델을 바꿀 수 있습니다 (예: 작은 것·큰 것).</p>`;
  else {
    const fresh = cfgStat.key === cfgKey();
    h += `<div class="cfgwrap"><table class="cfgt"><thead><tr><th></th><th>구성</th>${names.map(n => `<th translate="no">${esc(n)}</th>`).join('')}<th></th></tr></thead><tbody>`;
    cs.forEach((c, i) => {
      const on = state.cfg === c.name, vv = cfgValues(c);
      h += `<tr${on ? ' class="on"' : ''}><td><button class="btn${on ? ' primary' : ''}" data-cuse="${i}" aria-pressed="${on}" title="이 구성 적용" aria-label="이 구성 적용">${on ? '●' : '○'}</button></td><td><input data-cname="${i}" value="${esc(c.name)}" aria-label="구성 이름" autocomplete="off" spellcheck="false"></td>`;
      for (const n of names) {
        const has = n in c.vals, err = vv.errs.get(n), val = vv.vals.get(n);
        h += `<td><input data-cv="${i}" data-cvn="${esc(n)}"${err ? ' class="err"' : ''} value="${has ? esc(c.vals[n]) : ''}" placeholder="${esc(String(state.vars[n]))}" title="${err ? esc(err) : val != null ? '= ' + fmt(+val.toFixed(6)) : ''}" aria-label="${esc(n)}" autocomplete="off" spellcheck="false"></td>`;
      }
      h += `<td><button class="btn" data-cfdel="${i}" aria-label="구성 지우기" title="구성 지우기">✕</button></td></tr>`;
    });
    h += `</tbody></table></div>`;
    if (fresh) h += `<ul class="cfgres">` + cs.map(c => { const st = cfgStat.rows.get(c.name); return st ? `<li${state.cfg === c.name ? ' class="on"' : ''}><b translate="no">${esc(c.name)}</b> <span>부피 ${fmt(+st.V.toFixed(2))} mm³ · 크기 ${st.size.map(v => fmt(+v.toFixed(2))).join(' × ')} mm</span>${st.err ? ` <span class="err">오류 난 피처 ${st.err}개</span>` : ''}</li>` : ''; }).join('') + `</ul>`;
    h += `<p class="hint" style="margin-top:4px">빈 칸 = 지금 변수 값 그대로 · 칸에 수식도 됩니다 · ○를 누르면 그 구성으로 모델이 바뀝니다</p>`;
    const cur = cfgOf(state.cfg);
    if (cur && !cfgSame(cur)) h += `<p class="hint" style="color:var(--c1)">적용한 구성 <b translate="no">${esc(cur.name)}</b> — 변수 값이 바뀌었습니다 <button class="btn" id="cfgSave">구성에 저장</button></p>`;
    h += `<p class="hint">${fresh ? `구성 ${cs.length}개 계산 · ${Math.round(cfgStat.ms)} ms` : '부피·크기는 [구성별 부피 계산]을 누르면 채워집니다'}</p>`;
  }
  if (cfgMsg) h += `<p class="hint" style="color:var(--danger,#d0453a)">${esc(cfgMsg)}</p>`;
  h += `<div class="row" style="margin-top:8px"><button class="btn" id="cfgAdd" ${names.length ? '' : 'disabled'}>지금 값으로 구성 추가</button>${cs.length ? '<button class="btn" id="cfgCalc">구성별 부피 계산</button>' : ''}</div></section>`;
  return h;
}
function cfgEdit(t) {
  const cs = state.configs || []; cfgMsg = '';
  if (t.dataset.cname != null) {
    const c = cs[+t.dataset.cname], b = t.value.trim().slice(0, 40); if (!c || c.name === b) { renderPanel(); return; }
    if (!b) cfgMsg = '구성 이름이 비어 있습니다'; else if (cfgOf(b)) cfgMsg = '같은 이름의 구성이 이미 있습니다';
    if (cfgMsg) { renderPanel(); return; }
    checkpoint(); if (state.cfg === c.name) state.cfg = b; c.name = b; persist(); renderPanel(); return;
  }
  const c = cs[+t.dataset.cv], n = t.dataset.cvn, e = t.value.trim(); if (!c || !(n in (state.vars || {}))) return;
  if ((c.vals[n] ?? '') === e) return;
  checkpoint(); if (e === '') delete c.vals[n]; else c.vals[n] = e;
  if (state.cfg === c.name && e !== '') { state.vars[n] = e; persist(); regen(); renderPanel(); return; }
  persist(); renderPanel();
}

// ---------------------------------------------------------------- 작업 평면 패널
let wpMsg = '', wpPick = null; // wpPick = {id, pts:[V3…]} 화면에서 세 점 고르는 중
function wpInfo(w) {
  try {
    const M = wpMatrix(w), o = V3().setFromMatrixPosition(M), n = V3(0, 0, 1).transformDirection(M), u = wpUses(w), r = v => fmt(+v.toFixed(3));
    return { ok: true, t: `원점 (${r(o.x)}, ${r(o.y)}, ${r(o.z)}) · 법선 (${r(n.x)}, ${r(n.y)}, ${r(n.z)})${u ? ` · 피처 ${u}개에서 씀` : ''}` };
  } catch (err) { return { ok: false, t: err.message }; }
}
function wpHTML() {
  const ws = state.wplanes || [], ex = Object.keys(state.vars || {}).length ? ' autocomplete="off" spellcheck="false"' : ' inputmode="decimal"';
  let h = `<section><h2>작업 평면</h2>`;
  if (!ws.length) h += `<p class="hint">기준 평면(XY·XZ·YZ)에서 띄우거나, 축 둘레로 기울이거나, 세 점으로 평면을 만들어 돌출·회전·스윕·로프트·리브·판금의 스케치 평면으로 고를 수 있습니다.</p>`;
  ws.forEach((w, i) => {
    const inf = wpInfo(w), num = (f, l, j) => `<label>${l}</label><input data-wp="${i}" data-wpf="${f}"${j != null ? ` data-wpi="${j}"` : ''} value="${esc(j != null ? w.pts[j] : w[f])}"${ex}>`;
    h += `<div class="wpbox"><div class="wphead"><input data-wp="${i}" data-wpf="name" value="${esc(w.name)}" aria-label="작업 평면 이름" autocomplete="off" spellcheck="false"><label class="chk"><input type="checkbox" data-wp="${i}" data-wpf="show" ${w.show ? 'checked' : ''}> 화면에 표시</label><button class="btn" data-wpdel="${i}" aria-label="작업 평면 지우기" title="작업 평면 지우기">✕</button></div>`;
    h += `<div class="fields"><label>종류</label><select data-wp="${i}" data-wpf="kind">${opts(WP_KINDS, w.kind)}</select>`;
    if (w.kind !== '3pt') h += `<label>기준 평면</label><select data-wp="${i}" data-wpf="base">${opts(Object.entries(PLANE_LABEL), w.base)}</select>`;
    if (w.kind === 'angle') h += `<label>기울일 축</label><select data-wp="${i}" data-wpf="axis">${opts(WP_AXES, w.axis)}</select>` + num('ang', '각도°');
    if (w.kind === '3pt') for (let k = 0; k < 3; k++) h += `<label>점 ${k + 1}</label><span class="wp3">${[0, 1, 2].map(c => `<input data-wp="${i}" data-wpf="pts" data-wpi="${k * 3 + c}" value="${esc(w.pts[k * 3 + c])}" aria-label="점 ${k + 1} ${'XYZ'[c]}"${ex}>`).join('')}</span>`;
    h += num('off', '띄우기 (mm)') + `</div>`;
    if (w.kind === '3pt') h += `<div class="row" style="margin-top:4px"><button class="btn${wpPick && wpPick.id === w.id ? ' primary' : ''}" data-wppick="${i}">${wpPick && wpPick.id === w.id ? `점 ${wpPick.pts.length + 1} 클릭 중… (Esc 취소)` : '화면에서 세 점 클릭'}</button></div>`;
    h += `<p class="hint wpres${inf.ok ? '' : ' err'}">${esc(inf.t)}</p></div>`;
  });
  if (wpMsg) h += `<p class="hint" style="color:var(--danger,#d0453a)">${esc(wpMsg)}</p>`;
  h += `<div class="row" style="margin-top:8px"><button class="btn" id="wpAdd">작업 평면 추가</button></div>`;
  if (ws.length) h += `<p class="hint" style="margin-top:6px">돌출 등의 대화상자에서 스케치 평면을 "작업 평면: 이름"으로 고르면 스케치가 그 평면 위에 놓입니다 (점 1이 원점, 점 1 → 점 2가 스케치 X). 칸에 변수 수식도 됩니다.</p>`;
  return h + `</section>`;
}
function wpAdd() {
  if ((state.wplanes || []).length >= WP_MAX) { wpMsg = `작업 평면은 ${WP_MAX}개까지입니다`; renderPanel(); return; }
  checkpoint(); state.wplanes ||= [];
  const n = state.nextWp = Math.max(state.nextWp | 0, ...state.wplanes.map(w => +w.id.slice(1) + 1), 1);
  let name = 'WP' + n, k = n; while (state.wplanes.some(w => w.name === name)) name = 'WP' + (++k);
  state.wplanes.push(cleanWPlanes([{ id: 'w' + n, name, kind: 'offset', base: 'XY', off: 10 }])[0]); state.nextWp = n + 1;
  wpMsg = ''; persist(); rebuildScene(); renderPanel();
}
function wpEdit(t) {
  const w = (state.wplanes || [])[+t.dataset.wp], f = t.dataset.wpf; if (!w || !f) return; wpMsg = '';
  let v;
  if (f === 'show') v = t.checked;
  else if (f === 'name') { v = t.value.trim().slice(0, 40); if (!v) { wpMsg = '작업 평면 이름이 비어 있습니다'; renderPanel(); return; } if (state.wplanes.some(x => x !== w && x.name === v)) { wpMsg = '같은 이름의 작업 평면이 이미 있습니다'; renderPanel(); return; } }
  else if (['kind', 'base', 'axis'].includes(f)) v = t.value;
  else { const s = t.value.trim(); if (s === '' || (!isFinite(+s) && !isExpr(s))) { wpMsg = '숫자나 수식을 넣으세요'; renderPanel(); return; } v = isFinite(+s) ? +s : s; }
  const cur = f === 'pts' ? w.pts[+t.dataset.wpi] : w[f]; if (cur === v) return;
  checkpoint();
  if (f === 'pts') w.pts[+t.dataset.wpi] = v; else w[f] = v;
  if (f === 'kind' && v === '3pt' && w.pts.every((x, i) => x === WP_PTS0[i])) { const M = (() => { try { return wpMatrix({ ...w, kind: 'offset' }); } catch (_) { return null; } })(); if (M) w.pts = [V3(0, 0, 0), V3(10, 0, 0), V3(0, 10, 0)].flatMap(q => q.applyMatrix4(M).toArray().map(x => +x.toFixed(6))); } // 지금 평면 위 세 점으로 시작
  persist(); if (f === 'show') { rebuildScene(); renderPanel(); } else regen();
}
// 화면에서 세 점: 바디 표면 클릭 (꼭짓점 가까이면 꼭짓점에 붙음)
function wpPickPoint(hit) {
  let P = hit.point.clone();
  const g = hit.object.geometry, fi = hit.faceIndex;
  if (g && fi != null && g.attributes.position) {
    const a = g.attributes.position, ex = hit.object.userData.ex || V3(), tol = camera.position.distanceTo(P) * 0.02; let best = null;
    for (let k = 0; k < 3; k++) { const q = V3().fromBufferAttribute(a, (g.index ? g.index.getX(fi * 3 + k) : fi * 3 + k)).add(ex), d = q.distanceTo(P); if (d < tol && (!best || d < best.d)) best = { d, q }; }
    if (best) P = best.q;
  }
  return P;
}
function wpPickClick(hit) {
  const w = wpById(wpPick.id); if (!w) { wpPick = null; renderPanel(); return; }
  if (!hit) { flash('바디 위의 점을 클릭하세요'); return; }
  const P = wpPickPoint(hit); wpPick.pts.push(P);
  if (wpPick.pts.length < 3) { rebuildScene(); renderPanel(); flash(`점 ${wpPick.pts.length}: (${fmt(P.x)}, ${fmt(P.y)}, ${fmt(P.z)}) — 다음 점을 클릭하세요`); return; }
  const old = w.pts.slice(), oldK = w.kind; w.kind = '3pt'; w.pts = wpPick.pts.flatMap(q => q.toArray().map(x => +x.toFixed(4))); wpPick = null;
  try { wpMatrix(w); } catch (err) { w.pts = old; w.kind = oldK; flash(err.message); rebuildScene(); renderPanel(); return; }
  const np = w.pts; w.pts = old; w.kind = oldK; checkpoint(); w.kind = '3pt'; w.pts = np;
  persist(); regen(); flash('세 점을 지나는 작업 평면을 만들었습니다');
}
function wpPickStop() { if (wpPick) { wpPick = null; rebuildScene(); renderPanel(); } }
// 3D 화면: 보이는 작업 평면을 반투명 사각형 + 테두리 + 이름표로 (바디들을 덮는 크기, 바디 가운데를 평면에 내린 자리)
const gWP = new THREE.Group();
function rebuildWP() {
  disposeGroup(gWP);
  const ws = (state.wplanes || []).filter(w => w.show || (editing && editing.feat.plane === 'W:' + w.id) || (wpPick && wpPick.id === w.id));
  if (wpPick) for (const P of wpPick.pts) { const s = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.6, camera.position.distanceTo(P) * 0.006), 12, 8), new THREE.MeshBasicMaterial({ color: '#3d72c8', depthTest: false })); s.position.copy(P); s.renderOrder = 12; gWP.add(s); }
  if (!ws.length) return;
  const box = new THREE.Box3(); bodies.forEach(b => { if (!(state.props[b.id] && state.props[b.id].hidden)) { b.geom.computeBoundingBox(); box.union(b.geom.boundingBox); } });
  const c = box.isEmpty() ? V3() : box.getCenter(V3()), half = Math.max(20, box.isEmpty() ? 30 : box.getSize(V3()).length() * 0.6);
  for (const w of ws) {
    let M; try { M = wpMatrix(w); } catch (_) { continue; }
    const on = editing && editing.feat.plane === 'W:' + w.id, lc = c.clone().applyMatrix4(M.clone().invert()), col = on ? T.accent : '#3d72c8';
    const T0 = new THREE.Matrix4().multiplyMatrices(M, new THREE.Matrix4().makeTranslation(lc.x, lc.y, 0));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on ? 0.16 : 0.09, side: THREE.DoubleSide, depthWrite: false }));
    m.applyMatrix4(T0); m.renderOrder = 8; m.userData.wp = w.id; gWP.add(m);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => V3(x * half, y * half, 0).applyMatrix4(T0));
    gWP.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(q), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.7 })));
    const o = V3().setFromMatrixPosition(M), ax = V3(half * 0.25, 0, 0).applyMatrix4(M), ay = V3(0, half * 0.25, 0).applyMatrix4(M);
    const al = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([o, ax, o, ay]), new THREE.LineBasicMaterial({ color: col })); gWP.add(al); // 스케치 X·Y 방향
    const sp = labelSprite(w.name, col, Math.max(3, half * 0.08)); sp.position.copy(q[2]); gWP.add(sp);
  }
}

function load() {
  loadMeshes();
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.meshes) { ingestMeshes(d.meshes); delete d.meshes; } if (d && Array.isArray(d.features)) state = sanitizeState(d); else seed(); } catch (_) { seed(); }
  try { const v = JSON.parse(localStorage.getItem(KEY + '.view') || 'null'); if (v) view = Object.assign(view, v); } catch (_) {}
  if (!(+view.thMin >= 0 && +view.thMin < 1e4)) view.thMin = 1; if (!(+view.thMax > +view.thMin && +view.thMax <= 1e4)) view.thMax = Math.max(5, +view.thMin * 2 || 5);
  if (typeof prOpts(view) === 'string') Object.assign(view, PR_DEF); view.prSlice = 0;
}
function seed() {
  state = emptyState();
  const e1 = D.getEnts().find(e => e.id === 1 && e.type === 'rect');
  if (e1) state.features.push({ id: state.nextFid++, type: 'extrude', ...clone(DEFAULTS.extrude), profiles: ['1'], distance: 10 });
}
// 도면 위에 사용자가 더한 치수 [{view, a:[x,y], b:[x,y], at:[x,y], kind}] (투상도 모델 좌표)
const DW_DIM_KINDS = [['auto', '자동 (수평·수직)'], ['h', '수평'], ['v', '수직'], ['a', '정렬 (기울어짐)']];
function cleanDwDims(v) {
  const pt = a => Array.isArray(a) && a.length === 2 && a.every(x => x !== null && x !== '' && isFinite(+x)) ? a.map(x => +(+x).toFixed(6)) : null;
  return (Array.isArray(v) ? v : []).map(q => q && typeof q === 'object' && ['front', 'top', 'right', 'section'].includes(q.view) && DW_DIM_KINDS.some(k => k[0] === (q.kind ?? 'auto')) ? Object.assign({ view: q.view, a: pt(q.a), b: pt(q.b), at: pt(q.at), kind: q.kind ?? 'auto' }, cleanTol(q.tol) ? { tol: cleanTol(q.tol) } : {}, q.dia ? { dia: true } : {}) : null).filter(q => q && q.a && q.b && q.at).slice(0, DIM_MAX);
}
// 도면 기하 공차 [{k:'fcf', view, p, at, sym, tol, dia, mc, d:[…]} | {k:'dat', view, p, at, L}] (투상도 모델 좌표) — 값 검사는 도면을 그릴 때
function cleanDwGdt(v) {
  const pt = a => Array.isArray(a) && a.length === 2 && a.every(x => x !== null && x !== '' && isFinite(+x)) ? a.map(x => +(+x).toFixed(6)) : null;
  return (Array.isArray(v) ? v : []).map(q => {
    if (!q || typeof q !== 'object' || !['front', 'top', 'right', 'section'].includes(q.view) || !pt(q.p) || !pt(q.at)) return null;
    const b = { k: q.k, view: q.view, p: pt(q.p), at: pt(q.at) };
    if (q.k === 'dat') return typeof q.L === 'string' && q.L.length === 1 ? Object.assign(b, { L: q.L.toUpperCase() }) : null;
    if (q.k !== 'fcf' || !GDT_SYMS.some(x => x[0] === q.sym) || q.tol === '' || q.tol == null || !isFinite(+q.tol)) return null;
    Object.assign(b, { sym: q.sym, tol: +q.tol });
    if (q.dia) b.dia = true; if (q.mc === 'M' || q.mc === 'L') b.mc = q.mc;
    const d = [].concat(q.d || []).filter(x => typeof x === 'string' && x.length === 1).map(x => x.toUpperCase()).slice(0, 3); if (d.length) b.d = d;
    return b;
  }).filter(Boolean).slice(0, GDT_MAX);
}
// 도면 표면 거칠기·용접 기호 [{k:'sr', view, p, at, ra, par, proc} | {k:'weld', view, p, at, type, side, size, len, around, field}] — 값 검사는 도면을 그릴 때
function cleanDwSym(v) {
  const pt = a => Array.isArray(a) && a.length === 2 && a.every(x => x !== null && x !== '' && isFinite(+x)) ? a.map(x => +(+x).toFixed(6)) : null;
  const num = x => x !== '' && x != null && isFinite(+x);
  return (Array.isArray(v) ? v : []).map(q => {
    if (!q || typeof q !== 'object' || !['front', 'top', 'right', 'section'].includes(q.view) || !pt(q.p) || !pt(q.at)) return null;
    const b = { k: q.k, view: q.view, p: pt(q.p), at: pt(q.at) };
    if (q.k === 'sr') { if (!num(q.ra)) return null; return Object.assign(b, { ra: +q.ra, par: SR_PARAMS.includes(q.par) ? q.par : 'Ra', proc: SR_PROCS.some(x => x[0] === q.proc) ? q.proc : 'any' }); }
    if (q.k !== 'weld' || !WELD_TYPES.some(x => x[0] === q.type)) return null;
    Object.assign(b, { type: q.type, side: WELD_SIDES.some(x => x[0] === q.side) ? q.side : 'arrow' });
    if (num(q.size) && +q.size) b.size = +q.size; if (num(q.len) && +q.len) b.len = +q.len;
    if (q.around) b.around = true; if (q.field) b.field = true;
    return b;
  }).filter(Boolean).slice(0, SYM_MAX);
}
// 치수 공차 {t:'pm', v} | {t:'dev', up, lo} | {t:'fit', fit:'H7'|'H7/g6'} (+ show 'dev'|'lim'|'code') — 값 검사는 도면을 그릴 때(오류 문구)
const DW_TOL_KINDS = [['none', '없음'], ['pm', '± 대칭'], ['dev', '위·아래 따로'], ['fit', '끼워맞춤 (ISO 286)']];
const DW_TOL_SHOW = [['dev', '치수 허용차'], ['lim', '한계 치수'], ['code', '기호만']];
function cleanTol(t) {
  if (!t || typeof t !== 'object' || !['pm', 'dev', 'fit'].includes(t.t)) return null;
  const n = x => x !== null && x !== '' && isFinite(+x) ? +(+x).toFixed(6) : null, o = { t: t.t };
  if (t.t === 'pm') { o.v = n(t.v); if (o.v === null) return null; }
  else if (t.t === 'dev') { o.up = n(t.up); o.lo = n(t.lo); if (o.up === null || o.lo === null) return null; }
  else { o.fit = String(t.fit ?? '').replace(/\s+/g, '').slice(0, 12); if (!o.fit) return null; }
  if (DW_TOL_SHOW.some(k => k[0] === t.show) && !(t.show === 'code' && t.t !== 'fit')) o.show = t.show;
  return o;
}
function sanitizeState(d) {
  const feats = d.features.filter(f => f && NAMES[f.type]).map(f => ({ ...clone(DEFAULTS[f.type]), ...f }));
  for (const f of feats) if (f.type === 'hole') { f.pts = holePts(f).map(q => q.map(Number)); if (!HOLE_KINDS.some(k => k[0] === f.kind)) f.kind = 'simple'; }
  for (const f of feats) if (f.type === 'infill') { if (!INFILL_KINDS.some(k => k[0] === f.kind)) f.kind = 'honey'; if (!INFILL_AX[f.dir]) f.dir = 'z'; if (!INFILL_OPENS.some(k => k[0] === f.open)) f.open = 'none'; }
  for (const f of feats) if (f.type === 'vent') { f.pts = holePts(f).map(q => q.map(Number)); if (!VENT_KINDS.some(k => k[0] === f.kind)) f.kind = 'slot'; if (!VENT_AREAS.some(k => k[0] === f.area)) f.area = 'rect'; if (f.dir !== 'y') f.dir = 'x'; f.stag = !!f.stag; f.thru = !!f.thru; }
  for (const f of feats) if (f.type === 'boss') { f.pts = holePts(f).map(q => q.map(Number)); if (!BOSS_KINDS.some(k => k[0] === f.kind)) f.kind = 'boss'; if (f.size && !BOSS_SIZES[f.size]) f.size = ''; }
  for (const f of feats) if (PROFILED.includes(f.type) || (f.type === 'pattern' && f.kind === 'path' && f.plane === 'FACE')) {
    if (f.plane === 'FACE') { const a = Array.isArray(f.face) ? f.face.map(Number) : null; f.face = a && a.length === 6 && a.every(isFinite) && Math.hypot(a[3], a[4], a[5]) > 1e-9 ? a : null; if (f.forg !== 'pick') f.forg = 'proj'; f.ffollow = f.ffollow !== false; f.frot = numOk(f.frot) ? numV(f.frot) : 0; if (typeof f.fbody !== 'string') delete f.fbody; }
    else { if (!PLANES[f.plane] && !isWP(f.plane)) f.plane = 'XY'; delete f.face; delete f.forg; delete f.ffollow; delete f.frot; delete f.fbody; }
  }
  for (const f of feats) if (f.type === 'taper') { f.faces = (Array.isArray(f.faces) ? f.faces : []).filter(q => Array.isArray(q) && q.length === 6 && q.every(v => isFinite(+v))).map(q => q.map(Number)); if (!TAPER_DIRS[f.dir] && f.dir !== 'custom') f.dir = 'z'; for (const k of ['dx', 'dy']) if (!numOk(f[k])) f[k] = 0; if (!numOk(f.dz)) f.dz = 1; if (!numOk(f.ang)) f.ang = 3; if (!['min', 'max', 'abs', 'fmin', 'fmax'].includes(f.ref)) f.ref = 'min'; if (!numOk(f.h0)) f.h0 = 0; }
  for (const f of feats) if (f.type === 'flange') { f.body = String(f.body || ''); f.edges = (Array.isArray(f.edges) ? f.edges : []).filter(q => Array.isArray(q) && Math.round(+q[0]) >= 1).map(q => [Math.round(+q[0]), q[1] === 'bot' ? 'bot' : 'top']).slice(0, 400); for (const [k, v] of [['len', 20], ['ang', 90], ['br', 2], ['rw', 2], ['rd', 2]]) if (!numOk(f[k])) f[k] = v; f.bs = f.bs !== false; if (f.fside !== 'neg') f.fside = 'pos'; if (!FLANGE_RELIEFS.some(x => x[0] === f.relief)) f.relief = 'rect'; }
  for (const f of feats) if (f.type === 'sheet') { f.path = (Array.isArray(f.path) ? f.path : []).map(String); f.profiles = []; for (const [k, v] of [['thick', 2], ['width', 40], ['br', 2], ['kf', 0.44]]) if (!numOk(f[k])) f[k] = v; if (!SHEET_SIDES.includes(f.side)) f.side = 'pos'; if (f.dir !== 'sym') f.dir = 'one'; }
  for (const f of feats) if (f.type === 'frame') { f.path = (Array.isArray(f.path) ? f.path : []).map(String); f.profiles = []; for (const [k, v] of [['sw', 40], ['sh', 40], ['st', 3], ['srot', 0]]) if (!numOk(f[k])) f[k] = v; if (!FRAME_SECS.some(x => x[0] === f.sec)) f.sec = 'rect'; if (f.joint !== 'butt') f.joint = 'miter'; }
  for (const f of feats) if (f.type === 'loft') { for (const k of ['spine', 'guide']) f[k] = (Array.isArray(f[k]) ? f[k] : []).map(String); f.gflip = !!f.gflip; if (!['xy', 'x', 'y'].includes(f.gaxis)) f.gaxis = 'xy'; }
  for (const f of feats) if (f.type === 'rib') { f.path = (Array.isArray(f.path) ? f.path : []).map(String); f.profiles = []; f.op = 'join'; if (!numOk(f.thick)) f.thick = 3; if (f.mode !== 'norm') f.mode = 'para'; if (!['auto', 'pos', 'neg'].includes(f.side)) f.side = 'auto'; }
  for (const f of feats) if (f.type === 'pattern') { if (!['rect', 'circ', 'path'].includes(f.kind)) f.kind = 'rect'; if (!PAT_AXES.includes(f.axis)) f.axis = 'z'; if (!PLANES[f.plane] && !((f.plane === 'FACE' || isWP(f.plane)) && f.kind === 'path')) f.plane = 'XY'; f.path = (Array.isArray(f.path) ? f.path : []).map(String); f.skip = Array.isArray(f.skip) ? f.skip.join(', ') : String(f.skip ?? ''); f.align = f.align !== false; if (f.dsrc !== 'edge') f.dsrc = 'axes'; for (const k of ['e1', 'e2', 'ae']) f[k] = patLine(f[k]); f.f1 = !!f.f1; f.f2 = !!f.f2; f.grow = numOk(f.grow) ? numV(f.grow) : 0; f.more = (Array.isArray(f.more) ? f.more : []).map(String).filter(x => x !== f.body); if (f.src !== 'feat') f.src = 'body'; f.feats = (Array.isArray(f.feats) ? f.feats : []).map(String); }
  for (const f of feats) if (f.type === 'mesh') { f.src = String(f.src || ''); f.fname = String(f.fname || '').slice(0, 60); if (!(+f.scale > 0)) f.scale = 1; f.yup = !!f.yup; f.fill = !!f.fill; f.keep = isExpr(f.keep) ? f.keep : isFinite(+f.keep) ? Math.min(100, Math.max(1, +f.keep)) : 100; if (!['stl', 'obj', '3mf'].includes(f.fext)) f.fext = 'stl'; }
  for (const f of feats) if (f.type === 'text3d') { f.txt = cleanTxt(f.txt); if (!TEXT_FONTS.some(t => t[0] === f.font)) f.font = 'sans'; if (!TEXT_ALIGN.some(t => t[0] === f.align)) f.align = 'center'; if (!TEXT_BASIS[f.side]) f.side = 'top'; f.bold = !!f.bold; f.sink = !!f.sink; if (!numOk(f.rz)) f.rz = 0; }
  for (const f of feats) if (f.type === 'mold') { if (!TAPER_DIRS[f.dir] && f.dir !== 'custom') f.dir = 'z'; if (!MOLD_REFS.some(q => q[0] === f.ref)) f.ref = 'auto'; f.keep = f.keep !== false; for (const k of ['dx', 'dy', 'dz', 'h0', 'ms', 'mt', 'mb', 'shrink', 'open']) if (!numOk(f[k])) f[k] = DEFAULTS.mold[k]; }
  for (const f of feats) if (f.type === 'scale') { if (f.mode !== 'axes') f.mode = 'uni'; if (!SCALE_REFS.some(r => r[0] === f.ref)) f.ref = 'center'; f.copy = !!f.copy; for (const [k, v] of [['s', 2], ['sx', 1], ['sy', 1], ['sz', 1], ['px', 0], ['py', 0], ['pz', 0]]) if (!numOk(f[k])) f[k] = v; }
  for (const f of feats) if (f.type === 'mate') { if (!MATE_KINDS.includes(f.kind)) f.kind = 'face'; f.fa = mateLine(f.fa); f.fb = mateLine(f.fb); f.ref = String(f.ref || ''); f.flip = !!f.flip; if (!numOk(f.gap)) f.gap = 0; if (!numOk(f.rot)) f.rot = 0; if (!JOINT_KINDS.includes(f.joint)) f.joint = 'none'; if (!numOk(f.jmin)) f.jmin = 0; else f.jmin = numV(f.jmin); if (!numOk(f.jmax)) f.jmax = f.joint === 'slide' ? 20 : 90; else f.jmax = numV(f.jmax); f.jlink = /^\d+$/.test(String(f.jlink ?? '')) ? String(f.jlink) : ''; if (!numOk(f.jratio)) f.jratio = 1; else f.jratio = numV(f.jratio); if (!numOk(f.joff)) f.joff = 0; else f.joff = numV(f.joff); }
  for (const f of feats) if (f.type === 'fillet3d') { f.vr = !!f.vr; if (!numOk(f.r2)) f.r2 = 1; f.vpts = String(f.vpts ?? '').slice(0, 200); if (f.vmode !== 'smooth') f.vmode = 'lin'; f.vflip = !!f.vflip; }
  for (const f of feats) if (f.type === 'cthread') { const at = Array.isArray(f.at) && f.at.length === 6 && f.at.every(v => isFinite(+v)) ? f.at.map(Number) : null; f.at = at; if (!THREAD_SIZES.some(t => t[0] === f.size)) f.size = 'auto'; f.flip = !!f.flip; f.left = !!f.left; for (const [k, v] of [['p', 1], ['len', 0], ['off', 0]]) if (!numOk(f[k])) f[k] = v; }
  for (const f of feats) if (f.type === 'wrap') { const at = Array.isArray(f.at) && f.at.length === 6 && f.at.every(v => isFinite(+v)) ? f.at.map(Number) : null; f.at = at; if (f.src !== 'sketch') f.src = 'text'; f.txt = cleanTxt(f.txt); if (!TEXT_FONTS.some(t => t[0] === f.font)) f.font = 'sans'; f.bold = !!f.bold; f.sink = !!f.sink; f.profiles = (Array.isArray(f.profiles) ? f.profiles : []).map(String); for (const [k, v] of [['ch', 6], ['h', 1], ['ang', 0], ['dz', 0]]) if (!numOk(f[k])) f[k] = v; }
  for (const f of feats) if (f.type === 'pushpull') { f.faces = (Array.isArray(f.faces) ? f.faces : []).filter(q => Array.isArray(q) && q.length === 6 && q.every(v => isFinite(+v))).map(q => q.map(Number)); if (!numOk(f.dist)) f.dist = 5; }
  const nextFid = Math.max(d.nextFid | 0, ...feats.map(f => (f.id | 0) + 1), 1);
  const wires = Array.isArray(d.wires) ? d.wires.filter(w => w && Array.isArray(w.pts) && w.pts.length >= 2).map(w => ({ ...clone(WIRE_DEFAULT), ...w, id: w.id | 0 })) : [];
  const configs = cleanConfigs(d.configs);
  const wplanes = cleanWPlanes(d.wplanes), paths3 = cleanPaths3(d.paths3);
  for (const f of feats) if (f.type === 'sweep' || f.type === 'pipe') { f.p3 = String(f.p3 || ''); if (f.type === 'pipe') for (const [k, v] of [['d', 10], ['t', 1]]) if (!numOk(f[k])) f[k] = v; }
  const out = { features: feats, vars: cleanVars(d.vars), configs, wplanes, nextWp: Math.max(d.nextWp | 0, ...wplanes.map(w => +w.id.slice(1) + 1), 1), paths3, nextP3: Math.max(d.nextP3 | 0, ...paths3.map(w => +w.id.slice(1) + 1), 1), cfg: typeof d.cfg === 'string' && configs.some(c => c.name === d.cfg) ? d.cfg : '', nextFid, props: d.props && typeof d.props === 'object' ? d.props : {}, wires, nextWid: Math.max(d.nextWid | 0, ...wires.map(w => w.id + 1), 1), sig: sanitizeSig(d.sig) };
  if (Number.isInteger(d.roll) && d.roll >= 0 && d.roll < feats.length) out.roll = d.roll;
  const dwdims = cleanDwDims(d.dwdims); if (dwdims.length) out.dwdims = dwdims;
  const dwgdt = cleanDwGdt(d.dwgdt); if (dwgdt.length) out.dwgdt = dwgdt;
  const dwsym = cleanDwSym(d.dwsym); if (dwsym.length) out.dwsym = dwsym;
  const stacks = cleanStacks(d.stacks); if (stacks.length) out.stacks = stacks;
  if (d.propLock) out.propLock = true; if (d.propSeq) out.propSeq = d.propSeq | 0; if (d.propLast && typeof d.propLast === 'object') out.propLast = d.propLast;
  return out;
}
function sanitizeSig(g) {
  const gd = GEN_DEFAULT(), sd = SCOPE_DEFAULT(); g = g && typeof g === 'object' ? g : {};
  const gens = gd.map((x, i) => ({ ...x, ...((Array.isArray(g.gens) && g.gens[i]) || {}), name: x.name }));
  const sc = { ...sd, ...(g.scope || {}) }; sc.trig = { ...sd.trig, ...(sc.trig || {}) };
  if (!Array.isArray(sc.ch) || !sc.ch.length) sc.ch = sd.ch; sc.ch = sc.ch.slice(0, 4).filter(c => c && typeof c.probe === 'string'); if (!sc.ch.length) sc.ch = sd.ch;
  return { gens, scope: sc };
}
// 변수가 바뀌면 2D 구동 치수(값에 변수·수식)도 다시 풀게 알림 — 지금 계산(buildModel)은 D.entsFor로 이미 맞춘 스케치를 씀
let varsSeen = null;
function persist() {
  const vk = JSON.stringify(state.vars || {});
  if (vk !== varsSeen) { varsSeen = vk; if (D.varsChanged) queueMicrotask(() => { try { D.varsChanged(); } catch (err) { console.error(err); } }); }
  try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(KEY + '.view', JSON.stringify({ display: view.display, sketch: view.sketch, snap: view.snap, draftDir: view.draftDir, draftAng: view.draftAng, thMin: +view.thMin, thMax: +view.thMax, com: !!view.com, clGap: +view.clGap || 0, clTouch: !!view.clTouch, exMode: view.exMode, exSeq: !!view.exSeq, exLines: !!view.exLines, prDir: view.prDir, prAng: +view.prAng, prLayer: +view.prLayer, prGrid: +view.prGrid, prSup: !!view.prSup, prInfill: +view.prInfill, prSpeed: +view.prSpeed, prMat: view.prMat })); } catch (_) {}
  persistMeshes();
}
function checkpoint() { undoS.push(JSON.stringify(state)); if (undoS.length > 100) undoS.shift(); redoS = []; }
function undo() { if (!undoS.length) return; redoS.push(JSON.stringify(state)); state = JSON.parse(undoS.pop()); wpMsg = ''; wpPick = null; p3Msg = ''; if (p3Pick && !p3By(p3Pick)) p3Pick = null; editing = null; persist(); regen(); renderPanel(); }
function redo() { if (!redoS.length) return; undoS.push(JSON.stringify(state)); state = JSON.parse(redoS.pop()); editing = null; persist(); regen(); renderPanel(); }
const clone = o => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- 스케치 → 닫힌 윤곽 → 영역
function sampleArc(e) {
  const sw = D.arcSweep(e), n = Math.max(4, Math.ceil(sw / TAU * 96)), pts = [];
  for (let i = 0; i <= n; i++) { const a = e.a0 + sw * i / n; pts.push(V2(e.c.x + e.r * Math.cos(a), e.c.y + e.r * Math.sin(a))); }
  return pts;
}
function circlePts(e, n = 96) { const pts = []; for (let i = 0; i < n; i++) { const a = TAU * i / n; pts.push(V2(e.c.x + e.r * Math.cos(a), e.c.y + e.r * Math.sin(a))); } return pts; }
const rectPts = e => [V2(e.a.x, e.a.y), V2(e.b.x, e.a.y), V2(e.b.x, e.b.y), V2(e.a.x, e.b.y)];

function sketchLoops(ents) {
  const loops = [], curves = [];
  for (const e of ents) {
    if (e.type === 'circle') loops.push({ key: String(e.id), pts: circlePts(e), label: `원 #${e.id}` });
    else if (e.type === 'rect') loops.push({ key: String(e.id), pts: rectPts(e), label: `사각형 #${e.id}` });
    else if (e.type === 'pline' && e.closed && e.pts.length > 2) loops.push({ key: String(e.id), pts: D.plinePts(e).map(p => V2(p.x, p.y)), label: `폴리선 #${e.id}` });
    else if (e.type === 'spline' && e.closed && e.pts.length > 2) loops.push({ key: String(e.id), pts: D.splinePts(e).map(p => V2(p.x, p.y)), label: `스플라인 #${e.id}` });
    else if (e.type === 'spline') curves.push({ id: e.id, pts: D.splinePts(e).map(p => V2(p.x, p.y)) });
    else if (e.type === 'line') curves.push({ id: e.id, pts: [V2(e.a.x, e.a.y), V2(e.b.x, e.b.y)] });
    else if (e.type === 'arc') curves.push({ id: e.id, pts: sampleArc(e) });
    else if (e.type === 'pline') curves.push({ id: e.id, pts: D.plinePts(e).map(p => V2(p.x, p.y)) });
  }
  // 끝점이 맞닿은 선·원호·열린 폴리선을 이어 닫힌 윤곽 찾기
  const K = p => Math.round(p.x * 1e3) + ',' + Math.round(p.y * 1e3), nodes = new Map();
  curves.forEach((c, i) => { for (const [end, p] of [[0, c.pts[0]], [1, c.pts[c.pts.length - 1]]]) { const k = K(p); if (!nodes.has(k)) nodes.set(k, []); nodes.get(k).push({ ci: i, end }); } });
  const used = new Set();
  curves.forEach((c, i) => {
    if (used.has(i)) return;
    const chain = [{ ci: i, rev: false }], seen = new Set([i]), sk = K(c.pts[0]);
    let ck = K(c.pts[c.pts.length - 1]), closed = false;
    for (let g = 0; g < 100000; g++) {
      if (ck === sk) { closed = true; break; }
      const list = nodes.get(ck); if (!list || list.length !== 2) break;
      const nx = list.find(x => !seen.has(x.ci)); if (!nx) break;
      seen.add(nx.ci); const cc = curves[nx.ci], rev = nx.end === 1; chain.push({ ci: nx.ci, rev });
      ck = K(rev ? cc.pts[0] : cc.pts[cc.pts.length - 1]);
    }
    if (!closed) return;
    chain.forEach(x => used.add(x.ci));
    const pts = [];
    for (const { ci, rev } of chain) { const p = curves[ci].pts.slice(); if (rev) p.reverse(); pts.push(...p.slice(0, -1)); }
    const ids = chain.map(x => curves[x.ci].id).sort((a, b) => a - b);
    if (pts.length >= 3) loops.push({ key: ids.join(','), pts, label: ids.length === 1 ? `폴리선 #${ids[0]}` : `닫힌 윤곽 (${ids.length}개 객체)` });
  });
  return loops;
}
function pip(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
function sketchRegions(ents) {
  const loops = sketchLoops(ents);
  loops.forEach(l => { l.area = Math.abs(THREE.ShapeUtils.area(l.pts)); });
  loops.forEach(l => {
    l.parent = null; let best = Infinity;
    const probe = l.pts.reduce((s, p) => s.add(p), V2(0, 0)).multiplyScalar(1 / l.pts.length);
    const test = pip(probe, l.pts) ? probe : l.pts[0];
    for (const o of loops) if (o !== l && o.area > l.area && o.area < best && pip(test, o.pts)) { best = o.area; l.parent = o; }
  });
  return loops.map(l => {
    const holes = loops.filter(c => c.parent === l);
    return { key: l.key, parentKey: l.parent ? l.parent.key : null, label: l.label, outer: l.pts, holes: holes.map(h => h.pts), area: l.area - holes.reduce((s, h) => s + h.area, 0) };
  });
}
function regionShape(r) {
  const o = r.outer.slice(); if (THREE.ShapeUtils.isClockWise(o)) o.reverse();
  const s = new THREE.Shape(o);
  for (const h of r.holes) { const hh = h.slice(); if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); s.holes.push(new THREE.Path(hh)); }
  return s;
}

// ---------------------------------------------------------------- 형상 유틸
const PLANES = {
  XY: new THREE.Matrix4().identity(),
  XZ: new THREE.Matrix4().makeBasis(V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)),
  YZ: new THREE.Matrix4().makeBasis(V3(0, 1, 0), V3(0, 0, 1), V3(1, 0, 0)),
};
const PLANE_LABEL = { XY: 'XY (위)', XZ: 'XZ (앞)', YZ: 'YZ (오른쪽)' };
const planeMatrix = (plane, off) => new THREE.Matrix4().multiplyMatrices(isWP(plane) ? wpMatrixFor(plane) : PLANES[plane] || PLANES.XY, new THREE.Matrix4().makeTranslation(0, 0, +off || 0));
// 바디 면에 스케치: plane 'FACE' + f.face = [px,py,pz,nx,ny,nz] (면 위의 점 + 바깥 법선)
// 스케치 X·Y = 면 위의 두 방향 (옆면은 Y가 위쪽, 윗면은 XY와 같음), 원점 = 전체 원점을 면에 투영(proj) 또는 고른 점(pick)
function faceBasis(n) { const x = Math.abs(n.z) < 0.999 ? V3(0, 0, 1).cross(n).normalize() : V3(1, 0, 0); return { x, y: V3().crossVectors(n, x) }; }
// 면 따라가기: 바디가 바뀌어 면이 법선 방향으로 옮겨지면(높이 변경 등) 피처를 다시 돌릴 때 같은 방향의 면을 다시 찾음.
// 결과는 피처 밖 liveFace(피처 id → {src: 고른 면 JSON, face, st:'same'|'moved'|'lost', d})에 두어 저장·실행 취소에 섞이지 않음
const liveFace = new Map();
const faceKey = f => JSON.stringify(f.face);
function faceNow(f) {
  const a = f && f.face; if (!Array.isArray(a) || a.length !== 6 || !a.every(v => isFinite(+v))) return null;
  const L = f.ffollow !== false && f.id != null ? liveFace.get(f.id) : null;
  return L && L.src === faceKey(f) && L.face ? L.face : a;
}
function faceMatrix(f) {
  const a = faceNow(f); if (!a) return null;
  const n = V3(+a[3], +a[4], +a[5]); if (n.lengthSq() < 1e-12) return null; n.normalize();
  const p = V3(+a[0], +a[1], +a[2]), { x, y } = faceBasis(n), o = f.forg === 'pick' ? p : n.clone().multiplyScalar(n.dot(p));
  const M = new THREE.Matrix4().makeBasis(x, y, n).setPosition(o), r = +f.frot || 0;
  return r ? M.multiply(new THREE.Matrix4().makeRotationZ(r * DEG)) : M;
}
function followBody(f) { return findBody(f.fbody) || (f.type === 'pattern' ? patHolder(f) : f.type === 'rib' || f.op !== 'new' ? findBody(f.target) : null); }
const holderOf = new Map(); // 패턴 피처 id → 면을 가졌던 바디 id (면이 옮겨진 뒤에도 같은 바디를 따라가려고)
function patHolder(f) { const b = faceHolder(f.face, f.body); if (b) { holderOf.set(f.id, b.id); return b; } return findBody(holderOf.get(f.id)); }
// 면 위 점을 가진 바디 (스크립트로 만든 면 경로 패턴은 fbody가 없음 — 패턴할 바디를 먼저, 그다음 나머지)
function faceHolder(face, first) {
  if (!Array.isArray(face) || face.length !== 6) return null;
  const { p } = faceOf(face.map(Number)), list = [findBody(first), ...bodies.filter(b => b.id !== first)].filter(Boolean);
  for (const b of list) { if (!b.geom) continue; const R = faceRegion(b.geom, face.map(Number), geomScale(b.geom)); if (R && R.has(p)) return b; }
  return null;
}
function followFace(f) {
  if (f.plane !== 'FACE' || !Array.isArray(f.face) || f.id == null) return;
  const src = faceKey(f); liveFace.delete(f.id);
  if (f.ffollow === false) return;
  const b = followBody(f); if (!b || !b.geom) return;
  const g = b.geom, sc = geomScale(g), { p, n } = faceOf(f.face.map(Number)), d0 = n.dot(p), tol = Math.max(1e-5, sc * 1e-6);
  const a = g.attributes.position.array, A = V3(), B = V3(), C = V3(), m = V3(), ds = [];
  for (let i = 0; i < a.length; i += 9) {
    A.fromArray(a, i); B.fromArray(a, i + 3); C.fromArray(a, i + 6);
    m.subVectors(C, B).cross(V3().subVectors(A, B)); const L = m.length(); if (L < 1e-12) continue; m.divideScalar(L);
    if (m.dot(n) < 1 - 1e-6) continue;
    const d = n.dot(A); if (!ds.some(x => Math.abs(x - d) < tol * 10)) ds.push(d);
  }
  ds.sort((u, v) => Math.abs(u - d0) - Math.abs(v - d0));
  for (const d of ds) {
    const q = p.clone().addScaledVector(n, d - d0), R = faceRegion(g, [q.x, q.y, q.z, n.x, n.y, n.z], sc);
    if (!R || !R.has(q)) continue;
    const dd = d - d0, same = Math.abs(dd) < tol * 10;
    liveFace.set(f.id, { src, face: same ? f.face.slice() : [q.x, q.y, q.z, n.x, n.y, n.z].map(v => +v.toFixed(6)), st: same ? 'same' : 'moved', d: dd });
    return;
  }
  liveFace.set(f.id, { src, face: null, st: 'lost', d: 0 });
}
function planeMatrixOf(f) {
  if (isWP(f.plane)) return planeMatrix(f.plane, f.offset); // 작업 평면 (없으면 오류)
  if (f.plane !== 'FACE') return planeMatrix(f.plane, f.offset);
  const M = faceMatrix(f); if (!M) throw new Error('스케치할 면을 고르세요 — 화면에서 바디의 평평한 면을 클릭합니다');
  return M.multiply(new THREE.Matrix4().makeTranslation(0, 0, +f.offset || 0));
}
const sketchM = f => { // 3D 화면에서 스케치를 옮겨 보여 줄 행렬 (면·작업 평면)
  if (!f) return null;
  if (isWP(f.plane)) { try { return planeMatrixOf(f); } catch (_) { return null; } }
  return f.plane === 'FACE' && faceMatrix(f) ? planeMatrixOf(f) : null;
};

// ---------------------------------------------------------------- 작업 평면 (기준 평면)
// state.wplanes = [{id:'w1', name, kind:'offset'|'angle'|'3pt', base:'XY'|'XZ'|'YZ', off, ang, axis:'x'|'y', pts:[x1,y1,z1,x2,y2,z2,x3,y3,z3], show}]
// 피처의 plane 값 'W:w1' = 그 작업 평면에 스케치 (스케치 X·Y = 평면의 두 방향, 원점 = 평면 원점, offset = 법선 방향). 숫자 칸은 변수 수식도 됨
// offset = 기준 평면을 법선으로 띄움, angle = 기준 평면을 그 평면의 X/Y축 둘레로 기울인 뒤 띄움, 3pt = 점 1 원점·점 2 쪽이 X·점 3이 평면 위
const WP_MAX = 50, WP_PTS0 = [0, 0, 0, 10, 0, 0, 0, 10, 0];
const WP_KINDS = [['offset', '평면에서 띄우기'], ['angle', '평면을 축 둘레로 기울이기'], ['3pt', '세 점을 지나는 평면']];
const WP_AXES = [['x', '평면의 X축 둘레'], ['y', '평면의 Y축 둘레']];
const isWP = p => typeof p === 'string' && p.startsWith('W:');
const wpById = id => (state.wplanes || []).find(w => w.id === id);
const wpOf = p => isWP(p) ? wpById(p.slice(2)) : null;
function cleanWPlanes(v) {
  const out = [], seen = new Set(); if (!Array.isArray(v)) return out;
  const nv = (x, d) => numOk(x) && x !== '' && x != null ? numV(x) : d;
  for (const w of v.slice(0, WP_MAX)) {
    if (!w || typeof w !== 'object') continue;
    const id = String(w.id ?? ''); if (!/^w\d+$/.test(id) || seen.has(id)) continue; seen.add(id);
    const pts = Array.from({ length: 9 }, (_, i) => nv(Array.isArray(w.pts) ? w.pts[i] : null, WP_PTS0[i]));
    out.push({ id, name: String(w.name ?? '').trim().slice(0, 40) || id.toUpperCase(), kind: WP_KINDS.some(k => k[0] === w.kind) ? w.kind : 'offset', base: PLANES[w.base] ? w.base : 'XY', off: nv(w.off, 0), ang: nv(w.ang, 30), axis: w.axis === 'y' ? 'y' : 'x', pts, show: w.show !== false });
  }
  return out;
}
function wpMatrix(w) {
  const v = (x, lab) => { let r; try { r = exprValue(x); } catch (err) { throw new Error(`작업 평면 ${w.name}: ${lab} — ${err.message}`); } if (!isFinite(r)) throw new Error(`작업 평면 ${w.name}: ${lab} 값이 숫자가 아닙니다`); return r; };
  const off = v(w.off, '띄우기'); let M;
  if (w.kind === '3pt') {
    const P = [0, 1, 2].map(i => V3(v(w.pts[i * 3], '세 점 좌표'), v(w.pts[i * 3 + 1], '세 점 좌표'), v(w.pts[i * 3 + 2], '세 점 좌표')));
    const x = V3().subVectors(P[1], P[0]), u = V3().subVectors(P[2], P[0]), sc = Math.max(1, P[0].length(), P[1].length(), P[2].length());
    if (x.length() < 1e-9 * sc) throw new Error(`작업 평면 ${w.name}: 점 1과 점 2가 같은 자리입니다`);
    const n = V3().crossVectors(x, u); if (u.length() < 1e-9 * sc || n.length() < 1e-6 * x.length() * u.length()) throw new Error(`작업 평면 ${w.name}: 세 점이 한 직선 위에 있습니다 — 평면을 정할 수 없습니다`);
    x.normalize(); n.normalize();
    M = new THREE.Matrix4().makeBasis(x, V3().crossVectors(n, x), n).setPosition(P[0]);
  } else {
    M = (PLANES[w.base] || PLANES.XY).clone();
    if (w.kind === 'angle') { const a = v(w.ang, '각도') * DEG; M.multiply(w.axis === 'y' ? new THREE.Matrix4().makeRotationY(a) : new THREE.Matrix4().makeRotationX(a)); }
  }
  return M.multiply(new THREE.Matrix4().makeTranslation(0, 0, off));
}
function wpMatrixFor(p) { const w = wpOf(p); if (!w) throw new Error('작업 평면이 없습니다 — 지운 평면입니다. 스케치 평면을 다시 고르세요'); return wpMatrix(w); }
const wpSig = p => { try { return wpMatrixFor(p).elements.map(x => +x.toFixed(9)).join(','); } catch (err) { return 'E' + err.message; } };
const wpLabel = w => `작업 평면: ${w.name}`;
const wpPlaneOpts = cur => [...(state.wplanes || []).map(w => ['W:' + w.id, wpLabel(w)]), ...(isWP(cur) && !wpOf(cur) ? [[cur, '(지운 작업 평면)']] : [])];
const wpUses = w => state.features.filter(f => f.plane === 'W:' + w.id).length;
// 스크립트·이름으로 평면 찾기: 'w1', 'W:w1', 이름 → 'W:w1' (없으면 그대로)
function wpResolve(pl) { if (pl == null) return pl; const s = String(pl); if (isWP(s) || PLANES[s.toUpperCase()] || s.toUpperCase() === 'FACE') return s; const w = (state.wplanes || []).find(x => x.id === s || x.name === s); return w ? 'W:' + w.id : pl; }

// ---------------------------------------------------------------- 3D 스케치 (공간 경로)
// state.paths3 = [{id:'p1', name, kind:'line'|'spline', closed, br, pts:[[x,y,z,r]…], show}] — 전체 좌표(mm), r = 그 점의 굽힘 반지름('' = 기본 br). 숫자 칸은 변수 수식도 됨
// 스윕의 p3, 배관(pipe)의 p3가 이 id를 가리킴 (작업 평면처럼 경로를 고치면 쓰는 피처가 다시 계산됨)
const P3_MAX = 50, P3_PTS = 200, P3_COL = '#8a4fc8';
const P3_KINDS = [['line', '직선 + 굽힘'], ['spline', '스플라인']];
let p3Pick = null, p3For0 = '', p3Msg = ''; // p3Pick = 화면에서 점을 찍는 중인 경로 id, p3For0 = [배관 만들기]를 누른 경로 id
const p3By = id => (state.paths3 || []).find(w => w.id === id);
const p3Uses = w => state.features.filter(f => f.p3 === w.id).length;
const p3Opts = cur => [...(state.paths3 || []).map(w => [w.id, `3D 스케치: ${w.name}`]), ...(cur && !p3By(cur) ? [[cur, '(지운 3D 스케치)']] : [])];
function cleanPaths3(v) {
  const out = [], seen = new Set(); if (!Array.isArray(v)) return out;
  const nv = (x, d) => x !== '' && x != null && numOk(x) ? numV(x) : d;
  for (const w of v.slice(0, P3_MAX)) {
    if (!w || typeof w !== 'object') continue;
    const id = String(w.id ?? ''); if (!/^p\d+$/.test(id) || seen.has(id)) continue; seen.add(id);
    const pts = (Array.isArray(w.pts) ? w.pts : []).filter(Array.isArray).slice(0, P3_PTS).map(q => [nv(q[0], 0), nv(q[1], 0), nv(q[2], 0), nv(q[3], '')]);
    out.push({ id, name: String(w.name ?? '').trim().slice(0, 40) || id.toUpperCase(), kind: w.kind === 'spline' ? 'spline' : 'line', closed: !!w.closed, br: nv(w.br, 0), pts, show: w.show !== false });
  }
  return out;
}
const p3NewId = () => 'p' + Math.max(state.nextP3 | 0, ...(state.paths3 || []).map(w => +w.id.slice(1) + 1), 1);
function p3New(o = {}) {
  const id = p3NewId(), n = +id.slice(1); let name = o.name || 'P' + n, k = n;
  if (!o.name) while ((state.paths3 || []).some(w => w.name === name)) name = 'P' + (++k);
  return cleanPaths3([{ ...o, id, name }])[0];
}
function p3Push(w) { (state.paths3 ||= []).push(w); state.nextP3 = +w.id.slice(1) + 1; }
// 경로 계산: 꼭짓점(수식 계산) → 굽힘 반지름을 넣은 점 목록. {P: 점들, closed, L: 길이, bends, minR, V: 원래 꼭짓점}
function p3Calc(w) {
  const at = `3D 스케치 ${w.name}: `, v = (x, lab) => { let r; try { r = exprValue(x); } catch (err) { throw new Error(`${at}${lab} — ${err.message}`); } if (!isFinite(r)) throw new Error(`${at}${lab} 값이 숫자가 아닙니다`); return r; };
  const V = w.pts.map((q, i) => V3(v(q[0], `점 ${i + 1} X`), v(q[1], `점 ${i + 1} Y`), v(q[2], `점 ${i + 1} Z`))), n = V.length, closed = !!w.closed;
  if (n < (closed ? 3 : 2)) throw new Error(at + (closed ? '닫힌 경로에는 점이 3개 이상 필요합니다' : '점을 두 개 이상 넣으세요'));
  const sN = closed ? n : n - 1;
  for (let i = 0; i < sN; i++) if (V[i].distanceTo(V[(i + 1) % n]) < 1e-6) throw new Error(`${at}점 ${i + 1}과 점 ${(i + 1) % n + 1}가 같은 자리입니다`);
  let P = [], bends = 0, minR = Infinity, L = 0;
  if (w.kind === 'spline') {
    P = new THREE.CatmullRomCurve3(V, closed, 'centripetal').getPoints(sN * 24); if (closed) P.pop();
    const m = P.length; // 가장 급한 곳의 곡률 반지름 (이웃 세 점을 지나는 원)
    for (let i = closed ? 0 : 1; i < (closed ? m : m - 1); i++) { const a = P[(i - 1 + m) % m], b = P[i], c = P[(i + 1) % m], s = V3().subVectors(b, a).cross(V3().subVectors(c, a)).length(); if (s > 1e-12) minR = Math.min(minR, a.distanceTo(b) * b.distanceTo(c) * c.distanceTo(a) / (2 * s)); }
  } else {
    const br = v(w.br, '기본 굽힘 반지름'), R = w.pts.map((q, i) => q[3] === '' ? br : v(q[3], `점 ${i + 1} 굽힘 반지름`)), T = new Array(n).fill(0), C = new Array(n).fill(null);
    if (R.some(r => r < 0)) throw new Error(at + '굽힘 반지름은 0 이상이어야 합니다');
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
      const a = V3().subVectors(V[i], V[(i - 1 + n) % n]).normalize(), b = V3().subVectors(V[(i + 1) % n], V[i]).normalize(), th = a.angleTo(b);
      if (th > 175 * DEG) throw new Error(`${at}점 ${i + 1}에서 경로가 되돌아갑니다`);
      if (th < 1e-6) continue; bends++;
      if (R[i] > 0) { T[i] = R[i] * Math.tan(th / 2); C[i] = { a, b, th }; minR = Math.min(minR, R[i]); }
    }
    for (let i = 0; i < sN; i++) { const j = (i + 1) % n, d = V[i].distanceTo(V[j]); if (T[i] + T[j] > d + 1e-9) throw new Error(`${at}점 ${i + 1} ~ ${j + 1} 구간이 굽힘 반지름보다 짧습니다 — ${fmt(T[i] + T[j])} mm가 필요한데 ${fmt(d)} mm입니다`); }
    for (let i = 0; i < n; i++) {
      const c = C[i]; if (!c) { P.push(V[i].clone()); continue; }
      const s = V[i].clone().addScaledVector(c.a, -T[i]), u = c.b.clone().addScaledVector(c.a, -c.a.dot(c.b)).normalize(), O = s.clone().addScaledVector(u, R[i]), k = Math.max(2, Math.ceil(c.th / (3.75 * DEG) - 1e-9));
      for (let j = 0; j <= k; j++) { const t = c.th * j / k; P.push(O.clone().addScaledVector(u, -R[i] * Math.cos(t)).addScaledVector(c.a, R[i] * Math.sin(t))); }
      L += R[i] * c.th - k * 2 * R[i] * Math.sin(c.th / k / 2); // 길이는 진짜 원호로
    }
    P = P.filter((p, i) => !i || p.distanceTo(P[i - 1]) > 1e-7); if (closed && P.length > 3 && P[0].distanceTo(P[P.length - 1]) < 1e-7) P.pop();
  }
  for (let i = 0; i < P.length - (closed ? 0 : 1); i++) L += P[i].distanceTo(P[(i + 1) % P.length]);
  return { P, V, closed, L, bends, minR };
}
function p3For(id) { const w = p3By(id); if (!w) throw new Error('3D 스케치가 없습니다 — 지운 경로입니다. 경로를 다시 고르세요'); return p3Calc(w); }
const p3Sig = id => { try { const c = p3For(id); return c.closed + ':' + c.P.map(p => p.toArray().map(x => +x.toFixed(7)).join(',')).join(';'); } catch (err) { return 'E' + err.message; } };
// 공간 경로를 따라 단면을 밀기. 구간마다 단면 틀(X = 진행 방향의 오른쪽, Y = 위)을 가장 적게 도는 쪽으로 옮기고, 꺾인 곳은 이등분면에서 마이터로 이음.
// 첫 구간이 똑바로 위·아래면 Y = 전체 +Y. 닫힌 경로는 한 바퀴 돌아 어긋난 각을 고르게 나눠 되돌림 (o.sym = 단면이 원이면 각 수 — 그만큼 돌려도 같은 모양)
function sweep3Geom(regs, path, o = {}) {
  let P = path.P; const closed = path.closed, twist = (+o.twist || 0) * DEG, sc1 = o.scale === '' || o.scale == null ? 1 : +o.scale;
  if (!isFinite(twist) || !isFinite(sc1)) throw new Error('비틀림과 끝 배율은 숫자여야 합니다');
  if (!(sc1 > 0)) throw new Error('끝 배율은 0보다 커야 합니다');
  if (closed && (Math.abs(twist) > 1e-9 || Math.abs(sc1 - 1) > 1e-9)) throw new Error('닫힌 경로에서는 비틀림·끝 배율을 쓸 수 없습니다');
  let ax = 0, ay = 0;
  if (o.anchor !== 'origin') { const bb = new THREE.Box2(); regs.forEach(r => r.outer.forEach(p => bb.expandByPoint(p))); ax = (bb.min.x + bb.max.x) / 2; ay = (bb.min.y + bb.max.y) / 2; }
  const dirs = Q => Q.slice(0, closed ? Q.length : -1).map((p, i) => V3().subVectors(Q[(i + 1) % Q.length], p).normalize());
  const frames = D3 => { // 구간마다 단면 X·Y 방향
    const d = D3[0], up = Math.abs(d.z) > 0.999 ? V3(0, 1, 0) : V3(0, 0, 1), F = [V3().crossVectors(d, up).normalize()], q = new THREE.Quaternion();
    for (let i = 1; i < D3.length; i++) { q.setFromUnitVectors(D3[i - 1], D3[i]); const x = F[i - 1].clone().applyQuaternion(q); x.addScaledVector(D3[i], -x.dot(D3[i])).normalize(); F.push(x); }
    return F.map((x, i) => ({ x, y: V3().crossVectors(x, D3[i]) }));
  };
  let D3 = dirs(P), F = frames(D3), tw = twist;
  if (closed) {
    const e = F.length - 1, x = F[e].x.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(D3[e], D3[0])); let h = Math.atan2(x.dot(F[0].y), x.dot(F[0].x));
    if (o.sym) { const s = TAU / o.sym; h -= Math.round(h / s) * s; }
    tw = -h;
  }
  const spin = Math.abs(tw) > 1e-6 && !(closed && o.sym), loops = [], caps = [];
  const fine = L => { if (!spin) return L; let per = 0; L.forEach((q, i) => per += q.distanceTo(L[(i + 1) % L.length])); const maxE = per / 64, out = []; L.forEach((q, i) => { const b = L[(i + 1) % L.length], k = Math.max(1, Math.ceil(q.distanceTo(b) / maxE)); for (let j = 0; j < k; j++) out.push(q.clone().lerp(b, j / k)); }); return out; };
  for (const r of regs) {
    const outer = r.outer.map(p => V2(p.x - ax, p.y - ay)); if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
    const holes = r.holes.map(h => { const hh = h.map(p => V2(p.x - ax, p.y - ay)); if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); return hh; });
    const base = loops.length, mine = [outer, ...holes].map(fine); loops.push(...mine);
    caps.push({ faces: THREE.ShapeUtils.triangulateShape(mine[0], mine.slice(1)), base, sizes: mine.map(l => l.length) });
  }
  if (spin) { // 곧은 구간도 비틀림이 고르게 나오도록 나눔 (꺾인 곳의 마이터 구간은 그대로)
    let R = 0, tot = 0; loops.forEach(L => L.forEach(q => { R = Math.max(R, q.length()); })); R *= Math.max(1, sc1) * 1.05;
    const n0 = P.length, sN = D3.length; for (let i = 0; i < sN; i++) tot += P[i].distanceTo(P[(i + 1) % n0]);
    const guard = i => { if (!closed && (i === 0 || i === n0 - 1)) return 0; return R * Math.tan(D3[(i - 1 + sN) % sN].angleTo(D3[i]) / 2); }, maxL = tot / Math.max(1, Math.ceil(Math.abs(tw) / (3 * DEG))), Q = [];
    for (let i = 0; i < sN; i++) {
      const a = P[i], b = P[(i + 1) % n0], L = a.distanceTo(b), g0 = guard(i), g1 = guard((i + 1) % n0), span = L - g0 - g1; Q.push(a);
      if (span > 1e-6) { const k = Math.max(1, Math.ceil(span / maxL)); for (let j = g0 > 1e-6 ? 0 : 1; j <= k - (g1 > 1e-6 ? 0 : 1); j++) Q.push(a.clone().lerp(b, (g0 + span * j / k) / L)); }
    }
    if (!closed) Q.push(P[n0 - 1]); P = Q; D3 = dirs(P); F = frames(D3);
  }
  const n = P.length, segN = D3.length; let total = 0, acc = 0; for (let i = 0; i < segN; i++) total += P[i].distanceTo(P[(i + 1) % n]);
  const rings = P.map((p, i) => {
    if (i > 0) acc += P[i].distanceTo(P[i - 1]);
    const u = acc / total, s = 1 + (sc1 - 1) * u, c = Math.cos(tw * u) * s, z = Math.sin(tw * u) * s, k = Math.min(i, segN - 1), d1 = D3[k], d0 = closed ? D3[(i - 1 + segN) % segN] : i > 0 ? D3[i - 1] : d1;
    const t = V3().addVectors(d0, d1).normalize(), w = t.dot(d1); if (!(w > 0.12)) throw new Error('경로가 제자리에서 되돌아갑니다 — 경로를 다시 그리세요');
    return loops.map(L => L.map(q => { const x = q.x * c - q.y * z, y = q.x * z + q.y * c, v = V3().addScaledVector(F[k].x, x).addScaledVector(F[k].y, y); return v.addScaledVector(d1, -v.dot(t) / w).add(p); }));
  });
  const out = [], push = (a, b, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z), e = V3();
  for (let k = 0; k < segN; k++) for (let l = 0; l < loops.length; l++) {
    const A = rings[k][l], B = rings[(k + 1) % n][l], m = A.length;
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; if (e.subVectors(B[i], A[i]).dot(D3[k]) <= 1e-9) throw new Error('경로가 프로파일 폭보다 급하게 휩니다 — 프로파일을 줄이거나 경로를 완만하게 하세요'); push(A[i], B[i], B[j]); push(A[i], B[j], A[j]); }
  }
  if (!closed) for (const c of caps) {
    const at = (R, idx) => { let l = c.base, i = idx; for (const sz of c.sizes) { if (i < sz) break; i -= sz; l++; } return R[l][i]; };
    for (const [i, j, k] of c.faces) { push(at(rings[0], i), at(rings[0], j), at(rings[0], k)); push(at(rings[n - 1], i), at(rings[n - 1], k), at(rings[n - 1], j)); }
  }
  const g = prep(geomFrom(out)); if (massProps(g).V < 0) flipWinding(g);
  return g;
}
// 배관: 3D 스케치를 따라 원관(벽 두께 0 = 속이 찬 봉)
const PIPE_N = 72;
function pipePlan(f) {
  const d = +f.d, t = +f.t; if (!(d > 0)) throw new Error('바깥지름은 0보다 커야 합니다'); if (!(t >= 0 && t < d / 2)) throw new Error('벽 두께는 0 이상이고 바깥 반지름보다 작아야 합니다');
  if (!f.p3) throw new Error('3D 스케치를 고르세요');
  const c = p3For(f.p3); if (c.minR <= d / 2 * 1.0001) throw new Error(`굽힘 반지름 ${fmt(c.minR)} mm가 관의 바깥 반지름 ${fmt(d / 2)} mm보다 커야 합니다`);
  return { ...c, d, t };
}
function pipeGeom(f) {
  const c = pipePlan(f), ring = r => Array.from({ length: PIPE_N }, (_, i) => V2(r * Math.cos(TAU * i / PIPE_N), r * Math.sin(TAU * i / PIPE_N)));
  return sweep3Geom([{ outer: ring(c.d / 2), holes: c.t > 0 ? [ring(c.d / 2 - c.t)] : [] }], c, { sym: PIPE_N });
}
const p3InfoText = c => `경로 길이 ${fmt(c.L)} mm${c.bends ? ` · 꺾인 곳 ${c.bends}개` : ''}${isFinite(c.minR) ? ` · 최소 굽힘 반지름 ${fmt(c.minR)} mm` : ''}`;
function pipeInfoText(f) { try { const c = pipePlan(f); return p3InfoText(c) + (c.t > 0 ? ` · 안지름 ${fmt(c.d - 2 * c.t)} mm` : ' · 속이 찬 봉'); } catch (err) { return err.message; } }
function p3Info(w) { try { const c = p3Calc(w), u = p3Uses(w); return { ok: true, t: p3InfoText(c) + (u ? ` · 피처 ${u}개에서 씀` : '') }; } catch (err) { return { ok: false, t: err.message }; } }
function p3HTML() {
  const ws = state.paths3 || [], ex = Object.keys(state.vars || {}).length ? ' autocomplete="off" spellcheck="false"' : ' inputmode="decimal"';
  let h = `<section><h2>3D 스케치</h2>`;
  if (!ws.length) h += `<p class="hint">공간에 점을 이어 배관·스윕의 경로를 만듭니다. 점은 표에 X·Y·Z로 넣거나 화면에서 바디를 클릭해 찍습니다.</p>`;
  ws.forEach((w, i) => {
    const inf = p3Info(w), at = `data-p3="${i}"`, line = w.kind === 'line', on = p3Pick === w.id;
    h += `<div class="wpbox"><div class="wphead"><input ${at} data-p3f="name" value="${esc(w.name)}" aria-label="3D 스케치 이름" autocomplete="off" spellcheck="false"><label class="chk"><input type="checkbox" ${at} data-p3f="show" ${w.show ? 'checked' : ''}> 화면에 표시</label><button class="btn" data-p3del="${i}" aria-label="3D 스케치 지우기" title="3D 스케치 지우기">✕</button></div>`;
    h += `<div class="fields"><label>종류</label><select ${at} data-p3f="kind" aria-label="종류">${opts(P3_KINDS, w.kind)}</select>${line ? `<label>기본 굽힘 반지름</label><input ${at} data-p3f="br" value="${esc(w.br)}"${ex}>` : ''}<label>닫힌 경로</label><input type="checkbox" ${at} data-p3f="closed" ${w.closed ? 'checked' : ''} style="width:auto;justify-self:start"></div>`;
    if (w.pts.length) h += `<div class="p3t${line ? '' : ' sp'}"><span></span><b>X</b><b>Y</b><b>Z</b>${line ? '<b title="굽힘 반지름 (비우면 기본값)">R</b>' : ''}<span></span>` + w.pts.map((q, k) => `<span>${k + 1}</span>` + [0, 1, 2, ...(line ? [3] : [])].map(c => `<input ${at} data-p3f="pts" data-p3i="${k}:${c}" value="${esc(q[c])}"${c === 3 ? ` placeholder="${esc(w.br)}"` : ''} aria-label="${c === 3 ? `점 ${k + 1} 굽힘 반지름` : `점 ${k + 1} ${'XYZ'[c]}`}"${ex}>`).join('') + `<button class="btn" data-p3pd="${i}:${k}" aria-label="점 지우기" title="점 지우기">✕</button>`).join('') + `</div>`;
    h += `<p class="hint wpres${inf.ok || w.pts.length < 2 ? '' : ' err'}">${esc(inf.t)}</p><div class="row" style="margin-top:4px;flex-wrap:wrap"><button class="btn${on ? ' primary' : ''}" data-p3pick="${i}">${on ? '점 찍기 끝내기 (Esc)' : '화면에서 점 찍기'}</button><button class="btn" data-p3add="${i}">점 추가</button><button class="btn" data-p3pipe="${i}" ${inf.ok ? '' : 'disabled'}>배관 만들기</button></div></div>`;
  });
  if (p3Msg) h += `<p class="hint" style="color:var(--danger,#d0453a)">${esc(p3Msg)}</p>`;
  return h + `<div class="row" style="margin-top:8px"><button class="btn" data-cmd="path3d">3D 스케치 추가</button></div></section>`;
}
function p3Start() { // 새 경로 + 화면에서 점 찍기
  if (editing) { flash('피처 편집을 끝낸 뒤 3D 스케치를 그리세요'); return; }
  if ((state.paths3 || []).length >= P3_MAX) { p3Msg = `3D 스케치는 ${P3_MAX}개까지입니다`; renderPanel(); return; }
  checkpoint(); const w = p3New(); p3Push(w); persist(); p3PickOn(w.id);
}
function p3PickOn(id) {
  measureOff(); projectOff(); camOff(); if (placing) endPlace(); wpPick = null; p3Pick = id; p3Msg = ''; rebuildScene(); renderPanel();
  const el = panel.querySelector('[data-p3pick].primary'); if (el) el.scrollIntoView({ block: 'nearest' });
  flash('바디 위를 클릭해 점을 찍으세요 (꼭짓점 가까이면 꼭짓점에 붙고, 빈 곳은 마지막 점 높이) — Esc로 끝');
}
function p3PickOff() { if (p3Pick) { p3Pick = null; rebuildScene(); renderPanel(); } }
function p3NearVert() { // 클릭(ndc)에서 화면 8px 안의 보이는 바디 꼭짓점 (원래 좌표)
  const r = renderer.domElement.getBoundingClientRect(), v = V3(), c = V3(); let best = null; camera.updateMatrixWorld();
  for (const m of gBodies.children) {
    if (!m.isMesh || !m.userData.bid || !m.geometry.attributes.position) continue; const a = m.geometry.attributes.position, ex = m.userData.ex || V3();
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).add(ex); c.copy(v).project(camera); if (c.z > 1) continue; const d = Math.hypot((c.x - ndc.x) * r.width / 2, (c.y - ndc.y) * r.height / 2); if (d < 8 && (!best || d < best.d)) best = { d, p: v.clone().sub(ex) }; }
  }
  return best && best.p;
}
function p3Click(hit) {
  const w = p3By(p3Pick); if (!w) { p3PickOff(); return; }
  if (w.pts.length >= P3_PTS) { flash(`점은 ${P3_PTS}개까지입니다`); return; }
  const s = +view.snap || 1, sn = x => +(Math.round(x / s) * s).toFixed(6); let P = hit ? null : p3NearVert();
  if (P) { /* 윤곽 끝 꼭짓점을 살짝 빗나간 클릭 */ }
  else if (hit) {
    const ex = hit.object.userData.ex || V3(); P = wpPickPoint(hit);
    const vert = P.distanceTo(hit.point) > 1e-9; P.sub(ex);
    if (!vert && hit.face) { const nn = hit.face.normal, q = V3(sn(P.x), sn(P.y), sn(P.z)); P = q.addScaledVector(nn, -V3().subVectors(q, P).dot(nn)); } // 스냅한 뒤 면 위로
  } else {
    let z = 0; if (w.pts.length) { try { z = +exprValue(w.pts[w.pts.length - 1][2]) || 0; } catch (_) {} }
    P = ray.ray.intersectPlane(new THREE.Plane(V3(0, 0, 1), -z), V3()); if (!P) { flash('이 방향에서는 바닥 높이를 찍을 수 없습니다 — 화면을 돌리거나 표에 넣으세요'); return; }
    P.set(sn(P.x), sn(P.y), z);
  }
  const q = P.toArray().map(x => +x.toFixed(4) || 0), l = w.pts[w.pts.length - 1];
  if (l && l.slice(0, 3).every((x, i) => x === q[i])) { flash('마지막 점과 같은 자리입니다'); return; }
  checkpoint(); w.pts.push([...q, '']); persist(); regen(); flash(`점 ${w.pts.length}: (${fmt(q[0])}, ${fmt(q[1])}, ${fmt(q[2])})`);
}
function p3AddPt(w) { // 마지막 구간을 같은 방향으로 20 mm 이어 감
  if (w.pts.length >= P3_PTS) { p3Msg = `점은 ${P3_PTS}개까지입니다`; renderPanel(); return; }
  const val = q => q.slice(0, 3).map(x => { try { return +exprValue(x) || 0; } catch (_) { return 0; } }), n = w.pts.length; let q = [0, 0, 0];
  if (n) { const b = val(w.pts[n - 1]), a = n > 1 ? val(w.pts[n - 2]) : null, d = a ? V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : V3(1, 0, 0); if (d.length() < 1e-9) d.set(1, 0, 0); d.normalize().multiplyScalar(20); q = [b[0] + d.x, b[1] + d.y, b[2] + d.z].map(x => +x.toFixed(4) || 0); }
  checkpoint(); w.pts.push([...q, '']); p3Msg = ''; persist(); regen();
}
function p3Edit(t) {
  const w = (state.paths3 || [])[+t.dataset.p3], f = t.dataset.p3f; if (!w || !f) return; p3Msg = '';
  const bad = m => { p3Msg = m; renderPanel(); }, [k, c] = (t.dataset.p3i || '0:0').split(':').map(Number); let v;
  if (f === 'show' || f === 'closed') v = t.checked;
  else if (f === 'kind') v = t.value;
  else if (f === 'name') { v = t.value.trim().slice(0, 40); if (!v) return bad('3D 스케치 이름이 비어 있습니다'); if (state.paths3.some(x => x !== w && x.name === v)) return bad('같은 이름의 3D 스케치가 이미 있습니다'); }
  else { const s = t.value.trim(); if (s === '' && f === 'pts' && c === 3) v = ''; else if (s === '' || (!isFinite(+s) && !isExpr(s))) return bad('숫자나 수식을 넣으세요'); else v = isFinite(+s) ? +s : s; }
  if ((f === 'pts' ? w.pts[k][c] : w[f]) === v) return;
  checkpoint(); if (f === 'pts') w.pts[k][c] = v; else w[f] = v;
  persist(); regen();
}
// 3D 화면: 보이는 경로(굽힘 넣은 선)와 점 번호 — 찍는 중이거나 피처가 고른 경로는 강조
const gP3 = new THREE.Group();
function rebuildP3() {
  disposeGroup(gP3);
  for (const w of state.paths3 || []) {
    const on = p3Pick === w.id || !!(editing && editing.feat.p3 === w.id); if (!w.show && !on) continue;
    const col = on ? T.accent : P3_COL; let P, V, cl = w.closed;
    try { ({ P, V } = p3Calc(w)); } catch (_) { cl = false; V = []; for (const q of w.pts) try { V.push(V3(...q.slice(0, 3).map(x => +exprValue(x)))); } catch (_) {} P = V; }
    if (P.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cl ? [...P, P[0]] : P), new THREE.LineBasicMaterial({ color: col, depthTest: !on, transparent: true, opacity: on ? 1 : 0.85 })); l.renderOrder = 11; gP3.add(l); }
    if (on) V.forEach((p, i) => {
      const r = Math.max(0.2, camera.position.distanceTo(p) * 0.005), s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); s.position.copy(p); s.renderOrder = 12; gP3.add(s);
      const sp = labelSprite(String(i + 1), col, r * 5); sp.position.copy(p).add(V3(0, 0, r * 4)); gP3.add(sp);
    });
  }
}

function prep(g) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  // 넓이가 0인 삼각형 제거 (불리언 연산의 광선 판정이 실패하는 원인)
  const a = g.attributes.position.array; let w = 0;
  for (let i = 0; i < a.length; i += 9) {
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const c2 = cx * cx + cy * cy + cz * cz; if (c2 < 1e-16) continue;
    // 바늘처럼 가는 조각(폭 0.00005 mm 미만)도 버림: 모양엔 영향이 없고, 불리언 결과의 삼각형 폭증을 막음
    const l2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2);
    if (c2 < 2.5e-9 * l2) continue;
    if (w !== i) for (let k = 0; k < 9; k++) a[w + k] = a[i + k];
    w += 9;
  }
  if (w !== a.length) g.setAttribute('position', new THREE.Float32BufferAttribute(a.slice(0, w), 3));
  g.clearGroups(); g.computeVertexNormals(); g.computeBoundingBox();
  return g;
}
function flipWinding(g) {
  const a = g.attributes.position.array;
  for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
  g.attributes.position.needsUpdate = true; g.computeVertexNormals(); return g;
}
function transformed(g, m) { const c = g.clone(); c.applyMatrix4(m); if (m.determinant() < 0) flipWinding(c); c.computeVertexNormals(); c.computeBoundingBox(); return c; }
const triCount = g => g.attributes.position.count / 3;

const EV = new Evaluator(); EV.useGroups = true; EV.attributes = ['position', 'normal'];
const CSG_MA = new THREE.MeshBasicMaterial(), CSG_MB = new THREE.MeshBasicMaterial(); // 결과 삼각형이 어느 쪽에서 왔는지 가리는 표시
const OPS = { join: ADDITION, cut: SUBTRACTION, intersect: INTERSECTION };
// 같은 평면에 놓인 면(예: 바디와 높이가 똑같은 구멍)은 CSG가 삼각형을 수만 개로 쪼개며 몇십 초씩 걸림
// → 도구를 중심 기준으로 아주 조금(축마다 ±CSG_EPS mm) 키워 면이 겹치지 않게 함 (치수 영향 0.001 mm)
const CSG_EPS = 1e-3;
function nudgeTool(g) {
  g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(V3()), s = bb.getSize(V3());
  const k = v => v > 1e-6 ? (v + 2 * CSG_EPS) / v : 1;
  const m = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeScale(k(s.x), k(s.y), k(s.z))).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
  const out = g.clone(); out.applyMatrix4(m); out.userData.nudge = m; return out;
}
function csg(ga, gb, op) {
  const ca = ga.clone(), nb = nudgeTool(gb); ca.clearGroups(); nb.clearGroups();
  const A = new Brush(ca, CSG_MA), B = new Brush(nb, CSG_MB);
  A.updateMatrixWorld(); B.updateMatrixWorld();
  return prep(unNudge(EV.evaluate(A, B, OPS[op]), nb, ga)); // 틈 꿰매기는 피처를 다 계산한 뒤 바디마다 한 번 (regen 끝 healedGeom)
}
// 키운 만큼 되돌리기: 키우기는 축마다 따로인 배율이라 축마다 정확히 되돌릴 수 있음
//  · 도구 쪽 삼각형의 꼭짓점은 모든 축을, 그 밖의 꼭짓점은 좌표값이 키운 도구의 좌표값과 정확히(1e-6) 같은 축만 되돌림
//  · 단, 좌표값이 바디의 축 평면 값(x = 20 같은)과 같으면 그 축은 그대로 (이음 점은 바디 면 위에 있어야 함)
// (예전 snapBack은 축마다 가까운(2.5e-3 안) 아무 좌표값으로 맞춰, 96각형처럼 좌표가 촘촘하면 엉뚱한 값으로 끌려가 틈이 생겼음)
function unNudge(r, nb, ga) {
  let g = r.geometry; if (g.index) g = g.toNonIndexed();
  const m = nb.userData.nudge; if (!m) { g.clearGroups(); return g; }
  const mats = Array.isArray(r.material) ? r.material : [r.material], a = g.attributes.position.array, n = a.length / 3, E = m.elements;
  // 도구 쪽 삼각형에 쓰인 자리(같은 좌표를 쓰는 바디 쪽 꼭짓점 포함)
  const SB = new Uint8Array(n), key = v => a[v * 3] + ',' + a[v * 3 + 1] + ',' + a[v * 3 + 2], KB = new Set();
  for (const gr of g.groups) if (mats[gr.materialIndex] === CSG_MB) for (let v = gr.start, e = Math.min(n, gr.start + gr.count); v < e; v++) KB.add(key(v));
  for (let v = 0; v < n; v++) if (KB.has(key(v))) SB[v] = 1;
  const sorted = (geo, k) => { const b = geo.attributes.position.array, l = []; for (let i = k; i < b.length; i += 3) l.push(b[i]); return Float64Array.from(l).sort(); };
  const has = (L, v) => { let lo = 0, hi = L.length - 1; if (hi < 0) return false; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (L[md] < v) lo = md; else hi = md; } return Math.abs(L[lo] - v) < 1e-6 || Math.abs(L[hi] - v) < 1e-6; };
  const LAs = [0, 1, 2].map(d => sorted(ga, d));
  // 바디 쪽에서 따로 계산한 이음 점(도구 꼭짓점과 좌표가 조금 다름)은 키운 도구 표면 위(1e-5 mm 안)에 있는지로 찾음
  let bvh = null; const cp = V3(), hit = {};
  for (let v = 0; v < n; v++) {
    if (SB[v] || [0, 1, 2].every(d => has(LAs[d], a[v * 3 + d]))) continue;
    if (!bvh) { const c = nb.clone(); c.deleteAttribute('normal'); bvh = new MeshBVH(c); }
    cp.fromArray(a, v * 3); const r = bvh.closestPointToPoint(cp, hit); if (r && r.distance < 1e-5) SB[v] = 1;
  }
  for (let d = 0; d < 3; d++) {
    const k = E[d * 5], t = E[12 + d]; if (Math.abs(k - 1) < 1e-15) continue; // 그 축은 키우지 않았음
    const LA = LAs[d], LB = sorted(nb, d);
    for (let v = 0; v < n; v++) {
      const x = a[v * 3 + d]; if (has(LA, x)) continue;
      if (SB[v] || has(LB, x)) a[v * 3 + d] = (x - t) / k;
    }
  }
  g.attributes.position.needsUpdate = true; g.clearGroups(); // 출처 표시(그룹)는 여기까지만 씀
  return g;
}
// ---- 불리언 메시 틈 메우기 (꿰매기)
// 불리언 결과는 한쪽 면은 한 변, 맞은편은 그 변 위에 꼭짓점이 더 있는 두 변(T자 이음)이거나, 0.001 mm쯤 어긋난 꼭짓점·가는 틈이 남아 닫힌 메시가 아님
// → ① 아주 가까운 꼭짓점 합치기 ② 열린 변 위에 놓인 다른 열린 꼭짓점에서 그 변의 삼각형을 쪼갬(T자 이음 꿰매기)
//   ③ 그래도 남은 열린 꼭짓점끼리 CSG 허용 오차 안이면 합침 ④ 남은 작은 구멍은 막음. 부피·모양은 그대로(꼭짓점을 새로 만들지 않음)
let healStats = { open0: 0, open: 0, split: 0, merged: 0, filled: 0 };
const healCache = new WeakMap(); // 계산 전 형상 → 꿰맨 형상 (바뀌지 않은 바디는 다시 꿰매지 않음)
function healedGeom(g) { if (!g || !g.attributes || !g.attributes.position) return g; let h = healCache.get(g); if (!h) { h = healMesh(g, { budget: 1500, maxOpen: 8 }); healCache.set(g, h); } return h; }
const openCache = new WeakMap();
function openEdgesOf(g) { // 바디 패널 "메시" 줄: 맞은편이 없는 변 수 (같은 자리 꼭짓점은 0.0001 mm 격자로 합쳐 셈)
  if (openCache.has(g)) return openCache.get(g);
  const a = g.attributes.position.array, m = new Map(), ids = new Map(), id = i => { const k = Math.round(a[i] * 1e4) + ',' + Math.round(a[i + 1] * 1e4) + ',' + Math.round(a[i + 2] * 1e4); let v = ids.get(k); if (v === undefined) ids.set(k, v = ids.size); return v; };
  const K = (u, v) => u * 4294967296 + v;
  for (let i = 0; i < a.length; i += 9) { const p = [id(i), id(i + 3), id(i + 6)]; for (let e = 0; e < 3; e++) { const k = K(p[e], p[(e + 1) % 3]); m.set(k, (m.get(k) || 0) + 1); } }
  let n = 0; for (const [k, c] of m) { const u = Math.floor(k / 4294967296), v = k - u * 4294967296; if ((m.get(K(v, u)) || 0) !== c) n++; }
  openCache.set(g, n); return n;
}
function healMesh(g, o = {}) {
  const a = g.attributes.position.array, nt0 = a.length / 9;
  if (!nt0 || nt0 > 400000) return g;
  g.computeBoundingBox(); const bb = g.boundingBox, s = bb.min.distanceTo(bb.max) || 1;
  const wt = Math.max(1e-6, s * 2e-7), ttol = Math.max(2e-5, s * 2e-6), gt = o.gap !== undefined ? o.gap : 2.5 * CSG_EPS;
  // ① 합치기 (격자 + 이웃 칸)
  let V = []; const grid = new Map(), I = new Int32Array(nt0 * 3), cell = wt * 4, ck = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0; // 칸 번호 해시 (겹쳐도 거리 검사로 걸러짐)
  for (let i = 0; i < nt0 * 3; i++) {
    const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2], cx = Math.round(x / cell), cy = Math.round(y / cell), cz = Math.round(z / cell);
    let id = -1;
    for (let dx = -1; dx <= 1 && id < 0; dx++) for (let dy = -1; dy <= 1 && id < 0; dy++) for (let dz = -1; dz <= 1 && id < 0; dz++) {
      const l = grid.get(ck(cx + dx, cy + dy, cz + dz)); if (!l) continue;
      for (const j of l) if (Math.abs(V[j * 3] - x) <= wt && Math.abs(V[j * 3 + 1] - y) <= wt && Math.abs(V[j * 3 + 2] - z) <= wt) { id = j; break; }
    }
    if (id < 0) { id = V.length / 3; V.push(x, y, z); const k = ck(cx, cy, cz), l = grid.get(k); if (l) l.push(id); else grid.set(k, [id]); }
    I[i] = id;
  }
  let T = [];
  for (let t = 0; t < nt0; t++) { const p = I[t * 3], q = I[t * 3 + 1], r = I[t * 3 + 2]; if (p !== q && q !== r && p !== r) T.push(p, q, r); }
  const K = (u, v) => u * 4294967296 + v;
  const boundary = () => {
    const m = new Map();
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const k = K(T[t + e], T[t + (e + 1) % 3]); const l = m.get(k); if (l) l.push(t); else m.set(k, [t]); }
    const B = [];
    for (const [k, l] of m) { const u = Math.floor(k / 4294967296), v = k - u * 4294967296, r = m.get(K(v, u)); if (!r || r.length < l.length) for (const t of (r ? l.slice(r.length) : l)) B.push(u, v, t); }
    return B;
  };
  const st = { open0: 0, open: 0, split: 0, merged: 0, filled: 0, dropped: 0 };
  let B = boundary(); st.open0 = B.length / 3;
  const nrm = (p, q, r) => { const ux = V[q * 3] - V[p * 3], uy = V[q * 3 + 1] - V[p * 3 + 1], uz = V[q * 3 + 2] - V[p * 3 + 2], vx = V[r * 3] - V[p * 3], vy = V[r * 3 + 1] - V[p * 3 + 1], vz = V[r * 3 + 2] - V[p * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const tkey = (p, q, r) => { const l = [p, q, r], m = l.indexOf(Math.min(p, q, r)); return l[m] + ',' + l[(m + 1) % 3] + ',' + l[(m + 2) % 3]; };
  const flat = (p, q, r) => { const ux = V[q * 3] - V[p * 3], uy = V[q * 3 + 1] - V[p * 3 + 1], uz = V[q * 3 + 2] - V[p * 3 + 2], vx = V[r * 3] - V[p * 3], vy = V[r * 3 + 1] - V[p * 3 + 1], vz = V[r * 3 + 2] - V[p * 3 + 2];
    return (uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2 < 1e-24; };
  const D2 = (p, q) => (V[p * 3] - V[q * 3]) ** 2 + (V[p * 3 + 1] - V[q * 3 + 1]) ** 2 + (V[p * 3 + 2] - V[q * 3 + 2]) ** 2;
  const t0 = performance.now(), late = () => performance.now() - t0 > (o.budget || 300); // 꿰매기는 한 번에 0.3초까지만 (넘으면 그때까지 꿰맨 것으로)
  for (let round = 0; round < 3 && B.length && !late(); round++) {
  for (let pass = 0; pass < 60 && B.length && !late(); pass++) {
    // ② T자 이음: 열린 꼭짓점 w가 열린 변 u→v 안쪽에 (거리 tt 안, 없으면 CSG 허용 오차 gt 안) 놓이면 그 변의 삼각형을 w에서 쪼갬
    const bv = [...new Set(B.filter((_, i) => i % 3 !== 2))].sort((p, q) => V[p * 3] - V[q * 3]), bx = bv.map(p => V[p * 3]);
    const lower = x => { let lo = 0, hi = bx.length; while (lo < hi) { const m = (lo + hi) >> 1; if (bx[m] < x) lo = m + 1; else hi = m; } return lo; };
    let cuts = [];
    for (const tt of gt > ttol ? [ttol, gt] : [ttol]) { cuts = tjCuts(tt); if (cuts.length) break; }
    function tjCuts(tt) {
    const used = new Set(), cuts = [];
    for (let i = 0; i < B.length; i += 3) {
      const u = B[i], v = B[i + 1], t = B[i + 2]; if (used.has(t)) continue;
      const ux = V[u * 3], uy = V[u * 3 + 1], uz = V[u * 3 + 2], dx = V[v * 3] - ux, dy = V[v * 3 + 1] - uy, dz = V[v * 3 + 2] - uz, L2 = dx * dx + dy * dy + dz * dz;
      if (L2 < 1e-24) continue;
      const hits = [];
      for (let j = lower(Math.min(ux, ux + dx) - tt); j < bv.length && bx[j] <= Math.max(ux, ux + dx) + tt; j++) {
        const w = bv[j]; if (w === u || w === v) continue;
        const qx = V[w * 3] - ux, qy = V[w * 3 + 1] - uy, qz = V[w * 3 + 2] - uz, k = (qx * dx + qy * dy + qz * dz) / L2;
        if (k <= 1e-9 || k >= 1 - 1e-9) continue;
        if ((qx - k * dx) ** 2 + (qy - k * dy) ** 2 + (qz - k * dz) ** 2 > tt * tt) continue;
        hits.push([k, w]);
      }
      if (!hits.length) continue;
      hits.sort((p, q) => p[0] - q[0]);
      // 쪼갠 조각이 원래 삼각형과 반대로 뒤집히면 원래 삼각형이 틈보다 가는 바늘 조각임
      const tri = [T[t], T[t + 1], T[t + 2]], c = tri[(tri.indexOf(u) + 2) % 3], n0 = nrm(u, v, c), chain = [u, ...hits.map(h => h[1]), v];
      let ok = true; for (let j = 0; j + 1 < chain.length && ok; j++) { const n1 = nrm(chain[j], chain[j + 1], c); if (n1[0] * n0[0] + n1[1] * n0[1] + n1[2] * n0[2] <= 0) ok = false; }
      used.add(t); cuts.push(t, u, v, ok ? hits.map(h => h[1]) : null); // 뒤집히면 바늘 삼각형 → 지우고 다음 차례에 이웃을 꿰맴
    }
    return cuts;
    }
    if (cuts.length) {
      const add = [], kill = new Set();
      for (let i = 0; i < cuts.length; i += 4) {
        const t = cuts[i], u = cuts[i + 1], v = cuts[i + 2], ws = cuts[i + 3], tri = [T[t], T[t + 1], T[t + 2]], e = tri.indexOf(u), c = tri[(e + 2) % 3];
        kill.add(t); if (!ws) { st.dropped++; continue; }
        const chain = [u, ...ws, v]; for (let j = 0; j + 1 < chain.length; j++) add.push(chain[j], chain[j + 1], c);
        st.split += ws.length;
      }
      // 쪼갠 조각이 이미 있는 삼각형과 같으면(겹쳐 덮은 삼각형이었음) 넣지 않음, 넓이 없는 조각도 버림
      const N = [], have = new Set();
      for (let t = 0; t < T.length; t += 3) if (!kill.has(t)) { N.push(T[t], T[t + 1], T[t + 2]); have.add(tkey(T[t], T[t + 1], T[t + 2])); }
      for (let j = 0; j < add.length; j += 3) { const k = tkey(add[j], add[j + 1], add[j + 2]); if (have.has(k) || flat(add[j], add[j + 1], add[j + 2])) continue; have.add(k); N.push(add[j], add[j + 1], add[j + 2]); }
      T = N; B = boundary(); continue;
    }
    // ③ 남은 열린 꼭짓점끼리 아주 가까우면 합침 (불리언이 남긴 0.001 mm 단차)
    if (gt > 0) {
      const par = new Map(), find = p => { while (par.has(p)) p = par.get(p); return p; };
      for (let i = 0; i < bv.length; i++) for (let j = i + 1; j < bv.length && bx[j] - bx[i] <= gt; j++) {
        const p = find(bv[i]), q = find(bv[j]); if (p === q || D2(p, q) > gt * gt) continue;
        par.set(Math.max(p, q), Math.min(p, q)); st.merged++;
      }
      if (par.size) {
        const N = []; for (let t = 0; t < T.length; t += 3) { const p = find(T[t]), q = find(T[t + 1]), r = find(T[t + 2]); if (p !== q && q !== r && p !== r) N.push(p, q, r); }
        // 합친 뒤 같은 삼각형이 앞뒤로 겹치면(넓이 없는 쌍) 둘 다 버림
        const seen = new Set(); for (let t = 0; t < N.length; t += 3) seen.add(tkey(N[t], N[t + 1], N[t + 2]));
        const M = [], put = new Set(); for (let t = 0; t < N.length; t += 3) { const k = tkey(N[t], N[t + 1], N[t + 2]); if (seen.has(tkey(N[t], N[t + 2], N[t + 1])) || put.has(k)) continue; put.add(k); M.push(N[t], N[t + 1], N[t + 2]); }
        T = M; B = boundary(); continue;
      }
    }
    break;
  }
  // ④ 남은 틈: 가는 것(평균 폭이 허용 오차의 4배 이하)만 막음 — 넓은 구멍은 원래 열린 입력이므로 그대로
  if (o.fill !== false) {
    const r = fillHoles(new Float32Array(V), new Uint32Array(T), 4 * Math.max(gt, ttol));
    if (r.filled) { V = Array.from(r.v); T = Array.from(r.i); st.filled += r.filled; B = boundary(); } else break;
  } else break;
  }
  // ⑤ 쌍둥이 꼭짓점 합치기: 꿰맨 자리에 0.001 mm 떨어져 남은 꼭짓점 쌍(허용 오차 안)을 하나로 → 바늘 삼각형이 사라짐 (구배 등 꼭짓점을 옮기는 피처가 안정)
  if (gt > 0 && o.collapse !== false) {
    const par = new Map(), find = p => { while (par.has(p)) p = par.get(p); return p; };
    const used = [...new Set(T)].sort((p, q) => V[p * 3] - V[q * 3]);
    for (let i = 0; i < used.length; i++) for (let j = i + 1; j < used.length && V[used[j] * 3] - V[used[i] * 3] < gt; j++) {
      const p = find(used[i]), q = find(used[j]); if (p !== q && D2(used[i], used[j]) < gt * gt) { par.set(Math.max(p, q), Math.min(p, q)); st.collapsed = (st.collapsed || 0) + 1; }
    }
    if (par.size) {
      const N = []; for (let t = 0; t < T.length; t += 3) { const p = find(T[t]), q = find(T[t + 1]), r = find(T[t + 2]); if (p !== q && q !== r && p !== r) N.push(p, q, r); }
      const seen = new Set(); for (let t = 0; t < N.length; t += 3) seen.add(tkey(N[t], N[t + 1], N[t + 2]));
      const M = [], put = new Set(); for (let t = 0; t < N.length; t += 3) { const k = tkey(N[t], N[t + 1], N[t + 2]); if (seen.has(tkey(N[t], N[t + 2], N[t + 1])) || put.has(k)) continue; put.add(k); M.push(N[t], N[t + 1], N[t + 2]); }
      T = M; B = boundary();
    }
  }
  // ⑥ 뒤집힌 바늘 삼각형 바로잡기: 이웃과 법선이 반대인 가는 삼각형은 맞닿은 변을 뒤집어(모서리 뒤집기) 둘 다 바른 방향으로 — 경계 변은 그대로라 닫힘 유지
  for (let it = 0; it < 4 && o.flip !== false; it++) {
    const em = new Map(); for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) em.set(K(T[t + e], T[t + (e + 1) % 3]), t);
    const dead = new Set(); let fl = 0;
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], len = p => Math.hypot(p[0], p[1], p[2]);
    for (let t = 0; t < T.length; t += 3) {
      if (dead.has(t)) continue; const nt = nrm(T[t], T[t + 1], T[t + 2]), at = len(nt);
      for (let e = 0; e < 3 && !dead.has(t); e++) {
        const u = T[t + e], v = T[t + (e + 1) % 3], c = T[t + (e + 2) % 3], t2 = em.get(K(v, u)); if (t2 === undefined || t2 === t || dead.has(t2)) continue;
        const n2 = nrm(T[t2], T[t2 + 1], T[t2 + 2]), a2 = len(n2); if (dot(nt, n2) >= -0.5 * at * a2 || at > a2 * 0.25) continue; // 거의 반대로 접힌 것만 (벽과 윗면처럼 직각인 이웃은 그대로)
        const j = [T[t2], T[t2 + 1], T[t2 + 2]], d = j[(j.indexOf(v) + 2) % 3];
        if (d === c) continue;
        const nA = nrm(u, d, c), nB = nrm(d, v, c); if (dot(nA, n2) <= 0 || dot(nB, n2) <= 0) continue;
        T[t] = u; T[t + 1] = d; T[t + 2] = c; T[t2] = d; T[t2 + 1] = v; T[t2 + 2] = c; dead.add(t); dead.add(t2); fl++;
      }
    }
    st.flipped = (st.flipped || 0) + fl; if (!fl) break;
  }
  st.open = B.length / 3; healStats = st;
  if (!st.open0) return g;
  if (st.open > st.open0 || st.open > (o.maxOpen ?? Infinity)) { st.rejected = true; st.open = st.open0; return g; } // 다 꿰매지 못하고 많이 남음 → 그대로 (남은 구멍 자리 때문에 부피가 오히려 어긋남)
  const out = new Float32Array(T.length * 3);
  for (let i = 0; i < T.length; i++) { out[i * 3] = V[T[i] * 3]; out[i * 3 + 1] = V[T[i] * 3 + 1]; out[i * 3 + 2] = V[T[i] * 3 + 2]; }
  const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  // 안전 검사: 열린 변이 늘었거나, 다 꿰매지 못하고 많이(maxOpen 넘게) 남았거나(남은 구멍 자리 때문에 부피가 오히려 어긋남), 부피가 틈 크기로 설명할 수 없을 만큼 바뀌면 꿰매기 전 그대로 씀
  const m0 = massProps(g), m1 = massProps(h);
  if (st.open > st.open0 || st.open > (o.maxOpen ?? Infinity) || Math.abs(m1.V - m0.V) > 1e-4 * Math.abs(m0.V) + 0.5 * 2.5 * CSG_EPS * m0.A) { // 열린 메시의 부피는 원래 조금 부정확 → 큰 어긋남만 잡음
    h.dispose(); st.rejected = true;
    if (gt > 0 && st.open <= st.open0 && st.open <= (o.maxOpen ?? Infinity)) { const r = healMesh(g, { ...o, gap: 0 }); if (!healStats.rejected) return r; } // 부피가 문제면 좁은 허용 오차로만 다시 (다 꿰매지 못한 거라면 좁혀도 마찬가지라 건너뜀)
    st.open = st.open0; healStats = st; return g;
  }
  h.computeVertexNormals(); h.computeBoundingBox();
  return h;
}

function revolveGeom(regs, axis, angleDeg) {
  const ang = Math.min(360, Math.abs(+angleDeg || 0)) * DEG;
  if (ang < 1e-6) throw new Error('각도는 0보다 커야 합니다');
  const full = Math.abs(ang - TAU) < 1e-9, steps = Math.max(6, Math.ceil(96 * ang / TAU));
  const { o, d } = axis, perp = V2(-d.y, d.x);
  let pos = false, neg = false;
  const rel = p => { const q = p.clone().sub(o); const u = q.dot(perp); if (u > 1e-7) pos = true; if (u < -1e-7) neg = true; return V2(Math.abs(u), q.dot(d)); };
  const conv = regs.map(r => ({ outer: r.outer.map(rel), holes: r.holes.map(h => h.map(rel)) }));
  if (pos && neg) throw new Error('프로파일이 회전축을 가로지릅니다 — 축 한쪽에만 있어야 합니다');
  const sg = neg ? -1 : 1, n = V2(perp.x * sg, perp.y * sg);
  const map = (p, phi) => V3(o.x + d.x * p.y + n.x * p.x * Math.cos(phi), o.y + d.y * p.y + n.y * p.x * Math.cos(phi), p.x * Math.sin(phi));
  const radial = phi => V3(n.x * Math.cos(phi), n.y * Math.cos(phi), Math.sin(phi)), d3 = V3(d.x, d.y, 0);
  const out = [], ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const tri = (a, b, c, expect) => {
    ab.subVectors(b, a); ac.subVectors(c, a); const nr = ab.clone().cross(ac);
    if (nr.lengthSq() < 1e-18) return;
    if (nr.dot(expect) < 0) [b, c] = [c, b];
    out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (const r of conv) {
    const outer = r.outer.slice(); if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
    const holes = r.holes.map(h => { const hh = h.slice(); if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); return hh; });
    for (const L of [outer, ...holes]) {
      for (let i = 0; i < L.length; i++) {
        const a = L[i], b = L[(i + 1) % L.length], ex = b.x - a.x, ey = b.y - a.y;
        for (let j = 0; j < steps; j++) {
          const p0 = ang * j / steps, p1 = ang * (j + 1) / steps, pm = (p0 + p1) / 2;
          const expect = radial(pm).multiplyScalar(ey).add(d3.clone().multiplyScalar(-ex));
          const A = map(a, p0), B = map(b, p0), C = map(b, p1), Dd = map(a, p1);
          tri(A, B, C, expect); tri(A, C, Dd, expect);
        }
      }
    }
    if (!full) {
      const faces = THREE.ShapeUtils.triangulateShape(outer, holes), all = [outer, ...holes].flat();
      const e0 = V3(0, 0, -1), e1 = V3(-n.x * Math.sin(ang), -n.y * Math.sin(ang), Math.cos(ang));
      for (const [i, j, k] of faces) {
        tri(map(all[i], 0), map(all[j], 0), map(all[k], 0), e0);
        tri(map(all[i], ang), map(all[j], ang), map(all[k], ang), e1);
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
function axisOf(f, ents) {
  if (f.axis === 'X') return { o: V2(0, 0), d: V2(1, 0) };
  if (f.axis === 'Y') return { o: V2(0, 0), d: V2(0, 1) };
  const id = +String(f.axis).slice(1), e = ents.find(x => x.id === id && x.type === 'line');
  if (!e) throw new Error('회전축으로 고른 선이 스케치에 없습니다');
  const d = V2(e.b.x - e.a.x, e.b.y - e.a.y); if (d.length() < 1e-9) throw new Error('회전축 선의 길이가 0입니다');
  return { o: V2(e.a.x, e.a.y), d: d.normalize() };
}

// ---------------------------------------------------------------- 스윕·로프트
const PATH_LABEL = { line: '선', arc: '원호', pline: '폴리선', spline: '스플라인', circle: '원', rect: '사각형' };
// 스케치 객체 → 경로 점열 (닫힌 도형은 닫힌 경로)
function pathEntPts(e) {
  const v = p => V2(p.x, p.y);
  switch (e.type) {
    case 'line': return { pts: [v(e.a), v(e.b)], closed: false };
    case 'arc': return { pts: sampleArc(e), closed: false };
    case 'pline': return e.pts.length > 1 ? { pts: D.plinePts(e).map(v), closed: !!e.closed && e.pts.length > 2 } : null;
    case 'spline': return e.pts.length > 1 ? { pts: D.splinePts(e).map(v), closed: !!e.closed && e.pts.length > 2 } : null;
    case 'circle': return { pts: circlePts(e), closed: true };
    case 'rect': return { pts: rectPts(e), closed: true };
  }
  return null;
}
function pathCandidates(ents) {
  const out = [];
  for (const e of ents) {
    if (D.layerVisible && !D.layerVisible(e)) continue;
    const p = pathEntPts(e); if (!p) continue;
    let len = 0; for (let i = 0; i < p.pts.length - (p.closed ? 0 : 1); i++) len += p.pts[i].distanceTo(p.pts[(i + 1) % p.pts.length]);
    if (len > 1e-6) out.push({ id: String(e.id), label: `${PATH_LABEL[e.type]} #${e.id}`, pts: p.pts, closed: p.closed, len });
  }
  return out;
}
// 패턴: 복사본 행렬 목록 (num 1 = 원본, 단위 행렬). rect = X·Y·Z 격자, circ = 축 둘레, path = 스케치 선을 따라
const PAT_AXES = ['z', 'x', 'y', 'custom', 'edge'];
// 패턴 방향·축으로 쓰는 바디 모서리 = [점 x,y,z, 방향 x,y,z] (원형 모서리는 [중심, 축])
// ---------------------------------------------------------------- 어셈블리 맞춤 (mate)
// fa = 움직일 바디의 면, fb = 기준 바디의 면: [점 x,y,z, 방향 x,y,z] (면 = 면 위의 점 + 바깥 법선, 축 = 축 위의 점 + 축 방향)
// 또는 바디 bbox의 면 이름 '+x'|'-x'|'+y'|'-y'|'+z'|'-z' (스크립트용 — 그 면 가운데 + 바깥 법선)
const MATE_SIDES = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
const MATE_KINDS = ['face', 'align', 'axis'];
const mateLine = a => typeof a === 'string' ? (MATE_SIDES[a.toLowerCase()] ? a.toLowerCase() : null) : patLine(a);
function mateRef(a, g) {
  if (typeof a !== 'string') return a;
  const d = MATE_SIDES[a]; g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(V3()), ax = d[0] ? 'x' : d[1] ? 'y' : 'z';
  c[ax] = d[0] + d[1] + d[2] > 0 ? bb.max[ax] : bb.min[ax];
  return [c.x, c.y, c.z, ...d];
}
function mateMatrix(f, ga, gb) {
  const A = mateLine(f.fa), B = mateLine(f.fb);
  if (!A) throw new Error(f.kind === 'axis' ? '움직일 바디의 축(원통 면)을 고르세요' : '움직일 바디의 면을 고르세요');
  if (!B) throw new Error(f.kind === 'axis' ? '기준 바디의 축(원통 면)을 고르세요' : '기준 바디의 면을 고르세요');
  const a = mateRef(A, ga), b = mateRef(B, gb);
  const pa = V3(a[0], a[1], a[2]), na = V3(a[3], a[4], a[5]).normalize(), pb = V3(b[0], b[1], b[2]), nb = V3(b[3], b[4], b[5]).normalize();
  const want = f.kind === 'face' || (f.kind === 'axis' && na.dot(nb) < -1e-9) ? nb.clone().negate() : nb.clone(); if (f.flip) want.negate(); // 축은 방향 부호가 임의라 덜 도는 쪽
  const q = new THREE.Quaternion().setFromUnitVectors(na, want), rot = (+f.rot || 0) * DEG;
  if (rot) q.premultiply(new THREE.Quaternion().setFromAxisAngle(want, rot));
  // 움직일 면의 점(pa)을 중심으로 돌린 뒤, 면이면 기준 면의 법선 방향으로만, 축이면 기준 축 위로 옮김 (나머지 위치는 그대로)
  const m = new THREE.Matrix4().makeTranslation(pa.x, pa.y, pa.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-pa.x, -pa.y, -pa.z));
  const gap = +f.gap || 0, w = V3().subVectors(pb, pa);
  const t = f.kind === 'axis' ? w.clone().addScaledVector(nb, -w.dot(nb)).addScaledVector(nb, gap) : nb.clone().multiplyScalar(w.dot(nb) + gap);
  return new THREE.Matrix4().makeTranslation(t.x, t.y, t.z).multiply(m);
}
function mateInfoText() {
  const md = mateDraft; if (!md || !editing || errors[editing.feat.id]) return '';
  md.base.computeBoundingBox(); const c = md.base.boundingBox.getCenter(V3()), d = c.clone().applyMatrix4(md.m).sub(c);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(md.m)), ang = 2 * Math.acos(Math.min(1, Math.abs(q.w))) / DEG;
  const r = v => fmt(+v.toFixed(3));
  return `바디 가운데를 (${r(d.x)}, ${r(d.y)}, ${r(d.z)}) 옮김 · 거리 ${r(d.length())} · 회전 ${fmt(+ang.toFixed(2))}°`;
}
function mateClick() {
  const f = editing.feat, hit = ray.intersectObjects(mateMeshes, false)[0]; if (!hit) return;
  const id = hit.object.userData.mate, g = hit.object.geometry, inv = hit.object.matrixWorld.clone().invert();
  const L = patFaceLine(g, { point: hit.point.clone().applyMatrix4(inv), face: hit.face, faceIndex: hit.faceIndex }, f.kind === 'axis');
  if (typeof L === 'string') { flash(f.kind === 'axis' ? L : '평평한 면을 고르세요 — 면 맞붙이기·정렬은 평평한 면끼리 맞춥니다 (원통은 "축 맞춤")'); return; }
  if (id === f.body) f.fa = L;
  else if (id === f.ref) f.fb = L;
  else if (!mateLine(f.fa)) { f.body = id; f.fa = L; }
  else { f.ref = id; f.fb = L; }
  regen(); renderDialog();
}
// ---------------------------------------------------------------- 조립 관절 (mate.joint): 회전 관절 = rot(°), 직선 관절 = gap(mm)를 [jmin, jmax] 안에서 움직임
const JOINT_KINDS = ['none', 'rev', 'slide'];
const jointKey = f => f.joint === 'rev' ? 'rot' : 'gap';
const jointList = () => activeList().filter(f => f.type === 'mate' && f.joint && f.joint !== 'none' && !f.suppressed);
const VAR_ONLY = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*$/;
// 관절 범위 [lo, hi] (수식이면 계산) — 잘못되면 null
function jointRange(f) { try { const a = exprValue(f.jmin), b = exprValue(f.jmax); return isFinite(a) && isFinite(b) && b > a ? [a, b] : null; } catch (_) { return null; } }
function jointNow(f) { try { return jointEff(f); } catch (_) { return NaN; } }
// 연동: 관절 값 = 앞 관절(jlink)의 값 × jratio + joff (기어비·랙과 피니언). 연동할 관절은 이 피처보다 앞에 있어야 함 (순환 없음)
function jointDriver(f) {
  const L = featureList(), g = L.find(x => String(x.id) === String(f.jlink));
  if (!g || g.id === f.id || g.type !== 'mate' || !g.joint || g.joint === 'none') throw new Error('연동할 관절이 없습니다 — "연동" 칸에서 다시 고르세요');
  const i = L.findIndex(x => x.id === f.id); if (i >= 0 && L.indexOf(g) > i) throw new Error('연동할 관절은 이 피처보다 앞에 있어야 합니다');
  if (g.suppressed) throw new Error('연동할 관절이 꺼져 있습니다');
  return g;
}
function jointEff(f, d = 0) {
  if (!f.jlink || !f.joint || f.joint === 'none' || d > 40) return exprValue(f[jointKey(f)]);
  const g = jointDriver(f); let a, b;
  try { a = exprValue(f.jratio); } catch (e) { throw new Error(`연동 비율 = ${f.jratio} — ${e.message}`); }
  try { b = exprValue(f.joff); } catch (e) { throw new Error(`더할 값 = ${f.joff} — ${e.message}`); }
  const v = jointEff(g, d + 1); if (!isFinite(v)) throw new Error('연동할 관절 값을 계산할 수 없습니다');
  return a * v + b;
}
const jointLinkText = f => { const g = featureList().find(x => String(x.id) === String(f.jlink)); return g ? `${featChip(g)} × ${f.jratio}${+f.joff ? ` ${String(f.joff).trim().startsWith('-') ? '−' : '+'} ${String(f.joff).trim().replace(/^-/, '')}` : ''}` : '—'; };
const jointCands = f => { const L = featureList(), i = L.findIndex(x => x.id === f.id); return (i < 0 ? L : L.slice(0, i)).filter(x => x.type === 'mate' && x.joint && x.joint !== 'none' && x.id !== f.id); };
// 관절 값 정하기: 칸이 변수 이름 하나면 그 변수를 바꾸고(변수 표와 연결), 수식이면 숫자로 바꿈
function jointSet(f, v) {
  const k = jointKey(f), s = f[k], m = typeof s === 'string' && VAR_ONLY.exec(s);
  v = +(+v).toFixed(6);
  if (m && state.vars && m[1] in state.vars) { state.vars = { ...state.vars, [m[1]]: String(v) }; return 'var'; }
  f[k] = v; return 'num';
}
// 한 프레임: 모델만 다시 계산하고 장면을 그림 (패널은 그대로 — 슬라이더를 끄는 중이라)
function jointFrame() {
  buildModel();
  if (clash && Object.entries(clash.geoms).some(([id, g]) => !findBody(id) || findBody(id).geom !== g)) clash = null;
  rebuildScene(); renderTimeline();
  for (const el of panel.querySelectorAll('[data-jr]')) { const g = state.features.find(x => String(x.id) === el.dataset.jr); if (!g) continue; const v = jointNow(g); if (isFinite(v) && document.activeElement !== el) el.value = v; }
  for (const o of panel.querySelectorAll('[data-jv]')) { const g = state.features.find(x => String(x.id) === o.dataset.jv); if (g) o.textContent = jointVal(g, jointNow(g)); }
}
const jointVal = (f, v) => isFinite(v) ? (f.joint === 'rev' ? `${fmt(+v.toFixed(2))}°` : `${fmt(+v.toFixed(3))} mm`) : '—';
let joint = { play: null, msg: '', scan: null, stopHit: false }; // play = {fid('all'|피처 id), tr:[…], t0, raf, base, keep}, scan = {fid, html}, msg = 간섭에서 멈춘 안내(HTML)
// 재생 전 칸 값(수식 그대로)과 변수 표를 기억 — 멈추면 그대로 되돌림
const jointKeepOf = list => ({ vals: list.map(f => [f, jointKey(f), f[jointKey(f)]]), vars: state.vars });
const jointRestore = k => { for (const [f, key, v] of k.vals) f[key] = v; state.vars = k.vars; };
function jointStop(save = true) {
  const p = joint.play; if (!p) return; cancelAnimationFrame(p.raf); joint.play = null;
  if (save) { jointRestore(p.keep); buildModel(); } // 재생은 보기만 — 처음 값으로 돌아감
  persist(); regen();
}
// 간섭 검사용 쌍 키 (재생을 시작할 때 이미 겹쳐 있던 쌍 — 핀과 구멍 등 — 은 건너뜀)
const jointPairKey = p => [p.a, p.b].sort().join('|');
function jointHits(base) {
  const pool = clashPool(bodies); if (pool.length < 2) return { c: null, hits: [] };
  const c = clashCompute(pool), hits = c.pairs.filter(p => !(base && base.has(jointPairKey(p))) && p.V > 0.01);
  return { c, hits };
}
// 재생: 지금 값 → 최대 → 최소 → 지금 값 (한 바퀴 3초, 4바퀴). fid = 'all'이면 연동되지 않은 관절을 모두 함께 (연동된 관절은 따라 움직임)
function jointPlay(fid) {
  if (joint.play) { const same = joint.play.fid === fid; jointStop(); if (same) return; }
  const list = fid === 'all' ? jointList().filter(f => !f.jlink) : [state.features.find(x => x.id === fid)].filter(Boolean);
  if (!list.length) { flash('움직일 관절이 없습니다 — 연동되지 않은 관절이 하나는 있어야 합니다'); return; }
  const tr = [];
  for (const f of list) {
    if (f.jlink) { flash('연동된 관절은 앞 관절을 움직이면 따라 움직입니다'); return; }
    const R = jointRange(f); if (!R) { flash('관절 범위가 잘못되었습니다 — 최소가 최대보다 작아야 합니다'); return; }
    const from = jointNow(f), v0 = isFinite(from) ? Math.min(R[1], Math.max(R[0], from)) : R[0], segs = [R[1] - v0, R[1] - R[0], v0 - R[0]];
    tr.push({ f, v0, seq: [v0, R[1], R[0], v0], segs, tot: segs.reduce((x, y) => x + y, 0) || 1 });
  }
  joint.msg = ''; joint.scan = null;
  if (clash) { clash.pairs.forEach(p => p.geom.dispose()); clash = null; }
  let base = null;
  if (joint.stopHit) { const h = jointHits(null); base = new Set(h.hits.map(jointPairKey)); if (h.c) h.c.pairs.forEach(p => p.geom.dispose()); }
  joint.play = { fid, tr, t0: performance.now(), raf: 0, base, keep: jointKeepOf(jointList()) };
  const dur = 3000, laps = 4;
  const step = now => {
    const P = joint.play; if (!P || P.fid !== fid) return;
    if (editing || tr.some(t => !state.features.includes(t.f))) { joint.play = null; renderPanel(); return; }
    const t0 = (now - P.t0) / dur; if (t0 >= laps) { jointStop(); return; }
    for (const q of tr) {
      let t = (t0 % 1) * q.tot, v = q.v0;
      for (let i = 0; i < 3; i++) { if (t <= q.segs[i] || i === 2) { const u = q.segs[i] ? Math.min(1, t / q.segs[i]) : 1, e = u * u * (3 - 2 * u); v = q.seq[i] + (q.seq[i + 1] - q.seq[i]) * e; break; } t -= q.segs[i]; }
      jointSet(q.f, v);
    }
    jointFrame();
    if (P.base) { const h = jointHits(P.base); if (h.hits.length) { jointHalt(h); return; } if (h.c) h.c.pairs.forEach(p => p.geom.dispose()); }
    P.raf = requestAnimationFrame(step);
  };
  renderPanel(); joint.play.raf = requestAnimationFrame(step);
}
// 간섭이 생긴 자리에서 멈춤: 그 자리 그대로 두고 겹친 곳을 빨갛게 (실행 취소 = 재생 전 값)
function jointHalt(h) {
  const P = joint.play; cancelAnimationFrame(P.raf); joint.play = null;
  const cur = jointKeepOf(jointList()); jointRestore(P.keep); checkpoint(); jointRestore(cur);
  const keepPairs = new Set(h.hits); h.c.pairs.forEach(p => { if (!keepPairs.has(p)) p.geom.dispose(); });
  clash = { ...h.c, pairs: h.hits, near: [], contact: [] };
  const vals = jointList().map(f => `${esc(featChip(f))} <b>${jointVal(f, jointNow(f))}</b>`).join(' · ');
  joint.msg = `<span>간섭이 생겨 멈췄습니다:</span> ${h.hits.map(p => `<span translate="no">${esc(p.an)}</span> ↔ <span translate="no">${esc(p.bn)}</span> ${fmt(+p.V.toFixed(2))} mm³`).join(', ')} · ${vals} <span>(실행 취소 = 재생 전 자리)</span>`;
  persist(); regen(); flash('간섭이 생겨 멈췄습니다');
}
// 모델 상태를 잠깐 바꿔 계산하고 되돌림 (훑기·위치 표 공용)
function jointWithSaved(fn) {
  const keep = jointKeepOf(jointList());
  const save = { regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo }, lf = new Map(liveFace), ho = new Map(holderOf);
  try { return fn(save.memo); }
  finally {
    jointRestore(keep);
    ({ regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo } = save); liveFace.clear(); lf.forEach((v, k) => liveFace.set(k, v)); holderOf.clear(); ho.forEach((v, k) => holderOf.set(k, v));
  }
}
// 위치 표: 연동되지 않은 관절을 모두 최소 → 최대로 함께 n등분해 움직이며 관절 값·바디 가운데·간섭 부피를 기록
function jointTable(n = 24) {
  if (editing) return { err: '피처 편집을 끝낸 뒤 계산하세요' };
  const all = jointList(), drv = all.filter(f => !f.jlink); if (!all.length) return { err: '관절이 없습니다' };
  if (!drv.length) return { err: '움직일 관절이 없습니다 — 연동되지 않은 관절이 하나는 있어야 합니다' };
  const Rs = drv.map(jointRange); if (Rs.some(R => !R)) return { err: '관절 범위가 잘못되었습니다 — 최소가 최대보다 작아야 합니다' };
  const rows = [];
  jointWithSaved(m0 => {
    for (let i = 0; i <= n; i++) {
      drv.forEach((f, j) => jointSet(f, Rs[j][0] + (Rs[j][1] - Rs[j][0]) * i / n)); memo = m0; buildModel();
      const vals = all.map(f => jointNow(f)), err = all.map(f => errors[f.id]).find(Boolean) || '';
      const pos = bodies.filter(b => !isHole(b)).map(b => { b.geom.computeBoundingBox(); const c = b.geom.boundingBox.getCenter(V3()); return { id: b.id, name: b.name, c: [c.x, c.y, c.z] }; });
      const h = jointHits(null); const ov = h.hits.map(p => ({ a: p.a, b: p.b, an: p.an, bn: p.bn, V: p.V })); if (h.c) h.c.pairs.forEach(p => p.geom.dispose());
      rows.push({ i, vals, pos, ov, err });
    }
  });
  return { rows, joints: all, n };
}
function jointCSV(t) {
  const q = v => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v, num = v => isFinite(v) ? String(+v.toFixed(6)) : '';
  const names = []; for (const r of t.rows) for (const p of r.pos) if (!names.some(x => x.id === p.id)) names.push(p);
  const tn = x => window.DLi18n && DLi18n.tr ? DLi18n.tr(x) : x, head = ['step', ...t.joints.map(f => `${tn(featChip(f))} (${f.joint === 'rev' ? 'deg' : 'mm'})`), ...names.flatMap(b => ['x', 'y', 'z'].map(a => `${b.name} ${a}`)), 'overlap (mm3)', 'error'];
  const lines = [head.map(q).join(',')];
  for (const r of t.rows) {
    const pm = new Map(r.pos.map(p => [p.id, p.c]));
    lines.push([String(r.i), ...r.vals.map(num), ...names.flatMap(b => (pm.get(b.id) || [NaN, NaN, NaN]).map(num)), num(r.ov.reduce((s, o) => s + o.V, 0)), q(r.err)].join(','));
  }
  return lines.join('\n') + '\n';
}
// 범위 훑기: 관절을 n등분한 자리마다 움직인 바디와 다른 바디의 간섭(겹친 부피)을 계산 — 화면 상태는 되돌림
function jointSweep(fid, n = 12) {
  const f = state.features.find(x => x.id === fid); if (!f) return { err: '관절이 없습니다' };
  if (editing) return { err: '피처 편집을 끝낸 뒤 훑어 보세요' };
  if (f.jlink) return { err: '연동된 관절은 앞 관절을 훑으세요' };
  const R = jointRange(f); if (!R) return { err: '관절 범위가 잘못되었습니다 — 최소가 최대보다 작아야 합니다' };
  const rows = [];
  jointWithSaved(m0 => {
    for (let i = 0; i <= n; i++) {
      const v = R[0] + (R[1] - R[0]) * i / n; jointSet(f, v); memo = m0; buildModel();
      if (errors[f.id]) { rows.push({ v, err: errors[f.id] }); continue; }
      const mid = f.body, mb = findBody(mid), pool = mb ? clashPool(bodies) : []; if (!mb || pool.length < 2 || !pool.includes(mb)) { rows.push({ v, hits: [] }); continue; }
      const c = clashCompute(pool), hits = c.pairs.filter(p => p.a === mid || p.b === mid).map(p => ({ other: p.a === mid ? p.b : p.a, name: p.a === mid ? p.bn : p.an, V: p.V }));
      c.pairs.forEach(p => p.geom.dispose()); rows.push({ v, hits });
    }
  });
  return { rows, R };
}
function jointSweepHTML(s, f) { // 바디 이름은 사용자 글이라 번역하지 않음
  if (s.err) return `<span>${esc(s.err)}</span>`;
  const bad = s.rows.filter(r => r.hits && r.hits.length), er = s.rows.filter(r => r.err), sp = t => `<span>${esc(t)}</span>`;
  if (!bad.length && !er.length) return sp(`${s.rows.length}곳 모두 간섭 없음`) + ` (${jointVal(f, s.R[0])} ~ ${jointVal(f, s.R[1])})`;
  let h = bad.length ? sp(`간섭 ${bad.length}곳 / ${s.rows.length}곳:`) + ' ' + bad.map(r => `<b>${jointVal(f, r.v)}</b> (${r.hits.map(q => `<span translate="no">${esc(q.name)}</span> ${fmt(+q.V.toFixed(2))} mm³`).join(', ')})`).join(' · ') : sp(`${s.rows.length - er.length}곳 간섭 없음`);
  if (er.length) h += ' · ' + sp(`계산 못 한 곳 ${er.length}곳:`) + ' ' + sp(er[0].err);
  return h;
}
function jointsHTML() {
  const list = jointList(); if (!list.length) return '';
  const free = list.filter(f => !f.jlink), allOn = joint.play && joint.play.fid === 'all';
  let h = `<section><h2>조립 관절</h2>`;
  if (joint.msg) h += `<p class="hint jhit">${joint.msg}</p>`;
  for (const f of list) {
    const R = jointRange(f), v = jointNow(f), on = joint.play && joint.play.fid === f.id, b = findBody(f.body), r = findBody(f.ref);
    const nm = `${featChip(f)} · ${f.joint === 'rev' ? '회전 관절' : '직선 관절'}`, who = `<span translate="no">${b ? esc(b.name) : f.body}</span> → <span translate="no">${r ? esc(r.name) : f.ref}</span>`;
    h += `<div class="jrow"><div class="row" style="justify-content:space-between;gap:6px"><b>${esc(nm)}</b><span class="hint" data-jv="${f.id}">${jointVal(f, v)}</span></div><p class="hint" style="margin:2px 0 4px">${who}${errors[f.id] ? ` · <span style="color:var(--c1)">${esc(errors[f.id])}</span>` : ''}</p>`;
    if (!R) h += `<p class="hint" style="color:var(--c1)">관절 범위가 잘못되었습니다 — 최소가 최대보다 작아야 합니다</p>`;
    else if (f.jlink) { // 연동된 관절: 슬라이더 없음 — 앞 관절을 따라 움직임
      const out = isFinite(v) && (v < R[0] - 1e-9 || v > R[1] + 1e-9);
      h += `<p class="hint" style="margin:0"><span>연동:</span> <b>${esc(jointLinkText(f))}</b> · ${jointVal(f, R[0])} ~ ${jointVal(f, R[1])}${out ? ` · <span style="color:var(--c1)">범위 밖</span>` : ''}</p>`;
    } else {
      const st = f.joint === 'rev' ? Math.max(0.1, +((R[1] - R[0]) / 360).toFixed(3)) : Math.max(0.01, +((R[1] - R[0]) / 400).toFixed(3));
      const k = jointKey(f), vm = typeof f[k] === 'string' && VAR_ONLY.exec(f[k]);
      h += `<input type="range" data-jr="${f.id}" min="${R[0]}" max="${R[1]}" step="${st}" value="${isFinite(v) ? Math.min(R[1], Math.max(R[0], v)) : R[0]}" aria-label="${esc(nm)}" style="width:100%">`;
      h += `<div class="row" style="justify-content:space-between"><span class="hint">${jointVal(f, R[0])}</span>${vm && state.vars && vm[1] in state.vars ? `<span class="hint"><span>연결된 변수</span> <b translate="no">${esc(vm[1])}</b></span>` : ''}<span class="hint">${jointVal(f, R[1])}</span></div>`;
      const fol = list.filter(g => String(g.jlink) === String(f.id));
      if (fol.length) h += `<p class="hint" style="margin:2px 0 0"><span>따라 움직이는 관절:</span> ${fol.map(g => esc(featChip(g))).join(', ')}</p>`;
      h += `<div class="row" style="margin-top:4px;gap:6px"><button class="btn" data-jplay="${f.id}">${on ? '멈춤 ■' : '움직임 재생 ▶'}</button><button class="btn" data-jscan="${f.id}">범위 간섭 훑기</button></div>`;
      if (joint.scan && joint.scan.fid === f.id) h += `<p class="hint" style="margin:6px 0 0">${joint.scan.html}</p>`;
    }
    h += `</div>`;
  }
  h += `<div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap">${free.length > 1 ? `<button class="btn" data-jplay="all">${allOn ? '멈춤 ■' : '모든 관절 함께 재생 ▶'}</button>` : ''}<button class="btn" id="jCsv">위치 표 CSV</button></div>`;
  h += `<label class="row" style="gap:6px;margin-top:6px;font-size:13px"><input type="checkbox" id="jStop" ${joint.stopHit ? 'checked' : ''} style="width:auto"> <span>재생 중 간섭이 생기면 그 자리에서 멈춤</span></label>`;
  return h + `<p class="hint" style="margin-top:6px">관절은 조립 맞춤 피처의 "관절" 칸에서 정합니다. 재생은 보기만 하고 끝나면 처음 값으로 돌아갑니다. "연동" 칸으로 앞 관절에 비율로 이을 수 있습니다 (기어비·랙과 피니언).</p></section>`;
}
const patLine = a => Array.isArray(a) && a.length === 6 && a.every(v => isFinite(+v)) && Math.hypot(+a[3], +a[4], +a[5]) > 1e-9 ? a.map(Number) : null;
function patDirs(f) {
  if (f.dsrc !== 'edge') return [V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)];
  const L1 = patLine(f.e1), L2 = patLine(f.e2);
  if (!L1) throw new Error('방향 1 모서리나 면을 고르세요 — 화면에서 바디의 직선 모서리나 평평한 면을 클릭');
  const d1 = V3(L1[3], L1[4], L1[5]).normalize(); if (f.f1) d1.negate();
  let d2 = null, d3 = null;
  if (L2) { d2 = V3(L2[3], L2[4], L2[5]).normalize(); if (f.f2) d2.negate(); if (V3().crossVectors(d1, d2).length() < 1e-6) throw new Error('방향 1과 방향 2가 나란합니다 — 다른 방향의 모서리나 면을 고르세요'); d3 = V3().crossVectors(d1, d2).normalize(); }
  return [d1, d2, d3];
}
// 화면에서 누른 면 → 패턴 방향·축 [점, 방향]. 평평한 면: 클릭 점(원형 배열이면 면 넓이 가운데)과 법선.
// 곡면: 이웃 각 30° 미만으로 이어진 삼각형 묶음이 원통이면 그 축 (법선이 모두 축에 수직, 법선 선들이 한 축을 지남). 아니면 오류 문구 문자열
function patFaceLine(g, hit, circ) {
  const sc = geomScale(g), n = hit.face.normal.clone().normalize(), p = hit.point, R = faceRegion(g, [p.x, p.y, p.z, n.x, n.y, n.z], sc), out = (o, d) => [o.x, o.y, o.z, d.x, d.y, d.z].map(v => +v.toFixed(5));
  if (R) {
    if (!circ) return out(p, R.n);
    const P = R.patch, c = V3(), t = new THREE.Triangle(); let A = 0;
    for (let i = 0; i < P.length; i += 9) { t.a.set(P[i], P[i + 1], P[i + 2]); t.b.set(P[i + 3], P[i + 4], P[i + 5]); t.c.set(P[i + 6], P[i + 7], P[i + 8]); const a = t.getArea(); A += a; c.addScaledVector(t.getMidpoint(V3()), a); }
    return out(A > 0 ? c.multiplyScalar(1 / A) : p, R.n);
  }
  const a = g.attributes.position.array, nT = a.length / 9, q = Math.max(1e-4, sc * 1e-5), key = j => Math.round(a[j] / q) + ',' + Math.round(a[j + 1] / q) + ',' + Math.round(a[j + 2] / q);
  const tri = new THREE.Triangle(), setT = k => { const i = k * 9; tri.a.set(a[i], a[i + 1], a[i + 2]); tri.b.set(a[i + 3], a[i + 4], a[i + 5]); tri.c.set(a[i + 6], a[i + 7], a[i + 8]); return tri; };
  const nor = [], mid = [], area = [], vt = new Map();
  for (let k = 0; k < nT; k++) { setT(k); nor.push(tri.getNormal(V3())); mid.push(tri.getMidpoint(V3())); area.push(tri.getArea()); for (let j = 0; j < 3; j++) { const kk = key(k * 9 + j * 3); let l = vt.get(kk); if (!l) vt.set(kk, l = []); l.push(k); } }
  const seed = hit.faceIndex; if (!(seed >= 0 && seed < nT)) return '원통 면이 아닙니다 — 원통 면, 평평한 면이나 모서리를 고르세요';
  const set = new Set([seed]), st = [seed], cosA = Math.cos(30 * DEG);
  while (st.length) { const k = st.pop(); for (let j = 0; j < 3; j++) for (const u of vt.get(key(k * 9 + j * 3))) { if (set.has(u) || area[u] <= 0 || nor[u].dot(nor[k]) < cosA) continue; set.add(u); st.push(u); } }
  const n0 = nor[seed]; let far = null, fs = 0;
  for (const k of set) { const s = V3().crossVectors(n0, nor[k]).length(); if (s > fs) { fs = s; far = k; } }
  const bad = circ ? '원통 면이 아닙니다 — 원통 면, 평평한 면이나 모서리를 고르세요' : '곡면은 방향이 될 수 없습니다 — 평평한 면이나 직선 모서리를 고르세요';
  if (far == null || fs < Math.sin(1 * DEG)) { // 이어진 삼각형이 모두 같은 법선 = 평평한 면 (불리언 T자 이음 때문에 faceRegion이 못 찾은 경우)
    if (!circ) return out(p, n0);
    const c = V3(); let A = 0; for (const k of set) { A += area[k]; c.addScaledVector(mid[k], area[k]); }
    return out(A > 0 ? c.multiplyScalar(1 / A) : p, n0.clone().normalize());
  }
  if (!circ) return bad;
  const d = V3().crossVectors(n0, nor[far]).normalize();
  for (const k of set) if (Math.abs(nor[k].dot(d)) > 0.02) return bad;
  // 축에 수직인 평면(u,v)에 꼭짓점을 투영해 원 맞춤(대수 최소제곱 x²+y²+Dx+Ey+F=0) → 중심이 축이 지나는 점
  const u = Math.abs(d.z) < 0.9 ? V3().crossVectors(d, V3(0, 0, 1)).normalize() : V3().crossVectors(d, V3(1, 0, 0)).normalize(), v = V3().crossVectors(d, u);
  const pts = new Map(); for (const k of set) for (let j = 0; j < 3; j++) { const i = k * 9 + j * 3; pts.set(key(i), [a[i] * u.x + a[i + 1] * u.y + a[i + 2] * u.z, a[i] * v.x + a[i + 1] * v.y + a[i + 2] * v.z]); }
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const [x, y] of pts.values()) { const r = [x, y, 1], z = -(x * x + y * y); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; M[i][3] += r[i] * z; } }
  for (let c = 0; c < 3; c++) { let pv = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r; [M[c], M[pv]] = [M[pv], M[c]]; if (Math.abs(M[c][c]) < 1e-14) return bad; for (let r = 0; r < 3; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j < 4; j++) M[r][j] -= k * M[c][j]; } }
  const x = -M[0][3] / M[0][0] / 2, y = -M[1][3] / M[1][1] / 2, r = Math.sqrt(Math.max(0, x * x + y * y - M[2][3] / M[2][2]));
  if (!(r > 0) || pts.size < 4) return bad;
  for (const [px, py] of pts.values()) if (Math.abs(Math.hypot(px - x, py - y) - r) > Math.max(1e-3, r * 0.02)) return bad;
  const o = u.clone().multiplyScalar(x).addScaledVector(v, y).addScaledVector(d, d.dot(p));
  return out(o, d);
}
function parseSkip(v) {
  const out = new Set(), s = Array.isArray(v) ? v.join(',') : String(v ?? '');
  for (const tok of s.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(tok); if (!m) throw new Error('뺄 번호는 2, 5-7처럼 적으세요');
    const a = +m[1], b = m[2] ? +m[2] : a; if (b < a || b - a > 10000) throw new Error('뺄 번호는 2, 5-7처럼 적으세요');
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out;
}
// ---- 피처 패턴: 앞쪽 구멍·밀기·당기기 피처를 패턴 행렬로 옮겨 같은 연산을 되풀이 (자리·면 점과 법선만 옮김)
const PAT_FEATS = ['hole', 'pushpull'];
function patSrcFeats(f) {
  const list = featureList(), i = list.findIndex(x => x.id === f.id);
  return (i < 0 ? list : list.slice(0, i)).filter(x => PAT_FEATS.includes(x.type));
}
function featChip(x) { let c = 0; for (const y of featureList()) { if (y.type === x.type) c++; if (y.id === x.id) break; } return NAMES[x.type] + c; }
function mapFacePt(q, m, nm) { const p = V3(+q[0], +q[1], +q[2]).applyMatrix4(m), n = V3(+q[3] || 0, +q[4] || 0, +q[5] || 0).applyMatrix3(nm); if (n.length() > 1e-12) n.normalize(); return [p.x, p.y, p.z, n.x, n.y, n.z]; }
const patFeatPts = x => x.type === 'hole' ? holePts(x) : (x.faces || []).filter(q => Array.isArray(q) && q.length >= 3);
function patternFeats(f, ents, isDraft) {
  const ids = (Array.isArray(f.feats) ? f.feats : []).map(String);
  const cand = patSrcFeats(f), src = ids.map(id => { const x = cand.find(y => String(y.id) === id); if (!x) throw new Error('복사할 피처가 이 패턴보다 앞에 없습니다 — 목록에서 다시 고르세요'); return x; });
  if (!src.length) throw new Error('복사할 피처를 고르세요 — 목록에서 구멍·밀기·당기기 피처를 체크');
  if (src.some(x => x.suppressed)) throw new Error('고른 피처 가운데 꺼진 것이 있습니다 — 억제를 풀거나 목록에서 빼세요');
  if (src.some(x => errors[x.id])) throw new Error('고른 피처 가운데 오류가 난 것이 있습니다 — 그 피처부터 고치세요');
  const b0 = targetOf(src[0], 'body'), base = b0.geom, scale = geomScale(base);
  if (isDraft && ((f.kind === 'rect' && f.dsrc === 'edge') || (f.kind === 'circ' && f.axis === 'edge'))) { pickGeom = base; pickSegs = edgeSegs(base); }
  const P = patternMats(f, ents), skip = parseSkip(f.skip);
  if (P.list.length < 2) throw new Error('개수를 2개 이상으로 하세요');
  if (skip.has(1)) throw new Error('1번은 원본이라 뺄 수 없습니다');
  if (isDraft) { // 번호 표시 = 고른 피처 자리들의 가운데
    const c = V3(); let k = 0; for (const x of src) for (const q of patFeatPts(x)) { c.add(V3(+q[0], +q[1], +q[2])); k++; }
    if (k) c.divideScalar(k); else { base.computeBoundingBox(); base.boundingBox.getCenter(c); }
    patMarks = P.list.map(q => ({ num: q.num, p: c.clone().applyMatrix4(q.m), off: skip.has(q.num) }));
  }
  const mats = P.list.filter(q => q.num > 1 && !skip.has(q.num));
  if (!mats.length) throw new Error('남은 복사본이 없습니다 — 뺄 번호를 줄이세요');
  const prev = [];
  for (const q of mats) {
    const nm = new THREE.Matrix3().getNormalMatrix(q.m);
    for (const x of src) {
      const c = clone(x);
      if (x.type === 'hole') c.pts = holePts(x).map(p => mapFacePt(p, q.m, nm)); else c.faces = patFeatPts(x).map(p => mapFacePt(p, q.m, nm));
      try { runFeature(c, ents, false); } catch (err) { throw new Error(`복사본 ${q.num}: ${err && err.message ? err.message : err}`); }
      if (isDraft && x.type === 'hole' && prev.length < 400) prev.push(...holeTools(c, scale));
    }
  }
  if (isDraft && prev.length) draftTool = mergeGeoms(prev);
}
function patternMats(f, ents) {
  const list = [{ num: 1, m: new THREE.Matrix4() }], add = m => list.push({ num: list.length + 1, m }), fin = (k, nm) => { const v = +f[k]; if (!isFinite(v)) throw new Error(`${nm} 값이 숫자가 아닙니다`); return v; };
  if (f.kind === 'rect') {
    const cnt = k => Math.max(1, Math.min(50, +f[k] | 0)), nx = cnt('nx'), ny = cnt('ny'), nz = cnt('nz');
    if (nx * ny * nz > 201) throw new Error('복사본은 200개까지 만들 수 있습니다');
    const dx = fin('dx', 'X 간격'), dy = fin('dy', 'Y 간격'), dz = fin('dz', 'Z 간격'), [d1, d2, d3] = patDirs(f);
    if (!d2 && (ny > 1 || nz > 1)) throw new Error('방향 2를 고르세요 — 방향 2·3으로 늘어놓으려면 모서리나 면이 둘 있어야 합니다');
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i || j || k) { const t = d1.clone().multiplyScalar(i * dx); if (j) t.addScaledVector(d2, j * dy); if (k) t.addScaledVector(d3, k * dz); add(new THREE.Matrix4().makeTranslation(t.x, t.y, t.z)); }
  } else if (f.kind === 'circ') {
    const n = Math.max(2, Math.min(201, +f.n | 0)), a = Math.min(360, Math.abs(+f.angle || 360)), step = (Math.abs(a - 360) < 1e-9 ? a / n : a / (n - 1)) * DEG * Math.sign(+f.angle || 1);
    if ((+f.n | 0) > 201) throw new Error('복사본은 200개까지 만들 수 있습니다');
    let c = V3(fin('cx', '중심 X'), fin('cy', '중심 Y'), +f.cz || 0);
    const AE = f.axis === 'edge' ? patLine(f.ae) : null; if (f.axis === 'edge' && !AE) throw new Error('회전축을 고르세요 — 화면에서 바디의 직선·원형 모서리나 원통 면·평평한 면을 클릭');
    if (AE) c = V3(AE[0], AE[1], AE[2]);
    const d = AE ? V3(AE[3], AE[4], AE[5]) : f.axis === 'x' ? V3(1, 0, 0) : f.axis === 'y' ? V3(0, 1, 0) : f.axis === 'custom' ? V3(+f.ax || 0, +f.ay || 0, +f.az || 0) : V3(0, 0, 1);
    if (!(d.length() > 1e-9)) throw new Error('축 방향이 0입니다 — 축 방향 X·Y·Z 중 하나는 0이 아니어야 합니다');
    d.normalize();
    for (let i = 1; i < n; i++) add(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(d, step * i)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)));
  } else {
    const n = +f.n | 0; if (n < 2) throw new Error('개수를 2개 이상으로 하세요'); if (n > 201) throw new Error('복사본은 200개까지 만들 수 있습니다');
    const path = sweepPath((Array.isArray(f.path) ? f.path : f.path == null || f.path === '' ? [] : [f.path]).map(String), ents), Q = path.pts, closed = path.closed, segN = Q.length - (closed ? 0 : 1), cum = [0];
    for (let i = 0; i < segN; i++) cum.push(cum[i] + Q[i].distanceTo(Q[(i + 1) % Q.length]));
    const L = cum[segN], pd = +f.pd || 0; if (pd < 0) throw new Error('간격은 0 이상이어야 합니다');
    const step = pd > 0 ? pd : closed ? L / n : L / (n - 1);
    if (pd > 0 && (closed ? n * pd : (n - 1) * pd) > L + 1e-6) throw new Error(`경로가 짧습니다 — 간격 × 개수가 경로 길이 ${fmt(L)} mm를 넘습니다`);
    const at = s => { let i = 0; while (i < segN - 1 && cum[i + 1] <= s + 1e-9) i++; const a = Q[i], b = Q[(i + 1) % Q.length], t = cum[i + 1] - cum[i] > 1e-12 ? (s - cum[i]) / (cum[i + 1] - cum[i]) : 0; return { p: a.clone().lerp(b, Math.min(1, Math.max(0, t))), th: Math.atan2(b.y - a.y, b.x - a.x) }; };
    const PM = f.plane === 'FACE' || isWP(f.plane) ? planeMatrixOf(f) : PLANES[f.plane] || PLANES.XY, PI = PM.clone().invert(), s0 = at(0); // 면 위 경로: 스케치를 그 면으로 옮긴 행렬
    for (let i = 1; i < n; i++) {
      const q = at(Math.min(L, i * step)), m = new THREE.Matrix4().makeTranslation(q.p.x, q.p.y, 0);
      if (f.align) m.multiply(new THREE.Matrix4().makeRotationZ(q.th - s0.th));
      m.multiply(new THREE.Matrix4().makeTranslation(-s0.p.x, -s0.p.y, 0));
      add(PM.clone().multiply(m).multiply(PI));
    }
  }
  return { list };
}
// 고른 객체들을 끝점끼리 이어 한 줄 경로로
function sweepPath(ids, ents) {
  if (!ids || !ids.length) throw new Error('경로를 고르세요 — 화면의 선을 클릭하거나 목록에서 체크');
  const parts = ids.map(id => { const e = ents.find(x => String(x.id) === String(id)), p = e && pathEntPts(e); if (!p) throw new Error('경로로 고른 객체가 스케치에 없습니다 — 경로를 다시 고르세요'); return { pts: p.pts.map(q => q.clone()), closed: p.closed }; });
  if (parts.length > 1 && parts.some(p => p.closed)) throw new Error('닫힌 도형은 경로로 하나만 쓸 수 있습니다');
  let pts = parts[0].pts, closed = parts[0].closed; const rest = parts.slice(1), tol = 1e-3;
  while (rest.length) {
    const head = pts[0], tail = pts[pts.length - 1]; let done = false;
    for (let i = 0; i < rest.length && !done; i++) {
      const q = rest[i].pts, a = q[0], b = q[q.length - 1];
      if (a.distanceTo(tail) < tol) pts = pts.concat(q.slice(1));
      else if (b.distanceTo(tail) < tol) pts = pts.concat(q.slice(0, -1).reverse());
      else if (b.distanceTo(head) < tol) pts = q.slice(0, -1).concat(pts);
      else if (a.distanceTo(head) < tol) pts = q.slice(1).reverse().concat(pts);
      else continue;
      rest.splice(i, 1); done = true;
    }
    if (!done) throw new Error('경로가 이어져 있지 않습니다 — 끝점이 맞닿은 선·원호만 함께 고를 수 있습니다');
  }
  const out = []; for (const q of pts) if (!out.length || out[out.length - 1].distanceTo(q) > 1e-7) out.push(q);
  if (!closed && out.length > 3 && out[0].distanceTo(out[out.length - 1]) < tol) { out.pop(); closed = true; }
  if (closed && out.length > 2 && out[0].distanceTo(out[out.length - 1]) < 1e-7) out.pop();
  if (out.length < 2) throw new Error('경로의 길이가 0입니다');
  return { pts: out, closed };
}
const geomFrom = out => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g; };
// 프로파일(경로 시작점에 수직으로 세움)을 경로를 따라 밀기. 프로파일 X → 진행 방향의 오른쪽, Y → 평면의 위쪽
function sweepGeom(regs, path, o = {}) {
  let P = path.pts; const closed = path.closed;
  const twist = (+o.twist || 0) * DEG, sc1 = o.scale === '' || o.scale == null ? 1 : +o.scale;
  if (!isFinite(twist) || !isFinite(sc1)) throw new Error('비틀림과 끝 배율은 숫자여야 합니다');
  if (!(sc1 > 0)) throw new Error('끝 배율은 0보다 커야 합니다');
  if (closed && (Math.abs(twist) > 1e-9 || Math.abs(sc1 - 1) > 1e-9)) throw new Error('닫힌 경로에서는 비틀림·끝 배율을 쓸 수 없습니다');
  let total = 0; for (let i = 0; i < P.length - (closed ? 0 : 1); i++) total += P[i].distanceTo(P[(i + 1) % P.length]);
  // 기준점
  let ax = 0, ay = 0;
  if (o.anchor !== 'origin') { const bb = new THREE.Box2(); regs.forEach(r => r.outer.forEach(p => bb.expandByPoint(p))); ax = (bb.min.x + bb.max.x) / 2; ay = (bb.min.y + bb.max.y) / 2; }
  const loops = [], caps = [];
  // 비틀 때는 긴 변을 잘게 나눠야 옆면이 안으로 꺼지지 않음
  const fine = L => { if (Math.abs(twist) < 1e-9) return L; let per = 0; L.forEach((q, i) => per += q.distanceTo(L[(i + 1) % L.length])); const maxE = per / 64, out = []; L.forEach((q, i) => { const b = L[(i + 1) % L.length], k = Math.max(1, Math.ceil(q.distanceTo(b) / maxE)); for (let j = 0; j < k; j++) out.push(q.clone().lerp(b, j / k)); }); return out; };
  for (const r of regs) {
    const outer = r.outer.map(p => V2(p.x - ax, p.y - ay)); if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
    const holes = r.holes.map(h => { const hh = h.map(p => V2(p.x - ax, p.y - ay)); if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); return hh; });
    const base = loops.length, mine = [outer, ...holes].map(fine);
    loops.push(...mine);
    caps.push({ faces: THREE.ShapeUtils.triangulateShape(mine[0], mine.slice(1)), base, sizes: mine.map(l => l.length) });
  }
  if (Math.abs(twist) > 1e-9) {   // 곧은 구간도 비틀림이 고르게 나오도록 잘게 나눔 (꺾인 곳의 마이터 이음 구간은 건드리지 않음)
    let R = 0; loops.forEach(L => L.forEach(q => { R = Math.max(R, q.length()); })); R *= Math.max(1, sc1) * 1.05;
    const n0 = P.length, d0 = i => P[(i + 1) % n0].clone().sub(P[i]).normalize();
    const guard = i => { if (!closed && (i === 0 || i === n0 - 1)) return 0; const a = d0((i - 1 + n0) % n0), b = d0(i), t = a.clone().add(b); if (t.length() < 1e-6) return Infinity; const c = Math.max(0.2, t.normalize().dot(a)); return R * Math.sqrt(Math.max(0, 1 - c * c)) / c; };
    const maxL = total / Math.max(1, Math.ceil(Math.abs(twist) / (3 * DEG))), Q = [];
    for (let i = 0; i < n0 - (closed ? 0 : 1); i++) {
      const a = P[i], b = P[(i + 1) % n0], L = a.distanceTo(b), g0 = guard(i), g1 = guard((i + 1) % n0), span = L - g0 - g1;
      Q.push(a);
      if (span > 1e-6) { const k = Math.max(1, Math.ceil(span / maxL)); for (let j = (g0 > 1e-6 ? 0 : 1); j <= k - (g1 > 1e-6 ? 0 : 1); j++) Q.push(a.clone().lerp(b, (g0 + span * j / k) / L)); }
    }
    if (!closed) Q.push(P[n0 - 1]);
    P = Q;
  }
  const n = P.length;
  // 경로 꼭짓점마다 단면 틀 (꺾인 곳은 두 방향의 이등분면에 놓아 마이터 이음)
  const dir = i => P[(i + 1) % n].clone().sub(P[i]).normalize();
  const frames = []; let acc = 0;
  for (let i = 0; i < n; i++) {
    const d0 = closed || i > 0 ? dir((i - 1 + n) % n) : null, d1 = closed || i < n - 1 ? dir(i) : null;
    const t = (d0 && d1 ? d0.clone().add(d1) : (d0 || d1).clone());
    if (t.length() < 1e-6) throw new Error('경로가 제자리에서 되돌아갑니다 — 경로를 다시 그리세요');
    t.normalize();
    const m = 1 / Math.max(0.2, t.dot(d0 || d1));
    if (i > 0) acc += P[i].distanceTo(P[i - 1]);
    const u = total > 0 ? acc / total : 0;
    frames.push({ p: P[i], nx: t.y * m, ny: -t.x * m, a: twist * u, s: 1 + (sc1 - 1) * u, t });
  }
  const ring = (fr, L) => { const c = Math.cos(fr.a), s = Math.sin(fr.a); return L.map(q => { const x = (q.x * c - q.y * s) * fr.s, y = (q.x * s + q.y * c) * fr.s; return V3(fr.p.x + fr.nx * x, fr.p.y + fr.ny * x, y); }); };
  const rings = frames.map(fr => loops.map(L => ring(fr, L)));
  const out = [], push = (a, b, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const segN = closed ? n : n - 1;
  for (let k = 0; k < segN; k++) {
    const R0 = rings[k], R1 = rings[(k + 1) % n], d = dir(k);
    for (let l = 0; l < loops.length; l++) {
      const A = R0[l], B = R1[l], m = A.length;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        if ((B[i].x - A[i].x) * d.x + (B[i].y - A[i].y) * d.y <= 1e-9) throw new Error('경로가 프로파일 폭보다 급하게 휩니다 — 프로파일을 줄이거나 경로를 완만하게 하세요');
        push(A[i], B[i], B[j]); push(A[i], B[j], A[j]);
      }
    }
  }
  if (!closed) for (const c of caps) {
    const at = (R, idx) => { let l = c.base, i = idx; for (const sz of c.sizes) { if (i < sz) break; i -= sz; l++; } return R[l][i]; };
    for (const [i, j, k] of c.faces) { push(at(rings[0], i), at(rings[0], j), at(rings[0], k)); push(at(rings[n - 1], i), at(rings[n - 1], k), at(rings[n - 1], j)); }
  }
  const g = prep(geomFrom(out)); if (massProps(g).V < 0) flipWinding(g);
  return g;
}
// 닫힌 윤곽을 +X 방향 점에서 시작하는 반시계 고리로 (둘레 길이 비율로 매개변수화)
function loftLoop(r) {
  let L = r.outer.map(p => p.clone()); if (THREE.ShapeUtils.isClockWise(L)) L.reverse();
  const m = L.length; let cx = 0, cy = 0, A = 0;
  for (let i = 0; i < m; i++) { const a = L[i], b = L[(i + 1) % m], w = a.x * b.y - b.x * a.y; A += w; cx += (a.x + b.x) * w; cy += (a.y + b.y) * w; }
  cx /= 3 * A; cy /= 3 * A;
  // 중심에서 +X로 쏜 반직선이 윤곽과 만나는 가장 먼 점을 시작점으로
  let best = null;
  for (let i = 0; i < m; i++) {
    const a = L[i], b = L[(i + 1) % m], ya = a.y - cy, yb = b.y - cy;
    if ((ya > 0) === (yb > 0)) continue;
    const t = ya / (ya - yb), x = a.x + (b.x - a.x) * t;
    if (x > cx && (!best || x > best.x)) best = { i, t, x };
  }
  if (best) { const s = V2(best.x, cy), rot = [s]; for (let k = 1; k <= m; k++) rot.push(L[(best.i + k) % m]); L = rot.filter((p, i) => i === 0 || p.distanceTo(rot[i - 1]) > 1e-7); if (L.length > 1 && L[L.length - 1].distanceTo(L[0]) < 1e-7) L.pop(); }
  const cum = [0]; for (let i = 0; i < L.length; i++) cum.push(cum[i] + L[i].distanceTo(L[(i + 1) % L.length]));
  const total = cum[L.length];
  return { L, c: V2(cx, cy), t: cum.slice(0, -1).map(v => v / total), at(u) { let i = this.t.length - 1; while (i > 0 && this.t[i] > u) i--; const t0 = this.t[i], t1 = i + 1 < this.t.length ? this.t[i + 1] : 1; return L[i].clone().lerp(L[(i + 1) % L.length], t1 > t0 ? (u - t0) / (t1 - t0) : 0); } };
}
// 가이드 곡선: 양 끝을 잇는 직선(현)에서 곡선이 벗어난 거리 e(u)를 진행 비율 u(현 위 위치, 0~1)로 돌려줌.
// 가장 크게 벗어난 쪽이 + (단면이 커짐), flip이면 반대
function loftGuideFn(path, flip) {
  if (path.closed) throw new Error('가이드 곡선은 열린 선이어야 합니다');
  let P = path.pts.map(p => V2(p.x, p.y));
  let A = P[0], B = P[P.length - 1];
  if (B.y < A.y - 1e-9 || (Math.abs(B.y - A.y) <= 1e-9 && B.x < A.x)) { P = P.reverse(); [A, B] = [B, A]; }
  const c = B.clone().sub(A), L = c.length();
  if (L < 1e-6) throw new Error('가이드 곡선의 양 끝이 같은 점입니다 — 양 끝이 떨어진 열린 선을 고르세요');
  c.divideScalar(L);
  const T = [], E = [];
  for (const p of P) { const q = p.clone().sub(A); T.push((q.x * c.x + q.y * c.y) / L); E.push(c.y * q.x - c.x * q.y); }
  for (let i = 1; i < T.length; i++) if (T[i] < T[i - 1] - 1e-6) throw new Error('가이드 곡선이 되돌아갑니다 — 한쪽 끝에서 다른 끝으로 한 방향으로만 나아가게 그리세요');
  let big = 0; for (const e of E) if (Math.abs(e) > Math.abs(big)) big = e;
  const sg = (big < 0 ? -1 : 1) * (flip ? -1 : 1);
  return u => {
    if (u <= T[0]) return E[0] * sg;
    for (let i = 1; i < T.length; i++) if (u <= T[i]) { const d = T[i] - T[i - 1]; return (d > 1e-12 ? E[i - 1] + (E[i] - E[i - 1]) * (u - T[i - 1]) / d : E[i]) * sg; }
    return E[E.length - 1] * sg;
  };
}
// 고른 순서대로 단면을 쌓아 그 사이를 이음 (프로파일의 구멍은 무시하고 바깥 윤곽만 씀)
// o.spine: 중심선 경로(sweepPath) — 있으면 단면 중심을 중심선 위에 두고 중심선에 수직으로 세워 따라감(단면 k = 길이 비율 k/(n−1) 자리)
// o.guide: 가이드 곡선 경로 — 단면 사이에서 폭이 현에서 벗어난 거리 × 2만큼 바뀜(gaxis 'xy' 고르게 | 'x' | 'y')
function loftGeom(regs, gap, o = {}) {
  if (regs.length < 2) throw new Error('프로파일을 두 개 이상 고르세요 — 고른 순서대로 단면이 쌓입니다');
  const spine = o.spine || null;
  if (!spine && (!isFinite(gap) || Math.abs(gap) < 1e-6)) throw new Error('단면 간격은 0이 아니어야 합니다');
  if (spine && spine.closed) throw new Error('중심선은 열린 선이어야 합니다');
  const gfn = o.guide ? loftGuideFn(o.guide, o.gflip) : null, gaxis = o.gaxis === 'x' || o.gaxis === 'y' ? o.gaxis : 'xy';
  const loops = regs.map(loftLoop);
  let ts = [].concat(...loops.map(l => l.t)).sort((a, b) => a - b); ts = ts.filter((v, i) => i === 0 || v - ts[i - 1] > 1e-6);
  const base = loops.map(l => ts.map(u => l.at(u)));   // 2D 단면 고리 (스케치 좌표)
  const ns = base.length - 1, m = ts.length;
  // 층: 단면 사이를 나눔 (사각→원처럼 면이 비틀리는 곳도 매끈하게). 가이드·중심선이 있으면 더 잘게
  const LAYERS = gfn || spine ? 24 : 8;
  let us = [0]; for (let k = 0; k < ns; k++) for (let j = 1; j <= LAYERS; j++) us.push((k + j / LAYERS) / ns);
  const cen = loops.map(l => l.c);
  const ring2 = u => {   // 진행 비율 u의 2D 고리 (중심선이 있으면 단면 중심 기준 좌표)
    const x = u * ns, k = Math.min(ns - 1, Math.floor(x + 1e-9)), j = Math.min(1, Math.max(0, x - k));
    const c = cen[k].clone().lerp(cen[k + 1], j);
    let R = base[k].map((p, i) => p.clone().lerp(base[k + 1][i], j));
    if (gfn) {
      const e = gfn(u);
      if (Math.abs(e) > 1e-12) {
        let lo = Infinity, hi = -Infinity; for (const p of R) { const v = gaxis === 'y' ? p.y : p.x; lo = Math.min(lo, v); hi = Math.max(hi, v); }
        const W = hi - lo; if (W < 1e-9) throw new Error('단면 폭이 0이라 가이드 곡선을 쓸 수 없습니다');
        const s = 1 + 2 * e / W; if (!(s > 0.02)) throw new Error('가이드 곡선 때문에 단면이 너무 작아집니다 — 가이드를 단면 쪽으로 덜 휘게 하거나 "가이드 반대로"를 바꾸세요');
        const sx = gaxis === 'y' ? 1 : s, sy = gaxis === 'x' ? 1 : s;
        R = R.map(p => V2(c.x + (p.x - c.x) * sx, c.y + (p.y - c.y) * sy));
      }
    }
    return spine ? R.map(p => V2(p.x - c.x, p.y - c.y)) : R;
  };
  let SP = null;   // 중심선: 꼭짓점(마이터) + 층 자리 점
  if (spine) {
    const P = spine.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
    const total = cum[cum.length - 1]; if (total < 1e-6) throw new Error('중심선의 길이가 0입니다');
    // 꺾인 곳 가까이의 층은 뺌 (마이터 단면과 겹치지 않게) — 거리 = 단면 최대 반지름 × tan(꺾인 각/2)
    let Rm = 0; for (const u of us) for (const p of ring2(u)) Rm = Math.max(Rm, p.length());
    const vs = [];
    for (let i = 1; i < P.length - 1; i++) {
      const d0 = P[i].clone().sub(P[i - 1]).normalize(), d1 = P[i + 1].clone().sub(P[i]).normalize(), t = d0.clone().add(d1);
      if (t.length() < 1e-6) throw new Error('중심선이 제자리에서 되돌아갑니다 — 중심선을 다시 그리세요');
      t.normalize(); const cs = Math.max(0.2, t.dot(d0));
      vs.push({ u: cum[i] / total, i, t, mt: 1 / cs, d: d1, guard: Rm * Math.sqrt(Math.max(0, 1 - cs * cs)) / cs * 1.05 / total });
    }
    const keep = us.filter((u, k) => k === 0 || k === us.length - 1 || vs.every(v => Math.abs(u - v.u) > Math.max(v.guard, 1e-9)));
    const pts = keep.map(u => ({ u })).concat(vs).sort((x, y) => x.u - y.u);
    us = pts.map(q => q.u);
    SP = pts.map(q => {
      if (q.i != null) return { p: P[q.i].clone(), t: q.t, mt: q.mt, d: q.d };
      const s = q.u * total; let i = 0; while (i < P.length - 2 && cum[i + 1] < s) i++;
      const L = cum[i + 1] - cum[i], d = P[i + 1].clone().sub(P[i]).normalize();
      return { p: P[i].clone().lerp(P[i + 1], L > 0 ? (s - cum[i]) / L : 0), t: d, mt: 1, d };
    });
  }
  const R2 = us.map(ring2);
  const rings = R2.map((R, k) => {
    if (!spine) return R.map(p => V3(p.x, p.y, us[k] * ns * gap));
    const f = SP[k], nx = f.t.y * f.mt, ny = -f.t.x * f.mt;
    return R.map(p => V3(f.p.x + nx * p.x, f.p.y + ny * p.x, p.y));
  });
  const out = [], push = (a, b, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let k = 0; k < rings.length - 1; k++) {
    const A = rings[k], B = rings[k + 1];
    if (spine) { const d = SP[k].d; for (let i = 0; i < m; i++) if ((B[i].x - A[i].x) * d.x + (B[i].y - A[i].y) * d.y <= 1e-9) throw new Error('중심선이 단면 폭보다 급하게 휩니다 — 단면을 줄이거나 중심선을 완만하게 하세요'); }
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; push(A[i], A[j], B[j]); push(A[i], B[j], B[i]); }
  }
  const cap = (k, flip) => { const R = rings[k]; for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(R2[k], [])) flip ? push(R[i], R[l], R[j]) : push(R[i], R[j], R[l]); };
  cap(0, true); cap(rings.length - 1, false);
  const g = prep(geomFrom(out)); if (massProps(g).V < 0) flipWinding(g);
  return g;
}

// ---------------------------------------------------------------- 피처 실행
function toolGeom(f, ents) {
  const num = (k, min) => { const v = +f[k]; if (!isFinite(v)) throw new Error(`${k} 값이 숫자가 아닙니다`); if (min != null && !(v > min)) throw new Error('크기는 0보다 커야 합니다'); return v; };
  if (PROFILED.includes(f.type)) {
    if (f.type === 'sweep' && f.p3) { // 3D 스케치 경로 (전체 좌표 — 평면을 쓰지 않음)
      if (!f.profiles.length) throw new Error('프로파일을 하나 이상 고르세요 — 화면의 면을 클릭하거나 목록에서 체크');
      const rs = f.profiles.map(k => regionsByKey.get(k)); if (rs.some(r => !r)) throw new Error('참조한 스케치 프로파일이 사라졌습니다 — 스케치를 바꿨다면 프로파일을 다시 고르세요');
      return sweep3Geom(rs, p3For(f.p3), f);
    }
    if (f.plane === 'FACE') planeMatrixOf(f); // 면을 아직 안 골랐으면 여기서 알림
    if (f.type === 'sheet') { const g = sheetGeom(f, ents); g.applyMatrix4(planeMatrixOf(f)); return prep(g); }
    if (f.type === 'frame') { const g = frameGeom(f, ents); g.applyMatrix4(planeMatrixOf(f)); return prep(g); }
    if (!f.profiles.length) throw new Error('프로파일을 하나 이상 고르세요 — 화면의 면을 클릭하거나 목록에서 체크');
    const regs = f.profiles.map(k => regionsByKey.get(k));
    if (regs.some(r => !r)) throw new Error('참조한 스케치 프로파일이 사라졌습니다 — 스케치를 바꿨다면 프로파일을 다시 고르세요');
    let g;
    if (f.type === 'extrude') {
      const dist = num('distance'); if (Math.abs(dist) < 1e-6) throw new Error('거리는 0이 아니어야 합니다');
      g = new THREE.ExtrudeGeometry(regs.map(regionShape), { depth: Math.abs(dist), bevelEnabled: false, curveSegments: 1 });
      g.translate(0, 0, f.dir === 'sym' ? -Math.abs(dist) / 2 : dist < 0 ? dist : 0);
    } else if (f.type === 'sweep') g = sweepGeom(regs, sweepPath(f.path, ents), f);
    else if (f.type === 'loft') { const ids = k => (Array.isArray(f[k]) ? f[k] : []).map(String); g = loftGeom(regs, ids('spine').length ? 1 : num('height'), { spine: ids('spine').length ? sweepPath(ids('spine'), ents) : null, guide: ids('guide').length ? sweepPath(ids('guide'), ents) : null, gflip: !!f.gflip, gaxis: f.gaxis }); }
    else g = revolveGeom(regs, axisOf(f, ents), num('angle'));
    g.applyMatrix4(planeMatrixOf(f));
    return prep(g);
  }
  let g;
  switch (f.type) {
    case 'box': g = new THREE.BoxGeometry(num('w', 0), num('d', 0), num('h', 0)); g.translate(+f.x, +f.y, +f.z + f.h / 2); break;
    case 'cylinder': g = new THREE.CylinderGeometry(num('r', 0), +f.r, num('h', 0), 96); g.rotateX(Math.PI / 2); g.translate(+f.x, +f.y, +f.z + f.h / 2); break;
    case 'sphere': g = new THREE.SphereGeometry(num('r', 0), 64, 32); g.translate(+f.x, +f.y, +f.z); break;
    case 'cone': { const r1 = num('r1', -1e-9), r2 = num('r2', -1e-9); if (r1 <= 0 && r2 <= 0) throw new Error('반지름 하나는 0보다 커야 합니다'); g = new THREE.CylinderGeometry(r2, r1, num('h', 0), 96); g.rotateX(Math.PI / 2); g.translate(+f.x, +f.y, +f.z + f.h / 2); break; }
    case 'torus': { const R = num('R', 0), r = num('r', 0); if (r >= R) throw new Error('관 반지름은 중심 반지름보다 작아야 합니다'); g = new THREE.TorusGeometry(R, r, 32, 96); g.translate(+f.x, +f.y, +f.z); break; }
    case 'wedge': { const w = num('w', 0), d = num('d', 0), h = num('h', 0); g = new THREE.ExtrudeGeometry(new THREE.Shape([V2(0, 0), V2(w, 0), V2(0, h)]), { depth: d, bevelEnabled: false });
      g.applyMatrix4(PLANES.XZ); g.translate(+f.x - w / 2, +f.y + d / 2, +f.z); break; }
    case 'pyramid': { const w = num('w', 0), h = num('h', 0); g = new THREE.ConeGeometry(w / Math.SQRT2, h, 4); g.rotateY(Math.PI / 4); g.rotateX(Math.PI / 2); g.translate(+f.x, +f.y, +f.z + h / 2); break; }
    case 'tube': { const r = num('r', 0), r2 = num('r2', 0), h = num('h', 0); if (r2 >= r) throw new Error('안쪽 반지름은 바깥 반지름보다 작아야 합니다');
      const sh = new THREE.Shape(); sh.absarc(0, 0, r, 0, TAU, false); const hole = new THREE.Path(); hole.absarc(0, 0, r2, 0, TAU, true); sh.holes.push(hole);
      g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 48 }); g.translate(+f.x, +f.y, +f.z); break; }
    case 'relief': g = reliefGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'hemisphere': { const r = num('r', 0), pts = [V2(0, 0), V2(r, 0)]; for (let i = 1; i <= 32; i++) { const a = Math.PI / 2 * i / 32; pts.push(V2(r * Math.cos(a), r * Math.sin(a))); }
      g = prep(new THREE.LatheGeometry(pts, 96)); g.rotateX(Math.PI / 2); if (massProps(g).V < 0) flipWinding(g); g.translate(+f.x, +f.y, +f.z); break; }
    case 'bolt': g = boltGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'nut': g = nutGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'washer': { const d = num('d', 0), d2 = num('d2', 0), h = num('h', 0); if (d >= d2) throw new Error('안지름은 바깥지름보다 작아야 합니다');
      g = ringsGeom([[0, () => d2 / 2], [h, () => d2 / 2], [h, () => d / 2], [0, () => d / 2]], 72, true); g.translate(+f.x, +f.y, +f.z); break; }
    case 'gear': g = gearGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'hgear': g = hgearGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'rack': g = rackGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'bevel': g = bevelGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'pipe': return pipeGeom(f);
    case 'coil': g = coilGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'text3d': g = textGeom(f); g.translate(+f.x, +f.y, +f.z); break;
    case 'mesh': g = meshGeom(f); g.translate(+f.x, +f.y, +f.z); break;
  }
  return prep(g);
}
// ---- 표준 부품 (볼트·너트·와셔·평기어)
// ISO 미터 보통 나사: [피치, 육각 맞변, 볼트 머리 높이, 너트 높이, 와셔 안지름, 와셔 바깥지름, 와셔 두께, 소켓 머리 지름, 육각 렌치]
const STD_SIZES = { M3: [0.5, 5.5, 2, 2.4, 3.2, 7, 0.5, 5.5, 2.5], M4: [0.7, 7, 2.8, 3.2, 4.3, 9, 0.8, 7, 3], M5: [0.8, 8, 3.5, 4.7, 5.3, 10, 1, 8.5, 4], M6: [1, 10, 4, 5.2, 6.4, 12, 1.6, 10, 5], M8: [1.25, 13, 5.3, 6.8, 8.4, 16, 1.6, 13, 6], M10: [1.5, 16, 6.4, 8.4, 10.5, 20, 2, 16, 8], M12: [1.75, 18, 7.5, 10.8, 13, 24, 2.5, 18, 10], M16: [2, 24, 10, 14.8, 17, 30, 3, 24, 14], M20: [2.5, 30, 12.5, 18, 21, 37, 3, 30, 17] };
function stdDims(type, size, socket) {
  const key = String(size || '').toUpperCase(), t = STD_SIZES[key]; if (!t) return null;
  const d = +key.slice(1);
  if (type === 'bolt') return socket ? { d, p: t[0], s: t[7], k: d, socket: true } : { d, p: t[0], s: t[1], k: t[2], socket: false };
  if (type === 'nut') return { d, p: t[0], s: t[1], h: t[3] };
  if (type === 'washer') return { d: t[4], d2: t[5], h: t[6] };
  return null;
}
// 고리(z, 반지름 함수)를 차례로 이어 닫힌 면을 만듦. loop=false면 처음·끝 고리를 축까지 막고, true면 끝 고리를 처음 고리에 이음(가운데가 뚫린 모양)
// 고리 순서: (반지름, z) 반평면에서 반시계 방향 — 바깥면은 위로, 구멍 안쪽 면은 아래로
function ringsGeom(rings, n, loop) {
  const P = rings.map(([z, r]) => { const a = new Float64Array(n * 3); for (let j = 0; j < n; j++) { const t = TAU * j / n, R = Math.max(0, r(t, z)); a[j * 3] = R * Math.cos(t); a[j * 3 + 1] = R * Math.sin(t); a[j * 3 + 2] = z; } return a; });
  const out = [], v = (a, j) => out.push(a[j * 3], a[j * 3 + 1], a[j * 3 + 2]);
  const band = (A, B) => { for (let j = 0; j < n; j++) { const k = (j + 1) % n; v(A, j); v(A, k); v(B, k); v(A, j); v(B, k); v(B, j); } };
  for (let i = 0; i + 1 < P.length; i++) band(P[i], P[i + 1]);
  if (loop) band(P[P.length - 1], P[0]);
  else {
    const A = P[0], B = P[P.length - 1];
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; out.push(0, 0, A[2]); v(A, k); v(A, j); out.push(0, 0, B[2]); v(B, j); v(B, k); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
}
const hexR = (s, t) => { const a = ((t % (Math.PI / 3)) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6; return s / 2 / Math.cos(a); };
// 나사산: z가 한 피치 오를 때 한 바퀴 도는 오른나사, 골 rmin ~ 산 rmax 사이의 사다리꼴 물결
function threadR(z, t, p, rmin, rmax) { let ph = z / p - t / TAU; ph -= Math.floor(ph); const w = Math.min(1, Math.max(0, (1 - Math.abs(2 * ph - 1)) * 1.5 - 0.25)); return rmin + (rmax - rmin) * w; }
function threadCheck(d, p, len) {
  if (!(p > 0)) throw new Error('피치는 0보다 커야 합니다'); if (p > d * 0.6) throw new Error('피치가 지름에 비해 너무 큽니다');
  if (len / p > 250) throw new Error('피치가 길이에 비해 너무 작습니다 — 피치를 키우거나 나사산 만들기를 끄세요');
}
function boltGeom(f) {
  const d = +f.d, l = +f.l, s = +f.s, k = +f.k, p = +f.p, socket = !!f.socket, N = 48;
  if (!(d > 0)) throw new Error('호칭 지름은 0보다 커야 합니다'); if (!(l > 0)) throw new Error('길이는 0보다 커야 합니다'); if (!(k > 0)) throw new Error('머리 높이는 0보다 커야 합니다');
  if (!(s > d)) throw new Error('머리 폭은 호칭 지름보다 커야 합니다');
  if (f.thread) threadCheck(d, p, l);
  const rings = [];
  if (socket) {
    // 육각 구멍(렌치 자리)부터: 구멍 바닥 → 구멍 벽을 내려와 → 머리 바깥
    const t = STD_SIZES['M' + d], key = Math.min(t ? t[8] : Math.round(d * 0.8 * 2) / 2, s * 0.7), dep = Math.min(k * 0.55, d * 0.6), c = Math.min(s * 0.04, k * 0.2);
    rings.push([dep, a => hexR(key, a)], [0, a => hexR(key, a)], [0, () => s / 2 - c], [c, () => s / 2], [k, () => s / 2]);
  } else {
    // 육각 머리: 바깥쪽 면 모서리를 30° 원뿔로 깎음
    const ch = Math.min(0.06 * s, k * 0.4), cone = z => 0.475 * s + z * 1.7320508;
    for (let i = 0; i <= 4; i++) { const z = ch * i / 4; rings.push([z, a => Math.min(hexR(s, a), cone(z))]); }
    rings.push([k, a => hexR(s, a)]);
  }
  const z1 = k + l;
  if (f.thread) {
    const r1 = (d - 1.0825 * p) / 2, b = l <= 2 * d + 6 ? l : 2 * d + 6, z0 = z1 - b, tip = r1 - 0.1 * p, m = Math.max(2, Math.ceil(b / p * 8));
    rings.push([k, () => d / 2]); if (z0 > k + 1e-6) rings.push([z0, () => d / 2]);
    for (let i = 1; i <= m; i++) { const z = z0 + b * i / m; rings.push([z, a => Math.min(threadR(z - k, a, p, r1, d / 2), tip + (z1 - z))]); }
  } else {
    const c = Math.min(d * 0.08, l * 0.3);
    rings.push([k, () => d / 2], [z1 - c, () => d / 2], [z1, () => d / 2 - c]);
  }
  const g = ringsGeom(rings, N, false);
  if (f.flip) { g.rotateX(Math.PI); g.translate(0, 0, k); }   // 머리를 위로: 머리 밑면이 놓는 높이에 오고 축은 아래로
  return g;
}
function nutGeom(f) {
  const d = +f.d, s = +f.s, h = +f.h, p = +f.p, N = 48;
  if (!(d > 0)) throw new Error('호칭 지름은 0보다 커야 합니다'); if (!(h > 0)) throw new Error('높이는 0보다 커야 합니다');
  if (!(s > d * 1.1)) throw new Error('맞변 거리는 호칭 지름보다 커야 합니다');
  if (f.thread) threadCheck(d, p, h);
  const ch = Math.min(0.06 * s, h * 0.3), cone = e => 0.475 * s + e * 1.7320508, rings = [];
  for (let i = 0; i <= 4; i++) { const z = ch * i / 4; rings.push([z, a => Math.min(hexR(s, a), cone(z))]); }
  for (let i = 4; i >= 0; i--) { const e = ch * i / 4; rings.push([h - e, a => Math.min(hexR(s, a), cone(e))]); }
  if (f.thread) {
    const r1 = (d - 1.0825 * p) / 2, m = Math.max(2, Math.ceil(h / p * 8));
    for (let i = 0; i <= m; i++) { const z = h - h * i / m, e = Math.min(z, h - z); rings.push([z, a => Math.max(threadR(z, a, p, r1, d / 2), d / 2 - e)]); }   // 양 끝은 접시 모양으로 벌어짐
  } else rings.push([h, () => d / 2], [0, () => d / 2]);
  return ringsGeom(rings, N, true);
}
// 인벌류트 평기어: 피치원 = 모듈 × 잇수, 이끝 = 모듈, 이뿌리 = 1.25 × 모듈
function gearGeom(f) {
  const m = +f.m, n = Math.round(+f.n), h = +f.h, bore = +f.bore || 0, pa = +f.pa * DEG;
  if (!(m > 0)) throw new Error('모듈은 0보다 커야 합니다'); if (!(h > 0)) throw new Error('이 폭은 0보다 커야 합니다');
  if (!(n >= 6 && n <= 200)) throw new Error('잇수는 6 ~ 200 사이여야 합니다'); if (!(+f.pa >= 10 && +f.pa <= 35)) throw new Error('압력각은 10° ~ 35° 사이여야 합니다');
  const rp = m * n / 2, ra = rp + m, rf = rp - 1.25 * m, rb = rp * Math.cos(pa), inv = a => Math.tan(a) - a;
  if (bore < 0 || bore / 2 > rf - 0.5 * m) throw new Error('축 구멍이 이뿌리원보다 작아야 합니다');
  const psi = R => Math.PI / (2 * n) - blHalf(f, m, rp) + inv(pa) - inv(Math.acos(Math.min(1, rb / R))), r0 = Math.max(rb, rf);
  if (psi(ra) <= 0) throw new Error('이 끝이 뾰족해집니다 — 압력각을 줄이거나 잇수를 늘리세요');
  const pts = [], P = (R, a) => pts.push(V2(R * Math.cos(a), R * Math.sin(a))), S = 7;
  for (let i = 0; i < n; i++) {
    const c = TAU * i / n;
    if (rf < rb - 1e-9) P(rf, c - psi(rb));
    for (let j = 0; j <= S; j++) { const R = r0 + (ra - r0) * j / S; P(R, c - psi(R)); }
    P(ra, c);
    for (let j = S; j >= 0; j--) { const R = r0 + (ra - r0) * j / S; P(R, c + psi(R)); }
    if (rf < rb - 1e-9) P(rf, c + psi(rb));
    P(rf, c + Math.PI / n);
  }
  const sh = new THREE.Shape(pts);
  if (bore > 0) { const hole = new THREE.Path(); hole.absarc(0, 0, bore / 2, 0, TAU, true); sh.holes.push(hole); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 48 });
  if (+f.rz) g.rotateZ(+f.rz * DEG);
  return g;
}
// 백래시: 피치원에서 이 두께를 bl만큼 얇게 (이 반쪽 각도로 돌려줌)
function blHalf(f, m, rp) {
  const bl = +f.bl || 0; if (!(bl >= 0 && bl <= 0.5 * m)) throw new Error('백래시는 0 이상, 모듈의 절반 이하여야 합니다');
  return bl / (2 * rp);
}
// 같은 점 수의 고리(V3 배열)들을 차례로, 마지막은 처음 고리에 이어 닫힌 메시로 — 두 고리의 같은 번호 점이 같으면 찌그러진 삼각형은 뺌
function loopSolid(rings) {
  const out = [], K = rings[0].length, same = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;
  const tri = (a, b, c) => { if (!same(a, b) && !same(b, c) && !same(a, c)) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); };
  for (let i = 0; i < rings.length; i++) {
    const A = rings[i], B = rings[(i + 1) % rings.length];
    for (let j = 0; j < K; j++) { const k = (j + 1) % K; tri(A[j], A[k], B[k]); tri(A[j], B[k], B[j]); }
  }
  const g = geomFrom(out); if (massProps(g).V < 0) flipWinding(g);
  return g;
}
// 이 하나의 옆모습을 n번 돌린 고리 [r, 각도]: r = 중심에서의 거리(베벨은 축에서 잰 각), psi(r) = 이 반쪽 각도, rf 이뿌리 · r0 인벌류트 시작 · ra 이끝
function toothLoop(n, rf, r0, ra, psi) {
  const S = 8, T = [], p0 = psi(r0), pa = psi(ra), step = 5 * DEG;
  if (pa <= 0) throw new Error('이 끝이 뾰족해집니다 — 압력각을 줄이거나 잇수를 늘리세요');
  if (p0 >= Math.PI / n) throw new Error('이뿌리가 서로 겹칩니다 — 압력각을 줄이세요');
  if (rf < r0) T.push([rf, -p0]);
  for (let j = 0; j <= S; j++) { const R = j === S ? ra : r0 + (ra - r0) * j / S; T.push([R, -psi(R)]); }
  const kt = 2 * Math.max(1, Math.ceil(pa / step)); for (let j = 1; j < kt; j++) T.push([ra, pa * (2 * j / kt - 1)]);
  for (let j = S; j >= 0; j--) { const R = j === S ? ra : r0 + (ra - r0) * j / S; T.push([R, psi(R)]); }
  if (rf < r0) T.push([rf, p0]);
  const gap = TAU / n - 2 * p0, kg = Math.max(2, Math.ceil(gap / step)); for (let j = 1; j < kg; j++) T.push([rf, p0 + gap * j / kg]);
  const O = []; for (let i = 0; i < n; i++) for (const [R, a] of T) O.push([R, a + TAU * i / n]);
  return O;
}
const invol = a => Math.tan(a) - a;
function gearCheck(f, n) {
  if (!(+f.m > 0)) throw new Error('모듈은 0보다 커야 합니다'); if (!(+f.h > 0)) throw new Error('이 폭은 0보다 커야 합니다');
  if (!(n >= 6 && n <= 200)) throw new Error('잇수는 6 ~ 200 사이여야 합니다'); if (!(+f.pa >= 10 && +f.pa <= 35)) throw new Error('압력각은 10° ~ 35° 사이여야 합니다');
}
// 헬리컬 기어: 모듈·압력각은 이에 직각인 단면(법선) 값 — 축 직각 단면은 모듈 m/cosβ, 압력각 atan(tanα/cosβ). dbl = 헤링본(가운데서 반대로)
function hgearPlan(f) {
  const m = +f.m, n = Math.round(+f.n), be = (+f.beta || 0) * DEG; gearCheck(f, n);
  if (!(+f.beta >= 0 && +f.beta <= 45)) throw new Error('나선각은 0° ~ 45° 사이여야 합니다');
  const mt = m / Math.cos(be), at = Math.atan(Math.tan(+f.pa * DEG) / Math.cos(be)), rp = mt * n / 2;
  return { m, n, be, mt, at, rp, ra: rp + m, rf: rp - 1.25 * m, rb: rp * Math.cos(at) };
}
function hgearGeom(f) {
  const { m, n, be, at, rp, ra, rf, rb } = hgearPlan(f), h = +f.h, bore = +f.bore || 0, rz = (+f.rz || 0) * DEG;
  if (bore < 0 || bore / 2 > rf - 0.5 * m) throw new Error('축 구멍이 이뿌리원보다 작아야 합니다');
  const dl = blHalf(f, m, rp), psi = R => Math.PI / (2 * n) - dl + invol(at) - invol(Math.acos(Math.min(1, rb / R)));
  const O = toothLoop(n, rf, Math.max(rb, rf), ra, psi), half = f.dbl ? h / 2 : h, tw = half * Math.tan(be) / rp * (f.left ? -1 : 1);
  const L = Math.max(1, Math.min(Math.ceil(Math.abs(tw) / (3 * DEG)), Math.floor(150000 / O.length))), lay = [];
  if (f.dbl) { for (let i = 0; i <= L; i++) lay.push([half * i / L, tw * i / L]); for (let i = 1; i <= L; i++) lay.push([i === L ? h : half + half * i / L, tw * (L - i) / L]); }
  else for (let i = 0; i <= L; i++) lay.push([i === L ? h : h * i / L, tw * i / L]);
  const ring = ([z, t], R) => O.map(([r, a]) => { const q = R == null ? r : R, c = a + t + rz; return V3(q * Math.cos(c), q * Math.sin(c), z); });
  const top = lay[lay.length - 1], up = lay.map(l => ring(l)), dn = lay.map(l => ring(l, bore / 2)).reverse();
  return loopSolid([...up, ring(top, rf), ...(bore > 0 ? dn : [dn[0], dn[dn.length - 1]]), ring(lay[0], rf)]);
}
// 랙: 피치선 = (x, y)를 지나는 X 방향 선, 이는 +Y 쪽, 폭 방향 Z. 잇수가 홀수면 가운데 이가 x에 옴
function rackPlan(f) {
  const m = +f.m, n = Math.round(+f.n), be = (+f.beta || 0) * DEG;
  if (!(m > 0)) throw new Error('모듈은 0보다 커야 합니다'); if (!(+f.h > 0)) throw new Error('이 폭은 0보다 커야 합니다');
  if (!(n >= 1 && n <= 500)) throw new Error('랙 잇수는 1 ~ 500 사이여야 합니다'); if (!(+f.pa >= 10 && +f.pa <= 30)) throw new Error('랙 압력각은 10° ~ 30° 사이여야 합니다');
  if (!(+f.beta >= 0 && +f.beta <= 45)) throw new Error('나선각은 0° ~ 45° 사이여야 합니다'); if (!(+f.hb > 0)) throw new Error('받침 두께는 0보다 커야 합니다');
  const p = Math.PI * m / Math.cos(be); return { m, n, be, p, L: n * p, at: Math.atan(Math.tan(+f.pa * DEG) / Math.cos(be)) };
}
function rackGeom(f) {
  const { m, n, be, p, L, at } = rackPlan(f), h = +f.h, ta = Math.tan(at), dl = blHalf(f, m, 1), w = y => p / 4 - dl - y * ta, yr = -1.25 * m;
  const pts = [V2(-L / 2, yr - +f.hb), V2(L / 2, yr - +f.hb), V2(L / 2, yr)];
  for (let i = n - 1; i >= 0; i--) { const c = (i - (n - 1) / 2) * p; pts.push(V2(c + w(yr), yr), V2(c + w(m), m), V2(c - w(m), m), V2(c - w(yr), yr)); }
  pts.push(V2(-L / 2, yr));
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: h, bevelEnabled: false }), P = g.attributes.position, k = Math.tan(be) * (f.left ? 1 : -1);
  if (k) { for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + P.getZ(i) * k); g.deleteAttribute('normal'); }
  return g;
}
// 직선 베벨 기어: 구면 인벌류트 치형, 모든 이가 원뿔 꼭짓점으로 모임. m = 큰 쪽 끝 모듈, n·n2 = 두 기어 잇수, sig = 축 사이 각, h = 이 폭(원뿔 모선 길이)
//  아래(z = 0)가 받침 바닥, 꼭짓점은 축 위 높이 H. pair면 상대 기어(n2)를 꼭짓점이 같은 자리에 맞물린 자세로
function bevelPlan(f) {
  const m = +f.m, n1 = Math.round(+f.n), n2 = Math.round(+f.n2), sg = +f.sig * DEG, hb = +f.hb; gearCheck(f, n1);
  if (!(n2 >= 6 && n2 <= 200)) throw new Error('짝 기어 잇수는 6 ~ 200 사이여야 합니다');
  if (!(+f.sig >= 30 && +f.sig <= 150)) throw new Error('축 사이 각은 30° ~ 150° 사이여야 합니다'); if (!(hb >= 0)) throw new Error('받침 높이는 0 이상이어야 합니다');
  const d1 = Math.atan2(Math.sin(sg), n2 / n1 + Math.cos(sg)), d2 = sg - d1, Re = m * n1 / (2 * Math.sin(d1));
  if (Math.max(d1, d2) > 80 * DEG) throw new Error('피치 원뿔이 너무 납작합니다 — 축 사이 각이나 잇수 비를 줄이세요');
  if (+f.h > Re * 0.5) throw new Error(`이 폭이 원뿔 거리의 절반(${+(Re / 2).toFixed(2)} mm)보다 큽니다 — 이 폭을 줄이세요`);
  const side = (n, d) => { const da = d + Math.atan(m / Re), df = d - Math.atan(1.25 * m / Re); return { n, d, da, df, H: Re * Math.cos(df) / Math.cos(df - d) + hb }; };
  return { m, Re, sg, a: side(n1, d1), b: side(n2, d2), hb };
}
function bevelGeom(f) {
  const pl = bevelPlan(f), { m, Re, sg } = pl, { n, d, da, df, H } = f.pair ? pl.b : pl.a, b = +f.h, bore = +f.bore || 0, al = +f.pa * DEG;
  const db = Math.asin(Math.sin(d) * Math.cos(al)), sb = Math.sin(db);
  const inv = t => t <= db ? 0 : Math.acos(Math.min(1, Math.cos(t) / Math.cos(db))) / sb - Math.acos(Math.min(1, Math.tan(db) / Math.tan(t)));
  const dl = blHalf(f, m, m * n / 2), psi = t => Math.PI / (2 * n) - dl + inv(d) - inv(t);
  const O = toothLoop(n, df, Math.max(db, df), da, psi), rz = (+f.rz || 0) * DEG + (f.pair ? Math.PI / n : 0);
  const ring = (R, th) => O.map(([t0, a]) => { const t = th == null ? t0 : th, q = R / Math.cos(t - d), c = a + rz; return V3(q * Math.sin(t) * Math.cos(c), q * Math.sin(t) * Math.sin(c), H - q * Math.cos(t)); });
  const circ = (r, z) => O.map(([, a]) => V3(r * Math.cos(a + rz), r * Math.sin(a + rz), z));
  const back = ring(Re, df), front = ring(Re - b, df), rB = Re / Math.cos(df - d) * Math.sin(df), rF = rB * (Re - b) / Re, zF = front[0].z;
  if (bore < 0 || bore / 2 > rF - 0.25 * m) throw new Error('축 구멍이 이뿌리원보다 작아야 합니다');
  for (const v of front) v.z = zF; for (const v of back) v.z = pl.hb;
  const g = loopSolid([ring(Re), ring(Re - b), front, circ(bore / 2, zF), circ(bore / 2, 0), pl.hb > 0 ? circ(rB, 0) : back, back]);
  if (f.pair) { const z = V3(-Math.sin(sg), 0, Math.cos(sg)), x = V3(-Math.cos(sg), 0, -Math.sin(sg)); g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, pl.a.H).multiply(new THREE.Matrix4().makeBasis(x, V3().crossVectors(z, x), z)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -H))); }
  return g;
}
// 치수 창·편집 창 안내
const GEARS = ['gear', 'hgear', 'rack', 'bevel'];
function gearInfoText(f) {
  const q = v => +v.toFixed(3);
  try {
    if (f.type === 'rack') { const r = rackPlan(f); return `랙 피치 ${q(r.p)} mm · 랙 길이 ${q(r.L)} mm · 피치선이 놓은 자리의 Y를 지납니다`; }
    if (f.type === 'bevel') { const r = bevelPlan(f), s = f.pair ? r.b : r.a; return `피치 원뿔각 ${q(s.d / DEG)}° · 원뿔 거리 ${q(r.Re)} mm · 바깥지름 Ø${q(2 * (r.m * s.n / 2 + r.m * Math.cos(s.d)))} · 두 축이 만나는 높이 ${q(r.a.H)} mm` + (f.pair ? ' · 짝 기어 자세 (잇수는 짝 기어 잇수)' : ''); }
    const r = hgearPlan({ ...f, beta: f.type === 'hgear' ? f.beta : 0 }), mn = Math.floor(2 * Math.cos(r.be) / Math.sin(r.at) ** 2);
    return `피치원 지름 Ø${q(2 * r.rp)} · 바깥지름 Ø${q(2 * r.ra)} mm` + (f.type === 'hgear' ? ' · 짝은 감는 방향이 반대여야 합니다' : '') + (r.n < mn ? ` · 잇수가 ${mn}보다 적어 랙이나 큰 기어와 맞물리면 이뿌리가 닿을 수 있습니다` : '');
  } catch (e) { return e.message; }
}
// 짝 기어: 피치원(피치 원뿔)이 맞닿고 이가 이 사이에 들어가는 자리·각도의 기본 도형. n = 짝 잇수 (없으면 같은 잇수, 랙이면 20)
function gearPair(f0, n) {
  const f = resolveFeat(f0, true), norm = (a, k) => +((a % (360 / k) + 360 / k) % (360 / k)).toFixed(6), base = clone(f0);
  for (const k of ['id', 'suppressed', 'name']) delete base[k];
  Object.assign(base, { op: 'new', target: '', x: +f.x, y: +f.y, z: +f.z });
  if (f.type === 'bevel') {
    if (n != null) throw new Error('베벨 기어의 짝 잇수는 짝 기어 잇수(n2) 값을 씁니다');
    const a = Math.round(+f.n), b = Math.round(+f.n2), k = f.pair ? [b, a] : [a, b];
    return { ...base, pair: !f.pair, rz: norm(-(+f.rz || 0) * k[0] / k[1], k[1]) };
  }
  if (f.type === 'rack') {
    const r = rackPlan(f), z = n ?? 20, rp = r.p * z / TAU, off = r.n % 2 ? 0 : r.p / 2, hel = r.be > 0; delete base.hb;
    if (!hel) { delete base.beta; delete base.left; }
    return { ...clone(DEFAULTS[hel ? 'hgear' : 'gear']), ...base, type: hel ? 'hgear' : 'gear', n: z, ...(hel ? { left: !f.left } : {}), y: +(+f.y + rp).toFixed(6), rz: norm(-90 + off / rp / DEG - 180 / z, z) };
  }
  const hel = f.type === 'hgear', r = hgearPlan({ ...f, beta: hel ? f.beta : 0 }), z = n ?? r.n, r2 = r.rp * z / r.n;
  return { ...base, ...(hel ? { left: !f.left } : {}), n: z, x: +(+f.x + r.rp + r2).toFixed(6), rz: norm(180 - (+f.rz || 0) * r.n / z - 180 / z, z) };
}
// 기어의 짝 랙: 기어 아래(−Y)에 피치선이 피치원에 닿게, 기어의 이 사이가 랙의 이에 오도록 X로 옮김
function gearRack(f0, n) {
  const f = resolveFeat(f0, true), hel = f.type === 'hgear', r = hgearPlan({ ...f, beta: hel ? f.beta : 0 }), z = n ?? 11, p = Math.PI * r.mt;
  if (f.dbl) throw new Error('헤링본 기어에 맞는 랙은 아직 만들 수 없습니다');
  const pit = 360 / r.n, gap = (+f.rz || 0) + pit / 2, k = Math.round((-90 - gap) / pit), dx = (gap + k * pit + 90) * DEG * r.rp + (z % 2 ? 0 : p / 2); // 아래쪽에 가장 가까운 이 사이
  return { ...clone(DEFAULTS.rack), type: 'rack', m: f0.m, n: z, h: f0.h, pa: f0.pa, bl: f0.bl, beta: hel ? f0.beta : 0, left: hel ? !f.left : false, x: +(+f.x + dx).toFixed(6), y: +(+f.y - r.rp).toFixed(6), z: +f.z };
}
const gearRackOf = (bid, n) => gearPairOf(bid, n, gearRack);
// 바디로 만든 짝 기어 피처 — 기어를 끌어 옮겼으면(크기·방향은 그대로) 그만큼 짝도 옮김
function gearPairOf(bid, n, make = gearPair) {
  const src = state.features.find(x => 'b' + x.id === String(bid)), b = findBody(String(bid));
  if (!src || !GEARS.includes(src.type) || !b) throw new Error('기어 바디를 고르세요 — 평기어·헬리컬 기어·랙 기어·베벨 기어');
  const p = make(src, n), g0 = toolGeom(resolveFeat(src, true), D.getEnts()); g0.computeBoundingBox();
  const A = g0.boundingBox, B = b.geom.boundingBox || (b.geom.computeBoundingBox(), b.geom.boundingBox), v = V3().subVectors(B.min, A.min);
  if (V3().subVectors(B.max, A.max).distanceTo(v) > 0.01) throw new Error('기어를 만든 뒤 돌리거나 모양을 바꿔서 짝 자리를 정할 수 없습니다 — 바꾸기 전에 짝을 만드세요');
  for (const k of ['x', 'y', 'z']) p[k] = +(p[k] + v[k]).toFixed(5);
  const fit = q => toolGeom(resolveFeat(q, true), D.getEnts());
  try { fit(p); } catch (e) { if (!(+p.bore > 0)) throw e; p.bore = 0; fit(p); } // 짝이 작아 축 구멍이 안 들어가면 구멍 없이
  return p;
}
// 나선 스프링(코일): 나선 중심선을 따라 선 단면(원 또는 정사각형)을 밀어 닫힌 메시로
//  d = 코일 지름(선 중심), wd = 선 지름(사각 단면이면 한 변), p = 피치, turns = 감은 수
//  closed = 양 끝 한 바퀴씩 피치를 선 지름(+4% 틈)으로 줄임, ground = 양 끝을 평평하게 깎음(선 반 굵기), left = 왼감기
function coilPlan(f) {
  const d = +f.d, wd = +f.wd, p = +f.p, turns = +f.turns;
  if (!(d > 0) || !(wd > 0)) throw new Error('코일 지름과 선 지름은 0보다 커야 합니다');
  if (!(d >= wd * 1.5)) throw new Error('코일 지름은 선 지름의 1.5배 이상이어야 합니다');
  if (!(turns >= 0.25 && turns <= 200)) throw new Error('감은 수는 0.25 ~ 200 사이여야 합니다');
  const al = Math.atan(p / (Math.PI * d)), side = f.sq ? wd * (Math.cos(al) + Math.sin(al)) : wd;   // 사각 단면은 나선각만큼 기울어 축 방향 폭이 조금 커짐
  if (!(p > side * 1.02)) throw new Error(`피치는 선 굵기보다 커야 합니다 (${+(side * 1.02).toFixed(3)} 초과) — 선끼리 겹칩니다`);
  const closed = !!f.closed;
  if (closed && turns < 2.5) throw new Error('끝 감김을 닫으려면 감은 수가 2.5 이상이어야 합니다');
  const R = d / 2, pe = side * 1.04, per = Math.max(12, Math.min(64, Math.floor(3000 / turns))), n = Math.max(4, Math.ceil(turns * per));
  const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const P = u => !closed ? p : pe + (p - pe) * Math.min(sm((u - 0.75) / 0.5), sm((turns - u - 0.75) / 0.5));
  const zs = new Float64Array(n + 1); let L = 0;
  for (let i = 1; i <= n; i++) { const u0 = turns * (i - 1) / n, u1 = turns * i / n, dz = (P(u0) + P(u1)) / 2 * (u1 - u0); zs[i] = zs[i - 1] + dz; L += Math.hypot(TAU * R * (u1 - u0), dz); }
  const H = zs[n] + wd;
  return { R, wd, n, turns, zs, L, H, Hg: f.ground ? H - wd : H, closed };
}
function coilGeom(f) {
  const c = coilPlan(f), { R, wd, n, turns, zs } = c, a = wd / 2, M = f.sq ? 4 : 24;
  const rings = [], ctr = [];
  for (let i = 0; i <= n; i++) {
    const th = TAU * turns * i / n, cs = Math.cos(th), sn = Math.sin(th);
    const dz = (zs[Math.min(n, i + 1)] - zs[Math.max(0, i - 1)]) / ((Math.min(n, i + 1) - Math.max(0, i - 1)) * TAU * turns / n);
    const Pc = V3(R * cs, R * sn, zs[i] + a), T = V3(-R * sn, R * cs, dz).normalize(), N = V3(-cs, -sn, 0), B = V3().crossVectors(T, N).normalize();
    const ring = [];
    for (let j = 0; j < M; j++) {
      const ph = f.sq ? Math.PI / 4 + TAU * j / 4 : TAU * j / M, r = f.sq ? a * Math.SQRT2 : a;
      ring.push(Pc.clone().addScaledVector(N, r * Math.cos(ph)).addScaledVector(B, r * Math.sin(ph)));
    }
    rings.push(ring); ctr.push(Pc);
  }
  const out = [], push = (p, q, r) => out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
  for (let i = 0; i < n; i++) { const A = rings[i], Bb = rings[i + 1]; for (let j = 0; j < M; j++) { const k = (j + 1) % M; push(A[j], A[k], Bb[k]); push(A[j], Bb[k], Bb[j]); } }
  for (let j = 0; j < M; j++) { const k = (j + 1) % M; push(ctr[0], rings[0][k], rings[0][j]); push(ctr[n], rings[n][j], rings[n][k]); }
  let g = geomFrom(out);
  if (massProps(g).V < 0) flipWinding(g);
  if (f.left) { g.scale(-1, 1, 1); flipWinding(g); }
  // 연삭: 바닥 z = a, 꼭대기 z = H − a 밖으로 나간 꼭짓점을 그 평면으로 눌러 붙임 — 선의 아래(위)쪽 면은 평면 위에서 겹치지 않는
  //   그래프 모양이라 반공간과의 교집합과 같고, 위상이 그대로라 닫힌 메시가 유지됨 (불리언 교집합은 가는 조각 때문에 틈이 남았음)
  if (f.ground) {
    const P = g.attributes.position.array, z0 = a, z1 = c.H - a;
    for (let i = 2; i < P.length; i += 3) P[i] = Math.min(z1, Math.max(z0, P[i])) - a;
    g.attributes.position.needsUpdate = true;
  }
  return g;
}
// 치수 창·편집 창 안내: 자유 길이·선 길이·감김 방향
function coilInfoText(f) {
  try { const c = coilPlan(f); return `자유 길이 ${+c.Hg.toFixed(2)} mm · 선 길이 ${+c.L.toFixed(1)} mm · 바깥지름 ${+(2 * c.R + (+f.wd)).toFixed(2)} mm`; }
  catch (e) { return e.message; }
}
// 이미지 밝기 → 높이. 위·아래·옆면을 모두 만들어 닫힌 솔리드로
// ---- 구멍 피처: 바디 면의 자리마다 축 = 면 법선(안쪽으로)인 회전체 도구를 만들어 빼기
const HOLE_KINDS = [['simple', '단순 구멍'], ['cbore', '카운터보어'], ['csink', '카운터싱크'], ['tap', '탭 (나사 구멍)']];
// 규격을 고르면 종류에 맞는 표준 치수 (볼트 지나는 구멍 = 와셔 안지름, 카운터보어 = 소켓 머리 지름 + 1 · 머리 높이 + 0.4, 카운터싱크 = 지름 2배·90°, 탭 = 호칭·피치)
function holeSize(kind, size) {
  const t = STD_SIZES[size]; if (!t) return null; const d = +size.slice(1);
  if (kind === 'tap') return { d, p: t[0] };
  if (kind === 'cbore') return { d: t[4], cd: t[7] + 1, cdepth: Math.round((d + 0.4) * 10) / 10 };
  if (kind === 'csink') return { d: t[4], cd: 2 * d, cang: 90 };
  return { d: t[4] };
}
function holePts(f) { return (f.pts || []).filter(q => Array.isArray(q) && q.length === 6 && q.every(v => isFinite(+v))); }
const holeOuterR = f => (f.kind === 'cbore' || f.kind === 'csink') && +f.cd > +f.d ? +f.cd / 2 : +f.d / 2;
// 도구 한 개 (지역 좌표: z = 0이 면, 구멍은 −z 쪽으로)
function holeToolLocal(f, L) {
  const d = +f.d, kind = f.kind, thru = !!f.thru, depth = thru ? L : +f.depth, r = d / 2;
  if (!(d > 0)) throw new Error('구멍 지름은 0보다 커야 합니다');
  if (!thru && !(depth > 0)) throw new Error('구멍 깊이는 0보다 커야 합니다 (뚫으려면 관통을 켜세요)');
  const e = Math.max(0.5, d * 0.25), rings = [];
  const tipOn = !thru && f.tip !== false, tip = (rr) => { if (tipOn) rings.push([-depth - rr / Math.tan(59 * DEG), () => 0]); };
  if (kind === 'tap') {
    const p = +f.p; threadCheck(d, p, depth);
    const r1 = (d - 1.0825 * p) / 2;
    tip(r1); rings.push([-depth, () => r1]);
    if (f.thread !== false) {
      const m = Math.max(2, Math.ceil(depth / p * 8));
      for (let i = 1; i < m; i++) { const z = -depth + depth * i / m; rings.push([z, a => threadR(z + depth, a, p, r1, r)]); }
      rings.push([0, () => r]);
    } else rings.push([0, () => r1]);
    rings.push([e, rings[rings.length - 1][1]]);
    return { g: ringsGeom(rings, f.thread !== false ? 48 : 64, false), R: r };
  }
  tip(r); rings.push([-depth, () => r]);
  if (kind === 'cbore') {
    const cd = +f.cd, cdep = +f.cdepth;
    if (!(cd > d)) throw new Error('카운터보어 지름은 구멍 지름보다 커야 합니다');
    if (!(cdep > 0)) throw new Error('카운터보어 깊이는 0보다 커야 합니다');
    if (!thru && cdep >= depth) throw new Error('카운터보어 깊이는 구멍 깊이보다 얕아야 합니다');
    rings.push([-cdep, () => r], [-cdep, () => cd / 2], [e, () => cd / 2]);
  } else if (kind === 'csink') {
    const cd = +f.cd, ang = +f.cang;
    if (!(cd > d)) throw new Error('카운터싱크 지름은 구멍 지름보다 커야 합니다');
    if (!(ang >= 30 && ang <= 150)) throw new Error('카운터싱크 각도는 30°~150° 사이로 하세요');
    const h = (cd - d) / 2 / Math.tan(ang / 2 * DEG);
    if (!thru && h >= depth) throw new Error('카운터싱크가 구멍 깊이보다 깊습니다 — 지름을 줄이거나 깊이를 늘리세요');
    rings.push([-h, () => r], [0, () => cd / 2], [e, () => cd / 2 + e * Math.tan(ang / 2 * DEG)]);
  } else rings.push([e, () => r]);
  return { g: ringsGeom(rings, 64, false), R: r };
}
function holeMatrix(q) {
  const p = V3(+q[0], +q[1], +q[2]), n = V3(+q[3], +q[4], +q[5]).normalize();
  return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n), V3(1, 1, 1));
}
function holeTools(f, scale) {
  const pts = holePts(f); if (!pts.length) throw new Error('구멍 자리를 하나 이상 고르세요 — 바디의 평평한 면을 클릭');
  if (pts.length > 100) throw new Error('구멍은 한 피처에 100개까지 만들 수 있습니다');
  const L = scale * 2 + 10;
  return pts.map(q => { const { g } = holeToolLocal(f, L); let t = prep(g); if (massProps(t).V < 0) flipWinding(t); t.applyMatrix4(holeMatrix(q)); t.computeVertexNormals(); t.computeBoundingBox(); return t; });
}
// ---- 플라스틱 부품: 나사 보스(원통 + 나사 구멍 + 거셋 리브)·스냅 핏 훅(외팔보 + 걸쇠) — 바디 면의 자리마다 면 법선 방향으로 세워 결합
const BOSS_KINDS = [['boss', '나사 보스'], ['snap', '스냅 핏 훅']];
// 셀프 태핑 나사용 보스 [아래 구멍 지름, 보스 바깥지름] — 플라스틱 설계 관행값 (바깥지름 ≈ 나사 지름 × 2.2~2.5)
const BOSS_SIZES = { M2: [1.7, 5], 'M2.5': [2.1, 6], M3: [2.5, 7], M4: [3.4, 9], M5: [4.2, 11] };
function bossSize(size) { const t = BOSS_SIZES[size]; return t ? { hd: t[0], d: t[1] } : null; }
const BOSS_E = 0.05; // 면 아래로 조금 묻어 면과 딱 겹치지 않게 (부피 차이는 결합하면 사라짐)
const bossR = f => f.kind === 'snap' ? Math.max(+f.w || 0, +f.t || 0) / 2 : (+f.d || 0) / 2;
// 지역 좌표의 도구 (z = 면 법선, z = 0이 면; 훅은 +x 쪽으로 걸쇠, 리브는 x축에서 시작) → {sol:[주 형상, 리브…], hol:[구멍]}
function bossLocal(f) {
  const ex = (pts, depth) => { const g = prep(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => V2(x, y))), { depth, bevelEnabled: false, curveSegments: 1 })); if (massProps(g).V < 0) flipWinding(g); return g; };
  const rev = rings => { const g = prep(ringsGeom(rings, 64, false)); if (massProps(g).V < 0) flipWinding(g); return g; };
  if (f.kind === 'snap') {
    const l = +f.l, t = +f.t, tt = +f.tt, w = +f.w, hk = +f.hk, la = +f.la, ra = +f.ra;
    if (!(l > 0)) throw new Error('보 길이는 0보다 커야 합니다');
    if (!(t > 0)) throw new Error('뿌리 두께는 0보다 커야 합니다');
    if (!(tt > 0 && tt <= t)) throw new Error('끝 두께는 0보다 크고 뿌리 두께 이하로 하세요');
    if (!(w > 0)) throw new Error('훅 폭은 0보다 커야 합니다');
    if (!(hk > 0)) throw new Error('걸쇠 높이는 0보다 커야 합니다');
    if (!(la >= 10 && la <= 80)) throw new Error('리드 각은 10°~80° 사이로 하세요');
    if (!(ra >= 30 && ra <= 90)) throw new Error('걸림 각은 30°~90° 사이로 하세요');
    // 옆에서 본 단면 (u = 걸쇠 쪽, v = 위): 앞면 u = 0, 뒷면은 뿌리 두께 t → 끝 두께 tt로 가늘어짐
    const v1 = l + hk / Math.tan(ra * DEG), H = v1 + hk / Math.tan(la * DEG), back = v => -(t + (tt - t) * Math.max(0, v) / H);
    const g = ex([[back(-BOSS_E), -BOSS_E], [0, -BOSS_E], [0, l], [hk, v1], [0, H], [-tt, H]], w);
    // (u, v, 두께) → (x, z, −y) — 오른손 좌표 유지, 폭은 가운데 기준
    g.applyMatrix4(new THREE.Matrix4().makeBasis(V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -w / 2)));
    return { sol: [g], hol: [], H };
  }
  const d = +f.d, h = +f.h, hd = +f.hd, hdep = +f.hdep, n = Math.round(+f.ribs), rt = +f.rt, rl = +f.rl, rh = +f.rh, R = d / 2, r = hd / 2;
  if (!(d > 0)) throw new Error('보스 바깥지름은 0보다 커야 합니다');
  if (!(h > 0)) throw new Error('보스 높이는 0보다 커야 합니다');
  if (!(hd >= 0)) throw new Error('나사 구멍 지름은 0 이상이어야 합니다 (0 = 구멍 없음)');
  if (hd > 0 && !(hd <= d - 0.4)) throw new Error('보스 바깥지름은 나사 구멍 지름보다 0.4 mm 넘게 커야 합니다');
  if (hd > 0 && !(hdep > 0)) throw new Error('나사 구멍 깊이는 0보다 커야 합니다');
  if (!(n >= 0 && n <= 8) || !isFinite(+f.ribs)) throw new Error('리브 수는 0~8개로 하세요');
  const sol = [rev([[-BOSS_E, () => R], [h, () => R]])], hol = [];
  if (n > 0) {
    if (!(rt > 0)) throw new Error('리브 두께는 0보다 커야 합니다');
    if (!(rt < d)) throw new Error('리브 두께는 보스 바깥지름보다 작아야 합니다');
    if (!(rl > 0)) throw new Error('리브 길이는 0보다 커야 합니다');
    if (!(rh > 0 && rh <= h)) throw new Error('리브 높이는 0보다 크고 보스 높이 이하로 하세요');
    const ov = Math.min(R * 0.6, rt / 2 + R * 0.2), a0 = (+f.ang || 0) * DEG;
    for (let i = 0; i < n; i++) {
      // 반지름 방향 단면: 보스 벽에서 리브 높이 → 바깥 끝에서 0 (삼각 거셋), 보스 안으로 ov만큼 묻힘
      const g = ex([[R - ov, -BOSS_E], [R + rl, -BOSS_E], [R + rl, 0], [R, rh], [R - ov, rh]], rt), a = a0 + TAU * i / n;
      g.applyMatrix4(new THREE.Matrix4().makeBasis(V3(Math.cos(a), Math.sin(a), 0), V3(0, 0, 1), V3(Math.sin(a), -Math.cos(a), 0)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -rt / 2)));
      sol.push(g);
    }
  }
  if (hd > 0) hol.push(rev([[h - hdep, () => r], [h + Math.max(0.5, r), () => r]]));
  return { sol, hol, H: h };
}
// 면 위 자리 → 지역 좌표 행렬 (z = 면 법선, x = 면 위의 기준 방향(faceBasis)을 걸쇠 방향°만큼 돌림 — 훅만; 리브는 bossLocal이 돌림)
function bossMatrix(q, ang) {
  const p = V3(+q[0], +q[1], +q[2]), n = V3(+q[3], +q[4], +q[5]).normalize(), B = faceBasis(n), a = (+ang || 0) * DEG;
  const x = B.x.clone().multiplyScalar(Math.cos(a)).addScaledVector(B.y, Math.sin(a)), y = V3().crossVectors(n, x);
  return new THREE.Matrix4().makeBasis(x, y, n).setPosition(p);
}
function bossTools(f) {
  const pts = holePts(f), nm = f.kind === 'snap' ? '훅' : '보스';
  if (!pts.length) throw new Error(`${nm} 자리를 하나 이상 고르세요 — 바디 면을 클릭`);
  if (pts.length > 50) throw new Error(`${nm}은(는) 한 피처에 50개까지 만들 수 있습니다`);
  const L = bossLocal(f);
  return pts.map(q => { const M = bossMatrix(q, f.kind === 'snap' ? f.ang : 0), tr = g => { const c = g.clone(); c.applyMatrix4(M); c.computeVertexNormals(); c.computeBoundingBox(); return c; }; return { sol: L.sol.map(tr), hol: L.hol.map(tr) }; });
}
// 편집 창 안내
function bossInfoText(f) {
  try {
    const L = bossLocal(f), n = holePts(f).length;
    if (f.kind === 'snap') { const e = 1.5 * (+f.t) * (+f.hk) / (+f.l) ** 2 * 100; return `전체 높이 ${fmt(+L.H.toFixed(2))} mm · 걸쇠 ${fmt(+f.hk)} mm · 뿌리 변형률 약 ${fmt(+e.toFixed(2))}% (곧은 보 공식 1.5·t·y/l²) · 자리 ${n}개`; }
    return `보스 Ø${fmt(+f.d)} × ${fmt(+f.h)} mm · 나사 구멍 Ø${fmt(+f.hd)} 깊이 ${fmt(+f.hdep)} mm · 리브 ${Math.round(+f.ribs)}개 · 자리 ${n}개`;
  } catch (e) { return e.message; }
}
// ---- 통풍구·그릴: 바디 면의 자리마다 영역(사각형·원) 안에 슬롯·둥근 구멍 배열을 면 법선 반대 방향으로 뚫음
const VENT_KINDS = [['slot', '슬롯'], ['round', '둥근 구멍']];
const VENT_AREAS = [['rect', '사각형'], ['circ', '원']];
const VENT_DIRS = [['x', '영역 폭 방향'], ['y', '영역 높이 방향']];
const VENT_MAX = 600;
const ventR = f => f.area === 'circ' ? (+f.ad || 0) / 2 : Math.min(+f.aw || 0, +f.ah || 0) / 2;
// 지역 좌표(면 = z 0, x = 영역 폭 방향)의 구멍 배치 → {open:[{t:'s', x0, x1, y, r} | {t:'c', x, y, r}], n, area, openA}
function ventLayout(f) {
  const circ = f.area === 'circ', m = +f.m, rib = +f.rib;
  if (circ) { if (!(+f.ad > 0)) throw new Error('영역 지름은 0보다 커야 합니다'); }
  else { if (!(+f.aw > 0)) throw new Error('영역 폭은 0보다 커야 합니다'); if (!(+f.ah > 0)) throw new Error('영역 높이는 0보다 커야 합니다'); }
  if (!(m >= 0)) throw new Error('테두리 여백은 0 이상이어야 합니다');
  if (!(rib > 0)) throw new Error('살 두께는 0보다 커야 합니다');
  const W = circ ? 0 : +f.aw - 2 * m, H = circ ? 0 : +f.ah - 2 * m, Ri = circ ? +f.ad / 2 - m : 0;
  if (circ ? !(Ri > 0) : !(W > 0 && H > 0)) throw new Error('테두리 여백이 영역보다 큽니다');
  const area = circ ? Math.PI * (+f.ad / 2) ** 2 : +f.aw * +f.ah, open = [];
  const cap = () => { if (open.length > VENT_MAX) throw new Error(`구멍이 너무 많습니다 (${VENT_MAX}개 넘음) — 살 두께나 구멍 크기를 키우세요`); };
  if (f.kind === 'round') {
    const d = +f.hd, r = d / 2, P = d + rib, st = !!f.stag, dy = st ? P * Math.sqrt(3) / 2 : P;
    if (!(d > 0)) throw new Error('구멍 지름은 0보다 커야 합니다');
    if (circ) {
      const R = Ri - r, J = Math.floor(R / dy + 1e-9);
      for (let j = -J; j <= J; j++) { const sh = st && j % 2 ? P / 2 : 0, y = j * dy, K = Math.ceil(R / P) + 1; for (let k = -K; k <= K; k++) { const x = k * P + sh; if (Math.hypot(x, y) <= R + 1e-9) { open.push({ t: 'c', x, y, r }); cap(); } } }
    } else {
      const ny = Math.floor((H - d) / dy + 1e-9) + 1, nx = Math.floor((W - d) / P + 1e-9) + 1;
      // 엇갈린 줄: 반 칸 더 들어가면 줄마다 ±¼칸씩 밀어 같은 수, 아니면 홀수 줄은 하나 적게 가운데에
      const wide = st && W - d >= (nx - 1) * P + P / 2 - 1e-9;
      if (H >= d && W >= d) for (let j = 0; j < ny; j++) {
        const odd = st && j % 2 === 1, cnt = odd && !wide ? nx - 1 : nx, y = (j - (ny - 1) / 2) * dy, sh = wide ? (odd ? P / 4 : -P / 4) : 0;
        for (let i = 0; i < cnt; i++) { open.push({ t: 'c', x: (i - (cnt - 1) / 2) * P + sh, y, r }); cap(); }
      }
    }
  } else {
    const sw = +f.sw, r = sw / 2, P = sw + rib, sl = +f.sl || 0, vert = f.dir === 'y';
    if (!(sw > 0)) throw new Error('슬롯 폭은 0보다 커야 합니다');
    if (!(sl >= 0)) throw new Error('슬롯 최대 길이는 0 이상이어야 합니다 (0 = 영역 끝까지)');
    if (sl > 0 && sl < sw) throw new Error('슬롯 최대 길이는 슬롯 폭 이상으로 하세요');
    const Wl = vert ? H : W, Hl = vert ? W : H, span = circ ? 2 * Ri : Hl, n = Math.floor((span - sw) / P + 1e-9) + 1;
    if (span >= sw) for (let k = 0; k < n; k++) {
      const y = (k - (n - 1) / 2) * P; let hx;
      if (circ) { const q = (Ri - r) ** 2 - y * y; if (q < 0) continue; hx = Math.sqrt(q); } else hx = Wl / 2 - r;
      if (hx < -1e-9) continue; hx = Math.max(0, hx);
      const T = 2 * hx + sw, cnt = sl > 0 && T > sl ? Math.ceil((T + rib) / (sl + rib) - 1e-9) : 1, Lp = (T - (cnt - 1) * rib) / cnt;
      for (let i = 0; i < cnt; i++) { const a = -hx - r + i * (Lp + rib); open.push({ t: 's', x0: a + r, x1: a + Lp - r, y, r }); cap(); }
    }
    if (vert) for (const o of open) { const { x0, x1, y } = o; o.x0 = -y; o.x1 = -y; o.y = 0; o.ya = x0; o.yb = x1; }
  }
  if (!open.length) throw new Error('영역이 너무 작아 구멍이 하나도 들어가지 않습니다 — 여백·구멍 크기를 줄이세요');
  let openA = 0; for (const o of open) openA += o.t === 'c' ? Math.PI * o.r * o.r : Math.PI * o.r * o.r + 2 * o.r * Math.abs(o.ya !== undefined ? o.yb - o.ya : o.x1 - o.x0);
  return { open, n: open.length, area, openA };
}
// 구멍 하나 = 볼록 다각형(반시계) — 원은 원 둘레, 슬롯은 양 끝 반원 + 직선
function ventPolys(L) {
  const seg = L.n > 200 ? 24 : 48, circ = (cx, cy, r) => { const P = []; for (let i = 0; i < seg; i++) { const a = TAU * i / seg; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return P; };
  return L.open.map(o => {
    const P = [], h = seg / 2, arc = (cx, cy, r, a0) => { for (let i = 0; i <= h; i++) { const a = a0 + Math.PI * i / h; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
    if (o.t === 'c') return circ(o.x, o.y, o.r);
    if (o.ya !== undefined) { if (o.yb - o.ya < 1e-9) return circ(o.x0, o.ya, o.r); arc(o.x0, o.yb, o.r, 0); arc(o.x0, o.ya, o.r, Math.PI); return P; }
    if (o.x1 - o.x0 < 1e-9) return circ(o.x0, o.y, o.r);
    arc(o.x1, o.y, o.r, -Math.PI / 2); arc(o.x0, o.y, o.r, Math.PI / 2); return P;
  });
}
// 볼록 다각형들을 z0 → z1 기둥으로 (닫힌 메시, 바깥 법선) — 뚜껑은 가운데 점 부채꼴
function prismsGeom(polys, z0, z1) {
  const out = [], tri = (a, b, c) => out.push(...a, ...b, ...c);
  for (const P of polys) {
    const n = P.length; let cx = 0, cy = 0; for (const [x, y] of P) { cx += x / n; cy += y / n; }
    for (let i = 0; i < n; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % n];
      tri([cx, cy, z1], [ax, ay, z1], [bx, by, z1]); tri([cx, cy, z0], [bx, by, z0], [ax, ay, z0]);
      tri([ax, ay, z0], [bx, by, z0], [bx, by, z1]); tri([ax, ay, z0], [bx, by, z1], [ax, ay, z1]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g;
}
function ventTools(f, scale) {
  const pts = holePts(f);
  if (!pts.length) throw new Error('통풍구 자리를 하나 이상 고르세요 — 바디 면을 클릭');
  if (pts.length > 20) throw new Error('통풍구는 한 피처에 20개까지 만들 수 있습니다');
  if (!f.thru && !(+f.depth > 0)) throw new Error('깊이는 0보다 커야 합니다');
  const L = ventLayout(f), depth = f.thru ? scale * 2 + 10 : +f.depth;
  const g = prep(prismsGeom(ventPolys(L), -depth, BOSS_E));
  if (massProps(g).V < 0) flipWinding(g);
  return pts.map(q => { const t = g.clone(); t.applyMatrix4(bossMatrix(q, f.ang)); t.computeVertexNormals(); t.computeBoundingBox(); return t; });
}
// 영역 테두리 (지역 좌표 점 목록, 닫힘)
function ventOutline(f) {
  if (f.area === 'circ') { const R = (+f.ad || 0) / 2, p = []; for (let i = 0; i <= 64; i++) { const a = TAU * i / 64; p.push([R * Math.cos(a), R * Math.sin(a)]); } return p; }
  const w = (+f.aw || 0) / 2, h = (+f.ah || 0) / 2; return [[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]];
}
function ventInfoText(f) {
  try {
    const L = ventLayout(f), n = holePts(f).length, nm = f.kind === 'round' ? '둥근 구멍' : '슬롯';
    return `${nm} ${L.n}개 · 열린 넓이 ${fmt(+L.openA.toFixed(1))} mm² (영역의 ${fmt(+(L.openA / L.area * 100).toFixed(1))}%) · 자리 ${n}개`;
  } catch (e) { return e.message; }
}
// ---- 면 밀기·당기기: 고른 평평한 면의 윤곽(이어진 한 조각)을 면 법선 방향으로 돌출해 붙이거나(+) 안쪽으로 잘라냄(−)
// 같은 평면의 삼각형들 → 2D로 투영 → 서로 상쇄되지 않는 변 조각만 남겨 경계 고리 → 클릭한 점을 품은 바깥 고리 + 그 안의 구멍
function faceRegion(g, fc, scale) {
  const { p, n } = faceOf(fc), a = g.attributes.position.array, tp = Math.max(0.01, scale * 1e-4), tol = Math.max(1e-5, scale * 1e-6);
  const u = Math.abs(n.z) < 0.9 ? V3(0, 0, 1).cross(n).normalize() : V3(1, 0, 0).cross(n).normalize(), v = V3().crossVectors(n, u);
  const o = p.clone(); // 면 위의 점 (클릭한 자리)
  const to2 = P => { const d = V3().subVectors(P, o); return V2(d.dot(u), d.dot(v)); };
  const A = V3(), B = V3(), C = V3(), patch = [], lines = new Map(), groups = [];
  const lineOf = (P, Q) => {
    let dx = Q.x - P.x, dy = Q.y - P.y; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    let s = 1; if (dx < -1e-12 || (Math.abs(dx) <= 1e-12 && dy < 0)) { dx = -dx; dy = -dy; s = -1; }
    const off = -dy * P.x + dx * P.y, ka = Math.round(Math.atan2(dy, dx) * 1e4), ko = Math.round(off / (tol * 100));
    let gr = null;
    for (let i = -1; i <= 1 && !gr; i++) for (let j = -1; j <= 1 && !gr; j++) for (const c of lines.get((ka + i) + ',' + (ko + j)) || []) if (Math.abs(c.dx * dy - c.dy * dx) < 2e-4 && Math.abs(c.off - off) < tol * 100) { gr = c; break; }
    if (!gr) { gr = { dx, dy, off, iv: [] }; groups.push(gr); const k = ka + ',' + ko; if (!lines.has(k)) lines.set(k, []); lines.get(k).push(gr); }
    const t0 = P.x * gr.dx + P.y * gr.dy, t1 = Q.x * gr.dx + Q.y * gr.dy;
    gr.iv.push(t0 < t1 ? [t0, t1, s] : [t1, t0, s]);
  };
  for (let i = 0; i < a.length; i += 9) {
    A.set(a[i], a[i + 1], a[i + 2]); B.set(a[i + 3], a[i + 4], a[i + 5]); C.set(a[i + 6], a[i + 7], a[i + 8]);
    const tn = V3().subVectors(B, A).cross(V3().subVectors(C, A)); if (tn.lengthSq() < 1e-14) continue; tn.normalize();
    if (!(tn.dot(n) > 0.9999 && Math.abs(n.dot(V3().subVectors(A, p))) < tp && Math.abs(n.dot(V3().subVectors(B, p))) < tp && Math.abs(n.dot(V3().subVectors(C, p))) < tp)) continue;
    patch.push(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], a[i + 6], a[i + 7], a[i + 8]);
    const q = [to2(A), to2(B), to2(C)];
    for (let k = 0; k < 3; k++) { const P = q[k], Q = q[(k + 1) % 3]; if (P.distanceTo(Q) > tol) lineOf(P, Q); }
  }
  if (!patch.length) return null;
  // 직선마다 조각을 끝점에서 나눠 방향 합이 0이 아닌 조각 = 경계 (면이 왼쪽에 오도록 방향을 맞춤)
  const segs = [];
  for (const gr of groups) {
    const cuts = [...new Set(gr.iv.flatMap(x => [x[0], x[1]]))].sort((x, y) => x - y), m = [];
    for (let i = 0; i + 1 < cuts.length; i++) { if (cuts[i + 1] - cuts[i] < tol) continue; const c0 = cuts[i], c1 = cuts[i + 1], mid = (c0 + c1) / 2; let s = 0; for (const x of gr.iv) if (x[0] <= mid && x[1] >= mid) s += x[2]; if (s) m.push([c0, c1, Math.sign(s)]); }
    // 같은 방향으로 이어지는 조각은 하나로
    for (let i = 0; i < m.length; i++) { const x = m[i]; let j = i; while (j + 1 < m.length && m[j + 1][2] === x[2] && Math.abs(m[j + 1][0] - m[j][1]) < tol) j++; const e0 = x[0], e1 = m[j][1]; i = j;
      const pt = t => V2(gr.dx * t - gr.dy * gr.off, gr.dy * t + gr.dx * gr.off);
      segs.push(x[2] > 0 ? [pt(e0), pt(e1)] : [pt(e1), pt(e0)]); }
  }
  if (segs.length < 3) return null;
  // 끝점끼리 이어 고리 만들기 — 못 닫은 사슬이 있으면 이음 허용 거리를 불리언 오차(0.004 mm)까지 넓혀 한 번 더
  const chain = cell => {
  const grid = new Map(), K = P => Math.round(P.x / cell) + ',' + Math.round(P.y / cell); let bad = 0;
  segs.forEach((s, i) => { const k = K(s[0]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const used = new Uint8Array(segs.length), loops = [];
  const nextOf = (P, dir) => {
    let best = -1, bestA = Infinity; const kx = Math.round(P.x / cell), ky = Math.round(P.y / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const si of grid.get((kx + i) + ',' + (ky + j)) || []) {
      if (used[si] || segs[si][0].distanceTo(P) > cell) continue;
      const d = V2().subVectors(segs[si][1], segs[si][0]).normalize(); let ang = Math.atan2(dir.x * d.y - dir.y * d.x, dir.x * d.x + dir.y * d.y); // 왼쪽으로 꺾일수록 큼
      ang = -ang; if (ang < bestA) { bestA = ang; best = si; } // 가장 오른쪽으로 꺾는 쪽 = 면 조각을 가장 좁게 감음
    }
    return best;
  };
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue; used[s0] = 1; const L = [segs[s0][0]]; let cur = s0, guard = 0;
    while (guard++ < segs.length + 2) {
      const end = segs[cur][1]; if (end.distanceTo(L[0]) <= cell && L.length > 2) break;
      const nx = nextOf(end, V2().subVectors(segs[cur][1], segs[cur][0]).normalize()); if (nx < 0) break;
      used[nx] = 1; L.push(segs[nx][0]); cur = nx;
    }
    if (L.length < 3 || segs[cur][1].distanceTo(L[0]) > cell) { bad++; continue; }
    // 한 직선 위의 꼭짓점 빼기
    const c = L.filter((P, i) => { const Pm = L[(i - 1 + L.length) % L.length], Pn = L[(i + 1) % L.length]; const ux = P.x - Pm.x, uy = P.y - Pm.y, wx = Pn.x - P.x, wy = Pn.y - P.y; return Math.abs(ux * wy - uy * wx) > tol * Math.hypot(ux, uy, wx, wy) * 0.5 || ux * wx + uy * wy < 0; });
    if (c.length >= 3) loops.push({ pts: c, area: THREE.ShapeUtils.area(c) });
  }
  return { loops, bad };
  };
  let { loops, bad } = chain(tol * 50);
  if (bad && 4 * CSG_EPS > tol * 50) { const r2 = chain(4 * CSG_EPS); if (r2.bad < bad) loops = r2.loops; }
  const inside = (P, L) => { let w = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a.y > P.y) !== (b.y > P.y) && P.x < (b.x - a.x) * (P.y - a.y) / (b.y - a.y) + a.x) w = !w; } return w; };
  const outers = loops.filter(l => l.area > 0).sort((x, y) => x.area - y.area), holesL = loops.filter(l => l.area < 0);
  const P0 = to2(p), out = outers.find(l => inside(P0, l.pts)); if (!out) return null;
  const holes = holesL.filter(h => inside(h.pts[0], out.pts) && !outers.some(o2 => o2 !== out && o2.area < out.area && inside(h.pts[0], o2.pts) && inside(o2.pts[0], out.pts)));
  if (holes.some(h => inside(P0, h.pts))) return null;
  // 곡면을 잘게 나눈 조각(경계 대부분이 실제 모서리가 아님)은 평평한 면으로 치지 않음
  const es = edgeSegs(g), to3 = q => o.clone().addScaledVector(u, q.x).addScaledVector(v, q.y), cp = V3(), etol = Math.max(0.01, scale * 2e-4);
  let real = 0, all = 0;
  for (const L of [out.pts, ...holes.map(h => h.pts)]) for (let i = 0; i < L.length; i++) {
    const A3 = to3(L[i]), B3 = to3(L[(i + 1) % L.length]), len = A3.distanceTo(B3), M3 = A3.clone().add(B3).multiplyScalar(0.5); all += len;
    if (es.some(([E0, E1]) => new THREE.Line3(E0, E1).closestPointToPoint(M3, true, cp).distanceTo(M3) < etol)) real += len;
  }
  if (real < all * 0.5) return null;
  // 이 조각에 든 삼각형만 강조
  const mine = []; for (let i = 0; i < patch.length; i += 9) { const c = to2(V3((patch[i] + patch[i + 3] + patch[i + 6]) / 3, (patch[i + 1] + patch[i + 4] + patch[i + 7]) / 3, (patch[i + 2] + patch[i + 5] + patch[i + 8]) / 3)); if (inside(c, out.pts) && !holes.some(h => inside(c, h.pts))) mine.push(...patch.slice(i, i + 9)); }
  return { o, u, v, n, outer: out.pts, holes: holes.map(h => h.pts), area: out.area + holes.reduce((s, h) => s + h.area, 0), patch: mine,
    has: P => { const q = to2(P); return inside(q, out.pts) && !holes.some(h => inside(q, h.pts)); } };
}
function pushPullTool(R, dist, scale) {
  const sh = new THREE.Shape(R.outer.slice());
  for (const h of R.holes) sh.holes.push(new THREE.Path(h.slice()));
  const e = Math.max(0.05, scale * 1e-3), pull = dist > 0, depth = pull ? dist : -dist + e;
  let g = prep(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 1 }));
  if (massProps(g).V < 0) flipWinding(g);
  const m = new THREE.Matrix4().makeBasis(R.u, R.v, R.n).setPosition(R.o).multiply(new THREE.Matrix4().makeTranslation(0, 0, pull ? 0 : dist));
  g.applyMatrix4(m); g.computeVertexNormals(); g.computeBoundingBox(); return g;
}
// ---- 구배(빼기 기울기): 빼는 방향에 나란한 평평한 옆면을 중립 평면을 축으로 각도만큼 기울임 (금형에서 빠지도록)
// 메시 꼭짓점을 빼는 방향에 수직으로만 옮김 — 고른 면 위의 점은 n·x = c − h·tanθ (h = 중립 평면에서의 높이),
// 이웃한 고르지 않은 옆면 위의 점은 그 면을 벗어나지 않게(최소제곱) → 윗면·바닥은 평평하게 남고 메시는 닫힌 채로
const TAPER_DIRS = { z: V3(0, 0, 1), '-z': V3(0, 0, -1), x: V3(1, 0, 0), '-x': V3(-1, 0, 0), y: V3(0, 1, 0), '-y': V3(0, -1, 0) };
// 빼는 방향: ±X·±Y·±Z 또는 직접 입력한 방향(dx, dy, dz)
function taperDir(f) {
  if (f.dir !== 'custom') return (TAPER_DIRS[f.dir] || TAPER_DIRS.z).clone();
  const d = V3(+f.dx || 0, +f.dy || 0, +f.dz || 0); if (!(d.lengthSq() > 1e-12)) throw new Error('빼는 방향의 길이가 0입니다 — 방향 X·Y·Z를 넣으세요'); return d.normalize();
}
// 곡면(원통 보스·둥근 구멍 등): 클릭한 삼각형에서 시작해 이웃 각이 30° 미만이고 빼는 방향에 나란한 삼각형을 꼭짓점으로 이어 모음
function curvedRegion(g, fc, scale, Dv) {
  const { p, n } = faceOf(fc), a = g.attributes.position.array, q = Math.max(1e-5, scale * 1e-7), tp = Math.max(0.01, scale * 1e-4), nT = a.length / 9;
  const key = j => Math.round(a[j] / q) + ',' + Math.round(a[j + 1] / q) + ',' + Math.round(a[j + 2] / q);
  const tri = new THREE.Triangle(), cp = V3(), nor = [], vt = new Map(), setT = t => { const i = t * 9; tri.a.set(a[i], a[i + 1], a[i + 2]); tri.b.set(a[i + 3], a[i + 4], a[i + 5]); tri.c.set(a[i + 6], a[i + 7], a[i + 8]); return tri; };
  let seed = -1, best = Infinity;
  for (let t = 0; t < nT; t++) {
    const m = V3(); setT(t).getNormal(m); nor.push(m);
    for (let k = 0; k < 3; k++) { const kk = key(t * 9 + k * 3); let l = vt.get(kk); if (!l) vt.set(kk, l = []); l.push(t); }
    if (m.dot(n) > 0.99) { const d = tri.closestPointToPoint(p, cp).distanceTo(p); if (d < best) { best = d; seed = t; } }
  }
  if (seed < 0 || best > tp * 5) return null;
  if (Math.abs(nor[seed].dot(Dv)) > 2e-3) return { curved: true, nonpar: true, tris: new Set(), patch: [], n: nor[seed].clone(), has: () => false };
  const tris = new Set([seed]), st = [seed], cosA = Math.cos(30 * DEG);
  while (st.length) { const t = st.pop(); for (let k = 0; k < 3; k++) for (const u of vt.get(key(t * 9 + k * 3))) { if (tris.has(u)) continue; const m = nor[u]; if (m.lengthSq() < 0.5 || Math.abs(m.dot(Dv)) > 2e-3 || m.dot(nor[t]) < cosA) continue; tris.add(u); st.push(u); } }
  const patch = []; for (const t of tris) for (let j = 0; j < 9; j++) patch.push(a[t * 9 + j]);
  const has = P => { for (const t of tris) if (setT(t).closestPointToPoint(P, cp).distanceTo(P) < tp) return true; return false; };
  return { curved: true, tris, patch, n: nor[seed].clone(), has };
}
// 구배할 면 = 평평한 면(faceRegion) 또는 곡면 묶음(curvedRegion)
// 평평한 면에 매끄럽게 이어진 곡면(모깎기 모서리 등)이 있으면 이어진 부분 전체를 한 면으로 (접한 면 묶음)
function taperRegion(g, fc, scale, Dv) {
  const R = faceRegion(g, fc, scale); if (!R) return curvedRegion(g, fc, scale, Dv);
  if (Math.abs(R.n.dot(Dv)) > 1e-3) return R;
  const C = curvedRegion(g, fc, scale, Dv), a = g.attributes.position.array, m = V3(), tri = new THREE.Triangle();
  if (C && !C.nonpar) for (const t of C.tris) { const i = t * 9; tri.a.set(a[i], a[i + 1], a[i + 2]); tri.b.set(a[i + 3], a[i + 4], a[i + 5]); tri.c.set(a[i + 6], a[i + 7], a[i + 8]); tri.getNormal(m); if (m.dot(R.n) < 0.99999) return C; }
  return R;
}
function taperNeutral(f, g, Dv, regs) {
  if (f.ref === 'abs') { const v = +f.h0; if (!isFinite(v)) throw new Error('중립 평면 위치가 숫자가 아닙니다'); return v; }
  if (f.ref === 'fmin' || f.ref === 'fmax') { let lo = Infinity, hi = -Infinity; for (const R of regs || []) { const a = R.patch || []; for (let i = 0; i < a.length; i += 3) { const h = a[i] * Dv.x + a[i + 1] * Dv.y + a[i + 2] * Dv.z; if (h < lo) lo = h; if (h > hi) hi = h; } } if (isFinite(lo)) return f.ref === 'fmax' ? hi : lo; }
  const a = g.attributes.position.array; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.length; i += 3) { const h = a[i] * Dv.x + a[i + 1] * Dv.y + a[i + 2] * Dv.z; if (h < lo) lo = h; if (h > hi) hi = h; }
  return f.ref === 'max' ? hi : lo;
}
function taperGeom(g, regs, Dv, h0, th, scale) {
  const src = g.attributes.position.array, a = new Float32Array(src), q = Math.max(1e-5, scale * 1e-7), tp = Math.max(0.01, scale * 1e-4), etol = Math.max(0.01, scale * 2e-4), tn = Math.tan(th);
  const e1 = Math.abs(Dv.z) < 0.9 ? V3(0, 0, 1).cross(Dv).normalize() : V3(1, 0, 0).cross(Dv).normalize(), e2 = V3().crossVectors(Dv, e1);
  const key = (x, y, z) => Math.round(x / q) + ',' + Math.round(y / q) + ',' + Math.round(z / q);
  const verts = new Map(); // key → {P, ns:[side normals], idx:[]}
  const A = V3(), B = V3(), C = V3(), capE = new Map(), ctri = new Set();
  for (const R of regs) if (R.curved) for (const t of R.tris) ctri.add(t);
  const cbox = new THREE.Box3(), cfac = [];
  for (let i = 0; i < a.length; i += 9) {
    A.set(a[i], a[i + 1], a[i + 2]); B.set(a[i + 3], a[i + 4], a[i + 5]); C.set(a[i + 6], a[i + 7], a[i + 8]);
    const n = V3().subVectors(B, A).cross(V3().subVectors(C, A)); const ok = n.lengthSq() > 1e-14; if (ok) n.normalize();
    const cn = ok && ctri.has(i / 9) ? n.clone().addScaledVector(Dv, -n.dot(Dv)).normalize() : null;
    if (cn) { cbox.expandByPoint(A).expandByPoint(B).expandByPoint(C); cfac.push({ T: new THREE.Triangle(A.clone(), B.clone(), C.clone()), n: cn }); }
    // 옆면 삼각형의 변 가운데 빼는 방향에 수직인 것 = 윗면·바닥의 경계선 후보 (높이별로 모음)
    if (ok && Math.abs(n.dot(Dv)) < 0.9999) for (let k = 0; k < 3; k++) { const P = [A, B, C][k], Q = [A, B, C][(k + 1) % 3], hp = P.dot(Dv); if (Math.abs(Q.dot(Dv) - hp) > tp) continue; const hk = Math.round(hp / tp); let l = capE.get(hk); if (!l) capE.set(hk, l = []); l.push([P.clone(), Q.clone()]); }
    for (let k = 0; k < 3; k++) {
      const j = i + k * 3, kk = key(a[j], a[j + 1], a[j + 2]); let v = verts.get(kk);
      if (!v) verts.set(kk, v = { P: V3(a[j], a[j + 1], a[j + 2]), ns: [], idx: [], nb: new Set(), cap: true, cr: [] });
      v.idx.push(j); if (cn && !v.cr.some(m => m.dot(cn) > 0.9999)) v.cr.push(cn); if (ok && Math.abs(n.dot(Dv)) < 0.9999) v.cap = false;
      for (let m = 1; m < 3; m++) { const jj = i + ((k + m) % 3) * 3; v.nb.add(key(a[jj], a[jj + 1], a[jj + 2])); }
      if (ok && Math.abs(n.dot(Dv)) < 1e-4 && !v.ns.some(m => m.dot(n) > 0.9999)) v.ns.push(n.clone());
    }
  }
  const hz = regs.filter(R => !R.curved).map(R => { const nh = R.n.clone().addScaledVector(Dv, -R.n.dot(Dv)).normalize(); return { R, nh }; });
  const near = (R, P) => { const d = V3().subVectors(P, R.o), x = d.dot(R.u), y = d.dot(R.v); for (const L of [R.outer, ...R.holes]) for (let i = 0; i < L.length; i++) { const p0 = L[i], p1 = L[(i + 1) % L.length], dx = p1.x - p0.x, dy = p1.y - p0.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - p0.x) * dx + (y - p0.y) * dy) / l2)) : 0; if (Math.hypot(x - p0.x - t * dx, y - p0.y - t * dy) < etol) return true; } return false; };
  // 곡면 삼각형의 변 위에 놓인 T자 이음 꼭짓점(CSG)도 그 삼각형 평면을 따라 옮김
  if (cfac.length) { cbox.expandByScalar(etol); const cq = V3(); let budget = 2e7;
    for (const v of verts.values()) { if (v.cr.length || !cbox.containsPoint(v.P)) continue; if ((budget -= cfac.length) < 0) break; for (const F of cfac) if (F.T.closestPointToPoint(v.P, cq).distanceTo(v.P) < etol && !v.cr.some(m => m.dot(F.n) > 0.9999)) v.cr.push(F.n); } }
  let moved = 0;
  for (const v of verts.values()) {
    const P = v.P, h = P.dot(Dv) - h0, rows = v.cr.map(m => ({ n: m, b: -h * tn, w: 100 }));
    for (const { R, nh } of hz) if (Math.abs(R.n.dot(V3().subVectors(P, R.o))) < tp && (R.has(P) || near(R, P)) && !rows.some(r => r.n.dot(nh) > 0.9999)) rows.push({ n: nh, b: -h * tn, w: 100 });
    if (!rows.length) continue;
    for (const m of v.ns) if (!rows.some(r => Math.abs(r.n.dot(m)) > 0.9999)) rows.push({ n: m, b: 0, w: 1 });
    let d;
    const solve = rs => { let m11 = 0, m12 = 0, m22 = 0, r1 = 0, r2 = 0; for (const r of rs) { const x = r.n.dot(e1), y = r.n.dot(e2); m11 += r.w * x * x; m12 += r.w * x * y; m22 += r.w * y * y; r1 += r.w * x * r.b; r2 += r.w * y * r.b; } const det = m11 * m22 - m12 * m12; if (Math.abs(det) < 1e-9 * Math.max(1, m11 * m22)) return null; return e1.clone().multiplyScalar((r1 * m22 - r2 * m12) / det).addScaledVector(e2, (m11 * r2 - m12 * r1) / det); };
    if (rows.length === 1) d = rows[0].n.clone().multiplyScalar(rows[0].b);
    else d = solve(rows) || solve(rows.filter(r => r.w > 1)) || rows[0].n.clone().multiplyScalar(rows[0].b);
    v.d = d; v.fix = true;
    if (d.lengthSq() < 1e-24) continue;
    moved++;
  }
  // 윗면·바닥(빼는 방향에 수직인 평면) 안쪽 꼭짓점은 평면 안에서 자유롭게 옮길 수 있음 →
  // 옮긴 모서리 가까이의 가는 삼각형이 뒤집히지 않도록 옮긴 양을 이웃에 고르게 퍼뜨림(조화 보간)
  // 윗면·바닥 경계(옆면과 만나는 선) 위의 꼭짓점은 고정 — T자 이음 꼭짓점이 경계를 벗어나면 틈이 생김
  const onRim = P => { const hk = Math.round(P.dot(Dv) / tp), cp = V3(); for (let d = -1; d <= 1; d++) for (const [E0, E1] of capE.get(hk + d) || []) if (new THREE.Line3(E0, E1).closestPointToPoint(P, true, cp).distanceTo(P) < etol * 0.1) return true; return false; };
  const free = [];
  { const seen = new Set(), st = []; for (const [k, v] of verts) if (v.d && v.d.lengthSq() > 1e-24) { seen.add(k); st.push(k); }
    while (st.length) { const k = st.pop(); for (const nk of verts.get(k).nb) { if (seen.has(nk)) continue; const w = verts.get(nk); if (!w || w.fix || !w.cap) continue; seen.add(nk); if (onRim(w.P)) { w.fix = true; w.d = V3(); continue; } w.d = V3(); free.push(w); st.push(nk); } } }
  for (let it = 0; it < 200 && free.length; it++) {
    let ch = 0;
    for (const w of free) { const m = V3(); let c = 0; for (const nk of w.nb) { const u = verts.get(nk); if (u) { if (u.d) m.add(u.d); c++; } } if (!c) continue; m.multiplyScalar(1 / c); m.addScaledVector(Dv, -m.dot(Dv)); ch = Math.max(ch, m.distanceToSquared(w.d)); w.d.copy(m); }
    if (ch < 1e-16) break;
  }
  for (const v of verts.values()) if (v.d && v.d.lengthSq() > 1e-24) for (const j of v.idx) { a[j] += v.d.x; a[j + 1] += v.d.y; a[j + 2] += v.d.z; }
  // 면이 뒤집히면(각도가 너무 커서 옆면끼리 지나침) 거부
  // 단, 윗면·바닥(빼는 방향에 수직인 평면)의 뒤집힘은 삼각분할 문제(구멍 테두리 ↔ 바깥 모서리의 가는 삼각형)이므로 그 평면을 경계 고리로 다시 나눔
  const n0 = V3(), n1 = V3(), caps = new Map(), flipT = new Set();
  for (let i = 0; i < a.length; i += 9) {
    n0.set(src[i + 3] - src[i], src[i + 4] - src[i + 1], src[i + 5] - src[i + 2]).cross(V3(src[i + 6] - src[i], src[i + 7] - src[i + 1], src[i + 8] - src[i + 2]));
    if (n0.lengthSq() < 1e-10) continue;
    const c = n0.clone().normalize().dot(Dv), isCap = Math.abs(c) > 0.9999;
    if (isCap) { const ck = (c > 0 ? '+' : '-') + Math.round((src[i] * Dv.x + src[i + 1] * Dv.y + src[i + 2] * Dv.z) / tp); let l = caps.get(ck); if (!l) caps.set(ck, l = { s: Math.sign(c), tris: [], flip: false }); l.tris.push(i); }
    n1.set(a[i + 3] - a[i], a[i + 4] - a[i + 1], a[i + 5] - a[i + 2]).cross(V3(a[i + 6] - a[i], a[i + 7] - a[i + 1], a[i + 8] - a[i + 2]));
    if (n1.dot(n0) <= 0) { if (!isCap) throw new Error('각도가 너무 커서 면이 뒤집힙니다 — 각도를 줄이거나 중립 평면을 옮기세요'); flipT.add(i); }
  }
  let fin = a;
  if (flipT.size) {
    const TOPO = {}, drop = new Set(), add = [], skey = i => key(src[i], src[i + 1], src[i + 2]), fail = () => { throw TOPO; }; // 경계 고리를 못 만듦(CSG 틈) → 아래 대체 경로
    for (const cg of caps.values()) {
      if (!cg.tris.some(i => flipT.has(i))) continue;
      const triLoops = (loops, rtol = 1e-6) => {
      const area = L => { let s2 = 0; for (let i = 0; i < L.length; i++) { const p0 = L[i].q, p1 = L[(i + 1) % L.length].q; s2 += p0.x * p1.y - p1.x * p0.y; } return s2 / 2; };
      const outs = loops.filter(L => area(L) * cg.s > 0), holes = loops.filter(L => area(L) * cg.s <= 0); if (!outs.length) fail();
      const inPoly = (pt, L) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const pi = L[i].q, pj = L[j].q; if ((pi.y > pt.y) !== (pj.y > pt.y) && pt.x < (pj.x - pi.x) * (pt.y - pi.y) / (pj.y - pi.y) + pi.x) c = !c; } return c; };
      const hs = outs.map(() => []);
      for (const H of holes) { let best = -1, ba = Infinity; outs.forEach((O, k) => { if (inPoly(H[0].q, O) && Math.abs(area(O)) < ba) { ba = Math.abs(area(O)); best = k; } }); if (best < 0) fail(); hs[best].push(H); }
      let A0 = 0, A1 = 0; for (const i of cg.tris) A0 += new THREE.Triangle(V3(src[i], src[i + 1], src[i + 2]), V3(src[i + 3], src[i + 4], src[i + 5]), V3(src[i + 6], src[i + 7], src[i + 8])).getArea();
      outs.forEach((O, k) => {
        const all = [O, ...hs[k]].flat(), tri = THREE.ShapeUtils.triangulateShape(O.map(x => x.q), hs[k].map(H => H.map(x => x.q)));
        for (const [i0, i1, i2] of tri) { let P0 = all[i0].P, P1 = all[i1].P, P2 = all[i2].P; const m = V3().subVectors(P1, P0).cross(V3().subVectors(P2, P0)); if (m.dot(Dv) * cg.s < 0) [P1, P2] = [P2, P1]; A1 += m.length() / 2; add.push(P0.x, P0.y, P0.z, P1.x, P1.y, P1.z, P2.x, P2.y, P2.z); }
      });
      const Aexp = outs.reduce((t, O) => t + Math.abs(area(O)), 0) - holes.reduce((t, H) => t + Math.abs(area(H)), 0);
      if (Math.abs(A1 - Aexp) > Math.max(1e-6, Aexp * rtol)) throw new Error('각도가 너무 커서 면이 뒤집힙니다 — 각도를 줄이거나 중립 평면을 옮기세요');
      };
      const n0add = add.length;
      try {
      const pos = new Map(), org = new Map(), es0 = [], es = new Map();
      for (const i of cg.tris) for (let k = 0; k < 3; k++) { const j = i + k * 3, kk = skey(j); pos.set(kk, V3(a[j], a[j + 1], a[j + 2])); org.set(kk, V3(src[j], src[j + 1], src[j + 2])); es0.push([kk, skey(i + ((k + 1) % 3) * 3)]); }
      // CSG의 T자 이음: 다른 삼각형의 꼭짓점이 변 가운데에 놓이면 그 점에서 변을 나눔 → 안쪽 변끼리 상쇄
      const vlist = [...org.entries()], ttol = etol * 0.1, seg = new THREE.Line3(), cq = V3();
      for (const [k0, k1] of es0) {
        if (k0 === k1) continue; seg.set(org.get(k0), org.get(k1)); const L2 = seg.distanceSq(), mids = [];
        if (vlist.length * es0.length < 4e7) for (const [kk, P] of vlist) { if (kk === k0 || kk === k1) continue; const t = seg.closestPointToPointParameter(P, false); if (t <= 1e-6 || t >= 1 - 1e-6) continue; if (seg.at(t, cq).distanceTo(P) < ttol && L2 > 0) mids.push([t, kk]); }
        mids.sort((x, y) => x[0] - y[0]); const ch = [k0, ...mids.map(m => m[1]), k1];
        for (let m = 0; m < ch.length - 1; m++) { const e = ch[m] + '|' + ch[m + 1]; es.set(e, (es.get(e) || 0) + 1); }
      }
      for (const [e, c] of [...es]) { const [p0, p1] = e.split('|'), r = p1 + '|' + p0, cr = es.get(r) || 0; if (cr && c) { const m = Math.min(c, cr); es.set(e, c - m); es.set(r, cr - m); } }
      const nx = new Map();
      for (const [e, c] of es) { if (!c) continue; if (c > 1) fail(); const [p0, p1] = e.split('|'); if (nx.has(p0)) fail(); nx.set(p0, p1); }
      const loops = [], used = new Set();
      for (const s0 of nx.keys()) { if (used.has(s0)) continue; const L = []; let c = s0; while (!used.has(c)) { used.add(c); L.push(c); c = nx.get(c); if (c == null) fail(); } if (c !== s0 || L.length < 3) fail(); loops.push(L.map(kk => { const P = pos.get(kk); return { P, q: V2(P.dot(e1), P.dot(e2)) }; })); }
      triLoops(loops);
      } catch (e) {
        if (e !== TOPO) throw e; add.length = n0add;
        // 대체: faceRegion(같은 직선 위 변 조각을 합쳐 경계를 찾음 — 불리언 결과의 틈에 강함)으로 평면 조각마다 경계 고리를 얻음
        const nC = Dv.clone().multiplyScalar(cg.s), rs = [], cvs = [...new Set(cg.tris.flatMap(i => [0, 1, 2].map(k => skey(i + k * 3))))].map(kk => { const v = verts.get(kk); return v ? { O: v.P, D: v.d || V3() } : null; }).filter(Boolean);
        const dOf = P => { const v = verts.get(key(P.x, P.y, P.z)); if (v) return v.d || V3(); let best = null, bd = Infinity; for (const c of cvs) { const d = c.O.distanceToSquared(P); if (d < bd) { bd = d; best = c; } } return best && bd < etol * etol ? best.D : null; };
        const lp = [];
        try {
          let At = 0, Askip = 0; // 틈 가장자리의 가는 조각은 faceRegion이 못 잡을 수 있음 → 넓이 합이 3% 미만이면 무시
          for (const i of cg.tris) { const c = V3((src[i] + src[i + 3] + src[i + 6]) / 3, (src[i + 1] + src[i + 4] + src[i + 7]) / 3, (src[i + 2] + src[i + 5] + src[i + 8]) / 3), ar = new THREE.Triangle(V3(src[i], src[i + 1], src[i + 2]), V3(src[i + 3], src[i + 4], src[i + 5]), V3(src[i + 6], src[i + 7], src[i + 8])).getArea(); At += ar; if (ar < 1e-9 || rs.some(R => R.has(c))) continue; const R = faceRegion(g, [c.x, c.y, c.z, nC.x, nC.y, nC.z], scale); if (!R) { Askip += ar; continue; } rs.push(R); }
          if (!rs.length || Askip > At * 0.03) throw TOPO;
          for (const R of rs) for (const L of [R.outer, ...R.holes]) lp.push(L.map(q2 => { const O = R.o.clone().addScaledVector(R.u, q2.x).addScaledVector(R.v, q2.y), d = dOf(O); if (!d) throw TOPO; const P = O.add(d); return { P, q: V2(P.dot(e1), P.dot(e2)) }; }));
          triLoops(lp, 2e-3);
        } catch (e2) { if (e2 !== TOPO) throw e2; throw new Error('윗면·바닥을 다시 나눌 수 없습니다 — 불리언으로 만든 메시에 틈이 있습니다. 스케치(사각형 안 원 등)를 돌출해 만든 구멍은 기울일 수 있습니다'); }
      }
      for (const i of cg.tris) drop.add(i);
    }
    const keep = []; for (let i = 0; i < a.length; i += 9) if (!drop.has(i)) for (let j = 0; j < 9; j++) keep.push(a[i + j]);
    fin = new Float32Array(keep.concat(add));
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(fin, 3));
  return { g: prep(out), moved };
}
// 리브: 열린 스케치 선에서 바디까지 빈 곳을 채운 두께 있는 판
// mode 'para' = 두께가 스케치 평면에 수직(평면 양쪽으로 t/2), 스케치 평면 안에서 선에 수직으로 채움 (거셋)
// mode 'norm' = 두께가 스케치 평면 안(선 양쪽으로 t/2), 평면의 법선 방향으로 채움 (벽)
// side 'auto' = 바디에 닿는 쪽, 'pos' = 선의 왼쪽(시작→끝 기준) / 법선 + 쪽, 'neg' = 반대
// ---------------------------------------------------------------- 판금 (윤곽 플랜지)
// 스케치의 열린 선(직선 구간)을 판의 단면 선으로: 두께 t를 선 한쪽(또는 가운데)에 두고, 꺾인 곳마다 안쪽 굽힘 반지름 br로 굽혀 폭 width만큼 돌출.
// 전개 길이 = 곧은 부분 합 + Σ 굽힘 각 × (br + K·t)  (K 계수: 안쪽 면에서 중립면까지 두께 비율)
const SHEET_SIDES = ['pos', 'neg', 'mid'];
function sheetPlan(f, ents) {
  const num = (k, lab) => { const v = +f[k]; if (!isFinite(v)) throw new Error(`${lab} 값이 숫자가 아닙니다`); return v; };
  const t = num('thick', '두께'), w = num('width', '판 폭'), br = num('br', '굽힘 반지름'), K = num('kf', 'K 계수');
  if (!(t > 0)) throw new Error('두께는 0보다 커야 합니다');
  if (!(w > 0)) throw new Error('판 폭은 0보다 커야 합니다');
  if (br < 0) throw new Error('굽힘 반지름은 0 이상이어야 합니다');
  if (K < 0 || K > 1) throw new Error('K 계수는 0 ~ 1 사이여야 합니다');
  const path = sweepPath(f.path, ents);
  if (path.closed) throw new Error('판금은 열린 선으로 만듭니다 — 닫힌 도형은 쓸 수 없습니다');
  // 꼭짓점: 같은 점·한 직선 위 점(0.5° 안) 빼기
  let P = path.pts.map(p => V2(p.x, p.y));
  for (let again = true; again && P.length > 2;) {
    again = false;
    for (let i = 1; i < P.length - 1; i++) {
      const u = P[i].clone().sub(P[i - 1]), v = P[i + 1].clone().sub(P[i]);
      if (u.length() < 1e-9 || v.length() < 1e-9 || Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.dot(v))) < 0.5 * DEG) { P.splice(i, 1); again = true; break; }
    }
  }
  const n = P.length; if (n < 2) throw new Error('경로의 길이가 0입니다');
  if (n > 202) throw new Error('꺾인 곳이 너무 많습니다 — 원호·스플라인 대신 직선 구간으로 그리세요');
  const U = [], N = [], Ls = [];
  for (let i = 0; i < n - 1; i++) { const d = P[i + 1].clone().sub(P[i]); Ls.push(d.length()); d.normalize(); U.push(d); N.push(V2(-d.y, d.x)); }
  const off = (f.side === 'neg' ? -t : f.side === 'mid' ? -t / 2 : 0) + t / 2; // 선에서 판 가운데(중립 아님)까지 왼쪽 거리
  // 가운데 선 꼭짓점 (선을 off만큼 옮긴 선끼리의 교점)
  const Q = [P[0].clone().addScaledVector(N[0], off)];
  const bends = [];
  for (let i = 1; i < n - 1; i++) {
    const a = U[i - 1], b = U[i], turn = Math.atan2(a.x * b.y - a.y * b.x, a.dot(b)), th = Math.abs(turn);
    if (th > 175 * DEG) throw new Error(`꺾인 곳 ${i}이(가) 거의 되접혀 있습니다 — 175° 이하로 꺾으세요`);
    const m = N[i - 1].clone().add(N[i]); Q.push(P[i].clone().addScaledVector(m, off / (1 + N[i - 1].dot(N[i]))));
    const rc = br + t / 2; // 판 가운데 반지름 (안쪽 면 반지름 = br)
    bends.push({ i, th, s: Math.sign(turn), rc, T: rc * Math.tan(th / 2) });
  }
  Q.push(P[n - 1].clone().addScaledVector(N[n - 2], off));
  // 곧은 부분 길이 (가운데 선 꼭짓점 사이 − 양 끝 굽힘이 먹는 길이)
  const seg = [];
  for (let i = 0; i < n - 1; i++) {
    const Lc = Q[i].distanceTo(Q[i + 1]), T0 = i > 0 ? bends[i - 1].T : 0, T1 = i < n - 2 ? bends[i].T : 0, s = Lc - T0 - T1;
    if (s < -1e-6) throw new Error(`구간 ${i + 1}이(가) 굽힘에 비해 짧습니다 — 선을 늘이거나 굽힘 반지름을 줄이세요`);
    seg.push(Math.max(0, s));
  }
  // 가운데 선을 따라 점·왼쪽 법선을 모음 (원호는 잘게)
  const C = [], add = (p, nn) => { const l = C[C.length - 1]; if (!l || l.p.distanceTo(p) > 1e-9) C.push({ p, n: nn }); };
  add(Q[0].clone(), N[0].clone());
  bends.forEach(bd => {
    const i = bd.i, a = U[i - 1], A = Q[i].clone().addScaledVector(a, -bd.T), B = Q[i].clone().addScaledVector(U[i], bd.T);
    add(A, N[i - 1].clone());
    if (bd.rc > 1e-9) {
      const ctr = A.clone().addScaledVector(N[i - 1], bd.s * bd.rc), k = Math.max(2, Math.ceil(bd.th / (Math.PI / 48)));
      for (let j = 1; j < k; j++) { const ang = bd.s * bd.th * j / k, nn = N[i - 1].clone().rotateAround(V2(), ang); add(ctr.clone().addScaledVector(nn, -bd.s * bd.rc), nn); }
    }
    add(B, N[i].clone());
  });
  add(Q[n - 1].clone(), N[n - 2].clone());
  const kb = bends.map(bd => bd.th * (br + K * t)); // 굽힘 여유 (전개 길이)
  const flat = seg.reduce((s, v) => s + v, 0) + kb.reduce((s, v) => s + v, 0);
  return { t, w, br, K, C, Q, U, N, seg, bends, kb, flat, Lc: seg.reduce((s, v) => s + v, 0) + bends.reduce((s, bd) => s + bd.th * bd.rc, 0) };
}
function sheetGeom(f, ents) {
  const pl = sheetPlan(f, ents), h = pl.t / 2;
  const left = pl.C.map(c => c.p.clone().addScaledVector(c.n, h)), right = pl.C.map(c => c.p.clone().addScaledVector(c.n, -h));
  const ring = left.concat(right.reverse());
  if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: pl.w, bevelEnabled: false, curveSegments: 1 });
  if (f.dir === 'sym') g.translate(0, 0, -pl.w / 2);
  return g;
}
// ---------------------------------------------------------------- 용접 구조물 (프레임)
// 스케치의 선·폴리선 직선 구간마다 부재(각관·원관·앵글·H형강·평강)를 놓음. 단면 (u, v): u = 진행 방향의 왼쪽(스케치 평면 안), v = 스케치 평면 법선.
// 자르는 면은 모두 스케치 법선을 품으므로 2D 직선(점 q, 법선 n)으로 다룸. 꺾인 곳(부재 두 개가 만나는 점)마다 마이터 또는 맞대기.
const FRAME_SECS = [['rect', '각관'], ['pipe', '원관'], ['angle', '앵글 (L형강)'], ['ibeam', 'H형강'], ['flat', '평강']];
const FRAME_JOINTS = [['miter', '마이터 (반씩 비스듬히)'], ['butt', '맞대기 (긴 부재를 통과)']];
function frameSection(f) {
  const num = (k, lab) => { const v = +f[k]; if (!isFinite(v)) throw new Error(`${lab} 값이 숫자가 아닙니다`); return v; };
  const sec = FRAME_SECS.some(s => s[0] === f.sec) ? f.sec : 'rect', w = num('sw', sec === 'pipe' ? '바깥지름' : '폭'), h = sec === 'pipe' ? w : num('sh', '높이'), t = sec === 'flat' ? 0 : num('st', '두께'), rot = num('srot', '단면 돌리기') * DEG;
  if (!(w > 0) || !(h > 0)) throw new Error('단면 크기는 0보다 커야 합니다');
  if (sec !== 'flat') { if (!(t > 0)) throw new Error('두께는 0보다 커야 합니다'); if (sec === 'ibeam' ? !(2 * t < h && t < w) : !(2 * t < Math.min(w, h))) throw new Error('두께가 단면에 비해 너무 큽니다'); }
  const R = (x, y) => V2(x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)), box = (a, b) => [R(-a, -b), R(a, -b), R(a, b), R(-a, b)];
  let loops;
  if (sec === 'rect') loops = [box(w / 2, h / 2), box(w / 2 - t, h / 2 - t).reverse()];
  else if (sec === 'flat') loops = [box(w / 2, h / 2)];
  else if (sec === 'pipe') { const n = 48, c = r => Array.from({ length: n }, (_, i) => R(r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n))); loops = [c(w / 2), c(w / 2 - t).reverse()]; }
  else if (sec === 'angle') loops = [[[0, 0], [w, 0], [w, t], [t, t], [t, h], [0, h]].map(([x, y]) => R(x - w / 2, y - h / 2))];
  else { const a = w / 2, b = h / 2, c = t / 2; loops = [[[-a, -b], [a, -b], [a, -b + t], [c, -b + t], [c, b - t], [a, b - t], [a, b], [-a, b], [-a, b - t], [-c, b - t], [-c, -b + t], [-a, -b + t]].map(([x, y]) => R(x, y))]; }
  const area = loops.reduce((s, L) => s + THREE.ShapeUtils.area(L), 0);
  let u0 = Infinity, u1 = -Infinity; for (const p of loops[0]) { u0 = Math.min(u0, p.x); u1 = Math.max(u1, p.x); }
  let cu = 0; for (const L of loops) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; cu += (a.x + b.x) * (a.x * b.y - b.x * a.y); } cu /= 6 * area; // 단면 무게중심 u (무게·부피용 길이)
  return { sec, w, h, t, loops, area, u0, u1, cu };
}
function framePlan(f, ents) {
  const S = frameSection(f), ids = (Array.isArray(f.path) ? f.path : []).map(String);
  if (!ids.length) throw new Error('부재를 놓을 선을 고르세요 — 화면의 선을 클릭하거나 목록에서 체크');
  const segs = [];
  for (const id of ids) {
    const e = ents.find(x => String(x.id) === id); if (!e) throw new Error('고른 선이 스케치에 없습니다 — 선을 다시 고르세요');
    if (e.type === 'arc' || e.type === 'circle' || e.type === 'spline' || (e.type === 'pline' && e.pts.some(q => Math.abs(+q.b || 0) > 1e-9))) throw new Error(`${PATH_LABEL[e.type] || e.type} #${e.id}: 용접 구조물은 직선 구간만 씁니다 — 원호·원·스플라인은 쓸 수 없습니다`);
    const p = pathEntPts(e); if (!p) continue;
    let P = p.pts.map(q => V2(q.x, q.y)); const out = []; for (const q of P) if (!out.length || out[out.length - 1].distanceTo(q) > 1e-7) out.push(q);
    if (p.closed && out.length > 2 && out[0].distanceTo(out[out.length - 1]) < 1e-7) out.pop();
    P = out;
    for (let again = true; again && P.length > 2;) { // 한 직선 위 점 빼기 (닫힌 도형은 고리로)
      again = false; const n = P.length;
      for (let i = p.closed ? 0 : 1; i < (p.closed ? n : n - 1); i++) { const A = P[(i - 1 + n) % n], B = P[i], C = P[(i + 1) % n], u = B.clone().sub(A), v = C.clone().sub(B); if (Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.dot(v))) < 0.5 * DEG && u.dot(v) > 0) { P.splice(i, 1); again = true; break; } }
    }
    for (let i = 0; i < P.length - (p.closed ? 0 : 1); i++) { const a = P[i], b = P[(i + 1) % P.length]; if (a.distanceTo(b) > 1e-6) segs.push({ a: a.clone(), b: b.clone(), src: e.id }); }
  }
  if (!segs.length) throw new Error('고른 선의 길이가 0입니다');
  if (segs.length > 200) throw new Error('부재가 너무 많습니다 — 200개까지');
  const M = segs.map((s, i) => { const d = s.b.clone().sub(s.a), L = d.length(); d.normalize(); const N = V2(-d.y, d.x); return { i, a: s.a, b: s.b, src: s.src, d, N, L, cut: [{ q: s.a.clone(), n: d.clone(), k: 'free' }, { q: s.b.clone(), n: d.clone(), k: 'free' }] }; });
  // 끝점 묶기
  const nodes = [], tol = 1e-3;
  M.forEach(m => [0, 1].forEach(end => { const p = end ? m.b : m.a; let nd = nodes.find(x => x.p.distanceTo(p) < tol); if (!nd) nodes.push(nd = { p: p.clone(), ends: [] }); nd.ends.push({ m, end }); }));
  let multi = 0;
  for (const nd of nodes) {
    if (nd.ends.length > 2) { multi++; continue; }
    if (nd.ends.length < 2) continue;
    const [e1, e2] = nd.ends, P = nd.p, into = e => e.end ? e.m.d.clone() : e.m.d.clone().negate(); // 그 점으로 들어오는 방향
    const a = into(e1), b = into(e2).negate(), cr = a.x * b.y - a.y * b.x, dt = a.dot(b);
    if (Math.abs(cr) < Math.sin(0.5 * DEG) && dt > 0) continue; // 한 직선 — 그대로 직각으로 자름
    if (dt < -Math.cos(5 * DEG)) throw new Error(`부재 ${e1.m.i + 1}과(와) 부재 ${e2.m.i + 1}이(가) 거의 되접혀 있습니다 — 175° 이하로 꺾으세요`);
    if (f.joint === 'butt') {
      const R = e1.m.L >= e2.m.L ? e1 : e2, T = R === e1 ? e2 : e1, aR = into(R), aT = into(T);
      const sR = Math.sign(-aR.dot(T.m.N)) || 1, uFar = sR > 0 ? S.u0 : S.u1;
      const sT = Math.sign(-aT.dot(R.m.N)) || 1, uNear = sT > 0 ? S.u1 : S.u0;
      R.m.cut[R.end] = { q: P.clone().addScaledVector(T.m.N, uFar), n: T.m.N.clone(), k: 'through' };
      T.m.cut[T.end] = { q: P.clone().addScaledVector(R.m.N, uNear), n: R.m.N.clone(), k: 'butt' };
    } else {
      const n = a.clone().add(b).normalize();
      e1.m.cut[e1.end] = { q: P.clone(), n: n.clone(), k: 'miter' }; e2.m.cut[e2.end] = { q: P.clone(), n: n.clone(), k: 'miter' };
    }
  }
  // 부재마다 단면 꼭짓점의 시작·끝 위치 (축 방향 거리)
  for (const m of M) {
    const at = (c, u) => { const X0 = m.a.clone().addScaledVector(m.N, u), dn = m.d.dot(c.n); return c.q.clone().sub(X0).dot(c.n) / dn; };
    m.T = S.loops.map(L => L.map(p => [at(m.cut[0], p.x), at(m.cut[1], p.x)]));
    let lo = Infinity, hi = -Infinity; for (const L of m.T) for (const [t0, t1] of L) { if (!(t1 - t0 > 1e-6)) throw new Error(`부재 ${m.i + 1}이(가) 이음에 비해 짧습니다 — 선을 늘이거나 단면을 줄이세요`); lo = Math.min(lo, t1 - t0); hi = Math.max(hi, t1 - t0); }
    m.len = hi; m.short = lo; m.lc = at(m.cut[1], S.cu) - at(m.cut[0], S.cu);
    m.ang = m.cut.map(c => Math.acos(Math.min(1, Math.abs(m.d.dot(c.n)))) / DEG);
  }
  return { S, M, multi, total: M.reduce((s, m) => s + m.lc, 0) };
}
function frameGeom(f, ents) {
  const { S, M } = framePlan(f, ents), out = [];
  const tri = (A, B, C) => out.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
  for (const m of M) {
    const base = out.length, P3 = (p, t) => { const q = m.a.clone().addScaledVector(m.N, p.x).addScaledVector(m.d, t); return V3(q.x, q.y, p.y); };
    const R0 = S.loops.map((L, li) => L.map((p, k) => P3(p, m.T[li][k][0]))), R1 = S.loops.map((L, li) => L.map((p, k) => P3(p, m.T[li][k][1])));
    S.loops.forEach((L, li) => { const n = L.length; for (let k = 0; k < n; k++) { const j = (k + 1) % n; tri(R0[li][k], R0[li][j], R1[li][j]); tri(R0[li][k], R1[li][j], R1[li][k]); } });
    const flat = R => R.flat(), A0 = flat(R0), A1 = flat(R1);
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(S.loops[0], S.loops.slice(1))) { tri(A0[i], A0[k], A0[j]); tri(A1[i], A1[j], A1[k]); }
    // 부재마다 감는 방향 확인 (부피 음수면 뒤집음)
    let V = 0; for (let i = base; i < out.length; i += 9) V += (out[i] * (out[i + 4] * out[i + 8] - out[i + 5] * out[i + 7]) - out[i + 1] * (out[i + 3] * out[i + 8] - out[i + 5] * out[i + 6]) + out[i + 2] * (out[i + 3] * out[i + 7] - out[i + 4] * out[i + 6])) / 6;
    if (V < 0) for (let i = base; i < out.length; i += 9) for (let c = 0; c < 3; c++) { const x = out[i + 3 + c]; out[i + 3 + c] = out[i + 6 + c]; out[i + 6 + c] = x; }
  }
  return geomFrom(out);
}
const FRAME_JK = { free: '직각', miter: '마이터', through: '통과', butt: '맞대기' };
function frameDensity(f) { const b = bodies.find(x => x.id === 'b' + f.id); return b ? matOf(b)[2] : 7.85; }
function frameRows(f) { // 부재 목록
  const pl = framePlan(f, D.getEnts()), rho = f && f.id != null ? frameDensity(f) : 7.85;
  return { pl, rho, rows: pl.M.map(m => ({ no: m.i + 1, src: m.src, len: m.len, ang: m.ang, kind: m.cut.map(c => c.k), mass: pl.S.area * m.lc / 1000 * rho })) };
}
const FRAME_SEC_TXT = S => S.sec === 'pipe' ? `원관 Ø${fmt(S.w)} × ${fmt(S.t)}` : S.sec === 'flat' ? `평강 ${fmt(S.w)} × ${fmt(S.h)}` : `${FRAME_SECS.find(s => s[0] === S.sec)[1]} ${fmt(S.w)} × ${fmt(S.h)} × ${fmt(S.t)}`;
function frameInfoHTML(f) {
  try {
    const { pl, rows } = frameRows(f), S = pl.S, tm = rows.reduce((s, r) => s + r.mass, 0), tl = rows.reduce((s, r) => s + r.len, 0);
    let h = [`부재 ${rows.length}개`, FRAME_SEC_TXT(S), `단면 넓이 ${fmt(S.area)} mm²`, `자를 길이 합계 ${fmt(tl)} mm`, `무게 ${fmt(tm)} g`].map(x => `<span>${esc(x)}</span>`).join(' · ');
    if (pl.multi) h += `<br><span>${esc(`3개 이상 만나는 곳 ${pl.multi}곳은 자르지 않고 겹칩니다`)}</span>`;
    h += `<table class="xtable frt"><thead><tr><th>번호</th><th>길이</th><th>끝 각도</th><th>무게 (g)</th></tr></thead><tbody>` + rows.slice(0, 60).map(r => `<tr><td class="n">${r.no}</td><td class="n">${fmt(r.len)}</td><td class="n">${fmt(r.ang[0])}° / ${fmt(r.ang[1])}°</td><td class="n">${fmt(r.mass)}</td></tr>`).join('') + `</tbody></table>`;
    return h;
  } catch (e) { return `<span>${esc(e.message)}</span>`; }
}
function frameCSV(f) {
  const { pl, rows } = frameRows(f);
  return '\ufeff번호,단면,길이mm,시작각도,끝각도,시작이음,끝이음,무게g\n' + rows.map(r => [r.no, `"${FRAME_SEC_TXT(pl.S)}"`, fmt(r.len), fmt(r.ang[0]), fmt(r.ang[1]), FRAME_JK[r.kind[0]], FRAME_JK[r.kind[1]], fmt(r.mass)].join(',')).join('\n') + '\n';
}
function loftInfoText(f) {
  try {
    const ents = D.getEnts(), ids = k => (Array.isArray(f[k]) ? f[k] : []).map(String), n = (f.profiles || []).length, parts = [`단면 ${n}개`];
    if (ids('spine').length) { const sp = sweepPath(ids('spine'), ents); if (sp.closed) return '중심선은 열린 선이어야 합니다'; let L = 0; for (let i = 1; i < sp.pts.length; i++) L += sp.pts[i].distanceTo(sp.pts[i - 1]); parts.push(`중심선 길이 ${fmt(L)} mm`); }
    else parts.push(`높이 ${fmt(Math.abs(+f.height) * Math.max(0, n - 1))} mm`);
    if (ids('guide').length) { const gp = sweepPath(ids('guide'), ents), fn = loftGuideFn(gp, f.gflip); let big = 0; for (let i = 0; i <= 200; i++) { const e = fn(i / 200); if (Math.abs(e) > Math.abs(big)) big = e; } parts.push(`가이드 최대 ${big >= 0 ? '+' : '−'}${fmt(Math.abs(big))} mm (폭 ${big >= 0 ? '+' : '−'}${fmt(Math.abs(2 * big))} mm)`); }
    return parts.join(' · ');
  } catch (e) { return e.message; }
}
function sheetInfoText(f) {
  try {
    const pl = sheetPlan(f, D.getEnts());
    const bl = pl.bends.length ? pl.bends.map(bd => `${fmt(bd.th / DEG)}°`).join(', ') : '';
    return `전개 길이 ${fmt(pl.flat)} mm × 폭 ${fmt(pl.w)} mm · 굽힘 ${pl.bends.length}개${bl ? ` (${bl})` : ''}`;
  } catch (e) { return e.message; }
}
// 전개도를 2D 스케치로: 외곽(플랜지·릴리프 포함 폴리선) + 굽힘 영역 경계(파선) + 굽힘 가운데 선(중심선) + 굽힘 표시 문자. 기존 스케치 오른쪽에 놓음
// x = 판금 선 방향 전개 길이, y = 폭 (y 0 = 폭 시작 쪽 z0 모서리, y W = 끝 쪽 z1 모서리)
function sheetFlat(f) {
  const r = resolveFeat(f, true), ents0 = D.getEnts(), pl = sheetPlan(r, ents0), L = pl.flat, W = pl.w, fps = sheetFlangePlans(r, ents0);
  const xa = [], xb = []; { let s = 0; pl.seg.forEach((v, i) => { xa.push(s); s += v; xb.push(s); if (i < pl.kb.length) s += pl.kb[i]; }); }
  const fl = { top: [], bot: [] }; // 구간마다 플랜지 (먼저 만든 것)
  for (const fp of fps) for (const it of fp.items) if (!fl[it.side][it.k - 1]) fl[it.side][it.k - 1] = { fp, it, H: fp.kb + fp.Ls };
  const ext = { x0: 0, x1: L, y0: 0, y1: W };
  // 한쪽 가장자리 사슬 (왼→오른쪽): s = +1이면 y = W 쪽(바깥 +y), −1이면 y = 0 쪽(바깥 −y). 점 {x, y, b(다음 점까지 볼록값)}
  const chain = s => {
    const y0 = s > 0 ? W : 0, Y = d => y0 + s * d, out = [{ x: 0, y: y0 }], arr = fl[s > 0 ? 'top' : 'bot'];
    const notch = (x0, x1, fp) => { // 바닥 판 쪽으로 파인 릴리프 (가장자리에서 x0 → x1)
      if (fp.relief === 'round' && Math.abs(x1 - x0 - fp.rw) < 1e-9) { out.push({ x: x0, y: y0 }, { x: x0, y: Y(-fp.rd + fp.rw / 2), b: -s }, { x: x1, y: Y(-fp.rd + fp.rw / 2) }, { x: x1, y: y0 }); }
      else out.push({ x: x0, y: y0 }, { x: x0, y: Y(-fp.rd) }, { x: x1, y: Y(-fp.rd) }, { x: x1, y: y0 });
    };
    for (let i = 0; i < pl.seg.length; i++) {
      const q = arr[i]; if (!q) continue;
      const { fp, it, H } = q, rl = fp.relief !== 'none';
      if (it.pre && rl) { const p = arr[i - 1]; if (!(p && p.fp.relief !== 'none' && xb[i - 1] + p.fp.rw >= xa[i] - fp.rw)) notch(xa[i] - fp.rw, xa[i], fp); }
      out.push({ x: xa[i], y: y0 }, { x: xa[i], y: Y(H) }, { x: xb[i], y: Y(H) }, { x: xb[i], y: y0 });
      if (it.post && rl) { const n = arr[i + 1]; if (n && n.fp.relief !== 'none' && xb[i] + fp.rw >= xa[i + 1] - n.fp.rw) notch(xb[i], xa[i + 1], fp); else notch(xb[i], xb[i] + fp.rw, fp); }
      ext.y0 = Math.min(ext.y0, Y(H)); ext.y1 = Math.max(ext.y1, Y(H));
    }
    out.push({ x: L, y: y0 });
    const res = []; for (const p of out) { const l = res[res.length - 1]; if (l && Math.hypot(l.x - p.x, l.y - p.y) < 1e-9) res.pop(); res.push(p); }
    return res;
  };
  const bot = chain(-1), topR = chain(1), top = topR.map((p, j) => ({ x: p.x, y: p.y, b: j > 0 && topR[j - 1].b ? -topR[j - 1].b : undefined })).reverse();
  const ring = []; for (const p of bot.concat(top)) { const l = ring[ring.length - 1]; if (l && Math.hypot(l.x - p.x, l.y - p.y) < 1e-9) ring.pop(); ring.push(p); }
  if (ring.length > 1 && Math.hypot(ring[0].x - ring[ring.length - 1].x, ring[0].y - ring[ring.length - 1].y) < 1e-9) ring.pop();
  const ex = entBox(ents0), G = Math.max(10, Math.round(Math.max(L, ext.y1 - ext.y0) * 0.15));
  const x0 = ex ? ex.x1 + G : 0, y0 = (ex ? ex.y0 : 0) - ext.y0, X = v => +(x0 + v).toFixed(6), Y = v => +(y0 + v).toFixed(6);
  const lo = D.ensureLayer('외형선', 'solid', 0), lb = D.ensureLayer('굽힘선', 'dash', 1), lc = D.ensureLayer('굽힘 중심', 'center', 1);
  const ents = [{ type: 'pline', pts: ring.map(p => ({ x: X(p.x), y: Y(p.y), ...(p.b ? { b: p.b } : {}) })), closed: true, layer: lo }];
  const hh = +Math.max(1.5, Math.min(5, W / 12)).toPrecision(2);
  let s = 0; const lines = [];
  pl.bends.forEach((bd, i) => {
    s += pl.seg[i]; const a = s, b = s + pl.kb[i], c = (a + b) / 2; s = b;
    if (b - a > 1e-6) { ents.push({ type: 'line', a: { x: X(a), y: Y(0) }, b: { x: X(a), y: Y(W) }, layer: lb }); ents.push({ type: 'line', a: { x: X(b), y: Y(0) }, b: { x: X(b), y: Y(W) }, layer: lb }); }
    ents.push({ type: 'line', a: { x: X(c), y: Y(-2) }, b: { x: X(c), y: Y(W + 2) }, layer: lc });
    ents.push({ type: 'text', p: { x: X(c + hh * 0.4), y: Y(W / 2) }, s: `${bd.s > 0 ? '▲' : '▼'} ${+(bd.th / DEG).toFixed(2)}° R${+pl.br.toFixed(3)}`, h: hh, rot: 90, layer: lc });
    lines.push(+c.toFixed(6));
  });
  const flanges = [];
  for (const side of ['bot', 'top']) fl[side].forEach((q, i) => {
    if (!q) return; const sg = side === 'top' ? 1 : -1, yb = side === 'top' ? W : 0, Yv = d => yb + sg * d, { fp } = q;
    if (fp.kb > 1e-6) for (const d of [0, fp.kb]) ents.push({ type: 'line', a: { x: X(xa[i]), y: Y(Yv(d)) }, b: { x: X(xb[i]), y: Y(Yv(d)) }, layer: lb });
    ents.push({ type: 'line', a: { x: X(xa[i] - 2), y: Y(Yv(fp.kb / 2)) }, b: { x: X(xb[i] + 2), y: Y(Yv(fp.kb / 2)) }, layer: lc });
    const hf = +Math.max(1.5, Math.min(5, (xb[i] - xa[i]) / 12)).toPrecision(2);
    ents.push({ type: 'text', p: { x: X((xa[i] + xb[i]) / 2 - hf * 3), y: Y(Yv(fp.kb / 2 + (fp.kb > hf ? 0 : hf)) - hf / 2) }, s: `${fp.sg > 0 ? '▲' : '▼'} ${+fp.ang.toFixed(2)}° R${+fp.r.toFixed(3)}`, h: hf, rot: 0, layer: lc });
    flanges.push({ seg: i + 1, side, ang: fp.ang, length: +(fp.kb + fp.Ls).toFixed(6), allowance: +fp.kb.toFixed(6), at: +Yv(fp.kb / 2).toFixed(6) });
  });
  const ids = D.addEnts(ents);
  return { ids, length: +L.toFixed(6), width: W, bends: pl.bends.map((bd, i) => ({ ang: +(bd.th / DEG).toFixed(6), dir: bd.s > 0 ? 'left' : 'right', at: lines[i], allowance: +pl.kb[i].toFixed(6) })), flanges, x0: X(0), y0: Y(0) };
}
// ---------------------------------------------------------------- 판금 모서리 플랜지 (굽힘 릴리프)
// 판금 바디의 옆 모서리(곧은 구간 i의 폭 끝 z0·z1)에서 굽힘 반지름 r·각도 θ로 판을 세움. 굽힘은 모서리 바깥에서 시작(재료 바깥).
// 길이 len = 바닥 판 바깥 면에서 잰 바깥 꼭짓점 길이 → 곧은 부분 Ls = len − (r + t)·tan(θ/2). 전개 길이 = θ·(r + K·t) + Ls.
// 구간 끝이 굽힘에 닿아 있으면 바닥 판 굽힘 쪽에 릴리프(사각·둥근, 폭 rw·깊이 rd)를 잘라 냄.
const FLANGE_RELIEFS = [['rect', '사각 릴리프'], ['round', '둥근 릴리프'], ['none', '릴리프 없음']];
function flangeSheet(f) { // 플랜지를 세울 판금 피처 (계산한 복사본)
  const m = /^b(\d+)$/.exec(String(f.body || '')), sf = m && state.features.find(x => String(x.id) === m[1] && x.type === 'sheet');
  if (!sf) throw new Error('판금 바디를 고르세요 — 판금 피처로 만든 바디에만 플랜지를 세울 수 있습니다');
  return resolveFeat(sf, true);
}
function sheetEdges(sf, ents) { // 판금의 곧은 구간마다 폭 양 끝 모서리 (스케치 좌표 + 높이 z)
  const pl = sheetPlan(sf, ents), z0 = sf.dir === 'sym' ? -pl.w / 2 : 0, z1 = z0 + pl.w, ns = pl.seg.length, list = [];
  for (let i = 0; i < ns; i++) {
    const S = pl.Q[i].clone().addScaledVector(pl.U[i], i > 0 ? pl.bends[i - 1].T : 0), La = pl.seg[i], E = S.clone().addScaledVector(pl.U[i], La);
    list.push({ k: i + 1, S, E, U: pl.U[i], N: pl.N[i], La, pre: i > 0, post: i < ns - 1 });
  }
  return { pl, z0, z1, list };
}
function flangeEdgeList(f, se) { // 고른 모서리 [[구간 번호, 'top'|'bot']…] 검사 + 중복 빼기
  const out = [], seen = new Set();
  for (const q of Array.isArray(f.edges) ? f.edges : []) {
    const k = Math.round(+q[0]), side = q[1] === 'bot' ? 'bot' : 'top', it = se.list[k - 1];
    if (!it) throw new Error(`구간 ${k}이(가) 판금에 없습니다 — 판금 선이 바뀌었으면 모서리를 다시 고르세요`);
    if (!(it.La > 1e-6)) throw new Error(`구간 ${k}에는 곧은 부분이 없습니다`);
    const key = k + side; if (!seen.has(key)) { seen.add(key); out.push({ ...it, side }); }
  }
  return out;
}
function flangePlan(f, sf, ents) {
  const se = sheetEdges(sf, ents), pl = se.pl, t = pl.t;
  const num = (k, lab) => { const v = +f[k]; if (!isFinite(v)) throw new Error(`${lab} 값이 숫자가 아닙니다`); return v; };
  const len = num('len', '플랜지 길이'), ang = num('ang', '굽힘 각도'), r = f.bs === false ? num('br', '굽힘 반지름') : pl.br;
  if (!(ang >= 1 && ang <= 170)) throw new Error('굽힘 각도는 1° ~ 170° 사이여야 합니다');
  if (r < 0) throw new Error('굽힘 반지름은 0 이상이어야 합니다');
  const th = ang * DEG, Tb = (r + t) * Math.tan(th / 2), Ls = len - Tb;
  if (Ls < -1e-9) throw new Error(`플랜지 길이가 굽힘에 비해 짧습니다 — ${fmt(Tb)} mm 이상으로 하세요`);
  const relief = FLANGE_RELIEFS.some(x => x[0] === f.relief) ? f.relief : 'rect';
  let rw = 0, rd = 0;
  if (relief !== 'none') { rw = num('rw', '릴리프 폭'); rd = num('rd', '릴리프 깊이'); if (!(rw > 0) || !(rd > 0)) throw new Error('릴리프 폭·깊이는 0보다 커야 합니다'); if (relief === 'round' && rd < rw / 2) throw new Error('둥근 릴리프의 깊이는 폭의 절반 이상이어야 합니다'); }
  const items = flangeEdgeList(f, se);
  if (!items.length) throw new Error('모서리를 하나 이상 고르세요 — 화면에 표시된 판금 옆 모서리를 클릭');
  return { se, pl, t, r, th, ang, len, Ls: Math.max(0, Ls), kb: th * (r + pl.K * t), relief, rw, rd, sg: f.fside === 'neg' ? -1 : 1, items };
}
function flangeFrame(fp, it, M) { // 지역 (b, c, a) → 세계: b = 굽히는 쪽 판 법선, c = 모서리 바깥(폭 방향), a = 구간 방향
  const top = it.side === 'top', zs = top ? fp.se.z1 : fp.se.z0;
  const X = V3(it.N.x * fp.sg, it.N.y * fp.sg, 0), Y = V3(0, 0, top ? 1 : -1), Z = V3(it.U.x, it.U.y, 0);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(it.S.x, it.S.y, zs).premultiply(M);
}
function flangeTools(fp, M) {
  const t = fp.t, h = t / 2, rc = fp.r + h, ov = h, add = [], cut = [];
  // 단면 (b, c): 바닥 판 속 ov에서 시작 → 굽힘 → 곧은 부분
  const mid = [[0, -ov, 0], [0, 0, 0]], k = Math.max(2, Math.ceil(fp.th / (Math.PI / 48)));
  for (let j = 1; j <= k; j++) { const p = fp.th * j / k; mid.push([rc - rc * Math.cos(p), rc * Math.sin(p), p]); }
  if (fp.Ls > 1e-9) { const l = mid[mid.length - 1]; mid.push([l[0] + fp.Ls * Math.sin(fp.th), l[1] + fp.Ls * Math.cos(fp.th), fp.th]); }
  const L = mid.map(([x, y, p]) => V2(x - h * Math.cos(p), y + h * Math.sin(p))), R = mid.map(([x, y, p]) => V2(x + h * Math.cos(p), y - h * Math.sin(p)));
  const ring = []; for (const p of L.concat(R.reverse())) if (!ring.length || ring[ring.length - 1].distanceTo(p) > 1e-7) ring.push(p);
  if (ring.length > 2 && ring[0].distanceTo(ring[ring.length - 1]) < 1e-7) ring.pop();
  if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
  const fix = g => { g = prep(g); if (massProps(g).V < 0) flipWinding(g); return g; };
  for (const it of fp.items) {
    const W = flangeFrame(fp, it, M);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(ring), { depth: it.La, bevelEnabled: false, curveSegments: 1 });
    g.applyMatrix4(W); add.push(fix(g));
    if (fp.relief === 'none') continue;
    const wb = 2 * (h + fp.rw + t), top = t, rw = fp.rw;
    for (const [on, a0] of [[it.pre, -rw], [it.post, it.La]]) {
      if (!on) continue;
      const cb = fp.relief === 'round' ? -fp.rd + rw / 2 : -fp.rd;
      if (top - cb > 1e-9) { const b = new THREE.BoxGeometry(wb, top - cb, rw); b.translate(0, (top + cb) / 2, a0 + rw / 2); b.applyMatrix4(W); cut.push(fix(b)); }
      if (fp.relief === 'round') { const c = new THREE.CylinderGeometry(rw / 2, rw / 2, wb, 32); c.rotateZ(Math.PI / 2); c.translate(0, cb, a0 + rw / 2); c.applyMatrix4(W); cut.push(fix(c)); }
    }
  }
  return { add, cut };
}
let flangeDraft = null; // 편집 중 {se, M, sel} — 모서리 표시·클릭용
function flangeInfoText(f) {
  try {
    const sf = flangeSheet(f), fp = flangePlan(f, sf, D.getEnts());
    return `모서리 ${fp.items.length}개 · 플랜지 전개 길이 ${fmt(fp.kb + fp.Ls)} mm (굽힘 ${fmt(fp.kb)} + 곧은 부분 ${fmt(fp.Ls)}) · 굽힘 ${fmt(fp.ang)}° R${fmt(fp.r)}`;
  } catch (e) { return e.message; }
}
function flangeCands() { // 편집 중 고를 수 있는 모서리 (세계 좌표 선분)
  if (!flangeDraft) return [];
  const { se, M } = flangeDraft, out = [];
  for (const it of se.list) if (it.La > 1e-6) for (const side of ['top', 'bot']) { const z = side === 'top' ? se.z1 : se.z0; out.push({ k: it.k, side, A: V3(it.S.x, it.S.y, z).applyMatrix4(M), B: V3(it.E.x, it.E.y, z).applyMatrix4(M) }); }
  return out;
}
function flangeClick(e, r) {
  const mx = e.clientX - r.left, my = e.clientY - r.top, scr = v => { const p = v.clone().project(camera); return V2((p.x + 1) / 2 * r.width, (1 - p.y) / 2 * r.height); };
  let best = null, bd = 16;
  for (const c of flangeCands()) {
    const a = scr(c.A), b = scr(c.B), ab = b.clone().sub(a), l2 = ab.lengthSq(), u = l2 > 0 ? Math.max(0, Math.min(1, ((mx - a.x) * ab.x + (my - a.y) * ab.y) / l2)) : 0;
    const d = Math.hypot(a.x + ab.x * u - mx, a.y + ab.y * u - my); if (d < bd) { bd = d; best = c; }
  }
  if (!best) { flash('판금 옆 모서리를 클릭하세요 — 화면에 표시된 파란 선 가까이'); return; }
  const f = editing.feat, at = (f.edges || []).findIndex(q => q[0] === best.k && q[1] === best.side);
  if (at >= 0) f.edges.splice(at, 1); else (f.edges = f.edges || []).push([best.k, best.side]);
  regen(); updateDlgStatus();
}
// 판금 피처의 플랜지들 (롤백 막대 앞, 꺼지지 않은 것) — 전개도에 씀
function sheetFlangePlans(sf, ents) {
  const out = [];
  for (const x of activeList()) {
    if (x.type !== 'flange' || x.suppressed || x.body !== 'b' + sf.id || errors[x.id]) continue;
    try { out.push(flangePlan(resolveFeat(x, true), sf, ents)); } catch (_) { }
  }
  return out;
}
function ribGeom(f, ents, tg) {
  const t = +f.thick; if (!isFinite(t)) throw new Error('두께 값이 숫자가 아닙니다'); if (!(t > 0)) throw new Error('두께는 0보다 커야 합니다');
  const path = sweepPath(f.path, ents);
  if (path.closed) throw new Error('리브는 열린 선으로 만듭니다 — 닫힌 도형은 쓸 수 없습니다');
  const M = planeMatrixOf(f), scale = geomScale(tg), mode = f.mode === 'norm' ? 'norm' : 'para';
  const nW = V3().setFromMatrixColumn(M, 2).normalize(), W = p => V3(p.x, p.y, 0).applyMatrix4(M), Wd = d => V3(d.x, d.y, 0).transformDirection(M);
  // 선을 잘게 나눔 (바디 모양을 따라가도록)
  const P = path.pts; let total = 0; for (let i = 0; i < P.length - 1; i++) total += P[i].distanceTo(P[i + 1]);
  const step = Math.max(total / 300, Math.min(scale / 120, total / 8)), S = [P[0]];
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], k = Math.max(1, Math.ceil(a.distanceTo(b) / step)); for (let j = 1; j <= k; j++) S.push(a.clone().lerp(b, j / k)); }
  const n = S.length, segDir = i => S[Math.min(i + 1, n - 1)].clone().sub(S[Math.max(i, 0)]).normalize();
  // 각 점의 선 수직 방향 (꺾인 곳은 마이터)
  const perp = d => V2(-d.y, d.x), miter = [];
  for (let i = 0; i < n; i++) {
    const d0 = perp(segDir(Math.max(0, i - 1))), d1 = perp(segDir(Math.min(i, n - 2)));
    let q = d0.clone().add(d1); if (q.lengthSq() < 1e-12) q = d1.clone(); q.normalize();
    const c = Math.max(0.25, q.dot(d1)); miter.push(q.multiplyScalar(1 / c));
  }
  const mesh = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), rc = new THREE.Raycaster(), eps = scale * 1e-4;
  rc.far = scale * 4;
  const cast = (o, d) => {
    rc.set(o.clone().addScaledVector(d, -eps), d);
    const h = rc.intersectObject(mesh, false).find(x => !x.face || Math.abs(x.face.normal.dot(d)) > 1e-3); if (!h) return null; // 광선과 나란한 면(스치는 면)은 건너뜀
    if (h.face && h.face.normal.dot(d) > 0) return 0; // 시작점이 바디 안 → 이미 닿음
    return Math.max(0, h.distance - eps);
  };
  // 한 쪽 방향으로 채울 때 점마다 바디까지 거리
  const chord = S[n - 1].clone().sub(S[0]), left = chord.lengthSq() > 1e-12 ? perp(chord).normalize() : miter[0].clone().normalize();
  const dirOf = sg => mode === 'para' ? Wd(left).multiplyScalar(sg).normalize() : nW.clone().multiplyScalar(sg);
  const castAt = (p, m, dir) => {
    let origins;
    if (mode === 'para') { const X = W(p); origins = [X, X.clone().addScaledVector(nW, t * 0.48), X.clone().addScaledVector(nW, -t * 0.48)]; }
    else { const mm = m.clone().multiplyScalar(t * 0.48); origins = [W(p), W(p.clone().add(mm)), W(p.clone().sub(mm))]; }
    let best = null; for (const o of origins) { const d = cast(o, dir); if (d != null) best = best == null ? d : Math.max(best, d); }
    return best;
  };
  const sample = sg => {
    const dir = dirOf(sg), ds = S.map((p, i) => castAt(p, miter[i], dir));
    const miss = ds.filter(d => d == null).length, hit = ds.filter(d => d != null);
    return { sg, dir, ds, miss, avg: hit.length ? hit.reduce((a, b) => a + b, 0) / hit.length : Infinity };
  };
  let R;
  if (f.side === 'pos') R = sample(1); else if (f.side === 'neg') R = sample(-1);
  else { const a = sample(1), b = sample(-1); R = a.miss < b.miss || (a.miss === b.miss && a.avg <= b.avg) ? a : b; }
  if (R.miss === n) throw new Error('리브가 바디에 닿지 않습니다 — 선을 바디 가까이 두거나 채울 쪽·두께 방향을 바꾸세요');
  if (R.miss > n * 0.25) throw new Error('리브 선의 많은 부분이 바디를 마주 보지 않습니다 — 선을 바디 안쪽 구간으로 줄이세요');
  // 거리가 곧게 변하지 않는 곳(벽 경계 등)은 둘로 나눠 다시 잼
  const tol = Math.max(scale * 1e-4, 1e-4), Ps = [S[0]], Ms = [miter[0]], Ds0 = [R.ds[0]];
  const refine = (pa, da, pb, db, depth) => {
    const pm = pa.clone().lerp(pb, 0.5), dv = pb.clone().sub(pa); if (dv.lengthSq() < 1e-18) return;
    const mm = perp(dv.normalize()), dm = castAt(pm, mm, R.dir);
    if (dm == null || Math.abs(dm - (da + db) / 2) <= tol) return;
    if (depth < 12) refine(pa, da, pm, dm, depth + 1);
    Ps.push(pm); Ms.push(mm); Ds0.push(dm);
    if (depth < 12) refine(pm, dm, pb, db, depth + 1);
  };
  for (let i = 1; i < n; i++) {
    if (R.ds[i - 1] != null && R.ds[i] != null && Math.abs(R.ds[i] - R.ds[i - 1]) > tol) refine(S[i - 1], R.ds[i - 1], S[i], R.ds[i], 0);
    Ps.push(S[i]); Ms.push(miter[i]); Ds0.push(R.ds[i]);
  }
  // 못 맞힌 점은 이웃 값으로 메움
  const N = Ps.length, ds = Ds0.slice();
  for (let i = 0; i < N; i++) if (ds[i] == null) {
    let a = i - 1; while (a >= 0 && Ds0[a] == null) a--; let b = i + 1; while (b < N && Ds0[b] == null) b++;
    ds[i] = a < 0 ? Ds0[b] : b >= N ? Ds0[a] : Ds0[a] + (Ds0[b] - Ds0[a]) * (i - a) / (b - a);
  }
  const ov = Math.max(scale * 2e-3, Math.min(t * 0.5, scale * 0.02));
  // 단면(사각형 4점)을 이어 닫힌 메시
  const secs = [], dir = R.dir;
  for (let i = 0; i < N; i++) {
    const D = ds[i] + ov;
    if (mode === 'para') { const A = W(Ps[i]), B = A.clone().addScaledVector(dir, D), h = nW.clone().multiplyScalar(t / 2); secs.push([A.clone().sub(h), A.clone().add(h), B.clone().add(h), B.clone().sub(h)]); }
    else { const m = Ms[i].clone().multiplyScalar(t / 2), L = W(Ps[i].clone().add(m)), Rr = W(Ps[i].clone().sub(m)); secs.push([Rr, L, L.clone().addScaledVector(dir, D), Rr.clone().addScaledVector(dir, D)]); }
  }
  const out = [], tri = (a, b, c) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z), quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let i = 0; i < N - 1; i++) { const A = secs[i], B = secs[i + 1]; for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(A[k], A[k2], B[k2], B[k]); } }
  const s0 = secs[0], s1 = secs[N - 1]; quad(s0[3], s0[2], s0[1], s0[0]); quad(s1[0], s1[1], s1[2], s1[3]);
  let g = prep(geomFrom(out)); if (massProps(g).V < 0) g = flipWinding(g);
  return g;
}
function mergeGeoms(list) {
  let n = 0; for (const g of list) n += g.attributes.position.array.length;
  const a = new Float32Array(n); let o = 0; for (const g of list) { a.set(g.attributes.position.array, o); o += g.attributes.position.array.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeVertexNormals(); g.computeBoundingBox(); return g;
}
function reliefGeom(f) {
  const G = f.grid; if (!G || !(G.w > 1) || !(G.h > 1) || !Array.isArray(G.d) || G.d.length !== G.w * G.h) throw new Error('이미지 데이터가 없습니다 — 이미지를 다시 넣어 주세요');
  const W = +f.width, base = +f.base, H = +f.height;
  if (!(W > 0)) throw new Error('폭은 0보다 커야 합니다'); if (!(base > 0)) throw new Error('바닥 두께는 0보다 커야 합니다'); if (!(H >= 0)) throw new Error('최대 높이는 0 이상이어야 합니다');
  const nx = G.w, ny = G.h, cell = W / (nx - 1), Dp = cell * (ny - 1), out = [];
  const P3 = (i, j, top) => { let v = G.d[j * nx + i] / 255; if (f.invert) v = 1 - v; return V3(-W / 2 + i * cell, Dp / 2 - j * cell, top ? base + H * v : 0); };
  const ab = V3(), ac = V3();
  const tri = (a, b, c, e) => { ab.subVectors(b, a); ac.subVectors(c, a); if (ab.clone().cross(ac).dot(e) < 0) [b, c] = [c, b]; out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); };
  const up = V3(0, 0, 1), dn = V3(0, 0, -1);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    tri(P3(i, j, 1), P3(i + 1, j, 1), P3(i, j + 1, 1), up); tri(P3(i + 1, j, 1), P3(i + 1, j + 1, 1), P3(i, j + 1, 1), up);
    tri(P3(i, j, 0), P3(i + 1, j, 0), P3(i, j + 1, 0), dn); tri(P3(i + 1, j, 0), P3(i + 1, j + 1, 0), P3(i, j + 1, 0), dn);
  }
  const wall = (a0, a1, e) => { tri(P3(...a0, 1), P3(...a1, 1), P3(...a0, 0), e); tri(P3(...a1, 1), P3(...a1, 0), P3(...a0, 0), e); };
  for (let i = 0; i < nx - 1; i++) { wall([i, 0], [i + 1, 0], V3(0, 1, 0)); wall([i, ny - 1], [i + 1, ny - 1], V3(0, -1, 0)); }
  for (let j = 0; j < ny - 1; j++) { wall([0, j], [0, j + 1], V3(-1, 0, 0)); wall([nx - 1, j], [nx - 1, j + 1], V3(1, 0, 0)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
// ---- 3D 문자: 브라우저 글꼴로 캔버스에 글자를 그려 윤곽(등고선)을 뽑고 → 바깥·구멍 고리로 나눠 돌출
// 윤곽은 이 브라우저에 깔린 글꼴 기준 (다른 컴퓨터에서는 모양이 조금 다를 수 있음). 결과는 글자·글꼴·굵기마다 캐시
const TEXT_FONTS = [['sans', '고딕 (산세리프)'], ['serif', '명조 (세리프)'], ['mono', '고정폭']];
const TEXT_ALIGN = [['center', '가운데'], ['left', '왼쪽 끝이 위치'], ['right', '오른쪽 끝이 위치']];
const TEXT_SIDES = [['top', '+Z (위)'], ['front', '−Y (앞)'], ['back', '+Y (뒤)'], ['right', '+X (오른쪽)'], ['left', '−X (왼쪽)'], ['bottom', '−Z (아래)']];
// 글자가 바라보는 쪽 → [읽는 방향 x, 글자 위쪽 y] (x × y = 바깥 법선)
const TEXT_BASIS = { top: [[1, 0, 0], [0, 1, 0]], bottom: [[-1, 0, 0], [0, 1, 0]], front: [[1, 0, 0], [0, 0, 1]], back: [[-1, 0, 0], [0, 0, 1]], right: [[0, 1, 0], [0, 0, 1]], left: [[0, -1, 0], [0, 0, 1]] };
const textCache = new Map();
const cleanTxt = s => String(s ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, 80);
function textOutline(txt, font, bold) {
  const key = `${font}|${bold ? 1 : 0}|${txt}`; if (textCache.has(key)) return textCache.get(key);
  const fam = font === 'serif' ? 'serif' : font === 'mono' ? 'monospace' : 'sans-serif';
  const c = document.createElement('canvas'), x = c.getContext('2d');
  let px = 160; const spec = () => `${bold ? 'bold ' : ''}${px}px ${fam}`;
  x.font = spec(); let w = x.measureText(txt).width; if (w > 7000) { px = Math.max(24, Math.floor(px * 7000 / w)); x.font = spec(); w = x.measureText(txt).width; }
  const cap = x.measureText('H').actualBoundingBoxAscent || px * 0.7, m = x.measureText(txt);
  const pad = 4, asc = Math.ceil(Math.max(m.actualBoundingBoxAscent || px, cap)) + pad, desc = Math.ceil(m.actualBoundingBoxDescent || px * 0.3) + pad;
  const left = Math.ceil(m.actualBoundingBoxLeft || 0) + pad, W = Math.ceil(left + Math.max(w, m.actualBoundingBoxRight || 0)) + pad, H = asc + desc;
  c.width = Math.max(8, W); c.height = Math.max(8, H);
  x.font = spec(); x.textBaseline = 'alphabetic'; x.fillStyle = '#000'; x.fillText(txt, left, asc);
  const im = x.getImageData(0, 0, c.width, c.height).data, NX = c.width, NY = c.height, A = new Float32Array(NX * NY);
  for (let i = 0; i < NX * NY; i++) A[i] = im[i * 4 + 3] / 255;
  // 등고선 (marching squares, 0.5 선). 꼭짓점 = 칸 가장자리 번호, 칸마다 이어진 가장자리 쌍을 이웃으로 기록
  const nb = new Map(), pos = new Map();
  const eid = (i, j, v) => ((j * NX + i) << 1) | v;   // v=0: (i,j)-(i+1,j) 가로, v=1: (i,j)-(i,j+1) 세로
  const pt = (id) => { if (pos.has(id)) return; const v = id & 1, k = id >> 1, i = k % NX, j = (k - i) / NX; const a = A[k], b = v ? A[k + NX] : A[k + 1], t = Math.abs(b - a) > 1e-9 ? (0.5 - a) / (b - a) : 0.5;
    pos.set(id, v ? [i + 0.5, j + 0.5 + t] : [i + 0.5 + t, j + 0.5]); };
  const link = (p, q) => { pt(p); pt(q); (nb.get(p) || nb.set(p, []).get(p)).push(q); (nb.get(q) || nb.set(q, []).get(q)).push(p); };
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const k = j * NX + i, tl = A[k] >= 0.5, tr = A[k + 1] >= 0.5, br = A[k + NX + 1] >= 0.5, bl = A[k + NX] >= 0.5;
    const cs = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0); if (cs === 0 || cs === 15) continue;
    const T = eid(i, j, 0), B = eid(i, j + 1, 0), L = eid(i, j, 1), R = eid(i + 1, j, 1);
    const mid = (A[k] + A[k + 1] + A[k + NX] + A[k + NX + 1]) / 4 >= 0.5;
    switch (cs) {
      case 1: case 14: link(L, B); break; case 2: case 13: link(B, R); break; case 3: case 12: link(L, R); break;
      case 4: case 11: link(T, R); break; case 6: case 9: link(T, B); break; case 7: case 8: link(T, L); break;
      case 5: if (mid) { link(T, L); link(B, R); } else { link(T, R); link(L, B); } break;
      case 10: if (mid) { link(T, R); link(L, B); } else { link(T, L); link(B, R); } break;
    }
  }
  const seen = new Set(), loops = [];
  for (const s of nb.keys()) {
    if (seen.has(s)) continue; const L = []; let prev = -1, cur = s;
    while (cur !== undefined && !seen.has(cur)) { seen.add(cur); L.push(pos.get(cur)); const n = nb.get(cur); const nx = n[0] !== prev ? n[0] : n[1]; prev = cur; cur = nx; }
    if (L.length >= 3) loops.push(L);
  }
  // 고리 줄이기 (Douglas–Peucker, 0.2px) → 넓이·안팎 판정
  const dp = (P, tol) => {
    const keep = new Uint8Array(P.length); keep[0] = 1; let far = 0, fd = -1;
    for (let i = 1; i < P.length; i++) { const d = (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
    keep[far] = 1;
    const rec = (a, b) => { const [ax, ay] = P[a], [bx, by] = P[b % P.length], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-12; let mi = -1, md = tol;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / l; if (d > md) { md = d; mi = i; } }
      if (mi >= 0) { keep[mi] = 1; rec(a, mi); rec(mi, b); } };
    rec(0, far); rec(far, P.length); return P.filter((_, i) => keep[i]);
  };
  const area = P => { let s = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const inside = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const R = loops.map(L => dp(L, 0.2)).filter(L => L.length >= 3).map(P => ({ P, a: Math.abs(area(P)) })).filter(r => r.a >= 1.5);
  for (const r of R) { const t = r.P[0]; r.par = null; r.depth = 0; for (const o of R) if (o !== r && o.a > r.a && inside(t, o.P)) { r.depth++; if (!r.par || o.a < r.par.a) r.par = o; } }
  const out = { px, cap, base: asc, left, w, shapes: R.filter(r => r.depth % 2 === 0).map(r => ({ outer: r.P, holes: R.filter(h => h.par === r && h.depth % 2 === 1).map(h => h.P) })) };
  if (textCache.size > 40) textCache.delete(textCache.keys().next().value);
  textCache.set(key, out); return out;
}
// 고리(픽셀) → mm 좌표 Shape 목록 + 크기·넓이
function textShapes(f) {
  const txt = cleanTxt(f.txt); if (!txt.trim()) throw new Error('글자를 입력하세요');
  const ch = +f.ch; if (!(ch > 0)) throw new Error('글자 높이는 0보다 커야 합니다');
  const o = textOutline(txt, f.font, !!f.bold); if (!o.shapes.length) throw new Error('글자 윤곽을 만들지 못했습니다 — 이 브라우저에 그 글자의 글꼴이 없을 수 있습니다');
  const k = ch / o.cap; let x0 = Infinity, x1 = -Infinity;
  for (const s of o.shapes) for (const p of s.outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
  const ox = f.align === 'left' ? x0 : f.align === 'right' ? x1 : (x0 + x1) / 2;
  const toV = p => V2((p[0] - ox) * k, (o.base - p[1]) * k - ch / 2);
  let A = 0, y0 = Infinity, y1 = -Infinity, nLoops = 0;
  const shapes = o.shapes.map(s => {
    const outer = s.outer.map(toV), holes = s.holes.map(h => h.map(toV)); nLoops += 1 + holes.length;
    for (const v of outer) { y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    A += Math.abs(THREE.ShapeUtils.area(outer)) - holes.reduce((t, h) => t + Math.abs(THREE.ShapeUtils.area(h)), 0);
    return regionShape({ outer, holes });
  });
  return { shapes, A, W: (x1 - x0) * k, H: y1 - y0, nLoops, n: [...txt.replace(/\s/g, '')].length };
}
function textGeom(f) {
  const h = +f.h; if (!(h > 0)) throw new Error('두께는 0보다 커야 합니다');
  const T = textShapes(f);
  return textGeom1(f, T.shapes, h);
}
function textGeom1(f, shapes, h) {
  // 다른 바디에 붙이거나 새길 때는 면과 딱 겹치지 않게 면 반대쪽으로 조금 더 늘림 (그 부분은 바디 안·밖이라 부피는 그대로)
  const e = f.op && f.op !== 'new' ? Math.min(0.05, h * 0.05) : 0;
  const g = new THREE.ExtrudeGeometry(shapes, { depth: h + e, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, f.sink ? -h : -e);
  const B = TEXT_BASIS[f.side] || TEXT_BASIS.top, X = V3(...B[0]), Y = V3(...B[1]), Z = X.clone().cross(Y);
  const M = new THREE.Matrix4().makeBasis(X, Y, Z); if (+f.rz) M.multiply(new THREE.Matrix4().makeRotationZ(+f.rz * DEG));
  g.applyMatrix4(M); return g;
}
function textInfoText(f) {
  try { const T = textShapes(f); return `글자 ${T.n}개 · 윤곽 고리 ${T.nLoops}개 · 크기 ${+T.W.toFixed(2)} × ${+T.H.toFixed(2)} mm · 글자 넓이 ${+T.A.toFixed(1)} mm²`; }
  catch (e) { return e.message; }
}
// ---------------------------------------------------------------- 원통 면에 감아 새기기 (wrap)
// 글자·스케치 프로파일을 펼친 좌표 (u = 둘레 방향 호 길이, v = 축 방향)로 두고 원통에 감아 돋을새김(결합)·새김(잘라내기)
const WRAP_SRC = [['text', '글자'], ['sketch', '스케치 프로파일']];
let wrapDraft = null; // 편집 중 찾은 원통 {r, ...} — 안내 문구용
// 바디 형상 g에서 at(면 위 점 + 바깥 법선; 법선 0이면 가장 가까운 면)이 놓인 원통 → {o, d(축, 위쪽), r, x0(클릭 쪽 반지름 방향), y0, h(클릭 점 축 높이)} 또는 오류 문구
function wrapCyl(g, at, opt = {}) {
  const a = g.attributes.position.array, nT = a.length / 9, P = V3(+at[0], +at[1], +at[2]), N = V3(+at[3] || 0, +at[4] || 0, +at[5] || 0), hasN = N.lengthSq() > 1e-12;
  if (hasN) N.normalize();
  const tri = new THREE.Triangle(), q = V3(), nn = V3(), setT = k => { const i = k * 9; tri.a.set(a[i], a[i + 1], a[i + 2]); tri.b.set(a[i + 3], a[i + 4], a[i + 5]); tri.c.set(a[i + 6], a[i + 7], a[i + 8]); return tri; };
  let best = -1, bd = Infinity;
  for (let k = 0; k < nT; k++) { setT(k); if (!(tri.getArea() > 0)) continue; if (hasN && tri.getNormal(nn).dot(N) < 0.5) continue; tri.closestPointToPoint(P, q); const d = q.distanceToSquared(P); if (d < bd) { bd = d; best = k; } }
  const sc = geomScale(g);
  if (best < 0 || Math.sqrt(bd) > Math.max(0.05, sc * 0.01)) return '원통 면을 찾을 수 없습니다 — 앞 피처가 바뀌었다면 면을 다시 고르세요';
  setT(best); const n = tri.getNormal(V3()), A = tri.a.clone(), B = tri.b.clone(), C = tri.c.clone();
  if (faceRegion(g, [P.x, P.y, P.z, n.x, n.y, n.z], sc)) return '평평한 면입니다 — 원통 옆면을 클릭하세요';
  // 원통 맞춤: 이웃 각 12° 안으로 이어진 삼각형 묶음 → 축 = 넓이 가중 법선 행렬의 가장 작은 고유벡터 → 축에 수직인 평면에서 원 맞춤
  // (이미 글자를 붙인 원통처럼 불리언 조각이 섞여도 됨 — 글자 옆벽(90°)에서 멈추고, 조각 몇 개는 넓이 가중·백분위로 무시)
  const bad = '원통 면이 아닙니다 — 원통 옆면(보스·축·병 몸통)을 클릭하세요';
  const kq = Math.max(1e-4, sc * 1e-5), key = j => Math.round(a[j] / kq) + ',' + Math.round(a[j + 1] / kq) + ',' + Math.round(a[j + 2] / kq);
  const nor = new Array(nT), area = new Float64Array(nT), vt = new Map();
  for (let k = 0; k < nT; k++) { setT(k); nor[k] = tri.getNormal(V3()); area[k] = tri.getArea(); for (let j = 0; j < 3; j++) { const kk = key(k * 9 + j * 3); let l = vt.get(kk); if (!l) vt.set(kk, l = []); l.push(k); } }
  const set = new Set([best]), st = [best], cosA = Math.cos(12 * DEG), amin = sc * sc * 1e-9;
  while (st.length && set.size < 200000) { const k = st.pop(); for (let j = 0; j < 3; j++) for (const u of vt.get(key(k * 9 + j * 3))) { if (set.has(u) || !(area[u] > amin) || nor[u].dot(nor[k]) < cosA) continue; set.add(u); st.push(u); } }
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let At = 0;
  for (const k of set) { const v = nor[k], w = area[k]; At += w; const e = [v.x, v.y, v.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += w * e[i] * e[j]; }
  const eg = eigSym3(M); if (!(At > 0) || eg.vals[1] < 0.01 * At) return bad;   // 법선이 한 방향뿐 = 평면에 가까움
  const d = V3(...eg.vecs[0]).normalize();
  if (Math.abs(d.dot(n)) > 0.2) return bad;
  const u = Math.abs(d.z) < 0.9 ? V3().crossVectors(d, V3(0, 0, 1)).normalize() : V3().crossVectors(d, V3(1, 0, 0)).normalize(), v = V3().crossVectors(d, u);
  const pts = new Map(); for (const k of set) { if (Math.abs(nor[k].dot(d)) > 0.05) continue; for (let j = 0; j < 3; j++) { const i = k * 9 + j * 3; pts.set(key(i), [a[i] * u.x + a[i + 1] * u.y + a[i + 2] * u.z, a[i] * v.x + a[i + 1] * v.y + a[i + 2] * v.z]); } }
  if (pts.size < 6) return bad;
  const K = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const [x, y] of pts.values()) { const rr = [x, y, 1], z = -(x * x + y * y); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) K[i][j] += rr[i] * rr[j]; K[i][3] += rr[i] * z; } }
  for (let c = 0; c < 3; c++) { let pv = c; for (let r2 = c + 1; r2 < 3; r2++) if (Math.abs(K[r2][c]) > Math.abs(K[pv][c])) pv = r2; [K[c], K[pv]] = [K[pv], K[c]]; if (Math.abs(K[c][c]) < 1e-14) return bad; for (let r2 = 0; r2 < 3; r2++) if (r2 !== c) { const f2 = K[r2][c] / K[c][c]; for (let j = c; j < 4; j++) K[r2][j] -= f2 * K[c][j]; } }
  const cx = -K[0][3] / K[0][0] / 2, cy = -K[1][3] / K[1][1] / 2, rf = Math.sqrt(Math.max(0, cx * cx + cy * cy - K[2][3] / K[2][2]));
  if (!(rf > 0)) return bad;
  const dev = [...pts.values()].map(([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - rf)).sort((p1, p2) => p1 - p2);
  if (dev[Math.floor(dev.length * 0.9)] > Math.max(1e-3, rf * 0.02)) return bad;
  const o = u.clone().multiplyScalar(cx).addScaledVector(v, cy).addScaledVector(d, d.dot(P));
  if (d.z < -1e-6 || (Math.abs(d.z) <= 1e-6 && (d.y < -1e-6 || (Math.abs(d.y) <= 1e-6 && d.x < 0)))) d.negate();
  const rad = v => { const w = V3().subVectors(v, o); return w.addScaledVector(d, -w.dot(d)).length(); };
  const r = (rad(A) + rad(B) + rad(C)) / 3;
  const w = V3().subVectors(P, o), h = w.dot(d), x0 = w.addScaledVector(d, -h);
  if (!(r > 1e-6) || x0.length() < 1e-9) return '원통 면이 아닙니다 — 원통 옆면(보스·축·병 몸통)을 클릭하세요';
  x0.normalize();
  const inner = n.dot(x0) < 0;
  if (inner && !opt.inner) return '구멍 안쪽 면에는 감을 수 없습니다 — 바깥 원통 면을 고르세요';
  let z0 = Infinity, z1 = -Infinity; // 원통 옆면이 차지한 축 방향 범위 (o 기준)
  for (const k of set) { if (Math.abs(nor[k].dot(d)) > 0.05) continue; for (let j = 0; j < 3; j++) { const i = k * 9 + j * 3, t = (a[i] - o.x) * d.x + (a[i + 1] - o.y) * d.y + (a[i + 2] - o.z) * d.z; if (t < z0) z0 = t; if (t > z1) z1 = t; } }
  return { o, d, r, x0, y0: V3().crossVectors(d, x0), h, inner, z0, z1 };
}
// 감을 2D 윤곽 → [{outer:[[u,v]…], holes:[[[u,v]…]]}], 가운데(바운딩 상자) = (0,0)
function wrapShapes(f) {
  let shapes;
  if (f.src === 'sketch') {
    if (!(f.profiles || []).length) throw new Error('감을 스케치 프로파일을 하나 이상 고르세요 — 목록에서 체크');
    const regs = f.profiles.map(k => regionsByKey.get(k));
    if (regs.some(r => !r)) throw new Error('참조한 스케치 프로파일이 사라졌습니다 — 스케치를 바꿨다면 프로파일을 다시 고르세요');
    shapes = regs.map(regionShape);
  } else shapes = textShapes(f).shapes;
  const loops = [], tidy = P => { const Q = P.map(p => [p.x, p.y]); if (Q.length > 1) { const s = Q[0], e = Q[Q.length - 1]; if (Math.hypot(s[0] - e[0], s[1] - e[1]) < 1e-9) Q.pop(); } return Q; };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, A = 0;
  for (const s of shapes) {
    const ex = s.extractPoints(12), outer = tidy(ex.shape), holes = ex.holes.map(tidy).filter(hh => hh.length >= 3);
    if (outer.length < 3) continue;
    for (const p of outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const ar = P => Math.abs(THREE.ShapeUtils.area(P.map(p => V2(p[0], p[1]))));
    A += ar(outer) - holes.reduce((t, hh) => t + ar(hh), 0);
    loops.push({ outer, holes });
  }
  if (!loops.length) throw new Error('감을 윤곽이 없습니다');
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mv = P => P.map(p => [p[0] - cx, p[1] - cy]);
  return { loops: loops.map(l => ({ outer: mv(l.outer), holes: l.holes.map(mv) })), W: x1 - x0, H: y1 - y0, A };
}
// 펼친 윤곽을 삼각분할 → 둘레 방향으로 긴 변을 나눔(이웃 삼각형과 같은 중점이라 틈 없음) → 윗면·아랫면·옆벽을 원통 좌표로 감아 닫힌 메시
function wrapGeom(f, cyl) {
  const h = +f.h; if (!(h > 0)) throw new Error('높이·깊이는 0보다 커야 합니다');
  const S = wrapShapes(f), r = cyl.r, circ = TAU * r;
  if (S.W > circ * 0.98) throw new Error(`감을 폭 ${+S.W.toFixed(2)} mm가 원통 둘레 ${+circ.toFixed(2)} mm보다 깁니다 — 크기를 줄이세요`);
  if (f.sink && h >= r * 0.9) throw new Error('새김 깊이가 원통 반지름에 가깝습니다 — 깊이를 줄이세요');
  const ov = Math.max(0.05, r * 0.002), w0 = f.sink ? -h : -ov, w1 = f.sink ? ov : h;
  const U = [], Vv = []; let T = [];
  for (const l of S.loops) {
    const ctr = l.outer.map(p => V2(p[0], p[1])), hs = l.holes.map(hh => hh.map(p => V2(p[0], p[1])));
    const faces = THREE.ShapeUtils.triangulateShape(ctr, hs), base = U.length;
    for (const P of [ctr, ...hs]) for (const p of P) { U.push(p.x); Vv.push(p.y); }
    for (const t of faces) { const [i, j, k] = t.map(x => x + base); const s = (U[j] - U[i]) * (Vv[k] - Vv[i]) - (U[k] - U[i]) * (Vv[j] - Vv[i]); if (Math.abs(s) < 1e-14) continue; T.push(s > 0 ? [i, j, k] : [i, k, j]); }
  }
  if (!T.length) throw new Error('윤곽을 삼각형으로 나누지 못했습니다');
  const Lu = Math.max(r * 2.5 * DEG, 0.02), mid = new Map(), long = (i, j) => Math.abs(U[i] - U[j]) > Lu;
  const mp = (i, j) => { const k = i < j ? i + ',' + j : j + ',' + i; let m = mid.get(k); if (m == null) { m = U.length; U.push((U[i] + U[j]) / 2); Vv.push((Vv[i] + Vv[j]) / 2); mid.set(k, m); } return m; };
  for (let it = 0; it < 30; it++) {
    let any = false; const out = [];
    for (let [a, b, c] of T) {
      const m = [long(a, b), long(b, c), long(c, a)], cnt = m[0] + m[1] + m[2];
      if (!cnt) { out.push([a, b, c]); continue; }
      any = true;
      if (cnt === 1) { if (m[1]) [a, b, c] = [b, c, a]; else if (m[2]) [a, b, c] = [c, a, b]; const p = mp(a, b); out.push([a, p, c], [p, b, c]); }
      else if (cnt === 2) { if (!m[0]) [a, b, c] = [b, c, a]; else if (!m[1]) [a, b, c] = [c, a, b]; const p = mp(a, b), q2 = mp(b, c); out.push([p, b, q2], [a, p, q2], [a, q2, c]); }
      else { const p = mp(a, b), q2 = mp(b, c), s = mp(c, a); out.push([a, p, s], [p, b, q2], [s, q2, c], [p, q2, s]); }
    }
    T = out; if (T.length > 600000) throw new Error('삼각형이 너무 많습니다 — 글자·도형을 줄이세요');
    if (!any) break;
  }
  // 경계 변 (삼각형 하나에만 쓰인 변) — 방향 a→b의 왼쪽이 안쪽
  const cntE = new Map(); for (const t of T) for (let e = 0; e < 3; e++) { const i = t[e], j = t[(e + 1) % 3], k = i < j ? i + ',' + j : j + ',' + i; cntE.set(k, (cntE.get(k) || 0) + 1); }
  const th0 = (+f.ang || 0) * DEG, z0 = cyl.h + (+f.dz || 0), P3 = (i, w) => { const th = th0 + U[i] / r, R = r + w, c = Math.cos(th), s = Math.sin(th);
    return [cyl.o.x + cyl.d.x * (z0 + Vv[i]) + R * (c * cyl.x0.x + s * cyl.y0.x), cyl.o.y + cyl.d.y * (z0 + Vv[i]) + R * (c * cyl.x0.y + s * cyl.y0.y), cyl.o.z + cyl.d.z * (z0 + Vv[i]) + R * (c * cyl.x0.z + s * cyl.y0.z)]; };
  const nV = U.length, top = [], bot = []; for (let i = 0; i < nV; i++) { top.push(P3(i, w1)); bot.push(P3(i, w0)); }
  const pos = [], put = (...ps) => { for (const p of ps) pos.push(p[0], p[1], p[2]); };
  for (const [a, b, c] of T) {
    put(top[a], top[b], top[c]); put(bot[a], bot[c], bot[b]);
    for (let e = 0; e < 3; e++) { const i = [a, b, c][e], j = [a, b, c][(e + 1) % 3]; if (cntE.get(i < j ? i + ',' + j : j + ',' + i) !== 1) continue; put(bot[i], bot[j], top[j]); put(bot[i], top[j], top[i]); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (massProps(g).V < 0) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } g.attributes.position.needsUpdate = true; }
  return prep(g);
}
function wrapInfoText(f) {
  let S; try { S = wrapShapes(f); } catch (e) { return e.message; }
  const c = wrapDraft, sz = `크기 ${+S.W.toFixed(2)} × ${+S.H.toFixed(2)} mm`;
  if (!f.at) return `화면에서 바디의 원통 옆면을 클릭하세요 — 클릭한 자리가 가운데가 됩니다 · ${sz}`;
  if (!c) return sz;
  return `원통 반지름 ${+c.r.toFixed(3)} mm · 둘레 ${+(TAU * c.r).toFixed(2)} mm · ${sz} · 감는 각도 ${+(S.W / c.r / DEG).toFixed(1)}°`;
}
// ---------------------------------------------------------------- 원통 면 나사산 (cthread)
// 바디의 원통 옆면(외부 나사산)이나 구멍 안쪽 면(내부 나사산)을 골라 나선 홈을 깎음 — 산 높이 = 0.5413 × 피치 (ISO 미터 나사 H1)
const THREAD_SIZES = [['auto', '자동 (지름에 맞춤)'], ...Object.keys(STD_SIZES).map(k => [k, k]), ['', '직접 입력 (피치)']];
let threadDraft = null; // 편집 중 계산한 나사산 {cyl, sp, lo, hi, …} — 안내 문구용
// 규격 → {name, d(호칭), p, warn}; 자동은 외부면 원통 지름 ≈ 호칭, 내부면 구멍 지름 ≈ 탭 드릴(호칭 − 피치)
function threadSpec(f, cyl) {
  const D = 2 * cyl.r; let key = f.size;
  if (key === 'auto') { let bd = Infinity; for (const k of Object.keys(STD_SIZES)) { const d = +k.slice(1), ref = cyl.inner ? d - STD_SIZES[k][0] : d, e = Math.abs(ref - D) / ref; if (e < bd) { bd = e; key = k; } } }
  if (key && STD_SIZES[key]) {
    const d = +key.slice(1), p = STD_SIZES[key][0], ref = cyl.inner ? d - p : d;
    return { name: key, d, p, warn: Math.abs(ref - D) > ref * 0.1 };
  }
  const p = +f.p; return { name: '', d: cyl.inner ? D + p : D, p, warn: false };
}
// 나사산 자리 계산 → {cyl, sp, H1, mg, lo, hi, aLo, aHi, sLo, sHi, turns} 또는 오류(throw)
function threadPlan(f, base) {
  if (!f.at) throw new Error('나사산을 낼 원통 면을 고르세요 — 화면에서 바디의 원통 옆면이나 구멍 안쪽 면을 클릭');
  const cyl = wrapCyl(base, f.at, { inner: true }); if (typeof cyl === 'string') throw new Error(cyl);
  const sp = threadSpec(f, cyl), p = sp.p, r = cyl.r, H1 = 0.54127 * p;
  if (!(p > 0)) throw new Error('피치는 0보다 커야 합니다');
  if (!cyl.inner && H1 >= r * 0.8) throw new Error('피치가 원통 지름에 비해 너무 큽니다 — 피치를 줄이세요');
  if (p > r * 2 * 0.6) throw new Error('피치가 지름에 비해 너무 큽니다');
  const len = +f.len, off = +f.off;
  if (!(len >= 0)) throw new Error('나사 길이는 0 이상이어야 합니다 (0 = 원통 끝까지)');
  if (!(off >= 0)) throw new Error('시작 위치는 0 이상이어야 합니다');
  const z0 = cyl.z0, z1 = cyl.z1, L = z1 - z0;
  if (!(L > 1e-6)) throw new Error('원통 면의 길이를 잴 수 없습니다 — 원통 옆면을 다시 고르세요');
  let top = Math.abs(z1 - cyl.h) < Math.abs(cyl.h - z0); if (f.flip) top = !top; // 클릭한 자리에 가까운 끝에서 시작
  const s = top ? -1 : 1, E = top ? z1 : z0;
  if (off >= L - 1e-6) throw new Error(`시작 위치가 원통 길이 ${+L.toFixed(2)} mm를 넘습니다`);
  const a = E + s * off, b = len > 0 ? a + s * len : (top ? z0 : z1);
  let lo = Math.max(z0, Math.min(a, b)), hi = Math.min(z1, Math.max(a, b));
  if (len > 0 && len > L - off + 1e-6) throw new Error(`나사 길이가 원통에 남은 길이 ${+(L - off).toFixed(2)} mm보다 깁니다`);
  if ((hi - lo) / p > 250) throw new Error('피치가 길이에 비해 너무 작습니다 — 피치를 키우거나 길이를 줄이세요');
  if (hi - lo < p * 0.5) throw new Error('나사 길이가 피치의 반보다 짧습니다');
  // 그 구간의 원통 겉(외부) / 안(내부)을 고리 모양으로 걷어 낸 뒤(A) 나사 모양 슬리브(S)를 붙임 — 나선 면이 원래 원통 면과 엇갈리지 않아 불리언이 빠르고 깨끗함
  // 원통 끝까지 가는 쪽은 끝 너머가 빈 곳이면 A만 끝 너머로 늘리고 S는 끝에 딱 맞춤, 다른 형상에 붙어 있으면(판 위 보스·막힌 구멍 바닥) A는 조금 못 미치게, S는 남은 쪽으로 조금 겹치게
  const bvh = bvhOf(base), ex = Math.max(0.2, p * 0.5), back = Math.min(0.05, p * 0.05), sgn = cyl.inner ? 1 : -1;
  const at = (z, rad) => cyl.o.clone().addScaledVector(cyl.d, z).addScaledVector(cyl.x0, rad);
  const freeAt = z => !insideBVH(bvh, at(z, r + sgn * H1 * 0.5));
  const mg = Math.min(0.3, 0.25 * H1 + 0.05), zm = (lo + hi) / 2;
  if (!insideBVH(bvh, at(zm, r + sgn * (H1 + 2.2 * mg)))) throw new Error(cyl.inner ? '구멍 둘레 벽이 나사산 깊이보다 얇습니다' : '원통 벽이 나사산 깊이보다 얇습니다 — 속이 빈 원통이면 벽을 두껍게 하세요');
  const end = (z, atEnd, dir) => { // dir −1 = 아래 끝, +1 = 위 끝 → [A 끝, S 끝]
    if (!atEnd) return [z, z + dir * back];
    if (freeAt(z + dir * Math.min(ex, 0.3 * p + 0.05))) return [z + dir * ex, z];
    const za = z - dir * back; return [za, za + dir * back / 2];
  };
  const [aLo, sLo] = end(lo, lo - z0 < 1e-6, -1), [aHi, sHi] = end(hi, z1 - hi < 1e-6, 1);
  return { cyl, sp, H1, mg, lo, hi, aLo, aHi, sLo, sHi, turns: (hi - lo) / p, L };
}
// 지역 좌표(z = 원통 축) 고리 → 월드 형상
function threadRings(rings, n, cyl) {
  const g = prep(ringsGeom(rings, n, true)); if (massProps(g).V < 0) flipWinding(g);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(cyl.x0, cyl.y0, cyl.d).setPosition(cyl.o)); g.computeVertexNormals(); g.computeBoundingBox();
  return g;
}
// {A: 걷어 낼 고리, S: 나사 슬리브} — 외부: A = 골 안쪽 ~ 원통 바깥, S = 속 ~ min(나선, 원통) / 내부: A = 구멍 안 ~ 골 바깥, S = max(나선, 구멍) ~ 벽 속
function threadTool(f, pl) {
  const { cyl, sp, H1, mg } = pl, p = sp.p, r = cyl.r, ov = H1 * 0.12, sg = f.left ? -1 : 1;
  const m = Math.max(2, Math.ceil((pl.sHi - pl.sLo) / p * 8)), n = r > 12 ? 96 : 64, eo = Math.max(0.05, 0.2 * H1);
  const thr = z => cyl.inner ? (t => Math.max(threadR(z, sg * t, p, r - ov, r + H1), r)) : (t => Math.min(threadR(z, sg * t, p, r - H1, r + ov), r));
  const S = [];
  if (!cyl.inner) {
    const rc = r - H1 - mg, rs = r - H1 - 2 * mg;
    for (let i = 0; i <= m; i++) { const z = pl.sLo + (pl.sHi - pl.sLo) * i / m; S.push([z, thr(z)]); }
    S.push([pl.sHi, () => rs], [pl.sLo, () => rs]);
    return { A: threadRings([[pl.aLo, () => r + eo], [pl.aHi, () => r + eo], [pl.aHi, () => rc], [pl.aLo, () => rc]], n, cyl), S: threadRings(S, n, cyl) };
  }
  const rc = r + H1 + mg, rs = r + H1 + 2 * mg;
  S.push([pl.sLo, () => rs], [pl.sHi, () => rs]);
  for (let i = m; i >= 0; i--) { const z = pl.sLo + (pl.sHi - pl.sLo) * i / m; S.push([z, thr(z)]); }
  return { A: threadRings([[pl.aLo, () => rc], [pl.aHi, () => rc], [pl.aHi, () => r - eo], [pl.aLo, () => r - eo]], n, cyl), S: threadRings(S, n, cyl) };
}
function threadInfoText(f) {
  const t = threadDraft;
  if (!f.at) return '화면에서 바디의 원통 옆면(외부 나사산)이나 구멍 안쪽 면(내부 나사산)을 클릭하세요 — 클릭한 자리에 가까운 끝에서 시작합니다';
  if (!t) return '';
  const nm = t.sp.name ? `${t.sp.name} × ${t.sp.p}` : `피치 ${t.sp.p}`;
  let s = `${t.cyl.inner ? '내부 나사산' : '외부 나사산'} ${nm} · ${t.cyl.inner ? '구멍' : '원통'} Ø${+(2 * t.cyl.r).toFixed(2)} mm · 나사 길이 ${+(t.hi - t.lo).toFixed(2)} mm · 약 ${+t.turns.toFixed(1)}바퀴 · 산 높이 ${+t.H1.toFixed(3)} mm`;
  if (t.sp.warn) s += t.cyl.inner ? ` — 구멍 지름이 ${t.sp.name} 탭 드릴 지름 ${+(t.sp.d - t.sp.p).toFixed(2)} mm와 많이 다릅니다` : ` — 원통 지름이 ${t.sp.name} 호칭 지름과 많이 다릅니다`;
  return s;
}
// 이미지 파일 → 밝기 격자 (긴 쪽 최대 n칸)
function imageToGrid(file, n = 80) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('파일을 읽지 못했습니다'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error('이미지로 읽을 수 없는 파일입니다'));
      img.onload = () => {
        const k = n / Math.max(img.naturalWidth, img.naturalHeight), w = Math.max(2, Math.round(img.naturalWidth * k)), h = Math.max(2, Math.round(img.naturalHeight * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        const px = x.getImageData(0, 0, w, h).data, d = [];
        for (let i = 0; i < w * h; i++) d.push(Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]));
        res({ w, h, d, aspect: img.naturalHeight / img.naturalWidth });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
// ---- STL 불러오기: 파일 → 삼각형 → 꼭짓점 합치기·방향 맞추기 → 저장소(meshStore)에 두고 피처는 키(src)만 가짐
// 큰 메시가 실행 취소 기록·피처 서명에 수십 번 복사되지 않도록 데이터는 피처 밖에 둠. 저장 = localStorage KEY+'.mesh', 프로젝트 JSON = getState().meshes
const MESH_KEY = KEY + '.mesh', MESH_MAX = 300000;
const meshStore = new Map();   // key → {v: Float32Array, i: Uint32Array, name, open}
const meshCache = new Map();   // key|scale|yup → 놓기 전 기준 좌표의 삼각형 배열
let meshSaved = '';
function b64Of(ta) { const u = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function b64To(s, T) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer, 0, u.length / T.BYTES_PER_ELEMENT); }
function meshPack(m) { return { name: m.name || '', v: b64Of(m.v), i: b64Of(m.i) }; }
function meshUnpack(o) {
  if (!o || typeof o.v !== 'string' || typeof o.i !== 'string') return null;
  try { const v = b64To(o.v, Float32Array), i = b64To(o.i, Uint32Array); const nv = v.length / 3;
    if (v.length % 3 || i.length % 3 || !i.length || i.some(k => k >= nv) || v.some(x => !isFinite(x))) return null;
    return { v, i, name: String(o.name || '').slice(0, 120), open: openEdgeCount(i) }; } catch (_) { return null; }
}
function ingestMeshes(o) { if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) if (!meshStore.has(k)) { const m = meshUnpack(x); if (m) meshStore.set(k, m); } }
const meshKeysOf = s => [...new Set((s.features || []).filter(f => f.type === 'mesh' && f.src).map(f => f.src))];
function meshesOf(s) { const o = {}; for (const k of meshKeysOf(s)) { const m = meshStore.get(k); if (m) o[k] = meshPack(m); } return o; }
function loadMeshes() { try { ingestMeshes(JSON.parse(localStorage.getItem(MESH_KEY) || 'null')); } catch (_) {} }
function persistMeshes() {
  const keys = meshKeysOf(state).filter(k => meshStore.has(k)).sort(), sig = keys.join(','); if (sig === meshSaved) return;
  try { if (keys.length) localStorage.setItem(MESH_KEY, JSON.stringify(meshesOf(state))); else localStorage.removeItem(MESH_KEY); meshSaved = sig; }
  catch (_) { meshSaved = sig; flash('메시가 커서 브라우저에 저장하지 못했습니다 — 새로고침하면 사라지니 [저장]으로 JSON을 보관하세요'); }
}
// STL (이진·텍스트) → 삼각형마다 9개 숫자
function parseSTL(buf) {
  const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  if (n > 0 && 84 + n * 50 === buf.byteLength) {
    const out = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; for (let k = 0; k < 9; k++) out[t * 9 + k] = dv.getFloat32(o + k * 4, true); }
    return out;
  }
  const txt = new TextDecoder().decode(new Uint8Array(buf, 0, buf.byteLength));
  if (!/^\s*solid/i.test(txt) || !/facet/i.test(txt)) throw new Error('STL 파일로 읽을 수 없습니다 — 이진 또는 텍스트 STL만 됩니다');
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi, a = []; let m;
  while ((m = re.exec(txt))) a.push(+m[1], +m[2], +m[3]);
  a.length -= a.length % 9;
  return new Float32Array(a);
}
function openEdgeCount(I) {
  const m = new Map(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = a < b ? a * 4294967296 + b : b * 4294967296 + a; m.set(k, (m.get(k) || 0) + 1); }
  let n = 0; for (const c of m.values()) if (c !== 2) n++; return n;
}
// 같은 자리 꼭짓점 합치기 → 넓이 0 삼각형 버림 → 이웃끼리 감는 방향 맞춤 → 조각마다 부피가 음수면 뒤집음
function buildMesh(tri, name) {
  if (tri.some(x => !isFinite(x))) throw new Error('파일에 숫자가 아닌 좌표가 있습니다');
  const nt0 = tri.length / 9; if (!nt0) throw new Error('파일에 삼각형이 없습니다');
  if (nt0 > MESH_MAX) throw new Error(`삼각형이 너무 많습니다 (${nt0}개) — ${MESH_MAX}개 이하로 줄여서 불러오세요`);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i++) { const k = i % 3; if (tri[i] < lo[k]) lo[k] = tri[i]; if (tri[i] > hi[k]) hi[k] = tri[i]; }
  const tol = Math.max(1e-9, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1e-7), map = new Map(), V = [], I = [];
  const vid = o => { const k = Math.round(tri[o] / tol) + ',' + Math.round(tri[o + 1] / tol) + ',' + Math.round(tri[o + 2] / tol); let id = map.get(k); if (id === undefined) { id = V.length / 3; map.set(k, id); V.push(tri[o], tri[o + 1], tri[o + 2]); } return id; };
  for (let t = 0; t < nt0; t++) { const a = vid(t * 9), b = vid(t * 9 + 3), c = vid(t * 9 + 6); if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  const nt = I.length / 3; if (!nt) throw new Error('파일에 넓이가 있는 삼각형이 없습니다');
  // 모서리 → 삼각형 목록 (두 삼각형만 맞닿은 모서리로만 방향을 퍼뜨림)
  const E = new Map(), ek = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = I[t * 3 + e], b = I[t * 3 + (e + 1) % 3], k = ek(a, b); const l = E.get(k); if (l) l.push(t, a); else E.set(k, [t, a]); }
  const flip = new Int8Array(nt), seen = new Uint8Array(nt), comp = new Int32Array(nt); let nc = 0;
  for (let s = 0; s < nt; s++) {
    if (seen[s]) continue; seen[s] = 1; comp[s] = nc; const q = [s], members = [s];
    while (q.length) {
      const t = q.pop();
      for (let e = 0; e < 3; e++) {
        const a = I[t * 3 + e], b = I[t * 3 + (e + 1) % 3], l = E.get(ek(a, b)); if (l.length !== 4) continue;
        const u = l[0] === t ? 2 : 0, o = l[u], oa = l[u + 1]; if (seen[o]) continue;
        // t가 (뒤집기 반영해) a→b로 지나면 이웃은 b→a로 지나야 함. 이웃의 원래 시작점이 a면 같은 방향 → 뒤집음
        const tStartsA = flip[t] ? false : true; // t의 실제 방향: 뒤집혔으면 b→a
        flip[o] = (oa === a) === tStartsA ? 1 : 0;
        seen[o] = 1; comp[o] = nc; q.push(o); members.push(o);
      }
    }
    // 닫힌 조각은 부피 부호로, 열린 조각(부피 부호가 원점 위치에 따라 바뀜)은 파일의 원래 감는 방향을 더 많이 따르는 쪽으로
    let closed = true, nf = 0;
    for (const t of members) { if (flip[t]) nf++; for (let e = 0; e < 3; e++) if (E.get(ek(I[t * 3 + e], I[t * 3 + (e + 1) % 3])).length !== 4) closed = false; }
    if (!closed) { if (nf * 2 > members.length) for (const t of members) flip[t] ^= 1; nc++; continue; }
    let vol = 0;
    for (const t of members) { let [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]; if (flip[t]) [b, c] = [c, b];
      vol += V[a * 3] * (V[b * 3 + 1] * V[c * 3 + 2] - V[b * 3 + 2] * V[c * 3 + 1]) - V[a * 3 + 1] * (V[b * 3] * V[c * 3 + 2] - V[b * 3 + 2] * V[c * 3]) + V[a * 3 + 2] * (V[b * 3] * V[c * 3 + 1] - V[b * 3 + 1] * V[c * 3]); }
    if (vol < 0) for (const t of members) flip[t] ^= 1;
    nc++;
  }
  for (let t = 0; t < nt; t++) if (flip[t]) { const x = I[t * 3 + 1]; I[t * 3 + 1] = I[t * 3 + 2]; I[t * 3 + 2] = x; }
  const ii = new Uint32Array(I);
  return { v: new Float32Array(V), i: ii, name, open: openEdgeCount(ii), parts: nc, dropped: nt0 - nt };
}
// OBJ (텍스트): v x y z / f a b c … (a/b/c, 음수 = 뒤에서부터) → 삼각형마다 9개 숫자. 다각형은 부채꼴로 나눔
function parseOBJ(buf) {
  const txt = new TextDecoder().decode(new Uint8Array(buf, 0, buf.byteLength)), V = [], a = [];
  for (const raw of txt.split(/\r?\n/)) {
    const ln = raw.trim(); if (!ln || ln[0] === '#') continue;
    const p = ln.split(/\s+/);
    if (p[0] === 'v' && p.length >= 4) V.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'f' && p.length >= 4) {
      const nv = V.length / 3, ids = [];
      for (let k = 1; k < p.length; k++) { let n = parseInt(p[k].split('/')[0], 10); if (!isFinite(n) || n === 0) continue; n = n < 0 ? nv + n : n - 1; if (n < 0 || n >= nv) throw new Error('OBJ의 면이 없는 꼭짓점을 가리킵니다'); ids.push(n); }
      for (let k = 1; k + 1 < ids.length; k++) for (const n of [ids[0], ids[k], ids[k + 1]]) a.push(V[n * 3], V[n * 3 + 1], V[n * 3 + 2]);
    }
  }
  if (!V.length) throw new Error('OBJ 파일로 읽을 수 없습니다 — 꼭짓점(v)과 면(f)이 있는 텍스트 OBJ만 됩니다');
  return new Float32Array(a);
}
// 3MF (ZIP 안의 3D/*.model XML) → 삼각형. build 항목·부품(components)의 변환 행렬과 단위(unit)를 적용해 mm로
async function unzipEntries(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('3MF 파일로 읽을 수 없습니다 — ZIP 묶음이 아닙니다');
  const n = dv.getUint16(e + 10, true), out = new Map(); let o = dv.getUint32(e + 16, true);
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(o, true) !== 0x02014b50) break;
    const meth = dv.getUint16(o + 10, true), csz = dv.getUint32(o + 20, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    const name = new TextDecoder().decode(u8.subarray(o + 46, o + 46 + nl)); o += 46 + nl + xl + cl;
    out.set(name.replace(/^\//, ''), async () => {
      const st = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u8.subarray(st, st + csz);
      if (meth === 0) return raw;
      if (meth !== 8 || typeof DecompressionStream === 'undefined') throw new Error('3MF 압축 방식을 풀 수 없습니다');
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    });
  }
  return out;
}
const MF_UNIT = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
async function parse3MF(buf) {
  const z = await unzipEntries(buf), dec = b => new TextDecoder().decode(b);
  let path = null;
  if (z.has('_rels/.rels')) { const m = /Target="\/?([^"]+\.model)"/i.exec(dec(await z.get('_rels/.rels')())); if (m && z.has(m[1])) path = m[1]; }
  if (!path) path = [...z.keys()].find(k => /^3D\/.*\.model$/i.test(k)) || [...z.keys()].find(k => /\.model$/i.test(k));
  if (!path) throw new Error('3MF 안에 모델(.model)이 없습니다');
  const doc = new DOMParser().parseFromString(dec(await z.get(path)()), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('3MF 모델 XML을 읽을 수 없습니다');
  const all = (el, t) => [...el.getElementsByTagNameNS('*', t)], kids = (el, t) => [...el.children].filter(c => c.localName === t);
  const model = doc.documentElement, us = MF_UNIT[model.getAttribute('unit') || 'millimeter'] || 1, objs = new Map();
  const resEl = kids(model, 'resources')[0] || model;
  for (const ob of kids(resEl, 'object')) objs.set(ob.getAttribute('id'), ob);
  const mat = s => { const a = String(s || '').trim().split(/\s+/).map(Number); return a.length === 12 && a.every(isFinite) ? a : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; };
  const mul = (A, B) => { // A 먼저, 그다음 B (행 벡터 p·A·B)
    const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]);
    for (let j = 0; j < 3; j++) r.push(A[9] * B[j] + A[10] * B[3 + j] + A[11] * B[6 + j] + B[9 + j]); return r; };
  const out = []; let guard = 0;
  const emit = (id, M, depth) => {
    const ob = objs.get(id); if (!ob || depth > 8 || ++guard > 10000) return;
    for (const me of kids(ob, 'mesh')) {
      const vs = all(me, 'vertex'), P = new Float64Array(vs.length * 3);
      vs.forEach((v, k) => { const x = +v.getAttribute('x'), y = +v.getAttribute('y'), zz = +v.getAttribute('z');
        P[k * 3] = (x * M[0] + y * M[3] + zz * M[6] + M[9]) * us; P[k * 3 + 1] = (x * M[1] + y * M[4] + zz * M[7] + M[10]) * us; P[k * 3 + 2] = (x * M[2] + y * M[5] + zz * M[8] + M[11]) * us; });
      for (const t of all(me, 'triangle')) for (const a of ['v1', 'v2', 'v3']) { const n = +t.getAttribute(a); if (!(n >= 0 && n < vs.length)) throw new Error('3MF의 삼각형이 없는 꼭짓점을 가리킵니다'); out.push(P[n * 3], P[n * 3 + 1], P[n * 3 + 2]); }
    }
    for (const cs of kids(ob, 'components')) for (const c of kids(cs, 'component')) emit(c.getAttribute('objectid'), mul(mat(c.getAttribute('transform')), M), depth + 1);
  };
  const items = all(model, 'item');
  if (items.length) for (const it of items) emit(it.getAttribute('objectid'), mat(it.getAttribute('transform')), 0);
  else for (const id of objs.keys()) emit(id, mat(''), 0);
  if (!out.length) throw new Error('3MF에 삼각형이 없습니다');
  return new Float32Array(out);
}
// ---- 메시 다듬기 (피처 값 fill·keep → 원본에서 매번 다시 만들고 캐시. 저장은 원본만)
// 구멍 메우기: 열린 모서리를 따라 고리를 찾아 고리마다 평면에 투영해 삼각분할(실패하면 가운데 점 부채꼴)
function fillHoles(V0, I0, maxW = Infinity) { // maxW: 고리의 평균 폭(넓이 ÷ 둘레)이 이보다 크면 막지 않음 (불리언 꿰매기는 가는 틈만)
  const V = Array.from(V0), I = Array.from(I0), half = new Map(), cnt = new Map(), ek = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t < I0.length; t += 3) for (let e = 0; e < 3; e++) { const a = I0[t + e], b = I0[t + (e + 1) % 3], k = ek(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); }
  for (let t = 0; t < I0.length; t += 3) for (let e = 0; e < 3; e++) { const a = I0[t + e], b = I0[t + (e + 1) % 3]; if (cnt.get(ek(a, b)) === 1) { let l = half.get(a); if (!l) half.set(a, l = []); l.push(b); } }
  let filled = 0, left = 0;
  const P = k => [V[k * 3], V[k * 3 + 1], V[k * 3 + 2]];
  for (const s of [...half.keys()]) {
    while (half.get(s) && half.get(s).length) {
      const L = [s]; let cur = half.get(s).pop(), ok = false;
      for (let g = 0; g < 200000; g++) {
        if (cur === s) { ok = true; break; }
        const at = L.indexOf(cur);
        if (at >= 0) { L.splice(0, at); ok = true; break; } // 8자 모양: 안쪽 고리만 (나머지 변은 버림)
        L.push(cur); const l = half.get(cur); if (!l || !l.length) break; cur = l.pop();
      }
      if (!ok || L.length < 3) { left++; continue; }
      const R = L.slice().reverse(); // 메운 삼각형은 경계 변을 거꾸로 지나야 감는 방향이 맞음
      let nx = 0, ny = 0, nz = 0; const c = [0, 0, 0];
      for (let k = 0; k < R.length; k++) { const a = P(R[k]), b = P(R[(k + 1) % R.length]); nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); c[0] += a[0]; c[1] += a[1]; c[2] += a[2]; }
      const nl = Math.hypot(nx, ny, nz); c[0] /= R.length; c[1] /= R.length; c[2] /= R.length;
      if (maxW < Infinity) { let per = 0; for (let k = 0; k < R.length; k++) { const a = P(R[k]), b = P(R[(k + 1) % R.length]); per += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } if (nl / 2 > maxW * per) { left++; continue; } }
      let tris = null;
      if (nl > 1e-12) {
        const n = [nx / nl, ny / nl, nz / nl], ax = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        const u = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
        const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const pts = R.map(k => { const p = P(k), d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return new THREE.Vector2(d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * w[0] + d[1] * w[1] + d[2] * w[2]); });
        const A = Math.abs(THREE.ShapeUtils.area(pts));
        try { const f = THREE.ShapeUtils.triangulateShape(pts, []); let s2 = 0;
          for (const [a, b, d] of f) s2 += Math.abs(THREE.ShapeUtils.area([pts[a], pts[b], pts[d]]));
          if (f.length === R.length - 2 && A > 0 && Math.abs(s2 - A) < A * 1e-3) tris = f.map(([a, b, d]) => THREE.ShapeUtils.area([pts[a], pts[b], pts[d]]) >= 0 ? [R[a], R[b], R[d]] : [R[a], R[d], R[b]]);
        } catch (_) {}
      }
      if (!tris) { const ci = V.length / 3; V.push(c[0], c[1], c[2]); tris = R.map((k, j) => [k, R[(j + 1) % R.length], ci]); }
      for (const t of tris) I.push(...t); filled++;
    }
  }
  return { v: new Float32Array(V), i: new Uint32Array(I), filled, left };
}
// 메시 줄이기: 이차 오차(QEM) 모서리 접기 — 열린 모서리 끝점은 그대로, 면이 뒤집히거나 비다양체가 되는 접기는 건너뜀
function simplifyMesh(V0, I0, target) {
  const nv = V0.length / 3, nt = I0.length / 3, P = Float64Array.from(V0), T = Int32Array.from(I0), dead = new Uint8Array(nt), gone = new Uint8Array(nv), ver = new Int32Array(nv), Q = new Float64Array(nv * 10);
  const vt = Array.from({ length: nv }, () => []), cnt = new Map(), ek = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3]; vt[a].push(t); const k = ek(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const lock = new Uint8Array(nv); for (const [k, c] of cnt) if (c !== 2) { lock[Math.floor(k / 4294967296)] = 1; lock[k % 4294967296] = 1; }
  const nrm = (a, b, c, pa, pb, pc) => { const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2], wx = pc[0] - pa[0], wy = pc[1] - pa[1], wz = pc[2] - pa[2]; return [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]; };
  const pt = k => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], n = nrm(a, b, c, pt(a), pt(b), pt(c)), l = Math.hypot(...n); if (l < 1e-30) continue;
    const x = n[0] / l, y = n[1] / l, z = n[2] / l, d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), w = l / 2, q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (const v of [a, b, c]) for (let k = 0; k < 10; k++) Q[v * 10 + k] += q[k] * w;
  }
  const evalQ = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const heap = [], hpush = o => { heap.push(o); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].c <= o.c) break; heap[i] = heap[p]; i = p; } heap[i] = o; };
  const hpop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; const n = heap.length; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < n && heap[l].c < (m === i ? last.c : heap[m].c)) m = l; if (r < n && heap[r].c < (m === i ? last.c : heap[m].c)) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
  const cost = (a, b) => {
    if (lock[a] && lock[b]) return;
    const q = []; for (let k = 0; k < 10; k++) q.push(Q[a * 10 + k] + Q[b * 10 + k]);
    const pa = pt(a), pb = pt(b), cand = [];
    if (lock[a]) cand.push(pa); else if (lock[b]) cand.push(pb);
    else {
      const m = [q[0], q[1], q[2], q[1], q[4], q[5], q[2], q[5], q[7]], r = [-q[3], -q[6], -q[8]];
      const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]), sc = Math.abs(m[0]) + Math.abs(m[4]) + Math.abs(m[8]);
      if (Math.abs(det) > 1e-9 * sc * sc * sc && sc > 0) {
        const x = (r[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (r[1] * m[8] - m[5] * r[2]) + m[2] * (r[1] * m[7] - m[4] * r[2])) / det;
        const y = (m[0] * (r[1] * m[8] - m[5] * r[2]) - r[0] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * r[2] - r[1] * m[6])) / det;
        const z = (m[0] * (m[4] * r[2] - r[1] * m[7]) - m[1] * (m[3] * r[2] - r[1] * m[6]) + r[0] * (m[3] * m[7] - m[4] * m[6])) / det;
        const el = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
        if (Math.hypot(x - (pa[0] + pb[0]) / 2, y - (pa[1] + pb[1]) / 2, z - (pa[2] + pb[2]) / 2) < el * 2) cand.push([x, y, z]);
      }
      cand.push(pa, pb, [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]);
    }
    let best = null, bc = Infinity; for (const p of cand) { const c = evalQ(q, p[0], p[1], p[2]); if (c < bc - 1e-18) { bc = c; best = p; } }
    hpush({ c: Math.max(0, bc), a, b, va: ver[a], vb: ver[b], p: best });
  };
  const seenE = new Set();
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3], k = ek(a, b); if (!seenE.has(k)) { seenE.add(k); cost(a, b); } }
  const nbrs = v => { const s = new Set(); for (const t of vt[v]) if (!dead[t]) for (let e = 0; e < 3; e++) { const u = T[t * 3 + e]; if (u !== v) s.add(u); } return s; };
  let live = nt;
  while (live > target && heap.length) {
    const h = hpop(), { a, b, p } = h;
    if (gone[a] || gone[b] || ver[a] !== h.va || ver[b] !== h.vb) continue;
    const both = vt[a].filter(t => !dead[t] && (T[t * 3] === b || T[t * 3 + 1] === b || T[t * 3 + 2] === b));
    if (!both.length) continue;
    const na = nbrs(a), nb = nbrs(b); let common = 0; for (const u of na) if (nb.has(u)) common++;
    if (common !== both.length) continue;
    let bad = false;
    for (const v of [a, b]) {
      for (const t of vt[v]) { if (dead[t] || both.includes(t)) continue;
        const ids = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], old = ids.map(pt), nw = ids.map(k => (k === a || k === b) ? p : pt(k));
        const n0 = nrm(0, 0, 0, ...old), n1 = nrm(0, 0, 0, ...nw), l0 = Math.hypot(...n0), l1 = Math.hypot(...n1);
        if (l1 < l0 * 1e-3 || n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.2 * l0 * l1) { bad = true; break; } }
      if (bad) break;
    }
    if (bad) continue;
    for (const t of both) { dead[t] = 1; live--; }
    for (const t of vt[b]) if (!dead[t]) { for (let e = 0; e < 3; e++) if (T[t * 3 + e] === b) T[t * 3 + e] = a; vt[a].push(t); }
    vt[a] = vt[a].filter(t => !dead[t]); vt[b] = []; gone[b] = 1;
    P[a * 3] = p[0]; P[a * 3 + 1] = p[1]; P[a * 3 + 2] = p[2]; for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k];
    if (lock[b]) lock[a] = 1; ver[a]++;
    for (const u of nbrs(a)) cost(a, u);
  }
  const map = new Int32Array(nv).fill(-1), V = [], I = [];
  for (let t = 0; t < nt; t++) if (!dead[t]) for (let e = 0; e < 3; e++) { const v = T[t * 3 + e]; if (map[v] < 0) { map[v] = V.length / 3; V.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); } I.push(map[v]); }
  return { v: new Float32Array(V), i: new Uint32Array(I) };
}
const meshTuned = new Map(); // src|fill|keep → {v, i, open, filled, left}
function meshOf(f) {
  const m = meshStore.get(f.src); if (!m) throw new Error('메시 데이터가 없습니다 — 파일을 다시 불러오세요');
  const keep = f.keep === undefined ? 100 : +f.keep; if (!(keep >= 1 && keep <= 100)) throw new Error('남길 삼각형은 1~100%여야 합니다');
  if (!f.fill && keep >= 100) return m;
  const key = f.src + '|' + (f.fill ? 1 : 0) + '|' + keep; let r = meshTuned.get(key);
  if (!r) {
    let v = m.v, i = m.i, filled = 0, left = 0;
    if (f.fill) ({ v, i, filled, left } = fillHoles(v, i));
    if (keep < 100) ({ v, i } = simplifyMesh(v, i, Math.max(4, Math.round(i.length / 3 * keep / 100))));
    r = { v, i, name: m.name, open: openEdgeCount(i), filled, left, orig: m.i.length / 3 };
    if (meshTuned.size > 8) meshTuned.clear(); meshTuned.set(key, r);
  }
  return r;
}
function meshBase(f) {
  const m = meshOf(f);
  const s = +f.scale; if (!(s > 0) || !isFinite(s)) throw new Error('배율은 0보다 커야 합니다');
  const key = f.src + '|' + s + '|' + (f.yup ? 1 : 0) + '|' + (f.fill ? 1 : 0) + '|' + (f.keep ?? 100); let a = meshCache.get(key);
  if (!a) {
    const { v, i } = m; a = new Float32Array(i.length * 3);
    for (let t = 0; t < i.length; t++) { const o = i[t] * 3, x = v[o] * s, y = v[o + 1] * s, z = v[o + 2] * s; if (f.yup) { a[t * 3] = x; a[t * 3 + 1] = -z; a[t * 3 + 2] = y; } else { a[t * 3] = x; a[t * 3 + 1] = y; a[t * 3 + 2] = z; } }
    // 가운데를 원점에, 바닥을 z=0에 — 다른 기본 도형처럼 클릭한 자리 위에 놓임
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity;
    for (let k = 0; k < a.length; k += 3) { if (a[k] < x0) x0 = a[k]; if (a[k] > x1) x1 = a[k]; if (a[k + 1] < y0) y0 = a[k + 1]; if (a[k + 1] > y1) y1 = a[k + 1]; if (a[k + 2] < z0) z0 = a[k + 2]; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; for (let k = 0; k < a.length; k += 3) { a[k] -= cx; a[k + 1] -= cy; a[k + 2] -= z0; }
    if (meshCache.size > 12) meshCache.clear(); meshCache.set(key, a);
  }
  return a;
}
function meshGeom(f) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(meshBase(f).slice(), 3)); return g; }
function meshSize(f) { const a = meshBase(f); let x = 0, y = 0, z = 0; for (let k = 0; k < a.length; k += 3) { x = Math.max(x, Math.abs(a[k])); y = Math.max(y, Math.abs(a[k + 1])); z = Math.max(z, a[k + 2]); } return [2 * x, 2 * y, z]; }
const fmtMM = v => +v.toFixed(v < 10 ? 2 : 1);
function meshInfoText(f) {
  let m; try { m = meshOf(f); } catch (err) { return err.message; }
  let s = `${m.i.length / 3}개 삼각형`;
  if (m.orig && m.orig !== m.i.length / 3) s = `원래 ${m.orig}개 → ${m.i.length / 3}개 삼각형`;
  if (m.filled) s += ` · 구멍 ${m.filled}개 메움`;
  if (m.left) s += ` · 메우지 못한 구멍 ${m.left}개`; try { const [x, y, z] = meshSize(f); s += ` · 크기 ${fmtMM(x)} × ${fmtMM(y)} × ${fmtMM(z)} mm`; } catch (_) {}
  if (m.open) s += ` · 닫히지 않은 메시 (열린 모서리 ${m.open}개) — 결합·잘라내기·부피 계산이 정확하지 않을 수 있습니다`;
  return s;
}
async function importMeshFile(file, at) {
  const ext = (/\.(stl|obj|3mf)$/i.exec(file.name || '') || [])[1];
  if (!ext) { flash('STL·OBJ·3MF 파일만 불러올 수 있습니다'); return; }
  try {
    const buf = await file.arrayBuffer(), fext = ext.toLowerCase(), name = String(file.name).replace(/\.(stl|obj|3mf)$/i, '').slice(0, 60);
    const tri = fext === 'obj' ? parseOBJ(buf) : fext === '3mf' ? await parse3MF(buf) : parseSTL(buf);
    const m = buildMesh(tri, name), key = 'm' + hashStr(b64Of(m.v) + '|' + b64Of(m.i));
    if (!meshStore.has(key)) meshStore.set(key, m);
    askDims('mesh', { src: key, fname: name, fext, scale: 1, yup: false, fill: false, keep: 100 }, at);
    if (m.dropped) flash(`넓이가 0인 삼각형 ${m.dropped}개를 뺐습니다`);
  } catch (err) { flash(err.message || String(err)); }
}
function pickMeshFile() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.stl,.obj,.3mf,model/stl,application/sla,model/obj,model/3mf';
  inp.onchange = () => { const file = inp.files[0]; if (file) importMeshFile(file); };
  inp.click();
}
let bodyCounter = 0;
function newBody(id) { bodyCounter++; const b = { id, name: (state.props[id] && state.props[id].name) || `바디${bodyCounter}` }; return b; }
const findBody = id => bodies.find(b => b.id === id);
function targetOf(f, key = 'target') {
  const t = findBody(f[key]) || (key === 'target' ? bodies[bodies.length - 1] : null);
  if (!t) throw new Error(key === 'target' ? '대상 바디가 없습니다' : '바디를 고르세요');
  return t;
}
const SCALE_REFS = [['center', '바디 가운데'], ['bottom', '바닥 가운데'], ['origin', '원점 (0, 0, 0)'], ['custom', '직접 입력']];
function scaleFactors(f) { // 균일이면 [s,s,s], 축마다면 [sx,sy,sz] — 0보다 크고 1000 이하
  const k = f.mode === 'axes' ? [f.sx, f.sy, f.sz] : [f.s, f.s, f.s];
  return k.map((v, i) => { v = +v; if (!(v > 0 && v <= 1000)) throw new Error(f.mode === 'axes' ? `${'XYZ'[i]} 배율은 0보다 크고 1000 이하여야 합니다` : '배율 값은 0보다 크고 1000 이하여야 합니다'); return v; });
}
function scalePivot(f, g) { // 기준점 — 이 점은 그대로 있고 나머지가 배율만큼 멀어지거나 가까워짐
  if (f.ref === 'origin') return V3(0, 0, 0);
  if (f.ref === 'custom') { const a = [f.px, f.py, f.pz].map(Number); if (a.some(v => !isFinite(v))) throw new Error('기준점 좌표가 숫자가 아닙니다'); return V3(...a); }
  g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(V3());
  if (f.ref === 'bottom') c.z = bb.min.z;
  return c;
}
function scaleInfoHTML() { // 편집 중 안내 — 문장 조각마다 span (부분 번역이 섞이지 않게), 숫자는 번역 안 함
  const sd = scaleDraft; if (!sd || !editing || errors[editing.feat.id]) return '';
  const r = v => fmt(+v.toFixed(3)), sz = v => `${r(v.x)} × ${r(v.y)} × ${r(v.z)}`, vk = sd.k[0] * sd.k[1] * sd.k[2];
  return `<span>크기</span> <span translate="no">${sz(sd.a)} → ${sz(sd.b)}</span> mm · <span>부피</span> <span translate="no">×${fmt(+vk.toPrecision(4))}</span> · <span>기준점</span> <span translate="no">(${r(sd.p.x)}, ${r(sd.p.y)}, ${r(sd.p.z)})</span>`;
}
// ---- 금형 분리: 바디를 감싼 블록을 바디 모양으로 파내고 분할면에서 캐비티(빼는 방향 쪽)·코어(반대쪽)로 나눔
// 계산은 빼는 방향이 +Z인 틀에서 하고 되돌림. 블록을 반으로 자른 뒤 바디를 빼는 게 아니라 반쪽 블록마다 바디를 뺌 (분할면이 바디 바닥과 겹쳐도 얇은 막이 남지 않음)
const MOLD_REFS = [['auto', '자동 (가장 넓은 단면)'], ['mid', '바디 가운데 높이'], ['min', '바디 아래쪽 끝'], ['max', '바디 위쪽 끝'], ['abs', '높이 직접 입력']];
// 가장 넓은 바깥 윤곽(구멍은 메워 셈)의 높이. 같은 넓이가 이어지면 그 구간의 끝 가운데 속이 빈 쪽(뚜껑·컵의 열린 끝), 같으면 아래
function moldAutoH(g, lo, hi, sc) {
  const a = g.attributes.position.array, H = hi - lo, eps = Math.max(1e-4, H * 1e-4), zs = [];
  for (let i = 2; i < a.length; i += 3) zs.push(a[i]);
  zs.sort((x, y) => x - y); let lev = []; for (const z of zs) if (!lev.length || z - lev[lev.length - 1] > eps * 4) lev.push(z);
  const all = lev, thin = L => { if (L.length <= 60) return L; const k = (L.length - 1) / 59; return Array.from({ length: 60 }, (_, i) => L[Math.round(i * k)]); };
  const sect = h => { // [바깥 넓이, 속 빈 넓이]
    const L = sectionLoops(g, new THREE.Matrix4().makeTranslation(0, 0, -h), sc).map(l => l.P).filter(P => P.length > 2);
    const ar = P => { let s = 0; for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; s += P[i].x * q.y - q.x * P[i].y; } return Math.abs(s / 2); };
    const inP = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > p.y) !== (P[j].y > p.y) && p.x < (P[j].x - P[i].x) * (p.y - P[i].y) / (P[j].y - P[i].y) + P[i].x) c = !c; return c; };
    let F = 0, N = 0; for (const P of L) { let d = 0; for (const Q of L) if (Q !== P && inP(P[0], Q)) d++; const A = ar(P); if (!d) F += A; N += d % 2 ? -A : A; }
    return [F, F - N];
  };
  const scan = L => { const S = []; for (const z of L) for (const s of [-1, 1]) { const h = z + s * eps; if (h > lo && h < hi) S.push({ z, r: sect(h) }); } return S; };
  lev = thin(all); let S = scan(lev); if (!S.length) return (lo + hi) / 2;
  const top = () => { const m = Math.max(...S.map(q => q.r[0])), T = S.filter(q => q.r[0] >= m * (1 - 1e-4)); return [m, T[0], T[T.length - 1]]; };
  let [m, A, B] = top();
  if (lev !== all) { // 높이가 많으면(곡면) 드문드문 본 뒤 가장 넓은 곳 둘레를 다시 촘촘히
    const a = lev[Math.max(0, lev.indexOf(A.z) - 1)], b = lev[Math.min(lev.length - 1, lev.indexOf(B.z) + 1)];
    S = S.concat(scan(thin(all.filter(z => z >= a && z <= b)))).sort((x, y) => x.z - y.z); [m, A, B] = top();
  }
  return B.r[1] > A.r[1] + m * 1e-3 ? B.z : A.z;
}
// 닫힌 조각으로 나누기 (꼭짓점이 이어진 삼각형끼리). 열린 조각은 가장 큰 조각에 합침
function moldPieces(g) {
  const a = g.attributes.position.array, nt = a.length / 9, ids = new Map(), par = [], find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  const id = i => { const k = Math.round(a[i] * 1e4) + ',' + Math.round(a[i + 1] * 1e4) + ',' + Math.round(a[i + 2] * 1e4); let v = ids.get(k); if (v === undefined) { ids.set(k, v = par.length); par.push(v); } return v; };
  const tv = []; for (let t = 0; t < nt; t++) { const p = id(t * 9), q = id(t * 9 + 3), r = id(t * 9 + 6); tv.push(p); par[find(p)] = find(q); par[find(q)] = find(r); }
  const by = new Map(); for (let t = 0; t < nt; t++) { const k = find(tv[t]); let l = by.get(k); if (!l) by.set(k, l = []); for (let j = 0; j < 9; j++) l.push(a[t * 9 + j]); }
  const mk = l => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); q.computeVertexNormals(); q.computeBoundingBox(); return q; };
  const L = [...by.values()].sort((x, y) => y.length - x.length); if (L.length < 2) return [g];
  const G = L.map(l => ({ l, g: mk(l) })), good = G.filter(q => openEdgesOf(q.g) === 0), bad = G.filter(q => !good.includes(q));
  if (!bad.length) return good.map(q => q.g);
  return [mk([].concat(...bad.map(q => q.l))), ...good.map(q => q.g)];
}
function moldMerge(list) { const n = list.reduce((s, g) => s + g.attributes.position.array.length, 0), out = new Float32Array(n); let w = 0; for (const g of list) { out.set(g.attributes.position.array, w); w += g.attributes.position.array.length; } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(out, 3)); return prep(q); }
function moldParts(f, src) {
  const num = (v, lab, lo, hi) => { v = +v; if (!isFinite(v) || v < lo || v > hi) throw new Error(`${lab}: ${lo} ~ ${hi} 사이 숫자여야 합니다`); return v; };
  const ms = num(f.ms, '옆 여유', 0.1, 10000), mt = num(f.mt, '위 여유', 0.1, 10000), mb = num(f.mb, '아래 여유', 0.1, 10000), sh = num(f.shrink, '수축률 %', 0, 20), op = num(f.open, '벌리기', 0, 10000);
  const D = taperDir(f), B = faceBasis(D), F = new THREE.Matrix4().makeBasis(B.x, B.y, D), Fi = F.clone().transpose();
  let part = src = healedGeom(src); // 앞 불리언의 틈을 먼저 꿰맴
  if (sh > 0) { src.computeBoundingBox(); const c = src.boundingBox.getCenter(V3()), k = 1 + sh / 100; part = transformed(src, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z))); }
  part = transformed(part, Fi); const bb = part.boundingBox, lo = bb.min.z, hi = bb.max.z, sc = geomScale(part), tol = Math.max(2e-3, sc * 1e-5);
  const p0 = f.ref === 'mid' ? (lo + hi) / 2 : f.ref === 'min' ? lo : f.ref === 'max' ? hi : f.ref === 'abs' ? +f.h0 : moldAutoH(part, lo, hi, sc);
  if (!isFinite(p0)) throw new Error('분할면 높이가 숫자가 아닙니다');
  const p = Math.round(p0 * 1e6) / 1e6; // 돌린 좌표의 잡음(1e-15) 없애기
  if (p < lo - tol || p > hi + tol) throw new Error(`분할면이 바디를 벗어났습니다 — ${fmt(+lo.toFixed(3))} ~ ${fmt(+hi.toFixed(3))} 사이여야 합니다`);
  const x0 = bb.min.x - ms, x1 = bb.max.x + ms, y0 = bb.min.y - ms, y1 = bb.max.y + ms, z0 = lo - mb, z1 = hi + mt;
  const half = (a, b) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, b - a); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (a + b) / 2); return prep(g); };
  const carve = (a, b, hit) => { const g = half(a, b); if (!hit) return g; const r = csg(g, part, 'cut'); if (!triCount(r)) throw new Error('결과가 비어 있습니다'); return healedGeom(r); };
  const up = carve(p, z1, hi > p + tol), dn = carve(z0, p, lo < p - tol);
  // 반쪽마다 블록 바깥 면에 닿지 않은 조각: 분할면에 닿으면 맞은편 금형의 돌기(컵 안쪽 = 코어), 아니면 바디 속 빈 곳에 갇힌 살(버림)
  let trapped = 0;
  const sort = (g, far) => { const own = [], other = []; for (const q of moldPieces(g)) { const b = q.boundingBox || (q.computeBoundingBox(), q.boundingBox), V = massProps(q).V, atFar = Math.abs(far > p ? b.max.z - far : b.min.z - far) < tol, atP = Math.abs(far > p ? b.min.z - p : b.max.z - p) < tol; if (atFar || V <= 0) own.push(q); else if (atP) other.push(q); else trapped += V; } return { own, other }; };
  const U = sort(up, z1), L = sort(dn, z0);
  const join = (own, add) => { let g = own.length === 1 ? own[0] : moldMerge(own); for (const q of add) g = csg(g, q, 'join'); return add.length ? healedGeom(g) : g; };
  let cav = join(U.own, L.other), core = join(L.own, U.other);
  // 언더컷: 금형 쪽 면이 그 금형이 빠지는 방향을 바라보면(블록 바깥 면 제외) 뺄 때 바디에 걸림. 구배 없는 벽: 빼는 방향과 0.5° 안으로 나란한 면
  const under = [], acc = { cav: 0, core: 0 }; let flat = 0; const P = V3(), Q = V3(), R = V3(), n = V3(), t = V3(), cosU = Math.sin(0.1 * DEG), cosF = Math.sin(0.5 * DEG);
  for (const [k, g, s, far] of [['cav', cav, 1, z1], ['core', core, -1, z0]]) {
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 9) {
      P.fromArray(a, i); Q.fromArray(a, i + 3); R.fromArray(a, i + 6); n.subVectors(Q, P).cross(t.subVectors(R, P)); const A = n.length() / 2; if (A < 1e-12) continue; const d = n.z / (2 * A) * s;
      const mx = Math.min((P.x + Q.x + R.x) / 3 - x0, x1 - (P.x + Q.x + R.x) / 3, (P.y + Q.y + R.y) / 3 - y0, y1 - (P.y + Q.y + R.y) / 3); if (mx < tol) continue; // 블록 옆면
      if (d > cosU) { if (Math.abs(P.z - far) < tol && Math.abs(Q.z - far) < tol && Math.abs(R.z - far) < tol) continue; if (Math.max(P.z, Q.z, R.z) - Math.min(P.z, Q.z, R.z) < tol && Math.abs(P.z - p) < tol) continue; acc[k] += A; for (let j = 0; j < 9; j++) under.push(a[i + j] + (j % 3 === 2 ? s * op : 0)); }
      else if (Math.abs(d) < cosF) flat += A;
    }
  }
  const tiny = 1e-5 * massProps(part).A; for (const k of ['cav', 'core']) if (acc[k] < tiny) acc[k] = 0; if (flat < tiny) flat = 0; if (trapped < 1e-6 * sc ** 3) trapped = 0;
  const info = { p, size: [x1 - x0, y1 - y0, z1 - z0], Vcav: massProps(cav).V, Vcore: massProps(core).V, Vpart: massProps(part).V, underCav: acc.cav, underCore: acc.core, flat, trapped, inserts: U.other.length + L.other.length };
  const back = dz => F.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, dz));
  cav = transformed(cav, back(op)); core = transformed(core, back(-op));
  return { cav, core, info, under: new Float32Array(under), m: F };
}
function moldInfoHTML() { // 문장 조각마다 span (부분 번역이 섞이지 않게), 숫자는 번역 안 함
  if (!moldDraft || !editing || errors[editing.feat.id]) return '';
  const i = moldDraft.info, r = v => fmt(+v.toFixed(3)), no = t => `<span translate="no">${t}</span>`, un = i.underCav + i.underCore;
  let h = `<span>분할면 높이</span> ${no(r(i.p) + ' mm')} · <span>금형 블록</span> ${no(i.size.map(r).join(' × ') + ' mm')}<br><span>캐비티 부피</span> ${no(fmt(+i.Vcav.toFixed(1)) + ' mm³')} · <span>코어 부피</span> ${no(fmt(+i.Vcore.toFixed(1)) + ' mm³')}`;
  h += un ? `<br><b style="color:#d0453a"><span>언더컷이 있어 그대로는 빠지지 않습니다 (빨간 면)</span></b> — ${[['캐비티 쪽', i.underCav], ['코어 쪽', i.underCore]].filter(q => q[1]).map(q => `<span>${q[0]}</span> ${no(fmt(+q[1].toFixed(1)) + ' mm²')}`).join(' · ')}<br><span>빼는 방향이나 분할면을 바꾸거나 슬라이드 코어를 따로 만드세요.</span>` : `<br><b><span>언더컷 없음 — 두 쪽이 곧게 열립니다</span></b>`;
  if (i.flat) h += `<br><span>구배 없는 벽</span> ${no(fmt(+i.flat.toFixed(1)) + ' mm²')} — <span>구배 피처로 기울이면 잘 빠집니다.</span>`;
  if (i.trapped) h += `<br><span>바디 속에 막힌 빈 곳이 있어 금형으로 만들 수 없습니다</span> — ${no(fmt(+i.trapped.toFixed(1)) + ' mm³')}`;
  return h;
}
function runFeature(f, ents, isDraft) {
  const bid = 'b' + f.id;
  if (f.plane === 'FACE' && !f.p3 && (PROFILED.includes(f.type) || (f.type === 'pattern' && f.kind === 'path'))) followFace(f);
  if (f.type === 'rib') {
    const t = targetOf(f), V0 = massProps(t.geom).V, g = ribGeom(f, ents, t.geom);
    t.geom = csg(t.geom, g, 'join');
    if (!triCount(t.geom)) throw new Error('결과가 비어 있습니다');
    if (massProps(t.geom).V - V0 < 1e-6 * Math.max(1, Math.abs(V0))) throw new Error('리브가 바디에 더해지지 않았습니다 — 선이 이미 바디 안에 있습니다');
    return;
  }
  if ([...PROFILED, ...PRIMS, 'pipe'].includes(f.type)) {
    const g = toolGeom(f, ents);
    if (f.op === 'new' || !bodies.length) { if (f.op === 'cut' || f.op === 'intersect') { if (!bodies.length) throw new Error('잘라내거나 교차할 바디가 없습니다'); } else { const b = newBody(bid); b.geom = g; bodies.push(b); return; } }
    const t = targetOf(f);
    if (isDraft && f.op !== 'join') draftTool = g;
    t.geom = csg(t.geom, g, f.op);
    if (!triCount(t.geom)) throw new Error('결과가 비어 있습니다 — 도구가 바디와 겹치지 않거나 바디 전체를 지웠습니다');
    return;
  }
  switch (f.type) {
    case 'boolean': {
      const t = targetOf(f), tools = (f.tools || []).map(findBody).filter(b => b && b !== t);
      if (!tools.length) throw new Error('도구 바디를 하나 이상 고르세요');
      for (const tb of tools) { if (isDraft && f.op !== 'join') draftTool = tb.geom; t.geom = csg(t.geom, tb.geom, f.op); }
      if (!f.keep) bodies = bodies.filter(b => !tools.includes(b));
      if (!triCount(t.geom)) throw new Error('결과가 비어 있습니다');
      return;
    }
    case 'move': {
      const b = targetOf(f, 'body');
      const m = new THREE.Matrix4().makeTranslation(+f.dx || 0, +f.dy || 0, +f.dz || 0)
        .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((+f.rx || 0) * DEG, (+f.ry || 0) * DEG, (+f.rz || 0) * DEG, 'XYZ')));
      b.geom = transformed(b.geom, m); return;
    }
    case 'mate': {
      const b = targetOf(f, 'body'), r = findBody(f.ref);
      if (isDraft) mateDraft = { mid: b.id, base: b.geom, m: new THREE.Matrix4() };
      if (!r) throw new Error('기준 바디를 고르세요');
      if (r === b) throw new Error('기준 바디는 움직일 바디와 달라야 합니다');
      if (f.joint && f.joint !== 'none' && !(+f.jmax > +f.jmin)) throw new Error('관절 범위가 잘못되었습니다 — 최소가 최대보다 작아야 합니다');
      const m = mateMatrix(f, b.geom, r.geom);
      if (isDraft) mateDraft.m = m.clone();
      b.geom = transformed(b.geom, m); return;
    }
    case 'pattern': {
      if (f.src === 'feat') { patternFeats(f, ents, isDraft); return; }
      const b = targetOf(f, 'body'), base = b.geom;
      if (isDraft && ((f.kind === 'rect' && f.dsrc === 'edge') || (f.kind === 'circ' && f.axis === 'edge'))) { pickGeom = base; pickSegs = edgeSegs(base); } // 방향·축 모서리 고르기 (오류가 나도 보여 줌)
      const P = patternMats(f, ents), skip = parseSkip(f.skip);
      if (P.list.length < 2) throw new Error('개수를 2개 이상으로 하세요');
      if (skip.has(1)) throw new Error('1번은 원본이라 뺄 수 없습니다');
      const mats = P.list.filter(q => q.num > 1 && !skip.has(q.num)), g = +f.grow || 0;
      if (g <= -100 || g > 1000) throw new Error('크기 변화는 -100%보다 크고 1000% 이하여야 합니다');
      const growM = (num, c) => { if (!g) return null; const s = Math.pow(1 + g / 100, num - 1); if (!(s > 1e-3 && s < 1e4)) throw new Error(`복사본 ${num}의 크기가 너무 작거나 큽니다 — 크기 변화 %를 줄이세요`); return new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); };
      if (isDraft) {
        base.computeBoundingBox(); const c = base.boundingBox.getCenter(V3()); patMarks = P.list.map(q => ({ num: q.num, p: c.clone().applyMatrix4(q.m), off: skip.has(q.num) }));
      }
      if (!mats.length) throw new Error('남은 복사본이 없습니다 — 뺄 번호를 줄이세요');
      const list = [b]; for (const id of (Array.isArray(f.more) ? f.more : [])) { const o = findBody(String(id)); if (!o) throw new Error('함께 패턴할 바디가 없습니다 — 목록에서 다시 고르세요'); if (!list.includes(o)) list.push(o); }
      for (const t of list) {
        const g0 = t.geom; g0.computeBoundingBox(); const c = g0.boundingBox.getCenter(V3());
        for (const q of mats) { const S = growM(q.num, c), m = S ? q.m.clone().multiply(S) : q.m; t.geom = csg(t.geom, transformed(g0, m), 'join'); }
      }
      return;
    }
    case 'mirror': {
      const b = targetOf(f, 'body'), off = +f.offset || 0, ax = { YZ: 0, XZ: 1, XY: 2 }[f.plane] ?? 0;
      const s = [1, 1, 1]; s[ax] = -1; const t = [0, 0, 0]; t[ax] = off;
      const m = new THREE.Matrix4().makeTranslation(...t).multiply(new THREE.Matrix4().makeScale(...s)).multiply(new THREE.Matrix4().makeTranslation(-t[0], -t[1], -t[2]));
      const mg = transformed(b.geom, m);
      if (f.merge) b.geom = csg(b.geom, mg, 'join'); else { const nb = newBody(bid); nb.geom = mg; bodies.push(nb); }
      return;
    }
    case 'scale': {
      const b = targetOf(f, 'body'), g0 = b.geom, k = scaleFactors(f), p = scalePivot(f, g0);
      const m = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeScale(k[0], k[1], k[2])).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      const g = transformed(g0, m);
      if (isDraft) { g0.computeBoundingBox(); scaleDraft = { a: g0.boundingBox.getSize(V3()), b: g.boundingBox.getSize(V3()), k, p }; }
      if (f.copy) { const nb = newBody(bid); nb.geom = g; bodies.push(nb); } else b.geom = g;
      return;
    }
    case 'split': {
      const b = targetOf(f, 'body'); b.geom.computeBoundingBox();
      const bb = b.geom.boundingBox, size = bb.getSize(V3(0, 0, 0)).length() * 4 + 100, c = bb.getCenter(V3(0, 0, 0));
      const ax = { YZ: 0, XZ: 1, XY: 2 }[f.plane] ?? 2, off = +f.offset || 0;
      const half = sign => { const g = new THREE.BoxGeometry(size, size, size); const p = [c.x, c.y, c.z]; p[ax] = off + sign * size / 2; g.translate(...p); return prep(g); };
      const A = csg(b.geom, half(1), 'intersect'), B = csg(b.geom, half(-1), 'intersect');
      if (!triCount(A) || !triCount(B)) throw new Error('분할 평면이 바디를 지나지 않습니다');
      b.geom = B; const nb = newBody(bid); nb.geom = A; bodies.push(nb);
      return;
    }
    case 'mold': {
      const b = targetOf(f, 'body'), r = moldParts(f, b.geom);
      if (isDraft) moldDraft = r;
      if (!f.keep) bodies = bodies.filter(x => x !== b);
      const add = (id, nm, g) => { const nb = newBody(id); nb.name = (state.props[id] && state.props[id].name) || nm; nb.geom = g; nb.mold = r.info; bodies.push(nb); };
      add(bid, '캐비티', r.cav); add(bid + 'c', '코어', r.core);
      return;
    }
    case 'fillet3d': case 'chamfer3d': {
      const b = targetOf(f, 'body'), base = b.geom, segs = edgeSegs(base), scale = geomScale(base);
      if (isDraft) { pickGeom = base; pickSegs = segs; }
      const kind = f.type === 'fillet3d' ? 'fillet' : 'chamfer', val = +(kind === 'fillet' ? f.r : f.d);
      if (!(val > 0)) throw new Error(kind === 'fillet' ? '반지름은 0보다 커야 합니다' : '거리는 0보다 커야 합니다');
      if (!f.edges.length) throw new Error('모서리를 하나 이상 고르세요 — 화면의 파란 모서리를 클릭');
      const rf = kind === 'fillet' && f.vr ? varRadiusFn(f) : null;
      const res = f.edges.map((m, i) => { const r = resolveEdge(base, segs, m, scale); if (!r) throw new Error(`모서리 ${i + 1}을(를) 찾을 수 없습니다 — 앞 피처가 바뀌었다면 모서리를 다시 고르세요`); r.m0 = V3(m[0], m[1], m[2]); if (rf) r.vmarks = varMarks(r, rf); return r; });
      if (isDraft) draftEdges = res;
      let g = base;
      for (const ed of res) g = csg(g, rf ? varEdgeTool(ed, rf, scale) : edgeTool(ed, kind, val, scale), ed.convex ? 'cut' : 'join');
      if (!triCount(g)) throw new Error('결과가 비어 있습니다 — 크기를 줄여 보세요');
      b.geom = g; return;
    }
    case 'remove': {
      const b = targetOf(f, 'body'); bodies = bodies.filter(x => x !== b); return;
    }
    case 'place': {
      for (const [id, v] of Object.entries(f.moves || {})) { const b = findBody(id); if (!b || !v) continue; const m = toMat(v); if (m.equals(new THREE.Matrix4())) continue; b.geom = transformed(b.geom, m); }
      return;
    }
    case 'copy': {
      const src = targetOf(f, 'body'), nb = newBody(bid);
      nb.geom = transformed(src.geom, new THREE.Matrix4().makeTranslation(+f.dx || 0, +f.dy || 0, +f.dz || 0)); bodies.push(nb); return;
    }
    case 'group': {
      const t = findBody(f.target); if (!t) throw new Error('기준 바디가 없습니다');
      const sol = (f.solids || []).map(findBody).filter(b => b && b !== t), hol = (f.holes || []).map(findBody).filter(b => b && b !== t);
      if (!sol.length && !hol.length) throw new Error('함께 묶을 바디가 없습니다');
      for (const b of sol) t.geom = csg(t.geom, b.geom, 'join');
      for (const b of hol) { if (isDraft) draftTool = b.geom; t.geom = csg(t.geom, b.geom, 'cut'); }
      bodies = bodies.filter(b => !sol.includes(b) && !hol.includes(b));
      if (!triCount(t.geom)) throw new Error('결과가 비어 있습니다 — 구멍이 바디 전체를 덮습니다');
      return;
    }
    case 'hole': {
      const b = targetOf(f, 'body'), base = b.geom, scale = geomScale(base);
      if (isDraft) pickGeom = base;
      const tools = holeTools(f, scale);
      if (isDraft) draftTool = mergeGeoms(tools);
      let g = base, V = massProps(base).V;
      tools.forEach((t, i) => {
        g = csg(g, t, 'cut'); const V2_ = massProps(g).V;
        if (!triCount(g)) throw new Error('결과가 비어 있습니다 — 구멍이 바디 전체를 덮습니다');
        if (Math.abs(V - V2_) < Math.max(1e-6, Math.abs(V) * 1e-7)) throw new Error(`구멍 ${i + 1}이(가) 바디에 닿지 않습니다 — 자리를 바디 면 위로 옮기세요`);
        V = V2_;
      });
      b.geom = g; return;
    }
    case 'boss': {
      const b = targetOf(f, 'body'), base = b.geom, nm = f.kind === 'snap' ? '훅' : '보스';
      if (isDraft) pickGeom = base;
      const T = bossTools(f);
      if (isDraft) draftTool = mergeGeoms(T.flatMap(t => [...t.sol, ...t.hol]));
      let g = base;
      T.forEach((t, i) => {
        const V0 = massProps(g).V, Vt = massProps(t.sol[0]).V;
        g = csg(g, t.sol[0], 'join');
        if (massProps(g).V > V0 + Vt - Math.max(1e-4, (Math.abs(V0) + Vt) * 1e-6)) throw new Error(`${nm} ${i + 1}이(가) 바디에 닿지 않습니다 — 자리를 바디 면 위로 옮기세요`);
        for (const r of t.sol.slice(1)) g = csg(g, r, 'join');
      });
      for (const t of T) for (const h of t.hol) g = csg(g, h, 'cut'); // 구멍은 결합을 모두 끝낸 뒤 (뒤 보스가 앞 구멍을 메우지 않게)
      if (!triCount(g)) throw new Error('결과가 비어 있습니다');
      b.geom = g; return;
    }
    case 'flange': {
      const b = targetOf(f, 'body'), base = b.geom, sf = flangeSheet(f), M = planeMatrixOf(sf);
      if (isDraft) flangeDraft = { se: sheetEdges(sf, ents), M };
      const fp = flangePlan(f, sf, ents), T = flangeTools(fp, M);
      let g = base; const V0 = massProps(base).V;
      for (const t of T.add) g = csg(g, t, 'join');
      if (!triCount(g)) throw new Error('결과가 비어 있습니다');
      if (massProps(g).V - V0 < Math.max(1e-6, Math.abs(V0) * 1e-7)) throw new Error('플랜지가 바디에 붙지 않습니다 — 판금 바디가 옮겨졌거나 바뀌었는지 확인하세요');
      for (const t of T.cut) g = csg(g, t, 'cut');
      if (!triCount(g)) throw new Error('결과가 비어 있습니다');
      b.geom = g; return;
    }
    case 'vent': {
      const b = targetOf(f, 'body'), base = b.geom, scale = geomScale(base);
      if (isDraft) pickGeom = base;
      const tools = ventTools(f, scale);
      if (isDraft) draftTool = mergeGeoms(tools);
      let g = base, V = massProps(base).V;
      tools.forEach((t, i) => {
        g = csg(g, t, 'cut'); const V2_ = massProps(g).V;
        if (!triCount(g)) throw new Error('결과가 비어 있습니다');
        if (Math.abs(V - V2_) < Math.max(1e-6, Math.abs(V) * 1e-7)) throw new Error(`통풍구 ${i + 1}이(가) 바디에 닿지 않습니다 — 자리를 바디 면 위로 옮기세요`);
        V = V2_;
      });
      b.geom = g; return;
    }
    case 'cthread': {
      const b = targetOf(f, 'body'), base = b.geom;
      if (isDraft) { pickGeom = base; draftFaces = []; }
      const pl = threadPlan(f, base); if (isDraft) threadDraft = pl;
      const tl = threadTool(f, pl); if (isDraft) draftTool = tl.S;
      const V0 = massProps(base).V, r = csg(csg(base, tl.A, 'cut'), tl.S, 'join');
      if (!triCount(r)) throw new Error('결과가 비어 있습니다');
      if (Math.abs(massProps(r).V - V0) < 1e-6 * Math.max(1, Math.abs(V0))) throw new Error('바디가 바뀌지 않았습니다 — 원통 면을 다시 고르세요');
      b.geom = r; return;
    }
    case 'wrap': {
      const b = targetOf(f, 'body'), base = b.geom;
      if (isDraft) { pickGeom = base; draftFaces = []; }
      if (!f.at) throw new Error('감을 원통 면을 고르세요 — 화면에서 바디의 원통 옆면을 클릭');
      const cyl = wrapCyl(base, f.at); if (typeof cyl === 'string') throw new Error(cyl);
      if (isDraft) wrapDraft = cyl;
      const g = wrapGeom(f, cyl); if (isDraft) draftTool = g;
      const V0 = massProps(base).V, r = csg(base, g, f.sink ? 'cut' : 'join');
      if (!triCount(r)) throw new Error('결과가 비어 있습니다');
      if (Math.abs(massProps(r).V - V0) < 1e-6 * Math.max(1, Math.abs(V0))) throw new Error('바디가 바뀌지 않았습니다 — 원통 면을 다시 고르세요');
      b.geom = r; return;
    }
    case 'pushpull': {
      const b = targetOf(f, 'body'), base = b.geom, scale = geomScale(base), dist = +f.dist;
      const regs = (f.faces || []).map(fc => faceRegion(base, fc, scale));
      if (isDraft) { pickGeom = base; draftFaces = regs.map(R => R ? R.patch : []); }
      if (!f.faces.length) throw new Error('밀거나 당길 면을 하나 이상 고르세요 — 바디의 평평한 면을 클릭');
      if (!isFinite(dist) || Math.abs(dist) < 1e-6) throw new Error('거리는 0이 아니어야 합니다 (+ 당기기 · − 밀기)');
      regs.forEach((R, i) => { if (!R) throw new Error(`면 ${i + 1}을(를) 찾을 수 없습니다 — 앞 피처가 바뀌었다면 면을 다시 고르세요`); });
      const tools = regs.map(R => pushPullTool(R, dist, scale));
      if (isDraft) draftTool = mergeGeoms(tools);
      let g = base, V = massProps(base).V;
      tools.forEach((t, i) => {
        g = csg(g, t, dist > 0 ? 'join' : 'cut'); const V2_ = massProps(g).V;
        if (!triCount(g)) throw new Error('결과가 비어 있습니다 — 미는 거리를 줄이세요');
        if (Math.abs(V - V2_) < Math.max(1e-6, Math.abs(V) * 1e-7)) throw new Error(`면 ${i + 1}을(를) 밀거나 당겨도 바디가 바뀌지 않습니다`);
        V = V2_;
      });
      b.geom = g; return;
    }
    case 'taper': {
      const b = targetOf(f, 'body'), base = b.geom, scale = geomScale(base), Dv = taperDir(f), ang = +f.ang;
      const regs = (f.faces || []).map(fc => taperRegion(base, fc, scale, Dv));
      if (isDraft) { pickGeom = base; draftFaces = regs.map(R => R ? R.patch : []); }
      if (!f.faces.length) throw new Error('기울일 면을 하나 이상 고르세요 — 빼는 방향에 나란한 옆면(평면·곡면)을 클릭');
      if (!isFinite(ang) || Math.abs(ang) < 1e-6 || Math.abs(ang) > 45) throw new Error('구배 각도는 0이 아니고 −45°~45° 안이어야 합니다');
      regs.forEach((R, i) => { if (!R) throw new Error(`면 ${i + 1}을(를) 찾을 수 없습니다 — 앞 피처가 바뀌었다면 면을 다시 고르세요`); if (R.curved ? R.nonpar : Math.abs(R.n.dot(Dv)) > 1e-3) throw new Error(`면 ${i + 1}이(가) 빼는 방향과 나란하지 않습니다 — 빼는 방향에 평행한 옆면만 기울일 수 있습니다`); });
      const h0 = taperNeutral(f, base, Dv, regs), { g, moved } = taperGeom(base, regs, Dv, h0, ang * DEG, scale);
      if (!moved) throw new Error('바뀐 곳이 없습니다 — 중립 평면이 면 범위 밖에 있는지 확인하세요');
      if (!triCount(g) || !(massProps(g).V > 0)) throw new Error('결과가 비어 있습니다 — 각도를 줄이세요');
      b.geom = g; return;
    }
    case 'infill': {
      const b = targetOf(f, 'body'), r = infillGeom(b.geom, f);
      if (isDraft) { infillDraft = r; draftTool = r.voids; }
      b.geom = r.geom; return;
    }
    case 'shell': {
      const b = targetOf(f, 'body'), base = b.geom, scale = geomScale(base), t = +f.t;
      if (isDraft) { pickGeom = base; draftFaces = f.faces.map(fc => facePatch(base, fc, scale)); }
      if (!(t > 0)) throw new Error('두께는 0보다 커야 합니다');
      const dir = f.dir || 'in';
      let outer = base, inner;
      if (dir === 'out') { outer = offsetMesh(base, t, f.faces, scale, 'flush'); inner = f.faces.length ? offsetMesh(base, 0, f.faces, scale, 'push') : base; }
      else if (dir === 'both') { outer = offsetMesh(base, t / 2, f.faces, scale, 'flush'); inner = offsetMesh(base, -t / 2, f.faces, scale, 'push'); }
      else inner = offsetMesh(base, -t, f.faces, scale, 'push');
      const vo = massProps(outer).V, vi = massProps(inner).V;
      if (!(vi > 0) || !(vo > 0) || (vi >= vo && !f.faces.length)) throw new Error('두께가 너무 두꺼워 형상이 뒤집혔습니다 — 두께를 줄이세요');
      const g = csg(outer, inner, 'cut');
      if (!triCount(g)) throw new Error('결과가 비어 있습니다 — 두께를 줄이세요');
      if (Math.abs(massProps(g).V - vo) < vo * 1e-6) throw new Error('속을 비우지 못했습니다 — 두께를 줄이거나 열 면을 다시 고르세요');
      b.geom = g; return;
    }
  }
}

// ---------------------------------------------------------------- 속 채움: 겉 두께만 남기고 속을 허니콤(육각 벽)·라티스(격자 봉)로 비움
// 불리언 연산을 쓰지 않음: 겉에서 skin만큼 안쪽으로 옮긴 형상을 칸(볼록 기둥)마다 직접 잘라 빈 곳을 만들고, 뒤집어 바디에 더함 → 칸이 수백 개여도 빠르고 닫힌 메시
const INFILL_KINDS = [['honey', '허니콤 (육각 벽)'], ['lattice', '라티스 (격자 봉)']];
const INFILL_DIRS = [['z', 'Z 방향'], ['x', 'X 방향'], ['y', 'Y 방향']];
const INFILL_OPENS = [['none', '막힘 (겉면 유지)'], ['pos', '+ 쪽 끝 면 열기'], ['neg', '− 쪽 끝 면 열기'], ['both', '양쪽 끝 면 열기']];
const INFILL_MAX = 3000, INFILL_TRIS = 400000;
const INFILL_AX = { z: [0, 1, 2], x: [1, 2, 0], y: [2, 0, 1] }; // 칸 방향이 셋째 축인 오른손 좌표 (u, v, w)
// 볼록 다각형을 평면(n·p ≤ c)으로 자르기. 변마다 만든 평면 번호(lab, 원래 변 = -1)를 이어 줌
function clipPoly(P, L, n, c, id) {
  const m = P.length, d = P.map(p => c - (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]));
  if (d.every(v => v >= 0)) return [P, L];
  if (d.every(v => v < 0)) return null;
  const Q = [], M = [];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m, a = d[i] >= 0, b = d[j] >= 0;
    if (a) { Q.push(P[i]); M.push(L[i]); }
    if (a === b) continue;
    // 이웃 삼각형과 같은 점이 나오도록 끝점 순서를 고정해 계산
    let p = P[i], q = P[j], dp = d[i], dq = d[j]; if (p[0] > q[0] || (p[0] === q[0] && (p[1] > q[1] || (p[1] === q[1] && p[2] > q[2])))) { [p, q] = [q, p]; [dp, dq] = [dq, dp]; }
    const t = dp / (dp - dq), X = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    Q.push(X); M.push(a ? id : L[i]);
  }
  return Q.length > 2 ? [Q, M] : null;
}
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 꼭짓점 모으기 (tol 안의 점은 같은 번호)
function vertPool(tol) {
  const V = [], grid = new Map(), cell = tol * 8, ck = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
  return { V, id(p) {
    const f = p.map(v => v / cell), c = f.map(Math.floor), r = f.map((v, k) => v - c[k] < 0.13 ? [0, -1] : v - c[k] > 0.87 ? [0, 1] : [0]);
    for (const x of r[0]) for (const y of r[1]) for (const z of r[2]) { const l = grid.get(ck(c[0] + x, c[1] + y, c[2] + z)); if (l) for (const j of l) { const q = V[j]; if (Math.abs(q[0] - p[0]) <= tol && Math.abs(q[1] - p[1]) <= tol && Math.abs(q[2] - p[2]) <= tol) return j; } }
    const j = V.length, k = ck(...c), l = grid.get(k); V.push(p); if (l) l.push(j); else grid.set(k, [j]); return j;
  } };
}
// 방향 있는 변 → 고리 (맞은편 변끼리는 지움)
function edgeLoops(E) {
  const cnt = new Map(), out = new Map(), K = (a, b) => a * 67108864 + b;
  for (const [a, b] of E) if (a !== b) { const r = K(b, a), c = cnt.get(r); if (c) { if (c > 1) cnt.set(r, c - 1); else cnt.delete(r); } else cnt.set(K(a, b), (cnt.get(K(a, b)) || 0) + 1); }
  for (const [k, c] of cnt) { const a = Math.floor(k / 67108864), b = k - a * 67108864; let l = out.get(a); if (!l) out.set(a, l = []); for (let i = 0; i < c; i++) l.push(b); }
  const loops = [];
  for (const [s, l0] of out) while (l0.length) {
    const L = [s]; let v = l0.pop();
    while (v !== s) { L.push(v); const l = out.get(v); if (!l || !l.length) return null; v = l.pop(); }
    if (L.length > 2) loops.push(L);
  }
  return loops;
}
// 구멍들을 바깥 고리에 다리로 이어 한 고리로 (오른쪽 끝이 먼 구멍부터, 가장 가까운 보이는 꼭짓점으로)
function bridgeHoles(P, nc, hs) {
  let I = Array.from({ length: nc }, (_, i) => i), s = nc; const H = hs.map(n => { const h = Array.from({ length: n }, (_, i) => s + i); s += n; let m = 0; h.forEach((v, i) => { if (P[v][0] > P[h[m]][0]) m = i; }); return [...h.slice(m), ...h.slice(0, m)]; }).sort((a, b) => P[b[0]][0] - P[a[0]][0]);
  const ar = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), cr = (a, b, c, d) => ar(a, b, c) * ar(a, b, d) < 0 && ar(c, d, a) * ar(c, d, b) < 0;
  H.forEach((h, hi) => {
    const p = P[h[0]], segs = [I, ...H.slice(hi)].flatMap(L => L.map((v, i) => [v, L[(i + 1) % L.length]]));
    const c = I.map((v, i) => ({ i, v, d: Math.hypot(P[v][0] - p[0], P[v][1] - p[1]) })).sort((x, y) => x.d - y.d);
    const inC = ({ i, v }) => { const a = P[I[(i + I.length - 1) % I.length]], b = P[v], n = P[I[(i + 1) % I.length]]; return ar(a, b, n) >= 0 ? ar(a, b, p) > 0 && ar(b, n, p) > 0 : ar(a, b, p) > 0 || ar(b, n, p) > 0; };
    const q = c.find(x => inC(x) && !segs.some(([a, b]) => a !== x.v && b !== x.v && a !== h[0] && b !== h[0] && cr(p, P[x.v], P[a], P[b]))) || c[0];
    I = [...I.slice(0, q.i + 1), ...h, h[0], ...I.slice(q.i)];
  });
  return I;
}
// 다각형(꼭짓점 번호 고리 I) 귀 자르기 — 아주 가는 다각형에서도 꼭짓점을 빠뜨리지 않음 (항상 n − 2개)
function earClip(P, I) {
  const out = [], ar = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), same = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (I.length > 3) {
    let best = -1, bq = -1e99; const m = I.length;
    for (let i = 0; i < m; i++) {
      const ia = I[(i + m - 1) % m], ib = I[i], ic = I[(i + 1) % m], a = P[ia], b = P[ib], c = P[ic], s = ar(a, b, c), l = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])) || 1; let q = s / (l * l);
      if (s > 0 && q > bq && I.some(k => k !== ia && k !== ib && k !== ic && !same(P[k], a) && !same(P[k], b) && !same(P[k], c) && ar(a, b, P[k]) >= 0 && ar(b, c, P[k]) >= 0 && ar(c, a, P[k]) >= 0)) q -= 10;
      if (q > bq) { bq = q; best = i; }
    }
    out.push([I[(best + m - 1) % m], I[best], I[(best + 1) % m]]); I.splice(best, 1);
  }
  out.push([...I]); return out;
}
// 한 평면(법선 n) 위의 고리들(반시계 = 바깥, 시계 = 구멍)을 삼각형으로. 한 직선 위의 점도 모두 써서 이웃 면과 꼭짓점이 맞음
function fillLoops(V, loops, n, tol) {
  const k = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2), s = n[k] > 0 ? 1 : -1, ax = [(k + 1) % 3, (k + 2) % 3], P2 = i => [V[i][ax[0]], V[i][ax[1]] * s];
  const area = L => { let a = 0; for (let i = 0; i < L.length; i++) { const p = P2(L[i]), q = P2(L[(i + 1) % L.length]); a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const inside = (p, L) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = P2(L[i]), b = P2(L[j]); if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const all = loops.map(L => ({ L, a: area(L), h: [] })).filter(o => Math.abs(o.a) > tol * tol), outs = all.filter(o => o.a > 0), out = [];
  for (const h of all) if (h.a < 0) { const p = P2(h.L[0]); let b = null; for (const o of outs) if ((!b || o.a < b.a) && inside(p, o.L)) b = o; if (!b) return null; b.h.push(h); }
  for (const o of outs) {
    const chain = new Map(), simp = L => { // 한 직선 위의 가운데 점은 빼 두었다가 나중에 삼각형을 나눠 되돌림
      const keep = L.filter((v, i) => { const a = P2(L[(i + L.length - 1) % L.length]), b = P2(v), c = P2(L[(i + 1) % L.length]), ux = b[0] - a[0], uy = b[1] - a[1], wx = c[0] - b[0], wy = c[1] - b[1]; return Math.abs(ux * wy - uy * wx) > 1e-7 * Math.hypot(ux, uy) * Math.hypot(wx, wy) || ux * wx + uy * wy < 0; });
      if (keep.length < 3) return null; const st = new Set(keep); let i0 = L.indexOf(keep[0]), cur = L[i0], mid = [];
      for (let i = 1; i <= L.length; i++) { const v = L[(i0 + i) % L.length]; if (st.has(v)) { if (mid.length) chain.set(cur + ',' + v, mid); cur = v; mid = []; } else mid.push(v); }
      return keep;
    };
    const C = simp(o.L), H = o.h.map(h => simp(h.L)); if (!C || H.some(h => !h)) return null;
    // 구멍이 줄지어 있으면 삼각분할이 일부 점을 빠뜨릴 수 있어, 조금씩 돌려 가며 삼각형 수가 맞는 것을 씀
    const id = [...C, ...H.flat()], need = id.length + 2 * H.length - 2; let T2 = null;
    for (const an of [0.3711, 1.2347, 2.0913, 0.8059, 2.7331, 0]) { const cs = Math.cos(an), sn = Math.sin(an), p0 = P2(C[0]), R2 = i => { const p = P2(i), x = p[0] - p0[0], y = p[1] - p0[1]; return new THREE.Vector2(x * cs - y * sn, x * sn + y * cs); }; const t = THREE.ShapeUtils.triangulateShape(C.map(R2), H.map(h => h.map(R2))); if (t.length === need) { T2 = t; break; } }
    if (!T2 && need < 1500) T2 = earClip(id.map(P2), bridgeHoles(id.map(P2), C.length, H.map(h => h.length)));
    if (!T2) return null;
    for (const t of T2) {
      const v = t.map(i => id[i]), mids = [0, 1, 2].map(e => chain.get(v[e] + ',' + v[(e + 1) % 3])), nm = mids.filter(Boolean).length;
      if (!nm) { out.push(v); continue; }
      if (nm === 1) { const e = mids.findIndex(Boolean), c = v[(e + 2) % 3], R = [v[e], ...mids[e], v[(e + 1) % 3]]; for (let i = 0; i + 1 < R.length; i++) out.push([R[i], R[i + 1], c]); continue; }
      const R = []; for (let e = 0; e < 3; e++) R.push(v[e], ...(mids[e] || []));
      const g = V.length; V.push([0, 1, 2].map(d => (V[v[0]][d] + V[v[1]][d] + V[v[2]][d]) / 3)); for (let i = 0; i < R.length; i++) out.push([R[i], R[(i + 1) % R.length], g]);
    }
  }
  return out;
}
// 한 칸: 자른 겉면 조각(polys) + 칸 평면마다 뚜껑. planes = [{n, c}], lines = 칸 모서리 [{a, b(평면 번호), o, d, len(없으면 끝없음)}], skip = 뚜껑을 만들지 않을 평면
function cellSolid(pool, polys, planes, lines, skip, insideAt) {
  const T = [], caps = planes.map(() => []), hits = new Map(), lk = (a, b) => a < b ? a * 64 + b : b * 64 + a;
  for (const { P, L, n, flat } of polys) {
    const I = P.map(p => pool.id(p)), m = I.length;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a = L[(i + m - 1) % m], b = L[i];
      if (L[i] >= 0 && I[i] !== I[j]) caps[L[i]].push([I[j], I[i]]);
      if (a >= 0 && b >= 0 && a !== b) { const k = lk(a, b); let l = hits.get(k); if (!l) hits.set(k, l = []); l.push({ id: I[i], n }); }
    }
    const J = I.filter((v, i) => v !== I[(i + 1) % m]); for (let i = 1; i + 1 < J.length; i++) if (J[i] !== J[0] && J[i + 1] !== J[0]) T.push([J[0], J[i], J[i + 1], flat ? 1 : 0]);
  }
  for (const { a, b, o, d, len } of lines) {
    const at = i => dot3(pool.V[i], d) - dot3(o, d), h = (hits.get(lk(a, b)) || []).map(x => ({ id: x.id, t: at(x.id), out: dot3(x.n, d) > 0 })).sort((x, y) => x.t - y.t || (x.out ? 1 : -1)), end = t => pool.id([0, 1, 2].map(k => o[k] + d[k] * t)), seg = [];
    let s = null;
    if (len != null && (h.length ? h[0].out : insideAt([0, 1, 2].map(k => o[k] + d[k] * len / 2)))) s = end(0);
    for (const x of h) { if (x.out) { if (s === null) return null; seg.push([s, x.id]); s = null; } else { if (s !== null) return null; s = x.id; } }
    if (s !== null) { if (len == null) return null; seg.push([s, end(len)]); }
    const up = dot3(cross3(planes[a].n, planes[b].n), d) > 0;
    for (const [p, q] of seg) if (p !== q) { caps[a].push(up ? [p, q] : [q, p]); caps[b].push(up ? [q, p] : [p, q]); }
  }
  for (let k = 0; k < planes.length; k++) {
    if (skip[k] || !caps[k].length) continue;
    const L = edgeLoops(caps[k]); if (!L) return null;
    const F = fillLoops(pool.V, L, planes[k].n, 1e-6); if (!F) return null; for (const t of F) T.push([...t, 0]);
  }
  return T;
}
// 불리언 결과처럼 한 평면이 가는 조각으로 잘게 나뉜 메시를, 평면마다 꼭 필요한 꼭짓점만 남겨 다시 나눔 (모양은 그대로). 안 되면 null
function tidyFlats(g) { for (const w of [2e-5, 1e-4, 5e-4]) { const r = tidyFlatsAt(g, w); if (r) return r; } return null; }
function tidyFlatsAt(g, weld) {
  const a = g.attributes.position.array, pool = vertPool(weld), V = pool.V, F = [];
  for (let i = 0; i < a.length; i += 9) { const t = [0, 3, 6].map(j => pool.id([a[i + j], a[i + j + 1], a[i + j + 2]])); if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) F.push(t); }
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], K = (x, y) => x * 67108864 + y, em = new Map();
  const N = F.map(t => cross3(sub(V[t[1]], V[t[0]]), sub(V[t[2]], V[t[0]]))), A = N.map(n => Math.hypot(...n));
  for (let i = 0; i < F.length; i++) for (let e = 0; e < 3; e++) { const k = K(F[i][e], F[i][(e + 1) % 3]); if (em.has(k)) return null; em.set(k, i); }
  const R = new Int32Array(F.length).fill(-1), RN = [], tol = 1.6e-3;
  const thin = F.map((t, i) => { const l = Math.max(...[0, 1, 2].map(e => Math.hypot(...sub(V[t[e]], V[t[(e + 1) % 3]])))); return A[i] / l < 0.01; });
  for (const s of F.map((_, i) => i).sort((x, y) => A[y] - A[x])) {
    if (R[s] >= 0) continue; if (!(A[s] > 0)) return null;
    const n = N[s].map(v => v / A[s]), c = dot3(n, V[F[s][0]]), r = RN.length, st = [s]; RN.push(n); R[s] = r;
    while (st.length) { const t = F[st.pop()]; for (let e = 0; e < 3; e++) { const j = em.get(K(t[(e + 1) % 3], t[e])); if (j === undefined) return null; if (R[j] >= 0 || (!thin[j] && dot3(N[j], n) < 0.99999 * A[j]) || F[j].some(v => Math.abs(dot3(n, V[v]) - c) > tol)) continue; R[j] = r; st.push(j); } }
  }
  const E = RN.map(() => []), nb = new Map(), link = (x, y) => { let l = nb.get(x); if (!l) nb.set(x, l = new Set()); l.add(y); };
  for (const [k, i] of em) { const x = Math.floor(k / 67108864), y = k - x * 67108864, j = em.get(K(y, x)); if (R[i] !== R[j]) { E[R[i]].push([x, y]); link(x, y); link(y, x); } }
  const gone = new Set();
  for (const [v, l] of nb) { // 경계 위에서 곧게 지나가기만 하는 꼭짓점은 양쪽 면에서 함께 뺌
    if (l.size !== 2) continue; const [p, q] = [...l], d = sub(V[q], V[p]), L = Math.hypot(...d), e = sub(V[v], V[p]); if (L < 1e-9 || nb.get(p).has(q)) continue;
    const t = dot3(e, d) / L; if (t < 0 || t > L || Math.hypot(...cross3(e, d)) / L > 1e-4) continue;
    gone.add(v); nb.get(p).delete(v); nb.get(q).delete(v); nb.get(p).add(q); nb.get(q).add(p);
  }
  const W = [];
  for (let r = 0; r < E.length; r++) {
    const L = edgeLoops(E[r]); if (!L) return null; const L2 = L.map(l => l.filter(v => !gone.has(v))).filter(l => l.length > 2); if (!L2.length) continue;
    const T = fillLoops(V, L2, RN[r], 1e-6); if (!T) return null; for (const t of T) for (const v of t) W.push(...V[v]);
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); o.computeVertexNormals(); o.computeBoundingBox();
  const v0 = massProps(g).V; return Math.abs(massProps(o).V - v0) < Math.abs(v0) * 1e-4 + 1e-3 ? o : null;
}
const triVol = (V, T) => { let v = 0; if (!T.length) return 0; const o = V[T[0][0]]; for (const t of T) { const a = V[t[0]], b = V[t[1]], c = V[t[2]], x = [a[0] - o[0], a[1] - o[1], a[2] - o[2]], y = [b[0] - o[0], b[1] - o[1], b[2] - o[2]], z = [c[0] - o[0], c[1] - o[1], c[2] - o[2]]; v += dot3(x, cross3(y, z)); } return v / 6; };
function infillCheck(f) {
  const cell = +f.cell, wall = +f.wall, skin = +f.skin, nm = f.kind === 'lattice' ? '봉 굵기' : '칸 벽 두께';
  if (!(cell > 0)) throw new Error('칸 크기는 0보다 커야 합니다');
  if (!(wall > 0)) throw new Error(`${nm}는 0보다 커야 합니다`);
  if (!(skin > 0)) throw new Error('겉 두께는 0보다 커야 합니다');
  return { cell, wall, skin };
}
// 채우기 전에 바디 메시를 닫고 평면 조각을 정리 (불리언 틈이 남은 바디는 꿰매기를 더 세게 해 봄)
function infillBase(g0) {
  const g = healedGeom(g0), v0 = massProps(g).V, ok = h => h && !openEdgesOf(h) && Math.abs(massProps(h).V - v0) < Math.abs(v0) * 2e-3;
  for (const gap of [0, 5e-3, 1e-2]) {
    let h = gap ? healMesh(g, { gap, budget: 1500 }) : g;
    if (gap && openEdgesOf(h)) { const w = vertPool(1e-6), I = [], a = h.attributes.position.array; for (let i = 0; i < a.length; i += 3) I.push(w.id([a[i], a[i + 1], a[i + 2]])); const q = fillHoles(new Float32Array(w.V.flat()), new Uint32Array(I)), P = new Float32Array(q.i.length * 3); q.i.forEach((v, k) => { for (let d = 0; d < 3; d++) P[k * 3 + d] = q.v[v * 3 + d]; }); h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); h.computeVertexNormals(); h.computeBoundingBox(); }
    if (!ok(h)) continue; const t = tidyFlats(h); return ok(t) ? t : h;
  }
  throw new Error('바디 메시에 틈이 있어 속을 채울 수 없습니다 — 타임라인에서 속 채움을 구멍·결합보다 앞으로 옮겨 보세요');
}
const infillCache = new WeakMap(); // 바디 형상 → {키, 결과} (같은 값이면 다시 계산하지 않음)
function infillGeom(base0, f) {
  const { cell, wall, skin } = infillCheck(f), key = JSON.stringify([f.kind, cell, wall, skin, f.dir, f.open]), ck = infillCache.get(base0); if (ck && ck.key === key) return ck.r;
  const base = infillBase(base0);
  const scale = geomScale(base), AX = INFILL_AX[f.dir] || INFILL_AX.z;
  let inner = offsetMesh(base, -skin, [], scale, 'push', true);
  const V0 = massProps(base).V, thickErr = '겉 두께가 바디의 얇은 곳에 비해 두껍습니다 — 겉 두께를 줄이세요';
  if (!triCount(inner) || !(massProps(inner).V > 0) || massProps(inner).V >= V0) throw new Error(thickErr);
  { // 안쪽 형상의 모든 점이 겉면에서 겉 두께만큼 떨어져 있어야 함 (얇은 벽에서 뒤집히거나 서로 지나치지 않게)
    const bvh = bvhOf(base), a = inner.attributes.position.array, seen = new Set(), P = V3(), hit = {};
    for (let i = 0; i < a.length; i += 3) { const k = a[i] + ',' + a[i + 1] + ',' + a[i + 2]; if (seen.has(k)) continue; seen.add(k); P.set(a[i], a[i + 1], a[i + 2]); const h = bvh.closestPointToPoint(P, hit); if (h && h.distance < skin * 0.95 - 1e-3) throw new Error(thickErr); }
  }
  if (openEdgesOf(inner)) inner = healMesh(inner, { budget: 1500, maxOpen: 8 }); if (openEdgesOf(inner)) throw new Error(thickErr);
  const loc = g => { const a = g.attributes.position.array, T = []; for (let i = 0; i < a.length; i += 9) { const P = [0, 3, 6].map(j => AX.map(k => a[i + j + k])), n = cross3([0, 1, 2].map(k => P[1][k] - P[0][k]), [0, 1, 2].map(k => P[2][k] - P[0][k])), l = Math.hypot(...n); if (l > 1e-12) T.push({ P, n: n.map(v => v / l) }); } return T; };
  const wp = vertPool(1e-4); // 같은 자리 꼭짓점은 같은 값으로 (0.0001 mm)
  const IT = loc(inner).map(t => ({ ...t, P: t.P.map(p => wp.V[wp.id(p)]) })).filter(t => t.P[0] !== t.P[1] && t.P[1] !== t.P[2] && t.P[2] !== t.P[0]), lo = [1e99, 1e99, 1e99], hi = [-1e99, -1e99, -1e99], VV = [];
  { const s = new Set(); for (const t of IT) for (const p of t.P) { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } const q = p.join(); if (!s.has(q)) { s.add(q); VV.push(p); } } }
  const pitch = cell + wall, ctr = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2), tolF = 3e-3;
  // 열 끝 면: 안쪽 형상의 끝 평면(칸 뚜껑을 걷어 냄)과 바디의 끝 평면(구멍 난 면으로 다시 나눔)
  const sides = [['pos', 1], ['neg', -1]].filter(s => f.open === s[0] || f.open === 'both').map(([, s]) => {
    let h = -1e99; const BT = loc(base); for (const t of BT) for (const p of t.P) h = Math.max(h, p[2] * s);
    if (!BT.some(t => t.n[2] * s > 0.99999 && Math.abs(t.P[0][2] * s - h) < tolF)) throw new Error('칸 방향 끝에 평평한 면이 없어 열 수 없습니다 — 막힘으로 두거나 방향을 바꾸세요');
    return { s, h: h * s, hi: h * s - skin * s };
  });
  for (const t of IT) t.side = sides.findIndex(q => t.n[2] * q.s > 0.99999 && t.P.every(p => Math.abs(p[2] - q.hi) < tolF));
  // 빈 곳 안쪽 판정: 가는 조각을 스치는 광선이 있을 수 있어 세 방향 가운데 많은 쪽
  const rb = bvhOf(inner), rays = [V3(0.5377, 0.3189, 0.7805), V3(-0.6121, 0.7013, 0.3655), V3(0.2311, -0.5477, -0.8041)].map(d => new THREE.Ray(V3(), d.normalize())), insideAt = p => { let c = 0; for (const r of rays) { AX.forEach((k, i) => r.origin.setComponent(k, p[i])); const h = rb.raycastFirst(r, THREE.DoubleSide); if (h && h.face.normal.dot(r.direction) > 0) c++; } return c > 1; };
  // 칸 평면이 안쪽 형상의 면·꼭짓점과 딱 겹치면 자르기가 애매해지므로, 겹치지 않는 자리로 격자를 조금 옮김
  const gapTo = (vals, per, off, sh) => { let m = 1e99; for (const v of vals) for (const o of off) { let d = (v - sh - o) % per; if (d < 0) d += per; m = Math.min(m, d, per - d); } return m; };
  const shifts = (vals, per, off) => { const need = Math.min(0.01, per * 1e-3), c = [0, 0.031, -0.043, 0.077, -0.091, 0.123, -0.147, 0.183, 0.219, -0.237].map(k => ({ sh: k * per, m: gapTo(vals, per, off, k * per) })); return [...c.filter(q => q.m >= need), ...c.filter(q => q.m < need).sort((x, y) => y.m - x.m)].map(q => q.sh); };
  let best = null;
  const attempt = no => {
    const pool = vertPool(1e-6), T = []; let cells = 0;
    const polys0 = IT.map(t => ({ P: t.P, L: [-1, -1, -1], n: t.n, flat: t.side }));
    const cut = (list, n, c, id) => { const o = []; for (const q of list) { const r = clipPoly(q.P, q.L, n, c, id); if (r) o.push(r[0] === q.P ? q : { P: r[0], L: r[1], n: q.n, flat: q.flat }); } return o; };
    const over = () => { if (T.length > INFILL_TRIS) throw new Error('칸이 너무 많습니다 — 칸 크기를 키우세요'); };
    if (f.kind === 'lattice') {
      const br = [0, 1, 2].map(k => {
        const sh = shifts(VV.map(p => p[k] - ctr[k]), pitch, [-cell / 2, cell / 2]), s = ctr[k] + sh[no % sh.length], i0 = Math.floor((lo[k] - s) / pitch - 0.5) , i1 = Math.ceil((hi[k] - s) / pitch + 0.5), L = [];
        for (let i = i0; i <= i1; i++) { L.push([s + i * pitch - cell / 2, s + i * pitch + cell / 2, 1]); L.push([s + i * pitch + cell / 2, s + (i + 1) * pitch - cell / 2, 0]); }
        return L.filter(b => b[1] > lo[k] && b[0] < hi[k]);
      });
      if (br[0].length * br[1].length * br[2].length / 8 > INFILL_MAX) throw new Error(`칸이 너무 많습니다 (${INFILL_MAX}개 넘음) — 칸 크기를 키우세요`);
      const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      const slab = (list, k, b) => cut(cut(list, N6[2 * k], b[1], 2 * k), N6[2 * k + 1], -b[0], 2 * k + 1);
      for (const x of br[0]) { const px = slab(polys0, 0, x); for (const y of br[1]) { if (x[2] + y[2] < 1) continue; const py = slab(px, 1, y); for (const z of br[2]) {
        const w = x[2] + y[2] + z[2]; if (w < 2) continue;
        const P = slab(py, 2, z), B = [x, y, z], planes = N6.map((n, i) => ({ n, c: i % 2 ? -B[i >> 1][0] : B[i >> 1][1] }));
        if (!P.length && !insideAt(B.map(b => (b[0] + b[1]) / 2))) continue;
        // 이웃 상자도 빈 곳이면 그 사이 뚜껑은 없음
        const skip = N6.map((n, i) => { const k = i >> 1; return w - B[k][2] + (1 - B[k][2]) >= 2; }), lines = [];
        for (let k = 0; k < 3; k++) { const u = (k + 1) % 3, v = (k + 2) % 3; for (const iu of [0, 1]) for (const iv of [0, 1]) { const o = [0, 0, 0], d = [0, 0, 0]; o[k] = B[k][0]; o[u] = B[u][iu]; o[v] = B[v][iv]; d[k] = 1; lines.push({ a: 2 * u + (iu ? 0 : 1), b: 2 * v + (iv ? 0 : 1), o, d, len: B[k][1] - B[k][0] }); } }
        const t = cellSolid(pool, P.map(q => ({ ...q, flat: q.flat >= 0 })), planes, lines, skip, insideAt); if (!t) return null;
        for (const q of t) T.push(q); if (w === 3) cells++; over();
      } } }
    } else {
      const H = pitch * Math.sqrt(3) / 2, dirs = [0, 1, 2].map(i => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3), 0]), R = cell / Math.sqrt(3);
      const sc = [0, 0.031, -0.043, 0.077, -0.091, 0.123].flatMap(a => [0, 0.027, -0.061, 0.101].map(b => [a * pitch, b * pitch])).map((s, i) => ({ s, i, m: Math.min(...dirs.map(d => gapTo(VV.map(p => (p[0] - ctr[0]) * d[0] + (p[1] - ctr[1]) * d[1]), pitch / 2, [-cell / 2, cell / 2], s[0] * d[0] + s[1] * d[1]))) }));
      const need = Math.min(0.01, pitch * 1e-3), ok = [...sc.filter(q => q.m >= need), ...sc.filter(q => q.m < need).sort((a, b) => b.m - a.m)], s = ok[no % ok.length].s, cx = ctr[0] + s[0], cy = ctr[1] + s[1];
      const j0 = Math.floor((lo[1] - cy - R) / H), j1 = Math.ceil((hi[1] - cy + R) / H), i0 = Math.floor((lo[0] - cx - pitch) / pitch), i1 = Math.ceil((hi[0] - cx + pitch) / pitch);
      if ((j1 - j0) * (i1 - i0) > INFILL_MAX) throw new Error(`칸이 너무 많습니다 (${INFILL_MAX}개 넘음) — 칸 크기를 키우세요`);
      const bx = polys0.map(q => [Math.min(q.P[0][0], q.P[1][0], q.P[2][0]), Math.max(q.P[0][0], q.P[1][0], q.P[2][0]), Math.min(q.P[0][1], q.P[1][1], q.P[2][1]), Math.max(q.P[0][1], q.P[1][1], q.P[2][1])]);
      const area = cell * cell * Math.sqrt(3) / 2, N6 = [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3), 0]);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = cx + (i + (((j % 2) + 2) % 2) / 2) * pitch, y = cy + j * H; let P = polys0.filter((_, q) => bx[q][0] < x + cell / 2 && bx[q][1] > x - cell / 2 && bx[q][2] < y + R && bx[q][3] > y - R); if (!P.length) continue;
        const planes = N6.map(n => ({ n, c: n[0] * x + n[1] * y + cell / 2 }));
        for (let k = 0; k < 6 && P.length; k++) P = cut(P, planes[k].n, planes[k].c, k); if (!P.length) continue;
        const lines = N6.map((_, k) => { const a = (k + 0.5) * Math.PI / 3; return { a: k, b: (k + 1) % 6, o: [x + R * Math.cos(a), y + R * Math.sin(a), 0], d: [0, 0, 1] }; });
        const t = cellSolid(pool, P.map(q => ({ ...q, flat: q.flat >= 0 })), planes, lines, [], insideAt); if (!t) return null;
        if (triVol(pool.V, t) < 0.02 * area * cell) continue; // 겉면에 걸린 아주 작은 조각 칸은 채워 둠
        for (const q of t) T.push(q); cells++; over();
      }
    }
    if (!T.length) throw new Error('칸이 하나도 들어가지 않습니다 — 칸 크기나 겉 두께를 줄이세요');
    // 끝 면 열기: 안쪽 끝 평면의 뚜껑을 걷고 윤곽을 바디 끝 면까지 세운 뒤, 끝 면을 구멍 난 면으로 다시 나눔
    const V = pool.V; let voids = T, drop = null, extra = [];
    if (sides.length) {
      const BT = loc(base), Vb = vertPool(1e-5); drop = new Set(); voids = T.filter(t => !t[3]);
      for (const q of sides) {
        const top = T.filter(t => t[3] && Math.abs(V[t[0]][2] - q.hi) < tolF); if (!top.length) return null;
        const L = edgeLoops(top.flatMap(t => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]])); if (!L) return null;
        const up = new Map(), lift = i => { let j = up.get(i); if (j === undefined) { j = V.length; V.push([V[i][0], V[i][1], q.h]); up.set(i, j); } return j; }, E = [];
        for (const l of L) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], a2 = lift(a), b2 = lift(b); voids.push([a, b, b2], [a, b2, a2]); E.push([Vb.id(V[b2]), Vb.id(V[a2])]); }
        const n = [0, 0, q.s];
        BT.forEach((t, i) => { if (t.n[2] * q.s > 0.99999 && t.P.every(p => Math.abs(p[2] - q.h) < tolF)) { drop.add(i); const I = t.P.map(p => Vb.id(p)); E.push([I[0], I[1]], [I[1], I[2]], [I[2], I[0]]); } });
        const L2 = edgeLoops(E); if (!L2) return null; const F = fillLoops(Vb.V, L2, n, 1e-6); if (!F) return null;
        for (const t of F) extra.push(t.map(i => Vb.V[i]));
      }
      if (triVol(V, voids) <= 0) return null;
      drop = { BT, drop };
    }
    const W = []; const put = (p, q, r) => { for (const v of [p, q, r]) { const o = [0, 0, 0]; AX.forEach((k, i) => { o[k] = v[i]; }); W.push(o[0], o[1], o[2]); } };
    if (drop) { drop.BT.forEach((t, i) => { if (!drop.drop.has(i)) put(...t.P); }); extra.forEach(t => put(...t)); }
    else { const a = base.attributes.position.array; for (let i = 0; i < a.length; i++) W.push(a[i]); }
    const nb = W.length; for (const t of voids) put(V[t[0]], V[t[2]], V[t[1]]);
    const mk = a => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); g.computeBoundingBox(); return g; };
    const geom = mk(W), vg = flipWinding(mk(W.slice(nb))), op = openEdgesOf(geom);
    return { geom, voids: vg, cells, op, V: massProps(geom).V, V0 };
  };
  for (let no = 0; no < 6; no++) { const r = attempt(no); if (r && (!best || r.op < best.op)) best = r; if (best && !best.op) break; }
  if (!best || !(best.V > 0) || best.V >= V0) throw new Error('속을 채우지 못했습니다 — 칸 크기나 겉 두께를 조금 바꿔 보세요');
  infillCache.set(base0, { key, r: best }); return best;
}
function infillInfoText(f) {
  if (!infillDraft || errors[editing.feat.id]) return '';
  const d = infillDraft; return `${f.kind === 'lattice' ? '라티스' : '허니콤'} 칸 ${d.cells}개 · 비운 부피 ${fmt(d.V0 - d.V)} mm³ · 무게 ${fmt((d.V0 - d.V) / d.V0 * 100)}% 줄어듦`;
}

// ---------------------------------------------------------------- 쉘: 표면을 두께만큼 안쪽으로 오프셋한 형상
function triGrid(g, scale) {
  const a = g.attributes.position.array, cell = Math.max(scale / 40, 1e-3), grid = new Map(), tris = [];
  const p = V3(), q = V3(), r = V3();
  for (let i = 0; i < a.length; i += 9) {
    p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
    const n = V3().subVectors(q, p).cross(V3().subVectors(r, p)); if (n.lengthSq() < 1e-14) continue; n.normalize();
    const ti = tris.length, tri = new THREE.Triangle(p.clone(), q.clone(), r.clone()); tris.push({ tri, n, area: tri.getArea() });
    const lo = [Math.min(p.x, q.x, r.x), Math.min(p.y, q.y, r.y), Math.min(p.z, q.z, r.z)].map(v => Math.floor((v - 0.06) / cell));
    const hi = [Math.max(p.x, q.x, r.x), Math.max(p.y, q.y, r.y), Math.max(p.z, q.z, r.z)].map(v => Math.floor((v + 0.06) / cell));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = x + ',' + y + ',' + z; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(ti);
    }
  }
  return { tris, at: P => grid.get(Math.floor(P.x / cell) + ',' + Math.floor(P.y / cell) + ',' + Math.floor(P.z / cell)) || [] };
}
const faceOf = fc => ({ p: V3(fc[0], fc[1], fc[2]), n: V3(fc[3], fc[4], fc[5]).normalize() });
function shellInner(g, t, faces, scale) { return offsetMesh(g, -t, faces, scale, 'push'); }
// 표면을 s만큼(+ 바깥, - 안쪽) 옮긴 형상. 열 면은 'push'면 바깥으로 밀어 뚫고, 'flush'면 원래 평면에 그대로 둠
// smooth: 접선으로 이어진 면들(모깎기 경계) 위의 점도 가까운 모서리의 다른 면을 따르게 함 (속 채움)
function offsetMesh(g, s, faces, scale, mode, smooth) {
  const t = Math.max(Math.abs(s), 1e-3);
  const a = g.attributes.position.array, { tris, at } = triGrid(g, scale), tol = Math.max(0.03, scale * 3e-4), tp = Math.max(0.01, scale * 1e-4);
  const open = faces.map(faceOf), ext = t + Math.max(1, scale * 0.02);
  if (Math.abs(s) < 1e-9 && !open.length) return g.clone();
  const K = (x, y, z) => Math.round(x * 1e4) + ',' + Math.round(y * 1e4) + ',' + Math.round(z * 1e4);
  const disp = new Map(), P = V3(), cp = V3();
  // 실제 모서리와 그 양쪽 면 방향 (모서리 가까이 있는 면 안쪽 점이 오프셋 후 접혀 넘어가지 않도록)
  const ecell = Math.max(t * 1.5, scale / 40), egrid = new Map(), edges = [];
  for (const [A, B] of edgeSegs(g, 20)) {
    const L = A.distanceTo(B); if (L < 1e-6) continue;
    const mid = A.clone().add(B).multiplyScalar(0.5), ns2 = [];
    for (const ti of at(mid)) { const T = tris[ti]; T.tri.closestPointToPoint(mid, cp); if (cp.distanceToSquared(mid) > tol * tol) continue; if (!ns2.some(n => n.dot(T.n) > 0.9999)) ns2.push(T.n); }
    if (ns2.length < 2) continue;
    const ei = edges.length; edges.push({ line: new THREE.Line3(A, B), ns: ns2 });
    const r = t * 1.2, lo = [Math.min(A.x, B.x) - r, Math.min(A.y, B.y) - r, Math.min(A.z, B.z) - r].map(v => Math.floor(v / ecell)), hi = [Math.max(A.x, B.x) + r, Math.max(A.y, B.y) + r, Math.max(A.z, B.z) + r].map(v => Math.floor(v / ecell));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = x + ',' + y + ',' + z; let l = egrid.get(k); if (!l) egrid.set(k, l = []); l.push(ei); }
  }
  for (let i = 0; i < a.length; i += 3) {
    const k = K(a[i], a[i + 1], a[i + 2]); if (disp.has(k)) continue;
    P.set(a[i], a[i + 1], a[i + 2]);
    // 이 점이 닿은(변 위에 놓인 경우 포함) 모든 삼각형의 면 방향을 모음 → T자 이음매에서도 틈이 안 생김
    const cl = [];
    for (const ti of at(P)) {
      const T = tris[ti]; T.tri.closestPointToPoint(P, cp); if (cp.distanceToSquared(P) > tol * tol) continue;
      const c = cl.find(c => c.n.dot(T.n) > 0.9999); if (c) c.w += T.area; else cl.push({ n: T.n, w: T.area });
    }
    // 뒤집힌 조각 삼각형 때문에 정반대 법선이 함께 모이면 넓이가 작은 쪽을 버림 (서로 상쇄돼 점이 안 움직이는 것 방지)
    for (let i = cl.length - 1; i >= 0; i--) if (cl.some(c => c !== cl[i] && c.n.dot(cl[i].n) < -0.99 && c.w >= cl[i].w)) cl.splice(i, 1);
    // 면 하나에만 놓인 점이 같은 면의 모서리에서 두께 안쪽에 있으면, 그 모서리의 다른 면 방향도 따름
    if (cl.length === 1 || (smooth && cl.length && cl.every(c => c.n.dot(cl[0].n) > 0.94))) {
      const n0 = cl[0].n, w0 = cl[0].w;
      for (const ei of egrid.get(Math.floor(P.x / ecell) + ',' + Math.floor(P.y / ecell) + ',' + Math.floor(P.z / ecell)) || []) {
        const E = edges[ei]; if (!E.ns.some(n => n.dot(n0) > 0.9999)) continue;
        E.line.closestPointToPoint(P, true, cp); if (cp.distanceTo(P) > t * 1.2 || Math.abs(n0.dot(V3().subVectors(cp, P))) > tol) continue;
        for (const n of E.ns) if (!cl.some(c => c.n.dot(n) > 0.9999)) cl.push({ n, w: w0 });
      }
    }
    const wmax = Math.max(1e-12, ...cl.map(c => c.w)), ns = cl.map(c => c.n);
    // 1단계: 모든 면을 두께만큼 안쪽으로 (닫힌 쉘). 2단계: 열 면 위의 점만 바깥으로 더 밀어 구멍을 냄
    const M = new THREE.Matrix3().set(1e-6, 0, 0, 0, 1e-6, 0, 0, 0, 1e-6), rhs = V3();
    // 면적 가중 최소제곱: 아주 얇은 조각 삼각형의 불안정한 법선은 거의 무시됨
    const avg = V3();
    for (const { n, w: w0 } of cl) {
      const w = Math.min(1, w0 / wmax * 20), e = M.elements;
      e[0] += w * n.x * n.x; e[1] += w * n.x * n.y; e[2] += w * n.x * n.z; e[3] += w * n.y * n.x; e[4] += w * n.y * n.y; e[5] += w * n.y * n.z; e[6] += w * n.z * n.x; e[7] += w * n.z * n.y; e[8] += w * n.z * n.z;
      rhs.addScaledVector(n, s * w); avg.addScaledVector(n, w0);
    }
    let d = cl.length ? rhs.applyMatrix3(M.invert()) : V3();
    if (d.length() > 2.5 * Math.abs(s) && avg.length() > 1e-12) d = avg.normalize().multiplyScalar(s);
    for (const o of open) if (ns.some(n => o.n.dot(n) > 0.9999) && Math.abs(o.n.dot(V3().subVectors(P, o.p))) < tp) {
      if (mode === 'flush') d.addScaledVector(o.n, -o.n.dot(d)); else d.addScaledVector(o.n, ext + Math.max(0, -s));
    }
    disp.set(k, d);
  }
  const out = [], A = V3(), B = V3(), C = V3(), mv = i => { const d = disp.get(K(a[i], a[i + 1], a[i + 2])); return V3(a[i] + d.x, a[i + 1] + d.y, a[i + 2] + d.z); };
  for (let i = 0; i < a.length; i += 9) {
    A.copy(mv(i)); B.copy(mv(i + 3)); C.copy(mv(i + 6));
    // 오프셋으로 넓이가 0이 된 삼각형은 버림 (불리언 연산 오류 방지)
    if (V3().subVectors(B, A).cross(V3().subVectors(C, A)).lengthSq() < 1e-12) continue;
    out.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
  }
  const ig = new THREE.BufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return prep(ig);
}
// 고른 평면에 놓인 삼각형들 (화면 강조용)
function facePatch(g, fc, scale) {
  const { p, n } = faceOf(fc), a = g.attributes.position.array, out = [], tp = Math.max(0.01, scale * 1e-4), A = V3(), B = V3(), C = V3();
  for (let i = 0; i < a.length; i += 9) {
    A.set(a[i], a[i + 1], a[i + 2]); B.set(a[i + 3], a[i + 4], a[i + 5]); C.set(a[i + 6], a[i + 7], a[i + 8]);
    const tn = V3().subVectors(B, A).cross(V3().subVectors(C, A)); if (tn.lengthSq() < 1e-14) continue; tn.normalize();
    if (tn.dot(n) > 0.9999 && Math.abs(n.dot(V3().subVectors(A, p))) < tp) out.push(...A.toArray(), ...B.toArray(), ...C.toArray());
  }
  return out;
}

// ---------------------------------------------------------------- 3D 모서리: 모깎기·모따기
const clamp1 = v => Math.max(-1, Math.min(1, v));
function geomScale(g) { g.computeBoundingBox(); return Math.max(1, g.boundingBox.getSize(V3(0, 0, 0)).length()); }
// 실제 모서리만 추출: 같은 직선 위에 겹치는 삼각형 변끼리 비교해 면이 꺾이는 곳만 남김 (CSG의 T자 이음매 대응)
const edgeCache = new WeakMap();
function edgeSegs(g, th = 20) {
  const ck = edgeCache.get(g); if (ck && ck.th === th) return ck.segs;
  const a = g.attributes.position.array, cosT = Math.cos(th * DEG), groups = new Map(), out = [];
  const p = V3(), q = V3(), r = V3(), n = V3(), t = V3();
  const R3 = v => Math.round(v * 1e3), R2 = v => Math.round(v * 1e2);
  for (let i = 0; i < a.length; i += 9) {
    p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
    n.subVectors(q, p).cross(t.subVectors(r, p)); const n2 = n.lengthSq(); if (n2 < 1e-14) continue;
    // 아주 가는 조각 삼각형: 법선이 불안정하므로 모서리 판단에 쓰지 않음
    const lmax = Math.max(p.distanceToSquared(q), q.distanceToSquared(r), r.distanceToSquared(p)), ht = Math.sqrt(n2 / lmax), sl = ht < 0.02;
    n.normalize();
    for (const [A, B] of [[p, q], [q, r], [r, p]]) {
      const d = V3().subVectors(B, A), L = d.length(); if (L < 1e-7) continue; d.multiplyScalar(1 / L);
      if (d.x < -1e-9 || (Math.abs(d.x) <= 1e-9 && (d.y < -1e-9 || (Math.abs(d.y) <= 1e-9 && d.z < 0)))) d.negate();
      const perp = A.clone().addScaledVector(d, -A.dot(d));
      const ki = [R3(d.x), R3(d.y), R3(d.z), R2(perp.x), R2(perp.y), R2(perp.z)], key = ki.join(',');
      const t0 = A.dot(d), t1 = B.dot(d);
      let gr = groups.get(key); if (!gr) groups.set(key, gr = []);
      gr.push({ t0: Math.min(t0, t1), t1: Math.max(t0, t1), n: n.clone(), A: A.clone(), B: B.clone(), ki, d: d.clone(), sl, ht });
    }
  }
  // 겹치는 선분들의 끝점으로 E를 잘게 나눠 조각마다 판단 (한 직선 위에 진짜 모서리와 면 안쪽 선이 이어진 경우 대응)
  const OFF = [-1, 0, 1];
  let tg = null; g.computeBoundingBox(); const sc = g.boundingBox.getSize(V3(0, 0, 0)).length();
  const overl = (E, list) => list.filter(O => O !== E).map(O => { const a = O.A.dot(E.d), b = O.B.dot(E.d); return { O, o0: Math.min(a, b), o1: Math.max(a, b) }; }).filter(x => x.o1 > E.t0 + 1e-5 && x.o0 < E.t1 - 1e-5);
  for (const gr of groups.values()) for (const E of gr) {
    if (E.sl) continue;
    let ov = overl(E, gr);
    if (!ov.length) {
      // 반올림 경계에 걸린 이웃 칸까지 찾아봄
      for (const a of OFF) for (const b of OFF) for (const c of OFF) for (const x of OFF) for (const y of OFF) for (const z of OFF) {
        if (!a && !b && !c && !x && !y && !z) continue;
        const k = E.ki, o = groups.get(`${k[0] + a},${k[1] + b},${k[2] + c},${k[3] + x},${k[4] + y},${k[5] + z}`); if (o) ov.push(...overl(E, o));
      }
    }
    const cuts = [E.t0, E.t1]; for (const x of ov) { if (x.o0 > E.t0 && x.o0 < E.t1) cuts.push(x.o0); if (x.o1 > E.t0 && x.o1 < E.t1) cuts.push(x.o1); }
    cuts.sort((u, v) => u - v);
    const base = E.A.dot(E.d), at = t => E.A.clone().addScaledVector(E.d, t - base);
    let runStart = null;
    const flush = t => { if (runStart !== null) { out.push([at(runStart), at(t)]); runStart = null; } };
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u = cuts[i], v = cuts[i + 1]; if (v - u < 1e-6) continue;
      const m = (u + v) / 2, here = ov.filter(x => x.o0 <= m && x.o1 >= m).map(x => x.O);
      let draw;
      if (!here.length) {
        // 짝이 없는 조각: 양옆이 같은 평면의 삼각형으로 덮여 있으면 평평한 면 안쪽 선
        if (!tg) tg = triGrid(g, Math.max(1, sc));
        const M = at(m), w = V3().crossVectors(E.n, E.d).normalize(), cp = V3();
        const covered = side => { const Q = M.clone().addScaledVector(w, side * 0.01); return tg.at(Q).some(ti => { const T = tg.tris[ti]; if (Math.abs(T.n.dot(E.n)) < 0.999) return false; T.tri.closestPointToPoint(Q, cp); return cp.distanceToSquared(Q) < 1e-6; }); };
        draw = !(covered(1) && covered(-1));
      } else {
        // 등을 맞댄 한 쌍(반대 방향 법선)은 부피 없는 내부 벽이므로 무시
        let real = here.filter(O => !O.sl && !here.some(Q => Q !== O && Q.n.dot(O.n) < -0.999));
        // 맞은편이 모두 가는 조각뿐이면(원호 옆 직선 변의 부채꼴 삼각분할 등) 너무 납작하지 않은 조각의 법선을 씀
        if (!real.length) real = here.filter(O => O.ht > 1e-4 && !here.some(Q => Q !== O && Q.n.dot(O.n) < -0.999));
        draw = real.some(O => Math.abs(E.n.dot(O.n)) < cosT);
      }
      if (draw) { if (runStart === null) runStart = u; } else flush(u);
    }
    flush(cuts[cuts.length - 1]);
  }
  edgeCache.set(g, { th, segs: out });
  return out;
}
// 모서리 위 점 M에 닿은 삼각형들의 면 방향 (법선 n, 모서리에서 면 안쪽으로 향하는 t)
function facesAt(g, M, e, tol) {
  const a = g.attributes.position.array, tri = new THREE.Triangle(), cp = V3(0, 0, 0), found = [];
  for (let i = 0; i < a.length; i += 9) {
    tri.a.set(a[i], a[i + 1], a[i + 2]); tri.b.set(a[i + 3], a[i + 4], a[i + 5]); tri.c.set(a[i + 6], a[i + 7], a[i + 8]);
    tri.closestPointToPoint(M, cp); if (cp.distanceToSquared(M) > tol * tol) continue;
    const n = tri.getNormal(V3(0, 0, 0)); if (n.lengthSq() < 0.5) continue;
    let cen = null; for (const v of [tri.a, tri.b, tri.c]) { const q = V3().subVectors(v, M); q.addScaledVector(e, -q.dot(e)); if (!cen || q.lengthSq() > cen.lengthSq()) cen = q; }
    if (cen.length() < 1e-6) continue;
    const t = V3(0, 0, 0).crossVectors(n, e).normalize(); if (t.dot(cen) < 0) t.negate();
    if (!found.some(f => f.n.dot(n) > 0.9995)) found.push({ n, t });
  }
  return found;
}
function expandStraight(segs, S, e, tol) {
  const o = S[0], iv = [], off = p => { const q = V3().subVectors(p, o); return q.addScaledVector(e, -q.dot(e)).length(); };
  for (const s of segs) {
    const d = V3().subVectors(s[1], s[0]), L = d.length(); if (L < 1e-9 || Math.abs(d.dot(e) / L) < 0.99999) continue;
    if (off(s[0]) > tol || off(s[1]) > tol) continue;
    const a = V3().subVectors(s[0], o).dot(e), b = V3().subVectors(s[1], o).dot(e); iv.push([Math.min(a, b), Math.max(a, b)]);
  }
  let lo = 0, hi = S[0].distanceTo(S[1]), grew = true;
  while (grew) { grew = false; for (const [a, b] of iv) if (a <= hi + tol && b >= lo - tol && (a < lo - 1e-9 || b > hi + 1e-9)) { lo = Math.min(lo, a); hi = Math.max(hi, b); grew = true; } }
  return { P0: o.clone().addScaledVector(e, lo), P1: o.clone().addScaledVector(e, hi) };
}
// 원형 모서리 찾기: 모서리 평면 위의 다른 모서리 끝점들이 "M을 지나고 방향 e에 접하는 원"의 중심 위치에 투표
function circleFromVotes(segs, M, e, fs, scale) {
  const pts = []; for (const s of segs) pts.push(s[0], s[1]);
  let best = null;
  for (const f of fs) {
    const ax = f.n.clone(); if (Math.abs(ax.dot(e)) > 1e-3) continue;
    const k = V3().crossVectors(ax, e).normalize(), tp = Math.max(0.01, scale * 1e-4), votes = [];
    for (const P of pts) {
      const q = V3().subVectors(P, M); if (Math.abs(q.dot(ax)) > tp) continue;
      const d2 = q.lengthSq(), dk = q.dot(k); if (d2 < 1e-4 || Math.abs(dk) < 1e-4) continue;
      votes.push({ s: d2 / (2 * dk), P });
    }
    votes.sort((x, y) => x.s - y.s);
    let i0 = 0;
    for (let i = 0; i < votes.length; i++) {
      while (votes[i].s - votes[i0].s > Math.max(0.02, Math.abs(votes[i].s) * 0.03)) i0++;
      const cnt = i - i0 + 1; if (!best || cnt > best.cnt) best = { cnt, ax, k, group: votes.slice(i0, i + 1) };
    }
  }
  if (!best || best.cnt < 6) return null;
  const ax = best.ax, sMed = best.group[best.group.length >> 1].s;
  let c = M.clone().addScaledVector(best.k, sMed), R = Math.abs(sMed);
  const tp = Math.max(0.01, scale * 1e-4), plane = pts.filter(P => Math.abs(V3().subVectors(P, M).dot(ax)) <= tp);
  const u = V3().subVectors(M, c).normalize(), v = V3().crossVectors(ax, u);
  let sel = [];
  for (const tolR of [0.06, 0.02, 0.006]) {
    sel = plane.filter(P => Math.abs(P.distanceTo(c) - R) <= R * tolR + 0.005); if (sel.length < 6) return null;
    // 평면 위 최소제곱 원 맞춤 (Kasa)
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
    for (const P of sel) { const q = V3().subVectors(P, c), x = q.dot(u), y = q.dot(v), z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
    const A = new THREE.Matrix3().set(sxx, sxy, sx, sxy, syy, sy, sx, sy, sel.length);
    if (Math.abs(A.determinant()) < 1e-12) return null;
    const r = V3(sxz, syz, sz).applyMatrix3(A.invert()), cx = r.x / 2, cy = r.y / 2;
    c = c.clone().addScaledVector(u, cx).addScaledVector(v, cy); R = Math.sqrt(Math.max(0, r.z + cx * cx + cy * cy));
  }
  // 한 바퀴를 거의 다 덮는지 확인 (가장 큰 각도 빈틈 < 60°)
  const angs = sel.map(P => { const q = V3().subVectors(P, c); return Math.atan2(q.dot(v), q.dot(u)); }).sort((a, b) => a - b);
  let gap = TAU - (angs[angs.length - 1] - angs[0]); for (let i = 1; i < angs.length; i++) gap = Math.max(gap, angs[i] - angs[i - 1]);
  if (gap > 60 * DEG || Math.abs(M.distanceTo(c) - R) > R * 0.02 + 0.01) return null;
  return { c, ax, R };
}
function resolveEdge(g, segs, m, scale) {
  const M0 = V3(m[0], m[1], m[2]), ln = new THREE.Line3(), cp = V3(0, 0, 0);
  let S = null, bd = Infinity;
  for (const s of segs) { ln.set(s[0], s[1]); ln.closestPointToPoint(M0, true, cp); const d = cp.distanceTo(M0); if (d < bd) { bd = d; S = s; } }
  if (!S || bd > Math.max(0.5, scale * 0.01)) return null;
  const e = V3().subVectors(S[1], S[0]).normalize(), M = V3().addVectors(S[0], S[1]).multiplyScalar(0.5), tol = Math.max(1e-3, scale * 2e-5);
  const fs = facesAt(g, M, e, tol);
  if (fs.length < 2) throw new Error('평평한 면 위의 선입니다 — 두 면이 만나는 모서리를 고르세요');
  let f1 = fs[0], f2 = fs[1], md = Infinity;
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) { const d = fs[i].n.dot(fs[j].n); if (d < md) { md = d; f1 = fs[i]; f2 = fs[j]; } }
  const convex = f2.t.dot(f1.n) < 0, q = v => Math.round(v * 100) / 100;
  const circ = circleFromVotes(segs, M, e, [f1, f2], scale);
  if (circ) return { type: 'circle', ...circ, M, t1: f1.t, t2: f2.t, convex, key: `c${q(circ.c.x)},${q(circ.c.y)},${q(circ.c.z)},${q(circ.R)}` };
  const { P0, P1 } = expandStraight(segs, S, e, tol * 5);
  const k = [P0, P1].map(p => `${q(p.x)},${q(p.y)},${q(p.z)}`).sort().join('|');
  return { type: 'line', P0, P1, e, t1: f1.t, t2: f2.t, convex, key: 'l' + k };
}
// 모서리 단면(모서리 점 E, 두 면 방향 t1·t2) → 깎거나 채울 영역 다각형을 직선은 밀고 원형은 회전
// 모서리 단면 틀: t1(첫 면 안쪽), w(단면 평면에서 t1에 수직), al(두 면 사이 각)
function edgeFrame(ed) {
  const t1 = ed.t1, w = V3().copy(ed.t2).addScaledVector(t1, -ed.t2.dot(t1));
  if (w.length() < 1e-6) throw new Error('두 면이 거의 평평하게 이어진 모서리라 처리할 수 없습니다');
  w.normalize();
  const al = Math.acos(clamp1(t1.dot(ed.t2)));
  if (al > Math.PI * 0.97) throw new Error('두 면이 거의 평평하게 이어진 모서리라 처리할 수 없습니다');
  return { t1, w, al };
}
// 단면 다각형 (t1·w 좌표): 모서리 바깥 꼭짓점 → 첫 면 → 원호/빗변 → 둘째 면
function edgeProfile(al, kind, val, eps, noTan) {
  const ca = Math.cos(al), sa = Math.sin(al), bis = V2(Math.cos(al / 2), Math.sin(al / 2));
  const pts = [bis.clone().multiplyScalar(-eps / Math.sin(al / 2))];
  if (kind === 'chamfer') {
    pts.push(V2(val, -eps), V2(val, 0), V2(val * ca, val * sa), V2(val * ca - sa * eps, val * sa + ca * eps));
  } else {
    const k = val / Math.tan(al / 2), C = bis.clone().multiplyScalar(val / Math.sin(al / 2)), A = V2(k, 0), B = V2(k * ca, k * sa);
    const a0 = Math.atan2(A.y - C.y, A.x - C.x), a1 = Math.atan2(B.y - C.y, B.x - C.x), tgt = Math.atan2(-bis.y, -bis.x);
    let d = a1 - a0; while (d > Math.PI) d -= TAU; while (d <= -Math.PI) d += TAU;
    const midA = a0 + d / 2; if (Math.abs(Math.atan2(Math.sin(midA - tgt), Math.cos(midA - tgt))) > Math.PI / 2) d -= Math.sign(d) * TAU;
    pts.push(V2(k, -eps));
    const n = Math.max(8, Math.ceil(Math.abs(d) / TAU * 96));
    for (let i = 0; i <= n; i++) { const a = a0 + d * i / n; pts.push(V2(C.x + val * Math.cos(a), C.y + val * Math.sin(a))); }
    pts.push(V2(k * ca - sa * eps, k * sa + ca * eps));
    // 가변 반지름: 면에 딱 접하는 원호 끝점을 빼서 도구가 면을 비스듬히 가로지르게 함 (접선 위 T자 이음 → 불리언 틈 방지)
    if (noTan) { pts.splice(pts.length - 2, 1); pts.splice(2, 1); }
  }
  return pts;
}
function edgeTool(ed, kind, val, scale) {
  const { t1, w, al } = edgeFrame(ed), eps = Math.max(0.01, scale * 1e-4);
  const pts = edgeProfile(al, kind, val, eps);
  if (ed.type === 'line') {
    const ext = Math.max(0.02, scale * 1e-4), z = V3().crossVectors(t1, w);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: ed.P0.distanceTo(ed.P1) + 2 * ext, bevelEnabled: false, curveSegments: 1 });
    const start = z.dot(ed.e) > 0 ? ed.P0.clone().addScaledVector(ed.e, -ext) : ed.P1.clone().addScaledVector(ed.e, ext);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(t1, w, z).setPosition(start));
    return prep(g);
  }
  const prof = pts.map(p => { const P = ed.M.clone().addScaledVector(t1, p.x).addScaledVector(w, p.y).sub(ed.c); const h = P.dot(ed.ax); return V2(P.addScaledVector(ed.ax, -h).length(), h); });
  prof.push(prof[0].clone());
  const g = new THREE.LatheGeometry(prof, 128);
  const u = Math.abs(ed.ax.x) < 0.9 ? V3(1, 0, 0) : V3(0, 1, 0); u.addScaledVector(ed.ax, -u.dot(ed.ax)).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(u, ed.ax, V3().crossVectors(u, ed.ax)).setPosition(ed.c));
  const out = prep(g); if (massProps(out).V < 0) flipWinding(out);
  return out;
}
// 가변 반지름 모깎기: f.r(시작)·f.r2(끝)·f.vpts("위치%:R, …")·f.vmode('lin'|'smooth')·f.vflip → t(0 = 시작, 1 = 끝) → 반지름
function varKnots(f) {
  const r1 = +f.r, r2 = +f.r2;
  if (!(r2 > 0)) throw new Error('끝 반지름은 0보다 커야 합니다');
  const ks = [[0, r1], [1, r2]], src = String(f.vpts ?? '').trim();
  if (src) for (const part of src.split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
    const m = part.match(/^([^:]+):(.+)$/); if (!m) throw new Error('중간 반지름은 "위치%:반지름"을 쉼표로 나눠 적으세요 (예: 50:1.5)');
    let t, r; try { t = exprValue(m[1].trim()); r = exprValue(m[2].trim()); } catch (e) { throw new Error('중간 반지름 — ' + e.message); }
    if (!(t > 0 && t < 100)) throw new Error('중간 반지름의 위치는 0과 100 사이여야 합니다');
    if (!(r > 0)) throw new Error('중간 반지름은 0보다 커야 합니다');
    ks.push([t / 100, r]);
  }
  ks.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ks.length; i++) if (ks[i][0] - ks[i - 1][0] < 1e-6) throw new Error('중간 반지름의 위치가 겹칩니다');
  return ks;
}
function varRadiusFn(f) {
  const ks = varKnots(f), smooth = f.vmode === 'smooth', flip = !!f.vflip;
  const fn = t => {
    t = Math.min(1, Math.max(0, flip ? 1 - t : t));
    let i = 1; while (i < ks.length - 1 && t > ks[i][0]) i++;
    const [ta, ra] = ks[i - 1], [tb, rb] = ks[i]; let s = (t - ta) / (tb - ta); if (smooth) s = s * s * (3 - 2 * s);
    return ra + (rb - ra) * s;
  };
  fn.knots = ks.map(([t, r]) => [flip ? 1 - t : t, r]); fn.smooth = smooth;
  return fn;
}
// 직선 모서리: 시작 = 고른 점에 가까운 끝 (가운데면 P0), 원형 모서리: 시작 = 고른 점, 끝 = 맞은편
function varEdgeParam(ed) {
  if (ed.type === 'line') { const rev = ed.m0 && ed.m0.distanceTo(ed.P1) < ed.m0.distanceTo(ed.P0) - 1e-6; return { A: rev ? ed.P1 : ed.P0, B: rev ? ed.P0 : ed.P1 }; }
  const U = V3().subVectors(ed.M, ed.c); U.addScaledVector(ed.ax, -U.dot(ed.ax)).normalize(); const V = V3().crossVectors(ed.ax, U);
  const q = V3().subVectors(ed.m0 || ed.M, ed.c); return { U, V, phi0: Math.atan2(q.dot(V), q.dot(U)) };
}
// 화면 표시용: 반지름 매듭 자리와 값
function varMarks(ed, rf) {
  const P = varEdgeParam(ed);
  return rf.knots.map(([t, r]) => {
    if (ed.type === 'line') return { p: P.A.clone().lerp(P.B, t), r };
    const a = P.phi0 + Math.PI * t; return { p: ed.c.clone().addScaledVector(P.U, ed.R * Math.cos(a)).addScaledVector(P.V, ed.R * Math.sin(a)), r };
  });
}
// 반지름이 바뀌는 깎기/채우기 도형: 모서리를 따라 단면을 여러 자리에 세워 이음 (원형은 한 바퀴: 고른 점 → 맞은편 → 고른 점)
function varEdgeTool(ed, rf, scale) {
  const { t1, w, al } = edgeFrame(ed), eps = Math.max(0.01, scale * 1e-4);
  const rings = [];
  if (ed.type === 'line') {
    const P = varEdgeParam(ed), e = V3().subVectors(P.B, P.A), L = e.length(); e.normalize();
    // 매듭 사이를 12등분 (단면이 너무 촘촘하면 불리언 결과의 T자 이음이 늘어 꿰매기가 실패함)
    const ext = Math.max(0.02, scale * 1e-4), ts = new Set([0, 1]), kn = rf.knots.map(q => q[0]).sort((a, b) => a - b);
    for (let j = 0; j < kn.length; j++) { ts.add(kn[j]); if (j + 1 < kn.length) for (let i = 1; i < 12; i++) ts.add(kn[j] + (kn[j + 1] - kn[j]) * i / 12); }
    const list = [...ts].sort((a, b) => a - b), at = (s, t) => { const pts = edgeProfile(al, 'fillet', rf(t), eps, true); const o = P.A.clone().addScaledVector(e, s); return pts.map(p => o.clone().addScaledVector(t1, p.x).addScaledVector(w, p.y)); };
    rings.push(at(-ext, 0)); for (const t of list) rings.push(at(t * L, t)); rings.push(at(L + ext, 1));
  } else {
    const P = varEdgeParam(ed), N = 144;
    for (let i = 0; i < N; i++) {
      const phi = TAU * i / N, t = phi / TAU, u = 1 - Math.abs(1 - 2 * t), a = P.phi0 + phi;
      const pts = edgeProfile(al, 'fillet', rf(u), eps, true), Ru = V3().copy(P.U).multiplyScalar(Math.cos(a)).addScaledVector(P.V, Math.sin(a));
      rings.push(pts.map(p => { const Q = ed.M.clone().addScaledVector(t1, p.x).addScaledVector(w, p.y).sub(ed.c); const h = Q.dot(ed.ax); const rho = Q.addScaledVector(ed.ax, -h).length(); return ed.c.clone().addScaledVector(ed.ax, h).addScaledVector(Ru, rho); }));
    }
  }
  const m = rings[0].length, pos = [], idx = [];
  for (const R of rings) { if (R.length !== m) throw new Error('모깎기 단면을 만들 수 없습니다'); for (const p of R) pos.push(p.x, p.y, p.z); }
  const closed = ed.type !== 'line', nr = rings.length;
  for (let j = 0; j < (closed ? nr : nr - 1); j++) { const a = j * m, b = ((j + 1) % nr) * m; for (let i = 0; i < m; i++) { const i2 = (i + 1) % m; idx.push(a + i, b + i, b + i2, a + i, b + i2, a + i2); } }
  if (!closed) {
    // 옆면과 감는 방향을 맞춤: 첫 고리는 점 순서(i → i+1)대로, 끝 고리는 반대로
    const cap = (j, rev) => {
      const P2 = edgeProfile(al, 'fillet', rf(j ? 1 : 0), eps, true), tr = THREE.ShapeUtils.triangulateShape(P2, []); if (tr.length !== m - 2) throw new Error('모깎기 단면을 만들 수 없습니다');
      const ar = (A, B, C) => (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x); let A0 = 0; for (let i = 0; i < m; i++) { const p = P2[i], q = P2[(i + 1) % m]; A0 += p.x * q.y - q.x * p.y; }
      const o = j ? (nr - 1) * m : 0;
      for (const [x, y, z] of tr) { const same = (ar(P2[x], P2[y], P2[z]) > 0) === (A0 > 0); (same !== rev) ? idx.push(o + x, o + y, o + z) : idx.push(o + x, o + z, o + y); }
    };
    cap(0, false); cap(1, true);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const out = prep(g); if (massProps(out).V < 0) flipWinding(out);
  return out;
}
// 롤백 막대: state.roll = 계산할 앞쪽 피처 수 (없으면 끝까지). 막대 뒤 피처는 회색, 계산 안 함
const rollN = () => Number.isInteger(state.roll) && state.roll >= 0 && state.roll < state.features.length ? state.roll : state.features.length;
const isRolled = fid => { const i = state.features.findIndex(f => f.id === fid); return i >= 0 && i >= rollN(); };
function featureList() {
  const list = state.features.slice();
  if (editing) { const i = list.findIndex(f => f.id === editing.feat.id); if (i >= 0) list[i] = editing.feat; else list.splice(rollN(), 0, editing.feat); }
  return list;
}
// 계산할 피처 (새로 만드는 중인 피처는 롤백 막대 바로 앞에 끼움)
function activeList() {
  let n = rollN(); if (editing && !state.features.some(f => f.id === editing.feat.id)) n++;
  return featureList().slice(0, n);
}
// 새 피처를 롤백 막대 자리에 넣음 (막대는 새 피처 뒤로)
function insertFeat(f) {
  const n = rollN(); state.features.splice(n, 0, f);
  state.roll = n < state.features.length - 1 ? n + 1 : null; if (state.roll == null) delete state.roll;
  return f;
}
function setRoll(n) { n = Math.round(n); if (!(n >= 0 && n < state.features.length)) delete state.roll; else state.roll = n; }
// 피처가 쓰는 바디·피처 (바디 id 'bN' = 피처 N이 만든 바디)
function featRefs(f) {
  const ids = new Set(), add = v => { const m = typeof v === 'string' && /^b(\d+)c?$/.exec(v); if (m) ids.add(+m[1]); }; // 'bNc' = 금형 분리 N이 만든 코어
  for (const k of ['target', 'body', 'ref', 'fbody']) add(f[k]);
  for (const k of ['tools', 'solids', 'holes', 'more']) if (Array.isArray(f[k])) f[k].forEach(add);
  if (f.type === 'place' && f.moves) Object.keys(f.moves).forEach(add);
  if (f.type === 'pattern' && f.src === 'feat' && Array.isArray(f.feats)) for (const x of f.feats) ids.add(+x);
  if (f.type === 'mate' && f.jlink) ids.add(+f.jlink); // 연동 관절은 앞 관절 뒤에
  return ids;
}
// 순서를 바꿨을 때 앞 피처에 기대는 피처가 그 앞으로 가는지 → 문구 (없으면 '')
function orderRefProblem(feats) {
  const pos = new Map(feats.map((f, i) => [f.id, i])), nm = f => featChipIn(f, state.features);
  for (const [i, f] of feats.entries()) for (const r of featRefs(f)) {
    if (r === f.id || !pos.has(r) || pos.get(r) < i) continue;
    const g = feats[pos.get(r)];
    return `앞 피처의 결과를 쓰는 피처는 그보다 앞에 둘 수 없습니다: ${nm(f)} → ${nm(g)}`;
  }
  return '';
}
function featChipIn(x, list) { let c = 0; for (const y of list) { if (y.type === x.type) c++; if (y.id === x.id) break; } return NAMES[x.type] + c; }
// 피처 순서·롤백 바꾸기: 앞 피처 참조 검사 → 새 순서로 계산해 보고, 예전에 멀쩡하던 피처에 오류가 나면 되돌림
function applyOrder(feats, roll) {
  if (editing) return '먼저 편집 중인 피처를 확인하거나 취소하세요';
  const msg = orderRefProblem(feats); if (msg) return msg;
  const before = JSON.stringify(state), ok = new Set(activeList().filter(f => !errors[f.id] && !f.suppressed).map(f => f.id));
  const names = new Map(state.features.map(f => [f.id, featChipIn(f, state.features)]));
  const save = { regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo }, lf = new Map(liveFace), ho = new Map(holderOf);
  state.features = feats; if (roll == null) delete state.roll; else setRoll(roll);
  let bad = null;
  try { buildModel(); bad = activeList().find(f => ok.has(f.id) && errors[f.id]); } catch (err) { bad = { id: -1, err: String(err && err.message || err) }; }
  if (bad) {
    const why = bad.err || errors[bad.id];
    state = JSON.parse(before);
    ({ regions, regionsByKey, bodies, errors, beforeIds, bodyCounter, draftTool, mateDraft, patMarks, pickGeom, pickSegs, draftEdges, draftFaces, memo } = save);
    liveFace.clear(); lf.forEach((v, k) => liveFace.set(k, v)); holderOf.clear(); ho.forEach((v, k) => holderOf.set(k, v));
    return `이 순서로는 오류가 나는 피처가 있습니다: ${names.get(bad.id) || ''} — ${why}`;
  }
  undoS.push(before); if (undoS.length > 100) undoS.shift(); redoS = [];
  persist(); regen(); return '';
}
// 피처 하나를 i번째 자리(롤백 막대를 뺀 피처 목록 기준)로. 막대 앞뒤를 건너면 막대 위치도 그대로 피처 수로 셈
function moveFeat(fid, to, keepActive = true) {
  const i = state.features.findIndex(f => f.id === fid); if (i < 0) return '없는 피처입니다';
  const feats = state.features.slice(), n = rollN(), [f] = feats.splice(i, 1);
  to = Math.max(0, Math.min(feats.length, Math.round(to))); feats.splice(to, 0, f);
  let roll = n; if (keepActive) { if (i < n && to >= n) roll = n - 1; if (i >= n && to < n) roll = n + 1; }
  if (to === i) return '';
  return applyOrder(feats, roll >= feats.length ? null : roll);
}
function rollTo(n) {
  if (editing) return '먼저 편집 중인 피처를 확인하거나 취소하세요';
  n = Math.max(0, Math.min(state.features.length, Math.round(n)));
  if (n === rollN()) return '';
  checkpoint(); setRoll(n); persist(); regen(); return '';
}
function regen() {
  buildModel();
  selSet = new Set([...selSet].filter(id => findBody(id))); if (selBody && !findBody(selBody)) selBody = [...selSet].pop() || null;
  dirty = false;
  if (clash && Object.entries(clash.geoms).some(([id, g]) => !findBody(id) || findBody(id).geom !== g)) clash = null;
  rebuildScene(); renderTimeline();
  if (editing) updateDlgStatus(); else renderPanel();
}
// 피처를 차례로 계산해 bodies·errors를 만듦 (장면은 건드리지 않음 — 설계 표 계산도 씀)
function buildModel() {
  const ents = D.entsFor ? D.entsFor(state.vars || {}) : D.getEnts(); // 구동 치수 값이 변수면 그 값으로 푼 스케치
  regions = sketchRegions(ents); regionsByKey = new Map(regions.map(r => [r.key, r]));
  bodies = []; errors = {}; beforeIds = {}; bodyCounter = 0; draftTool = null; mateDraft = null; scaleDraft = null; moldDraft = null; infillDraft = null; wrapDraft = null; threadDraft = null; flangeDraft = null; patMarks = []; pickGeom = null; pickSegs = []; draftEdges = []; draftFaces = [];
  // 바뀌지 않은 앞쪽 피처는 저장해 둔 결과를 다시 씀 (서명 = 스케치 + 이름 + 지금까지의 피처)
  let sig = hashStr(JSON.stringify(ents) + '|' + JSON.stringify(Object.entries(state.props).map(([k, v]) => [k, v && v.name])));
  const list = activeList(), nextMemo = [];
  list.forEach((f, i) => {
    beforeIds[f.id] = bodies.map(b => ({ id: b.id, name: b.name }));
    const isDraft = !!(editing && editing.feat === f);
    let fr = f, rerr = null; // 변수·수식 칸 계산 (서명에는 계산한 값이 들어가 변수를 바꾸면 다시 계산됨)
    try { fr = resolveFeat(f, true); } catch (err) { rerr = err.message; }
    sig = hashStr(sig + '|' + JSON.stringify(fr) + (rerr || '') + (isWP(fr.plane) ? '|' + wpSig(fr.plane) : '') + (fr.p3 ? '|' + p3Sig(fr.p3) : '')); // 작업 평면을 고치면 그 평면을 쓰는 피처부터 다시
    const m = memo[i];
    if (!isDraft && m && m.sig === sig) {
      bodies = m.bodies.map(b => ({ ...b })); bodyCounter = m.counter; if (m.err) errors[f.id] = m.err;
      nextMemo.push(m); return;
    }
    if (!f.suppressed) {
      const snap = bodies.map(b => ({ ...b }));
      try { if (rerr) throw new Error(rerr); runFeature(fr, ents, isDraft); }
      catch (err) { errors[f.id] = err && err.message ? err.message : String(err); bodies = snap; }
    }
    nextMemo.push(isDraft ? null : { sig, bodies: bodies.map(b => ({ ...b })), counter: bodyCounter, err: errors[f.id] });
  });
  memo = nextMemo;
  // 불리언마다 꿰매고도 남은 틈(구배·쉘 등이 바꾼 형상)은 피처를 다 계산한 뒤 바디마다 한 번 더. 편집 중에는 건너뛰고 확인 뒤에 꿰맴
  if (!editing) for (const b of bodies) b.geom = healedGeom(b.geom);
}

// ---------------------------------------------------------------- three.js 장면
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.localClippingEnabled = true;
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200000);
camera.up.set(0, 0, 1); camera.position.set(180, -260, 190);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false; controls.screenSpacePanning = true;
// 휠 클릭(가운데 버튼)으로 화면 회전, 오른쪽 끌기로 이동, 휠로 확대
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
renderer.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
controls.addEventListener('change', draw);
const hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.4); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(0.6, 0.4, 1); camera.add(key); scene.add(camera);
// 사실적 렌더링: 주변 환경 반사 + 그림자
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.visible = false; scene.add(sun, sun.target);
let envTex = null;
function envMap() { if (!envTex) { const pm = new THREE.PMREMGenerator(renderer); const room = new RoomEnvironment(); room.rotation.x = Math.PI / 2; room.updateMatrixWorld(true); envTex = pm.fromScene(room, 0.04).texture; pm.dispose(); } return envTex; }
const gBodies = new THREE.Group(), gSketch = new THREE.Group(), gMeasure = new THREE.Group(), gHelpers = new THREE.Group();
scene.add(gHelpers, gBodies, gSketch, gMeasure, gWP, gP3);
const clipPlane = new THREE.Plane(V3(0, 0, -1), 0);
let T = {};

function readTheme() {
  const cs = getComputedStyle(document.documentElement), g = k => cs.getPropertyValue('--' + k).trim();
  T = { canvas: g('canvas'), grid: g('grid-major'), gridMinor: g('grid'), accent: g('accent'), ink: g('ink'), muted: g('muted'), c1: g('c1'), c4: g('c4') };
  scene.background = new THREE.Color(T.canvas || '#ffffff');
  gHelpers.clear();
  const grid = new THREE.GridHelper(400, 40, T.grid, T.gridMinor); grid.rotation.x = Math.PI / 2; gHelpers.add(grid);
  const ax = (dir, col) => { const g = new THREE.BufferGeometry().setFromPoints([V3(0, 0, 0), dir.multiplyScalar(40)]); return new THREE.Line(g, new THREE.LineBasicMaterial({ color: col })); };
  gHelpers.add(ax(V3(1, 0, 0), '#d0453a'), ax(V3(0, 1, 0), '#3f9a4b'), ax(V3(0, 0, 1), '#3d72c8'));
}
function disposeGroup(g) { g.traverse(o => { if (o.geometry && !o.userData.keepGeom) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); }); g.clear(); }
function bodyColor(b, i) { const p = state.props[b.id]; return (p && p.color) || BODY_COLORS[i % BODY_COLORS.length]; }

function rebuildScene() {
  disposeGroup(gBodies); disposeGroup(gSketch);
  const clip = view.section ? [clipPlane] : [];
  if (view.section) { const n = { x: V3(-1, 0, 0), y: V3(0, -1, 0), z: V3(0, 0, -1) }[view.secAxis]; clipPlane.set(n, +view.secPos); }
  const xray = view.display === 'xray', wire = view.display === 'wire', real = view.display === 'render', dra = view.display === 'draft', thk = view.display === 'thick', prt = view.display === 'print', pro = prt ? viewPrOpts() : null;
  scene.environment = real ? envMap() : null; renderer.toneMapping = real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping; renderer.toneMappingExposure = real ? 1.2 : 1;
  hemi.intensity = real ? 0.35 : 1.4; key.intensity = real ? 1.1 : 2.2; sun.visible = real; gHelpers.visible = !real;
  const exo = explodeOffsets();
  bodies.forEach((b, i) => {
    if (state.props[b.id] && state.props[b.id].hidden) return;
    const sel = selSet.has(b.id), hole = !!(state.props[b.id] && state.props[b.id].hole), ex = exo.get(b.id) || V3();
    const common = { side: THREE.DoubleSide, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      emissive: sel ? new THREE.Color(T.accent) : new THREE.Color(0), emissiveIntensity: sel ? 0.28 : 0 }; // DoubleSide: 불리언 결과에 섞인 뒤집힌 조각 삼각형도 제대로 칠함
    let mat, geom = b.geom, own = false;
    const simPart = sim.open && sim.result && sim.show && sim.disp ? sim.result.parts.find(p => p.bid === b.id && p.geom === b.geom) : null;
    if (simPart && sim.result.topo) { // 위상 최적화: 원래 바디는 흐리게 (결과 형상은 simOverlays가 그림)
      const m = new THREE.Mesh(b.geom, new THREE.MeshStandardMaterial({ color: '#9aa6ae', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, clippingPlanes: clip }));
      m.userData = { bid: b.id, keepGeom: true, ex }; gBodies.add(m); return;
    }
    if (simPart && sim.disp.get(b.id)) {
      const m = new THREE.Mesh(sim.disp.get(b.id), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: clip }));
      m.userData = { bid: b.id, keepGeom: true, ex }; gBodies.add(m);
      const eg = new THREE.BufferGeometry(), ep = []; for (const [a, c] of edgeSegs(b.geom, 25)) ep.push(a.x, a.y, a.z, c.x, c.y, c.z);
      eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
      gBodies.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: T.muted, transparent: true, opacity: 0.35 })));
      return;
    }
    if (moldDraft && editing && editing.feat.type === 'mold' && (b.id === 'b' + editing.feat.id || b.id === 'b' + editing.feat.id + 'c')) mat = new THREE.MeshStandardMaterial({ ...common, color: bodyColor(b, i), roughness: 0.55, metalness: 0.08, transparent: true, opacity: 0.3, depthWrite: false }); // 금형 편집 중: 안쪽 바디가 보이게
    else if (infillDraft && editing && editing.feat.type === 'infill' && b.id === editing.feat.body) mat = new THREE.MeshStandardMaterial({ ...common, color: bodyColor(b, i), roughness: 0.55, metalness: 0.08, transparent: true, opacity: 0.25, depthWrite: false }); // 속 채움 편집 중: 안쪽 칸이 보이게
    else if (dra && !hole) { geom = draftGeom(b.geom); own = true; mat = new THREE.MeshLambertMaterial({ ...common, vertexColors: true }); }
    else if (thk && !hole) { geom = thickGeom(b.geom); own = true; mat = new THREE.MeshLambertMaterial({ ...common, vertexColors: true }); }
    else if (prt && !hole) { geom = printGeom(b.geom, pro); own = true; const pc = printClip(b, pro, ex); mat = new THREE.MeshLambertMaterial({ ...common, clippingPlanes: pc ? [pc, ...clip] : clip, vertexColors: true }); for (const o of printOverlay(b, pro, ex)) gBodies.add(o); }
    else if (real && !hole) {
      const p = state.props[b.id] || {}, ap = p.mat ? APPEAR[p.mat] : null;
      geom = smoothGeom(b.geom); own = true; common.envMapIntensity = ap && ap.m ? 1.35 : 1;
      mat = ap && ap.glass ? new THREE.MeshPhysicalMaterial({ ...common, color: ap.c, metalness: 0, roughness: 0.06, transmission: 1, thickness: 4, ior: 1.5, transparent: true })
        : new THREE.MeshStandardMaterial({ ...common, color: (ap && ap.c) || bodyColor(b, i), metalness: ap ? ap.m : 0.05, roughness: ap ? ap.r : 0.45 });
    } else mat = new THREE.MeshStandardMaterial({ ...common, color: hole ? '#8d979f' : bodyColor(b, i), roughness: 0.55, metalness: 0.08,
      transparent: xray || wire || hole, opacity: wire ? 0.06 : hole ? 0.32 : xray ? 0.35 : 1, depthWrite: !(xray || wire || hole) });
    const mesh = new THREE.Mesh(geom, mat); mesh.userData = { bid: b.id, keepGeom: !own, ex }; mesh.position.copy(ex);
    if (real) { mesh.castShadow = true; mesh.receiveShadow = true; }
    gBodies.add(mesh);
    if (view.display !== 'shaded' && !real) {
      const eg = new THREE.BufferGeometry(), ep = []; for (const [a, c] of edgeSegs(b.geom, 25)) ep.push(a.x, a.y, a.z, c.x, c.y, c.z);
      eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
      const pcE = prt && !hole ? printClip(b, pro, ex) : null, ls = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: sel ? T.accent : (wire || hole ? T.ink : '#1e272d'), clippingPlanes: pcE ? [pcE, ...clip] : clip, transparent: true, opacity: hole ? 0.45 : wire ? 0.9 : 0.75 }));
      ls.userData.bidE = b.id; ls.userData.ex = ex; ls.position.copy(ex); gBodies.add(ls);
    }
  });
  explodeLines(exo);
  if (moldDraft && editing && editing.feat.type === 'mold' && moldDraft.under.length && moldDraft.info.underCav + moldDraft.info.underCore) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(moldDraft.under, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#d0453a', transparent: true, opacity: 0.75, depthTest: false, side: THREE.DoubleSide })); m.applyMatrix4(moldDraft.m); m.renderOrder = 7; m.userData.mold = true; gBodies.add(m);
  }
  if (real) {
    const bx = sceneBox(), c = bx.getCenter(V3()), r = Math.max(20, bx.getSize(V3()).length());
    sun.position.set(c.x + r * 0.6, c.y - r * 0.9, c.z + r * 1.4); sun.target.position.copy(c);
    const sc = sun.shadow.camera; sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 0.1; sc.far = r * 4; sc.updateProjectionMatrix(); sun.shadow.bias = -0.0005; sun.shadow.normalBias = r * 0.002;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(r * 8, r * 8), new THREE.ShadowMaterial({ opacity: 0.22 }));
    ground.position.set(c.x, c.y, bx.min.z - 0.02); ground.receiveShadow = true; gBodies.add(ground);
  }
  if (sim.open) simOverlays();
  if (clash) { // 간섭: 겹친 부분(빨강 + 번호), 가까운 곳(주황 선 + 거리), 맞닿은 곳(초록 점)
    let sz = 4; for (const b of bodies) { b.geom.computeBoundingBox(); sz = Math.max(sz, b.geom.boundingBox.getSize(V3()).length() * 0.03); }
    sz = Math.min(sz, camera.position.distanceTo(controls.target) * 0.04);
    clash.pairs.forEach((p, i) => {
      const m = new THREE.Mesh(p.geom, new THREE.MeshBasicMaterial({ color: T.c1, transparent: true, opacity: 0.75, depthTest: false, side: THREE.DoubleSide }));
      m.userData.keepGeom = true; m.renderOrder = 8; gBodies.add(m);
      const sp = labelSprite(String(i + 1), T.c1, sz); sp.position.copy(p.c); gBodies.add(sp);
    });
    const dot = (q, col) => { const m = new THREE.Mesh(new THREE.SphereGeometry(sz * 0.12, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); m.position.copy(q); m.renderOrder = 9; gBodies.add(m); };
    for (const p of clash.near) {
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p.pa, p.pb]), new THREE.LineBasicMaterial({ color: '#e8891c', depthTest: false })); ln.renderOrder = 9; gBodies.add(ln);
      dot(p.pa, '#e8891c'); dot(p.pb, '#e8891c');
      const sp = labelSprite(`${fmtS(p.d)} mm`, '#e8891c', sz * 0.8); sp.position.copy(p.pa).add(p.pb).multiplyScalar(0.5); gBodies.add(sp);
    }
    for (const p of clash.contact) dot(p.p, '#3fa34d');
  }
  pickMesh = null; mateMeshes = [];
  if (editing && editing.feat.type === 'mate' && mateDraft) { // 맞춤: 바디마다 클릭용 메시(움직일 바디는 옮기기 전 형상에 행렬), 옮기기 전 자리는 흐리게, 고른 면·축은 화살표
    const md = mateDraft, f = rv(editing.feat), moved = !md.m.equals(new THREE.Matrix4());
    for (const b of bodies) {
      if (state.props[b.id] && state.props[b.id].hidden) continue;
      const own = b.id === md.mid, pm = new THREE.Mesh(own ? md.base : b.geom, new THREE.MeshBasicMaterial({ visible: false }));
      pm.userData = { keepGeom: true, mate: b.id }; if (own) pm.applyMatrix4(md.m); pm.updateMatrixWorld(true); gBodies.add(pm); mateMeshes.push(pm);
    }
    if (moved) { const gh = new THREE.Mesh(md.base, new THREE.MeshBasicMaterial({ color: T.muted || '#888', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })); gh.userData.keepGeom = true; gBodies.add(gh); }
    const bx = sceneBox(), len = Math.max(8, bx.getSize(V3()).length() * 0.12);
    const arrow = (a, g, m, col, nm) => { const L = mateLine(a); if (!L || !g) return; const q = mateRef(L, g), p = V3(q[0], q[1], q[2]), d = V3(q[3], q[4], q[5]).normalize(); if (m) { p.applyMatrix4(m); d.transformDirection(m); }
      const ah = new THREE.ArrowHelper(d, p, len, col, len * 0.25, len * 0.12); ah.traverse(o => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; } o.renderOrder = 12; }); gBodies.add(ah);
      const sp = labelSprite(nm, col, len * 0.16); sp.position.copy(p).addScaledVector(d, len * 1.15); gBodies.add(sp); };
    const rb = findBody(f.ref);
    arrow(f.fa, md.base, md.m, T.accent || '#e0115f', '①'); arrow(f.fb, rb && rb.id !== md.mid ? rb.geom : null, null, '#3d72c8', '②');
  }
  if (editing && pickGeom && (editing.feat.type === 'shell' || editing.feat.type === 'pushpull' || editing.feat.type === 'taper' || editing.feat.type === 'wrap' || editing.feat.type === 'cthread')) {
    pickMesh = new THREE.Mesh(pickGeom, new THREE.MeshBasicMaterial({ visible: false })); pickMesh.userData.keepGeom = true; gBodies.add(pickMesh);
    for (const pos of draftFaces) {
      if (!pos.length) continue; const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const m = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: T.accent, transparent: true, opacity: 0.45, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = 6; gBodies.add(m);
    }
  }
  if (editing && editing.feat.type === 'flange' && flangeDraft) { // 판금 옆 모서리 (고른 것 = 강조색)
    const sel = new Set((editing.feat.edges || []).map(q => q[0] + q[1]));
    for (const c of flangeCands()) {
      const on = sel.has(c.k + c.side), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([c.A, c.B]), new THREE.LineBasicMaterial({ color: on ? T.accent : '#3d72c8', depthTest: false, transparent: !on, opacity: on ? 1 : 0.7 }));
      l.renderOrder = 7; gBodies.add(l);
    }
  }
  if (editing && pickGeom && editing.feat.type === 'vent') { // 통풍구 영역 테두리 + 가운데 십자
    pickMesh = new THREE.Mesh(pickGeom, new THREE.MeshBasicMaterial({ visible: false })); pickMesh.userData.keepGeom = true; gBodies.add(pickMesh);
    const f = rv(editing.feat), sc = geomScale(pickGeom), ol = ventOutline(f), c = Math.max(ventR(f), 1) * 0.25;
    for (const q of holePts(f)) {
      const M = bossMatrix(q, f.ang), pts = ol.map(([x, y]) => V3(x, y, sc * 2e-4).applyMatrix4(M));
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 7; gBodies.add(l);
      const cr = [V3(-c, 0, 0), V3(c, 0, 0), V3(0, -c, 0), V3(0, c, 0)].map(v => v.applyMatrix4(M));
      const x = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cr), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); x.renderOrder = 7; gBodies.add(x);
    }
  }
  if (editing && pickGeom && (editing.feat.type === 'hole' || editing.feat.type === 'boss')) {
    pickMesh = new THREE.Mesh(pickGeom, new THREE.MeshBasicMaterial({ visible: false })); pickMesh.userData.keepGeom = true; gBodies.add(pickMesh);
    const f = rv(editing.feat), R0 = f.type === 'boss' ? bossR(f) : holeOuterR(f), R = R0 > 0 ? R0 : 1, sc = geomScale(pickGeom);
    for (const q of holePts(f)) {
      const M = holeMatrix(q), pts = [];
      for (let i = 0; i <= 64; i++) { const a = TAU * i / 64; pts.push(V3(R * Math.cos(a), R * Math.sin(a), sc * 2e-4).applyMatrix4(M)); }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 7; gBodies.add(l);
      const c = R * 0.35, cr = [V3(-c, 0, 0), V3(c, 0, 0), V3(0, -c, 0), V3(0, c, 0)].map(v => v.applyMatrix4(M));
      const x = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cr), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); x.renderOrder = 7; gBodies.add(x);
    }
  }
  pickLines = null;
  if (editing && pickGeom && editing.feat.type === 'pattern') { // 패턴 방향·축 모서리 고르기
    pickMesh = new THREE.Mesh(pickGeom, new THREE.MeshBasicMaterial({ visible: false })); pickMesh.userData.keepGeom = true; gBodies.add(pickMesh);
    const pos = []; for (const [a, b] of pickSegs) pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pickLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: T.c4, depthTest: false, transparent: true, opacity: 0.9 }));
    pickLines.renderOrder = 5; gBodies.add(pickLines);
    const f = editing.feat; pickGeom.computeBoundingBox(); const len = Math.max(10, pickGeom.boundingBox.getSize(V3()).length() * 0.6);
    for (const [k, nm] of (f.kind === 'circ' ? [['ae', '']] : [['e1', '①'], ['e2', '②']])) {
      const L = patLine(f[k]); if (!L) continue;
      const o = V3(L[0], L[1], L[2]), d = V3(L[3], L[4], L[5]).normalize(); if ((k === 'e1' && f.f1) || (k === 'e2' && f.f2)) d.negate();
      const a = f.kind === 'circ' ? o.clone().addScaledVector(d, -len) : o, b = o.clone().addScaledVector(d, len);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 7; gBodies.add(l);
      if (nm) { const sp = labelSprite(nm, T.accent, len * 0.08); sp.position.copy(b); gBodies.add(sp); }
    }
  }
  if (editing && pickGeom && (editing.feat.type === 'fillet3d' || editing.feat.type === 'chamfer3d')) {
    const pos = []; for (const [a, b] of pickSegs) pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pickLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: T.c4, depthTest: false, transparent: true, opacity: 0.9 }));
    pickLines.renderOrder = 5; gBodies.add(pickLines);
    for (const ed of draftEdges) {
      let p;
      if (ed.type === 'line') p = [ed.P0, ed.P1];
      else { const u = V3().subVectors(ed.M, ed.c); u.addScaledVector(ed.ax, -u.dot(ed.ax)).normalize(); const v = V3().crossVectors(ed.ax, u); p = []; for (let i = 0; i <= 96; i++) { const a = TAU * i / 96; p.push(ed.c.clone().addScaledVector(u, ed.R * Math.cos(a)).addScaledVector(v, ed.R * Math.sin(a))); } }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 6; gBodies.add(l);
      if (ed.vmarks) { // 가변 반지름: 자리마다 반지름 (시작 = 파랑)
        pickGeom.computeBoundingBox(); const sz = Math.min(Math.max(3, pickGeom.boundingBox.getSize(V3()).length() * 0.03), camera.position.distanceTo(controls.target) * 0.045);
        ed.vmarks.forEach((q, i) => { const sp = labelSprite('R' + (+q.r.toFixed(2)), i === 0 ? '#3d72c8' : T.accent, sz); sp.position.copy(q.p); gBodies.add(sp); });
      }
    }
  }
  if (draftTool) {
    const m = new THREE.Mesh(draftTool, new THREE.MeshBasicMaterial({ color: T.c1, transparent: true, opacity: 0.18, depthWrite: false }));
    m.userData.keepGeom = true; gBodies.add(m);
    gBodies.add(new THREE.LineSegments(new THREE.EdgesGeometry(draftTool, 25), new THREE.LineBasicMaterial({ color: T.c1 })));
  }
  // 스케치 (XY 평면)
  const picking = editing && PROFILED.includes(editing.feat.type), patPath = !!(editing && editing.feat.type === 'pattern' && editing.feat.kind === 'path');
  if (editing && editing.feat.type === 'pattern' && patMarks.length) { // 복사본 번호 (누르면 빼기·되살리기)
    let sz = 4; for (const b of bodies) { b.geom.computeBoundingBox(); sz = Math.max(sz, b.geom.boundingBox.getSize(V3()).length() * 0.035); }
    sz = Math.min(sz, camera.position.distanceTo(controls.target) * 0.05);
    for (const q of patMarks) { const sp = labelSprite(q.off ? `${q.num} ✕` : String(q.num), q.off ? '#8a8f98' : q.num === 1 ? '#3d72c8' : T.accent, sz); sp.position.copy(q.p); if (q.off) sp.material.opacity = 0.7; gBodies.add(sp); }
  }
  const SM = picking || patPath ? sketchM(rv(editing.feat)) : null; // 면에 스케치: 스케치를 그 면 위로 옮겨 보여 줌
  gSketch.matrixAutoUpdate = false; gSketch.matrix.identity();
  if (SM) gSketch.matrix.copy(SM).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.02));
  gSketch.updateMatrixWorld(true);
  if (view.sketch || picking || patPath) {
    const ents = D.getEnts(), segs = [];
    const addPoly = (pts, closed) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; segs.push(a.x, a.y, 0.02, b.x, b.y, 0.02); } };
    for (const e of ents) {
      if (D.layerVisible && !D.layerVisible(e)) continue;
      if (e.type === 'line') addPoly([e.a, e.b], false);
      else if (e.type === 'spline') addPoly(D.splinePts(e), e.closed && e.pts.length > 2);
      else if (e.type === 'rect') addPoly(rectPts(e), true);
      else if (e.type === 'pline') addPoly(D.plinePts(e), e.closed);
      else if (e.type === 'circle') addPoly(circlePts(e), true);
      else if (e.type === 'arc') addPoly(sampleArc(e), false);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const skl = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: SM ? T.ink : T.muted, transparent: true, opacity: picking || (patPath && SM) ? 0.9 : 0.6, depthTest: !SM }));
    if (SM) skl.renderOrder = 5; gSketch.add(skl);
    if (patPath) {
      const on = new Set((editing.feat.path || []).map(String)), ps = [];
      for (const c of pathCandidates(ents)) if (on.has(c.id)) for (let i = 0; i < c.pts.length - (c.closed ? 0 : 1); i++) { const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]; ps.push(a.x, a.y, 0.06, b.x, b.y, 0.06); }
      if (ps.length) { const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); const pl = new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); pl.renderOrder = 6; gSketch.add(pl); }
    }
    if (picking) {
      const chosen = new Set(editing.feat.profiles);
      if (!pathOnly(editing.feat.type)) regions.forEach(r => {
        const on = chosen.has(r.key);
        const m = new THREE.Mesh(new THREE.ShapeGeometry(regionShape(r), 1), new THREE.MeshBasicMaterial({ color: on ? T.accent : T.c4, transparent: true, opacity: on ? 0.45 : 0.12, side: THREE.DoubleSide, depthWrite: false, depthTest: !SM }));
        m.position.z = 0.03; m.userData.region = r.key; if (SM) m.renderOrder = 4; gSketch.add(m);
      });
      if ((editing.feat.type === 'sweep' && !editing.feat.p3) || editing.feat.type === 'loft' || pathOnly(editing.feat.type)) {
        const ef = editing.feat, on = new Set((ef.type === 'loft' ? [...(ef.spine || []), ...(ef.guide || [])] : ef.path || []).map(String)), ps = [];
        for (const c of pathCandidates(ents)) if (on.has(c.id)) for (let i = 0; i < c.pts.length - (c.closed ? 0 : 1); i++) { const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length]; ps.push(a.x, a.y, 0.06, b.x, b.y, 0.06); }
        if (ps.length) { const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); const pl = new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); pl.renderOrder = 6; gSketch.add(pl); }
      }
      if (editing.feat.type === 'revolve') {
        try { const a = axisOf(editing.feat, ents); const L = 400; const g = new THREE.BufferGeometry().setFromPoints([V3(a.o.x - a.d.x * L, a.o.y - a.d.y * L, 0.05), V3(a.o.x + a.d.x * L, a.o.y + a.d.y * L, 0.05)]);
          const ln = new THREE.Line(g, new THREE.LineDashedMaterial({ color: T.accent, dashSize: 4, gapSize: 3 })); ln.computeLineDistances(); gSketch.add(ln); } catch (_) {}
      }
    }
  }
  rebuildMeasure();
  rebuildWP();
  rebuildP3();
  rebuildRefImage();
  rebuildGizmo();
  rebuildWires();
  draw();
}
// 패턴 편집 중 화면 클릭: 번호 표시를 누르면 그 복사본을 빼거나 되살리고, 경로 패턴이면 스케치 선을 눌러 경로로 고름
function patternClick(e, r) {
  const f = editing.feat, px = e.clientX - r.left, py = e.clientY - r.top;
  let best = null;
  for (const q of patMarks) { const v = q.p.clone().project(camera); if (v.z > 1) continue; const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height, d = Math.hypot(sx - px, sy - py); if (d < 22 && (!best || d < best.d)) best = { d, num: q.num }; }
  if (best) {
    if (best.num === 1) { flash('1번은 원본이라 뺄 수 없습니다'); return; }
    let sk; try { sk = parseSkip(f.skip); } catch (_) { sk = new Set(); }
    sk.has(best.num) ? sk.delete(best.num) : sk.add(best.num);
    f.skip = [...sk].sort((a, b) => a - b).join(', '); regen(); renderDialog(); return;
  }
  if (pickLines && ((f.kind === 'rect' && f.dsrc === 'edge') || (f.kind === 'circ' && f.axis === 'edge'))) {
    ray.params.Line.threshold = camera.position.distanceTo(controls.target) * 0.012;
    let hit = ray.intersectObject(pickLines, false)[0], L, byFace = false;
    const fh = pickMesh && ray.intersectObject(pickMesh, false)[0];
    if (hit && fh && hit.distance > fh.distance + ray.params.Line.threshold * 3) hit = null; // 면 뒤에 가려진 모서리는 무시
    if (hit) {
      const arr = pickLines.geometry.attributes.position.array, i = hit.index * 3;
      let ed; try { ed = resolveEdge(pickGeom, pickSegs, [(arr[i] + arr[i + 3]) / 2, (arr[i + 1] + arr[i + 4]) / 2, (arr[i + 2] + arr[i + 5]) / 2], geomScale(pickGeom)); } catch (err) { flash(err.message); return; }
      if (!ed) return;
      if (ed.type !== 'line' && f.kind === 'rect') { flash('원형 모서리는 방향이 될 수 없습니다 — 직선 모서리나 평평한 면을 고르세요'); return; }
      L = (ed.type === 'line' ? [ed.P0.x, ed.P0.y, ed.P0.z, ed.e.x, ed.e.y, ed.e.z] : [ed.c.x, ed.c.y, ed.c.z, ed.ax.x, ed.ax.y, ed.ax.z]).map(v => +v.toFixed(5));
    } else { // 모서리가 아니면 면: 평평한 면 = 법선 방향(원형 배열은 면 가운데를 지나는 법선), 원통 면 = 그 원통의 축
      if (!fh) return;
      L = patFaceLine(pickGeom, fh, f.kind === 'circ'); if (typeof L === 'string') { flash(L); return; }
      byFace = true; // 직사각형 방향: 같은 평면이면 같은 면 (원형 축은 면 가운데·원통 축이라 선처럼 비교)
    }
    const same = k => { const A = patLine(f[k]); if (!A) return false; const d = V3(A[3], A[4], A[5]).normalize(), e = V3(L[3], L[4], L[5]).normalize(); if (Math.abs(d.dot(e)) < 0.99999) return false; const w = V3(L[0] - A[0], L[1] - A[1], L[2] - A[2]), tol = Math.max(1e-3, geomScale(pickGeom) * 1e-5); if (byFace && f.kind !== 'circ') return Math.abs(w.dot(d)) < tol; return w.addScaledVector(d, -w.dot(d)).length() < tol; };
    if (f.kind === 'circ') f.ae = same('ae') ? null : L;
    else if (same('e1')) f.e1 = null;
    else if (same('e2')) f.e2 = null;
    else if (!patLine(f.e1)) f.e1 = L;
    else if (!patLine(f.e2)) f.e2 = L;
    else { flash('방향 1·2를 이미 골랐습니다 — ✕로 하나를 뺀 뒤 다시 고르세요'); return; }
    regen(); renderDialog(); return;
  }
  if (f.kind !== 'path') return;
  if (f.plane === 'FACE' && !faceMatrix(f)) { pickSketchFace(f); return; } // 면 위 경로: 먼저 면을 고름
  const SM = sketchM(f), hp = ray.ray.intersectPlane(SM ? new THREE.Plane(V3(0, 0, 1), 0).applyMatrix4(SM) : new THREE.Plane(V3(0, 0, 1), 0), V3()); if (!hp) return;
  const tol = camera.position.distanceTo(hp) * 0.012; if (SM) hp.applyMatrix4(SM.clone().invert());
  const q = V3(hp.x, hp.y, 0); let pick = null;
  for (const c of pathCandidates(D.getEnts())) for (let i = 0; i < c.pts.length - (c.closed ? 0 : 1); i++) {
    const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length], d = new THREE.Line3(V3(a.x, a.y, 0), V3(b.x, b.y, 0)).closestPointToPoint(q, true, V3()).distanceTo(q);
    if (d < tol && (!pick || d < pick.d)) pick = { d, id: c.id };
  }
  if (!pick) return;
  const s = new Set((f.path || []).map(String)); s.has(pick.id) ? s.delete(pick.id) : s.add(pick.id); f.path = [...s]; regen();
}
// 참고 이미지 (스케치 바닥에 깐 그림)를 3D 바닥에도 보여 줌
const gRef = new THREE.Group(); scene.add(gRef); let refTex = null, refSrc = '';
function rebuildRefImage() {
  disposeGroup(gRef);
  const im = D.getRefImage && D.getRefImage();
  if (!im || !im.show || !view.sketch || !im.h) { draw(); return; }
  if (refSrc !== im.src) { if (refTex) refTex.dispose(); refTex = new THREE.TextureLoader().load(im.src, draw); refTex.colorSpace = THREE.SRGBColorSpace; refSrc = im.src; }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(im.w, im.h), new THREE.MeshBasicMaterial({ map: refTex, transparent: true, opacity: im.op, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(im.x + im.w / 2, im.y + im.h / 2, 0.01); m.renderOrder = -1; gRef.add(m);
}
// 크기 조절(흰 상자) · 회전(고리) 손잡이
const gGizmo = new THREE.Group(); scene.add(gGizmo);
const AXC = ['#d0453a', '#3f9a4b', '#3d72c8'];
function rebuildGizmo() {
  disposeGroup(gGizmo);
  if (editing || measure.on || proj.on || cam.on || wpPick || p3Pick || placing || selSet.size !== 1 || gizmoDrag || view.explode > 0 || sim.open) return;
  const b = findBody(selBody); if (!b || (state.props[b.id] && state.props[b.id].hidden)) return;
  b.geom.computeBoundingBox();
  const bb = b.geom.boundingBox, c = bb.getCenter(V3()), sz = bb.getSize(V3()), d = Math.max(sz.x, sz.y, sz.z, 1), hs = Math.max(0.8, d * 0.04);
  const box = new THREE.BoxGeometry(hs, hs, hs), boxE = new THREE.EdgesGeometry(box);
  const handle = (pos, data, fill) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: fill || '#ffffff', depthTest: false })); m.position.copy(pos); m.renderOrder = 30; m.userData = { handle: data, keepGeom: true }; gGizmo.add(m);
    const e = new THREE.LineSegments(boxE, new THREE.LineBasicMaterial({ color: '#1e272d', depthTest: false })); e.position.copy(pos); e.renderOrder = 31; e.userData.keepGeom = true; gGizmo.add(e);
  };
  const z0 = bb.min.z;
  handle(V3(bb.max.x, c.y, z0), { kind: 'size', axes: [[0, 1]] }); handle(V3(bb.min.x, c.y, z0), { kind: 'size', axes: [[0, -1]] });
  handle(V3(c.x, bb.max.y, z0), { kind: 'size', axes: [[1, 1]] }); handle(V3(c.x, bb.min.y, z0), { kind: 'size', axes: [[1, -1]] });
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) handle(V3(sx > 0 ? bb.max.x : bb.min.x, sy > 0 ? bb.max.y : bb.min.y, z0), { kind: 'size', axes: [[0, sx], [1, sy]] });
  handle(V3(c.x, c.y, bb.max.z + hs * 1.2), { kind: 'size', axes: [[2, 1]] }, T.accent);
  const ring = (ax, R) => {
    const vis = new THREE.Mesh(new THREE.TorusGeometry(R, hs * 0.1, 6, 128), new THREE.MeshBasicMaterial({ color: AXC[ax], depthTest: false, transparent: true, opacity: 0.85 }));
    const pick = new THREE.Mesh(new THREE.TorusGeometry(R, hs * 0.5, 6, 64), new THREE.MeshBasicMaterial({ visible: false }));
    for (const m of [vis, pick]) { if (ax === 0) m.rotation.y = Math.PI / 2; if (ax === 1) m.rotation.x = Math.PI / 2; m.position.copy(c); m.renderOrder = 29; gGizmo.add(m); }
    pick.userData.handle = { kind: 'rot', ax };
  };
  ring(2, Math.hypot(sz.x, sz.y) / 2 + hs * 2); ring(0, Math.hypot(sz.y, sz.z) / 2 + hs * 3); ring(1, Math.hypot(sz.x, sz.z) / 2 + hs * 4);
}
let gizmoDrag = null;
function lineParam(o, dir) {
  // 카메라 광선과 (점 o, 방향 dir) 직선 사이 가장 가까운 점의 직선 위 매개변수
  const r = ray.ray, w0 = V3().subVectors(r.origin, o), b = r.direction.dot(dir), d = r.direction.dot(w0), e = dir.dot(w0), den = 1 - b * b;
  return Math.abs(den) < 1e-9 ? null : (e - b * d) / den;
}
function gizmoStart(e, hit) {
  const h = hit.object.userData.handle, b = findBody(selBody); if (!b) return false;
  b.geom.computeBoundingBox(); const bb = b.geom.boundingBox.clone(), c = bb.getCenter(V3()), sz = bb.getSize(V3());
  const g = { h, bid: b.id, bb, c, sz, M: new THREE.Matrix4() };
  if (h.kind === 'size') {
    if (h.axes.length === 1) { const ax = h.axes[0][0], dir = V3(ax === 0 ? 1 : 0, ax === 1 ? 1 : 0, ax === 2 ? 1 : 0); g.o = hit.object.position.clone(); g.dir = dir; g.p0 = lineParam(g.o, dir); }
    else { g.plane = new THREE.Plane(V3(0, 0, 1), -bb.min.z); g.q0 = ray.ray.intersectPlane(g.plane, V3()); }
  } else {
    const n = V3(h.ax === 0 ? 1 : 0, h.ax === 1 ? 1 : 0, h.ax === 2 ? 1 : 0); g.n = n; g.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, c);
    g.u = V3(h.ax === 0 ? 0 : 1, h.ax === 0 ? 1 : 0, 0); if (h.ax === 2) g.u.set(1, 0, 0); g.v = V3().crossVectors(n, g.u);
    const q = ray.ray.intersectPlane(g.plane, V3()); if (!q) return false; q.sub(c); g.a0 = Math.atan2(q.dot(g.v), q.dot(g.u));
  }
  gizmoDrag = g; controls.enabled = false; gGizmo.visible = false; return true;
}
function gizmoMove(e) {
  const g = gizmoDrag; setNdc(e);
  const sn = v => Math.max(view.snap, Math.round(v / view.snap) * view.snap), bb = g.bb;
  if (g.h.kind === 'size') {
    const k = [1, 1, 1], anc = [g.c.x, g.c.y, bb.min.z];
    if (g.h.axes.length === 1) {
      const p = lineParam(g.o, g.dir); if (p === null || g.p0 === null) return;
      const [ax, sign] = g.h.axes[0], s0 = g.sz.getComponent(ax) || 1, ns = sn(s0 + (p - g.p0));
      k[ax] = ns / s0; anc[ax] = ax === 2 ? bb.min.z : sign > 0 ? bb.min.getComponent(ax) : bb.max.getComponent(ax);
    } else {
      const q = ray.ray.intersectPlane(g.plane, V3()); if (!q || !g.q0) return;
      for (const [ax, sign] of g.h.axes) { const s0 = g.sz.getComponent(ax) || 1; k[ax] = sn(s0 + sign * (q.getComponent(ax) - g.q0.getComponent(ax))) / s0; anc[ax] = sign > 0 ? bb.min.getComponent(ax) : bb.max.getComponent(ax); }
    }
    if (e.shiftKey) { const used = g.h.axes.map(a => a[0]), u = used.length === 1 ? k[used[0]] : Math.max(k[0], k[1]); k[0] = k[1] = k[2] = u; anc[2] = bb.min.z; for (let i = 0; i < 2; i++) if (!used.includes(i)) anc[i] = i === 0 ? g.c.x : g.c.y; }
    const A = V3(...anc);
    g.M = new THREE.Matrix4().makeTranslation(A.x, A.y, A.z).multiply(new THREE.Matrix4().makeScale(...k)).multiply(new THREE.Matrix4().makeTranslation(-A.x, -A.y, -A.z));
    flash(`크기 ${fmt(g.sz.x * k[0])} × ${fmt(g.sz.y * k[1])} × ${fmt(g.sz.z * k[2])} mm${e.shiftKey ? ' (비율 유지)' : ''}`);
  } else {
    const q = ray.ray.intersectPlane(g.plane, V3()); if (!q) return; q.sub(g.c);
    const step = (e.shiftKey ? 1 : 15) * DEG; let a = Math.atan2(q.dot(g.v), q.dot(g.u)) - g.a0; a = Math.round(a / step) * step;
    const c = g.c; g.M = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(g.n, a)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    flash(`${'XYZ'[g.h.ax]}축 회전 ${fmt(a / DEG)}°${e.shiftKey ? '' : ' (Shift: 1° 단위)'}`);
  }
  for (const o of gBodies.children) if (o.userData.bid === g.bid || o.userData.bidE === g.bid) { o.matrixAutoUpdate = false; o.matrix.copy(g.M); o.matrixWorldNeedsUpdate = true; }
  draw();
}
function gizmoEnd() {
  const g = gizmoDrag; gizmoDrag = null; controls.enabled = true; gGizmo.visible = true;
  if (!g.M.equals(new THREE.Matrix4())) addXform(g.bid, g.M); else rebuildScene();
}
function rebuildMeasure() {
  disposeGroup(gMeasure);
  for (const p of measure.pts) { const s = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: T.accent, depthTest: false })); s.position.copy(p); s.renderOrder = 10; s.scale.setScalar(sizeAt(p) * 0.008); gMeasure.add(s); }
  if (proj.on) { const pm = sectionPlaneMesh(); if (pm) gMeasure.add(pm); }
  if (cam.on) for (const l of camLines()) gMeasure.add(l);
  if (proj.on) for (const L of proj.hl) { const pts = proj.hlOpen ? L : [...L, L[0]], l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 10; gMeasure.add(l); }
  if (view.com && !editing && bodies.length) comMarker();
  if (!editing) thickMarker();
  if (measure.pts.length === 2) { const g = new THREE.BufferGeometry().setFromPoints(measure.pts); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 10; gMeasure.add(l); }
}
const sizeAt = p => camera.position.distanceTo(p);
// 무게중심 표시: 고른 바디(없으면 모든 솔리드)의 무게중심에 공 + 세 축 + "CG" 이름표, 주축은 옅은 선
function comMarker() {
  const list = massBodies(); if (!list.length) return; const r = massOf(list); if (!r.I) return;
  const sz = Math.max(4, sceneBox().getSize(V3()).length()), col = '#f0a020', c = r.c;
  const s = new THREE.Mesh(new THREE.SphereGeometry(sz * 0.012, 16, 12), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); s.position.copy(c); s.renderOrder = 12; s.userData.com = true; gMeasure.add(s);
  const L = sz * 0.06, pts = [];
  for (const e of r.ax) { const d = V3(...e).normalize(); pts.push(c.clone().addScaledVector(d, -L), c.clone().addScaledVector(d, L)); }
  const ln = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, depthTest: false })); ln.renderOrder = 12; gMeasure.add(ln);
  const sp = labelSprite('CG', col, sz * 0.03); sp.position.copy(c).add(V3(0, 0, sz * 0.04)); gMeasure.add(sp);
}
let raf = 0;
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (document.body.dataset.workspace === '3d') renderer.render(scene, camera); }); }
function resize() { const r = host.getBoundingClientRect(); if (!r.width || !r.height) return; renderer.setSize(r.width, r.height); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); draw(); }
new ResizeObserver(resize).observe(host);

function sceneBox() {
  const box = new THREE.Box3();
  bodies.forEach(b => { if (!(state.props[b.id] && state.props[b.id].hidden)) { b.geom.computeBoundingBox(); box.union(b.geom.boundingBox); } });
  if (box.isEmpty()) { for (const r of regions) for (const p of r.outer) box.expandByPoint(V3(p.x, p.y, 0)); }
  if (box.isEmpty()) box.set(V3(-50, -50, 0), V3(50, 50, 30));
  return box;
}
function setView(dir) {
  const box = sceneBox(), c = box.getCenter(V3(0, 0, 0)), r = Math.max(10, box.getSize(V3(0, 0, 0)).length() / 2);
  const dist = r / Math.sin(camera.fov * DEG / 2) * 1.1;
  const v = (dir || camera.position.clone().sub(controls.target)).clone().normalize();
  camera.position.copy(c).addScaledVector(v, dist); controls.target.copy(c); camera.near = dist / 200; camera.far = dist * 50; camera.updateProjectionMatrix(); controls.update(); draw();
}
const VIEWS = { top: V3(0, -0.0001, 1), front: V3(0, -1, 0), right: V3(1, 0, 0), iso: V3(1, -1.2, 0.9) };

// ---------------------------------------------------------------- 물리 속성
function massProps(g) {
  const a = g.attributes.position.array; let V = 0, A = 0, cx = 0, cy = 0, cz = 0;
  const p = V3(), q = V3(), r = V3(), t = V3();
  for (let i = 0; i < a.length; i += 9) {
    p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
    const v = p.dot(t.copy(q).cross(r)) / 6; V += v; cx += v * (p.x + q.x + r.x) / 4; cy += v * (p.y + q.y + r.y) / 4; cz += v * (p.z + q.z + r.z) / 4;
    A += t.subVectors(q, p).cross(V3().subVectors(r, p)).length() / 2;
  }
  g.computeBoundingBox();
  return { V, A, c: Math.abs(V) > 1e-12 ? V3(cx / V, cy / V, cz / V) : V3(), bb: g.boundingBox };
}
// 기준점 o에서 본 부피·1차·2차 모멘트 (삼각형마다 원점 사면체 적분)
function volMoments(g, o) {
  const a = g.attributes.position.array, r = { V: 0, x: 0, y: 0, z: 0, xx: 0, yy: 0, zz: 0, xy: 0, yz: 0, xz: 0 };
  for (let i = 0; i < a.length; i += 9) {
    const ax = a[i] - o.x, ay = a[i + 1] - o.y, az = a[i + 2] - o.z, bx = a[i + 3] - o.x, by = a[i + 4] - o.y, bz = a[i + 5] - o.z, cx = a[i + 6] - o.x, cy = a[i + 7] - o.y, cz = a[i + 8] - o.z;
    const v = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6; if (!v) continue;
    r.V += v; r.x += v * (ax + bx + cx) / 4; r.y += v * (ay + by + cy) / 4; r.z += v * (az + bz + cz) / 4;
    r.xx += v / 10 * (ax * ax + bx * bx + cx * cx + ax * bx + ax * cx + bx * cx); r.yy += v / 10 * (ay * ay + by * by + cy * cy + ay * by + ay * cy + by * cy); r.zz += v / 10 * (az * az + bz * bz + cz * cz + az * bz + az * cz + bz * cz);
    r.xy += v / 20 * (2 * (ax * ay + bx * by + cx * cy) + ax * by + ay * bx + ax * cy + ay * cx + bx * cy + by * cx);
    r.yz += v / 20 * (2 * (ay * az + by * bz + cy * cz) + ay * bz + az * by + ay * cz + az * cy + by * cz + bz * cy);
    r.xz += v / 20 * (2 * (ax * az + bx * bz + cx * cz) + ax * bz + az * bx + ax * cz + az * cx + bx * cz + bz * cx);
  }
  return r;
}
// 3×3 대칭 행렬 고유값·고유벡터 (Jacobi) → 작은 값부터 {vals, vecs(열 = 축)}
function eigSym3(M) {
  const A = M.map(r => r.slice()), Vv = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = Math.abs(A[0][1]) + Math.abs(A[0][2]) + Math.abs(A[1][2]), sc = Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2]);
    if (off <= 1e-15 * Math.max(sc, 1e-300)) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - sn * akq; A[k][q] = sn * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - sn * aqk; A[q][k] = sn * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = Vv[k][p], vkq = Vv[k][q]; Vv[k][p] = c * vkp - sn * vkq; Vv[k][q] = sn * vkp + c * vkq; }
    }
  }
  return [0, 1, 2].map(i => ({ v: A[i][i], e: [Vv[0][i], Vv[1][i], Vv[2][i]] })).sort((a, b) => a.v - b.v).reduce((o, x) => (o.vals.push(x.v), o.vecs.push(x.e), o), { vals: [], vecs: [] });
}
// 바디 목록의 질량 특성: m(g)·V(mm³)·c(무게중심)·I(무게중심 기준 관성 모멘트 kg·mm²)·P(관성 곱 ∫xy dm, kg·mm²)·pr(주 관성 모멘트)·ax(주축)
function massOf(list) {
  const box = new THREE.Box3(); for (const b of list) { b.geom.computeBoundingBox(); box.union(b.geom.boundingBox); }
  const o = box.isEmpty() ? V3() : box.getCenter(V3()), S = { m: 0, x: 0, y: 0, z: 0, xx: 0, yy: 0, zz: 0, xy: 0, yz: 0, xz: 0 }; let V = 0;
  for (const b of list) { const r = volMoments(b.geom, o), rho = matOf(b)[2] / 1000; V += r.V; S.m += rho * r.V; for (const k of ['x', 'y', 'z', 'xx', 'yy', 'zz', 'xy', 'yz', 'xz']) S[k] += rho * r[k]; }
  const m = S.m; if (!(m > 1e-12)) return { m: 0, V, n: list.length, c: o, I: null };
  const cx = S.x / m, cy = S.y / m, cz = S.z / m, k = 1e-3;   // g·mm² → kg·mm²
  const sxx = S.xx - m * cx * cx, syy = S.yy - m * cy * cy, szz = S.zz - m * cz * cz, sxy = S.xy - m * cx * cy, syz = S.yz - m * cy * cz, sxz = S.xz - m * cx * cz;
  const I = { xx: (syy + szz) * k, yy: (sxx + szz) * k, zz: (sxx + syy) * k }, P = { xy: sxy * k, yz: syz * k, xz: sxz * k };
  const tol = 1e-5 * Math.max(I.xx, I.yy, I.zz); for (const q of ['xy', 'yz', 'xz']) if (Math.abs(P[q]) < tol) P[q] = 0;   // 메시 잡음
  const e = eigSym3([[I.xx, -P.xy, -P.xz], [-P.xy, I.yy, -P.yz], [-P.xz, -P.yz, I.zz]]);
  return { m, V, n: list.length, c: V3(cx + o.x, cy + o.y, cz + o.z), I, P, pr: e.vals, ax: e.vecs };
}
// 유효 숫자 4자리 (큰 값은 소수 2자리)
const fmtS = v => { if (!isFinite(v)) return '—'; const a = Math.abs(v); if (a < 1e-9) return '0'; if (a >= 1000) return fmt(v); return String(+v.toPrecision(4)); };
const fmtMass = m => m >= 1000 ? `${fmtS(m / 1000)} kg` : `${fmtS(m)} g`;
const massBodies = () => { const sel = [...selSet].map(findBody).filter(Boolean); return sel.length ? (sel.length === 1 ? sel : sel.filter(b => !isHole(b))) : bodies.filter(b => !isHole(b)); };
function massDL(r) {
  if (!r.I) return '<dt>질량</dt><dd>0 g</dd>';
  return `<dt>질량</dt><dd>${fmtMass(r.m)}</dd><dt>무게중심</dt><dd>${fmt(r.c.x)}, ${fmt(r.c.y)}, ${fmt(r.c.z)}</dd>
    <dt>관성 모멘트</dt><dd translate="no">Ixx ${fmtS(r.I.xx)} · Iyy ${fmtS(r.I.yy)} · Izz ${fmtS(r.I.zz)}</dd><dt>관성 곱</dt><dd translate="no">Pxy ${fmtS(r.P.xy)} · Pyz ${fmtS(r.P.yz)} · Pxz ${fmtS(r.P.xz)}</dd>
    <dt>주 관성 모멘트</dt><dd translate="no">${r.pr.map(fmtS).join(' · ')}</dd>`;
}
const comChk = () => `<label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="comShow" ${view.com ? 'checked' : ''}> 무게중심 표시 (화면)</label>`;
const MASS_HINT = '<p class="hint" style="margin-top:4px">관성 단위 kg·mm², 무게중심 기준 · 관성 곱 Pxy = ∫xy dm</p>';

// ---------------------------------------------------------------- 패널
function bodiesBefore(f) { return beforeIds[f.id] || bodies.map(b => ({ id: b.id, name: b.name })); }
function opts(list, cur) { return list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join(''); }
const OPLIST = [['new', '새 바디'], ['join', '결합 (더하기)'], ['cut', '잘라내기 (빼기)'], ['intersect', '교차 (겹친 부분만)']];
function fieldDefs(f) {
  const N = (k, l) => ({ k, l, t: 'num' }), S = (k, l, list) => ({ k, l, t: 'sel', list });
  const opTarget = [S('op', '작업', OPLIST), ...(f.op !== 'new' ? [{ k: 'target', l: '대상 바디', t: 'body' }] : [])];
  const pos = [N('x', '위치 X'), N('y', '위치 Y'), N('z', '위치 Z')];
  const planes = Object.entries(PLANE_LABEL), planesF = [...planes, ...wpPlaneOpts(f.plane), ['FACE', '바디 면 (화면에서 클릭)']];
  const pl = lab => [S('plane', lab, planesF), ...(f.plane === 'FACE' ? [{ k: 'face', t: 'facepick' }, S('forg', '스케치 원점', [['proj', '전체 원점을 면에 투영'], ['pick', '고른 점']]), N('frot', '스케치 회전°'), { k: 'ffollow', l: '바디가 바뀌면 면 따라가기', t: 'chk', rr: 1 }] : []), N('offset', f.plane === 'FACE' ? '면에서 띄우기' : '평면 간격')];
  switch (f.type) {
    case 'extrude': return [{ k: 'profiles', t: 'profiles' }, ...pl('스케치 평면'), N('distance', '거리'), S('dir', '방향', [['one', '한 방향 (음수면 반대)'], ['sym', '대칭 (양쪽)']]), ...opTarget];
    case 'revolve': {
      const lines = D.getEnts().filter(e => e.type === 'line').map(e => ['L' + e.id, `선 #${e.id}`]);
      return [{ k: 'profiles', t: 'profiles' }, S('axis', '회전축', [['X', '스케치 X축'], ['Y', '스케치 Y축'], ...lines]), N('angle', '각도°'), ...pl('스케치 평면'), ...opTarget];
    }
    case 'sweep': return [{ k: 'profiles', t: 'profiles' }, ...(f.p3 || (state.paths3 || []).length ? [S('p3', '경로', [['', '스케치 선'], ...p3Opts(f.p3)])] : []), ...(f.p3 ? [] : [{ k: 'path', t: 'path' }, ...pl('경로 평면')]), S('anchor', '프로파일 기준점', [['center', '프로파일 중심'], ['origin', '스케치 원점']]), N('twist', '비틀림°'), N('scale', '끝 배율'), ...opTarget];
    case 'rib': return [{ k: 'path', t: 'path' }, ...pl('스케치 평면'), N('thick', '두께'), S('mode', '두께 방향', [['para', '스케치 평면에 수직 (거셋)'], ['norm', '스케치 평면 안 (벽)']]),
      S('side', '채울 쪽', f.mode === 'norm' ? [['auto', '자동 (바디가 있는 쪽)'], ['pos', '평면 법선 쪽 (+)'], ['neg', '법선 반대쪽 (−)']] : [['auto', '자동 (바디가 있는 쪽)'], ['pos', '선의 왼쪽 (시작→끝 기준)'], ['neg', '선의 오른쪽']]), { k: 'target', l: '대상 바디', t: 'body' }];
    case 'loft': return [{ k: 'profiles', t: 'profiles' }, ...pl('스케치 평면'), ...((f.spine || []).length ? [] : [N('height', '단면 간격')]), { k: 'spine', t: 'path' }, { k: 'guide', t: 'path' }, ...((f.guide || []).length ? [S('gaxis', '가이드가 바꿀 폭', [['xy', '고르게 (X·Y 함께)'], ['x', '스케치 X 폭만'], ['y', '스케치 Y 폭만']]), { k: 'gflip', l: '가이드 반대로', t: 'chk', rr: 1 }] : []), { k: 'loftinfo', t: 'loftinfo' }, ...opTarget];
    case 'frame': return [{ k: 'path', t: 'path' }, ...pl('스케치 평면'), S('sec', '부재 단면', FRAME_SECS), N('sw', f.sec === 'pipe' ? '바깥지름' : '단면 폭'), ...(f.sec === 'pipe' ? [] : [N('sh', '단면 높이')]), ...(f.sec === 'flat' ? [] : [N('st', '벽 두께')]), N('srot', '단면 돌리기°'), S('joint', '꺾인 곳 이음', FRAME_JOINTS), { k: 'frameinfo', t: 'frameinfo' }, ...opTarget];
    case 'sheet': return [{ k: 'path', t: 'path' }, ...pl('스케치 평면'), N('thick', '두께'), N('width', '판 폭'), N('br', '안쪽 굽힘 반지름'), N('kf', 'K 계수'), S('side', '두께 쪽', [['pos', '선의 왼쪽 (시작→끝 기준)'], ['neg', '선의 오른쪽'], ['mid', '선 가운데']]), S('dir', '폭 방향', [['one', '평면 법선 쪽 (+)'], ['sym', '대칭 (양쪽)']]), { k: 'sheetinfo', t: 'sheetinfo' }, ...opTarget];
    case 'box': return [N('w', '폭 X'), N('d', '깊이 Y'), N('h', '높이 Z'), ...pos, ...opTarget];
    case 'cylinder': return [N('r', '반지름'), N('h', '높이'), ...pos, ...opTarget];
    case 'sphere': return [N('r', '반지름'), ...pos, ...opTarget];
    case 'cone': return [N('r1', '아래 반지름'), N('r2', '위 반지름'), N('h', '높이'), ...pos, ...opTarget];
    case 'torus': return [N('R', '중심 반지름'), N('r', '관 반지름'), ...pos, ...opTarget];
    case 'wedge': return [N('w', '폭 X'), N('d', '깊이 Y'), N('h', '높이 Z'), ...pos, ...opTarget];
    case 'pyramid': return [N('w', '밑변'), N('h', '높이'), ...pos, ...opTarget];
    case 'tube': return [N('r', '바깥 반지름'), N('r2', '안쪽 반지름'), N('h', '높이'), ...pos, ...opTarget];
    case 'hemisphere': return [N('r', '반지름'), ...pos, ...opTarget];
    case 'bolt': return [N('d', '호칭 지름'), N('l', '길이 (머리 아래)'), N('s', '머리 폭 (맞변·지름)'), N('k', '머리 높이'), N('p', '피치'), { k: 'socket', l: '소켓 머리 (육각 구멍)', t: 'chk' }, { k: 'thread', l: '나사산 만들기', t: 'chk' }, { k: 'flip', l: '머리를 위로', t: 'chk' }, ...pos, ...opTarget];
    case 'nut': return [N('d', '호칭 지름'), N('s', '맞변 거리'), N('h', '높이'), N('p', '피치'), { k: 'thread', l: '나사산 만들기', t: 'chk' }, ...pos, ...opTarget];
    case 'washer': return [N('d', '안지름'), N('d2', '바깥지름'), N('h', '두께'), ...pos, ...opTarget];
    case 'pipe': return [S('p3', '경로', [...(f.p3 ? [] : [['', '고르지 않음']]), ...p3Opts(f.p3)]), N('d', '바깥지름'), N('t', '벽 두께 (0 = 속이 찬 봉)'), { k: 'pipeinfo', t: 'pipeinfo' }, ...opTarget];
    case 'coil': return [N('d', '코일 지름 (선 중심)'), N('wd', '선 지름'), N('p', '피치'), N('turns', '감은 수'), { k: 'left', l: '왼감기', t: 'chk' }, { k: 'sq', l: '사각 단면 선', t: 'chk' }, { k: 'closed', l: '끝 감김 닫기', t: 'chk', rr: 1 }, { k: 'ground', l: '양 끝 평평하게 (연삭)', t: 'chk', rr: 1 }, { k: 'coilinfo', t: 'coilinfo' }, ...pos, ...opTarget];
    case 'gear': return [N('m', '모듈'), N('n', '잇수'), N('h', '이 폭'), N('bore', '축 구멍 지름'), N('pa', '압력각°'), N('bl', '백래시'), N('rz', '돌리기°'), { k: 'gearinfo', t: 'gearinfo' }, ...pos, ...opTarget];
    case 'hgear': return [N('m', '모듈 (이 직각)'), N('n', '잇수'), N('h', '이 폭'), N('beta', '나선각°'), { k: 'left', l: '왼쪽 감기', t: 'chk' }, { k: 'dbl', l: '헤링본', t: 'chk' }, N('bore', '축 구멍 지름'), N('pa', '압력각°'), N('bl', '백래시'), N('rz', '돌리기°'), { k: 'gearinfo', t: 'gearinfo' }, ...pos, ...opTarget];
    case 'rack': return [N('m', '모듈'), N('n', '잇수'), N('h', '이 폭'), N('hb', '받침 두께'), N('pa', '압력각°'), N('beta', '나선각°'), { k: 'left', l: '왼쪽 감기', t: 'chk' }, N('bl', '백래시'), { k: 'gearinfo', t: 'gearinfo' }, ...pos, ...opTarget];
    case 'bevel': return [N('m', '모듈 (큰 쪽)'), N('n', '잇수'), N('n2', '짝 기어 잇수'), N('sig', '축 사이 각°'), N('h', '이 폭'), N('hb', '받침 높이'), N('bore', '축 구멍 지름'), N('pa', '압력각°'), N('bl', '백래시'), { k: 'pair', l: '짝 기어 자세', t: 'chk' }, N('rz', '돌리기°'), { k: 'gearinfo', t: 'gearinfo' }, ...pos, ...opTarget];
    case 'text3d': return [{ k: 'txt', l: '글자', t: 'txt', ph: 'Draftline', nt: 1 }, N('ch', '글자 높이 (대문자)'), N('h', '두께 (높이·깊이)'), S('font', '글꼴', TEXT_FONTS), { k: 'bold', l: '굵게', t: 'chk', rr: 1 }, S('align', '맞춤', TEXT_ALIGN), S('side', '글자가 보는 쪽', TEXT_SIDES), { k: 'sink', l: '안쪽으로 (새김: 위치에서 안으로)', t: 'chk', rr: 1 }, N('rz', '글자 회전°'), { k: 'textinfo', t: 'textinfo' }, ...pos, ...opTarget];
    case 'mesh': return [N('scale', '배율 (인치 파일이면 25.4)'), { k: 'yup', l: 'Y축이 위인 파일 (세워 놓기)', t: 'chk' }, { k: 'fill', l: '구멍 메우기 (열린 모서리 고리를 막음)', t: 'chk', rr: 1 }, N('keep', '남길 삼각형 % (줄이기)'), { k: 'meshinfo', t: 'meshinfo' }, ...pos, ...opTarget];
    case 'relief': return [N('width', '폭 (mm)'), N('base', '바닥 두께'), N('height', '최대 높이'), { k: 'invert', l: '어두운 곳을 높게', t: 'chk' }, ...pos, ...opTarget];
    case 'place': return [{ k: 'moves', t: 'moves' }];
    case 'copy': return [{ k: 'body', l: '원본 바디', t: 'body' }, N('dx', '간격 X'), N('dy', '간격 Y'), N('dz', '간격 Z')];
    case 'group': return [{ k: 'target', l: '기준 바디', t: 'body' }, { k: 'groupinfo', t: 'groupinfo' }];
    case 'boolean': return [{ k: 'target', l: '대상 바디', t: 'body' }, { k: 'tools', t: 'tools' }, S('op', '작업', OPLIST.slice(1)), { k: 'keep', l: '도구 바디 남기기', t: 'chk' }];
    case 'mate': return [{ k: 'body', l: '움직일 바디', t: 'body' }, { k: 'ref', l: '기준 바디', t: 'body' }, S('kind', '맞춤 종류', [['face', '면 맞붙이기 (마주 보게)'], ['align', '면 정렬 (같은 방향)'], ['axis', '축 맞춤 (동심)']]), { k: 'mated', t: 'mated' }, N('gap', f.kind === 'axis' ? '축 방향 이동' : '간격'), N('rot', '돌리기°'), { k: 'flip', l: '반대로', t: 'chk' }, S('joint', '관절', [['none', '없음 (고정)'], ['rev', '회전 관절 (돌리기°)'], ['slide', '직선 관절 (간격)']]), ...(f.joint && f.joint !== 'none' ? [N('jmin', f.joint === 'rev' ? '최소 각도°' : '최소 간격'), N('jmax', f.joint === 'rev' ? '최대 각도°' : '최대 간격'), S('jlink', '연동', [['', '없음 (직접 움직임)'], ...jointCands(f).map(g => [String(g.id), `${featChip(g)} · ${g.joint === 'rev' ? '회전 관절' : '직선 관절'}`])]), ...(f.jlink ? [N('jratio', '연동 비율'), N('joff', '더할 값')] : [])] : []), { k: 'mateinfo', t: 'mateinfo' }];
    case 'move': return [{ k: 'body', l: '바디', t: 'body' }, N('dx', '이동 X'), N('dy', '이동 Y'), N('dz', '이동 Z'), N('rx', '회전 X°'), N('ry', '회전 Y°'), N('rz', '회전 Z°')];
    case 'pattern': return [S('src', '복사할 것', [['body', '바디'], ['feat', '피처 (구멍·밀기·당기기)']]), ...(f.src === 'feat' ? [{ k: 'feats', t: 'patfeats' }] : [{ k: 'body', l: '바디', t: 'body' }]), S('kind', '종류', [['rect', '직사각형 배열'], ['circ', '원형 배열 (축 둘레)'], ['path', '경로를 따라']]),
      ...(f.kind === 'rect' ? [S('dsrc', '방향', [['axes', 'X·Y·Z 축'], ['edge', '바디 모서리·면 (화면에서 클릭)']]), ...(f.dsrc === 'edge'
          ? [{ k: 'pated', t: 'pated' }, N('nx', '방향 1 개수'), N('dx', '방향 1 간격'), { k: 'f1', l: '방향 1 뒤집기', t: 'chk' }, N('ny', '방향 2 개수'), N('dy', '방향 2 간격'), { k: 'f2', l: '방향 2 뒤집기', t: 'chk' }, N('nz', '방향 3 개수'), N('dz', '방향 3 간격')]
          : [N('nx', 'X 개수'), N('dx', 'X 간격'), N('ny', 'Y 개수'), N('dy', 'Y 간격'), N('nz', 'Z 개수'), N('dz', 'Z 간격')])]
        : f.kind === 'circ' ? [N('n', '개수'), N('angle', '전체 각도°'), S('axis', '회전축', [['z', 'Z축'], ['x', 'X축'], ['y', 'Y축'], ['custom', '방향 직접 입력'], ['edge', '바디 모서리·면 (화면에서 클릭)']]), ...(f.axis === 'edge' ? [{ k: 'pated', t: 'pated' }] : [N('cx', '중심 X'), N('cy', '중심 Y'), N('cz', '중심 Z')]), ...(f.axis === 'custom' ? [N('ax', '축 방향 X'), N('ay', '축 방향 Y'), N('az', '축 방향 Z')] : [])]
        : [{ k: 'path', t: 'path' }, S('plane', '경로 평면', planesF), ...(f.plane === 'FACE' ? [{ k: 'face', t: 'facepick' }, S('forg', '스케치 원점', [['proj', '전체 원점을 면에 투영'], ['pick', '고른 점']]), N('frot', '스케치 회전°'), { k: 'ffollow', l: '바디가 바뀌면 면 따라가기', t: 'chk', rr: 1 }] : []), N('n', '개수'), N('pd', '간격 (0 = 고르게)'), { k: 'align', l: '경로 방향 따라 돌리기', t: 'chk' }]),
      ...(f.src === 'feat' ? [] : [N('grow', '복사본마다 크기 변화 %')]), { k: 'skip', l: '뺄 번호', t: 'txt', ph: '예: 2, 5-7' }, { k: 'patinfo', t: 'patinfo' }, ...(f.src === 'feat' ? [] : [{ k: 'more', t: 'patmore' }])];
    case 'mirror': return [{ k: 'body', l: '바디', t: 'body' }, S('plane', '대칭 평면', planes), N('offset', '평면 위치'), { k: 'merge', l: '원본과 합치기', t: 'chk' }];
    case 'scale': return [{ k: 'body', l: '바디', t: 'body' }, S('mode', '배율 방식', [['uni', '균일 (모든 방향 같게)'], ['axes', '축마다 따로 (X·Y·Z)']]),
      ...(f.mode === 'axes' ? [N('sx', 'X 배율'), N('sy', 'Y 배율'), N('sz', 'Z 배율')] : [N('s', '배율 (2 = 두 배)')]),
      S('ref', '기준점', SCALE_REFS), ...(f.ref === 'custom' ? [N('px', '기준점 X'), N('py', '기준점 Y'), N('pz', '기준점 Z')] : []), { k: 'copy', l: '원본 남기기 (새 바디)', t: 'chk' }, { k: 'scaleinfo', t: 'scaleinfo' }];
    case 'mold': return [{ k: 'body', l: '바디', t: 'body' }, S('dir', '빼는 방향', [['z', '+Z (위로)'], ['-z', '−Z (아래로)'], ['x', '+X'], ['-x', '−X'], ['y', '+Y'], ['-y', '−Y'], ['custom', '방향 직접 입력']]), ...(f.dir === 'custom' ? [N('dx', '빼는 방향 X'), N('dy', '빼는 방향 Y'), N('dz', '빼는 방향 Z')] : []),
      S('ref', '분할면', MOLD_REFS), ...(f.ref === 'abs' ? [N('h0', '분할면 높이')] : []), N('ms', '옆 여유'), N('mt', '위 여유'), N('mb', '아래 여유'), N('shrink', '수축률 %'), N('open', '벌리기'), { k: 'keep', l: '원래 바디 남기기', t: 'chk' }, { k: 'moldinfo', t: 'moldinfo' }];
    case 'split': return [{ k: 'body', l: '바디', t: 'body' }, S('plane', '분할 평면', planes), N('offset', '평면 위치')];
    case 'fillet3d': return [{ k: 'body', l: '바디', t: 'body' }, N('r', f.vr ? '시작 반지름' : '반지름'), { k: 'vr', l: '가변 반지름', t: 'chk', rr: 1 },
      ...(f.vr ? [N('r2', '끝 반지름'), { k: 'vpts', l: '중간 반지름', t: 'txt', ph: '예: 50:1.5' }, S('vmode', '바뀌는 모양', [['lin', '고르게 (직선)'], ['smooth', '부드럽게']]), { k: 'vflip', l: '시작·끝 바꾸기', t: 'chk' }, { k: 'vrinfo', t: 'vrinfo' }] : []), { k: 'edges', t: 'edges' }];
    case 'chamfer3d': return [{ k: 'body', l: '바디', t: 'body' }, N('d', '거리'), { k: 'edges', t: 'edges' }];
    case 'infill': return [{ k: 'body', l: '바디', t: 'body' }, S('kind', '채움 모양', INFILL_KINDS), N('cell', '칸 크기'), N('wall', f.kind === 'lattice' ? '봉 굵기' : '칸 벽 두께'), N('skin', '겉 두께'), S('dir', '칸 방향', INFILL_DIRS), S('open', '끝 면', INFILL_OPENS), { k: 'infillinfo', t: 'infillinfo' }];
    case 'shell': return [{ k: 'body', l: '바디', t: 'body' }, N('t', '벽 두께'), S('dir', '방향', [['in', '안쪽 (바깥 크기 유지)'], ['out', '바깥쪽 (안쪽 크기 유지)'], ['both', '양쪽 (반반)']]), { k: 'faces', t: 'faces' }];
    case 'hole': {
      const k = f.kind, sizes = [['', '직접 입력'], ...Object.keys(STD_SIZES).map(m => [m, m])];
      return [{ k: 'body', l: '바디', t: 'body' }, S('kind', '종류', HOLE_KINDS), S('size', '규격', sizes), N('d', k === 'tap' ? '호칭 지름' : '구멍 지름'),
        ...(k === 'tap' ? [N('p', '피치'), { k: 'thread', l: '나사산 만들기', t: 'chk' }] : []),
        ...(k === 'cbore' ? [N('cd', '카운터보어 지름'), N('cdepth', '카운터보어 깊이')] : []),
        ...(k === 'csink' ? [N('cd', '카운터싱크 지름'), N('cang', '카운터싱크 각도°')] : []),
        { k: 'thru', l: '관통', t: 'chk', rr: 1 }, ...(f.thru ? [] : [N('depth', k === 'tap' ? '나사 깊이' : '깊이'), { k: 'tip', l: '드릴 끝 (118°)', t: 'chk' }]), { k: 'pts', t: 'holepts' }];
    }
    case 'boss': {
      if (f.kind === 'snap') return [{ k: 'body', l: '바디', t: 'body' }, S('kind', '종류', BOSS_KINDS), N('l', '보 길이'), N('t', '뿌리 두께'), N('tt', '끝 두께'), N('w', '훅 폭'), N('hk', '걸쇠 높이'), N('la', '리드 각°'), N('ra', '걸림 각°'), N('ang', '걸쇠 방향°'), { k: 'bossinfo', t: 'bossinfo' }, { k: 'pts', t: 'holepts' }];
      const sizes = [['', '직접 입력'], ...Object.keys(BOSS_SIZES).map(m => [m, m])];
      return [{ k: 'body', l: '바디', t: 'body' }, S('kind', '종류', BOSS_KINDS), S('size', '나사 규격', sizes), N('d', '보스 바깥지름'), N('h', '보스 높이'), N('hd', '나사 구멍 지름'), N('hdep', '나사 구멍 깊이'), N('ribs', '리브 수'), N('rt', '리브 두께'), N('rl', '리브 길이'), N('rh', '리브 높이'), N('ang', '리브 방향°'), { k: 'bossinfo', t: 'bossinfo' }, { k: 'pts', t: 'holepts' }];
    }
    case 'vent': return [{ k: 'body', l: '바디', t: 'body' }, S('kind', '구멍 모양', VENT_KINDS), S('area', '영역 모양', VENT_AREAS),
      ...(f.area === 'circ' ? [N('ad', '영역 지름')] : [N('aw', '영역 폭'), N('ah', '영역 높이')]), N('m', '테두리 여백'),
      ...(f.kind === 'round' ? [N('hd', '구멍 지름'), { k: 'stag', l: '엇갈리게 (벌집 배치)', t: 'chk' }] : [N('sw', '슬롯 폭'), N('sl', '슬롯 최대 길이 (0 = 끝까지)'), ...(f.area === 'circ' ? [] : [S('dir', '슬롯 방향', VENT_DIRS)])]),
      N('rib', '살 두께'), N('ang', '영역 돌리기°'), { k: 'thru', l: '관통', t: 'chk', rr: 1 }, ...(f.thru ? [] : [N('depth', '깊이')]), { k: 'ventinfo', t: 'ventinfo' }, { k: 'pts', t: 'holepts' }];
    case 'flange': return [{ k: 'body', l: '판금 바디', t: 'body' }, { k: 'flinfo', t: 'flinfo' }, N('len', '플랜지 길이'), N('ang', '굽힘 각도°'), { k: 'bs', l: '판금과 같은 굽힘 반지름', t: 'chk', rr: 1 }, ...(f.bs === false ? [N('br', '안쪽 굽힘 반지름')] : []),
      S('fside', '굽히는 쪽', [['pos', '판금 선의 왼쪽 (+)'], ['neg', '판금 선의 오른쪽 (−)']]), S('relief', '굽힘 릴리프', FLANGE_RELIEFS), ...(f.relief === 'none' ? [] : [N('rw', '릴리프 폭'), N('rd', '릴리프 깊이')])];
    case 'cthread': return [{ k: 'body', l: '바디', t: 'body' }, { k: 'cthinfo', t: 'cthinfo' }, S('size', '나사 규격', THREAD_SIZES), ...(f.size === '' ? [N('p', '피치')] : []),
      N('len', '나사 길이 (0 = 끝까지)'), N('off', '끝에서 띄우기'), { k: 'flip', l: '반대쪽 끝에서', t: 'chk', rr: 1 }, { k: 'left', l: '왼나사', t: 'chk', rr: 1 }];
    case 'wrap': return [{ k: 'body', l: '바디', t: 'body' }, { k: 'wrapinfo', t: 'wrapinfo' }, S('src', '감을 것', WRAP_SRC),
      ...(f.src === 'sketch' ? [{ k: 'profiles', t: 'profiles' }] : [{ k: 'txt', l: '글자', t: 'txt', ph: 'Draftline', nt: 1 }, N('ch', '글자 높이 (대문자)'), S('font', '글꼴', TEXT_FONTS), { k: 'bold', l: '굵게', t: 'chk', rr: 1 }]),
      N('h', '높이·깊이'), { k: 'sink', l: '새기기 (안쪽으로)', t: 'chk', rr: 1 }, N('ang', '둘레 방향 돌리기°'), N('dz', '축 방향 옮기기')];
    case 'pushpull': return [{ k: 'body', l: '바디', t: 'body' }, N('dist', '거리 (+ 당기기 · − 밀기)'), { k: 'faces', t: 'ppfaces' }];
    case 'taper': return [{ k: 'body', l: '바디', t: 'body' }, S('dir', '빼는 방향', [['z', '+Z (위로)'], ['-z', '−Z (아래로)'], ['x', '+X'], ['-x', '−X'], ['y', '+Y'], ['-y', '−Y'], ['custom', '방향 직접 입력']]), ...(f.dir === 'custom' ? [N('dx', '빼는 방향 X'), N('dy', '빼는 방향 Y'), N('dz', '빼는 방향 Z')] : []), N('ang', '구배 각도°'), S('ref', '중립 평면', [['min', '바닥 (빼는 방향 반대쪽 끝)'], ['max', '꼭대기 (빼는 방향 쪽 끝)'], ['fmin', '고른 면의 아래쪽 끝'], ['fmax', '고른 면의 위쪽 끝'], ['abs', '위치 직접 입력']]), ...(f.ref === 'abs' ? [N('h0', '중립 평면 위치')] : []), { k: 'faces', t: 'tpfaces' }];
    case 'remove': return [{ k: 'body', l: '지울 바디', t: 'body' }];
  }
  return [];
}
const patInfoText = () => `모두 ${patMarks.length}개 · 남김 ${patMarks.filter(q => !q.off).length}개 — 화면의 번호를 누르면 그 복사본을 빼거나 되살립니다. 1번은 원본입니다.`;
function renderDialog() {
  const f = editing.feat, before = bodiesBefore(f);
  let h = `<section><h2>${ICON[f.type]} ${NAMES[f.type]}${editing.isNew ? '' : ' 편집'}</h2><div class="fields">`;
  for (const d of fieldDefs(f)) {
    const id = 'f-' + d.k;
    if (d.t === 'num') h += `<label for="${id}">${d.l}</label><input id="${id}" data-k="${d.k}"${Object.keys(state.vars || {}).length || isExpr(f[d.k]) ? ' autocomplete="off" spellcheck="false"' : ' inputmode="decimal"'} value="${esc(f[d.k])}">`;
    else if (d.t === 'txt') h += `<label for="${id}">${d.l}</label><input id="${id}" data-tk="${d.k}" placeholder="${esc(d.ph || '')}" value="${esc(f[d.k] ?? '')}"${d.nt ? ' translate="no" autocomplete="off" maxlength="80"' : ''}>`;
    else if (d.t === 'textinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="textInfo">${esc(textInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'cthinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="cthInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'wrapinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="wrapInfo">${esc(wrapInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'loftinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="loftInfo">${esc(loftInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'frameinfo') h += `</div><div class="hint frinfo" style="margin:10px 0 6px" id="frameInfo">${frameInfoHTML(rv(f))}</div><p style="margin:0 0 8px"><button class="btn" id="frCsv">부재 목록 CSV</button></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'sheetinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="sheetInfo">${esc(sheetInfoText(rv(f)))}</p><p style="margin:0 0 8px"><button class="btn" id="shFlat">전개도를 스케치로</button></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'pipeinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="pipeInfo">${esc(pipeInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'gearinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="gearInfo">${esc(gearInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'coilinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="coilInfo">${esc(coilInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'meshinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="meshInfo">${esc(meshInfoText(rv(f)))}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'pated') {
      const v = a => { const L = patLine(a); return L ? `(${[3, 4, 5].map(i => fmt(+L[i].toFixed(4))).join(', ')})` : '—'; };
      const row = (k, nm) => `<label>${nm}</label><span class="row" style="gap:6px;align-items:center"><b>${patLine(f[k]) ? v(f[k]) : '고르지 않음'}</b>${patLine(f[k]) ? ` <button class="btn" data-pe="${k}" aria-label="${nm} 빼기">✕</button>` : ''}</span>`;
      h += `</div><p class="hint" style="margin:10px 0 6px">${f.kind === 'circ' ? '화면에서 바디의 직선 모서리(그 선이 회전축), 원형 모서리(구멍 테두리 등 — 원의 중심축), 원통 면(그 원통의 축)이나 평평한 면(면 가운데를 지나는 법선)을 클릭하세요.' : '화면에서 바디의 직선 모서리나 평평한 면(면의 법선이 방향)을 클릭하면 방향 1, 다음 클릭은 방향 2가 됩니다. 같은 것을 다시 누르면 뺍니다. 방향 3은 방향 1·2에 수직입니다.'}</p><div class="fields">`;
      h += f.kind === 'circ' ? row('ae', '회전축') : row('e1', '방향 1') + row('e2', '방향 2');
      h += `</div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'mated') {
      const v = a => { const L = mateLine(a); return !L ? '고르지 않음' : typeof L === 'string' ? L.toUpperCase() : `(${[3, 4, 5].map(i => fmt(+L[i].toFixed(4))).join(', ')})`; };
      const row = (k, nm) => `<label>${nm}</label><span class="row" style="gap:6px;align-items:center"><b>${v(f[k])}</b>${mateLine(f[k]) ? ` <button class="btn" data-mx="${k}" aria-label="${nm} 빼기">✕</button>` : ''}</span>`;
      h += `</div><p class="hint" style="margin:10px 0 6px">${f.kind === 'axis' ? '화면에서 움직일 바디와 기준 바디의 원통 면(축·구멍)이나 평평한 면(면 가운데를 지나는 법선)을 클릭하세요. 두 축이 한 줄이 되도록 움직일 바디를 돌리고 옮깁니다.' : f.kind === 'face' ? '화면에서 움직일 바디의 평평한 면과 기준 바디의 평평한 면을 클릭하세요. 움직일 바디를 돌리고 옮겨 두 면을 마주 보게 붙입니다.' : '화면에서 움직일 바디의 평평한 면과 기준 바디의 평평한 면을 클릭하세요. 움직일 바디를 돌리고 옮겨 두 면을 같은 방향으로 한 평면에 맞춥니다.'}</p><div class="fields">`;
      h += row('fa', '① 움직일 면') + row('fb', '② 기준 면');
      h += `</div><p style="margin:8px 0 0"><button class="btn" id="mateSwap">움직일 바디 ↔ 기준 바디</button></p><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'flinfo') h += `</div><p class="hint" style="margin:10px 0 6px">고른 모서리 <b id="flCount">${(f.edges || []).length}</b>개 — 화면에 표시된 판금 옆 모서리(곧은 구간의 폭 끝)를 클릭해 고르거나 다시 눌러 뺍니다. 굽힘은 모서리 바깥에서 시작하고, 길이는 바닥 판 바깥 면에서 잰 바깥 꼭짓점 길이입니다.</p><p class="hint" style="margin:0 0 6px" id="flInfo"></p><div class="row" style="margin:0 0 6px"><button class="btn" id="flClear">모서리 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'infillinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="infillInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'ventinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="ventInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'bossinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="bossInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'moldinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="moldInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'scaleinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="scaleInfo"></p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'mateinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="mateInfo">${esc(mateInfoText())}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'patmore') {
      const list = before.filter(b => b.id !== f.body), on = new Set((f.more || []).map(String));
      h += `</div><p class="hint" style="margin:10px 0 4px">함께 패턴할 바디 — 같은 자리·크기로 복사됩니다</p><div class="plist">`;
      h += list.length ? list.map(b => `<label class="prow"><input type="checkbox" data-pmore="${esc(b.id)}" ${on.has(b.id) ? 'checked' : ''}> ${esc(b.name)}</label>`).join('') : '<p class="hint">다른 바디가 없습니다</p>';
      h += `</div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'patfeats') {
      const list = patSrcFeats(f), on = new Set((f.feats || []).map(String));
      h += `</div><p class="hint" style="margin:10px 0 4px">복사할 피처 — 이 패턴보다 앞에 있는 구멍·밀기·당기기 피처입니다. 자리와 면이 복사본마다 옮겨져 같은 바디에 다시 적용됩니다.</p><div class="plist">`;
      h += list.length ? list.map(x => `<label class="prow"><input type="checkbox" data-pfeat="${esc(String(x.id))}" ${on.has(String(x.id)) ? 'checked' : ''}> ${ICON[x.type]} ${esc(featChip(x))}</label>`).join('') : '<p class="hint">앞에 구멍·밀기·당기기 피처가 없습니다</p>';
      h += `</div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'vrinfo') h += `</div><p class="hint" style="margin:10px 0 6px">시작 반지름은 직선 모서리에서 클릭한 점에 가까운 끝, 원형 모서리는 클릭한 점입니다 (끝 반지름은 맞은편). 중간 반지름은 시작에서 끝까지의 위치 %와 반지름을 쉼표로 나눠 적습니다. 화면에 자리마다 반지름이 표시됩니다.</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'patinfo') h += `</div><p class="hint" style="margin:10px 0 6px" id="patInfo">${patInfoText()}</p><div class="fields" style="margin-top:8px">`;
    else if (d.t === 'sel') h += `<label for="${id}">${d.l}</label><select id="${id}" data-k="${d.k}" data-rerender="1">${opts(d.list, f[d.k])}</select>`;
    else if (d.t === 'chk') h += `<label for="${id}">${d.l}</label><input id="${id}" data-k="${d.k}" type="checkbox" ${f[d.k] ? 'checked' : ''}${d.rr ? ' data-rerender="1"' : ''} style="width:auto;justify-self:start">`;
    else if (d.t === 'body') {
      const cur = f[d.k] || (before.length ? before[before.length - 1].id : '');
      if (!f[d.k] && cur) f[d.k] = cur;
      h += `<label for="${id}">${d.l}</label><select id="${id}" data-k="${d.k}">${before.length ? opts(before.map(b => [b.id, b.name]), cur) : '<option value="">(바디 없음)</option>'}</select>`;
    }
    else if (d.t === 'tools') {
      h += `</div><p class="hint" style="margin:10px 0 4px">도구 바디</p><div class="plist">`;
      const list = before.filter(b => b.id !== f.target);
      h += list.length ? list.map(b => `<label class="prow"><input type="checkbox" data-tool="${esc(b.id)}" ${f.tools.includes(b.id) ? 'checked' : ''}> ${esc(b.name)}</label>`).join('') : '<p class="hint">다른 바디가 없습니다</p>';
      h += `</div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'moves') {
      const ids = Object.keys(f.moves || {});
      h += `</div><p class="hint" style="margin:10px 0 6px">화면에서 끌거나 방향키로 옮긴 거리입니다 (mm).</p><div class="fields" style="grid-template-columns:auto repeat(3,minmax(0,1fr))">`;
      for (const id of ids) { const nm = (before.find(b => b.id === id) || {}).name || id, v = f.moves[id], off = v.length === 16 ? 12 : 0; h += `<label>${esc(nm)}${off ? ' *' : ''}</label>` + [0, 1, 2].map(i => `<input data-mv="${esc(id)}:${i}" inputmode="decimal" aria-label="${esc(nm)} ${'XYZ'[i]}" value="${fmt(v[off + i])}">`).join(''); }
      if (ids.some(id => f.moves[id].length === 16)) h += `<p class="hint" style="grid-column:1/-1;margin:4px 0 0">* 크기·회전 손잡이로 바꾼 바디 — 여기서는 이동 거리만 고칠 수 있습니다</p>`;
      h += `</div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'groupinfo') {
      const nm = id => (before.find(b => b.id === id) || {}).name || id;
      h += `</div><p class="hint" style="margin:10px 0 0">솔리드: ${(f.solids || []).map(nm).map(esc).join(', ') || '없음'}<br>구멍: ${(f.holes || []).map(nm).map(esc).join(', ') || '없음'}</p><div class="fields">`;
    }
    else if (d.t === 'holepts') {
      const pts = holePts(f);
      h += f.type === 'vent' ? `</div><p class="hint" style="margin:10px 0 6px">통풍구 자리 <b id="holeCount">${pts.length}</b>개 — 바디 면을 클릭하면 그 자리가 영역 가운데가 되고, 표시된 자리를 다시 누르면 뺍니다. 클릭한 자리는 이동 스냅 간격에 맞춰지고, 아래 칸에서 좌표를 고칠 수 있습니다. 구멍은 면에 수직으로 뚫립니다.</p>`
        : f.type === 'boss' ? `</div><p class="hint" style="margin:10px 0 6px">보스·훅 자리 <b id="holeCount">${pts.length}</b>개 — 바디 면을 클릭해 더하고, 표시된 자리를 다시 누르면 뺍니다. 클릭한 자리는 이동 스냅 간격에 맞춰지고, 아래 칸에서 좌표를 고칠 수 있습니다. 보스·훅은 면에 수직으로 섭니다.</p>`
        : `</div><p class="hint" style="margin:10px 0 6px">구멍 자리 <b id="holeCount">${pts.length}</b>개 — 바디 면을 클릭해 더하고, 표시된 자리를 다시 누르면 뺍니다. 클릭한 자리는 이동 스냅 간격에 맞춰지고, 아래 칸에서 좌표를 고칠 수 있습니다. 구멍은 면에 수직으로 뚫립니다.</p>`;
      if (pts.length) {
        h += `<div class="fields" style="grid-template-columns:auto repeat(3,minmax(0,1fr)) auto">`;
        pts.forEach((q, i) => { h += `<label>자리 ${i + 1}</label>` + [0, 1, 2].map(j => `<input data-hp="${i}:${j}" inputmode="decimal" aria-label="자리 ${i + 1} ${'XYZ'[j]}" value="${fmt(q[j])}">`).join('') + `<button class="btn" data-hpdel="${i}" title="이 자리 빼기" aria-label="자리 ${i + 1} 빼기">✕</button>`; });
        h += `</div>`;
      }
      h += `<div class="row" style="margin-top:6px"><button class="btn" id="holeClear">자리 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'faces') {
      h += `</div><p class="hint" style="margin:10px 0 6px">열 면 <b id="faceCount">${f.faces.length}</b>개 — 화면에서 평평한 면을 클릭해 고르거나 다시 눌러 빼세요. 고르지 않으면 속이 빈 닫힌 바디가 됩니다. 안을 보려면 표시를 반투명으로 바꾸거나 단면을 켜세요.</p><div class="row"><button class="btn" id="faceClear">열 면 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'facepick') {
      const a = faceMatrix(f) && f.face;
      h += `</div><p class="hint" style="margin:10px 0 6px" id="faceInfo">${faceInfoHTML(f)}</p>${a ? '<div class="row"><button class="btn" id="facePick">면 다시 고르기</button></div>' : ''}<div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'tpfaces') {
      h += `</div><p class="hint" style="margin:10px 0 6px">기울일 면 <b id="faceCount">${f.faces.length}</b>개 — 화면에서 빼는 방향에 나란한 옆면(평면, 또는 원통 보스·둥근 구멍 같은 곡면)을 클릭해 고르거나 다시 눌러 빼세요. 곡면은 매끄럽게 이어진 부분 전체가 한 면입니다. 면은 중립 평면에서는 그대로이고, 빼는 방향으로 갈수록 각도만큼 안쪽으로 기울어집니다(구멍은 넓어짐). 음수 각도는 반대로 기울입니다. 구배 분석 보기로 확인할 수 있습니다.</p><div class="row"><button class="btn" id="faceClear">면 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'ppfaces') {
      h += `</div><p class="hint" style="margin:10px 0 6px">고른 면 <b id="faceCount">${f.faces.length}</b>개 — 화면에서 평평한 면을 클릭해 고르거나 다시 눌러 빼세요. 고른 면의 윤곽이 면에 수직으로 거리만큼 돌출되어 붙고(+), 음수면 그만큼 안쪽으로 파입니다(−).</p><div class="row"><button class="btn" id="faceClear">면 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'edges') {
      h += `</div><p class="hint" style="margin:10px 0 6px">고른 모서리 <b id="edgeCount">${f.edges.length}</b>개 — 화면의 파란 모서리를 클릭해 고르거나 다시 눌러 빼세요. 직선과 원형 모서리를 고를 수 있습니다.</p><div class="row"><button class="btn" id="edgeClear">모서리 모두 빼기</button></div><div class="fields" style="margin-top:8px">`;
    }
    else if (d.t === 'path') {
      const pk = d.k, cands = pathCandidates(D.getEnts()).filter(c => !((pathOnly(f.type) && f.type !== 'frame') || f.type === 'loft') || !c.closed), on = new Set((f[pk] || []).map(String));
      h += f.type === 'loft' ? (pk === 'spine' ? `</div><p class="hint" style="margin:10px 0 6px">중심선 (선택) — 고르면 단면 중심이 이 선을 따라가고 단면이 선에 수직으로 세워집니다 (단면 간격 대신 중심선 길이에 고르게: 스케치 X → 진행 방향의 오른쪽, Y → 위).${loftPick === 'spine' ? ' <b>화면 클릭 → 중심선</b>' : ` <button class="btn" data-lpick="spine" style="padding:2px 8px">화면 클릭으로 고르기</button>`}</p><div class="plist">` : `</div><p class="hint" style="margin:10px 0 6px">가이드 곡선 (선택) — 양 끝을 잇는 직선에서 곡선이 벗어난 만큼 단면 사이의 폭이 바뀝니다 (아래 끝 = 첫 단면, 위 끝 = 마지막 단면, 가장 크게 휜 쪽이 바깥).${loftPick === 'guide' ? ' <b>화면 클릭 → 가이드</b>' : ` <button class="btn" data-lpick="guide" style="padding:2px 8px">화면 클릭으로 고르기</button>`}</p><div class="plist">`)
        : f.type === 'pattern' ? `</div><p class="hint" style="margin:10px 0 6px">경로 — 화면의 선을 클릭하거나 체크하세요. 끝점이 맞닿은 선·원호는 여러 개를 이어 고를 수 있습니다. 원본은 경로 시작점 자리이고, 복사본은 경로 시작점에서 각 자리까지 옮겨집니다.</p><div class="plist">` : f.type === 'frame' ? `</div><p class="hint" style="margin:10px 0 6px">부재 선 — 화면의 선을 클릭하거나 체크하세요. 선·폴리선·사각형의 직선 구간마다 부재가 하나씩 놓이고, 두 부재가 만나는 꺾인 곳은 이음 방식대로 잘립니다.</p><div class="plist">` : f.type === 'sheet' ? `</div><p class="hint" style="margin:10px 0 6px">판금 선 — 화면의 선을 클릭하거나 체크하세요. 끝점이 맞닿은 선·열린 폴리선의 직선 구간이 판의 단면이 되고, 꺾인 곳마다 굽힘 반지름으로 굽혀집니다.</p><div class="plist">` : f.type === 'rib' ? `</div><p class="hint" style="margin:10px 0 6px">리브 선 — 화면의 선을 클릭하거나 체크하세요. 끝점이 맞닿은 선·원호는 여러 개를 이어 고를 수 있습니다. 선에서 바디까지 빈 곳이 두께만큼 채워져 바디에 붙습니다. 스케치 평면이 바디를 지나도록 고르세요 (예: L자 브래킷의 거셋은 XZ 평면, 상자 안 칸막이 벽은 벽 높이의 XY 평면 + 두께 방향 "평면 안").</p><div class="plist">`
        : `</div><p class="hint" style="margin:10px 0 6px">경로 — 화면의 선을 클릭하거나 체크하세요. 끝점이 맞닿은 선·원호는 여러 개를 이어 고를 수 있습니다. 프로파일은 경로 시작점에 수직으로 세워집니다 (스케치 X → 진행 방향의 오른쪽, Y → 위).</p><div class="plist">`;
      h += cands.length ? cands.map(c => `<label class="prow"><input type="checkbox" data-path="${esc(c.id)}" data-pk="${pk}" ${on.has(c.id) ? 'checked' : ''}> ${esc(c.label)}${c.closed ? ' · 닫힘' : ''}<span>${fmt(c.len)} mm</span></label>`).join('')
        : pathOnly(f.type) || f.type === 'loft' ? '<p class="hint">스케치에 열린 선이 없습니다. 스케치 작업공간에서 선·원호·열린 폴리선을 그리세요.</p>' : '<p class="hint">스케치에 경로로 쓸 선이 없습니다. 스케치 작업공간에서 선·원호·폴리선·스플라인을 그리세요.</p>';
      h += `</div><div class="fields" style="margin-top:10px">`;
    }
    else if (d.t === 'profiles') {
      h += `</div><p class="hint" style="margin:0 0 6px">프로파일 — 화면의 면을 클릭하거나 체크하세요</p>${f.type === 'loft' ? '<p class="hint" style="margin:0 0 6px">고른 순서대로 아래에서 위로 단면이 쌓입니다. 프로파일 안의 구멍은 쓰지 않고 바깥 윤곽만 잇습니다.</p>' : ''}<div class="plist">`;
      h += regions.length ? regions.map(r => `<label class="prow"><input type="checkbox" data-prof="${esc(r.key)}" ${f.profiles.includes(r.key) ? 'checked' : ''}> ${esc(r.label)}${r.holes.length ? ` · 구멍 ${r.holes.length}` : ''}${f.type === 'loft' ? `<b class="ord" data-ord="${esc(r.key)}" style="margin-left:6px">${f.profiles.includes(r.key) ? `단면 ${f.profiles.indexOf(r.key) + 1}` : ''}</b>` : ''}<span>${fmt(r.area)} mm²</span></label>`).join('')
        : '<p class="hint">스케치에 닫힌 윤곽이 없습니다. 스케치 작업공간에서 사각형·원·닫힌 폴리선을 그리세요.</p>';
      h += `</div><div class="fields" style="margin-top:10px">`;
    }
  }
  h += `</div><p class="hint" id="varHint" style="margin:8px 0 0">${esc(varHintText(f))}</p><p class="dlg-err" id="dlgErr" role="status"></p><div class="row" style="margin-top:6px">`;
  if (!editing.isNew) h += `<label class="prow" style="flex:1"><input type="checkbox" id="fSup" ${f.suppressed ? 'checked' : ''}> 끄기 (억제)</label>`;
  else h += `<div class="spacer"></div>`;
  h += `<button class="btn" id="dlgCancel">취소</button><button class="btn primary" id="dlgOk">확인</button></div>`;
  if (!editing.isNew) h += `<div class="row" style="margin-top:8px"><button class="btn danger" id="dlgDel">피처 삭제</button></div>`;
  h += `</section>`;
  panel.innerHTML = h; updateDlgStatus();
}
function faceInfoHTML(f) {
  const a = faceMatrix(f) && faceNow(f);
  const pat = f.type === 'pattern';
  if (!a) return pat ? '화면에서 바디의 평평한 면을 클릭하세요 — 경로 스케치가 그 면 위로 옮겨지고, 복사본이 면 위에서 경로를 따라 놓입니다.' : '화면에서 바디의 평평한 면을 클릭하세요 — 스케치가 그 면 위로 옮겨집니다.';
  const L = f.ffollow !== false ? liveFace.get(f.id) : null, live = L && L.src === faceKey(f) ? L : null;
  const st = live && live.st === 'moved' ? `<br><b>바디가 바뀌어 면을 따라 ${fmt(live.d)} mm 옮겼습니다</b> (법선 방향).`
    : live && live.st === 'lost' ? '<br><b>바디에서 이 면을 찾지 못해 고른 때의 평면을 씁니다</b> — 면 다시 고르기를 누르세요.' : '';
  return `스케치 면: 점 (${a.slice(0, 3).map(fmt).join(', ')}) · 법선 (${a.slice(3).map(fmt).join(', ')})${st}<br>${pat ? '경로 스케치가 이 면 위로 옮겨집니다 — 스케치 X·Y는 면 위의 두 방향(옆면이면 Y가 위쪽, 스케치 회전으로 돌릴 수 있음)이고, 복사본은 면 위에서 경로를 따라 놓입니다.' : '스케치가 이 면 위로 옮겨집니다 — 스케치 X·Y는 면 위의 두 방향(옆면이면 Y가 위쪽, 스케치 회전으로 돌릴 수 있음)이고, 돌출 거리 +는 면 바깥쪽입니다.'}`;
}
function updateDlgStatus() {
  const el = $('#dlgErr'); if (!el || !editing) return;
  const fi = $('#faceInfo'); if (fi && editing.feat.plane === 'FACE') { const t = faceInfoHTML(editing.feat); if (fi.innerHTML !== t) fi.innerHTML = t; }
  const err = errors[editing.feat.id];
  el.textContent = err ? err : '';
  const ok = $('#dlgOk'); if (ok) ok.disabled = !!err && !editing.feat.suppressed;
  const ec = $('#edgeCount'); if (ec) ec.textContent = editing.feat.edges.length;
  const fcn = $('#faceCount'); if (fcn) fcn.textContent = editing.feat.faces.length;
  const hcn = $('#holeCount'); if (hcn) hcn.textContent = holePts(editing.feat).length;
  const pin = $('#patInfo'); if (pin) pin.textContent = patInfoText();
  const vh = $('#varHint'); if (vh) { const t = varHintText(editing.feat); if (vh.textContent !== t) vh.textContent = t; }
  const mi = $('#meshInfo'); if (mi && editing.feat.type === 'mesh') mi.textContent = meshInfoText(rv(editing.feat));
  const shi = $('#sheetInfo'); if (shi && editing.feat.type === 'sheet') shi.textContent = sheetInfoText(rv(editing.feat));
  const fri = $('#frameInfo'); if (fri && editing.feat.type === 'frame') { const t = frameInfoHTML(rv(editing.feat)); if (fri.dataset.raw !== t) { fri.dataset.raw = t; fri.innerHTML = t; } }
  const ci = $('#coilInfo'); if (ci && editing.feat.type === 'coil') ci.textContent = coilInfoText(rv(editing.feat));
  const gri = $('#gearInfo'); if (gri && GEARS.includes(editing.feat.type)) { const t = gearInfoText(rv(editing.feat)); if (gri.dataset.raw !== t) { gri.dataset.raw = t; gri.textContent = t; } }
  const ppi = $('#pipeInfo'); if (ppi && editing.feat.type === 'pipe') { const t = pipeInfoText(rv(editing.feat)); if (ppi.dataset.raw !== t) { ppi.dataset.raw = t; ppi.textContent = t; } }
  const mti = $('#mateInfo'); if (mti && editing.feat.type === 'mate') mti.textContent = mateInfoText();
  const moi = $('#moldInfo'); if (moi && editing.feat.type === 'mold') { const t = moldInfoHTML(); if (moi.dataset.raw !== t) { moi.dataset.raw = t; moi.innerHTML = t; } }
  const sci = $('#scaleInfo'); if (sci && editing.feat.type === 'scale') { const t = scaleInfoHTML(); if (sci.dataset.raw !== t) { sci.dataset.raw = t; sci.innerHTML = t; } }
  const fli = $('#flInfo'); if (fli && editing.feat.type === 'flange') { const t = flangeInfoText(rv(editing.feat)); if (fli.dataset.raw !== t) { fli.dataset.raw = t; fli.textContent = t; } const fc = $('#flCount'); if (fc) fc.textContent = (editing.feat.edges || []).length; }
  const ifi = $('#infillInfo'); if (ifi && editing.feat.type === 'infill') { const t = infillInfoText(rv(editing.feat)); if (ifi.dataset.raw !== t) { ifi.dataset.raw = t; ifi.textContent = t; } }
  const vni = $('#ventInfo'); if (vni && editing.feat.type === 'vent') { const t = ventInfoText(rv(editing.feat)); if (vni.dataset.raw !== t) { vni.dataset.raw = t; vni.textContent = t; } }
  const bsi = $('#bossInfo'); if (bsi && editing.feat.type === 'boss') { const t = bossInfoText(rv(editing.feat)); if (bsi.dataset.raw !== t) { bsi.dataset.raw = t; bsi.textContent = t; } }
  const cti = $('#cthInfo'); if (cti && editing.feat.type === 'cthread') { const t = threadInfoText(rv(editing.feat)); if (cti.dataset.raw !== t) { cti.dataset.raw = t; cti.textContent = t; } }
  const wi = $('#wrapInfo'); if (wi && editing.feat.type === 'wrap') wi.textContent = wrapInfoText(rv(editing.feat));
  const ti = $('#textInfo'); if (ti && editing.feat.type === 'text3d') ti.textContent = textInfoText(rv(editing.feat));
  const sk = $('#f-skip'); if (sk && document.activeElement !== sk) sk.value = editing.feat.skip ?? '';
  panel.querySelectorAll('[data-prof]').forEach(c => { c.checked = editing.feat.profiles.includes(c.dataset.prof); });
  panel.querySelectorAll('[data-ord]').forEach(b => { const i = editing.feat.profiles.indexOf(b.dataset.ord); b.textContent = i >= 0 ? `단면 ${i + 1}` : ''; });
  panel.querySelectorAll('[data-path]').forEach(c => { c.checked = (editing.feat[c.dataset.pk || 'path'] || []).map(String).includes(c.dataset.path); });
  const li = $('#loftInfo'); if (li && editing.feat.type === 'loft') li.textContent = loftInfoText(rv(editing.feat));
}
function renderPanel() {
  if (editing) { renderDialog(); return; }
  if (sim.open) { renderSimPanel(); return; }
  if (wireUI.open) { panel.innerHTML = renderWirePanel(); return; }
  if (placing) {
    const defs = fieldDefs({ type: placing.type, ...placing.f }).filter(d => (d.t === 'num' || d.t === 'chk') && !['x', 'y', 'z'].includes(d.k));
    let h = `<section><h2>${ICON[placing.type]} ${NAMES[placing.type]} 놓기</h2><div class="fields">`;
    for (const d of defs) h += d.t === 'chk' ? `<label for="p-${d.k}">${d.l}</label><input id="p-${d.k}" data-pf="${d.k}" type="checkbox" ${placing.f[d.k] ? 'checked' : ''} style="width:auto;justify-self:start">`
      : `<label for="p-${d.k}">${d.l}</label><input id="p-${d.k}" data-pf="${d.k}" inputmode="decimal" value="${esc(placing.f[d.k])}">`;
    if (placing.type === 'mesh') h += `</div><p class="hint" style="margin:10px 0 6px">${esc(meshInfoText(placing.f))}</p><div class="fields">`;
    if (GEARS.includes(placing.type)) h += `</div><p class="hint" style="margin:10px 0 6px">${esc(gearInfoText({ type: placing.type, ...placing.f }))}</p><div class="fields">`;
    if (placing.type === 'coil') h += `</div><p class="hint" style="margin:10px 0 6px">${esc(coilInfoText(placing.f))}</p><div class="fields">`;
    if (placing.type === 'relief' && placing.f.grid) h += `<label>이미지</label><span class="muted">${placing.f.grid.w}×${placing.f.grid.h} 칸</span>`;
    h += `<label for="p-hole">구멍으로</label><input id="p-hole" data-pf="__hole" type="checkbox" ${placing.hole ? 'checked' : ''} style="width:auto;justify-self:start"></div>
      <p class="hint" style="margin-top:10px">${placing.type === 'text3d' ? '화면에서 놓을 자리를 클릭하세요. 바디의 면을 누르면 그 면에 글자가 붙습니다 (돋을새김 — 치수 창에서 "안쪽으로"를 켰으면 새김).' : '화면에서 놓을 자리를 클릭하세요. 다른 바디 윗면을 누르면 그 위에 올라갑니다.'}</p><div class="row"><button class="btn" id="placeCancel">취소 (Esc)</button></div></section>`;
    panel.innerHTML = h; return;
  }
  let h = `<section><h2>도형</h2><div class="shapes"><button class="shape" draggable="true" data-shape="box" title="상자 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M3 7l7-4 7 4v7l-7 4-7-4z"/><path d="M3 7l7 4 7-4M10 11v7"/></svg><span>상자</span></button><button class="shape" draggable="true" data-shape="cylinder" title="원통 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><ellipse cx="10" cy="5" rx="6" ry="2.2"/><path d="M4 5v10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V5"/></svg><span>원통</span></button><button class="shape" draggable="true" data-shape="sphere" title="구 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7"/><ellipse cx="10" cy="10" rx="7" ry="2.5"/></svg><span>구</span></button><button class="shape" draggable="true" data-shape="cone" title="원뿔 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M10 3L4 15M10 3l6 12"/><ellipse cx="10" cy="15" rx="6" ry="2"/></svg><span>원뿔</span></button><button class="shape" draggable="true" data-shape="torus" title="토러스 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><ellipse cx="10" cy="10" rx="7.5" ry="4.5"/><ellipse cx="10" cy="9.5" rx="3" ry="1.4"/></svg><span>토러스</span></button><button class="shape" draggable="true" data-shape="wedge" title="쐐기 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M3 16h14L3 5z"/><path d="M3 5l4-2 10 11"/></svg><span>쐐기</span></button><button class="shape" draggable="true" data-shape="pyramid" title="피라미드 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M10 3L3 15l7 2 7-2z"/><path d="M10 3v14"/></svg><span>피라미드</span></button><button class="shape" draggable="true" data-shape="tube" title="튜브 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><ellipse cx="10" cy="5" rx="6" ry="2.2"/><ellipse cx="10" cy="5" rx="3" ry="1.1"/><path d="M4 5v10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V5"/></svg><span>튜브</span></button><button class="shape" draggable="true" data-shape="hemisphere" title="반구 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M3 13a7 7 0 0114 0z"/><ellipse cx="10" cy="13" rx="7" ry="2"/></svg><span>반구</span></button><button class="shape" draggable="true" data-shape="coil" title="스프링 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M5 4h10M5 16h10M15 4L5 7l10 3-10 3 10 3"/></svg><span>스프링</span></button><button class="shape" draggable="true" data-shape="text3d" title="3D 문자 — 클릭하거나 화면으로 끌어다 놓기"><svg viewBox="0 0 20 20"><path d="M4 5V3h12v2M10 3v14M7 17h6"/></svg><span>3D 문자</span></button><button class="shape" data-shape="relief" title="이미지 입체 — 사진의 밝기를 높이로 바꾼 부조(리소페인)"><svg viewBox="0 0 20 20"><rect x="3" y="4" width="14" height="12" rx="1"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="M3 14l4-4 3 3 3-3 4 4"/></svg><span>이미지</span></button></div><p class="hint" style="margin-top:6px">누르거나 화면으로 끌어다 놓으면 먼저 치수를 묻습니다. 치수를 입력하고 Enter → 화면을 클릭해 놓습니다 (끌어다 놓았으면 그 자리에 바로).</p></section>`;
  h += `<section><h2>브라우저</h2><div class="plist">`;
  h += `<div class="brow"><button class="eye" data-eye="sketch" aria-pressed="${view.sketch}" title="스케치 보이기/숨기기">${view.sketch ? '◉' : '○'}</button><span>스케치 (XY)</span><span class="muted">${regions.length}개 프로파일</span></div>`;
  bodies.forEach((b, i) => {
    const p = state.props[b.id] || {};
    h += `<div class="brow${selSet.has(b.id) ? ' on' : ''}" data-bid="${esc(b.id)}"><button class="eye" data-eye="${esc(b.id)}" aria-pressed="${!p.hidden}" title="보이기/숨기기">${p.hidden ? '○' : '◉'}</button><span class="dot" style="background:${p.hole ? 'transparent' : esc(bodyColor(b, i))}${p.hole ? ';border:1px dashed var(--muted)' : ''}"></span><span>${esc(b.name)}</span>${p.hole ? '<span class="muted">구멍</span>' : ''}</div>`;
  });
  if (!bodies.length) h += `<p class="hint">아직 바디가 없습니다. 위 도구 막대에서 <b>돌출</b>이나 <b>상자</b>로 시작하세요.</p>`;
  h += `</div></section>`;
  if (selSet.size > 1) {
    const al = (ax, list) => list.map(([v, l]) => `<button class="btn" data-align="${ax}:${v}">${l}</button>`).join('');
    h += `<section><h2>${selSet.size}개 선택</h2><div class="row"><button class="btn primary" data-cmd="group">그룹 (Ctrl+G)</button><button class="btn" data-cmd="dup">복제 (Ctrl+D)</button><button class="btn" data-cmd="drop">바닥에 (D)</button></div>
      <p class="hint" style="margin:10px 0 4px">그룹: 솔리드는 합치고 구멍은 뺍니다 · 정렬: 선택 범위 기준</p>
      <div class="aligns"><span>X</span>${al('x', [['min', '왼쪽'], ['mid', '가운데'], ['max', '오른쪽']])}<span>Y</span>${al('y', [['min', '앞'], ['mid', '가운데'], ['max', '뒤']])}<span>Z</span>${al('z', [['min', '아래'], ['mid', '가운데'], ['max', '위']])}</div>
      <div class="row" style="margin-top:10px"><button class="btn danger" data-cmd="delete">지우기 (Delete)</button></div></section>`;
  }
  const b = selSet.size === 1 && selBody && findBody(selBody);
  if (b) {
    const p0 = state.props[b.id] || {}, src = state.features.find(x => 'b' + x.id === b.id);
    h += `<section><h2>${esc(b.name)}</h2><div class="segs" role="group" aria-label="솔리드 또는 구멍"><button data-hole="0" aria-pressed="${!p0.hole}">솔리드</button><button data-hole="1" aria-pressed="${!!p0.hole}">구멍 (H)</button></div>
      <div class="row" style="margin-top:8px"><button class="btn" data-cmd="dup">복제 (Ctrl+D)</button><button class="btn" data-cmd="drop">바닥에 (D)</button>${src ? `<button class="btn" data-editf="${src.id}">피처 편집</button>` : ''}</div>`;
    if (src && PRIMS.includes(src.type)) {
      h += `<p class="hint" style="margin:10px 0 4px">치수 (만들 때 위치 기준)</p><div class="fields">` + fieldDefs(src).filter(d => d.t === 'num').map(d => `<label for="q-${d.k}">${d.l}</label><input id="q-${d.k}" data-qf="${d.k}" data-qid="${src.id}"${Object.keys(state.vars || {}).length ? ' autocomplete="off"' : ' inputmode="decimal"'} value="${esc(src[d.k])}">`).join('') + `</div>`;
      if (GEARS.includes(src.type)) h += `<p class="hint" style="margin:10px 0 6px">${esc(gearInfoText(rv(src)))}</p><div class="fields">${src.type === 'bevel' ? '' : `<label for="gpN">짝 잇수</label><input id="gpN" inputmode="numeric" value="20">`}</div><div class="row" style="margin-top:8px"><button class="btn" id="gearPair">짝 기어 만들기</button>${src.type === 'gear' || src.type === 'hgear' ? '<button class="btn" id="gearRack">짝 랙 만들기</button>' : ''}</div>`;
    }
    h += `</section>`;
    const i = bodies.indexOf(b), p = state.props[b.id] || {}, mp = massProps(b.geom), sz = mp.bb.getSize(V3(0, 0, 0));
    const mat = matOf(b), mr = massOf([b]);
    h += `<section><h2>${esc(b.name)}</h2><div class="fields"><label for="bName">이름</label><input id="bName" value="${esc(b.name)}">
      <label for="bMat">재질</label><select id="bMat">${opts([...MATERIALS.map(m => [m[0], `${m[1]} (${m[2]} g/cm³)`]), ['custom', '밀도 직접 입력']], mat[0])}</select>${mat[0] === 'custom' ? `<label for="bDens">밀도 (g/cm³)</label><input id="bDens" inputmode="decimal" value="${esc(densOk(p.dens) ? String(+p.dens) : '')}" placeholder="1">` : ''}</div>
      <div class="swatches" style="margin-top:10px">${BODY_COLORS.map(c => `<button class="sw" data-bcolor="${c}" aria-pressed="${bodyColor(b, i) === c}" style="background:${c}" title="색상"></button>`).join('')}</div>
      <dl class="info" style="margin-top:12px"><dt>부피</dt><dd>${fmt(mp.V / 1000)} cm³</dd><dt>표면적</dt><dd>${fmt(mp.A)} mm²</dd>
      <dt>크기</dt><dd>${fmt(sz.x)} × ${fmt(sz.y)} × ${fmt(sz.z)}</dd>${massDL(mr)}<dt>삼각형</dt><dd>${triCount(b.geom).toLocaleString()}</dd>${(n => `<dt>메시</dt><dd>${n ? `열린 모서리 ${n}개` : '닫힘 ✓'}</dd>`)(openEdgesOf(b.geom))}</dl>${openEdgesOf(b.geom) ? '<p class="hint" style="margin-top:6px">닫히지 않은 메시는 부피·질량·3D 프린팅 내보내기가 조금 부정확할 수 있습니다. 불리언 결과의 작은 틈은 자동으로 꿰매지만(다 꿰맬 수 없으면 그대로 둠), 불러온 메시의 구멍은 피처 편집에서 \'구멍 메우기\'를 켜세요.</p>' : ''}${MASS_HINT}${comChk()}${exBodyHTML(b)}<div class="row" style="margin-top:10px"><button class="btn danger" data-cmd="delete">바디 지우기 (Delete)</button></div></section>`;
  }
  if (!b && bodies.length) {
    const list = massBodies(), r = massOf(list), multi = selSet.size > 1;
    h += `<section><h2>질량 특성</h2><p class="hint">${list.length ? (multi ? `고른 솔리드 바디 ${list.length}개` : `모든 솔리드 바디 ${list.length}개`) + ' · 구멍 바디 제외 · 겹친 부분은 두 번 셈' : '솔리드 바디가 없습니다'}</p>
      ${list.length ? `<dl class="info" style="margin-top:8px"><dt>부피</dt><dd>${fmt(r.V / 1000)} cm³</dd>${massDL(r)}</dl>${MASS_HINT}` : ''}${comChk()}<p class="hint" style="margin-top:6px">재질·밀도는 바디를 하나 골라 바꿉니다.</p></section>`;
  }
  if (clash) {
    const c = clash, rowB = (k, i, nm, val, sub) => `<button class="clash" data-clk="${k}:${i}"><span>${nm}${sub ? `<small>${sub}</small>` : ''}</span><b>${val}</b></button>`;
    h += `<section><h2>간섭 검사</h2><div class="fields"><label for="clGap">틈새 기준 (mm)</label><input id="clGap" type="text" inputmode="decimal" value="${esc(String(view.clGap || 0))}"></div>
      <label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="clTouch" ${view.clTouch ? 'checked' : ''}> 맞닿은 곳도 찾기</label>
      <p class="hint" style="margin-top:4px">틈새 기준이 0보다 크면 그 거리보다 가까이 붙은 바디 쌍도 찾습니다.</p>`;
    if (!c.pairs.length) h += `<p class="hint" style="margin-top:6px">검사한 바디 ${c.n}개 사이에 겹치는 부분이 없습니다 ✓</p>`;
    else { h += `<p class="hint" style="margin:6px 0">겹친 곳 ${c.pairs.length}군데 — 빨간색으로 표시했습니다. 누르면 두 바디를 고르고 그 자리로 화면을 옮깁니다.</p>`;
      for (const [i, p] of c.pairs.entries()) h += rowB('o', i, `${i + 1}. ${esc(p.an)} ↔ ${esc(p.bn)}`, `${fmt(p.V)} mm³`, `위치 (${fmt(p.c.x)}, ${fmt(p.c.y)}, ${fmt(p.c.z)}) · 크기 ${fmt(p.size.x)} × ${fmt(p.size.y)} × ${fmt(p.size.z)} mm · 작은 바디의 ${fmtS(p.ratio * 100)}%`); }
    if (c.gap > 0) {
      if (!c.near.length) h += `<p class="hint" style="margin-top:6px">틈새 ${fmt(c.gap)} mm보다 가까운 곳이 없습니다 ✓</p>`;
      else { h += `<p class="hint" style="margin:6px 0">틈새 ${fmt(c.gap)} mm보다 가까운 곳 ${c.near.length}군데 — 주황 선이 가장 가까운 두 점입니다.</p>`;
        for (const [i, p] of c.near.entries()) h += rowB('n', i, `${esc(p.an)} ↔ ${esc(p.bn)}`, `${fmtS(p.d)} mm`, ''); }
    }
    if (c.touch) {
      if (!c.contact.length) h += `<p class="hint" style="margin-top:6px">맞닿은 곳이 없습니다</p>`;
      else { h += `<p class="hint" style="margin:6px 0">맞닿은 곳 ${c.contact.length}군데 (겹친 부피 없음) — 초록 점</p>`;
        for (const [i, p] of c.contact.entries()) h += rowB('t', i, `${esc(p.an)} ↔ ${esc(p.bn)}`, '맞닿음', ''); }
    }
    if (c.skipped) h += `<p class="hint">계산하지 못한 쌍 ${c.skipped}개</p>`;
    h += `<div class="row" style="margin-top:8px"><button class="btn" data-cmd="clash">다시 검사</button><button class="btn" id="clashOff">결과 지우기</button></div></section>`;
  }
  if (proj.on) {
    const sec = proj.what === 'section';
    const guide = proj.what === 'edge' ? '바디 모서리를 클릭하면 그 선(직선·원·원호)이 스케치에 들어갑니다' : sec ? (proj.plane === 'FACE' ? '바디의 평평한 면을 클릭하면 그 면에서 깊이만큼 안쪽을 자른 단면 윤곽이 스케치에 들어갑니다' : '자를 바디를 클릭하거나 [단면 만들기](고른 바디, 없으면 보이는 바디 모두)를 누르면 평면으로 자른 단면 윤곽이 스케치에 들어갑니다') : '바디의 평평한 면을 클릭하면 그 윤곽(바깥과 구멍)이 스케치에 들어갑니다';
    const planes = [...PROJ_PLANES.slice(0, 3), ...wpPlaneOpts(proj.plane), sec ? ['FACE', '바디 면에서 안쪽으로 (화면에서 클릭)'] : PROJ_PLANES[3]];
    h += `<section><h2>스케치로 투영</h2><div class="fields"><label for="pjWhat">고를 것</label><select id="pjWhat">${opts([['face', '면 윤곽'], ['edge', '모서리'], ['section', '바디 단면']], proj.what)}</select><label for="pjPlane">${sec ? '단면 평면' : '투영 평면'}</label><select id="pjPlane">${opts(planes, proj.plane)}</select>${sec ? `<label for="pjOff2">${proj.plane === 'FACE' ? '깊이 (mm)' : '평면 간격 (mm)'}</label><input id="pjOff2" type="text" inputmode="decimal" value="${esc(String(proj.off))}">` : ''}</div>
      <p class="hint" style="margin-top:6px">${guide}</p>${sec ? (proj.plane === 'FACE' ? '<p class="hint">돌출 대화상자에서 같은 면을 고르고 "면에서 띄우기"를 −깊이로 두면 단면 자리에 맞습니다.</p>' : '<p class="hint">스케치 평면을 같은 평면으로, 간격을 같은 값으로 두면 단면 자리에 그대로 돌출할 수 있습니다.</p>') : proj.plane === 'FACE' ? '<p class="hint">돌출 대화상자에서 같은 면을 스케치 평면으로 고르면(스케치 원점 = 전체 원점을 면에 투영) 바로 그 자리에 맞습니다.</p>' : '<p class="hint">스케치 평면을 같은 평면으로, 간격을 면 높이로 두면 바디에 맞게 돌출할 수 있습니다.</p>'}
      ${sec && proj.plane !== 'FACE' ? '<div class="row" style="margin-top:6px"><button class="btn primary" id="pjSec">단면 만들기</button></div>' : ''}
      ${proj.last ? `<p class="hint">마지막 투영: ${(proj.msg || []).map(t => `<b>${esc(t)}</b>`).join(' · ')}</p>` : ''}<div class="row" style="margin-top:8px"><button class="btn" id="pjUndo" ${proj.last ? '' : 'disabled'}>마지막 투영 지우기</button><button class="btn" id="pjOff">끝내기 (Esc)</button></div></section>`;
  }
  if (cam.on) h += camHTML();
  if (measure.on) {
    let m = '모델 표면의 두 점을 클릭하세요';
    if (measure.pts.length === 1) m = '두 번째 점을 클릭하세요';
    if (measure.pts.length === 2) { const [a, c] = measure.pts, d = c.clone().sub(a); m = `<b>${fmt(d.length())} mm</b><br>ΔX ${fmt(d.x)} · ΔY ${fmt(d.y)} · ΔZ ${fmt(d.z)}`; }
    h += `<section><h2>측정</h2><p class="hint">${m}</p></section>`;
  }
  h += jointsHTML() + varsHTML() + configsHTML() + wpHTML() + p3HTML();
  const box = sceneBox(), ax = { x: 'x', y: 'y', z: 'z' }[view.secAxis];
  h += `<section><h2>보기</h2><div class="fields"><label for="vSnap">그리드 스냅</label><select id="vSnap">${opts([[0.1, '0.1 mm'], [0.5, '0.5 mm'], [1, '1 mm'], [2, '2 mm'], [5, '5 mm'], [10, '10 mm']], view.snap)}</select><label for="vDisp">표시</label><select id="vDisp">${opts([['edges', '음영 + 모서리'], ['shaded', '음영'], ['render', '사실적 렌더링'], ['xray', '반투명'], ['wire', '와이어프레임'], ['draft', '구배 분석'], ['thick', '두께 분석'], ['print', '3D 프린팅 준비']], view.display)}</select>
    <label for="vSec">단면</label><select id="vSec">${opts([['off', '끄기'], ['x', 'X 방향'], ['y', 'Y 방향'], ['z', 'Z 방향']], view.section ? view.secAxis : 'off')}</select></div>
    ${view.section ? `<input type="range" id="vSecPos" min="${box.min[ax] - 1}" max="${box.max[ax] + 1}" step="0.1" value="${view.secPos}" style="width:100%;margin-top:8px" aria-label="단면 위치"><p class="hint">단면 위치 ${fmt(view.secPos)} mm</p>` : ''}
    ${view.display === 'render' ? `<p class="hint" style="margin-top:8px">바디의 <b>재질</b>(강철·황동·유리 등)에 따라 겉모습이 바뀝니다. PNG 버튼으로 이미지를 저장하세요.</p>` : ''}
    ${view.display === 'draft' ? `<div class="fields" style="margin-top:8px"><label for="vDDir">빼는 방향</label><select id="vDDir">${opts([['z', '+Z (위로)'], ['-z', '−Z (아래로)'], ['x', '+X'], ['-x', '−X'], ['y', '+Y'], ['-y', '−Y']], view.draftDir)}</select><label for="vDAng">최소 구배°</label><input id="vDAng" inputmode="decimal" value="${view.draftAng}"></div>
      <div class="legend"><i style="background:#3fa34d"></i><span>양(+) 구배 — 금형에서 잘 빠짐</span><i style="background:#e0b23a"></i><span>구배 부족 (±${fmt(view.draftAng)}° 안, 수직에 가까움)</span><i style="background:#d0453a"></i><span>음(−) 구배 — 언더컷, 반대쪽 금형</span></div>` : ''}
    ${view.display === 'thick' ? thickPanelHTML() : ''}
    ${view.display === 'print' ? printPanelHTML() : ''}
    ${exPanelHTML()}
    </section>`;
  h += `<section><h2>도움말</h2><div class="keys"><b>바디 끌기</b><span>바닥 위에서 옮기기</span><b>빈 곳 끌기</b><span>화면 회전</span><b>오른쪽 끌기</b><span>화면 이동</span><b>휠</b><span>확대·축소</span><b>Shift+클릭</b><span>여러 개 선택</span><b>방향키</b><span>조금씩 옮기기 (Shift ×10)</span><b>PgUp/PgDn</b><span>위아래로</span><b>D</b><span>바닥에 놓기</span><b>H</b><span>솔리드/구멍 전환</span><b>Ctrl+D/G</b><span>복제 / 그룹</span><b>Ctrl+A</b><span>모두 선택</span><b>E</b><span>돌출</span><b>X</b><span>분해도 켜기/끄기</span><b>Delete</b><span>선택한 바디 지우기</span><b>Ctrl+Z/Y</b><span>실행 취소/다시</span><b>Esc</b><span>취소</span></div>
    <p class="hint" style="margin-top:8px">타임라인의 피처를 누르면 값을 고칠 수 있고, 스케치를 바꾸면 모델이 다시 계산됩니다.</p></section>`;
  panel.innerHTML = h;
}
function renderTimeline() {
  const counts = {};
  let h = `<span class="tl-label">타임라인</span>`;
  const list = featureList(), na = activeList().length, bar = `<button class="tl-bar" data-roll aria-label="롤백 막대" title="롤백 막대 — 끌면 그 앞 피처까지만 계산합니다 (←/→)"></button>`;
  list.forEach((f, i) => {
    counts[f.type] = (counts[f.type] || 0) + 1;
    if (i === na && list.length) h += bar;
    const rolled = i >= na;
    const cls = ['chip', errors[f.id] && !rolled ? 'err' : '', f.suppressed ? 'sup' : '', rolled ? 'rolled' : '', editing && editing.feat.id === f.id ? 'on' : ''].join(' ');
    const tip = rolled ? '롤백 막대 뒤 — 계산하지 않습니다' : errors[f.id] || NAMES[f.type];
    h += `<button class="${cls}" data-fid="${f.id}" title="${esc(tip + ' · 끌어서 순서 바꾸기')}">${ICON[f.type]} ${NAMES[f.type]}${counts[f.type]}</button>`;
  });
  if (list.length && na === list.length) h += bar;
  if (na < list.length) h += `<button class="btn tl-end" data-rollend title="롤백 막대를 끝으로 — 모든 피처 계산">끝으로 ⏭</button>`;
  if (!state.features.length && !editing) h += `<span class="muted">피처가 여기에 순서대로 쌓입니다</span>`;
  tl.innerHTML = h;
}

// ---------------------------------------------------------------- 명령
function startFeature(type) {
  if (editing) cancelEdit(false);
  loftPick = 'spine'; p3Pick = null;
  if (type === 'pipe' && !(state.paths3 || []).length) { flash('먼저 3D 스케치를 만드세요 — 3D 스케치 버튼으로 공간에 점을 찍습니다'); return; }
  measureOff();
  const f = { id: state.nextFid, type, ...clone(DEFAULTS[type]) };
  if (PROFILED.includes(type)) {
    if (!view.sketch) { view.sketch = true; }
  }
  if ((type === 'boolean' || type === 'move' || type === 'pattern' || type === 'mirror' || type === 'scale' || type === 'split' || type === 'mold' || type === 'fillet3d' || type === 'chamfer3d' || type === 'shell' || type === 'infill' || type === 'hole' || type === 'boss' || type === 'vent' || type === 'flange' || type === 'pushpull' || type === 'taper' || type === 'rib' || type === 'copy' || type === 'mate' || type === 'wrap' || type === 'cthread') && !bodies.length) { flash('먼저 바디를 만드세요 — 돌출이나 상자부터 시작합니다'); return; }
  if (selBody) { if ('body' in f) f.body = selBody; if (type === 'pattern') f.more = [...selSet].filter(x => x !== selBody); if (type === 'boolean') { f.target = selBody; f.tools = [...selSet].filter(x => x !== selBody); } }
  const last = bodies.length ? bodies[bodies.length - 1].id : '';
  if (type === 'mate') { // 고른 바디(없으면 마지막 바디)를 움직이고, 함께 고른 다른 바디(없으면 그 앞 바디)를 기준으로
    if (bodies.length < 2) { flash('조립 맞춤에는 바디가 두 개 이상 필요합니다'); return; }
    f.body = selBody || last; f.ref = [...selSet].find(x => x !== f.body) || [...bodies].reverse().find(b => b.id !== f.body).id;
  }
  if (type === 'flange') { // 고른 바디가 판금이 아니면 마지막 판금 바디
    const isSh = id => { const m = /^b(\d+)$/.exec(id || ''); return !!(m && state.features.some(x => String(x.id) === m[1] && x.type === 'sheet')); };
    if (!isSh(f.body)) { const sb = [...bodies].reverse().find(b => isSh(b.id)); if (!sb) { flash('먼저 판금 바디를 만드세요 — 판금 버튼으로 열린 선을 굽힌 판을 만듭니다'); return; } f.body = sb.id; }
  }
  if ('body' in f && !f.body) f.body = last;
  if ('target' in f && !f.target) f.target = last;
  if (type === 'pipe') { const ok = w => { try { p3Calc(w); return true; } catch (_) { return false; } }; f.p3 = p3For0 || ([...state.paths3].reverse().find(ok) || state.paths3[state.paths3.length - 1]).id; }
  editing = { feat: f, isNew: true };
  if (type !== 'loft' && !pathOnly(type) && PROFILED.includes(type)) { const r = regions.length === 1 ? regions[0] : null; if (r) f.profiles = [r.key]; }
  if (type === 'sweep' || pathOnly(type)) { const open = pathCandidates(D.getEnts()).filter(c => type === 'frame' || !c.closed); if (open.length === 1) f.path = [open[0].id]; }
  regen(); renderDialog();
}
function editFeature(fid) {
  const f = state.features.find(x => x.id === fid); if (!f) return;
  if (isRolled(fid)) { flash('롤백 막대 뒤의 피처입니다 — 막대를 이 피처 뒤로 끌면 편집할 수 있습니다'); return; }
  if (editing) cancelEdit(false);
  editing = { feat: clone(f), isNew: false }; regen(); renderDialog();
}
function commitEdit() {
  if (!editing) return;
  if (errors[editing.feat.id] && !editing.feat.suppressed) return;
  checkpoint();
  const f = editing.feat, i = state.features.findIndex(x => x.id === f.id);
  if (i >= 0) state.features[i] = f; else { insertFeat(f); state.nextFid = f.id + 1; }
  editing = null; persist(); regen();
}
function cancelEdit(re = true) { editing = null; if (re) regen(); }
function deleteFeature() {
  if (!editing || editing.isNew) return;
  checkpoint(); const n = rollN(), i = state.features.findIndex(x => x.id === editing.feat.id);
  state.features = state.features.filter(x => x.id !== editing.feat.id); if (i >= 0 && i < n && state.roll != null) setRoll(n - 1); else if (state.roll != null) setRoll(state.roll);
  editing = null; persist(); regen();
}
function selected() { return [...selSet].map(findBody).filter(Boolean); }
function needSel(min = 1) {
  if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); return null; }
  const list = selected(); if (list.length < min) { flash(min > 1 ? `바디를 ${min}개 이상 고르세요 — Shift+클릭으로 여러 개 고릅니다` : '바디를 먼저 클릭해서 고르세요'); return null; }
  return list;
}
function deleteBody() {
  const list = needSel(); if (!list) return;
  checkpoint();
  for (const b of list) insertFeat({ id: state.nextFid++, type: 'remove', body: b.id });
  selectOnly(null); persist(); regen();
  flash(`${list.map(b => b.name).join(', ')}을(를) 지웠습니다 — Ctrl+Z로 되돌리거나 타임라인의 지우기 피처를 삭제하면 돌아옵니다`);
}
// 끌기·방향키·정렬·바닥에 놓기는 맨 끝의 '배치' 피처 하나에 모아 기록 (타임라인이 어지럽지 않게)
const toMat = v => v.length === 16 ? new THREE.Matrix4().fromArray(v.map(Number)) : new THREE.Matrix4().makeTranslation(+v[0] || 0, +v[1] || 0, +v[2] || 0);
function placeFeature() {
  let f = state.features[rollN() - 1];
  if (!f || f.type !== 'place' || f.suppressed) { f = insertFeat({ id: state.nextFid++, type: 'place', moves: {} }); }
  return f;
}
// 크기·회전 손잡이로 바꾼 변환을 배치 피처에 합침
function addXform(bid, M) {
  checkpoint();
  const f = placeFeature(), cur = f.moves[bid];
  const N = M.clone().multiply(cur ? toMat(cur) : new THREE.Matrix4());
  f.moves[bid] = N.toArray().map(v => +v.toFixed(8));
  persist(); regen();
}
function addPlace(map) {
  const ent = Object.entries(map).filter(([, d]) => Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) > 1e-9); if (!ent.length) return;
  checkpoint();
  let f = state.features[rollN() - 1];
  if (!f || f.type !== 'place' || f.suppressed) { f = insertFeat({ id: state.nextFid++, type: 'place', moves: {} }); }
  for (const [id, d] of ent) {
    const v = f.moves[id] || [0, 0, 0];
    f.moves[id] = v.length === 16 ? new THREE.Matrix4().makeTranslation(...d).multiply(toMat(v)).toArray().map(x => +x.toFixed(8)) : v.map((x, i) => +(x + d[i]).toFixed(6));
  }
  persist(); regen();
}
function nudge(dx, dy, dz) { const list = needSel(); if (!list) return; const m = {}; for (const b of list) m[b.id] = [dx, dy, dz]; addPlace(m); }
function dropToPlane() { const list = needSel(); if (!list) return; const m = {}; for (const b of list) { b.geom.computeBoundingBox(); m[b.id] = [0, 0, -b.geom.boundingBox.min.z]; } addPlace(m); }
function alignSel(ax, where) {
  const list = needSel(2); if (!list) return;
  const all = new THREE.Box3(); list.forEach(b => { b.geom.computeBoundingBox(); all.union(b.geom.boundingBox); });
  const m = {};
  for (const b of list) { const bb = b.geom.boundingBox, d = [0, 0, 0], i = 'xyz'.indexOf(ax);
    d[i] = where === 'min' ? all.min[ax] - bb.min[ax] : where === 'max' ? all.max[ax] - bb.max[ax] : (all.min[ax] + all.max[ax]) / 2 - (bb.min[ax] + bb.max[ax]) / 2; m[b.id] = d; }
  addPlace(m);
}
function duplicateSel() {
  const list = needSel(); if (!list) return;
  checkpoint(); const ns = [];
  for (const b of list) { const f = { id: state.nextFid++, type: 'copy', body: b.id, dx: 10, dy: 10, dz: 0 }; insertFeat(f); const nid = 'b' + f.id; const p = { ...(state.props[b.id] || {}) }; delete p.name; state.props[nid] = p; ns.push(nid); }
  selSet = new Set(ns); selBody = ns[ns.length - 1]; persist(); regen();
}
function groupSel() {
  const list = needSel(2); if (!list) return;
  const isHole = b => !!(state.props[b.id] && state.props[b.id].hole);
  const solids = list.filter(b => !isHole(b)), holes = list.filter(isHole);
  if (!solids.length) { flash('구멍만으로는 그룹을 만들 수 없습니다 — 솔리드를 하나 이상 함께 고르세요'); return; }
  checkpoint();
  const t = solids[0];
  insertFeat({ id: state.nextFid++, type: 'group', target: t.id, solids: solids.slice(1).map(b => b.id), holes: holes.map(b => b.id) });
  selectOnly(t.id); persist(); regen();
}
function setHole(on) { const list = needSel(); if (!list) return; checkpoint(); for (const b of list) (state.props[b.id] ||= {}).hole = on; persist(); regen(); }
const baseZ = (type, f) => type === 'sphere' ? +f.r : type === 'torus' ? +f.r : 0;
function quickAdd(type, at, params, hole) {
  if (editing) cancelEdit(false);
  const f = { id: state.nextFid++, type, ...clone(DEFAULTS[type]), ...(params ? clone(params) : {}), op: 'new' };
  const sn = v => Math.round(v / view.snap) * view.snap, c = at || controls.target;
  f.x = +sn(c.x).toFixed(4); f.y = +sn(c.y).toFixed(4);
  f.z = +((at && at.z ? at.z : 0) + baseZ(type, f)).toFixed(4);
  if (at && at.exact) { f.x = at.x; f.y = at.y; f.z = at.z; }
  if (type === 'text3d' && at && at.body && findBody(at.body)) { f.op = f.sink ? 'cut' : 'join'; f.target = at.body; }
  checkpoint(); insertFeat(f);
  if (hole) (state.props['b' + f.id] ||= {}).hole = true;
  if (type === 'mesh' && f.fname) (state.props['b' + f.id] ||= {}).name = f.fname;
  selectOnly(f.op === 'new' ? 'b' + f.id : f.target); persist(); regen();
  if (type === 'text3d' && f.op !== 'new') flash(f.op === 'cut' ? '면에 글자를 새겼습니다 — 타임라인에서 고칠 수 있습니다' : '면에 글자를 돋을새김했습니다 — 타임라인에서 고칠 수 있습니다');
}
// 규격을 먼저 정하고 화면을 클릭해 놓기
let placing = null;
const gGhost = new THREE.Group(); scene.add(gGhost);
function armPlace(type, extra) {
  if (editing) cancelEdit(false);
  measureOff();
  const f = { ...clone(DEFAULTS[type]), ...(extra || {}), op: 'new' };
  placing = { type, f, hole: false, pos: null };
  selectOnly(null); updateGhost(); rebuildScene(); renderPanel();
  flash('화면에서 놓을 자리를 클릭하세요 — 치수는 오른쪽에서 더 고칠 수 있습니다 (Esc 취소)');
}
// 도형을 넣을 때는 무엇보다 먼저 치수를 묻는 창을 띄움 → 확인하면 (끌어다 놓은 자리가 있으면 바로) 배치
const DIMS_KEY = KEY + '.dims';
let lastDims = {}; try { lastDims = JSON.parse(localStorage.getItem(DIMS_KEY) || '{}') || {}; } catch (_) {}
function askDims(type, extra, at) {
  if (editing) cancelEdit(false); if (placing) endPlace(); measureOff();
  const f = { ...clone(DEFAULTS[type]), ...(lastDims[type] || {}), ...(extra || {}), op: 'new' };
  const defs = fieldDefs({ type, ...f }).filter(d => (d.t === 'num' || d.t === 'chk' || (type === 'text3d' && (d.t === 'txt' || (d.t === 'sel' && d.k !== 'op')))) && !['x', 'y', 'z'].includes(d.k));
  let h = `<p class="hint">${at ? '치수를 입력하면 끌어다 놓은 자리에 바로 놓입니다.' : '치수를 입력하고 확인을 누른 뒤, 화면에서 놓을 자리를 클릭하세요.'} 단위 mm · Enter 확인 · Esc 취소</p><div class="fields dimf">`;
  for (const d of defs) h += d.t === 'chk' ? `<label for="dm-${d.k}">${d.l}</label><input id="dm-${d.k}" data-dm="${d.k}" type="checkbox" ${f[d.k] ? 'checked' : ''} style="width:auto;justify-self:start">`
    : d.t === 'txt' ? `<label for="dm-${d.k}">${d.l}</label><input id="dm-${d.k}" data-dmt="${d.k}" placeholder="${esc(d.ph || '')}" value="${esc(f[d.k] ?? '')}" translate="no" autocomplete="off" maxlength="80">`
    : d.t === 'sel' ? `<label for="dm-${d.k}">${d.l}</label><select id="dm-${d.k}" data-dmt="${d.k}">${opts(d.list, f[d.k])}</select>`
    : `<label for="dm-${d.k}">${d.l}</label><input id="dm-${d.k}" data-dm="${d.k}" inputmode="decimal" autocomplete="off" value="${esc(f[d.k])}">`;
  h += `<label for="dm-hole">구멍으로</label><input id="dm-hole" type="checkbox" style="width:auto;justify-self:start"></div>`;
  if (type === 'relief' && f.grid) h += `<p class="hint">이미지 ${f.grid.w}×${f.grid.h} 칸</p>`;
  if (GEARS.includes(type)) h += `<p class="hint" id="dmGear">${esc(gearInfoText(rv({ type, ...f })))}</p><p class="hint">놓은 뒤 기어를 고르고 오른쪽 패널의 [짝 기어 만들기]를 누르면 맞물리는 자리에 짝이 생깁니다.</p>`;
  if (type === 'coil') h += `<p class="hint" id="dmCoil">${esc(coilInfoText(rv(f)))}</p>`;
  if (type === 'text3d') h += `<p class="hint" id="dmText">${esc(textInfoText(rv(f)))}</p><p class="hint">글자 윤곽은 이 브라우저에 깔린 글꼴로 만듭니다. 화면에서 바디 면을 누르면 그 면에 붙습니다 — 돋을새김(결합), "안쪽으로"를 켜면 새김(잘라내기).</p>`;
  if (type === 'mesh') h += `<p class="hint"><span translate="no">${esc(f.fname)}.${esc(f.fext || 'stl')}</span> — 원래 크기 기준: ${esc(meshInfoText({ ...f, scale: 1 }))}</p>`;
  h += `<p class="dlg-err" id="dmErr"></p>`;
  const ok = () => {
    const nf = { ...f }, err = $('#dmErr');
    for (const el of document.querySelectorAll('[data-dmt]')) nf[el.dataset.dmt] = el.dataset.dmt === 'txt' ? cleanTxt(el.value) : el.value;
    for (const el of document.querySelectorAll('[data-dm]')) {
      if (el.type === 'checkbox') { nf[el.dataset.dm] = el.checked; continue; }
      const v = +el.value.replace(',', '.');
      if (el.value.trim() === '' || !isFinite(v)) { err.textContent = `${el.previousElementSibling.textContent}: 숫자를 입력하세요`; el.focus(); el.select(); return; }
      if (el.dataset.dm !== 'rz' && (v < 0 || (v === 0 && !['r2', 'r1', 'bore', 'beta', 'bl', ...(type === 'bevel' ? ['hb'] : [])].includes(el.dataset.dm)))) { err.textContent = `${el.previousElementSibling.textContent}: 0보다 큰 값을 입력하세요`; el.focus(); el.select(); return; }
      nf[el.dataset.dm] = v;
    }
    try { toolGeom({ type, ...nf, x: 0, y: 0, z: 0 }, D.getEnts()); } catch (e2) { err.textContent = e2.message; return; }
    const hole = $('#dm-hole').checked;
    const keep = {}; for (const d of defs) keep[d.k] = nf[d.k]; lastDims[type] = keep; try { localStorage.setItem(DIMS_KEY, JSON.stringify(lastDims)); } catch (_) {}
    closeSheet();
    if (at) quickAdd(type, at, nf, hole);
    else { armPlace(type, nf); if (hole) { placing.hole = true; updateGhost(); renderPanel(); } }
  };
  openSheet(`${NAMES[type]} 치수`, h, [['취소', closeSheet], ['확인 (Enter)', ok, true]]);
  xsheet.querySelector('.sheet').classList.add('sm');
  const body = $('#xsBody');
  body.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } else if (e.key === 'Escape') { e.preventDefault(); closeSheet(); } e.stopPropagation(); };
  if (type === 'text3d') { let tm = 0; body.oninput = body.onchange = () => { clearTimeout(tm); tm = setTimeout(() => { const q = { ...f }; for (const el of body.querySelectorAll('[data-dm]')) q[el.dataset.dm] = el.type === 'checkbox' ? el.checked : +el.value.replace(',', '.'); for (const el of body.querySelectorAll('[data-dmt]')) q[el.dataset.dmt] = el.value; const t = $('#dmText'); if (t) t.textContent = textInfoText(q); }, 150); }; }
  if (GEARS.includes(type)) body.oninput = body.onchange = () => { const q = { type, ...f }; for (const el of body.querySelectorAll('[data-dm]')) q[el.dataset.dm] = el.type === 'checkbox' ? el.checked : +el.value.replace(',', '.'); const t = $('#dmGear'); if (t) t.textContent = gearInfoText(q); };
  if (type === 'coil') body.oninput = body.onchange = () => { const q = { ...f }; for (const el of body.querySelectorAll('[data-dm]')) q[el.dataset.dm] = el.type === 'checkbox' ? el.checked : +el.value.replace(',', '.'); const t = $('#dmCoil'); if (t) t.textContent = coilInfoText(q); };
  const first = body.querySelector('input[data-dmt]') || body.querySelector('input[data-dm]:not([type=checkbox])'); if (first) setTimeout(() => { first.focus(); first.select(); }, 0);
}
// 표준 부품: 규격을 고르고 종류를 누르면 치수가 채워진 치수 창으로 넘어감
const STD_KEY = KEY + '.stdsize';
function openStdPart() {
  if (editing) cancelEdit(false); if (placing) endPlace();
  let cur = 'M6'; try { const v = localStorage.getItem(STD_KEY); if (STD_SIZES[v]) cur = v; } catch (_) {}
  const B = (k, name, svg) => `<button class="shape" data-sp="${k}"><svg viewBox="0 0 20 20">${svg}</svg><span>${name}</span></button>`;
  const h = `<p class="hint">규격을 고르고 부품을 누르면 표준 치수가 채워진 치수 창이 열립니다. 기어는 모듈·잇수로, 압축 스프링은 지름·피치·감은 수로 정합니다.</p>
    <div class="fields" style="margin-bottom:10px"><label for="spSize">규격 (ISO 미터 나사)</label><select id="spSize">${opts(Object.keys(STD_SIZES).map(k => [k, `${k} · 피치 ${STD_SIZES[k][0]}`]), cur)}</select></div>
    <div class="shapes">${B('bolt', '육각 볼트', '<path d="M4 3h12v4H4zM8 7v10l2 1 2-1V7M8 10h4M8 13h4"/>')}${B('socket', '소켓 볼트', '<path d="M5 3h10v5H5zM8 8v9l2 1 2-1V8M8 11h4M8 14h4M8.5 3v2h3V3"/>')}${B('nut', '육각 너트', '<path d="M10 2l7 4v8l-7 4-7-4V6z"/><circle cx="10" cy="10" r="3.2"/>')}${B('washer', '평와셔', '<circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="3.5"/>')}${B('gear', '평기어', '<circle cx="10" cy="10" r="5"/><circle cx="10" cy="10" r="1.8"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3M4.3 4.3l2.2 2.2M13.5 13.5l2.2 2.2M4.3 15.7l2.2-2.2M13.5 6.5l2.2-2.2"/>')}${B('hgear', '헬리컬 기어', '<circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="2"/><path d="M8 3l3 4M13.5 4l.5 4.5M17 8.5l-4 3M15.5 15l-4-1.5M10 17l-2-4M4 14.500l3-3M3 8l4.500 1"/>')}${B('rack', '랙 기어', '<path d="M2 16v-5h1l1.500-5h2l1.500 5h1.500l1.500-5h2l1.500 5h1.500l1-3.500h1V16z"/>')}${B('bevel', '베벨 기어', '<path d="M3 15h14l-4-9H7zM3 15v2h14v-2M7.500 6L6 15M10 6v9M12.500 6L14 15"/>')}${B('coil', '압축 스프링', '<path d="M5 3h10M5 17h10M15 3L5 6.5l10 3.5-10 3.5L15 17"/>')}</div>`;
  openSheet('표준 부품', h, [['닫기', closeSheet]]);
  xsheet.querySelector('.sheet').classList.add('sm');
  $('#xsBody').onclick = ev => {
    const b = ev.target.closest('[data-sp]'); if (!b) return;
    const size = $('#spSize').value, k = b.dataset.sp, type = k === 'socket' ? 'bolt' : k;
    try { localStorage.setItem(STD_KEY, size); } catch (_) {}
    const dims = stdDims(type, size, k === 'socket');
    $('#xsBody').onclick = null; closeSheet(); askDims(type, dims || undefined);
  };
}
function endPlace() { placing = null; disposeGroup(gGhost); renderPanel(); rebuildScene(); }
function updateGhost() {
  disposeGroup(gGhost); if (!placing) return draw();
  let g; try { g = toolGeom({ type: placing.type, ...placing.f, x: 0, y: 0, z: baseZ(placing.type, placing.f) }, D.getEnts()); } catch (err) { flash(err.message); return draw(); }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: placing.hole ? '#8d979f' : T.accent, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
  gGhost.add(m); if (placing.pos) gGhost.position.copy(placing.pos); gGhost.visible = !!placing.pos; draw();
}
function placeAt(e) {
  setNdc(e);
  const hit = ray.intersectObjects(bodyMeshes(), false)[0];
  if (placing && placing.type === 'text3d') return textPlaceAt(hit);
  const p = hit && hit.face && hit.face.normal.z > 0.7 ? hit.point.clone() : ray.ray.intersectPlane(new THREE.Plane(V3(0, 0, 1), 0), V3());
  if (!p) return null;
  const sn = v => Math.round(v / view.snap) * view.snap; p.x = sn(p.x); p.y = sn(p.y); p.z = Math.max(0, +p.z.toFixed(4));
  return p;
}
// 3D 문자는 아무 면에나: 면 법선의 주축 → 글자가 보는 쪽, 면 위 두 좌표만 스냅 (법선 방향 좌표는 면 그대로)
function textPlaceAt(hit) {
  const sn = v => Math.round(v / view.snap) * view.snap;
  if (!hit || !hit.face) { const p = ray.ray.intersectPlane(new THREE.Plane(V3(0, 0, 1), 0), V3()); if (!p) return null; p.x = sn(p.x); p.y = sn(p.y); p.z = 0; p.exact = true; p.body = ''; textSide('top'); return p; }
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld), a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], ax = a.indexOf(Math.max(...a));
  const side = ax === 2 ? (n.z > 0 ? 'top' : 'bottom') : ax === 1 ? (n.y > 0 ? 'back' : 'front') : (n.x > 0 ? 'right' : 'left');
  const p = hit.point.clone().sub(hit.object.position);
  if (ax !== 0) p.x = sn(p.x); if (ax !== 1) p.y = sn(p.y); if (ax !== 2) p.z = sn(p.z);
  for (const k of ['x', 'y', 'z']) p[k] = +p[k].toFixed(4);
  p.exact = true; p.body = hit.object.userData.bid; textSide(side); return p;
}
function textSide(side) { if (placing.f.side !== side) { placing.f.side = side; updateGhost(); } }
function pickImageFile() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try { const G = await imageToGrid(file); askDims('relief', { grid: { w: G.w, h: G.h, d: G.d } }); }
    catch (err) { flash(err.message); }
  };
  inp.click();
}
function measureOff() { if (measure.on) { measure.on = false; measure.pts = []; syncToolButtons(); rebuildMeasure(); } }
// 면에 스케치: 바디의 평평한 면을 클릭해 스케치 평면으로 정함 (처음 고르면 작업을 그 바디에 결합으로)
function pickSketchFace(f) {
  const hit = ray.intersectObjects(gBodies.children.filter(o => o.isMesh && o.userData.bid), false).filter(h => !view.section || clipPlane.distanceToPoint(h.point) >= -1e-6)[0];
  if (!hit) { flash('바디의 평평한 면을 클릭하세요 — 그 면이 스케치 평면이 됩니다'); return; }
  const b = findBody(hit.object.userData.bid); if (!b) return;
  const p = hit.point.clone().sub(hit.object.position), n = hit.face.normal.clone().normalize(), sc = geomScale(b.geom);
  if (!faceRegion(b.geom, [p.x, p.y, p.z, n.x, n.y, n.z], sc)) { flash('평평한 면이 아닙니다 — 곡면에는 스케치할 수 없습니다'); return; }
  const sn = +view.snap > 0 ? +view.snap : 0, r = V3(...p.toArray().map(v => sn ? Math.round(v / sn) * sn : v));
  r.addScaledVector(n, -n.dot(V3().subVectors(r, p)));
  for (const k of ['x', 'y', 'z']) { if (Math.abs(n[k]) < 1e-9) n[k] = 0; if (Math.abs(n[k] - Math.round(n[k])) < 1e-9) n[k] = Math.round(n[k]); }
  f.face = [r.x, r.y, r.z, n.x, n.y, n.z].map(v => +v.toFixed(5)); if (!f.forg) f.forg = 'proj';
  f.fbody = b.id; if (f.ffollow == null) f.ffollow = true; if (!numOk(f.frot)) f.frot = 0;
  if (f.op === 'new' || f.type === 'rib') { f.op = 'join'; f.target = b.id; }
  regen(); renderDialog(); flash(`스케치 면: ${b.name}`);
}
// ---------------------------------------------------------------- 바디 면·모서리 윤곽을 스케치로 투영
// 면 윤곽(바깥 + 구멍) 또는 모서리(직선·원형)를 투영 평면(XY·XZ·YZ 또는 그 면에 스케치할 때의 좌표)으로 내려 2D 스케치 도형으로 넣음.
// 원은 원, 원호 구간은 폴리선 볼록값, 나머지는 선·폴리선. 3D 실행 취소와 따로라 마지막 투영은 패널 단추로 지움.
let proj = { on: false, plane: 'XY', what: 'face', off: 0, last: null, hl: [] };
const PROJ_PLANES = [['XY', 'XY (위)'], ['XZ', 'XZ (앞)'], ['YZ', 'YZ (오른쪽)'], ['FACE', '고른 면 (그 면에 스케치할 때의 좌표)']];
const projEdgeCache = new WeakMap();
const projEdges = g => { // edgeSegs는 같은 모서리를 두 번 줄 수 있어 한 번씩만
  let s = projEdgeCache.get(g); if (s) return s;
  const q = Math.max(1e-5, geomScale(g) * 1e-6), k = P => `${Math.round(P.x / q)},${Math.round(P.y / q)},${Math.round(P.z / q)}`, seen = new Set(); s = [];
  for (const sg of edgeSegs(g)) { const a = k(sg[0]), c = k(sg[1]); if (a === c) continue; const key = a < c ? a + '|' + c : c + '|' + a; if (!seen.has(key)) { seen.add(key); s.push(sg); } }
  projEdgeCache.set(g, s); return s;
};
function projBasis(plane, fc) {
  if (plane === 'FACE') {
    const M = fc && faceMatrix({ face: fc.map(Number), forg: 'proj' });
    if (!M) throw new Error('면 좌표로 투영하려면 평평한 면을 고르세요');
    return { M: M.clone().invert(), pn: V3(+fc[3], +fc[4], +fc[5]).normalize() };
  }
  const P = isWP(plane) ? wpMatrixFor(plane) : PLANES[plane]; if (!P) throw new Error('투영 평면은 XY·XZ·YZ·face 가운데 하나입니다');
  return { M: P.clone().invert(), pn: V3(0, 0, 1).transformDirection(P) };
}
const r6 = v => +(+v).toFixed(6) || 0;
function circ3(p, q, r) {
  const ax = q.x - p.x, ay = q.y - p.y, bx = r.x - p.x, by = r.y - p.y, d = 2 * (ax * by - ay * bx);
  if (Math.abs(d) < 1e-14) return null;
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, cx = (by * a2 - ay * b2) / d, cy = (ax * b2 - bx * a2) / d;
  return { c: V2(p.x + cx, p.y + cy), r: Math.hypot(cx, cy) };
}
// 최소제곱 원 중심 (점이 고르지 않게 놓여도 중심이 쏠리지 않게)
function kasa(P) {
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0; const n = P.length, o = P[0];
  for (const q of P) { const x = q.x - o.x, y = q.y - o.y, z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sz += z; sxz += x * z; syz += y * z; }
  const M = new THREE.Matrix3().set(sxx, sxy, sx, sxy, syy, sy, sx, sy, n); if (Math.abs(M.determinant()) < 1e-18) return null;
  const r = V3(-sxz, -syz, -sz).applyMatrix3(M.invert()); return V2(o.x - r.x / 2, o.y - r.y / 2);
}
// 2D 점 목록 → 스케치 도형 하나 (원 / 선 / 원호 / 볼록값 폴리선)
function fitLoop(P, closed, tol) {
  let a = [];
  for (const q of P) if (!a.length || a[a.length - 1].distanceTo(q) > tol) a.push(q);
  if (closed && a.length > 2 && a[0].distanceTo(a[a.length - 1]) <= tol) a.pop();
  // 가시 빼기: 갔다가 거의 같은 길로 되돌아오는 점 (불리언 메시의 T자 이음이 고리에 끼어든 것)
  for (let guard = 0, hit = true; hit && guard < 50 && a.length > 3; guard++) {
    hit = false;
    for (let i = closed ? 0 : 1; i < a.length - (closed ? 0 : 1); i++) {
      const p = a[(i - 1 + a.length) % a.length], q = a[i], r = a[(i + 1) % a.length], u = V2().subVectors(p, q), w = V2().subVectors(r, q);
      if (u.length() > tol && w.length() > tol && u.dot(w) > Math.cos(3 * DEG) * u.length() * w.length()) { a.splice(i, 1); hit = true; break; }
    }
  }
  if (a.length < 2) return null;
  const n0 = a.length;
  // 원: 점이 12개 이상이고 모두 같은 반지름
  if (closed && n0 >= 12) {
    const c = kasa(a) || a.reduce((s, q) => s.add(q), V2()).multiplyScalar(1 / n0), rs = a.map(q => q.distanceTo(c)), rm = rs.reduce((s, v) => s + v, 0) / n0;
    if (rm > tol && rs.every(v => Math.abs(v - rm) <= Math.max(tol, rm * 1e-3))) return { type: 'circle', c: { x: r6(c.x), y: r6(c.y) }, r: r6(rm) };
  }
  // 한 직선 위의 가운데 점 빼기
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const straight = (p, q, r) => Math.abs(cross(p, q, r)) <= tol * p.distanceTo(r) && (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y) > 0;
  if (closed) { // 가장 긴 변이 시작하는 직선의 첫 점(꺾이는 점이나 원호와 이어지는 점)에서 시작
    const N = a.length, at = i => a[((i % N) + N) % N]; let k = 0;
    for (let i = 1; i < N; i++) if (at(i).distanceTo(at(i + 1)) > at(k).distanceTo(at(k + 1))) k = i;
    for (let g = 0; g < N && straight(at(k - 1), at(k), at(k + 1)); g++) k--;
    k = ((k % N) + N) % N; a = a.slice(k).concat(a.slice(0, k));
  }
  const b = [];
  for (let i = 0; i < a.length; i++) {
    if ((!closed && (i === 0 || i === a.length - 1)) || b.length === 0) { b.push(a[i]); continue; }
    const nx = closed ? a[(i + 1) % a.length] : a[i + 1];
    if (!straight(b[b.length - 1], a[i], nx)) b.push(a[i]);
  }
  a = b; const n = a.length;
  if (closed && n < 3) return null;
  // 원호 구간: 점 4개 이상이 한 원 위에 있고 한 걸음이 25° 이하로 같은 방향
  const segN = closed ? n : n - 1, A = k => a[k % n], out = [];
  const sgnAng = (c, p, q) => { const u = V2().subVectors(p, c), v = V2().subVectors(q, c); return Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y); };
  let s = 0;
  while (s < segN) {
    let best = s + 1, bestSum = 0;
    for (let j = s + 3; j <= segN; j++) {
      const C = circ3(A(s), A(Math.round((s + j) / 2)), A(j)); if (!C || C.r > 1e6) break;
      const tr = Math.max(tol, C.r * 2e-3); let ok = true, sg = 0, sum = 0;
      const Ls = []; for (let k = s; k < j; k++) Ls.push(A(k).distanceTo(A(k + 1))); Ls.sort((x, y) => x - y);
      if (Ls[Ls.length - 1] > Ls[Ls.length >> 1] * 3) break; // 메시 원호는 현 길이가 고름(T자 이음으로 짧게 나뉜 조각은 괜찮음) — 긴 직선 변을 큰 원으로 잘못 맞추지 않게
      for (let k = s; k < j && ok; k++) {
        const da = sgnAng(C.c, A(k), A(k + 1));
        if (Math.abs(A(k + 1).distanceTo(C.c) - C.r) > tr || Math.abs(da) > 25 * DEG || Math.abs(da) < 1e-9 || (sg && Math.sign(da) !== sg)) ok = false;
        sg = Math.sign(da); sum += da;
      }
      if (!ok || Math.abs(sum) >= TAU - 1e-6) break;
      best = j; bestSum = sum;
    }
    const p = { x: r6(A(s).x), y: r6(A(s).y) };
    if (best > s + 1) p.b = +Math.tan(bestSum / 4).toFixed(9);
    out.push(p); s = best;
  }
  if (!closed) out.push({ x: r6(a[n - 1].x), y: r6(a[n - 1].y) });
  if (!closed && out.length === 2 && !out[0].b) return { type: 'line', a: { x: out[0].x, y: out[0].y }, b: { x: out[1].x, y: out[1].y } };
  return { type: 'pline', pts: out, closed };
}
// 면 윤곽 → { ents, hl(3D 강조 고리) }
function projectFace(b, fc, plane) {
  const g = b.geom, sc = geomScale(g), tol = Math.max(1e-4, sc * 1e-5), R = faceRegion(g, fc, sc);
  if (!R) throw new Error('평평한 면이 아닙니다 — 곡면은 "모서리"로 바꿔 테두리를 하나씩 투영하세요');
  const { M, pn } = projBasis(plane, [R.o.x, R.o.y, R.o.z, R.n.x, R.n.y, R.n.z]);
  if (Math.abs(pn.dot(R.n)) < 1e-3) throw new Error('면이 투영 평면에 수직이라 선으로 찌그러집니다 — 다른 투영 평면을 고르세요');
  const to3 = q => R.o.clone().addScaledVector(R.u, q.x).addScaledVector(R.v, q.y), hl = [], ents = [];
  for (const L of [R.outer, ...R.holes]) {
    const P3 = L.map(to3); hl.push(P3);
    const e = fitLoop(P3.map(P => { const Q = P.clone().applyMatrix4(M); return V2(Q.x, Q.y); }), true, tol); if (e) ents.push(e);
  }
  if (!ents.length) throw new Error('윤곽을 만들 수 없습니다');
  return { ents, hl };
}
// 모서리 (m = 모서리 가까운 점, hit = 클릭한 면 [점, 법선] — 면 좌표 투영용)
// 점 가까이에 닿은 삼각형 가운데 평평한 면을 찾음 (곡면 쪽을 클릭했거나 스크립트에서 면을 안 줬을 때)
function flatFaceNear(g, M0, near, sc) {
  const a = g.attributes.position.array, T = new THREE.Triangle(), cp = V3(), n = V3(), tried = new Set();
  for (let i = 0; i < a.length; i += 9) {
    T.a.set(a[i], a[i + 1], a[i + 2]); T.b.set(a[i + 3], a[i + 4], a[i + 5]); T.c.set(a[i + 6], a[i + 7], a[i + 8]);
    if (T.getArea() < 1e-12) continue; T.closestPointToPoint(M0, cp); if (cp.distanceTo(M0) > near) continue;
    T.getNormal(n); const c = T.getMidpoint(V3()), key = [n.x, n.y, n.z, n.dot(c)].map(v => Math.round(v * 1e3)).join(','); if (tried.has(key)) continue; tried.add(key);
    if (tried.size > 24) break;
    const R = faceRegion(g, [c.x, c.y, c.z, n.x, n.y, n.z], sc); if (R) return R;
  }
  return null;
}
// 모서리 사슬: 고른 조각에서 앞뒤로, 꼭짓점에 모서리가 둘뿐이고 30° 안으로 꺾이는 동안 이어 감 (원호·원은 잘게 나뉜 조각이라)
function edgeChain(segs, m, q, near) {
  const M0 = V3(m[0], m[1], m[2]), ln = new THREE.Line3(), cp = V3(); let si = -1, bd = Infinity;
  segs.forEach((sg, i) => { ln.set(sg[0], sg[1]); ln.closestPointToPoint(M0, true, cp); const d = cp.distanceTo(M0); if (d < bd) { bd = d; si = i; } });
  if (si < 0 || bd > near) return null;
  const key = P => `${Math.round(P.x / q)},${Math.round(P.y / q)},${Math.round(P.z / q)}`, at = new Map();
  segs.forEach((sg, i) => { for (const e of [0, 1]) { const k = key(sg[e]); let L = at.get(k); if (!L) at.set(k, L = []); L.push([i, e]); } });
  const used = new Set([si]);
  const walk = (P, dir) => {
    const out = [];
    for (let guard = 0; guard < segs.length; guard++) {
      const all = at.get(key(P)) || [], L = all.filter(([i]) => !used.has(i));
      if (all.length !== 2 || L.length !== 1) break;
      const [i, e] = L[0], Q = segs[i][1 - e], d2 = V3().subVectors(Q, P); if (d2.lengthSq() < 1e-20) break; d2.normalize();
      if (d2.dot(dir) < Math.cos(30 * DEG)) break;
      used.add(i); out.push(Q); dir = d2; P = Q;
    }
    return out;
  };
  const [A, B] = segs[si], dAB = V3().subVectors(B, A).normalize(), fwd = walk(B, dAB), bwd = walk(A, dAB.clone().negate());
  const P = [...bwd.reverse(), A, B, ...fwd]; let closed = false;
  if (P.length > 3 && key(P[0]) === key(P[P.length - 1])) { P.pop(); closed = true; }
  return { P, k: bwd.length, closed };
}
// 모서리 (m = 모서리 가까운 점, fc = 클릭한 면 [점, 법선] — 면 좌표 투영용)
function projectEdge(b, m, plane, fc) {
  const g = b.geom, sc = geomScale(g), tol = Math.max(1e-4, sc * 1e-5), segs = projEdges(g);
  // 클릭한 면이 평평하면 그 면의 경계 고리(불리언 결과의 T자 이음에도 끊기지 않음)에서 가장 가까운 변을 씀, 아니면 모서리 사슬
  const near = Math.max(0.5, sc * 0.01), M0 = V3(m[0], m[1], m[2]);
  let ch = null; const FR = (fc && faceRegion(g, fc, sc)) || flatFaceNear(g, M0, near, sc);
  if (FR) {
    const to3 = q => FR.o.clone().addScaledVector(FR.u, q.x).addScaledVector(FR.v, q.y), ln = new THREE.Line3(), cp = V3(); let best = null;
    for (const L of [FR.outer, ...FR.holes]) { const P3 = L.map(to3); for (let i = 0; i < P3.length; i++) { ln.set(P3[i], P3[(i + 1) % P3.length]); ln.closestPointToPoint(M0, true, cp); const d = cp.distanceTo(M0); if (!best || d < best.d) best = { d, P: P3, k: i }; } }
    if (best && best.d <= near) ch = { P: best.P, k: best.k, closed: true };
  }
  if (!ch) ch = edgeChain(segs, m, Math.max(1e-5, sc * 1e-6), near);
  if (!ch) throw new Error('모서리를 찾을 수 없습니다 — 바디 모서리 가까이를 클릭하세요');
  if (plane === 'FACE') { const R = FR; if (!R) throw new Error('면 좌표로 투영하려면 평평한 면 쪽에서 모서리를 클릭하세요'); fc = [R.o.x, R.o.y, R.o.z, R.n.x, R.n.y, R.n.z]; }
  const { M } = projBasis(plane, fc), to2 = P => { const Q = P.clone().applyMatrix4(M); return V2(Q.x, Q.y); };
  const lineOut = (P0, P1) => {
    const a = to2(P0), c = to2(P1);
    if (a.distanceTo(c) <= tol) throw new Error('모서리가 투영 평면에 수직이라 점으로 찌그러집니다 — 다른 투영 평면을 고르세요');
    return { ents: [{ type: 'line', a: { x: r6(a.x), y: r6(a.y) }, b: { x: r6(c.x), y: r6(c.y) } }], hl: [[P0, P1]], open: true };
  };
  // 사슬이 놓인 평면
  const P = ch.P, O = P[0], nrm = V3();
  for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; nrm.x += (a.y - c.y) * (a.z + c.z); nrm.y += (a.z - c.z) * (a.x + c.x); nrm.z += (a.x - c.x) * (a.y + c.y); }
  const far = P.reduce((best, Q) => Q.distanceTo(O) > best.distanceTo(O) ? Q : best, O), dl = V3().subVectors(far, O).normalize();
  const offLine = Q => { const d = V3().subVectors(Q, O); return d.addScaledVector(dl, -d.dot(dl)).length(); };
  if (P.every(Q => offLine(Q) <= tol)) return lineOut(ch.closed ? O : P[0], far === O ? P[P.length - 1] : far);
  if (nrm.length() < 1e-9 * sc * sc) { const Q = P.reduce((bq, X) => offLine(X) > offLine(bq) ? X : bq, O); nrm.crossVectors(dl, V3().subVectors(Q, O)); }
  nrm.normalize();
  const ptol = Math.max(tol * 10, sc * 1e-4);
  if (!P.every(Q => Math.abs(nrm.dot(V3().subVectors(Q, O))) <= ptol)) { // 평면에 놓이지 않은 곡선 (나사산 등) — 점을 그대로 투영
    const e = fitLoop(P.map(to2), ch.closed, tol); if (!e) throw new Error('모서리가 투영 평면에 수직이라 점으로 찌그러집니다 — 다른 투영 평면을 고르세요');
    return { ents: [e], hl: [P], open: !ch.closed };
  }
  const u = dl.clone(), v = V3().crossVectors(nrm, u), toP = Q => { const d = V3().subVectors(Q, O); return V2(d.dot(u), d.dot(v)); }, back = q => O.clone().addScaledVector(u, q.x).addScaledVector(v, q.y);
  const P2 = P.map(toP), fitted = fitLoop(P2, ch.closed, tol);
  if (!fitted) throw new Error('모서리를 찾을 수 없습니다 — 바디 모서리 가까이를 클릭하세요');
  const ed = { R: 0, c: null }; let ranges, full = false;
  if (fitted.type === 'circle') { ed.c = back(fitted.c); ed.R = fitted.r; ranges = [[0, TAU]]; full = true; }
  else if (fitted.type === 'line') return lineOut(back(fitted.a), back(fitted.b));
  else {
    // 고른 조각이 든 구간만 (직선이면 선, 원호면 원호)
    const mc = P2[ch.k].clone().add(P2[(ch.k + 1) % P2.length]).multiplyScalar(0.5), pts = fitted.pts, nS = fitted.closed ? pts.length : pts.length - 1;
    let best = null;
    for (let i = 0; i < nS; i++) {
      const p0 = V2(pts[i].x, pts[i].y), p1 = V2(pts[(i + 1) % pts.length].x, pts[(i + 1) % pts.length].y), bg = pts[i].b || 0;
      let d, arc = null;
      if (bg) {
        const th = 4 * Math.atan(bg), ch2 = p1.distanceTo(p0), r = ch2 / (2 * Math.sin(Math.abs(th) / 2)), h = (ch2 / 2) / Math.tan(th / 2);
        const dir = V2().subVectors(p1, p0).normalize(), c = p0.clone().add(p1).multiplyScalar(0.5).add(V2(-dir.y, dir.x).multiplyScalar(h));
        const a0 = Math.atan2(p0.y - c.y, p0.x - c.x), a1 = Math.atan2(p1.y - c.y, p1.x - c.x);
        arc = { c, r, s0: th > 0 ? a0 : a1, sw: Math.abs(th) }; d = Math.abs(mc.distanceTo(c) - r);
      } else { const t = Math.max(0, Math.min(1, V2().subVectors(mc, p0).dot(V2().subVectors(p1, p0)) / Math.max(1e-30, p1.distanceToSquared(p0)))); d = mc.distanceTo(p0.clone().lerp(p1, t)); }
      if (!best || d < best.d) best = { d, p0, p1, arc };
    }
    if (!best.arc) return lineOut(back(best.p0), back(best.p1));
    ed.c = back(best.arc.c); ed.R = best.arc.r; ranges = [[best.arc.s0, best.arc.s0 + best.arc.sw]];
  }
  const s0 = ranges[0][0], s1 = ranges[0][1];
  const at = a => ed.c.clone().addScaledVector(u, ed.R * Math.cos(a)).addScaledVector(v, ed.R * Math.sin(a));
  const ents = [], hl = [];
  for (const _ of [0]) {
    const N = Math.max(8, Math.ceil((s1 - s0) / TAU * 96)), P3 = []; for (let i = 0; i <= N; i++) P3.push(at(s0 + (s1 - s0) * i / N));
    if (full) P3.pop(); hl.push(P3);
    const P2 = P3.map(to2), bb = new THREE.Box2().setFromPoints(P2), sz = bb.getSize(V2());
    if (Math.min(sz.x, sz.y) <= tol && Math.max(sz.x, sz.y) > tol) { // 옆에서 본 원 = 선 (끝은 원 위의 정확한 극점)
      const dir = sz.x >= sz.y ? V2(1, 0) : V2(0, 1), c2 = to2(ed.c), U2 = to2(ed.c.clone().add(u)).sub(c2), W2 = to2(ed.c.clone().add(v)).sub(c2);
      const ka = U2.dot(dir), kb = W2.dot(dir), t0 = Math.atan2(kb, ka), inR = t => full || (((t - s0) % TAU) + TAU) % TAU <= s1 - s0 + 1e-9;
      const cand = [t0, t0 + Math.PI, ...(full ? [] : [s0, s1])].filter(inR).map(t => c2.clone().addScaledVector(U2, ed.R * Math.cos(t)).addScaledVector(W2, ed.R * Math.sin(t)));
      let lo = cand[0], hi = cand[0]; for (const q of cand) { if (q.dot(dir) < lo.dot(dir)) lo = q; if (q.dot(dir) > hi.dot(dir)) hi = q; }
      ents.push({ type: 'line', a: { x: r6(lo.x), y: r6(lo.y) }, b: { x: r6(hi.x), y: r6(hi.y) } }); continue;
    }
    const e = fitLoop(P2, full, tol); if (!e) continue;
    if (!full && e.type === 'pline' && e.pts.length === 2 && e.pts[0].b) { // 원호 하나 → 원호 객체
      const C = circ3(P2[0], P2[N >> 1], P2[N]);
      if (C) { const an = q => Math.atan2(q.y - C.c.y, q.x - C.c.x), nz = x => ((x % TAU) + TAU) % TAU, t0 = an(P2[0]), t1 = an(P2[N]), tm = an(P2[N >> 1]);
        const ccw = nz(tm - t0) < nz(t1 - t0); ents.push({ type: 'arc', c: { x: r6(C.c.x), y: r6(C.c.y) }, r: r6(C.r), a0: ccw ? nz(t0) : nz(t1), a1: ccw ? nz(t1) : nz(t0) }); continue; }
    }
    ents.push(e);
  }
  if (!ents.length) throw new Error('모서리가 투영 평면에 수직이라 점으로 찌그러집니다 — 다른 투영 평면을 고르세요');
  return { ents, hl, open: !full };
}
// 스케치에 이미 같은 도형이 있으면 넣지 않음 (같은 2D 스케치를 쓰는 돌출 프로파일이 겹친 선 때문에 바뀌지 않게)
function projSig(e) {
  const len = P => { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); return L; };
  const area = P => { let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p.x * q.y - q.x * p.y; } return Math.abs(A / 2); };
  const bb = P => [Math.min(...P.map(q => q.x)), Math.min(...P.map(q => q.y)), Math.max(...P.map(q => q.x)), Math.max(...P.map(q => q.y))];
  try {
    switch (e.type) {
      case 'circle': return { c: 1, bb: [e.c.x - e.r, e.c.y - e.r, e.c.x + e.r, e.c.y + e.r], v: Math.PI * e.r * e.r };
      case 'rect': { const P = [e.a, { x: e.b.x, y: e.a.y }, e.b, { x: e.a.x, y: e.b.y }]; return { c: 1, bb: bb(P), v: area(P) }; }
      case 'line': return { c: 0, ends: [e.a, e.b], v: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) };
      case 'arc': { const sw = D.arcSweep(e), a = { x: e.c.x + e.r * Math.cos(e.a0), y: e.c.y + e.r * Math.sin(e.a0) }, b = { x: e.c.x + e.r * Math.cos(e.a1), y: e.c.y + e.r * Math.sin(e.a1) }; return { c: 0, ends: [a, b], v: e.r * sw }; }
      case 'pline': { const P = D.plinePts(e); if (P.length < 2) return null; return e.closed ? { c: 1, bb: bb(P), v: area(P) } : { c: 0, ends: [P[0], P[P.length - 1]], v: len(P) }; }
    }
  } catch (err) { /* 모르는 도형 */ }
  return null;
}
function projFresh(list) {
  const old = D.getEnts().map(projSig).filter(Boolean), sz = [];
  for (const e of list) for (const v of Object.values(e.c || e.a || e.pts?.[0] || {})) sz.push(Math.abs(+v) || 0);
  const tol = Math.max(1e-3, Math.max(1, ...sz) * 1e-5), eq = (a, b) => Math.abs(a - b) <= tol, pe = (p, q) => eq(p.x, q.x) && eq(p.y, q.y);
  return list.filter(e => {
    const s = projSig(e); if (!s) return true;
    return !old.some(o => o.c === s.c && Math.abs(o.v - s.v) <= tol * Math.max(1, s.v) && (s.c ? o.bb.every((v, i) => eq(v, s.bb[i])) : (pe(o.ends[0], s.ends[0]) && pe(o.ends[1], s.ends[1])) || (pe(o.ends[0], s.ends[1]) && pe(o.ends[1], s.ends[0]))));
  });
}
function projectAdd(r) {
  const fresh = projFresh(r.ents), skipped = r.ents.length - fresh.length;
  if (!fresh.length) { flash('스케치에 이미 같은 도형이 있습니다 — 넣지 않았습니다'); proj.hl = r.hl; proj.hlOpen = !!r.open; rebuildMeasure(); draw(); return; }
  r = { ...r, ents: fresh };
  const ids = D.addEnts(r.ents); if (!ids.length) { flash('스케치에 넣을 도형이 없습니다'); return; }
  proj.last = ids; proj.hl = r.hl; proj.hlOpen = !!r.open;
  const kinds = {}; for (const e of r.ents) kinds[e.type] = (kinds[e.type] || 0) + 1;
  proj.msg = Object.entries(kinds).map(([k, c]) => `${PROJ_KIND[k] || k} ${c}`);
  flash(skipped ? `스케치에 도형 ${ids.length}개를 넣었습니다 (이미 있는 ${skipped}개는 건너뜀)` : `스케치에 도형 ${ids.length}개를 넣었습니다`); rebuildMeasure(); draw(); if (!editing) renderPanel();
}
const PROJ_KIND = { line: '직선', circle: '원', arc: '원호', pline: '폴리선' };
function projectClick(hit) {
  const b = findBody(hit.object.userData.bid); if (!b) return;
  const p = hit.point.clone().sub(hit.object.position), n = hit.face.normal.clone().normalize(), fc = [p.x, p.y, p.z, n.x, n.y, n.z];
  try {
    if (proj.what === 'edge') {
      const segs = projEdges(b.geom), tolE = camera.position.distanceTo(hit.point) * 0.02, ln = new THREE.Line3(), cp = V3(); let best = null, bd = Infinity;
      for (const [A, B] of segs) { ln.set(A, B); ln.closestPointToPoint(p, true, cp); const d = cp.distanceTo(p); if (d < bd) { bd = d; best = cp.clone(); } }
      if (!best || bd > tolE) { flash('모서리 가까이를 클릭하세요'); return; }
      projectAdd(projectEdge(b, best.toArray(), proj.plane, fc));
    } else projectAdd(projectFace(b, fc, proj.plane));
  } catch (err) { flash(err.message); }
}
// ---------------------------------------------------------------- 바디 단면을 스케치로
// 평면(XY·XZ·YZ + 간격, 또는 고른 평평한 면에서 안쪽으로 깊이)으로 바디를 잘라 나온 단면 윤곽을 스케치 도형으로.
// 삼각형마다 평면과 만나는 선분(방향 = 평면 법선 × 삼각형 법선 → 바깥 고리는 반시계)을 이어 고리 → fitLoop.
function sectionLoops(g, M, sc) { // M: 3D → 스케치 좌표(평면 z = 0), 반환: 2D 고리들 [{P:[V2], P3:[V3], closed}]
  const a = g.attributes.position.array, Mi = M.clone().invert(), q = Math.max(1e-9, sc * 1e-9), ztol = Math.max(1e-9, sc * 1e-9);
  const L = [V3(), V3(), V3()], segs = [];
  const key = p => `${Math.round(p.x / q)},${Math.round(p.y / q)}`;
  for (let i = 0; i < a.length; i += 9) {
    for (let k = 0; k < 3; k++) L[k].set(a[i + 3 * k], a[i + 3 * k + 1], a[i + 3 * k + 2]).applyMatrix4(M);
    const up = L.map(p => p.z >= -ztol); // 평면 위의 꼭짓점은 위쪽으로 침 (같은 점이 두 번 잡히지 않게)
    const nUp = up.filter(Boolean).length; if (nUp === 0 || nUp === 3) continue;
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const A = L[k], B = L[(k + 1) % 3]; if (up[k] === up[(k + 1) % 3]) continue;
      // 변을 정해진 방향(아래 → 위)으로 계산해 이웃 삼각형과 같은 점이 나오게
      const [lo, hi] = up[k] ? [B, A] : [A, B], t = (0 - lo.z) / (hi.z - lo.z || 1e-30);
      pts.push(V2(lo.x + (hi.x - lo.x) * t, lo.y + (hi.y - lo.y) * t));
    }
    if (pts.length !== 2 || pts[0].distanceTo(pts[1]) < q) continue;
    const n = V3().subVectors(L[1], L[0]).cross(V3().subVectors(L[2], L[0])), d = V2(-n.y, n.x); // ez × n
    if (d.lengthSq() < 1e-30) continue;
    const [p0, p1] = V2().subVectors(pts[1], pts[0]).dot(d) >= 0 ? pts : [pts[1], pts[0]];
    segs.push([p0, p1]);
  }
  if (!segs.length) return [];
  const from = new Map(); segs.forEach((s, i) => { const k = key(s[0]); let l = from.get(k); if (!l) from.set(k, l = []); l.push(i); });
  const used = new Uint8Array(segs.length), loops = [];
  const nextOf = (p, near) => {
    const l = from.get(key(p)); if (l) for (const j of l) if (!used[j]) return j;
    if (!near) return -1; let best = -1, bd = near; // 어긋난 끝 (꿰매지 못한 메시) — 가까운 시작점
    segs.forEach((s, j) => { if (!used[j]) { const d = s[0].distanceTo(p); if (d < bd) { bd = d; best = j; } } });
    return best;
  };
  const gap = Math.max(1e-6, sc * 1e-5);
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1; const P = [segs[i][0], segs[i][1]]; let closed = false;
    for (let guard = 0; guard < segs.length; guard++) {
      const end = P[P.length - 1];
      if (P.length > 2 && end.distanceTo(P[0]) <= gap) { P.pop(); closed = true; break; }
      const j = nextOf(end, segs.length < 20000 ? gap : 0); if (j < 0) break; used[j] = 1; P.push(segs[j][1]);
    }
    if (!closed && P.length > 2 && P[P.length - 1].distanceTo(P[0]) <= gap * 10) { P.pop(); closed = true; }
    if (P.length < 2) continue;
    loops.push({ P, P3: P.map(p => V3(p.x, p.y, 0).applyMatrix4(Mi)), closed });
  }
  return loops;
}
// 단면 평면 → { M: 3D → 스케치 좌표 (z = 0이 자르는 평면), O: 평면 위 점, n: 법선 }
function sectionBasis(plane, off, fc) {
  if (plane === 'FACE') {
    if (!fc) throw new Error('단면을 만들 평평한 면을 클릭하세요');
    const n = V3(+fc[3], +fc[4], +fc[5]); if (n.lengthSq() < 1e-12) throw new Error('법선 길이가 0입니다'); n.normalize();
    const p = V3(+fc[0], +fc[1], +fc[2]).addScaledVector(n, -(+off || 0)); // 면에서 안쪽으로 깊이만큼
    const F = faceMatrix({ face: [p.x, p.y, p.z, n.x, n.y, n.z], forg: 'proj' });
    return { M: F.clone().invert(), O: p, n };
  }
  const P = isWP(plane) ? wpMatrixFor(plane) : PLANES[plane]; if (!P) throw new Error('단면 평면은 XY·XZ·YZ·face 가운데 하나입니다');
  const W = planeMatrix(plane, off);
  return { M: W.clone().invert(), O: V3(0, 0, 0).applyMatrix4(W), n: V3(0, 0, 1).transformDirection(P) };
}
// 바디 하나의 단면 → { ents, hl } (평면 좌표 그대로 = 그 평면·간격에 스케치할 때의 좌표)
function sectionBody(b, plane, off, fc) {
  if (!isFinite(+off)) throw new Error('간격은 숫자여야 합니다');
  const g = b.geom, sc = geomScale(g), tol = Math.max(1e-4, sc * 1e-5), { M } = sectionBasis(plane, +off || 0, fc);
  const loops = sectionLoops(g, M, sc);
  if (!loops.length) throw new Error(plane === 'FACE' ? `깊이 ${fmt(+off || 0)} mm에서 바디를 지나지 않습니다 — 깊이를 바디 두께보다 작게 하세요` : '단면 평면이 바디를 지나지 않습니다 — 간격을 바꾸세요');
  const ents = [], hl = [], area = L => { let A = 0; for (let i = 0; i < L.length; i++) { const p = L[i], r = L[(i + 1) % L.length]; A += p.x * r.y - r.x * p.y; } return A / 2; };
  let open = 0;
  // 넓은 고리부터 (바깥 → 구멍), 아주 작은 조각(메시 잡음)은 버림
  const sorted = loops.map(l => ({ ...l, A: l.closed ? Math.abs(area(l.P)) : 0 })).sort((x, y) => y.A - x.A);
  for (const l of sorted) {
    if (l.closed && l.A < tol * tol * 100) continue;
    if (!l.closed) open++;
    // 삼각형 대각선이 만든 한 직선 위의 점 빼기 (원통 단면이 꼭짓점만 남아 정확한 원으로 맞춰지게)
    let P = l.P;
    for (let pass = 0; pass < 2 && P.length > 3; pass++) {
      const N = P.length, keep = P.filter((q, i) => {
        if (!l.closed && (i === 0 || i === N - 1)) return true;
        const p = P[(i - 1 + N) % N], r = P[(i + 1) % N], c = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
        return !(Math.abs(c) <= tol * 0.01 * p.distanceTo(r) && (q.x - p.x) * (r.x - q.x) + (q.y - p.y) * (r.y - q.y) > 0);
      });
      if (keep.length === P.length || keep.length < 3) break; P = keep;
    }
    let e = fitLoop(P, l.closed, tol); if (!e) continue;
    // 한 바퀴가 모두 같은 원의 원호 구간이면 원 하나로 (구·원뿔처럼 꼭짓점이 원 위에 고르게 놓이지 않은 메시)
    if (e.type === 'pline' && e.closed && e.pts.every(q => q.b)) {
      const cs = e.pts.map((q, i) => { const r = e.pts[(i + 1) % e.pts.length], th = 4 * Math.atan(q.b), ch = Math.hypot(r.x - q.x, r.y - q.y), R = ch / (2 * Math.sin(Math.abs(th) / 2)), h = (ch / 2) / Math.tan(th / 2), dx = (r.x - q.x) / ch, dy = (r.y - q.y) / ch; return { x: (q.x + r.x) / 2 - dy * h, y: (q.y + r.y) / 2 + dx * h, R }; });
      const R = cs.reduce((t, c) => t + c.R, 0) / cs.length;
      if (cs.every(c => Math.abs(c.R - R) <= Math.max(tol, R * 5e-3) && Math.hypot(c.x - cs[0].x, c.y - cs[0].y) <= Math.max(tol, R * 5e-3))) {
        const cx = cs.reduce((t, c) => t + c.x, 0) / cs.length, cy = cs.reduce((t, c) => t + c.y, 0) / cs.length;
        e = { type: 'circle', c: { x: r6(cx), y: r6(cy) }, r: r6(R) };
      }
    }
    ents.push(e); hl.push(l.P3);
  }
  if (!ents.length) throw new Error('단면 윤곽을 만들 수 없습니다');
  return { ents, hl, open: false, gaps: open };
}
function sectionAdd(list) { // [{b, r}] → 스케치에 넣기
  const all = { ents: [], hl: [] }; let gaps = 0;
  for (const { r } of list) { all.ents.push(...r.ents); all.hl.push(...r.hl); gaps += r.gaps || 0; }
  projectAdd(all);
  if (gaps) flash(`메시가 닫혀 있지 않아 단면 ${gaps}곳이 열린 선입니다`);
}
function sectionRun(only) { // 버튼: 고른 바디(없으면 보이는 바디 모두)를 패널의 평면·간격으로
  if (proj.plane === 'FACE') { flash('바디의 평평한 면을 클릭하세요 — 그 면에서 깊이만큼 안쪽을 자릅니다'); return; }
  const list = only ? [only] : selSet.size ? [...selSet].map(findBody).filter(Boolean) : bodies.filter(b => !(state.props[b.id] && state.props[b.id].hidden));
  if (!list.length) { flash('자를 바디가 없습니다'); return; }
  const out = [], errs = [];
  for (const b of list) { try { out.push({ b, r: sectionBody(b, proj.plane, proj.off, null) }); } catch (err) { errs.push(err.message); } }
  if (!out.length) { flash(errs[0] || '단면이 없습니다'); proj.hl = []; rebuildMeasure(); draw(); return; }
  sectionAdd(out);
}
function sectionClick(hit) {
  const b = findBody(hit.object.userData.bid); if (!b) return;
  if (proj.plane !== 'FACE') { sectionRun(b); return; }
  const p = hit.point.clone().sub(hit.object.position), n = hit.face.normal.clone().normalize(), R = faceRegion(b.geom, [p.x, p.y, p.z, n.x, n.y, n.z], geomScale(b.geom));
  if (!R) { flash('평평한 면이 아닙니다 — 단면 기준으로는 평평한 면을 클릭하세요'); return; }
  try { sectionAdd([{ b, r: sectionBody(b, 'FACE', proj.off, [R.o.x, R.o.y, R.o.z, R.n.x, R.n.y, R.n.z]) }]); } catch (err) { flash(err.message); }
}
// 자르는 평면 미리보기 (패널 평면·간격, 보이는 바디를 덮는 크기)
function sectionPlaneMesh() {
  if (!proj.on || proj.what !== 'section' || proj.plane === 'FACE' || !bodies.length) return null;
  const box = new THREE.Box3(); bodies.forEach(b => { if (!(state.props[b.id] && state.props[b.id].hidden)) { b.geom.computeBoundingBox(); box.union(b.geom.boundingBox); } });
  if (box.isEmpty()) return null;
  const W = planeMatrix(proj.plane, proj.off), Wi = W.clone().invert(), lb = box.clone().applyMatrix4(Wi), sz = lb.getSize(V3()), c = lb.getCenter(V3()), pad = Math.max(sz.x, sz.y) * 0.08 + 1;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(sz.x + 2 * pad, sz.y + 2 * pad), new THREE.MeshBasicMaterial({ color: T.accent, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
  m.applyMatrix4(new THREE.Matrix4().multiplyMatrices(W, new THREE.Matrix4().makeTranslation(c.x, c.y, 0))); m.renderOrder = 9; return m;
}
function projectOff() { camOff(); if (proj.on) { proj.on = false; proj.hl = []; syncToolButtons(); rebuildMeasure(); draw(); } }
// CNC 2.5D 공구 경로: 스케치의 닫힌 윤곽이나 바디의 위를 향한 평평한 면 윤곽 → 포켓·윤곽 가공 경로, 3D 미리보기, G-code
const CAM_KEYS = ['tool', 'depth', 'step', 'over', 'feed', 'plunge', 'rpm', 'safe', 'top', 'tabs', 'tabW', 'tabH', 'ramp'], CAM_STR = ['op', 'side', 'climb', 'entry', 'arcs'];
let cam = { on: false, src: 'sketch', regs: null, face: null, fbody: null, ...CAM_DEF, res: null, err: '', sig: '', hl: [], hlZ: 0, sim: false, simAt: 1, simSt: null, simObj: null, play: null, arcN: 0 };
try { const sv = JSON.parse(localStorage.getItem('draftline.cam.v1') || 'null'); if (sv && typeof sv === 'object') { const q = camCheck(sv); for (const k of [...CAM_KEYS, ...CAM_STR]) cam[k] = q[k]; } } catch (_) {}
function camSave() { try { const o = {}; for (const k of [...CAM_KEYS, ...CAM_STR]) o[k] = cam[k]; localStorage.setItem('draftline.cam.v1', JSON.stringify(o)); } catch (_) {} }
const camOpt = c => { const o = {}; for (const k of [...CAM_KEYS, ...CAM_STR]) o[k] = c[k]; return o; };
const camRoots = () => regions.filter(r => !r.parentKey);
function camRegKeys(c) { const keys = new Set(regions.map(r => r.key)); return (c.regs == null ? camRoots().map(r => r.key) : c.regs).filter(k => keys.has(k)); }
// 가공할 영역 (XY) + 윗면 높이 제안 + 강조 고리
function camSource(c) {
  if (c.src === 'face') {
    if (!c.face) throw new Error('바디의 위를 향한 평평한 면을 클릭하세요');
    const b = findBody(c.fbody); if (!b || isHole(b)) throw new Error('고른 면의 바디가 없습니다 — 면을 다시 클릭하세요');
    const sc = geomScale(b.geom), R = faceRegion(b.geom, c.face, sc);
    if (!R) throw new Error('고른 면을 찾을 수 없습니다 — 면을 다시 클릭하세요');
    if (R.n.z < 0.999) throw new Error('위(+Z)를 향한 평평한 면만 가공할 수 있습니다 (2.5D)');
    const to3 = q => R.o.clone().addScaledVector(R.u, q.x).addScaledVector(R.v, q.y), xy = L => L.map(q => { const P = to3(q); return { x: P.x, y: P.y }; });
    const z = to3(R.outer[0]).z;
    return { regs: [{ outer: xy(R.outer), holes: R.holes.map(xy) }], z, sig: `${b.id}:${b.geom.uuid}:${c.face.join(',')}` };
  }
  const keys = camRegKeys(c); if (!keys.length) throw new Error(regions.length ? '가공할 윤곽을 고르세요' : '스케치에 닫힌 윤곽이 없습니다 — 2D 화면에서 사각형·원 등을 그리세요');
  const byKey = new Map(regions.map(r => [r.key, r])), list = keys.map(k => byKey.get(k));
  const xy = L => L.map(q => ({ x: q.x, y: q.y }));
  return { regs: list.map(r => ({ outer: xy(r.outer), holes: r.holes.map(xy) })), z: null, sig: list.map(r => `${r.key}:${r.area.toFixed(6)}:${r.outer.length}`).join('|') };
}
function camCompute(c) {
  const s = camSource(c), res = camPaths(s.regs, camOpt(c));
  return { s, res };
}
function camEnsure() {
  if (!cam.on) return;
  let s; try { s = camSource(cam); } catch (e) { cam.res = null; cam.err = e.message; cam.hl = []; cam.sig = ''; return; }
  const sig = s.sig + '#' + JSON.stringify(camOpt(cam)); if (sig === cam.sig) return; cam.sig = sig;
  cam.hl = s.regs.flatMap(r => [r.outer, ...r.holes]);
  camStop(); cam.simSt = null;
  try { cam.res = camPaths(s.regs, camOpt(cam)); cam.err = ''; cam.gcode = camGcode(cam.res); cam.arcN = camGcode.arcs || 0; } catch (e) { cam.res = null; cam.err = e.message; cam.gcode = ''; }
}
function camOff() { camStop(); if (cam.on) { cam.on = false; cam.res = null; cam.sig = ''; cam.simSt = null; syncToolButtons(); rebuildMeasure(); draw(); } }
function camToggle() {
  if (editing) { flash('피처 편집을 끝낸 뒤 CNC 경로를 만드세요'); return; }
  if (cam.on) { camOff(); renderPanel(); return; }
  measureOff(); projectOff(); cam.on = true; cam.sig = ''; syncToolButtons(); camEnsure(); rebuildMeasure(); draw(); renderPanel();
}
function camClick(hit) {
  if (cam.src !== 'face') { flash('가공 대상을 "바디 윗면"으로 바꾸면 면을 클릭해 고를 수 있습니다'); return; }
  const b = findBody(hit.object.userData.bid); if (!b || isHole(b)) return;
  const p = hit.point.clone().sub(hit.object.position), n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
  if (n.z < 0.999) { flash('위(+Z)를 향한 평평한 면을 클릭하세요 (2.5D 가공은 위에서만 깎습니다)'); return; }
  const fc = [p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(6)), R = faceRegion(b.geom, fc, geomScale(b.geom));
  if (!R) { flash('평평한 면이 아닙니다'); return; }
  cam.face = fc; cam.fbody = b.id; cam.top = +(+p.z).toFixed(4);
  if (cam.op === 'profile') { b.geom.computeBoundingBox(); const d = p.z - b.geom.boundingBox.min.z; if (d > 1e-6) cam.depth = +d.toFixed(4); }
  camSave(); camEnsure(); rebuildMeasure(); draw(); renderPanel();
}
const fmtTime = s => { s = Math.ceil(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return h ? `${h}시간 ${m}분` : m ? `${m}분 ${r}초` : `${r}초`; };
function camHTML() {
  camEnsure();
  const N = (k, l, title) => `<label for="cam_${k}">${l}</label><input id="cam_${k}" data-cam="${k}" type="text" inputmode="decimal" value="${esc(String(cam[k]))}"${title ? ` title="${esc(title)}"` : ''}>`;
  let h = `<section><h2>CNC 공구 경로</h2><div class="fields"><label for="camSrc">가공 대상</label><select id="camSrc">${opts([['sketch', '스케치의 닫힌 윤곽'], ['face', '바디 윗면 (화면에서 클릭)']], cam.src)}</select>`;
  h += `<label for="camOp">가공 종류</label><select id="camOp">${opts([['pocket', '포켓 (안을 파냄)'], ['profile', '윤곽 (둘레를 따라 자름)']], cam.op)}</select>`;
  if (cam.op === 'profile') h += `<label for="camSide">자를 쪽</label><select id="camSide">${opts([['out', '바깥쪽 (부품 오려 내기)'], ['in', '안쪽 (구멍 따기)']], cam.side)}</select>`;
  const ent = cam.op === 'profile' && cam.entry === 'helix' ? 'ramp' : cam.entry;
  h += `<label for="camEntry">진입 방식</label><select id="camEntry">${opts([['plunge', '곧게 내림'], ['ramp', '램프 (고리를 따라 비스듬히)'], ...(cam.op === 'pocket' ? [['helix', '나선 (포켓 가운데에서)']] : [])], ent)}</select>`;
  if (ent !== 'plunge') h += N('ramp', '램프 각도 (°)', '진입할 때 내려가는 기울기 — 작을수록 공구에 부담이 적음');
  h += `<label for="camDir">절삭 방향</label><select id="camDir">${opts([['climb', '하향 절삭 (climb)'], ['conv', '상향 절삭 (conventional)']], cam.climb ? 'climb' : 'conv')}</select>`;
  h += N('tool', '공구 지름 (mm)', '평엔드밀 지름') + N('depth', '절삭 깊이 (mm)') + N('step', '한 번 깊이 (mm)') + (cam.op === 'pocket' ? N('over', '스텝오버 (%)', '고리 사이 간격 = 공구 지름 × %') : '') + N('feed', '이송 속도 (mm/min)') + N('plunge', '내림 속도 (mm/min)') + N('rpm', '회전수 (rpm)') + N('top', '가공 시작 높이 Z (mm)') + N('safe', '안전 높이 (mm)', '가공 시작 높이 위로 이만큼 올려 이동');
  if (cam.op === 'profile') h += N('tabs', '탭 개수', '부품이 떨어지지 않게 남기는 다리 (0 = 없음)') + (cam.tabs > 0 ? N('tabW', '탭 폭 (mm)') + N('tabH', '탭 높이 (mm)') : '');
  h += `</div><label class="prow" style="margin-top:6px"><input type="checkbox" id="camArcs" ${cam.arcs ? 'checked' : ''}> G2/G3 원호로 출력 (곡선 구간을 원호 한 줄로)</label>`;
  if (cam.src === 'sketch') {
    const sel = new Set(camRegKeys(cam));
    h += regions.length ? `<div style="margin-top:8px">${regions.map(r => `<label class="prow"><input type="checkbox" data-camr="${esc(r.key)}" ${sel.has(r.key) ? 'checked' : ''}> ${esc(r.label)}${r.holes.length ? ` · 구멍 ${r.holes.length}` : ''}<span>${fmt(r.area)} mm²</span></label>`).join('')}</div>` : '<p class="hint" style="margin-top:6px">스케치에 닫힌 윤곽이 없습니다 — 2D 화면에서 사각형·원 등을 그리세요</p>';
  } else {
    const b = cam.face && findBody(cam.fbody);
    h += `<p class="hint" style="margin-top:6px">${b ? `가공할 면: <b>${esc(b.name)}</b> · Z ${fmt(cam.face[2])} mm` : '바디의 위(+Z)를 향한 평평한 면을 클릭하세요. 그 면의 윤곽(바깥과 구멍)으로 경로를 만듭니다.'}</p>`;
  }
  if (cam.err) h += `<p class="hint err" style="margin-top:6px;color:var(--c1)">${esc(cam.err)}</p>`;
  else if (cam.res) {
    const r = cam.res, I = r.info;
    h += `<ul class="cfgres" style="margin-top:8px"><li>가공 길이 <b>${fmt(r.len.feed + r.len.plunge)} mm</b> · 급속 이동 ${fmt(r.len.rapid)} mm</li><li>깊이 단계 ${I.passes}개 · ${cam.op === 'pocket' ? `오프셋 고리 ${I.levels}겹 · ` : ''}가공한 고리 ${I.loops}개</li><li>예상 가공 시간 <b>약 ${fmtTime(r.time)}</b> (급속 ${CAM_RAPID} mm/min 가정)</li><li>Z ${fmt(r.zTop)} → ${fmt(r.zBot)} mm · 안전 높이 Z ${fmt(r.zSafe)} mm · G-code ${(cam.gcode || '').split('\n').length - 1}줄${cam.arcs ? ` · 원호 ${cam.arcN}개` : ''}</li>${camEntryLine(I)}</ul>`;
    h += `<label class="prow" style="margin-top:8px"><input type="checkbox" id="camSim" ${cam.sim ? 'checked' : ''}> 재료 제거 시뮬레이션</label>`;
    if (cam.sim) h += `<div class="row" style="margin-top:4px;align-items:center;gap:8px"><button class="btn" id="camPlay">${cam.play ? '멈춤 ■' : '재생 ▶'}</button><input type="range" id="camSimAt" min="0" max="1000" step="1" value="${Math.round(cam.simAt * 1000)}" aria-label="시뮬레이션 진행" style="flex:1"></div><p class="hint" id="camSimInfo" style="margin-top:4px">${camSimText()}</p>`;
  }
  h += `<p class="hint" style="margin-top:6px">화면의 진한 선이 가공 경로, 점선이 급속 이동입니다. 평엔드밀이 곧게 내려가므로 센터 커팅 공구를 쓰세요. 안쪽 모서리에는 공구 반지름만큼 남습니다. 기계에 넣기 전에 G-code 시뮬레이터로 확인하세요.</p>`;
  h += `<div class="row" style="margin-top:8px"><button class="btn primary" id="camSave" ${cam.res ? '' : 'disabled'}>G-code 저장</button><button class="btn" id="camOff">끝내기 (Esc)</button></div></section>`;
  return h;
}
function camEntryLine(I) {
  if (I.entry === 'plunge') return `<li>진입: 곧게 내림 ${I.plunges}번</li>`;
  const p = [];
  if (I.helix) p.push(`나선 ${I.helix}번`); if (I.ramps) p.push(`램프 ${I.ramps}번`); if (I.plunges) p.push(`곧게 내림 ${I.plunges}번`);
  return `<li>진입 ${fmt(cam.ramp)}°: ${p.join(' · ') || '없음'}${I.helixMiss ? ` — 나선 자리가 좁은 포켓 ${I.helixMiss}개는 램프로` : ''}</li>`;
}
function camSimText() {
  const st = cam.simSt; if (!st) return '';
  return `진행 ${Math.round(st.frac * 100)}% · 깎은 부피 <b>${fmt(st.removed)} mm³</b> · 남은 재료 ${fmt(st.remaining)} mm³ (소재 ${fmt(st.W)} × ${fmt(st.H)} × ${fmt(cam.res.zTop - cam.res.zBot)} mm)`;
}
function camSimRun() { if (!cam.res || !cam.sim) return; cam.simSt = camSim(cam.res, cam.simAt, cam.simSt); }
function camSimUpdate() { // 진행만 바뀜: 메시 높이·색·공구 위치만 고침
  camSimRun(); const st = cam.simSt, o = cam.simObj;
  if (st && o && o.mesh.geometry.attributes.position && o.n === st.h.length) { camSimFill(o.mesh.geometry, st); camSimTool(o.tool, st); } else rebuildMeasure();
  const el = $('#camSimInfo'); if (el) el.innerHTML = camSimText(); const sl = $('#camSimAt'); if (sl && document.activeElement !== sl) sl.value = Math.round(cam.simAt * 1000);
  draw();
}
const CAM_STOCK = new THREE.Color('#b9c2cf');
function camSimFill(g, st) {
  const P = g.attributes.position.array, C = g.attributes.color.array, zt = cam.res.zTop, D = Math.max(1e-9, zt - cam.res.zBot), acc = new THREE.Color(T.accent), c = new THREE.Color();
  for (let k = 0; k < st.h.length; k++) { P[k * 3 + 2] = st.h[k]; const u = (zt - st.h[k]) / D; c.copy(CAM_STOCK); if (u > 1e-6) c.lerp(acc, 0.35 + 0.65 * u); C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; }
  g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.computeVertexNormals();
}
function camSimTool(m, st) { m.visible = !!st.tool; if (st.tool) m.position.set(st.tool[0], st.tool[1], st.tool[2]); }
function camSimObjs() { // 소재 높이 지도 메시 + 소재 테두리 + 공구
  const st = cam.simSt, out = []; if (!st) return out;
  const { nx, ny, x0, y0, cx, cy } = st, pos = new Float32Array(nx * ny * 3), idx = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; pos[k * 3] = x0 + (i + 0.5) * cx; pos[k * 3 + 1] = y0 + (j + 0.5) * cy; }
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3)); g.setIndex(idx); camSimFill(g, st);
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); out.push(mesh);
  const zt = cam.res.zTop, zb = cam.res.zBot, X0 = x0, Y0 = y0, X1 = x0 + st.W, Y1 = y0 + st.H, E = [];
  for (const z of [zt, zb]) E.push(X0, Y0, z, X1, Y0, z, X1, Y0, z, X1, Y1, z, X1, Y1, z, X0, Y1, z, X0, Y1, z, X0, Y0, z);
  for (const [x, y] of [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]]) E.push(x, y, zt, x, y, zb);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(E, 3)); out.push(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: T.muted || '#8a94a6' })));
  const r = cam.res.opt.tool / 2, tg = new THREE.CylinderGeometry(r, r, r * 6, 24); tg.rotateX(Math.PI / 2); tg.translate(0, 0, r * 3);
  const tool = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: '#e0a030', transparent: true, opacity: 0.85 })); camSimTool(tool, st); out.push(tool);
  cam.simObj = { mesh, tool, n: st.h.length };
  return out;
}
function camStop() { if (cam.play) { cancelAnimationFrame(cam.play.raf); cam.play = null; const b = $('#camPlay'); if (b) b.textContent = '재생 ▶'; } }
function camPlay() {
  if (cam.play) { camStop(); return; }
  if (!cam.res) return; if (!cam.sim) { cam.sim = true; }
  if (cam.simAt >= 1) { cam.simAt = 0; cam.simSt = null; }
  const dur = 8000, f0 = cam.simAt; cam.play = { t0: performance.now(), raf: 0 };
  const step = (now) => { if (!cam.play) return; cam.simAt = Math.min(1, f0 + (now - cam.play.t0) / dur * (1 - 0)); camSimUpdate(); if (cam.simAt >= 1) { camStop(); return; } cam.play.raf = requestAnimationFrame(step); };
  const b = $('#camPlay'); if (b) b.textContent = '멈춤 ■';
  cam.play.raf = requestAnimationFrame(step);
}
function camChange(t) {
  if (t.id === 'camSim') { cam.sim = t.checked; camStop(); if (cam.sim) { cam.simSt = null; camSimRun(); } else cam.simSt = null; rebuildMeasure(); draw(); renderPanel(); return true; }
  if (t.id === 'camEntry') cam.entry = ['ramp', 'helix'].includes(t.value) ? t.value : 'plunge';
  else if (t.id === 'camArcs') cam.arcs = t.checked;
  else if (t.id === 'camSrc') { const was = cam.src; cam.src = t.value === 'face' ? 'face' : 'sketch'; if (was === 'face' && cam.src === 'sketch') cam.top = 0; }
  else if (t.id === 'camOp') cam.op = t.value === 'profile' ? 'profile' : 'pocket';
  else if (t.id === 'camSide') cam.side = t.value === 'in' ? 'in' : 'out';
  else if (t.id === 'camDir') cam.climb = t.value !== 'conv';
  else if (t.dataset.camr) { const s = new Set(camRegKeys(cam)); t.checked ? s.add(t.dataset.camr) : s.delete(t.dataset.camr); cam.regs = regions.map(r => r.key).filter(k => s.has(k)); }
  else if (t.dataset.cam) {
    const k = t.dataset.cam; let v = NaN; try { v = exprValue(t.value); } catch (_) {}
    if (!isFinite(v)) { flash('숫자를 넣으세요'); renderPanel(); return true; }
    cam[k] = k === 'tabs' ? Math.round(v) : v;
  } else return false;
  camSave(); camEnsure(); rebuildMeasure(); draw(); renderPanel(); return true;
}
function camExport() {
  camEnsure(); if (!cam.res) { flash(cam.err || '경로가 없습니다'); return; }
  if (download(`draftline-${cam.op}.nc`, cam.gcode, 'text/plain')) flash(`G-code를 저장했습니다 (${cam.gcode.split('\n').length - 1}줄)`);
}
function camLines() { // 미리보기: 가공(진한 선)·급속(점선)·대상 윤곽
  const out = []; if (!cam.on) return out;
  if (cam.hl.length) {
    const z = cam.res ? cam.res.zTop : cam.src === 'face' && cam.face ? cam.face[2] : cam.top;
    for (const L of cam.hl) { const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(L.map(q => V3(q.x, q.y, z))), new THREE.LineBasicMaterial({ color: '#3fa34d', depthTest: false })); l.renderOrder = 9; out.push(l); }
  }
  if (!cam.res) return out;
  cam.simObj = null;
  if (cam.sim) { if (!cam.simSt) camSimRun(); return out.concat(camSimObjs()); }
  const cut = [], fast = []; let prev = null;
  for (const m of cam.res.moves) { if (prev) (m.t === 'rapid' ? fast : cut).push(...prev, ...m.p); prev = m.p; }
  if (cut.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cut, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: T.accent, depthTest: false })); l.renderOrder = 10; out.push(l); }
  if (fast.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fast, 3)); const sz = Math.max(1, cam.res.opt.tool); const l = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: T.muted || '#8a94a6', dashSize: sz * 0.6, gapSize: sz * 0.4, depthTest: false })); l.computeLineDistances(); l.renderOrder = 10; out.push(l); }
  return out;
}
function projectUndo() { if (!proj.last) return; D.removeEnts(proj.last); proj.last = null; proj.hl = []; proj.msg = []; rebuildMeasure(); draw(); renderPanel(); flash('마지막 투영을 지웠습니다'); }
function flash(msg) { const el = $('#flash3d'); if (!el) return; el.textContent = msg; el.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => el.hidden = true, 2800); }
function syncToolButtons() { document.querySelectorAll('[data-cmd3d="measure"]').forEach(b => b.setAttribute('aria-pressed', measure.on)); document.querySelectorAll('[data-cmd3d="project"]').forEach(b => b.setAttribute('aria-pressed', proj.on)); document.querySelectorAll('[data-cmd3d="cnc"]').forEach(b => b.setAttribute('aria-pressed', cam.on)); document.querySelectorAll('[data-cmd3d="explode"]').forEach(b => b.setAttribute('aria-pressed', view.explode > 0)); }

function propLocked() { if (!state.features.length) return false; return !!state.propLock || bodies.some(b => /^prop/.test((state.props[b.id] || {}).tag || '')); }
const PROP_LOCK_MSG = '소품 생성기로 만든 총기 모델은 STL·OBJ·3MF로 내보낼 수 없습니다 — PNG 이미지와 사격장은 쓸 수 있어요';
function exportMesh(kind) {
  if (propLocked()) { flash(PROP_LOCK_MSG); return; }
  const list = bodies.filter(b => selBody ? b.id === selBody : !(state.props[b.id] && state.props[b.id].hidden));
  if (!list.length) { flash('내보낼 바디가 없습니다'); return; }
  const grp = new THREE.Group(); list.forEach(b => { const m = new THREE.Mesh(b.geom); m.name = b.name; grp.add(m); }); grp.updateMatrixWorld(true);
  const text = kind === 'stl' ? new STLExporter().parse(grp, { binary: false }) : new OBJExporter().parse(grp);
  const what = selBody ? `선택한 바디 (${list[0].name})` : `보이는 바디 ${list.length}개`;
  D.openText(`${kind.toUpperCase()} 내보내기`, `${what}를 mm 단위로 내보냈습니다. ${kind === 'stl' ? '3D 프린터 슬라이서(Cura, PrusaSlicer 등)에서 열 수 있습니다.' : 'Blender 등 3D 프로그램에서 열 수 있습니다.'}`, text, `draftline.${kind}`);
}

// ---------------------------------------------------------------- 분해도 · 구배 분석 · 간섭 검사
const EX_MODES = [['radial', '중심에서 사방으로'], ['x', 'X 방향만'], ['y', 'Y 방향만'], ['z', 'Z 방향만']];
const EX_MAX = 100000;
function exModeOk(m) { return EX_MODES.some(e => e[0] === m) ? m : 'radial'; }
// 바디마다 직접 정한 분해 방향·거리 (100%일 때 옮길 양, mm) — state.props[id].ex = [x, y, z]
function exOwn(id) { const v = (state.props[id] || {}).ex; return Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number' && isFinite(x) && Math.abs(x) <= EX_MAX) ? V3(v[0], v[1], v[2]) : null; }
function exVisible() { return bodies.filter(b => !(state.props[b.id] && state.props[b.id].hidden)); }
// 100%일 때의 이동량: {id → {c: 원래 가운데, d: 이동량, own: 직접 정함, k: 단계 순서}}
function explodePlan() {
  const out = new Map(), vis = exVisible(); if (vis.length < 2) return out;
  const all = new THREE.Box3(), cs = new Map(), sz = new Map();
  for (const b of vis) { b.geom.computeBoundingBox(); all.union(b.geom.boundingBox); cs.set(b.id, b.geom.boundingBox.getCenter(V3())); sz.set(b.id, b.geom.boundingBox.getSize(V3())); }
  const C = all.getCenter(V3()), mode = exModeOk(view.exMode);
  if (mode === 'radial') for (const b of vis) out.set(b.id, { c: cs.get(b.id), d: cs.get(b.id).clone().sub(C).multiplyScalar(1.2) });
  else { // 한 축으로만: 가운데 좌표 순서대로 줄 세우고(같은 자리면 만든 순서), 겹친 바디도 벌어지게 순서 간격을 더함
    const ax = mode, S = Math.max(1e-6, ...vis.map(b => sz.get(b.id)[ax])) * 0.6, n = vis.length;
    const order = vis.map((b, i) => ({ b, i, v: cs.get(b.id)[ax] })).sort((p, q) => Math.abs(p.v - q.v) > 1e-6 ? p.v - q.v : p.i - q.i);
    order.forEach((o, r) => { const d = V3(); d[ax] = (o.v - C[ax]) * 1.2 + (r - (n - 1) / 2) * S; out.set(o.b.id, { c: cs.get(o.b.id), d }); });
  }
  for (const b of vis) { const o = exOwn(b.id); if (o) { out.get(b.id).d = o; out.get(b.id).own = true; } }
  // 차례로 벌리기: 멀리 가는 바디부터 (같으면 나중에 만든 바디부터)
  [...out.entries()].map(([id, v], i) => ({ v, i, L: v.d.length() })).filter(o => o.L > 1e-9).sort((p, q) => Math.abs(q.L - p.L) > 1e-6 ? q.L - p.L : q.i - p.i).forEach((o, k, a) => { o.v.k = k; o.v.n = a.length; });
  return out;
}
function exFactor(v, u) {
  if (!view.exSeq || v.k == null) return u;
  const p = Math.min(1, u), t = Math.max(0, Math.min(1, p * v.n - v.k)), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  return e * Math.max(1, u);
}
function explodeOffsets() {
  const out = new Map(); if (!(view.explode > 0)) return out;
  for (const [id, v] of explodePlan()) out.set(id, v.d.clone().multiplyScalar(exFactor(v, view.explode)));
  return out;
}
// 분해 선: 원래 가운데 → 옮긴 가운데 점선
function explodeLines(exo) {
  if (!view.exLines || !(view.explode > 0)) return;
  const plan = explodePlan(), pos = [];
  for (const [id, v] of plan) { const o = exo.get(id); if (!o || o.length() < 1e-6) continue; pos.push(v.c.x, v.c.y, v.c.z, v.c.x + o.x, v.c.y + o.y, v.c.z + o.z); }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const ls = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: T.accent, dashSize: Math.max(0.5, sceneBox().getSize(V3()).length() / 80), gapSize: Math.max(0.35, sceneBox().getSize(V3()).length() / 120), transparent: true, opacity: 0.85 }));
  ls.computeLineDistances(); ls.userData.exLine = true; gBodies.add(ls);
  const dg = new THREE.BufferGeometry(), dp = []; for (let i = 0; i < pos.length; i += 6) dp.push(pos[i], pos[i + 1], pos[i + 2]);
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
  const pts = new THREE.Points(dg, new THREE.PointsMaterial({ color: T.accent, size: 6, sizeAttenuation: false })); pts.userData.exLine = true; gBodies.add(pts);
}
let exAnim = 0;
function animateExplode(to, dur) {
  if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); return; }
  const vis = exVisible();
  if (to > 0 && vis.length < 2) { flash('분해도는 바디가 2개 이상일 때 쓸 수 있습니다'); return; }
  const from = view.explode, t0 = performance.now(), id = ++exAnim, plan = view.exSeq ? explodePlan() : null;
  const T0 = dur || (plan ? Math.min(6000, Math.max(450, 380 * Math.max(1, ...[...plan.values()].map(v => v.n || 0)))) : 450);
  const step = now => { if (id !== exAnim) return; const t = Math.min(1, (now - t0) / T0), e = plan ? t : (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2); view.explode = from + (to - from) * e; rebuildScene(); if (t < 1) requestAnimationFrame(step); else { syncToolButtons(); renderPanel(); } };
  requestAnimationFrame(step);
}
function exPanelHTML() {
  const on = view.explode > 0, p = explodePlan(), nOwn = [...p.values()].filter(v => v.own).length;
  return `<label class="hint" for="vExp" style="display:block;margin-top:10px">분해도 ${Math.round(view.explode * 100)}% (X)</label><input type="range" id="vExp" min="0" max="1.5" step="0.01" value="${view.explode}" style="width:100%">
    <div class="fields" style="margin-top:6px"><label for="vExMode">분해 방향</label><select id="vExMode">${opts(EX_MODES, exModeOk(view.exMode))}</select></div>
    <label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="vExSeq" ${view.exSeq ? 'checked' : ''}> 한 바디씩 차례로</label>
    <label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" id="vExLines" ${view.exLines ? 'checked' : ''}> 분해 선 표시</label>
    <div class="row" style="margin-top:6px"><button class="btn" id="vExPlay">${on ? '다시 모으기 ⏮' : '분해 재생 ▶'}</button>${nOwn ? `<button class="btn" id="vExReset">직접 정한 방향 모두 지우기</button>` : ''}</div>
    ${nOwn ? `<p class="hint" style="margin-top:4px">방향을 직접 정한 바디 ${nOwn}개</p>` : ''}<p class="hint" style="margin-top:4px">바디를 하나 고르면 그 바디의 분해 방향·거리를 직접 정할 수 있습니다.</p>`;
}
function exBodyHTML(b) {
  const p = explodePlan().get(b.id), own = exOwn(b.id), d = p ? p.d : V3();
  if (!p) return '';
  const f = (k, l) => `<label for="bEx${k}">${l}</label><input id="bEx${k}" data-bex="${k.toLowerCase()}" autocomplete="off" value="${own ? esc(String(+own[k.toLowerCase()].toFixed(4))) : ''}" placeholder="${fmt(d[k.toLowerCase()])}">`;
  return `<p class="hint" style="margin:12px 0 4px">분해 방향·거리 (100%일 때, mm)${own ? ' · 직접 정함' : ' · 자동'}</p><div class="fields">${f('X', '분해 X')}${f('Y', '분해 Y')}${f('Z', '분해 Z')}</div>${own ? `<div class="row" style="margin-top:6px"><button class="btn" id="bExAuto">자동으로</button></div>` : ''}`;
}
// 렌더링용 부드러운 법선: 같은 위치의 꼭짓점끼리, 면 각도가 35° 안이면 법선을 평균 (곡면은 매끈, 모서리는 날카롭게)
const smoothCache = new WeakMap();
function smoothGeom(g) {
  let nrm = smoothCache.get(g);
  if (!nrm) {
    const a = g.attributes.position.array, nt = a.length / 9, fn = new Float32Array(nt * 3), fw = new Float32Array(nt * 3), groups = new Map(), cosT = Math.cos(35 * DEG);
    const p = V3(), q = V3(), r = V3(), n = V3(), t = V3(), R4 = v => Math.round(v * 1e4);
    for (let f = 0; f < nt; f++) {
      const i = f * 9; p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
      n.subVectors(q, p).cross(t.subVectors(r, p)); fw[f * 3] = n.x; fw[f * 3 + 1] = n.y; fw[f * 3 + 2] = n.z; n.normalize(); fn[f * 3] = n.x; fn[f * 3 + 1] = n.y; fn[f * 3 + 2] = n.z;
      for (let k = 0; k < 3; k++) { const j = i + k * 3, key = R4(a[j]) + ',' + R4(a[j + 1]) + ',' + R4(a[j + 2]); let l = groups.get(key); if (!l) groups.set(key, l = []); l.push(f * 3 + k); }
    }
    nrm = new Float32Array(a.length);
    for (const l of groups.values()) for (const v of l) {
      const f = (v / 3) | 0; let x = 0, y = 0, z = 0;
      for (const u of l) { const h = (u / 3) | 0; if (fn[f * 3] * fn[h * 3] + fn[f * 3 + 1] * fn[h * 3 + 1] + fn[f * 3 + 2] * fn[h * 3 + 2] >= cosT) { x += fw[h * 3]; y += fw[h * 3 + 1]; z += fw[h * 3 + 2]; } }
      const L = Math.hypot(x, y, z) || 1; nrm[v * 3] = x / L; nrm[v * 3 + 1] = y / L; nrm[v * 3 + 2] = z / L;
    }
    smoothCache.set(g, nrm);
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', g.attributes.position); out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}
function draftGeom(g) {
  const src = g.index ? g.toNonIndexed() : g, a = src.attributes.position.array, col = new Float32Array(a.length);
  const dir = { z: V3(0, 0, 1), '-z': V3(0, 0, -1), x: V3(1, 0, 0), '-x': V3(-1, 0, 0), y: V3(0, 1, 0), '-y': V3(0, -1, 0) }[view.draftDir] || V3(0, 0, 1);
  const th = Math.sin((+view.draftAng || 0) * DEG), G = new THREE.Color('#3fa34d'), Y = new THREE.Color('#e0b23a'), Rr = new THREE.Color('#d0453a');
  const p = V3(), q = V3(), r = V3(), n = V3(), t = V3();
  for (let i = 0; i < a.length; i += 9) {
    p.set(a[i], a[i + 1], a[i + 2]); q.set(a[i + 3], a[i + 4], a[i + 5]); r.set(a[i + 6], a[i + 7], a[i + 8]);
    n.subVectors(q, p).cross(t.subVectors(r, p)).normalize();
    const s = n.dot(dir), c = s >= th - 1e-9 ? G : s <= -th + 1e-9 && th > 0 ? Rr : Math.abs(s) < th ? Y : s > 0 ? G : Rr;
    for (let k = 0; k < 3; k++) { col[i + k * 3] = c.r; col[i + k * 3 + 1] = c.g; col[i + k * 3 + 2] = c.b; }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', src.attributes.position); out.setAttribute('normal', src.attributes.normal || (src.computeVertexNormals(), src.attributes.normal)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
// 벽 두께 분석: 표면을 잘게 나눈 점마다 안쪽 법선 방향으로 광선을 쏘아 맞은편 벽까지 거리 → 색
const TH_MAXTRI = 60000, TH_NONE = new THREE.Color('#9aa3ab');
const TH_STOPS = [['#d0453a', 0], ['#e0b23a', 1 / 3], ['#3fa34d', 2 / 3], ['#3d72c8', 1]].map(([c, t]) => [new THREE.Color(c), t]);
const thickCache = new WeakMap();
function thickRay(bvh, p, n, sc, ray) { // p에서 −n으로: 맞은편 벽까지 거리 (못 맞히면 null)
  const eps = sc * 1e-6; ray.direction.copy(n).negate(); ray.origin.copy(p).addScaledVector(ray.direction, eps);
  const h = bvh.raycastFirst(ray, THREE.DoubleSide); return h ? h.distance + eps : null;
}
// 잘게 나눈 삼각형(pos)과 꼭짓점마다 두께(val, 못 잰 곳 NaN), 삼각형 넓이·가운데 두께
function thickData(g) {
  let d = thickCache.get(g); if (d) return d;
  const t0 = performance.now(), src = g.index ? g.toNonIndexed() : g, a = src.attributes.position.array, nT = a.length / 9;
  g.computeBoundingBox(); const sc = Math.max(1e-6, g.boundingBox.getSize(V3()).length());
  const A = V3(), B = V3(), C = V3(), N = V3(), e1 = V3(), e2 = V3(), P = V3(), Q = V3(), ray = new THREE.Ray();
  const len = new Float32Array(nT); let L = sc / 60, tot = 0;
  for (let i = 0; i < nT; i++) { A.fromArray(a, i * 9); B.fromArray(a, i * 9 + 3); C.fromArray(a, i * 9 + 6); len[i] = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)); }
  const count = L => { let s = 0; for (let i = 0; i < nT; i++) { const k = Math.min(24, Math.max(1, Math.ceil(len[i] / L))); s += k * k; } return s; };
  for (let it = 0; it < 30 && (tot = count(L)) > TH_MAXTRI; it++) L *= Math.sqrt(tot / TH_MAXTRI) * 1.05;
  const bvh = bvhOf(g), pos = new Float32Array(tot * 9), val = new Float32Array(tot * 3), area = new Float32Array(tot), mid = new Float32Array(tot), cache = new Map();
  const q = sc * 1e-6, key = (p, n) => `${Math.round(p.x / q)},${Math.round(p.y / q)},${Math.round(p.z / q)},${Math.round(n.x * 1e4)},${Math.round(n.y * 1e4)},${Math.round(n.z * 1e4)}`;
  let w = 0;
  for (let i = 0; i < nT; i++) {
    A.fromArray(a, i * 9); B.fromArray(a, i * 9 + 3); C.fromArray(a, i * 9 + 6);
    e1.subVectors(B, A); e2.subVectors(C, A); N.crossVectors(e1, e2); const ar = N.length() / 2; if (!(ar > 0)) continue; N.normalize();
    const cx = (A.x + B.x + C.x) / 3, cy = (A.y + B.y + C.y) / 3, cz = (A.z + B.z + C.z) / 3;
    const k = Math.min(24, Math.max(1, Math.ceil(len[i] / L))), sub = ar / (k * k);
    const at = (u, v, out) => out.copy(A).addScaledVector(e1, u / k).addScaledVector(e2, v / k);
    const sample = p => { const kk = key(p, N); let r = cache.get(kk); if (r === undefined) { Q.set(p.x + (cx - p.x) * 0.01, p.y + (cy - p.y) * 0.01, p.z + (cz - p.z) * 0.01); r = thickRay(bvh, Q, N, sc, ray); if (r == null) r = NaN; cache.set(kk, r); } return r; };
    const tri = (u0, v0, u1, v1, u2, v2) => {
      let s = 0, m = 0;
      for (const [u, v] of [[u0, v0], [u1, v1], [u2, v2]]) { at(u, v, P); pos[w * 9 + m * 3] = P.x; pos[w * 9 + m * 3 + 1] = P.y; pos[w * 9 + m * 3 + 2] = P.z; const r = sample(P); val[w * 3 + m] = r; s += r; m++; }
      area[w] = sub; mid[w] = s / 3; w++;
    };
    for (let u = 0; u < k; u++) for (let v = 0; v < k - u; v++) { tri(u, v, u + 1, v, u, v + 1); if (u + v < k - 1) tri(u + 1, v, u + 1, v + 1, u, v + 1); }
  }
  d = { pos: pos.subarray(0, w * 9), val: val.subarray(0, w * 3), area: area.subarray(0, w), mid: mid.subarray(0, w), n: w, sc, ms: performance.now() - t0 };
  thickCache.set(g, d); return d;
}
// 두께 통계: 최소(가장 얇은 점)·최대·넓이 평균·얇은 곳(기준 미만) 넓이 비율, 못 잰 넓이 비율
function thickStats(g, thin) {
  const d = thickData(g); let mn = Infinity, mi = -1, mx = -Infinity, sa = 0, sv = 0, st = 0, sn = 0;
  for (let i = 0; i < d.n; i++) {
    const ar = d.area[i], m = d.mid[i];
    if (!isFinite(m)) { sn += ar; continue; }
    sa += ar; sv += ar * m; if (m < thin) st += ar;
    for (let k = 0; k < 3; k++) { const v = d.val[i * 3 + k]; if (v < mn) { mn = v; mi = i * 3 + k; } if (v > mx) mx = v; }
  }
  if (mi < 0) return null;
  const t = (mi / 3 | 0) * 9, a = V3().fromArray(d.pos, t), nb = V3().fromArray(d.pos, t + 3).sub(a), nn = V3().fromArray(d.pos, t + 6).sub(a).cross(nb).negate().normalize();
  return { min: mn, max: mx, avg: sv / sa, thinPct: 100 * st / (sa + sn), nonePct: 100 * sn / (sa + sn), at: V3().fromArray(d.pos, mi * 3), nrm: nn, n: d.n };
}
function thickColor(v, out) {
  if (!isFinite(v)) return out.copy(TH_NONE);
  const lo = +view.thMin, hi = Math.max(lo + 1e-9, +view.thMax), t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  if (v <= lo) return out.copy(TH_STOPS[0][0]);
  for (let i = 1; i < TH_STOPS.length; i++) if (t <= TH_STOPS[i][1]) { const [c0, t0] = TH_STOPS[i - 1], [c1, t1] = TH_STOPS[i]; return out.copy(c0).lerp(c1, (t - t0) / (t1 - t0)); }
  return out.copy(TH_STOPS[TH_STOPS.length - 1][0]);
}
function thickGeom(g) {
  const d = thickData(g), col = new Float32Array(d.pos.length), c = new THREE.Color();
  for (let i = 0; i < d.n * 3; i++) { thickColor(d.val[i], c); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.computeVertexNormals();
  return out;
}
// 보기 패널: 기준 두께 칸, 색 범례, 바디마다 최소·평균·최대·얇은 곳 비율, 누른 점의 두께
function thickPanelHTML() {
  const lo = +view.thMin, hi = +view.thMax, list = (selSet.size ? selected() : bodies).filter(b => !isHole(b) && !(state.props[b.id] && state.props[b.id].hidden));
  let h = `<div class="fields" style="margin-top:8px"><label for="vThMin">얇은 기준 (mm)</label><input id="vThMin" inputmode="decimal" value="${fmt(lo)}"><label for="vThMax">두꺼운 기준 (mm)</label><input id="vThMax" inputmode="decimal" value="${fmt(hi)}"></div>
    <div class="legend"><i style="background:#d0453a"></i><span>얇음 (${fmt(lo)} mm 이하)</span><i style="background:#e0b23a"></i><span>조금 얇음</span><i style="background:#3fa34d"></i><span>보통</span><i style="background:#3d72c8"></i><span>두꺼움 (${fmt(hi)} mm 이상)</span><i style="background:#9aa3ab"></i><span>잴 수 없음 (열린 메시)</span></div>`;
  if (thickPick) h += `<p class="hint" id="thPick"><span>누른 점의 두께:</span> <b>${thickPick.d == null ? '맞은편 벽을 찾지 못했습니다' : fmtS(thickPick.d) + ' mm'}</b></p>`;
  else h += `<p class="hint">바디 표면을 누르면 그 점의 두께를 잽니다.</p>`;
  if (!list.length) return h;
  h += '<div class="thres">';
  for (const b of list.slice(0, 12)) {
    const s = thickStats(b.geom, lo);
    h += s ? `<p class="hint"><b>${esc(b.name)}</b> <span>· 최소 ${fmtS(s.min)} · 평균 ${fmtS(s.avg)} · 최대 ${fmtS(s.max)} mm · 얇은 곳 ${fmtS(s.thinPct)}%</span>${s.nonePct > 0.05 ? ` <span>· 잴 수 없는 곳 ${fmtS(s.nonePct)}%</span>` : ''} <button class="btn" data-thin="${esc(b.id)}">가장 얇은 곳</button></p>`
      : `<p class="hint"><b>${esc(b.name)}</b> <span>· 두께를 잴 수 없습니다</span></p>`;
  }
  if (list.length > 12) h += `<p class="hint">바디를 고르면 그 바디만 봅니다 (${list.length}개 중 12개 표시)</p>`;
  return h + '</div>';
}
// 화면에서 누른 점의 두께 (hit.face.normal = 삼각형 법선, 분해 이동량 ex는 빼고)
let thickPick = null;
function thickAt(b, p, n) { const g = b.geom; g.computeBoundingBox(); const sc = Math.max(1e-6, g.boundingBox.getSize(V3()).length()); const r = thickRay(bvhOf(g), p, n, sc, new THREE.Ray()); return r == null ? null : r; }
function thickMarker() {
  if (view.display !== 'thick' || !thickPick) return;
  const b = findBody(thickPick.bid); if (!b) { thickPick = null; return; }
  thickPick.d = thickAt(b, thickPick.p, thickPick.n); // 모델이 바뀌었으면 다시 잼
  const ex = explodeOffsets().get(b.id) || V3(), p = thickPick.p.clone().add(ex), n = thickPick.n, col = '#e0115f', sz = Math.max(2, sizeAt(p) * 0.03);
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); s.position.copy(p); s.scale.setScalar(sizeAt(p) * 0.007); s.renderOrder = 12; gMeasure.add(s);
  if (thickPick.d != null) {
    const q = p.clone().addScaledVector(n, -thickPick.d), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, q]), new THREE.LineDashedMaterial({ color: col, depthTest: false, dashSize: sz * 0.12, gapSize: sz * 0.08 }));
    l.computeLineDistances(); l.renderOrder = 12; gMeasure.add(l);
    const s2 = s.clone(); s2.position.copy(q); gMeasure.add(s2);
  }
  const sp = labelSprite(thickPick.d == null ? '—' : `${fmtS(thickPick.d)} mm`, col, sz * 0.7); sp.position.copy(p).addScaledVector(camera.up, sz * 0.6); gMeasure.add(sp);
}
// 3D 프린팅 준비: 출력 방향(위쪽)·임계 각도로 오버행 면, 서포트 기둥(격자), 층 슬라이스, 재료·시간 대략 추정
// 바디마다 따로 출력한다고 보고 각 바디의 가장 낮은 점이 출력판(베드)
const PR_DIRS = [['z', '+Z (위로)'], ['-z', '−Z (뒤집어서)'], ['x', '+X'], ['-x', '−X'], ['y', '+Y'], ['-y', '−Y']];
const PR_VEC = { z: [0, 0, 1], '-z': [0, 0, -1], x: [1, 0, 0], '-x': [-1, 0, 0], y: [0, 1, 0], '-y': [0, -1, 0] };
const PR_MATS = [['pla', 'PLA', 1.24], ['petg', 'PETG', 1.27], ['abs', 'ABS', 1.04], ['nylon', '나일론', 1.14], ['tpu', 'TPU', 1.21]];
const PR_DEF = { prDir: 'z', prAng: 45, prLayer: 0.2, prGrid: 2, prSup: true, prSlice: 0, prInfill: 20, prSpeed: 50, prMat: 'pla' };
const PR_WALL = 0.8, PR_LINE = 0.4, PR_SUPFILL = 0.15, PR_LAYER_S = 1.5, PR_MAXCOL = 40000, PR_MAXLINES = 8000;
const prCache = new WeakMap();
function prOpts(o) { // 설정 검사 → 오류 문구 문자열 또는 정리한 값
  o = { ...PR_DEF, ...o };
  const dir = PR_VEC[o.prDir] ? o.prDir : null; if (!dir) return '출력 방향은 z·-z·x·-x·y·-y 가운데 하나입니다';
  const n = k => { const v = +o[k]; return isFinite(v) ? v : NaN; };
  const ang = n('prAng'), layer = n('prLayer'), grid = n('prGrid'), inf = n('prInfill'), spd = n('prSpeed');
  if (!(ang >= 0 && ang <= 89)) return '임계 각도는 0° ~ 89°여야 합니다';
  if (!(layer >= 0.01 && layer <= 5)) return '층 높이는 0.01 ~ 5 mm여야 합니다';
  if (!(grid >= 0.2 && grid <= 100)) return '서포트 간격은 0.2 ~ 100 mm여야 합니다';
  if (!(inf >= 0 && inf <= 100)) return '채움 비율은 0 ~ 100%여야 합니다';
  if (!(spd > 0 && spd <= 1000)) return '출력 속도는 0보다 크고 1000 mm/s 이하여야 합니다';
  const mat = PR_MATS.find(m => m[0] === o.prMat) || PR_MATS[0];
  return { dir, D: V3(...PR_VEC[dir]), ang, layer, grid, inf, spd, mat, sup: o.prSup !== false, slice: Math.max(0, Math.floor(+o.prSlice || 0)) };
}
function viewPrOpts() { const o = prOpts(view); return typeof o === 'string' ? prOpts({}) : o; }
// 삼각형 분류(0 = 보통, 1 = 오버행, 2 = 출력판에 닿는 바닥), 넓이·서포트 기둥
function printData(g, o) {
  let byKey = prCache.get(g); if (!byKey) prCache.set(g, byKey = new Map());
  const key = [o.dir, o.ang, o.grid].join('|'); let d = byKey.get(key); if (d) return d;
  const t0 = performance.now(), src = g.index ? g.toNonIndexed() : g, a = src.attributes.position.array, nT = a.length / 9, D = o.D;
  g.computeBoundingBox(); const sc = Math.max(1e-6, g.boundingBox.getSize(V3()).length()), tol = Math.max(1e-6, sc * 1e-6);
  let hmin = Infinity, hmax = -Infinity;
  for (let i = 0; i < a.length; i += 3) { const h = a[i] * D.x + a[i + 1] * D.y + a[i + 2] * D.z; if (h < hmin) hmin = h; if (h > hmax) hmax = h; }
  const sOver = Math.sin(o.ang * DEG), cls = new Uint8Array(nT), A = V3(), B = V3(), C = V3(), N = V3(), e = V3();
  let area = 0, over = 0, base = 0;
  for (let t = 0; t < nT; t++) {
    A.fromArray(a, t * 9); B.fromArray(a, t * 9 + 3); C.fromArray(a, t * 9 + 6);
    N.subVectors(B, A).cross(e.subVectors(C, A)); const ar = N.length() / 2; if (!(ar > 0)) continue; N.normalize(); area += ar;
    const down = -N.dot(D);
    if (down > 1 - 1e-6 && Math.max(A.dot(D), B.dot(D), C.dot(D)) - hmin <= tol * 10) { cls[t] = 2; base += ar; }
    else if (down > sOver + 1e-9) { cls[t] = 1; over += ar; }
  }
  // 서포트: 격자 기둥마다 위에서 아래로 광선 → 아래를 향한 오버행 면 아래 빈 곳(다음 윗면 또는 출력판까지)
  const fb = faceBasis(D), U = fb.x, W = fb.y;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) { const u = a[i] * U.x + a[i + 1] * U.y + a[i + 2] * U.z, v = a[i] * W.x + a[i + 1] * W.y + a[i + 2] * W.z; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
  let gs = o.grid; const cols = () => Math.max(1, Math.ceil((u1 - u0) / gs - 1e-9)) * Math.max(1, Math.ceil((v1 - v0) / gs - 1e-9));
  while (cols() > PR_MAXCOL) gs *= 1.25;
  const bvh = bvhOf(g), ray = new THREE.Ray(), segs = []; let supVol = 0, nCol = 0, supTop = 0;
  // 칸 가운데 표본 (칸 넓이 = gs²), 모서리에 딱 걸리지 않게 아주 조금 비킴
  const nu = Math.max(1, Math.ceil((u1 - u0) / gs - 1e-9)), nv = Math.max(1, Math.ceil((v1 - v0) / gs - 1e-9)), ou = (u1 - u0 - nu * gs) / 2 + gs * (0.5 + 1.37e-4), ov = (v1 - v0 - nv * gs) / 2 + gs * (0.5 + 2.11e-4);
  if (over > 0) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = u0 + ou + i * gs, v = v0 + ov + j * gs;
    ray.origin.set(0, 0, 0).addScaledVector(U, u).addScaledVector(W, v).addScaledVector(D, hmax + sc * 0.01 + 1); ray.direction.copy(D).negate();
    const hs = bvh.raycast(ray, THREE.DoubleSide); if (!hs.length) continue;
    const L = [];
    for (const h of hs) { const ht = h.point.dot(D), nd = h.face.normal.dot(D); if (Math.abs(nd) < 1e-9) continue; L.push({ ht, nd, over: -nd > sOver + 1e-9 }); }
    L.sort((p, q) => q.ht - p.ht);
    const M = []; for (const h of L) { const m = M[M.length - 1]; if (m && Math.abs(m.ht - h.ht) <= tol * 10 && (m.nd > 0) === (h.nd > 0)) { m.over = m.over || h.over; continue; } M.push(h); }
    for (let k = 0; k < M.length; k++) {
      const h = M[k]; if (!(h.nd < 0 && h.over) || h.ht - hmin <= tol * 10) continue;
      let lo = hmin; for (let m = k + 1; m < M.length; m++) if (M[m].nd > 0) { lo = M[m].ht; break; }
      const len = h.ht - lo; if (!(len > tol * 10)) continue;
      supVol += len * gs * gs; nCol++; if (lo <= hmin + tol * 10) supTop++;
      if (segs.length < PR_MAXLINES) { const p = V3().addScaledVector(U, u).addScaledVector(W, v); segs.push(p.clone().addScaledVector(D, h.ht), p.addScaledVector(D, lo)); }
    }
  }
  d = { cls, area, over, base, hmin, hmax, sc, supVol, nCol, gs, segs, vol: Math.abs(triVolume(a)), ms: performance.now() - t0 };
  byKey.set(key, d); return d;
}
// 통계 + 재료·시간 추정
function printStats(g, o) {
  const d = printData(g, o), H = d.hmax - d.hmin, layers = Math.max(1, Math.ceil(H / o.layer - 1e-9));
  const shell = Math.min(d.vol, d.area * PR_WALL), part = shell + (d.vol - shell) * o.inf / 100, sup = o.sup ? d.supVol * PR_SUPFILL : 0;
  const grams = (part + sup) / 1000 * o.mat[2], sec = (part + sup) / (PR_LINE * o.layer * o.spd) + layers * PR_LAYER_S;
  return { ...d, H, layers, part, sup, grams, min: sec / 60, overPct: d.area > 0 ? 100 * d.over / d.area : 0 };
}
// 층 슬라이스: k번째 층(1부터) 가운데 높이에서 자른 단면 고리(3D 점)·넓이
function printSlice(g, o, k) {
  const d = printData(g, o), h = d.hmin + (k - 0.5) * o.layer; if (!(h < d.hmax)) return { h, loops: [], area: 0 };
  const fb = faceBasis(o.D), M = new THREE.Matrix4().makeBasis(fb.x, fb.y, o.D).invert().premultiply(new THREE.Matrix4().makeTranslation(0, 0, -h));
  const loops = sectionLoops(g, M, d.sc).filter(l => l.closed);
  let area = 0; for (const l of loops) { const P = l.P; let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p.x * q.y - q.x * p.y; } area += s / 2; }
  return { h, loops, area: Math.abs(area) };
}
const PR_COL = [new THREE.Color('#c3cad1'), new THREE.Color('#d0453a'), new THREE.Color('#3d72c8')];
function printGeom(g, o) {
  const d = printData(g, o), src = g.index ? g.toNonIndexed() : g, col = new Float32Array(d.cls.length * 9);
  for (let t = 0; t < d.cls.length; t++) { const c = PR_COL[d.cls[t]]; for (let k = 0; k < 3; k++) { col[t * 9 + k * 3] = c.r; col[t * 9 + k * 3 + 1] = c.g; col[t * 9 + k * 3 + 2] = c.b; } }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', src.attributes.position); out.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.computeVertexNormals();
  return out;
}
const printBodies = () => (selSet.size ? selected() : bodies).filter(b => !isHole(b) && !(state.props[b.id] && state.props[b.id].hidden));
const prLayersMax = o => { let n = 0; for (const b of printBodies()) { const d = printData(b.geom, o); n = Math.max(n, Math.ceil((d.hmax - d.hmin) / o.layer - 1e-9)); } return n; };
// 화면: 서포트 기둥(주황 선)과 슬라이스 고리(분홍), 슬라이스 위쪽은 잘라 냄(바디마다 클리핑 평면)
function printClip(b, o, ex) {
  if (!(o.slice > 0)) return null; const d = printData(b.geom, o), h = d.hmin + o.slice * o.layer;
  return new THREE.Plane(o.D.clone().negate(), h + o.D.dot(ex || V3()));
}
function printOverlay(b, o, ex) {
  const out = [], d = printData(b.geom, o), clip = printClip(b, o, ex);
  if (o.sup && d.segs.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(d.segs), new THREE.LineBasicMaterial({ color: '#f0a020', transparent: true, opacity: 0.85, clippingPlanes: clip ? [clip] : [] })); l.position.copy(ex); out.push(l); }
  if (o.slice > 0) for (const L of printSlice(b.geom, o, o.slice).loops) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...L.P3, L.P3[0]]), new THREE.LineBasicMaterial({ color: '#e0115f', depthTest: false })); l.renderOrder = 11; l.position.copy(ex); out.push(l); }
  return out;
}
function printPanelHTML() {
  const o = viewPrOpts(), list = printBodies(), N = prLayersMax(o);
  let h = `<div class="fields" style="margin-top:8px"><label for="vPrDir">출력 방향 (위쪽)</label><select id="vPrDir">${opts(PR_DIRS, view.prDir)}</select>
    <label for="vPrAng">임계 각도°</label><input id="vPrAng" inputmode="decimal" value="${fmt(o.ang)}">
    <label for="vPrLayer">층 높이 (mm)</label><input id="vPrLayer" inputmode="decimal" value="${fmt(o.layer)}">
    <label for="vPrGrid">서포트 간격 (mm)</label><input id="vPrGrid" inputmode="decimal" value="${fmt(o.grid)}">
    <label for="vPrInfill">채움 비율 (%)</label><input id="vPrInfill" inputmode="decimal" value="${fmt(o.inf)}">
    <label for="vPrSpeed">출력 속도 (mm/s)</label><input id="vPrSpeed" inputmode="decimal" value="${fmt(o.spd)}">
    <label for="vPrMat">출력 재료</label><select id="vPrMat">${opts(PR_MATS.map(m => [m[0], `${m[1]} (${m[2]} g/cm³)`]), o.mat[0])}</select></div>
    <label class="chk" style="margin-top:6px"><input type="checkbox" id="vPrSup"${o.sup ? ' checked' : ''}> 서포트 기둥 표시</label>
    <div class="legend"><i style="background:#d0453a"></i><span>오버행 (수직에서 ${fmt(o.ang)}° 넘게 아래를 향함 — 서포트 필요)</span><i style="background:#3d72c8"></i><span>출력판에 닿는 바닥</span><i style="background:#c3cad1"></i><span>서포트 없이 출력됨</span><i style="background:#f0a020"></i><span>서포트 기둥</span></div>`;
  if (!list.length) return h + '<p class="hint">출력할 바디가 없습니다.</p>';
  const k = Math.min(o.slice, N);
  h += `<label for="vPrSlice" style="display:block;margin-top:8px">슬라이스 층 보기</label><input type="range" id="vPrSlice" min="0" max="${N}" step="1" value="${k}" style="width:100%" aria-label="슬라이스 층">
    <p class="hint" id="prSliceInfo">${k > 0 ? `층 ${k} / ${N} · 바닥에서 ${fmtS(k * o.layer)} mm` : `끄기 — 오른쪽으로 끌면 그 층까지만 보여 줍니다 (모두 ${N}층)`}</p>`;
  h += '<div class="thres" id="prRes">'; let tg = 0, tm = 0, ts = 0;
  for (const b of list.slice(0, 12)) {
    const s = printStats(b.geom, o); tg += s.grams; tm += s.min; ts += s.supVol;
    const sl = k > 0 ? printSlice(b.geom, o, k) : null;
    h += `<p class="hint"><b>${esc(b.name)}</b> <span>· 오버행 ${fmtS(s.over)} mm² (${fmtS(s.overPct)}%) · 바닥 ${fmtS(s.base)} mm²</span> <span>· 서포트 ${fmtS(s.supVol)} mm³ (기둥 ${s.nCol}개)</span> <span>· 높이 ${fmtS(s.H)} mm · ${s.layers}층</span> <span>· 약 ${fmtS(s.grams)} g · 약 ${prTime(s.min)}</span>${sl ? ` <span>· 이 층 단면 ${fmtS(sl.area)} mm²</span>` : ''}${s.base < 1e-9 ? ' <span class="err">· 출력판에 평평하게 닿는 면이 없습니다</span>' : ''}</p>`;
  }
  if (list.length > 1) h += `<p class="hint"><b>합계</b> <span>· 약 ${fmtS(tg)} g · 약 ${prTime(tm)}</span></p>`;
  if (list.length > 12) h += `<p class="hint">바디를 고르면 그 바디만 봅니다 (${list.length}개 중 12개 표시)</p>`;
  h += `</div><p class="hint">재료·시간은 벽 ${PR_WALL} mm + 채움 비율, 서포트 ${PR_SUPFILL * 100}% 채움으로 잡은 대략 값입니다.</p><button class="btn" id="prCmp">방향 6개 비교</button>`;
  if (prCmp) h += prCmp;
  return h;
}
const prTime = m => m < 60 ? `${Math.max(1, Math.round(m))}분` : `${Math.floor(m / 60)}시간 ${Math.round(m % 60)}분`;
let prCmp = '';
function printCompare() { // 방향 6개: 오버행 넓이·서포트 부피 → 가장 적은 방향
  const list = printBodies(); if (!list.length) return '';
  const rows = PR_DIRS.map(([k, lab]) => { const o = prOpts({ ...view, prDir: k }); if (typeof o === 'string') return null; let ov = 0, sv = 0, mn = 0; for (const b of list) { const s = printStats(b.geom, o); ov += s.over; sv += s.supVol; mn += s.min; } return { k, lab, ov, sv, mn }; }).filter(Boolean);
  const best = rows.reduce((p, q) => q.sv < p.sv - 1e-9 || (Math.abs(q.sv - p.sv) <= 1e-9 && q.ov < p.ov) ? q : p);
  return `<div class="thres" id="prCmpT">${rows.map(r => `<p class="hint"><button class="btn" data-prdir="${r.k}">${r.lab}</button> <span>· 오버행 ${fmtS(r.ov)} mm² · 서포트 ${fmtS(r.sv)} mm³ · 약 ${prTime(r.mn)}</span>${r === best ? ' <b>· 가장 적음</b>' : ''}</p>`).join('')}</div>`;
}
const isHole = b => !!(state.props[b.id] && state.props[b.id].hole);
const CL_TOUCH = 1e-3; // 두 바디 표면이 이만큼(mm) 안이면 맞닿음
const CL_GAP_MAX = 1000;
// 검사할 바디: 2개 이상 골랐으면 고른 것, 아니면 모든 바디 (구멍·숨긴 바디 제외)
const clashPool = list => (list || (selSet.size >= 2 ? selected() : bodies)).filter(b => !isHole(b) && !(state.props[b.id] && state.props[b.id].hidden));
// 두 메시 표면 사이 최소 거리와 가장 가까운 두 점 (max 넘으면 null)
function meshDist(ga, gb, max) {
  const A = bvhOf(ga), B = bvhOf(gb); B.geometry.boundsTree = B;
  const t1 = {}, t2 = {}, r = A.closestPointToGeometry(B.geometry, new THREE.Matrix4(), t1, t2, 0, max);
  return r && isFinite(t1.distance) ? { d: t1.distance, pa: t1.point.clone(), pb: t2.point.clone() } : null;
}
// 간섭 계산 (화면 상태는 안 건드림): 겹침 = 교집합 부피·무게중심·크기·작은 바디 대비 비율, 틈새 기준 안의 가까운 쌍 = 최소 거리·가장 가까운 두 점, 맞닿음 = 부피 없이 표면이 닿음
function clashCompute(pool, o = {}) {
  const gap = Math.min(CL_GAP_MAX, Math.max(0, +o.gap || 0)), touch = !!o.touch, reach = Math.max(gap, CL_TOUCH);
  const pairs = [], near = [], contact = [], geoms = {}, vol = new Map(); let skipped = 0;
  const volOf = b => { let v = vol.get(b.id); if (v === undefined) vol.set(b.id, v = Math.abs(massProps(b.geom).V)); return v; };
  pool.forEach(b => { b.geom.computeBoundingBox(); geoms[b.id] = b.geom; });
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) {
    const A = pool[i], B = pool[j], ba = A.geom.boundingBox, bb = B.geom.boundingBox, nm = { a: A.id, b: B.id, an: A.name, bn: B.name };
    const box = ba.clone().intersect(bb); let over = false;
    if (!box.isEmpty() && Math.min(...box.getSize(V3()).toArray()) >= 1e-4) {
      try {
        const g = csg(A.geom, B.geom, 'intersect'), mp = triCount(g) ? massProps(g) : null, V = mp ? Math.abs(mp.V) : 0, gs = mp ? mp.bb.getSize(V3()) : V3();
        if (V > 1e-3 && Math.min(gs.x, gs.y, gs.z) > 10 * CSG_EPS) { over = true; pairs.push({ ...nm, V, c: mp.c.clone(), size: gs.clone(), ratio: V / Math.max(1e-12, Math.min(volOf(A), volOf(B))), geom: g }); } /* 맞닿기만 한 면은 간섭 아님 */
        else g.dispose();
      } catch (_) { skipped++; continue; }
    }
    if (over || !(gap > 0 || touch) || !ba.clone().expandByScalar(reach).intersectsBox(bb)) continue;
    let d = null; try { d = meshDist(A.geom, B.geom, reach); } catch (_) { skipped++; continue; }
    if (!d) continue;
    if (d.d <= CL_TOUCH) { if (touch) contact.push({ ...nm, p: box.isEmpty() ? d.pa.clone().add(d.pb).multiplyScalar(0.5) : box.getCenter(V3()) }); } /* 닿은 점은 라이브러리가 안 채울 수 있어 두 상자가 겹친 곳 가운데 */
    else if (d.d <= gap) near.push({ ...nm, d: d.d, pa: d.pa, pb: d.pb });
  }
  near.sort((x, y) => x.d - y.d);
  return { pairs, near, contact, geoms, n: pool.length, skipped, gap, touch };
}
function clashMsg(c) {
  const parts = [];
  if (c.pairs.length) parts.push(`겹친 곳 ${c.pairs.length}군데`);
  if (c.near.length) parts.push(`가까운 곳 ${c.near.length}군데`);
  if (c.contact.length) parts.push(`맞닿은 곳 ${c.contact.length}군데`);
  return parts.length ? parts.join(' · ') : '겹치는 바디가 없습니다';
}
function runClash() {
  if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); return; }
  const pool = clashPool(); if (pool.length < 2) { flash('간섭 검사는 바디가 2개 이상 있어야 합니다'); return; }
  flash('간섭 검사 중…');
  setTimeout(() => {
    if (clash) clash.pairs.forEach(p => p.geom.dispose());
    clash = clashCompute(pool, { gap: view.clGap, touch: view.clTouch });
    flash(clashMsg(clash)); rebuildScene(); renderPanel();
  }, 30);
}
// 결과 줄 누르기: 두 바디를 고르고 그 자리로 화면을 옮김
function clashFocus(kind, i) {
  const L = !clash ? null : kind === 'o' ? clash.pairs : kind === 'n' ? clash.near : clash.contact, p = L && L[i]; if (!p) return;
  selSet = new Set([p.a, p.b]); selBody = p.b;
  const at = kind === 'o' ? p.c : kind === 'n' ? p.pa.clone().add(p.pb).multiplyScalar(0.5) : p.p, box = new THREE.Box3();
  for (const id of [p.a, p.b]) { const b = findBody(id); if (b) { b.geom.computeBoundingBox(); box.union(b.geom.boundingBox); } }
  const size = Math.max(kind === 'o' ? p.size.length() * 3 : 0, box.isEmpty() ? 20 : box.getSize(V3()).length() * 0.6, 5), dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(at); camera.position.copy(at).addScaledVector(dir, size); camera.near = size / 200; camera.far = size * 100; camera.updateProjectionMatrix(); controls.update();
  rebuildScene(); renderPanel();
}

// ---------------------------------------------------------------- 큰 창 (도면 · 부품표 · 스크립트 · 이미지)
const xsheet = $('#xsheet');
function openSheet(title, body, acts = []) {
  $('#xsTitle').textContent = title; $('#xsBody').innerHTML = body;
  const box = $('#xsActs'); box.innerHTML = '';
  for (const [label, fn, primary] of acts) { const b = document.createElement('button'); b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; b.onclick = fn; box.appendChild(b); }
  xsheet.hidden = false;
}
function closeSheet() { xsheet.hidden = true; $('#xsBody').innerHTML = ''; $('#xsBody').onkeydown = null; xsheet.querySelector('.sheet').classList.remove('sm'); }
$('#xsClose').onclick = closeSheet;
xsheet.addEventListener('pointerdown', ev => { if (ev.target === xsheet) closeSheet(); });
function download(name, data, type) {
  if (!D.canDownload) { flash('이 화면에서는 파일 저장이 막혀 있습니다 — GitHub Pages 주소에서 열어 저장하세요'); return false; }
  const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1500); return true;
}
const matOf = b => matOfP(state.props[b.id]);
function bomRows() {
  const groups = new Map();
  for (const b of bodies) {
    if (isHole(b)) continue;
    const mp = massProps(b.geom), sz = mp.bb.getSize(V3()), mat = matOf(b);
    const k = [mat[0], mat[2], Math.round(Math.abs(mp.V) * 10), ...[sz.x, sz.y, sz.z].map(v => Math.round(v * 100))].join('|');
    const g = groups.get(k); if (g) { g.qty++; g.names.push(b.name); g.ids.push(b.id); continue; }
    groups.set(k, { name: b.name, names: [b.name], ids: [b.id], mat: mat[0] === 'custom' ? `${mat[1]} ${fmt(mat[2])} g/cm³` : mat[1], density: mat[2], V: Math.abs(mp.V), size: sz, qty: 1 });
  }
  return [...groups.values()].map((g, i) => ({ ...g, no: i + 1, mass1: g.V / 1000 * g.density }));
}
function openBOM() {
  const rows = bomRows(); if (!rows.length) { flash('부품표에 넣을 바디가 없습니다'); return; }
  let tq = 0, tm = 0, h = `<table class="xtable"><thead><tr><th>번호</th><th>부품명</th><th>재질</th><th>수량</th><th>크기 (mm)</th><th>부피 (cm³)</th><th>개당 질량 (g)</th><th>합계 (g)</th></tr></thead><tbody>`;
  for (const r of rows) { tq += r.qty; tm += r.mass1 * r.qty;
    h += `<tr><td class="n">${r.no}</td><td title="${esc(r.names.join(', '))}">${esc(r.name)}${r.qty > 1 ? ` <span class="muted">외 ${r.qty - 1}</span>` : ''}</td><td>${esc(r.mat)}</td><td class="n">${r.qty}</td><td class="n">${fmt(r.size.x)} × ${fmt(r.size.y)} × ${fmt(r.size.z)}</td><td class="n">${fmt(r.V / 1000)}</td><td class="n">${fmt(r.mass1)}</td><td class="n">${fmt(r.mass1 * r.qty)}</td></tr>`; }
  h += `</tbody><tfoot><tr><td></td><td>합계</td><td></td><td class="n">${tq}</td><td></td><td></td><td></td><td class="n">${fmt(tm)}</td></tr></tfoot></table>
    <p class="hint">구멍 바디는 빼고, 재질·부피·크기가 같은 바디는 한 줄로 묶어 수량을 셉니다. 재질은 바디를 고른 뒤 오른쪽 패널에서 바꿉니다.</p>`;
  const csv = () => '﻿번호,부품명,재질,수량,X,Y,Z,부피cm3,개당질량g,합계g\n' + rows.map(r => [r.no, `"${r.name.replace(/"/g, '""')}"`, r.mat, r.qty, fmt(r.size.x), fmt(r.size.y), fmt(r.size.z), fmt(r.V / 1000), fmt(r.mass1), fmt(r.mass1 * r.qty)].join(',')).join('\n');
  openSheet('부품표 (BOM)', h, [['CSV 복사·저장', () => { closeSheet(); D.openText('부품표 CSV', '엑셀이나 구글 시트에 붙여넣거나 .csv로 저장하세요.', csv(), 'draftline-bom.csv'); }]]);
}

// ---------------------------------------------------------------- 공차 누적 분석 (이어진 치수들의 최악·통계 합)
// state.stacks = [{name, rows:[{n:이름, s:1|-1, v:기준값, q:개수, tol:{t:'pm',v}|{t:'dev',up,lo}|{t:'fit',fit}}], min, max, cp}] — 숫자 칸은 변수 수식 가능, min·max가 ''이면 목표 없음
const STK_MAX = 20, STK_ROWS = 60;
const STK_TOL = [['pm', '± 대칭'], ['dev', '위·아래 따로'], ['fit', '끼워맞춤 (ISO 286)']];
let stk = { i: 0, imp: null, msg: '' }; // 창 상태: 보고 있는 누적, 가져올 도면 치수 목록, 안내
const stkStr = v => typeof v === 'number' ? (isFinite(v) ? v : '') : typeof v === 'string' ? (v.trim() !== '' && isFinite(+v) ? +v : v.trim().slice(0, 200)) : '';
function cleanStkTol(t) {
  if (!t || typeof t !== 'object') return { t: 'pm', v: 0.1 };
  if (t.t === 'dev') return { t: 'dev', up: stkStr(t.up), lo: stkStr(t.lo) };
  if (t.t === 'fit') return { t: 'fit', fit: String(t.fit ?? '').trim().slice(0, 12) };
  return { t: 'pm', v: stkStr(t.v) };
}
function cleanStacks(v) {
  return (Array.isArray(v) ? v : []).filter(k => k && typeof k === 'object').slice(0, STK_MAX).map((k, i) => ({
    name: String(k.name ?? '').trim().slice(0, 40) || 'TS' + (i + 1), min: stkStr(k.min), max: stkStr(k.max), cp: k.cp == null || k.cp === '' ? 1 : stkStr(k.cp),
    rows: (Array.isArray(k.rows) ? k.rows : []).filter(r => r && typeof r === 'object').slice(0, STK_ROWS).map(r => ({ n: String(r.n ?? '').slice(0, 40), s: +r.s < 0 ? -1 : 1, v: stkStr(r.v), q: r.q == null || r.q === '' ? 1 : stkStr(r.q), tol: cleanStkTol(r.tol) })) }));
}
function stkRename(sub) { // 변수 이름 바꾸기
  const s = v => isExpr(v) ? sub(v) : v;
  for (const k of state.stacks || []) { for (const p of ['min', 'max', 'cp']) k[p] = s(k[p]); for (const r of k.rows) { r.v = s(r.v); r.q = s(r.q); for (const p of ['v', 'up', 'lo']) if (p in r.tol) r.tol[p] = s(r.tol[p]); } }
}
const stkNum = (v, what) => { if (v === '' || v == null) throw new Error(`${what} 칸이 비어 있습니다`); const x = exprValue(v); if (!isFinite(x)) throw new Error(`${what} 칸은 숫자여야 합니다`); return x; };
// 한 줄 → {v, q, up, lo}: 치수 자체의 허용차 (방향 적용 전)
function stkRow(r) {
  const v = stkNum(r.v, '기준값'), q = stkNum(r.q, '개수'), t = r.tol; let up, lo;
  if (!(Number.isInteger(q) && q >= 1 && q <= 1000)) throw new Error('개수는 1 ~ 1000 사이의 정수여야 합니다');
  if (t.t === 'pm') { up = stkNum(t.v, '± 공차'); if (up < 0) throw new Error('± 공차는 0 이상이어야 합니다'); lo = -up; }
  else if (t.t === 'dev') { up = stkNum(t.up, '위 허용차'); lo = stkNum(t.lo, '아래 허용차'); if (up < lo) throw new Error('위 치수 허용차가 아래 치수 허용차보다 작습니다'); }
  else {
    if (String(t.fit).includes('/')) throw new Error('끼워맞춤 짝은 구멍(H7)과 축(g6)을 두 줄로 나눠 넣으세요');
    const z = isoZone(v, t.fit); if (typeof z === 'string') throw new Error(z); up = z.up; lo = z.lo;
  }
  return { v, q, up, lo };
}
// 정규 분포의 바깥 확률 Q(z) = P(Z > z)
function normTail(z) {
  if (z < 0) return 1 - normTail(-z);
  const x = z / Math.SQRT2, t = 1 / (1 + 0.5 * x);
  return 0.5 * t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
}
// 누적 계산. 통계(RSS): 치수마다 평균 = 허용 범위 가운데, 3σ·Cp = 허용 범위 반폭인 서로 독립인 정규 분포 → 합도 정규 분포, 범위는 평균 ± 3σ
function stackCalc(k) {
  const rows = [], errs = [];
  k.rows.forEach((r, i) => { try { rows[i] = stkRow(r); } catch (err) { rows[i] = null; errs.push([i, err.message]); } });
  const out = { rows, errs, err: '' };
  if (!k.rows.length) { out.err = '치수를 한 줄 이상 넣으세요'; return out; }
  let lo = null, hi = null, cp;
  try {
    cp = stkNum(k.cp, '공정 능력 Cp'); if (!(cp > 0 && cp <= 10)) throw new Error('공정 능력 Cp는 0보다 크고 10 이하여야 합니다');
    if (k.min !== '') lo = stkNum(k.min, '목표 최소'); if (k.max !== '') hi = stkNum(k.max, '목표 최대');
    if (lo != null && hi != null && lo > hi) throw new Error('목표 최소가 목표 최대보다 큽니다');
  } catch (err) { out.err = err.message; return out; }
  if (errs.length) { out.err = `${errs[0][0] + 1}번째 줄: ${errs[0][1]}`; return out; }
  let nom = 0, mean = 0, W = 0, S = 0;
  rows.forEach((r, i) => { const s = k.rows[i].s; r.h = (r.up - r.lo) / 2; nom += s * r.q * r.v; mean += s * r.q * (r.v + (r.up + r.lo) / 2); W += r.q * r.h; S += r.q * r.h * r.h; });
  for (const r of rows) { r.wp = W > 0 ? r.q * r.h / W * 100 : 0; r.sp = S > 0 ? r.q * r.h * r.h / S * 100 : 0; }
  const R = Math.sqrt(S) / cp, sg = R / 3, eps = 1e-9, ok = (a, b) => lo == null && hi == null ? null : (lo == null || a >= lo - eps) && (hi == null || b <= hi + eps);
  Object.assign(out, { nom, mean, lo, hi, cp, sigma: sg, worst: { min: mean - W, max: mean + W, t: W }, rss: { min: mean - R, max: mean + R, t: R }, reject: null });
  out.worst.ok = ok(out.worst.min, out.worst.max); out.rss.ok = ok(out.rss.min, out.rss.max);
  if (out.worst.ok !== null) out.reject = sg > 0 ? Math.min(1, (lo == null ? 0 : normTail((mean - lo) / sg)) + (hi == null ? 0 : normTail((hi - mean) / sg))) : out.worst.ok ? 0 : 1;
  return out;
}
const stkF = v => { const r = +v.toFixed(4); return String(r === 0 ? 0 : r); };
const stkPct = p => { const v = p * 100; return v === 0 ? '0%' : v < 0.0001 ? '< 0.0001%' : `${+v.toPrecision(3)}%`; };
const stkNewName = () => { let i = 1; while ((state.stacks || []).some(k => k.name === 'TS' + i)) i++; return 'TS' + i; };
function stkRowName(k) { for (let i = 0; ; i++) { const n = String.fromCharCode(65 + i % 26) + (i >= 26 ? Math.floor(i / 26) + 1 : ''); if (!k.rows.some(r => r.n === n)) return n; } }
function stkSet(fn) { checkpoint(); state.stacks ||= []; fn(state.stacks); if (!state.stacks.length) delete state.stacks; persist(); }
function stackHTML() {
  const L = state.stacks || []; stk.i = Math.max(0, Math.min(stk.i, L.length - 1)); const k = L[stk.i], ex = ' autocomplete="off" spellcheck="false"';
  let h = `<div class="row stkh">${L.length ? `<label>누적 <select id="stSel" translate="no">${L.map((q, i) => `<option value="${i}" ${i === stk.i ? 'selected' : ''}>${esc(q.name)}</option>`).join('')}</select></label>` : ''}<button class="btn" id="stNew">누적 추가</button>${k ? `<label>누적 이름 <input data-st="name" value="${esc(k.name)}"${ex}></label><button class="btn" id="stDel">이 누적 지우기</button>` : ''}</div>`;
  if (!k) return h + `<p class="hint">이어진 치수들을 한 줄씩 넣으면 조립했을 때의 틈(또는 전체 길이)이 얼마나 흔들리는지 계산합니다. [누적 추가]를 누르세요.</p>${stk.msg ? `<p class="hint err">${esc(stk.msg)}</p>` : ''}`;
  const c = stackCalc(k), er = new Map(c.errs);
  h += `<div class="cfgwrap"><table class="cfgt stkt"><thead><tr><th>번호</th><th>치수 이름</th><th>더하기·빼기</th><th>기준값 (mm)</th><th>개수</th><th>공차 종류</th><th>공차 값 (mm)</th><th>치수 허용차</th><th>최악 기여</th><th>통계 기여</th><th></th></tr></thead><tbody>`;
  k.rows.forEach((r, i) => {
    const q = c.rows[i], t = r.tol, inp = (f, v, l) => `<input data-st="${f}" data-r="${i}" value="${esc(v)}" aria-label="${l}"${ex}>`;
    h += `<tr><td class="n">${i + 1}</td><td>${inp('n', r.n, '치수 이름')}</td><td><select data-st="s" data-r="${i}" aria-label="더하기·빼기"><option value="1" ${r.s > 0 ? 'selected' : ''}>+</option><option value="-1" ${r.s < 0 ? 'selected' : ''}>−</option></select></td><td>${inp('v', r.v, '기준값')}</td><td>${inp('q', r.q, '개수')}</td><td><select data-st="tt" data-r="${i}" aria-label="공차 종류">${opts(STK_TOL, t.t)}</select></td><td>`
      + (t.t === 'pm' ? `± ${inp('tv', t.v, '± 공차')}` : t.t === 'dev' ? `${inp('tu', t.up, '위 허용차')} / ${inp('tl', t.lo, '아래 허용차')}` : inp('tf', t.fit, '끼워맞춤 기호'))
      + `</td><td class="n" translate="no">${q ? (Math.abs(q.up + q.lo) < 1e-9 ? '±' + stkF(q.up) : `${fmtDev(q.up)} / ${fmtDev(q.lo)}`) : '–'}</td><td class="n">${q && q.wp != null ? fmt(+q.wp.toFixed(1)) + '%' : '–'}</td><td class="n">${q && q.sp != null ? fmt(+q.sp.toFixed(1)) + '%' : '–'}</td><td><button class="btn" data-strm="${i}" aria-label="이 줄 지우기" title="이 줄 지우기">✕</button></td></tr>`;
    if (er.has(i)) h += `<tr><td></td><td colspan="10" class="stke">${esc(er.get(i))}</td></tr>`;
  });
  h += `</tbody></table></div><div class="row stkh"><button class="btn" id="stAdd">줄 추가</button><button class="btn" id="stImp">도면 치수에서 가져오기</button></div>`;
  if (stk.imp && stk.imp.length) h += `<div class="row stkh"><span class="hint">누르면 그 치수의 지금 값과 공차가 줄로 들어갑니다:</span>${stk.imp.map((d, i) => `<button class="btn" data-stim="${i}" translate="no">${d.n}. ${esc(d.label)}</button>`).join('')}</div>`;
  if (stk.msg) h += `<p class="hint err">${esc(stk.msg)}</p>`;
  h += `<div class="row stkh"><label>목표 최소 <input data-st="min" value="${esc(k.min)}"${ex}></label><label>목표 최대 <input data-st="max" value="${esc(k.max)}"${ex}></label><label>공정 능력 Cp <input data-st="cp" value="${esc(k.cp)}"${ex}></label></div>`;
  if (c.err) return h + `<p class="hint err" id="stErr">${esc(c.err)}</p>` + STK_HINT;
  const vd = o => o === null ? '–' : o ? '<b class="stok">합격</b>' : '<b class="stke">불합격</b>', line = (t, r) => `<tr><td>${t}</td><td class="n">${stkF(r.min)}</td><td class="n">${stkF(r.max)}</td><td class="n">±${stkF(r.t)}</td><td>${vd(r.ok)}</td></tr>`;
  h += `<table class="xtable" id="stRes"><thead><tr><th>계산 방법</th><th>누적 최소</th><th>누적 최대</th><th>누적 폭</th><th>목표 판정</th></tr></thead><tbody>${line('최악 (모두 한쪽 끝)', c.worst)}${line('통계 (RSS, ±3σ)', c.rss)}</tbody></table>`;
  const big = c.rows.reduce((b, r, i) => r.sp > (b < 0 ? 0 : c.rows[b].sp) ? i : b, -1);
  h += `<p class="hint" id="stInfo"><span>누적 기준값 ${stkF(c.nom)} mm</span> · <span>평균 ${stkF(c.mean)} mm</span> · <span>표준 편차 ${stkF(c.sigma)} mm</span>${c.reject === null ? '' : ` · <span>목표를 벗어날 확률 ${stkPct(c.reject)}</span>`}</p>`;
  if (big >= 0 && k.rows.length > 1) h += `<p class="hint"><span>가장 크게 흔드는 치수:</span> <b translate="no">${big + 1}. ${esc(k.rows[big].n)}</b> <span>(통계 기여 ${fmt(+c.rows[big].sp.toFixed(1))}%) — 공차를 줄이려면 여기부터</span></p>`;
  if (c.reject !== null && !c.worst.ok && c.rss.ok) h += `<p class="hint">최악으로는 목표를 벗어나지만 통계로는 안에 듭니다 — 많이 만들 때는 대개 괜찮고, 하나하나가 꼭 맞아야 하면 공차를 줄이세요.</p>`;
  return h + STK_HINT;
}
const STK_HINT = `<p class="hint">틈을 한 바퀴 도는 치수를 차례로 넣습니다: 틈을 넓히는 치수(예: 상자 안쪽 폭)는 +, 좁히는 치수(예: 안에 넣는 부품 두께)는 −. 같은 부품이 여러 개면 개수를 쓰세요. 숫자 칸에는 변수 수식도 됩니다.</p><p class="hint">최악은 모든 치수가 한꺼번에 나쁜 쪽 끝일 때의 범위, 통계는 치수마다 따로 정규 분포로 흩어진다고 볼 때의 ±3σ 범위입니다. Cp 1은 공차 폭이 ±3σ와 같은 공정이고, 정밀한 공정일수록 큽니다 (흔히 1.33).</p>`;
function stackCSV(k) {
  const c = stackCalc(k), q = s => `"${String(s).replace(/"/g, '""')}"`;
  let s = '\ufeff번호,치수 이름,더하기·빼기,기준값,개수,위 허용차,아래 허용차,최악 기여 %,통계 기여 %\n' + k.rows.map((r, i) => { const w = c.rows[i]; return [i + 1, q(r.n), r.s > 0 ? '+' : '-', ...(w ? [stkF(w.v), w.q, stkF(w.up), stkF(w.lo), w.wp != null ? w.wp.toFixed(1) : '', w.sp != null ? w.sp.toFixed(1) : ''] : ['', '', '', '', '', ''])].join(','); }).join('\n');
  if (!c.err) s += `\n\n계산 방법,누적 최소,누적 최대,누적 폭\n최악 (모두 한쪽 끝),${stkF(c.worst.min)},${stkF(c.worst.max)},${stkF(c.worst.t)}\n"통계 (RSS, ±3σ)",${stkF(c.rss.min)},${stkF(c.rss.max)},${stkF(c.rss.t)}`;
  return s;
}
// 공차를 붙인 도면 치수 목록 [{n, label, value, tol}]
function stkDrawDims() {
  const ds = state.dwdims || [], list = drawBodies(); if (!list.length || !ds.some(d => d.tol)) return [];
  const d = drawingOf(list, { hidden: false, iso: false, detail: false, section: ds.some(q => q.view === 'section'), sy: lastDrawing && lastDrawing.opt.sy, gdt: [], syms: [] });
  return d.dims.filter(u => ds[u.n - 1] && ds[u.n - 1].tol && !u.err && u.tol).map(u => ({ n: u.n, label: u.label, value: u.value, tol: ds[u.n - 1].tol }));
}
function stkImportRows(d) {
  const row = (n, s, tol) => ({ n: n.slice(0, 40), s, v: +(+d.value).toFixed(6), q: 1, tol: cleanStkTol(tol) });
  if (d.tol.t === 'fit' && String(d.tol.fit).includes('/')) { const [a, b] = d.tol.fit.split('/').map(x => x.trim()); return [row(`${stkF(d.value)} ${a}`, 1, { t: 'fit', fit: a }), row(`${stkF(d.value)} ${b}`, -1, { t: 'fit', fit: b })]; }
  return [row(d.label, 1, d.tol)];
}
function openStack() {
  if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); return; }
  const body = $('#xsBody'), act = document.activeElement, key = !xsheet.hidden && act && body.contains(act) ? (act.id ? '#' + act.id : act.dataset.st ? `[data-st="${act.dataset.st}"]${act.dataset.r != null ? `[data-r="${act.dataset.r}"]` : ''}` : '') : '';
  const top = xsheet.hidden ? 0 : body.scrollTop, k0 = (state.stacks || [])[stk.i];
  openSheet('공차 누적 분석', stackHTML(), k0 ? [['CSV 복사·저장', () => { const k = (state.stacks || [])[stk.i]; if (!k) return; const s = stackCSV(k); closeSheet(); D.openText('공차 누적 CSV', '엑셀이나 구글 시트에 붙여넣거나 .csv로 저장하세요.', s, 'draftline-tolerance.csv'); }]] : []);
  body.scrollTop = top; if (key) { const el = body.querySelector(key); if (el) { el.focus(); if (el.select) el.select(); } }
  const cur = () => state.stacks[stk.i], again = () => setTimeout(() => { if (!xsheet.hidden && body.querySelector('.stkh')) openStack(); }, 0); // 다음 칸으로 옮겨 간 뒤 다시 그림
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = () => { stk.msg = ''; fn(); openStack(); }; };
  on('#stNew', () => { if ((state.stacks || []).length >= STK_MAX) { stk.msg = `누적은 ${STK_MAX}개까지입니다`; return; } stkSet(L => { L.push({ name: stkNewName(), min: '', max: '', cp: 1, rows: [{ n: 'A', s: 1, v: 50, q: 1, tol: { t: 'pm', v: 0.1 } }, { n: 'B', s: -1, v: 49.5, q: 1, tol: { t: 'pm', v: 0.1 } }] }); stk.i = L.length - 1; }); });
  on('#stDel', () => stkSet(L => L.splice(stk.i, 1)));
  on('#stAdd', () => { if (cur().rows.length >= STK_ROWS) { stk.msg = `줄은 ${STK_ROWS}개까지입니다`; return; } stkSet(() => cur().rows.push({ n: stkRowName(cur()), s: -1, v: 10, q: 1, tol: { t: 'pm', v: 0.1 } })); });
  on('#stImp', () => { try { stk.imp = stkDrawDims(); } catch (err) { stk.imp = []; stk.msg = String(err && err.message || err); } if (!stk.imp.length && !stk.msg) stk.msg = '공차를 붙인 도면 치수가 없습니다 — [도면] 창에서 치수를 더하고 공차를 고르세요'; });
  for (const b of body.querySelectorAll('[data-strm]')) b.onclick = () => { stk.msg = ''; stkSet(() => cur().rows.splice(+b.dataset.strm, 1)); openStack(); };
  for (const b of body.querySelectorAll('[data-stim]')) b.onclick = () => { stk.msg = ''; const R = stkImportRows(stk.imp[+b.dataset.stim]); if (cur().rows.length + R.length > STK_ROWS) stk.msg = `줄은 ${STK_ROWS}개까지입니다`; else stkSet(() => cur().rows.push(...R)); openStack(); };
  const sel = $('#stSel'); if (sel) sel.onchange = () => { stk.i = +sel.value; stk.msg = ''; again(); };
  for (const el of body.querySelectorAll('[data-st]')) {
    el.onchange = () => {
      const f = el.dataset.st, v = stkStr(el.value), k = cur(), r = k.rows[+el.dataset.r]; stk.msg = '';
      if (f === 'name') { const n = el.value.trim().slice(0, 40); if (!n) stk.msg = '누적 이름이 비어 있습니다'; else if (state.stacks.some(q => q !== k && q.name === n)) stk.msg = '같은 이름의 누적이 이미 있습니다'; else stkSet(() => { k.name = n; }); }
      else stkSet(() => {
        if (f === 'min' || f === 'max') k[f] = v; else if (f === 'cp') k.cp = v === '' ? 1 : v;
        else if (f === 'n') r.n = el.value.trim().slice(0, 40); else if (f === 's') r.s = +el.value; else if (f === 'v') r.v = v; else if (f === 'q') r.q = v === '' ? 1 : v;
        else if (f === 'tt') { const c = r.tol.v ?? r.tol.up ?? 0.1; r.tol = el.value === 'pm' ? { t: 'pm', v: c } : el.value === 'dev' ? { t: 'dev', up: c, lo: 0 } : { t: 'fit', fit: r.s > 0 ? 'H7' : 'h6' }; }
        else if (f === 'tv') r.tol.v = v; else if (f === 'tu') r.tol.up = v; else if (f === 'tl') r.tol.lo = v; else if (f === 'tf') r.tol.fit = el.value.trim().slice(0, 12);
      });
      again();
    };
    el.onkeydown = e => { if (e.key === 'Enter' && el.tagName === 'INPUT') { e.preventDefault(); el.blur(); } };
  }
}
// 스크립트: {name, rows:[{name, dir, v, qty, tol}], min, max, cp, save} → 계산 결과
function stackScript(o) {
  const bad = m => { throw new Error('cad.tolStack: ' + m); };
  if (!o || typeof o !== 'object' || !Array.isArray(o.rows) || !o.rows.length) bad("rows에 치수를 한 줄 이상 넣으세요 — 예: {rows:[{name:'A', v:50, tol:0.1}, {name:'B', dir:-1, v:49.5, tol:{t:'fit', fit:'h6'}}]}");
  if (o.rows.length > STK_ROWS) bad(`줄은 ${STK_ROWS}개까지입니다`);
  const rows = o.rows.map((r, i) => {
    if (!r || typeof r !== 'object') bad(`${i + 1}번째 줄: {name, dir, v, qty, tol} 형식이어야 합니다`);
    if (r.dir != null && ![1, -1, '+', '-'].includes(r.dir)) bad(`${i + 1}번째 줄: dir은 1 또는 -1이어야 합니다`);
    const t = typeof r.tol === 'number' || typeof r.tol === 'string' ? { t: 'pm', v: r.tol } : r.tol; if (!t || !STK_TOL.some(x => x[0] === t.t)) bad(`${i + 1}번째 줄: tol은 ± 값 또는 {t:'pm', v} | {t:'dev', up, lo} | {t:'fit', fit:'H7'}이어야 합니다`);
    return { n: r.name ?? '', s: r.dir === -1 || r.dir === '-' ? -1 : 1, v: r.v, q: r.qty, tol: t };
  });
  const k = cleanStacks([{ name: o.name || stkNewName(), rows, min: o.min, max: o.max, cp: o.cp }])[0], c = stackCalc(k); if (c.err) bad(c.err);
  if (o.save) { const L = state.stacks ||= [], i = L.findIndex(q => q.name === k.name); if (i >= 0) L[i] = k; else { if (L.length >= STK_MAX) bad(`누적은 ${STK_MAX}개까지입니다`); L.push(k); } }
  const rd = v => +v.toFixed(6), R = r => ({ min: rd(r.min), max: rd(r.max), tol: rd(r.t), ok: r.ok });
  return { name: k.name, nominal: rd(c.nom), mean: rd(c.mean), sigma: rd(c.sigma), worst: R(c.worst), rss: R(c.rss), reject: c.reject, rows: k.rows.map((r, i) => ({ name: r.n, up: rd(c.rows[i].up), lo: rd(c.rows[i].lo), worstPct: rd(c.rows[i].wp), rssPct: rd(c.rows[i].sp) })) };
}
let lastDrawing = null;
// 도면 위 치수 추가 중: null 또는 {a, b} (고른 점 {view, x, y, px, py})
let dwPick = null;
const DW_VNAME = { front: '정면도', top: '평면도', right: '우측면도', section: '단면 A-A' };
const DW_HINT = { a: '도면에서 첫 점을 클릭하세요 — 선 끝점·원 중심 가까이면 거기에 붙습니다', b: '둘째 점을 클릭하세요 (같은 투상도)', at: '치수선 자리를 클릭하세요 — 자동이면 두 점의 위·아래를 누르면 수평, 왼쪽·오른쪽이면 수직' };
function dwSetDims(list) { checkpoint(); const L = cleanDwDims(list); if (L.length) state.dwdims = L; else delete state.dwdims; persist(); }
// 도면 종이 좌표 → {view, x, y(모델), snapped} — view를 주면 그 투상도 기준(치수선 자리는 투상도 밖이어도 됨)
function dwModelAt(d, q, only) {
  for (const [k, v] of Object.entries(d.vrects)) {
    if (only && k !== only) continue;
    const X = v.x0 + (q.x - v.ox) / v.s, Y = v.y1 - (q.y - v.oy) / v.s, e2 = 1.5 / v.s;
    if (!only && !(X >= v.x0 - e2 && X <= v.x1 + e2 && Y >= v.y0 - e2 && Y <= v.y1 + e2)) continue;
    if (!only) { const S = d.snaps[k] || [], lim = 2.2 / v.s; let best = null, bd = lim * lim; for (let i = 0; i < S.length; i += 2) { const dd = (S[i] - X) ** 2 + (S[i + 1] - Y) ** 2; if (dd < bd) { bd = dd; best = [S[i], S[i + 1]]; } } if (best) return { view: k, x: best[0], y: best[1], snapped: true }; }
    return { view: k, x: +X.toFixed(3), y: +Y.toFixed(3), snapped: false };
  }
  return null;
}
function dwDimsHTML(d, o) {
  const L = state.dwdims || [], nd = L.length;
  const info = dwPick ? DW_HINT[!dwPick.a ? 'a' : !dwPick.b ? 'b' : 'at'] : d.dimErr ? d.dimErr : nd ? '' : '[치수 추가]를 누르고 도면에서 두 점과 치수선 자리를 차례로 클릭하면 치수가 더해집니다';
  const chips = L.map((q, i) => { const u = d.dims.find(x => x.n === i + 1); return `<button class="btn sm" data-dd="${i}" aria-label="치수 ${i + 1} 지우기" title="치수 ${i + 1} 지우기">${i + 1}. ${DW_VNAME[q.view]} <span translate="no">${u ? esc(u.label || fmt(u.value)) : '—'}</span> ✕</button>`; }).join('');
  return `<div class="row dwdims" style="font-size:13px"><button id="dwDimAdd" class="btn${dwPick ? ' on' : ''}" aria-pressed="${dwPick ? 'true' : 'false'}">${dwPick ? '치수 추가 끝내기' : '치수 추가'}</button><label>치수 종류 <select id="dwDk" aria-label="더할 치수 종류">${DW_DIM_KINDS.map(k => `<option value="${k[0]}" ${k[0] === o.dk ? 'selected' : ''}>${k[1]}</option>`).join('')}</select></label>${nd ? `<span class="muted">더한 치수 ${nd}개</span><button id="dwDimUndo" class="btn">마지막 치수 지우기</button><button id="dwDimClr" class="btn">치수 모두 지우기</button>` : ''}</div>${nd ? `<div class="row dwdlist">${chips}</div>${dwTolHTML(d, L)}` : ''}<p class="hint${!dwPick && d.dimErr ? ' err' : ''}" id="dwDimInfo">${esc(info)}</p>`;
}
// 도면 치수 공차 편집 줄 — 고른 치수(dwTolN) 하나의 공차 종류·값·표기·Ø
let dwTolN = 0;
const dwN = v => String(+(+v).toFixed(4));
function dwTolInfo(u) {
  if (!u || !u.tol) return '';
  const T = u.tol, sp = t => `<span>${t}</span>`;
  if (!T.fit) return `${sp('한계 치수')} <span translate="no">${dwN(T.min)} ~ ${dwN(T.max)}</span>`;
  const zs = T.zones.map(z => `<span translate="no">${z.code}: ${fmtDevS(z.up)} / ${fmtDevS(z.lo)} → ${dwN(z.min)} ~ ${dwN(z.max)}</span>`).join(' · ');
  if (!T.pair) return `${sp(T.zones[0].code === T.zones[0].code.toUpperCase() ? '구멍' : '축')} ${zs}`;
  const P = T.pair, c = v => `<span translate="no">${dwN(Math.abs(v))}</span>`;
  const gap = P.kind === 'c' ? `${sp('틈새 최대')} ${c(P.maxC)} · ${sp('최소')} ${c(P.minC)}` : P.kind === 'i' ? `${sp('죔새 최대')} ${c(P.minC)} · ${sp('최소')} ${c(P.maxC)}` : `${sp('틈새 최대')} ${c(P.maxC)} · ${sp('죔새 최대')} ${c(P.minC)}`;
  return `${zs} — ${sp(P.name)} · ${gap}`;
}
const fmtDevS = v => { const r = Math.round(v * 1e4) / 1e4; return r ? (r > 0 ? '+' : '-') + String(+Math.abs(r).toFixed(4)) : '0'; };
function dwTolHTML(d, L) {
  dwTolN = Math.max(0, Math.min(L.length - 1, dwTolN));
  const q = L[dwTolN], T = q.tol || { t: 'none' }, u = d.dims.find(x => x.n === dwTolN + 1);
  const opt = (list, cur) => list.map(k => `<option value="${k[0]}" ${k[0] === cur ? 'selected' : ''}>${k[1]}</option>`).join('');
  const inp = (id, lab, v, ph) => `<label>${lab} <input id="${id}" class="num" value="${v ?? ''}" ${ph ? `placeholder="${ph}"` : 'inputmode="decimal"'} style="width:${ph ? 7.5 : 5}em" aria-label="${lab}"></label>`;
  let f = '';
  if (T.t === 'pm') f = inp('dwTv', '± 값 (mm)', T.v);
  else if (T.t === 'dev') f = inp('dwTu', '위 치수 허용차', T.up) + inp('dwTl', '아래 치수 허용차', T.lo);
  else if (T.t === 'fit') f = `${inp('dwTf', '기호', T.fit, 'H7, g6, H7/g6')}<datalist id="dwFitList">${['H7', 'H8', 'H9', 'H11', 'G7', 'F8', 'JS7', 'K7', 'M7', 'N7', 'P7', 'h6', 'h7', 'h9', 'g6', 'f7', 'e8', 'd9', 'js6', 'k6', 'm6', 'n6', 'p6', 'H7/g6', 'H7/h6', 'H7/k6', 'H7/n6', 'H7/p6', 'H8/f7', 'H9/d9'].map(c => `<option value="${c}">`).join('')}</datalist>`;
  if (T.t !== 'none') f += `<label>표기 <select id="dwTs" aria-label="공차 표기">${opt(DW_TOL_SHOW.filter(k => k[0] !== 'code' || T.t === 'fit'), T.show || 'dev')}</select></label>`;
  const err = u && u.err ? `치수 ${dwTolN + 1}: ${u.err}` : '';
  return `<div class="row dwtol" style="font-size:13px"><label>공차 대상 <select id="dwTn" aria-label="공차를 줄 치수">${L.map((x, i) => `<option value="${i}" ${i === dwTolN ? 'selected' : ''}>치수 ${i + 1}</option>`).join('')}</select></label><label>공차 <select id="dwTt" aria-label="공차 종류">${opt(DW_TOL_KINDS, T.t)}</select></label>${f}<label><input type="checkbox" id="dwTd" ${q.dia ? 'checked' : ''}> 지름 기호 Ø</label></div>${err || u?.tol ? `<p class="hint${err ? ' err' : ''}" id="dwTolInfo">${err ? esc(err) : dwTolInfo(u)}</p>` : ''}`;
}
function dwTolWire() {
  const L = state.dwdims || []; if (!L.length || !$('#dwTt')) return;
  const set = (patch) => { const M = clone(L), q = M[dwTolN]; Object.assign(q, patch); if (q.tol === null) delete q.tol; if (!q.dia) delete q.dia; dwSetDims(M); openDrawing({ keepPick: 1 }); };
  const T = () => clone(L[dwTolN].tol || { t: 'none' });
  const num = (el, k) => { let v = NaN; try { v = exprValue(el.value); } catch (e) { v = NaN; } if (!isFinite(v)) { flash('숫자나 변수 수식을 넣으세요'); el.value = T()[k] ?? ''; return; } const t = T(); t[k] = v; set({ tol: t }); };
  $('#dwTn').onchange = e => { dwTolN = +e.target.value; openDrawing({ keepPick: 1 }); };
  $('#dwTt').onchange = e => { const k = e.target.value, old = T(); const t = k === 'none' ? null : k === 'pm' ? { t: 'pm', v: 0.1 } : k === 'dev' ? { t: 'dev', up: 0.1, lo: 0 } : { t: 'fit', fit: 'H7' }; if (t && old.show && (old.show !== 'code' || k === 'fit')) t.show = old.show; set(k === 'fit' && old.t !== 'fit' ? { tol: t, dia: true } : { tol: t }); };
  const tv = $('#dwTv'); if (tv) tv.onchange = () => num(tv, 'v');
  const tu = $('#dwTu'); if (tu) tu.onchange = () => num(tu, 'up');
  const tl = $('#dwTl'); if (tl) tl.onchange = () => num(tl, 'lo');
  const tf = $('#dwTf'); if (tf) { tf.setAttribute('list', 'dwFitList'); tf.onchange = () => { const v = tf.value.replace(/\s+/g, ''); if (!v) { tf.value = T().fit; return; } const t = T(); t.fit = v; set({ tol: t }); }; }
  const ts = $('#dwTs'); if (ts) ts.onchange = () => { const t = T(); if (ts.value === 'dev') delete t.show; else t.show = ts.value; set({ tol: t }); };
  $('#dwTd').onchange = e => set({ dia: e.target.checked });
  document.querySelectorAll('.dwtol input').forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } }));
}
// 도면 기하 공차 — 추가 중: null 또는 {k:'fcf'|'dat', p} (p = 가리킬 자리 {view, x, y, px, py})
let gdPick = null, gdN = 0;
const GD_MC = [['', '없음'], ['M', 'Ⓜ 최대 실체'], ['L', 'Ⓛ 최소 실체']];
function dwSetGdt(list) { checkpoint(); const L = cleanDwGdt(list); if (L.length) state.dwgdt = L; else delete state.dwgdt; persist(); }
const gdName = k => (GDT_SYMS.find(x => x[0] === k) || [k, k])[1];
function gdNextLetter(L) { const used = new Set(L.filter(q => q.k === 'dat').map(q => q.L)); for (const c of 'ABCDEFGHJKLMNPRSTUVWXYZ') if (!used.has(c)) return c; return 'Z'; }
function dwGdtHTML(d, o) {
  const L = state.dwgdt || [], n = L.length;
  gdN = Math.max(0, Math.min(n - 1, gdN));
  const opt = (list, cur) => list.map(k => `<option value="${k[0]}" ${k[0] === cur ? 'selected' : ''}>${k[1]}</option>`).join('');
  const chips = L.map((q, i) => { const u = (d.gdt || []).find(x => x.n === i + 1); return `<button class="btn sm${i === gdN ? ' on' : ''}" data-gsel="${i}" aria-label="기하 공차 ${i + 1} 고르기">${i + 1}. ${DW_VNAME[q.view]} ${q.k === 'dat' ? `데이텀 <span translate="no">${esc(q.L)}</span>` : `${gdName(q.sym)} <span translate="no">${esc((q.dia ? 'Ø' : '') + q.tol + (q.d ? ' | ' + q.d.join(' | ') : ''))}</span>`}${u ? '' : ' ⚠'}</button><button class="btn sm" data-gdel="${i}" aria-label="기하 공차 ${i + 1} 지우기" title="기하 공차 ${i + 1} 지우기">✕</button>`; }).join('');
  let ed = '';
  const q = L[gdN];
  if (q && q.k === 'dat') ed = `<label>데이텀 문자 <input id="gdL" value="${esc(q.L)}" maxlength="1" style="width:2.5em" aria-label="데이텀 문자"></label>`;
  else if (q) ed = `<label>공차 기호 <select id="gdSym" aria-label="기하 공차 기호">${opt(GDT_SYMS, q.sym)}</select></label><label>공차 (mm) <input id="gdTol" class="num" value="${q.tol}" style="width:5em" aria-label="공차 값 (mm)"></label><label><input type="checkbox" id="gdDia" ${q.dia ? 'checked' : ''}> 공차 영역 Ø</label><label>재료 조건 <select id="gdMc" aria-label="재료 조건">${opt(GD_MC, q.mc || '')}</select></label>${[0, 1, 2].map(j => `<label>데이텀 ${j + 1} <input data-gd="${j}" value="${esc((q.d || [])[j] || '')}" maxlength="1" style="width:2.5em" aria-label="데이텀 ${j + 1}"></label>`).join('')}`;
  const u = q && (d.gdt || []).find(x => x.n === gdN + 1);
  const info = gdPick ? (gdPick.p ? (gdPick.k === 'dat' ? '데이텀 기호를 놓을 자리를 클릭하세요' : '공차 기입 틀을 놓을 자리를 클릭하세요') : (gdPick.k === 'dat' ? '데이텀으로 삼을 면(선)이나 축 위를 클릭하세요' : '기하 공차를 줄 면(선)이나 구멍 위를 클릭하세요 — 지시선 화살표가 여기를 가리킵니다'))
    : d.gdtErr ? d.gdtErr : u && u.miss ? `기하 공차 ${gdN + 1}: 도면에 없는 데이텀 기호 — ${u.miss.join(', ')} · [데이텀 추가]로 놓으세요` : n ? '' : '[기하 공차 추가]를 누르고 공차를 줄 자리와 틀 자리를, [데이텀 추가]를 누르고 데이텀 면과 기호 자리를 차례로 클릭하세요';
  return `<div class="row dwdims dwgdt" style="font-size:13px"><button id="gdAdd" class="btn${gdPick && gdPick.k === 'fcf' ? ' on' : ''}" aria-pressed="${gdPick && gdPick.k === 'fcf' ? 'true' : 'false'}">${gdPick && gdPick.k === 'fcf' ? '기하 공차 추가 끝내기' : '기하 공차 추가'}</button><label>새 기호 <select id="gdNew" aria-label="새로 더할 기하 공차 기호">${opt(GDT_SYMS, o.gs)}</select></label><button id="gdDat" class="btn${gdPick && gdPick.k === 'dat' ? ' on' : ''}" aria-pressed="${gdPick && gdPick.k === 'dat' ? 'true' : 'false'}">${gdPick && gdPick.k === 'dat' ? '데이텀 추가 끝내기' : '데이텀 추가'}</button>${n ? `<button id="gdClr" class="btn">기하 공차 모두 지우기</button>` : ''}</div>${n ? `<div class="row dwdlist">${chips}</div><div class="row dwtol gdedit" style="font-size:13px">${ed}</div>` : ''}<p class="hint${!gdPick && (d.gdtErr || (u && u.miss)) ? ' err' : ''}" id="gdInfo">${esc(info)}</p>`;
}
function dwGdtWire(d, o) {
  const go = () => openDrawing({ keepPick: 1 });
  const L = () => clone(state.dwgdt || []);
  const set = patch => { const M = L(), q = M[gdN]; if (!q) return; Object.assign(q, patch); for (const k of ['dia', 'mc', 'd']) if (!q[k] || (Array.isArray(q[k]) && !q[k].length)) delete q[k]; dwSetGdt(M); go(); };
  const a = $('#gdAdd'); if (a) a.onclick = () => { gdPick = gdPick && gdPick.k === 'fcf' ? null : { k: 'fcf', p: null }; dwPick = null; syPick = null; go(); };
  const t = $('#gdDat'); if (t) t.onclick = () => { gdPick = gdPick && gdPick.k === 'dat' ? null : { k: 'dat', p: null }; dwPick = null; syPick = null; go(); };
  const nw = $('#gdNew'); if (nw) nw.onchange = e => { o.gs = e.target.value; };
  const c = $('#gdClr'); if (c) c.onclick = () => { dwSetGdt([]); gdN = 0; go(); };
  document.querySelectorAll('.dwgdt + .dwdlist [data-gsel]').forEach(b => { b.onclick = () => { gdN = +b.dataset.gsel; go(); }; });
  document.querySelectorAll('.dwgdt + .dwdlist [data-gdel]').forEach(b => { b.onclick = () => { const M = L(), i = +b.dataset.gdel; M.splice(i, 1); if (gdN >= i && gdN > 0) gdN--; dwSetGdt(M); go(); }; });
  const gl = $('#gdL'); if (gl) gl.onchange = () => { const v = gl.value.trim().toUpperCase(); if (!GDT_LETTER.test(v)) { flash('데이텀 문자는 A~Z 한 글자여야 합니다 (I·O·Q 제외)'); gl.value = (state.dwgdt || [])[gdN]?.L || ''; return; } set({ L: v }); };
  const gs = $('#gdSym'); if (gs) gs.onchange = () => { const S = GDT_SYMS.find(x => x[0] === gs.value), q = (state.dwgdt || [])[gdN], p = { sym: gs.value }; if (S[2] === 0) p.d = []; else if (S[2] === 1 && !(q.d && q.d.length)) { const ds = (state.dwgdt || []).filter(x => x.k === 'dat'); if (ds.length) p.d = [ds[0].L]; } if (gs.value === 'pos' || gs.value === 'conc') p.dia = true; else if (['flat', 'circ', 'cyl', 'pline', 'psurf', 'run', 'trun'].includes(gs.value)) p.dia = false; set(p); };
  const gt = $('#gdTol'); if (gt) gt.onchange = () => { let v = NaN; try { v = exprValue(gt.value); } catch (e) { v = NaN; } if (!(v > 0 && v < 100)) { flash('공차 값은 0보다 크고 100보다 작아야 합니다'); gt.value = (state.dwgdt || [])[gdN]?.tol ?? ''; return; } set({ tol: +(+v).toFixed(6) }); };
  const gdia = $('#gdDia'); if (gdia) gdia.onchange = e => set({ dia: e.target.checked });
  const gm = $('#gdMc'); if (gm) gm.onchange = e => set({ mc: e.target.value });
  document.querySelectorAll('.gdedit [data-gd]').forEach(inp => { inp.onchange = () => { const q = (state.dwgdt || [])[gdN], d = [0, 1, 2].map(j => ((q.d || [])[j] || '')); const v = inp.value.trim().toUpperCase(); if (v && !GDT_LETTER.test(v)) { flash('데이텀 문자는 A~Z 한 글자여야 합니다 (I·O·Q 제외)'); inp.value = d[+inp.dataset.gd]; return; } d[+inp.dataset.gd] = v; set({ d: d.filter(Boolean) }); }; });
  document.querySelectorAll('.gdedit input').forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } }));
}
// 도면 클릭: 기하 공차 추가 중이면 처리하고 true
function dwGdtClick(d, o, q, mark) {
  if (!gdPick) return false;
  const hint = t => { const h = $('#gdInfo'); if (h) { h.textContent = t; h.classList.remove('err'); } };
  if (!gdPick.p) {
    const p = dwModelAt(d, q); if (!p) { flash('투상도(정면도·평면도·우측면도·단면) 안을 클릭하세요'); return true; }
    const v = d.vrects[p.view]; p.px = v.ox + (p.x - v.x0) * v.s; p.py = v.oy + (v.y1 - p.y) * v.s;
    gdPick.p = p; mark(p); hint(gdPick.k === 'dat' ? '데이텀 기호를 놓을 자리를 클릭하세요' : '공차 기입 틀을 놓을 자리를 클릭하세요'); return true;
  }
  const L = clone(state.dwgdt || []); if (L.length >= GDT_MAX) { flash(`기하 공차·데이텀은 ${GDT_MAX}개까지입니다`); return true; }
  const P = gdPick.p, c = dwModelAt(d, q, P.view), base = { view: P.view, p: [P.x, P.y], at: [c.x, c.y] };
  if (gdPick.k === 'dat') L.push(Object.assign(base, { k: 'dat', L: gdNextLetter(L) }));
  else {
    const sym = o.gs || 'flat', S = GDT_SYMS.find(x => x[0] === sym), ds = L.filter(x => x.k === 'dat').map(x => x.L), f = Object.assign(base, { k: 'fcf', sym, tol: sym === 'pos' ? 0.1 : 0.05 });
    if (S[2] === 1 && ds.length) f.d = [ds[0]]; if (sym === 'pos' && ds.length) f.d = ds.slice(0, 3);
    if (['pos', 'conc'].includes(sym)) f.dia = true;
    L.push(f);
  }
  dwSetGdt(L); gdN = L.length - 1; gdPick = { k: gdPick.k, p: null }; openDrawing({ keepPick: 1 }); return true;
}
// 도면 표면 거칠기·용접 기호 — 추가 중: null 또는 {k:'sr'|'weld', p}
let syPick = null, syN = 0;
function dwSetSym(list) { checkpoint(); const L = cleanDwSym(list); if (L.length) state.dwsym = L; else delete state.dwsym; persist(); }
const syLabel = q => q.k === 'sr' ? `거칠기 <span translate="no">${esc(q.par + ' ' + q.ra)}</span>` : `용접 ${(WELD_TYPES.find(x => x[0] === q.type) || [0, q.type])[1]}${q.size ? ` <span translate="no">${esc(String(q.size))}</span>` : ''}`;
function dwSymHTML(d, o) {
  const L = state.dwsym || [], n = L.length;
  syN = Math.max(0, Math.min(n - 1, syN));
  const opt = (list, cur) => list.map(k => `<option value="${k[0]}" ${k[0] === cur ? 'selected' : ''}>${k[1]}</option>`).join('');
  const chips = L.map((q, i) => { const u = (d.syms || []).find(x => x.n === i + 1); return `<button class="btn sm${i === syN ? ' on' : ''}" data-ysel="${i}" aria-label="기호 ${i + 1} 고르기">${i + 1}. ${DW_VNAME[q.view]} ${syLabel(q)}${u ? '' : ' ⚠'}</button><button class="btn sm" data-ydel="${i}" aria-label="기호 ${i + 1} 지우기" title="기호 ${i + 1} 지우기">✕</button>`; }).join('');
  const q = L[syN]; let ed = '';
  if (q && q.k === 'sr') ed = `<label>거칠기 종류 <select id="syPar" aria-label="거칠기 종류">${opt(SR_PARAMS.map(x => [x, x]), q.par)}</select></label><label>거칠기 값 (µm) <input id="syRa" class="num" value="${q.ra}" style="width:5em" aria-label="거칠기 값 (µm)"></label><label>가공 <select id="syProc" aria-label="가공 방법">${opt(SR_PROCS, q.proc)}</select></label>`;
  else if (q) ed = `<label>용접 종류 <select id="syType" aria-label="용접 종류">${opt(WELD_TYPES, q.type)}</select></label><label>용접 쪽 <select id="sySide" aria-label="용접 쪽">${opt(WELD_SIDES, q.side)}</select></label><label>용접 크기 (mm) <input id="sySize" class="num" value="${q.size || ''}" placeholder="0" style="width:4.5em" aria-label="용접 크기 (mm)"></label><label>용접 길이 (mm) <input id="syLen" class="num" value="${q.len || ''}" placeholder="0" style="width:4.5em" aria-label="용접 길이 (mm)"></label><label><input type="checkbox" id="syAround" ${q.around ? 'checked' : ''}> 온 둘레 용접</label><label><input type="checkbox" id="syField" ${q.field ? 'checked' : ''}> 현장 용접</label>`;
  const info = syPick ? (syPick.p ? (syPick.k === 'sr' ? '거칠기 기호의 끝을 놓을 자리를 클릭하세요 — 가리킬 자리와 같으면 지시선 없이 면 위에 섭니다' : '용접 기준선이 시작할 자리를 클릭하세요') : (syPick.k === 'sr' ? '표면 거칠기를 줄 면(선) 위를 클릭하세요' : '용접할 이음(모서리) 위를 클릭하세요 — 화살표가 여기를 가리킵니다'))
    : d.symErr ? d.symErr : n ? '' : '[거칠기 기호 추가]·[용접 기호 추가]를 누르고 투상도에서 가리킬 자리와 기호 자리를 차례로 클릭하세요';
  const on = k => syPick && syPick.k === k;
  return `<div class="row dwdims dwsym" style="font-size:13px"><button id="sySr" class="btn${on('sr') ? ' on' : ''}" aria-pressed="${on('sr') ? 'true' : 'false'}">${on('sr') ? '거칠기 기호 추가 끝내기' : '거칠기 기호 추가'}</button><button id="syWeld" class="btn${on('weld') ? ' on' : ''}" aria-pressed="${on('weld') ? 'true' : 'false'}">${on('weld') ? '용접 기호 추가 끝내기' : '용접 기호 추가'}</button><label>새 용접 <select id="syNew" aria-label="새로 더할 용접 종류">${opt(WELD_TYPES, o.wt)}</select></label>${n ? `<button id="syClr" class="btn">거칠기·용접 기호 모두 지우기</button>` : ''}</div>${n ? `<div class="row dwdlist">${chips}</div><div class="row dwtol syedit" style="font-size:13px">${ed}</div>` : ''}<p class="hint${!syPick && d.symErr ? ' err' : ''}" id="syInfo">${esc(info)}</p>`;
}
function dwSymWire(d, o) {
  const go = () => openDrawing({ keepPick: 1 });
  const L = () => clone(state.dwsym || []);
  const set = patch => { const M = L(), q = M[syN]; if (!q) return; Object.assign(q, patch); for (const k of ['size', 'len', 'around', 'field']) if (!q[k]) delete q[k]; dwSetSym(M); go(); };
  const tg = k => () => { syPick = syPick && syPick.k === k ? null : { k, p: null }; dwPick = null; gdPick = null; go(); };
  const a = $('#sySr'); if (a) a.onclick = tg('sr');
  const w = $('#syWeld'); if (w) w.onclick = tg('weld');
  const nw = $('#syNew'); if (nw) nw.onchange = e => { o.wt = e.target.value; };
  const c = $('#syClr'); if (c) c.onclick = () => { dwSetSym([]); syN = 0; go(); };
  document.querySelectorAll('.dwsym + .dwdlist [data-ysel]').forEach(b => { b.onclick = () => { syN = +b.dataset.ysel; go(); }; });
  document.querySelectorAll('.dwsym + .dwdlist [data-ydel]').forEach(b => { b.onclick = () => { const M = L(), i = +b.dataset.ydel; M.splice(i, 1); if (syN >= i && syN > 0) syN--; dwSetSym(M); go(); }; });
  const numIn = (id, key, ok, msg) => { const el = $(id); if (el) el.onchange = () => { let v = NaN; const raw = el.value.trim(); if (raw === '' && key !== 'ra') v = 0; else { try { v = exprValue(raw); } catch (e) { v = NaN; } } if (!ok(v)) { flash(msg); el.value = (state.dwsym || [])[syN]?.[key] ?? ''; return; } set({ [key]: +(+v).toFixed(6) }); }; };
  numIn('#syRa', 'ra', v => v > 0 && v <= 1000, '거칠기 값은 0보다 크고 1000 이하여야 합니다');
  numIn('#sySize', 'size', v => v >= 0 && v < 1000, '용접 크기는 0 이상 1000 미만이어야 합니다 (0 = 쓰지 않음)');
  numIn('#syLen', 'len', v => v >= 0 && v < 100000, '용접 길이는 0 이상이어야 합니다 (0 = 쓰지 않음)');
  for (const [id, key] of [['#syPar', 'par'], ['#syProc', 'proc'], ['#syType', 'type'], ['#sySide', 'side']]) { const el = $(id); if (el) el.onchange = e => set({ [key]: e.target.value }); }
  for (const [id, key] of [['#syAround', 'around'], ['#syField', 'field']]) { const el = $(id); if (el) el.onchange = e => set({ [key]: e.target.checked }); }
  document.querySelectorAll('.syedit input').forEach(el => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } }));
}
// 도면 클릭: 거칠기·용접 기호 추가 중이면 처리하고 true
function dwSymClick(d, o, q, mark) {
  if (!syPick) return false;
  const hint = t => { const h = $('#syInfo'); if (h) { h.textContent = t; h.classList.remove('err'); } };
  if (!syPick.p) {
    const p = dwModelAt(d, q); if (!p) { flash('투상도(정면도·평면도·우측면도·단면) 안을 클릭하세요'); return true; }
    const v = d.vrects[p.view]; p.px = v.ox + (p.x - v.x0) * v.s; p.py = v.oy + (v.y1 - p.y) * v.s;
    syPick.p = p; mark(p); hint(syPick.k === 'sr' ? '거칠기 기호의 끝을 놓을 자리를 클릭하세요 — 가리킬 자리와 같으면 지시선 없이 면 위에 섭니다' : '용접 기준선이 시작할 자리를 클릭하세요'); return true;
  }
  const L = clone(state.dwsym || []); if (L.length >= SYM_MAX) { flash(`거칠기·용접 기호는 ${SYM_MAX}개까지입니다`); return true; }
  const P = syPick.p, c = dwModelAt(d, q, P.view), v = d.vrects[P.view];
  const near = Math.hypot(q.x - P.px, q.y - P.py) < 1.5; // 같은 자리를 다시 누르면 가리킬 자리에 바로 섬
  const base = { view: P.view, p: [P.x, P.y], at: near ? [P.x, P.y] : [c.x, c.y] };
  if (syPick.k === 'sr') L.push(Object.assign(base, { k: 'sr', ra: 3.2, par: 'Ra', proc: 'mrr' }));
  else L.push(Object.assign(base, { k: 'weld', type: o.wt || 'fillet', side: 'arrow', size: 5 }));
  dwSetSym(L); syN = L.length - 1; syPick = { k: syPick.k, p: null }; openDrawing({ keepPick: 1 }); return true;
}
function dwDimsWire(d, o) {
  const svg = document.querySelector('.drawing svg');
  const add = $('#dwDimAdd'); if (add) add.onclick = () => { dwPick = dwPick ? null : { a: null, b: null }; gdPick = null; syPick = null; openDrawing({ keepPick: 1 }); };
  const dk = $('#dwDk'); if (dk) dk.onchange = e => { o.dk = e.target.value; };
  const un = $('#dwDimUndo'); if (un) un.onclick = () => { dwSetDims((state.dwdims || []).slice(0, -1)); openDrawing({ keepPick: 1 }); };
  const cl = $('#dwDimClr'); if (cl) cl.onclick = () => { dwSetDims([]); openDrawing({ keepPick: 1 }); };
  document.querySelectorAll('.dwdlist [data-dd]').forEach(b => { b.onclick = () => { const L = (state.dwdims || []).slice(), i = +b.dataset.dd; L.splice(i, 1); if (dwTolN >= i && dwTolN > 0) dwTolN--; dwSetDims(L); openDrawing({ keepPick: 1 }); }; });
  dwTolWire(); dwGdtWire(d, o); dwSymWire(d, o);
  if (!svg) return;
  if (dwPick || gdPick || syPick || o.zm) svg.style.cursor = 'crosshair';
  const NS = 'http://www.w3.org/2000/svg';
  const mark = p => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', p.px); c.setAttribute('cy', p.py); c.setAttribute('r', 1.2); c.setAttribute('fill', 'none'); c.setAttribute('stroke', '#e0115f'); c.setAttribute('stroke-width', 0.4); c.classList.add('dwmark'); svg.appendChild(c); };
  for (const p of dwPick ? [dwPick.a, dwPick.b] : gdPick ? [gdPick.p] : syPick ? [syPick.p] : []) if (p) mark(p);
  const hint = t => { const h = $('#dwDimInfo'); if (h) { h.textContent = t; h.classList.remove('err'); } };
  svg.onclick = e => {
    const m = svg.getScreenCTM(); if (!m) return;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    if (dwGdtClick(d, o, q, mark)) return;
    if (dwSymClick(d, o, q, mark)) return;
    if (dwPick) {
      if (dwPick.a && dwPick.b) {
        const c = dwModelAt(d, q, dwPick.a.view);
        const L = (state.dwdims || []).slice(); if (L.length >= DIM_MAX) { flash(`치수는 ${DIM_MAX}개까지입니다`); return; }
        L.push({ view: dwPick.a.view, a: [dwPick.a.x, dwPick.a.y], b: [dwPick.b.x, dwPick.b.y], at: [c.x, c.y], kind: o.dk });
        dwSetDims(L); dwTolN = L.length - 1; dwPick = { a: null, b: null }; openDrawing({ keepPick: 1 }); return;
      }
      const p = dwModelAt(d, q); if (!p) { flash('투상도(정면도·평면도·우측면도·단면) 안을 클릭하세요'); return; }
      const v = d.vrects[p.view]; p.px = v.ox + (p.x - v.x0) * v.s; p.py = v.oy + (v.y1 - p.y) * v.s;
      if (!dwPick.a) { dwPick.a = p; mark(p); hint(DW_HINT.b); return; }
      if (p.view !== dwPick.a.view) { flash('둘째 점은 첫 점과 같은 투상도에서 고르세요'); return; }
      if (Math.hypot(p.px - dwPick.a.px, p.py - dwPick.a.py) < 1e-6) { flash('첫 점과 다른 자리를 클릭하세요'); return; }
      dwPick.b = p; mark(p); hint(DW_HINT.at); return;
    }
    if (!o.zm) return;
    for (const [k, v] of Object.entries(d.vrects)) {
      const X = v.x0 + (q.x - v.ox) / v.s, Y = v.y1 - (q.y - v.oy) / v.s, e2 = 1 / v.s;
      if (X >= v.x0 - e2 && X <= v.x1 + e2 && Y >= v.y0 - e2 && Y <= v.y1 + e2) { openDrawing({ zv: { view: k, x: +X.toFixed(2), y: +Y.toFixed(2) } }); return; }
    }
    flash('투상도(정면도·평면도·우측면도·단면) 안을 클릭하세요');
  };
}
const DW_HV = [['top', '평면도'], ['front', '정면도'], ['right', '우측면도']], DW_BV = [['iso', '등각도'], ['front', '정면도'], ['top', '평면도'], ['right', '우측면도']];
// 구멍 표·부품 번호 풍선 안내 줄
function dwHbHTML(d, o) {
  if (!o.ht && !o.bl) return '';
  const L = [];
  if (o.ht) L.push(d.htabErr ? `<span class="err">${esc(d.htabErr)}</span>` : `구멍 표: 구멍 ${d.htab.length}개 (A1~A${d.htab.length}) — 투상도에는 번호만, X·Y는 ${DW_VNAME[o.hv] || ''} 왼쪽 아래 모서리 기준`);
  if (o.bl) L.push(d.balErr && !d.balloons.length ? `<span class="err">${esc(d.balErr)}</span>` : `부품 번호 풍선 ${d.balloons.length}개 — 번호는 부품표와 같습니다${d.balErr ? ` · ${esc(d.balErr)}` : ''}`);
  return `<p class="hint" id="dwHbInfo">${L.join('<br>')}</p>`;
}
const DW_SK = [['all', '3면 (정면·평면·우측면)'], ['front', '정면도'], ['top', '평면도'], ['right', '우측면도'], ['section', '단면 A-A']];
function drawBodies() { return bodies.filter(b => !isHole(b) && !(state.props[b.id] && state.props[b.id].hidden)); }
// 단면 위치 Y: 빈 칸 = 가운데, 변수·수식 가능 → 숫자 또는 null (잘못된 값이면 오류)
function drawSy(v) {
  if (v == null || String(v).trim() === '') return null;
  const y = +exprValue(v); if (!isFinite(y)) throw new Error('단면 위치 Y는 숫자나 수식이어야 합니다');
  return y;
}
// 상세도 설정 → [{view, x, y, r, k}] (칸은 숫자·변수 수식, 빈 배율 = 2)
function drawZoom(z) {
  const L = [].concat(z || []).filter(Boolean);
  if (L.length > 3) throw new Error('상세도는 3개까지입니다');
  return L.map((q, i) => {
    const n = (v, lab, def) => { if ((v == null || String(v).trim() === '') && def != null) return def; let x; try { x = +exprValue(v); } catch (e) { throw new Error(`상세도 ${'BCD'[i]}: ${lab} — ${e.message}`); } if (!isFinite(x)) throw new Error(`상세도 ${'BCD'[i]}: ${lab} — 숫자나 수식이어야 합니다`); return x; };
    return { view: q.view || 'front', x: n(q.x, '중심 X'), y: n(q.y, '중심 Y'), r: n(q.r, '반지름'), k: n(q.k, '배율', 2) };
  });
}
function drawingOf(list, o) {
  const br = bomRows(), parts = br.map(r => ({ no: r.no, name: r.name, mat: r.mat, qty: r.qty, mass: fmt(r.mass1) })), noOf = id => { const r = br.find(r => r.ids.includes(id)); return r ? r.no : null; };
  return makeDrawing(list.map(b => ({ geom: b.geom, edges: edgeSegs(b.geom, 25), no: noOf(b.id), name: b.name })), { title: list.length === 1 ? list[0].name : 'Draftline 조립품', parts, date: new Date().toISOString().slice(0, 10), hidden: o.hidden, iso: o.iso, detail: o.detail, section: o.section, sy: drawSy(o.sy), zoom: o.zm ? drawZoom(o.zoom) : null, dims: o.dims === undefined ? state.dwdims || [] : o.dims, gdt: o.gdt === undefined ? state.dwgdt || [] : o.gdt, syms: o.syms === undefined ? state.dwsym || [] : o.syms, htab: o.ht ? o.hv || 'top' : null, balloons: o.bl ? o.bv || 'iso' : null });
}
// 투상을 2D 스케치 도형으로 (1:1, 3각법 배치, 기존 스케치 오른쪽에) → {ids, lines, hatches, dx, dy}
function entBox(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pt = p => { if (p && isFinite(p.x) && isFinite(p.y)) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } };
  for (const e of list) {
    if (e.a) pt(e.a); if (e.b) pt(e.b); if (e.p) pt(e.p);
    if (e.c && isFinite(e.r)) { pt({ x: e.c.x - e.r, y: e.c.y - e.r }); pt({ x: e.c.x + e.r, y: e.c.y + e.r }); }
    for (const q of e.pts || []) pt(q); for (const l of e.loops || []) for (const q of l) pt(q);
  }
  return isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
function drawingToSketch(which, o = {}) {
  const list = drawBodies(); if (!list.length) throw new Error('도면으로 만들 바디가 없습니다');
  if (!DW_SK.some(w => w[0] === which)) throw new Error("가져올 투상은 'all', 'front', 'top', 'right', 'section' 중 하나여야 합니다");
  const keys = which === 'all' ? ['front', 'top', 'right'].concat(o.section ? ['section'] : []) : [which];
  const sy = drawSy(o.sy), items = list.map(b => ({ geom: b.geom, edges: edgeSegs(b.geom, 25) }));
  if (keys.includes('section')) { const bb = new THREE.Box3(); list.forEach(b => { b.geom.computeBoundingBox(); bb.union(b.geom.boundingBox); }); if (sy != null && (sy < bb.min.y - 1e-6 || sy > bb.max.y + 1e-6)) throw new Error(`단면 위치 Y가 바디 밖입니다 (${fmt(bb.min.y)} ~ ${fmt(bb.max.y)})`); }
  const { views, scale } = drawingViews(items, { views: keys, hidden: !!o.hidden, sy });
  const G = Math.max(10, Math.round(scale * 0.15)), off = {}, V = views;
  for (const k of keys) off[k] = [0, 0];
  if (which === 'all') {
    if (V.top) off.top = [0, V.front.bb.y1 + G - V.top.bb.y0];
    if (V.right) off.right = [V.front.bb.x1 + G - V.right.bb.x0, 0];
    if (V.section) off.section = [(V.right ? V.right.bb.x1 + off.right[0] : V.front.bb.x1) + G - V.front.bb.x0, 0];
  }
  let n = 0; for (const k of keys) n += V[k].vis.length + V[k].hid.length + (V[k].cut ? V[k].cut.length : 0);
  if (!n) throw new Error(keys.includes('section') ? '단면 위치에 바디가 없습니다' : '가져올 선이 없습니다');
  if (n > 60000) throw new Error(`선이 너무 많습니다 (${n}개)`);
  // 모은 도형의 상자 → 기존 스케치 오른쪽으로
  let x0 = Infinity, y0 = Infinity; for (const k of keys) { const b = V[k].bb; x0 = Math.min(x0, b.x0 + off[k][0]); y0 = Math.min(y0, b.y0 + off[k][1]); }
  const ex = entBox(D.getEnts()); let dx = 0, dy = 0;
  if (ex) { dx = ex.x1 + G - x0; dy = ex.y0 - y0; }
  const tol = scale * 1e-4, lv = D.ensureLayer('외형선', 'solid', 0), lh = o.hidden ? D.ensureLayer('숨은선', 'dash', 0) : 0, lt = keys.includes('section') ? D.ensureLayer('해치', 'solid', 4) : 0;
  const ents = []; let lines = 0, hatches = 0;
  const put = (segs, layer, k, gap = tol) => {
    const [ox, oy] = [off[k][0] + dx, off[k][1] + dy], P = q => ({ x: +(q[0] + ox).toFixed(6), y: +(q[1] + oy).toFixed(6) });
    for (const c of chainSegs(segs, tol, gap)) {
      if (c.pts.length === 2 && !c.closed) ents.push({ type: 'line', a: P(c.pts[0]), b: P(c.pts[1]), layer });
      else ents.push({ type: 'pline', pts: c.pts.map(P), closed: c.closed, layer });
      lines++;
    }
  };
  for (const k of keys) {
    if (V[k].cut) put(V[k].vis.concat(V[k].cut), lv, k, tol * 10); else put(V[k].vis, lv, k);
    if (o.hidden && V[k].hid.length) put(V[k].hid, lh, k);
    if (V[k].cuts) {
      const [ox, oy] = [off[k][0] + dx, off[k][1] + dy], gap = +Math.max(0.5, scale / 60).toPrecision(2);
      V[k].cuts.forEach((c, i) => {
        const loops = chainSegs(c, tol, tol * 10).filter(l => l.closed && l.pts.length >= 3).map(l => l.pts.map(q => ({ x: +(q[0] + ox).toFixed(6), y: +(q[1] + oy).toFixed(6) })));
        if (loops.length) { ents.push({ type: 'hatch', loops: loops.slice(0, 200), pat: 'lines', gap, ang: i % 2 ? 135 : 45, layer: lt }); hatches++; }
      });
    }
  }
  const ids = D.addEnts(ents);
  return { ids, lines, hatches, dx: +dx.toFixed(6), dy: +dy.toFixed(6) };
}
function openDrawing(opt) {
  if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); return; }
  const list = drawBodies();
  if (!list.length) { flash('도면으로 만들 바디가 없습니다'); return; }
  const o = Object.assign({ hidden: true, iso: true, detail: true, section: false, sy: '', sk: 'all', zm: false, zoom: null, ht: false, hv: 'top', bl: false, bv: 'iso' }, lastDrawing && lastDrawing.opt, opt);
  if (opt && opt.zv) o.zoom = Object.assign({}, o.zoom, opt.zv);
  delete o.zv;
  if (o.zm && !o.zoom) { // 처음 켤 때: 정면도 가운데, 반지름 = 큰 쪽 길이의 1/5
    const bb = new THREE.Box3(); list.forEach(b => { b.geom.computeBoundingBox(); bb.union(b.geom.boundingBox); });
    const c = bb.getCenter(V3()), sz = bb.getSize(V3()), r2 = v => +v.toFixed(2);
    o.zoom = { view: 'front', x: r2(c.x), y: r2(c.z), r: r2(Math.max(0.5, Math.max(sz.x, sz.z) / 5)), k: 2 };
  }
  if (o.zoom && o.zoom.view === 'section' && !o.section) o.zoom.view = 'front';
  if (!DW_DIM_KINDS.some(k => k[0] === o.dk)) o.dk = 'auto';
  if (!GDT_SYMS.some(k => k[0] === o.gs)) o.gs = 'flat';
  if (!WELD_TYPES.some(k => k[0] === o.wt)) o.wt = 'fillet';
  if (!opt || !('keepPick' in opt)) { dwPick = null; gdPick = null; syPick = null; } delete o.keepPick;
  flash('도면을 만드는 중…');
  setTimeout(() => {
    let d;
    try { d = drawingOf(list, o); }
    catch (err) { flash('도면을 만들지 못했습니다: ' + (err && err.message || err)); return; }
    lastDrawing = { opt: o, d };
    const body = `<div class="row" style="font-size:13px"><label><input type="checkbox" id="dwHid" ${o.hidden ? 'checked' : ''}> 숨은 선 (파선)</label><label><input type="checkbox" id="dwIso" ${o.iso ? 'checked' : ''}> 등각도</label><label><input type="checkbox" id="dwDet" ${o.detail ? 'checked' : ''}> 상세 치수 (구멍 Ø·R·위치)</label><label><input type="checkbox" id="dwSec" ${o.section ? 'checked' : ''}> 단면도 A-A</label>${o.section ? `<label>단면 위치 Y <input id="dwSy" value="${esc(o.sy)}" placeholder="${fmt(d.sy)}" style="width:6em" aria-label="단면 위치 Y (mm)"></label>` : ''}<label><input type="checkbox" id="dwZm" ${o.zm ? 'checked' : ''}> 상세도 B (부분 확대)</label><label><input type="checkbox" id="dwHt" ${o.ht ? 'checked' : ''}> 구멍 표</label>${o.ht ? `<select id="dwHv" aria-label="구멍 표를 만들 투상도">${DW_HV.map(w => `<option value="${w[0]}" ${w[0] === o.hv ? 'selected' : ''}>${w[1]}</option>`).join('')}</select>` : ''}<label><input type="checkbox" id="dwBl" ${o.bl ? 'checked' : ''}> 부품 번호 풍선</label>${o.bl ? `<select id="dwBv" aria-label="부품 번호 풍선을 달 투상도">${DW_BV.map(w => `<option value="${w[0]}" ${w[0] === o.bv ? 'selected' : ''}>${w[1]}</option>`).join('')}</select>` : ''}<span class="muted">척도 ${d.scale} · A3 · 3각법 · 선 ${d.counts.vis + d.counts.hid}개</span></div>${o.zm ? `<div class="row dwzoom" style="font-size:13px"><label>상세도 투상 <select id="dwZv" aria-label="상세도로 키울 투상">${[['front', '정면도'], ['top', '평면도'], ['right', '우측면도']].concat(o.section ? [['section', '단면 A-A']] : []).map(w => `<option value="${w[0]}" ${w[0] === o.zoom.view ? 'selected' : ''}>${w[1]}</option>`).join('')}</select></label>${[['x', '중심 X'], ['y', '중심 Y'], ['r', '반지름'], ['k', '확대 배율']].map(([f, lab]) => `<label>${lab} <input data-zf="${f}" value="${esc(o.zoom[f] == null ? '' : o.zoom[f])}" style="width:4.5em" aria-label="상세도 ${lab}"></label>`).join('')}</div>
      <p class="hint${d.zoomErr ? ' err' : ''}" id="dwZmInfo">${d.zoomErr ? esc(d.zoomErr) : d.details.length ? `상세 ${d.details[0].label}: 척도 ${d.details[0].scale} · 선 ${d.details[0].lines}개 — 도면에서 투상도를 클릭하면 그 자리가 상세도 중심이 됩니다` : ''}</p>` : ''}${dwDimsHTML(d, o)}${dwGdtHTML(d, o)}${dwSymHTML(d, o)}${dwHbHTML(d, o)}<div class="drawing">${d.svg}</div>
      <div class="row" style="font-size:13px;margin-top:6px"><label>스케치로 가져오기 <select id="dwSk" aria-label="스케치로 가져올 투상">${DW_SK.filter(w => w[0] !== 'section' || o.section).map(w => `<option value="${w[0]}" ${w[0] === o.sk ? 'selected' : ''}>${w[1]}</option>`).join('')}</select></label><button id="dwToSk" class="btn">스케치에 넣기</button></div>
      <p class="hint">보이는 바디(구멍 제외)를 정면(앞) · 평면(위) · 우측면에서 투상하고 전체 치수, 구멍·보스 지름(Ø)과 둥근 모서리 반지름(R), 중심선, 구멍 위치 치수(왼쪽·아래 모서리 기준)와 부품표를 넣었습니다. 모델을 고친 뒤 다시 [도면]을 누르면 새로 그립니다.</p>
      <p class="hint">상세도 B: 고른 투상도에서 (중심 X, Y) 둘레 반지름 원 안을 배율만큼 키워 도면의 빈 자리(원래 원과 가까운 곳)에 "상세 B (척도)"로 넣습니다 — 원래 투상도에는 가는 원과 글자 B. 중심은 그 투상도의 가로·세로 모델 좌표(정면도 = X·Z, 평면도 = X·Y, 우측면도 = Y·Z)이고 변수 수식도 됩니다.</p>
      <p class="hint">도면 위 치수: [치수 추가]를 누른 뒤 투상도에서 두 점(선 끝점·원 중심 가까이면 거기에 붙음)과 치수선 자리를 클릭하면 치수를 더합니다 — 자동은 치수선 자리에 따라 수평·수직, 정렬은 두 점을 잇는 방향의 거리. 더한 치수는 모델과 함께 저장되고 SVG·DXF·인쇄에 들어가며, 아래 목록의 단추로 하나씩 지웁니다.</p>
      <p class="hint">치수 공차: "공차 대상"에서 치수를 고르고 ± 대칭, 위·아래 치수 허용차, ISO 286 끼워맞춤(구멍 대문자 H7·축 소문자 g6, 짝은 H7/g6 — IT5~IT11, 500 mm까지)을 고르면 치수 글자 옆에 작게 붙습니다. 표기는 치수 허용차·한계 치수(최대·최소 치수를 위아래로)·기호만, 끼워맞춤 짝은 틈새·죔새와 헐거운·중간·억지 끼워맞춤을 알려 줍니다.</p>
      <p class="hint">기하 공차: [기하 공차 추가]를 누르고 "새 기호"(진직도·평면도·진원도·원통도·선과 면의 윤곽도·평행도·직각도·경사도·위치도·동심도·대칭도·원주 흔들림·온 흔들림)를 고른 뒤 투상도에서 공차를 줄 자리(선 끝점·원 중심에 붙음)와 공차 기입 틀 자리를 클릭합니다 — 틀에는 기호·공차 값(Ø 공차 영역)·재료 조건 Ⓜ/Ⓛ·데이텀 문자(3개까지)가 칸으로 들어가고 지시선 화살표가 그 자리를 가리킵니다. [데이텀 추가]는 데이텀 면에 검은 삼각형과 문자 상자(A, B, C… 차례로)를 놓습니다. 모양 공차(진직도·평면도·진원도·원통도)는 데이텀을 쓰지 않고, 자세·흔들림 공차와 동심도·대칭도는 데이텀이 있어야 하며, 틀에 쓴 데이텀 기호가 도면에 없으면 알려 줍니다. 모델과 함께 저장되고 SVG·DXF·인쇄에 들어갑니다.</p>
      <p class="hint">표면 거칠기·용접 기호: [거칠기 기호 추가]를 누르고 면(선) 위와 기호 끝 자리를 클릭하면(같은 자리를 두 번 누르면 지시선 없이 면 위에) √ 기호와 Ra·Rz 값이 들어갑니다 — 가공은 지정 없음 √, 제거 가공 필요(가로 막대), 제거 가공 안 함(원). [용접 기호 추가]는 이음 자리(화살표 끝)와 기준선 시작 자리를 클릭합니다 — 필릿·I형·V형·베벨형 맞대기, 화살표 쪽(기준선 아래)·반대쪽(위)·양쪽, 크기(기호 왼쪽)·길이(오른쪽), 온 둘레 용접(원)·현장 용접(깃발). 저장되고 SVG·DXF·인쇄에 들어갑니다.</p>
      <p class="hint">구멍 표: 고른 투상도(평면·정면·우측면)의 구멍마다 A1, A2…(위에서 아래로, 왼쪽에서 오른쪽으로) 번호를 붙이고, 투상도에는 번호만 두고 지름·종류 지시선과 위치 치수 대신 표에 X·Y(그 투상도의 왼쪽 아래 모서리 기준)와 크기(Ø·관통·깊이·카운터보어)를 모읍니다 — 표는 부품표 위쪽 빈 자리에 놓입니다. 부품 번호 풍선: 바디마다 부품표와 같은 번호를 원 안에 쓰고, 보이는 면 위 점에서 지시선을 끌어 투상도 바깥에 겹치지 않게 놓습니다(같은 부품은 하나만).</p>
      <p class="hint">단면도 A-A: 평면도의 자르는 선(정면과 나란한 평면, 위치 Y)에서 앞쪽을 잘라 내고 본 정면 — 자른 면에 빗금(바디마다 방향이 엇갈림). 스케치로 가져오기: 투상 선을 1:1 크기 2D 도형(외형선·숨은선 레이어, 단면은 해치)으로 기존 스케치 오른쪽에 넣습니다 — 스케치 화면에서 치수를 달거나 다듬을 수 있습니다.</p>`;
    openSheet('2D 도면', body, [['SVG', () => { closeSheet(); D.openText('도면 SVG', '브라우저·일러스트레이터·잉크스케이프에서 열 수 있습니다. 실제 크기(mm)로 인쇄됩니다.', d.svg, 'draftline-drawing.svg'); }], ['DXF', () => { closeSheet(); D.openText('도면 DXF', 'AutoCAD R12 형식 (도면 종이 좌표, mm). 레이어: VISIBLE / HIDDEN / DIM / BORDER / HATCH.', d.dxf, 'draftline-drawing.dxf'); }], ['인쇄', () => printSVG(d.svg), true]]);
    $('#dwHid').onchange = e => openDrawing({ hidden: e.target.checked });
    $('#dwIso').onchange = e => openDrawing({ iso: e.target.checked });
    $('#dwDet').onchange = e => openDrawing({ detail: e.target.checked });
    $('#dwSec').onchange = e => openDrawing({ section: e.target.checked });
    const sy = $('#dwSy'); if (sy) { sy.onchange = e => openDrawing({ sy: e.target.value.trim() }); sy.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); sy.blur(); } }; }
    $('#dwZm').onchange = e => openDrawing({ zm: e.target.checked });
    $('#dwHt').onchange = e => openDrawing({ ht: e.target.checked }); $('#dwBl').onchange = e => openDrawing({ bl: e.target.checked });
    const hv = $('#dwHv'); if (hv) hv.onchange = e => openDrawing({ hv: e.target.value }); const bv = $('#dwBv'); if (bv) bv.onchange = e => openDrawing({ bv: e.target.value });
    if (o.zm) {
      $('#dwZv').onchange = e => openDrawing({ zv: { view: e.target.value } });
      document.querySelectorAll('.dwzoom [data-zf]').forEach(inp => { inp.onchange = () => openDrawing({ zv: { [inp.dataset.zf]: inp.value.trim() } }); inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } }; });
    }
    dwDimsWire(d, o);
    $('#dwSk').onchange = e => { o.sk = e.target.value; };
    $('#dwToSk').onclick = () => {
      try { const r = drawingToSketch(o.sk, o); flash(`스케치에 선 ${r.lines}개${r.hatches ? ` · 해치 ${r.hatches}개` : ''}를 넣었습니다 — 스케치 화면에서 실행 취소`); }
      catch (err) { flash(String(err && err.message || err)); }
    };
  }, 30);
}
function printSVG(svg) {
  if (window.DLi18n) svg = DLi18n.trData(svg, 'drawing.svg');
  const w = window.open('', '_blank');
  if (!w) { flash('새 창을 열 수 없습니다 — SVG로 저장해서 인쇄하세요'); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Draftline 도면</title><style>@page{size:A3 landscape;margin:0}html,body{margin:0}svg{width:420mm;height:297mm;display:block}</style>${svg}<script>onload=()=>setTimeout(()=>print(),200)<\/script>`); w.document.close();
}
function export3MF() {
  if (propLocked()) { flash(PROP_LOCK_MSG); return; }
  const list = bodies.filter(b => !isHole(b) && (selBody ? selSet.has(b.id) : !(state.props[b.id] && state.props[b.id].hidden)));
  if (!list.length) { flash('내보낼 바디가 없습니다'); return; }
  const data = make3MF(list.map(b => ({ name: b.name, geom: b.geom, color: bodyColor(b, bodies.indexOf(b)) })));
  if (download('draftline.3mf', new Blob([data], { type: 'model/3mf' }))) flash(`3MF로 바디 ${list.length}개를 저장했습니다 (색상 포함)`);
}
function exportPNG() {
  const k = Math.min(3, 2 * (window.devicePixelRatio || 1)) / renderer.getPixelRatio();
  const old = renderer.getPixelRatio(); gGizmo.visible = false;
  renderer.setPixelRatio(old * k); resize(); renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.setPixelRatio(old); gGizmo.visible = true; resize();
  openSheet('화면 이미지', `<img src="${url}" alt="모델 화면 이미지"><p class="hint">표시 방식을 <b>사실적 렌더링</b>으로 바꾸면 재질과 그림자가 들어간 이미지를 얻을 수 있습니다. 이미지를 오른쪽 클릭해 저장할 수도 있습니다.</p>`,
    [['PNG 저장', () => { fetch(url).then(r => r.blob()).then(b => download('draftline.png', b)); }, true]]);
}

// ---------------------------------------------------------------- 스크립트 (매크로)
const SCRIPT_KEY = KEY + '.script';
const SCRIPT_SAMPLE = `// 예제: 구멍 4개 받침판 + 기둥 — [실행]을 눌러 보세요
// 도형: cad.box / cylinder / sphere / cone / torus / wedge / pyramid / tube / hemisphere ({치수..., x, y, z, hole, color, mat, name})
const X0 = 200;                                   // 기존 모델 옆에 만듦
const plate = cad.box({ w: 80, d: 50, h: 6, x: X0, mat: 'al', name: '받침판' });
const holes = [[-32, -17], [32, -17], [-32, 17], [32, 17]].map(([x, y]) => cad.cylinder({ r: 3, h: 6, x: X0 + x, y, hole: true }));
cad.group([plate, ...holes]);                      // 솔리드는 합치고 구멍은 뺌
const post = cad.tube({ r: 8, r2: 5, h: 30, x: X0 - 20, z: 6, mat: 'steel', name: '기둥' });
cad.pattern(post, { kind: 'rect', nx: 2, dx: 40 });
log('바디', cad.bodies().length, '개', cad.bodies().map(b => b.name + ' ' + b.volume.toFixed(0) + 'mm³'));
`;
const SCRIPT_HELP = `cad.<도형>({...})  상자 box{w,d,h} 원통 cylinder{r,h} 구 sphere{r} 원뿔 cone{r1,r2,h} 토러스 torus{R,r}
                   쐐기 wedge{w,d,h} 피라미드 pyramid{w,h} 튜브 tube{r,r2,h} 반구 hemisphere{r}
                   볼트 bolt{size:'M6', l, socket, thread, flip 또는 d,s,k,p} 너트 nut{size 또는 d,s,h,p} 와셔 washer{size 또는 d,d2,h} 평기어 gear{m,n,h,bore,pa}
                   헬리컬 기어 hgear{m(이 직각 모듈), n, h, beta(나선각°), left(왼쪽 감기), dbl(헤링본), bore, pa} 랙 기어 rack{m, n, h, hb(받침 두께), beta, left, pa} — 피치선이 y, 이는 +Y 쪽
                   베벨 기어 bevel{m, n, n2(짝 기어 잇수), sig(축 사이 각°), h(이 폭), hb(받침 높이), bore, pa, pair(짝 기어 자세)} · 기어 공통: bl(백래시), rz(돌리기°, 랙 제외)
cad.gearPair(기어id, {n(짝 잇수), rack:true(랙으로), name, color})  맞물리는 자리에 짝 기어 만들기 → 새 바디 id
                   스프링 coil{d(코일 지름), wd(선 지름), p(피치), turns(감은 수), left(왼감기), sq(사각 단면), closed(끝 감김 닫기), ground(양 끝 평평하게)}
                   3D 문자 text{txt:'글자', ch(글자 높이), h(두께), font:'sans'|'serif'|'mono', bold, align:'center'|'left'|'right', side:'top'|'front'|'back'|'right'|'left'|'bottom', sink(안쪽으로 새김), rz(회전°)}
                   + 공통 x, y, z, op:'new'|'join'|'cut'|'intersect', target, hole, color:'#hex', mat, name  → 바디 id
cad.extrude({ profiles:'all' 또는 ['1'], distance, plane:'XY'|'XZ'|'YZ', offset, dir:'one'|'sym', op })
  면에 스케치: plane:'face', face:[x,y,z,nx,ny,nz] (면 위의 점 + 바깥 법선, 생략 = +Z), origin:'pick'(그 점이 스케치 원점), rot:30(면 안에서 스케치 회전°), follow:false(바디가 바뀌어도 면을 따라가지 않음) — revolve·sweep·loft·rib·경로 패턴도 같음
cad.revolve({ profiles, axis:'X'|'Y'|선 객체 id, angle })
cad.sweep({ profiles, path:id 또는 [id...], plane, offset, twist, scale, anchor:'center'|'origin' })   cad.loft({ profiles:[아래, 위...], height, plane, offset, spine:중심선 id 또는 [id...], guide:가이드 곡선 id 또는 [id...], gflip, gaxis:'xy'|'x'|'y' })
cad.boolean(대상, [도구...], 'cut'|'join'|'intersect')   cad.group([id...])   cad.move(id, {dx,dy,dz,rx,ry,rz})
cad.mate(id, 기준id, {kind:'face'|'align'|'axis', fa, fb, gap, rot, flip, joint:'none'|'rev'|'slide', jmin, jmax})  조립 맞춤 — fa·fb: 면 위 점 + 바깥 법선 또는 축 위 점 + 축 방향 [x,y,z,nx,ny,nz], 또는 바디 상자의 면 '+x'|'-x'|'+y'|'-y'|'+z'|'-z'. joint = 관절(회전 = rot°, 직선 = gap mm를 jmin ~ jmax에서 움직임)
cad.joint(피처id 또는 움직이는 바디id, 값)  관절 값 정하기 (값 생략 = 지금 값) — rot·gap 칸이 변수 이름이면 그 변수를 바꿈
cad.jointSweep(id, {steps:12}) → [{value, overlaps:[{body, volume}]}]  관절 범위를 훑으며 간섭 검사
cad.mate(…, {joint, jlink:앞 관절(피처 id 또는 움직이는 바디 id), jratio:0.5, joff:0})  관절 연동 — 값 = 앞 관절 값 × jratio + joff (기어비·랙과 피니언)
cad.jointTable({steps:24}) → [{step, joints:{피처id: 값}, bodies:{id:[x,y,z]}, overlaps:[{a,b,volume}]}]  연동되지 않은 관절을 모두 최소 → 최대로 함께 움직인 위치 표
  face: 두 면을 마주 보게 붙임 · align: 같은 방향으로 한 평면 · axis: 두 축을 한 줄로 (gap = 간격 또는 축 방향 이동, rot = 법선·축 둘레 회전°)
cad.pattern(id, {kind:'rect', nx,dx, ny,dy, nz,dz} 또는 {kind:'circ', n, angle, axis:'z'|'x'|'y'|'custom', cx,cy,cz, ax,ay,az} 또는 {kind:'path', path:id 또는 [id...], n, pd, align, plane})  skip:'2, 5-7' = 그 번호 복사본 빼기 (1 = 원본), feats:'last' 또는 [피처 번호...] = 바디 대신 앞쪽 구멍·밀기·당기기 피처를 복사 (id는 무시), grow:10 = 복사본마다 크기 +10%, more:[다른 바디 id...] = 함께 패턴, e1·e2:[x,y,z,dx,dy,dz] = 방향 1·2 직선(rect), ae:[x,y,z,dx,dy,dz] = 회전축 직선(circ)   cad.mirror(id, {plane, offset, merge})
cad.mold(id, {dir:'z'|'-z'|'x'|'-x'|'y'|'-y'|[x,y,z], parting:'auto'|'mid'|'min'|'max'|높이, side, top, bottom: 블록 여유, shrink: 수축률 %, open: 벌리기, keep}) → {cavity, core: 바디 id, height, block, cavityVolume, coreVolume, undercut, noDraft, trapped}  금형 코어·캐비티 분리
cad.scale(id, 2 또는 [sx, sy, sz], {ref:'center'|'bottom'|'origin'|[x,y,z], copy}) = 바디 배율 (copy면 새 바디 id 반환, 배율에 변수 수식 가능)
cad.shell(id, {t, dir})   cad.hole(id, {pts:[[x,y,z(,nx,ny,nz)]...], kind:'simple'|'cbore'|'csink'|'tap', size:'M6', d, depth, thru, cd, cdepth, cang, p, thread, tip})  법선 기본 +Z
cad.infill(id, {kind:'honey'|'lattice', cell, wall, skin, dir:'z'|'x'|'y', open:'none'|'pos'|'neg'|'both'}) = 속 채움 (겉 두께 skin만 남기고 속을 허니콤 벽·격자 봉으로 비움, wall = 벽·봉 굵기)
cad.boss(id, {pts:[[x,y,z(,nx,ny,nz)]...], size:'M3', d, h, hd, hdep, ribs, rt, rl, rh, ang}) = 나사 보스 (원통 + 나사 구멍 + 거셋 리브)
cad.snap(id, {pts, l, t, tt, w, hk, la, ra, ang}) = 스냅 핏 훅 (외팔보 + 걸쇠, ang = 걸쇠 방향°)
cad.flange(id, {edges:[[구간, 'top'|'bot']...] 또는 'all'|'top'|'bot', len, ang, br, side:'pos'|'neg', relief:'rect'|'round'|'none', rw, rd}) = 판금 모서리 플랜지 (id = 판금 바디, 구간 = 판금 선의 곧은 구간 번호, top = 폭 끝 쪽, len = 바깥 꼭짓점 길이) — 전개도·flat에 반영
cad.vent(id, {pts, kind:'slot'|'round', area:'rect'|'circ', aw, ah, ad, m, sw, sl, dir:'x'|'y', hd, stag, rib, ang, thru, depth}) = 통풍구·그릴 (영역 안 슬롯·둥근 구멍 배열)
cad.fillet(id, {edges:[[x,y,z]...], r, r2, mid:'50:1.5' 또는 [[50,1.5]...], smooth, flip})  모서리 모깎기 — 모서리 위의 점, r2·mid를 주면 가변 반지름 (시작 = 점에 가까운 끝, 원형은 그 점)   cad.chamfer(id, {edges, d})
cad.pushpull(id, {faces:[[x,y,z(,nx,ny,nz)]...], dist})  면 위의 점 + 바깥 법선(기본 +Z), dist + 당기기 / − 밀기
cad.taper(id, {faces:[[x,y,z,nx,ny,nz]...], ang, dir:'z'|'-z'|'x'|'-x'|'y'|'-y'|[x,y,z], ref:'min'|'max'|'fmin'|'fmax'|'abs', h0})  구배: 옆면(평면·곡면)을 중립 평면 기준으로 ang°만큼 기울임 (fmin·fmax = 고른 면의 아래·위 끝)
cad.rib(id, {path:id 또는 [id...], thick, mode:'para'|'norm', side:'auto'|'pos'|'neg', plane, offset})  리브: 열린 선에서 바디까지 채움 (para = 평면에 수직 두께, norm = 평면 안 두께로 법선 방향)
cad.sheet({path:id 또는 [id...], thick, width, br, kf, side:'pos'|'neg'|'mid', dir:'one'|'sym', plane, offset, op, target})  판금: 열린 선(직선 구간)을 단면으로 두께 판을 굽혀 폭만큼 (br = 안쪽 굽힘 반지름, kf = K 계수) → 바디 id
cad.flat(바디 id)  판금 전개 → {length, width, thick, bends:[{ang, dir, allowance}], straight}
cad.frame({path:id 또는 [id...], sec:'rect'|'pipe'|'angle'|'ibeam'|'flat', w, h, t, rot, joint:'miter'|'butt', plane, offset})  용접 구조물: 선·폴리선·사각형의 직선 구간마다 부재, 꺾인 곳은 마이터·맞대기 → 바디 id
cad.frameList(바디 id)  부재 목록 → {section, area, members:[{no, length, angles, joints, mass}]}
cad.thread(id, {at:[x,y,z(,nx,ny,nz)], size:'auto'|'M6'…, p, len, off, flip, left})  원통 옆면 = 외부 나사산, 구멍 안쪽 면 = 내부 나사산 (len 0 = 끝까지, off = 시작 끝에서 띄우기, p만 주면 피치 직접 입력)
cad.wrap(id, {at:[x,y,z(,nx,ny,nz)], text, ch, font, bold, h, sink, ang, dz} 또는 {at, profiles:[id...], h, sink})  원통 옆면에 글자·스케치를 감아 돋을새김 (sink: 새김) — at = 원통 옆면 위 점(가운데 자리)
cad.copy(id, {dx,dy,dz})   cad.remove(id)   cad.set(id, {name,color,mat,dens,hole,hidden})  dens = 밀도 g/cm³ 직접 입력 (mat:'custom')
cad.mass(id 또는 [id...], 생략 = 모든 솔리드) → {volume mm³, mass g, density, com:[x,y,z], inertia:{xx,yy,zz,xy,yz,xz} kg·mm² (무게중심 기준, xy… = ∫xy dm), principal, axes}
cad.cnc({op:'pocket'|'profile', side:'out'|'in', tool, depth, step, over, feed, plunge, rpm, safe, top, tabs, tabW, tabH, climb, entry:'plunge'|'ramp'|'helix', ramp(°), arcs, sim:true|0~1, regions:[스케치 영역 키] 또는 body, face:[x,y,z]}) → CNC 2.5D 공구 경로 {feed, rapid, time(초), passes, loops, entry, ramps, helix, arcs, sim:{removed, remaining, stock}, gcode, lines} (show:true면 화면에 표시)
cad.thickness(id, {min: 얇은 기준 mm}) → {min, max, avg, thin:[x,y,z] 가장 얇은 점, normal, thinPct: 기준보다 얇은 넓이 %, nonePct}   cad.thickness(id, {at:[x,y,z,nx,ny,nz]}) → 그 점의 두께 mm
cad.print(id, {dir:'z'|'-z'|'x'|'-x'|'y'|'-y', angle, layer, grid, infill, speed, mat:'pla'|'petg'|'abs'|'nylon'|'tpu', supports, slice}) → 3D 프린팅 준비 {overhang, overhangPct, base, supportVolume, columns, height, layers, volume, grams, minutes, slice:{area, loops}}
cad.interference([id...] 생략 = 모든 바디, {gap: 틈새 기준 mm, touch}) → {overlaps:[{a,b,volume,center,size,ratio}], near:[{a,b,distance,pa,pb}], contacts:[{a,b,point}], skipped}
cad.modes(id, {fix:[[x,y,z,nx,ny,nz]...] 고정면, n: 모드 수 1~8, density:'fast'|'normal'|'fine', with:[id...] 함께 해석}) → {freqs:[Hz], eff:[[X,Y,Z] 유효 질량 %], mass g, elements}  고유 진동수 (계산하는 동안 화면이 멈춤 — 기본 격자 fast)
cad.buckle(id, {fix:[[x,y,z,nx,ny,nz]...] 고정면, load:[[...]] 누르는 하중면, force: N, dir, dT: 열팽창 °C, n: 좌굴 모양 수 1~6, density (기본 fast), with}) → {factors:[하중 배수], critical:[임계 하중 N], criticalDT, maxStress, yieldSafety, yieldFirst, elements}  선형 좌굴 (계산하는 동안 화면이 멈춤)
cad.stress·cad.buckle·cad.fatigue 공통: roller:[[x,y,z,nx,ny,nz]...] 롤러면 (면에 수직인 방향만 막음, cad.modes도), pressure:[[x,y,z,nx,ny,nz,MPa]...] 압력면 (음수 = 당김), gravity: true | '-z' | {dir, g} 자중 → weight N, pressure N
cad.stress(id, {fix:[[x,y,z,nx,ny,nz]...] 고정면, load:[[...]] 하중면 (열팽창만이면 생략), force: N, dir, dT: 고르게 온도 변화 °C 또는 thermal:{temp, heat, h, ambient} (열 해석 온도), ref: 기준 온도 °C (기본 20), density (기본 fast), with, probe:[[x,y,z]...]}) → {maxStress, maxDisp, safety, bodies:[{id, maxStress, alpha}], thermal, probe:[{stress, disp}], elements}  정적 응력·열팽창 응력
cad.fatigue(id, {cad.stress와 같은 조건, R: 하중비 최소/최대 (기본 -1 = 양진, 0 = 편진), target: 목표 반복 수 (기본 1e6), surface: 'polish'|'mach'|'hot'|'forge' 또는 계수 0.1~1, mean:'goodman'|'gerber'|'none'}) → {life: 반복 수 또는 'infinite', safety, amp, meanStress, eq, maxStress, yieldSafety, bodies, probe}  피로 수명 추정
cad.thermal(id, {temp:[[x,y,z,nx,ny,nz,°C]...] 고정 온도면, heat:[[x,y,z,nx,ny,nz,W]...] 열 입력면, h: 대류 계수 W/m²·K (0 = 대류 없음, 기본 10), ambient: 주위 온도 °C, density, with, probe:[[x,y,z]...]}) → {tmax, tmin, at, atMin, faces:[W], heatIn, convection, probe:[°C], elements}  정상 상태 열 (+ W = 빠져나감)
cad.topo(id, {fix:[[x,y,z,nx,ny,nz]...] 고정면, load:[[...]] 하중면, force: N, dir:'press'|'pull'|'-z'…, volume: 남길 부피 % (기본 40), iterations (기본 40), density:'fast'|'normal'|'fine', threshold: 보일 밀도 기준 0.5, smooth, with, body:true → 새 바디}) → {volume, ratio: 꽉 찬 바디 대비 컴플라이언스, compliance, compliance0, disp, disp0, history, kept, keptVolume, body}  위상 최적화 (SIMP, 계산하는 동안 화면이 멈춤)
cad.explode(배율 0~1.5, {mode: 'radial'|'x'|'y'|'z', seq, lines, offsets: {id: [x,y,z] 또는 null}}) → {id: 지금 이동량 [x,y,z]} (배율 0 = 끄기)
cad.vars({ L:40, W:'L/2' }) → {L:40, W:20}  변수 표 (null이면 지움) — 치수 값 자리에 수식 문자열: cad.box({ w:'L', d:'W', h:'L/4' })  + − * / ^ ( ) sin cos tan(°) sqrt abs min max round pi
cad.workplane({offset, base:'XY'|'XZ'|'YZ'} 또는 {angle, axis:'x'|'y', base, offset} 또는 {pts:[[x,y,z],[x,y,z],[x,y,z]], offset}) → 'w1'  작업 평면 — 돌출·회전·스윕·로프트·리브·판금·경로 패턴의 plane:'w1', sketch.section·project에도
cad.path3d({pts:[[x,y,z] 또는 [x,y,z,굽힘 반지름]...], r:기본 굽힘 반지름, kind:'line'|'spline', closed, name}) → 'p1'  3D 스케치 (공간 경로)   cad.paths3d() → [{id, name, length, bends, minR, uses}]
cad.pipe(3D 스케치 id 또는 [[x,y,z]...], {d:바깥지름, t:벽 두께(0 = 속이 찬 봉), r:굽힘 반지름, op, target})  배관   cad.sweep({ profiles, path3:3D 스케치 id, twist, scale, anchor })  3D 스케치를 따라 스윕
cad.workplanes() → [{id, name, kind, origin, normal, x, uses}]  작업 평면 목록 (원점·법선·스케치 X 방향, 쓰는 피처 수)
cad.configs({ small:{L:20}, big:{L:80} }) → ['small','big']  설계 표 (구성 값이 null이면 그 구성, 전체가 null이면 모두 지움)   cad.useConfig('big')   cad.configTable() → [{name,volume,size,bodies,errors}]
cad.rollback(n) → n  롤백 막대: 앞 피처 n개만 계산 (음수 = 끝에서 빼기, 'end' = 모두)   cad.reorder(피처 id, 자리) → 피처 id 순서   cad.features() → [{id,type,name,rolled,error}]
cad.drawing({hidden, iso, detail, section, sy, zoom, holeTable, balloons}) → {scale, counts:{vis,hid,notes,hatch,cut}, sy, svg, dxf, details, holes, balloons}  A3 2D 도면 (section: 단면도 A-A, sy = 자르는 평면 Y, 생략 = 가운데)
  holeTable: 'top'|'front'|'right'|true = 구멍 표 (holes: [{label:'A1', x, y, d, lines}] — X·Y는 투상도 왼쪽 아래 모서리 기준)   balloons: 'iso'|'front'|'top'|'right'|true = 부품 번호 풍선 (balloons: [{no, name, view, at}])
  zoom: {view:'front'|'top'|'right'|'section', x, y, r, k} 또는 그 배열(3개까지) = 상세도 B·C·D — 그 투상도 좌표 (x, y) 둘레 반지름 r 원 안을 k배(기본 2)로 키워 빈 자리에
  dims: [{view, a:[x,y], b:[x,y], at:[x,y], kind:'auto'|'h'|'v'|'a'}] = 도면 위 치수 (생략 = 도면 창에서 더한 치수)   cad.drawingDims(목록 | null) → 저장한 도면 치수 (인자 없으면 지금 목록)
  gdt: [{k:'fcf', view, p:[x,y], at:[x,y], sym:'flat'|'par'|'perp'|'pos'|…, tol, dia, mc:'M'|'L', d:['A','B']} | {k:'dat', view, p, at, L:'A'}] = 기하 공차 틀·데이텀 (생략 = 도면 창에서 더한 것)   cad.drawingGdt(목록 | null)
  syms: [{k:'sr', view, p:[x,y], at:[x,y], ra:3.2, par:'Ra'|'Rz', proc:'any'|'mrr'|'nmr'} | {k:'weld', view, p, at, type:'fillet'|'square'|'v'|'bevel', side:'arrow'|'other'|'both', size, len, around, field}] = 표면 거칠기·용접 기호 (생략 = 도면 창에서 더한 것)   cad.drawingSymbols(목록 | null)
  치수 공차: tol:{t:'pm', v:0.1} | {t:'dev', up:0.2, lo:-0.1} | {t:'fit', fit:'H7' 또는 'H7/g6'} (+ show:'dev'|'lim'|'code'), dia:true = Ø   cad.fit(20, 'H7/g6') → ISO 286 치수 허용차·틈새
cad.tolStack({name, rows:[{name, dir:1|-1, v, qty, tol:0.1 | {t:'dev', up, lo} | {t:'fit', fit:'H7'}}], min, max, cp, save}) → {nominal, mean, sigma, worst, rss, reject, rows}  공차 누적 (worst = 최악, rss = 통계 ±3σ, reject = 목표를 벗어날 확률 0~1, save:true = 모델과 함께 저장)   cad.tolStacks() → 저장한 누적
sketch.flat(판금 바디 id) → {ids, length, width, bends}  전개도(외곽 + 굽힘선·굽힘 중심선)를 기존 스케치 오른쪽에
sketch.fromDrawing('all'|'front'|'top'|'right'|'section', {hidden, section, sy}) → {ids, lines, hatches, dx, dy}  투상을 1:1 스케치 도형으로 (3각법 배치, 기존 스케치 오른쪽)
cad.bodies() → [{id,name,volume,area,min,max,size}]   cad.clear()   cad.feature({type, ...})
cad.wire({ pts:[[x,y,z],...], color:'red'|'black'|'blue'…, sq:0.5, from:'GEN1', to:'모터', shape:'smooth'|'ortho', margin:10 }) → 전선 id   cad.wires()
sketch.line(x1,y1,x2,y2) rect(x,y,w,h) circle(x,y,r) polyline([[x,y(,b)],...], closed) spline([[x,y],...], closed) arc(cx,cy,r,시작°,끝°) clear()
sketch.project(바디 id, {face:[x,y,z,nx,ny,nz]} 또는 {edge:[x,y,z], face:옆 평평한 면(생략 가능)}, 'XY'|'XZ'|'YZ'|'face')  바디 면 윤곽·모서리를 스케치로 투영 → 스케치 도형 id (이미 있는 같은 도형은 건너뜀)
sketch.drive(치수 id, 40 또는 'L*2')  연동된 2D 치수를 구동 치수로 만들고 값(숫자·변수 수식)을 정함 → 계산한 값 — 변수가 바뀌면 스케치도 따라 움직임
sketch.section(바디 id, {plane:'XY'|'XZ'|'YZ', offset} 또는 {face:[x,y,z,nx,ny,nz], depth})  평면(또는 면에서 깊이만큼 안쪽)으로 자른 단면 윤곽을 스케치로 → 스케치 도형 id
log(...)  재질 mat: ${MATERIALS.map(m => m[0]).join(' ')} custom`;
function scriptAPI(logf) {
  let stale = false;
  const sync = () => { if (stale) { stale = false; regen(); } };
  const scriptJoint = (id, nm) => { // 피처 id(숫자) 또는 움직이는 바디 id('b3')로 관절 찾기
    const f = typeof id === 'number' || /^\d+$/.test(String(id)) ? state.features.find(x => x.id === +id) : [...state.features].reverse().find(x => x.type === 'mate' && x.joint !== 'none' && x.body === String(id));
    if (!f || f.type !== 'mate' || !f.joint || f.joint === 'none') throw new Error(`${nm}: 관절(joint가 있는 조립 맞춤)이 없습니다 — ${id}`);
    return f;
  };
  const push = f => { const nf = { ...clone(DEFAULTS[f.type] || {}), ...f, id: state.nextFid++ }; insertFeat(nf); stale = true; return nf; };
  const props = (id, p) => { if (!p) return; const o = (state.props[id] ||= {}); for (const k of ['name', 'color', 'mat', 'hole', 'hidden', 'tag']) if (p[k] !== undefined) o[k] = p[k];
    if (p.dens !== undefined) { if (!densOk(p.dens)) throw new Error(`dens: 0보다 크고 ${DENS_MAX} 이하인 g/cm³ 값이어야 합니다`); o.dens = +p.dens; o.mat = 'custom'; }
    if (o.mat !== undefined && o.mat !== 'custom' && !MATERIALS.some(m => m[0] === o.mat)) throw new Error(`mat: ${[...MATERIALS.map(m => m[0]), 'custom'].join(', ')}`); stale = true; };
  const NUMS = new Set(['w', 'd', 'h', 'r', 'r1', 'r2', 'R', 'x', 'y', 'z', 'l', 's', 'k', 'p', 'd2', 'm', 'n', 'bore', 'pa', 'wd', 'turns', 'ch', 'rz', 'beta', 'bl', 'hb', 'n2', 'sig']), BOOLS = new Set(['dbl', 'pair', 'socket', 'thread', 'flip', 'left', 'sq', 'closed', 'ground', 'bold', 'sink']), STRS = new Set(['txt', 'font', 'align', 'side']);
  const numOrExpr = (v, nm) => { if (typeof v === 'string' && v.trim() && !isFinite(+v)) { try { exprValue(v); } catch (e) { throw new Error(`${nm}: ${e.message}`); } return v; } if (!isFinite(+v)) throw new Error(`${nm} 값이 숫자가 아닙니다`); return +v; };
  const bossFeat = (kind, id, p) => { // cad.boss·cad.snap → 피처 boss (자리 = 면 위 점 + 법선, 법선 생략 = +Z)
    const f = { type: 'boss', body: String(id), kind };
    if (kind === 'boss' && p.size != null) { const sd = bossSize(p.size); if (!sd) throw new Error(`boss.size: ${Object.keys(BOSS_SIZES).join(', ')}`); Object.assign(f, sd, { size: p.size }); } else f.size = '';
    const keys = kind === 'snap' ? ['l', 't', 'tt', 'w', 'hk', 'la', 'ra', 'ang'] : ['d', 'h', 'hd', 'hdep', 'ribs', 'rt', 'rl', 'rh', 'ang'];
    for (const k of keys) if (p[k] != null) { if (typeof p[k] === 'number' ? !isFinite(p[k]) : typeof p[k] !== 'string') throw new Error(`${kind}.${k} 값이 숫자가 아닙니다`); f[k] = typeof p[k] === 'number' ? p[k] : (isFinite(+p[k]) && p[k].trim() !== '' ? +p[k] : p[k].trim()); }
    const pts = [].concat(p.pts || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error(`${kind}.pts: [x,y,z] 또는 [x,y,z,nx,ny,nz] 점 목록이어야 합니다`); const n = V3(a[3] ?? 0, a[4] ?? 0, a[5] ?? 1); if (n.lengthSq() < 1e-12) throw new Error(`${kind}.pts: 법선 길이가 0입니다`); n.normalize(); return [a[0], a[1], a[2], n.x, n.y, n.z]; });
    if (!pts.length) throw new Error(`${kind}: pts에 자리를 하나 이상 넣으세요`);
    push({ ...f, pts }); return id;
  };
  const edgeFeat = (type, id, p) => {
    const nm = type === 'fillet3d' ? 'fillet' : 'chamfer';
    const edges = [].concat(p.edges || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error(`${nm}.edges: 모서리 위의 점 [x,y,z] 목록이어야 합니다`); return a.slice(0, 3); });
    if (!edges.length) throw new Error(`${nm}: edges에 모서리 위의 점을 하나 이상 넣으세요`);
    const f = { type, body: String(id), edges };
    if (type === 'chamfer3d') f.d = numOrExpr(p.d ?? 2, 'chamfer.d');
    else {
      f.r = numOrExpr(p.r ?? 3, 'fillet.r');
      if (p.r2 != null || p.mid != null) {
        f.vr = true; f.r2 = numOrExpr(p.r2 ?? p.r ?? 3, 'fillet.r2');
        f.vpts = Array.isArray(p.mid) ? p.mid.map(q => Array.isArray(q) ? `${q[0]}:${q[1]}` : String(q)).join(', ') : String(p.mid ?? '');
        f.vmode = p.smooth ? 'smooth' : 'lin'; f.vflip = !!p.flip;
        varKnots(resolveFeat({ ...DEFAULTS.fillet3d, ...f }, true));
      }
    }
    push(f); return id;
  };
  const prim = type => (p = {}) => {
    const f = { type, op: p.op || 'new', target: p.target || '' };
    if (p.size != null) { const sd = stdDims(type, p.size, !!p.socket); if (!sd) throw new Error(`${type}.size: M3 ~ M20 규격만 됩니다 (${Object.keys(STD_SIZES).join(', ')})`); Object.assign(f, sd); }
    if (type === 'text3d') { if (p.text != null && p.txt == null) p = { ...p, txt: p.text }; for (const k of STRS) if (p[k] != null) f[k] = k === 'txt' ? cleanTxt(p[k]) : String(p[k]);
      if (f.font && !TEXT_FONTS.some(t => t[0] === f.font)) throw new Error(`text.font: ${TEXT_FONTS.map(t => t[0]).join(', ')}`); if (f.align && !TEXT_ALIGN.some(t => t[0] === f.align)) throw new Error(`text.align: ${TEXT_ALIGN.map(t => t[0]).join(', ')}`); if (f.side && !TEXT_BASIS[f.side]) throw new Error(`text.side: ${Object.keys(TEXT_BASIS).join(', ')}`); }
    for (const [k, v] of Object.entries(p)) if (BOOLS.has(k)) f[k] = !!v; else if (NUMS.has(k)) { if (isExpr(v)) { try { exprValue(v); } catch (err) { throw new Error(`${type}.${k}: ${err.message}`); } f[k] = v.trim(); continue; } if (!isFinite(+v)) throw new Error(`${type}.${k} 값이 숫자가 아닙니다`); f[k] = +v; }
    const nf = push(f); const id = 'b' + nf.id;
    if (f.op === 'new') { props(id, p); return id; }
    return f.target || null;
  };
  // plane:'face' + face:[x,y,z(,nx,ny,nz)] → 그 점을 지나는 면에 스케치 (법선 생략 = +Z), origin:'pick'이면 그 점이 스케치 원점
  const fp = p => {
    if (p && p.plane != null && wpResolve(p.plane) !== p.plane) p = { ...p, plane: wpResolve(p.plane) }; // 작업 평면 id·이름
    if (p && isWP(p.plane) && !wpOf(p.plane)) throw new Error('작업 평면이 없습니다 — ' + p.plane.slice(2));
    if (p && typeof p.plane === 'string' && !isWP(p.plane) && String(p.plane).toUpperCase() !== 'FACE') { const u = p.plane.toUpperCase(); if (!PLANES[u]) throw new Error(`plane: 'XY' | 'XZ' | 'YZ' | 'face' | 작업 평면 id·이름 — ${p.plane}`); if (u !== p.plane) p = { ...p, plane: u }; }
    if (!p || p.plane == null || String(p.plane).toUpperCase() !== 'FACE') return p;
    const a = [].concat(p.face || p.at || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error('plane:"face" — face에 면 위의 점 [x,y,z] 또는 [x,y,z,nx,ny,nz]를 넣으세요');
    const n = V3(a[3] ?? 0, a[4] ?? 0, a[5] ?? 1); if (n.lengthSq() < 1e-12) throw new Error('face: 법선 길이가 0입니다'); n.normalize();
    const r = +(p.rot ?? p.frot ?? 0); if (!isFinite(r)) throw new Error('rot: 스케치 회전 각도(°)는 숫자여야 합니다');
    const q = { ...p, plane: 'FACE', face: [a[0], a[1], a[2], n.x, n.y, n.z], forg: (p.origin || p.forg) === 'pick' ? 'pick' : 'proj', frot: r, ffollow: p.follow !== false && p.ffollow !== false };
    delete q.at; delete q.origin; delete q.rot; delete q.follow; return q;
  };
  const p3Find = (v, k) => { const w = (state.paths3 || []).find(x => x.id === String(v) || x.name === String(v)); if (!w) throw new Error(`${k}: 3D 스케치가 없습니다 — ${v}`); return w; };
  const cad = {
    // 작업 평면: {offset} = XY에서 띄우기, {base:'XZ', offset}, {angle, axis:'x'|'y', base}, {pts:[[x,y,z],[x,y,z],[x,y,z]]} = 세 점 → 'w1' (돌출 등의 plane에 그 id)
    workplane(p = {}) {
      const kind = p.kind ?? (p.pts || p.p1 ? '3pt' : p.angle != null || p.ang != null ? 'angle' : 'offset');
      if (!WP_KINDS.some(k => k[0] === kind)) throw new Error("workplane.kind: 'offset' | 'angle' | '3pt'");
      const base = String(p.base ?? 'XY').toUpperCase(); if (!PLANES[base]) throw new Error("workplane.base: 'XY' | 'XZ' | 'YZ'");
      const axis = p.axis ?? 'x'; if (!['x', 'y'].includes(axis)) throw new Error("workplane.axis: 'x' | 'y'");
      const num = (v, k) => { if (v == null) return undefined; if (typeof v === 'string' && isExpr(v)) { exprValue(v); return v.trim(); } if (!isFinite(+v)) throw new Error(`workplane.${k} 값이 숫자가 아닙니다`); return +v; };
      let pts = WP_PTS0.slice();
      if (kind === '3pt') { const raw = p.pts ? [].concat(...p.pts.map(q => [].concat(q))) : [p.p1, p.p2, p.p3].flatMap(q => [].concat(q ?? [])); if (raw.length !== 9) throw new Error('workplane.pts: 세 점 [[x,y,z],[x,y,z],[x,y,z]]이 필요합니다'); pts = raw.map((v, i) => num(v, 'pts')); }
      const id = 'w' + (state.nextWp = Math.max(state.nextWp | 0, ...(state.wplanes || []).map(w => +w.id.slice(1) + 1), 1));
      const w = cleanWPlanes([{ id, name: p.name != null ? String(p.name) : id.toUpperCase(), kind, base, axis, off: num(p.offset ?? p.off, 'offset') ?? 0, ang: num(p.angle ?? p.ang, 'angle') ?? 30, pts, show: p.show !== false }])[0];
      wpMatrix(w); // 잘못된 평면이면 여기서 오류 (추가 안 함)
      if ((state.wplanes || []).some(x => x.name === w.name)) throw new Error('workplane: 같은 이름의 작업 평면이 이미 있습니다 — ' + w.name);
      (state.wplanes ||= []).push(w); state.nextWp++; return id;
    },
    // 3D 스케치: 공간의 점 목록 → 'p1' (cad.pipe·cad.sweep의 path3에 그 id나 이름)
    path3d(p = {}) {
      if (Array.isArray(p)) p = { pts: p };
      const num = (v, k) => { if (typeof v === 'string' && isExpr(v)) { exprValue(v); return v.trim(); } if (v === '' || v == null || !isFinite(+v)) throw new Error(`path3d.${k} 값이 숫자가 아닙니다`); return +v; };
      const kind = p.kind ?? 'line'; if (!P3_KINDS.some(k => k[0] === kind)) throw new Error("path3d.kind: 'line' | 'spline'");
      if (!Array.isArray(p.pts) || p.pts.some(q => !Array.isArray(q) || q.length < 3)) throw new Error('path3d.pts: 점 [[x,y,z] 또는 [x,y,z,굽힘 반지름]…]이 필요합니다');
      if (p.pts.length > P3_PTS) throw new Error(`점은 ${P3_PTS}개까지입니다`); if ((state.paths3 || []).length >= P3_MAX) throw new Error(`3D 스케치는 ${P3_MAX}개까지입니다`);
      const name = p.name != null ? String(p.name).trim().slice(0, 40) : ''; if (name && (state.paths3 || []).some(w => w.name === name)) throw new Error('path3d: 같은 이름의 3D 스케치가 이미 있습니다 — ' + name);
      const w = p3New({ name, kind, closed: !!p.closed, br: num(p.r ?? p.br ?? 0, 'r'), pts: p.pts.map(q => [num(q[0], 'pts'), num(q[1], 'pts'), num(q[2], 'pts'), q[3] == null || q[3] === '' ? '' : num(q[3], 'pts')]), show: p.show !== false });
      p3Calc(w); p3Push(w); return w.id;
    },
    paths3d: () => (state.paths3 || []).map(w => { let c = null, err = null; try { c = p3Calc(w); } catch (e) { err = e.message; } return { id: w.id, name: w.name, kind: w.kind, closed: w.closed, points: w.pts.length, ...(c ? { length: +c.L.toFixed(6), bends: c.bends, minR: isFinite(c.minR) ? +c.minR.toFixed(6) : null } : { error: err }), uses: p3Uses(w) }; }),
    pipe(path, p = {}) { // 배관: path = 3D 스케치 id·이름 또는 점 목록 [[x,y,z]…]
      const w = Array.isArray(path) ? p3By(cad.path3d({ pts: path, r: p.r ?? p.br ?? 0, closed: p.closed, kind: p.kind })) : p3Find(path, 'pipe');
      if (p.op && !['new', 'join', 'cut', 'intersect'].includes(p.op)) throw new Error("pipe.op: 'new' | 'join' | 'cut' | 'intersect'");
      const nf = { type: 'pipe', p3: w.id, op: p.op || 'new', target: p.target || '' };
      for (const k of ['d', 't']) if (p[k] != null) { if (isExpr(p[k])) exprValue(p[k]); else if (!isFinite(+p[k])) throw new Error(`pipe.${k} 값이 숫자가 아닙니다`); nf[k] = isExpr(p[k]) ? p[k].trim() : +p[k]; }
      const f = push(nf); if (nf.op !== 'new') return nf.target || null; props('b' + f.id, p); return 'b' + f.id;
    },
    workplanes: () => (state.wplanes || []).map(w => { let M = null, err = null; try { M = wpMatrix(w); } catch (e) { err = e.message; } const r = v => +v.toFixed(6) || 0; return { id: w.id, name: w.name, kind: w.kind, ...(M ? { origin: V3().setFromMatrixPosition(M).toArray().map(r), normal: V3(0, 0, 1).transformDirection(M).toArray().map(r), x: V3(1, 0, 0).transformDirection(M).toArray().map(r) } : { error: err }), uses: wpUses(w) }; }),
    feature: f => { if (!f || !DEFAULTS[f.type] || f.type === 'place') throw new Error('알 수 없는 피처 종류: ' + (f && f.type)); return 'b' + push(clone(f)).id; },
    extrude(p = {}) {
      sync(); let keys = p.profiles;
      if (!keys || keys === 'all') keys = regions.filter(r => !r.parentKey).map(r => r.key);
      if (!keys.length) throw new Error('스케치에 닫힌 도형이 없습니다');
      const nf = push({ type: 'extrude', ...fp(p), profiles: keys.map(String) }); props('b' + nf.id, p); return 'b' + nf.id;
    },
    revolve(p = {}) { sync(); let keys = p.profiles; if (!keys || keys === 'all') keys = regions.filter(r => !r.parentKey).map(r => r.key); const nf = push({ type: 'revolve', ...fp(p), profiles: keys.map(String) }); props('b' + nf.id, p); return 'b' + nf.id; },
    sweep(p = {}) {
      sync(); let keys = p.profiles; if (!keys || keys === 'all') keys = regions.filter(r => !r.parentKey).map(r => r.key);
      if (p.path3 != null) { // 3D 스케치 경로
        const w = p3Find(p.path3, 'sweep.path3'), nf = push({ type: 'sweep', profiles: [].concat(keys).map(String), p3: w.id, ...Object.fromEntries(['anchor', 'twist', 'scale', 'op', 'target'].filter(k => p[k] != null).map(k => [k, p[k]])) }); props('b' + nf.id, p); return 'b' + nf.id;
      }
      const path = [].concat(p.path == null ? [] : p.path).map(String); if (!path.length) throw new Error('sweep: path(경로 객체 id)가 필요합니다');
      keys = [].concat(keys).map(String).filter(k => !path.includes(k));
      const nf = push({ type: 'sweep', ...fp(p), profiles: keys, path }); props('b' + nf.id, p); return 'b' + nf.id;
    },
    rib(id, p = {}) {
      sync(); if (!findBody(id)) throw new Error('rib: 바디 id가 없습니다 — ' + id);
      const path = [].concat(p.path == null ? [] : p.path).map(String); if (!path.length) throw new Error('rib: path(열린 선 객체 id)가 필요합니다');
      const thick = p.thick ?? p.t ?? 3; if (!isFinite(+thick)) throw new Error('rib.thick 값이 숫자가 아닙니다');
      const mode = p.mode ?? 'para'; if (!['para', 'norm'].includes(mode)) throw new Error("rib.mode: 'para' | 'norm'");
      const side = p.side ?? 'auto'; if (!['auto', 'pos', 'neg'].includes(side)) throw new Error("rib.side: 'auto' | 'pos' | 'neg'");
      const q = fp(p); if (q.plane != null && q.plane !== 'FACE' && !PLANES[q.plane] && !isWP(q.plane)) throw new Error("rib.plane: 'XY' | 'XZ' | 'YZ' | 'face' | 작업 평면 id"); push({ type: 'rib', plane: q.plane ?? 'XZ', offset: +(q.offset ?? 0) || 0, ...(q.face ? { face: q.face, forg: q.forg } : {}), path, thick: +thick, mode, side, target: id }); return id;
    },
    sheet(p = {}) {
      sync(); const path = [].concat(p.path == null ? [] : p.path).map(String); if (!path.length) throw new Error('sheet: path(열린 선 객체 id)가 필요합니다');
      const side = p.side ?? 'pos'; if (!SHEET_SIDES.includes(side)) throw new Error("sheet.side: 'pos' | 'neg' | 'mid'");
      const dir = p.dir ?? 'one'; if (!['one', 'sym'].includes(dir)) throw new Error("sheet.dir: 'one' | 'sym'");
      const q = fp(p); if (q.plane != null && q.plane !== 'FACE' && !PLANES[q.plane] && !isWP(q.plane)) throw new Error("sheet.plane: 'XY' | 'XZ' | 'YZ' | 'face' | 작업 평면 id");
      const nf = { type: 'sheet', plane: q.plane ?? 'XZ', offset: +(q.offset ?? 0) || 0, ...(q.face ? { face: q.face, forg: q.forg } : {}), path, side, dir };
      for (const [k, a] of [['thick', ['thick', 't']], ['width', ['width', 'w']], ['br', ['br', 'r']], ['kf', ['kf', 'k']]]) { const v = a.map(x => p[x]).find(x => x != null); if (v != null) { if (typeof v !== 'string' && !isFinite(+v)) throw new Error(`sheet.${k} 값이 숫자가 아닙니다`); nf[k] = typeof v === 'string' ? v : +v; } }
      if (p.op) { if (!['new', 'join', 'cut', 'intersect'].includes(p.op)) throw new Error("sheet.op: 'new' | 'join' | 'cut' | 'intersect'"); nf.op = p.op; nf.target = p.target ?? ''; }
      const f = push(nf); props('b' + f.id, p); return 'b' + f.id;
    },
    frame(p = {}) { // 용접 구조물 → 피처 frame. path = 선·폴리선·사각형 id (직선 구간마다 부재 하나)
      sync(); const path = [].concat(p.path == null ? [] : p.path).map(String); if (!path.length) throw new Error('frame: path(선·폴리선·사각형 객체 id)가 필요합니다');
      const sec = p.sec ?? p.section ?? 'rect'; if (!FRAME_SECS.some(x => x[0] === sec)) throw new Error("frame.sec: 'rect' | 'pipe' | 'angle' | 'ibeam' | 'flat'");
      const joint = p.joint ?? 'miter'; if (!['miter', 'butt'].includes(joint)) throw new Error("frame.joint: 'miter' | 'butt'");
      const q = fp(p); if (q.plane != null && q.plane !== 'FACE' && !PLANES[q.plane] && !isWP(q.plane)) throw new Error("frame.plane: 'XY' | 'XZ' | 'YZ' | 'face' | 작업 평면 id");
      const nf = { type: 'frame', plane: q.plane ?? 'XY', offset: +(q.offset ?? 0) || 0, ...(q.face ? { face: q.face, forg: q.forg } : {}), path, sec, joint };
      for (const [k, a] of [['sw', ['w', 'sw', 'd']], ['sh', ['h', 'sh']], ['st', ['t', 'st']], ['srot', ['rot', 'srot']]]) { const v = a.map(x => p[x]).find(x => x != null); if (v != null) nf[k] = numOrExpr(v, `frame.${a[0]}`); }
      if (p.op) { if (!['new', 'join', 'cut', 'intersect'].includes(p.op)) throw new Error("frame.op: 'new' | 'join' | 'cut' | 'intersect'"); nf.op = p.op; nf.target = p.target ?? ''; }
      const f = push(nf); props('b' + f.id, p); return 'b' + f.id;
    },
    frameList(fid) { // 용접 구조물 부재 목록
      sync(); const f = state.features.find(x => String(x.id) === String(fid).replace(/^b/, '') && x.type === 'frame'); if (!f) throw new Error('frameList: 용접 구조물 피처 id가 없습니다 — ' + fid);
      const { pl, rows } = frameRows(resolveFeat(f, true)); return { section: FRAME_SEC_TXT(pl.S), area: +pl.S.area.toFixed(6), overlaps: pl.multi, members: rows.map(r => ({ no: r.no, line: r.src, length: +r.len.toFixed(6), angles: r.ang.map(a => +a.toFixed(4)), joints: r.kind, mass: +r.mass.toFixed(4) })) };
    },
    flange(id, p = {}) { // 판금 모서리 플랜지 → 피처 flange. edges = [[구간 번호(1부터), 'top'|'bot']…] 또는 'all'
      sync(); const f = { type: 'flange', body: String(id) };
      for (const k of ['len', 'ang', 'br', 'rw', 'rd']) if (p[k] != null) f[k] = numOrExpr(p[k], `flange.${k}`);
      if (p.br != null) f.bs = false;
      if (p.side != null) { if (!['pos', 'neg'].includes(p.side)) throw new Error("flange.side: 'pos' | 'neg'"); f.fside = p.side; }
      if (p.relief != null) { if (!FLANGE_RELIEFS.some(x => x[0] === p.relief)) throw new Error("flange.relief: 'rect' | 'round' | 'none'"); f.relief = p.relief; }
      let edges = p.edges;
      if (edges === 'all' || edges === 'top' || edges === 'bot') { const se = sheetEdges(flangeSheet(f), D.getEnts()); edges = se.list.filter(it => it.La > 1e-6).flatMap(it => edges === 'all' ? [[it.k, 'top'], [it.k, 'bot']] : [[it.k, edges]]); }
      edges = [].concat(edges == null ? [] : edges).map(q => Array.isArray(q) ? q : [q, 'top']).map(q => { const k = Math.round(+q[0]); if (!(k >= 1)) throw new Error('flange.edges: [구간 번호(1부터), \'top\'|\'bot\'] 목록이어야 합니다'); if (q[1] != null && !['top', 'bot'].includes(q[1])) throw new Error("flange.edges: 쪽은 'top' | 'bot'"); return [k, q[1] || 'top']; });
      if (!edges.length) throw new Error('flange: edges에 모서리를 하나 이상 넣으세요');
      push({ ...f, edges }); return id;
    },
    flat(fid) { sync(); const f = state.features.find(x => String(x.id) === String(fid).replace(/^b/, '') && x.type === 'sheet'); if (!f) throw new Error('flat: 판금 피처 id가 없습니다 — ' + fid);
      const rf = resolveFeat(f, true), pl = sheetPlan(rf, D.getEnts()); return { flanges: sheetFlangePlans(rf, D.getEnts()).flatMap(fp => fp.items.map(it => ({ seg: it.k, side: it.side, ang: fp.ang, r: fp.r, length: +(fp.kb + fp.Ls).toFixed(6), allowance: +fp.kb.toFixed(6), straight: +fp.Ls.toFixed(6), width: +it.La.toFixed(6) }))), length: +pl.flat.toFixed(6), width: pl.w, thick: pl.t, bends: pl.bends.map((bd, i) => ({ ang: +(bd.th / DEG).toFixed(6), dir: bd.s > 0 ? 'left' : 'right', allowance: +pl.kb[i].toFixed(6) })), straight: pl.seg.map(v => +v.toFixed(6)) }; },
    thread(id, p = {}) { // 원통 면 나사산 → 피처 cthread
      sync(); if (!findBody(id)) throw new Error('thread: 바디 id가 없습니다 — ' + id);
      const at = (p.at || []).map(Number); if (at.length !== 3 && at.length !== 6 || at.some(v => !isFinite(v))) throw new Error('thread.at: 원통 옆면(또는 구멍 안쪽 면) 위의 점 [x,y,z] 또는 [x,y,z,nx,ny,nz]이 필요합니다');
      while (at.length < 6) at.push(0);
      const q = { type: 'cthread', body: String(id), at };
      if (p.size != null) { if (!THREAD_SIZES.some(t => t[0] === p.size)) throw new Error(`thread.size: 'auto', ${Object.keys(STD_SIZES).join(', ')} 또는 '' (피치 직접 입력)`); q.size = p.size; }
      if (p.p != null && p.size == null) q.size = '';
      for (const k of ['p', 'len', 'off']) if (p[k] != null) { if (!isFinite(+p[k]) && !isExpr(p[k])) throw new Error(`thread.${k} 값이 숫자가 아닙니다`); q[k] = isFinite(+p[k]) ? +p[k] : String(p[k]); }
      if (p.flip != null) q.flip = !!p.flip; if (p.left != null) q.left = !!p.left;
      push(q); return id;
    },
    wrap(id, p = {}) {
      sync(); if (!findBody(id)) throw new Error('wrap: 바디 id가 없습니다 — ' + id);
      const at = (p.at || []).map(Number); if (at.length !== 3 && at.length !== 6 || at.some(v => !isFinite(v))) throw new Error('wrap.at: 원통 옆면 위의 점 [x,y,z] 또는 [x,y,z,nx,ny,nz]이 필요합니다');
      while (at.length < 6) at.push(0);
      const q = { type: 'wrap', body: String(id), at, src: p.profiles ? 'sketch' : 'text' };
      if (q.src === 'sketch') q.profiles = [].concat(p.profiles).map(String);
      else { q.txt = cleanTxt(p.text ?? p.txt ?? 'Draftline'); if (p.font != null) { if (!TEXT_FONTS.some(t => t[0] === p.font)) throw new Error("wrap.font: 'sans' | 'serif' | 'mono'"); q.font = p.font; } if (p.bold != null) q.bold = !!p.bold; }
      for (const k of ['ch', 'h', 'ang', 'dz']) if (p[k] != null) { if (!isFinite(+p[k]) && !isExpr(p[k])) throw new Error(`wrap.${k} 값이 숫자가 아닙니다`); q[k] = isFinite(+p[k]) ? +p[k] : String(p[k]); }
      if (p.sink != null) q.sink = !!p.sink;
      push(q); return id;
    },
    loft(p = {}) { sync(); const keys = [].concat(p.profiles || []).map(String); if (keys.length < 2) throw new Error('loft: profiles에 단면 id를 두 개 이상 넣으세요'); const L = k => [].concat(p[k] == null || p[k] === '' ? [] : p[k]).map(String); if (p.gaxis != null && !['xy', 'x', 'y'].includes(p.gaxis)) throw new Error("loft: gaxis는 'xy', 'x', 'y' 중 하나입니다"); const nf = push({ type: 'loft', ...fp(p), profiles: keys, spine: L('spine'), guide: L('guide'), gflip: !!p.gflip, gaxis: p.gaxis || 'xy' }); props('b' + nf.id, p); return 'b' + nf.id; },
    boolean(target, tools, op = 'cut', keep = false) { push({ type: 'boolean', target, tools: [].concat(tools), op, keep }); return target; },
    group(ids) {
      sync(); const list = [].concat(ids).map(findBody).filter(Boolean), sol = list.filter(b => !isHole(b)), hol = list.filter(isHole);
      if (!sol.length) throw new Error('그룹에는 솔리드가 하나 이상 있어야 합니다');
      push({ type: 'group', target: sol[0].id, solids: sol.slice(1).map(b => b.id), holes: hol.map(b => b.id) }); return sol[0].id;
    },
    move(id, p = {}) { push({ type: 'move', body: id, ...p }); return id; },
    mate(id, ref, p = {}) {
      const q = { ...p }; if (q.kind == null) q.kind = 'face'; if (!MATE_KINDS.includes(q.kind)) throw new Error("mate.kind: 'face'|'align'|'axis'");
      for (const k of ['fa', 'fb']) { if (q[k] == null) throw new Error(`mate.${k}: [x,y,z,nx,ny,nz] 또는 '+x'|'-x'|'+y'|'-y'|'+z'|'-z'`); const L = mateLine(q[k]); if (!L) throw new Error(`mate.${k}: [x,y,z,nx,ny,nz] 또는 '+x'|'-x'|'+y'|'-y'|'+z'|'-z'`); q[k] = L; }
      q.flip = !!q.flip;
      if (q.joint == null) q.joint = 'none'; if (!JOINT_KINDS.includes(q.joint)) throw new Error("mate.joint: 'none'|'rev'|'slide'");
      for (const k of ['jmin', 'jmax']) if (q[k] != null) { try { exprValue(q[k]); } catch (e) { throw new Error(`mate.${k}: ${e.message}`); } }
      if (q.joint === 'slide') { if (q.jmax == null) q.jmax = 20; }
      if (q.joint !== 'none' && !(exprValue(q.jmax == null ? 90 : q.jmax) > exprValue(q.jmin == null ? 0 : q.jmin))) throw new Error('mate: jmin이 jmax보다 작아야 합니다');
      if (q.jlink != null && q.jlink !== '') { // 연동: 앞 관절(피처 id 또는 그 관절이 움직이는 바디 id) × jratio + joff
        if (q.joint === 'none') throw new Error('mate.jlink: joint가 있어야 연동할 수 있습니다');
        q.jlink = String(scriptJoint(q.jlink, 'mate.jlink').id);
        for (const k of ['jratio', 'joff']) if (q[k] != null) q[k] = numOrExpr(q[k], `mate.${k}`);
      } else delete q.jlink;
      push({ type: 'mate', body: String(id), ref: String(ref), ...q }); return id;
    },
    joint(id, v) {
      const f = scriptJoint(id, 'joint'); if (v == null) { sync(); return jointNow(f); }
      if (f.jlink) throw new Error('joint: 연동된 관절은 직접 움직일 수 없습니다 — 앞 관절을 움직이세요');
      const R = jointRange(f); if (!R) throw new Error('joint: 관절 범위가 잘못되었습니다');
      let x; try { x = exprValue(v); } catch (e) { throw new Error('joint: ' + e.message); }
      if (!(x >= R[0] - 1e-9 && x <= R[1] + 1e-9)) throw new Error(`joint: 값은 ${fmt(R[0])} ~ ${fmt(R[1])} 범위여야 합니다`);
      jointSet(f, x); stale = true; return x;
    },
    gearPair(id, o = {}) { // 맞물리는 짝 기어(또는 랙) — 새 바디 id
      sync(); const n = o.n == null ? undefined : +o.n;
      if (n !== undefined && !(Number.isInteger(n) && n >= (o.rack ? 1 : 6) && n <= (o.rack ? 500 : 200))) throw new Error(o.rack ? '랙 잇수는 1 ~ 500 사이여야 합니다' : '잇수는 6 ~ 200 사이여야 합니다');
      const src = state.features.find(x => 'b' + x.id === String(id)); if (o.rack && src && !['gear', 'hgear'].includes(src.type)) throw new Error('랙은 평기어·헬리컬 기어에만 만들 수 있습니다');
      const f = push(o.rack ? gearRackOf(id, n) : gearPairOf(id, n)); props('b' + f.id, o); return 'b' + f.id;
    },
    jointTable(o) {
      o = o || {}; sync(); const n = o.steps == null ? 24 : +o.steps; if (!(Number.isInteger(n) && n >= 1 && n <= 200)) throw new Error('jointTable: steps는 1 ~ 200 정수입니다');
      const r = jointTable(n); if (r.err) throw new Error('jointTable: ' + r.err);
      const p6 = v => isFinite(v) ? +v.toPrecision(10) : null;
      return r.rows.map(q => ({ step: q.i, joints: Object.fromEntries(r.joints.map((f, j) => [f.id, p6(q.vals[j])])), bodies: Object.fromEntries(q.pos.map(b => [b.id, b.c.map(p6)])), overlaps: q.ov.map(o2 => ({ a: o2.a, b: o2.b, volume: p6(o2.V) })), ...(q.err ? { error: q.err } : {}) }));
    },
    jointSweep(id, o) {
      const f = scriptJoint(id, 'jointSweep'); o = o || {}; sync();
      const n = o.steps == null ? 12 : +o.steps; if (!(Number.isInteger(n) && n >= 1 && n <= 72)) throw new Error('jointSweep: steps는 1 ~ 72 정수입니다');
      const r = jointSweep(f.id, n); if (r.err) throw new Error('jointSweep: ' + r.err);
      return r.rows.map(q => q.err ? { value: +q.v.toPrecision(10), error: q.err } : { value: +q.v.toPrecision(10), overlaps: q.hits.map(h => ({ body: h.other, volume: +h.V.toPrecision(10) })) });
    },
    pattern(id, p = {}) { const q = { ...p }; if (q.feats != null) { q.src = 'feat'; q.feats = [].concat(q.feats).map(v => { if (v === 'last') { const L = state.features.filter(x => PAT_FEATS.includes(x.type)).pop(); if (!L) throw new Error('pattern.feats: 앞에 구멍·밀기·당기기 피처가 없습니다'); return String(L.id); } return String(v); }); } if (q.more != null) q.more = [].concat(q.more).map(String); if (Array.isArray(q.e1) || Array.isArray(q.e2)) q.dsrc = 'edge'; if (Array.isArray(q.ae)) q.axis = 'edge'; if (q.path != null) q.path = (Array.isArray(q.path) ? q.path : [q.path]).map(String); if (Array.isArray(q.skip)) q.skip = q.skip.join(', '); push({ type: 'pattern', body: id, ...fp(q) }); return id; },
    mirror(id, p = {}) { push({ type: 'mirror', body: id, ...p }); return id; },
    scale(id, k = 2, p = {}) {
      sync(); if (!findBody(String(id))) throw new Error('scale: 바디 id가 없습니다 — ' + id);
      if (k && typeof k === 'object' && !Array.isArray(k)) { p = k; k = p.s ?? (p.sx != null || p.sy != null || p.sz != null ? [p.sx ?? 1, p.sy ?? 1, p.sz ?? 1] : 2); }
      const num = (v, n) => { if (typeof v === 'string' && isExpr(v)) return v.trim(); if (!(+v > 0 && +v <= 1000)) throw new Error(`scale.${n}: 0보다 크고 1000 이하인 배율이어야 합니다`); return +v; };
      const q = { type: 'scale', body: String(id) };
      if (Array.isArray(k)) { if (k.length !== 3) throw new Error('scale: 축마다 배율은 [x, y, z]'); q.mode = 'axes'; q.sx = num(k[0], 'x'); q.sy = num(k[1], 'y'); q.sz = num(k[2], 'z'); } else { q.mode = 'uni'; q.s = num(k, 's'); }
      const ref = p.ref ?? p.at ?? 'center';
      if (Array.isArray(ref)) { const a = ref.map(Number); if (a.length !== 3 || a.some(v => !isFinite(v))) throw new Error('scale.ref: [x, y, z] 기준점'); q.ref = 'custom'; [q.px, q.py, q.pz] = a; }
      else { if (!SCALE_REFS.some(r => r[0] === ref) || ref === 'custom') throw new Error("scale.ref: 'center' | 'bottom' | 'origin' | [x, y, z]"); q.ref = ref; }
      q.copy = !!p.copy; const f = push(q); return q.copy ? 'b' + f.id : String(id);
    },
    mold(id, p = {}) { // 금형 코어·캐비티 분리 → 피처 mold
      sync(); if (!findBody(String(id))) throw new Error('mold: 바디 id가 없습니다 — ' + id);
      const q = { type: 'mold', body: String(id) }, num = (v, n) => { if (typeof v === 'string' && isExpr(v)) return v.trim(); if (v === '' || v == null || !isFinite(+v)) throw new Error(`mold.${n} 값이 숫자가 아닙니다`); return +v; };
      if (Array.isArray(p.dir)) { const a = p.dir.map(Number); if (a.length !== 3 || a.some(v => !isFinite(v)) || Math.hypot(...a) < 1e-9) throw new Error('mold.dir: [x,y,z] 방향은 길이가 0이 아닌 숫자 세 개'); q.dir = 'custom'; [q.dx, q.dy, q.dz] = a; }
      else if (p.dir != null) { if (!TAPER_DIRS[p.dir]) throw new Error(`mold.dir: ${Object.keys(TAPER_DIRS).join(' | ')} | [x,y,z]`); q.dir = p.dir; }
      if (p.parting != null) { if (['auto', 'mid', 'min', 'max'].includes(p.parting)) q.ref = p.parting; else { q.ref = 'abs'; q.h0 = num(p.parting, 'parting'); } }
      for (const [k, n] of [['ms', 'side'], ['mt', 'top'], ['mb', 'bottom'], ['shrink', 'shrink'], ['open', 'open']]) if (p[n] != null) q[k] = num(p[n], n);
      q.keep = p.keep !== false;
      const f = push(q); sync(); if (errors[f.id]) throw new Error('mold: ' + errors[f.id]);
      const i = findBody('b' + f.id).mold, rd = v => +v.toPrecision(10);
      return { cavity: 'b' + f.id, core: 'b' + f.id + 'c', height: rd(i.p), block: i.size.map(rd), cavityVolume: rd(i.Vcav), coreVolume: rd(i.Vcore), undercut: { cavity: rd(i.underCav), core: rd(i.underCore) }, noDraft: rd(i.flat), trapped: rd(i.trapped) };
    },
    shell(id, p = {}) { push({ type: 'shell', body: id, ...p }); return id; },
    pushpull(id, p = {}) {
      const faces = [].concat(p.faces || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error('pushpull.faces: [x,y,z] 또는 [x,y,z,nx,ny,nz] 점 목록이어야 합니다'); const n = V3(a[3] ?? 0, a[4] ?? 0, a[5] ?? 1); if (n.lengthSq() < 1e-12) throw new Error('pushpull.faces: 법선 길이가 0입니다'); n.normalize(); return [a[0], a[1], a[2], n.x, n.y, n.z]; });
      if (!faces.length) throw new Error('pushpull: faces에 면 위의 점을 하나 이상 넣으세요');
      const dist = p.dist ?? p.d ?? 5; if (!isFinite(+dist)) throw new Error('pushpull.dist 값이 숫자가 아닙니다');
      push({ type: 'pushpull', body: id, faces, dist: +dist }); return id;
    },
    taper(id, p = {}) {
      const faces = [].concat(p.faces || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 6 || a.some(v => !isFinite(v))) throw new Error('taper.faces: [x,y,z,nx,ny,nz] 점 목록이어야 합니다 (면 위의 점 + 바깥 법선)'); const n = V3(a[3], a[4], a[5]); if (n.lengthSq() < 1e-12) throw new Error('taper.faces: 법선 길이가 0입니다'); n.normalize(); return [a[0], a[1], a[2], n.x, n.y, n.z]; });
      if (!faces.length) throw new Error('taper: faces에 면 위의 점을 하나 이상 넣으세요');
      let dir = p.dir ?? 'z', dv = [0, 0, 1];
      if (Array.isArray(dir)) { dv = dir.map(Number); dir = 'custom'; }
      else if (dir === 'custom') dv = [p.dx ?? 0, p.dy ?? 0, p.dz ?? 1].map(Number);
      else if (!TAPER_DIRS[dir]) throw new Error(`taper.dir: ${Object.keys(TAPER_DIRS).join(' | ')} | [x,y,z]`);
      if (dv.length !== 3 || dv.some(v => !isFinite(v)) || Math.hypot(...dv) < 1e-9) throw new Error('taper.dir: [x,y,z] 방향은 길이가 0이 아닌 숫자 세 개여야 합니다');
      const ang = p.ang ?? p.angle ?? 3; if (!isFinite(+ang)) throw new Error('taper.ang 값이 숫자가 아닙니다');
      const f = { type: 'taper', body: id, faces, dir, dx: dv[0], dy: dv[1], dz: dv[2], ang: +ang, ref: 'min', h0: 0 };
      if (p.h0 != null) { if (!isFinite(+p.h0)) throw new Error('taper.h0 값이 숫자가 아닙니다'); f.ref = 'abs'; f.h0 = +p.h0; }
      if (p.ref != null) { if (!['min', 'max', 'abs', 'fmin', 'fmax'].includes(p.ref)) throw new Error("taper.ref: 'min' | 'max' | 'fmin' | 'fmax' | 'abs'"); f.ref = p.ref; }
      push(f); return id;
    },
    fillet(id, p = {}) { return edgeFeat('fillet3d', id, p); },
    chamfer(id, p = {}) { return edgeFeat('chamfer3d', id, p); },
    hole(id, p = {}) {
      const kind = p.kind || 'simple'; if (!HOLE_KINDS.some(k => k[0] === kind)) throw new Error(`hole.kind: ${HOLE_KINDS.map(k => k[0]).join(' | ')}`);
      const f = { type: 'hole', body: id, kind, size: '' };
      if (p.size != null) { const sd = holeSize(kind, p.size); if (!sd) throw new Error(`hole.size: M3 ~ M20 규격만 됩니다 (${Object.keys(STD_SIZES).join(', ')})`); Object.assign(f, sd, { size: p.size }); }
      for (const k of ['d', 'depth', 'cd', 'cdepth', 'cang', 'p']) if (p[k] != null) { if (!isFinite(+p[k])) throw new Error(`hole.${k} 값이 숫자가 아닙니다`); f[k] = +p[k]; }
      for (const k of ['thru', 'tip', 'thread']) if (p[k] != null) f[k] = !!p[k];
      const pts = [].concat(p.pts || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error('hole.pts: [x,y,z] 또는 [x,y,z,nx,ny,nz] 점 목록이어야 합니다'); const n = V3(a[3] ?? 0, a[4] ?? 0, a[5] ?? 1); if (n.lengthSq() < 1e-12) throw new Error('hole.pts: 법선 길이가 0입니다'); n.normalize(); return [a[0], a[1], a[2], n.x, n.y, n.z]; });
      if (!pts.length) throw new Error('hole: pts에 구멍 자리를 하나 이상 넣으세요');
      push({ ...f, pts }); return id;
    },
    boss(id, p = {}) { return bossFeat('boss', id, p); },
    snap(id, p = {}) { return bossFeat('snap', id, p); },
    infill(id, p = {}) { // 속 채움 (허니콤·라티스) → 피처 infill
      const f = { type: 'infill', body: String(id) };
      for (const [k, list] of [['kind', INFILL_KINDS], ['dir', INFILL_DIRS], ['open', INFILL_OPENS]]) if (p[k] != null) { if (!list.some(x => x[0] === p[k])) throw new Error(`infill.${k}: ${list.map(x => x[0]).join(', ')}`); f[k] = p[k]; }
      for (const k of ['cell', 'wall', 'skin']) if (p[k] != null) f[k] = numOrExpr(p[k], `infill.${k}`);
      push(f); return id;
    },
    vent(id, p = {}) { // 통풍구·그릴 → 피처 vent
      const f = { type: 'vent', body: String(id) };
      for (const [k, list] of [['kind', VENT_KINDS], ['area', VENT_AREAS], ['dir', VENT_DIRS]]) if (p[k] != null) { if (!list.some(x => x[0] === p[k])) throw new Error(`vent.${k}: ${list.map(x => x[0]).join(', ')}`); f[k] = p[k]; }
      for (const k of ['stag', 'thru']) if (p[k] != null) f[k] = !!p[k];
      for (const k of ['aw', 'ah', 'ad', 'm', 'sw', 'sl', 'hd', 'rib', 'ang', 'depth']) if (p[k] != null) f[k] = numOrExpr(p[k], `vent.${k}`);
      if (p.depth != null && p.thru == null) f.thru = false;
      const pts = [].concat(p.pts || (p.at ? [p.at] : [])).map(q => { const a = (q || []).map(Number); if (a.length < 3 || a.some(v => !isFinite(v))) throw new Error('vent.pts: [x,y,z] 또는 [x,y,z,nx,ny,nz] 점 목록이어야 합니다'); const n = V3(a[3] ?? 0, a[4] ?? 0, a[5] ?? 1); if (n.lengthSq() < 1e-12) throw new Error('vent.pts: 법선 길이가 0입니다'); n.normalize(); return [a[0], a[1], a[2], n.x, n.y, n.z]; });
      if (!pts.length) throw new Error('vent: pts에 자리를 하나 이상 넣으세요');
      push({ ...f, pts }); return id;
    },
    copy(id, p = {}) { const nf = push({ type: 'copy', body: id, ...p }); return 'b' + nf.id; },
    remove(id) { push({ type: 'remove', body: id }); },
    set(id, p) { props(id, p); return id; },
    vars(p) { // 변수 표: {이름: 수 또는 수식 문자열} 넣기·바꾸기(null이면 지움) → 지금 값들
      if (p != null) {
        if (typeof p !== 'object' || Array.isArray(p)) throw new Error("vars: 이름과 값을 넣으세요 — 예: {L: 40, W: 'L/2'}");
        state.vars ||= {};
        for (const [n, e] of Object.entries(p)) {
          if (!VAR_NAME.test(n)) throw new Error(`vars: "${n}" — 변수 이름은 영문자로 시작하고 영문자·숫자·_만 쓸 수 있습니다`);
          if (varReserved(n)) throw new Error(`vars: "${n}" — 함수·상수 이름(sin, pi 등)은 변수 이름으로 쓸 수 없습니다`);
          if (e == null) { delVar(n); continue; }
          if (typeof e !== 'number' && typeof e !== 'string') throw new Error(`vars.${n}: 수 또는 수식 문자열이어야 합니다`);
          state.vars[n] = String(e).trim();
        }
        stale = true;
        const vv = varValues(); for (const n of Object.keys(p)) if (vv.errs.has(n)) throw new Error(`vars.${n}: ${vv.errs.get(n)}`);
      }
      const vv = varValues(); return Object.fromEntries([...vv.vals]);
    },
    configs(p) { // 설계 표: {구성 이름: {변수: 값}} 넣기·바꾸기(구성 값이 null이면 그 구성, p가 null이면 모두 지움) → 구성 이름 목록
      if (p === null) { state.configs = []; state.cfg = ''; }
      else if (p !== undefined) {
        if (typeof p !== 'object' || Array.isArray(p)) throw new Error("configs: 구성마다 변수 값을 넣으세요 — 예: {small: {L: 20}, big: {L: 80}}");
        state.configs ||= [];
        for (const [name0, vals] of Object.entries(p)) {
          const name = name0.trim().slice(0, 40); if (!name) throw new Error('configs: 구성 이름이 비어 있습니다');
          const i = state.configs.findIndex(c => c.name === name);
          if (vals == null) { if (i >= 0) state.configs.splice(i, 1); if (state.cfg === name) state.cfg = ''; continue; }
          if (typeof vals !== 'object' || Array.isArray(vals)) throw new Error(`configs.${name}: 변수 값 객체여야 합니다 — 예: {L: 20}`);
          const out = {};
          for (const [n, e] of Object.entries(vals)) {
            if (!(n in (state.vars || {}))) throw new Error(`configs.${name}: 변수 표에 없는 이름: ${n}`);
            if (typeof e !== 'number' && typeof e !== 'string') throw new Error(`configs.${name}.${n}: 수 또는 수식 문자열이어야 합니다`);
            out[n] = String(e).trim();
          }
          if (i >= 0) state.configs[i].vals = { ...state.configs[i].vals, ...out };
          else { if (state.configs.length >= CFG_MAX) throw new Error(`configs: 구성은 ${CFG_MAX}개까지입니다`); state.configs.push({ name, vals: out }); }
          const vv = cfgValues(cfgOf(name)); for (const n of Object.keys(out)) if (vv.errs.has(n)) throw new Error(`configs.${name}.${n}: ${vv.errs.get(n)}`);
        }
      }
      return (state.configs || []).map(c => c.name);
    },
    rollback(n) {
      if (n == null || n === 'end') n = state.features.length;
      if (!Number.isFinite(+n)) throw new Error('rollback: 계산할 피처 수(0 ~ 피처 수) 또는 \'end\'');
      n = +n < 0 ? state.features.length + +n : +n;
      const m = rollTo(n); if (m) throw new Error('rollback: ' + m); stale = true; return rollN();
    },
    reorder(fid, pos) {
      const i = state.features.findIndex(f => f.id === +fid); if (i < 0) throw new Error(`reorder: 없는 피처: ${fid}`);
      if (!Number.isFinite(+pos)) throw new Error('reorder: 자리(0부터)가 숫자여야 합니다');
      sync(); const m = moveFeat(+fid, +pos); if (m) throw new Error('reorder: ' + m); return state.features.map(f => f.id);
    },
    features() { return state.features.map((f, i) => ({ id: f.id, type: f.type, name: featChipIn(f, state.features), rolled: i >= rollN(), error: errors[f.id] || '', suppressed: !!f.suppressed })); },
    useConfig(name) { const c = cfgOf(String(name)); if (!c) throw new Error(`useConfig: 없는 구성: ${name}`); applyConfig(c); stale = true; const vv = varValues(); return Object.fromEntries([...vv.vals]); },
    configTable() { sync(); const m = configStats(); if (m) throw new Error('configTable: ' + m); return state.configs.map(c => { const r = cfgStat.rows.get(c.name); return { name: c.name, volume: r.V, size: r.size, bodies: r.n, errors: r.err }; }); },
    mass(id) {
      sync(); const ids = id == null ? null : (Array.isArray(id) ? id : [id]).map(String);
      const list = ids ? ids.map(i => { const b = findBody(i); if (!b) throw new Error(`cad.mass: 바디 ${i}이(가) 없습니다`); return b; }) : bodies.filter(b => !isHole(b));
      const r = massOf(list), mt = list.length === 1 ? matOf(list[0]) : null, rd = v => +v.toPrecision(10);
      return { bodies: list.map(b => b.id), volume: rd(r.V), mass: rd(r.m), ...(mt ? { material: mt[0], density: mt[2] } : {}), com: r.c.toArray().map(rd),
        inertia: r.I ? { xx: rd(r.I.xx), yy: rd(r.I.yy), zz: rd(r.I.zz), xy: rd(r.P.xy), yz: rd(r.P.yz), xz: rd(r.P.xz) } : null, principal: r.I ? r.pr.map(rd) : null, axes: r.I ? r.ax.map(e => e.map(rd)) : null };
    },
    explode(amount, o) {
      if (amount != null && typeof amount === 'object') { o = amount; amount = undefined; }
      o = o || {}; sync();
      if (o.mode !== undefined) { if (!EX_MODES.some(e => e[0] === o.mode)) throw new Error("cad.explode: mode는 'radial', 'x', 'y', 'z' 중 하나여야 합니다"); view.exMode = o.mode; }
      if (o.seq !== undefined) view.exSeq = !!o.seq;
      if (o.lines !== undefined) view.exLines = !!o.lines;
      if (o.offsets != null) {
        if (typeof o.offsets !== 'object' || Array.isArray(o.offsets)) throw new Error('cad.explode: offsets는 {바디 id: [x, y, z]} 객체여야 합니다');
        const ch = [];
        for (const [id, v] of Object.entries(o.offsets)) {
          if (!findBody(id)) throw new Error(`cad.explode: 바디 ${id}이(가) 없습니다`);
          if (v === null) { ch.push([id, null]); continue; }
          const a = Array.isArray(v) && v.length === 3 ? v.map(x => +exprValue(x)) : null;
          if (!a || !a.every(x => isFinite(x) && Math.abs(x) <= EX_MAX)) throw new Error(`cad.explode: 바디 ${id}의 이동량은 [x, y, z] 숫자 3개(±${EX_MAX} mm 안)여야 합니다`);
          ch.push([id, a]);
        }
        for (const [id, a] of ch) { if (a) (state.props[id] ||= {}).ex = a; else if (state.props[id]) delete state.props[id].ex; }
      }
      if (amount !== undefined) { const u = +exprValue(amount); if (!(u >= 0 && u <= 1.5)) throw new Error('cad.explode: 배율은 0 ~ 1.5여야 합니다'); if (u > 0 && exVisible().length < 2) throw new Error('cad.explode: 바디가 2개 이상 있어야 합니다'); view.explode = u; }
      else if (o.offsets != null && !(view.explode > 0)) view.explode = 1;
      persist(); syncToolButtons(); rebuildScene(); renderPanel();
      const out = {}, rd = x => +x.toPrecision(10); for (const [id, v] of explodeOffsets()) out[id] = v.toArray().map(rd); return out;
    },
    print(id, o) {
      o = o || {}; sync();
      const b = findBody(String(id)); if (!b) throw new Error(`cad.print: 바디 ${id}이(가) 없습니다`);
      const ev = v => v == null ? undefined : +exprValue(v);
      const q = prOpts({ ...view, prSlice: 0, ...(o.dir != null ? { prDir: String(o.dir).toLowerCase().replace('+', '') } : {}), ...(o.angle != null ? { prAng: ev(o.angle) } : {}), ...(o.layer != null ? { prLayer: ev(o.layer) } : {}), ...(o.grid != null ? { prGrid: ev(o.grid) } : {}), ...(o.infill != null ? { prInfill: ev(o.infill) } : {}), ...(o.speed != null ? { prSpeed: ev(o.speed) } : {}), ...(o.mat != null ? { prMat: String(o.mat).toLowerCase() } : {}), ...(o.supports != null ? { prSup: !!o.supports } : {}) });
      if (typeof q === 'string') throw new Error('cad.print: ' + q);
      if (o.mat != null && q.mat[0] !== String(o.mat).toLowerCase()) throw new Error('cad.print: mat = pla | petg | abs | nylon | tpu');
      const s = printStats(b.geom, q), rd = v => +(+v).toPrecision(10);
      const r = { dir: q.dir, overhang: rd(s.over), overhangPct: rd(s.overPct), base: rd(s.base), area: rd(s.area), supportVolume: rd(s.supVol), columns: s.nCol, grid: rd(s.gs), height: rd(s.H), layers: s.layers, volume: rd(s.vol), grams: rd(s.grams), minutes: rd(s.min) };
      if (o.slice != null) { const k = Math.floor(+o.slice); if (!(k >= 1 && k <= s.layers)) throw new Error(`cad.print: slice는 1 ~ ${s.layers} 층 번호입니다`); const sl = printSlice(b.geom, q, k); r.slice = { layer: k, height: rd(sl.h - s.hmin), area: rd(sl.area), loops: sl.loops.length }; }
      return r;
    },
    thickness(id, o) {
      o = o || {}; sync();
      const b = findBody(String(id)); if (!b) throw new Error(`cad.thickness: 바디 ${id}이(가) 없습니다`);
      const thin = o.min == null ? +view.thMin : +exprValue(o.min); if (!(thin >= 0)) throw new Error('cad.thickness: min은 0 이상이어야 합니다');
      const rd = v => +v.toPrecision(10);
      if (o.at) { const q = o.at.map(Number); if (q.length < 6 || q.some(v => !isFinite(v))) throw new Error('cad.thickness: at = [x,y,z,nx,ny,nz] (바깥 법선)'); const n = V3(q[3], q[4], q[5]).normalize(), d = thickAt(b, V3(q[0], q[1], q[2]), n); return d == null ? null : rd(d); }
      const s = thickStats(b.geom, thin); if (!s) return null;
      return { min: rd(s.min), max: rd(s.max), avg: rd(s.avg), thin: s.at.toArray().map(rd), normal: s.nrm.toArray().map(rd), thinPct: rd(s.thinPct), nonePct: rd(s.nonePct), samples: s.n };
    },
    cnc(o) {
      o = o || {}; sync();
      const c = { ...cam, regs: null, face: null, fbody: null };
      for (const k of CAM_KEYS) if (o[k] != null) c[k] = +exprValue(o[k]);
      for (const k of CAM_STR) if (o[k] != null) c[k] = o[k];
      Object.assign(c, camCheck(camOpt(c)));
      if (o.body != null || o.face != null) {
        const b = findBody(String(o.body)); if (!b || isHole(b)) throw new Error(`cad.cnc: 바디 ${o.body}이(가) 없습니다`);
        const q = (o.face || []).map(Number); if (q.length < 3 || q.some(v => !isFinite(v))) throw new Error('cad.cnc: face = [x,y,z] (위를 향한 면 위의 점)');
        c.src = 'face'; c.fbody = b.id; c.face = [q[0], q[1], q[2], 0, 0, 1]; if (o.top == null) c.top = q[2];
      } else { c.src = 'sketch'; if (o.regions != null) c.regs = [].concat(o.regions).map(String); }
      const { res } = camCompute(c), g = camGcode(res), arcs = camGcode.arcs || 0, rd = v => +(+v).toPrecision(10);
      let sm = null; if (o.sim != null && o.sim !== false) { const f = o.sim === true ? 1 : +o.sim; if (!(f >= 0 && f <= 1)) throw new Error('cad.cnc: sim은 true 또는 0 ~ 1 진행 비율입니다'); const S = camSim(res, f); sm = { progress: rd(S.frac), removed: rd(S.removed), remaining: rd(S.remaining), stock: rd(S.stock), size: [rd(S.W), rd(S.H), rd(res.zTop - res.zBot)], grid: [S.nx, S.ny], tool: S.tool ? S.tool.map(rd) : null }; }
      if (o.show) { Object.assign(cam, c, { on: true, sig: '' }); if (sm) { cam.sim = true; cam.simAt = sm.progress; } camSave(); measureOff(); syncToolButtons(); camEnsure(); rebuildMeasure(); renderPanel(); }
      const I = res.info;
      return { entry: I.entry, ramps: I.ramps, helix: I.helix, plunges: I.plunges, arcs, sim: sm, feed: rd(res.len.feed), plunge: rd(res.len.plunge), rapid: rd(res.len.rapid), time: rd(res.time), passes: res.info.passes, levels: res.info.levels, loops: res.info.loops, moves: res.moves.length,
        last: res.info.last ? res.info.last.map(rd) : null, rings: res.info.rings || null, ringLen: rd(res.info.ringLen), minZ: rd(Math.min(...res.moves.map(m => m.p[2]))), gcode: g, lines: g.split('\n').length - 1 };
    },
    modes(id, o) {
      o = o || {}; sync();
      const one = i => { const b = findBody(String(i)); if (!b || isHole(b)) throw new Error(`cad.modes: 바디 ${i}이(가) 없습니다`); return b; };
      const list = [one(id)]; for (const i of [].concat(o.with || [])) { const x = one(i); if (!list.includes(x)) list.push(x); }
      if (list.length > SIM_MAXB) throw new Error(`cad.modes: 바디는 ${SIM_MAXB}개까지입니다`);
      const raw = o.fix == null ? [] : (Array.isArray(o.fix) && !Array.isArray(o.fix[0]) ? [o.fix] : o.fix);
      const { rol } = simOptions('cad.modes', { roller: o.roller }, list);
      if (!raw.length && !rol.length) throw new Error('cad.modes: fix(고정면)나 roller(롤러면)를 하나 이상 주세요');
      const fix = raw.map((q, k) => {
        const a = [].concat(q).map(Number); if (a.length < 6 || a.slice(0, 6).some(v => !isFinite(v)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`cad.modes: 고정면 ${k + 1}은(는) [x,y,z,nx,ny,nz] 형식이어야 합니다`);
        const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.modes: 고정면 ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
        return simFace(a.slice(0, 6), b.id);
      });
      const den = o.density == null ? 'fast' : String(o.density); if (!DENS[den]) throw new Error("cad.modes: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
      const n = o.n == null ? 4 : +o.n; if (!(Number.isInteger(n) && n >= 1 && n <= MODE_MAX)) throw new Error(`cad.modes: n은 1 ~ ${MODE_MAX} 정수여야 합니다`);
      const { inp } = modalInput(list, fix, DENS[den][0], n, rol), R = modalMain(inp, () => {}), rd = v => +v.toPrecision(6);
      return { freqs: R.freqs.map(rd), eff: R.eff.map(e => e.map(v => +(100 * v).toFixed(2))), mass: rd(R.mass * 1e6), elements: R.ne, converged: R.conv };
    },
    buckle(id, o) {
      o = o || {}; sync();
      const one = i => { const b = findBody(String(i)); if (!b || isHole(b)) throw new Error(`cad.buckle: 바디 ${i}이(가) 없습니다`); return b; };
      const list = [one(id)]; for (const i of [].concat(o.with || [])) { const x = one(i); if (!list.includes(x)) list.push(x); }
      if (list.length > SIM_MAXB) throw new Error(`cad.buckle: 바디는 ${SIM_MAXB}개까지입니다`);
      const faces = (v, nm) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((q, k) => {
        const a = [].concat(q).map(Number); if (a.length < 6 || a.slice(0, 6).some(x => !isFinite(x)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`cad.buckle: ${nm} ${k + 1}은(는) [x,y,z,nx,ny,nz] 형식이어야 합니다`);
        const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.buckle: ${nm} ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
        return simFace(a.slice(0, 6), b.id);
      });
      const fix = faces(o.fix, '고정면'), load = faces(o.load, '하중면'), ex = simOptions('cad.buckle', o, list);
      if (!fix.length && !ex.rol.length) throw new Error('cad.buckle: fix(고정면)나 roller(롤러면)를 하나 이상 주세요');
      const force = o.force == null ? 1000 : +exprValue(o.force); if (load.length && !(force > 0)) throw new Error('cad.buckle: force는 0보다 커야 합니다');
      const dir = o.dir == null ? 'press' : String(o.dir); if (!DIRS.some(d => d[0] === dir)) throw new Error(`cad.buckle: dir은 ${DIRS.map(d => "'" + d[0] + "'").join('·')} 가운데 하나입니다`);
      const den = o.density == null ? 'fast' : String(o.density); if (!DENS[den]) throw new Error("cad.buckle: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
      const n = o.n == null ? 4 : +o.n; if (!(Number.isInteger(n) && n >= 1 && n <= BK_MAX)) throw new Error(`cad.buckle: n은 1 ~ ${BK_MAX} 정수여야 합니다`);
      let th = 'none', dT = 0; if (o.dT != null) { dT = +exprValue(o.dT); if (!(isFinite(dT) && dT !== 0)) throw new Error('cad.buckle: dT는 0이 아닌 수여야 합니다'); th = 'dt'; }
      if (!load.length && !ex.prs.length && !ex.sw && th === 'none') throw new Error('cad.buckle: 하중이 없습니다 — load·pressure·gravity·dT 가운데 하나는 주세요');
      let r; try { r = buckleInput(list, fix, load, { force, dir, th, dT, tRef: 20, ...ex }, DENS[den][0], n); } catch (e) { throw new Error('cad.buckle: ' + e.message); }
      let R; try { R = buckleMain(r.inp, () => {}); } catch (e) { throw new Error('cad.buckle: ' + e.message); }
      const rd = v => +(+v).toPrecision(6), F = load.length ? force : 0;
      return { ...extOut(r.ext), factors: R.factors.map(rd), critical: F ? R.factors.map(v => rd(v * F)) : null, criticalDT: th === 'dt' ? R.factors.map(v => rd(v * dT)) : null, maxStress: rd(R.st.maxVm), yieldSafety: rd(1 / Math.max(1e-12, R.st.maxR)),
        yieldFirst: R.factors[0] > 1 / Math.max(1e-12, R.st.maxR), elements: R.ne, converged: R.conv };
    },
    stress(id, o) {
      o = o || {}; sync();
      const one = i => { const b = findBody(String(i)); if (!b || isHole(b)) throw new Error(`cad.stress: 바디 ${i}이(가) 없습니다`); return b; };
      const list = [one(id)]; for (const i of [].concat(o.with || [])) { const x = one(i); if (!list.includes(x)) list.push(x); }
      if (list.length > SIM_MAXB) throw new Error(`cad.stress: 바디는 ${SIM_MAXB}개까지입니다`);
      const faces = (v, nm) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((q, k) => {
        const a = [].concat(q).map(Number); if (a.length < 6 || a.slice(0, 6).some(x => !isFinite(x)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`cad.stress: ${nm} ${k + 1}은(는) [x,y,z,nx,ny,nz] 형식이어야 합니다`);
        const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.stress: ${nm} ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
        return simFace(a.slice(0, 6), b.id);
      });
      const fix = faces(o.fix, '고정면'), load = faces(o.load, '하중면'), ex = simOptions('cad.stress', o, list);
      if (!fix.length && !ex.rol.length) throw new Error('cad.stress: fix(고정면)나 roller(롤러면)를 하나 이상 주세요');
      const force = o.force == null ? 1000 : +exprValue(o.force); if (load.length && !(force > 0)) throw new Error('cad.stress: force는 0보다 커야 합니다');
      const dir = o.dir == null ? 'press' : String(o.dir); if (!DIRS.some(d => d[0] === dir)) throw new Error(`cad.stress: dir은 ${DIRS.map(d => "'" + d[0] + "'").join('·')} 가운데 하나입니다`);
      const den = o.density == null ? 'fast' : String(o.density); if (!DENS[den]) throw new Error("cad.stress: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
      // 열팽창: dT(고르게) 또는 thermal:{temp, heat, h, ambient}(열 해석을 먼저 풀어 그 온도) + ref(기준 온도, 기본 20)
      let th = 'none', dT = 0, field = null; const ref = o.ref == null ? 20 : +exprValue(o.ref);
      if (o.dT != null) { dT = +exprValue(o.dT); if (!(isFinite(dT) && dT !== 0)) throw new Error('cad.stress: dT는 0이 아닌 수여야 합니다'); th = 'dt'; }
      if (o.thermal != null) {
        if (th !== 'none') throw new Error('cad.stress: dT와 thermal은 함께 줄 수 없습니다');
        if (!(ref > -273.15)) throw new Error('cad.stress: ref가 잘못되었습니다');
        const q = Object.assign({}, o.thermal, { with: list.slice(1).map(x => x.id), density: o.thermal.density || den });
        if (q.probe) delete q.probe;
        const tf = (v, nm, ok) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((w, k) => { const a = [].concat(w).map(Number); if (a.length < 7 || a.slice(0, 7).some(x => !isFinite(x)) || !ok(a[6])) throw new Error(`cad.stress: thermal ${nm} ${k + 1}이(가) 잘못되었습니다`); const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.stress: thermal ${nm} ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`); const fc = simFace(a.slice(0, 6), b.id); fc.v = a[6]; return fc; });
        const tfix = tf(q.temp, 'temp', v => v > -273.15), hin = tf(q.heat, 'heat', v => v >= 0);
        if (!tfix.length && !hin.length) throw new Error('cad.stress: thermal에 temp나 heat를 하나 이상 주세요');
        const hc = q.h == null ? 10 : +exprValue(q.h), tamb = q.ambient == null ? 20 : +exprValue(q.ambient);
        if (!DENS[q.density]) throw new Error("cad.stress: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
        let r; try { r = thermalInput(list, tfix, hin, { conv: hc > 0, hc, tamb }, DENS[q.density][0]); } catch (e) { throw new Error('cad.stress: ' + e.message); }
        const R = thermalMain(r.inp, () => {}); field = { G: r.G, T: R.T, map: R.map, tmin: R.tmin, tmax: R.tmax }; th = 'field';
      }
      if (!load.length && !ex.prs.length && !ex.sw && th === 'none') throw new Error('cad.stress: 하중이 없습니다 — load·pressure·gravity·dT·thermal 가운데 하나는 주세요');
      let r; try { r = staticInput(list, fix, load, { force, dir, th, dT, tRef: ref, field, ...ex }, DENS[den][0]); } catch (e) { throw new Error('cad.stress: ' + e.message); }
      const R = solverMain(r.inp, () => {}), rd = v => +(+v).toPrecision(6), G = r.G;
      const probe = [].concat(o.probe == null ? [] : (Array.isArray(o.probe[0]) ? o.probe : [o.probe])).map(q => { const v = sampleField(G, R, V3(+q[0], +q[1], +q[2]), 0); return v == null ? null : { stress: rd(v.vm), disp: v.u.toArray().map(rd) }; });
      return { ...extOut(r.ext), maxStress: rd(R.maxVm), maxDisp: rd(R.maxU), safety: rd(1 / Math.max(1e-12, R.maxR)), bodies: list.map((x, k) => ({ id: x.id, maxStress: rd(R.maxK[k]), alpha: MECH[r.keys[k]].a })),
        thermal: r.th ? { kind: r.th.kind, min: rd(r.th.lo), max: rd(r.th.hi), ref: r.th.kind === 'field' ? r.th.ref : undefined } : null, probe, elements: R.ne, iterations: R.it };
    },
    fatigue(id, o) {
      o = o || {};
      const R = o.R == null ? -1 : +exprValue(o.R); if (!(R >= -1 && R < 1)) throw new Error('cad.fatigue: R은 −1 이상 1 미만이어야 합니다');
      const N = o.target == null ? 1e6 : +exprValue(o.target); if (!(N >= 1e3 && N <= 1e9)) throw new Error('cad.fatigue: target은 1000 ~ 1000000000이어야 합니다');
      const mean = o.mean == null ? 'goodman' : String(o.mean); if (!FAT_MEAN.some(m => m[0] === mean)) throw new Error("cad.fatigue: mean은 'goodman'·'gerber'·'none' 가운데 하나입니다");
      const sf = o.surface == null ? 'mach' : o.surface, sd = FAT_SURF.find(x => x[2] && x[0] === sf), ks = sd ? sd[2] : +sf; if (!(ks >= 0.1 && ks <= 1)) throw new Error("cad.fatigue: surface는 'polish'·'mach'·'hot'·'forge' 또는 0.1 ~ 1이어야 합니다");
      let r; try { r = cad.stress(id, o); } catch (e) { throw new Error(String(e.message).replace(/cad\.stress/g, 'cad.fatigue')); }
      const rd = v => +(+v).toPrecision(6), lf = v => v === Infinity ? 'infinite' : rd(v), C = r.bodies.map(b => fatCurve(simMatKey(findBody(b.id)), ks));
      const ev = (c, S) => c && fatEval(c, S, R, mean, N), fs = r.bodies.map((b, i) => ev(C[i], b.maxStress)); let w = -1; fs.forEach((f, i) => { if (f && (w < 0 || f.n < fs[w].n)) w = i; });
      if (w < 0) throw new Error('cad.fatigue: 이 재질(유리·고무)은 S-N 곡선으로 수명을 어림할 수 없습니다');
      const f = fs[w];
      return { life: lf(f.life), safety: rd(f.n), amp: rd(f.sa), meanStress: rd(f.sm), eq: rd(f.sar), maxStress: r.bodies[w].maxStress, yieldSafety: r.safety, body: r.bodies[w].id,
        bodies: r.bodies.map((b, i) => ({ id: b.id, maxStress: b.maxStress, life: fs[i] ? lf(fs[i].life) : null, safety: fs[i] ? rd(fs[i].n) : null })),
        curve: { sf: rd(C[w].sf), b: rd(C[w].b), su: C[w].su, limit: C[w].lim ? rd(C[w].se) : null }, probe: r.probe.map(q => q && { stress: q.stress, life: C[0] ? lf(ev(C[0], q.stress).life) : null }), elements: r.elements };
    },
    thermal(id, o) {
      o = o || {}; sync();
      const one = i => { const b = findBody(String(i)); if (!b || isHole(b)) throw new Error(`cad.thermal: 바디 ${i}이(가) 없습니다`); return b; };
      const list = [one(id)]; for (const i of [].concat(o.with || [])) { const x = one(i); if (!list.includes(x)) list.push(x); }
      if (list.length > SIM_MAXB) throw new Error(`cad.thermal: 바디는 ${SIM_MAXB}개까지입니다`);
      const faces = (v, nm, lab, ok) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((q, k) => {
        const a = [].concat(q).map(Number); if (a.length < 7 || a.slice(0, 7).some(x => !isFinite(x)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`cad.thermal: ${nm} ${k + 1}은(는) [x,y,z,nx,ny,nz,${lab}] 형식이어야 합니다`);
        if (!ok(a[6])) throw new Error(`cad.thermal: ${nm} ${k + 1}의 값이 잘못되었습니다`);
        const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.thermal: ${nm} ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
        const fc = simFace(a.slice(0, 6), b.id); fc.v = a[6]; return fc;
      });
      const tfix = faces(o.temp, '고정 온도면', '°C', v => v > -273.15), hin = faces(o.heat, '열 입력면', 'W', v => v >= 0);
      const hc = o.h == null ? 10 : +exprValue(o.h); if (!(hc >= 0 && hc <= 1e6)) throw new Error('cad.thermal: h는 0 ~ 1000000 W/m²·K여야 합니다');
      const tamb = o.ambient == null ? 20 : +exprValue(o.ambient); if (!(tamb > -273.15)) throw new Error('cad.thermal: ambient가 잘못되었습니다');
      if (!tfix.length && !hin.length) throw new Error('cad.thermal: temp(고정 온도면)이나 heat(열 입력면)을 하나 이상 주세요');
      const den = o.density == null ? 'normal' : String(o.density); if (!DENS[den]) throw new Error("cad.thermal: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
      let r; try { r = thermalInput(list, tfix, hin, { conv: hc > 0, hc, tamb }, DENS[den][0]); } catch (e) { throw new Error('cad.thermal: ' + e.message); }
      const R = thermalMain(r.inp, () => {}), rd = v => +(+v).toPrecision(6), G = r.G;
      const probe = [].concat(o.probe == null ? [] : (Array.isArray(o.probe[0]) ? o.probe : [o.probe])).map(q => { const v = sampleScalar(G, R.T, R.map, V3(+q[0], +q[1], +q[2])); return v == null ? null : rd(v); });
      return { tmax: rd(R.tmax), tmin: rd(R.tmin), at: nodePos(G, R.at).toArray().map(rd), atMin: nodePos(G, R.atMin).toArray().map(rd), faces: thermalFlows(R, r.fixFace, tfix.length).map(rd), heatIn: rd(R.qin), convection: rd(r.conv ? R.qconv : 0), probe, elements: R.ne, iterations: R.it };
    },
    topo(id, o) {
      o = o || {}; sync();
      const one = i => { const b = findBody(String(i)); if (!b || isHole(b)) throw new Error(`cad.topo: 바디 ${i}이(가) 없습니다`); return b; };
      const list = [one(id)]; for (const i of [].concat(o.with || [])) { const x = one(i); if (!list.includes(x)) list.push(x); }
      if (list.length > SIM_MAXB) throw new Error(`cad.topo: 바디는 ${SIM_MAXB}개까지입니다`);
      const faces = (v, nm) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((q, k) => {
        const a = [].concat(q).map(Number); if (a.length < 6 || a.slice(0, 6).some(x => !isFinite(x)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`cad.topo: ${nm} ${k + 1}은(는) [x,y,z,nx,ny,nz] 형식이어야 합니다`);
        const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`cad.topo: ${nm} ${k + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
        return simFace(a.slice(0, 6), b.id);
      });
      const fix = faces(o.fix, '고정면'), load = faces(o.load, '하중면');
      if (!fix.length) throw new Error('cad.topo: fix에 고정면 [x,y,z,nx,ny,nz]를 하나 이상 주세요');
      if (!load.length) throw new Error('cad.topo: load에 하중면 [x,y,z,nx,ny,nz]를 하나 이상 주세요');
      const force = o.force == null ? 1000 : +exprValue(o.force); if (!(force > 0)) throw new Error('cad.topo: force는 0보다 커야 합니다');
      const dir = o.dir == null ? 'press' : String(o.dir); if (!DIRS.some(d => d[0] === dir)) throw new Error(`cad.topo: dir은 ${DIRS.map(d => "'" + d[0] + "'").join('·')} 가운데 하나입니다`);
      const vol = o.volume == null ? 40 : +exprValue(o.volume); if (!(vol >= 5 && vol <= 95)) throw new Error('cad.topo: volume은 5 ~ 95(%)여야 합니다');
      const iters = o.iterations == null ? 40 : +o.iterations; if (!(Number.isInteger(iters) && iters >= 5 && iters <= 200)) throw new Error('cad.topo: iterations는 5 ~ 200 정수여야 합니다');
      const den = o.density == null ? 'fast' : String(o.density); if (!TOPO_DENS[den]) throw new Error("cad.topo: density는 'fast'·'normal'·'fine' 가운데 하나입니다");
      const thr = o.threshold == null ? 0.5 : +o.threshold; if (!(thr >= 0.05 && thr <= 0.95)) throw new Error('cad.topo: threshold는 0.05 ~ 0.95여야 합니다');
      let r; try { r = topoInput(list, fix, load, { force, dir, vf: vol / 100, iters }, TOPO_DENS[den][0]); } catch (e) { throw new Error('cad.topo: ' + e.message); }
      const t0 = performance.now(); let R; try { R = topoMain(r.inp, () => {}); } catch (e) { throw new Error('cad.topo: ' + e.message); }
      const res = topoResult(list, r.G, R, r.keys, r.fixed, r.loadNodes, t0), rd = v => +(+v).toPrecision(6);
      const prevT = sim.tThr, prevS = sim.tSmooth; sim.tThr = thr; sim.tSmooth = o.smooth !== false; topoBuild(res); sim.tThr = prevT; sim.tSmooth = prevS;
      const out = { volume: rd(100 * R.vol), compliance: rd(R.c), compliance0: rd(R.c0), ratio: rd(R.c / R.c0), disp: rd(R.u), disp0: rd(R.u0), history: R.hist.map(v => rd(v / R.c0)), iterations: R.loops, change: rd(R.change), gray: rd(R.gray), elements: R.ne, kept: res.kept, keptVolume: rd(res.keptVol) };
      if (o.body) { const nb = topoToBody(res, String(o.name || `${list[0].name} 최적화`).slice(0, 60)); out.body = nb.id; out.open = nb.open; }
      return out;
    },
    interference(ids, o) {
      if (ids != null && !Array.isArray(ids) && typeof ids === 'object') { o = ids; ids = null; }
      o = o || {}; sync();
      const list = ids == null ? null : (Array.isArray(ids) ? ids : [ids]).map(String).map(i => { const b = findBody(i); if (!b) throw new Error(`cad.interference: 바디 ${i}이(가) 없습니다`); return b; });
      const gap = o.gap == null ? 0 : +exprValue(o.gap); if (!(gap >= 0 && gap <= CL_GAP_MAX)) throw new Error(`cad.interference: gap은 0 ~ ${CL_GAP_MAX} mm여야 합니다`);
      const pool = clashPool(list || bodies); if (pool.length < 2) throw new Error('cad.interference: 검사할 바디가 2개 이상 있어야 합니다 (구멍·숨긴 바디 제외)');
      const c = clashCompute(pool, { gap, touch: !!o.touch }), rd = v => +v.toPrecision(10), A = v => v.toArray().map(rd);
      c.pairs.forEach(p => p.geom.dispose());
      return { overlaps: c.pairs.map(p => ({ a: p.a, b: p.b, volume: rd(p.V), center: A(p.c), size: A(p.size), ratio: rd(p.ratio) })), near: c.near.map(p => ({ a: p.a, b: p.b, distance: rd(p.d), pa: A(p.pa), pb: A(p.pb) })), contacts: c.contact.map(p => ({ a: p.a, b: p.b, point: A(p.p) })), skipped: c.skipped };
    },
    drawing(o) {
      o = o || {}; sync();
      const list = drawBodies(); if (!list.length) throw new Error('cad.drawing: 도면으로 만들 바디가 없습니다');
      let d; try { d = drawingOf(list, { hidden: o.hidden !== false, iso: o.iso !== false, detail: o.detail !== false, section: !!o.section, sy: o.sy, zm: !!o.zoom, zoom: o.zoom, dims: o.dims, gdt: o.gdt, syms: o.syms, ht: !!o.holeTable, hv: o.holeTable === true ? 'top' : o.holeTable, bl: !!o.balloons, bv: o.balloons === true ? 'iso' : o.balloons }); } catch (e) { throw new Error('cad.drawing: ' + e.message); }
      if (d.htabErr) throw new Error('cad.drawing: ' + d.htabErr);
      if (d.balErr && !d.balloons.length) throw new Error('cad.drawing: ' + d.balErr);
      if (d.zoomErr) throw new Error('cad.drawing: ' + d.zoomErr);
      if (d.dimErr) throw new Error('cad.drawing: ' + d.dimErr);
      if (d.gdtErr) throw new Error('cad.drawing: ' + d.gdtErr);
      if (d.symErr) throw new Error('cad.drawing: ' + d.symErr);
      return { scale: d.scale, counts: d.counts, sy: d.sy, svg: d.svg, dxf: d.dxf, gdt: d.gdt.map(q => Object.assign({ n: q.n, k: q.k, view: q.view, label: q.label }, q.miss ? { missing: q.miss } : {})), syms: d.syms.map(q => ({ n: q.n, k: q.k, view: q.view, label: q.label, paper: q.tip })), details: d.details.map(q => ({ label: q.label, view: q.view, x: q.x, y: q.y, r: q.r, k: q.k, scale: q.scale, at: [q.cx, q.cy], lines: q.lines, hatch: q.hatch })), dims: d.dims.map(q => Object.assign({ n: q.n, view: q.view, kind: q.kind, value: q.value, label: q.label }, q.tol ? { tol: q.tol } : {})), holes: d.htab, balloons: d.balloons.map(b => ({ no: b.no, name: b.name, view: b.view, at: b.at })) };
    },
    tolStack(o) { const r = stackScript(o); if (o.save) stale = true; return r; }, // 공차 누적: 이어진 치수의 최악·통계 합
    tolStacks(list) { // 저장한 누적 목록 (null = 모두 지우기)
      if (list === null) { delete state.stacks; stale = true; } else if (list !== undefined) throw new Error('cad.tolStacks: 인자 없이 부르거나 null(모두 지우기)을 넣으세요 — 추가는 cad.tolStack({…, save:true})');
      return clone(state.stacks || []);
    },
    fit(size, code) {
      const v = exprValue(size); if (!isFinite(v)) throw new Error('cad.fit: 치수는 숫자여야 합니다');
      const f = isoFit(v, code); if (typeof f === 'string') throw new Error('cad.fit: ' + f);
      return Object.assign({ size: v, code: f.code, zones: f.zones.map(z => ({ code: z.code, hole: z.hole, up: z.up, lo: z.lo, max: +(v + z.up).toFixed(6), min: +(v + z.lo).toFixed(6) })) }, f.pair ? { fit: f.pair.kind === 'c' ? 'clearance' : f.pair.kind === 'i' ? 'interference' : 'transition', maxClearance: f.pair.maxC, minClearance: f.pair.minC } : {});
    },
    drawingSymbols(list) {
      if (list === undefined) return clone(state.dwsym || []);
      if (list !== null && !Array.isArray(list)) throw new Error('cad.drawingSymbols: 기호 목록은 배열이어야 합니다 (null = 모두 지우기)');
      const L = list || [];
      if (L.length > SYM_MAX) throw new Error(`cad.drawingSymbols: 거칠기·용접 기호는 ${SYM_MAX}개까지입니다`);
      const C = cleanDwSym(L);
      if (C.length !== L.length) throw new Error("cad.drawingSymbols: 항목은 {k:'sr', view, p:[x,y], at:[x,y], ra, par?:'Ra'|'Rz', proc?:'any'|'mrr'|'nmr'} 또는 {k:'weld', view, p, at, type:'" + WELD_TYPES.map(x => x[0]).join("'|'") + "', side?:'arrow'|'other'|'both', size?, len?, around?, field?} 형식이어야 합니다");
      const list2 = drawBodies();
      if (list2.length) { const d = drawingOf(list2, { hidden: false, iso: false, detail: false, section: C.some(q => q.view === 'section'), dims: [], gdt: [], syms: C }); if (d.symErr) throw new Error('cad.drawingSymbols: ' + d.symErr); }
      dwSetSym(C); return clone(state.dwsym || []);
    },
    drawingGdt(list) {
      if (list === undefined) return clone(state.dwgdt || []);
      if (list !== null && !Array.isArray(list)) throw new Error('cad.drawingGdt: 기하 공차 목록은 배열이어야 합니다 (null = 모두 지우기)');
      const L = list || [];
      if (L.length > GDT_MAX) throw new Error(`cad.drawingGdt: 기하 공차·데이텀은 ${GDT_MAX}개까지입니다`);
      const C = cleanDwGdt(L);
      if (C.length !== L.length) throw new Error("cad.drawingGdt: 항목은 {k:'fcf', view, p:[x,y], at:[x,y], sym, tol, dia?, mc?:'M'|'L', d?:['A',…]} 또는 {k:'dat', view, p, at, L:'A'} 형식이어야 합니다 (sym = " + GDT_SYMS.map(x => x[0]).join('|') + ')');
      const list2 = drawBodies();
      if (list2.length) { const d = drawingOf(list2, { hidden: false, iso: false, detail: false, section: C.some(q => q.view === 'section'), dims: [], gdt: C }); if (d.gdtErr) throw new Error('cad.drawingGdt: ' + d.gdtErr); }
      dwSetGdt(C); return clone(state.dwgdt || []);
    },
    drawingDims(list) {
      if (list === undefined) return clone(state.dwdims || []);
      if (list !== null && !Array.isArray(list)) throw new Error('cad.drawingDims: 치수 목록은 배열이어야 합니다 (null = 모두 지우기)');
      const L = list || [];
      if (L.length > DIM_MAX) throw new Error(`cad.drawingDims: 치수는 ${DIM_MAX}개까지입니다`);
      const C = cleanDwDims(L); if (C.length !== L.length || L.some((q, i) => q && q.tol != null && !C[i]?.tol)) throw new Error("cad.drawingDims: 치수는 {view:'front'|'top'|'right'|'section', a:[x,y], b:[x,y], at:[x,y], kind:'auto'|'h'|'v'|'a', tol?, dia?} 형식이어야 합니다 (tol = {t:'pm', v} | {t:'dev', up, lo} | {t:'fit', fit:'H7'})");
      dwSetDims(C); return clone(state.dwdims || []);
    },
    bodies() { sync(); return bodies.map(b => { const mp = massProps(b.geom), bb = mp.bb; return { id: b.id, name: b.name, volume: Math.abs(mp.V), area: mp.A, min: bb.min.toArray(), max: bb.max.toArray(), size: bb.getSize(V3()).toArray(), hole: isHole(b) }; }); },
    clear() { state.features = []; delete state.roll; state.props = {}; state.wires = []; state.wplanes = []; state.paths3 = []; delete state.propLock; delete state.propLast; stale = true; },
    wire(p = {}) {
      const pts = (p.pts || []).map(q => [+q[0], +q[1], +q[2] || 0]); if (pts.length < 2 || pts.flat().some(v => !isFinite(v))) throw new Error('wire: pts에 [x,y,z] 점이 두 개 이상 있어야 합니다');
      const sq = GAUGES.some(g => g[0] === +p.sq) ? +p.sq : 0.5, color = WIRE_COLORS.some(c => c[0] === p.color) ? p.color : 'red';
      state.wires ||= []; const id = state.nextWid++; state.wires.push({ ...clone(WIRE_DEFAULT), id, pts, sq, color, name: String(p.name || ''), from: String(p.from || ''), to: String(p.to || ''), shape: p.shape === 'ortho' ? 'ortho' : 'smooth', margin: isFinite(+p.margin) ? +p.margin : 10, bendK: [4, 6, 10].includes(+p.bendK) ? +p.bendK : 6, load: +p.load > 0 ? +p.load : 1e6 });
      return 'w' + id;
    },
    wires() { return (state.wires || []).map(w => { const c = wireCheck(w); return { id: 'w' + w.id, name: wireName(w), from: w.from, to: w.to, length: +c.len.toFixed(2), bendOK: !c.nBad, clash: c.clashWith }; }); },
  };
  for (const t of PRIMS) if (t !== 'relief' && t !== 'mesh') cad[t] = prim(t);
  cad.text = cad.text3d;
  const sk = list => { const ids = D.addEnts(list); stale = true; return ids.length === 1 ? ids[0] : ids; };
  const P = (x, y) => ({ x: +x, y: +y });
  const sketch = {
    line: (x1, y1, x2, y2) => sk([{ type: 'line', a: P(x1, y1), b: P(x2, y2) }]),
    rect: (x, y, w, h) => sk([{ type: 'rect', a: P(x, y), b: P(+x + +w, +y + +h) }]),
    circle: (x, y, r) => sk([{ type: 'circle', c: P(x, y), r: +r }]),
    polyline: (pts, closed = false) => sk([{ type: 'pline', pts: pts.map(([x, y, b]) => (b ? { x, y, b } : P(x, y))), closed }]),
    arc: (cx, cy, r, a0, a1) => sk([{ type: 'arc', c: P(cx, cy), r: +r, a0: a0 * DEG, a1: a1 * DEG }]),
    spline: (pts, closed = false) => sk([{ type: 'spline', pts: pts.map(([x, y]) => P(x, y)), closed }]),
    flat: fid => { sync(); const f = state.features.find(x => String(x.id) === String(fid).replace(/^b/, '') && x.type === 'sheet'); if (!f) throw new Error('sketch.flat: 판금 피처 id가 없습니다 — ' + fid); try { const r = sheetFlat(f); stale = true; return r; } catch (e) { throw new Error('sketch.flat: ' + e.message); } },
    fromDrawing: (which = 'all', o = {}) => { sync(); try { const r = drawingToSketch(which, o || {}); stale = true; return r; } catch (e) { throw new Error('sketch.fromDrawing: ' + e.message); } },
    clear: () => { D.clearEnts(); stale = true; },
    drive: (id, v) => { const r = D.driveDim(+id, typeof v === 'number' ? v : String(v)); if (typeof r === 'string') throw new Error(`sketch.drive: ${r}`); stale = true; return r; },
    project: (id, p = {}, plane) => {
      sync(); const b = findBody(id); if (!b) throw new Error(`sketch.project: 바디 ${id}이(가) 없습니다`);
      const pl0 = wpResolve(plane || p.plane || 'XY'), pl = isWP(pl0) ? pl0 : String(pl0).toUpperCase(), arr = (v, n, w) => { const a = [].concat(v).map(Number); if (a.length < n || a.slice(0, w).some(x => !isFinite(x))) throw new Error(`sketch.project: ${n === 6 ? 'face는 [x,y,z,nx,ny,nz]' : 'edge는 [x,y,z]'} 형식이어야 합니다`); return a; };
      const fc = p.face != null ? arr(p.face.length === 3 ? [...p.face, 0, 0, 1] : p.face, 6, 6) : null;
      if (fc && Math.hypot(fc[3], fc[4], fc[5]) < 1e-12) throw new Error('sketch.project: 법선 길이가 0입니다');
      let r;
      if (p.edge != null) r = projectEdge(b, arr(p.edge, 3, 3).slice(0, 3), pl, fc);
      else if (fc) r = projectFace(b, fc, pl);
      else throw new Error('sketch.project: face 또는 edge를 넣으세요');
      const fresh = projFresh(r.ents); return fresh.length ? sk(fresh) : [];
    },
    section: (id, p = {}) => {
      sync(); const b = findBody(id); if (!b) throw new Error(`sketch.section: 바디 ${id}이(가) 없습니다`);
      let r;
      if (p.face != null) {
        const fc = [].concat(p.face).map(Number); if (fc.length === 3) fc.push(0, 0, 1);
        if (fc.length < 6 || fc.some(x => !isFinite(x))) throw new Error('sketch.section: face는 [x,y,z,nx,ny,nz] 형식이어야 합니다');
        const dep = p.depth == null ? 0 : exprValue(p.depth); if (!isFinite(dep)) throw new Error('sketch.section: depth는 숫자여야 합니다');
        r = sectionBody(b, 'FACE', dep, fc);
      } else {
        const pl0 = wpResolve(p.plane || 'XY'), pl = isWP(pl0) ? pl0 : String(pl0).toUpperCase(); if (!PLANES[pl] && !wpOf(pl)) throw new Error('sketch.section: plane은 XY·XZ·YZ 또는 작업 평면 id 가운데 하나입니다');
        const off = p.offset == null ? 0 : exprValue(p.offset); if (!isFinite(off)) throw new Error('sketch.section: offset은 숫자여야 합니다');
        r = sectionBody(b, pl, off, null);
      }
      const fresh = projFresh(r.ents); return fresh.length ? sk(fresh) : [];
    },
  };
  return { cad, sketch, log: logf, done: () => sync() };
}
function openScript() {
  let code = SCRIPT_SAMPLE; try { code = localStorage.getItem(SCRIPT_KEY) || SCRIPT_SAMPLE; } catch (_) {}
  openSheet('스크립트 (매크로)', `<textarea id="scCode" spellcheck="false" aria-label="스크립트">${esc(code)}</textarea><pre id="scOut">실행 결과가 여기에 나옵니다. 실행한 내용은 Ctrl+Z 한 번으로 되돌릴 수 있습니다.</pre><details><summary class="hint" style="cursor:pointer">명령 목록</summary><pre>${esc(SCRIPT_HELP)}</pre></details>`,
    [['예제로', () => { $('#scCode').value = SCRIPT_SAMPLE; }], ['실행 (Ctrl+Enter)', runScript, true]]);
  const ta = $('#scCode');
  ta.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runScript(); }
    else if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); }
    e.stopPropagation();
  });
}
function runScript() {
  const code = $('#scCode').value, out = $('#scOut'), lines = [];
  try { localStorage.setItem(SCRIPT_KEY, code); } catch (_) {}
  if (editing) cancelEdit(false); if (placing) endPlace();
  const snap = JSON.stringify(state); checkpoint();
  const show = v => typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch (_) { return String(v); } })();
  const api = scriptAPI((...a) => lines.push(a.map(show).join(' ')));
  const t0 = performance.now();
  try {
    new Function('cad', 'sketch', 'log', 'Math', '"use strict";\n' + code)(api.cad, api.sketch, api.log, Math);
    api.done(); persist(); regen();
    const errs = Object.entries(errors).map(([fid, m]) => `피처 ${fid}: ${m}`);
    out.className = errs.length ? 'err' : '';
    out.textContent = [...lines, `— 완료 (${Math.round(performance.now() - t0)} ms) · 바디 ${bodies.length}개 · 피처 ${state.features.length}개`, ...errs].join('\n');
  } catch (err) {
    state = JSON.parse(snap); undoS.pop(); persist(); regen();
    out.className = 'err'; out.textContent = [...lines, '오류: ' + (err && err.message || err), '모델은 실행 전 상태로 되돌렸습니다.'].join('\n');
  }
}

// ---------------------------------------------------------------- 소품 생성기 (총기 외형 · 디스플레이/게임 에셋용)
// 겉모양만 만드는 소품 모델 — 내부 구조·기능 부품은 없습니다. 함수는 스크립트로도 내보낼 수 있게 cad·P·Math만 씁니다.
function buildProp(cad, P, log) {
  const BASE = { pistol: 190, rifle: 880, blaster: 230 }[P.kind] || 190;
  const k = (+P.length || BASE) / BASE, X0 = +P.x0 || 0, S = v => v * k, ext = P.extMag ? 1 : 0;
  // 바닥(Z=0) 위에 놓이도록 모델 전체를 들어 올림
  const LIFT = { pistol: 72 + ext * 30, rifle: 130 + ext * 50, blaster: 62 + ext * 26 }[P.kind] || 0, Z = v => S(v + LIFT);
  const FIN = {
    black: { metal: '#2a2c30', poly: '#1c1d1f', furn: '#1c1d1f' },
    tan: { metal: '#2a2c30', poly: '#b39a74', furn: '#b39a74' },
    od: { metal: '#2a2c30', poly: '#5a5e3b', furn: '#5a5e3b' },
    wood: { metal: '#25272a', poly: '#1c1d1f', furn: '#7a4825' },
    steel: { metal: '#b7bbc0', poly: '#1c1d1f', furn: '#1c1d1f' },
    scifi: { metal: '#e4e4df', poly: '#3a3f46', furn: '#3a3f46' },
  }[P.finish] || { metal: '#2a2c30', poly: '#1c1d1f', furn: '#1c1d1f' };
  const COL = { ...FIN, rubber: '#151515', glow: '#29d3e0', orange: '#ff6a13', lens: '#1e3a4a' };
  const MAT = { metal: 'steel', poly: 'abs', furn: P.finish === 'wood' ? 'wood' : 'abs', rubber: 'rubber', glow: 'abs', orange: 'abs', lens: 'glass' };
  let n = 0;
  // 부품 하나: rot이 있으면 원점에서 만들어 돌린 뒤 옮김 (상자는 z0로 원점 기준 높이를 정함)
  const add = (type, name, role, dims, pos = {}, rot) => {
    const p = { name, color: COL[role], mat: MAT[role], tag: 'prop' + (P.seq || 1) }; n++;
    for (const key in dims) p[key] = S(dims[key]);
    if (!rot) { p.x = X0 + S(pos.x || 0); p.y = S(pos.y || 0); p.z = Z(pos.z || 0); return cad[type](p); }
    p.x = 0; p.y = 0; p.z = S(pos.z0 || 0);
    const id = cad[type](p);
    cad.move(id, { rx: rot.rx || 0, ry: rot.ry || 0, rz: rot.rz || 0, dx: X0 + S(pos.x || 0), dy: S(pos.y || 0), dz: Z(pos.z || 0) });
    return id;
  };
  const cut = (target, d, pos) => cad.box({ w: S(d.w), d: S(d.d), h: S(d.h), x: X0 + S(pos.x), y: S(pos.y || 0), z: Z(pos.z), op: 'cut', target });
  // 같은 홈을 X 방향으로 여러 개: 도구 하나를 패턴으로 늘린 뒤 한 번에 빼기
  const cutRow = (target, d, pos, count, dx) => {
    if (count < 1) return;
    const c = cad.box({ w: S(d.w), d: S(d.d), h: S(d.h), x: X0 + S(pos.x), y: S(pos.y || 0), z: Z(pos.z) });
    if (count > 1) cad.pattern(c, { kind: 'rect', nx: count, dx: S(dx), ny: 1, dy: 0 });
    cad.boolean(target, [c], 'cut');
  };
  const grip = +P.gripAngle || 0;

  if (P.kind === 'pistol') {
    const slide = add('box', '슬라이드', 'metal', { w: 186, d: 24, h: 26 }, { x: 93, z: 32 });
    add('box', '프레임', 'poly', { w: 170, d: 22, h: 14 }, { x: 95, z: 20 });
    add('box', '그립', 'poly', { w: 48, d: 27, h: 92 }, { x: 38, z: 30, z0: -92 }, { ry: grip });
    add('box', '탄창 바닥', 'poly', { w: 52, d: 29, h: 6 + ext * 28 }, { x: 38, z: 30, z0: -98 - ext * 28 }, { ry: grip });
    add('torus', '방아쇠울', 'poly', { R: 13, r: 2.6 }, { x: 80, z: 20 }, { rx: 90 });
    add('box', '방아쇠', 'metal', { w: 4, d: 6, h: 13 }, { x: 76, z: 21, z0: -13 }, { ry: -8 });
    add('cylinder', P.orangeTip ? '오렌지 팁' : '총구', P.orangeTip ? 'orange' : 'metal', { r: 6.5, h: P.orangeTip ? 5 : 3 }, { x: 185, z: 46 }, { ry: 90 });
    add('box', '가늠쇠', 'metal', { w: 4, d: 3.5, h: 4.5 }, { x: 176, z: 58 });
    const rs = add('box', '가늠자', 'metal', { w: 8, d: 20, h: 5.5 }, { x: 14, z: 58 });
    cut(rs, { w: 10, d: 3.6, h: 3 }, { x: 14, z: 60.5 });
    add('cylinder', '탄창 멈치', 'metal', { r: 3, h: 3 }, { x: 66, y: -11, z: 26 }, { rx: 90 });
    add('box', '슬라이드 멈치', 'metal', { w: 22, d: 2, h: 4 }, { x: 62, y: -11.5, z: 30 });
    const ns = Math.max(0, Math.min(14, P.serrations | 0));
    for (const side of [-1, 1]) cutRow(slide, { w: 1.6, d: 2, h: 16 }, { x: 12, y: side * 12, z: 38 }, ns, 3.6);
    cut(slide, { w: 34, d: 4, h: 11 }, { x: 108, y: 12, z: 44 });
    if (P.rail) { const r = add('box', '액세서리 레일', 'poly', { w: 42, d: 18, h: 4 }, { x: 152, z: 16 }); cutRow(r, { w: 2.5, d: 20, h: 2 }, { x: 138, z: 16 }, 4, 9); }
    if (P.scope) { add('box', '도트 사이트', 'poly', { w: 26, d: 20, h: 14 }, { x: 40, z: 58 }); add('box', '렌즈', 'lens', { w: 2, d: 16, h: 10 }, { x: 52, z: 60 }); }
  } else if (P.kind === 'rifle') {
    add('box', '개머리판 패드', 'rubber', { w: 12, d: 40, h: 58 }, { x: 16, z: 22 });
    add('box', '개머리판', 'furn', { w: 180, d: 36, h: 50 }, { x: 110, z: 26 });
    add('cylinder', '버퍼 튜브', 'metal', { r: 14, h: 60 }, { x: 195, z: 66 }, { ry: 90 });
    add('box', '하부 리시버', 'metal', { w: 190, d: 24, h: 26 }, { x: 345, z: 30 });
    const up = add('box', '상부 리시버', 'metal', { w: 200, d: 26, h: 30 }, { x: 350, z: 56 });
    cut(up, { w: 50, d: 4, h: 12 }, { x: 360, y: 13, z: 64 });
    add('box', '장전 손잡이', 'metal', { w: 14, d: 30, h: 6 }, { x: 258, z: 80 });
    add('box', '손잡이', 'furn', { w: 32, d: 26, h: 78 }, { x: 300, z: 34, z0: -78 }, { ry: grip });
    add('torus', '방아쇠울', 'metal', { R: 16, r: 2.5 }, { x: 340, z: 28 }, { rx: 90 });
    add('box', '방아쇠', 'metal', { w: 4, d: 6, h: 14 }, { x: 338, z: 30, z0: -14 }, { ry: -8 });
    add('box', '탄창 삽입구', 'metal', { w: 66, d: 28, h: 12 }, { x: 395, z: 20 });
    const ml = 150 + ext * 50;
    add('box', '탄창', 'poly', { w: 58, d: 22, h: ml }, { x: 395, z: 22, z0: -ml }, { ry: -10 });
    const hg = add('cylinder', '총열 덮개', 'furn', { r: 20, h: 270 }, { x: 450, z: 70 }, { ry: 90 });
    for (const side of [-1, 1]) cutRow(hg, { w: 18, d: 6, h: 6 }, { x: 472, y: side * 20, z: 67 }, 8, 30);
    if (P.rail) { const r = add('box', '상단 레일', 'metal', { w: 470, d: 21, h: 6 }, { x: 485, z: 86 }); cutRow(r, { w: 3.5, d: 24, h: 2.5 }, { x: 258, z: 89.5 }, 46, 10); }
    else add('box', '상단 덮개', 'metal', { w: 470, d: 21, h: 4 }, { x: 485, z: 86 });
    add('cylinder', '총열', 'metal', { r: 9, h: 125 }, { x: 720, z: 70 }, { ry: 90 });
    const mz = add('cylinder', P.orangeTip ? '오렌지 팁' : '소염기', P.orangeTip ? 'orange' : 'metal', { r: 12, h: 35 }, { x: 845, z: 70 }, { ry: 90 });
    cutRow(mz, { w: 4, d: 30, h: 6 }, { x: 853, z: 79 }, 3, 8);
    if (P.scope) {
      for (const x of [380, 520]) { add('box', '마운트', 'metal', { w: 14, d: 22, h: 22 }, { x, z: 92 }); add('torus', '마운트 링', 'metal', { R: 16.5, r: 3 }, { x, z: 129 }, { ry: 90 }); }
      add('cylinder', '조준경 몸통', 'metal', { r: 15, h: 260 }, { x: 320, z: 129 }, { ry: 90 });
      add('cone', '대물렌즈 경통', 'metal', { r1: 15, r2: 24, h: 60 }, { x: 580, z: 129 }, { ry: 90 });
      add('cone', '접안부', 'metal', { r1: 20, r2: 15, h: 50 }, { x: 270, z: 129 }, { ry: 90 });
      add('cylinder', '대물렌즈', 'lens', { r: 22, h: 1 }, { x: 639.5, z: 129 }, { ry: 90 });
      add('cylinder', '고저 다이얼', 'metal', { r: 9, h: 16 }, { x: 450, z: 143 });
      add('cylinder', '좌우 다이얼', 'metal', { r: 9, h: 16 }, { x: 450, y: 14, z: 129 }, { rx: -90 });
    } else {
      const rr = add('box', '가늠자', 'metal', { w: 20, d: 20, h: 18 }, { x: 270, z: 92 });
      cut(rr, { w: 22, d: 8, h: 8 }, { x: 270, z: 104 });
      add('box', '가늠쇠 받침', 'metal', { w: 14, d: 16, h: 12 }, { x: 700, z: 92 });
      add('box', '가늠쇠', 'metal', { w: 3, d: 3, h: 5 }, { x: 700, z: 104 });
    }
  } else {
    const body = add('box', '본체', 'metal', { w: 150, d: 30, h: 40 }, { x: 85, z: 30 });
    add('box', '상단 커버', 'poly', { w: 110, d: 24, h: 10 }, { x: 80, z: 70 });
    add('wedge', '꼬리 지느러미', 'poly', { w: 40, d: 6, h: 18 }, { x: 30, z: 80 });
    add('cylinder', '총신 덮개', 'metal', { r: 16, h: 60 }, { x: 160, z: 50 }, { ry: 90 });
    const ring = add('torus', '냉각 링', 'poly', { R: 16.5, r: 2.5 }, { x: 170, z: 50 }, { ry: 90 });
    cad.pattern(ring, { kind: 'rect', nx: 4, dx: S(13), ny: 1, dy: 0 });
    add('cone', '에미터', 'glow', { r1: 12, r2: 7, h: 14 }, { x: 220, z: 50 }, { ry: 90 });
    add('cylinder', '에너지 셀', 'glow', { r: 8, h: 70 }, { x: 60, y: -17, z: 42 }, { ry: 90 });
    for (const x of [54, 130]) add('cylinder', '셀 마개', 'poly', { r: 9.5, h: 6 }, { x, y: -17, z: 42 }, { ry: 90 });
    add('box', '그립', 'poly', { w: 46, d: 28, h: 90 }, { x: 40, z: 34, z0: -90 }, { ry: grip });
    add('box', '그립 바닥', 'metal', { w: 50, d: 30, h: 6 + ext * 24 }, { x: 40, z: 34, z0: -96 - ext * 24 }, { ry: grip });
    add('torus', '방아쇠울', 'metal', { R: 14, r: 3 }, { x: 85, z: 24 }, { rx: 90 });
    add('box', '방아쇠', 'poly', { w: 5, d: 7, h: 13 }, { x: 81, z: 26, z0: -13 }, { ry: -8 });
    cutRow(body, { w: 6, d: 4, h: 14 }, { x: 105, y: 15, z: 42 }, 4, 10);
    if (P.rail) { const r = add('box', '상단 레일', 'metal', { w: 80, d: 16, h: 5 }, { x: 85, z: 80 }); cutRow(r, { w: 3, d: 18, h: 2 }, { x: 52, z: 83 }, 7, 11); }
    if (P.scope) { add('box', '홀로 사이트', 'poly', { w: 30, d: 22, h: 18 }, { x: 70, z: P.rail ? 85 : 80 }); add('box', '홀로 렌즈', 'glow', { w: 2, d: 18, h: 12 }, { x: 86, z: (P.rail ? 85 : 80) + 3 }); }
  }
  log && log(`소품 부품 ${n}개를 만들었습니다`);
  // 사격장에서 쓰는 기준점 (k·LIFT 적용 전 단위)
  const A = {
    pistol: { grip: [38, 30], muzzleX: 190, boreZ: 46, sightZ: 63.5, rearX: 14, port: [108, 49], cap: P.extMag ? 21 : 15 },
    rifle: { grip: [300, 34], muzzleX: 880, boreZ: 70, sightZ: P.scope ? 129 : 106.5, rearX: 270, port: [360, 70], cap: P.extMag ? 40 : 30 },
    blaster: { grip: [40, 34], muzzleX: 234, boreZ: 50, sightZ: (P.rail ? 85 : 80) + (P.scope ? 9 : 2), rearX: 30, port: null, cap: 30 },
  }[P.kind] || {};
  return { n, kind: P.kind, k, X0, lift: LIFT, seq: P.seq || 1, scope: !!P.scope, ...A };
}
const PROP_KEY = KEY + '.prop';
const PROP_DEF = {
  pistol: { length: 190, gripAngle: 18, finish: 'black' },
  rifle: { length: 880, gripAngle: 22, finish: 'black' },
  blaster: { length: 230, gripAngle: 15, finish: 'scifi' },
};
const PROP_FIN = [['black', '블랙'], ['tan', '탄 (모래색)'], ['od', '올리브 드랩'], ['wood', '우드 가구'], ['steel', '투톤 (스테인리스)'], ['scifi', 'SF 화이트']];
let propP = null;
function propLoad() {
  if (propP) return propP;
  let p = null; try { p = JSON.parse(localStorage.getItem(PROP_KEY) || 'null'); } catch (_) {}
  propP = { kind: 'pistol', ...PROP_DEF.pistol, orangeTip: true, extMag: false, rail: true, scope: false, serrations: 9, place: 'beside', ...(p || {}) };
  return propP;
}
function propRead() {
  const P = propLoad(), v = id => $('#' + id);
  P.length = Math.max(20, Math.min(5000, +v('pgLen').value || PROP_DEF[P.kind].length));
  P.gripAngle = Math.max(0, Math.min(35, +v('pgGrip').value || 0));
  P.finish = v('pgFin').value; P.place = v('pgPlace').value;
  P.serrations = +v('pgSer').value | 0;
  for (const [id, key] of [['pgTip', 'orangeTip'], ['pgExt', 'extMag'], ['pgRail', 'rail'], ['pgScope', 'scope']]) P[key] = v(id).checked;
  try { localStorage.setItem(PROP_KEY, JSON.stringify(P)); } catch (_) {}
  return P;
}
function propHTML() {
  const P = propLoad(), K = [['pistol', '권총'], ['rifle', '소총'], ['blaster', 'SF 블래스터']];
  const chk = (id, on, label) => `<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${label}</label>`;
  return `<p class="hint">디스플레이·게임 에셋·영상용 <b>외형 소품</b>을 부품별 바디로 만듭니다. 내부 구조 없이 겉모양만 있어요. 만든 뒤 모깎기·재질·<b>사실적 렌더링</b>으로 다듬으세요.</p>
  <div class="segs" role="group" aria-label="종류">${K.map(([k, n]) => `<button data-pgk="${k}" aria-pressed="${P.kind === k}">${n}</button>`).join('')}</div>
  <div class="fields" style="max-width:420px">
    <label for="pgLen">전체 길이 mm</label><input id="pgLen" inputmode="decimal" value="${P.length}">
    <label for="pgGrip">손잡이 각도°</label><input id="pgGrip" type="range" min="0" max="35" step="1" value="${P.gripAngle}">
    <label for="pgFin">마감</label><select id="pgFin">${PROP_FIN.map(([k, n]) => `<option value="${k}" ${k === P.finish ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label for="pgSer" ${P.kind === 'pistol' ? '' : 'hidden'}>슬라이드 홈</label><input id="pgSer" type="range" min="0" max="14" step="1" value="${P.serrations}" ${P.kind === 'pistol' ? '' : 'hidden'}>
    <label for="pgPlace">배치</label><select id="pgPlace"><option value="beside" ${P.place !== 'replace' ? 'selected' : ''}>기존 모델 옆에</option><option value="replace" ${P.place === 'replace' ? 'selected' : ''}>모델을 비우고 새로</option></select>
  </div>
  <div class="row" style="gap:14px">${chk('pgTip', P.orangeTip, '오렌지 팁 (소품 표시)')}${chk('pgExt', P.extMag, '긴 탄창 / 그립')}${chk('pgRail', P.rail, '레일')}${chk('pgScope', P.scope, P.kind === 'rifle' ? '조준경' : '광학 사이트')}</div>
  <pre id="pgOut">[만들기]를 누르면 부품마다 따로 된 바디가 생깁니다. Ctrl+Z 한 번으로 되돌릴 수 있어요.</pre>`;
}
function openPropGen() {
  if (editing) cancelEdit(false); if (placing) endPlace();
  openSheet('소품 생성기 — 총기 외형', propHTML(), [['스크립트로 열기', propToScript], ['만들기', () => runPropGen(propRead()), true]]);
  $('#xsBody').onclick = ev => {
    const b = ev.target.closest('[data-pgk]'); if (!b) return;
    const P = propRead(); if (P.kind === b.dataset.pgk) return;
    Object.assign(P, { kind: b.dataset.pgk }, PROP_DEF[b.dataset.pgk]);
    try { localStorage.setItem(PROP_KEY, JSON.stringify(P)); } catch (_) {}
    $('#xsBody').innerHTML = propHTML();
  };
}
function propPlace(P, cad) {
  if (P.place === 'replace') return { ...P, x0: 0 };
  const bs = cad.bodies();
  return { ...P, x0: bs.length ? Math.ceil(Math.max(...bs.map(b => b.max[0])) + 60) : 0 };
}
function propToScript() {
  const P0 = propRead(), P = propPlace(P0, scriptAPI(() => {}).cad); delete P.place;
  const code = `// 소품 생성기에서 만든 스크립트 — P의 값이나 함수 안의 치수를 바꿔 다시 실행할 수 있습니다\n${P0.place === 'replace' ? 'cad.clear();\n' : ''}const P = ${JSON.stringify(P, null, 1)};\n(${buildProp.toString()})(cad, P, log);\n`;
  try { localStorage.setItem(SCRIPT_KEY, code); } catch (_) {}
  closeSheet(); openScript(); $('#scCode').value = code;
}
function runPropGen(P0) {
  const out = $('#pgOut'), snap = JSON.stringify(state); checkpoint();
  const api = scriptAPI(() => {}), t0 = performance.now();
  try {
    if (P0.place === 'replace') api.cad.clear();
    const seq = (state.propSeq || 0) + 1, P = { ...propPlace(P0, api.cad), seq }, meta = buildProp(api.cad, P), n = meta.n;
    state.propLock = true; state.propSeq = seq; state.propLast = meta;
    api.done(); persist(); regen();
    const errs = Object.entries(errors).map(([fid, m]) => `피처 ${fid}: ${m}`);
    if (errs.length) { out.className = 'err'; out.textContent = ['일부 피처에서 오류가 났습니다:', ...errs].join('\n'); return; }
    closeSheet(); setView(); flash(`소품 부품 ${n}개를 만들었습니다 (${Math.round(performance.now() - t0)} ms) — Ctrl+Z로 되돌리기`);
  } catch (err) {
    state = JSON.parse(snap); undoS.pop(); persist(); regen();
    out.className = 'err'; out.textContent = '오류: ' + (err && err.message || err) + '\n모델은 만들기 전 상태로 되돌렸습니다.';
  }
}

// ---------------------------------------------------------------- 사격장 (게임 모드)
// 소품 생성기로 만든 모델을 1인칭으로 들고 쏘아 보는 게임. 탄도는 게임용 근사(중력·바람·감속)이고, 총기 내부 작동은 계산하지 않고 연출만 합니다.
let range = null;
function openRange() {
  if (range) return;
  const meta = state.propLast, tag = meta && 'prop' + meta.seq;
  const parts = meta ? bodies.filter(b => (state.props[b.id] || {}).tag === tag && !isHole(b) && !(state.props[b.id] || {}).hidden) : [];
  if (!parts.length) { flash('먼저 [소품]으로 총기 모델을 만드세요 — 가장 최근에 만든 소품을 들고 들어갑니다'); return; }
  if (editing) cancelEdit(false); if (placing) endPlace(); measureOff();
  try { range = startRange(meta, parts); } catch (err) { console.error(err); range = null; flash('사격장을 열지 못했습니다: ' + (err && err.message || err)); }
}
function startRange(meta, parts) {
  const K = meta.kind, k = meta.k;
  const SPEC = {
    pistol: { name: '권총', v: 360, drag: 1.0, g: 1, wind: 0.8, auto: false, rpm: 0, back: 18, rise: 0.10, cam: 0.0022, hip: [105, -105, -360], eye: 470, fov: 46, spreadHip: 0.005, spreadAds: 0.0010, dists: [7, 10, 15, 25], d0: 10, zeros: [10, 15, 25], z0: 15, reload: 1700, cal: 9, casing: [4.8, 19] },
    rifle: { name: '소총', v: 900, drag: 0.3, g: 1, wind: 0.8, auto: true, rpm: 700, back: 12, rise: 0.028, cam: 0.0004, hip: [115, -125, -70], eye: 110, fov: meta.scope ? 7 : 38, spreadHip: 0.007, spreadAds: 0.0003, dists: [25, 50, 100, 200], d0: 50, zeros: [25, 50, 100, 200], z0: 100, reload: 2300, cal: 5.6, casing: [4.8, 45] },
    blaster: { name: 'SF 블래스터', v: 140, drag: 0, g: 0, wind: 0, auto: false, rpm: 0, back: 6, rise: 0.025, cam: 0.0006, hip: [105, -100, -350], eye: 380, fov: 40, spreadHip: 0.005, spreadAds: 0.0012, dists: [7, 10, 15, 25], d0: 15, zeros: [10, 15, 25], z0: 15, reload: 1200, cal: 10, casing: null },
  }[K];
  const M = (x, z) => V3(meta.X0 + x * k, 0, (z + meta.lift) * k); // 소품 좌표 → 모델 좌표
  const EYE = V3(0, 0, 1500), BACK = 222000, HALL_W = 2200, CEIL = 3200;

  // ---------- DOM
  if (!document.getElementById('rangeCss')) {
    const st = document.createElement('style'); st.id = 'rangeCss';
    st.textContent = `.rg{position:fixed;inset:0;z-index:40;background:#0d1013;color:#e9edf0;font-family:var(--sans);user-select:none;-webkit-user-select:none}
.rg canvas.v{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:none}
.rg .bar{position:absolute;left:0;right:0;top:0;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:10px max(14px,env(safe-area-inset-left));background:linear-gradient(#000a,#0000);font-size:13px}
.rg .bar b{font-weight:600}.rg select,.rg input[type=range]{font:inherit;font-size:12px;color:#e9edf0;background:#1d2329;border:1px solid #39424b;border-radius:4px;padding:2px 4px}
.rg button{font:inherit;font-size:12px;color:#e9edf0;background:#1d2329;border:1px solid #39424b;border-radius:4px;padding:4px 10px;cursor:pointer}
.rg button[aria-pressed=true]{border-color:#ff9a52;color:#ff9a52}.rg .sp{flex:1}
.rg .x{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none}
.rg .x:before,.rg .x:after{content:"";position:absolute;background:#fff;box-shadow:0 0 2px #000}
.rg .x:before{left:12px;top:0;width:2px;height:26px;clip-path:polygon(0 0,100% 0,100% 35%,0 35%,0 65%,100% 65%,100% 100%,0 100%)}
.rg .x:after{top:12px;left:0;height:2px;width:26px;clip-path:polygon(0 0,35% 0,35% 100%,0 100%,0 0,65% 0,100% 0,100% 100%,65% 100%)}
.rg .hm{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(45deg);width:34px;height:34px;pointer-events:none;opacity:0;transition:opacity .25s}
.rg .hm:before,.rg .hm:after{content:"";position:absolute;background:#ff9a52;left:16px;top:0;width:2px;height:34px;clip-path:polygon(0 0,100% 0,100% 30%,0 30%,0 70%,100% 70%,100% 100%,0 100%)}.rg .hm:after{transform:rotate(90deg)}
.rg .ammo{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:18px;text-align:right;font-family:var(--mono);text-shadow:0 1px 3px #000}
.rg .ammo .n{font-size:40px;font-weight:500;line-height:1}.rg .ammo .s{font-size:12px;color:#aab4bc}
.rg .heat{width:160px;height:8px;background:#2a3036;border-radius:4px;overflow:hidden;margin-top:6px;margin-left:auto}.rg .heat i{display:block;height:100%;background:#29d3e0}
.rg .card{position:absolute;right:max(14px,env(safe-area-inset-right));top:56px;width:200px;background:#000a;border:1px solid #39424b;border-radius:6px;padding:8px;font-size:12px}
.rg .card canvas{position:static;width:184px;height:184px;display:block;border-radius:3px}
.rg .card dl{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;margin:8px 0 0}.rg .card dd{margin:0;text-align:right;font-family:var(--mono)}.rg .card dt{color:#aab4bc}
.rg .help{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:16px;font-size:12px;color:#c5ced5;line-height:1.6;text-shadow:0 1px 2px #000;max-width:60%}
.rg .msg{position:absolute;left:50%;top:62%;transform:translateX(-50%);font-size:14px;text-shadow:0 1px 3px #000;pointer-events:none;opacity:0;transition:opacity .3s}
.rg .scope{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 33vmin,#000 33.6vmin)}
.rg .scope:before{content:"";position:absolute;left:50%;top:50%;width:66vmin;height:66vmin;transform:translate(-50%,-50%);border-radius:50%;
 background:linear-gradient(#000,#000) center/1px 100% no-repeat,linear-gradient(#000,#000) center/100% 1px no-repeat,linear-gradient(#000,#000) center/3px 40% no-repeat,linear-gradient(#000,#000) center/40% 3px no-repeat;
 -webkit-mask:radial-gradient(circle,transparent 0,transparent 2.2vmin,#000 2.3vmin);mask:radial-gradient(circle,transparent 0,transparent 2.2vmin,#000 2.3vmin)}
.rg .touch{position:absolute;right:16px;bottom:96px;display:none;flex-direction:column;gap:10px}.rg .touch button{width:72px;height:72px;border-radius:50%;font-size:13px;background:#000a}
@media (pointer:coarse){.rg .touch{display:flex}.rg .help{display:none}}`;
    document.head.appendChild(st);
  }
  const root = document.createElement('div'); root.className = 'rg'; root.setAttribute('role', 'application'); root.setAttribute('aria-label', '사격장');
  const opt = (list, cur, f = v => v + ' m') => list.map(v => `<option value="${v}" ${v === cur ? 'selected' : ''}>${f(v)}</option>`).join('');
  root.innerHTML = `<canvas class="v" aria-label="사격장 화면"></canvas><div class="scope"></div><div class="x"></div><div class="hm"></div><div class="msg"></div>
  <div class="bar"><b>사격장 · ${SPEC.name}</b>
   <label>표적 <select data-r="dist">${opt(SPEC.dists, SPEC.d0)}</select></label>
   ${SPEC.g ? `<label>영점 <select data-r="zero">${opt(SPEC.zeros, SPEC.z0)}</select></label>` : ''}
   ${SPEC.wind ? `<label>바람 <input data-r="wind" type="range" min="-10" max="10" step="1" value="0" style="width:90px"> <span data-r="windv">0 m/s</span></label>` : ''}
   ${SPEC.auto ? `<button data-r="mode" aria-pressed="false" title="B">연발</button>` : ''}
   <button data-r="snd" aria-pressed="true">소리</button><button data-r="clr">표적 초기화</button><span class="sp"></span><button data-r="exit">나가기 (Esc)</button></div>
  <div class="card"><canvas width="368" height="368" aria-label="표적 확대"></canvas><dl><dt>발수</dt><dd data-r="shots">0</dd><dt>명중</dt><dd data-r="hits">0</dd><dt>총점</dt><dd data-r="score">0</dd><dt>마지막</dt><dd data-r="last">—</dd><dt>탄착군</dt><dd data-r="group">—</dd></dl></div>
  <div class="ammo"><div class="n" data-r="ammo"></div><div class="s" data-r="ammos"></div>${K === 'blaster' ? '<div class="heat"><i data-r="heat"></i></div>' : ''}</div>
  <div class="help">화면을 클릭하면 조준 시작 · 마우스로 조준 · <b>클릭</b> 발사 · <b>오른쪽 버튼</b> 정밀 조준 · <b>Shift</b> 숨 참기 · <b>R</b> ${K === 'blaster' ? '냉각' : '재장전'}${SPEC.auto ? ' · <b>B</b> 단발/연발' : ''} · <b>Esc</b> 나가기</div>
  <div class="touch"><button data-r="tads">조준</button><button data-r="trel">${K === 'blaster' ? '냉각' : '장전'}</button><button data-r="tfire">발사</button></div>`;
  document.body.appendChild(root);
  const $r = n => root.querySelector(`[data-r="${n}"]`), cv = root.querySelector('canvas.v');

  // ---------- 렌더러와 장면
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.outputColorSpace = THREE.SRGBColorSpace;
  const S = new THREE.Scene(); S.background = new THREE.Color('#15191d'); S.fog = new THREE.Fog('#15191d', 60000, 230000);
  const pm = new THREE.PMREMGenerator(R), room = new RoomEnvironment(); room.rotation.x = Math.PI / 2; room.updateMatrixWorld(true);
  const env = pm.fromScene(room, 0.04).texture; pm.dispose(); S.environment = env;
  const cam = new THREE.PerspectiveCamera(55, 1, 1, 400000); cam.up.set(0, 0, 1); cam.position.copy(EYE); S.add(cam);
  S.add(new THREE.HemisphereLight('#e4ebf0', '#4a453e', 0.95));
  const lamp = new THREE.DirectionalLight('#fff4e6', 0.9); lamp.position.set(-1, -0.3, 2); S.add(lamp);
  const lamp2 = new THREE.DirectionalLight('#eef3f7', 0.45); lamp2.position.set(-0.5, 0.6, 1.5); S.add(lamp2);
  const own = []; const keep = o => (own.push(o), o);
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const noiseTex = (base, amp, rep) => { const t = canvasTex(256, 256, (x, w, h) => { const id = x.createImageData(w, h), c = new THREE.Color(base); for (let i = 0; i < w * h; i++) { const n = (Math.random() - 0.5) * amp; id.data[i * 4] = Math.max(0, Math.min(255, c.r * 255 + n)); id.data[i * 4 + 1] = Math.max(0, Math.min(255, c.g * 255 + n)); id.data[i * 4 + 2] = Math.max(0, Math.min(255, c.b * 255 + n)); id.data[i * 4 + 3] = 255; } x.putImageData(id, 0, 0); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); return t; };
  const box = (sx, sy, sz, x, y, z, mat) => { const m = new THREE.Mesh(keep(new THREE.BoxGeometry(sx, sy, sz)), mat); m.position.set(x, y, z); S.add(m); return m; };
  const concrete = keep(new THREE.MeshStandardMaterial({ map: noiseTex('#6b6760', 26, [6, 300]), roughness: 0.92 }));
  const wallM = keep(new THREE.MeshStandardMaterial({ map: noiseTex('#4b5056', 14, [80, 2]), roughness: 0.95 }));
  const darkM = keep(new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.9 }));
  const woodM = keep(new THREE.MeshStandardMaterial({ map: noiseTex('#6e5034', 30, [2, 1]), roughness: 0.75 }));
  box(HALL_W * 2, 240000, 10, 115000, 0, -5, concrete).rotation.z = Math.PI / 2;
  const floor = S.children[S.children.length - 1]; floor.geometry.dispose(); floor.geometry = keep(new THREE.BoxGeometry(240000, HALL_W * 2, 10)); floor.rotation.z = 0;
  for (const sy of [-1, 1]) box(240000, 200, CEIL, 115000, sy * (HALL_W + 100), CEIL / 2, wallM);
  box(240000, HALL_W * 2 + 400, 200, 115000, 0, CEIL + 100, darkM);
  box(3000, HALL_W * 2, CEIL, BACK + 1500, 0, CEIL / 2, keep(new THREE.MeshStandardMaterial({ map: noiseTex('#3d3a35', 40, [3, 3]), roughness: 1 })));
  const baf = keep(new THREE.BoxGeometry(400, HALL_W * 2, 700)), nb = Math.floor(BACK / 8000);
  const bafM = new THREE.InstancedMesh(baf, darkM, nb), lightM = keep(new THREE.MeshBasicMaterial({ color: '#fff3dc' })), strip = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1800, 160, 20)), lightM, nb);
  const mtx = new THREE.Matrix4(); for (let i = 0; i < nb; i++) { mtx.makeTranslation(3000 + i * 8000, 0, CEIL - 350); bafM.setMatrixAt(i, mtx); mtx.makeTranslation(7000 + i * 8000, 0, CEIL - 10); strip.setMatrixAt(i, mtx); }
  S.add(bafM, strip);
  for (const sy of [-1, 1]) box(1400, 40, 2100, 400, sy * 750, 1050, woodM);          // 사로 칸막이
  box(700, 1440, 60, 650, 0, 920, woodM); box(700, 40, 890, 650, 0, 445, darkM);      // 사대 선반
  for (const sy of [-1, 1]) for (let x = 5000; x < BACK; x += 5000) box(300, 60, 8, x, sy * 1100, 4, keep(new THREE.MeshBasicMaterial({ color: '#b8a33c' })));
  // 표적 (종이) — 캔버스에 구멍을 그림
  const TPX = 1024, TMM = 600, pxmm = TPX / TMM;
  const tCan = document.createElement('canvas'); tCan.width = tCan.height = TPX; const tx = tCan.getContext('2d');
  function paintTarget() {
    tx.fillStyle = '#f1ede2'; tx.fillRect(0, 0, TPX, TPX);
    const c = TPX / 2; tx.fillStyle = '#141414'; tx.beginPath(); tx.arc(c, c, 100 * pxmm, 0, TAU); tx.fill();
    for (let r = 10; r >= 1; r--) { const rad = (11 - r) * 25 * pxmm; tx.strokeStyle = r >= 7 ? '#f1ede2' : '#141414'; tx.lineWidth = 2; tx.beginPath(); tx.arc(c, c, rad, 0, TAU); tx.stroke();
      if (r <= 8 && r >= 1) { tx.fillStyle = r >= 7 ? '#f1ede2' : '#141414'; tx.font = `${Math.round(9 * pxmm)}px sans-serif`; tx.textAlign = 'center'; tx.textBaseline = 'middle'; const m = (11 - r - 0.5) * 25 * pxmm; for (const [dx, dy] of [[0, -m], [0, m], [-m, 0], [m, 0]]) tx.fillText(String(r), c + dx, c + dy); } }
    tx.strokeStyle = '#f1ede2'; tx.lineWidth = 1; tx.beginPath(); tx.moveTo(c - 6, c); tx.lineTo(c + 6, c); tx.moveTo(c, c - 6); tx.lineTo(c, c + 6); tx.stroke();
    tx.fillStyle = '#8a8478'; tx.font = '22px sans-serif'; tx.textAlign = 'left'; tx.fillText('DRAFTLINE RANGE', 18, TPX - 22);
  }
  paintTarget();
  const tTex = keep(new THREE.CanvasTexture(tCan)); tTex.colorSpace = THREE.SRGBColorSpace; tTex.anisotropy = R.capabilities.getMaxAnisotropy();
  const target = new THREE.Group(); S.add(target);
  const paper = new THREE.Mesh(keep(new THREE.PlaneGeometry(TMM, TMM)), keep(new THREE.MeshStandardMaterial({ map: tTex, roughness: 0.95, side: THREE.DoubleSide })));
  paper.rotation.set(Math.PI / 2, -Math.PI / 2, 0); target.add(paper);
  const back = new THREE.Mesh(keep(new THREE.BoxGeometry(20, 700, 700)), woodM); back.position.x = 15; target.add(back);
  for (const sy of [-1, 1]) { const post = new THREE.Mesh(keep(new THREE.BoxGeometry(40, 40, 1200)), woodM); post.position.set(20, sy * 330, -900); target.add(post); }
  const spot = new THREE.SpotLight('#fff1dc', 6, 9000, 0.35, 0.5, 1.2); spot.position.set(-2500, 0, 1400); target.add(spot, spot.target);
  // 강철 징 (맞으면 흔들리며 소리)
  const gongs = [-1, 1].map(sy => {
    const piv = new THREE.Group(); S.add(piv);
    const disk = new THREE.Mesh(keep(new THREE.CylinderGeometry(150, 150, 14, 48)), keep(new THREE.MeshStandardMaterial({ color: '#e6dfcb', metalness: 0.3, roughness: 0.55 })));
    disk.position.z = -450; disk.rotation.z = Math.PI / 2; piv.add(disk);
    const ch = new THREE.Mesh(keep(new THREE.BoxGeometry(6, 6, 300)), darkM); ch.position.z = -150; piv.add(ch);
    const beam = new THREE.Mesh(keep(new THREE.BoxGeometry(60, 600, 60)), darkM); S.add(beam);
    return { piv, beam, sy, a: 0, w: 0 };
  });
  let dist = SPEC.d0, TX = 0;
  function placeTargets() {
    TX = dist * 1000; target.position.set(TX, 0, 1500);
    for (const g of gongs) { g.piv.position.set(TX + 2000, g.sy * 900, 1950); g.beam.position.set(TX + 2000, g.sy * 900, 1980); g.a = g.w = 0; }
  }
  placeTargets();

  // ---------- 총 (1인칭)
  const pivot = new THREE.Group(); cam.add(pivot);
  const mirror = new THREE.Group(); mirror.matrixAutoUpdate = false; mirror.matrix.makeBasis(V3(0, 0, -1), V3(1, 0, 0), V3(0, 1, 0)); pivot.add(mirror);
  const model = new THREE.Group(); mirror.add(model);
  const gp = M(meta.grip[0], meta.grip[1]); model.position.set(-gp.x, -gp.y, -gp.z);
  const groups = { slide: new THREE.Group(), trig: new THREE.Group(), mag: new THREE.Group(), ch: new THREE.Group() }; Object.values(groups).forEach(g => model.add(g));
  const ROLE = { 슬라이드: 'slide', 가늠자: K === 'pistol' ? 'slide' : null, 방아쇠: 'trig', '탄창 바닥': 'mag', 탄창: 'mag', '그립 바닥': 'mag', '장전 손잡이': 'ch' };
  const glowMats = [], magMats = [];
  for (const b of parts) {
    const p = state.props[b.id] || {}, col = (p.color || '#333').toLowerCase(), glow = col === '#29d3e0';
    const mat = p.mat === 'glass' ? new THREE.MeshPhysicalMaterial({ color: col, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.55 })
      : new THREE.MeshStandardMaterial({ color: col, metalness: p.mat === 'steel' ? 0.85 : 0.04, roughness: p.mat === 'steel' ? 0.36 : p.mat === 'wood' ? 0.68 : p.mat === 'rubber' ? 0.92 : 0.5,
        emissive: glow ? col : '#000000', emissiveIntensity: glow ? 1.4 : 0, side: THREE.DoubleSide });
    keep(mat); if (glow) glowMats.push(mat);
    const mesh = new THREE.Mesh(keep(smoothGeom(b.geom)), mat);
    const role = ROLE[p.name]; (role ? groups[role] : model).add(mesh); if (role === 'mag') { mat.transparent = true; magMats.push(mat); }
  }
  const muzzleL = M(meta.muzzleX, meta.boreZ), portL = meta.port ? M(meta.port[0], meta.port[1]) : null;
  const HIP = V3(...SPEC.hip), ADS = V3(0, -(meta.sightZ - meta.grip[1]) * k, -((meta.grip[0] - meta.rearX) * k + SPEC.eye));
  // 총구 화염 · 연기 · 불꽃용 스프라이트 텍스처
  const radial = (stops) => canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const flashTex = K === 'blaster' ? radial([[0, '#ffffff'], [0.25, '#8ff5ff'], [0.6, '#29d3e044'], [1, '#29d3e000']]) : radial([[0, '#fffbe8'], [0.2, '#ffd27a'], [0.55, '#ff7a1a55'], [1, '#ff520000']]);
  const smokeTex = radial([[0, '#d9d9d9aa'], [0.6, '#9a9a9a33'], [1, '#80808000']]);
  const dustTex = radial([[0, '#b9a98ccc'], [0.6, '#8a7a6044'], [1, '#6a5a4000']]);
  const sparkTex = radial([[0, '#ffffff'], [0.3, '#ffd48a'], [1, '#ff800000']]);
  const flash = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
  flash.visible = false; S.add(flash);
  const flashLight = new THREE.PointLight(K === 'blaster' ? '#5fe7f2' : '#ffb35c', 0, 3000, 2); S.add(flashLight);
  const fx = []; // 떠다니는 스프라이트 (연기·먼지·불꽃)
  function puff(tex, pos, vel, size, grow, life, add, op = 1) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.position.copy(pos); s.scale.setScalar(size); S.add(s); fx.push({ s, vel, grow, life, t: 0, size, op });
  }
  // 탄피
  const brassG = SPEC.casing ? keep(new THREE.CylinderGeometry(SPEC.casing[0], SPEC.casing[0], SPEC.casing[1], 14)) : null;
  const brassM = keep(new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 1, roughness: 0.3 }));
  const casings = [];
  // 탄과 탄흔
  const bullets = [], holes = [];
  const boltG = keep(new THREE.CylinderGeometry(3.5, 3.5, 520, 8)), boltM = keep(new THREE.MeshBasicMaterial({ color: '#7ff3ff', blending: THREE.AdditiveBlending, transparent: true }));
  const holeG = keep(new THREE.CircleGeometry(1, 12)), holeM = keep(new THREE.MeshBasicMaterial({ color: '#121212', side: THREE.DoubleSide }));

  // ---------- 소리 (WebAudio로 합성)
  let ac = null, sound = true;
  const AC = () => { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { ac = null; } } if (ac && ac.state === 'suspended') ac.resume(); return ac; };
  let nbuf = null; const noise = () => { if (!nbuf) { nbuf = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return nbuf; };
  function envG(node, t, a, peak, dec) { const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); node.connect(g); return g; }
  function out(g, vol = 1) { const v = ac.createGain(); v.gain.value = vol; g.connect(v); v.connect(ac.destination); }
  function sShot() {
    if (!sound || !AC()) return; const t = ac.currentTime;
    if (K === 'blaster') {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.22);
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200; o.connect(f); out(envG(f, t, 0.004, 0.5, 0.24), 0.6); o.start(t); o.stop(t + 0.3);
      const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(90, t); o2.frequency.exponentialRampToValueAtTime(40, t + 0.15); out(envG(o2, t, 0.003, 0.7, 0.16), 0.6); o2.start(t); o2.stop(t + 0.2);
      return;
    }
    const big = K === 'rifle';
    for (const [delay, vol] of [[0, 1], [0.045, 0.28], [0.11, 0.14]]) { // 직접음 + 실내 반사
      const s = ac.createBufferSource(); s.buffer = noise(); const f = ac.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(big ? 9000 : 6000, t + delay); f.frequency.exponentialRampToValueAtTime(big ? 500 : 380, t + delay + (big ? 0.35 : 0.25)); s.connect(f);
      out(envG(f, t + delay, 0.002, 1, big ? 0.42 : 0.3), vol * 0.9); s.start(t + delay); s.stop(t + delay + 0.6);
    }
    const o = ac.createOscillator(); o.frequency.setValueAtTime(big ? 120 : 95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.14); out(envG(o, t, 0.002, 1, 0.16), 0.8); o.start(t); o.stop(t + 0.2);
  }
  function sClick(freq = 2400, dur = 0.025, vol = 0.35, at = 0) {
    if (!sound || !AC()) return; const t = ac.currentTime + at, s = ac.createBufferSource(); s.buffer = noise(); const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 3; s.connect(f); out(envG(f, t, 0.001, 1, dur), vol); s.start(t); s.stop(t + dur + 0.05);
  }
  function sTone(freqs, dec, vol) { if (!sound || !AC()) return; const t = ac.currentTime; for (const [fq, v] of freqs) { const o = ac.createOscillator(); o.frequency.value = fq; out(envG(o, t, 0.002, v, dec), vol); o.start(t); o.stop(t + dec + 0.1); } }
  const sDing = () => sTone([[523, 1], [1312, 0.5], [2210, 0.3], [3550, 0.12]], 1.4, 0.35);
  const sTink = () => sTone([[3400 + Math.random() * 600, 0.6], [5600, 0.25]], 0.09, 0.12);
  function sHiss() { if (!sound || !AC()) return; const t = ac.currentTime, s = ac.createBufferSource(); s.buffer = noise(); const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000; s.connect(f); out(envG(f, t, 0.05, 0.6, 0.9), 0.3); s.start(t); s.stop(t + 1.1); }

  // ---------- 상태
  let ammo = (meta.cap || 30) + (K === 'blaster' ? 0 : 1), heat = 0, overheat = false, reloading = 0, slideLocked = false, autoMode = false;
  let yaw = 0, pitch = 0, adsWant = false, ads = 0, held = false, lastShot = -1, breath = 0, breathOut = 0, bloom = 0;
  let rb = 0, rbv = 0, ra = 0, rav = 0, cp = 0, cpv = 0, lagX = 0, lagY = 0, slideX = 0;
  const anims = [], stats = { shots: 0, hits: 0, score: 0, pts: [] };
  let windMS = 0, zero = SPEC.z0, time = 0;
  const anim = (dur, fn, done) => anims.push({ t: 0, dur, fn, done });
  const say = (t, ms = 1400) => { const m = root.querySelector('.msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(say.t); say.t = setTimeout(() => m.style.opacity = 0, ms); };
  function hud() {
    if (K === 'blaster') { $r('ammo').textContent = overheat ? '과열' : Math.round(100 - heat) + '%'; $r('ammos').textContent = '에너지 셀'; $r('heat').style.width = heat + '%'; $r('heat').style.background = overheat ? '#ff6b3d' : '#29d3e0'; }
    else { $r('ammo').textContent = String(ammo); $r('ammos').textContent = `/ ${meta.cap}${ammo > meta.cap ? '' : ''} · ${SPEC.auto ? (autoMode ? '연발' : '단발') : '단발'}${reloading ? ' · 장전 중' : ''}`; }
    $r('shots').textContent = stats.shots; $r('hits').textContent = stats.hits; $r('score').textContent = stats.score;
    if (stats.pts.length > 1) { let m = 0; for (const a of stats.pts) for (const b of stats.pts) m = Math.max(m, Math.hypot(a[0] - b[0], a[1] - b[1])); $r('group').textContent = Math.round(m) + ' mm'; } else $r('group').textContent = '—';
  }
  const mini = root.querySelector('.card canvas').getContext('2d');
  const drawMini = () => mini.drawImage(tCan, 0, 0, 368, 368);
  drawMini(); hud();

  // ---------- 발사
  const tmp = V3(), tmp2 = V3();
  function fire() {
    if (reloading) return;
    if (K === 'blaster') { if (overheat) { sClick(900, 0.05, 0.3); return; } heat = Math.min(100, heat + 7); if (heat >= 100) { overheat = true; say('과열 — 식을 때까지 기다리거나 R'); sHiss(); } }
    else { if (ammo <= 0) { sClick(1800, 0.02, 0.4); say('탄이 없습니다 — R로 재장전'); return; } ammo--; }
    lastShot = time; stats.shots++;
    sShot();
    // 반동: 총은 뒤로 밀리고 총구가 들림, 시점도 살짝 튐
    rbv += SPEC.back * 60; rav += SPEC.rise * 60 * (0.8 + Math.random() * 0.4); cpv += SPEC.cam * 40 * (0.85 + Math.random() * 0.3); lagX += (Math.random() - 0.5) * 0.02;
    bloom = Math.min(0.02, bloom + (SPEC.auto && autoMode ? 0.0025 : 0.0012));
    // 작동 연출
    if (K === 'pistol') { const empty = ammo === 0, tr = 36 * k; anim(0.075, t => { slideX = t < 0.4 ? -tr * (t / 0.4) : empty ? -tr : -tr * (1 - (t - 0.4) / 0.6); }, () => { if (empty) slideLocked = true; }); }
    groups.trig.position.x = -2 * k; anim(0.12, t => { groups.trig.position.x = -2 * k * (1 - t); });
    if (SPEC.casing && portL) setTimeout(() => ejectCasing(), K === 'pistol' ? 18 : 10);
    if (glowMats.length) anim(0.18, t => glowMats.forEach(m => m.emissiveIntensity = 1.4 + 3 * (1 - t)));
    // 총구 화염
    pivot.updateMatrixWorld(true); const mz = model.localToWorld(muzzleL.clone());
    flash.position.copy(mz); flash.scale.setScalar((K === 'rifle' ? 160 : 110) * (0.7 + Math.random() * 0.6)); flash.material.rotation = Math.random() * TAU; flash.visible = true; flashLight.position.copy(mz); flashLight.intensity = K === 'blaster' ? 60 : 120;
    setTimeout(() => { flash.visible = false; flashLight.intensity = 0; }, K === 'rifle' ? 30 : 40);
    if (K !== 'blaster') for (let i = 0; i < 3; i++) puff(smokeTex, mz, V3(Math.random() * 60, (Math.random() - 0.5) * 60, 80 + Math.random() * 60), 14, 70, 1.4 + Math.random(), false, 0.35);
    // 탄: 화면 중앙(조준점)과 영점 거리에서 만나도록 쏨 + 중력 보정 + 산포
    cam.updateMatrixWorld(true); const fwd = cam.getWorldDirection(V3()), Z = zero * 1000;
    const aimPt = cam.position.clone().addScaledVector(fwd, Z), dir = aimPt.sub(mz).normalize();
    if (SPEC.g) { const tf = Z / (SPEC.v * 1000); dir.z += 0.5 * 9810 * tf * tf / Z * (1 + SPEC.drag * tf); dir.normalize(); }
    const spread = SPEC.spreadHip + (SPEC.spreadAds - SPEC.spreadHip) * ads + bloom, u = V3(-fwd.y, fwd.x, 0).normalize(), w = V3().crossVectors(fwd, u);
    const ang = Math.random() * TAU, rr = spread * Math.sqrt(Math.random()); dir.addScaledVector(u, Math.cos(ang) * rr).addScaledVector(w, Math.sin(ang) * rr).normalize();
    const b = { p: mz.clone(), v: dir.multiplyScalar(SPEC.v * 1000), t: 0, mesh: null };
    if (K === 'blaster') { b.mesh = new THREE.Mesh(boltG, boltM); b.mesh.position.copy(mz); S.add(b.mesh); }
    bullets.push(b); hud();
  }
  function ejectCasing() {
    if (casings.length > 60) { const c = casings.shift(); S.remove(c.m); }
    pivot.updateMatrixWorld(true); const p = model.localToWorld(portL.clone());
    const m = new THREE.Mesh(brassG, brassM); m.position.copy(p); S.add(m);
    const right = V3(1, 0, 0).applyQuaternion(cam.quaternion), up = V3(0, 1, 0).applyQuaternion(cam.quaternion), backV = V3(0, 0, 1).applyQuaternion(cam.quaternion);
    const v = right.multiplyScalar(2600 + Math.random() * 900).addScaledVector(up, 1800 + Math.random() * 800).addScaledVector(backV, 300 + Math.random() * 600);
    casings.push({ m, v, w: V3((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40), rest: false, bounces: 0 });
  }
  function reload() {
    if (reloading) return;
    if (K === 'blaster') { if (heat < 1) return; reloading = 1; sHiss(); glowMats.forEach(m => m.emissive.set('#ff8a3d')); anim(SPEC.reload / 1000, t => { heat = heat * (1 - t * 0.2); }, () => { heat = 0; overheat = false; reloading = 0; glowMats.forEach(m => m.emissive.set('#29d3e0')); hud(); }); hud(); return; }
    if (ammo >= meta.cap + 1) { say('이미 가득 찼습니다'); return; }
    reloading = 1; const wasEmpty = ammo === 0, drop = (K === 'rifle' ? 190 : 140) * k, T = SPEC.reload / 1000;
    sClick(1500, 0.03, 0.4);
    anim(T, t => {
      const z = t < 0.3 ? -drop * (t / 0.3) ** 2 : t < 0.55 ? -drop * 1.6 : t < 0.8 ? -drop * (1 - (t - 0.55) / 0.25) : 0;
      groups.mag.position.z = z; magMats.forEach(m => m.opacity = t > 0.3 && t < 0.55 ? 0 : 1);
      if (K === 'rifle' && wasEmpty && t > 0.82) groups.ch.position.x = -60 * k * Math.sin((t - 0.82) / 0.18 * Math.PI);
    }, () => { groups.mag.position.z = 0; groups.ch.position.x = 0; ammo = wasEmpty ? meta.cap : meta.cap + 1; reloading = 0; if (slideLocked) { slideLocked = false; slideX = 0; } hud(); });
    setTimeout(() => sClick(1100, 0.05, 0.5), T * 800);
    if (wasEmpty) setTimeout(() => sClick(2200, 0.04, 0.6), T * 960);
    hud();
  }

  // ---------- 탄도와 충돌
  function hitPaper(hp) {
    const y = hp.y - target.position.y, z = hp.z - target.position.z;     // 표적 좌우(+Y가 왼쪽) · 상하
    if (Math.abs(y) > TMM / 2 || Math.abs(z) > TMM / 2) return false;
    const px = TPX / 2 - y * pxmm, py = TPX / 2 - z * pxmm, r = SPEC.cal / 2 * pxmm;
    if (K === 'blaster') { const g = tx.createRadialGradient(px, py, 0, px, py, r * 3); g.addColorStop(0, '#0b0b0b'); g.addColorStop(0.35, '#3a2a1a'); g.addColorStop(1, '#5a3a1a00'); tx.fillStyle = g; tx.beginPath(); tx.arc(px, py, r * 3, 0, TAU); tx.fill(); }
    else { tx.fillStyle = '#0d0d0d'; tx.beginPath(); tx.arc(px, py, r, 0, TAU); tx.fill(); tx.strokeStyle = '#9b9488'; tx.lineWidth = 1.5; tx.beginPath(); tx.arc(px, py, r + 1.5, 0, TAU); tx.stroke(); }
    tTex.needsUpdate = true; drawMini();
    const d = Math.hypot(y, z), ring = d <= 250 ? Math.max(1, 10 - Math.floor(d / 25)) : 0;
    stats.hits++; stats.score += ring; stats.pts.push([-y, z]);
    $r('last').textContent = ring ? `${ring}점 · ${Math.round(d)} mm` : `빗나감 · ${Math.round(d)} mm`;
    const hm = root.querySelector('.hm'); hm.style.opacity = 1; setTimeout(() => hm.style.opacity = 0, 160);
    hud(); return true;
  }
  function impact(p, nrm, kind) {
    if (kind === 'spark') { for (let i = 0; i < 6; i++) puff(sparkTex, p, V3((Math.random() - 0.7) * 3000, (Math.random() - 0.5) * 3000, Math.random() * 2500), 30, -20, 0.25, true); return; }
    for (let i = 0; i < 4; i++) puff(dustTex, p, nrm.clone().multiplyScalar(300 + Math.random() * 400).add(V3((Math.random() - 0.5) * 300, (Math.random() - 0.5) * 300, 200 + Math.random() * 300)), 60, 400, 0.9 + Math.random() * 0.6, false);
    if (holes.length > 300) S.remove(holes.shift());
    const h = new THREE.Mesh(holeG, holeM); h.scale.setScalar(SPEC.cal * 0.8); h.position.copy(p).addScaledVector(nrm, 2); h.lookAt(p.clone().add(nrm)); S.add(h); holes.push(h);
  }
  function stepBullets(dt) {
    const g = SPEC.g ? 9810 : 0, wa = windMS * SPEC.wind * 1000;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i], p0 = b.p.clone();
      b.v.z -= g * dt; b.v.y += wa * dt; if (SPEC.drag) b.v.multiplyScalar(Math.exp(-SPEC.drag * dt));
      const p1 = p0.clone().addScaledVector(b.v, dt); b.t += dt; let stop = false;
      const cross = X => p0.x < X && p1.x >= X ? p0.clone().lerp(p1, (X - p0.x) / (p1.x - p0.x)) : null;
      const hp = cross(TX); if (hp) hitPaper(hp);                                     // 종이는 뚫고 지나감
      for (const gg of gongs) { const c = cross(gg.piv.position.x); if (!c) continue; const cy = gg.piv.position.y, cz = gg.piv.position.z - 450;
        if (Math.hypot(c.y - cy, c.z - cz) <= 150) { gg.w += (K === 'rifle' ? 4.5 : 2.6); impact(c, V3(-1, 0, 0), 'spark'); sDing(); stats.hits++; $r('last').textContent = '징 명중'; hud(); stop = true; p1.copy(c); break; } }
      if (!stop && p1.z <= 0) { const s = p0.z / (p0.z - p1.z), c = p0.clone().lerp(p1, s); c.z = 0.5; impact(c, V3(0, 0, 1)); stop = true; }
      if (!stop && p1.x >= BACK) { const c = cross(BACK) || p1; impact(c, V3(-1, 0, 0)); stop = true; }
      if (!stop && (Math.abs(p1.y) >= HALL_W || p1.z >= CEIL - 350)) { impact(p1, V3(0, -Math.sign(p1.y), 0)); stop = true; }
      if (!stop && b.t > 4) stop = true;
      b.p.copy(p1);
      if (b.mesh) { b.mesh.position.copy(p1); b.mesh.quaternion.setFromUnitVectors(V3(0, 1, 0), tmp.copy(b.v).normalize()); }
      if (stop) { if (b.mesh) S.remove(b.mesh); bullets.splice(i, 1); }
    }
  }
  const benchTop = (x, y) => (x > 300 && x < 1000 && Math.abs(y) < 720) ? 950 : 0;
  function stepCasings(dt) {
    for (const c of casings) {
      if (c.rest) continue;
      c.v.z -= 9810 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt;
      const fl = benchTop(c.m.position.x, c.m.position.y) + SPEC.casing[0];
      if (c.m.position.z < fl) { c.m.position.z = fl; if (Math.abs(c.v.z) > 250) { if (c.bounces++ < 3) sTink(); c.v.z *= -0.32; c.v.x *= 0.55; c.v.y *= 0.55; c.w.multiplyScalar(0.6); } else { c.rest = true; c.m.rotation.x = Math.PI / 2; } }
      if (Math.abs(c.m.position.y) > 700 && c.m.position.x < 1400) { c.m.position.y = Math.sign(c.m.position.y) * 700; c.v.y *= -0.4; }
    }
  }

  // ---------- 입력
  let locked = false, lastXY = null, touchAim = null;
  const sens = () => 0.0016 * (cam.fov / 55);
  function look(dx, dy) { const s = sens(); yaw = Math.max(-0.7, Math.min(0.7, yaw - dx * s)); pitch = Math.max(-0.35, Math.min(0.35, pitch - dy * s)); lagX += dx * 0.00025; lagY += dy * 0.00025; }
  cv.addEventListener('pointerdown', e => {
    AC();
    if (e.pointerType === 'touch') { touchAim = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); return; }
    if (!locked && cv.requestPointerLock) { try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
    lastXY = [e.clientX, e.clientY];
  });
  // 버튼은 mousedown/up으로 받음 — 한 버튼을 누른 채 다른 버튼을 누르면 pointerdown이 다시 오지 않기 때문
  cv.addEventListener('mousedown', e => { AC(); if (e.button === 2) adsWant = true; else if (e.button === 0) { held = true; fire(); } });
  const mUp = e => { if (e.button === 2) adsWant = false; else if (e.button === 0) held = false; };
  addEventListener('mouseup', mUp);
  cv.addEventListener('pointermove', e => {
    if (touchAim && e.pointerId === touchAim.id) { look((e.clientX - touchAim.x) * 0.6, (e.clientY - touchAim.y) * 0.6); touchAim.x = e.clientX; touchAim.y = e.clientY; return; }
    if (locked) look(e.movementX || 0, e.movementY || 0);
    else { if (lastXY) look(e.clientX - lastXY[0], e.clientY - lastXY[1]); lastXY = [e.clientX, e.clientY]; }
  });
  const up = e => { if (touchAim && e.pointerId === touchAim.id) touchAim = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  const onLock = () => { locked = document.pointerLockElement === cv; };
  document.addEventListener('pointerlockchange', onLock);
  const keys = e => {
    e.stopImmediatePropagation();
    if (e.target && e.target.matches && e.target.matches('select,input')) { if (e.key === 'Escape') close(); return; }
    const kk = e.key.toLowerCase();
    if (e.type === 'keyup') { if (e.key === 'Shift') breath = 0; return; }
    if (e.key === 'Escape') { e.preventDefault(); if (!locked) close(); return; }
    if (kk === 'r') reload();
    else if (kk === 'b' && SPEC.auto) setMode(!autoMode);
    else if (e.key === 'Shift' && !breath && breathOut <= 0) breath = time;
    else if (kk === 'q') adsWant = !adsWant;
    else if (e.key.startsWith('Arrow')) { e.preventDefault(); const n = 6; look(e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0); }
  };
  addEventListener('keydown', keys, true); addEventListener('keyup', keys, true);
  function setMode(on) { autoMode = on; const b = $r('mode'); if (b) { b.setAttribute('aria-pressed', on); b.textContent = on ? '연발' : '단발'; } hud(); }
  setMode(false);
  root.addEventListener('change', e => {
    const n = e.target.dataset.r;
    if (n === 'dist') { dist = +e.target.value; placeTargets(); }
    if (n === 'zero') zero = +e.target.value;
    if (n === 'wind') { windMS = +e.target.value; $r('windv').textContent = `${windMS > 0 ? '→ ' : windMS < 0 ? '← ' : ''}${Math.abs(windMS)} m/s`; }
    e.target.blur();
  });
  root.addEventListener('click', e => {
    const n = e.target.dataset && e.target.dataset.r;
    if (n === 'exit') close();
    else if (n === 'snd') { sound = !sound; e.target.setAttribute('aria-pressed', sound); }
    else if (n === 'mode') setMode(!autoMode);
    else if (n === 'clr') { paintTarget(); tTex.needsUpdate = true; drawMini(); Object.assign(stats, { shots: 0, hits: 0, score: 0, pts: [] }); $r('last').textContent = '—'; holes.forEach(h => S.remove(h)); holes.length = 0; hud(); }
  });
  root.querySelector('[data-r="tfire"]').addEventListener('pointerdown', e => { e.stopPropagation(); AC(); held = true; fire(); });
  root.querySelector('[data-r="tfire"]').addEventListener('pointerup', () => held = false);
  root.querySelector('[data-r="tads"]').addEventListener('click', () => adsWant = !adsWant);
  root.querySelector('[data-r="trel"]').addEventListener('click', reload);

  // ---------- 루프
  function resize() { const w = innerWidth, h = innerHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  let raf = 0, last = performance.now(), alive = true;
  const scopeEl = root.querySelector('.scope'), xEl = root.querySelector('.x');
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    // 연발
    if (held && SPEC.auto && autoMode && time - lastShot >= 60 / SPEC.rpm) fire();
    // 정밀 조준 전환
    ads += ((adsWant && !reloading ? 1 : 0) - ads) * Math.min(1, dt * 14);
    // 반동 스프링
    for (let n = Math.ceil(dt / 0.004), h = dt / n, i = 0; i < n; i++) { // 작은 간격으로 나눠 적분해야 프레임이 느려도 튀지 않음
      rbv += (-900 * rb - 55 * rbv) * h; rb += rbv * h; rav += (-420 * ra - 34 * rav) * h; ra += rav * h; cpv += (-110 * cp - 21 * cpv) * h; cp += cpv * h; }
    bloom = Math.max(0, bloom - dt * 0.03); lagX *= Math.exp(-dt * 9); lagY *= Math.exp(-dt * 9);
    // 숨 참기: 5초 동안 흔들림이 줄고, 그 뒤로 더 흔들림
    let swayK = 1; if (breath) { const h = time - breath; if (h < 5) swayK = 0.15; else { breath = 0; breathOut = 3; } } if (breathOut > 0) { breathOut -= dt; swayK = 2.2; }
    if (K === 'blaster' && !reloading) { heat = Math.max(0, heat - dt * (overheat ? 22 : 30)); if (overheat && heat < 30) { overheat = false; say('냉각 완료'); } glowMats.forEach(m => { if (m.emissiveIntensity <= 1.5) m.emissiveIntensity = 0.4 + 1.1 * (1 - heat / 100); }); }
    const amp = (K === 'rifle' ? 0.0011 : 0.0016) * (0.35 + 0.65 * ads) * swayK;
    const sy = amp * (Math.sin(time * 1.3) * 0.7 + Math.sin(time * 2.9 + 1) * 0.3), sp = amp * (Math.sin(time * 0.9 + 2) * 0.6 + Math.sin(time * 2.3) * 0.4);
    const Y = yaw + sy, Pt = pitch + sp + cp;
    cam.position.copy(EYE); cam.lookAt(tmp.set(EYE.x + Math.cos(Pt) * Math.cos(Y), EYE.y + Math.sin(Y) * Math.cos(Pt), EYE.z + Math.sin(Pt)));
    cam.fov = 55 + (SPEC.fov - 55) * ads; cam.updateProjectionMatrix();
    // 총 자세
    pivot.position.lerpVectors(HIP, ADS, ads); pivot.position.z += rb; pivot.position.y += rb * 0.15;
    if (reloading && K !== 'blaster') { pivot.rotation.set(ra + 0.25, 0.15, 0.35); pivot.position.y -= 30; } else pivot.rotation.set(ra - lagY * 0.5 * (1 - ads), -lagX * (1 - ads * 0.7), lagX * 0.4);
    groups.slide.position.x = slideLocked ? -36 * k : slideX;
    const scoped = K === 'rifle' && meta.scope; scopeEl.style.opacity = scoped ? Math.max(0, Math.min(1, (ads - 0.45) * 4)) : 0; model.visible = !(scoped && ads > 0.6);
    xEl.style.opacity = 1 - ads;
    // 효과
    for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i]; a.t += dt; const t = Math.min(1, a.t / a.dur); a.fn(t); if (t >= 1) { anims.splice(i, 1); a.done && a.done(); } }
    for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i]; f.t += dt; const t = f.t / f.life; if (t >= 1) { S.remove(f.s); f.s.material.dispose(); fx.splice(i, 1); continue; } f.s.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(Math.exp(-dt * 2)); f.s.scale.setScalar(Math.max(1, f.size + f.grow * t)); f.s.material.opacity = f.op * (1 - t); }
    for (const g of gongs) { g.w += (-9.81 / 0.45 * Math.sin(g.a) - 0.6 * g.w) * dt; g.a += g.w * dt; g.piv.rotation.y = g.a; }
    stepBullets(dt); stepCasings(dt);
    R.render(S, cam);
  }
  raf = requestAnimationFrame(frame);
  say('클릭해서 시작 — 오른쪽 버튼으로 정밀 조준', 2600);
  function close() {
    if (!alive) return; alive = false; cancelAnimationFrame(raf);
    removeEventListener('mouseup', mUp); removeEventListener('keydown', keys, true); removeEventListener('keyup', keys, true); removeEventListener('resize', resize); document.removeEventListener('pointerlockchange', onLock);
    if (document.pointerLockElement === cv) document.exitPointerLock();
    fx.forEach(f => f.s.material.dispose());
    own.forEach(o => { try { o.dispose(); } catch (_) {} }); env.dispose(); bafM.dispose(); strip.dispose();
    R.dispose(); try { R.forceContextLoss(); } catch (_) {} root.remove(); if (ac) ac.close();
    range = null; draw();
  }
  return { close };
}

// ---------------------------------------------------------------- 구조 해석 (FEA)
const DENS = { fast: [3000, '빠르게 (약 3천 요소)'], normal: [12000, '보통 (약 1.2만 요소)'], fine: [40000, '정밀 (약 4만 요소)'] };
const DIRS = [['press', '면을 누르는 방향'], ['pull', '면에서 당기는 방향'], ['-z', '−Z (아래로)'], ['+z', '+Z (위로)'], ['-x', '−X'], ['+x', '+X'], ['-y', '−Y'], ['+y', '+Y']];
const SIM_MAXB = 8;
let sim = { open: false, body: null, with: [], fix: [], load: [], force: 1000, dir: 'press', density: 'normal', pick: null, running: false, prog: '', result: null, show: true, mode: 'vm', scale: 1, disp: null, err: '', riskPct: 50, kind: 'static', nModes: 4, modeIdx: 0, play: true, phase: 0, anim: 0, tfix: [], hin: [], tDef: 100, pDef: 10, conv: true, hc: 10, tamb: 20, tVf: 40, tIt: 40, tDen: 'normal', tThr: 0.5, tSmooth: true, th: 'none', dT: 100, tRef: 20, thermRes: null, nBk: 4, rol: [], prs: [], prDef: 1, sw: false, swDir: '-z', swG: 1, fR: 'rev', fRv: 0.1, fSurf: 'mach', fKs: 0.8, fMean: 'goodman', fN: 1e6 };
const TH_LOADS = [['none', '없음'], ['dt', '고르게 온도 변화 ΔT'], ['field', '열 해석 결과 온도']];
const simBody = () => findBody(sim.body);
// 함께 해석하는 바디들 (첫째 = 기준 바디). 붙어 있는 바디는 맞닿은 면이 붙은 것(용접·접착)으로 계산
function simBodies() {
  const b = simBody(); if (!b) return [];
  const out = [b];
  for (const id of sim.with) { const x = findBody(id); if (x && !isHole(x) && !out.includes(x) && out.length < SIM_MAXB) out.push(x); }
  return out;
}
const simMatKey = b => (state.props[b.id] && state.props[b.id].mat && MECH[state.props[b.id].mat]) ? state.props[b.id].mat : 'steel';
const simNoMech = b => !!(state.props[b.id] && state.props[b.id].mat && !MECH[state.props[b.id].mat]);
const fcBody = fc => findBody(fc.bid) || simBody();
const simFace = (fc, bid) => { const a = fc.map(v => +(+v).toFixed(5)); a.bid = bid; return a; };
function openSim() {
  if (wireUI.open) closeWires();
  if (editing) cancelEdit(false); if (placing) endPlace(); measureOff();
  const cand = bodies.filter(b => !isHole(b));
  if (!cand.length) { flash('해석할 바디가 없습니다'); return; }
  // 여러 바디를 골라 두었으면 모두 함께 해석
  const picked = [...selSet].filter(id => cand.some(b => b.id === id));
  const id = picked.length > 1 ? picked[0] : (selBody && cand.some(b => b.id === selBody)) ? selBody : cand[cand.length - 1].id;
  const withIds = picked.length > 1 ? picked.slice(1, SIM_MAXB) : (sim.body === id ? sim.with : []);
  if (sim.body !== id || JSON.stringify(withIds) !== JSON.stringify(sim.with)) { sim.fix = []; sim.rol = []; sim.load = []; sim.prs = []; sim.tfix = []; sim.hin = []; sim.result = null; }
  sim.body = id; sim.with = withIds; sim.open = true; sim.pick = simFirstPick(); sim.err = '';
  if (view.explode > 0) view.explode = 0;
  selectOnly(null); syncSimButton(); rebuildScene(); renderPanel();
}
// 해석 종류마다 처음 고를 면: 정적 = 고정 → 하중, 고유 진동수 = 고정, 열 = 고정 온도 → 열 입력(대류가 꺼져 있으면 고정 온도 먼저)
function simFirstPick() {
  if (sim.kind === 'thermal') return sim.tfix.length || sim.hin.length ? null : 'tfix';
  if (sim.kind === 'modal') return sim.fix.length || sim.rol.length ? null : 'fix';
  if (sim.kind === 'topo') return sim.fix.length ? (sim.load.length ? null : 'load') : 'fix';
  return sim.fix.length || sim.rol.length ? (simLoaded() ? null : 'load') : 'fix';
}
// 정적·좌굴: 하중이 하나라도 있는지 (힘·압력·자중·열팽창)
const simLoaded = () => !!(sim.load.length || sim.prs.length || sim.sw || sim.th !== 'none');
const simKindOf = r => r.topo ? 'topo' : r.thermal ? 'thermal' : r.buckle ? 'buckle' : r.modal ? 'modal' : 'static';
const simKindSegs = () => `<div class="segs fit" role="group" aria-label="해석 종류" style="margin-bottom:10px">${[['static', '정적 응력'], ['modal', '고유 진동수'], ['buckle', '좌굴'], ['thermal', '열'], ['topo', '위상 최적화']].map(([k, l]) => `<button data-simkind="${k}" aria-pressed="${sim.kind === k}">${l}</button>`).join('')}</div>`;
function closeSim() { cancelSolve(); stopModeAnim(); sim.open = false; sim.pick = null; sim.running = false; syncSimButton(); rebuildScene(); renderPanel(); }
function syncSimButton() { document.querySelectorAll('[data-cmd3d="sim"]').forEach(b => b.setAttribute('aria-pressed', sim.open)); }
function simInvalidate() { sim.result = null; if (sim.disp) { for (const g of sim.disp.values()) g.dispose(); sim.disp = null; } }
// 바디 구성이 바뀌면 빠진 바디의 고정·하중 면을 지움
function simSetBodies(id, withIds) {
  sim.body = id; sim.with = withIds.filter(x => x !== id).slice(0, SIM_MAXB - 1);
  const keep = new Set(simBodies().map(b => b.id)), ok = fc => keep.has(fcBody(fc) && fcBody(fc).id);
  sim.fix = sim.fix.filter(ok); sim.rol = sim.rol.filter(ok); sim.prs = sim.prs.filter(ok); sim.load = sim.load.filter(ok); sim.tfix = sim.tfix.filter(ok); sim.hin = sim.hin.filter(ok); simInvalidate();
}
function simPick() {
  const list0 = simBodies(); if (!list0.length) return;
  const ids = new Set(list0.map(b => b.id)), meshes = gBodies.children.filter(o => ids.has(o.userData.bid));
  const hit = ray.intersectObjects(meshes, false)[0]; if (!hit) return;
  const b = findBody(hit.object.userData.bid); if (!b) return;
  const n = hit.face.normal.clone().normalize(), p = hit.point.clone().sub(hit.object.position), sc = geomScale(b.geom), tp = Math.max(0.01, sc * 1e-4);
  const same = fc => { if (fcBody(fc) !== b) return false; const o = faceOf(fc); return o.n.dot(n) > 0.9999 && Math.abs(o.n.dot(V3().subVectors(p, o.p))) < tp; };
  // 같은 묶음의 다른 목록에 이미 든 면이면 그쪽에서 빼고 옮김
  const grp = [['fix', 'rol', 'load', 'prs'], ['tfix', 'hin']].find(g => g.includes(sim.pick)); if (!grp) return;
  const list = sim[sim.pick], others = grp.filter(k => k !== sim.pick).map(k => sim[k]);
  const at = list.findIndex(same);
  if (at >= 0) list.splice(at, 1);
  else {
    const patch = facePatch(b.geom, [p.x, p.y, p.z, n.x, n.y, n.z], sc);
    let area = 0; for (let i = 0; i < patch.length; i += 9) area += new THREE.Triangle(V3(...patch.slice(i, i + 3)), V3(...patch.slice(i + 3, i + 6)), V3(...patch.slice(i + 6, i + 9))).getArea();
    if (area < massProps(b.geom).A * 0.003) { flash('곡면이나 너무 작은 면은 고를 수 없습니다 — 평평한 면을 고르세요'); return; }
    if (sim.pick === 'rol' && rolAxis(n) < 0) { flash(ROL_MSG); return; }
    for (const o of others) { const oi = o.findIndex(same); if (oi >= 0) o.splice(oi, 1); }
    const fc = simFace([p.x, p.y, p.z, n.x, n.y, n.z], b.id); if (sim.pick === 'tfix') fc.v = +sim.tDef; else if (sim.pick === 'hin') fc.v = +sim.pDef; else if (sim.pick === 'prs') fc.v = +sim.prDef;
    list.push(fc);
  }
  simInvalidate(); rebuildScene(); renderPanel();
}
// 롤러가 막는 축 (면 법선이 X·Y·Z축과 나란할 때만 0·1·2, 아니면 −1)
const rolAxis = n => [n.x, n.y, n.z].findIndex(v => Math.abs(v) > 0.9999);
const ROL_MSG = '롤러면은 X·Y·Z축에 수직인 평평한 면만 고를 수 있습니다';
const SUP_COL = { fix: '#3d72c8', rol: '#1a9a8a', load: '#e07b24', prs: '#9a4fc0', sw: '#5b6b7a' };
const GRAV = 9.80665; // m/s²
const SW_DIRS = DIRS.slice(2);
function loadDir(fc, dir = sim.dir) {
  const n = faceOf(fc).n;
  switch (dir) { case 'press': return n.clone().negate(); case 'pull': return n.clone(); case '-z': return V3(0, 0, -1); case '+z': return V3(0, 0, 1); case '-x': return V3(-1, 0, 0); case '+x': return V3(1, 0, 0); case '-y': return V3(0, -1, 0); case '+y': return V3(0, 1, 0); }
  return V3(0, 0, -1);
}
function simSize() { const bb = new THREE.Box3(); for (const b of simBodies()) { b.geom.computeBoundingBox(); bb.union(b.geom.boundingBox); } return bb.isEmpty() ? 1 : bb.getSize(V3()).length(); }
function simOverlays() {
  const list0 = simBodies(); if (!list0.length) return;
  const size = sim.result ? sim.result.size : simSize();
  const showFaces = !(sim.result && sim.show);
  for (const [list, col] of (sim.kind === 'thermal' ? [[sim.tfix, TH_COL.tfix], [sim.hin, TH_COL.hin]] : sim.kind === 'modal' ? [[sim.fix, SUP_COL.fix], [sim.rol, SUP_COL.rol]] : sim.kind === 'topo' ? [[sim.fix, SUP_COL.fix], [sim.load, SUP_COL.load]] : [[sim.fix, SUP_COL.fix], [sim.rol, SUP_COL.rol], [sim.load, SUP_COL.load], [sim.prs, SUP_COL.prs]])) for (const fc of list) {
    const b = fcBody(fc); if (!b) continue;
    const pos = facePatch(b.geom, fc, geomScale(b.geom)); if (!pos.length) continue;
    if (showFaces) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = 6; gBodies.add(m); }
    if (list === sim.load || list === sim.prs) {
      const c = V3(); let w = 0; for (let i = 0; i < pos.length; i += 9) { const t = new THREE.Triangle(V3(...pos.slice(i, i + 3)), V3(...pos.slice(i + 3, i + 6)), V3(...pos.slice(i + 6, i + 9))), a = t.getArea(); c.addScaledVector(t.getMidpoint(V3()), a); w += a; }
      if (w) c.multiplyScalar(1 / w);
      const d = list === sim.prs ? loadDir(fc, fc.v < 0 ? 'pull' : 'press') : loadDir(fc), L = size * 0.18, from = c.clone().addScaledVector(d, -L);
      const ar = new THREE.ArrowHelper(d, from, L, col, L * 0.28, L * 0.16); ar.traverse(o => { if (o.material) { o.material.depthTest = false; o.renderOrder = 9; } }); gBodies.add(ar);
    }
  }
  if (sim.sw && (sim.kind === 'static' || sim.kind === 'buckle')) { // 자중 방향: 바디들 가운데에 화살표
    const bb = new THREE.Box3(); for (const b of list0) { b.geom.computeBoundingBox(); bb.union(b.geom.boundingBox); }
    const L = size * 0.24, d = loadDir([0, 0, 0, 0, 0, 1], sim.swDir), ar = new THREE.ArrowHelper(d, bb.getCenter(V3()).addScaledVector(d, -L / 2), L, SUP_COL.sw, L * 0.28, L * 0.16);
    ar.traverse(o => { if (o.material) { o.material.depthTest = false; o.renderOrder = 9; } }); ar.userData.sw = true; gBodies.add(ar);
  }
  if (sim.result && sim.result.topo && sim.show && sim.disp && sim.disp.get('topo')) {
    const m = new THREE.Mesh(sim.disp.get('topo'), new THREE.MeshStandardMaterial({ color: TOPO_COL, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, clippingPlanes: view.section ? [clipPlane] : [] }));
    m.userData = { keepGeom: true }; gBodies.add(m);
  }
  if (sim.result && sim.result.hot && sim.show) {
    const r = sim.result;
    r.hot.forEach((h, i) => {
      const u = V3(r.R.U[3 * h.id], r.R.U[3 * h.id + 1], r.R.U[3 * h.id + 2]), p = h.p.clone().addScaledVector(u, sim.scale);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(i + 1, sfColor(h.sf)), depthTest: false, transparent: true }));
      sp.position.copy(p); const k = r.size * 0.045; sp.scale.set(k, k, k); sp.renderOrder = 12; gBodies.add(sp);
    });
  }
  if (sim.result && sim.result.fixedN && sim.show) {
    const G = sim.result.G;
    for (const [ids, col] of [[sim.result.fixedN, SUP_COL.fix], [sim.result.rolN || [], SUP_COL.rol]]) {
      if (!ids.length) continue;
      const pts = []; for (const id of ids) { const q = nodePos(G, id); pts.push(q.x, q.y, q.z); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.6 })); m.renderOrder = 8; gBodies.add(m);
    }
  }
}
// ---- 피로 수명 (정적 결과의 후처리 — 다시 풀지 않음)
const FAT_R = [['rev', '양쪽으로 똑같이 (R = −1)'], ['zero', '0 ↔ 최대 (R = 0)'], ['custom', '하중비 직접 입력']];
const FAT_SURF = [['polish', '연마', 1], ['mach', '기계 가공', 0.9], ['hot', '열간 압연', 0.75], ['forge', '단조·주조 그대로', 0.65], ['custom', '계수 직접 입력', 0]];
const FAT_MEAN = [['goodman', '굿맨 (Goodman)'], ['gerber', '거버 (Gerber)'], ['none', '보정 안 함']];
const fatR = () => sim.fR === 'rev' ? -1 : sim.fR === 'zero' ? 0 : sim.fRv;
const fatKs = () => sim.fSurf === 'custom' ? sim.fKs : FAT_SURF.find(x => x[0] === sim.fSurf)[2];
const fatOf = (key, S) => { const C = fatCurve(key, fatKs()); return C && Object.assign(fatEval(C, S, fatR(), sim.fMean, sim.fN), { C }); };
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹', sup = e => String(e).split('').map(c => c === '-' ? '⁻' : SUPS[+c]).join('');
// 반복 수: 언어와 상관없는 꼴 (∞ · < 10³ · 2.35×10⁵ · > 10¹⁰)
function fmtLife(N) {
  if (N === Infinity) return '∞'; if (N < 1e3) return '< 10³'; if (N > FAT_MAX) return `> 10${sup(Math.log10(FAT_MAX))}`;
  if (N < 1e4) return String(Math.round(N));
  let e = Math.floor(Math.log10(N)), m = +(N / 10 ** e).toPrecision(3); if (m >= 10) { m /= 10; e++; }
  return `${m === 1 ? '' : m + '×'}10${sup(e)}`;
}
// 수명 색: 10³ 이하 빨강 → 10⁷ 이상 파랑, 피로 한도 아래(무한)는 회색
const lifeT = N => Math.max(0, Math.min(1, (7 - Math.log10(Math.max(1, N))) / 4));
function fatHTML(r) {
  const rows = r.parts.map(p => ({ p, f: fatOf(p.mat, p.maxVm) })), ok = rows.filter(x => x.f), w = ok.reduce((a, x) => !a || x.f.n < a.f.n ? x : a, null), multi = rows.length > 1;
  let h = `<section><h2>피로 수명 (추정)</h2><div class="fields">
    <label for="ftR">하중 되풀이</label><select id="ftR">${opts(FAT_R, sim.fR)}</select>
    ${sim.fR === 'custom' ? `<label for="ftRv">하중비 R</label><input id="ftRv" value="${esc(String(sim.fRv))}">` : ''}
    <label for="ftS">표면 상태</label><select id="ftS">${opts(FAT_SURF.map(x => [x[0], x[2] ? `${x[1]} (×${x[2]})` : x[1]]), sim.fSurf)}</select>
    ${sim.fSurf === 'custom' ? `<label for="ftKs">표면 계수</label><input id="ftKs" value="${esc(String(sim.fKs))}">` : ''}
    <label for="ftM">평균 응력</label><select id="ftM">${opts(FAT_MEAN, sim.fMean)}</select>
    <label for="ftN">목표 반복 수</label><input id="ftN" value="${esc(String(sim.fN))}"></div>`;
  if (!w) return h + `<p class="hint" style="margin-top:8px">이 재질(유리·고무)은 S-N 곡선으로 수명을 어림할 수 없습니다.</p></section>`;
  const f = w.f, C = f.C, col = v => v < 1 ? 'var(--c1)' : v < 1.5 ? 'var(--c2)' : 'var(--c3)', nTxt = v => v >= 100 ? '100 이상' : fmt(v);
  const verdict = f.life < 1e3 ? '아주 짧음' : f.n < 1 ? '목표보다 짧음' : f.n < 1.5 ? '목표는 넘지만 여유가 적음' : f.life === Infinity ? '피로 한도 아래' : '목표보다 김';
  h += `<dl class="info" style="margin-top:10px"><dt>예상 수명 (반복 수)</dt><dd style="color:${col(f.n)};font-weight:600"><span id="ftLife">${fmtLife(f.life)}</span> · ${verdict}</dd>
    <dt>목표에서 피로 안전율</dt><dd style="color:${col(f.n)};font-weight:600">${nTxt(f.n)}</dd>
    <dt>응력 진폭 / 평균</dt><dd>${fmt(f.sa)} / ${fmt(f.sm)} MPa</dd>
    <dt>보정한 진폭</dt><dd>${isFinite(f.sar) ? fmt(f.sar) + ' MPa' : '∞'}</dd>
    <dt>목표에서 견디는 진폭</dt><dd>${fmt(C.strength(sim.fN))} MPa</dd></dl>`;
  if (multi) h += `<div class="cfgwrap" style="margin-top:10px"><table class="xtable"><thead><tr><th>바디</th><th>예상 수명</th><th>피로 안전율</th></tr></thead><tbody>${rows.map(x =>
    `<tr${x === w ? ' style="font-weight:600"' : ''}><td translate="no">${esc(x.p.name)}</td><td class="n" style="white-space:nowrap">${x.f ? fmtLife(x.f.life) : '—'}</td><td class="n"${x.f ? ` style="color:${col(x.f.n)}"` : ''}>${x.f ? nTxt(x.f.n) : '—'}</td></tr>`).join('')}</tbody></table></div>${ok.length < rows.length ? '<p class="hint" style="margin-top:6px">— 표시한 바디의 재질(유리·고무)은 수명을 어림하지 않습니다.</p>' : ''}`;
  if (f.life < 1e3) h += `<p class="dlg-err">수명이 10³회보다 짧은 곳은 재료가 되풀이해 소성 변형하는 영역(저주기 피로)이라 이 방식으로 숫자를 낼 수 없습니다 — 응력을 먼저 낮추세요.</p>`;
  if (w.p.sf < 1) h += `<p class="dlg-err">최대 응력이 항복강도를 넘습니다 — 첫 하중에서 영구 변형이 생기므로 피로 수명보다 항복을 먼저 해결하세요.</p>`;
  return h + `<p class="hint" style="margin-top:8px">지금 건 하중이 가장 큰 순간의 응력이라고 보고, 가장 약한 곳의 등가 응력을 재질 S-N 곡선(σa = ${fmt(C.sf)}·(2N)^${C.b.toFixed(4)}, 인장강도 ${C.su} MPa${C.lim ? `, 피로 한도 ${fmt(C.se)} MPa` : ''})에 맞춘 값입니다. 피로 안전율은 하중을 몇 배로 키워도 목표 반복 수를 견디는지입니다.</p>
    <p class="hint" style="margin-top:6px">대표값으로 구한 추정입니다. 실제 수명은 같은 조건에서도 몇 배씩 흩어지고 용접부·부식·온도·크기는 반영하지 않습니다. 압축도 인장처럼 봅니다(안전 쪽). 피로에 중요한 부품은 시험으로 확인하세요.</p></section>`;
}
// 격자·조건 → 정적 풀이 입력 (화면 해석과 cad.stress가 같이 씀). fix·load = 면 목록, o = {force, dir, th:'none'|'dt'|'field', dT, tRef, field:{G, T, map}}
// 열팽창: 격자 절점마다 ΔT(고르게 = dT, 열 해석 결과 = 그 절점 위치의 온도 − 기준 온도)와 재질마다 선팽창 계수 α
// o.rol = 롤러면 목록, o.prs = 압력면 목록(.v = MPa, + = 면을 누름), o.sw = {dir, g} 자중(g = 중력의 몇 배)
// 롤러면 절점: 면 법선 축의 변위만 0 → [격자 절점 × 3 + 축]
function rollerDofs(rol, nodesOf) {
  const out = new Set();
  for (const fc of rol) {
    const ax = rolAxis(faceOf(fc).n); if (ax < 0) throw new Error(ROL_MSG);
    const ids = nodesOf(fc); if (!ids.length) throw new Error('롤러면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
    for (const id of ids) out.add(3 * id + ax);
  }
  return [...out];
}
// 스크립트: roller·pressure·gravity 값 읽기 → {rol, prs, sw}
function simOptions(fn, o, list) {
  const rows = (v, nm, k) => (v == null ? [] : (Array.isArray(v) && !Array.isArray(v[0]) ? [v] : v)).map((q, i) => {
    const a = [].concat(q).map(Number); if (a.length < k || a.slice(0, k).some(x => !isFinite(x)) || !Math.hypot(a[3], a[4], a[5])) throw new Error(`${fn}: ${nm} ${i + 1}은(는) ${k === 7 ? '[x,y,z,nx,ny,nz,MPa]' : '[x,y,z,nx,ny,nz]'} 형식이어야 합니다`);
    const b = list.find(x => facePatch(x.geom, a.slice(0, 6), geomScale(x.geom)).length); if (!b) throw new Error(`${fn}: ${nm} ${i + 1}이(가) 바디의 평평한 면 위에 있지 않습니다`);
    const fc = simFace(a.slice(0, 6), b.id); if (k === 7) { if (!a[6]) throw new Error(`${fn}: 압력은 0이 아닌 수여야 합니다`); fc.v = a[6]; } return fc;
  });
  const rol = rows(o.roller, '롤러면', 6), prs = rows(o.pressure, '압력면', 7); let sw = null;
  if (rol.some(fc => rolAxis(faceOf(fc).n) < 0)) throw new Error(`${fn}: ${ROL_MSG}`);
  if (o.gravity) {
    const g = o.gravity === true ? {} : typeof o.gravity === 'object' ? o.gravity : { dir: o.gravity }, dir = g.dir == null ? '-z' : String(g.dir), k = g.g == null ? 1 : +exprValue(g.g);
    if (!SW_DIRS.some(d => d[0] === dir)) throw new Error(`${fn}: gravity 방향은 ${SW_DIRS.map(d => "'" + d[0] + "'").join('·')} 가운데 하나입니다`);
    if (!(k > 0 && k <= 1e4)) throw new Error(`${fn}: 가속도는 0보다 커야 합니다 (보통 1 g)`);
    sw = { dir, g: k };
  }
  return { rol, prs, sw };
}
const extOut = e => { const rd = v => +(+v).toPrecision(6), o = {}; if (e.prs.length) o.pressure = e.prs.map(q => rd(q.F)); if (e.sw) o.weight = rd(e.sw.W); return o; };
// 덩어리마다 붙잡혀 있는지: 고정 절점이 있거나, 롤러가 X·Y·Z 세 방향을 모두 막아야 함 (면 세 개면 회전도 막힘)
function checkHeld(G, list, fixSet, rol, all) {
  if (!all && !rol.length) return;
  const rm = new Map(); for (const q of rol) { const id = Math.floor(q / 3); rm.set(id, (rm.get(id) || 0) | (1 << (q % 3))); }
  for (const grp of voxelGroups(G)) {
    let ax = 0, ok = false;
    for (const c of grp.cells) { for (const id of cellNodes(G, c)) { if (fixSet.has(id)) { ok = true; break; } ax |= rm.get(id) || 0; } if (ok || ax === 7) break; }
    if (ok || ax === 7) continue;
    const names = [...grp.bodies].map(i => list[i].name).join(', ');
    if (ax) throw new Error(`롤러면만으로는 막히지 않는 방향이 있어 미끄러집니다 — 고정면을 고르거나 그 방향을 막는 롤러면을 더하세요 (${names}: ${['X', 'Y', 'Z'].filter((_, i) => !(ax >> i & 1)).join('·')})`);
    throw new Error(list.length > 1 ? `${names}이(가) 고정면과 이어져 있지 않습니다 — 다른 바디와 맞닿게 옮기거나, 그 바디에도 고정면을 고르세요` : '바디에 고정면과 이어지지 않은(떠 있는) 부분이 있습니다 — 그 부분에도 고정면을 고르거나 격자를 더 촘촘하게 해 보세요');
  }
}
const patchArea = pos => { let a = 0; for (let i = 0; i < pos.length; i += 9) a += new THREE.Triangle(V3(pos[i], pos[i + 1], pos[i + 2]), V3(pos[i + 3], pos[i + 4], pos[i + 5]), V3(pos[i + 6], pos[i + 7], pos[i + 8])).getArea(); return a; };
function staticInput(list, fix, load, o, target) {
  const keys = list.map(simMatKey), Ms = keys.map(k => MECH[k]);
  const G = voxelizeMulti(list.map(x => x.geom), target);
  if (G.count < 8) throw new Error('바디가 너무 작거나 얇아 격자를 만들 수 없습니다');
  list.forEach((x, i) => { if (!G.counts[i]) throw new Error(`${x.name}이(가) 너무 얇거나 다른 바디와 완전히 겹쳐 격자에 잡히지 않습니다 — 격자를 더 촘촘하게 해 보세요`); });
  const used = usedNodes(G);
  const nodesOf = fc => { const x = fcBody(fc); return nodesOnPatch(G, used, facePatch(x.geom, fc, geomScale(x.geom)), faceOf(fc)); };
  const fixed = [...new Set(fix.flatMap(nodesOf))];
  const perFace = load.map(fc => ({ ids: nodesOf(fc), d: loadDir(fc, o.dir) }));
  const fixSet = new Set(fixed), loadNodes = [], dirs = [];
  for (const f of perFace) for (const id of f.ids) if (!fixSet.has(id) && !loadNodes.includes(id)) { loadNodes.push(id); dirs.push(f.d); }
  const rol = rollerDofs(o.rol || [], nodesOf), prs = o.prs || [];
  if (!fixed.length && (fix.length || !rol.length)) throw new Error('고정면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
  if (load.length && !loadNodes.length) throw new Error('하중면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
  // 덩어리마다 붙잡혀 있어야 풀림 (떨어져 떠 있는 바디는 그냥 날아감)
  checkHeld(G, list, fixSet, rol, list.length > 1);
  // 힘은 절점이 맡는 면적에 비례해 나눔 (모서리·꼭짓점 절점에 힘이 몰리지 않게)
  const wts = loadNodes.map(id => Math.max(1, nodeWeight(G, id))), wsum = wts.reduce((a, b) => a + b, 0), loadVec = new Float64Array(loadNodes.length * 3);
  dirs.forEach((d, i) => { const Fn = +o.force * wts[i] / wsum; loadVec[3 * i] = d.x * Fn; loadVec[3 * i + 1] = d.y * Fn; loadVec[3 * i + 2] = d.z * Fn; });
  const inp = { nx: G.nx, ny: G.ny, nz: G.nz, hx: G.hx, hy: G.hy, hz: G.hz, solid: G.solid, mat: G.mat, Es: Ms.map(M => M.E), nus: Ms.map(M => M.nu), sys: Ms.map(M => M.sy),
    fixed: Int32Array.from(fixed), loadNodes: Int32Array.from(loadNodes), loadVec };
  if (rol.length) inp.rol = Int32Array.from(rol);
  // 압력: 면 넓이 × 압력을 면에 수직으로 (고정 절점 몫은 받침이 바로 받음)
  const ext = { F: load.length ? +o.force : 0, prs: [], sw: null }, pN = [], pV = [];
  for (const fc of prs) {
    const pos = facePatch(fcBody(fc).geom, fc, geomScale(fcBody(fc).geom)), ids = nodesOf(fc), n = faceOf(fc).n, F = fc.v * patchArea(pos);
    if (!ids.length) throw new Error('압력면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
    for (const [id, w] of patchShare(G, ids, n)) { pN.push(id); pV.push(-n.x * F * w, -n.y * F * w, -n.z * F * w); }
    ext.prs.push({ p: fc.v, F });
  }
  if (pN.length) { inp.loadNodes = Int32Array.from([...loadNodes, ...pN]); inp.loadVec = Float64Array.from([...loadVec, ...pV]); }
  // 자중: 바디의 실제 부피 × 밀도 × g를 그 바디 칸들에 고르게 (격자 부피가 실제와 조금 달라도 무게는 정확)
  if (o.sw) {
    const d = loadDir([0, 0, 0, 0, 0, 1], o.sw.dir), W = list.map(x => Math.abs(massProps(x.geom).V) * simRho(x) * 1e-6 * GRAV * o.sw.g);
    inp.bf = new Float64Array(3 * list.length); W.forEach((w, i) => { for (let q = 0; q < 3; q++) inp.bf[3 * i + q] = d.getComponent(q) * w / G.counts[i]; });
    ext.sw = { dir: o.sw.dir, g: o.sw.g, W: W.reduce((a, b) => a + b, 0) };
  }
  const hotN = pN.length ? [...new Set([...loadNodes, ...pN])] : loadNodes, rolN = [...new Set(rol.map(q => Math.floor(q / 3)))];
  let th = null;
  if (o.th === 'dt' || o.th === 'field') {
    inp.als = Ms.map(M => M.a || 0);
    if (o.th === 'dt') { inp.dTu = +o.dT; th = { kind: 'dt', dT: +o.dT, lo: +o.dT, hi: +o.dT }; }
    else {
      const F = o.field; if (!F) throw new Error('열 해석 결과가 없습니다');
      const dTn = new Float32Array(used.length), ref = +o.tRef; let lo = Infinity, hi = -Infinity, miss = 0;
      for (let g = 0; g < used.length; g++) {
        if (!used[g]) continue; let v = sampleScalar(F.G, F.T, F.map, nodePos(G, g));
        if (v == null) { miss++; v = ref; } dTn[g] = v - ref; lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
      inp.dTn = dTn; th = { kind: 'field', ref, lo, hi, miss };
    }
  }
  return { inp, G, fixed, loadNodes: hotN, keys, Ms, th, ext, rolN };
}
// 지금 바디 구성과 같은 바디·형상으로 구한 열 해석 결과 (없으면 null)
function thermFor(list) {
  const t = sim.thermRes; if (!t || t.ids.length !== list.length) return null;
  return list.every((x, i) => x.id === t.ids[i] && x.geom === t.geoms[i]) ? t : null;
}
// 화면에서 고른 롤러·압력·자중
const simExtra = () => ({ rol: sim.rol, prs: sim.prs, sw: sim.sw ? { dir: sim.swDir, g: +sim.swG } : null });
async function runSim() {
  if (sim.kind === 'modal') return runModal();
  if (sim.kind === 'buckle') return runBuckle();
  if (sim.kind === 'thermal') return runThermal();
  if (sim.kind === 'topo') return runTopo();
  const list = simBodies(), b = list[0]; if (!b || sim.running) return;
  sim.err = '';
  if (!sim.fix.length && !sim.rol.length) { sim.err = '고정면이나 롤러면을 하나 이상 고르세요 — 붙잡는 면이 없으면 물체가 그냥 날아가 버려 계산할 수 없습니다'; renderPanel(); return; }
  if (!simLoaded()) { sim.err = '하중이 없습니다 — 하중면이나 압력면을 고르거나, 자중 또는 열팽창을 켜세요'; renderPanel(); return; }
  if (sim.load.length && !(+sim.force > 0)) { sim.err = '힘은 0보다 커야 합니다'; renderPanel(); return; }
  if (sim.th === 'dt' && !(isFinite(+sim.dT) && +sim.dT !== 0)) { sim.err = '온도 변화 ΔT는 0이 아닌 수여야 합니다'; renderPanel(); return; }
  const keys = list.map(simMatKey), Ms = keys.map(k => MECH[k]);
  const field = sim.th === 'field' ? thermFor(list) : null;
  if (sim.th === 'field' && !field) { sim.err = '열 해석 결과가 없습니다 — 같은 바디로 "열" 해석을 먼저 실행하세요 (결과는 바디 형상이 바뀌면 지워집니다)'; renderPanel(); return; }
  sim.running = true; sim.prog = '격자를 만드는 중…'; simInvalidate(); renderPanel(); rebuildScene();
  await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now();
  try {
    const { inp, G, fixed, loadNodes, th, ext, rolN } = staticInput(list, sim.fix, sim.load, { force: +sim.force, dir: sim.dir, th: sim.th, dT: sim.dT, tRef: sim.tRef, field, ...simExtra() }, DENS[sim.density][0]);
    sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개`; updSimProg();
    const R = await solve(inp,
      (it, res) => { sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개 · 반복 ${it} · 잔차 ${res.toExponential(1)}`; updSimProg(); });
    if (!sim.open || simBody() !== b || simBodies().length !== list.length) { sim.running = false; return; }
    // 바디마다 표면 꼭짓점별 응력(그 바디 재질 쪽 값)·변위 — 한 번만 계산해 두고 배율만 바꿔 다시 그림
    const h0 = Math.max(G.hx, G.hy, G.hz) * 0.9, cap = Math.max(60000, 600000 / list.length);
    const parts = list.map((x, k) => {
      const a = subdivide(x.geom.attributes.position.array, h0, cap), nv = a.length / 3, vVm = new Float32Array(nv), vR = new Float32Array(nv), vU = new Float32Array(nv * 3); let maxS = 0;
      for (let i = 0; i < nv; i++) { const q = sampleField(G, R, V3(a[3 * i], a[3 * i + 1], a[3 * i + 2]), k); if (!q) continue; vVm[i] = q.vm; vR[i] = q.vm / Ms[k].sy; vU[3 * i] = q.u.x; vU[3 * i + 1] = q.u.y; vU[3 * i + 2] = q.u.z; if (q.vm > maxS) maxS = q.vm; }
      const mx = Math.max(R.maxK[k], 0);
      return { bid: x.id, name: x.name, geom: x.geom, surf: a, vVm, vR, vU, maxS, mat: keys[k], M: Ms[k], maxVm: mx, sf: Ms[k].sy / Math.max(1e-12, mx), cells: G.counts[k], rho: ext.sw ? simRho(x) : null };
    });
    const size = simSize(), auto = R.maxU > 0 ? niceScale(size * 0.06 / R.maxU) : 1, maxS = Math.max(...parts.map(p => p.maxS));
    const hot = findHotspots(G, R, fixed, loadNodes, Ms.map(M => M.sy), list);
    const worst = parts.reduce((a, p) => p.sf < a.sf ? p : a, parts[0]);
    sim.result = { G, R, parts, size, maxS, mat: keys[0], M: Ms[0], worst, sf: 1 / Math.max(1e-12, R.maxR), F: ext.F, time: performance.now() - t0, fixedN: fixed, rolN, nLoad: loadNodes.length, auto, hot, th, ext };
    sim.scale = auto; sim.running = false; buildSimGeom();
    const bad = hot.filter(h => h.sf < 2).length;
    flash(`해석 완료${th ? ' (열팽창 포함)' : ''} — 최대 응력 ${fmt(R.maxVm)} MPa, 최대 변위 ${fmtSmall(R.maxU)} mm${parts.length > 1 ? ` · 가장 약한 바디의 안전율 ${worst.sf >= 100 ? '100+' : fmt(worst.sf)}` : ''}${bad ? ` · 무리가 가는 부분 ${bad}곳` : ''}`);
  } catch (err) { sim.running = false; sim.err = '해석하지 못했습니다: ' + (err && err.message || err); }
  rebuildScene(); renderPanel();
}
// ---------------------------------------------------------------- 고유 진동수 (모드) 해석
const MODE_MAX = 8;
const simRho = b => matOfP(state.props[b.id])[2]; // g/cm³ (직접 입력 밀도도)
const fmtHz = v => String(+(+v).toPrecision(5));
const fmtKg = t => { const g = t * 1e6; return g >= 1000 ? `${+(g / 1000).toPrecision(4)} kg` : `${+g.toPrecision(4)} g`; };
// 격자·고정 절점·재질 → 풀이 입력 (화면 해석과 cad.modes가 같이 씀). list = 바디들, fix = 고정면 목록
function modalInput(list, fix, target, n, rolF = []) {
  const G = voxelizeMulti(list.map(x => x.geom), target);
  if (G.count < 8) throw new Error('바디가 너무 작거나 얇아 격자를 만들 수 없습니다');
  list.forEach((x, i) => { if (!G.counts[i]) throw new Error(`${x.name}이(가) 너무 얇거나 다른 바디와 완전히 겹쳐 격자에 잡히지 않습니다 — 격자를 더 촘촘하게 해 보세요`); });
  const used = usedNodes(G);
  const nodesOf = fc => { const x = fcBody(fc); return nodesOnPatch(G, used, facePatch(x.geom, fc, geomScale(x.geom)), faceOf(fc)); };
  const fixed = [...new Set(fix.flatMap(nodesOf))], rol = rollerDofs(rolF, nodesOf);
  if (!fixed.length && (fix.length || !rol.length)) throw new Error('고정면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
  checkHeld(G, list, new Set(fixed), rol, true);
  const keys = list.map(simMatKey), Ms = keys.map(k => MECH[k]);
  const inp = { modal: true, nx: G.nx, ny: G.ny, nz: G.nz, hx: G.hx, hy: G.hy, hz: G.hz, solid: G.solid, mat: G.mat, Es: Ms.map(M => M.E), nus: Ms.map(M => M.nu),
    rhos: list.map(x => simRho(x) * 1e-9), fixed: Int32Array.from(fixed), nModes: Math.max(1, Math.min(MODE_MAX, n | 0 || 4)) };
  if (rol.length) inp.rol = Int32Array.from(rol);
  return { inp, G, fixed, keys, rolN: [...new Set(rol.map(q => Math.floor(q / 3)))] };
}
async function runModal() {
  const list = simBodies(), b = list[0]; if (!b || sim.running) return;
  sim.err = '';
  if (!sim.fix.length && !sim.rol.length) { sim.err = '고정할 면을 하나 이상 고르세요 — 고유 진동수는 붙잡힌 상태에서 계산합니다'; renderPanel(); return; }
  sim.running = true; sim.prog = '격자를 만드는 중…'; simInvalidate(); renderPanel(); rebuildScene();
  await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now();
  try {
    const { inp, G, fixed, keys, rolN } = modalInput(list, sim.fix, DENS[sim.density][0], sim.nModes, sim.rol);
    sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개`; updSimProg();
    const R = await solve(inp, (it, res, f) => { sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개 · 반복 ${it} · 가장 낮은 주파수 ${fmtHz(f && f[0] || 0)} Hz`; updSimProg(); });
    if (!sim.open || sim.kind !== 'modal' || simBody() !== b || simBodies().length !== list.length) { sim.running = false; return; }
    const h0 = Math.max(G.hx, G.hy, G.hz) * 0.9, cap = Math.max(60000, 600000 / list.length);
    const parts = list.map((x, k) => {
      const a = subdivide(x.geom.attributes.position.array, h0, cap), nv = a.length / 3;
      const modes = R.U.map(U => { const o = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { const q = sampleVec(G, U, R.map, V3(a[3 * i], a[3 * i + 1], a[3 * i + 2])); if (q) { o[3 * i] = q.x; o[3 * i + 1] = q.y; o[3 * i + 2] = q.z; } } return o; });
      return { bid: x.id, name: x.name, geom: x.geom, surf: a, modes, mat: keys[k], rho: simRho(x) };
    });
    const size = simSize(), auto = niceScale(size * 0.08);
    sim.result = { modal: true, G, R, parts, size, freqs: R.freqs, eff: R.eff, mass: R.mass, time: performance.now() - t0, fixedN: fixed, rolN, auto };
    sim.modeIdx = 0; sim.scale = auto; sim.running = false; buildSimGeom(); startModeAnim();
    flash(`고유 진동수 해석 완료 — 1차 ${fmtHz(R.freqs[0])} Hz`);
  } catch (err) { sim.running = false; sim.err = '해석하지 못했습니다: ' + (err && err.message || err); }
  rebuildScene(); renderPanel();
}
// ---------------------------------------------------------------- 선형 좌굴 해석
const BK_MAX = 6;
const fmtLf = v => String(+(+v).toPrecision(4));
// 정적 해석과 같은 입력 + 좌굴 표시 (화면 해석과 cad.buckle이 같이 씀)
function buckleInput(list, fix, load, o, target, n) {
  const r = staticInput(list, fix, load, o, target);
  // 정적 해석은 바디 하나면 떠 있는 조각을 검사하지 않지만, 좌굴은 그런 조각이 있으면 풀 수 없으므로 늘 검사
  checkHeld(r.G, list, new Set(r.fixed), r.inp.rol || [], true);
  r.inp.buckle = true; r.inp.nModes = Math.max(1, Math.min(BK_MAX, n | 0 || 4));
  return r;
}
async function runBuckle() {
  const list = simBodies(), b = list[0]; if (!b || sim.running) return;
  sim.err = '';
  if (!sim.fix.length && !sim.rol.length) { sim.err = '고정면이나 롤러면을 하나 이상 고르세요 — 붙잡는 면이 없으면 물체가 그냥 날아가 버려 계산할 수 없습니다'; renderPanel(); return; }
  if (!simLoaded()) { sim.err = '하중이 없습니다 — 하중면이나 압력면을 고르거나, 자중 또는 열팽창을 켜세요'; renderPanel(); return; }
  if (sim.load.length && !(+sim.force > 0)) { sim.err = '힘은 0보다 커야 합니다'; renderPanel(); return; }
  if (sim.th === 'dt' && !(isFinite(+sim.dT) && +sim.dT !== 0)) { sim.err = '온도 변화 ΔT는 0이 아닌 수여야 합니다'; renderPanel(); return; }
  const field = sim.th === 'field' ? thermFor(list) : null;
  if (sim.th === 'field' && !field) { sim.err = '열 해석 결과가 없습니다 — 같은 바디로 "열" 해석을 먼저 실행하세요 (결과는 바디 형상이 바뀌면 지워집니다)'; renderPanel(); return; }
  sim.running = true; sim.prog = '격자를 만드는 중…'; simInvalidate(); renderPanel(); rebuildScene();
  await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now();
  try {
    const { inp, G, fixed, keys, Ms, th, ext, rolN } = buckleInput(list, sim.fix, sim.load, { force: +sim.force, dir: sim.dir, th: sim.th, dT: sim.dT, tRef: sim.tRef, field, ...simExtra() }, DENS[sim.density][0], sim.nBk);
    sim.prog = `응력 계산 중… 요소 ${G.count}개`; updSimProg();
    const R = await solve(inp, (it, res, f) => { sim.prog = it && f && isFinite(f[0]) ? `좌굴 계산 중… 요소 ${G.count}개 · 반복 ${it} · 가장 작은 하중 배수 ${fmtLf(f[0])}` : it ? `좌굴 계산 중… 요소 ${G.count}개 · 반복 ${it}` : `응력 계산 중… 요소 ${G.count}개`; updSimProg(); });
    if (!sim.open || sim.kind !== 'buckle' || simBody() !== b || simBodies().length !== list.length) { sim.running = false; return; }
    sim.result = buckleResult(list, G, R, keys, Ms, fixed, rolN, ext, th, t0);
    sim.modeIdx = 0; sim.scale = sim.result.auto; sim.running = false; buildSimGeom(); startModeAnim();
    flash(`좌굴 해석 완료 — 하중 배수 ${fmtLf(R.factors[0])}${sim.result.F ? ` (임계 하중 ${buckleCrit(sim.result, R.factors[0])})` : ''}`);
  } catch (err) { sim.running = false; sim.err = '해석하지 못했습니다: ' + (err && err.message || err); }
  rebuildScene(); renderPanel();
}
function buckleResult(list, G, R, keys, Ms, fixed, rolN, ext, th, t0) {
  const h0 = Math.max(G.hx, G.hy, G.hz) * 0.9, cap = Math.max(60000, 600000 / list.length);
  const parts = list.map((x, k) => {
    const a = subdivide(x.geom.attributes.position.array, h0, cap), nv = a.length / 3;
    const modes = R.U.map(U => { const o = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { const q = sampleVec(G, U, R.map, V3(a[3 * i], a[3 * i + 1], a[3 * i + 2])); if (q) { o[3 * i] = q.x; o[3 * i + 1] = q.y; o[3 * i + 2] = q.z; } } return o; });
    return { bid: x.id, name: x.name, geom: x.geom, surf: a, modes, mat: keys[k], rho: ext.sw ? simRho(x) : null };
  });
  const size = simSize(), lf = R.factors[0], ysf = 1 / Math.max(1e-12, R.st.maxR);
  return { modal: true, buckle: true, G, R, parts, size, freqs: R.factors, factors: R.factors, F: ext.F, ext, th, time: performance.now() - t0, fixedN: fixed, rolN, auto: niceScale(size * 0.08),
    maxVm: R.st.maxVm, ysf, yieldFirst: lf > ysf };
}
// 임계 하중 글: 힘만 → N, 압력 하나만 → MPa, 고른 ΔT만 → °C, 여러 하중을 함께 걸면 모두 같은 배수라 × λ
function buckleCrit(r, v) {
  const e = r.ext, ps = [...new Set(e.prs.map(q => q.p))], many = (r.F ? 1 : 0) + (ps.length ? 1 : 0) + (e.sw ? 1 : 0);
  if (many === 1 && r.F) return `${fmt(v * r.F)} N`;
  if (many === 1 && ps.length === 1 && !r.th) return `${fmtSmall(v * ps[0])} MPa`;
  if (!many && r.th && r.th.kind === 'dt') return `ΔT ${fmtDeg(v * r.th.dT)} °C`;
  return `× ${fmtLf(v)}`;
}
// 결과 표의 하중 줄 (압력·자중)
const extRows = r => !r.ext ? '' : (r.ext.prs.length ? `<dt>압력 하중</dt><dd>${r.ext.prs.map(q => `${fmtSmall(q.p)} MPa (${fmt(q.F)} N)`).join(' · ')}</dd>` : '')
  + (r.ext.sw ? `<dt>자중</dt><dd>${fmtSmall(r.ext.sw.W)} N · <span translate="no">${esc(DIRS.find(d => d[0] === r.ext.sw.dir)[0].toUpperCase().replace('-', '−'))}</span>${r.ext.sw.g !== 1 ? ` · ${fmt(r.ext.sw.g)} g` : ''}</dd>` : '');
// 좌굴 결과: 하중 배수 표·임계 하중, 항복이 먼저인지, 모양 재생(고유 진동수 결과 화면과 같은 재생·크기 슬라이더)
function buckleResultHTML(r) {
  const i = Math.min(sim.modeIdx, r.factors.length - 1), lf = r.factors[0], col = lf < 1 ? 'var(--c1)' : lf < 3 ? 'var(--c2)' : 'var(--c3)';
  const verdict = lf < 1 ? '지금 하중에서 좌굴 예상' : lf < 3 ? '좌굴 여유가 적음 (보통 3 이상 권장)' : '좌굴 여유 있음';
  const crit = v => buckleCrit(r, v);
  const lg = 'linear-gradient(90deg,' + [0, 0.25, 0.5, 0.75, 1].map(t => { const c = heat(t); return `rgb(${c.map(v => Math.round(v * 255)).join(',')})`; }).join(',') + ')';
  return `<section><h2>결과</h2><dl class="info"><dt>좌굴 하중 배수 (1차)</dt><dd style="color:${col};font-weight:600">${fmtLf(lf)} · ${verdict}</dd>
    <dt>임계 하중</dt><dd>${crit(lf)}${r.th ? ` · 열팽창 하중 포함` : ''}</dd>${extRows(r)}
    <dt>지금 하중의 최대 응력</dt><dd>${fmt(r.maxVm)} MPa · 항복 안전율 ${r.ysf >= 100 ? '100 이상' : fmt(r.ysf)}</dd>
    <dt>요소 / 계산</dt><dd>${r.R.ne.toLocaleString()}개 · ${r.R.outer}회 · ${(r.time / 1000).toFixed(1)} s</dd></dl>
    ${r.yieldFirst ? `<p class="dlg-err">항복 안전율(${fmt(r.ysf)})이 좌굴 하중 배수보다 작습니다 — 좌굴보다 먼저 재료가 항복(영구 변형)합니다. 이 부품은 좌굴이 아니라 강도로 설계하세요.</p>` : ''}
    <div class="cfgwrap" style="margin-top:10px"><table class="xtable"><thead><tr><th>모드</th><th>하중 배수</th><th>임계 하중</th></tr></thead><tbody>${r.factors.map((v, j) =>
      `<tr${j === i ? ' style="font-weight:600"' : ''}><td><button class="btn" data-simmi="${j}" aria-pressed="${j === i}" style="min-width:34px">${j + 1}</button></td><td class="n">${fmtLf(v)}</td><td class="n" style="white-space:nowrap">${crit(v)}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint" style="margin-top:6px">하중 배수 = 좌굴이 일어나는 하중 ÷ 지금 건 하중. 1보다 작으면 지금 하중에서 이미 꺾입니다. 번호를 누르면 그 좌굴 모양을 보여 줍니다.${r.factors.length < sim.nBk ? ` 압축으로 생기는 좌굴 모양은 ${r.factors.length}개만 찾았습니다.` : ''}</p>
    <p style="margin:10px 0 2px"><b>${i + 1}차 좌굴 모양</b> · 하중 배수 ${fmtLf(r.factors[i])}</p>
    <div style="height:12px;border-radius:3px;margin-top:8px;background:${lg}"></div>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:3px"><span>움직이지 않음</span><span>가장 크게 움직임</span></div>
    <div class="row" style="margin-top:10px"><button class="btn" id="smPlay">${sim.play ? '⏸ 멈춤' : '▶ 재생'}</button><label class="hint"><input type="checkbox" id="smShow" ${sim.show ? 'checked' : ''}> 결과 색 보기</label></div>
    <label class="hint" for="smAmp" style="display:block;margin-top:8px">휘는 크기 ×${fmtSmall(sim.scale)} ${sim.scale === r.auto ? '(자동)' : ''}</label>
    <input type="range" id="smAmp" min="0" max="${r.auto * 3}" step="${r.auto / 20}" value="${sim.scale}" style="width:100%">
    <p class="hint" style="margin-top:8px">선형(고유값) 좌굴 해석입니다 — 처음부터 곧고 흠 없는 이상적인 형상을 가정하므로 실제 좌굴 하중은 이보다 낮을 수 있습니다(보통 안전율 3 이상). 모양의 크기는 상대 값입니다. 정육면체 격자로 근사하므로 가는 기둥·얇은 판은 하중 배수가 실제보다 조금 크게 나올 수 있습니다 — 격자를 <b>정밀</b>로 올리면 정확해집니다.</p></section>`;
}
// 모드 모양: 색 = 그 모드에서 움직이는 크기(가장 크게 움직이는 곳 = 빨강), 모양 = 표면 + 모양 × 크기 × sin(위상)
function buildModeGeom() {
  const r = sim.result, i = Math.min(sim.modeIdx, r.freqs.length - 1);
  let maxD = 0; for (const pt of r.parts) { const u = pt.modes[i]; for (let t = 0; t < u.length; t += 3) maxD = Math.max(maxD, Math.hypot(u[t], u[t + 1], u[t + 2])); }
  if (sim.disp) for (const g of sim.disp.values()) g.dispose();
  sim.disp = new Map();
  for (const pt of r.parts) {
    const u = pt.modes[i], n = pt.surf.length / 3, col = new Float32Array(pt.surf.length);
    for (let t = 0; t < n; t++) { const c = heat(maxD ? Math.hypot(u[3 * t], u[3 * t + 1], u[3 * t + 2]) / maxD : 0); col[3 * t] = c[0]; col[3 * t + 1] = c[1]; col[3 * t + 2] = c[2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pt.surf.length), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    sim.disp.set(pt.bid, g);
  }
  r.legendMax = 1; modeFrame(false);
}
function modeFrame(redraw = true) {
  const r = sim.result; if (!r || !r.modal || !sim.disp) return;
  const i = Math.min(sim.modeIdx, r.freqs.length - 1), k = sim.scale * (sim.play ? Math.sin(sim.phase) : 1);
  for (const pt of r.parts) {
    const g = sim.disp.get(pt.bid); if (!g) continue;
    const pos = g.attributes.position.array, a = pt.surf, u = pt.modes[i];
    for (let t = 0; t < a.length; t++) pos[t] = a[t] + u[t] * k;
    g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  }
  if (redraw) draw();
}
// 재생: 1.4초에 한 번 흔들림 (실제 주파수가 아니라 모양을 보여 주는 속도)
function startModeAnim() {
  if (sim.anim) return;
  const loop = now => {
    if (!sim.open || !sim.result || !sim.result.modal || !sim.play || !sim.show || document.body.dataset.workspace !== '3d') { sim.anim = 0; return; }
    sim.phase = now / 1000 * TAU / 1.4; modeFrame(); sim.anim = requestAnimationFrame(loop);
  };
  sim.anim = requestAnimationFrame(loop);
}
function stopModeAnim() { if (sim.anim) cancelAnimationFrame(sim.anim); sim.anim = 0; }
// 모드 설명: 유효 질량이 큰 방향
function modeDesc(e) {
  const d = e.indexOf(Math.max(...e)), p = (100 * e[d]).toFixed(1);
  if (e[d] < 0.1) return '비틀림이나 일부분만 흔들리는 모드입니다 — 어느 방향으로도 유효 질량이 작습니다.';
  return d === 0 ? `주로 X 방향으로 흔들리는 모드입니다 (유효 질량 ${p}%).` : d === 1 ? `주로 Y 방향으로 흔들리는 모드입니다 (유효 질량 ${p}%).` : `주로 Z 방향으로 흔들리는 모드입니다 (유효 질량 ${p}%).`;
}
function modalResultHTML(r) {
  const i = Math.min(sim.modeIdx, r.freqs.length - 1), f = r.freqs[i], pct = v => v < 0.0005 ? '0' : (100 * v).toFixed(1);
  const sum = [0, 1, 2].map(d => r.eff.reduce((s, x) => s + x[d], 0));
  const lg = 'linear-gradient(90deg,' + [0, 0.25, 0.5, 0.75, 1].map(t => { const c = heat(t); return `rgb(${c.map(v => Math.round(v * 255)).join(',')})`; }).join(',') + ')';
  return `<section><h2>결과</h2><dl class="info"><dt>1차 고유 진동수</dt><dd style="font-weight:600">${fmtHz(r.freqs[0])} Hz</dd><dt>질량</dt><dd>${fmtKg(r.mass)}</dd>
    <dt>요소 / 계산</dt><dd>${r.R.ne.toLocaleString()}개 · ${r.R.outer}회 · ${(r.time / 1000).toFixed(1)} s</dd></dl>
    <div class="cfgwrap" style="margin-top:10px"><table class="xtable"><thead><tr><th>모드</th><th>주파수 (Hz)</th><th>X %</th><th>Y %</th><th>Z %</th></tr></thead><tbody>${r.freqs.map((v, j) =>
      `<tr${j === i ? ' style="font-weight:600"' : ''}><td><button class="btn" data-simmi="${j}" aria-pressed="${j === i}" style="min-width:34px">${j + 1}</button></td><td class="n">${fmtHz(v)}</td>${r.eff[j].map(e => `<td class="n">${pct(e)}</td>`).join('')}</tr>`).join('')}
      <tr><td>합계</td><td></td>${sum.map(e => `<td class="n">${pct(e)}</td>`).join('')}</tr></tbody></table></div>
    <p class="hint" style="margin-top:6px">X·Y·Z = 방향별 유효 질량(그 방향으로 흔들릴 때 함께 움직이는 질량의 비율). 합이 80%를 넘으면 그 방향의 진동은 대부분 잡힌 것입니다. 번호를 누르면 그 모드를 보여 줍니다.</p>
    <p style="margin:10px 0 2px"><b>${i + 1}차 모드</b> · ${fmtHz(f)} Hz · 주기 ${fmtHz(1000 / f)} ms</p><p class="hint">${modeDesc(r.eff[i])}</p>
    <div style="height:12px;border-radius:3px;margin-top:8px;background:${lg}"></div>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:3px"><span>움직이지 않음</span><span>가장 크게 움직임</span></div>
    <div class="row" style="margin-top:10px"><button class="btn" id="smPlay">${sim.play ? '⏸ 멈춤' : '▶ 재생'}</button><label class="hint"><input type="checkbox" id="smShow" ${sim.show ? 'checked' : ''}> 결과 색 보기</label></div>
    <label class="hint" for="smAmp" style="display:block;margin-top:8px">흔들림 크기 ×${fmtSmall(sim.scale)} ${sim.scale === r.auto ? '(자동)' : ''}</label>
    <input type="range" id="smAmp" min="0" max="${r.auto * 3}" step="${r.auto / 20}" value="${sim.scale}" style="width:100%">
    <p class="hint" style="margin-top:8px">모양의 크기는 상대 값입니다(실제 진폭이 아님). 모터·팬처럼 바깥에서 오는 진동의 주파수가 고유 진동수 가까이(±20% 안)면 공진으로 크게 흔들릴 수 있으니 피하세요. 작은 정육면체 격자로 근사하므로 얇은 판·가는 부분은 주파수가 실제보다 조금 높게 나올 수 있습니다 — 격자를 <b>정밀</b>로 올리면 정확해집니다. 감쇠는 넣지 않습니다.</p></section>`;
}
// ---------------------------------------------------------------- 정상 상태 열 해석
const TH_COL = { tfix: '#2a8fbd', hin: '#e2532b' };
const fmtDeg = v => String(+(+v).toFixed(Math.abs(v) >= 100 ? 1 : 2));
const fmtW = v => { const a = Math.abs(v); return String(+(+v).toPrecision(a >= 1 ? 4 : 3)); };
// 격자·조건 → 열 풀이 입력 (화면 해석과 cad.thermal이 같이 씀). tfix/hin = 면 목록(.v = °C / W), o = {conv, hc W/m²·K, tamb}
function thermalInput(list, tfix, hin, o, target) {
  const G = voxelizeMulti(list.map(x => x.geom), target);
  if (G.count < 8) throw new Error('바디가 너무 작거나 얇아 격자를 만들 수 없습니다');
  list.forEach((x, i) => { if (!G.counts[i]) throw new Error(`${x.name}이(가) 너무 얇거나 다른 바디와 완전히 겹쳐 격자에 잡히지 않습니다 — 격자를 더 촘촘하게 해 보세요`); });
  const used = usedNodes(G);
  const nodesOf = fc => { const x = fcBody(fc); return nodesOnPatch(G, used, facePatch(x.geom, fc, geomScale(x.geom)), faceOf(fc)); };
  // 고정 온도: 면마다 절점 (두 면이 만나는 모서리 절점은 앞 면 것)
  const fixed = [], fixT = [], fixFace = [], fixSet = new Set();
  tfix.forEach((fc, k) => { const ids = nodesOf(fc); if (!ids.length) throw new Error(`고정 온도면 ${k + 1} 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요`); for (const id of ids) if (!fixSet.has(id)) { fixSet.add(id); fixed.push(id); fixT.push(+fc.v); fixFace.push(k); } });
  // 열 입력: 면마다 W를 절점이 맡는 넓이에 비례해 나눔 (고정 온도 절점은 뺌)
  const qNodes = [], qVals = [];
  hin.forEach((fc, k) => {
    const ids = nodesOf(fc).filter(id => !fixSet.has(id)); if (!ids.length) throw new Error(`열 입력면 ${k + 1} 위에 (고정 온도면과 겹치지 않는) 격자 절점이 없습니다`);
    const w = ids.map(id => Math.max(1, nodeWeight(G, id))), ws = w.reduce((a, b) => a + b, 0);
    ids.forEach((id, i) => { qNodes.push(id); qVals.push(+fc.v * w[i] / ws); });
  });
  const conv = !!o.conv && +o.hc > 0;
  if (!fixed.length && !conv) throw new Error('온도를 정할 조건이 없습니다 — 고정 온도면을 고르거나 대류를 켜세요');
  if (!conv) for (const grp of voxelGroups(G)) {
    if (grp.cells.some(c => cellNodes(G, c).some(id => fixSet.has(id)))) continue;
    const names = [...grp.bodies].map(i => list[i].name).join(', ');
    throw new Error(`${names}이(가) 고정 온도면과 이어져 있지 않습니다 — 대류를 켜거나 그 바디에도 고정 온도면을 고르세요`);
  }
  const keys = list.map(simMatKey);
  const inp = { thermal: true, nx: G.nx, ny: G.ny, nz: G.nz, hx: G.hx, hy: G.hy, hz: G.hz, solid: G.solid, mat: G.mat, ks: keys.map(k => MECH[k].k * 1e-3),
    fixed: Int32Array.from(fixed), fixT: Float64Array.from(fixT), qNodes: Int32Array.from(qNodes), qVals: Float64Array.from(qVals), h: conv ? +o.hc * 1e-6 : 0, tamb: +o.tamb };
  return { inp, G, fixed, fixFace, keys, conv };
}
// 풀이 결과 → 면별 열 흐름 (W, + = 그 면으로 빠져나감)
function thermalFlows(R, fixFace, n) { const out = new Array(n).fill(0); fixFace.forEach((k, t) => { out[k] -= R.react[t]; }); return out; }
async function runThermal() {
  const list = simBodies(), b = list[0]; if (!b || sim.running) return;
  sim.err = '';
  if (!sim.tfix.length && !sim.conv) { sim.err = '고정 온도면을 하나 이상 고르거나 대류를 켜세요 — 온도의 기준이 없으면 계산할 수 없습니다'; renderPanel(); return; }
  if (!sim.tfix.length && !sim.hin.length) { sim.err = '고정 온도면이나 열 입력면을 하나 이상 고르세요 — 열이 드나들지 않으면 모든 곳이 주위 온도입니다'; renderPanel(); return; }
  sim.running = true; sim.prog = '격자를 만드는 중…'; simInvalidate(); renderPanel(); rebuildScene();
  await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now();
  try {
    const { inp, G, fixed, fixFace, keys, conv } = thermalInput(list, sim.tfix, sim.hin, sim, DENS[sim.density][0]);
    sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개`; updSimProg();
    const R = await solve(inp, (it, res) => { sim.prog = `계산 중… 요소 ${G.count.toLocaleString()}개 · 반복 ${it} · 잔차 ${(+res).toExponential(1)}`; updSimProg(); });
    if (!sim.open || sim.kind !== 'thermal' || simBody() !== b || simBodies().length !== list.length) { sim.running = false; return; }
    sim.result = thermalResult(list, G, R, keys, fixed, fixFace, conv, t0);
    sim.thermRes = { ids: list.map(x => x.id), geoms: list.map(x => x.geom), G, T: R.T, map: R.map, tmin: R.tmin, tmax: R.tmax };
    sim.running = false; buildSimGeom();
    flash(`열 해석 완료 — 최고 ${fmtDeg(R.tmax)} °C, 최저 ${fmtDeg(R.tmin)} °C`);
  } catch (err) { sim.running = false; sim.err = '해석하지 못했습니다: ' + (err && err.message || err); }
  rebuildScene(); renderPanel();
}
function thermalResult(list, G, R, keys, fixed, fixFace, conv, t0) {
  const h0 = Math.max(G.hx, G.hy, G.hz) * 0.9, cap = Math.max(60000, 600000 / list.length);
  const parts = list.map((x, k) => {
    const a = subdivide(x.geom.attributes.position.array, h0, cap), nv = a.length / 3, vT = new Float32Array(nv); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nv; i++) { const v = sampleScalar(G, R.T, R.map, V3(a[3 * i], a[3 * i + 1], a[3 * i + 2])); vT[i] = v == null ? R.tmin : v; if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    return { bid: x.id, name: x.name, geom: x.geom, surf: a, vT, mat: keys[k], lo, hi };
  });
  return { thermal: true, G, R, parts, size: simSize(), tmin: R.tmin, tmax: R.tmax, pMax: nodePos(G, R.at), pMin: nodePos(G, R.atMin), flows: thermalFlows(R, fixFace, sim.tfix.length),
    qin: R.qin, qconv: R.qconv, conv, tamb: +sim.tamb, time: performance.now() - (t0 || performance.now()), fixedN: fixed };
}
function buildThermalGeom() {
  const r = sim.result, span = r.tmax - r.tmin;
  if (sim.disp) for (const g of sim.disp.values()) g.dispose();
  sim.disp = new Map();
  for (const pt of r.parts) {
    const n = pt.surf.length / 3, col = new Float32Array(pt.surf.length);
    for (let i = 0; i < n; i++) { const c = heat(span > 1e-9 ? (pt.vT[i] - r.tmin) / span : 0.5); col[3 * i] = c[0]; col[3 * i + 1] = c[1]; col[3 * i + 2] = c[2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pt.surf), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    sim.disp.set(pt.bid, g);
  }
  r.legendMax = r.tmax;
}
function focusTemp(which) {
  const r = sim.result; if (!r || !r.thermal) return;
  const p = which === 'min' ? r.pMin : r.pMax, size = r.size, dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(p); camera.position.copy(p).addScaledVector(dir, size * 0.9); camera.near = size / 200; camera.far = size * 100; camera.updateProjectionMatrix(); controls.update(); draw();
  flash(which === 'min' ? `최저 온도 ${fmtDeg(r.tmin)} °C 위치` : `최고 온도 ${fmtDeg(r.tmax)} °C 위치`);
}
function thermalResultHTML(r) {
  const lg = 'linear-gradient(90deg,' + [0, 0.25, 0.5, 0.75, 1].map(t => { const c = heat(t); return `rgb(${c.map(v => Math.round(v * 255)).join(',')})`; }).join(',') + ')';
  const P = v => v.toArray().map(x => fmt(x)).join(', ');
  const out = r.flows.reduce((s, v) => s + v, 0) + (r.conv ? r.qconv : 0), bal = Math.abs(r.qin - out) <= 1e-6 + 1e-3 * Math.max(Math.abs(r.qin), Math.abs(out));
  let rows = r.flows.map((v, i) => `<tr><td>고정 온도면 ${i + 1} (${fmtDeg(sim.tfix[i] ? sim.tfix[i].v : 0)} °C)</td><td class="n">${fmtW(v)}</td></tr>`).join('');
  if (r.qin) rows = `<tr><td>열 입력 합계</td><td class="n">${fmtW(-r.qin)}</td></tr>` + rows;
  if (r.conv) rows += `<tr><td>대류 (바깥 면 → 공기)</td><td class="n">${fmtW(r.qconv)}</td></tr>`;
  const multi = r.parts.length > 1;
  return `<section><h2>결과</h2><dl class="info"><dt>최고 온도</dt><dd style="font-weight:600">${fmtDeg(r.tmax)} °C</dd><dt>최저 온도</dt><dd>${fmtDeg(r.tmin)} °C</dd>
    <dt>요소 / 계산</dt><dd>${r.R.ne.toLocaleString()}개 · ${r.R.it}회 · ${(r.time / 1000).toFixed(1)} s</dd></dl>
    <div style="height:12px;border-radius:3px;margin-top:10px;background:${lg}"></div>
    <div style="display:flex;justify-content:space-between;font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:3px"><span>${fmtDeg(r.tmin)} °C</span><span>${fmtDeg(r.tmax)} °C</span></div>
    <div class="row" style="margin-top:8px"><button class="btn" data-thgo="max">최고 온도 위치로</button><button class="btn" data-thgo="min">최저 온도 위치로</button></div>
    <p class="hint" style="margin-top:4px">최고 (${P(r.pMax)}) · 최저 (${P(r.pMin)})</p>
    ${multi ? `<div class="cfgwrap" style="margin-top:10px"><table class="xtable"><thead><tr><th>바디</th><th>재질</th><th>최저 °C</th><th>최고 °C</th></tr></thead><tbody>${r.parts.map(p =>
      `<tr><td translate="no">${esc(p.name)}</td><td>${esc(MATERIALS.find(m => m[0] === p.mat)[1])}</td><td class="n">${isFinite(p.lo) ? fmtDeg(p.lo) : '—'}</td><td class="n">${isFinite(p.hi) ? fmtDeg(p.hi) : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h2 style="margin-top:14px">열 흐름</h2><div class="cfgwrap"><table class="xtable"><thead><tr><th>어디로</th><th>W</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint" style="margin-top:6px"><span>+ = 바디에서 빠져나가는 열, − = 바디로 들어오는 열.</span> <span>${bal ? '들어온 열과 나간 열이 맞습니다(정상 상태).' : '들어온 열과 나간 열이 조금 다릅니다 — 격자를 정밀로 올려 보세요.'}</span></p>
    <div class="row" style="margin-top:8px"><label class="hint"><input type="checkbox" id="smShow" ${sim.show ? 'checked' : ''}> 결과 색 보기</label></div>
    <p class="hint" style="margin-top:8px">정상 상태(시간이 충분히 지나 온도가 더 변하지 않는 상태)의 열전도 해석입니다. 작은 정육면체 격자로 근사하므로 곡면의 넓이(대류)는 계단 모양 때문에 실제보다 조금 크게 잡힐 수 있습니다. 복사·접촉 열저항·온도에 따라 바뀌는 열전도율은 넣지 않습니다 — 맞닿은 바디는 완전히 붙은 것으로 계산합니다.</p></section>`;
}
function renderThermalPanel() {
  const b = simBody(), list = simBodies(), mk = simMatKey(b), cand = bodies.filter(x => !isHole(x)), others = cand.filter(x => x.id !== b.id);
  const kLine = k => `${MECH[k].n} · 열전도율 ${MECH[k].k} W/m·K`;
  let h = `<section><h2>구조 해석 · 정상 상태 열</h2>
    ${simKindSegs()}<div class="fields">
    <label for="smBody">바디</label><select id="smBody">${opts(cand.map(x => [x.id, x.name]), b.id)}</select>
    <label for="smMat">재질</label><select id="smMat">${opts(matOpts, mk)}</select></div>
    <p class="hint" style="margin-top:6px">${esc(kLine(mk))}</p>${simNoMech(b) ? `<p class="hint">밀도만 직접 넣은 재질이라 강철 값으로 계산합니다.</p>` : ''}</section>`;
  if (others.length) {
    h += `<section><h2>함께 해석할 바디</h2><div style="display:flex;flex-direction:column;gap:6px">`;
    for (const x of others) {
      const on = sim.with.includes(x.id), xk = simMatKey(x), full = !on && list.length >= SIM_MAXB;
      h += `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);gap:6px;align-items:center">
        <input type="checkbox" id="smW_${esc(x.id)}" data-smwith="${esc(x.id)}" ${on ? 'checked' : ''} ${full ? 'disabled' : ''} aria-label="함께 해석">
        <label for="smW_${esc(x.id)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px" translate="no">${esc(x.name)}</label>
        <select data-smmat="${esc(x.id)}" aria-label="재질" ${on ? '' : 'disabled'}>${opts(matOpts, xk)}</select></div>`;
      if (on) h += `<p class="hint" style="margin:-2px 0 2px 26px">${esc(kLine(xk))}</p>`;
    }
    h += `</div><p class="hint" style="margin-top:6px">체크한 바디를 한 격자로 함께 풉니다. 맞닿은 면은 열이 그대로 건너가는 것(완전 접촉)으로 보고, 바디마다 고른 재질의 열전도율을 씁니다. 최대 ${SIM_MAXB}개.</p></section>`;
  }
  const pickBtn = (k, label, n) => `<div class="row" style="align-items:center"><button class="btn${sim.pick === k ? ' primary' : ''}" data-simpick="${k}" style="flex:1"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${TH_COL[k]};margin-right:6px"></span>${label}${sim.pick === k ? ' — 면 클릭' : ''}</button><span class="muted" style="min-width:34px;text-align:right">${n}개</span>${n ? `<button class="btn" data-simclear="${k}" title="모두 지우기">✕</button>` : ''}</div>`;
  const faceRows = (k, unit, lab) => sim[k].map((fc, i) => `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:6px;align-items:center;margin-left:16px"><span class="hint" style="min-width:22px">#${i + 1}</span><input data-thv="${k}:${i}" value="${esc(String(fc.v))}" aria-label="${lab} ${i + 1} (${unit})"><span class="muted">${unit}</span><button class="btn" data-thdel="${k}:${i}" title="빼기">✕</button></div>`).join('');
  h += `<section><h2>경계 조건</h2><div style="display:flex;flex-direction:column;gap:6px">${pickBtn('tfix', '1. 고정 온도면 고르기', sim.tfix.length)}${faceRows('tfix', '°C', '고정 온도면')}
    ${pickBtn('hin', '2. 열 입력면 고르기', sim.hin.length)}${faceRows('hin', 'W', '열 입력면')}</div>
    <div class="row" style="margin-top:10px"><label class="hint"><input type="checkbox" id="thConv" ${sim.conv ? 'checked' : ''}> 대류 — 나머지 바깥 면이 공기·물로 식음</label></div>
    ${sim.conv ? `<div class="fields" style="margin-top:6px"><label for="thH">대류 계수 (W/m²·K)</label><input id="thH" value="${esc(String(sim.hc))}"><label for="thTa">주위 온도 (°C)</label><input id="thTa" value="${esc(String(sim.tamb))}"></div>` : ''}
    <div class="fields" style="margin-top:6px"><label for="smDen">격자</label><select id="smDen">${opts(Object.entries(DENS).map(([k, v]) => [k, v[1]]), sim.density)}</select></div>
    <p class="hint" style="margin-top:6px">고정 온도면 = 온도가 정해진 면(방열판에 붙은 면·끓는 물에 닿은 면 등), 열 입력면 = 열이 들어오는 면(칩·히터·모터가 닿는 면 — 넣은 W를 면 전체에 고르게 나눔). 대류 계수 대략: 공기 자연 대류 5~25, 팬 바람 25~250, 물 500~10000. 같은 면을 다시 누르면 빠집니다.</p>
    ${sim.err ? `<p class="dlg-err">${esc(sim.err)}</p>` : ''}
    <div class="row" style="margin-top:8px">${sim.running ? `<button class="btn" id="smCancel">취소</button><span class="hint" id="simProg">${esc(sim.prog)}</span>` : `<button class="btn primary" id="smRun">해석 실행</button>`}<button class="btn" id="smClose">닫기</button></div></section>`;
  const r = sim.result;
  if (r && r.thermal) h += thermalResultHTML(r);
  else if (!sim.running) h += `<section><p class="hint">순서: ① 고정 온도면이나 ② 열 입력면을 화면에서 클릭하고 값(°C·W)을 넣음 → 필요하면 대류 조건 → 해석 실행. 결과는 온도 색 지도(파랑 = 낮음, 빨강 = 높음)와 최고·최저 온도, 면별 열 흐름으로 보여 줍니다.</p></section>`;
  panel.innerHTML = h;
}
// ---------------------------------------------------------------- 위상 최적화 (SIMP — 정적 해석과 같은 고정면·하중면·힘)
const TOPO_DENS = { fast: [2500, '빠르게 · 요소 약 2500개'], normal: [6000, '보통 · 요소 약 6000개'], fine: [15000, '정밀 · 요소 약 15000개'] };
const TOPO_COL = '#2f9d6a';
// 격자·조건 → 위상 최적화 입력 (화면과 cad.topo가 같이 씀). fix·load = 면 목록, o = {force, dir, vf(0~1), iters}
function topoInput(list, fix, load, o, target) {
  const G = voxelizeMulti(list.map(x => x.geom), target);
  if (G.count < 8) throw new Error('바디가 너무 작거나 얇아 격자를 만들 수 없습니다');
  list.forEach((x, i) => { if (!G.counts[i]) throw new Error(`${x.name}이(가) 너무 얇거나 다른 바디와 완전히 겹쳐 격자에 잡히지 않습니다 — 격자를 더 촘촘하게 해 보세요`); });
  const used = usedNodes(G);
  const nodesOf = fc => { const x = fcBody(fc); return nodesOnPatch(G, used, facePatch(x.geom, fc, geomScale(x.geom)), faceOf(fc)); };
  const fixed = [...new Set(fix.flatMap(nodesOf))], fixSet = new Set(fixed);
  if (!fixed.length) throw new Error('고정면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
  const loadNodes = [], dirs = [];
  for (const fc of load) { const d = loadDir(fc, o.dir); for (const id of nodesOf(fc)) if (!fixSet.has(id) && !loadNodes.includes(id)) { loadNodes.push(id); dirs.push(d); } }
  if (!loadNodes.length) throw new Error('하중면 위에 격자 절점이 없습니다 — 격자를 더 촘촘하게 해 보세요');
  for (const grp of voxelGroups(G)) {
    if (grp.cells.some(c => cellNodes(G, c).some(id => fixSet.has(id)))) continue;
    const names = [...grp.bodies].map(i => list[i].name).join(', ');
    throw new Error(`${names}이(가) 고정면과 이어져 있지 않습니다 — 다른 바디와 맞닿게 옮기거나, 그 바디에도 고정면을 고르세요`);
  }
  const wts = loadNodes.map(id => Math.max(1, nodeWeight(G, id))), wsum = wts.reduce((a, b) => a + b, 0), loadVec = new Float64Array(loadNodes.length * 3);
  dirs.forEach((d, i) => { const Fn = +o.force * wts[i] / wsum; loadVec[3 * i] = d.x * Fn; loadVec[3 * i + 1] = d.y * Fn; loadVec[3 * i + 2] = d.z * Fn; });
  const keys = list.map(simMatKey), Ms = keys.map(k => MECH[k]);
  const inp = { topo: true, nx: G.nx, ny: G.ny, nz: G.nz, hx: G.hx, hy: G.hy, hz: G.hz, solid: G.solid, mat: G.mat, Es: Ms.map(M => M.E), nus: Ms.map(M => M.nu),
    fixed: Int32Array.from(fixed), loadNodes: Int32Array.from(loadNodes), loadVec, vf: o.vf, iters: o.iters };
  return { inp, G, fixed, loadNodes, keys };
}
// 남길 칸 고르기 (밀도 ≥ 기준, 고정·하중 칸은 늘) → 칸끼리 모서리·꼭짓점으로만 닿은 곳을 채워 매니폴드로 → 바깥 면 → (매끄럽게) → 삼각형 배열
function topoKeep(G, R, thr) {
  const { nx, ny, nz } = G, K = new Uint8Array(nx * ny * nz), D = R.dens;
  for (let c = 0; c < K.length; c++) if (G.solid[c] && (R.pas[c] || D[c] >= thr)) K[c] = 1;
  const at = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz ? i + nx * (j + ny * k) : -1;
  const kept = c => c >= 0 && K[c] === 1, canFill = c => c >= 0 && G.solid[c] && !K[c];
  const fillBest = cs => { let b = -1; for (const c of cs) if (canFill(c) && (b < 0 || D[c] > D[b])) b = c; if (b >= 0) { K[b] = 1; return true; } return false; };
  for (let pass = 0; pass < 30; pass++) {
    let ch = false;
    // ① 모서리: 같은 평면 2×2에서 대각선 두 칸만 남은 곳
    for (let k = -1; k < nz; k++) for (let j = -1; j < ny; j++) for (let i = -1; i < nx; i++) for (const [a, b, c, d] of [
      [at(i, j, k), at(i + 1, j, k), at(i, j + 1, k), at(i + 1, j + 1, k)], [at(i, j, k), at(i + 1, j, k), at(i, j, k + 1), at(i + 1, j, k + 1)], [at(i, j, k), at(i, j + 1, k), at(i, j, k + 1), at(i, j + 1, k + 1)]]) {
      const ka = kept(a), kb = kept(b), kc = kept(c), kd = kept(d);
      if (ka && kd && !kb && !kc) ch = fillBest([b, c]) || ch; else if (kb && kc && !ka && !kd) ch = fillBest([a, d]) || ch;
    }
    // ② 꼭짓점: 2×2×2 안에서 남긴 칸이나 빈 칸이 면으로 이어지지 않고 둘 이상으로 갈린 곳
    for (let k = -1; k < nz; k++) for (let j = -1; j < ny; j++) for (let i = -1; i < nx; i++) {
      const cs = [], on = []; for (let q = 0; q < 8; q++) { const c = at(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1)); cs.push(c); on.push(kept(c)); }
      const comps = want => { const lab = new Int8Array(8).fill(-1), out = []; for (let q = 0; q < 8; q++) { if (on[q] !== want || lab[q] >= 0) continue; const st = [q], g = []; lab[q] = out.length; while (st.length) { const v = st.pop(); g.push(v); for (const m of [v ^ 1, v ^ 2, v ^ 4]) if (on[m] === want && lab[m] < 0) { lab[m] = out.length; st.push(m); } } out.push(g); } return out; };
      const kc = comps(true); if (!kc.length) continue;
      if (kc.length > 1) { const cand = []; for (let q = 0; q < 8; q++) if (!on[q] && [q ^ 1, q ^ 2, q ^ 4].some(m => on[m])) cand.push(cs[q]); ch = fillBest(cand) || ch; continue; }
      const ec = comps(false); if (ec.length > 1) { const small = ec.reduce((a, g) => g.length < a.length ? g : a, ec[0]); if (small.every(q => canFill(cs[q]))) { for (const q of small) K[cs[q]] = 1; ch = true; } }
    }
    if (!ch) break;
  }
  return K;
}
function topoSurface(G, K, freeze, smooth) {
  const { nx, ny, nz } = G, nx1 = nx + 1, ny1 = ny + 1, vid = new Map(), P = [], T = [];
  const kept = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && K[i + nx * (j + ny * k)];
  const V = (i, j, k) => { const g = i + nx1 * (j + ny1 * k); let v = vid.get(g); if (v === undefined) { v = P.length / 3; vid.set(g, v); P.push(G.origin.x + i * G.hx, G.origin.y + j * G.hy, G.origin.z + k * G.hz); } return v; };
  const gOf = []; // 꼭짓점 → 격자 절점
  const quad = (a, b, c, d) => { T.push(a, b, c, a, c, d); };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!K[i + nx * (j + ny * k)]) continue;
    if (!kept(i - 1, j, k)) quad(V(i, j, k), V(i, j, k + 1), V(i, j + 1, k + 1), V(i, j + 1, k));
    if (!kept(i + 1, j, k)) quad(V(i + 1, j, k), V(i + 1, j + 1, k), V(i + 1, j + 1, k + 1), V(i + 1, j, k + 1));
    if (!kept(i, j - 1, k)) quad(V(i, j, k), V(i + 1, j, k), V(i + 1, j, k + 1), V(i, j, k + 1));
    if (!kept(i, j + 1, k)) quad(V(i, j + 1, k), V(i, j + 1, k + 1), V(i + 1, j + 1, k + 1), V(i + 1, j + 1, k));
    if (!kept(i, j, k - 1)) quad(V(i, j, k), V(i, j + 1, k), V(i + 1, j + 1, k), V(i + 1, j, k));
    if (!kept(i, j, k + 1)) quad(V(i, j, k + 1), V(i + 1, j, k + 1), V(i + 1, j + 1, k + 1), V(i, j + 1, k + 1));
  }
  for (const [g, v] of vid) gOf[v] = g;
  const nv = P.length / 3, X = Float64Array.from(P);
  if (smooth && nv) {
    // 타우빈 매끄럽게(λ 0.5 / μ −0.53, 8번) — 고정면·하중면 절점은 그대로
    const nb = Array.from({ length: nv }, () => new Set());
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3]; nb[a].add(b); nb[b].add(a); }
    const lock = new Uint8Array(nv); for (let v = 0; v < nv; v++) if (freeze.has(gOf[v])) lock[v] = 1;
    const Y = new Float64Array(X.length);
    const step = w => { for (let v = 0; v < nv; v++) { if (lock[v] || !nb[v].size) { Y[3 * v] = X[3 * v]; Y[3 * v + 1] = X[3 * v + 1]; Y[3 * v + 2] = X[3 * v + 2]; continue; }
      let sx = 0, sy = 0, sz = 0; for (const m of nb[v]) { sx += X[3 * m]; sy += X[3 * m + 1]; sz += X[3 * m + 2]; } const n = nb[v].size;
      Y[3 * v] = X[3 * v] + w * (sx / n - X[3 * v]); Y[3 * v + 1] = X[3 * v + 1] + w * (sy / n - X[3 * v + 1]); Y[3 * v + 2] = X[3 * v + 2] + w * (sz / n - X[3 * v + 2]); } X.set(Y); };
    for (let it = 0; it < 8; it++) { step(0.5); step(-0.53); }
  }
  const tri = new Float32Array(T.length * 3);
  for (let t = 0; t < T.length; t++) { const v = T[t]; tri[3 * t] = X[3 * v]; tri[3 * t + 1] = X[3 * v + 1]; tri[3 * t + 2] = X[3 * v + 2]; }
  return tri;
}
const triVolume = a => { let v = 0; for (let i = 0; i < a.length; i += 9) v += (a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6])) / 6; return v; };
// 결과 → 표시용 삼각형 (기준·매끄럽게가 바뀔 때마다 다시)
function topoBuild(r) {
  const K = topoKeep(r.G, r.R, sim.tThr), n = K.reduce((s, v) => s + v, 0);
  const tri = n ? topoSurface(r.G, K, r.freeze, sim.tSmooth) : new Float32Array(0);
  r.tri = tri; r.kept = n; r.keptVol = Math.abs(triVolume(tri)); r.key = sim.tThr + '|' + sim.tSmooth;
}
function buildTopoGeom() {
  const r = sim.result; if (r.key !== sim.tThr + '|' + sim.tSmooth) topoBuild(r);
  if (sim.disp) for (const g of sim.disp.values()) g.dispose();
  sim.disp = new Map();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(r.tri), 3)); g.computeVertexNormals();
  sim.disp.set('topo', g);
}
async function runTopo() {
  const list = simBodies(), b = list[0]; if (!b || sim.running) return;
  sim.err = '';
  if (!sim.fix.length) { sim.err = '고정할 면을 하나 이상 고르세요 — 고정면이 없으면 물체가 그냥 날아가 버려 계산할 수 없습니다'; renderPanel(); return; }
  if (!sim.load.length) { sim.err = '힘을 줄 면을 하나 이상 고르세요'; renderPanel(); return; }
  if (!(+sim.force > 0)) { sim.err = '힘은 0보다 커야 합니다'; renderPanel(); return; }
  sim.running = true; sim.prog = '격자를 만드는 중…'; simInvalidate(); renderPanel(); rebuildScene();
  await new Promise(r => setTimeout(r, 30));
  const t0 = performance.now();
  try {
    const { inp, G, fixed, loadNodes, keys } = topoInput(list, sim.fix, sim.load, { force: sim.force, dir: sim.dir, vf: sim.tVf / 100, iters: sim.tIt }, TOPO_DENS[sim.tDen][0]);
    sim.prog = `최적화 중… 요소 ${G.count}개`; updSimProg();
    const R = await solve(inp, (it, cr, v, ch) => { sim.prog = `최적화 중… 요소 ${G.count}개 · 반복 ${it}/${sim.tIt} · 부피 ${(100 * v).toFixed(1)}% · 컴플라이언스 ×${(+cr).toFixed(2)}`; updSimProg(); });
    if (!sim.open || sim.kind !== 'topo' || simBody() !== b || simBodies().length !== list.length) { sim.running = false; return; }
    sim.result = topoResult(list, G, R, keys, fixed, loadNodes, t0);
    sim.running = false; buildSimGeom();
    flash(`위상 최적화 완료 — 부피 ${(100 * R.vol).toFixed(1)}%, 컴플라이언스 꽉 찬 바디의 ${fmt(R.c / R.c0)}배`);
  } catch (err) { sim.running = false; sim.err = '해석하지 못했습니다: ' + (err && err.message || err); }
  rebuildScene(); renderPanel();
}
function topoResult(list, G, R, keys, fixed, loadNodes, t0) {
  const r = { topo: true, G, R, parts: list.map((x, k) => ({ bid: x.id, name: x.name, geom: x.geom, mat: keys[k] })), size: simSize(), time: performance.now() - t0,
    freeze: new Set([...fixed, ...loadNodes]), vol0: list.reduce((s, x) => s + Math.abs(massProps(x.geom).V || 0), 0) };
  topoBuild(r); return r;
}
// 결과 형상을 새 바디(불러온 메시 피처)로 — 원래 바디는 숨김
function topoToBody(r, name) {
  if (!r.tri.length) throw new Error('남은 칸이 없습니다 — 보일 밀도 기준을 낮추세요');
  const m = buildMesh(r.tri, name), key = 'm' + hashStr(b64Of(m.v) + '|' + b64Of(m.i));
  if (!meshStore.has(key)) meshStore.set(key, m);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity;
  for (let k = 0; k < m.v.length; k += 3) { x0 = Math.min(x0, m.v[k]); x1 = Math.max(x1, m.v[k]); y0 = Math.min(y0, m.v[k + 1]); y1 = Math.max(y1, m.v[k + 1]); z0 = Math.min(z0, m.v[k + 2]); }
  const ids = r.parts.map(p => p.bid), fid = state.nextFid;
  quickAdd('mesh', { exact: true, x: +((x0 + x1) / 2).toFixed(6), y: +((y0 + y1) / 2).toFixed(6), z: +z0.toFixed(6) }, { src: key, fname: name, fext: 'stl', scale: 1, yup: false, fill: false, keep: 100 });
  const nb = 'b' + fid;
  if (findBody(nb)) { (state.props[nb] ||= {}).mat = simMatKey(findBody(ids[0]) || { id: '' }); for (const id of ids) (state.props[id] ||= {}).hidden = true; persist(); regen(); }
  return { id: nb, open: m.open };
}
function topoMakeBody() {
  const r = sim.result; if (!r || !r.topo) return;
  try {
    const base = r.parts[0].name, out = topoToBody(r, `${base} 최적화`.slice(0, 60));
    closeSim(); selectOnly(out.id); rebuildScene(); renderPanel();
    flash(`최적화 결과를 새 바디로 만들었습니다 — 원래 바디는 숨겼습니다${out.open ? ` (열린 모서리 ${out.open}개)` : ''}`);
  } catch (e) { flash(e.message || String(e)); }
}
function topoExportSTL() {
  const r = sim.result; if (!r || !r.topo) return;
  if (propLocked()) { flash(PROP_LOCK_MSG); return; }
  if (!r.tri.length) { flash('남은 칸이 없습니다 — 보일 밀도 기준을 낮추세요'); return; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(r.tri), 3));
  const grp = new THREE.Group(), m = new THREE.Mesh(g); m.name = 'topology'; grp.add(m); grp.updateMatrixWorld(true);
  D.openText('STL 내보내기', '위상 최적화 결과(지금 보이는 형상)를 mm 단위로 내보냈습니다. 3D 프린터 슬라이서(Cura, PrusaSlicer 등)에서 열 수 있습니다.', new STLExporter().parse(grp, { binary: false }), 'draftline-topology.stl');
  g.dispose();
}
function topoChartSVG(h) {
  if (h.length < 2) return '';
  const W = 260, H = 70, lo = Math.min(...h), hi = Math.max(...h), sp = hi - lo || 1;
  const pts = h.map((v, i) => `${(4 + (W - 8) * i / (h.length - 1)).toFixed(1)},${(6 + (H - 12) * (1 - (v - lo) / sp)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px;display:block;margin-top:6px" role="img" aria-label="반복마다 컴플라이언스"><polyline points="${pts}" fill="none" stroke="${TOPO_COL}" stroke-width="2"/></svg>`;
}
function topoResultHTML(r) {
  const R = r.R, vol = 100 * R.vol, ratio = R.c / R.c0, keptPct = r.vol0 ? 100 * r.keptVol / r.vol0 : 0, h = R.hist.map(v => v / R.c0);
  return `<section><h2>결과</h2><dl class="info"><dt>남긴 부피 (밀도 합)</dt><dd style="font-weight:600">${vol.toFixed(1)}% (목표 ${fmt(100 * R.vf)}%)</dd>
    <dt>컴플라이언스 (작을수록 단단함)</dt><dd>꽉 찬 바디의 ${fmt(ratio)}배 · ${fmt(R.c0)} → ${fmt(R.c)} N·mm</dd>
    <dt>최대 변위</dt><dd>${fmtSmall(R.u0)} → ${fmtSmall(R.u)} mm</dd>
    <dt>보이는 형상</dt><dd>칸 ${r.kept}개 · 부피 ${fmt(r.keptVol)} mm³ (원래의 ${keptPct.toFixed(1)}%)</dd>
    <dt>요소 / 계산</dt><dd>${R.ne}개 · 반복 ${R.loops}회 · ${(r.time / 1000).toFixed(1)} s</dd></dl>
    <p class="hint" style="margin-top:6px">반복마다 컴플라이언스 (꽉 찬 바디 = 1): ${fmt(h[0])} → ${fmt(h[h.length - 1])}</p>${topoChartSVG(h)}
    ${R.gray > 0.25 ? `<p class="hint">중간 밀도(회색) 칸이 ${Math.round(100 * R.gray)}%로 많습니다 — 반복 수를 늘리거나 격자를 정밀로 올리면 경계가 또렷해집니다.</p>` : ''}
    ${R.change > 0.01 && R.loops >= sim.tIt ? `<p class="hint">반복 수 안에 다 수렴하지 않았습니다 (마지막 변화 ${R.change.toFixed(3)}) — 반복 수를 늘려 보세요.</p>` : ''}
    <label class="hint" for="tpThr" style="display:block;margin-top:10px">보일 밀도 기준 ${sim.tThr.toFixed(2)}</label><input type="range" id="tpThr" min="0.1" max="0.9" step="0.05" value="${sim.tThr}" style="width:100%">
    <div class="row" style="margin-top:6px"><label class="hint"><input type="checkbox" id="tpSmooth" ${sim.tSmooth ? 'checked' : ''}> 매끄럽게</label><label class="hint"><input type="checkbox" id="smShow" ${sim.show ? 'checked' : ''}> 결과 보기</label></div>
    <div class="row" style="margin-top:8px"><button class="btn primary" id="tpBody">결과를 새 바디로</button><button class="btn" id="tpStl">STL로 내보내기</button></div>
    <p class="hint" style="margin-top:8px">초록 형상 = 남길 재료, 흐린 형상 = 원래 바디. 고정면·하중면에 닿은 칸은 늘 남깁니다. "결과를 새 바디로"는 지금 보이는 형상을 불러온 메시 바디로 만들고 원래 바디를 숨깁니다(실행 취소 가능) — 이를 참고해 다시 모델링하거나 그대로 3D 프린팅에 쓰세요. 작은 정육면체 격자 위의 SIMP 밀도법(벌점 3, 필터 반지름 1.5칸) 결과라 경계가 계단 모양이고, 같은 하중 조건 하나에 대한 제안입니다 — 만든 뒤 정적 해석으로 응력을 꼭 확인하세요.</p></section>`;
}
function renderTopoPanel() {
  const b = simBody(), list = simBodies(), mk = simMatKey(b), M = MECH[mk], cand = bodies.filter(x => !isHole(x)), others = cand.filter(x => x.id !== b.id);
  let h = `<section><h2>구조 해석 · 위상 최적화</h2>${simKindSegs()}<div class="fields">
    <label for="smBody">바디</label><select id="smBody">${opts(cand.map(x => [x.id, x.name]), b.id)}</select>
    <label for="smMat">재질</label><select id="smMat">${opts(matOpts, mk)}</select></div>
    <p class="hint" style="margin-top:6px">${esc(mechLine(M))}</p>${simNoMech(b) ? `<p class="hint">밀도만 직접 넣은 재질이라 강철 값으로 계산합니다.</p>` : ''}</section>`;
  if (others.length) {
    h += `<section><h2>함께 해석할 바디</h2><div style="display:flex;flex-direction:column;gap:6px">`;
    for (const x of others) {
      const on = sim.with.includes(x.id), xk = simMatKey(x), full = !on && list.length >= SIM_MAXB;
      h += `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);gap:6px;align-items:center">
        <input type="checkbox" id="smW_${esc(x.id)}" data-smwith="${esc(x.id)}" ${on ? 'checked' : ''} ${full ? 'disabled' : ''} aria-label="함께 해석">
        <label for="smW_${esc(x.id)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px" translate="no">${esc(x.name)}</label>
        <select data-smmat="${esc(x.id)}" aria-label="재질" ${on ? '' : 'disabled'}>${opts(matOpts, xk)}</select></div>`;
    }
    h += `</div><p class="hint" style="margin-top:6px">체크한 바디를 한 설계 공간으로 함께 최적화합니다(결과는 바디 하나). 최대 ${SIM_MAXB}개.</p></section>`;
  }
  const pickBtn = (k, label, col, n) => `<div class="row" style="align-items:center"><button class="btn${sim.pick === k ? ' primary' : ''}" data-simpick="${k}" style="flex:1"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${col};margin-right:6px"></span>${label}${sim.pick === k ? ' — 면 클릭' : ''}</button><span class="muted" style="min-width:34px;text-align:right">${n}개</span>${n ? `<button class="btn" data-simclear="${k}" title="모두 지우기">✕</button>` : ''}</div>`;
  h += `<section><h2>경계 조건</h2><div style="display:flex;flex-direction:column;gap:6px">${pickBtn('fix', '1. 고정면 고르기', '#3d72c8', sim.fix.length)}${pickBtn('load', '2. 하중면 고르기', '#e07b24', sim.load.length)}</div>
    <div class="fields" style="margin-top:10px"><label for="smF">힘 (N)</label><input id="smF" inputmode="decimal" value="${esc(sim.force)}">
    <label for="smDir">방향</label><select id="smDir">${opts(DIRS, sim.dir)}</select>
    <label for="tpVf">남길 부피 (%)</label><input id="tpVf" value="${esc(String(sim.tVf))}">
    <label for="tpIt">반복 수</label><input id="tpIt" inputmode="numeric" value="${esc(String(sim.tIt))}">
    <label for="tpDen">격자</label><select id="tpDen">${opts(Object.entries(TOPO_DENS).map(([k, v]) => [k, v[1]]), sim.tDen)}</select></div>
    <p class="hint" style="margin-top:6px">하중을 받치는 데 덜 쓰이는 재료를 빼서, 남길 부피(예: 40%)로 가장 단단한 모양을 찾습니다. 고정면·하중면·힘은 정적 해석과 같습니다. 반복마다 바디 전체를 다시 풀기 때문에 보통 격자로 수십 초 걸립니다.</p>
    ${sim.err ? `<p class="dlg-err">${esc(sim.err)}</p>` : ''}
    <div class="row" style="margin-top:8px">${sim.running ? `<button class="btn" id="smCancel">취소</button><span class="hint" id="simProg">${esc(sim.prog)}</span>` : `<button class="btn primary" id="smRun">최적화 실행</button>`}<button class="btn" id="smClose">닫기</button></div></section>`;
  const r = sim.result;
  if (r && r.topo) h += topoResultHTML(r);
  else if (!sim.running) h += `<section><p class="hint">순서: ① 고정면을 화면에서 클릭 → ② 하중면을 클릭 → 힘·방향과 남길 부피 입력 → 최적화 실행. 결과는 남길 재료(초록)를 원래 바디(흐리게) 안에 보여 주고, 새 바디나 STL로 꺼낼 수 있습니다.</p></section>`;
  panel.innerHTML = h;
}
// 응력이 높은 곳 찾기: 항복강도 대비 비율이 큰 순서로 고르되(재질마다 견디는 힘이 다르므로) 가까운 곳은 한 부위로 묶음 → 원인 추정
function findHotspots(G, R, fixed, loadNodes, sys, list) {
  const h = Math.max(G.hx, G.hy, G.hz), diag = Math.hypot(G.nx * G.hx, G.ny * G.hy, G.nz * G.hz), rad = Math.max(5 * h, diag * 0.16), nm = R.nm || 1;
  const fixSet = new Set(fixed), cand = [];
  // 절점마다 가장 위험한 재질 쪽 값 (vm, 비율, 바디 번호, 만나는 바디 수)
  for (let g = 0; g < R.map.length; g++) {
    const m = R.map[g]; if (m < 0 || fixSet.has(g)) continue;
    let best = -1, br = 0, n = 0;
    for (let q = 0; q < nm; q++) { const o = m * nm + q; if (!R.cntk[o]) continue; n++; const r = R.NVk[o] / sys[q]; if (r > br || best < 0) { br = r; best = q; } }
    if (best >= 0) cand.push({ g, r: br, k: best, vm: R.NVk[m * nm + best], multi: n > 1 });
  }
  cand.sort((a, b) => b.r - a.r);
  const top = cand.length ? cand[0].r : 0, fixP = fixed.map(id => nodePos(G, id)), loadP = loadNodes.map(id => nodePos(G, id)), out = [];
  const near = (lst, p, d) => lst.some(q => q.distanceToSquared(p) < d * d);
  for (const c of cand) {
    if (c.r < top * 0.45 || out.length >= 5) break;
    const id = c.g, vm = c.vm, p = nodePos(G, id); if (out.some(o => o.p.distanceTo(p) < rad)) continue;
    // 이미 고른 부위와 높은 응력으로 이어져 있으면(같은 모서리선 등) 같은 부위
    if (out.some(o => { if (o.k !== c.k) return false; for (let t = 1; t < 8; t++) { const q = sampleField(G, R, o.p.clone().lerp(p, t / 8), c.k); if (!q || q.vm < 0.7 * Math.min(o.vm, vm)) return false; } return true; })) continue;
    const w = nodeWeight(G, id);
    let why, tip;
    if (c.multi) { why = '서로 다른 바디가 맞닿은 경계'; tip = '재질의 단단함 차이로 경계에 힘이 몰립니다 — 맞닿는 면적을 넓히거나 약한 쪽 재질을 바꿔 보세요'; }
    else if (w >= 5 && w <= 7) { why = '안쪽으로 꺾인 모서리 (응력 집중)'; tip = '모서리에 모깎기(R)를 넣거나 크게 하면 줄어듭니다'; }
    else if (near(fixP, p, 2.5 * h)) { why = '고정된 면의 가장자리'; tip = '붙잡힌 곳 끝에 힘이 몰립니다 — 고정 면적을 넓히거나 이 부분을 두껍게'; }
    else if (near(loadP, p, 2.5 * h)) { why = '힘이 직접 걸리는 부분'; tip = '하중을 넓은 면으로 나누거나 이 부분을 두껍게'; }
    else { why = '굽힘·인장이 큰 부분'; tip = '이 단면의 두께나 폭을 늘리면 줄어듭니다'; }
    out.push({ id, p, vm, k: c.k, body: list && list[c.k] ? list[c.k].name : '', sf: sys[c.k] / Math.max(1e-12, vm), why, tip });
  }
  return out;
}
const markTex = new Map();
function markerTexture(n, col) {
  const k = n + col; if (markTex.has(k)) return markTex.get(k);
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = col; x.beginPath(); x.arc(32, 32, 28, 0, TAU); x.fill(); x.lineWidth = 4; x.strokeStyle = '#ffffff'; x.stroke();
  x.fillStyle = '#ffffff'; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; markTex.set(k, t); return t;
}
const sfColor = sf => sf < 1 ? '#8c2a9e' : sf < 2 ? '#d0453a' : '#c98a12';
// 결과 색을 고르게 칠하려고 표면 삼각형을 긴 변 기준으로 반씩 나눔 (변 길이 ≤ maxLen, 삼각형 수 상한)
function subdivide(src, maxLen, cap) {
  let cur = Float32Array.from(src), m2 = maxLen * maxLen;
  for (let pass = 0; pass < 14; pass++) {
    const n = cur.length / 9; let split = 0;
    for (let t = 0; t < n; t++) { const o = t * 9, d = (i, j) => (cur[o + i] - cur[o + j]) ** 2 + (cur[o + i + 1] - cur[o + j + 1]) ** 2 + (cur[o + i + 2] - cur[o + j + 2]) ** 2; if (Math.max(d(0, 3), d(3, 6), d(6, 0)) > m2) split++; }
    if (!split || (n + split) > cap / 3) break;
    const out = new Float32Array((n + split) * 9); let w = 0;
    for (let t = 0; t < n; t++) {
      const o = t * 9, P = k => [cur[o + 3 * k], cur[o + 3 * k + 1], cur[o + 3 * k + 2]], A = P(0), B = P(1), C = P(2);
      const l = (x, y) => (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2, ab = l(A, B), bc = l(B, C), ca = l(C, A), mx = Math.max(ab, bc, ca);
      if (mx <= m2) { out.set(A, w); out.set(B, w + 3); out.set(C, w + 6); w += 9; continue; }
      // 가장 긴 변의 가운데에서 둘로 (감기 방향 유지)
      const [X, Y, Z] = mx === ab ? [A, B, C] : mx === bc ? [B, C, A] : [C, A, B], M = [(X[0] + Y[0]) / 2, (X[1] + Y[1]) / 2, (X[2] + Y[2]) / 2];
      out.set(X, w); out.set(M, w + 3); out.set(Z, w + 6); out.set(M, w + 9); out.set(Y, w + 12); out.set(Z, w + 15); w += 18;
    }
    cur = out;
  }
  return cur;
}
const niceScale = k => { if (!(k > 0) || !isFinite(k)) return 1; const e = Math.pow(10, Math.floor(Math.log10(k))), m = k / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
const fmtSmall = v => v === 0 ? '0' : Math.abs(v) >= 0.01 ? fmt(v) : v.toExponential(2);
function buildSimGeom() {
  const r = sim.result; if (!r) return; const k = sim.scale;
  if (r.modal) { buildModeGeom(); return; }
  if (r.thermal) { buildThermalGeom(); return; }
  if (r.topo) { buildTopoGeom(); return; }
  let maxD = 0; if (sim.mode === 'disp') for (const pt of r.parts) for (let i = 0; i < pt.vU.length; i += 3) maxD = Math.max(maxD, Math.hypot(pt.vU[i], pt.vU[i + 1], pt.vU[i + 2]));
  if (sim.disp) for (const g of sim.disp.values()) g.dispose();
  sim.disp = new Map();
  for (const pt of r.parts) {
    const a = pt.surf, n = a.length / 3, pos = new Float32Array(a.length), col = new Float32Array(a.length), fc = sim.mode === 'fat' ? fatCurve(pt.mat, fatKs()) : null;
    for (let i = 0; i < n; i++) {
      pos[3 * i] = a[3 * i] + pt.vU[3 * i] * k; pos[3 * i + 1] = a[3 * i + 1] + pt.vU[3 * i + 1] * k; pos[3 * i + 2] = a[3 * i + 2] + pt.vU[3 * i + 2] * k;
      let c;
      if (sim.mode === 'fat') { const N = fc ? fatEval(fc, pt.vVm[i], fatR(), sim.fMean, sim.fN).life : Infinity; c = N === Infinity ? [0.74, 0.77, 0.8] : heat(lifeT(N)); }
      else if (sim.mode === 'risk') {
        // 그 바디 재질의 항복강도 대비 비율: 기준 미만은 회색, 기준~100%는 노랑→빨강, 항복 초과는 보라
        const q = pt.vR[i], th = sim.riskPct / 100;
        c = q < th ? [0.74, 0.77, 0.8] : q >= 1 ? [0.55, 0.16, 0.62] : heat(0.75 + 0.25 * (q - th) / Math.max(1e-9, 1 - th));
      } else c = heat(sim.mode === 'disp' ? (maxD ? Math.hypot(pt.vU[3 * i], pt.vU[3 * i + 1], pt.vU[3 * i + 2]) / maxD : 0) : (r.maxS ? pt.vVm[i] / r.maxS : 0));
      col[3 * i] = c[0]; col[3 * i + 1] = c[1]; col[3 * i + 2] = c[2];
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    sim.disp.set(pt.bid, g);
  }
  r.legendMax = sim.mode === 'disp' ? maxD : r.maxS;
}
function hotList(r) {
  if (!r.hot || !r.hot.length) return `<p class="hint">두드러지게 응력이 몰린 곳이 없습니다.</p>`;
  const multi = r.parts.length > 1;
  let h = `<div style="display:flex;flex-direction:column;gap:4px">`;
  r.hot.forEach((x, i) => {
    const st = x.sf < 1 ? '항복 초과' : x.sf < 2 ? '주의' : '여유';
    h += `<button class="hot" data-hot="${i}" style="display:grid;grid-template-columns:22px 1fr;gap:2px 8px;text-align:left;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--canvas)">
      <span style="grid-row:span ${multi ? 4 : 3};width:20px;height:20px;border-radius:50%;background:${sfColor(x.sf)};color:#fff;font-size:11px;font-weight:600;display:grid;place-items:center">${i + 1}</span>
      ${multi ? `<span style="font-size:12px"><span translate="no">${esc(x.body)}</span> · ${esc(MECH[r.parts[x.k].mat].n)}</span>` : ''}
      <span style="font-size:12px"><b>${fmt(x.vm)} MPa</b> · 안전율 ${x.sf >= 100 ? '100+' : fmt(x.sf)} <span style="color:${sfColor(x.sf)}">${st}</span></span>
      <span style="font-size:12px">${esc(x.why)}</span><span class="hint">${esc(x.tip)}</span></button>`;
  });
  return h + `</div><p class="hint" style="margin-top:6px">${multi ? '각 바디 재질의 항복강도 대비 응력이 큰 순서입니다' : '응력이 큰 순서입니다'}(최대의 45% 이상인 곳, 가까운 곳은 하나로 묶음). 누르면 그 위치로 화면을 옮깁니다.</p>`;
}
function focusHot(i) {
  const r = sim.result, x = r && r.hot && r.hot[i]; if (!x) return;
  const u = V3(r.R.U[3 * x.id], r.R.U[3 * x.id + 1], r.R.U[3 * x.id + 2]), p = x.p.clone().addScaledVector(u, sim.scale);
  const size = r.size, dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(p); camera.position.copy(p).addScaledVector(dir, size * 0.9); camera.near = size / 200; camera.far = size * 100; camera.updateProjectionMatrix(); controls.update(); draw();
  flash(`${i + 1}번: ${x.why} — ${fmt(x.vm)} MPa`);
}
function updSimProg() { const el = document.getElementById('simProg'); if (el) el.textContent = sim.prog; }
const mechLine = M => `${M.n} · E ${M.E.toLocaleString()} MPa · ν ${M.nu} · 항복강도 ${M.sy} MPa`;
const fmtAlpha = a => `${+(a * 1e6).toPrecision(3)} ×10⁻⁶/K`;
// 압력면마다 값 칸 (MPa, 음수 = 당김)
const prsRows = () => sim.prs.map((fc, i) => `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:6px;align-items:center;margin-left:16px"><span class="hint" style="min-width:22px">#${i + 1}</span><input data-prv="${i}" value="${esc(String(fc.v))}" aria-label="압력면 ${i + 1} (MPa)"><span class="muted">MPa</span><button class="btn" data-thdel="prs:${i}" title="빼기">✕</button></div>`).join('');
// 자중 칸
function swHTML(list) {
  let h = `<div class="row" style="margin-top:10px"><label class="hint"><input type="checkbox" id="smSw" ${sim.sw ? 'checked' : ''}> 자중 — 바디 스스로의 무게</label></div>`;
  if (!sim.sw) return h;
  const W = list.reduce((a, x) => a + Math.abs(massProps(x.geom).V) * simRho(x) * 1e-6 * GRAV * sim.swG, 0);
  return h + `<div class="fields" style="margin-top:6px"><label for="smSwD">자중 방향</label><select id="smSwD">${opts(SW_DIRS, sim.swDir)}</select><label for="smSwG">가속도 (g)</label><input id="smSwG" value="${esc(String(sim.swG))}"></div>
    <p class="hint" style="margin-top:6px"><span id="smSwW">무게 ${fmtSmall(W)} N</span> <span>(부피 × 재질 밀도 × 9.81 m/s²). 가속도 1 g = 가만히 놓인 상태, 들어 올리거나 충격을 받는 상황은 2~5 g처럼 키웁니다.</span></p>`;
}
// 정적 해석의 열팽창 하중 칸: 없음 / 고르게 ΔT / 열 해석 결과 온도 − 기준 온도
function thLoadHTML(list) {
  let h = `<h2 style="margin-top:14px">열팽창</h2><div class="fields"><label for="smTh">열 하중</label><select id="smTh">${opts(TH_LOADS, sim.th)}</select>`;
  if (sim.th === 'dt') h += `<label for="smDT">온도 변화 ΔT (°C)</label><input id="smDT" value="${esc(String(sim.dT))}">`;
  if (sim.th === 'field') h += `<label for="smTref">기준 온도 (°C)</label><input id="smTref" value="${esc(String(sim.tRef))}">`;
  h += `</div>`;
  if (sim.th === 'none') return h + `<p class="hint" style="margin-top:6px">온도가 바뀌면 재료가 늘거나 줄어듭니다. 고정면이 그 움직임을 막으면 힘이 없어도 응력이 생깁니다 — 켜면 힘 대신(또는 힘과 함께) 온도 변화로 해석합니다.</p>`;
  const al = [...new Set(list.map(simMatKey))].map(k => `${MECH[k].n} α ${fmtAlpha(MECH[k].a || 0)}`).join(' · ');
  if (sim.th === 'dt') return h + `<p class="hint" style="margin-top:6px">바디 전체가 ΔT만큼 고르게 데워지거나(+) 식은(−) 것으로 봅니다. ${esc(al)}. 하중면은 고르지 않아도 됩니다.</p>`;
  const t = thermFor(list);
  return h + `<p class="hint" style="margin-top:6px">${t ? `열 해석 결과 ${fmtDeg(t.tmin)} ~ ${fmtDeg(t.tmax)} °C를 씁니다 — 곳마다 (온도 − 기준 온도)만큼 늘어납니다. 기준 온도 = 응력이 없던(조립한) 때의 온도.` : '열 해석 결과가 없습니다 — 같은 바디로 위의 "열" 해석을 먼저 실행하세요.'} ${esc(al)}. 하중면은 고르지 않아도 됩니다.</p>`;
}
const matOpts = MATERIALS.filter(m => MECH[m[0]]).map(m => [m[0], m[1]]);
function renderSimPanel() {
  const b = simBody();
  if (!b) { sim.open = false; renderPanel(); return; }
  const list = simBodies();
  if (sim.result && (simKindOf(sim.result) !== sim.kind || sim.result.parts.length !== list.length || sim.result.parts.some((p, i) => p.geom !== list[i].geom || p.mat !== simMatKey(list[i]) || (p.rho != null && p.rho !== simRho(list[i]))))) simInvalidate();
  if (sim.kind === 'thermal') { renderThermalPanel(); return; }
  if (sim.kind === 'topo') { renderTopoPanel(); return; }
  const mk = simMatKey(b), M = MECH[mk], cand = bodies.filter(x => !isHole(x)), others = cand.filter(x => x.id !== b.id), modal = sim.kind === 'modal', buck = sim.kind === 'buckle';
  let h = `<section><h2>${modal ? '구조 해석 · 고유 진동수' : buck ? '구조 해석 · 좌굴' : '구조 해석 · 선형 정적'}</h2>
    ${simKindSegs()}<div class="fields">
    <label for="smBody">바디</label><select id="smBody">${opts(cand.map(x => [x.id, x.name]), b.id)}</select>
    <label for="smMat">재질</label><select id="smMat">${opts(matOpts, mk)}</select></div>
    <p class="hint" style="margin-top:6px">${esc(mechLine(M))}${modal ? ` · 밀도 ${fmt(simRho(b))} g/cm³` : ''}</p>${simNoMech(b) ? `<p class="hint">밀도만 직접 넣은 재질이라 강철 값으로 계산합니다.</p>` : ''}</section>`;
  if (others.length) {
    h += `<section><h2>함께 해석할 바디</h2><div style="display:flex;flex-direction:column;gap:6px">`;
    for (const x of others) {
      const on = sim.with.includes(x.id), xk = simMatKey(x), full = !on && list.length >= SIM_MAXB;
      h += `<div style="display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);gap:6px;align-items:center">
        <input type="checkbox" id="smW_${esc(x.id)}" data-smwith="${esc(x.id)}" ${on ? 'checked' : ''} ${full ? 'disabled' : ''} aria-label="함께 해석">
        <label for="smW_${esc(x.id)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px" translate="no">${esc(x.name)}</label>
        <select data-smmat="${esc(x.id)}" aria-label="재질" ${on ? '' : 'disabled'}>${opts(matOpts, xk)}</select></div>`;
      if (on) h += `<p class="hint" style="margin:-2px 0 2px 26px">${esc(mechLine(MECH[xk]))}${simNoMech(x) ? ' · 밀도만 직접 넣은 재질이라 강철 값' : ''}</p>`;
    }
    h += `</div><p class="hint" style="margin-top:6px">체크한 바디를 함께 한 격자로 풉니다. 맞닿은 면은 서로 붙은 것(용접·접착)으로 계산하고, 바디마다 고른 재질의 단단함(탄성계수)과 항복강도를 씁니다. 고정면·하중면은 어느 바디에서든 고를 수 있습니다. 최대 ${SIM_MAXB}개.</p></section>`;
  }
  const pickBtn = (k, label, col, n) => `<div class="row" style="align-items:center"><button class="btn${sim.pick === k ? ' primary' : ''}" data-simpick="${k}" style="flex:1"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${col};margin-right:6px"></span>${label}${sim.pick === k ? ' — 면 클릭' : ''}</button><span class="muted" style="min-width:34px;text-align:right">${n}개</span>${n ? `<button class="btn" data-simclear="${k}" title="모두 지우기">✕</button>` : ''}</div>`;
  const runRow = `${sim.err ? `<p class="dlg-err">${esc(sim.err)}</p>` : ''}
    <div class="row" style="margin-top:8px">${sim.running ? `<button class="btn" id="smCancel">취소</button><span class="hint" id="simProg">${esc(sim.prog)}</span>` : `<button class="btn primary" id="smRun">해석 실행</button>`}<button class="btn" id="smClose">닫기</button></div>`;
  if (modal) h += `<section><h2>경계 조건</h2><div style="display:flex;flex-direction:column;gap:6px">${pickBtn('fix', '1. 고정면 고르기', '#3d72c8', sim.fix.length)}${pickBtn('rol', '롤러면 고르기', SUP_COL.rol, sim.rol.length)}</div>
    <div class="fields" style="margin-top:10px"><label for="smN">구할 모드 수</label><select id="smN">${opts(Array.from({ length: MODE_MAX }, (_, i) => [String(i + 1), String(i + 1)]), String(sim.nModes))}</select>
    <label for="smDen">격자</label><select id="smDen">${opts(Object.entries(DENS).map(([k, v]) => [k, v[1]]), sim.density)}</select></div>
    <p class="hint" style="margin-top:6px">고정면은 움직이지 않게 붙잡는 면(볼트 자리·바닥 등)입니다. 힘은 필요 없습니다 — 바디가 스스로 흔들리는 주파수(고유 진동수)와 그때의 모양을 낮은 것부터 구합니다. 같은 면을 다시 누르면 빠집니다.</p>
    <p class="hint" style="margin-top:6px">롤러면은 면에 수직인 방향만 막고 면을 따라서는 미끄러지는 받침입니다(레일·매끈한 바닥·대칭면). 부품을 반으로 잘라 자른 면을 롤러로 두면 대칭 절반만 풀 수 있습니다.</p>
    ${runRow}</section>`;
  else h += `<section><h2>경계 조건</h2><div style="display:flex;flex-direction:column;gap:6px">${pickBtn('fix', '1. 고정면 고르기', SUP_COL.fix, sim.fix.length)}${pickBtn('rol', '롤러면 고르기', SUP_COL.rol, sim.rol.length)}${pickBtn('load', '2. 하중면 고르기', SUP_COL.load, sim.load.length)}${pickBtn('prs', '압력면 고르기', SUP_COL.prs, sim.prs.length)}${prsRows()}</div>
    <div class="fields" style="margin-top:10px"><label for="smF">힘 (N)</label><input id="smF" inputmode="decimal" value="${esc(sim.force)}">
    <label for="smDir">방향</label><select id="smDir">${opts(DIRS, sim.dir)}</select>
    ${buck ? `<label for="smNb">구할 좌굴 모양 수</label><select id="smNb">${opts(Array.from({ length: BK_MAX }, (_, i) => [String(i + 1), String(i + 1)]), String(sim.nBk))}</select>` : ''}
    <label for="smDen">격자</label><select id="smDen">${opts(Object.entries(DENS).map(([k, v]) => [k, v[1]]), sim.density)}</select></div>
    ${swHTML(list)}
    ${thLoadHTML(list)}
    ${buck ? `<p class="hint" style="margin-top:6px">좌굴은 누르는(압축) 하중에서 기둥·얇은 판이 옆으로 꺾이는 현상입니다. 정적 해석과 같은 고정면·하중면·힘으로 응력을 구한 뒤, 하중을 몇 배로 키우면 꺾이는지(하중 배수)와 그 모양을 낮은 것부터 구합니다.</p>` : ''}
    <p class="hint" style="margin-top:6px">고정면은 움직이지 않게 붙잡는 면(볼트 자리·바닥 등), 하중면은 힘이 걸리는 면입니다. 힘은 고른 하중면 전체에 고르게 나눠 걸립니다. 같은 면을 다시 누르면 빠집니다. 1 kgf ≈ 9.8 N.</p>
    <p class="hint" style="margin-top:6px">롤러면은 면에 수직인 방향만 막고 면을 따라서는 미끄러지는 받침입니다(레일·매끈한 바닥·대칭면). 부품을 반으로 잘라 자른 면을 롤러로 두면 대칭 절반만 풀 수 있습니다. 압력면은 면 전체를 고르게 누르는 압력(유체·공기·쌓인 짐)이고 음수면 당깁니다. 1 bar = 0.1 MPa.</p>
    ${sim.err ? `<p class="dlg-err">${esc(sim.err)}</p>` : ''}
    <div class="row" style="margin-top:8px">${sim.running ? `<button class="btn" id="smCancel">취소</button><span class="hint" id="simProg">${esc(sim.prog)}</span>` : `<button class="btn primary" id="smRun">해석 실행</button>`}<button class="btn" id="smClose">닫기</button></div></section>`;
  const r = sim.result;
  if (r && r.buckle) h += buckleResultHTML(r);
  else if (r && r.modal) h += modalResultHTML(r);
  else if (r) {
    const multi = r.parts.length > 1, sf = r.sf, sfc = sf < 1 ? 'var(--c1)' : sf < 2 ? 'var(--c2)' : 'var(--c3)', verdict = sf < 1 ? '항복(영구 변형·파손) 예상' : sf < 2 ? '여유가 적음' : '안전';
    const sfTxt = v => v >= 100 ? '100 이상' : fmt(v), sfCol = v => v < 1 ? 'var(--c1)' : v < 2 ? 'var(--c2)' : 'var(--c3)';
    const lg = 'linear-gradient(90deg,' + [0, 0.25, 0.5, 0.75, 1].map(t => { const c = heat(t); return `rgb(${c.map(v => Math.round(v * 255)).join(',')})`; }).join(',') + ')';
    h += `<section><h2>결과</h2><dl class="info"><dt>최대 응력 (폰 미제스)</dt><dd>${fmt(r.R.maxVm)} MPa</dd><dt>최대 변위</dt><dd>${fmtSmall(r.R.maxU)} mm</dd>
      <dt>안전율 (항복 ÷ 최대 응력)</dt><dd style="color:${sfc};font-weight:600">${sfTxt(sf)} · ${verdict}</dd>
      ${r.th ? `<dt>열팽창 하중</dt><dd>${r.th.kind === 'dt' ? `ΔT ${r.th.dT > 0 ? '+' : ''}${fmtDeg(r.th.dT)} °C (고르게)` : `열 해석 온도 ${fmtDeg(r.th.lo)} ~ ${fmtDeg(r.th.hi)} °C · 기준 ${fmtDeg(r.th.ref)} °C`}${r.F ? ` + 힘 ${fmt(r.F)} N` : ''}</dd>` : ''}${extRows(r)}
      <dt>요소 / 계산</dt><dd>${r.R.ne.toLocaleString()}개 · ${r.R.it}회 · ${(r.time / 1000).toFixed(1)} s</dd></dl>
      ${multi ? `<div class="cfgwrap" style="margin-top:10px"><table class="xtable"><thead><tr><th>바디</th><th>재질</th><th>최대 응력</th><th>안전율</th></tr></thead><tbody>${r.parts.map(p =>
        `<tr${p === r.worst ? ' style="font-weight:600"' : ''}><td translate="no">${esc(p.name)}</td><td>${esc(MATERIALS.find(m => m[0] === p.mat)[1])}</td><td class="n" style="white-space:nowrap">${fmt(p.maxVm)} MPa</td><td class="n" style="color:${sfCol(p.sf)}">${sfTxt(p.sf)}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint" style="margin-top:6px">전체 안전율은 가장 약한 바디(굵게 표시) 기준입니다. 같은 힘이라도 항복강도가 낮은 재질(플라스틱·고무 등)이 먼저 무리합니다.</p>` : ''}
      ${r.R.maxU > 0.02 * r.size ? `<p class="dlg-err">변형이 부품 크기의 ${fmt(100 * r.R.maxU / r.size)}%로 큽니다 — 작은 변형을 가정한 선형 해석이라 실제와 차이가 날 수 있고, 이 정도로 휘면 기능상 문제일 가능성이 높습니다.</p>` : ''}
      <div class="segs" style="margin-top:10px" role="group" aria-label="색으로 볼 값"><button data-simmode="vm" aria-pressed="${sim.mode === 'vm'}">응력</button><button data-simmode="disp" aria-pressed="${sim.mode === 'disp'}">변위</button><button data-simmode="risk" aria-pressed="${sim.mode === 'risk'}">무리</button><button data-simmode="fat" aria-pressed="${sim.mode === 'fat'}">수명</button></div>
      ${sim.mode === 'risk' ? `<div class="legend"><i style="background:#bcc4cc"></i><span>여유 있음 — 항복강도의 ${sim.riskPct}% 미만</span><i style="background:linear-gradient(90deg,#fbcc26,#db261f)"></i><span>무리가 감 — ${multi ? `항복강도의 ${sim.riskPct}~100% (바디마다 그 재질 기준)` : `${sim.riskPct}~100% (${fmt(r.M.sy * sim.riskPct / 100)}~${r.M.sy} MPa)`}</span><i style="background:#8c2a9e"></i><span>항복 초과 — 영구 변형·파손 위험</span></div>
      <label class="hint" for="smRisk" style="display:block;margin-top:8px">기준: 항복강도의 ${sim.riskPct}%</label><input type="range" id="smRisk" min="10" max="100" step="5" value="${sim.riskPct}" style="width:100%">`
      : sim.mode === 'fat' ? `<div style="height:12px;border-radius:3px;margin-top:10px;background:${lg}"></div>
      <div style="display:flex;justify-content:space-between;font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:3px"><span>≥ 10⁷</span><span>10⁵</span><span>≤ 10³</span></div>
      <div class="legend"><i style="background:#bcc4cc"></i><span>피로 한도 아래이거나 어림하지 않는 재질</span></div>`
      : `<div style="height:12px;border-radius:3px;margin-top:10px;background:${lg}"></div>
      <div style="display:flex;justify-content:space-between;font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:3px"><span>0</span><span>${sim.mode === 'disp' ? fmtSmall(r.legendMax) + ' mm' : fmt(r.legendMax) + ' MPa'}</span></div>`}
    </section>${fatHTML(r)}<section><h2>무리가 가는 부분</h2>${hotList(r)}
      <label class="hint" for="smScale" style="display:block;margin-top:10px">변형 배율 ×${fmtSmall(sim.scale)} ${sim.scale === r.auto ? '(자동)' : ''}</label>
      <input type="range" id="smScale" min="0" max="${r.auto * 3}" step="${r.auto / 20}" value="${sim.scale}" style="width:100%">
      <div class="row" style="margin-top:6px"><label class="hint"><input type="checkbox" id="smShow" ${sim.show ? 'checked' : ''}> 결과 색 보기</label></div>
      <p class="hint" style="margin-top:8px">작은 정육면체 격자로 근사한 선형 탄성 해석입니다(작은 변형 가정). 곡면·모서리는 계단 모양으로 근사되어 뾰족한 모서리의 응력은 실제보다 크게, 얇은 판의 굽힘 변위는 작게 나올 수 있습니다. 격자를 <b>정밀</b>로 올리면 정확해집니다. 설계 검토용 참고값으로 쓰세요.</p></section>`;
  } else if (!sim.running) h += modal ? `<section><p class="hint">순서: ① 고정면을 화면에서 클릭 → 구할 모드 수를 고르고 해석 실행. 결과는 모드마다 고유 진동수(Hz)·방향별 유효 질량과 흔들리는 모양(재생)으로 보여 줍니다.</p></section>`
    : buck ? `<section><p class="hint">순서: ① 고정면을 화면에서 클릭 → ② 누르는 하중면을 클릭 → 힘과 방향 입력 → 해석 실행. 결과는 좌굴 하중 배수·임계 하중과 꺾이는 모양(재생)으로 보여 줍니다.</p></section>`
    : `<section><p class="hint">순서: ① 고정면을 화면에서 클릭 → ② 하중면을 클릭 → 힘과 방향 입력 → 해석 실행. 결과는 응력(색)과 과장한 변형 모양으로 보여 줍니다.</p></section>`;
  panel.innerHTML = h;
}
panel.addEventListener('click', ev => {
  if (!sim.open) return;
  const t = ev.target.closest('button'); if (!t) return;
  if (t.dataset.simpick) { sim.pick = sim.pick === t.dataset.simpick ? null : t.dataset.simpick; renderPanel(); }
  else if (t.dataset.simclear) { sim[t.dataset.simclear].length = 0; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smRun') { sim.pick = null; runSim(); }
  else if (t.id === 'smCancel') { cancelSolve(); sim.running = false; sim.prog = ''; renderPanel(); }
  else if (t.id === 'smClose') closeSim();
  else if (t.dataset.simmode) { sim.mode = t.dataset.simmode; buildSimGeom(); rebuildScene(); renderPanel(); }
  else if (t.dataset.hot) focusHot(+t.dataset.hot);
  else if (t.dataset.thgo) focusTemp(t.dataset.thgo);
  else if (t.dataset.thdel) { const [k, i] = t.dataset.thdel.split(':'); if (sim[k]) { sim[k].splice(+i, 1); simInvalidate(); rebuildScene(); renderPanel(); } }
  else if (t.dataset.simkind) { if (sim.running || sim.kind === t.dataset.simkind) return; sim.kind = t.dataset.simkind; stopModeAnim(); simInvalidate(); sim.err = ''; sim.pick = simFirstPick(); rebuildScene(); renderPanel(); }
  else if (t.dataset.simmi) { sim.modeIdx = +t.dataset.simmi; buildSimGeom(); rebuildScene(); renderPanel(); if (sim.play) startModeAnim(); }
  else if (t.id === 'tpBody') topoMakeBody();
  else if (t.id === 'tpStl') topoExportSTL();
  else if (t.id === 'smPlay') { sim.play = !sim.play; if (sim.play) startModeAnim(); else { stopModeAnim(); modeFrame(); } renderPanel(); }
}, true);
// 피로 설정은 정적 결과를 그대로 두고 수명만 다시 계산
const fatChanged = () => { if (sim.mode === 'fat' && sim.result) { buildSimGeom(); rebuildScene(); } renderPanel(); };
const setSimMat = (id, v) => { if (!MECH[v]) return; checkpoint(); (state.props[id] ||= {}).mat = v; delete state.props[id].dens; persist(); simInvalidate(); rebuildScene(); renderPanel(); };
panel.addEventListener('change', ev => {
  if (!sim.open) return; const t = ev.target;
  if (t.id === 'smBody') { simSetBodies(t.value, sim.with); sim.pick = simFirstPick(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smMat') setSimMat(sim.body, t.value);
  else if (t.dataset.smmat) setSimMat(t.dataset.smmat, t.value);
  else if (t.dataset.smwith) { const id = t.dataset.smwith; simSetBodies(sim.body, t.checked ? [...sim.with, id] : sim.with.filter(x => x !== id)); rebuildScene(); renderPanel(); }
  else if (t.id === 'smF') { const v = +t.value; if (v > 0) { sim.force = v; simInvalidate(); rebuildScene(); } renderPanel(); }
  else if (t.id === 'smDir') { sim.dir = t.value; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smDen') { sim.density = t.value; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smTh') { sim.th = t.value; sim.err = ''; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smDT') { let v; try { v = exprValue(t.value); } catch (_) { v = NaN; } if (isFinite(v) && v !== 0 && Math.abs(v) < 1e4) { sim.dT = v; simInvalidate(); rebuildScene(); } else flash('온도 변화 ΔT는 0이 아닌 수여야 합니다'); renderPanel(); }
  else if (t.id === 'smTref') { let v; try { v = exprValue(t.value); } catch (_) { v = NaN; } if (isFinite(v) && v > -273.15 && v < 1e5) { sim.tRef = v; simInvalidate(); rebuildScene(); } else flash('기준 온도는 −273.15 °C보다 높아야 합니다'); renderPanel(); }
  else if (t.id === 'ftR' || t.id === 'ftS' || t.id === 'ftM') { sim[{ ftR: 'fR', ftS: 'fSurf', ftM: 'fMean' }[t.id]] = t.value; fatChanged(); }
  else if (t.id === 'ftRv' || t.id === 'ftKs' || t.id === 'ftN') {
    let v; try { v = +exprValue(t.value); } catch (_) { v = NaN; }
    const [k, ok, msg] = { ftRv: ['fRv', v >= -1 && v < 1, '하중비 R은 −1 이상 1 미만이어야 합니다'], ftKs: ['fKs', v >= 0.1 && v <= 1, '표면 계수는 0.1 ~ 1이어야 합니다'], ftN: ['fN', v >= 1e3 && v <= 1e9, '목표 반복 수는 1000 ~ 1000000000이어야 합니다'] }[t.id];
    if (ok) { sim[k] = v; fatChanged(); } else { flash(msg); renderPanel(); }
  }
  else if (t.dataset.prv != null) {
    let v; try { v = +exprValue(t.value); } catch (_) { v = NaN; } const fc = sim.prs[+t.dataset.prv];
    if (fc && isFinite(v) && v !== 0 && Math.abs(v) <= 1e5) { fc.v = v; sim.prDef = v; simInvalidate(); rebuildScene(); } else flash('압력은 0이 아닌 수여야 합니다');
    renderPanel();
  }
  else if (t.id === 'smSw') { sim.sw = t.checked; sim.err = ''; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smSwD') { sim.swDir = t.value; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'smSwG') { let v; try { v = +exprValue(t.value); } catch (_) { v = NaN; } if (v > 0 && v <= 1e4) { sim.swG = v; simInvalidate(); rebuildScene(); } else flash('가속도는 0보다 커야 합니다 (보통 1 g)'); renderPanel(); }
  else if (t.id === 'smShow') { sim.show = t.checked; rebuildScene(); if (sim.show && sim.play && sim.result && sim.result.modal) startModeAnim(); }
  else if (t.dataset.thv != null) { // 고정 온도·열 입력 값
    const [k, i] = t.dataset.thv.split(':'), fc = sim[k] && sim[k][+i], v = exprValue(t.value);
    if (fc && isFinite(v) && (k === 'tfix' ? v > -273.15 && v < 1e5 : v >= 0 && v < 1e7)) { fc.v = v; if (k === 'tfix') sim.tDef = v; else sim.pDef = v; simInvalidate(); rebuildScene(); }
    else flash(k === 'tfix' ? '온도는 −273.15 °C보다 높아야 합니다' : '열 입력은 0 이상이어야 합니다');
    renderPanel();
  }
  else if (t.id === 'thConv') { sim.conv = t.checked; simInvalidate(); rebuildScene(); renderPanel(); }
  else if (t.id === 'thH' || t.id === 'thTa') {
    const v = exprValue(t.value), ok = t.id === 'thH' ? isFinite(v) && v > 0 && v <= 1e6 : isFinite(v) && v > -273.15 && v < 1e5;
    if (ok) { sim[t.id === 'thH' ? 'hc' : 'tamb'] = v; simInvalidate(); rebuildScene(); } else flash(t.id === 'thH' ? '대류 계수는 0보다 커야 합니다' : '온도는 −273.15 °C보다 높아야 합니다');
    renderPanel();
  }
  else if (t.id === 'tpVf' || t.id === 'tpIt') {
    const v = exprValue(t.value), vf = t.id === 'tpVf';
    if (vf ? isFinite(v) && v >= 5 && v <= 95 : Number.isInteger(v) && v >= 5 && v <= 200) { sim[vf ? 'tVf' : 'tIt'] = v; simInvalidate(); rebuildScene(); }
    else flash(vf ? '남길 부피는 5 ~ 95%여야 합니다' : '반복 수는 5 ~ 200 사이 정수여야 합니다');
    renderPanel();
  }
  else if (t.id === 'tpDen') { if (TOPO_DENS[t.value]) { sim.tDen = t.value; simInvalidate(); rebuildScene(); } renderPanel(); }
  else if (t.id === 'tpSmooth') { sim.tSmooth = t.checked; if (sim.result && sim.result.topo) { buildSimGeom(); rebuildScene(); renderPanel(); } }
  else if (t.id === 'smNb') { const v = +t.value; if (v >= 1 && v <= BK_MAX) { sim.nBk = v; simInvalidate(); rebuildScene(); } renderPanel(); }
  else if (t.id === 'smN') { const v = +t.value; if (v >= 1 && v <= MODE_MAX) { sim.nModes = v; simInvalidate(); rebuildScene(); } renderPanel(); }
}, true);
panel.addEventListener('input', ev => {
  if (sim.open && ev.target.id === 'tpThr' && sim.result && sim.result.topo) { sim.tThr = +ev.target.value; const l = ev.target.previousElementSibling; if (l) l.textContent = `보일 밀도 기준 ${sim.tThr.toFixed(2)}`; clearTimeout(panel._tt); panel._tt = setTimeout(() => { buildSimGeom(); rebuildScene(); renderPanel(); }, 150); return; }
  if (sim.open && ev.target.id === 'smRisk' && sim.result) { sim.riskPct = +ev.target.value; clearTimeout(panel._rk); panel._rk = setTimeout(() => { buildSimGeom(); rebuildScene(); renderPanel(); }, 120); return; }
  if (sim.open && ev.target.id === 'smAmp' && sim.result && sim.result.modal) { sim.scale = +ev.target.value; const l = ev.target.previousElementSibling; if (l) l.textContent = `${sim.result.buckle ? '휘는 크기' : '흔들림 크기'} ×${fmtSmall(sim.scale)}`; if (!sim.play) modeFrame(); return; }
  if (!sim.open || ev.target.id !== 'smScale' || !sim.result) return;
  sim.scale = +ev.target.value; const l = ev.target.previousElementSibling; if (l) l.textContent = `변형 배율 ×${fmtSmall(sim.scale)}`;
  buildSimGeom(); rebuildScene();
}, true);

// ---------------------------------------------------------------- 이벤트
panel.addEventListener('input', ev => {
  const t = ev.target;
  if (!editing && t.dataset.jr != null) { // 관절 슬라이더: 모델만 다시 계산 (패널은 놓을 때)
    const f = state.features.find(x => String(x.id) === t.dataset.jr); if (!f) return;
    if (joint.play) { cancelAnimationFrame(joint.play.raf); joint.play = null; for (const b of panel.querySelectorAll('[data-jplay]')) b.textContent = b.dataset.jplay === 'all' ? '모든 관절 함께 재생 ▶' : '움직임 재생 ▶'; }
    if (!joint.drag) { checkpoint(); joint.drag = true; }
    jointSet(f, +t.value); joint.scan = null; joint.msg = ''; cancelAnimationFrame(joint.raf); joint.raf = requestAnimationFrame(jointFrame); return;
  }
  if (t.id === 'camSimAt') { camStop(); cam.simAt = +t.value / 1000; camSimUpdate(); return; }
  if (t.id === 'vExp') { view.explode = +t.value; const l = t.previousElementSibling; if (l) l.textContent = `분해도 ${Math.round(view.explode * 100)}% (X)`; syncToolButtons(); rebuildScene(); return; }
  if (t.id === 'vPrSlice') { const o = viewPrOpts(), N = prLayersMax(o), k = Math.max(0, Math.min(N, Math.round(+t.value) || 0)); view.prSlice = k; const el = $('#prSliceInfo'); if (el) el.textContent = k > 0 ? `층 ${k} / ${N} · 바닥에서 ${fmtS(k * o.layer)} mm` : `끄기 — 오른쪽으로 끌면 그 층까지만 보여 줍니다 (모두 ${N}층)`; rebuildScene(); draw(); return; }
  if (t.id === 'vSecPos') { view.secPos = +t.value; t.nextElementSibling && (t.nextElementSibling.textContent = `단면 위치 ${fmt(view.secPos)} mm`); rebuildScene(); return; }
  if (placing && t.dataset.pf && t.type !== 'checkbox') { if (isFinite(+t.value) && t.value !== '') { placing.f[t.dataset.pf] = +t.value; clearTimeout(panel._g); panel._g = setTimeout(updateGhost, 120); } return; }
  if (editing && t.dataset.tk) { editing.feat[t.dataset.tk] = t.value; clearTimeout(panel._t); panel._t = setTimeout(regen, 200); return; }
  if (editing && t.dataset.hp) { const [i, j] = t.dataset.hp.split(':').map(Number), v = +t.value, q = editing.feat.pts[i]; if (q && t.value.trim() !== '' && isFinite(v)) { q[j] = v; clearTimeout(panel._t); panel._t = setTimeout(regen, 160); } return; }
  if (editing && editing.feat.type === 'hole' && ['d', 'cd', 'cdepth', 'cang', 'p'].includes(t.dataset.k)) { editing.feat.size = ''; const sz = $('#f-size'); if (sz) sz.value = ''; }
  if (editing && editing.feat.type === 'boss' && ['d', 'hd'].includes(t.dataset.k)) { editing.feat.size = ''; const sz = $('#f-size'); if (sz) sz.value = ''; }
  if (editing && t.dataset.mv) { const [id, i] = t.dataset.mv.split(':'); const v = +t.value; if (isFinite(v)) { const arr = editing.feat.moves[id]; arr[(arr.length === 16 ? 12 : 0) + +i] = v; clearTimeout(panel._t); panel._t = setTimeout(regen, 160); } return; }
  if (!editing || !t.dataset.k || t.tagName !== 'INPUT' || t.type === 'checkbox') return;
  editing.feat[t.dataset.k] = t.value === '' || t.value === '-' ? t.value : isFinite(+t.value) ? +t.value : t.value.trim(); // 숫자가 아니면 수식 (변수 표)
  clearTimeout(panel._t); panel._t = setTimeout(regen, 160);
});
panel.addEventListener('change', ev => {
  const t = ev.target;
  if (!editing && t.dataset.jr != null) { joint.drag = false; persist(); regen(); return; }
  if (t.id === 'jStop') { joint.stopHit = t.checked; return; }
  if (!editing && (t.dataset.vn != null || t.dataset.ve != null)) { varEdit(t); return; }
  if (!editing && (t.dataset.cname != null || t.dataset.cv != null)) { cfgEdit(t); return; }
  if (!editing && t.dataset.wp != null) { wpEdit(t); return; }
  if (!editing && t.dataset.p3 != null) { p3Edit(t); return; }
  if (editing) {
    if (t.dataset.prof) { const s = new Set(editing.feat.profiles); t.checked ? s.add(t.dataset.prof) : s.delete(t.dataset.prof); editing.feat.profiles = [...s]; regen(); return; }
    if (t.dataset.path) { const pk = t.dataset.pk || 'path', s = new Set((editing.feat[pk] || []).map(String)); t.checked ? s.add(t.dataset.path) : s.delete(t.dataset.path); editing.feat[pk] = [...s]; if (editing.feat.type === 'loft') { renderDialog(); } regen(); return; }
    if (t.dataset.pfeat) { const s = new Set((editing.feat.feats || []).map(String)); t.checked ? s.add(t.dataset.pfeat) : s.delete(t.dataset.pfeat); editing.feat.feats = [...s]; regen(); return; }
    if (t.dataset.pmore) { const s = new Set((editing.feat.more || []).map(String)); t.checked ? s.add(t.dataset.pmore) : s.delete(t.dataset.pmore); editing.feat.more = [...s]; regen(); return; }
    if (t.dataset.tool) { const s = new Set(editing.feat.tools); t.checked ? s.add(t.dataset.tool) : s.delete(t.dataset.tool); editing.feat.tools = [...s]; regen(); return; }
    if (t.id === 'fSup') { editing.feat.suppressed = t.checked; regen(); return; }
    if (t.dataset.k) {
      editing.feat[t.dataset.k] = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? t.value : (isFinite(+t.value) ? +t.value : t.value);
      if (t.dataset.k === 'body' && editing.feat.edges) editing.feat.edges = [];
      if (t.dataset.k === 'body' && editing.feat.faces) editing.feat.faces = [];
      if (t.dataset.k === 'body' && (editing.feat.type === 'hole' || editing.feat.type === 'boss' || editing.feat.type === 'vent')) editing.feat.pts = [];
      if (editing.feat.type === 'boss' && t.dataset.k === 'size') Object.assign(editing.feat, bossSize(editing.feat.size) || {});
      if (editing.feat.type === 'mate') { const mf = editing.feat, arr = k => Array.isArray(mf[k]); if (t.dataset.k === 'body' && arr('fa')) mf.fa = null; if (t.dataset.k === 'ref' && arr('fb')) mf.fb = null; if (t.dataset.k === 'kind') { for (const k of ['fa', 'fb']) if (arr(k)) mf[k] = null; } if (t.dataset.k === 'body' || t.dataset.k === 'ref') { regen(); renderDialog(); return; } if (t.dataset.k === 'joint') { const d = mf.joint === 'slide' ? [0, 20] : [0, 90], o = mf.joint === 'slide' ? [0, 90] : [0, 20]; if (+mf.jmin === o[0] && +mf.jmax === o[1]) [mf.jmin, mf.jmax] = d; } }
      if (editing.feat.type === 'hole' && (t.dataset.k === 'size' || t.dataset.k === 'kind')) Object.assign(editing.feat, holeSize(editing.feat.kind, editing.feat.size) || {});
      if (editing.feat.type === 'pattern' && t.dataset.k === 'src' && t.value === 'feat' && !(editing.feat.feats || []).length) { const c = patSrcFeats(editing.feat); if (c.length) editing.feat.feats = [String(c[c.length - 1].id)]; }
      if (editing.feat.type === 'pattern' && t.dataset.k === 'kind' && t.value === 'path' && !(editing.feat.path || []).length) { const c = pathCandidates(D.getEnts()); if (c.length === 1) editing.feat.path = [c[0].id]; }
      if (editing.feat.type === 'sweep' && t.dataset.k === 'p3' && t.value) { editing.feat.plane = 'XY'; editing.feat.offset = 0; } // 3D 경로는 평면을 쓰지 않음
      regen(); if (t.dataset.rerender || t.dataset.k === 'target') renderDialog(); return;
    }
    return;
  }
  const b = selBody && findBody(selBody);
  if (t.id === 'bName' && b) { const name = t.value.trim(); if (name) { checkpoint(); (state.props[b.id] ||= {}).name = name; persist(); regen(); } return; }
  if (t.id === 'bMat' && b) { checkpoint(); (state.props[b.id] ||= {}).mat = t.value; persist(); rebuildMeasure(); draw(); renderPanel(); return; }
  if (t.id === 'bDens' && b) { let v = NaN; try { v = exprValue(t.value); } catch (_) {} if (!densOk(v)) { flash(`밀도는 0보다 크고 ${DENS_MAX} 이하인 g/cm³ 값이어야 합니다`); renderPanel(); return; } checkpoint(); (state.props[b.id] ||= {}).dens = +v; persist(); rebuildMeasure(); draw(); renderPanel(); return; }
  if (t.id === 'vExMode') { view.exMode = exModeOk(t.value); persist(); rebuildScene(); renderPanel(); return; }
  if (t.id === 'vExSeq') { view.exSeq = t.checked; persist(); rebuildScene(); return; }
  if (t.id === 'vExLines') { view.exLines = t.checked; persist(); rebuildScene(); return; }
  if (t.dataset.bex && b) { const k = t.dataset.bex, raw = t.value.trim(); let v = NaN; if (raw !== '') { try { v = exprValue(raw); } catch (_) {} }
    if (raw !== '' && !(isFinite(v) && Math.abs(v) <= EX_MAX)) { flash(`분해 거리는 ±${EX_MAX} mm 안의 숫자여야 합니다`); renderPanel(); return; }
    const cur = exOwn(b.id) || explodePlan().get(b.id)?.d || V3(); const nv = cur.clone(); nv[k] = raw === '' ? (explodePlan().get(b.id)?.d[k] ?? 0) : +v;
    checkpoint(); (state.props[b.id] ||= {}).ex = nv.toArray().map(x => +x.toPrecision(12)); persist(); if (!(view.explode > 0)) view.explode = 1; syncToolButtons(); rebuildScene(); renderPanel(); return; }
  if (t.id === 'comShow') { view.com = t.checked; persist(); rebuildMeasure(); draw(); return; }
  if (t.id === 'vDisp') { view.display = t.value; persist(); rebuildScene(); renderPanel(); return; }
  if (t.id === 'vSnap') { view.snap = +t.value || 1; persist(); return; }
  if (t.id === 'camSrc' || t.id === 'camOp' || t.id === 'camSide' || t.id === 'camDir' || t.id === 'camEntry' || t.id === 'camArcs' || t.id === 'camSim' || t.dataset.camr || t.dataset.cam) { camChange(t); return; }
  if (t.id === 'pjWhat') { proj.what = ['edge', 'section'].includes(t.value) ? t.value : 'face'; rebuildMeasure(); draw(); renderPanel(); return; }
  if (t.id === 'clGap') { let v = NaN; try { v = exprValue(t.value); } catch (_) {} if (isFinite(v) && v >= 0 && v <= CL_GAP_MAX) { view.clGap = v; persist(); runClash(); } else { flash(`틈새 기준은 0 ~ ${CL_GAP_MAX} mm 숫자여야 합니다`); renderPanel(); } return; }
  if (t.id === 'clTouch') { view.clTouch = t.checked; persist(); runClash(); return; }
  if (t.id === 'pjOff2') { let v = NaN; try { v = exprValue(t.value); } catch (_) {} if (isFinite(v)) { proj.off = v; rebuildMeasure(); draw(); } else flash('간격은 숫자여야 합니다'); renderPanel(); return; }
  if (t.id === 'pjPlane') { proj.plane = PROJ_PLANES.some(q => q[0] === t.value) || wpOf(t.value) ? t.value : 'XY'; rebuildMeasure(); draw(); renderPanel(); return; }
  if (t.id === 'vThMin' || t.id === 'vThMax') { let v = NaN; try { v = exprValue(t.value); } catch (_) {} const lo = t.id === 'vThMin' ? v : +view.thMin, hi = t.id === 'vThMax' ? v : +view.thMax;
    if (isFinite(v) && lo >= 0 && hi > lo && hi <= 1e4) { view.thMin = lo; view.thMax = hi; persist(); rebuildScene(); } else flash('기준 두께는 0 이상이고 두꺼운 기준이 얇은 기준보다 커야 합니다'); renderPanel(); return; }
  if (t.id === 'vPrSlice') { renderPanel(); const el = $('#vPrSlice'); if (el) el.focus(); return; }
  if (t.id && t.id.startsWith('vPr')) { const k = 'pr' + t.id.slice(3), nv = { ...view }; if (t.type === 'checkbox') nv[k] = t.checked; else if (k === 'prDir' || k === 'prMat') nv[k] = t.value; else { let v = NaN; try { v = exprValue(t.value); } catch (_) {} nv[k] = v; }
    const o = prOpts(nv); if (typeof o === 'string') { flash(o); renderPanel(); return; } view[k] = nv[k]; prCmp = ''; persist(); rebuildScene(); renderPanel(); return; }
  if (t.id === 'vDDir') { view.draftDir = t.value; persist(); rebuildScene(); return; }
  if (t.id === 'vDAng') { const v = +t.value; if (isFinite(v) && v >= 0 && v < 90) { view.draftAng = v; persist(); rebuildScene(); renderPanel(); } return; }
  if (placing && t.dataset.pf) {
    if (t.dataset.pf === '__hole') placing.hole = t.checked; else if (t.type === 'checkbox') placing.f[t.dataset.pf] = t.checked; else if (isFinite(+t.value)) placing.f[t.dataset.pf] = +t.value;
    updateGhost(); return;
  }
  if (t.dataset.qf) {
    const f = state.features.find(x => x.id === +t.dataset.qid), raw = t.value.trim(); let v = +raw;
    if (f && raw !== '' && !isFinite(v)) { try { exprValue(raw); v = raw; } catch (_) { v = NaN; } } // 수식 (변수 표)
    if (!f || raw === '' || (typeof v === 'number' && !isFinite(v))) { renderPanel(); return; }
    checkpoint(); f[t.dataset.qf] = v; persist(); regen(); return;
  }
  if (t.id === 'vSec') { view.section = t.value !== 'off'; if (view.section) { view.secAxis = t.value; const bx = sceneBox(); view.secPos = +((bx.min[t.value] + bx.max[t.value]) / 2).toFixed(1); } rebuildScene(); renderPanel(); return; }
});
panel.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !editing && ev.target.dataset && (ev.target.dataset.qf || ev.target.dataset.vn != null || ev.target.dataset.ve != null || ev.target.dataset.cname != null || ev.target.dataset.cv != null || ev.target.dataset.wp != null || ev.target.dataset.p3 != null)) { ev.target.blur(); return; } if (ev.key === 'Enter' && editing && ev.target.tagName === 'INPUT') { ev.preventDefault(); clearTimeout(panel._t); regen(); commitEdit(); } });
panel.addEventListener('click', ev => {
  const t = ev.target.closest('button, .brow'); if (!t) return;
  if (t.id === 'dlgOk') { clearTimeout(panel._t); regen(); commitEdit(); return; }
  if (t.id === 'prCmp') { t.textContent = '계산 중…'; t.disabled = true; setTimeout(() => { prCmp = printCompare(); renderPanel(); }, 30); return; }
  if (t.dataset.prdir) { view.prDir = t.dataset.prdir; view.prSlice = 0; prCmp = printCompare(); persist(); rebuildScene(); renderPanel(); draw(); return; }
  if (t.dataset.thin) { const b = findBody(t.dataset.thin), s = b && thickStats(b.geom, +view.thMin); if (s) { thickPick = { bid: b.id, p: s.at, n: s.nrm, d: s.min }; rebuildMeasure(); draw(); renderPanel(); } return; }
  if (t.id === 'vExPlay') { if (view.explode > 0) animateExplode(0); else { view.explode = 0; animateExplode(1); } return; }
  if (t.id === 'vExReset') { checkpoint(); for (const id in state.props) if (state.props[id]) delete state.props[id].ex; persist(); rebuildScene(); renderPanel(); return; }
  if (t.id === 'bExAuto') { const bb = selSet.size === 1 && selBody && findBody(selBody); if (bb && state.props[bb.id]) { checkpoint(); delete state.props[bb.id].ex; persist(); rebuildScene(); renderPanel(); } return; }
  if (t.id === 'dlgCancel') { cancelEdit(); return; }
  if (t.id === 'dlgDel') { deleteFeature(); return; }
  if (t.dataset.jplay != null) { jointPlay(t.dataset.jplay === 'all' ? 'all' : +t.dataset.jplay); return; }
  if (t.id === 'jCsv') { if (joint.play) jointStop(); t.textContent = '계산 중…'; t.disabled = true; setTimeout(() => { const r = jointTable(24); if (r.err) { flash(r.err); renderPanel(); return; } if (download('joint-motion.csv', jointCSV(r), 'text/csv')) flash(`위치 표: ${r.rows.length}줄 · 관절 ${r.joints.length}개`); renderPanel(); }, 30); return; }
  if (t.dataset.jscan != null) { const fid = +t.dataset.jscan, f = state.features.find(x => x.id === fid); if (joint.play) jointStop(); t.textContent = '훑는 중…'; t.disabled = true; setTimeout(() => { const r = jointSweep(fid); joint.scan = { fid, html: jointSweepHTML(r, f) }; renderPanel(); }, 30); return; }
  if (t.id === 'varAdd') { checkpoint(); state.vars ||= {}; const n = varNewName(); state.vars[n] = '10'; varMsg = ''; persist(); regen(); renderPanel(); const el = panel.querySelector(`[data-ve="${Object.keys(state.vars).length - 1}"]`); if (el) { el.focus(); el.select(); } return; }
  if (t.id === 'cfgAdd') { state.vars ||= {}; if (!Object.keys(state.vars).length) return; checkpoint(); state.configs ||= []; if (state.configs.length >= CFG_MAX) { cfgMsg = `구성은 ${CFG_MAX}개까지입니다`; renderPanel(); return; } const name = cfgNewName(); state.configs.push({ name, vals: { ...state.vars } }); state.cfg = name; cfgMsg = ''; persist(); renderPanel(); return; }
  if (t.dataset.cuse != null) { const c = (state.configs || [])[+t.dataset.cuse]; if (c) { checkpoint(); applyConfig(c); cfgMsg = ''; persist(); regen(); renderPanel(); } return; }
  if (t.dataset.cfdel != null) { const cs = state.configs || [], c = cs[+t.dataset.cfdel]; if (c) { checkpoint(); cs.splice(+t.dataset.cfdel, 1); if (state.cfg === c.name) state.cfg = ''; cfgMsg = ''; persist(); renderPanel(); } return; }
  if (t.id === 'cfgSave') { const c = cfgOf(state.cfg); if (c) { checkpoint(); c.vals = { ...c.vals, ...state.vars }; cfgMsg = ''; persist(); renderPanel(); } return; }
  if (t.id === 'wpAdd') { wpAdd(); return; }
  if (t.dataset.p3del != null) { const L = state.paths3 || [], w = L[+t.dataset.p3del]; if (w) { const u = p3Uses(w); checkpoint(); L.splice(+t.dataset.p3del, 1); if (p3Pick === w.id) p3Pick = null; p3Msg = u ? `3D 스케치를 지웠습니다 — 이 경로를 쓰던 피처 ${u}개에 오류가 납니다 (실행 취소로 되돌릴 수 있음)` : ''; persist(); regen(); } return; }
  if (t.dataset.p3pd != null) { const [i, k] = t.dataset.p3pd.split(':').map(Number), w = (state.paths3 || [])[i]; if (w && w.pts[k]) { checkpoint(); w.pts.splice(k, 1); p3Msg = ''; persist(); regen(); } return; }
  if (t.dataset.p3pick != null) { const w = (state.paths3 || [])[+t.dataset.p3pick]; if (w) p3Pick === w.id ? p3PickOff() : p3PickOn(w.id); return; }
  if (t.dataset.p3add != null) { const w = (state.paths3 || [])[+t.dataset.p3add]; if (w) p3AddPt(w); return; }
  if (t.dataset.p3pipe != null) { const w = (state.paths3 || [])[+t.dataset.p3pipe]; if (w) { p3For0 = w.id; try { startFeature('pipe'); } finally { p3For0 = ''; } } return; }
  if (t.dataset.wpdel != null) { const ws = state.wplanes || [], w = ws[+t.dataset.wpdel]; if (w) { const u = wpUses(w); checkpoint(); ws.splice(+t.dataset.wpdel, 1); if (wpPick && wpPick.id === w.id) wpPick = null; wpMsg = u ? `작업 평면을 지웠습니다 — 이 평면을 쓰던 피처 ${u}개에 오류가 납니다 (실행 취소로 되돌릴 수 있음)` : ''; persist(); regen(); } return; }
  if (t.dataset.wppick != null) { const w = (state.wplanes || [])[+t.dataset.wppick]; if (w) { wpPick = wpPick && wpPick.id === w.id ? null : { id: w.id, pts: [] }; p3Pick = null; if (wpPick) { if (measure.on) command('measure'); projectOff(); flash('바디 위의 점 세 개를 차례로 클릭하세요 (꼭짓점 가까이면 꼭짓점에 붙음)'); } rebuildScene(); renderPanel(); } return; }
  if (t.id === 'cfgCalc') { cfgMsg = configStats(); renderPanel(); return; }
  if (t.dataset.vdel != null) { const n = Object.keys(state.vars || {})[+t.dataset.vdel]; if (n != null) { checkpoint(); delVar(n); varMsg = ''; persist(); regen(); renderPanel(); } return; }
  if (t.dataset.cmd) { command(t.dataset.cmd); return; }
  if (t.dataset.shape) {
    if (t.dataset.shape === 'relief') { pickImageFile(); return; }
    askDims(t.dataset.shape); return;
  }
  if (t.id === 'placeCancel') { endPlace(); return; }
  if (t.id === 'clashOff') { clash = null; rebuildScene(); renderPanel(); return; }
  if (t.id === 'pjUndo') { projectUndo(); return; }
  if (t.id === 'pjSec') { sectionRun(); return; }
  if (t.id === 'pjOff') { projectOff(); renderPanel(); return; }
  if (t.id === 'camSave') { camExport(); return; }
  if (t.id === 'camPlay') { camPlay(); return; }
  if (t.id === 'camOff') { camOff(); renderPanel(); return; }
  if (t.dataset.clk) { const [k, i] = t.dataset.clk.split(':'); clashFocus(k, +i); return; }
  if (t.dataset.align) { const [ax, w] = t.dataset.align.split(':'); alignSel(ax, w); return; }
  if (t.dataset.hole) { setHole(t.dataset.hole === '1'); return; }
  if (t.dataset.editf) { editFeature(+t.dataset.editf); return; }
  if (t.dataset.mx && editing) { editing.feat[t.dataset.mx] = null; regen(); renderDialog(); return; }
  if (t.dataset.lpick && editing) { loftPick = t.dataset.lpick === 'guide' ? 'guide' : 'spine'; renderDialog(); return; }
  if (t.id === 'frCsv' && editing) { try { D.openText('부재 목록 CSV', '용접 구조물 부재마다 길이·끝 각도·이음·무게입니다. 엑셀이나 구글 시트에 붙여넣거나 .csv로 저장하세요.', frameCSV(rv(editing.feat)), 'draftline-frame.csv'); } catch (e) { flash(e.message); } return; }
  if ((t.id === 'gearPair' || t.id === 'gearRack') && !editing && selBody) {
    try {
      let p; if (t.id === 'gearRack') p = gearRackOf(selBody);
      else { const el = $('#gpN'), v = el ? exprValue(el.value) : null; if (el && !(Number.isInteger(v) && v >= 6 && v <= 200)) throw new Error('잇수는 6 ~ 200 사이여야 합니다'); p = gearPairOf(selBody, v ?? undefined); }
      checkpoint(); const nf = { ...p, id: state.nextFid++ }; insertFeat(nf); selectOnly('b' + nf.id); persist(); regen(); flash('맞물리는 자리에 짝을 만들었습니다');
    } catch (e) { flash(e.message); } return;
  }
  if (t.id === 'shFlat' && editing) { try { const r = sheetFlat(editing.feat); flash(`전개도를 스케치에 넣었습니다 — 길이 ${fmt(r.length)} mm, 굽힘선 ${r.bends.length}개`); } catch (e) { flash(e.message); } return; }
  if (t.id === 'mateSwap' && editing) { const mf = editing.feat; [mf.body, mf.ref] = [mf.ref, mf.body]; [mf.fa, mf.fb] = [mf.fb, mf.fa]; regen(); renderDialog(); return; }
  if (t.dataset.pe && editing) { editing.feat[t.dataset.pe] = null; regen(); renderDialog(); return; }
  if (t.id === 'edgeClear' && editing) { editing.feat.edges = []; regen(); return; }
  if (t.id === 'facePick' && editing) { editing.feat.face = null; regen(); renderDialog(); return; }
  if (t.id === 'faceClear' && editing) { editing.feat.faces = []; regen(); return; }
  if (t.id === 'flClear' && editing) { editing.feat.edges = []; regen(); renderDialog(); return; }
  if (t.id === 'holeClear' && editing) { editing.feat.pts = []; regen(); renderDialog(); return; }
  if (t.dataset.hpdel && editing) { editing.feat.pts.splice(+t.dataset.hpdel, 1); regen(); renderDialog(); return; }
  if (t.dataset.eye) {
    if (t.dataset.eye === 'sketch') view.sketch = !view.sketch;
    else { const p = (state.props[t.dataset.eye] ||= {}); p.hidden = !p.hidden; }
    persist(); rebuildScene(); renderPanel(); return;
  }
  if (t.dataset.bcolor && selBody) { (state.props[selBody] ||= {}).color = t.dataset.bcolor; persist(); rebuildScene(); renderPanel(); return; }
  if (t.dataset.bid) { if (ev.shiftKey) toggleSel(t.dataset.bid); else if (selSet.size === 1 && selBody === t.dataset.bid) selectOnly(null); else selectOnly(t.dataset.bid); rebuildScene(); renderPanel(); }
});
panel.addEventListener('dragstart', ev => { const s = ev.target.closest && ev.target.closest('[data-shape]'); if (s) { ev.dataTransfer.setData('text/plain', 'shape:' + s.dataset.shape); ev.dataTransfer.effectAllowed = 'copy'; } });
host.addEventListener('dragover', ev => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; });
host.addEventListener('drop', ev => {
  ev.preventDefault();
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
  const p = ray.ray.intersectPlane(new THREE.Plane(V3(0, 0, 1), 0), V3());
  const file = ev.dataTransfer.files && ev.dataTransfer.files[0]; if (file) { importMeshFile(file, p || controls.target.clone()); return; }
  const d = ev.dataTransfer.getData('text/plain'); if (!d.startsWith('shape:')) return;
  const type = d.slice(6); if (!DEFAULTS[type] || type === 'mesh') return;
  if (type === 'text3d') { askDims(type); return; }   // 면을 골라 붙이려면 화면을 클릭해 놓기
  askDims(type, null, p || controls.target.clone());
});
// 타임라인: 칩 누르기 = 편집, 칩·롤백 막대 끌기 = 순서 바꾸기·롤백 (마우스·터치 공통 포인터 이벤트)
let tlDrag = null;
function tlSlot(x, skip) { // 끌어 놓을 자리: 끄는 것을 뺀 칩·막대 가운데 x보다 왼쪽에 있는 수
  const els = [...tl.querySelectorAll('[data-fid],[data-roll]')].filter(e => e !== skip);
  let k = 0; for (const e of els) { const r = e.getBoundingClientRect(); if (r.left + r.width / 2 < x) k++; }
  return { els, k };
}
function tlDropOrder(el, x) { // 놓았을 때의 피처 순서와 롤백 위치
  const { els, k } = tlSlot(x, el); els.splice(k, 0, el);
  const feats = [], byId = new Map(state.features.map(f => [f.id, f])); let roll = null;
  for (const e of els) { if (e.dataset.roll != null) roll = feats.length; else { const f = byId.get(+e.dataset.fid); if (f) feats.push(f); } }
  return { feats, roll: roll == null || roll >= feats.length ? null : roll };
}
function tlMark(x) { // 놓을 자리 표시선
  let m = tl.querySelector('.tl-drop'); if (!m) { m = document.createElement('i'); m.className = 'tl-drop'; tl.appendChild(m); }
  const { els, k } = tlSlot(x, tlDrag.el), tr = tl.getBoundingClientRect();
  const at = k < els.length ? els[k].getBoundingClientRect().left - 3 : (els.length ? els[els.length - 1].getBoundingClientRect().right + 1 : tr.left);
  m.style.left = (at - tr.left + tl.scrollLeft) + 'px';
}
tl.addEventListener('pointerdown', ev => {
  const el = ev.target.closest('[data-fid],[data-roll]'); if (!el || ev.button !== 0) return;
  tlDrag = { el, x0: ev.clientX, on: false, id: ev.pointerId };
});
tl.addEventListener('pointermove', ev => {
  if (!tlDrag || ev.pointerId !== tlDrag.id) return;
  if (!tlDrag.on && Math.abs(ev.clientX - tlDrag.x0) > 6) {
    if (editing) { flash('먼저 편집 중인 피처를 확인하거나 취소하세요'); tlDrag = null; return; }
    tlDrag.on = true; tlDrag.el.classList.add('dragging'); tl.classList.add('drag'); try { tl.setPointerCapture(ev.pointerId); } catch (_) {}
  }
  if (tlDrag.on) {
    const r = tl.getBoundingClientRect(); if (ev.clientX < r.left + 20) tl.scrollLeft -= 8; else if (ev.clientX > r.right - 20) tl.scrollLeft += 8;
    tlMark(ev.clientX);
  }
});
function tlEnd(ev, cancel) {
  const d = tlDrag; tlDrag = null; if (!d) return;
  tl.classList.remove('drag'); d.el.classList.remove('dragging'); const m = tl.querySelector('.tl-drop'); if (m) m.remove();
  if (!d.on) return;
  tl.dataset.noclick = '1'; setTimeout(() => delete tl.dataset.noclick, 0);
  if (cancel) return;
  const o = tlDropOrder(d.el, ev.clientX);
  const msg = d.el.dataset.roll != null ? rollTo(o.roll == null ? state.features.length : o.roll) : applyOrder(o.feats, o.roll);
  if (msg) { flash(msg); renderTimeline(); }
}
tl.addEventListener('pointerup', ev => tlEnd(ev, false));
tl.addEventListener('pointercancel', ev => tlEnd(ev, true));
tl.addEventListener('click', ev => {
  if (tl.dataset.noclick) return;
  if (ev.target.closest('[data-rollend]')) { const m = rollTo(state.features.length); if (m) flash(m); return; }
  const c = ev.target.closest('[data-fid]'); if (c) editFeature(+c.dataset.fid);
});
// 키보드: 막대에서 ←/→ = 한 칸, Home/End; 칩에서 Alt+←/→ = 순서 바꾸기
tl.addEventListener('keydown', ev => {
  const bar = ev.target.closest('[data-roll]'), chip = ev.target.closest('[data-fid]'); let msg = '', focus = null;
  if (bar && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) {
    const n = rollN(), to = ev.key === 'Home' ? 0 : ev.key === 'End' ? state.features.length : n + (ev.key === 'ArrowLeft' ? -1 : 1);
    msg = rollTo(to); focus = '[data-roll]';
  } else if (chip && ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
    const fid = +chip.dataset.fid, i = state.features.findIndex(f => f.id === fid); if (i < 0) return;
    msg = moveFeat(fid, i + (ev.key === 'ArrowLeft' ? -1 : 1)); focus = `[data-fid="${fid}"]`;
  } else return;
  ev.preventDefault(); ev.stopPropagation();
  if (msg) flash(msg);
  const f = focus && tl.querySelector(focus); if (f) f.focus();
});
document.querySelectorAll('[data-cmd3d]').forEach(b => b.addEventListener('click', () => command(b.dataset.cmd3d)));
// ---------------------------------------------------------------- 전선 배치 (3D 배선) · 신호
const gWires = new THREE.Group(); scene.add(gWires);
let wireUI = { open: false, sel: null, draw: null, drag: null, hoverPt: null };
const findWire = id => (state.wires || []).find(w => w.id === id);
const wireName = w => w.name || `전선${w.id}`;
const pathCache = new Map();
function pathOf(w) {
  const k = JSON.stringify([w.pts, w.shape, w.sq, w.bendK]);
  let p = pathCache.get(k); if (!p) { p = wirePath(w); pathCache.set(k, p); if (pathCache.size > 300) pathCache.delete(pathCache.keys().next().value); }
  return p;
}
// 바디 표면과의 간섭 검사용 BVH (원본 형상은 건드리지 않게 위치만 복사)
const bvhCache = new WeakMap();
function bvhOf(g) { let b = bvhCache.get(g); if (!b) { const m = new THREE.BufferGeometry(); m.setAttribute('position', g.attributes.position.clone()); b = new MeshBVH(m); bvhCache.set(g, b); } return b; }
const W_DIRS = [V3(0.267, 0.534, 0.802).normalize(), V3(-0.71, 0.31, -0.63).normalize(), V3(0.18, -0.93, 0.32).normalize()];
function insideBVH(bvh, p) {
  let votes = 0; const r = new THREE.Ray();
  for (const d of W_DIRS) { r.origin.copy(p); r.direction.copy(d); const hs = bvh.raycast(r, THREE.DoubleSide).map(h => h.distance).sort((a, b) => a - b); let n = 0, last = -1; for (const t of hs) { if (t - last > 1e-4) n++; last = t; } if (n % 2) votes++; }
  return votes >= 2;
}
let checkCache = { bodies: null, map: new Map() };
function wireCheck(w) {
  if (checkCache.bodies !== bodies) checkCache = { bodies, map: new Map() };
  const k = JSON.stringify([w.pts, w.shape, w.sq, w.bendK, w.margin]) + '|' + bodies.map(b => isHole(b) || (state.props[b.id] || {}).hidden ? '' : b.id).join(',');
  let c = checkCache.map.get(k); if (c) return c;
  const P = pathOf(w), od = wireOD(w), minR = od * (+w.bendK || 6), bad = new Uint8Array(P.pts.length), hit = new Uint8Array(P.pts.length);
  let bendMin = Infinity; P.bend.forEach((r, i) => { if (r < bendMin) bendMin = r; if (r < minR * 0.98) bad[i] = 1; });
  const solids = bodies.filter(b => !isHole(b) && !(state.props[b.id] || {}).hidden), names = new Set(), tmp = { point: V3(), distance: 0 };
  const stride = Math.max(1, Math.floor(P.pts.length / 600));
  for (const b of solids) {
    b.geom.computeBoundingBox(); const bb = b.geom.boundingBox.clone().expandByScalar(od);
    let bvh = null;
    for (let i = 0; i < P.pts.length; i += stride) {
      const p = P.pts[i]; if (!bb.containsPoint(p)) continue;
      bvh ||= bvhOf(b.geom);
      const cp = bvh.closestPointToPoint(p, tmp);
      if ((cp && tmp.distance < od * 0.5 * 0.55) || insideBVH(bvh, p)) { for (let j = i; j < Math.min(P.pts.length, i + stride); j++) hit[j] = 1; names.add(b.name); }
    }
  }
  c = { bad, hit, bendMin, minR, nBad: bad.reduce((a, v) => a + v, 0), nHit: hit.reduce((a, v) => a + v, 0), clashWith: [...names], len: P.len };
  checkCache.map.set(k, c); return c;
}
function wireNet(w) { return resolveNet(state.wires, state.sig.gens, w.id, x => pathOf(x).len); }
function probeInfo(id) {
  if (id.startsWith('gen:')) { const g = state.sig.gens[+id.slice(4)]; return g ? { gen: g, G: 1, tau: 0, delay: 0, net: null, label: `${g.name} 출력` } : null; }
  const w = findWire(+id.slice(1)); if (!w) return null;
  const net = wireNet(w), gen = net.gi >= 0 ? state.sig.gens[net.gi] : null, m = probeModel(net, gen, w.load);
  return { gen, ...m, net, label: `${wireName(w)} 끝${w.to ? ' (' + w.to + ')' : ''}`, wire: w };
}
const scopeDock = createScopeDock($('#stage'), {
  get: () => state.sig,
  save: () => { persist(); rebuildWires(); if (wireUI.open && !editing) renderPanel(); },
  probes: () => [...state.sig.gens.map((g, i) => ({ id: 'gen:' + i, label: `${g.name} 출력` })), ...(state.wires || []).map(w => ({ id: 'w' + w.id, label: `${wireName(w)} 끝${w.to ? ' (' + w.to + ')' : ''}` }))],
  model: id => probeInfo(id),
  layout: h => { host.style.bottom = h ? h + 'px' : ''; resize(); },
  toggle: on => toggleScope(on),
  download: (name, blob) => download(name, blob),
  text: (t, h, s, f) => D.openText(t, h, s, f),
});
function toggleScope(on) { scopeDock.show(on === undefined ? !scopeDock.open : on); document.querySelectorAll('[data-cmd3d="scope"]').forEach(b => b.setAttribute('aria-pressed', scopeDock.open)); rebuildWires(); }
const textTex = new Map();
function labelSprite(text, col, h) {
  const k = text + col; let tex = textTex.get(k);
  if (!tex) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), f = 'bold 30px system-ui, sans-serif'; x.font = f; const w = Math.ceil(x.measureText(text).width) + 28;
    c.width = w; c.height = 48; x.font = f; x.fillStyle = 'rgba(20,24,28,.88)'; x.beginPath(); x.roundRect(1, 1, w - 2, 46, 12); x.fill(); x.strokeStyle = col; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 14, 25); tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.userData = { aspect: w / 48 }; textTex.set(k, tex);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.scale.set(h * tex.userData.aspect, h, 1); s.renderOrder = 14; return s;
}
function rebuildWires() {
  disposeGroup(gWires);
  const list = state.wires || [];
  const size = Math.max(40, sceneBox().getSize(V3()).length()), real = view.display === 'render';
  const chMap = new Map(); if (scopeDock.open) for (const c of scopeDock.channels()) if (c.probe[0] === 'w') { const id = +c.probe.slice(1); if (!chMap.has(id)) chMap.set(id, []); chMap.get(id).push(c); }
  if (view.wires !== false || wireUI.open) for (const w of list) {
    const P = pathOf(w); if (P.pts.length < 2) continue;
    const od = wireOD(w), sel = wireUI.open && wireUI.sel === w.id;
    const curve = new PolyCurve(P.pts), seg = Math.min(1500, Math.max(8, P.pts.length));
    const mat = new THREE.MeshStandardMaterial({ color: wireHex(w.color), roughness: 0.42, metalness: 0.02, emissive: sel ? new THREE.Color(T.accent) : new THREE.Color(0), emissiveIntensity: sel ? 0.35 : 0 });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, od / 2, 10, false), mat); tube.userData.wid = w.id; if (real) tube.castShadow = true; gWires.add(tube);
    // 끝 단자
    for (const [p, tag] of [[P.pts[0], w.from], [P.pts[P.pts.length - 1], w.to]]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(od * 0.75, 14, 10), new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 0.8, roughness: 0.35 })); cap.position.copy(p); cap.userData.wid = w.id; gWires.add(cap);
      if (tag && (wireUI.open || view.wireLabels)) { const s = labelSprite(tag, wireHex(w.color), size * 0.022); s.position.copy(p).add(V3(0, 0, od * 2 + size * 0.018)); gWires.add(s); }
    }
    // 문제 구간 (굽힘 부족 = 주황, 간섭 = 빨강)
    if (wireUI.open || view.wireChecks !== false) {
      const c = wireCheck(w);
      for (const [arr, col] of [[c.bad, '#ff9a3c'], [c.hit, '#ff3b3b']]) {
        let s = -1;
        for (let i = 0; i <= arr.length; i++) {
          if (i < arr.length && arr[i]) { if (s < 0) s = i; continue; }
          if (s >= 0) { const a = Math.max(0, s - 1), b = Math.min(arr.length - 1, i); if (b > a) { const pts = P.pts.slice(a, b + 1); const m = new THREE.Mesh(new THREE.TubeGeometry(new PolyCurve(pts), Math.max(2, pts.length), od * 0.85, 10, false), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthTest: false })); m.renderOrder = 7; gWires.add(m); } s = -1; }
        }
      }
    }
    for (const ch of chMap.get(w.id) || []) { const s = labelSprite('CH' + ch.n, ch.color, size * 0.026); s.position.copy(P.pts[P.pts.length - 1]).add(V3(0, 0, od * 2 + size * 0.05 + (ch.n - 1) * size * 0.03)); gWires.add(s); }
    // 고른 전선의 꺾임점 손잡이
    if (sel && !wireUI.draw) w.pts.forEach((q, i) => { const h = new THREE.Mesh(new THREE.SphereGeometry(Math.max(od * 0.9, size * 0.006), 16, 12), new THREE.MeshBasicMaterial({ color: i === wireUI.hoverPt ? '#ffffff' : T.accent, depthTest: false })); h.position.set(+q[0], +q[1], +q[2]); h.renderOrder = 13; h.userData.wh = i; gWires.add(h); });
  }
  // 그리는 중인 전선
  const dr = wireUI.draw;
  if (dr) {
    const pts = dr.pts.map(p => V3(...p)); if (dr.hover) pts.push(dr.hover.clone());
    if (pts.length >= 2) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: wireHex(dr.color), dashSize: size * 0.01, gapSize: size * 0.006, depthTest: false })); l.computeLineDistances(); l.renderOrder = 12; gWires.add(l); }
    for (const p of pts) { const m = new THREE.Mesh(new THREE.SphereGeometry(size * 0.005, 12, 8), new THREE.MeshBasicMaterial({ color: wireHex(dr.color), depthTest: false })); m.position.copy(p); m.renderOrder = 13; gWires.add(m); }
  }
  draw();
}
function openWires() {
  if (sim.open) closeSim(); if (editing) cancelEdit(false); if (placing) endPlace(); measureOff();
  if (view.explode > 0) view.explode = 0;
  wireUI.open = true; selectOnly(null); syncWireButton(); rebuildScene(); renderPanel();
}
function closeWires() { wireUI.open = false; wireUI.draw = null; wireUI.drag = null; syncWireButton(); controls.enabled = true; rebuildScene(); renderPanel(); }
function syncWireButton() { document.querySelectorAll('[data-cmd3d="wire"]').forEach(b => b.setAttribute('aria-pressed', wireUI.open)); }
let lastWire = { color: 'red', sq: 0.5, shape: 'smooth' };
function startWireDraw() { wireUI.draw = { pts: [], hover: null, color: lastWire.color, sq: lastWire.sq }; wireUI.sel = null; rebuildWires(); renderPanel(); }
// 화면 위치 → 전선 점: 바디 표면이면 표면에서 반지름만큼 띄우고, 아니면 마지막 점 높이의 수평면
function wirePointAt(e, od, refZ, plane) {
  setNdc(e);
  const hit = ray.intersectObjects(bodyMeshes(), false).filter(h => !view.section || clipPlane.distanceToPoint(h.point) >= -1e-6)[0];
  const sn = v => Math.round(v / view.snap) * view.snap;
  if (hit && hit.face) { const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(); if (n.dot(ray.ray.direction) > 0) n.negate(); return hit.point.clone().addScaledVector(n, od / 2); }
  const p = ray.ray.intersectPlane(plane || new THREE.Plane(V3(0, 0, 1), -refZ), V3()); if (!p) return null;
  if (!plane) { p.x = sn(p.x); p.y = sn(p.y); }
  return p;
}
const r3 = p => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];
function finishWireDraw() {
  const dr = wireUI.draw; if (!dr) return;
  wireUI.draw = null;
  if (dr.pts.length < 2) { flash('전선은 점이 두 개 이상 있어야 합니다'); rebuildWires(); renderPanel(); return; }
  checkpoint(); state.wires ||= [];
  const id = state.nextWid++, gen0 = !state.wires.some(w => /^gen/i.test(w.from || ''));
  state.wires.push({ ...clone(WIRE_DEFAULT), id, color: dr.color, sq: dr.sq, shape: lastWire.shape, pts: dr.pts, from: gen0 ? state.sig.gens[0].name : '', to: `단자${id}` });
  wireUI.sel = id; persist(); rebuildWires(); renderPanel(); scopeDock.refresh();
  flash(`${wireName(findWire(id))}: ${fmt(pathOf(findWire(id)).len)} mm`);
}
function deleteWire(id) { checkpoint(); state.wires = state.wires.filter(w => w.id !== id); if (wireUI.sel === id) wireUI.sel = null; persist(); rebuildWires(); renderPanel(); scopeDock.refresh(); }
function exampleWires() {
  const bx = sceneBox(), z0 = 1, m = 12, a = bx.min, b = bx.max, h = Math.max(30, (b.z - a.z) * 0.8);
  checkpoint(); state.wires ||= [];
  const mk = (o, color, from, to, sq) => ({ ...clone(WIRE_DEFAULT), id: state.nextWid++, color, sq, from, to, shape: 'ortho', pts: [[a.x - m - 30, a.y - m + o, z0], [b.x + m + o, a.y - m + o, z0], [b.x + m + o, b.y + m - o, z0], [b.x + m + o, b.y + m - o, z0 + h]] });
  state.wires.push(mk(0, 'red', state.sig.gens[0].name, '센서 신호', 0.5), mk(4, 'black', 'GND', 'GND 단자', 0.5));
  wireUI.sel = state.wires[state.wires.length - 2].id; persist(); rebuildWires(); renderPanel(); scopeDock.refresh(); setView();
}
function openWireTable() {
  const list = state.wires || []; if (!list.length) { flash('전선이 없습니다'); return; }
  const rows = list.map((w, i) => { const P = pathOf(w), c = wireCheck(w), net = wireNet(w), cut = P.len * (1 + (+w.margin || 0) / 100);
    return { no: i + 1, w, len: P.len, cut, R: RHO_CU * cut / 1000 / (+w.sq || 0.5), sig: net.gi >= 0 ? state.sig.gens[net.gi].name : '—', bend: c.nBad ? `부족 (최소 R ${fmt(c.bendMin)})` : 'OK', clash: c.nHit ? c.clashWith.join(', ') : 'OK' }; });
  let h = `<table class="xtable"><thead><tr><th>번호</th><th>이름</th><th>시작 → 끝</th><th>색</th><th>굵기</th><th>경로 길이 (mm)</th><th>재단 길이 (mm)</th><th>저항</th><th>신호</th><th>굽힘</th><th>간섭</th></tr></thead><tbody>`;
  for (const r of rows) h += `<tr><td class="n">${r.no}</td><td>${esc(wireName(r.w))}</td><td>${esc(r.w.from || '—')} → ${esc(r.w.to || '—')}</td><td><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${wireHex(r.w.color)};vertical-align:middle"></span> ${esc((WIRE_COLORS.find(c => c[0] === r.w.color) || WIRE_COLORS[0])[1])}</td><td>${r.w.sq} sq</td><td class="n">${fmt(r.len)}</td><td class="n">${fmt(r.cut)}</td><td class="n">${fmtR(r.R)}</td><td>${esc(r.sig)}</td><td>${esc(r.bend)}</td><td>${esc(r.clash)}</td></tr>`;
  const by = new Map(); for (const r of rows) { const k = `${r.w.sq} sq ${(WIRE_COLORS.find(c => c[0] === r.w.color) || WIRE_COLORS[0])[1]}`; by.set(k, (by.get(k) || 0) + r.cut); }
  h += `</tbody></table><p class="hint">재단 길이 = 경로 길이 × (1 + 여유율). 저항은 구리 0.0172 Ω·mm²/m 기준입니다.</p><table class="xtable" style="max-width:420px"><thead><tr><th>굵기·색</th><th>합계 (m)</th></tr></thead><tbody>${[...by].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${fmt(v / 1000)}</td></tr>`).join('')}</tbody></table>`;
  const csv = () => '﻿번호,이름,시작,끝,색,굵기sq,경로mm,재단mm,저항ohm,신호,굽힘,간섭\n' + rows.map(r => [r.no, `"${wireName(r.w).replace(/"/g, '""')}"`, `"${(r.w.from || '').replace(/"/g, '""')}"`, `"${(r.w.to || '').replace(/"/g, '""')}"`, r.w.color, r.w.sq, fmt(r.len), fmt(r.cut), r.R.toFixed(4), r.sig, `"${r.bend}"`, `"${r.clash}"`].join(',')).join('\n');
  openSheet('배선표', h, [['CSV 복사·저장', () => { closeSheet(); D.openText('배선표 CSV', '엑셀이나 구글 시트에 붙여넣거나 .csv로 저장하세요.', csv(), 'draftline-wires.csv'); }]]);
}
function renderWirePanel() {
  const list = state.wires || [], dr = wireUI.draw;
  let h = `<section><h2>전선 배치</h2>`;
  if (dr) {
    h += `<p class="hint">화면을 클릭해 전선이 지나갈 점을 찍으세요. 바디를 누르면 그 표면을 따라 붙고, 빈 곳을 누르면 마지막 점과 같은 높이에 놓입니다.</p>
      <div class="fields" style="margin-top:8px"><label>찍은 점</label><span>${dr.pts.length}개</span><label for="wdSq">굵기</label><select id="wdSq">${opts(GAUGES.map(g => [g[0], g[2]]), dr.sq)}</select></div>
      <div class="swatches" style="margin-top:8px">${WIRE_COLORS.map(c => `<button class="sw" data-wdcolor="${c[0]}" aria-pressed="${dr.color === c[0]}" style="background:${c[2]}" title="${c[1]}"></button>`).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" data-wa="finish">완료 (Enter)</button><button class="btn" data-wa="undoPt">점 취소 (Backspace)</button><button class="btn" data-wa="cancelDraw">취소 (Esc)</button></div></section>`;
    return h;
  }
  h += `<div class="row"><button class="btn primary" data-wa="new">＋ 새 전선</button><button class="btn" data-wa="table">배선표</button><button class="btn" data-wa="scope" aria-pressed="${scopeDock.open}">오실로스코프</button></div>`;
  if (!list.length) h += `<p class="hint" style="margin-top:8px">아직 전선이 없습니다. <b>새 전선</b>을 누르고 화면에서 점을 찍어 경로를 그리세요.</p><div class="row" style="margin-top:6px"><button class="btn" data-wa="example">예제 배선 만들기</button></div>`;
  h += `<div class="plist" style="margin-top:8px">`;
  for (const w of list) { const c = wireCheck(w), warn = c.nBad || c.nHit;
    h += `<div class="brow${wireUI.sel === w.id ? ' on' : ''}" data-wsel="${w.id}"><span class="dot" style="background:${wireHex(w.color)}"></span><span>${esc(wireName(w))}</span><span class="muted">${fmt(c.len)} mm${warn ? ' ⚠' : ''}</span></div>`; }
  h += `</div></section>`;
  const w = wireUI.sel && findWire(wireUI.sel);
  if (w) {
    const P = pathOf(w), c = wireCheck(w), net = wireNet(w), gen = net.gi >= 0 ? state.sig.gens[net.gi] : null, pm = probeModel(net, gen, w.load), od = wireOD(w);
    const labels = [...new Set([...state.sig.gens.map(g => g.name), ...list.filter(x => x.id !== w.id && x.to).map(x => x.to)])];
    h += `<section><h2>${esc(wireName(w))}</h2><datalist id="wLabels">${labels.map(l => `<option value="${esc(l)}">`).join('')}</datalist><div class="fields">
      <label for="wName">이름</label><input id="wName" data-wf="name" value="${esc(w.name)}" placeholder="${esc(wireName(w))}">
      <label for="wFrom">시작</label><input id="wFrom" data-wf="from" list="wLabels" value="${esc(w.from)}" placeholder="예: GEN1, 전원+">
      <label for="wTo">끝</label><input id="wTo" data-wf="to" value="${esc(w.to)}" placeholder="예: 모터, 센서">
      <label for="wSq">굵기</label><select id="wSq" data-wf="sq">${opts(GAUGES.map(g => [g[0], g[2]]), w.sq)}</select>
      <label for="wShape">경로</label><select id="wShape" data-wf="shape">${opts([['smooth', '부드러운 곡선'], ['ortho', '꺾은선 + 굽힘 R']], w.shape)}</select>
      <label for="wBend">최소 굽힘</label><select id="wBend" data-wf="bendK">${opts([[4, '바깥지름 × 4 (자주 움직이지 않음)'], [6, '바깥지름 × 6 (일반 고정)'], [10, '바깥지름 × 10 (움직이는 부분)']], w.bendK)}</select>
      <label for="wMargin">여유 길이</label><select id="wMargin" data-wf="margin">${opts([[0, '0%'], [5, '5%'], [10, '10%'], [15, '15%'], [20, '20%']], w.margin)}</select>
      <label for="wLoad">끝 부하</label><select id="wLoad" data-wf="load">${opts([[1e6, '1 MΩ (오실로스코프)'], [10000, '10 kΩ (입력 단자)'], [1000, '1 kΩ'], [50, '50 Ω (정합 부하)'], [8, '8 Ω (스피커)']], w.load)}</select></div>
      <div class="swatches" style="margin-top:10px">${WIRE_COLORS.map(cc => `<button class="sw" data-wcolor="${cc[0]}" aria-pressed="${w.color === cc[0]}" style="background:${cc[2]}" title="${cc[1]}"></button>`).join('')}</div>
      <dl class="info" style="margin-top:12px"><dt>경로 길이</dt><dd>${fmt(P.len)} mm</dd><dt>재단 길이</dt><dd>${fmt(P.len * (1 + (+w.margin || 0) / 100))} mm</dd><dt>바깥지름</dt><dd>${od} mm</dd>
      <dt>최소 굽힘 R</dt><dd>${fmt(c.minR)} mm</dd><dt>가장 급한 굽힘</dt><dd${c.nBad ? ' style="color:var(--c1)"' : ''}>${isFinite(c.bendMin) ? 'R ' + fmt(c.bendMin) + ' mm' : '직선'}</dd>
      <dt>저항 (이 전선)</dt><dd>${fmtR(RHO_CU * P.len * (1 + (+w.margin || 0) / 100) / 1000 / (+w.sq || 0.5))}</dd><dt>신호</dt><dd>${gen ? esc(gen.name) + (gen.on ? '' : ' (꺼짐)') : net.loop ? '연결이 빙 돎' : '연결 안 됨'}</dd>
      ${gen ? `<dt>끝 전압 비율</dt><dd>${(pm.G * 100).toFixed(1)}%</dd><dt>시정수 RC</dt><dd>${fmtT(pm.tau)}</dd><dt>전달 지연</dt><dd>${fmtT(pm.delay)}</dd>` : ''}</dl>`;
    if (c.nBad) h += `<p class="hint" style="margin-top:8px;color:var(--c1)">⚠ 주황 구간은 굽힘 반지름이 최소 굽힘 R(${fmt(c.minR)} mm)보다 작습니다. 꺾임점을 벌리거나 점을 더 넣어 완만하게 하세요.</p>`;
    if (c.nHit) h += `<p class="hint" style="margin-top:8px;color:var(--c1)">⚠ 빨강 구간은 ${esc(c.clashWith.join(', '))}을(를) 뚫고 지나갑니다. 손잡이를 끌어 경로를 옮기세요.</p>`;
    if (!c.nBad && !c.nHit) h += `<p class="hint" style="margin-top:8px">굽힘·간섭 문제 없음 ✓</p>`;
    h += `<p class="hint" style="margin:10px 0 4px">꺾임점 — 화면의 손잡이를 끌어 옮깁니다 (바디 위로 끌면 표면에 붙음). Shift+클릭으로 전선 위에 점을 추가합니다.</p><div class="wpts">`;
    w.pts.forEach((p, i) => { h += `<div class="fields" style="grid-template-columns:auto repeat(3,minmax(0,1fr)) auto;margin-bottom:4px"><label>${i + 1}</label>${[0, 1, 2].map(k => `<input data-wp="${i}:${k}" inputmode="decimal" value="${p[k]}" aria-label="점 ${i + 1} ${'XYZ'[k]}">`).join('')}<button class="btn" data-wdel="${i}" ${w.pts.length <= 2 ? 'disabled' : ''} aria-label="점 지우기">✕</button></div>`; });
    h += `</div><div class="row" style="margin-top:8px"><button class="btn" data-wa="probe">오실로스코프로 보기</button><button class="btn" data-wa="reverse">방향 뒤집기</button><button class="btn danger" data-wa="delete">전선 지우기</button></div></section>`;
  }
  h += `<section><h2>보기</h2><div class="fields"><label for="wvLab">이름표</label><input type="checkbox" id="wvLab" ${view.wireLabels ? 'checked' : ''} style="width:auto;justify-self:start"><label for="wvChk">문제 구간 표시</label><input type="checkbox" id="wvChk" ${view.wireChecks !== false ? 'checked' : ''} style="width:auto;justify-self:start"></div><p class="hint" style="margin-top:6px">주황 = 굽힘이 너무 급함 · 빨강 = 바디를 뚫고 지나감</p></section>`;
  h += `<section><h2>도움말</h2><div class="keys"><b>W</b><span>전선 도구 켜기/끄기</span><b>클릭</b><span>점 찍기 / 전선 고르기</span><b>Enter·더블클릭</b><span>그리기 완료</span><b>Backspace</b><span>마지막 점 취소</span><b>Shift+클릭</b><span>고른 전선에 점 추가</span><b>Delete</b><span>고른 전선 지우기</span><b>Esc</b><span>취소 / 닫기</span></div></section>`;
  return h;
}
function wireSet(fn, re = true) { const w = findWire(wireUI.sel); if (!w) return; checkpoint(); fn(w); persist(); rebuildWires(); if (re) renderPanel(); scopeDock.refresh(); }
panel.addEventListener('click', ev => {
  if (!wireUI.open || editing) return;
  const t = ev.target.closest('button, .brow'); if (!t) return;
  if (t.dataset.wsel) { wireUI.sel = +t.dataset.wsel === wireUI.sel ? null : +t.dataset.wsel; rebuildWires(); renderPanel(); ev.stopImmediatePropagation(); return; }
  if (t.dataset.wdcolor && wireUI.draw) { wireUI.draw.color = lastWire.color = t.dataset.wdcolor; rebuildWires(); renderPanel(); ev.stopImmediatePropagation(); return; }
  if (t.dataset.wcolor) { lastWire.color = t.dataset.wcolor; wireSet(w => w.color = t.dataset.wcolor); ev.stopImmediatePropagation(); return; }
  if (t.dataset.wdel) { wireSet(w => w.pts.splice(+t.dataset.wdel, 1)); ev.stopImmediatePropagation(); return; }
  const a = t.dataset.wa; if (!a) return; ev.stopImmediatePropagation();
  if (a === 'new') startWireDraw();
  else if (a === 'finish') finishWireDraw();
  else if (a === 'undoPt') { wireUI.draw.pts.pop(); rebuildWires(); renderPanel(); }
  else if (a === 'cancelDraw') { wireUI.draw = null; rebuildWires(); renderPanel(); }
  else if (a === 'table') openWireTable();
  else if (a === 'scope') toggleScope();
  else if (a === 'example') exampleWires();
  else if (a === 'delete') deleteWire(wireUI.sel);
  else if (a === 'reverse') wireSet(w => { w.pts.reverse(); [w.from, w.to] = [w.to, w.from]; });
  else if (a === 'probe') { const id = 'w' + wireUI.sel, ch = state.sig.scope.ch; if (!ch.some(c => c.probe === id)) { if (ch.length < 4) ch.push({ probe: id }); else ch[ch.length - 1].probe = id; } persist(); if (!scopeDock.open) toggleScope(true); else scopeDock.refresh(); rebuildWires(); renderPanel(); }
}, true);
panel.addEventListener('change', ev => {
  if (!wireUI.open || editing) return;
  const t = ev.target;
  if (t.id === 'wdSq' && wireUI.draw) { wireUI.draw.sq = lastWire.sq = +t.value; return; }
  if (t.id === 'wvLab') { view.wireLabels = t.checked; rebuildWires(); return; }
  if (t.id === 'wvChk') { view.wireChecks = t.checked; rebuildWires(); return; }
  if (t.dataset.wf) { const k = t.dataset.wf, num = ['sq', 'bendK', 'margin', 'load'].includes(k); if (k === 'sq') lastWire.sq = +t.value; if (k === 'shape') lastWire.shape = t.value; wireSet(w => w[k] = num ? +t.value : t.value.trim()); return; }
  if (t.dataset.wp) { const [i, k] = t.dataset.wp.split(':').map(Number), v = +t.value; if (!isFinite(v)) { renderPanel(); return; } wireSet(w => w.pts[i][k] = v); }
}, true);

function command(c) {
  if (c === 'mesh') return pickMeshFile();
  if (PRIMS.includes(c)) return askDims(c);
  if (NAMES[c]) return startFeature(c);
  switch (c) {
    case 'undo': return undo();
    case 'redo': return redo();
    case 'fit': return setView();
    case 'top': case 'front': case 'right': case 'iso': return setView(VIEWS[c]);
    case 'measure': measure.on = !measure.on; measure.pts = []; if (measure.on) { projectOff(); p3Pick = null; rebuildP3(); } syncToolButtons(); rebuildMeasure(); draw(); if (!editing) renderPanel(); return;
    case 'path3d': p3Pick ? p3PickOff() : p3Start(); return;
    case 'cnc': p3Pick = null; camToggle(); return;
    case 'project': if (editing) { flash('피처 편집을 끝낸 뒤 투영하세요'); return; } proj.on = !proj.on; proj.hl = []; if (proj.on) { p3Pick = null; rebuildP3(); measureOff(); camOff(); if (!bodies.length) flash('투영할 바디가 없습니다 — 먼저 바디를 만드세요'); } syncToolButtons(); rebuildMeasure(); draw(); renderPanel(); return;
    case 'stl': case 'obj': return exportMesh(c);
    case '3mf': return export3MF();
    case 'png': return exportPNG();
    case 'drawing': return openDrawing();
    case 'clash': return runClash();
    case 'tolstack': return openStack();
    case 'explode': return animateExplode(view.explode > 0 ? 0 : 1);
    case 'bom': return openBOM();
    case 'script': return openScript();
    case 'propgen': return openPropGen();
    case 'stdpart': return openStdPart();
    case 'importstl': return pickMeshFile();
    case 'range': return openRange();
    case 'sim': return sim.open ? closeSim() : openSim();
    case 'wire': return wireUI.open ? closeWires() : openWires();
    case 'scope': return toggleScope();
    case 'wiretable': return openWireTable();
    case 'delete': return deleteBody();
    case 'group': return groupSel();
    case 'dup': return duplicateSel();
    case 'drop': return dropToPlane();
  }
}

// 클릭으로 프로파일 / 바디 / 측정점 고르기 (끌기는 화면 회전)
const ray = new THREE.Raycaster(), ndc = V2(0, 0);
let down = null;
const setNdc = e => { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); };
const bodyMeshes = () => gBodies.children.filter(o => o.userData.bid);
renderer.domElement.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY };
  if (wireUI.open) {
    if (e.button !== 0 || wireUI.draw) return;
    setNdc(e); const hh = ray.intersectObjects(gWires.children.filter(o => o.userData.wh !== undefined), false)[0];
    if (hh && findWire(wireUI.sel)) { wireUI.drag = { i: hh.object.userData.wh, moved: false, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(V3()).negate(), hh.object.position.clone()) }; controls.enabled = false; }
    return;
  }
  if (e.button !== 0 || editing || measure.on || proj.on || cam.on || wpPick || p3Pick || placing || sim.open) return;
  setNdc(e);
  // 겹치면 크기 손잡이를 회전 고리보다 먼저 잡음
  const ghs = gGizmo.visible ? ray.intersectObjects(gGizmo.children.filter(o => o.userData.handle), false) : [];
  const gh = ghs.find(h => h.object.userData.handle.kind === 'size') || ghs[0] || null;
  if (gh && gizmoStart(e, gh)) { down.gizmo = true; return; }
  if (e.shiftKey) return;
  const hit = ray.intersectObjects(bodyMeshes(), false).filter(h => !view.section || clipPlane.distanceToPoint(h.point) >= -1e-6)[0];
  if (!hit) return;
  // 바디를 잡으면 화면 회전 대신 바닥과 나란한 평면 위에서 옮김
  down.drag = { bid: hit.object.userData.bid, plane: new THREE.Plane(V3(0, 0, 1), -hit.point.z), start: hit.point.clone(), moved: false, d: V3() };
  controls.enabled = false;
});
renderer.domElement.addEventListener('pointermove', e => {
  if (wireUI.open) {
    const d = wireUI.drag, w = findWire(wireUI.sel);
    if (d && w) {
      if (!d.moved) { if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 3) return; d.moved = true; checkpoint(); }
      const p = wirePointAt(e, wireOD(w), 0, d.plane); if (p) { w.pts[d.i] = r3(p); rebuildWires(); flash(`점 ${d.i + 1}: ${fmt(p.x)}, ${fmt(p.y)}, ${fmt(p.z)} · 길이 ${fmt(pathOf(w).len)} mm`); }
      return;
    }
    if (wireUI.draw) { const dr = wireUI.draw, od = gaugeOf(dr.sq)[1]; dr.hover = wirePointAt(e, od, dr.pts.length ? dr.pts[dr.pts.length - 1][2] : od / 2); rebuildWires(); }
    return;
  }
  if (gizmoDrag) { gizmoMove(e); return; }
  if (placing) { const p = placeAt(e); if (p) { placing.pos = p; gGhost.position.copy(p); gGhost.visible = true; draw(); } return; }
  const g = down && down.drag; if (!g) return;
  if (!g.moved) {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4) return;
    g.moved = true; if (!selSet.has(g.bid)) { selectOnly(g.bid); rebuildScene(); renderPanel(); }
  }
  setNdc(e); const p = ray.ray.intersectPlane(g.plane, V3()); if (!p) return;
  const sn = v => Math.round(v / view.snap) * view.snap;
  g.d.set(sn(p.x - g.start.x), sn(p.y - g.start.y), 0);
  for (const o of gBodies.children) if (selSet.has(o.userData.bid) || selSet.has(o.userData.bidE)) o.position.copy(o.userData.ex || V3()).add(g.d);
  flash(`이동 X ${fmt(g.d.x)} · Y ${fmt(g.d.y)} mm`); draw();
});
renderer.domElement.addEventListener('pointerup', e => {
  if (wireUI.open) {
    controls.enabled = true;
    if (wireUI.drag) { const d = wireUI.drag; wireUI.drag = null; down = null; if (d.moved) { persist(); renderPanel(); scopeDock.refresh(); } return; }
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null;
    if (wireUI.draw) {
      const dr = wireUI.draw, od = gaugeOf(dr.sq)[1], last = dr.pts[dr.pts.length - 1];
      const p = wirePointAt(e, od, last ? last[2] : od / 2); if (!p) return;
      if (!last || V3(...last).distanceTo(p) > od) dr.pts.push(r3(p));
      dr.hover = null; rebuildWires(); renderPanel(); return;
    }
    setNdc(e); const hit = ray.intersectObjects(gWires.children.filter(o => o.userData.wid), false)[0];
    if (hit) {
      const id = hit.object.userData.wid, w = findWire(id);
      if (e.shiftKey && id === wireUI.sel && w) {
        const P = pathOf(w); let best = P.pts[0], bd = Infinity; for (const q of P.pts) { const dd = q.distanceToSquared(hit.point); if (dd < bd) { bd = dd; best = q; } }
        let si = 0, sd = Infinity; for (let i = 0; i < w.pts.length - 1; i++) { const l = new THREE.Line3(V3(...w.pts[i]), V3(...w.pts[i + 1])), c = l.closestPointToPoint(best, true, V3()), dd = c.distanceToSquared(best); if (dd < sd) { sd = dd; si = i; } }
        wireSet(x => x.pts.splice(si + 1, 0, r3(best))); flash(`점을 추가했습니다 (${si + 2}번)`); return;
      }
      wireUI.sel = id; rebuildWires(); renderPanel(); return;
    }
    if (wireUI.sel) { wireUI.sel = null; rebuildWires(); renderPanel(); }
    return;
  }
  if (gizmoDrag) { down = null; gizmoEnd(); return; }
  if (placing && down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4) {
    down = null; const p = placeAt(e); if (!p) return; const pl = placing; placing = null; disposeGroup(gGhost); quickAdd(pl.type, p, pl.f, pl.hole); return;
  }
  const g = down && down.drag; controls.enabled = true;
  if (g && g.moved) { down = null; const m = {}; for (const id of selSet) m[id] = [g.d.x, g.d.y, 0]; if (g.d.lengthSq() > 0) addPlace(m); else rebuildScene(); return; }
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0) { down = null; return; }
  down = null;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (editing && editing.feat.type === 'pattern') { patternClick(e, r); return; }
  if (editing && editing.feat.type === 'mate') { mateClick(); return; }
  if (editing && editing.feat.type === 'flange') { flangeClick(e, r); return; }
  if (editing && pickMesh && editing.feat.type === 'shell') {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const n = hit.face.normal.clone().normalize(), p = hit.point, sc = geomScale(pickGeom), tp = Math.max(0.01, sc * 1e-4);
    const at = editing.feat.faces.findIndex(fc => { const o = faceOf(fc); return o.n.dot(n) > 0.9999 && Math.abs(o.n.dot(V3().subVectors(p, o.p))) < tp; });
    if (at >= 0) editing.feat.faces.splice(at, 1);
    else {
      const patch = facePatch(pickGeom, [p.x, p.y, p.z, n.x, n.y, n.z], sc);
      let area = 0; for (let i = 0; i < patch.length; i += 9) area += new THREE.Triangle(V3(...patch.slice(i, i + 3)), V3(...patch.slice(i + 3, i + 6)), V3(...patch.slice(i + 6, i + 9))).getArea();
      if (area < massProps(pickGeom).A * 0.015) { flash('곡면이나 너무 작은 면은 열 수 없습니다 — 평평한 면을 고르세요'); return; }
      editing.feat.faces.push([p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(5)));
    }
    regen(); return;
  }
  if (editing && pickMesh && editing.feat.type === 'cthread') {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const n = hit.face.normal.clone().normalize(), p = hit.point, at = [p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(5));
    const c = wrapCyl(pickGeom, at, { inner: true }); if (typeof c === 'string') { flash(c.replace(/감을 수 없습니다.*/, '').replace('원통 옆면(보스·축·병 몸통)', '원통 옆면이나 구멍 안쪽 면')); return; }
    editing.feat.at = at; regen(); updateDlgStatus(); return;
  }
  if (editing && pickMesh && editing.feat.type === 'wrap') {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const n = hit.face.normal.clone().normalize(), p = hit.point, at = [p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(5));
    const c = wrapCyl(pickGeom, at); if (typeof c === 'string') { flash(c); return; }
    editing.feat.at = at; regen(); updateDlgStatus(); return;
  }
  if (editing && pickMesh && editing.feat.type === 'pushpull') {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const f = rv(editing.feat), n = hit.face.normal.clone().normalize(), p = hit.point, sc = geomScale(pickGeom), tp = Math.max(0.01, sc * 1e-4);
    const at = f.faces.findIndex(fc => { const o = faceOf(fc); if (!(o.n.dot(n) > 0.9999 && Math.abs(o.n.dot(V3().subVectors(p, o.p))) < tp)) return false; const R = faceRegion(pickGeom, fc, sc); return !R || R.has(p); });
    if (at >= 0) f.faces.splice(at, 1);
    else {
      const R = faceRegion(pickGeom, [p.x, p.y, p.z, n.x, n.y, n.z], sc);
      if (!R) { flash('평평한 면이 아닙니다 — 곡면은 밀거나 당길 수 없습니다'); return; }
      f.faces.push([p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(5)));
    }
    regen(); updateDlgStatus(); return;
  }
  if (editing && pickMesh && editing.feat.type === 'taper') {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const f = rv(editing.feat), n = hit.face.normal.clone().normalize(), p = hit.point, sc = geomScale(pickGeom), tp = Math.max(0.01, sc * 1e-4);
    let Dv; try { Dv = taperDir(f); } catch (e) { flash(e.message); return; }
    const at = f.faces.findIndex(fc => { const o = faceOf(fc), R = taperRegion(pickGeom, fc, sc, Dv); if (R && R.curved) return R.has(p); if (!(o.n.dot(n) > 0.9999 && Math.abs(o.n.dot(V3().subVectors(p, o.p))) < tp)) return false; return !R || R.has(p); });
    if (at >= 0) f.faces.splice(at, 1);
    else {
      if (Math.abs(n.dot(Dv)) > 2e-3) { flash('빼는 방향과 나란한 옆면만 기울일 수 있습니다 — 빼는 방향을 바꾸거나 옆면을 고르세요'); return; }
      const R = taperRegion(pickGeom, [p.x, p.y, p.z, n.x, n.y, n.z], sc, Dv);
      if (!R || R.nonpar) { flash('면을 찾을 수 없습니다 — 빼는 방향에 나란한 옆면을 클릭하세요'); return; }
      f.faces.push([p.x, p.y, p.z, n.x, n.y, n.z].map(v => +v.toFixed(5)));
    }
    regen(); updateDlgStatus(); return;
  }
  if (editing && pickMesh && (editing.feat.type === 'hole' || editing.feat.type === 'boss' || editing.feat.type === 'vent')) {
    const hit = ray.intersectObject(pickMesh, false)[0]; if (!hit) return;
    const f = editing.feat, n = hit.face.normal.clone().normalize(), p = hit.point, R = Math.max((f.type === 'vent' ? ventR(rv(f)) : f.type === 'boss' ? bossR(rv(f)) : holeOuterR(rv(f))) || 0, geomScale(pickGeom) * 0.005);
    f.pts = holePts(f);
    const at = f.pts.findIndex(q => V3(q[0], q[1], q[2]).distanceTo(p) <= R);
    if (at >= 0) f.pts.splice(at, 1);
    else {
      const sn = +view.snap > 0 ? +view.snap : 0, r = V3(...p.toArray().map(v => sn ? Math.round(v / sn) * sn : v));
      r.addScaledVector(n, -n.dot(V3().subVectors(r, p)));
      f.pts.push([r.x, r.y, r.z, n.x, n.y, n.z].map(v => +v.toFixed(5)));
    }
    regen(); renderDialog(); return;
  }
  if (editing && pickLines && (editing.feat.type === 'fillet3d' || editing.feat.type === 'chamfer3d')) {
    ray.params.Line.threshold = camera.position.distanceTo(controls.target) * 0.012;
    const hit = ray.intersectObject(pickLines, false)[0]; if (!hit) return;
    const arr = pickLines.geometry.attributes.position.array, i = hit.index * 3;
    // 누른 자리 (조각 양 끝 10%는 피함) — 가변 반지름 모깎기의 시작 쪽을 정함
    const a0 = V3(arr[i], arr[i + 1], arr[i + 2]), a1 = V3(arr[i + 3], arr[i + 4], arr[i + 5]), hp = V3(), sl = a0.distanceTo(a1);
    ray.ray.distanceSqToSegment(a0, a1, null, hp);
    const tt = sl > 1e-9 ? Math.min(0.9, Math.max(0.1, a0.distanceTo(hp) / sl)) : 0.5, P = a0.clone().lerp(a1, tt), m = [P.x, P.y, P.z].map(v => +v.toFixed(5));
    let ed;
    try { ed = resolveEdge(pickGeom, pickSegs, m, geomScale(pickGeom)); } catch (err) { flash(err.message); return; }
    if (!ed) return;
    const at = draftEdges.findIndex(d => d.key === ed.key);
    if (at >= 0) editing.feat.edges.splice(at, 1); else editing.feat.edges.push(m);
    regen(); return;
  }
  if (editing && PROFILED.includes(editing.feat.type)) {
    const ff = editing.feat;
    if (ff.plane === 'FACE' && !faceMatrix(ff)) { pickSketchFace(ff); return; }
    const SM = sketchM(ff);
    if ((editing.feat.type === 'sweep' && !editing.feat.p3) || editing.feat.type === 'loft' || pathOnly(editing.feat.type)) {
      // 스케치 선 가까이를 누르면 경로로 고름 (면 안쪽을 누르면 프로파일). 로프트는 중심선·가이드 중 loftPick 쪽 (이미 고른 선이면 그 목록에서 뺌)
      let hp = ray.ray.intersectPlane(SM ? new THREE.Plane(V3(0, 0, 1), 0).applyMatrix4(SM) : new THREE.Plane(V3(0, 0, 1), 0), V3());
      const tol = hp ? camera.position.distanceTo(hp) * 0.012 : 0;
      if (hp && SM) hp.applyMatrix4(SM.clone().invert());
      if (hp) {
        const q = V2(hp.x, hp.y), cp = V2(); let best = null;
        for (const c of pathCandidates(D.getEnts())) if (!((pathOnly(editing.feat.type) && editing.feat.type !== 'frame') || editing.feat.type === 'loft') || !c.closed) for (let i = 0; i < c.pts.length - (c.closed ? 0 : 1); i++) {
          const d = new THREE.Line3(V3(c.pts[i].x, c.pts[i].y, 0), V3(c.pts[(i + 1) % c.pts.length].x, c.pts[(i + 1) % c.pts.length].y, 0)).closestPointToPoint(V3(q.x, q.y, 0), true, V3()).distanceTo(V3(q.x, q.y, 0));
          if (d < tol && (!best || d < best.d)) best = { d, id: c.id };
        }
        if (best && !editing.feat.profiles.includes(best.id) && editing.feat.type === 'loft') {
          const ef = editing.feat, has = k => (ef[k] || []).map(String).includes(best.id), pk = has('spine') ? 'spine' : has('guide') ? 'guide' : loftPick;
          const s = new Set((ef[pk] || []).map(String)); s.has(best.id) ? s.delete(best.id) : s.add(best.id); ef[pk] = [...s]; renderDialog(); regen(); return;
        }
        if (best && !editing.feat.profiles.includes(best.id)) { const s = new Set((editing.feat.path || []).map(String)); s.has(best.id) ? s.delete(best.id) : s.add(best.id); editing.feat.path = [...s]; regen(); return; }
      }
    }
    if (pathOnly(editing.feat.type)) return;
    const hits = ray.intersectObjects(gSketch.children.filter(o => o.userData.region), false);
    if (hits.length) {
      // 겹친 면 중 가장 작은(안쪽) 영역을 고름
      const keys = hits.map(h => h.object.userData.region), best = keys.map(k => regionsByKey.get(k)).sort((a, b) => a.area - b.area)[0];
      const s = new Set(editing.feat.profiles); s.has(best.key) ? s.delete(best.key) : s.add(best.key); editing.feat.profiles = [...s]; regen(); return;
    }
    return;
  }
  if (sim.open) { if (sim.pick) simPick(); return; }
  const hits = ray.intersectObjects(gBodies.children.filter(o => o.userData.bid), false).filter(h => !view.section || clipPlane.distanceToPoint(h.point) >= -1e-6);
  if (wpPick && !editing) { wpPickClick(hits[0] || null); return; }
  if (p3Pick && !editing) { p3Click(hits[0] || null); return; }
  if (cam.on && !editing) { if (hits.length) camClick(hits[0]); else if (cam.src === 'face') flash('바디의 위를 향한 평평한 면을 클릭하세요'); return; }
  if (proj.on && !editing) { if (hits.length) (proj.what === 'section' ? sectionClick : projectClick)(hits[0]); else flash(proj.what === 'edge' ? '바디 모서리 가까이를 클릭하세요' : proj.what === 'section' ? (proj.plane === 'FACE' ? '바디의 평평한 면을 클릭하세요' : '자를 바디를 클릭하거나 [단면 만들기]를 누르세요') : '바디의 평평한 면을 클릭하세요'); return; }
  if (measure.on) {
    if (!hits.length) return;
    if (measure.pts.length >= 2) measure.pts = [];
    measure.pts.push(hits[0].point.clone()); rebuildMeasure(); draw(); if (!editing) renderPanel(); return;
  }
  if (editing) return;
  const id = hits.length ? hits[0].object.userData.bid : null;
  if (view.display === 'thick') { const b = id && findBody(id); if (b && !isHole(b)) { const h0 = hits[0], p = h0.point.clone().sub(h0.object.userData.ex || V3()), n = h0.face.normal.clone().transformDirection(h0.object.matrixWorld); thickPick = { bid: id, p, n, d: thickAt(b, p, n) }; } else thickPick = null; rebuildMeasure(); }
  if (e.shiftKey && id) toggleSel(id); else selectOnly(id);
  rebuildScene(); renderPanel();
});
addEventListener('keydown', e => {
  if (document.body.dataset.workspace !== '3d' || !$('#modal').hidden) return;
  if (!$('#xsheet').hidden) { if (e.key === 'Escape') closeSheet(); return; }
  if (e.target.matches && e.target.matches('input,textarea,select')) { if (e.key === 'Escape' && editing) { cancelEdit(); } return; }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && !editing && k === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (mod && !editing && k === 'g') { e.preventDefault(); groupSel(); return; }
  if (mod && !editing && k === 'a') { e.preventDefault(); selSet = new Set(bodies.map(b => b.id)); selBody = bodies.length ? bodies[bodies.length - 1].id : null; rebuildScene(); renderPanel(); return; }
  if (!editing && selSet.size && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key)) {
    e.preventDefault(); const st = view.snap * (e.shiftKey ? 10 : 1);
    const z = e.key === 'PageUp' || (mod && e.key === 'ArrowUp') ? st : e.key === 'PageDown' || (mod && e.key === 'ArrowDown') ? -st : 0;
    if (z) nudge(0, 0, z); else nudge(e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, e.key === 'ArrowUp' ? st : e.key === 'ArrowDown' ? -st : 0, 0);
    return;
  }
  if (mod) return;
  if (wireUI.open) {
    if (e.key === 'Escape') { if (wireUI.draw) wireUI.draw = null; else if (wireUI.sel) wireUI.sel = null; else { closeWires(); return; } rebuildWires(); renderPanel(); return; }
    if (e.key === 'Enter' && wireUI.draw) { finishWireDraw(); return; }
    if (e.key === 'Backspace' && wireUI.draw) { e.preventDefault(); wireUI.draw.pts.pop(); rebuildWires(); renderPanel(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && wireUI.sel) { e.preventDefault(); deleteWire(wireUI.sel); return; }
    if (k === 'w') { closeWires(); return; }
    if (k === 'n' && !wireUI.draw) { startWireDraw(); return; }
    if (k === 'f') setView();
    return;
  }
  if (k === 'w' && !editing) { openWires(); return; }
  if (e.key === 'Escape' && placing) { endPlace(); return; }
  if (e.key === 'Escape' && sim.open) { if (sim.pick) { sim.pick = null; renderPanel(); } else closeSim(); return; }
  if (e.key === 'Escape') { if (wpPick && !editing) wpPickStop(); else if (p3Pick && !editing) p3PickOff(); else if (editing) cancelEdit(); else if (measure.on) { measureOff(); renderPanel(); } else if (proj.on) { projectOff(); renderPanel(); } else if (cam.on) { camOff(); renderPanel(); } else if (selSet.size) { selectOnly(null); rebuildScene(); renderPanel(); } return; }
  if (e.key === 'Enter' && editing) { commitEdit(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !editing) { e.preventDefault(); deleteBody(); return; }
  if (k === 'd' && !editing) { dropToPlane(); return; }
  if (k === 'h' && !editing) { const l = selected(); if (l.length) setHole(!l.every(b => state.props[b.id] && state.props[b.id].hole)); else flash('바디를 먼저 클릭해서 고르세요'); return; }
  if (k === 'e') startFeature('extrude');
  else if (k === 'f') setView();
  else if (k === 'm') command('measure');
  else if (k === 'p' && !editing) command('project');
  else if (k === 'x' && !editing) command('explode');
});
renderer.domElement.addEventListener('dblclick', () => { if (wireUI.open && wireUI.draw) finishWireDraw(); });
addEventListener('draftline:ws', e => { if (e.detail === '3d') { resize(); if (dirty) regen(); else draw(); } });
D.onChange(() => { dirty = true; if (document.body.dataset.workspace === '3d') regen(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readTheme(); rebuildScene(); });
new MutationObserver(() => { readTheme(); rebuildScene(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// 저장/불러오기 연동
window.Draftline3D = {
  vars: () => state.vars || {},
  getState: () => { const s = clone(state), m = meshesOf(state); if (Object.keys(m).length) s.meshes = m; return s; },
  setState(s) { checkpoint(); if (s && s.meshes) ingestMeshes(s.meshes); state = s && Array.isArray(s.features) ? sanitizeState(s) : emptyState(); wireUI.sel = null; scopeDock.refresh(); editing = null; selBody = null; persist(); regen(); setView(VIEWS.iso); },
  // 테스트·자동화용
  _openEdges(id) { const b = findBody(id); if (!b) return -1; const a = b.geom.attributes.position.array, m = new Map(), k = i => Math.round(a[i] * 1e4) + ',' + Math.round(a[i + 1] * 1e4) + ',' + Math.round(a[i + 2] * 1e4); for (let i = 0; i < a.length; i += 9) for (let e = 0; e < 3; e++) { const u = k(i + e * 3), v = k(i + ((e + 1) % 3) * 3); m.set(u + '|' + v, (m.get(u + '|' + v) || 0) + 1); } let n = 0; for (const [e, c] of m) { const [u, v] = e.split('|'); if ((m.get(v + '|' + u) || 0) !== c) n++; } return n; },
  _debug: () => ({ bodies: bodies.map(b => ({ id: b.id, name: b.name, tris: triCount(b.geom), ...(p => ({ V: p.V, A: p.A }))(massProps(b.geom)) })), errors: { ...errors }, regions: regions.map(r => ({ key: r.key, holes: r.holes.length, area: r.area })) }),
  extrudeFrom(ids) {
    if (editing) cancelEdit(false); if (placing) endPlace();
    regen();
    const set = new Set(ids);
    let chosen = ids.length ? regions.filter(r => r.key.split(',').every(k => set.has(+k))) : regions.filter(r => !r.parentKey);
    chosen = chosen.filter(r => !chosen.some(o => o.key === r.parentKey));
    if (!chosen.length) { flash(ids.length ? '고른 것 중 닫힌 도형이 없습니다 — 사각형·원·닫힌 폴리선(또는 끝이 이어진 선)을 고르세요' : '스케치에 닫힌 도형이 없습니다'); return; }
    startFeature('extrude'); editing.feat.profiles = chosen.map(r => r.key); regen(); renderDialog();
    flash(`프로파일 ${chosen.length}개로 돌출합니다 — 거리를 정하고 확인을 누르세요`);
  },
  refImageChanged() { rebuildScene(); },
  _handles() { const r = renderer.domElement.getBoundingClientRect(); gGizmo.updateMatrixWorld(true); camera.updateMatrixWorld();
    return gGizmo.children.filter(o => o.userData.handle).map(o => { const w = o.userData.handle.kind === 'rot' ? V3(o.geometry.parameters.radius, 0, 0).applyMatrix4(o.matrixWorld) : o.getWorldPosition(V3()); const q = w.project(camera);
      return { ...o.userData.handle, x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; }); },
  _proj(x, y, z) { const r = renderer.domElement.getBoundingClientRect(); camera.updateMatrixWorld(); const q = V3(x, y, z).project(camera); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; },
  async _topo(c) { openSim(); Object.assign(sim, { kind: 'topo' }, c); simInvalidate(); await runSim(); const r = sim.result; return r && r.topo ? { vol: r.R.vol, ratio: r.R.c / r.R.c0, loops: r.R.loops, kept: r.kept, keptVol: r.keptVol, vol0: r.vol0, ne: r.R.ne, time: r.time, gray: r.R.gray, hist: r.R.hist.map(v => v / r.R.c0) } : { err: sim.err }; },
  async _thermal(c) { openSim(); Object.assign(sim, { kind: 'thermal' }, c); simInvalidate(); await runSim(); const r = sim.result; return r && r.thermal ? { tmax: r.tmax, tmin: r.tmin, flows: r.flows, qin: r.qin, qconv: r.qconv, ne: r.R.ne, it: r.R.it, time: r.time } : { err: sim.err }; },
  async _buckle(c) { openSim(); Object.assign(sim, { kind: 'buckle' }, c); simInvalidate(); await runSim(); const r = sim.result; return r && r.buckle ? { factors: r.factors, F: r.F, ysf: r.ysf, yieldFirst: r.yieldFirst, ne: r.R.ne, outer: r.R.outer, conv: r.R.conv, time: r.time, maxVm: r.maxVm } : { err: sim.err }; },
  async _modal(c) { openSim(); Object.assign(sim, { kind: 'modal' }, c); simInvalidate(); await runSim(); const r = sim.result; return r && r.modal ? { freqs: r.freqs, eff: r.eff, mass: r.mass, ne: r.R.ne, outer: r.R.outer, cg: r.R.cg, conv: r.R.conv, time: r.time, nFix: r.fixedN.length } : { err: sim.err }; },
  async _sim(c) { openSim(); Object.assign(sim, c); simInvalidate(); await runSim(); const r = sim.result; return r ? { maxVm: r.R.maxVm, maxS: r.maxS, maxU: r.R.maxU, ne: r.R.ne, it: r.R.it, res: r.R.res, time: r.time, nFix: r.fixedN.length, nLoad: r.nLoad, sf: r.sf, parts: r.parts.map(p => ({ id: p.bid, mat: p.mat, maxVm: p.maxVm, sf: p.sf, cells: p.cells })), hot: r.hot.map(h => ({ vm: +h.vm.toFixed(1), sf: +h.sf.toFixed(2), why: h.why, body: h.body, p: h.p.toArray().map(v => +v.toFixed(1)) })) } : { err: sim.err }; },
  _wires: () => (state.wires || []).map(w => { const c = wireCheck(w), m = probeInfo('w' + w.id); return { id: w.id, len: +c.len.toFixed(2), nBad: c.nBad, nHit: c.nHit, clash: c.clashWith, bendMin: +c.bendMin.toFixed(2), G: m && m.G, tau: m && m.tau, gen: m && m.gen && m.gen.name }; }),
  _wireUI: () => ({ open: wireUI.open, sel: wireUI.sel, draw: wireUI.draw && wireUI.draw.pts.length }),
  _start: startFeature, _set(k, v) { if (editing) { editing.feat[k] = v; regen(); } }, _commit: commitEdit,
};

// ---------------------------------------------------------------- 시작
load(); varsSeen = JSON.stringify(state.vars || {}); readTheme(); resize(); regen(); setView(VIEWS.iso);
