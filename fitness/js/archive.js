// 모든 Garmin 기록은 비공개 버킷의 압축 JSON에, 최근 31일은 DB에도 있다. 앱은 둘을 합쳐 쓴다 (사용자 결정 2026-12-26)
export const BUCKET = 'thealth-garmin'; // 시세 자료(ttrading-data)와 다른 버킷
/** 파일 하나 → 줄. {"columns":["day","ref","data"],"rows":[…]} */
export async function readFile(blob, ref = false) {
  const j = JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  return j.rows.map(([day, id, data]) => ({ day, ...(ref ? { ref: id } : {}), ...data }));
}
/** 같은 날·같은 활동은 하나로. 둘 다 있으면 DB 쪽 값을 쓰되, DB가 빈 칸이면 JSON 값을 남긴다 */
export function merge(old, db, key) {
  const m = new Map();
  for (const x of [...old, ...db]) m.set(key(x), { ...m.get(key(x)), ...Object.fromEntries(Object.entries(x).filter(([, v]) => v != null)) });
  return [...m.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
}
