// 새 브라우저에서만 실행한다. 사용자의 저장소나 외부 주소를 참조하지 않는다.
module.exports = async function dashboard(page, assert) {
  const key = 'heo_taegyu_growth_journal_v4';
  const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const button = (a, root = '') => page.locator(root + '[data-action="' + a + '"]').first();
  const open = async tab => {
    await page.locator('#menuIconSlot').click();
    assert.equal(await page.locator('#menuIconSlot').getAttribute('aria-expanded'), 'true');
    await page.locator('#drawerNav [data-tab="' + tab + '"]').click();
  };
  await button('open-home-order').click();
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement.closest('#modalSheet') !== null));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.action), 'open-home-order');
  await button('open-home-order').click();
  await page.locator('[data-home="food"] button').click();
  await button('save-home').click();
  assert.equal((await state()).meta.homeOrder[0], 'food');
  await open('workout');
  await button('start-live-workout').click();
  await page.locator('#tabbar [data-tab="overview"]').click();
  assert.match(await page.innerText('.live-resume'), /이어하기/);
  await page.locator('.live-resume').click();
  await button('cancel-live').click();
  await open('review');
  assert.equal(await page.locator('.review-metric').filter({hasText:'기록 없음'}).count(),4);
  const month = (await state()).review.currentMonth;
  await page.locator('[data-review="next"]').fill('주말 산책 5분');
  assert.equal((await state()).review.notes[month].next,'주말 산책 5분');
  assert.equal(await page.innerText('#noteStatus'),'저장됨');
  const snapshot = await state();
  await page.evaluate(() => {
    window.restoreWrite = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.locator('[data-review="good"]').fill('메모');
  await page.locator('[data-review="hard"]').fill('긴 하루');
  assert.ok(await page.locator('#storageIssue').isVisible());
  assert.equal(await page.innerText('#noteStatus'),'저장 실패');
  assert.deepEqual(await state(),snapshot);
  await page.evaluate(() => { Storage.prototype.setItem = window.restoreWrite; });
  await button('retry-storage').click();
  assert.equal((await state()).review.notes[month].hard,'긴 하루');
  assert.ok(await page.locator('#storageIssue').isHidden());
  const upload = () => page.locator('#jsonImportInput').setInputFiles({
    name:'journal.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(snapshot))
  });
  await page.locator('#backupTopBtn').click();
  assert.match(await page.innerText('#modalSheet'), /바디체크.*제외/);
  await upload();
  await button('dialog-cancel').click();
  assert.equal((await state()).review.notes[month].hard,'긴 하루');
  await upload();
  await button('dialog-ok').click();
  const restored = await state();
  assert.equal(restored.review.notes[month].next,'주말 산책 5분');
  assert.equal(restored.review.notes[month].hard,undefined);
  assert.equal(await page.locator('#appMain').getAttribute('inert'),null);
};
