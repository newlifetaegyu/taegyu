'use strict';

// 실제 화면의 터치 위치와 저장 결과를 확인한다. 처음에 책을 열지 않은 채로 오프라인으로 전환한다.
module.exports = async function(p,assert) {
  const action = name => p.locator(`[data-action="${name}"]:visible`).first();
  const shelf = async () => {
    await p.locator('#menuIconSlot').click();
    await p.locator('#drawerNav [data-tab=reading]').click();
  };
  const open = async id => {
    await p.locator(`[data-action=read-open][data-book="${id}"]`).first().click();
    await p.locator('#readerFlow p').first().waitFor();
  };
  const pos = () => p.evaluate(()=>[reader.record.chapter,reader.page]);
  const touch = async x=>{
    const {width,height}=p.viewportSize();
    await p.touchscreen.tap(Math.floor(width*x),Math.floor(height/2));
  };
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload();
  await shelf();
  const ids=await p.locator('.shelf-row').evaluateAll(rows=>rows.map(r=>r.dataset.book));
  assert.equal(new Set(ids).size,10);
  const counts={tao:81,peace:7,contract:50,war:13,diamond:32,gita:18,mind:6,yoga:4,hegel:1,wage:5};
  for(const id of ids) {
    await open(id);
    const data=await p.evaluate(()=>({
      count:reader.data.chapters.length,
      korean:reader.data.chapters.every(c=>/[가-힣]/.test(c.paragraphs.join(''))),
      cited:reader.data.sources.every(s=>s.title && Number.isInteger(s.rev))
    }));
    assert.deepEqual(data,{count:counts[id],korean:true,cited:true},id);
    await action('read-shelf').click();
  }
  // 이전 번역으로 읽던 사람의 문단 위치와 책갈피를 단 한 번만 변환한다.
  await p.evaluate(()=>{
    const point = {chapter:5, offset:477};
    state.reading.books.contract = {...point, progress:8, note:'소수의 동의', marks:[{...point}]};
  });
  await open('contract');
  const migrated = () => p.evaluate(()=>{
    const {record, data} = reader;
    const passage = data.chapters[record.chapter].paragraphs.join('').slice(record.offset);
    return [record.revision, record.chapter, passage.startsWith('그로티우스는'), record.note,
      record.marks.length, record.marks[0].offset === record.offset, reader.markIndex];
  });
  const expected = [2,5,true,'소수의 동의',1,true,0];
  assert.deepEqual(await migrated(),expected,'새 번역에서 같은 대목에 복귀');
  await action('read-shelf').click();
  await p.reload();
  await shelf();
  await open('contract');
  assert.deepEqual(await migrated(),expected,'오프라인 재진입 시 중복 변환 방지');
  await action('read-shelf').click();
  // 처음부터 오프라인인 상태로 독서와 사전, 단어장 복원을 확인한다.
  await action('lex-start').click();
  const query=p.locator('#lexSearch'), results=p.locator('.lex-row');
  await query.fill('일반 의지');
  await results.filter({hasText:'사회계약론'}).first().click();
  assert.equal(await p.locator('.lex-term-head h4').innerText(),'일반의지');
  await action('lex-jump').click();
  const word=p.locator('#readerFlow .lex-word[tabindex="0"]').filter({hasText:'일반의지'}).first();
  await word.waitFor();
  const here=await pos();
  await word.tap();
  await action('lex-save').click();
  const myMeaning='나도 받아들일 규칙 <메모> & "공동체"';
  await p.locator('#lexMemo').fill(myMeaning);
  await action('close-modal').click();
  assert.deepEqual(await pos(),here,'단어를 눌러도 현재 쪽 유지');
  await action('read-settings').click();
  await p.locator('[data-action=read-hints][data-value=false]').click();
  assert.equal(await p.locator('.lex-word').count(),0);
  await action('close-modal').click();
  await p.reload();
  await shelf();
  await action('lex-saved').click();
  await query.fill('공동체');
  assert.equal(await results.count(),1);
  await results.first().click();
  assert.equal(await p.locator('#lexMemo').inputValue(),myMeaning);
  await action('lex-jump').click();
  await p.locator('#readerFlow p').first().waitFor();
  assert.deepEqual(await pos(),here,'단어장에서 저장한 대목으로 복귀');
  assert.equal(await p.locator('.lex-word').count(),0);
  await action('read-settings').click();
  await p.locator('[data-action=read-hints][data-value=true]').click();
  await action('close-modal').click();
  await word.waitFor();
  await action('read-shelf').click();
  const stateCheck=await p.evaluate(()=>{
    const copy=JSON.parse(localStorage.getItem(STORAGE_KEY));
    const valid=isValidBackupPayload(copy);
    const restored=mergeState(copy).reading.words[0].note;
    copy.reading.words.push(copy.reading.words[0]);
    const duplicates=!isValidBackupPayload(copy);
    copy.reading.words[0].offset=-1;
    copy.reading.words.pop();
    const invalid=!isValidBackupPayload(copy);
    delete copy.reading.words;
    delete copy.reading.wordHints;
    return {valid,restored,duplicates,invalid,legacy:isValidBackupPayload(copy)};
  });
  assert.deepEqual(stateCheck,{valid:true,restored:myMeaning,duplicates:true,invalid:true,legacy:true});
  await action('lex-saved').click();
  await action('lex-add').click();
  await p.locator('#lexNew').fill('자기 성찰');
  await p.locator('#lexNewNote').fill('나의 생각');
  await action('lex-create').click();
  assert.equal(await results.count(),2);
  await results.first().click();
  await action('lex-save').click();
  await action('lex-cancel').click();
  assert.equal(await p.locator('#lexMemo').inputValue(),'나의 생각');
  await action('lex-save').click();
  await action('lex-remove').click();
  assert.equal(await results.count(),1);
  await action('close-modal').click();
  await open('peace');
  await touch(.87);
  assert.deepEqual(await pos(),[0,1],'오른쪽 탭 한 번에 정확히 한 쪽');
  await touch(.95);
  assert.deepEqual(await pos(),[0,2],'여백에서도 탭 지원');
  await touch(.5);
  assert.equal(await action('read-toc').count(),0);
  await touch(.12);
  assert.deepEqual(await pos(),[0,1],'메뉴를 숨겨도 이전 쪽 이동');
  await touch(.5);
  await action('read-mark').click();
  const saved=await p.evaluate(()=>reader.record.offset);
  assert.ok(saved>0);
  await action('read-note').click();
  const note='무엇을 위해 집중할까? <나의 생각>';
  await p.locator('#readMemo').fill(note);
  await action('close-modal').click();
  await p.reload();
  await shelf();
  await open('peace');
  assert.deepEqual(await pos(),[0,1]);
  assert.equal(await action('read-mark').getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>reader.record.note),note);
  await action('read-settings').click();
  await action('read-size').click();
  await action('close-modal').click();
  assert.ok(await p.evaluate(n=>pageAt(n)===reader.page,saved),'글자 크기 변경 뒤 같은 문장');
  await action('read-toc').click();
  await p.locator('#modalSheet [data-chapter="1"]').first().click();
  assert.deepEqual(await pos(),[1,0]);
  await touch(.1);
  assert.ok(await p.evaluate(()=>reader.record.chapter===0 && reader.page===reader.pages-1));
  await touch(.9);
  assert.deepEqual(await pos(),[1,0],'오른쪽 터치로 다음 장 이동');
  await action('read-toc').click();
  await p.locator('#modalSheet [data-offset]').first().click();
  assert.equal(await p.evaluate(()=>reader.record.offset),saved,'책갈피 복귀');
  const backup=await p.evaluate(()=>{
    const copy=JSON.parse(localStorage.getItem(STORAGE_KEY));
    const valid=isValidBackupPayload(copy);
    const restored=mergeState(copy).reading.books.peace;
    copy.reading.books.peace.offset=-1;
    const rejects=!isValidBackupPayload(copy);
    delete copy.reading;
    return {valid,restored,rejects,legacy:isValidBackupPayload(copy)&&Object.keys(mergeState(copy).reading.books).length===0};
  });
  assert.ok(backup.valid && backup.rejects && backup.legacy);
  assert.equal(backup.restored.note,note);
  assert.equal(backup.restored.offset,saved);
};
