// 실제 사용자와 분리한 빈 브라우저에서 실행. 날짜는 브라우저의 현지 시간 기준이다.
module.exports = async function foodworkTest(page, assert) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const click = selector => page.locator(selector).first().dispatchEvent('click', {}, {timeout: 3000});
  const nav = tab => click(`#tabbar [data-tab="${tab}"]`);
  const act = (action, extra = '') => click(`[data-action="${action}"]${extra}`);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('heo_taegyu_growth_journal_v4')));
  const [yesterday, today, tomorrow] = await page.evaluate(() => [-1,0,1].map(offset => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }));
  async function selectDate(tab, date) {
    await act(`open-${tab}-date`);
    await page.fill('#mPickDate', date);
    await act('apply-picked-date');
  }

  await nav('diet');
  await act('focus-meal-search','[data-meal="아침"]');
  await page.fill('#foodSearchBox', '바나나 1개 (120g)');
  await click('#foodDbList .feed-row[data-action="pick-db-food"]');
  await act('set-pick-qty', '[data-qty="0.5"]');
  await act('set-pick-mode', '[data-mode="gram"]');
  assert.equal(await page.inputValue('#pickGramInput'), '60');
  assert.match(await page.textContent('#pickTitlePreview'), /바나나 0\.5개 \(60g\)/);
  assert.match(await page.textContent('#pickMacroPreview'), /53\s*kcal/);
  await act('set-pick-mode', '[data-mode="count"]');
  assert.equal(await page.inputValue('#pickQtyInput'), '0.5');
  await act('confirm-pick-food');
  const breakfast = (await saved()).diet.logs[today][0];
  assert.equal(breakfast.mealType, '아침');
  assert.equal(breakfast.cal, 53);
  assert.match(breakfast.name, /0\.5개 \(60g\)/);
  await nav('overview');
  assert.match(await page.innerText('#appMain'), /53\s*kcal/);

  await nav('diet');
  await act('focus-meal-search','[data-meal="간식"]');
  await act('pick-recent-meal');
  await act('dialog-ok');
  const meals = (await saved()).diet.logs[today];
  assert.equal(meals.length, 2);
  assert.equal(meals[1].mealType, '간식');
  assert.equal(meals[1].name, breakfast.name);
  assert.equal(meals[1].cal, 53);
  await selectDate('diet', tomorrow);
  await act('copy-last-meals');
  await act('dialog-ok');
  const copy = (await saved()).diet.logs[tomorrow];
  assert.deepEqual(copy.map(m => [m.mealType,m.cal]), [['아침',53],['간식',53]]);
  assert.equal(new Set([...meals,...copy].map(m=>m.id)).size,4);
  assert.equal(await page.locator('[data-action="copy-last-meals"]').count(),0);

  await nav('workout');
  await selectDate('workout', yesterday);
  await act('start-live-workout');
  assert.equal(await page.locator('#liveClockVal').count(), 0);
  await page.fill('[data-input="manual-duration"]', '38');
  await page.fill('#exSearchBox', '벤치 프레스 (바벨)');
  await act('add-ex-to-live');
  await page.locator('input[data-set-field="w"]').first().fill('20');
  await page.locator('input[data-set-field="r"]').first().fill('5');
  await act('finish-live-workout');
  const {workout, schedule} = await saved();
  assert.equal(workout.logs[yesterday][0].durationMin,38);
  const set = workout.logs[yesterday][0].exercises[0].sets[0];
  assert.deepEqual([set.w, set.r, set.done], [20, 5, true]);
  assert.equal((workout.logs[today] || []).length, 0);
  assert.equal(schedule.selectedDate, today);
};
