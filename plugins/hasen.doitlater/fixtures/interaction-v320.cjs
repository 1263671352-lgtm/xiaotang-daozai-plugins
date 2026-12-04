// Run from this directory: node fixtures/interaction-v320.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),ctx);
const T=Date.parse('2026-12-03T00:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'},tz={offset_minutes:480};
const cp=x=>JSON.parse(JSON.stringify(x));
const call=(s,id,form={},now=T,cfg=settings)=>cp(ctx.action({now,tz,settings:cfg,storage:s,action:{id,form}}));
const refresh=(s,now=T,cfg=settings)=>cp(ctx.refresh({now,tz,settings:cfg,storage:s}));
function nodes(o){const a=[];function walk(ns){for(const n of ns){a.push(n);if(n.group)walk(n.group);}}walk(o.canvas.nodes);return a;}
function seed(type='task'){let s=call(null,'add-main',{main:'正事一'}).storage;s=call(s,'add-main',{main:'正事二'}).storage;s=call(s,'tab-'+type).storage;
 if(type==='reminder'){s=call(s,'add-note',{capture:'抢票'}).storage;return call(s,'save-reminder',{capture:'抢票'}).storage;}
 return call(s,'add-note',{capture:type==='idea'?'突然想到的想法':'待会点外卖'}).storage;
}
let passed=0,failed=0;function test(name,run){try{run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
for(const type of ['task','reminder','idea'])test(type+' completion remains visible, is struck and can be restored',()=>{
 let s=seed(type),e=s.notes[0];s.type=type;s.ui.right='list';let out=call(s,'toggle-done-'+e.id);
 assert.equal(out.storage.notes[0].done,true);assert.equal(out.storage.notes.length,1);
 assert(nodes(out).some(n=>n.hit&&n.hit.action==='toggle-done-'+e.id));
 assert(nodes(out).some(n=>n.id==='strike-'+e.id));assert.equal(ctx.orderedNotes(out.storage).length,1);
 out=call(out.storage,'toggle-done-'+e.id);assert.equal(out.storage.notes[0].done,false);assert(!nodes(out).some(n=>n.id==='strike-'+e.id));
});
test('main finish retains the row and checkbox restore does not restart time',()=>{
 let s=seed();s=call(s,'start-focus').storage;s=call(s,'finish-main').storage;
 const done=s.mainTasks.find(e=>e.id==='n2');assert.equal(done.done,true);assert.equal(s.mainTasks.length,2);
 assert.equal(ctx.orderedMain(s).length,2);s=call(s,'toggle-done-n2').storage;assert.equal(s.mainTasks.find(e=>e.id==='n2').done,false);assert.equal(s.timer.status,'idle');
});
test('checkbox completing the timed main stops it and selects only pending work',()=>{
 let s=call(seed(),'start-focus').storage;s=call(s,'toggle-done-n2').storage;
 assert.equal(s.timer.status,'idle');assert.equal(s.selectedMain,'n1');
 s=call(s,'toggle-done-n1').storage;assert.equal(s.selectedMain,null);
});
test('checkbox completing a side task restores paused main exactly',()=>{
 let s=call(seed(),'start-focus').storage;s=call(s,'pause',{},T+10444).storage;
 s=call(s,'pick-n3').storage;s=call(s,'start-side').storage;s=call(s,'toggle-done-n3').storage;
 assert.equal(s.notes[0].done,true);assert.equal(s.timer.kind,'focus');assert.equal(s.timer.status,'paused');assert.equal(s.timer.remainingMs,1489556);
});
test('finished side action retains its item and random excludes completed records',()=>{
 let s=seed();s=call(s,'pick-n3').storage;s=call(s,'start-side').storage;s=call(s,'finish-side').storage;
 assert.equal(s.notes.length,1);assert.equal(s.notes[0].done,true);s=call(s,'draw').storage;assert.equal(s.pickedId,null);
});
test('completed record can be pinned, deleted and undo preserves completion',()=>{
 let s=call(seed(),'toggle-done-n3').storage;s=call(s,'pin-n3').storage;assert.equal(s.pins.task,'n3');
 s=call(s,'delete-n3').storage;assert(s.notes[0].deletedAt);assert.equal(ctx.orderedNotes(s).length,0);
 s=call(s,'undo-delete').storage;assert.equal(s.notes[0].done,true);assert.equal(s.pins.task,'n3');assert.equal(ctx.orderedNotes(s).length,1);
});
test('old hidden completed records reappear on reload without resetting completion',()=>{
 let s=seed();s.notes[0].done=true;s.mainTasks[0].done=true;s=refresh(s).storage;
 assert.equal(ctx.orderedNotes(s).length,1);assert.equal(ctx.orderedMain(s).length,2);assert.equal(s.notes[0].done,true);assert.equal(s.selectedMain,'n1');
});
test('restored reminder is armed again, while completed reminder stays silent',()=>{
 let s=seed('reminder');s.notes[0].atMs=T+600000;s.notes[0].done=true;s.notes[0].dueSentAt=T;s.notes[0].earlySentAt=T;
 assert(!refresh(s,T+600000).notice);s=call(s,'toggle-done-n3').storage;
 assert.equal(s.notes[0].dueSentAt,0);assert.equal(s.notes[0].earlySentAt,0);assert(refresh(s,T+600000).notice);
});
for(const kind of ['focus','side','rest'])test(kind+' end sends one banner and removes collapsed pinned content',()=>{
 let s=seed();if(kind==='side')s=call(s,'pick-n3').storage;
 s=call(s,kind==='focus'?'start-focus':kind==='side'?'start-side':'start-rest').storage;
 const end=s.timer.endAtMs;let out=refresh(s,end);assert.equal(out.storage.timer.status,'finished');assert(!out.pinned);assert(out.notice);
 out=refresh(out.storage,end+61000);assert(!out.pinned);assert(!out.notice);
});
test('island settings preserve draft and edit distinct durations for next sessions',()=>{
 let s=call(seed(),'settings-open',{capture:'还没提交的内容'}).storage;assert.equal(s.ui.settingsOpen,true);
 s=call(s,'duration-focus-plus').storage;s=call(s,'duration-side-minus').storage;s=call(s,'duration-rest-plus').storage;
 assert.deepEqual(cp(ctx.durations({settings},s)),{focus:1560,side:540,rest:360});
 s=call(s,'settings-close').storage;assert.equal(s.ui.settingsOpen,false);assert.equal(s.drafts.capture,'还没提交的内容');
 s=call(s,'start-focus').storage;assert.equal(s.timer.duration,1560);
});
test('duration numeric editor validates, keeps bad draft, saves and reloads',()=>{
 let s=call(seed(),'settings-open').storage;s=call(s,'duration-edit-side').storage;
 let out=call(s,'submit-capture',{capture:'0'});assert.equal(out.storage.ui.settingsEdit,'side');assert.equal(out.storage.drafts.minutes,'0');
 out=call(out.storage,'submit-capture',{capture:'8'});assert.equal(out.storage.ui.settingsEdit,null);assert.equal(ctx.durations({settings},refresh(out.storage).storage).side,480);
});
test('settings changes do not jump running or resumed time; reset uses new duration',()=>{
 let s=call(seed(),'start-focus').storage,end=s.timer.endAtMs;s=call(s,'settings-open').storage;s=call(s,'duration-focus-plus').storage;
 assert.equal(s.timer.endAtMs,end);assert.equal(s.timer.duration,1500);s=call(s,'pause',{},T+500).storage;
 s=call(s,'duration-focus-plus').storage;s=call(s,'resume',{},T+1000).storage;assert.equal(s.timer.remainingMs,1499500);
 s=call(s,'reset-timer',{},T+1000).storage;assert.equal(s.timer.duration,1620);assert.equal(s.timer.status,'paused');
});
test('host duration setting changes supersede old island preference without resurrection',()=>{
 let s=call(seed(),'settings-open').storage;s=call(s,'duration-focus-plus').storage;
 const changed={...settings,focus_minutes:'40'};s=refresh(s,T,changed).storage;
 assert.equal(ctx.durations({settings:changed},s).focus,2400);
 s=refresh(s,T,settings).storage;assert.equal(ctx.durations({settings},s).focus,1500);
});
test('completed-row hit targets remain within the SDK budget in both lists',()=>{
 let s=seed();for(let j=4;j<14;j++)s=call(s,'add-note',{capture:'事项'+j}).storage;
 for(let j=0;j<8;j++)s=call(s,'add-main',{main:'主事'+j}).storage;
 s=call(s,'list-main').storage;const out=refresh(s);assert(nodes(out).filter(n=>n.hit).length<=64);
});

test('reminder wheel plus running main list and pin stays inside 64 hit regions',()=>{
 let s=seed();s=call(s,'add-main',{main:'主事三'}).storage;s=call(s,'add-main',{main:'主事四'}).storage;
 s=call(s,'pin-n1').storage;s=call(s,'start-focus').storage;s=call(s,'list-main').storage;
 s=call(s,'tab-reminder').storage;s=call(s,'add-note',{capture:'提醒'}).storage;s.drafts.when='2026-12-03 10:17';
 const out=refresh(s),hits=nodes(out).filter(n=>n.hit);
 assert(hits.length<=64,'wheel has '+hits.length+' hits');assert(hits.some(n=>n.hit.action==='save-reminder'));
});

test('snoozing a completed reminder reopens it and actually notifies',()=>{
 let s=seed('reminder');s.notes[0].atMs=T+600000;s.notes[0].leadMinutes=0;s=call(s,'toggle-done-n3').storage;
 s=call(s,'open-n3',{},T+610000).storage;s=call(s,'snooze-reminder',{},T+610000).storage;
 assert.equal(s.notes[0].done,false);assert(refresh(s,T+1210000).notice);
});
test('saving a new time for a completed reminder reopens it',()=>{
 let s=seed('reminder');s.notes[0].atMs=T+600000;s.notes[0].leadMinutes=0;s=call(s,'toggle-done-n3').storage;
 s=call(s,'open-n3',{},T+610000).storage;s=call(s,'when-manual',{},T+610000).storage;
 s=call(s,'save-reminder',{capture:'20分钟后'},T+610000).storage;
 assert.equal(s.notes[0].done,false);assert(refresh(s,T+1810000).notice);
});
console.log(passed+' passed, '+failed+' failed');if(failed)process.exitCode=1;
