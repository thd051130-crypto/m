// 새 카드 묶음을 content/ 에 넣기 (AI가 만든 결과를 검사·중복제거 후 추가)
//   node tools/gen/import.js 파일.tsv [--dry]
// 토큰 절약용 한 줄 형식 (탭 또는 | 구분, 키 이름 없음):
//   카테고리slug  이모지  제목  요약  본문  더알아보기  태그(쉼표)  상위카드제목(없으면 비움)
// .jsonl 도 받습니다: {"cat":"economy","emoji":..,"title":..,"summary":..,"body":..,"more":..,"tags":[..],"parent":"상위 제목"}
const fs = require('fs');
const { loadCategories, loadCards, saveCards, nextId, similarity, norm } = require('../../scripts/lib');
const { lint } = require('./lint');

const file = process.argv[2];
const DRY = process.argv.includes('--dry');
if (!file) { console.error('사용법: node tools/gen/import.js 파일.tsv [--dry]'); process.exit(1); }

const cats = loadCategories();
const catBy = new Map(cats.flatMap((c) => [[c.slug, c], [c.name, c]]));
const cards = loadCards();

const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
  if (l.trim().startsWith('{')) return JSON.parse(l);
  const [cat, emoji, title, summary, body, more, tags, parent] = (l.includes('\t') ? l.split('\t') : l.split('|')).map((x) => x.trim());
  return { cat, emoji, title, summary, body, more, tags: (tags || '').split(',').map((t) => t.trim()).filter(Boolean), parent: (parent || '').trim() };
});

const added = [], skipped = [];
for (const r of rows) {
  const c = catBy.get(r.cat);
  if (!c) { skipped.push(`없는 카테고리 '${r.cat}': ${r.title}`); continue; }
  const card = { id: '', cat: c.name, emoji: (r.emoji || '').trim(), title: (r.title || '').trim(), summary: (r.summary || '').trim(),
    body: (r.body || '').trim(), more: (r.more || '').trim(), tags: r.tags || [], status: 'new' };
  const problems = lint(card).filter((p) => p.level === 'error');
  if (problems.length) { skipped.push(`형식 오류(${problems.map((p) => p.msg).join(', ')}): ${card.title}`); continue; }
  // 같은 카테고리에서 제목이 거의 같은 카드가 있으면 건너뜀 (AI 토큰 0, 로컬 비교)
  const same = cards.find((x) => x.cat === c.name && (norm(x.title) === norm(card.title) || similarity(x.title, card.title) >= 0.75));
  if (same) { skipped.push(`중복(${same.id} '${same.title}'): ${card.title}`); continue; }
  if (r.parent) {
    const p = cards.find((x) => x.cat === c.name && norm(x.title) === norm(r.parent));
    if (p) card.parent = p.id; else skipped.push(`(경고) 상위 카드 못 찾음 '${r.parent}' → 연결 없이 추가: ${card.title}`);
  }
  card.id = nextId(cards);
  cards.push(card);
  added.push(card);
}

if (!DRY) saveCards(cards);
console.log(`${DRY ? '[미리보기] ' : ''}추가 ${added.length}개, 건너뜀 ${skipped.filter((s) => !s.startsWith('(경고)')).length}개 → 전체 ${cards.length}개`);
if (skipped.length) console.log(skipped.slice(0, 40).map((s) => '  - ' + s).join('\n'));
if (!DRY && added.length) console.log('다음: node scripts/build.js && node tools/gen/review.js');
