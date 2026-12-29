'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./harness.cjs');
const fixture = require('./fixture.json');
const storage = 'heo_taegyu_growth_journal_v4';

test('공식 식품 목록의 식별자·이름·단위·영양값과 출처를 확인한다', () => {
  const {run} = harness();
  const rows = run('foodRows()');
  const ids = new Set(), names = new Set();
  assert.equal(rows.length, 10000);
  for (const [id,name,brand,cat,wu,g,cal,c,p,f,s,src,method,date] of rows) {
    const key = (brand+'|'+name).normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9|]/g,'');
    assert.ok(!ids.has(id) && !names.has(key), key);
    ids.add(id); names.add(key);
    assert.match(id,/^[DRP][A-Z0-9-]+$/);
    assert.ok(name && cat>=0 && cat<11 && ['g','ml'].includes(wu) && g>0,id);
    assert.ok([cal,c,p,f,s].every(x=>Number.isFinite(x) && x>=0) && s<=c,id);
    assert.ok([1,2,3].includes(src) && ['분석','산출','수집'].includes(method),id);
    assert.match(date,/^\d{4}-\d\d-\d\d$/);
  }
  assert.equal(run('foods().byId.size'),rows.length);
});

test('이름, 초성, 별칭, 제조사, 재료 순서와 단위로 검색한다', () => {
  const {run} = harness();
  const find = q => run('foods().finder.search('+JSON.stringify(q)+')');
  for(const [query,name] of [['김치 찌개','김치찌개'],['ㄱㅊㅉㄱ','김치찌개'],
    ['참치김치찌개','김치찌개 · 참치'],['맥날빅맥','빅맥 버거'],['농심 신라면 120g','신라면'],
    ['삶은계란','달걀 · 삶은 것'],['아아','아메리카노 아이스'],['돈까스','돈가스']]) {
    assert.equal(find(query).items[0].name,name,query);
  }
  const meat = find('ㄷㄱㅅㅅ 0.15kg');
  assert.equal(meat.amount,150);
  assert.ok(meat.items.every(f => f.wu==='g'));
  assert.deepEqual([...meat.items.slice(0,3)].map(f=>f.cal).sort((a,b)=>a-b),[106,127,164]);
  const coffee=find('메가커피아아 0.5L');
  assert.equal(coffee.amount,500);
  assert.equal(coffee.items[0].brand,'메가MGC커피');
  assert.ok(coffee.items.every(f=>f.wu==='ml' && !f.name.includes('핫')));
  for (const query of ['신라면 -100g','닭가슴살 0g','김치찌개 1.5.5g','닭가슴살 1,2g','없는메뉴XYZ']) {
    assert.equal(find(query).total,0,query);
  }
  assert.equal(find('햇반').items.filter(f=>f.name==='햇반').length,1);
});

test('검색량·즐겨찾기·식단 세트 환산과 이전 기록 보존', () => {
  const {run, click, input, read, localStorage} = harness({[storage]:JSON.stringify(fixture)});
  click('nav-tab',{tab:'diet'});
  const old = JSON.parse(run('JSON.stringify(state.diet)'));
  const meal = run('getTodayStr()');
  const query = '삶은 닭가슴살 150g';
  input({id:'foodSearchBox',value:query,dataset:{input:'food-search'}});
  const fid=run('foods().finder.search(ui.foodSearch).items[0].id');
  assert.match(read('foodDbList').innerHTML,/191 kcal/);
  click('fav-db-food',{fid,amount:'150'});
  const favorite = run('state.diet.presets.at(-1)');
  assert.equal(favorite.g,150);
  assert.equal(favorite.u,'인분');
  // 이전 버전에서 저장한 즐겨찾기를 열어도 기존 분량을 따른다.
  favorite.u='배';
  click('pick-preset-food',{pid:favorite.id});
  assert.equal(run('ui.pickFoodItem.u'),'인분');
  assert.equal(favorite.u,'배');
  assert.equal(run('calcPickMacros().cal'),191);
  click('set-pick-mode',{mode:'gram'});
  input({dataset:{input:'pick-gram'},value:'100'});
  assert.equal(run('calcPickMacros().cal'),127);
  click('confirm-pick-food');
  const saved = JSON.parse(localStorage.getItem(storage)).diet;
  assert.deepEqual(saved.presets.slice(0,-1),old.presets);
  const log = saved.logs[meal].pop();
  assert.equal(log.foodId,fid);
  assert.equal(log.cal,127);
  assert.equal(log.protein,28.1);
  if (!old.logs[meal]) delete saved.logs[meal];
  assert.deepEqual(saved.logs,old.logs);
  assert.equal(run('foodHistory().frequent.get('+JSON.stringify(fid)+')'),1);
  click('open-combo-modal');
  click('combo-add-item',{fid,amount:'150'});
  click('combo-add-item',{fid,amount:'150'});
  run('ui.comboDraftName="고단백"');
  click('save-combo');
  const item=run('state.diet.combos.at(-1).items[0]');
  assert.match(item.name,/300g/);
  assert.equal(item.cal,381);
  assert.equal(item.protein,84.3);
  assert.ok(run('isValidBackupPayload(state)'));
});

test('예전 식단을 반으로 줄인 뒤 다시 늘려도 원래 영양값과 날짜를 유지한다', () => {
  const {run,click,input,localStorage} = harness({[storage]:JSON.stringify(fixture)});
  click('nav-tab',{tab:'diet'});
  run('state.diet.selectedDate="2026-12-10"');
  const item = () => JSON.parse(localStorage.getItem(storage)).diet.logs['2026-12-10'][0];
  click('edit-meal',{id:'ml_t1'});
  click('set-pick-mode',{mode:'gram'});
  assert.equal(run('ui.pickGram'),210);
  input({dataset:{input:'pick-gram'},value:'105'});
  click('confirm-pick-food');
  assert.deepEqual([item().name,item().cal,item().protein],['백미밥 0.5공기 (105g)',157,2.8]);
  click('edit-meal',{id:'ml_t1'});
  click('set-pick-mode',{mode:'count'});
  assert.equal(run('ui.pickQty'),0.5);
  click('set-pick-qty',{qty:'1'});
  run('state.diet.selectedDate="2026-12-11"');
  click('confirm-pick-food');
  const {portion,...rest} = item();
  assert.deepEqual(rest,fixture.diet.logs['2026-12-10'][0]);
  assert.equal(portion.g,210);
  assert.ok(run('isValidBackupPayload(state)'));
  assert.equal(run('state.diet.logs["2026-12-10"][0].portion.qty=0; isValidBackupPayload(state)'),false);
  click('edit-meal',{id:'ml_t2'});
  assert.equal(run('ui.pickFoodItem.g'),0);
  assert.equal(run('ui.pickFoodItem.u'),'인분');
  click('set-pick-qty',{qty:'2'});
  click('confirm-pick-food');
  const eggs = JSON.parse(localStorage.getItem(storage)).diet.logs['2026-12-11'];
  assert.deepEqual(eggs.map(e=>[e.name,e.cal]),[['삶은 계란 2개',150]]);
});

test('목록과 일치하는 예전 기록만 기준량을 복원하고, 다르면 그때의 영양값을 쓴다', () => {
  const {run,click} = harness();
  click('nav-tab',{tab:'diet'});
  const fid = run('foods().finder.search("햇반").items[0].id');
  click('pick-db-food',{fid,amount:'105'});
  click('confirm-pick-food');
  const row = run('state.diet.logs[state.diet.selectedDate][0]');
  delete row.portion;
  click('edit-meal',{id:row.id});
  assert.equal(run('ui.pickQty'),0.5);
  assert.equal(run('ui.pickFoodItem.g'),210);
  click('close-modal');
  row.cal = 170;
  click('edit-meal',{id:row.id});
  assert.equal(run('ui.pickFoodItem.g'),105);
  click('set-pick-qty',{qty:'2'});
  click('confirm-pick-food');
  const changed = run('state.diet.logs[state.diet.selectedDate][0]');
  assert.equal(changed.cal,340);
  assert.match(changed.name,/햇반 \(210g\)$/);
  assert.equal(changed.foodId,fid);
});

test('직접 입력한 음식 수정 시 즐겨찾기를 보존하고, 저장 실패 시 원래 기록으로 복구한다', () => {
  const {run,click,field,input,localStorage} = harness();
  click('nav-tab',{tab:'diet'});
  field('mMealName','수제 만두');
  field('mMealType','점심');
  field('mMealQty',2);
  for (const key of ['Cal','Carb','Pro','Fat','Sugar']) field('mMeal'+key,key==='Cal'?81:1).validity={badInput:false};
  click('save-meal');
  const rows = run('state.diet.logs[state.diet.selectedDate]');
  const original = rows[0];
  click('edit-meal',{id:original.id});
  assert.equal(run('ui.pickQty'),2);
  input({dataset:{input:'pick-qty'},value:'0'});
  click('confirm-pick-food');
  assert.equal(rows[0],original);
  click('set-pick-qty',{qty:'3'});
  const setItem = localStorage.setItem;
  localStorage.setItem = () => { throw Error('저장 공간 부족'); };
  click('confirm-pick-food');
  assert.equal(rows[0],original);
  assert.equal(run('ui.editingMeal.entry'),original);
  localStorage.setItem = setItem;
  click('confirm-pick-food');
  assert.equal(rows.length,1);
  assert.deepEqual([rows[0].name,rows[0].cal,rows[0].id],['수제 만두 3개',243,original.id]);
  assert.equal(run('state.diet.presets.at(-1).cal'),81);
  assert.equal(run('ui.editingMeal'),null);
});

test('둘러보기는 20개씩 표시하고 검색·분류 변경 시 처음으로 돌아간다', () => {
  const {run,click,read,input} = harness();
  click('nav-tab',{tab:'diet'});
  click('browse-foods');
  const html = run('renderFoodDbListHtml()');
  assert.equal((html.match(/class="food-pick"/g)||[]).length,20);
  click('food-page',{page:'1',combo:'false'});
  assert.match(read('foodDbList').innerHTML,/21–40/);
  click('food-cat',{cat:'음료·카페'});
  assert.equal(run('ui.foodPage'),0);
  input({value:'아아',dataset:{input:'food-search'}});
  assert.match(read('foodDbList').innerHTML,/아메리카노 아이스/);
  click('open-combo-modal');
  input({value:'맥날 빅맥',dataset:{input:'combo-food-search'}});
  assert.match(read('comboFoodMatches').innerHTML,/빅맥 버거/);
});
