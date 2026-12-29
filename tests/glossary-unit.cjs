// node tests/glossary-unit.cjs — 교정본이 바뀌면 단어가 엉뚱한 문장에 붙지 않도록 위치를 확인한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = id => JSON.parse(fs.readFileSync(path.join(__dirname,'../books',id+'.json'),'utf8'));
const dictionary = read('glossary');
const books = ['tao','peace','contract','war','diamond','gita','mind','yoga','hegel','wage'];
const keys = new Set();
let links=0;
assert.equal(dictionary.version,1);
for (const id of books) {
  const book=read(id), words=dictionary.entries.filter(w=>w.book===id);
  assert.equal(book.revision,dictionary.revision);
  assert.deepEqual(dictionary.titles[id],book.chapters.map(c=>c.title));
  assert.ok(words.length>0,id);
  const chapters=book.chapters.map(c=>c.paragraphs.join(''));
  const used=chapters.map(()=>new Set());
  for (const w of words) {
    const key=id+':'+w.term;
    assert.ok(!keys.has(key),key);
    keys.add(key);
    for (const text of [w.term,w.meaning,w.example]) {
      assert.ok(typeof text==='string' && text.trim() && !text.includes('�'),key);
    }
    assert.ok(w.refs.includes(id) && w.points.length>0,key);
    for (const ref of w.refs) {
      const [title,link]=dictionary.sources[ref];
      assert.ok(title && new URL(link).protocol==='https:',key);
    }
    for (const [chapter,start] of w.points) {
      assert.ok(Number.isSafeInteger(start) && start>=0 && chapters[chapter]?.startsWith(w.term,start),key);
      for(let i=start;i<start+w.term.length;i++){
        assert.ok(!used[chapter].has(i),key+' 링크 중복');
        used[chapter].add(i);
      }
      links++;
    }
  }
  assert.ok(used.every(s=>s.size),id+' 단어 연결이 없는 장');
}
assert.equal(keys.size,dictionary.entries.length);
console.log(books.length+'권 · '+keys.size+'개 풀이 · '+links+'곳 본문 연결 확인');
