// 공용: 콘텐츠 읽기/쓰기 (content/*.jsonl = 원본, data/ = 앱이 읽는 빌드 결과)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CONTENT = path.join(ROOT, 'content');

function loadCategories() {
  return JSON.parse(fs.readFileSync(path.join(CONTENT, 'categories.json'), 'utf8'));
}

function loadCards() {
  const cards = [];
  for (const c of loadCategories()) {
    const file = path.join(CONTENT, `${c.slug}.jsonl`);
    if (!fs.existsSync(file)) continue;
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      try { cards.push(JSON.parse(line)); } catch (e) { throw new Error(`${c.slug}.jsonl ${i + 1}행 JSON 오류: ${e.message}`); }
    });
  }
  return cards;
}

// 카테고리별 파일로 다시 저장 (id 순서 유지)
function saveCards(cards) {
  const cats = loadCategories();
  for (const c of cats) {
    const rows = cards.filter((x) => x.cat === c.name).sort((a, b) => idNum(a.id) - idNum(b.id));
    fs.writeFileSync(path.join(CONTENT, `${c.slug}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
  }
}

const idNum = (id) => parseInt(String(id).replace(/\D/g, ''), 10);
const nextId = (cards) => 'd' + String(Math.max(0, ...cards.map((c) => idNum(c.id))) + 1).padStart(3, '0');

// 제목 정규화 + 비슷한 제목 판별 (AI 없이 로컬에서 중복 제거)
const norm = (s) => String(s).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
function bigrams(s) {
  const n = norm(s);
  const set = new Set();
  for (let i = 0; i < n.length - 1; i++) set.add(n.slice(i, i + 2));
  return set;
}
function similarity(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return norm(a) === norm(b) ? 1 : 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

// 아주 단순한 한국어 키워드 추출 (조사 떼기) — 관련 카드 연결용
const JOSA = /(으로|에서|에게|까지|부터|처럼|보다|은|는|이|가|을|를|의|에|도|로|와|과|란|이란|일까|할까|까)$/;
const STOP = new Set(['왜', '어떻게', '무엇', '이유', '정말', '우리', '있는', '하는', '되는', '것', '수', '더', '그', '이런', '저런']);
function keywords(text) {
  return [...new Set(String(text).split(/[\s\p{P}\p{S}]+/u)
    .map((w) => w.replace(JOSA, ''))
    .filter((w) => w.length >= 2 && !STOP.has(w)))];
}

module.exports = { ROOT, CONTENT, loadCategories, loadCards, saveCards, idNum, nextId, norm, similarity, keywords };
