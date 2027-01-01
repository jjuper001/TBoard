// 본문 속 주소 미리 보기 (2026-12-13 사용자 요청 "글 중간에 주소가 섞여 있는 보통 글도 미리 보기, 유튜브와 같은 방식으로")
// 글 보기 본문의 바깥 주소 링크마다 그 문단 바로 아래에 링크 카드(유튜브 주소면 재생 칸)를 붙인다.
// - 대상: http·https 바깥 주소. 사이트 안 주소(#/…), 글 링크(@), 사진 링크, 이미 카드인 것은 뺀다
// - 같은 주소는 한 번만, 글 하나에 INLINE_LINK_MAX개까지
// - 자리: 목록 줄·표 칸 안이면 그 안 끝, 토글 제목이면 토글 아래, 그 밖에는 주소가 있는 문단(제목 줄) 바로 뒤
// 카드 모양은 부르는 쪽(app.js)이 makeCard·makeYoutube로 만든다 (사이트 글은 카드 쪽에서 textContent로만 넣는다)
import { safeLinkUrl } from './link-post.js';
import { parseYoutube } from './sanitize.js';

export const INLINE_LINK_MAX = 5;

const SKIP = '.link-card, [data-type="post-link"], .jb-image-link, [data-type="youtube"], .inline-link-card';

/** 카드를 붙일 링크 목록 [{ a, url, youtube }] (순서대로, 같은 주소는 한 번, max개까지) */
export function inlineLinkTargets(root, max = INLINE_LINK_MAX) {
  const out = [];
  const seen = new Set();
  if (!root) return out;
  for (const a of root.querySelectorAll('a[href]')) {
    if (out.length >= max) break;
    if (a.closest(SKIP) || a.querySelector('img')) continue;
    const url = safeLinkUrl(a.getAttribute('href') ?? '');
    if (!url) continue;
    const key = url.replace(/#.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    const yt = parseYoutube(url);
    out.push({ a, url, youtube: yt ? yt.id : null });
  }
  return out;
}

/** 링크가 속한 자리 → { parent, after } (after 다음에 넣음. after가 null이면 parent 맨 끝) */
export function inlineLinkSlot(a, root) {
  const inRoot = (el) => el && el !== root && root.contains(el);
  const summary = a.closest('summary');
  if (inRoot(summary) && inRoot(summary.parentElement)) return { parent: summary.parentElement.parentElement, after: summary.parentElement };
  const cell = a.closest('li, td, th');
  // 체크 목록 줄(li > 체크칸 label + 글 div)은 옆으로 나란한 줄이라, li에 붙이면 글이 한 글자 폭으로 눌린다 → 글 칸 안에
  if (inRoot(cell)) return { parent: (cell.tagName === 'LI' && cell.querySelector(':scope > label') && cell.querySelector(':scope > div')) || cell, after: null };
  const block = a.closest('p, h1, h2, h3, h4, h5, h6, pre');
  if (inRoot(block)) return { parent: block.parentElement, after: block };
  let top = a;
  while (top.parentElement && top.parentElement !== root) top = top.parentElement;
  return { parent: root, after: top };
}

/**
 * 본문(root)에 카드를 붙인다. makeCard(url) → 요소, makeYoutube(id) → 요소(없으면 링크 카드로)
 * 돌려주는 값 = 붙인 카드 수
 */
export function addInlineLinkCards(root, { makeCard, makeYoutube = null, max = INLINE_LINK_MAX } = {}) {
  if (!root || typeof makeCard !== 'function') return 0;
  const last = new Map(); // 같은 자리에 여러 개면 앞에 넣은 카드 뒤로 이어서
  let count = 0;
  for (const { a, url, youtube } of inlineLinkTargets(root, max)) {
    const node = (youtube && makeYoutube?.(youtube)) || makeCard(url);
    if (!node) continue;
    node.classList?.add('inline-link-card');
    const { parent, after } = inlineLinkSlot(a, root);
    const key = after ?? parent;
    const prev = last.get(key);
    if (prev) prev.after(node);
    else if (after) after.after(node);
    else parent.append(node);
    last.set(key, node);
    count += 1;
  }
  return count;
}
