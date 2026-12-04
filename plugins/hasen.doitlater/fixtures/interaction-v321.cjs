// Plugin regressions for 3.2.1; native draft lifecycle is documented separately.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),ctx);
const T=Date.parse('2026-12-03T05:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'},cp=x=>JSON.parse(JSON.stringify(x));
const a=(s,id,form={},now=T)=>cp(ctx.action({now,settings,storage:s,action:{id,form}}));
const r=(s,now=T)=>cp(ctx.refresh({now,settings,storage:s}));
function seed(){let s=a(null,'add-main',{main:'主事'}).storage;return a(s,'add-note',{capture:'小事'}).storage;}
function nodes(o){const list=[];function walk(ns){for(const n of ns){list.push(n);if(n.group)walk(n.group);}}walk(o.canvas.nodes);return list;}
let passed=0,failed=0;function test(name,run){try{run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
for(const kind of ['focus','side','rest'])test(kind+' timer completion creates one banner and respects cooldown',()=>{
 let s=seed();if(kind==='side')s=a(s,'pick-n2').storage;
 s=a(s,kind==='focus'?'start-focus':kind==='side'?'start-side':'start-rest').storage;
 let out=r(s,s.timer.endAtMs);assert.equal(out.storage.timer.status,'finished');assert(out.notice);assert.equal(out.storage.lastNoticeAt,s.timer.endAtMs);
 assert(!r(out.storage,s.timer.endAtMs+61000).notice);
});
test('manual reminder notice still works after a timer finishes',()=>{
 let s=a(seed(),'start-rest').storage,end=s.timer.endAtMs;s.notes.push({id:'n3',type:'reminder',text:'约定提醒',done:false,deletedAt:0,createdAt:T,atMs:end+1000,leadMinutes:0,earlySentAt:0,dueSentAt:0});s.nextId=4;
 let out=r(s,end);assert(out.notice);out=r(out.storage,end+1000);assert(!out.notice);out=r(out.storage,end+60000);assert(out.notice&&out.notice.title.includes('约定提醒'));
});
test('switching to main pauses the side task and resumes original main exactly',()=>{
 let s=a(seed(),'start-focus').storage;s=a(s,'pause',{},T+10444).storage;s=a(s,'pick-n2',{},T+10444).storage;s=a(s,'start-side',{},T+10444).storage;
 let out=a(s,'switch-main',{},T+20999);s=out.storage;assert.equal(s.timer.kind,'focus');assert.equal(s.timer.status,'running');
 assert.equal(s.timer.remainingMs,1489556);assert.equal(s.timer.endAtMs,T+20999+1489556);
 assert.equal(s.notes[0].done,false);assert.equal(s.notes[0].savedMs,589445);
 assert(nodes(a(a(s,'pause',{},T+22000).storage,'start-side',{},T+22000)).some(n=>n.hit&&n.hit.action==='switch-main'));
});
test('side task progress survives reload and can resume after main work',()=>{
 let s=a(seed(),'start-focus').storage;s=a(s,'pause',{},T+1000).storage;s=a(s,'pick-n2',{},T+1000).storage;s=a(s,'start-side',{},T+1000).storage;
 s=a(s,'switch-main',{},T+6655).storage;s=r(s,T+7000).storage;s=a(s,'pause',{},T+10000).storage;s=a(s,'start-side',{},T+10000).storage;
 assert.equal(s.timer.kind,'side');assert.equal(s.timer.remainingMs,594345);assert.equal(s.timer.duration,600);
});
test('finished or completed side task does not restart from a stale saved remainder',()=>{
 let s=a(seed(),'pick-n2').storage;s=a(s,'start-side').storage;s=a(s,'pause',{},T+2000).storage;s=a(s,'resume',{},T+3000).storage;
 s=r(s,s.timer.endAtMs).storage;assert.equal(s.notes[0].savedMs,0);s=a(s,'start-side',{},T+1000000).storage;assert.equal(s.timer.remainingMs,600000);
 s=a(s,'finish-side',{},T+1000100).storage;assert.equal(s.notes[0].savedMs,0);assert.equal(s.notes[0].done,true);
});
test('draft-save keeps the editor open and preserves spaces/newlines/deleted content across refresh',()=>{
 let s=a(seed(),'tab-idea').storage;s=a(s,'expand-idea',{capture:'最初'}).storage;
 const latest='最初\n继续写了 空格，删除后留下的内容';
 const draftOut=a(s,'save-idea-draft',{edit:latest});assert(nodes(draftOut).some(n=>n.text==='草稿已暂存，继续写'));s=draftOut.storage;assert.equal(s.ui.right,'idea-edit');assert.equal(s.drafts.edit,latest);
 const out=r(s,T+61000);assert.equal(out.status.fields.find(f=>f.key==='edit').value,latest);
 assert(out.status.actions.some(x=>x.id==='save-idea-draft'));
 s=a(out.storage,'save-edit',{edit:latest},T+62000).storage;assert.equal(s.notes.find(e=>e.type==='idea').text,latest);
});
test('settings uses the supplied SVG asset rather than procedural sun rays',()=>{
 const out=r(seed());assert(nodes(out).some(n=>n.image==='settings.svg'));
 assert(fs.existsSync(path.join(__dirname,'../settings.svg')));
});
console.log(passed+' passed, '+failed+' failed');if(failed)process.exitCode=1;
