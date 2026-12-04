// Restore once-per-session timer finish banners without adding pinned end content.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),ctx);
const T=Date.parse('2026-12-03T05:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'},cp=x=>JSON.parse(JSON.stringify(x));
const a=(s,id,form={},now=T)=>cp(ctx.action({now,settings,storage:s,action:{id,form}}));
const r=(s,now=T)=>cp(ctx.refresh({now,settings,storage:s}));
function seed(kind='focus'){let s=a(null,'add-main',{main:'写文档'}).storage;s=a(s,'add-note',{capture:'点外卖'}).storage;if(kind==='side')s=a(s,'pick-n2').storage;return a(s,kind==='focus'?'start-focus':kind==='side'?'start-side':'start-rest').storage;}
function reminder(at){return {id:'n3',type:'reminder',text:'约定提醒',done:false,deletedAt:0,createdAt:T,atMs:at,leadMinutes:0,earlySentAt:0,dueSentAt:0};}
let passed=0,failed=0;function test(name,run){try{run();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
for(const kind of ['focus','side','rest'])test(kind+' finishes with one title-only notice and no pinned end content',()=>{
 let s=seed(kind),end=s.timer.endAtMs;assert(!r(s,end-1).notice);
 let out=r(s,end);assert(out.notice);assert(!Object.hasOwn(out.notice,'body'));assert(Array.from(out.notice.title).length<=40);
 assert(out.notice.title.includes(kind==='rest'?'休息结束':kind==='side'?'小事计时结束':'专注结束'));
 assert(!out.pinned);assert.equal(out.storage.timer.status,'finished');assert.equal(out.storage.notifiedId,s.timer.sessionId);
 assert(out.storage.mainTasks.every(e=>!e.done)&&out.storage.notes.every(e=>!e.done));
 assert(!r(out.storage,end+1).notice);assert(!r(out.storage,end+61000).notice);
});
test('a notice cooldown defers the timer banner without marking it as delivered',()=>{
 let s=seed(),end=s.timer.endAtMs;s.notes.push(reminder(end-10000));s.nextId=4;
 let out=r(s,end-10000);assert(out.notice.title.includes('约定提醒'));s=out.storage;
 out=r(s,end);assert(!out.notice);assert(out.storage.notifiedId<s.timer.sessionId);
 out=r(out.storage,end+49999);assert(!out.notice);out=r(out.storage,end+50000);
 assert(out.notice.title.includes('专注结束'));assert(!r(out.storage,end+110000).notice);
});
test('simultaneous manual reminder is delivered first and timer banner follows after cooldown',()=>{
 let s=seed('rest'),end=s.timer.endAtMs;s.notes.push(reminder(end));s.nextId=4;
 let out=r(s,end);assert(out.notice.title.includes('约定提醒'));assert(out.storage.notifiedId<s.timer.sessionId);
 out=r(out.storage,end+60000);assert(out.notice.title.includes('休息结束'));assert(!r(out.storage,end+120000).notice);
});
test('manual reminder queued after timer notice remains pending through cooldown',()=>{
 let s=seed(),end=s.timer.endAtMs;s.notes.push(reminder(end+1000));s.nextId=4;
 let out=r(s,end);assert(out.notice.title.includes('专注结束'));out=r(out.storage,end+1000);assert(!out.notice);assert(!out.storage.notes[1].dueSentAt);
 out=r(out.storage,end+60000);assert(out.notice.title.includes('约定提醒'));
});
test('manual completion, pause and reset do not create false expiry notices',()=>{
 let s=seed(),end=s.timer.endAtMs;assert(!a(s,'finish-main',{},T+1000).notice);
 let out=a(s,'pause',{},T+1000);assert(!r(out.storage,end+1000).notice);
 out=a(out.storage,'reset-timer',{},T+2000);assert(!r(out.storage,end+2000).notice);
});
test('old acknowledged end stays silent while a new session gets a distinct notice',()=>{
 let s=seed('rest'),end=s.timer.endAtMs;s.timer.status='finished';s.timer.remainingMs=0;s.notifiedId=s.timer.sessionId;assert(!r(s,end).notice);
 s=a(s,'start-rest',{},end+1).storage;let out=r(s,s.timer.endAtMs);assert(out.notice);
 const oldId=out.notice.id;s=a(out.storage,'start-rest',{},s.timer.endAtMs+1).storage;out=r(s,s.timer.endAtMs);assert(out.notice);assert.notEqual(out.notice.id,oldId);
});
test('long Unicode task names remain inside the host notice title limit',()=>{
 let s=seed();s.mainTasks[0].text='🦖'.repeat(80);let out=r(s,s.timer.endAtMs);assert(out.notice);assert(Array.from(out.notice.title).length<=40);
 assert(!out.notice.title.includes('\uFFFD'));
});
test('starting a new round cancels the previous deferred banner so stale ends do not interrupt new work',()=>{
 let s=seed('rest'),end=s.timer.endAtMs;s.lastNoticeAt=end-10000;
 let out=r(s,end);assert(!out.notice);const oldSession=out.storage.timer.sessionId;
 out=a(out.storage,'start-rest',{},end+1);const nextEnd=out.storage.timer.endAtMs;
 assert(!r(out.storage,end+60000).notice);
 out=r(out.storage,nextEnd);assert(out.notice);assert.notEqual(out.notice.id,'session-'+oldSession);
});
console.log(passed+' passed, '+failed+' failed');if(failed)process.exitCode=1;
