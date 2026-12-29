// 별도 임시 브라우저에서만 실행한다. 매번 다른 잠금 번호와 내보내기 암호를 쓴다.
const { randomBytes, randomInt } = require('node:crypto');
const fs = require('node:fs/promises');
module.exports = async function bodyTest(page, assert) {
  const pin = String(randomInt(100000, 1000000));
  const secret = randomBytes(18).toString('hex');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const memo = '변화 비교 ' + randomBytes(4).toString('hex');
  const click = sel => page.locator(sel).first().dispatchEvent('click');
  const keypad = async () => {
    for (const n of pin) await click(`[data-action="body-key"][data-k="${n}"]`);
  };
  const setup = async () => {
    await click('[data-action="nav-tab"][data-tab="body"]');
    await keypad();
    await page.getByText('한 번 더 눌러 주세요',{exact:true}).waitFor();
    await keypad();
    await page.locator('#bodyDate').waitFor();
  };
  await setup();
  for (const day of ['2026-12-01','2026-12-20']) {
    await page.locator('#bodyDate').fill(day);
    await page.locator('#bodyFileInput').setInputFiles({name:'front.png',mimeType:'image/png',buffer:png});
    await page.locator(`.bc-thumb[aria-label^="${day}"] img`).waitFor();
  }
  await page.locator('[data-body-memo]').first().fill(memo);
  await page.locator('[data-body-memo]').first().blur();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('heo_taegyu_body_meta_v1')).some(r => r.memoBox));
  assert.ok(!await page.evaluate(m => localStorage.getItem('heo_taegyu_body_meta_v1').includes(m),memo));
  await click('[data-bc="compare"]');
  await page.locator('[data-bc-panel="compare"] img[src]').nth(1).waitFor();
  await click('#modalSheet [data-action="close-modal"]');
  await click('[data-bc="export"]');
  const panel = page.locator('[data-bc-panel="archive"]');
  await panel.locator('[name="secret"]').fill(secret);
  await panel.locator('[name="repeatSecret"]').fill(secret);
  const [download] = await Promise.all([page.waitForEvent('download'),panel.locator('[type="submit"]').click()]);
  const buffer = await fs.readFile(await download.path());
  assert.ok(!buffer.includes(memo) && !buffer.includes(png));
  await click('#modalSheet [data-action="close-modal"]');
  const importData = async data => {
    await click('[data-bc="import"]');
    await panel.locator('[name="archive"]').setInputFiles({name:'copy.bc01',mimeType:'application/octet-stream',buffer:data});
    await panel.locator('[name="secret"]').fill(secret);
    await panel.locator('[type="submit"]').click();
    await panel.locator('[role=status]').filter({hasText:/복원 실패|변경한 내용이 없어요|개 복원/}).waitFor();
    const text = await panel.locator('[role=status]').innerText();
    await click('#modalSheet [data-action="close-modal"]');
    return text;
  };
  assert.ok((await importData(buffer)).includes('변경한 내용이 없어요'));
  const origin = page, target = await origin.context().browser().newContext({viewport:{width:360,height:800}});
  try {
    page = await target.newPage();
    await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await page.goto(origin.url());
    await setup();
    const restored = page.locator('[data-bc-panel="archive"]');
    await click('[data-bc="import"]');
    const restoreFile = async data => {
      await restored.locator('[name="archive"]').setInputFiles({name:'copy.bc01',mimeType:'application/octet-stream',buffer:data});
      await restored.locator('[name="secret"]').fill(secret);
      await restored.locator('[type="submit"]').click();
    };
    await restoreFile(buffer.subarray(0,buffer.length-1));
    await restored.locator('[role=status]').filter({hasText:'복원 실패'}).waitFor();
    assert.equal(await page.locator('.bc-thumb').count(),0);
    await restoreFile(buffer);
    await restored.locator('[role=status]').filter({hasText:'2개 복원'}).waitFor();
    await click('#modalSheet [data-action="close-modal"]');
    await page.locator('.bc-thumb img').nth(1).waitFor();
    assert.equal(await page.locator('[data-body-memo]').first().inputValue(),memo);
  } finally { await target.close(); }
};
