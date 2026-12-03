// 버튼 자동 점검: 화면의 모든 버튼을 실제로 눌러보고 오류가 없는지 확인합니다.
//   npm test               (데스크톱 + 휴대폰 크기 동시에, 약 10초)
//   npm test -- --headed   (브라우저 창을 띄워서 눈으로 보기)
// 실패하면 tests/output/ 에 스크린샷이 남습니다.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { start } = require('../scripts/serve');

const OUT = path.join(__dirname, 'output');
const results = [];

// 데스크톱·휴대폰을 동시에 돌리므로 화면별로 결과를 모아 두었다가 끝나고 한 번에 출력
async function run(browser, base, label, ctxOpts) {
  const log = [`\n[${label}]`];
  const check = (name, ok, detail = '', ms) => {
    results.push({ view: label, name, ok, detail, ms });
    log.push(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ' — ' + detail : ''}${ms != null ? ` (${(ms / 1000).toFixed(1)}초)` : ''}`);
  };
  const step = async (page, name, fn) => {
    const t = Date.now();
    try { await fn(); check(name, true, '', Date.now() - t); } catch (e) {
      check(name, false, e.message.split('\n')[0], Date.now() - t);
      fs.mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: path.join(OUT, `${label}-${name.replace(/[^\w가-힣]+/g, '_')}.png`) }).catch(() => {});
    }
  };
  const ctx = await browser.newContext({ ...ctxOpts, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => errors.push('요청 실패 ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

  const cards = page.locator('#contentGrid .card');
  const modal = page.locator('#modal');
  const meta = await (await fetch(base + 'data/meta.json')).json();

  await step(page, '첫 화면 로딩 + 오늘의 카드', async () => {
    await page.goto(base);
    await page.waitForSelector('body[data-ready="1"]');
    await cards.first().waitFor();
    const n = await cards.count();
    if (n !== Math.min(meta.perDay, n) || n === 0) throw new Error(`카드 ${n}개`);
  });

  await step(page, '카테고리 버튼 전부', async () => {
    const btns = page.locator('#categories .cat');
    const total = await btns.count();
    if (total !== meta.cats.length + 1) throw new Error(`버튼 ${total}개`);
    for (let i = 0; i < total; i++) {
      await btns.nth(i).click();
      const name = await btns.nth(i).getAttribute('data-cat');
      await page.waitForFunction(([i, n]) => document.querySelectorAll('#categories .cat')[i].classList.contains('active') &&
        (i === 0 || document.querySelector('#listTitle').textContent.includes(n)), [i, name]);
      await cards.first().waitFor();
      if (i > 0) {
        const tag = await cards.first().locator('.tag').textContent();
        if (tag !== name) throw new Error(`${name} 눌렀는데 ${tag} 카드가 나옴`);
      }
    }
  });

  await step(page, '더 보기 버튼(카테고리 페이지)', async () => {
    const big = meta.cats.find((c) => c.pages > 1);
    if (!big) return; // 카드가 적으면 해당 없음
    await page.click(`#categories .cat[data-cat="${big.name}"]`);
    await cards.first().waitFor();
    const before = await cards.count();
    await page.click('#moreBtn');
    await page.waitForFunction((b) => document.querySelectorAll('#contentGrid .card').length > b, before);
  });

  await step(page, '이전/다음 100개 버튼', async () => {
    await page.click('#allView');
    await page.locator('#dayNav').waitFor();
    const label = await page.textContent('#dayLabel');
    await page.click('#nextDay');
    await page.waitForFunction((l) => document.querySelector('#dayLabel').textContent !== l, label);
    await cards.first().waitFor();
    await page.click('#prevDay');
    await page.waitForFunction((l) => document.querySelector('#dayLabel').textContent === l, label);
  });

  await step(page, '카드 열기 → 모달 → 닫기(✕)', async () => {
    await cards.first().click();
    await page.locator('#modal.show h2').waitFor();
    await page.click('#closeModal');
    await page.locator('#modal.show').waitFor({ state: 'detached' }).catch(() => {});
    if (await modal.evaluate((m) => m.classList.contains('show'))) throw new Error('안 닫힘');
  });

  await step(page, '카드 키보드(Enter) 열기 + Esc 닫기', async () => {
    await cards.first().focus();
    await page.keyboard.press('Enter');
    await page.locator('#modal.show h2').waitFor();
    await page.keyboard.press('Escape');
    if (await modal.evaluate((m) => m.classList.contains('show'))) throw new Error('Esc로 안 닫힘');
  });

  await step(page, '바깥 클릭으로 닫기', async () => {
    await cards.first().click();
    await page.locator('#modal.show h2').waitFor();
    await page.mouse.click(5, 5);
    if (await modal.evaluate((m) => m.classList.contains('show'))) throw new Error('안 닫힘');
  });

  await step(page, '카드 하트(저장) 토글', async () => {
    const heart = cards.first().locator('.save');
    const before = await page.textContent('#savedCount');
    await heart.click();
    if ((await heart.textContent()) !== '♥') throw new Error('♥로 안 바뀜');
    if (await modal.evaluate((m) => m.classList.contains('show'))) throw new Error('하트 누르면 모달이 열리면 안 됨');
    if ((await page.textContent('#savedCount')) === before) throw new Error('저장 개수 그대로');
  });

  await step(page, '저장한 글 보기', async () => {
    await page.click('#savedView');
    await page.waitForFunction(() => document.querySelector('#listTitle').textContent === '저장한 콘텐츠');
    if ((await cards.count()) !== 1) throw new Error(`저장 목록 ${await cards.count()}개`);
    await cards.first().locator('.save').click();
    await page.waitForFunction(() => document.querySelectorAll('#contentGrid .card').length === 0);
  });

  await step(page, '모달 저장 버튼 + 연결 칩 + 뒤로', async () => {
    await page.click('#allView');
    await cards.first().click();
    await page.locator('#modal.show h2').waitFor();
    await page.click('#modalSave');
    await page.waitForFunction(() => document.querySelector('#modalSave').textContent.includes('저장됨'));
    await page.click('#modalSave');
    await page.waitForFunction(() => document.querySelector('#modalSave').textContent.includes('저장하기'));
    const first = await page.textContent('#modal h2');
    const chip = page.locator('#modalContent [data-open]').first();
    if (await chip.count()) {
      await chip.click();
      await page.waitForFunction((t) => document.querySelector('#modal h2').textContent !== t, first);
      await page.click('#modalBack');
      await page.waitForFunction((t) => document.querySelector('#modal h2').textContent === t, first);
    }
    const href = await page.getAttribute('#modalReport', 'href');
    if (!href || !href.includes('issues/new')) throw new Error('신고 링크 없음');
    await page.click('#closeModal');
  });

  await step(page, '모든 연결 칩이 열리는지(첫 화면 카드 10장)', async () => {
    const ids = await cards.evaluateAll((els) => els.slice(0, 10).map((e) => e.dataset.id));
    let opened = 0;
    for (const id of ids) {
      // 페이지 새로 읽지 않고 주소 #id 만 바꿔 열기 (공유 링크 경로도 함께 점검, 테스트 시간 단축)
      await page.evaluate((id) => { location.hash = id; }, id);
      await page.locator(`#modal.show #modalContent[data-id="${id}"]`).waitFor();
      const targets = await page.locator('#modalContent [data-open]').evaluateAll((els) => els.map((e) => e.dataset.open));
      for (const t of targets) {
        await page.click(`#modalContent [data-open="${t}"] >> nth=0`);
        await page.locator(`#modalContent[data-id="${t}"]`).waitFor();
        opened++;
        await page.click('#modalBack');
        await page.locator(`#modalContent[data-id="${id}"]`).waitFor();
      }
    }
    check(`  └ 칩 ${opened}개 눌러봄`, true);
  });

  await step(page, '검색 버튼 + Enter', async () => {
    await page.goto(base);
    await page.waitForSelector('body[data-ready="1"]');
    const sample = await cards.first().locator('h3').textContent();
    const word = sample.split(/\s+/)[0];
    await page.fill('#searchInput', word);
    await page.click('#searchBtn');
    await page.waitForFunction(() => document.querySelector('#listTitle').textContent.includes('검색 결과'));
    if (!(await cards.count())) throw new Error(`'${word}' 결과 0개`);
    await page.fill('#searchInput', '없는단어xyz');
    await page.press('#searchInput', 'Enter');
    await page.locator('#contentGrid .empty').waitFor();
  });

  await step(page, '무작위 발견', async () => {
    await page.click('#randomCard');
    await page.locator('#modal.show h2').waitFor();
    await page.keyboard.press('Escape');
  });

  await step(page, '로고(첫 화면으로)', async () => {
    await page.click('#categories .cat >> nth=2');
    await page.click('#homeLink');
    await page.waitForFunction(() => document.querySelector('#listTitle').textContent.includes('발견'));
    if (await page.locator('#searchInput').inputValue()) throw new Error('검색어가 안 지워짐');
  });

  await step(page, '전체 콘텐츠 버튼', async () => {
    await page.click('#categories .cat >> nth=3');
    await page.click('#allView');
    await page.locator('#dayNav:not(.hidden)').waitFor();
  });

  await step(page, '가로 스크롤 없음', async () => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw new Error(`${over}px 넘침`);
  });

  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
  return log;
}

(async () => {
  const server = await start(0);
  const base = `http://localhost:${server.address().port}/`;
  const opts = { headless: !process.argv.includes('--headed') };
  if (process.env.PW_CHROMIUM) opts.executablePath = process.env.PW_CHROMIUM;
  const browser = await chromium.launch(opts);
  const t0 = Date.now();
  try {
    const logs = await Promise.all([
      run(browser, base, 'desktop', { viewport: { width: 1280, height: 900 } }),
      run(browser, base, 'mobile', { ...devices['Pixel 7'] })
    ]);
    logs.flat().forEach((l) => console.log(l));
  } finally {
    await browser.close();
    server.close();
  }
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${fail.length ? '실패' : '통과'}: ${results.length - fail.length}/${results.length} (${((Date.now() - t0) / 1000).toFixed(1)}초)`);
  if (fail.length) { fail.forEach((f) => console.log(`  ✗ [${f.view}] ${f.name} ${f.detail}`)); process.exit(1); }
})();
