// 설치 없이 Node로 실행하는 기능 테스트용 환경. 실제 브라우저 화면 테스트는 run.js에서 한다.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').split('<script>')[1].split('</script>')[0];
module.exports = function harness(seed = {}, sourceCode=source) {
  const nodes = new Map(), data = new Map(Object.entries(seed)), handlers = new Map();
  const noop = () => {};
  const localStorage = {
    getItem: k => data.has(k) ? data.get(k) : null,
    setItem(k,v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); }
  };
  function read(id) {
    if (!nodes.has(id)) {
      const classes = new Set();
      nodes.set(id, {
        id, value:'', checked:false, dataset:{}, isConnected:true, textContent:'', innerHTML:'',
        classList: { add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),
                     toggle(k,v) { if(v ?? !classes.has(k)) classes.add(k); else classes.delete(k); } },
        setAttribute(k,v) { this[k]=v; }, getAttribute(k) { return this[k]; },
        removeAttribute(k) { delete this[k]; }, closest:()=>null,
        matches:()=>false, focus:noop, select:noop, blur:noop, scrollIntoView:noop, setSelectionRange:noop,
        replaceChildren:noop, addEventListener(type, listener) { this['on'+type]=listener; },
        querySelector:()=>null, querySelectorAll:()=>[], style:{setProperty:noop}
      });
    }
    return nodes.get(id);
  }
  const document = {
    hidden:false, documentElement:read('root'), body:read('body'), getElementById:read,
    addEventListener(type, fn) { if(!handlers.has(type)) handlers.set(type,[]); handlers.get(type).push(fn); },
    querySelector:q=>q.startsWith('#') ? nodes.get(q.slice(1)) || null : null,
    querySelectorAll: q=>q === '.topbar, #appMain, #storageIssue, #tabbar, #readPanel'
      ? ['topbar','appMain','storageIssue','tabbar','readPanel'].map(read) : [],
    createElement:tag => read('test-'+tag)
  };
  const api = {console,document,localStorage, navigator:{}, location:{protocol:'file:'}, crypto:webcrypto,
    setInterval:noop, setTimeout:noop,clearTimeout:noop,clearInterval:noop,requestAnimationFrame:noop,
    addEventListener:noop,matchMedia:()=>({matches:true}), scrollTo:noop, innerHeight:844,
    TextEncoder,TextDecoder,structuredClone,atob,btoa,Blob,URL,FileReader:class {
      readAsText(file) { this.done=this.onload({target:{result:file.text}}); }
    }};
  api.window=api;
  const context=vm.createContext(api);
  const run = src=>vm.runInContext(src, context, {filename:'journal.js',timeout:3000});
  run(sourceCode);
  function dispatch(type,target) {
    const e = {target, stopPropagation:noop, preventDefault:noop};
    for(const listener of handlers.get(type)||[]) listener(e);
  }
  function click(action,dataset={}) {
    const target = {...read('trigger'),dataset:{action,...dataset},closest:q=>q==='[data-action]'?target:null};
    dispatch('click',target);
    run('undoSnap.pending = null');
  }
  const field=(id,val)=>{const el=read(id);el.value=String(val);return el;};
  const input=target=>dispatch('input',Object.assign(read(target.id || 'field'),{dataset:{}},target));
  return {run,read,field,click,input,data,localStorage,dispatch};
};
