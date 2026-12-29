'use strict';

// 처음 열린 앱의 날짜를 읽어 연도 경계와 윤년에도 같은 흐름을 검증한다.
module.exports = async function moneyAgendaTest(page, assert) {
  const nav = tab => page.locator('#tabbar [data-tab="' + tab + '"]').click();
  const action = (name, extra = '') => page.locator('[data-action="' + name + '"]' + extra);
  await nav('schedule');
  const draft = page.locator('#todoInput');
  const today = await draft.getAttribute('data-date');
  const [year, month] = today.split('-').map(Number);
  const monthLength = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const priorMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  const other = today.slice(0, 8) + (today.endsWith('-01') ? '02' : '01');
  const choose = date => action('select-cal-date', '[data-date="' + date + '"]').click();
  await draft.fill('산책 10분');
  await action('cal-view', '[data-view="month"]').click();
  assert.equal(await action('select-cal-date').count(), monthLength, '월간 보기의 일수');
  await choose(other);
  assert.equal(await draft.inputValue(), '', '다른 날짜로 초안이 넘어가지 않음');
  await draft.fill('독서 5분');
  await action('cal-today').click();
  assert.equal(await draft.inputValue(), '산책 10분', '오늘로 복귀하면 초안 유지');
  await choose(other);
  assert.equal(await draft.inputValue(), '독서 5분', '두 날짜의 할 일 초안을 독립적으로 보관');
  await action('cal-view', '[data-view="week"]').click();
  assert.equal(await action('select-cal-date').count(), 7, '주간 보기의 일수');

  // 일정에 오늘이 아닌 날짜를 남겨 둔 채 지난달의 수입을 기록한다.
  await nav('budget');
  await action('budget-month', '[data-delta="-1"]').click();
  await action('open-tx-modal').click();
  assert.equal(await page.inputValue('#mTxDate'), priorMonth, '일정 날짜와 무관하게 지난달 1일로 시작');
  await page.selectOption('#mTxType', 'income');
  assert.equal(await page.inputValue('#mTxCat'), '급여·수입', '수입 기본 카테고리');
  await page.fill('#mTxAmt', '1234567');
  assert.equal(await page.inputValue('#mTxAmt'), '1,234,567', '입력하면서 천 단위 표시');
  await page.fill('#mTxTitle', '테스트 수입');
  await action('save-tx').click();
  const row = page.locator('#budgetTxList [data-action="open-tx-modal"]').filter({hasText: '테스트 수입'});
  assert.ok((await row.innerText()).includes('+1,234,567원'), '저장한 수입 금액과 부호');
  await row.click();
  assert.equal(await page.inputValue('#mTxDate'), priorMonth, '저장 후 다시 연 날짜');
  assert.equal(await page.inputValue('#mTxAmt'), '1,234,567', '수정 창에서도 원래 금액 유지');
  await action('close-modal').click();
};
