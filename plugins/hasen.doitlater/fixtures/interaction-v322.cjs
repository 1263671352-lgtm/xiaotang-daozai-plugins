// Continuous lists and unfinished main counts, 3.2.2.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),ctx);
const T=Date.parse('2026-12-03T05:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'},cp=x=>JSON.parse(JSON.stringify(x));
const a=(s,id,form={},now=T)=>cp(ctx.action({now,settings,storage:s,action:{id,form}}));
const r=s=>cp(ctx.refresh({now:T,settings,storage:s}));
function entries(n,main=false,type='task'){return Array.from({length:n},(_,j)=>({id:'n'+(main?1001+j:1+j),type,text:(main?'正事':'记录')+j,done:false,deletedAt:0,createdAt:T-j,atMs:type==='reminder'?T+(j+1)*60000:0,leadMinutes:0,earlySentAt:0,dueSentAt:0,savedMs:0,savedDuration:0}));}
function seed(m=0,n=0,type='task'){let s=r(null).storage;s.mainTasks=entries(m,true);s.notes=entries(n,false,type);s.selectedMain=m?'n1001':null;s.nextId=2000;s.type=type;return s;}
function nodes(o){const list=[];function walk(ns){for(const n of ns){list.push(n);if(n.group)walk(n.group);}}walk(o.canvas.nodes);return list;}
const actions=o=>nodes(o).filter(n=>n.hit).map(n=>n.hit.action);
function scrolling(o,prefix){return nodes(o).find(n=>n.scroll&&n.id.startsWith(prefix));}
let passed=0,failed=0;function test(name,run){try{run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
test('main count excludes completed and deleted entries and updates on restore',()=>{
 let s=seed(4);s.mainTasks[1].done=true;s.mainTasks[2].deletedAt=T;s.pins.main='n1002';
 let out=r(s);assert(nodes(out).some(n=>n.text==='2项'));
 out=a(out.storage,'toggle-done-n1001');assert(nodes(out).some(n=>n.text==='1项'));
 out=a(out.storage,'toggle-done-n1002');assert(nodes(out).some(n=>n.text==='2项'));
 out=a(out.storage,'toggle-done-n1004');out=a(out.storage,'toggle-done-n1002');assert(nodes(out).some(n=>n.text==='0项'));
});
test('left selected row and completed check use red while right stays green',()=>{
 const e=entries(1,true)[0],selected=ctx.row(e,0,0,127,26,true,true,null,true);
 assert(selected.some(n=>n.text===e.text&&n.fill===ctx.C.accent));
 assert(!selected.some(n=>n.stroke===ctx.C.note||n.fill===ctx.C.note));
 e.done=true;const done=ctx.row(e,0,0,127,26,true,false,null,true);assert(done.some(n=>n.circle&&n.stroke===ctx.C.accent));
 const side=ctx.row(entries(1)[0],0,0,227,26,true,true,null,false);assert(side.some(n=>n.text&&n.fill===ctx.C.note));
});
for(const type of ['task','reminder','idea'])test(type+' ordinary list includes all six entries in one scroll group',()=>{
 let s=seed(0,6,type),out=r(s),g=scrolling(out,'notes-');assert(g);assert(g.scroll.content>g.clip[3]);
 for(let j=0;j<6;j++)assert(actions(out).includes('toggle-done-n'+(j+1)),'missing n'+j);
 assert(!actions(out).some(id=>/^note-(next|prev)$/.test(id)));
 assert(!actions(out).includes('notes-more'));assert(!actions(out).includes('notes-back'));
});
test('ordinary main list includes six entries with no page or batch controls',()=>{
 let s=seed(6,0);s.ui.left='list';let out=r(s),g=scrolling(out,'main-');assert(g);assert(g.scroll.content>g.clip[3]);
 for(let j=0;j<6;j++)assert(actions(out).includes('toggle-done-n'+(1001+j)),'missing m'+j);
 assert(!actions(out).some(id=>/^main-(next|prev|more|back)$/.test(id)));
});
test('draw reaches a far item, reveals it below the pin, and resets the scroll identity',()=>{
 let s=seed(0,40);s.notes[39].done=true;s.pins.task='n1';
 vm.runInContext('Math.random=function(){return 0.99;}',ctx);
 const before=r(s),out=a(s,'draw');assert.equal(out.storage.pickedId,'n39');
 assert(actions(out).includes('pick-n39'));assert(actions(out).includes('pin-n1'));
 const g=scrolling(out,'notes-');assert(g.group.some(n=>n.hit&&n.hit.action==='pick-n39'));assert.notEqual(g.id,scrolling(before,'notes-').id);
 const first=g.group.find(n=>n.hit&&n.hit.action.startsWith('pick-'));assert.equal(first.hit.action,'pick-n39');
 assert.deepEqual(out.storage.notes.map(e=>e.id),s.notes.map(e=>e.id),'storage order must stay unchanged');
 const again=a(out.storage,'draw');assert.notEqual(again.storage.pickedId,'n39');
});
test('large lists expose every record through explicit batches without exceeding SDK limits',()=>{
 let s=seed(30,40);s.ui.left='list';s.pins.main='n1030';s.pins.task='n40';
 let out=r(s);assert(actions(out).includes('main-more'));assert(actions(out).includes('notes-more'));
 const allMain=new Set(),allNotes=new Set();
 for(const [prefix,collect,expected,pin] of [['main',allMain,30,'n1030'],['notes',allNotes,40,'n40']]){
  let current=out,guard=0;
  do{
   const ns=nodes(current),ids=actions(current);assert(ns.filter(n=>n.hit).length<=64);assert(ns.length<=1500);
   const noStorage={...current};delete noStorage.storage;assert(Buffer.byteLength(JSON.stringify(noStorage))<=65536);
   assert(ids.includes('pin-'+pin));
   for(const id of ids)if(id.startsWith('toggle-done-')){const entry=id.slice(12);if(s[prefix==='main'?'mainTasks':'notes'].some(e=>e.id===entry))collect.add(entry);}
   if(!ids.includes(prefix+'-more'))break;current=a(current.storage,prefix+'-more');guard++;
  }while(guard<100);
  assert.equal(collect.size,expected);assert(guard<100);assert(actions(current).includes(prefix+'-back'));
 }
});
test('batches remain safe alongside running main controls and reminder wheel',()=>{
 let s=seed(30,1,'reminder');s=a(s,'start-focus').storage;s.ui.left='list';s=a(s,'open-n1').storage;
 const out=r(s);assert(nodes(out).filter(n=>n.hit).length<=64);assert(actions(out).includes('save-reminder'));
});
test('pinned lists always leave a full scrollable row in every type',()=>{
 for(const type of ['task','reminder','idea']){
  let s=seed(0,40,type);s.pins[type]='n1';const out=r(s),g=scrolling(out,'notes-');assert(g,'missing scroll for '+type);
  assert(g.clip[3]>=(type==='idea'?48:type==='reminder'?32:27),'clipped entire rows for '+type);
 }
});
test('back returns to the prior batch start when the adaptive capacity changes',()=>{
 let out=r(seed(30,40));out=a(out.storage,'notes-more');const start=out.storage.ui.noteStart;
 out=a(out.storage,'list-main');out=a(out.storage,'notes-more');out=a(out.storage,'notes-back');assert.equal(out.storage.ui.noteStart,start);
});
test('opening the last visible task menu keeps that row and edit action visible in its batch',()=>{
 let out=r(seed(20,40));out=a(out.storage,'list-main');
 const picks=actions(out).filter(id=>id.startsWith('pick-')),target=picks[picks.length-1].slice(5);
 out=a(out.storage,'menu-'+target);assert(actions(out).includes('open-'+target),'menu disappeared after budget adjustment');
 const g=scrolling(out,'notes-');assert(g&&g.group.some(n=>n.hit&&n.hit.action==='open-'+target));
});
test('menu at the hit-budget edge is retained and revealed after capacity shrinks',()=>{
 let out=r(seed(0,10));assert(actions(out).includes('menu-n10'));
 out=a(out.storage,'menu-n10');assert(actions(out).includes('open-n10'));
 const g=scrolling(out,'notes-');assert(g);assert.equal(g.group.find(n=>n.hit&&n.hit.action.startsWith('pick-')).hit.action,'pick-n10');
});
test('main batching starts only when the real canvas budget is exceeded',()=>{
 let s=seed(14,0);s.ui.left='list';const out=r(s);assert(!actions(out).includes('main-more'));
 for(let j=0;j<14;j++)assert(actions(out).includes('toggle-done-n'+(1001+j)));
});
console.log(passed+' passed, '+failed+' failed');if(failed)process.exitCode=1;
