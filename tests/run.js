// 성장일지 자동 테스트
// 실행: node tests/run.js            (스크린샷까지: node tests/run.js --shots 폴더)
// 가짜 데이터(tests/fixture.json)를 넣고, 가짜 시계로 날짜를 바꿔 가며 기능을 확인한다.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const http = require('http');
// file://로 열면 Chromium이 새로고침 직전의 localStorage 저장을 가끔 잃는다(실제 사이트에선 안 생김).
// 그래서 작은 내장 서버로 실제 주소처럼 연다. 설치할 것은 없다.
const ROOT = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  let file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); // GitHub Pages처럼 폴더 주소는 index.html
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
let APP = '';
const FIXTURE = fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8');
const KEY = 'heo_taegyu_growth_journal_v4';
const LIVE_KEY = 'heo_taegyu_live_session_v1';
const shotsIdx = process.argv.indexOf('--shots');
const SHOTS = shotsIdx > -1 ? process.argv[shotsIdx + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? '  → ' + detail : ''}`); }
}

// time: 시작 시각, seed: 가짜 데이터를 넣을지
async function openApp(browser, time, { seed = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
  if (seed) {
    await ctx.addInitScript(([k, d]) => {
      if (!localStorage.getItem('__seeded')) { localStorage.setItem(k, d); localStorage.setItem('__seeded', '1'); }
    }, [KEY, FIXTURE]);
  }
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, r => r.abort()); // 글꼴은 테스트에 필요 없음
  await page.clock.install({ time: new Date(time) });
  await page.goto(APP);
  await page.clock.runFor(800);
  return page;
}
const state = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
const mainText = p => p.evaluate(() => document.getElementById('appMain').innerText);
const click = async (p, sel) => { await p.locator(sel).first().dispatchEvent('click'); await p.clock.runFor(200); };
const nav = (p, tab) => click(p, `[data-action="nav-tab"][data-tab="${tab}"]`);
const liveClock = p => p.evaluate(() => document.getElementById('liveClockVal')?.textContent);
const restText = p => p.evaluate(() => document.querySelector('[data-action="clear-rest"]')?.textContent.trim() || '');
async function startWorkout(p) {
  await nav(p, 'workout');
  await click(p, '[data-action="sub-tab"][data-main="workout"][data-sub="log"]');
  await click(p, '[data-action="start-live-workout"]');
}
async function addExercise(p, name) {
  await p.fill('#exSearchBox', name); await p.clock.runFor(300);
  await click(p, '[data-action="add-ex-to-live"]');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  APP = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const allErrors = [];
  const done = async p => { allErrors.push(...p.errors); await p.context().close(); };

  if (!process.env.CHECK_SECTION) {
  console.log('\n[1] 모든 화면 열기');
  {
    const p = await openApp(browser, '2026-12-13T20:00:00');
    const tabs = ['overview', 'budget', 'schedule', 'diet', 'workout', 'review'];
    for (const t of tabs) {
      await nav(p, t);
      const subs = await p.$$eval('[data-action="sub-tab"]', els => els.map(e => [e.dataset.main, e.dataset.sub]));
      for (const [m, s] of subs) {
        await click(p, `[data-action="sub-tab"][data-main="${m}"][data-sub="${s}"]`);
        const opens = await p.$$eval('#appMain [data-action^="open-"]', els => [...new Set(els.map(e => e.dataset.action))]);
        for (const a of opens) {
          await click(p, `#appMain [data-action="${a}"]`);
          await p.evaluate(() => document.querySelector('[data-action="close-modal"]')?.click());
          await p.clock.runFor(100);
        }
      }
    }
    check('탭·하위 탭·창을 열 때 오류 없음', p.errors.length === 0, p.errors.join(' | '));
    if (SHOTS) { await nav(p, 'overview'); await p.screenshot({ path: path.join(SHOTS, 'overview.png'), fullPage: true }); }
    await done(p);
  }

  console.log('\n[2] 운동 타이머');
  {
    const p = await openApp(browser, '2026-12-13T19:00:00');
    await startWorkout(p);
    await addExercise(p, '벤치 프레스 (바벨)');
    await p.clock.runFor(5000);
    const c1 = await liveClock(p);
    check('5초 뒤 시간이 흐름', /^00:0[4-6]$/.test(c1), c1);
    await p.clock.setSystemTime(new Date('2026-12-13T19:10:05')); // 화면 꺼짐 흉내: 타이머 없이 시간만 흐름
    await p.clock.runFor(1000);
    const c2 = await liveClock(p);
    check('화면이 꺼져 있던 10분도 계산됨', /^10:0[2-7]$/.test(c2), c2);

    await p.evaluate(() => { navigator.vibrate = v => { window.__vib = v; return true; }; });
    await click(p, '[data-action="toggle-set-done"]');
    await p.clock.runFor(2000);
    const r1 = await restText(p);
    check('세트 완료 → 휴식 카운트다운', /8[7-9]s/.test(r1), r1);
    await p.clock.setSystemTime(new Date('2026-12-13T19:12:30'));
    await p.clock.runFor(1000);
    check('휴식 끝나면 진동', Array.isArray(await p.evaluate(() => window.__vib)));
    check('휴식 끝나면 카운트다운 사라짐', (await restText(p)) === '');

    await click(p, '[data-action="toggle-live-pause"]');
    const before = await liveClock(p);
    await p.clock.runFor(30000);
    check('정지 중에는 시간이 멈춤', before === (await liveClock(p)), `${before} → ${await liveClock(p)}`);
    await click(p, '[data-action="toggle-live-pause"]');

    await p.reload(); await p.clock.runFor(1000);
    check('새로고침해도 운동이 이어짐', !!(await liveClock(p)));
    await click(p, '[data-action="finish-live-workout"]');
    const s = await state(p);
    const saved = (s.workout.logs['2026-12-13'] || [])[0];
    check('마치면 기록 저장', saved && saved.durationMin >= 12, JSON.stringify(saved && saved.durationMin));
    check('마치면 진행 중 저장 지워짐', (await p.evaluate(k => localStorage.getItem(k), LIVE_KEY)) === null);
    await done(p);
  }

  console.log('\n[3] 자정을 넘긴 운동');
  {
    const p = await openApp(browser, '2026-12-13T23:40:00');
    await startWorkout(p);
    await addExercise(p, '벤치 프레스 (바벨)');
    await p.clock.runFor(40 * 60 * 1000); // 00:20까지 (자정 넘김 확인도 같이 돈다)
    await click(p, '[data-action="toggle-set-done"]');
    await click(p, '[data-action="finish-live-workout"]');
    const logs = (await state(p)).workout.logs;
    check('시작한 날짜(12/13)로 저장', (logs['2026-12-13'] || []).length === 1 && !logs['2026-12-14'], Object.keys(logs).join(','));
    await done(p);
  }

  console.log('\n[4] 고정지출 자동 등록');
  {
    const p = await openApp(browser, '2026-12-13T20:00:00');
    let tx = (await state(p)).budget.transactions;
    check('지난 등록일(12/6) 자동 등록', tx.length === 1 && tx[0].date === '2026-12-06' && tx[0].auto === true, JSON.stringify(tx));
    await p.reload(); await p.clock.runFor(800);
    tx = (await state(p)).budget.transactions;
    check('다시 열어도 중복 없음', tx.length === 1, tx.length);
    await done(p);

    const q = await openApp(browser, '2027-01-05T23:59:30');
    const jan = s => s.budget.transactions.filter(t => t.date.startsWith('2027-01'));
    check('등록일 전(1/5)에는 안 들어감', jan(await state(q)).length === 0);
    await q.clock.runFor(91000); // 자정 지나 30초 점검이 돌 때까지
    check('자정 지나 1/6이 되면 들어감', jan(await state(q)).length === 1);
    await done(q);
  }

  console.log('\n[5] 할 일 · 연속 기록');
  {
    const p = await openApp(browser, '2026-12-13T20:00:00');
    await nav(p, 'schedule');
    const t = await mainText(p);
    check('못 한 지난 할 일이 오늘 보임', t.includes('테스트 할 일') && t.includes('미룬 할 일'));
    await nav(p, 'overview');
    check('12/13 연속 0일 (11일 이후 기록 없음)', (await p.evaluate(() => calcStreak())) === 0 && (await mainText(p)).includes('오늘 한 가지부터 시작해요'));
    await done(p);

    const q = await openApp(browser, '2026-12-12T10:00:00');
    await nav(q, 'overview');
    check('12/12 연속 2일 (10·11일 기록)', /2일 연속/.test(await mainText(q)), ((await mainText(q)).match(/\d+일 연속/) || [])[0]);
    await done(q);
  }

  console.log('\n[6] 백업 알림');
  {
    const p = await openApp(browser, '2026-12-13T20:00:00');
    check('백업 직후에는 안 뜸', !(await mainText(p)).includes('마지막 백업'));
    await done(p);

    const q = await openApp(browser, '2026-12-21T10:00:00');
    check('8일 지나면 뜸', (await mainText(q)).includes('마지막 백업이 8일 전이에요'));
    if (SHOTS) await q.screenshot({ path: path.join(SHOTS, 'backup-banner.png') });
    await click(q, '[data-action="dismiss-backup-banner"]');
    check('나중에 → 숨김', !(await mainText(q)).includes('마지막 백업'));
    await q.clock.setSystemTime(new Date('2026-12-25T10:00:00'));
    await q.reload(); await q.clock.runFor(500);
    check('4일 뒤 다시 뜸', (await mainText(q)).includes('마지막 백업'));
    await click(q, '#appMain [data-action="open-backup-modal"]');
    await Promise.all([q.waitForEvent('download'), click(q, '[data-action="export-json"]')]);
    check('백업하면 사라짐', !(await mainText(q)).includes('마지막 백업'));
    await done(q);
  }

  console.log('\n[7] 새 기기 · 검색');
  {
    const p = await openApp(browser, '2026-12-13T10:00:00', { seed: false });
    const s = await state(p);
    check('처음 여는 기기는 빈 상태', !s || (Object.keys(s.diet.logs).length === 0 && Object.keys(s.workout.logs).length === 0));
    await nav(p, 'diet');
    for (const q of ['백설기', '닭가슴살', '마라샹궈']) {
      await p.fill('#foodSearchBox', q); await p.clock.runFor(300);
      check(`음식 검색: ${q}`, (await mainText(p)).includes(q));
    }
    await startWorkout(p);
    for (const q of ['펜듈럼', '케틀벨']) {
      await p.fill('#exSearchBox', q); await p.clock.runFor(300);
      check(`운동 검색: ${q}`, (await mainText(p)).includes(q));
    }
    await done(p);
  }

  console.log('\n[7-2] 지난 기록은 칸에 채우지 않고 안내로만');
  {
    const p = await openApp(browser, '2026-12-13T19:00:00');
    await startWorkout(p);
    check('운동 시작 시 종목이 비어 있음', (await p.locator('[data-action="toggle-set-done"]').count()) === 0);
    await click(p, '[data-action="finish-live-workout"]');
    check('세트 없이 마치면 저장 안 함', !((await state(p)).workout.logs['2026-12-13']));
    await addExercise(p, '바벨 백 스쿼트');
    const w = p.locator('input[data-set-field="w"]').first();
    check('지난 기록(60kg)은 칸에 안 채워짐', (await w.inputValue()) === '', await w.inputValue());
    check('지난 기록은 흐린 안내로 보임', (await w.getAttribute('placeholder')) === '60', await w.getAttribute('placeholder'));
    await click(p, '[data-action="toggle-set-done"]');
    await click(p, '[data-action="add-live-set"]');
    await click(p, '[data-action="finish-live-workout"]');
    const saved = ((await state(p)).workout.logs['2026-12-13'] || [])[0];
    const sets = saved && saved.exercises[0].sets;
    check('빈 칸으로 완료하면 안내 값(60×10)으로 기록', sets && sets[0].w === 60 && sets[0].r === 10, JSON.stringify(sets));
    check('손대지 않은 빈 세트는 저장 안 함', sets && sets.length === 1 && !('hw' in sets[0]), JSON.stringify(sets));
    await done(p);
  }

  console.log('\n[7-3] 운동 달력');
  {
    const p = await openApp(browser, '2026-12-13T19:00:00');
    await nav(p, 'workout');
    await click(p, '[data-action="sub-tab"][data-main="workout"][data-sub="log"]');
    let t = await mainText(p);
    check('기록 없는 날: 마지막 운동이 며칠 전인지 바르게 표시', t.includes('마지막 운동은 12월 10일, 3일 전이에요'), (t.match(/마지막 운동[^\n]*/) || [])[0]);
    check('달력에 운동한 날 표시', (await p.locator('.wc-day.has[data-date="2026-12-10"]').count()) === 1);
    await click(p, '.wc-day[data-date="2026-12-10"]');
    t = await mainText(p);
    check('달력에서 날짜를 누르면 그날 기록이 보임', t.includes('바벨 백 스쿼트') && t.includes('12월 10일'));
    await click(p, '[data-action="wo-cal-month"][data-delta="-1"]');
    check('이전 달로 넘기기', (await mainText(p)).includes('2026년 11월'));
    await done(p);
  }

  console.log('\n[7-4] 앱을 열면 대시보드부터');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await nav(p, 'diet');
    await p.reload(); await p.clock.runFor(800);
    check('다른 화면에서 닫아도 다시 열면 대시보드', (await p.evaluate(() => state.activeTab)) === 'overview');
    await done(p);
  }

  console.log('\n[7-5] 루틴 칩, 음식 기억, 신기록');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await nav(p, 'workout');
    check('루틴이 칩으로 보이고 빨간 삭제 버튼이 없음', (await p.locator('.rt-chip').count()) === 1 && (await p.locator('[data-action="del-routine"]').count()) === 0);
    await click(p, '[data-action="toggle-routine-edit"]');
    await click(p, '[data-action="edit-routine"]');
    await p.fill('#routineNameInp', '가슴 루틴'); await p.dispatchEvent('#routineNameInp', 'input');
    await click(p, '[data-action="save-routine"]');
    const rts = (await state(p)).workout.routines;
    check('편집에서 루틴 이름을 고치면 새로 생기지 않고 바뀜', rts.length === 1 && rts[0].name === '가슴 루틴');
    await click(p, '[data-action="edit-routine"]');
    await click(p, '[data-action="del-routine"]');
    check('편집 창에서 루틴 삭제', (await state(p)).workout.routines.length === 0);

    await nav(p, 'diet');
    await click(p, '[data-action="open-meal-modal"]');
    await p.fill('#mMealName', '간장제육'); await p.fill('#mMealCal', '600'); await p.fill('#mMealCarb', '20'); await p.fill('#mMealPro', '35'); await p.fill('#mMealFat', '40');
    await click(p, '[data-action="save-meal"]');
    check('직접 입력한 음식이 자주 먹는 음식에 기억됨', (await state(p)).diet.presets.some(x => x.name === '간장제육' && x.cal === 600));
    await click(p, '[data-action="open-meal-modal"]');
    await p.fill('#mMealName', '간장'); await p.dispatchEvent('#mMealName', 'input'); await p.clock.runFor(100);
    await click(p, '[data-action="meal-fill"]');
    check('이름을 치면 기억한 음식이 뜨고 누르면 값이 채워짐', (await p.inputValue('#mMealCal')) === '600' && (await p.inputValue('#mMealPro')) === '35');
    await click(p, '[data-action="close-modal"]');

    await startWorkout(p);
    await addExercise(p, '바벨 백 스쿼트');
    await p.fill('[data-set-field="w"][data-ex="0"][data-set="0"]', '70'); await p.dispatchEvent('[data-set-field="w"][data-ex="0"][data-set="0"]', 'input');
    await p.fill('[data-set-field="r"][data-ex="0"][data-set="0"]', '8'); await p.dispatchEvent('[data-set-field="r"][data-ex="0"][data-set="0"]', 'input');
    await click(p, '[data-action="toggle-set-done"][data-ex="0"][data-set="0"]');
    check('지난 최고(60×10)보다 무거우면 신기록 알림', (await p.locator('#toast').innerText()).includes('신기록') && (await p.locator('.pr-tag').count()) === 1);
    await done(p);
  }

  console.log('\n[7-6] 한 달 예산, 날짜 표시');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await nav(p, 'budget');
    check('예산이 없으면 정하기 버튼이 보임', (await p.locator('button[data-action="open-month-budget"]').count()) === 1);
    await click(p, 'button[data-action="open-month-budget"]');
    await p.fill('#mMonthBudget', '500000');
    await click(p, '[data-action="save-month-budget"]');
    const txt = await p.locator('#appMain').innerText();
    const spent = (await state(p)).budget.transactions.filter(t => t.type === 'expense' && t.date.startsWith('2026-12')).reduce((x, t) => x + Number(t.amount), 0);
    check('예산 저장 후 남은 돈이 보이고 하루 금액·순수지는 없음', (await state(p)).budget.monthBudget === 500000 && txt.includes((500000 - spent).toLocaleString('ko-KR') + '원 남음') && !txt.includes('쓸 수 있어요') && !txt.includes('순수지'), txt.slice(0, 300));
    check('내역 날짜가 "12월 6일 (일)" 같은 모양', /\d+월 \d+일 \([일월화수목금토]\)/.test(txt) && !/2026-12-\d\d ·/.test(txt));
    await p.evaluate(() => { state.budget.transactions.push({ id: 'tx_prev', type: 'expense', date: '2026-11-03', category: '식비·카페', amount: 20000, title: '지난달' }, { id: 'tx_prev2', type: 'expense', date: '2026-11-20', category: '식비·카페', amount: 99000, title: '지난달 늦게' }); render(); });
    const t2 = await p.locator('#appMain').innerText();
    check('지난달 같은 기간과 비교 (11일까지만 셈)', t2.includes('지난달보다 ' + Math.abs(spent - 20000).toLocaleString('ko-KR') + '원 ' + (spent > 20000 ? '더' : '덜')), t2.slice(0, 200));
    await nav(p, 'overview');
    check('대시보드에 남은 예산', (await p.locator('#appMain').innerText()).includes('예산 ' + (500000 - spent).toLocaleString('ko-KR') + '원 남음'));
    await nav(p, 'schedule');
    const t3 = await p.locator('#appMain').innerText();
    check('일정 화면 날짜·달 표시가 한국어', t3.includes('12월 11일 금요일') && t3.includes('2026년 12월'));
    await p.close();
  }

  console.log('\n[7-7] 생활비 통장 동기화');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await p.evaluate(() => { state.budget.accounts = [{ id: 'acc_k', name: '카카오뱅크', type: '입출금', balance: 410000, memo: '' }]; saveState(); });
    await nav(p, 'budget');
    await p.evaluate(() => { state.subTabs.budget = 'accounts'; render(); });
    await click(p, '[data-action="open-acc-modal"][data-id="acc_k"]');
    await p.check('#mAccLiving');
    await click(p, '[data-action="save-acc"]');
    const bal = async () => (await state(p)).budget.accounts[0].balance;
    check('생활비 통장 지정해도 잔액은 그대로 (지난 내역은 안 뺌)', (await state(p)).budget.accounts[0].living === true && (await bal()) === 410000);
    await p.evaluate(() => { state.subTabs.budget = 'ledger'; render(); });
    check('예산 카드가 통장 잔액을 보여줌', (await p.locator('#appMain').innerText()).includes('410,000원 남음'));
    await click(p, 'button[data-action="open-tx-modal"]');
    await p.fill('#mTxAmt', '12000'); await p.fill('#mTxTitle', '점심');
    await click(p, '[data-action="save-tx"]');
    check('지출을 적으면 잔액이 줄어듦', (await bal()) === 398000);
    const txId = (await state(p)).budget.transactions.find(t => t.title === '점심').id;
    await click(p, `[data-action="open-tx-modal"][data-id="${txId}"]`);
    await p.fill('#mTxAmt', '15000');
    await click(p, '[data-action="save-tx"]');
    check('금액을 고치면 잔액도 다시 맞춰짐', (await bal()) === 395000);
    await click(p, `[data-action="open-tx-modal"][data-id="${txId}"]`);
    await p.uncheck('#mTxLiving');
    await click(p, '[data-action="save-tx"]');
    check('통장 반영을 끄면 잔액이 원래대로', (await bal()) === 410000);
    await click(p, `[data-action="open-tx-modal"][data-id="${txId}"]`);
    await p.check('#mTxLiving');
    await click(p, '[data-action="save-tx"]');
    await click(p, `[data-action="open-tx-modal"][data-id="${txId}"]`);
    await click(p, '[data-action="del-tx"]');
    check('내역을 지우면 잔액이 돌아옴', (await bal()) === 410000);
    await nav(p, 'overview');
    check('대시보드에 생활비 남은 돈', (await p.locator('#appMain').innerText()).includes('생활비 410,000원 남음'));
    await p.close();
  }

  console.log('\n[7-8] 이번 주 부위별 세트');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await p.evaluate(() => {
      state.workout.logs['2026-12-07'] = [{ id: 'w_a', time: '20:00', durationMin: 40, exercises: [{ name: '벤치 프레스', part: '가슴', sets: [{ w: 60, r: 10, done: true }, { w: 60, r: 8, done: true }] }] }];
      state.workout.logs['2026-12-06'] = [{ id: 'w_b', time: '20:00', durationMin: 40, exercises: [{ name: '벤치 프레스', part: '가슴', sets: [{ w: 60, r: 10, done: true }] }] }];
      saveState();
    });
    await nav(p, 'workout');
    const chest = await p.evaluate(() => { const r = [...document.querySelectorAll('.wp-row')].find(x => x.querySelector('.wp-name').textContent === '가슴'); return r && r.querySelector('.wp-n').textContent; });
    const expect = await p.evaluate(() => ['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-12','2026-12-13'].reduce((t, d) => t + (state.workout.logs[d] || []).reduce((a, s) => a + s.exercises.filter(e => e.part === '가슴').reduce((b, e) => b + e.sets.filter(x => x.done !== false && Number(x.r) > 0).length, 0), 0), 0));
    check('부위별 세트는 이번 주 월~일만 셈 (지난 일요일 제외)', Number(chest) === expect && expect >= 2, chest + ' vs ' + expect);
    check('부위 6개가 보임', (await p.locator('.wp-row').count()) === 6);
    await p.close();
  }

  console.log('\n[7-9] 통장 이체, 반복 할 일');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await p.evaluate(() => { state.budget.accounts = [{ id: 'a1', name: '카카오뱅크', type: '입출금', balance: 410000, living: true }, { id: 'a2', name: '적금', type: '적금', balance: 1000000 }]; state.subTabs.budget = 'accounts'; saveState(); });
    await nav(p, 'budget');
    const expBefore = (await state(p)).budget.transactions.length;
    await click(p, '[data-action="open-transfer"]');
    await p.fill('#mTrAmt', '100000'); await p.fill('#mTrMemo', '적금 넣기');
    await click(p, '[data-action="save-transfer"]');
    let st = await state(p);
    check('이체하면 두 통장 잔액이 같이 바뀜', st.budget.accounts[0].balance === 310000 && st.budget.accounts[1].balance === 1100000);
    check('이체는 지출 내역에 안 들어감', st.budget.transactions.length === expBefore && st.budget.transfers.length === 1);
    check('최근 이체 목록에 보임', (await p.locator('#appMain').innerText()).includes('카카오뱅크 → 적금'));
    await click(p, '[data-action="del-transfer"]');
    st = await state(p);
    check('이체를 지우면 잔액이 돌아옴', st.budget.accounts[0].balance === 410000 && st.budget.accounts[1].balance === 1000000 && st.budget.transfers.length === 0);

    await nav(p, 'schedule');
    await click(p, '[data-action="open-repeat-modal"]');
    await p.fill('#mRepeatText', '영양제');
    await click(p, '[data-action="save-repeat"]');
    const rows = async () => p.locator('[data-action="toggle-todo"][data-id^="rp:"]').count();
    check('반복 할 일이 오늘 목록에 보임', (await rows()) === 1 && (await p.locator('#appMain').innerText()).includes('매일'));
    await click(p, '[data-action="toggle-todo"][data-id^="rp:"]');
    check('반복 할 일 완료 체크', (await state(p)).schedule.repeats[0].doneDates.includes('2026-12-11'));
    await p.evaluate(() => { state.schedule.selectedDate = '2026-12-12'; render(); });
    check('다음 날에도 새로 하나 생기고 완료 안 된 상태', (await rows()) === 1 && (await p.locator('[data-action="toggle-todo"][data-id^="rp:"] .set-check.done').count()) === 0);
    await p.evaluate(() => { state.schedule.selectedDate = '2026-12-10'; render(); });
    check('등록 전 날짜에는 안 보임', (await rows()) === 0);
    const calTxt = await p.locator('.cal-grid').innerText();
    check('달력에는 반복 할 일이 안 나옴', !calTxt.includes('영양제'));
    await p.evaluate(() => { state.schedule.repeats[0].days = [1]; state.schedule.selectedDate = '2026-12-12'; render(); });
    check('요일을 정하면 그 요일에만 (토요일엔 안 보임)', (await rows()) === 0);
    await p.evaluate(() => { state.schedule.selectedDate = '2026-12-14'; render(); });
    await click(p, '[data-action="del-todo"][data-id^="rp:"]');
    check('반복 할 일 삭제', (await state(p)).schedule.repeats.length === 0);
    await p.close();
  }

  console.log('\n[8] 삭제 되돌리기');
  {
    const p = await openApp(browser, '2026-12-11T21:00:00');
    await nav(p, 'diet');
    const meals = async () => ((await state(p)).diet.logs['2026-12-11'] || []).length;
    const before = await meals();
    await p.locator('[data-action="del-meal"]').first().click(); await p.clock.runFor(300);
    check('식사 삭제', (await meals()) === before - 1);
    check('되돌리기 버튼이 뜸', (await p.locator('#toast [data-action="undo-delete"]').count()) === 1);
    await p.locator('[data-action="undo-delete"]').click(); await p.clock.runFor(300);
    check('되돌리기 누르면 다시 살아남', (await meals()) === before);
    await p.locator('[data-action="del-meal"]').first().click(); await p.clock.runFor(5500);
    check('5초 뒤 알림이 사라짐', (await p.locator('#toast.show').count()) === 0);
    await done(p);
  }

  console.log('\n[10] 바디체크 (비밀번호 · 사진/영상)');
  {
    const p = await openApp(browser, '2026-12-11T09:00:00');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const settle = async () => { for (let i = 0; i < 6; i++) { await p.clock.runFor(200); await p.waitForTimeout(60); } };
    const pin = async digits => { for (const d of digits) await p.locator(`[data-action="body-key"][data-k="${d}"]`).dispatchEvent('click'); await settle(); };
    const meta = () => p.evaluate(() => JSON.parse(localStorage.getItem('heo_taegyu_body_meta_v1') || '[]'));
    check('메뉴에 바디체크 칸이 있음', (await p.locator('#drawerNav [data-tab="body"]').count()) === 1);
    check('아래 탭에는 바디체크가 없음', (await p.locator('#tabbar [data-tab="body"]').count()) === 0);
    await nav(p, 'body');
    check('처음엔 비밀번호를 정하라고 함', (await mainText(p)).includes('비밀번호 6자리를 정해'));
    await pin('123456');
    check('한 번 더 누르라고 함', (await mainText(p)).includes('한 번 더'));
    await pin('999999');
    check('두 번이 다르면 다시 정하게 함', (await mainText(p)).includes('두 번 누른 숫자가 달라요'));
    await pin('123456'); await pin('123456');
    check('비밀번호를 정하면 바로 열림', (await mainText(p)).includes('기록 추가'));
    const saved = await p.evaluate(() => localStorage.getItem('heo_taegyu_body_pin_v1'));
    check('비밀번호 숫자를 그대로 저장하지 않음', !!saved && !saved.includes('123456'));

    await p.locator('#bodyDate').fill('2026-12-01');
    await p.locator('#bodyFileInput').setInputFiles([
      { name: 'front.png', mimeType: 'image/png', buffer: PNG },
      { name: 'pose.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fake') }
    ]);
    await settle();
    let m = await meta();
    check('사진과 영상이 한 날짜로 저장됨', m.length === 1 && m[0].date === '2026-12-01' && m[0].items.map(x => x.type).join() === 'img,video', JSON.stringify(m));
    await p.locator('#bodyDate').fill('2026-12-11');
    await p.locator('#bodyFileInput').setInputFiles([{ name: 'b.png', mimeType: 'image/png', buffer: PNG }]);
    await settle();
    check('최근 날짜가 위에 오고 간격이 보임', (await mainText(p)).indexOf('2026.12.11') < (await mainText(p)).indexOf('2026.12.01') && (await mainText(p)).includes('10일 뒤'));
    check('사진이 화면에 그려짐', (await p.locator('.bc-thumb img').count()) === 2);
    check('영상 칸에 재생 표시', (await p.locator('.bc-thumb video').count()) === 1 && (await p.locator('.bc-badge').count()) === 1);
    const st = await state(p);
    check('백업(state)에는 바디체크가 들어가지 않음', !JSON.stringify(st).includes('bc') && !('body' in st));

    await p.locator('[data-body-memo]').first().fill('아침 공복');
    await p.locator('[data-body-memo]').first().dispatchEvent('change');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('heo_taegyu_body_meta_v1')).some(r => r.memoBox));
    const entries = await meta();
    check('메모 암호화 저장', entries.some(r => r.memoBox) && !JSON.stringify(entries).includes('아침 공복'));

    await p.locator('.bc-thumb').first().dispatchEvent('click'); await settle();
    check('누르면 크게 보임', (await p.locator('#modalSheet .bc-view').count()) === 1);
    await p.locator('[data-action="body-del-item"]').dispatchEvent('click'); await settle();
    check('지우기 전에 앱 안의 확인 창이 뜸', (await p.locator('#modalSheet [data-action="dialog-ok"]').count()) === 1);
    await p.locator('[data-action="dialog-ok"]').dispatchEvent('click'); await settle();
    check('사진 지우면 그 날짜 기록이 빠짐', (await meta()).length === 1);

    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'body-list.png') });
    await nav(p, 'overview'); await nav(p, 'body');
    check('다른 칸에 갔다 오면 다시 잠김', (await mainText(p)).includes('비밀번호를 눌러'));
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'body-lock.png') });
    await pin('000000');
    check('틀리면 안 열림', (await mainText(p)).includes('비밀번호가 달라요'));
    await pin('123456');
    check('맞으면 열림', (await mainText(p)).includes('기록 추가'));
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); });
    await settle();
    check('앱을 내리면 바로 잠김', (await mainText(p)).includes('비밀번호를 눌러'));
    await p.locator('[data-action="body-forgot"]').dispatchEvent('click'); await settle();
    await p.locator('[data-action="dialog-ok"]').dispatchEvent('click'); await settle();
    check('비밀번호를 잊으면 전부 비우고 새로 정함', (await mainText(p)).includes('비밀번호 6자리를 정해') && (await meta()).length === 0);
    await done(p);
  }

  console.log('\n[11] 백업 불러오기 검사');
  {
    const p = await openApp(browser, '2026-12-11T09:00:00');
    const before = JSON.stringify(await state(p));
    const toastAfter = async (name, text) => {
      await p.locator('#jsonImportInput').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
      for (let i = 0; i < 5; i++) { await p.clock.runFor(100); await p.waitForTimeout(50); }
      return p.evaluate(() => document.getElementById('toast').textContent);
    };
    check('깨진 JSON은 거절', (await toastAfter('a.json', '{oops')).includes('형식이 올바르지 않아요'));
    check('성장일지가 아닌 파일은 거절', (await toastAfter('b.json', '{"hello":1}')).includes('백업 파일이 아니에요'));
    check('거절해도 기존 기록은 그대로', JSON.stringify(await state(p)) === before);
    await toastAfter('c.json', '{"diet":{"logs":{}},"__proto__":{"evil":1}}');
    check('위험한 이름표는 걸러짐', await p.evaluate(() => ({}).evil === undefined));
    await done(p);
  }

  console.log('\n[12] 앱 안의 입력 창');
  {
    const p = await openApp(browser, '2026-12-11T09:00:00');
    const st = await state(p);
    check('휴대폰 기본 입력 창(prompt)을 쓰지 않음', !(await p.content()).includes("prompt('"));
    check('휴대폰 기본 확인 창(confirm)을 쓰지 않음', !(await p.content()).includes("confirm('"));
    await done(p);
  }

  console.log('\n[13] 전체 초기화');
  {
    const p = await openApp(browser, '2026-12-11T09:00:00');
    const settle = async () => { for (let i = 0; i < 5; i++) { await p.clock.runFor(150); await p.waitForTimeout(60); } };
    const openReset = async () => { await click(p, '[data-action="open-backup-modal"]'); await p.locator('[data-action="reset-all"]').dispatchEvent('click'); await settle(); };
    await openReset();
    check('초기화 전에 확인 창이 뜸', (await p.locator('#modalSheet [data-action="dialog-ok"]').count()) === 1);
    await p.locator('[data-action="dialog-cancel"]').dispatchEvent('click'); await settle();
    check('취소하면 기록이 그대로', ((await state(p)).diet.logs['2026-12-11'] || []).length > 0);
    await openReset();
    await p.locator('[data-action="dialog-ok"]').dispatchEvent('click'); await settle();
    await p.locator('#uiPromptInput').fill('아무거나');
    await p.locator('[data-action="dialog-prompt-ok"]').dispatchEvent('click'); await settle();
    check('"초기화"를 잘못 쓰면 지우지 않음', ((await state(p)).diet.logs['2026-12-11'] || []).length > 0);
    await openReset();
    await p.locator('[data-action="dialog-ok"]').dispatchEvent('click'); await settle();
    await p.locator('#uiPromptInput').fill('초기화');
    await Promise.all([p.waitForEvent('load'), p.locator('[data-action="dialog-prompt-ok"]').dispatchEvent('click')]);
    await p.clock.runFor(800);
    const st = await state(p);
    check('초기화하면 모든 기록이 비어 있음', !st || (Object.keys(st.diet.logs || {}).every(k => !(st.diet.logs[k] || []).length) && !(st.budget.transactions || []).length && !(st.schedule.todos || []).length), JSON.stringify(st && st.budget.transactions));
    check('초기화 뒤 대시보드로 열림', (await mainText(p)).length > 0);
    await done(p);
  }

  console.log('\n[9] 홈 화면 앱 (PWA)');
  {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
    await ctx.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const p = await ctx.newPage();
    p.on('pageerror', e => allErrors.push(e.message));
    await p.goto(APP);
    const man = await p.evaluate(async () => { const r = await fetch(document.querySelector('link[rel=manifest]').href); return r.ok ? r.json() : null; });
    check('앱 정보 파일(manifest) 읽힘', !!man && man.display === 'standalone' && man.icons.length >= 2);
    const icon = await p.evaluate(async () => (await fetch(document.querySelector('link[rel=apple-touch-icon]').href)).headers.get('content-type'));
    check('아이폰 홈 화면 아이콘은 PNG', icon === 'image/png', icon);
    const ready = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 8000))]));
    check('서비스 워커 설치됨', ready);
    await p.reload(); await p.waitForTimeout(300);
    check('서비스 워커가 앱을 맡음', await p.evaluate(() => !!navigator.serviceWorker.controller));
    await ctx.setOffline(true);
    await p.reload(); await p.waitForTimeout(500);
    check('인터넷이 없어도 앱이 열림', await p.evaluate(() => !!document.getElementById('appMain')?.innerHTML.length));
    await ctx.setOffline(false);
    await ctx.close();
  }

  }

  // 모든 테스트는 사용자 앱과 분리된 일회용 브라우저에서 실행한다.
  const suites = ['dashboard', 'foodwork', 'moneyagenda', 'body', 'reading'];
  const assert = require('node:assert/strict');
  const subset = process.env.CHECK_SECTION;
  if (subset && !suites.includes(subset)) throw new Error('알 수 없는 테스트 묶음: ' + subset);
  for (const suite of suites) {
    if (subset && subset !== suite) continue;
    const ctx = await browser.newContext({viewport: {width:375,height:812}, hasTouch:suite==='reading', reducedMotion:'reduce'});
    const p = await ctx.newPage();
    p.on('pageerror', e => allErrors.push(e.message));
    p.setDefaultTimeout(6000);
    await p.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    try {
      await p.goto(APP);
      await require('./' + suite + '-test.cjs')(p, assert);
      check(suite + ' 개선 기능', true);
    } catch (err) { check(suite + ' 개선 기능', false, err.stack); }
    finally { await ctx.close(); }
  }
  check('전체 테스트 중 페이지 오류 없음', allErrors.length === 0, allErrors.join(' | '));
  await browser.close();
  server.close();
  console.log(`\n결과: 통과 ${passed} / 실패 ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
