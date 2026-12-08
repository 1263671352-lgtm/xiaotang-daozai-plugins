// Long-record capacity, Unicode fidelity and non-destructive legacy cleanup.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),ctx);
const T=Date.parse('2026-12-04T02:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'},cp=v=>JSON.parse(JSON.stringify(v));
const r=s=>cp(ctx.refresh({now:T,settings,storage:s})),a=(s,id,form={})=>cp(ctx.action({now:T,settings,storage:s,action:{id,form}}));
function filled(count=270){
 const s=r(null).storage;s.selectedMain='n1';s.ui.left='list';s.ui.listExpanded=true;s.nextId=2000;
 const make=(j,note)=>Object.assign({id:'n'+(note?1001+j:1+j),type:'task',text:('合成事项'+String(j).padStart(3,'0').replace(/\d/g,c=>'〇一二三四五六七八九'[Number(c)])+'中文内容'.repeat(20)).slice(0,80),done:false,deletedAt:0,createdAt:T-j},note?{atMs:0,leadMinutes:0,earlySentAt:0,dueSentAt:0}:{savedMs:0,savedDuration:0});
 s.mainTasks=Array.from({length:count},(_,j)=>make(j,false));s.notes=Array.from({length:count},(_,j)=>make(j,true));return s;
}
let passed=0,failed=0;function test(name,run){try{run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
test('text sanitation preserves exact Unicode truncation and newline rules',()=>{
 for(const [input,max,multi] of [['汉'.repeat(80),80,false],['😀'.repeat(80),80,false],['甲😀乙😀丙',4,false],[' 甲\r\n乙\t丙\u0000丁 ',80,true],['甲\r\n乙\t丙\u0000丁',80,false],['a\ud800b\udc00c',4,true],['甲😀乙',2,false],['\t甲\n乙\r丙\t',3,true]]){
  const cleaned=String(input).replace(/\r\n?/g,'\n').replace(multi?/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g:/[\x00-\x1F\x7F]/g,' ');
  assert.equal(ctx.text(input,max,multi),Array.from(cleaned.trim()).slice(0,max).join(''));
 }
 assert.equal(ctx.block(' 甲\r\n😀\n乙\t ',5),Array.from(' 甲\n😀\n乙\t ').slice(0,5).join(''));
});
test('270 long Chinese entries per list survive refresh byte for byte',()=>{
 const s=filled(),out=r(s);assert(Buffer.byteLength(JSON.stringify(s))>200000);
 assert.deepEqual(out.storage.mainTasks.map(e=>e.text),s.mainTasks.map(e=>e.text));assert.deepEqual(out.storage.notes.map(e=>e.text),s.notes.map(e=>e.text));
});
test('legacy records beyond the new-write budget still open and remain reachable',()=>{
 const s=filled(310),out=r(s);assert(Buffer.byteLength(JSON.stringify(s))>220*1024);
 assert.equal(out.storage.mainTasks.length,310);assert.equal(out.storage.notes.length,310);
 const seen=new Set();let current=out;
 for(let n=0;n<200;n++){const nodes=[];function walk(ns){for(const v of ns){nodes.push(v);if(v.group)walk(v.group);}}walk(current.canvas.nodes);
  for(const v of nodes)if(v.hit&&v.hit.action.startsWith('toggle-done-')&&Number(v.hit.action.slice(13))>=1001)seen.add(v.hit.action.slice(12));
  if(!nodes.some(v=>v.hit&&v.hit.action==='notes-more'))break;current=a(current.storage,'notes-more');
 }
 assert.equal(seen.size,310);
});
test('large-list cleanup and undo never remove unrelated old records',()=>{
 let s=filled(),before=s.mainTasks.map(e=>e.id+':'+e.text),out=a(s,'delete-n1');assert.equal(out.storage.mainTasks.filter(e=>!e.deletedAt).length,269);
 out=a(out.storage,'undo-delete');assert.deepEqual(out.storage.mainTasks.map(e=>e.id+':'+e.text),before);
 out=a(out.storage,'delete-n1001');out=a(out.storage,'delete-n1002');assert(!out.storage.notes.some(e=>e.id==='n1001'));assert.equal(out.storage.notes.filter(e=>!e.deletedAt).length,268);
});
test('UTF-8 admission accounting matches the actual serialized byte count',()=>{
 for(const value of [{text:'汉'.repeat(1000)},{text:'😀'.repeat(1000)}, {text:'aé中😀\ud800\n"\\'}, filled(270)])
  assert.equal(ctx.bytes(value),Buffer.byteLength(JSON.stringify(value)));
});
test('legacy string-coercible IDs cannot collide with newly allocated IDs',()=>{
 const s=r(null).storage;s.nextId=1;s.mainTasks=[{id:['n1'],type:'task',text:'保留的旧记录',done:false,deletedAt:0,createdAt:T,savedMs:0,savedDuration:0}];
 let out=a(s,'add-main',{main:'新记录'});out=r(out.storage);
 assert.equal(out.storage.mainTasks.length,2);assert(out.storage.mainTasks.some(e=>e.text==='保留的旧记录'));assert(out.storage.mainTasks.some(e=>e.id==='n2'));
});
console.log(passed+' passed, '+failed+' failed');if(failed)process.exitCode=1;
