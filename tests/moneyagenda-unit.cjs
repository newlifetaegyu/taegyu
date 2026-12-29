'use strict';
const assert = require('node:assert/strict');
const {run, click, field, read, input} = require('./harness.cjs')();

// 날짜별 할 일 임시 보관, 윤년과 연도 경계를 실제 일정 핸들러로 확인한다.
const schedule = () => run('renderSchedule()');
const choose = date => click('select-cal-date', {date});
const draft = (date, value) => input({id: 'todoInput', dataset: {date}, value});
const dates = () => (schedule().match(/data-action="select-cal-date"/g) || []).length;
run("state.activeTab = 'schedule'");
choose('2024-02-29');
draft('2024-02-29', '산책 10분');
click('cal-view', {view: 'month'});
assert.equal(dates(), 29);
choose('2024-02-28');
assert.ok(!schedule().includes('산책 10분'));
draft('2024-02-28', '독서 5분');
choose('2024-02-29');
assert.match(schedule(), /id="todoInput"[^>]*value="산책 10분"/);
field('todoInput', '산책 10분');
click('add-todo');
assert.match(schedule(), /id="todoInput"[^>]*value=""/);
assert.equal(run('state.schedule.todos.at(-1).date'), '2024-02-29');
click('toggle-todo', {id: run('state.schedule.todos.at(-1).id')});
assert.match(schedule(), /<details class="agenda-done">/);
choose('2024-02-28');
assert.match(schedule(), /id="todoInput"[^>]*value="독서 5분"/);
click('cal-view', {view: 'week'});
assert.equal(dates(), 7);
choose('2025-12-31');
click('cal-month', {delta: '1'});
assert.equal(run('state.schedule.selectedDate'), '2026-01-07');
assert.equal(run('state.schedule.calendarMonth'), '2026-01');
click('cal-today');
assert.equal(run('state.schedule.selectedDate'), run('getTodayStr()'));
run("state.schedule.repeats = [{id:'r1', text:'산책', days:[1,3,5], start:'2025-12-29', doneDates:['2025-12-29']}]");
const progress = run("weeklyHabitsHtml(agendaWeek('2025-12-31'), '2025-12-31')");
assert.match(progress, /1\/2회 · 50%/); // 금요일은 아직 오지 않았음

// 지난 달과 선택 날짜를 일정과 독립적으로 처리하고 새 수입의 분류를 검증한다.
choose('2024-02-28');
run("state.activeTab = 'budget'; state.budget.currentMonth = '2026-01'");
click('budget-month', {delta: '-1'});
const selected = run("getCurYm() === '2025-12' ? getTodayStr() : '2025-12-01'");
assert.equal(run('ledgerDate()'), selected);
click('select-budget-cal', {date:'2025-12-23'});
assert.equal(run('ledgerDate()'), '2025-12-23');
assert.equal(run('state.schedule.selectedDate'), '2024-02-28');

// 최소 DOM에서 실제 모달이 바인딩하는 이벤트를 잡아 호출한다.
const handlers = {};
for (const id of ['mTxType', 'mTxAmt']) {
  read(id).addEventListener = (event, fn) => { handlers[event] = fn; };
}
field('mTxType', 'expense');
field('mTxCat', '운동·건강');
click('open-tx-modal');
assert.match(read('modalSheet').innerHTML, /id="mTxDate"[^>]*value="2025-12-23"/);
field('mTxType', 'income');
handlers.change();
assert.equal(read('mTxCat').value, '급여·수입');
field('mTxType', 'expense');
handlers.change();
assert.equal(read('mTxCat').value, '운동·건강');
field('mTxType', 'income');
handlers.change();
field('mTxTitle', '테스트 수입');
field('mTxDate', '2025-12-23');
field('mTxAmt', '1234567');
read('mTxAmt').selectionStart = 7;
read('mTxAmt').setSelectionRange = () => {};
handlers.input({isComposing: false});
assert.equal(read('mTxAmt').value, '1,234,567');
click('save-tx');
const tx = run('state.budget.transactions.at(-1)');
assert.equal(tx.amount, 1234567);
assert.equal(tx.category, '급여·수입');
assert.equal(tx.date, '2025-12-23');
const count = run('state.budget.transactions.length');
field('mTxDate', '');
click('save-tx');
assert.equal(run('state.budget.transactions.length'), count);
field('mTxAmt', '9,007,199,254,740,992');
assert.equal(run("readWon('mTxAmt')"), null);

// 기존 목표는 유지하고 같은 달에 변경한 잔액은 월별 한 건만 누적한다.
assert.equal(run('getDefaultState().budget.assetGoal'), 0);
assert.equal(run('mergeState({budget:{assetGoal:12000000}}).budget.assetGoal'), 12000000);
run('state.budget.netWorthSnapshots = []; state.budget.accounts = [{balance:9000}, {balance:6000}]; captureAccountMonth()');
assert.equal(run('state.budget.netWorthSnapshots[0].total'), 15000);
run('state.budget.accounts[0].balance = 8000; captureAccountMonth()');
assert.equal(run('state.budget.netWorthSnapshots.length'), 1);
assert.equal(run('state.budget.netWorthSnapshots[0].total'), 14000);
console.log('가계부·일정 단위 테스트 통과');
