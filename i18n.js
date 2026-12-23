// Draftline 언어 전환: 화면에 나오는 한국어 문구를 사전(i18n-data.js)으로 바꿔 보여 줌
// 앱 코드는 한국어 그대로 두고, 문서에 들어오는 글자·속성·캔버스 글자를 가로채 번역함
(function () {
  'use strict';
  var LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '简体中文']];
  var IDX = { en: 0, ja: 1, zh: 2 };
  var KEY = 'draftline.lang';
  var ONE = { '끝': 1, '폭 X': 1, '폭 (mm)': 1, 'O링': 1 }; // 한 글자지만 이름 뒤에 붙어 나오는 낱말
  var DICT = window.DL_I18N || {};
  var HANGUL = /[가-힣]/, NUM = /-?\d+(?:\.\d+)?/g, ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  function detect() {
    try { var s = localStorage.getItem(KEY); if (s && (s === 'ko' || IDX[s] !== undefined)) return s; } catch (e) {}
    var n = (navigator.languages && navigator.languages[0]) || navigator.language || 'ko';
    n = n.toLowerCase();
    if (n.indexOf('ko') === 0) return 'ko'; if (n.indexOf('ja') === 0) return 'ja'; if (n.indexOf('zh') === 0) return 'zh';
    return 'en';
  }
  var lang = detect();
  // 부분 일치용 정규식: 긴 문구부터 (숫자 자리 {n}은 아무 숫자)
  var RE = null;
  function buildRE() {
    var keys = Object.keys(DICT).filter(function (k) { var m = k.match(/[가-힣]/g); return m && (m.length >= 2 || ONE[k]); });
    keys.sort(function (a, b) { return b.length - a.length; });
    var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{n\\\}/g, '-?\\d+(?:\\.\\d+)?'); };
    RE = keys.length ? new RegExp(keys.map(esc).join('|'), 'g') : null;
  }
  function fill(t, nums) { var i = 0; return t.replace(/\{n\}/g, function () { return nums && nums[i] != null ? nums[i++] : ''; }); }
  function look(core) {
    var e = DICT[core.replace(NUM, '{n}')];
    if (!e) return null; var t = e[IDX[lang]]; if (t == null || t === '') return null;
    return fill(t, core.match(NUM));
  }
  var cache = new Map(), hold = 0; // hold > 0: 사용자가 쓴 글(스케치 문자)은 번역하지 않음
  function tr(s) {
    if (hold || lang === 'ko' || !s || !HANGUL.test(s)) return s;
    var c = cache.get(s); if (c !== undefined) return c;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2], out = look(core);
    if (out == null) {
      if (!RE) buildRE();
      out = RE ? core.replace(RE, function (mm) { var r = look(mm); return r == null ? mm : r; }) : core;
    }
    out = out.replace(/(\d)\s?개/g, function (x, d) { return d + (lang === 'ja' ? '個' : lang === 'zh' ? '个' : ''); }); // 남은 '숫자+개'
    out = m[1] + out + m[3];
    if (cache.size > 20000) cache.clear(); cache.set(s, out);
    return out;
  }
  // ---- 문서 글자
  var origT = new WeakMap(), origA = new WeakMap();
  function skip(el) { return !el || el.closest('script,style,textarea,[translate="no"]'); }
  function doText(n) {
    var v = n.nodeValue, o = origT.get(n);
    if (!o || v !== o.t) { if (!HANGUL.test(v)) { origT.delete(n); return; } if (skip(n.parentElement)) return; o = { s: v }; }
    o.t = space(n, tr(o.s)); origT.set(n, o); if (v !== o.t) n.nodeValue = o.t;
  }
  // 영어는 굵은 글씨 등 옆 낱말과 띄어 씀 (한국어는 조사가 붙어 있어 공백이 없음)
  var INL = /^(B|STRONG|EM|I|SPAN|KBD|CODE|A)$/;
  function space(n, t) {
    if (lang !== 'en') return t;
    var p = n.previousSibling, q = n.nextSibling;
    if (p && p.nodeType === 1 && INL.test(p.tagName) && /^[A-Za-z0-9(]/.test(t)) t = ' ' + t;
    if (q && q.nodeType === 1 && INL.test(q.tagName) && /[A-Za-z0-9,]$/.test(t)) t = t + ' ';
    return t;
  }
  function doAttr(el, a) {
    var v = el.getAttribute(a); if (v == null) return;
    var m = origA.get(el); if (!m) { m = {}; origA.set(el, m); }
    var o = m[a];
    if (!o || v !== o.t) { if (!HANGUL.test(v)) { delete m[a]; return; } if (el.closest('[translate="no"]')) return; o = m[a] = { s: v }; }
    o.t = tr(o.s); if (v !== o.t) el.setAttribute(a, o.t);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (root.matches('script,style,textarea')) return; for (var i = 0; i < ATTRS.length; i++) if (root.hasAttribute(ATTRS[i])) doAttr(root, ATTRS[i]); }
    var w = document.createTreeWalker(root, 5 /* element|text */, null), n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else { for (var j = 0; j < ATTRS.length; j++) if (n.hasAttribute(ATTRS[j])) doAttr(n, ATTRS[j]); }
    }
  }
  var mo = new MutationObserver(function (list) {
    if (lang === 'ko') return;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === 'childList') for (var k = 0; k < m.addedNodes.length; k++) walk(m.addedNodes[k]);
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
    }
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // ---- 캔버스 글자 · 알림 창
  var P = CanvasRenderingContext2D.prototype;
  ['fillText', 'strokeText', 'measureText'].forEach(function (k) { var f = P[k]; P[k] = function (t) { var a = Array.prototype.slice.call(arguments); a[0] = tr(String(t)); return f.apply(this, a); }; });
  ['alert', 'confirm', 'prompt'].forEach(function (k) { var f = window[k]; if (!f) return; window[k] = function (m) { var a = Array.prototype.slice.call(arguments); if (a.length) a[0] = tr(String(m)); return f.apply(window, a); }; });
  // 내보내는 파일 (CSV·SVG·DXF)의 표 머리글·주석
  function trData(text, fname) {
    if (lang === 'ko' || !text) return text;
    if (/\.svg$/i.test(fname || '') || /^\s*<svg/.test(text)) return text.replace(/>([^<]*[가-힣][^<]*)</g, function (m, t) { return '>' + tr(t) + '<'; });
    if (/\.(csv|dxf|txt)$/i.test(fname || '')) return text.split('\n').map(function (l) { return HANGUL.test(l) ? tr(l) : l; }).join('\n');
    return text;
  }
  // ---- 언어 고르기
  function setLang(l) {
    if (l !== 'ko' && IDX[l] === undefined) return;
    lang = l; cache.clear();
    try { localStorage.setItem(KEY, l); } catch (e) {}
    document.documentElement.lang = l === 'zh' ? 'zh-CN' : l;
    // 이미 바뀐 글자를 원래 한국어 기준으로 다시 번역
    var w = document.createTreeWalker(document.documentElement, 5, null), n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { var o = origT.get(n); if (o) { o.t = space(n, tr(o.s)); n.nodeValue = o.t; } else if (lang !== 'ko') doText(n); }
      else { var m = origA.get(n); if (m) for (var a in m) { m[a].t = tr(m[a].s); n.setAttribute(a, m[a].t); } if (lang !== 'ko') for (var j = 0; j < ATTRS.length; j++) if (n.hasAttribute(ATTRS[j])) doAttr(n, ATTRS[j]); }
    }
    document.querySelectorAll('select.lang-sel').forEach(function (s) { s.value = l; });
    window.dispatchEvent(new CustomEvent('draftline:lang', { detail: l }));
    window.dispatchEvent(new Event('resize'));
  }
  function mountPicker() {
    var head = document.querySelector('header'); if (!head || head.querySelector('.lang-sel')) return;
    var wrap = document.createElement('label'); wrap.className = 'lang-pick'; wrap.setAttribute('translate', 'no'); wrap.title = 'Language / 언어';
    wrap.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M2.5 10h15M10 2.5c2.2 2.4 2.2 12.6 0 15M10 2.5c-2.2 2.4-2.2 12.6 0 15"/></svg>';
    var s = document.createElement('select'); s.className = 'lang-sel'; s.setAttribute('aria-label', 'Language');
    LANGS.forEach(function (x) { var o = document.createElement('option'); o.value = x[0]; o.textContent = x[1]; s.appendChild(o); });
    s.value = lang; s.addEventListener('change', function () { setLang(s.value); });
    wrap.appendChild(s);
    var last = head.lastElementChild; head.insertBefore(wrap, last);
  }
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  function start() { mountPicker(); if (lang !== 'ko') walk(document.documentElement); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.DLi18n = { raw: function (f) { hold++; try { return f(); } finally { hold--; } }, tr: tr, trData: trData, setLang: setLang, get lang() { return lang; }, langs: LANGS };
})();
