// AI 없이(토큰 0) 하는 1차 검수 규칙. error = 넣지 않음, risk = 사실 확인 우선순위 점수
const HYPE = /(무조건|반드시 (오른|성공|부자)|100% ?(보장|확실)|절대 (안|손해)|기적의|만병통치|완치)/;
const ADVICE = /(사세요|매수하세요|파세요|투자하세요|복용하세요|드세요)/;
const NUM = /\d[\d,.]*\s*(%|퍼센트|배|년|명|km|kg|억|조|만|도|℃|미터|광년|개국|달러|원)/g;
const SUPER = /(최초|최대|최고|가장 (큰|많은|오래된|높은|빠른)|유일한|세계 \d+위)/;
const HEDGE = /(알려져|여겨|추정|라고 합니다|일반적으로|대략|약 )/;

function lint(card) {
  const out = [];
  const e = (msg) => out.push({ level: 'error', msg });
  const w = (msg, risk) => out.push({ level: 'warn', msg, risk });
  if (!card.title || card.title.length < 3 || card.title.length > 40) e('제목 길이 3~40자');
  if (!card.summary || card.summary.length < 8 || card.summary.length > 80) e('요약 길이 8~80자');
  if (!card.body || card.body.length < 60 || card.body.length > 600) e('본문 길이 60~600자');
  if (!card.more || card.more.length < 20 || card.more.length > 400) e('더 알아보기 길이 20~400자');
  if (!card.emoji || card.emoji.length > 8) e('이모지 1개');
  if (card.summary && card.title && card.summary.replace(/\s/g, '') === card.title.replace(/\s/g, '')) e('요약이 제목과 같음');
  const text = `${card.title} ${card.summary} ${card.body} ${card.more}`;
  if (HYPE.test(text)) w('과장 표현', 3);
  if (ADVICE.test(text)) w('직접 권유 표현(투자·건강)', 3);
  const nums = text.match(NUM) || [];
  if (nums.length) w(`숫자 ${nums.length}개 (${nums.slice(0, 3).join(', ')})`, Math.min(4, nums.length));
  if (SUPER.test(text)) w('최상급 주장(최초/최대 등)', 2);
  if (/(경제·돈|생활·건강|법·사회)/.test(card.cat) && !HEDGE.test(text)) w('돈·건강·법 분야인데 단정적 표현', 1);
  return out;
}
const risk = (card) => lint(card).reduce((s, p) => s + (p.risk || 0), 0);
module.exports = { lint, risk };
