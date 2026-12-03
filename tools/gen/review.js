// 검수 대기열 만들기 (토큰 0): 위험 점수가 높은 카드부터 사람/AI가 확인하도록 정렬
//   node tools/gen/review.js            요약 출력 + tools/gen/work/review-queue.tsv 저장
//   node tools/gen/review.js --sample 50  무작위 표본 50개 (사람 눈 검수용)
//   node tools/gen/review.js --set d123 verified|flagged|fixed|ai-checked   상태 바꾸기
const fs = require('fs');
const path = require('path');
const { loadCards, saveCards } = require('../../scripts/lib');
const { lint, risk } = require('./lint');

const args = process.argv.slice(2);
const cards = loadCards();

if (args[0] === '--set') {
  const [, id, st] = args;
  const c = cards.find((x) => x.id === id);
  if (!c) { console.error('없는 id'); process.exit(1); }
  c.status = st;
  saveCards(cards);
  console.log(`${id} → ${st}`);
  process.exit(0);
}

const WORK = path.join(__dirname, 'work');
fs.mkdirSync(WORK, { recursive: true });
const count = {};
for (const c of cards) count[c.status || 'new'] = (count[c.status || 'new'] || 0) + 1;
console.log('상태별:', Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', '));

if (args[0] === '--sample') {
  const n = +args[1] || 50;
  const pick = [...cards].sort(() => Math.random() - 0.5).slice(0, n);
  const f = path.join(WORK, 'sample.md');
  fs.writeFileSync(f, pick.map((c) => `### ${c.id} ${c.title}\n${c.summary}\n\n${c.body}\n\n${c.more}\n\n- [ ] 맞음  - [ ] 틀림: \n`).join('\n'));
  console.log(`표본 ${pick.length}개 → ${f}`);
  process.exit(0);
}

const queue = cards.filter((c) => c.status !== 'verified')
  .map((c) => ({ c, r: risk(c), why: lint(c).map((p) => p.msg).join('; ') }))
  .sort((a, b) => b.r - a.r);
fs.writeFileSync(path.join(WORK, 'review-queue.tsv'), 'id\trisk\tstatus\ttitle\twhy\n' +
  queue.map(({ c, r, why }) => `${c.id}\t${r}\t${c.status || 'new'}\t${c.title}\t${why}`).join('\n') + '\n');
const hi = queue.filter((q) => q.r >= 3).length;
console.log(`검수 대기 ${queue.length}개 (위험 3점 이상 ${hi}개) → tools/gen/work/review-queue.tsv`);
queue.slice(0, 10).forEach(({ c, r, why }) => console.log(`  ${c.id} [${r}] ${c.title} — ${why}`));
