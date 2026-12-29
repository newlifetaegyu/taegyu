const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./fixture.json');
const harness = require('./harness.cjs');
const key = 'heo_taegyu_growth_journal_v4';
const existing = () => harness({[key]:JSON.stringify(fixture)});

test('예전 기록을 유지하며 모든 탭과 하위 화면 구성', () => {
  const {run,read,click} = existing();
  for(const [tab,subs] of Object.entries({overview:[],diet:['meals','recipes','body'],workout:['log','pr'],budget:['ledger','calendar','accounts'],schedule:[],review:[],body:[]})){
    click('nav-tab',{tab});
    for(const sub of subs.length ? subs : ['']){
      if(sub) click('sub-tab',{main:tab,sub});
      const html = read('appMain').innerHTML;
      assert.ok(html.length > 120,tab+sub);
      assert.doesNotMatch(html,/undefined|NaN|\[object Object\]/);
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(new Set(ids).size,ids.length,tab+sub);
    }
  }
  assert.equal(run('state.budget.assetGoal'), fixture.budget.assetGoal);
  assert.equal(run('state.diet.goals.cal'),2500);
  assert.ok(run('isValidBackupPayload(state)'));
});

test('홈은 오늘과 이번 달 기준, 별도 카드 순서와 진행 중인 운동 복구', () => {
  const {run,click,data} = harness();
  run(`state.schedule.selectedDate='2020-01-02'; state.budget.currentMonth='2020-01';
    state.diet.logs[getTodayStr()]=[{cal:57,protein:4}];
    state.budget.transactions=[{id:'t',type:'expense',date:getTodayStr(),amount:3500}];
    state.meta.homeOrder=['food','food','stats','unexpected']`);
  const home = run('renderOverview()');
  assert.match(home,/data-count="57"/); assert.match(home,/data-count="3500"/);
  assert.ok(home.indexOf('오늘 먹은 칼로리')<home.indexOf('오늘 할 일'));
  click('start-live-workout'); click('toggle-live-pause'); click('nav-tab',{tab:'overview'});
  assert.match(run('renderOverview()'),/운동 일시정지/);
  const restored = harness(Object.fromEntries(data));
  assert.equal(restored.run('state.activeTab'),'workout');
  assert.ok(restored.run('ui.liveSession.paused'));
  click('nav-tab',{tab:'schedule',today:'true'});
  assert.equal(run('state.schedule.selectedDate'),run('getTodayStr()'));
});

test('월간 결산에 빈 기록과 실제 0 구분, 같은 기간 집계, 회고 보존', () => {
  const {run,click,input,data} = existing();
  assert.equal(run('monthMetrics("2026-12",10).avg'),6);
  assert.equal(run('monthMetrics("2026-12",10).volume'),600);
  assert.equal(run('monthMetrics("2026-12",11).meals'),2);
  assert.equal(run('monthMetrics("2026-11").avg'),null);
  run("state.diet.logs['2026-11-01']=[{cal:10,protein:0}];state.review.currentMonth='2026-11'");
  assert.equal(run('monthMetrics("2026-11").avg'),0);
  assert.match(run('renderReview()'),/평균 단백질 0g/);
  input({dataset:{review:'next'},value:'저녁 산책'});
  click('review-month',{delta:'1'});
  assert.equal(JSON.parse(data.get(key)).review.notes['2026-11'].next,'저녁 산책');
});

test('저장 실패가 반복되면 경고 유지, 복구 후에만 저장 표시', () => {
  const {run,localStorage,read,input,click,data} = harness();
  const write = localStorage.setItem;
  localStorage.setItem = () => {throw new Error('용량 부족')};
  input({dataset:{review:'next'},value:'임시 내용'});
  assert.equal(run("saveState('잘못된 성공 안내')"),false);
  assert.equal(read('storageIssue').hidden,false);
  assert.doesNotMatch(read('toast').innerHTML,/잘못된 성공 안내/);
  assert.equal(read('noteStatus').textContent,'저장 실패');
  localStorage.setItem=write;click('retry-storage');
  assert.equal(read('storageIssue').hidden,true);
  assert.equal(JSON.parse(data.get(key)).review.notes[run('getCurYm()')].next,'임시 내용');
});

test('일반 백업을 검사하고 취소·공간 부족 시 보존, 확인하면 복원', async () => {
  const {run,data,read,click,localStorage}=harness();
  const upload = async payload => {
    const input = read('jsonImportInput');
    input.onchange({target:{files:[{text:JSON.stringify(payload)}]}});
    await Promise.resolve();
  };
  run("state.diet.goals.cal=2150;saveState()");
  const keep = data.get(key);
  assert.equal(run("isValidBackupPayload({diet:{logs:{}}})"),false);
  const broken = structuredClone(fixture); broken.workout.logs['2026-12-11']=[{exercises:42}];
  await upload(broken);assert.equal(data.get(key),keep);
  await upload(fixture);
  assert.match(read('modalSheet').innerHTML,/교체할까요/);
  click('dialog-cancel');await Promise.resolve();assert.equal(data.get(key),keep);
  await upload(fixture);
  const write = localStorage.setItem;
  localStorage.setItem = () => {throw new Error('용량 부족')};
  click('dialog-ok');await Promise.resolve();assert.equal(data.get(key),keep);
  assert.equal(run('state.diet.goals.cal'),2150);
  localStorage.setItem=write;
  await upload(fixture);click('dialog-ok');await Promise.resolve();
  assert.equal(JSON.parse(data.get(key)).diet.goals.cal,2500);
  assert.equal(run('state.diet.goals.cal'),2500);
  assert.equal(read('appMain').inert,false);
});

test('읽지 못한 기존 기록을 덮어쓰지 않음', () => {
  const {run,data,read}=harness({[key]:'{broken'});
  assert.equal(run('saveState()'),false);
  assert.equal(data.get(key),'{broken');
  assert.equal(read('storageIssue').hidden,false);
});
