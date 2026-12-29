// node --test tests/body-unit.cjs (Node 24)
// 앱의 Web Crypto 처리와 백업 형식을 실제로 사용한다. 브라우저 저장소만 메모리로 대체한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto, randomInt, randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appRoot = path.basename(__dirname) === 'work' ? '../project' : '..';
const html = fs.readFileSync(path.resolve(__dirname, appRoot, 'index.html'), 'utf8');
function section(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, '앱의 바디체크 함수 위치 확인 필요');
  return html.slice(a,b);
}
const code = [
  section('const BODY_PIN_KEY =', 'function bodyTx('),
  section('const bodyGet =', 'async function bodyKey('),
  section('async function bodyCommit(', 'function bodyArchivePanel('),
  `({body, BODY_META_KEY, BODY_PIN_KEY, bodyUnlock, bodyLock, bodyMeta, bodySaveMeta, bodyEncryptMemo,
    bodyReadMemo, bodyAddFiles, bodyReadFile, bodyExport, bodyImport})`
].join('\n');

function device() {
  const local = new Map(), media = new Map();
  const settings = {day:'2026-12-01', quota:false, afterAdd:null};
  const localStorage = {
    getItem: k => local.get(k) ?? null,
    setItem(k,v) {
      if (settings.quota) throw new Error('QuotaExceededError');
      local.set(k,v);
    }
  };
  // IndexedDB의 일괄 add는 한 키라도 중복이면 전체 변경을 취소한다.
  async function bodyTx(mode, run) {
    const pending = new Map(media);
    let added = false;
    const request = run({
      get: key => ({result:pending.get(key)}),
      add(file, key) {
        if (pending.has(key)) throw new Error('ConstraintError');
        pending.set(key,file); added = true;
      },
      delete: key => pending.delete(key)
    });
    if (mode === 'readwrite') {
      media.clear();
      pending.forEach((value,key) => media.set(key,value));
      if (added) settings.afterAdd?.();
    }
    return request?.result;
  }
  const api = vm.runInNewContext(code,{
    crypto:webcrypto, Blob, TextEncoder, TextDecoder, atob, btoa, localStorage, bodyTx,
    document: {hidden:false, getElementById:id => id === 'bodyDate' ? {value:settings.day} : null},
    render() {}, showToast() {}
  });
  return {
    ...api,local,media,settings,
    unlock: pin => api.bodyUnlock(pin,api.body.epoch),
    restore: (file,secret,current = () => true) => api.bodyImport(file,secret,api.body.key,current)
  };
}
const asBuffer = async blob => Buffer.from(await blob.arrayBuffer());
const pin = () => String(randomInt(100000,1000000));

test('바디체크 암호화, 호환성, 복원', async t => {
  const src = device(), dest = device();
  const oldPin = pin(), newPin = pin(), secret = randomBytes(24).toString('hex');
  const wrongPin = String((Number(oldPin) + 1) % 1000000).padStart(6,'0');
  const salt = randomBytes(8).toString('hex');
  const previous = JSON.stringify({salt,hash:createHash('sha256').update(salt+':'+oldPin).digest('hex')});
  const legacy = new Blob([randomBytes(110)],{type:'image/png'});
  const video = new Blob([randomBytes(4*1024*1024+321)],{type:'video/mp4'});
  const note = '새 운동 메모 ' + randomBytes(6).toString('hex');
  let full, archive;
  const untouched = () => {
    assert.equal(dest.media.size,0);
    assert.equal(dest.local.has(dest.BODY_META_KEY),false);
  };
  await t.test('기존 PIN 검증 후에만 새 형식으로 전환하고 원래 파일·메모를 유지한다',async () => {
    src.local.set(src.BODY_PIN_KEY,previous);
    src.media.set('mOld',legacy);
    src.bodySaveMeta([{id:'bOld',date:'2026-11-19',memo:'원본 메모',items:[{mid:'mOld',type:'img'}]}]);
    assert.equal(await src.unlock(wrongPin),false);
    assert.equal(src.local.get(src.BODY_PIN_KEY),previous);
    assert.equal(await src.unlock(oldPin),true);
    assert.equal(JSON.parse(src.local.get(src.BODY_PIN_KEY)).version,2);
    assert.equal(await src.bodyReadFile('mOld'),legacy);
    assert.equal(await src.bodyReadMemo(src.bodyMeta()[0],src.body.key),'원본 메모');
  });
  await t.test('새 영상은 4MB 경계를 넘어도 잠금 후 다시 열 수 있고 메모는 암호문으로 저장된다',async () => {
    await src.bodyAddFiles([video]);
    const list = src.bodyMeta();
    assert.equal(list.length,2);
    const id = list[1].items[0].mid;
    await src.bodyEncryptMemo(list[1],note,src.body.key);
    src.bodySaveMeta(list);
    assert.equal(src.local.get(src.BODY_META_KEY).includes(note),false);
    assert.ok(src.media.get(id).box instanceof Blob);
    src.bodyLock();
    assert.equal(src.body.key,null);
    await assert.rejects(src.bodyReadFile(id));
    assert.equal(await src.unlock(wrongPin),false);
    assert.equal(await src.unlock(oldPin),true);
    assert.ok((await asBuffer(await src.bodyReadFile(id))).equals(await asBuffer(video)));
    assert.equal(await src.bodyReadMemo(src.bodyMeta()[1],src.body.key),note);
  });
  await t.test('백업에 평문이나 원본 미디어가 없고 선택한 날짜만 따로 복원할 수 있다',async () => {
    full = await src.bodyExport(secret,'','',src.body.key);
    archive = await asBuffer(full);
    assert.equal(archive.includes(note) || archive.includes('원본 메모') || archive.includes(await asBuffer(legacy)),false);
    const subset = await src.bodyExport(secret,'2026-11-01','2026-11-30',src.body.key);
    const partial = device();
    await partial.unlock(pin());
    await partial.restore(subset,secret);
    assert.equal(partial.bodyMeta().length,1);
    assert.equal(partial.bodyMeta()[0].date,'2026-11-19');
    assert.equal(await partial.bodyReadMemo(partial.bodyMeta()[0],partial.body.key),'원본 메모');
    await assert.rejects(src.bodyExport(secret,'2027-01-01','',src.body.key),/empty/);
  });
  await dest.unlock(newPin);
  await t.test('틀린 암호, 목차 손상, 영상 변조, 잘림, 초과 바이트는 기록 반영 전에 거부한다',async () => {
    await assert.rejects(dest.restore(full,secret+'!'));
    untouched();
    const corrupt = index => {
      const bytes = Buffer.from(archive);
      bytes[index] ^= 1;
      return bytes;
    };
    for (const bytes of [corrupt(25),corrupt(archive.length-1),archive.subarray(0,-1),Buffer.concat([archive,Buffer.of(0)])]) {
      await assert.rejects(dest.restore(new Blob([bytes]),secret));
      untouched();
    }
  });
  await t.test('복원 취소와 저장 공간 부족 시 새 미디어가 남지 않는다',async () => {
    let active = true;
    dest.settings.afterAdd = () => { active = false; };
    await assert.rejects(dest.restore(full,secret,() => active));
    untouched();
    dest.settings.afterAdd = null;
    dest.settings.quota = true;
    await assert.rejects(dest.restore(full,secret),/QuotaExceeded/);
    untouched();
    dest.settings.quota = false;
  });
  await t.test('다른 기기 키로 다시 암호화하고 날짜가 같은 기존 메모를 지키며 중복 복원을 건너뛴다',async () => {
    const existing = new Blob(['existing'],{type:'image/jpeg'});
    await dest.bodyAddFiles([existing]);
    const list = dest.bodyMeta();
    await dest.bodyEncryptMemo(list[0],'지켜야 할 메모',dest.body.key);
    dest.bodySaveMeta(list);
    const id = list[0].items[0].mid;
    assert.match(await dest.restore(full,secret),/2개 복원/);
    dest.bodyLock();
    assert.equal(await dest.unlock(newPin),true);
    assert.equal(dest.media.size,3);
    assert.equal(await (await dest.bodyReadFile(id)).text(),'existing');
    assert.equal(await dest.bodyReadMemo(dest.bodyMeta()[0],dest.body.key),'지켜야 할 메모');
    const videoId = dest.bodyMeta()[0].items.find(i => i.type === 'video').mid;
    assert.ok((await asBuffer(await dest.bodyReadFile(videoId))).equals(await asBuffer(video)));
    assert.ok((await asBuffer(await dest.bodyReadFile('mOld'))).equals(await asBuffer(legacy)));
    const before = dest.local.get(dest.BODY_META_KEY);
    assert.match(await dest.restore(full,secret),/변경한 내용이 없어요/);
    assert.equal(dest.media.size,3);
    assert.equal(dest.local.get(dest.BODY_META_KEY),before);
  });
});
