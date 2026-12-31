// 문서 읽어주기의 규칙 (2026-12-30 사용자 요청): 읽을 글자 고르기, 문단 나누기, 재생 상태.
// 소리는 브라우저 기본 음성(speechSynthesis)만 쓴다. 문서 글자를 바깥으로 보내지 않는다.
// 화면은 js/read-view.js. 이 파일은 넘겨받은 문서·음성 객체만 만진다 (시험에서는 jsdom·가짜 음성)

import { ensureFoldStyle, findPanels, openPanel } from './read-folds.js';

export const SPEECH_CHUNK_MAX = 90; // 크롬은 긴 말을 읽다 멈추는 일이 있어 짧게 끊는다
export const READ_RATES = [0.8, 1, 1.2, 1.5, 1.8, 2];
const RATE_KEY = 'jb-read-rate';
const POS_KEY = 'jb-read-pos:';

// 읽지 않는 요소: 코드 덩어리·각주 위첨자·그림·조작 요소·목차 링크 묶음
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'PRE', 'SUP', 'SVG', 'CANVAS', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'NAV', 'IFRAME', 'VIDEO', 'AUDIO', 'OBJECT', 'MATH']);
const HANGUL = /[가-힣]/;
const WORD = /[\p{L}\p{N}]/u;

// 읽을 글자로 다듬기: 주소·각주 번호·그림 글자를 빼고 빈칸을 정리한다
export function cleanSpeechText(text) {
  return String(text ?? '')
    .replace(/(?:https?:\/\/|www\.)[^\s<>()"'[\]]+/gi, ' ')
    .replace(/\[\s*\d{1,4}(?:\s*[,~–-]\s*\d{1,4})*\s*\]/g, ' ')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200B}-\u{200D}]/gu, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.!?])/g, '$1')
    .trim();
}

// 문단 → 짧은 말 묶음. 문장 끝에서 먼저 끊고, 긴 문장은 쉼표·빈칸에서 끊는다 (글자는 빠뜨리지 않는다)
export function splitSpeech(text, max = SPEECH_CHUNK_MAX) {
  const sentences = String(text ?? '').split(/(?<=[.!?。…])\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  const push = () => { if (cur) out.push(cur); cur = ''; };
  for (let s of sentences) {
    while (s.length > max) {
      const head = s.slice(0, max + 1);
      let cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('·'), head.lastIndexOf('; ')) + 1;
      if (cut < max / 2) cut = head.lastIndexOf(' ');
      if (cut <= 0) cut = max;
      push();
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (!s) continue;
    if (cur && cur.length + 1 + s.length > max) push();
    cur = cur ? `${cur} ${s}` : s;
  }
  push();
  return out;
}

// 문서 → 읽을 문단 [{ el, text, heading }]. 글자를 가장 가까운 덩어리 요소(표는 줄)로 묶는다.
// 화면에 숨긴 글자는 빼고, 접힌 <details>와 여닫는 덩어리·탭(js/read-folds.js) 안은 넣는다 (읽을 차례가 되면 화면이 연다)
export function extractUnits(doc, panels = findPanels(doc)) {
  const root = doc?.body;
  if (!root) return [];
  const view = doc.defaultView;
  // visibility로 숨긴 덩어리는 속 글자까지 숨김이 되므로 잠깐 열고 고른 뒤 되돌린다.
  // display로 숨긴 것은 열지 않는다 (화면 배치를 다시 하지 않아 큰 문서도 빠르다)
  const veiled = [...panels].filter((el) => view.getComputedStyle(el).visibility === 'hidden');
  if (veiled.length) ensureFoldStyle(doc);
  const restores = veiled.map(openPanel);
  const styles = new Map();
  const style = (el) => {
    let s = styles.get(el);
    if (!s) { s = view.getComputedStyle(el); styles.set(el, s); }
    return s;
  };
  const skipped = (el) => {
    if (SKIP_TAGS.has(el.tagName.toUpperCase())) return true;
    if (panels.has(el)) return false;
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return true;
    // 인라인 코드는 한글 없는 긴 것만 뺀다 (짧은 이름까지 빼면 문장이 끊긴다)
    if (el.tagName === 'CODE' && !HANGUL.test(el.textContent) && el.textContent.trim().length > 20) return true;
    // [12] 같은 각주 링크
    if (el.tagName === 'A' && /^\s*\[?\d{1,4}\]?\s*$/.test(el.textContent) && (el.getAttribute('href') ?? '').startsWith('#')) return true;
    const s = style(el);
    if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return true;
    // 화면 읽기 전용처럼 눈에는 안 보이게 만든 글자
    return s.position === 'absolute' && (s.width === '1px' || /rect\(0/.test(s.clip ?? ''));
  };
  const inline = (el) => /^(inline|contents|ruby)/.test(style(el).display || 'inline') && !/^(P|LI|DT|DD|H[1-6]|SUMMARY|DIV|TD|TH)$/.test(el.tagName);
  const units = [];
  let block = null;
  let parts = [];
  const flush = () => {
    const text = cleanSpeechText(parts.join(''));
    if (block && WORD.test(text)) units.push({ el: block, text, heading: /^H[1-4]$/.test(block.tagName) || block.tagName === 'SUMMARY' });
    parts = [];
  };
  const walk = (el, owner, row) => {
    for (const node of el.childNodes) {
      if (node.nodeType === 3) {
        if (!node.nodeValue.trim()) { parts.push(' '); continue; }
        if (owner !== block) { flush(); block = owner; }
        parts.push(node.nodeValue);
      } else if (node.nodeType === 1) {
        if (skipped(node)) continue;
        if (node.tagName === 'BR') { parts.push(' '); continue; }
        // 표의 줄은 한 문단: 칸은 쉼표로 잇는다 (표 안의 표가 있는 줄은 보통처럼 나눈다)
        const isRow = !row && node.tagName === 'TR' && !node.querySelector('table');
        if (isRow) {
          flush(); block = node;
          walk(node, node, node);
        } else if (row) {
          if (/^(TD|TH)$/.test(node.tagName) && WORD.test(parts.join(''))) parts.push(', ');
          else if (!inline(node)) parts.push(' ');
          walk(node, owner, row);
        } else {
          walk(node, inline(node) ? owner : node, null);
        }
      }
    }
  };
  walk(root, root, null);
  flush();
  restores.reverse().forEach((restore) => restore());
  return units;
}

// 스크립트가 내용을 만드는 껍데기 문서인가 (로그인·"확인하는 중…"만 있는 문서). 스크립트는 실행하지 않으므로 읽어 줄 수 없다
export function needsScript(doc, units) {
  return Boolean(doc.querySelector('script')) && units.length <= 5 && units.reduce((n, u) => n + u.text.length, 0) < 200;
}

// 읽기 화면에서 누른 링크가 어디인가. docUrl: 그 문서의 주소, docsBase: 이 사이트의 Docs/ 주소
// anchor = 문서 안, doc = 게시판의 다른 문서(읽기 화면에서 이어 연다), web = 새 창, null = 따라가지 않는다
export function readerLink(href, docUrl, docsBase) {
  const raw = String(href ?? '').trim();
  const decode = (v) => { try { return decodeURIComponent(v); } catch { return null; } };
  if (!raw || raw === '#') return null;
  // 마크다운 속 다른 문서 링크는 게시판 주소(#/board/<주소>?file=<파일>)로 바뀌어 있다
  const app = /^#\/board\/([^?]+)\?(?:file|read)=([^&]+)$/.exec(raw);
  if (app) {
    const slug = decode(app[1]);
    const name = decode(app[2]);
    return slug && name ? { type: 'doc', slug, name } : null;
  }
  if (raw.startsWith('#')) return { type: 'anchor', id: decode(raw.slice(1)) ?? raw.slice(1) };
  let url;
  try { url = new URL(raw, docUrl); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const base = new URL(docsBase);
  if (url.origin === base.origin && url.pathname.startsWith(base.pathname)) {
    if (url.hash && url.pathname === new URL(docUrl).pathname) return { type: 'anchor', id: decode(url.hash.slice(1)) };
    const parts = url.pathname.slice(base.pathname.length).split('/').map(decode);
    if (parts.every(Boolean)) {
      const name = parts.pop();
      return { type: 'doc', folder: parts.join('/'), name, url: url.href };
    }
  }
  return { type: 'web', url: url.href };
}

// 한국어 목소리 고르기: ko-KR 우선, 기기 안 목소리 우선. 없으면 null
export function pickKoreanVoice(voices) {
  const ko = [...(voices ?? [])].filter((v) => /^ko([-_]|$)/i.test(v.lang ?? ''));
  const score = (v) => (/^ko[-_]KR/i.test(v.lang) ? 4 : 0) + (v.localService ? 2 : 0) + (v.default ? 1 : 0);
  return ko.sort((a, b) => score(b) - score(a))[0] ?? null;
}

// 목소리 목록은 늦게 올 수 있어 잠깐 기다린다
export function loadVoices(synth, wait = 1500) {
  return new Promise((resolve) => {
    const now = synth.getVoices();
    if (now.length) { resolve(now); return; }
    let timer;
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.('voiceschanged', done);
    timer = setTimeout(done, wait);
  });
}

// 재생 상태. 일시정지는 소리를 끊고, 다시 누르면 읽던 문장부터 읽는다 (안드로이드는 pause()가 잘 안 된다)
// onChange({ index, playing, rate, ended }), onError(이유)
export function createSpeaker({ synth, Utterance, texts, index = 0, rate = 1, onChange = () => {}, onError = () => {} }) {
  let i = Math.min(Math.max(0, index), Math.max(0, texts.length - 1));
  let chunk = 0;
  let playing = false;
  let ended = false;
  let token = 0; // 끊은 말의 뒤늦은 알림을 버린다
  let current = null; // 말이 끝나기 전에 지워지지 않게 붙들어 둔다
  let voice = null;
  const notify = () => onChange({ index: i, playing, rate, ended });
  const halt = () => { token += 1; current = null; synth?.cancel(); };
  const speak = () => {
    const mine = token;
    const chunks = splitSpeech(texts[i]);
    if (chunk >= chunks.length) {
      if (i + 1 >= texts.length) { playing = false; ended = true; chunk = 0; notify(); return; }
      i += 1; chunk = 0; notify(); speak(); return;
    }
    const u = new Utterance(chunks[chunk]);
    u.lang = 'ko-KR';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onend = () => { if (mine !== token) return; chunk += 1; speak(); };
    u.onerror = (e) => {
      if (mine !== token || e?.error === 'interrupted' || e?.error === 'canceled') return;
      playing = false; halt(); notify(); onError(e?.error ?? 'unknown');
    };
    current = u;
    synth.speak(u);
  };
  const start = () => { halt(); if (playing && synth && texts.length) speak(); };
  return {
    get index() { return i; },
    get playing() { return playing; },
    get rate() { return rate; },
    setVoice(v) { voice = v; },
    play() {
      if (!synth || !texts.length) return;
      if (ended) { i = 0; chunk = 0; ended = false; }
      playing = true; start(); notify();
    },
    pause() { playing = false; halt(); notify(); },
    toggle() { if (playing) this.pause(); else this.play(); },
    jump(n) { i = Math.min(Math.max(0, n), Math.max(0, texts.length - 1)); chunk = 0; ended = false; start(); notify(); },
    next() { this.jump(i + 1); },
    prev() { this.jump(i - 1); },
    setRate(r) { rate = r; start(); notify(); },
    restart() { if (playing) start(); },
    stop() { playing = false; halt(); },
  };
}

// 이 기기에 기억: 속도와 문서마다 마지막 문단 (문단 수가 달라졌으면 처음부터)
export function loadRate(storage = globalThis.localStorage) {
  try { const r = Number(storage.getItem(RATE_KEY)); return READ_RATES.includes(r) ? r : 1; } catch { return 1; }
}
export function saveRate(rate, storage = globalThis.localStorage) {
  try { storage.setItem(RATE_KEY, String(rate)); } catch { /* 저장하지 않는다 */ }
}
export function loadPosition(key, total, storage = globalThis.localStorage) {
  try {
    const p = JSON.parse(storage.getItem(POS_KEY + key) ?? 'null');
    return p && p.n === total && p.i > 0 && p.i < total ? p.i : 0;
  } catch { return 0; }
}
export function savePosition(key, i, total, storage = globalThis.localStorage) {
  try {
    if (i > 0 && i < total - 1) storage.setItem(POS_KEY + key, JSON.stringify({ i, n: total }));
    else storage.removeItem(POS_KEY + key);
  } catch { /* 저장하지 않는다 */ }
}
