// 문서 읽어주기 화면 (2026-12-30 사용자 요청): #/board/<주소>?read=<파일 이름>
// 문서를 iframe에 띄우고 바깥에서 읽는 문단을 표시·스크롤한다. 규칙은 js/read-aloud.js
// 보안: sandbox에는 allow-same-origin만 준다. allow-scripts를 함께 주지 않는다 (문서 속 스크립트가 로그인 정보에 닿지 않게)
import {
  READ_RATES, createSpeaker, extractUnits, loadPosition, loadRate, loadVoices, needsScript, pickKoreanVoice, readerLink, savePosition, saveRate,
} from './read-aloud.js';
import { createFolds, ensureFoldStyle, targetsOf } from './read-folds.js';

export const READABLE_KINDS = ['html', 'markdown', 'text'];

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const synthOf = () => (globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance ? globalThis.speechSynthesis : null);
const NO_SPEECH = '이 기기(브라우저)는 읽어 주기를 지원하지 않아요. 다른 브라우저에서 열어 주세요.';
const NO_VOICE = '이 기기에 한국어 목소리가 없어요. 소리가 안 나면 기기 설정의 "텍스트 음성 변환"에서 한국어를 설치해 주세요.';
const NO_LOCAL_VOICE = '이 기기 안에 든 한국어 목소리를 찾지 못했어요. 다른 목소리를 쓰면 이 비공개 문서의 글이 음성 회사 서버로 보내질 수 있어요.';

// 읽는 문단 표시 (문서 안에 넣는 모양). 문서의 바탕색을 지우지 않고 위에 옅게 덧칠한다
const MARK_STYLE = `
.jb-reading, tr.jb-reading > * { background-image: linear-gradient(rgba(255, 200, 0, .28), rgba(255, 200, 0, .28)) !important; }
.jb-reading { outline: 2px solid rgba(235, 150, 0, .75) !important; outline-offset: 1px; border-radius: 3px; }
a, button, summary, [role="tab"] { cursor: pointer; }`;

let active = null; // 열려 있는 읽기 화면

// 단추를 누른 그 순간에 부른다: 첫 소리는 누른 동작 안에서 시작해야 하는 기기가 있다
export function unlockSpeech() {
  const synth = synthOf();
  if (!synth) return;
  synth.cancel();
  synth.speak(new globalThis.SpeechSynthesisUtterance(' '));
}

export function closeReader() {
  if (!active) return;
  const state = active;
  active = null;
  state.cleanup();
}

// srcdoc으로 그리는 문서(마크다운·텍스트)의 틀
export function readerSrcdoc(bodyHtml) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
body { margin: 0; padding: 16px; font: 16px/1.75 -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; color: #22304a; background: #fff; word-break: break-word; }
body > * { max-width: 860px; margin-left: auto; margin-right: auto; }
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; display: block; overflow-x: auto; }
th, td { border: 1px solid #c9d4e1; padding: 4px 8px; }
pre { white-space: pre-wrap; background: #f4f6f9; padding: 8px; }
</style></head><body>${bodyHtml}</body></html>`;
}

// load(): { src, open: { href, same } } 또는 { srcdoc } (실패하면 Error를 던진다)
// localOnly: 비공개 문서. 기기 안 목소리(localService)로만 읽고, 없으면 읽기 전에 알리고 사용자가 고른다
export function openReader({ host, title, docKey, load, onClose, onLink = () => false, localOnly = false }) {
  closeReader();
  const synth = synthOf();
  host.innerHTML = `
    <div class="reader" role="dialog" aria-modal="true" aria-label="문서 읽어 주기">
      <div class="reader-head">
        <strong class="reader-title">${esc(title)}</strong>
        <select class="reader-toc" id="read-toc" aria-label="목차" hidden></select>
      </div>
      <p class="reader-note" id="read-note" role="status" hidden></p>
      <div class="reader-note" id="read-voice" role="alert" hidden>
        <p>${NO_LOCAL_VOICE}</p>
        <button class="btn btn-small" type="button" id="read-voice-ok">그래도 읽기</button>
        <button class="btn btn-small btn-primary" type="button" id="read-voice-no">읽지 않기</button>
      </div>
      <div class="reader-stage">
        <p class="reader-loading" id="read-loading">문서를 불러오는 중…</p>
        <iframe class="reader-frame" id="read-frame" title="${esc(title)}" sandbox="allow-same-origin"></iframe>
        <button class="btn reader-back" type="button" id="read-follow" hidden>↓ 읽는 곳으로</button>
        <button class="btn reader-back reader-return" type="button" id="read-return" hidden>↩ 누르기 전 자리로</button>
      </div>
      <div class="reader-bar">
        <button class="btn" type="button" id="read-prev" aria-label="이전 문단" title="이전 문단" disabled>⏮</button>
        <button class="btn btn-primary reader-play" type="button" id="read-play" aria-label="재생" disabled>▶</button>
        <button class="btn" type="button" id="read-next" aria-label="다음 문단" title="다음 문단" disabled>⏭</button>
        <span class="reader-count" id="read-count" aria-live="off"></span>
        <select class="reader-rate" id="read-rate" aria-label="읽는 속도">${READ_RATES.map((r) => `<option value="${r}">${r}배</option>`).join('')}</select>
        <button class="btn" type="button" id="read-close">✕ 닫기</button>
      </div>
    </div>`;
  const $ = (id) => host.querySelector(`#${id}`);
  const frame = $('read-frame');
  const note = $('read-note');
  const say = (text) => { note.textContent = text; note.hidden = !text; };
  let speaker = null;
  let units = [];
  let marked = null;
  let folds = null;
  let shown = null; // 지금 그려 읽고 있는 문서
  let open = null; // 여기서 못 읽을 때 원래 문서를 여는 주소
  let returnTo = null; // 문서 안 링크를 누르기 전에 읽던 문단
  let poll = null;
  let recheck = null;
  let follow = true;
  let autoUntil = 0; // 이때까지의 스크롤은 화면이 옮긴 것
  let wake = null;
  let dead = false;
  let auto = true; // 열자마자 읽기. 그 전에 단추를 누르면 누른 대로
  let allowed = !localOnly; // 소리를 내도 되는 목소리를 골랐는지
  let choose = null; // "그래도 읽기"를 눌렀을 때

  document.documentElement.classList.add('reader-on');

  const holdScreen = async (on) => {
    try {
      if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') {
        wake = await navigator.wakeLock.request('screen');
        wake.addEventListener('release', () => { wake = null; });
        if (dead || !speaker?.playing) { wake?.release(); wake = null; }
      } else if (!on && wake) { const w = wake; wake = null; await w.release(); }
    } catch { wake = null; /* 화면 꺼짐 방지가 없는 기기 */ }
  };

  const setFollow = (value) => { follow = value; $('read-follow').hidden = value || !units.length; };
  const scrollToMarked = () => {
    if (!marked) return;
    autoUntil = Date.now() + 1200;
    const screen = frame.clientHeight || 600;
    const box = marked.getBoundingClientRect();
    // 가까우면 부드럽게, 목차 건너뛰기처럼 멀면 바로 간다
    marked.scrollIntoView({ block: box.height > screen * 0.8 ? 'start' : 'center', behavior: Math.abs(box.top) > screen * 3 ? 'instant' : 'smooth' });
  };
  // 접힌 곳을 연 뒤 그림이 늦게 들어와 밀리면 한 번 더 맞춘다
  const checkPlace = () => {
    clearTimeout(recheck);
    recheck = setTimeout(() => {
      if (dead || !follow || !marked?.getClientRects().length) return;
      const box = marked.getBoundingClientRect();
      if (box.top < 0 || box.top > (frame.clientHeight || 600) * 0.85) scrollToMarked();
    }, 900);
  };
  const mark = (index) => {
    const el = units[index]?.el ?? null;
    if (el !== marked) {
      marked?.classList.remove('jb-reading');
      marked = el;
      marked?.classList.add('jb-reading');
    }
    // 접힌 부분·탭은 읽을 차례가 되면 연다
    folds?.reveal(el);
    if (follow) { scrollToMarked(); checkPlace(); }
  };
  const onChange = ({ index, playing }) => {
    mark(index);
    const play = $('read-play');
    play.textContent = playing ? '❚❚' : '▶';
    play.setAttribute('aria-label', playing ? '일시정지' : '재생');
    $('read-count').textContent = `${index + 1} / ${units.length}`;
    savePosition(docKey, index, units.length);
    holdScreen(playing);
  };

  const onVisible = () => {
    if (document.visibilityState !== 'visible' || !speaker?.playing) return;
    speaker.restart(); // 화면이 꺼졌다 켜지면 멈춰 있을 수 있어 그 문장부터 다시
    holdScreen(true);
  };
  const onLeave = () => speaker?.stop();
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pagehide', onLeave);
  document.addEventListener('keydown', onKey);

  const state = {
    cleanup() {
      dead = true;
      clearInterval(poll);
      clearTimeout(recheck);
      speaker?.stop();
      synth?.cancel();
      holdScreen(false);
      document.documentElement.classList.remove('reader-on');
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('keydown', onKey);
    },
  };
  active = state;

  $('read-close').addEventListener('click', () => onClose());
  $('read-rate').value = String(loadRate());

  const ready = () => {
    const doc = frame.contentDocument; // 다른 주소로 넘어간 문서는 null
    if (!doc?.body) { $('read-loading').textContent = '이 문서는 여기서 읽을 수 없어요.'; $('read-loading').hidden = false; return; }
    speaker?.stop();
    shown = doc;
    clearInterval(poll);
    ensureFoldStyle(doc);
    const styleTag = doc.createElement('style');
    styleTag.textContent = MARK_STYLE;
    (doc.head ?? doc.documentElement).appendChild(styleTag);
    folds = createFolds(doc);
    units = extractUnits(doc, folds.panels);
    if (needsScript(doc, units)) {
      units = [];
      frame.hidden = true; // "확인하는 중…"에서 멈춘 화면이 오류처럼 보이지 않게
      $('read-loading').hidden = false;
      $('read-loading').innerHTML = `<p>이 문서는 로그인·스크립트로 내용을 받아 오는 문서라 읽어 줄 수 없어요.</p>${open ? `<a class="btn" id="read-open" href="${esc(open.href)}"${open.same ? '' : ' target="_blank" rel="noopener noreferrer"'}>문서 열기</a>` : ''}`;
      return;
    }
    marked = null;
    $('read-loading').hidden = units.length > 0;
    if (!units.length) { $('read-loading').textContent = '읽을 글자를 찾지 못했어요. 스크립트가 있어야 내용이 보이는 문서일 수 있어요.'; return; }
    speaker = createSpeaker({
      synth, Utterance: globalThis.SpeechSynthesisUtterance, texts: units.map((u) => u.text),
      index: loadPosition(docKey, units.length), rate: Number($('read-rate').value), onChange,
      onError: (reason) => say(reason === 'not-allowed' ? '▶를 눌러 읽기를 시작해 주세요.' : '소리를 내지 못했어요. 한국어 목소리와 기기 소리를 확인하고 ▶를 다시 눌러 주세요.'),
    });
    for (const id of ['read-prev', 'read-play', 'read-next']) $(id).disabled = false;
    const toc = $('read-toc');
    const heads = units.map((u, i) => ({ ...u, i })).filter((u) => u.heading);
    toc.innerHTML = `<option value="" hidden>목차</option><option value="0">처음부터</option>${heads.map((h) => `<option value="${h.i}">${esc(h.text.slice(0, 40))}</option>`).join('')}`;
    toc.hidden = false;

    // 문단을 누르면 거기서부터, 링크를 누르면 그곳으로 (문서 안 = 그 자리, 다른 문서 = 읽기 화면, 바깥 = 새 창)
    const first = new Map();
    units.forEach((u, i) => { if (!first.has(u.el)) first.set(u.el, i); });
    const readFrom = (i) => { folds.forget(); setFollow(true); speaker.jump(i); if (allowed && !speaker.playing) speaker.play(); };
    const openLink = (link) => {
      const docsBase = new URL('Docs/', document.baseURI).href;
      const to = readerLink(link.getAttribute('href'), doc.URL === 'about:srcdoc' ? document.baseURI : doc.URL, docsBase);
      if (!to) return;
      if (to.type === 'anchor') {
        const spot = doc.getElementById(to.id) ?? doc.getElementsByName(to.id)[0];
        const i = spot ? unitIn(spot) : -1;
        if (i < 0) return;
        const from = speaker.index;
        readFrom(i);
        returnTo = from;
        $('read-return').hidden = false;
        return;
      }
      if (to.type === 'doc' && onLink(to)) return;
      if (!to.url) return;
      speaker.pause();
      window.open(to.url, '_blank', 'noopener,noreferrer');
      say('새 창에서 열었어요. 바깥 사이트는 읽어 줄 수 없어요. ▶를 누르면 이어 읽어요.');
    };
    // 그 덩어리의 첫 문단 (없으면 그 뒤의 첫 문단)
    const unitIn = (box) => units.findIndex((u) => box.contains(u.el) || box.compareDocumentPosition(u.el) & 4);
    doc.addEventListener('click', (e) => {
      const link = e.target.closest?.('a, area');
      if (link) e.preventDefault();
      if (String(doc.getSelection?.() ?? '')) return;
      // 접기 제목: 접는 것은 접기만, 펴는 것은 거기서부터 읽는다
      const summary = e.target.closest?.('summary');
      if (summary && !link && summary.parentElement?.open) { folds.userClosed(summary.parentElement); return; }
      // 탭·접기 단추 (스크립트를 실행하지 않으므로 여기서 연다)
      const control = e.target.closest?.('button, [role="button"], [role="tab"], a, [aria-controls], [data-target], [data-bs-target]');
      const targets = control ? targetsOf(control).filter((t) => folds.panels.has(t)) : [];
      if (targets.length) {
        const tab = control.getAttribute('role') === 'tab' || Boolean(control.closest('[role="tablist"], nav'));
        if (!tab && targets.every((t) => folds.isOpen(t))) { targets.forEach((t) => folds.close(t)); return; }
        folds.forget();
        targets.forEach((t) => folds.open(t));
        const i = unitIn(targets[0]);
        if (i >= 0) readFrom(i);
        return;
      }
      if (link) { openLink(link); return; }
      for (let el = e.target; el; el = el.parentElement) {
        if (first.has(el)) { readFrom(first.get(el)); return; }
      }
    });
    // 손으로 옮기면 자동 스크롤을 멈춘다
    const manual = () => { autoUntil = 0; setFollow(false); };
    doc.addEventListener('wheel', manual, { passive: true });
    doc.addEventListener('touchmove', manual, { passive: true });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') onKey(e); else if (/^(Arrow|Page|Home|End| )/.test(e.key)) manual(); });
    doc.addEventListener('scroll', () => { if (Date.now() > autoUntil) setFollow(false); else autoUntil = Math.max(autoUntil, Date.now() + 200); }, { passive: true, capture: true });

    onChange({ index: speaker.index, playing: false });
    if (!synth) { say(NO_SPEECH); return; }
    if (localOnly) $('read-play').disabled = true;
    // 목록이 늦게 오는 기기가 있어 목소리를 고른 뒤 시작한다 (첫 소리는 unlockSpeech가 누른 동작 안에서 이미 냈다)
    loadVoices(synth).then((voices) => {
      if (dead) return;
      const voice = pickKoreanVoice(localOnly ? [...voices].filter((v) => v.localService === true) : voices);
      if (localOnly && !voice) {
        $('read-voice').hidden = false;
        choose = () => {
          $('read-voice').hidden = true;
          allowed = true;
          const any = pickKoreanVoice(synth.getVoices());
          if (any) speaker.setVoice(any);
          $('read-play').disabled = false;
          speaker.play();
        };
        return;
      }
      allowed = true;
      $('read-play').disabled = false;
      if (voice) speaker.setVoice(voice); else say(NO_VOICE);
      if (speaker.playing) speaker.restart(); else if (auto) speaker.play();
    });
  };

  $('read-voice-ok').addEventListener('click', () => choose?.());
  $('read-voice-no').addEventListener('click', () => onClose());
  $('read-play').addEventListener('click', () => {
    if (!synth) { say(NO_SPEECH); return; }
    if (!allowed) return;
    if (!speaker?.playing) { folds?.forget(); folds?.reveal(marked); }
    if (note.textContent !== NO_VOICE) say('');
    auto = false;
    setFollow(true);
    speaker.toggle();
    scrollToMarked();
  });
  const go = () => { folds?.forget(); setFollow(true); $('read-return').hidden = true; };
  $('read-return').addEventListener('click', () => { const i = returnTo; go(); speaker.jump(i); });
  $('read-prev').addEventListener('click', () => { go(); speaker.prev(); });
  $('read-next').addEventListener('click', () => { go(); speaker.next(); });
  $('read-follow').addEventListener('click', () => { go(); folds?.reveal(marked); scrollToMarked(); });
  $('read-toc').addEventListener('change', (e) => { go(); speaker.jump(Number(e.target.value)); e.target.value = ''; });
  $('read-rate').addEventListener('change', (e) => { const r = Number(e.target.value); saveRate(r); speaker?.setRate(r); });
  if (!synth) say(NO_SPEECH);

  Promise.resolve().then(load).then((source) => {
    if (dead) return;
    open = source.open ?? null;
    // 그림·글꼴을 다 받기를 기다리지 않고, 글과 모양(CSS)이 준비되면 시작한다
    frame.addEventListener('load', () => {
      if (dead) return;
      if (shown && frame.contentDocument === shown) { if (follow) scrollToMarked(); return; }
      ready();
    });
    if (source.src) frame.src = source.src; else frame.srcdoc = source.srcdoc;
    const since = Date.now();
    poll = setInterval(() => {
      const doc = frame.contentDocument;
      if (dead || !doc?.body || doc.URL === 'about:blank' || doc.readyState === 'loading') return;
      const waiting = [...doc.querySelectorAll('link[rel~="stylesheet"]')].some((l) => !l.sheet && !l.disabled);
      if (waiting && Date.now() - since < 4000) return;
      ready();
    }, 100);
  }).catch((err) => {
    if (dead) return;
    $('read-loading').textContent = `⚠ ${err?.message ?? err}`;
  });
}
