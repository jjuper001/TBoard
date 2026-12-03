// 게시판 상하위 관계(트리) 규칙 — 순수 함수만 (DOM을 쓰지 않는다. 테스트에서도 import)
// DB 변경 R0008 (docs/board-tree/tdba-request.md): tboard_boards.parent_slug, 3단계까지, 순환 불가, 휴지통은 상위·하위 없이 맨 아래
// 서버(트리거 tboard_boards_tree_guard·함수 admin_move_board)와 같은 규칙이어야 한다. 화면은 이 규칙으로 먼저 막고, 서버가 다시 막는다

export const BOARD_MAX_DEPTH = 3; // 1단계(최상위) → 2단계 → 3단계
export const TREE_TRASH = 'trash'; // 휴지통 게시판 주소 (js/api.js의 TRASH_BOARD와 같은 값)

const bySort = (a, b) => (a.slug === TREE_TRASH) - (b.slug === TREE_TRASH) || (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.slug).localeCompare(String(b.slug));

/**
 * 게시판 목록 [{ slug, parent, sort, … }] → 메뉴에 보이는 순서(위에서 아래)로 편 목록 [{ …, parent, depth, childCount }]
 * - 형제끼리는 sort, slug 순. 휴지통은 최상위 맨 아래
 * - 상위가 목록에 없거나(비공개라 안 보임) 규칙에 어긋나면(휴지통 아래, 4단계, 순환) 최상위로 본다 → parent는 null로 돌려준다
 */
export function boardTree(boards) {
  const list = (boards ?? []).map((b) => ({ ...b, parent: b.parent ?? null }));
  const bySlug = new Map(list.map((b) => [b.slug, b]));
  const kids = new Map();
  const roots = [];
  for (const b of list) {
    const p = b.parent && b.parent !== b.slug && b.parent !== TREE_TRASH && b.slug !== TREE_TRASH ? bySlug.get(b.parent) : null;
    if (p) (kids.get(p.slug) ?? kids.set(p.slug, []).get(p.slug)).push(b);
    else roots.push(b);
  }
  const out = [];
  const seen = new Set();
  const later = []; // 4단계가 되는 줄은 최상위로 올린다
  const walk = (b, depth, parent) => {
    if (seen.has(b.slug)) return;
    if (depth > BOARD_MAX_DEPTH) { later.push(b); return; }
    seen.add(b.slug);
    const children = (kids.get(b.slug) ?? []).slice().sort(bySort);
    const row = { ...b, parent, depth, childCount: 0 };
    out.push(row);
    for (const c of children) walk(c, depth + 1, b.slug);
    row.childCount = out.filter((x) => x.parent === b.slug).length;
  };
  for (const r of roots.sort(bySort)) walk(r, 1, null);
  while (later.length) walk(later.shift(), 1, null);
  // 순환에 갇혀 아무 데서도 닿지 못한 줄(서버가 막지만 혹시)은 최상위로
  for (const b of list) if (!seen.has(b.slug)) walk(b, 1, null);
  // 최상위 순서를 다시 맞춘다 (올려 보낸 줄이 휴지통 뒤에 붙지 않게): 휴지통 덩어리를 맨 뒤로
  const trashAt = out.findIndex((x) => x.slug === TREE_TRASH);
  if (trashAt >= 0 && trashAt !== out.length - 1) out.push(...out.splice(trashAt, 1));
  return out;
}

// flat(boardTree 결과)에서 slug와 그 하위 전체(이어진 줄들)의 범위 → { start, end(다음 줄), below(아래로 이어진 단계 수) } 또는 null
function blockOf(flat, slug) {
  const start = flat.findIndex((b) => b.slug === slug);
  if (start < 0) return null;
  let end = start + 1;
  let below = 0;
  while (end < flat.length && flat[end].depth > flat[start].depth) {
    below = Math.max(below, flat[end].depth - flat[start].depth);
    end += 1;
  }
  return { start, end, below };
}

/**
 * 끌어 놓기: slug(와 그 하위)를 뺀 목록에서 index번째 줄 **앞**에 놓을 때 될 수 있는 단계 범위
 * → { min, max } (min ≤ max) 또는 null(그 자리에는 놓을 수 없음)
 * maxDepth: 화면이 허용하는 가장 깊은 단계 (R0008 전 DB에서는 1 = 순서만 바꾸기)
 */
export function dropDepths(flat, slug, index, { maxDepth = BOARD_MAX_DEPTH } = {}) {
  const block = blockOf(flat, slug);
  if (!block || slug === TREE_TRASH) return null;
  const rest = [...flat.slice(0, block.start), ...flat.slice(block.end)];
  if (!Number.isInteger(index) || index < 0 || index > rest.length) return null;
  const prev = rest[index - 1];
  const next = rest[index];
  if (prev?.slug === TREE_TRASH) return null; // 휴지통은 늘 맨 아래
  // 다음 줄보다 얕게 놓으면 다음 줄들이 옮긴 게시판의 하위로 딸려 들어가 버린다 → 다음 줄의 단계가 아래쪽 한계
  const min = next ? next.depth : 1;
  // 앞줄의 하위까지 될 수 있다. 딸린 하위까지 3단계 안에 들어와야 한다
  const max = Math.min(prev ? prev.depth + 1 : 1, BOARD_MAX_DEPTH - block.below, Math.max(1, maxDepth));
  return min <= max ? { min, max } : null;
}

/**
 * 끌어 놓기: (index, depth)에 놓으면 서버에 보낼 값
 * → { parent(상위 주소 또는 null), position(그 상위 아래 몇 번째, 1부터), depth, same(지금 자리와 같음) } 또는 null(놓을 수 없음)
 * depth가 범위를 벗어나면 가장 가까운 단계로 맞춘다
 */
export function dropTarget(flat, slug, index, depth, options = {}) {
  const range = dropDepths(flat, slug, index, options);
  if (!range) return null;
  const block = blockOf(flat, slug);
  const rest = [...flat.slice(0, block.start), ...flat.slice(block.end)];
  const d = Math.min(Math.max(Number(depth) || 1, range.min), range.max);
  let parent = null;
  if (d > 1) {
    for (let i = index - 1; i >= 0; i--) {
      if (rest[i].depth === d - 1) { parent = rest[i].slug; break; }
      if (rest[i].depth < d - 1) return null;
    }
    if (!parent) return null;
  }
  const position = rest.slice(0, index).filter((b) => b.parent === parent && b.depth === d).length + 1;
  const me = flat[block.start];
  const myPosition = flat.slice(0, block.start).filter((b) => b.parent === me.parent && b.depth === me.depth).length + 1;
  return { parent, position, depth: d, same: me.parent === parent && myPosition === position };
}

/**
 * 키보드로 옮기기: dir = 'up'(같은 상위 안에서 앞으로) · 'down'(뒤로) · 'in'(바로 앞 형제의 하위로) · 'out'(한 단계 위로, 상위 바로 뒤에)
 * → { parent, position, depth } 또는 null(더 갈 수 없음)
 */
export function moveStep(flat, slug, dir, { maxDepth = BOARD_MAX_DEPTH } = {}) {
  const block = blockOf(flat, slug);
  if (!block || slug === TREE_TRASH) return null;
  const me = flat[block.start];
  const siblings = flat.filter((b) => b.parent === me.parent && b.depth === me.depth && b.slug !== TREE_TRASH);
  const at = siblings.findIndex((b) => b.slug === slug); // 0부터
  if (dir === 'up') return at > 0 ? { parent: me.parent, position: at, depth: me.depth } : null;
  if (dir === 'down') return at < siblings.length - 1 ? { parent: me.parent, position: at + 2, depth: me.depth } : null;
  if (dir === 'in') {
    const before = siblings[at - 1];
    if (!before || me.depth + 1 + block.below > Math.min(BOARD_MAX_DEPTH, maxDepth)) return null;
    return { parent: before.slug, position: flat.filter((b) => b.parent === before.slug).length + 1, depth: me.depth + 1 };
  }
  if (dir === 'out') {
    const parent = flat.find((b) => b.slug === me.parent);
    if (!parent) return null;
    const uncles = flat.filter((b) => b.parent === parent.parent && b.depth === parent.depth);
    return { parent: parent.parent, position: uncles.findIndex((b) => b.slug === parent.slug) + 2, depth: parent.depth };
  }
  return null;
}

// 어떤 게시판의 상위들 (가까운 상위부터 최상위까지의 주소)
export function ancestorsOf(flat, slug) {
  const out = [];
  let cur = flat.find((b) => b.slug === slug);
  while (cur?.parent && out.length < BOARD_MAX_DEPTH) {
    out.push(cur.parent);
    cur = flat.find((b) => b.slug === cur.parent);
  }
  return out;
}

// 놓을 자리를 사람이 읽는 글로 (끌 때 보이는 안내·화면 읽기 프로그램용)
export function describeTarget(flat, target) {
  if (!target) return '여기에는 놓을 수 없어요';
  const parent = target.parent ? flat.find((b) => b.slug === target.parent) : null;
  return parent ? `‘${parent.name ?? parent.slug}’ 아래 ${target.position}번째 (${target.depth}단계)` : `최상위 ${target.position}번째 (1단계)`;
}
