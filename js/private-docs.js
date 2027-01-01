// 비공개 문서 읽어 주기 (2027-01-01 사용자 요청): #/trading-read (목록), #/trading-read?doc=<id> (읽기)
// Docs/Trading/docs.html은 로그인 뒤 스크립트가 내용을 받아 넣는 껍데기라 읽기 화면이 볼 수 없다
// → 게시판이 로그인한 사람의 토큰으로 같은 비공개 버킷에서 받아, 스크립트를 실행하지 않는 읽기 화면에 띄운다.
// 누가 볼 수 있는지는 서버(Storage 정책)가 정한다. 제목·내용은 어디에도 저장하지 않는다 (읽던 자리는 번호만)
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';
import { arrangeDocBack } from './doc-back.js';
import { openReader } from './read-view.js';

export const PRIVATE_SHELL = 'Trading/docs.html'; // Docs/ 아래 껍데기 문서
export const PRIVATE_ROUTE = 'trading-read';
const BASE = `${SUPABASE_URL}/storage/v1/object/authenticated/ttrading-data/app/docs/`;
const LOGIN_TEXT = '관리자 계정으로 로그인해야 읽을 수 있어요. 게시판(J-Board)과 같은 계정이에요.';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const privateHref = (id) => (id ? `#/${PRIVATE_ROUTE}?doc=${encodeURIComponent(id)}` : `#/${PRIVATE_ROUTE}`);

// 읽던 자리를 기억하는 이름: 문서 이름이 드러나지 않게 번호로 (FNV-1a)
export function privateKey(id) {
  let h = 0x811c9dc5;
  for (const c of String(id)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return `private/${h}`;
}

// 버킷에서 JSON 하나. 실패는 kind: login(권한 없음)·missing·network
export async function fetchPrivate(file, token, fetchFn = globalThis.fetch) {
  const fail = (kind, message) => Object.assign(new Error(message), { kind });
  if (!token) throw fail('login', LOGIN_TEXT);
  let res;
  try { res = await fetchFn(BASE + file, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, cache: 'no-store' }); } catch { throw fail('network', '문서를 받지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  // 버킷은 권한이 없으면 "없다"(400·404)로 답하기도 한다
  if ([400, 401, 403, 404].includes(res.status)) throw fail('login', LOGIN_TEXT);
  if (!res.ok) throw fail('network', `문서를 받지 못했어요 (응답 ${res.status}).`);
  try { return await res.json(); } catch { throw fail('network', '문서를 받다가 끊겼어요. 다시 해 주세요.'); }
}

export async function renderPrivateDocs({ view, params, api, isCurrent, back, fetchFn = globalThis.fetch }) {
  const id = params.get('doc');
  const listHash = privateHref();
  const backButton = back ? `<a class="btn btn-small doc-back" href="${esc(back.href)}">‹ ${esc(back.name)}</a>` : '';
  const head = '<div class="board-head"><h1 class="board-title">비공개 문서 읽기</h1></div>';
  const message = (err) => {
    const login = err.kind === 'login';
    view.innerHTML = `<div class="doc-toolbar">${backButton}</div>${head}
      <div class="empty" role="alert"><p>${esc(err.message)}</p>
      ${login ? `<a class="btn btn-primary" id="private-login" href="#/login?tab=member&next=${encodeURIComponent(location.hash)}">회원 로그인</a>` : '<button class="btn" type="button" id="private-retry">↻ 다시 시도</button>'}</div>`;
    view.querySelector('#private-retry')?.addEventListener('click', () => renderPrivateDocs({ view, params, api, isCurrent, back, fetchFn }));
  };
  view.innerHTML = `<div class="doc-toolbar">${backButton}</div>${head}<p class="empty">불러오는 중…</p>`;
  document.title = '비공개 문서 읽기 - J-Board'; // 문서 제목은 방문 기록에 남기지 않는다
  let docs;
  let token;
  try {
    token = await api.accessToken();
    docs = (await fetchPrivate(`index.json?t=${Date.now()}`, token, fetchFn)).docs ?? [];
  } catch (err) {
    if (isCurrent()) message(err.kind ? err : Object.assign(new Error('문서를 불러오지 못했어요.'), { kind: 'network' }));
    return;
  }
  if (!isCurrent()) return;
  const doc = id ? docs.find((d) => d.id === id) : null;
  if (!doc) {
    view.innerHTML = `<div class="doc-toolbar">${backButton}</div>${head}
      <ul class="post-list docs-list" aria-label="비공개 문서 목록">${docs.map((d) => `
        <li class="post-card doc-card" data-id="${esc(d.id)}">
          <div class="post-card-body">
            <div class="post-card-title"><span class="doc-kind" aria-hidden="true">📄</span><span class="post-title-link">${esc(d.title)}</span></div>
            <div class="post-card-meta"><span>${esc([d.note, d.date].filter(Boolean).join(' · '))}</span></div>
          </div>
          <button class="doc-read" type="button" data-read="${esc(privateHref(d.id))}" aria-label="${esc(d.title)} 읽어 주기">🔊 읽기</button>
        </li>`).join('') || '<li class="post-empty empty">문서가 없어요.</li>'}</ul>`;
    return;
  }
  arrangeDocBack(listHash, () => false);
  openReader({
    host: view,
    title: doc.title,
    docKey: privateKey(doc.id),
    localOnly: true,
    onClose: () => { if (history.state?.docEntry) history.back(); else location.hash = listHash; },
    load: async () => {
      const body = await fetchPrivate(`${encodeURIComponent(doc.id)}.json?v=${encodeURIComponent(doc.sha ?? '')}`, token, fetchFn);
      return { srcdoc: String(body.html ?? '') };
    },
  });
}
