// 콘텐츠(content/*.jsonl) → 앱이 필요한 만큼만 불러가는 작은 조각(data/)으로 나누기
//   node scripts/build.js          빌드
//   node scripts/build.js --check  검사만 (빌드 결과가 최신인지도 확인, CI용)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadCategories, loadCards, idNum, keywords } = require('./lib');

const PER_DAY = 100;   // 하루에 보여줄 카드 수
const PAGE = 60;       // 카테고리 목록 한 페이지
const BUCKET = 50;     // 카드 본문 묶음 크기
const OUT = path.join(ROOT, 'data');
const CHECK = process.argv.includes('--check');

const cats = loadCategories();
const cards = loadCards();
const catIdx = new Map(cats.map((c, i) => [c.name, i]));
const byId = new Map();

// ---- 검사 ----
const errors = [];
const warns = [];
for (const it of cards) {
  for (const k of ['id', 'cat', 'emoji', 'title', 'summary', 'body', 'more']) {
    if (!it[k] || typeof it[k] !== 'string') errors.push(`${it.id || '?'}: '${k}' 비어 있음`);
  }
  if (!/^d\d+$/.test(it.id)) errors.push(`${it.id}: id 형식은 d+숫자`);
  if (byId.has(it.id)) errors.push(`${it.id}: id 중복`);
  byId.set(it.id, it);
  if (!catIdx.has(it.cat)) errors.push(`${it.id}: 없는 카테고리 '${it.cat}'`);
  if (it.tags && !Array.isArray(it.tags)) errors.push(`${it.id}: tags는 배열`);
  if ((it.body || '').length > 600) warns.push(`${it.id}: 본문이 깁니다(${it.body.length}자)`);
}
const titleSeen = new Map();
for (const it of cards) {
  if (it.parent && !byId.has(it.parent)) errors.push(`${it.id}: 없는 상위 카드 '${it.parent}'`);
  const key = it.title.replace(/\s/g, '');
  if (titleSeen.has(key)) warns.push(`${it.id}: 제목이 ${titleSeen.get(key)}와 같음`);
  titleSeen.set(key, it.id);
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

// ---- 연결: 상위/세부/관련 ----
const children = new Map();
for (const it of cards) if (it.parent) (children.get(it.parent) || children.set(it.parent, []).get(it.parent)).push(it.id);

const kw = new Map(); // id -> Map(keyword -> weight)
const posting = new Map();
for (const it of cards) {
  const m = new Map();
  for (const w of keywords(it.summary)) m.set(w, 1);
  for (const w of keywords(it.title)) m.set(w, 2);
  for (const t of it.tags || []) m.set(String(t).toLowerCase(), 3);
  kw.set(it.id, m);
  for (const w of m.keys()) (posting.get(w) || posting.set(w, []).get(w)).push(it.id);
}
const MAX_DF = Math.max(30, cards.length * 0.02); // 너무 흔한 단어는 연결에서 제외
function related(it) {
  const score = new Map();
  for (const [w, wt] of kw.get(it.id)) {
    const ids = posting.get(w);
    if (ids.length > MAX_DF) continue;
    for (const o of ids) if (o !== it.id) score.set(o, (score.get(o) || 0) + wt * kw.get(o).get(w));
  }
  const skip = new Set([it.parent, ...(children.get(it.id) || [])]);
  return [...score]
    .filter(([o]) => !skip.has(o))
    .map(([o, s]) => [o, s + (byId.get(o).cat === it.cat ? 1 : 0)])
    .sort((a, b) => b[1] - a[1] || idNum(a[0]) - idNum(b[0]))
    .slice(0, 4)
    .map(([o]) => o);
}

// ---- 조각 만들기 ----
const ref = (id) => [id, byId.get(id).title];
const entry = (it) => [it.id, catIdx.get(it.cat), it.emoji, it.title, it.summary];
const files = new Map(); // 상대경로 -> 내용
const put = (p, obj) => files.set(p, JSON.stringify(obj));

const hash = (s) => crypto.createHash('md5').update(s).digest('hex');
const ordered = [...cards].sort((a, b) => idNum(a.id) - idNum(b.id));

// 날짜별 100개: id 해시 순서로 섞어서 나눔 → 매일 다른 분야가 섞여 나오고 한 바퀴 돌 때까지 중복 없음
const shuffled = [...ordered].sort((a, b) => (hash('day' + a.id) < hash('day' + b.id) ? -1 : 1));
const days = Math.max(1, Math.ceil(shuffled.length / PER_DAY));
for (let d = 0; d < days; d++) put(`day/${d}.json`, shuffled.slice(d * PER_DAY, (d + 1) * PER_DAY).map(entry));

const catMeta = cats.map((c, i) => {
  const list = ordered.filter((it) => it.cat === c.name);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  for (let p = 0; p < pages; p++) put(`cat/${c.slug}/${p}.json`, list.slice(p * PAGE, (p + 1) * PAGE).map(entry));
  return { name: c.name, emoji: c.emoji, slug: c.slug, count: list.length, pages };
});

const buckets = new Map();
for (const it of ordered) {
  const b = Math.floor(idNum(it.id) / BUCKET);
  if (!buckets.has(b)) buckets.set(b, {});
  buckets.get(b)[it.id] = {
    c: catIdx.get(it.cat), e: it.emoji, t: it.title, s: it.summary, b: it.body, m: it.more,
    st: it.status || 'new',
    p: it.parent ? ref(it.parent) : null,
    k: (children.get(it.id) || []).map(ref),
    r: related(it).map(ref),
    g: it.tags || [],
  };
}
for (const [b, obj] of buckets) put(`card/${b}.json`, obj);

put('search.json', ordered.map((it) => [...entry(it), (it.tags || []).join(' ')]));

const v = hash([...files].map(([k, x]) => k + x).join('')).slice(0, 10);
put('meta.json', { v, total: cards.length, perDay: PER_DAY, days, page: PAGE, bucket: BUCKET, cats: catMeta });

// ---- 쓰기 / 비교 ----
function existing(dir, base = '') {
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base + f.name;
    if (f.isDirectory()) for (const [k, x] of existing(path.join(dir, f.name), rel + '/')) out.set(k, x);
    else out.set(rel, fs.readFileSync(path.join(dir, f.name), 'utf8'));
  }
  return out;
}
const before = existing(OUT);
const stale = [...files].filter(([k, x]) => before.get(k) !== x).map(([k]) => k)
  .concat([...before.keys()].filter((k) => !files.has(k)));

if (CHECK) {
  if (stale.length) { console.error(`data/가 최신이 아닙니다 (${stale.length}개 파일). node scripts/build.js 를 실행하세요.`); process.exit(1); }
} else {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const [k, x] of files) {
    fs.mkdirSync(path.dirname(path.join(OUT, k)), { recursive: true });
    fs.writeFileSync(path.join(OUT, k), x);
  }
}
const kb = (n) => (n / 1024).toFixed(1) + 'KB';
const size = (p) => Buffer.byteLength(files.get(p));
if (warns.length) console.warn(`경고 ${warns.length}건:\n` + warns.slice(0, 20).join('\n'));
console.log(`OK — 카드 ${cards.length}개, 카테고리 ${cats.length}개, ${days}일치, 파일 ${files.size}개` +
  ` | 첫 화면 ${kb(size('meta.json') + size('day/0.json'))}, 검색 인덱스 ${kb(size('search.json'))}` +
  (CHECK ? ' (검사만)' : ''));
