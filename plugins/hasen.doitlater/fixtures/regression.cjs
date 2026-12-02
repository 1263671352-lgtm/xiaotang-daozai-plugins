// Run from the plugin directory: node fixtures/regression.cjs
// Node built-ins only. Synthetic records; never reads host/user private storage.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), ctx);
const T = Date.parse('2026-12-01T00:00:00Z');
const TOKYO = {offset_minutes: 540, name: 'Asia/Tokyo'};
const UTC = {offset_minutes: 0, name: 'UTC'};
const settings = {focus_minutes: '25', side_minutes: '10', rest_minutes: '5'};
const copy = v => JSON.parse(JSON.stringify(v));
function action(s, id, form = {}, now = T, tz = TOKYO) {
  return copy(ctx.action({now, tz, settings, storage: s, action: {id, form}}));
}
function refresh(s, now = T, tz = TOKYO) {
  return copy(ctx.refresh({now, tz, settings, storage: s}));
}
function nodes(out) {
  const all = [];
  function walk(ns) { for (const n of ns) { all.push(n); if (n.group) walk(n.group); } }
  walk(out.canvas.nodes); return all;
}
function reminder(when, tz = TOKYO, now = T, title = '提醒内容') {
  let s = action(null, 'tab-reminder', {}, now, tz).storage;
  s = action(s, 'add-note', {capture: title}, now, tz).storage;
  s = action(s, 'when-manual', {capture: title}, now, tz).storage;
  s = action(s, 'lead-0', {capture: when}, now, tz).storage;
  return action(s, 'save-reminder', {capture: when}, now, tz);
}
function entry(id, type = 'task', text = '记录' + id) {
  return {id: 'n' + id, type, text, done: false, deletedAt: 0, createdAt: T + id,
    atMs: 0, leadMinutes: 0, earlySentAt: 0, dueSentAt: 0, savedMs: 0, savedDuration: 0};
}
function filled(count = 500, main = false) {
  const s = refresh().storage;
  s[main ? 'mainTasks' : 'notes'] = Array.from({length: count}, (_, j) => entry(j + 1));
  s.nextId = count + 1; if (main) s.selectedMain = 'n1'; return s;
}
const live = xs => xs.filter(e => !e.deletedAt);
function alarms(count = 3, lead = 0, at = T + 600000) {
  const s = refresh().storage; s.type = 'reminder'; s.nextId = count + 1;
  s.notes = Array.from({length: count}, (_, j) =>
    Object.assign(entry(j + 1, 'reminder', '同名长项目'.repeat(14) + ['甲事项', '乙事项', '丙事项'][j]),
      {atMs: at, leadMinutes: lead}));
  return s;
}
let passed = 0, failed = 0;
function test(name, run) {
  try { run(); passed++; console.log('PASS ' + name); }
  catch (error) { failed++; console.error('FAIL ' + name + ': ' + error.message); }
}

test('Tokyo today 10:00 saves 01:00Z and echoes local 10:00', () => {
  const out = reminder('今天 10:00');
  assert.equal(out.storage.notes[0].atMs, Date.parse('2026-12-01T01:00:00Z'));
  assert(nodes(out).some(n => n.text && n.text.includes('今天 10:00')));
});
test('UTC zero is used rather than defaulting to another zone', () => {
  const out = reminder('今天10:00', UTC);
  assert.equal(out.storage.notes[0].atMs, Date.parse('2026-12-01T10:00:00Z'));
});
test('half/quarter-hour positive offsets round-trip', () => {
  const tz = {offset_minutes: 345, name: 'Asia/Kathmandu'};
  const out = reminder('2026-12-02 10:15', tz);
  assert.equal(out.storage.notes[0].atMs, Date.parse('2026-12-02T04:30:00Z'));
  const open = action(out.storage, 'open-n1', {}, T, tz);
  assert.equal(open.storage.drafts.when, '2026-12-02 10:15');
});
test('negative offsets use the previous local calendar day', () => {
  const tz = {offset_minutes: -210, name: 'America/St_Johns'};
  const out = reminder('今天23:00', tz);
  assert.equal(out.storage.notes[0].atMs, Date.parse('2026-12-01T02:30:00Z'));
  assert(nodes(out).some(n => n.text && n.text.includes('今天 23:00')));
});
test('tomorrow is a host-local calendar date across year boundary', () => {
  const now = Date.parse('2026-12-31T15:55:00Z');
  const out = reminder('明天09:00', TOKYO, now);
  assert.equal(out.storage.notes[0].atMs, Date.parse('2027-01-02T00:00:00Z'));
});
test('date/hour/minute wheel uses the host zone', () => {
  const now = Date.parse('2026-12-31T15:55:00Z');
  let s = action(null, 'tab-reminder', {}, now).storage;
  s = action(s, 'add-note', {capture: '抢票'}, now).storage;
  assert.equal(s.drafts.when, '2027-01-01 01:05');
  let out = refresh(s, now);
  assert(nodes(out).some(n => n.hit && n.hit.action === 'wheel-day-2027-01-01'));
  assert(!nodes(out).some(n => n.hit && n.hit.action === 'wheel-day-2026-12-31'));
  s = action(s, 'wheel-day-2027-01-02', {capture: '抢票'}, now).storage;
  s = action(s, 'wheel-hour-10', {capture: '抢票'}, now).storage;
  s = action(s, 'wheel-minute-15', {capture: '抢票'}, now).storage;
  out = action(s, 'save-reminder', {capture: '抢票'}, now);
  assert.equal(out.storage.notes[0].atMs, Date.parse('2027-01-02T01:15:00Z'));
});
test('minute adjustment crosses local midnight', () => {
  const now = Date.parse('2026-12-31T14:00:00Z');
  let s = reminder('2026-12-31 23:59', TOKYO, now).storage;
  s = action(s, 'open-n1', {}, now).storage;
  s = action(s, 'wheel-minute-plus', {capture: '提醒内容'}, now).storage;
  assert.equal(s.drafts.when, '2027-01-01 00:00');
});
test('switching host zone changes display but keeps the saved instant', () => {
  const s = reminder('今天10:00').storage, instant = s.notes[0].atMs;
  const out = refresh(s, T, UTC);
  assert.equal(out.storage.notes[0].atMs, instant);
  assert(nodes(out).some(n => n.text && n.text.includes('今天 01:00')));
});
test('relative reminders preserve elapsed duration in every zone', () => {
  for (const offset of [-840, -210, 0, 345, 540, 840]) {
    const out = reminder('10分钟后', {offset_minutes: offset, name: 'test'});
    assert.equal(out.storage.notes[0].atMs, T + 600000);
  }
});
test('invalid dates and past local times remain rejected', () => {
  assert.equal(reminder('2026-02-30 10:00').storage.notes.length, 0);
  assert.equal(reminder('今天08:00').storage.notes.length, 0);
  assert.equal(reminder('今天23:60').storage.notes.length, 0);
});

test('500 notes -> delete -> new note preserves the most recent undo', () => {
  let s = action(filled(), 'delete-n1').storage;
  assert.equal(live(s.notes).length, 499); assert.equal(s.undo.id, 'n1');
  s = action(s, 'add-note', {capture: '新记录'}).storage;
  assert.equal(live(s.notes).length, 500); assert(s.notes.some(e => e.text === '新记录'));
  assert.equal(s.undo.id, 'n1'); assert(s.notes.some(e => e.id === 'n1' && e.deletedAt));
  s = action(s, 'undo-delete').storage;
  assert.equal(live(s.notes).length, 501); assert.equal(s.undo, null);
  s = refresh(s).storage;
  assert.equal(live(s.notes).length, 501); assert(s.notes.some(e => e.text === '新记录'));
  assert(s.notes.some(e => e.id === 'n1' && !e.deletedAt));
  assert.equal(action(s, 'add-note', {capture: '超限记录'}).storage.notes.length, 501);
});
test('a second delete reclaims the old tombstone and protects only the latest', () => {
  let s = action(filled(), 'delete-n1').storage;
  s = action(s, 'delete-n2').storage;
  assert(!s.notes.some(e => e.id === 'n1'));
  assert.equal(s.undo.id, 'n2'); assert.equal(s.notes.length, 499);
  s = action(s, 'add-note', {capture: '新记录一'}).storage;
  s = action(s, 'add-note', {capture: '新记录二'}).storage;
  assert.equal(live(s.notes).length, 500);
  assert.equal(s.notes.filter(e => e.deletedAt).length, 1);
});
test('legacy deleted records are compacted on reload except latest undo', () => {
  let s = filled();
  for (let j = 0; j < 5; j++) s.notes[j].deletedAt = T + j;
  s.undo = {id: 'n5', group: 'task', pinned: true};
  s = refresh(s).storage;
  assert.equal(s.notes.length, 496); assert(!s.notes.some(e => e.id === 'n1'));
  s = action(s, 'undo-delete').storage;
  assert.equal(live(s.notes).length, 496); assert.equal(s.pins.task, 'n5');
});
test('main-task list has the same capacity and undo behavior', () => {
  let s = action(filled(500, true), 'delete-n1').storage;
  s = action(s, 'add-main', {main: '新正事'}).storage;
  assert.equal(live(s.mainTasks).length, 500);
  s = action(s, 'undo-delete').storage;
  assert.equal(live(refresh(s).storage.mainTasks).length, 501);
});
test('empty submissions do not consume the protected undo', () => {
  let s = action(filled(), 'delete-n1').storage;
  s = action(s, 'add-note', {capture: ''}).storage;
  assert.equal(s.undo.id, 'n1'); assert.equal(live(s.notes).length, 499);
});
test('protected undo has byte headroom without dropping old or new content', () => {
  let s = refresh().storage; s.type = 'idea';
  s.notes.push(entry(1, 'idea', '原'.repeat(8000)));
  while (Buffer.byteLength(JSON.stringify(s)) < 225 * 1024) {
    s.notes.push(entry(s.notes.length + 1, 'idea', '字'.repeat(1800)));
  }
  s.nextId = s.notes.length + 1;
  assert(Buffer.byteLength(JSON.stringify(s)) < 256 * 1024);
  s = action(s, 'delete-n1').storage;
  const before = s.notes.length;
  s = action(s, 'add-note', {capture: '新想法'.repeat(60)}).storage;
  assert.equal(s.notes.length, before + 1); assert.equal(s.undo.id, 'n1');
  s = action(s, 'undo-delete').storage;
  assert.equal(s.notes.find(e => e.id === 'n1').text.length, 8000);
  assert(Buffer.byteLength(JSON.stringify(s)) <= 256 * 1024);
});

test('three long simultaneous reminders are emitted one per cooldown', () => {
  let s = alarms(), at = T + 600000, titles = [];
  for (let j = 0; j < 3; j++) {
    const out = refresh(s, at + j * 60000);
    assert(out.notice); assert(!Object.hasOwn(out.notice, 'body'));
    assert(Array.from(out.notice.title).length <= 40); titles.push(out.notice.title);
    s = out.storage; assert.equal(s.notes.filter(e => e.dueSentAt).length, j + 1);
    assert.equal(refresh(s, at + j * 60000 + 59999).notice, undefined);
  }
  assert.equal(new Set(titles).size, 3);
  for (const suffix of ['甲事项', '乙事项', '丙事项']) assert(titles.some(t => t.includes(suffix)));
  assert.equal(refresh(s, at + 180000).notice, undefined);
});
test('title only marks the single record actually represented', () => {
  const out = refresh(alarms(), T + 600000);
  const sent = out.storage.notes.filter(e => e.dueSentAt);
  assert.equal(sent.length, 1); assert(out.notice.title.includes(sent[0].text.slice(-3)));
});
test('deleting a queued reminder cancels it without losing the others', () => {
  let out = refresh(alarms(), T + 600000), s = out.storage;
  s = action(s, 'delete-n2', {}, T + 600001).storage;
  out = refresh(s, T + 660000);
  assert(out.notice.title.includes('丙事项'));
  assert.equal(out.storage.notes.find(e => e.id === 'n2').dueSentAt, 0);
});
test('due notices supersede stale advance events while retaining unsent due events', () => {
  let s = alarms(3, 2, T + 120000), events = [];
  for (let j = 0; j < 5; j++) {
    const out = refresh(s, T + j * 60000); assert(out.notice);
    events.push(out.notice.title); s = out.storage;
  }
  assert.equal(events.filter(t => t.startsWith('提前提醒')).length, 2);
  assert.equal(events.filter(t => t.startsWith('提醒到点')).length, 3);
  assert(s.notes.every(e => e.dueSentAt));
});
test('pins do not reorder notification delivery or mark another record as sent', () => {
  let s = alarms(); s.pins.reminder = 'n3';
  let out = refresh(s, T + 600000);
  assert.equal(out.storage.notes.find(e => e.id === 'n1').dueSentAt, T + 600000);
  assert.equal(out.storage.notes.find(e => e.id === 'n3').dueSentAt, 0);
});
test('main timer pause, side completion and reset remain exact', () => {
  let s = action(null, 'add-main', {main: 'Word'}).storage;
  s = action(s, 'add-note', {capture: '外卖'}).storage;
  s = action(s, 'start-focus').storage;
  s = action(s, 'pause', {}, T + 10444).storage;
  assert.equal(s.timer.remainingMs, 1489556);
  s = action(s, 'pick-n2', {}, T + 10444).storage;
  s = action(s, 'start-side', {}, T + 10444).storage;
  s = action(s, 'finish-side', {}, T + 20000).storage;
  assert.equal(s.timer.remainingMs, 1489556); assert.equal(s.timer.status, 'paused');
  s = action(s, 'reset-timer', {}, T + 20000).storage;
  assert.equal(s.timer.remainingMs, 1500000); assert.equal(s.timer.status, 'paused');
});


test('OS-local fallback uses the target-date DST offset', () => {
  const {spawnSync} = require('node:child_process');
  const code = `const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict'),c=vm.createContext({});vm.runInContext(fs.readFileSync(${JSON.stringify(path.join(root,'main.js'))},'utf8'),c);const now=Date.parse('2026-12-01T12:00:00Z');const at=c.parseWhen('2027-06-01 10:00',now);a.equal(at,Date.parse('2027-06-01T14:00:00Z'));a.equal(c.whenLabel(at),'2027-06-01 10:00');a.equal(c.parseWhen('2027-03-14 02:30',now),null);`;
  const out = spawnSync(process.execPath, ['-e',code], {env:{...process.env,TZ:'America/New_York'},encoding:'utf8'});
  assert.equal(out.status,0,out.stderr);
});
test('editing existing records cannot exceed the SDK storage budget', () => {
  let s=refresh().storage;
  s.mainTasks=Array.from({length:200},(_,j)=>entry(j+1));
  s.notes=Array.from({length:8},(_,j)=>entry(201+j,'idea','界'.repeat(8000)));
  s.nextId=209;s.selectedMain='n1';s=refresh(s).storage;
  assert(Buffer.byteLength(JSON.stringify(s))<220*1024);
  let rejected=0;
  for(let j=1;j<=200;j++){
    s=action(s,'open-n'+j).storage;s=action(s,'save-main-edit',{main:'新'.repeat(80)}).storage;
    assert(Buffer.byteLength(JSON.stringify(s))<=256*1024,'edit exceeded SDK limit');
    if(s.mainTasks.find(e=>e.id==='n'+j).text!=='新'.repeat(80)){
      rejected++;assert.equal(s.drafts.mainEdit,'新'.repeat(80));assert.equal(s.ui.left,'edit');
    }
  }
  assert(rejected>0);
});

console.log(passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
