// 오늘의 발견 — 화면 로직.
// 콘텐츠는 data/ 의 작은 JSON 조각을 "필요할 때만" 불러옵니다 (scripts/build.js 가 content/ 에서 생성).
//   meta.json        카테고리·개수 (항상)
//   day/N.json       오늘의 100개 목록
//   cat/<slug>/P.json 카테고리 목록 페이지
//   card/B.json      카드 본문 50개 묶음 (카드를 열 때)
//   search.json      검색 인덱스 (처음 검색할 때 한 번)
(function () {
  const ALL = '전체';
  const STORE_KEY = 'discoverSavedIds';
  const LEGACY_KEY = 'discoverSaved'; // 예전 단일 파일 버전(배열 인덱스 기반)
  const EPOCH = Date.UTC(2026, 0, 1);
  const SHOW = 60; // 검색·저장 목록 한 번에 보여줄 수
  const STATUS = { new: '검수 전', 'ai-checked': 'AI 검수', fixed: 'AI 수정됨', flagged: '확인 필요', verified: '사람 확인' };
  const REPORT_URL = 'https://github.com/thd051130-crypto/m/issues/new';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const idNum = (id) => parseInt(String(id).replace(/\D/g, ''), 10);

  let meta = null;
  const cache = new Map();
  function load(p) {
    if (!cache.has(p)) {
      cache.set(p, fetch(`data/${p}?v=${meta.v}`).then((r) => { if (!r.ok) throw new Error(p); return r.json(); })
        .catch((e) => { cache.delete(p); throw e; }));
    }
    return cache.get(p);
  }
  const loadCard = (id) => load(`card/${Math.floor(idNum(id) / meta.bucket)}.json`).then((b) => b[id]);
  const toEntry = (id, c) => [id, c.c, c.e, c.t, c.s];

  // ---- 북마크 (localStorage, 실패해도 앱은 동작) ----
  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return new Set(JSON.parse(raw));
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const ids = JSON.parse(legacy).map((i) => 'd' + String(i + 1).padStart(3, '0'));
        localStorage.setItem(STORE_KEY, JSON.stringify(ids));
        return new Set(ids);
      }
    } catch (e) { /* 저장소 사용 불가 */ }
    return new Set();
  }
  const saved = loadSaved();
  function toggleSave(id) {
    saved.has(id) ? saved.delete(id) : saved.add(id);
    try { localStorage.setItem(STORE_KEY, JSON.stringify([...saved])); } catch (e) { /* 무시 */ }
    $('savedCount').textContent = saved.size;
  }

  // ---- 상태 ----
  // mode: today | cat | search | saved
  const state = { mode: 'today', category: ALL, query: '', day: 0, page: 0, shown: SHOW };
  let list = [];   // 현재 목록 entry: [id, catIdx, emoji, title, summary]
  let seq = 0;     // 늦게 도착한 응답 무시용
  const todayIndex = () => ((Math.floor((Date.now() - EPOCH) / 864e5) % meta.days) + meta.days) % meta.days;

  // ---- 렌더링 ----
  function drawCats() {
    const all = [{ name: ALL, emoji: '🌐' }, ...meta.cats];
    $('categories').innerHTML = all
      .map((c) => `<button class="cat ${state.category === c.name && (state.mode === 'cat' || (c.name === ALL && state.mode === 'today')) ? 'active' : ''}" data-cat="${esc(c.name)}">${c.emoji} ${esc(c.name)}${c.count != null ? ` <small>${c.count}</small>` : ''}</button>`)
      .join('');
  }

  function cardHtml(e) {
    const [id, ci, emoji, title, summary] = e;
    const on = saved.has(id);
    return `<article class="card" data-id="${id}" tabindex="0">
      <div class="cardtop"><span class="tag">${esc(meta.cats[ci].name)}</span><span class="emoji">${emoji}</span></div>
      <h3>${esc(title)}</h3><p>${esc(summary)}</p>
      <div class="cardfoot"><span>약 2분 읽기</span><button class="save ${on ? 'saved' : ''}" data-save="${id}" aria-label="${on ? '저장 취소' : '저장'}">${on ? '♥' : '♡'}</button></div>
    </article>`;
  }

  function drawList(title, sub, items, moreLabel) {
    $('listTitle').textContent = title;
    $('listSub').textContent = sub;
    $('contentGrid').innerHTML = items.length
      ? items.map(cardHtml).join('')
      : '<div class="empty">해당하는 콘텐츠가 없어요.<br>검색어를 바꾸거나 다른 주제를 선택해 보세요.</div>';
    $('moreBtn').textContent = moreLabel || '';
    $('moreBtn').classList.toggle('hidden', !moreLabel);
    $('dayNav').classList.toggle('hidden', state.mode !== 'today');
  }

  function loading() { $('contentGrid').innerHTML = '<div class="empty">불러오는 중…</div>'; }
  function failed() { $('contentGrid').innerHTML = '<div class="empty">불러오지 못했어요. 인터넷 연결을 확인해 주세요.</div>'; }

  async function render() {
    const my = ++seq;
    drawCats();
    $('savedCount').textContent = saved.size;
    try {
      if (state.mode === 'today') {
        const items = await load(`day/${state.day}.json`);
        if (my !== seq) return;
        list = items;
        const isToday = state.day === todayIndex();
        drawList(isToday ? '오늘의 발견 100' : `발견 묶음 ${state.day + 1}`,
          `${state.day + 1} / ${meta.days}번째 묶음 · 하루 ${meta.perDay}개씩, 한 바퀴 돌 때까지 겹치지 않아요`, items);
        $('dayLabel').textContent = `${state.day + 1} / ${meta.days}`;
      } else if (state.mode === 'cat') {
        const c = meta.cats.find((x) => x.name === state.category);
        const pages = await Promise.all([...Array(state.page + 1).keys()].map((p) => load(`cat/${c.slug}/${p}.json`)));
        if (my !== seq) return;
        list = pages.flat();
        drawList(`${c.emoji} ${c.name} 탐험`, `${c.count}개 중 ${list.length}개 · 카드를 눌러 자세히 읽기`, list,
          state.page + 1 < c.pages ? `더 보기 (${c.count - list.length}개 남음)` : '');
      } else if (state.mode === 'search') {
        loading();
        const idx = await load('search.json');
        if (my !== seq) return;
        const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
        list = idx.filter((e) => {
          const hay = (meta.cats[e[1]].name + ' ' + e[3] + ' ' + e[4] + ' ' + e[5]).toLowerCase();
          return words.every((w) => hay.includes(w));
        });
        // 제목에 들어간 결과를 위로
        list.sort((a, b) => words.filter((w) => !b[3].toLowerCase().includes(w)).length - words.filter((w) => !a[3].toLowerCase().includes(w)).length);
        drawList(`‘${state.query}’ 검색 결과`, `${list.length}개 · 제목·요약·태그에서 찾았어요`, list.slice(0, state.shown),
          list.length > state.shown ? `더 보기 (${list.length - state.shown}개 남음)` : '');
      } else if (state.mode === 'saved') {
        const ids = [...saved];
        if (ids.length) loading();
        const cards = await Promise.all(ids.map((id) => loadCard(id).then((c) => c && toEntry(id, c)).catch(() => null)));
        if (my !== seq) return;
        list = cards.filter(Boolean);
        drawList('저장한 콘텐츠', `${list.length}개 · 이 기기 브라우저에 저장됨`, list);
      }
    } catch (e) {
      if (my === seq) failed();
    }
  }

  // ---- 상세 (모달) ----
  const trail = []; // 모달 안에서 따라 들어간 카드 기록 (뒤로 가기용)
  function chips(refs, cls) {
    return refs.map(([id, t]) => `<button class="chip ${cls}" data-open="${id}">${esc(t)}</button>`).join('');
  }
  async function openItem(id, push) {
    let c;
    try { c = await loadCard(id); } catch (e) { c = null; }
    if (!c) return;
    if (!push) trail.length = 0;
    trail.push(id);
    const cat = meta.cats[c.c];
    const on = saved.has(id);
    $('modalContent').innerHTML = `
      ${trail.length > 1 ? '<button class="pillbtn back" id="modalBack">← 이전 카드</button>' : ''}
      <div class="crumb"><span class="tag">${cat.emoji} ${esc(cat.name)}</span>${c.p ? ` › <button class="link" data-open="${c.p[0]}">${esc(c.p[1])}</button>` : ''}</div>
      <div style="font-size:45px;margin:7px 0">${c.e}</div>
      <h2>${esc(c.t)}</h2><p class="lead">${esc(c.s)}</p>
      <div class="body"><p>${esc(c.b)}</p><h4>조금 더 알아보기</h4><p>${esc(c.m)}</p></div>
      ${c.k.length ? `<h4 class="deep">🔎 세부 지식으로 더 깊이 (${c.k.length})</h4><div class="chips">${chips(c.k, 'sub')}</div>` : ''}
      ${c.r.length ? `<h4 class="deep">🔗 연결된 지식</h4><div class="chips">${chips(c.r, 'rel')}</div>` : ''}
      <div class="modalfoot">
        <button class="pillbtn" id="modalSave">${on ? '♥ 저장됨 · 저장 취소' : '♡ 저장하기'}</button>
        <a class="pillbtn" id="modalReport" target="_blank" rel="noopener" href="${REPORT_URL}?title=${encodeURIComponent(`[내용 오류] ${id} ${c.t}`)}&body=${encodeURIComponent(`카드: ${id} ${c.t}\n\n틀린 부분:\n\n올바른 내용(출처가 있으면 함께):\n`)}&labels=content-error">⚑ 틀린 내용 신고</a>
        <span class="status st-${c.st}" title="검수 상태">${STATUS[c.st] || c.st}</span>
      </div>`;
    $('modalContent').dataset.id = id;
    $('modal').classList.add('show');
    $('modalContent').scrollTop = 0;
    $('modal').querySelector('.modalbox').scrollTop = 0;
    $('modalSave').onclick = () => { toggleSave(id); trail.pop(); openItem(id, true); refreshSaves(); };
    if ($('modalBack')) $('modalBack').onclick = () => { trail.pop(); openItem(trail.pop(), true); };
    try { history.replaceState(null, '', '#' + id); } catch (e) { /* 무시 */ }
  }
  function closeModal() {
    $('modal').classList.remove('show');
    trail.length = 0;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
  }
  function refreshSaves() {
    if (state.mode === 'saved') return render();
    document.querySelectorAll('.save').forEach((b) => {
      const on = saved.has(b.dataset.save);
      b.classList.toggle('saved', on);
      b.textContent = on ? '♥' : '♡';
      b.setAttribute('aria-label', on ? '저장 취소' : '저장');
    });
  }

  // ---- 이벤트 ----
  function go(next) {
    Object.assign(state, { mode: 'today', category: ALL, query: '', page: 0, shown: SHOW }, next);
    $('searchInput').value = state.query;
    render();
  }
  $('categories').addEventListener('click', (e) => {
    const b = e.target.closest('.cat');
    if (!b) return;
    const name = b.dataset.cat;
    go(name === ALL ? { day: todayIndex() } : { mode: 'cat', category: name });
  });
  $('contentGrid').addEventListener('click', (e) => {
    const s = e.target.closest('.save');
    if (s) { e.stopPropagation(); toggleSave(s.dataset.save); refreshSaves(); return; }
    const c = e.target.closest('.card');
    if (c) openItem(c.dataset.id);
  });
  $('contentGrid').addEventListener('keydown', (e) => {
    const c = e.target.closest('.card');
    if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openItem(c.dataset.id); }
  });
  $('modalContent').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b) openItem(b.dataset.open, true);
  });
  $('moreBtn').onclick = () => {
    if (state.mode === 'cat') state.page++;
    else state.shown += SHOW;
    render();
  };
  $('prevDay').onclick = () => { state.day = (state.day - 1 + meta.days) % meta.days; render(); };
  $('nextDay').onclick = () => { state.day = (state.day + 1) % meta.days; render(); };

  $('searchBtn').onclick = () => {
    const q = $('searchInput').value.trim();
    q ? go({ mode: 'search', query: q }) : go({ day: todayIndex() });
  };
  $('searchInput').onkeydown = (e) => { if (e.key === 'Enter') $('searchBtn').click(); };
  // 검색창을 누르는 순간 검색 인덱스를 미리 받아 둠 (타이핑하는 동안 다운로드)
  $('searchInput').onfocus = () => { if (meta) load('search.json').catch(() => {}); };
  $('savedView').onclick = () => go({ mode: 'saved' });
  $('allView').onclick = () => go({ day: todayIndex() });
  $('randomCard').onclick = async (e) => {
    e.preventDefault();
    // id가 d1~d(total)로 이어져 있으니 바로 고름 → 요청 1번 (빈 번호면 오늘 목록에서 고름)
    const id = 'd' + String(1 + Math.floor(Math.random() * meta.total)).padStart(3, '0');
    const c = await loadCard(id).catch(() => null);
    if (c) return openItem(id);
    const items = await load(`day/${todayIndex()}.json`);
    openItem(items[Math.floor(Math.random() * items.length)][0]);
  };
  $('homeLink').onclick = (e) => {
    e.preventDefault();
    closeModal();
    go({ day: todayIndex() });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  $('closeModal').onclick = closeModal;
  $('modal').onclick = (e) => { if (e.target === $('modal')) closeModal(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  // 주소 끝 #d123 으로 카드 바로 열기 (공유 링크)
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (meta && /^d\d+$/.test(id) && trail[trail.length - 1] !== id) openItem(id);
  });

  // ---- 시작 ----
  $('dateLabel').textContent = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) + ' · TODAY’S EXPLORATION';
  // index.html <head>에서 미리 시작한 요청을 이어받음 (app.js 다운로드와 동시에 진행 → 첫 화면 왕복 1번 절약)
  (window.metaReq || fetch('data/meta.json', { cache: 'no-cache' }).then((r) => r.json()))
    .then((m) => {
      meta = m;
      $('totalCount').textContent = meta.total.toLocaleString('ko-KR');
      $('categoryCount').textContent = meta.cats.length;
      state.day = todayIndex();
      render();
      const deep = location.hash.slice(1);
      if (/^d\d+$/.test(deep)) openItem(deep);
      document.body.dataset.ready = '1';
    })
    .catch(failed);
})();
