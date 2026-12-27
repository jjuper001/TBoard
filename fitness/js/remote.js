// 실제 저장소: Supabase (표·함수는 요청서 R0040). 건강 값과 키를 브라우저 저장소에 남기지 않는다
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { empty } from './model.js';
import { addDays, kstDay } from './rules/dates.js';
import { BUCKET, readFile, merge } from './archive.js';
import { zoneFloors } from './rules/coach.js';
let client;
// 게시판과 같은 설정이라 같은 주소에서는 게시판 로그인을 함께 쓴다 (storageKey를 바꾸지 않는다)
export const sb = () => (client ??= window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { detectSessionInUrl: false } }) : null);
export async function session() { const r = await sb()?.auth.getSession(); return r?.data?.session ?? null; }
export async function login(email, password) {
  const { error } = await sb().auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid/i.test(error.message) ? '아이디나 비밀번호가 맞지 않아요.' : '로그인하지 못했어요. 연결을 확인해 주세요.');
}
const ok = (r) => {
  if (!r.error) return r.data;
  const none = ['42P01', 'PGRST205', 'PGRST202'].includes(r.error.code);
  throw Object.assign(new Error(none ? '아직 저장할 곳이 준비되지 않았어요.' : '저장하거나 읽지 못했어요. 연결을 확인하고 다시 해 주세요.'), { kind: none ? 'no_tables' : 'db' });
};
/** 지난 기록을 어디까지 받았는지(표의 past 칸). 서버가 아직 옛것이면 null → 화면에 줄이 없다 */
export function pastOf(p, until, now) {
  if (p?.v !== 1) return null;
  const all = ['summary', 'weight', 'activities', 'sleep', 'hrv', 'vo2'], at = all.map((k) => p.at?.[k]);
  return { done: p.base === true, all: p.done === true, oldest: p.oldest ?? null, error: p.error ?? null, going: !!until && Date.parse(until) > now, miss: [...new Set((p.miss ?? []).map((m) => m[0]))],
    to: all.every((k, i) => at[i] || (k === 'activities' && p.first === '')) ? at.filter(Boolean).sort().pop() : null };
}
const num = (v) => (v == null ? null : Number(v));
export function remoteStore(userId) {
  const S = empty(), T = (t) => sb().from(t), up = async (t, row, on) => ok(await T(t).upsert({ ...row, user_id: userId, updated_at: new Date().toISOString() }, on ? { onConflict: on } : undefined));
  async function all(t, col, from) { // 1000줄씩 끊어 받는다
    const out = [];
    for (let i = 0; ; i += 1000) { const d = ok(await T(t).select('*').gte(col, from).order(col).range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
  }
  /** 비공개 버킷의 압축 JSON: 내 폴더의 해마다 두 파일. 하나라도 못 읽으면 ok: false로 화면에 알린다 */
  async function archive() {
    const b = sb().storage.from(BUCKET), out = { days: [], acts: [], ok: true };
    await Promise.all([['days', 'app/days'], ['acts', 'app/activities']].map(async ([k, dir]) => {
      const l = await b.list(`${userId}/${dir}`, { limit: 100 }); if (l.error) { out.ok = false; return; }
      await Promise.all(l.data.map(async (f) => { try { const r = await b.download(`${userId}/${dir}/${f.name}`, { cacheNonce: crypto.randomUUID() }, { cache: 'no-store' }); if (r.error) throw r.error; out[k].push(...await readFile(r.data)); } catch { out.ok = false; } }));
    }));
    return out;
  }
  /** Garmin이 준 나머지 칸(raw/종류/해/해-달). 달마다 한 번만 읽고 화면이 열려 있는 동안만 기억한다. 있는 파일만 받는다 */
  const seen = new Map(), once = (k, f) => { if (!seen.has(k)) seen.set(k, f().catch((e) => { seen.delete(k); throw e; })); return seen.get(k); };
  const raw = (kind, ym) => once(`${kind}/${ym}`, async () => {
    const b = sb().storage.from(BUCKET), dir = `${userId}/raw/${kind}/${ym.slice(0, 4)}`, names = await once(dir, async () => { const l = await b.list(dir, { limit: 100 }); if (l.error) throw l.error; return l.data.map((x) => x.name); });
    if (!names.includes(`${ym}.json.gz`)) return [];
    const r = await b.download(`${dir}/${ym}.json.gz`, { cacheNonce: crypto.randomUUID() }, { cache: 'no-store' }); if (r.error) throw r.error; return readFile(r.data, true);
  });
  /** 심박 구간 설정은 28일마다 한 번 온다. 못 읽어도 다른 화면은 그대로 */
  async function loadZones() { const d = kstDay(Date.now()); try { const l = (await Promise.all([0, 31, 62].map((n) => raw('zones', addDays(d.slice(0, 8) + '15', -n).slice(0, 7))))).flat().sort((x, y) => (x.day < y.day ? 1 : -1)); S.zones = zoneFloors(l[0]); } catch { S.zones = null; } }
  async function loadGarmin() {
    seen.clear(); S.raw = {}; S.rawFail = false;
    const from = addDays(kstDay(Date.now()), -400); // 새 서버에서는 DB에 최근 31일만 있다. 옛 서버면 400일이 온다
    const [n, a, g] = await Promise.all([all('thealth_garmin_days', 'day', from), all('thealth_activities', 'day', from), T('thealth_garmin_state').select('*').maybeSingle().then(ok)]);
    const old = g?.past?.v === 1 ? await archive() : { days: [], acts: [], ok: true }, days = merge(old.days, n, (x) => x.day), acts = merge(old.acts, a, (x) => x.garmin_id ?? x.id);
    S.nights = Object.fromEntries(days.map((x) => [x.day, { sleepMin: x.sleep_min, sleepScore: x.sleep_score, bed: x.bed_min, wake: x.wake_min, hrv: x.hrv, rhr: x.rhr, vo2: x.vo2max, weight: num(x.weight_kg), steps: x.steps, stress: x.stress, battery: x.battery, kcal: x.kcal }]));
    S.acts = acts.map((x) => ({ id: x.garmin_id ?? x.id, day: x.day, start: x.start_min, sport: x.sport, km: num(x.km), min: num(x.min), hr: x.hr, climb: x.climb_m }));
    S.garmin = g ? { connected: g.connected, last4: g.last4, expiresOn: g.expires_on, lastOkAt: g.last_ok_at ? Date.parse(g.last_ok_at) : null, lastError: g.last_error, seen: g.seen ?? {}, past: pastOf(g.past, g.past_until, Date.now()), oldFail: !old.ok } : null;
    if (S.garmin?.past) await loadZones();
  }
  return {
    sample: false, now: () => Date.now(), raw,
    async load() {
      const from = addDays(kstDay(Date.now()), -400);
      const [st, card, days, meals, plans, months, can] = await Promise.all([
        T('thealth_settings').select('data').maybeSingle().then(ok), T('thealth_health_card').select('*').maybeSingle().then(ok), all('thealth_days', 'day', from), all('thealth_meals', 'day', addDays(from, 340)), all('thealth_plans', 'day', from), all('thealth_months', 'month', from), sb().rpc('thealth_garmin_can').then(ok), loadGarmin(),
      ]);
      S.settings = st?.data ?? {}; S.canGarmin = can === true;
      S.card = card ? { heart: card.heart, metabolic: card.metabolic, foodAvoid: card.food_avoid, meds: card.meds, injuries: card.injuries, checked: card.checked } : null;
      S.days = Object.fromEntries(days.map((d) => [d.day, { ...d.data, weight: num(d.weight_kg) ?? undefined }]));
      S.meals = meals.map((m) => ({ id: m.id, day: m.day, slot: m.slot, source: m.source, data: m.data }));
      S.weeks = Object.fromEntries(plans.filter((p) => p.kind === 'week').map((p) => [p.day, p.data]));
      S.months = Object.fromEntries(months.map((m) => [m.month, m.data]));
      return S;
    },
    putSettings: () => up('thealth_settings', { data: S.settings }),
    putCard: () => { const c = S.card; return up('thealth_health_card', { heart: c.heart, metabolic: c.metabolic, food_avoid: c.foodAvoid, meds: c.meds, injuries: c.injuries, checked: c.checked === true }); },
    putDay: (day) => { const { weight, ...data } = S.days[day]; return up('thealth_days', { day, data, weight_kg: weight ?? null }); },
    addMeal: async (m) => { const d = ok(await T('thealth_meals').insert({ ...m, user_id: userId }).select('id').single()); return { id: d.id, ...m }; },
    delMeal: async (id) => ok(await T('thealth_meals').delete().eq('id', id)),
    putWeek: (monday) => up('thealth_plans', { kind: 'week', day: monday, data: S.weeks[monday] }),
    putAdvice: (day, data) => up('thealth_plans', { kind: 'advice', day, data }),
    putMonth: (month) => up('thealth_months', { month, data: S.months[month] }),
    async deleteAll() { if (S.garmin) await this.garmin('disconnect', { wipe: true }); ok( /* 파일은 서버 함수만 지울 수 있어 먼저 부른다 */ await sb().rpc('thealth_delete_all')); Object.assign(S, empty(), { canGarmin: S.canGarmin }); },
    /** 키는 이 요청 본문으로만 나간다. 저장·기록하지 않는다 */
    async garmin(action, body = {}) {
      const s = await session(); if (!s) throw new Error('로그인이 끝났어요. 다시 로그인해 주세요.');
      let res, j = {};
      try { res = await fetch(`${SUPABASE_URL}/functions/v1/thealth-garmin`, { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body, files: true }) }); j = await res.json(); } catch { throw new Error('서버에 닿지 못했어요. 연결을 확인해 주세요.'); }
      if (!res.ok) { if (j.kind) await loadGarmin().catch(() => {}); throw Object.assign(new Error(j.error || '서버에서 처리하지 못했어요.'), { kind: j.kind }); }
      await loadGarmin();
      return j;
    },
  };
}
