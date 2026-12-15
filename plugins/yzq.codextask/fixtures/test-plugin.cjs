// Fresh JS realm per invocation, like the host. Only synthetic snapshots cross the boundary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
const script = new vm.Script(fs.readFileSync(path.join(root, 'main.js'), 'utf8'), { filename: 'main.js' });
const defaults = Object.fromEntries(manifest.settings.map(field => [field.key, field.default]));
const T = Date.UTC(2026, 11, 14, 2, 0), seconds = T / 1000;
const id = '01900000-0000-7000-8000-000000000001';
const project = 'synthetic-alpha';
const app = { name: 'CodexBridge', id: 'a'.repeat(32) };
const running = { id, project, status: 'running', updatedAt: T };
const quota = { label: '本周', seconds: 604800, remaining: 73.5, reset: seconds + 604800 };
const account = {
    name: 'Synthetic account', provider: 'Codex', stale: false, reason: null,
    snapshot: { at: seconds - 30, plan: 'Synthetic plan', windows: [quota], extra: [], relay: null }
};

function invoke(input = {}, entry = 'refresh') {
    const ctx = vm.createContext({});
    script.runInContext(ctx);
    const data = { now: T, tz: { offset_minutes: 480 }, localApps: [], quotaAccounts: [],
        ...input, settings: { ...defaults, ...input.settings } };
    const result = ctx[entry](JSON.parse(JSON.stringify(data)));
    return JSON.parse(JSON.stringify(result));
}
function ready(overrides = {}, now = T) {
    const snapshot = { schema: 1, observedAt: now, quotaAt: T, tasks: [running],
        windows: [{ label: '5小时', remainingPct: 41, resetAt: seconds + 18000 }], ...overrides };
    return { status: 'ready', text: JSON.stringify(snapshot) };
}
function click(action, input) {
    return invoke({ ...input, action: { id: action } }, 'action');
}
function nodes(list) {
    return list.flatMap(node => [node, ...nodes(node.group || [])]);
}
const text = out => nodes(out.canvas.nodes).map(n => n.text || '').join(' ');
const canStart = out => nodes(out.canvas.nodes).some(n => n.hit?.action === 'start-bridge');
const values = out => out.status.metrics.map(m => m.value);

test('manifest pre-fills the local endpoint and requests foreground refresh every five seconds', () => {
    assert.equal(manifest.refreshSeconds, 5);
    assert.deepEqual(manifest.permissions, { 'source.read': 'loopback' });
    assert.equal(manifest.loopbackDefaultUrl, 'http://127.0.0.1:17863/codex');
    for (const key of ['quota.read', 'apps.launch', 'timer', 'action']) assert.ok(manifest.capabilities.includes(key));
});

test('1.11.5 upgrade keeps the legacy switch inert and requires separate quota and app grants', () => {
    assert.ok(manifest.capabilities.includes('notice'));
    assert.equal(manifest.settings.find(s=>s.key==='legacy-codex-notice')?.type,'switch');
    assert.equal(manifest.dataVersion,1);
    assert.ok(manifest.settings.length<=32);
    const settings={title:'Old workspace', project, 'notify-complete':'false', 'legacy-codex-notice':'true'};
    const storage={version:1,pin:true,customStyle:{'row-height':'78'},customColors:{'accent-color':'#CB93FF'}};
    const input={source:ready(),settings,storage};
    const updated=invoke(input);
    for (const key of ['pin','customStyle','customColors']) assert.deepEqual(updated.storage[key],storage[key]);
    assert.match(text(updated),/Old workspace/);
    assert.deepEqual(values(updated),['41%']);
    const quotaOnly={...input,storage:updated.storage,quotaAccounts:[account]};
    assert.deepEqual(values(invoke(quotaOnly)),['73.5%']);
    assert.equal(click('start-bridge',quotaOnly).launchApp,undefined);
    const appOnly={...input,storage:updated.storage,localApps:[app]};
    assert.deepEqual(values(invoke(appOnly)),['41%']);
    assert.equal(invoke(appOnly).launchApp,undefined);
    assert.equal(click('start-bridge',appOnly).launchApp,app.id);
    const finished={...running,status:'completed',completedAt:T+1000,updatedAt:T+1000};
    const quiet=invoke({...input,storage:updated.storage,now:T+2000,source:ready({tasks:[finished]},T+2000)});
    assert(!quiet.notice && !quiet.storage.alerts.active);
});

test('native Codex quota uses seconds and percentages, never persisting shared data after revocation', () => {
    const source = ready();
    const first = invoke({ source, quotaAccounts: [{ ...account, provider: 'Claude' }, account] });
    assert.deepEqual(first.status.metrics, [{ label: '7天剩余', value: '73.5%' }]);
    assert.match(first.status.note, /12\/14 09:59/);
    assert.match(text(first), /12\/21 10:00/);
    assert.deepEqual(first.storage, invoke({ source }).storage);
    const revoked = invoke({ source, storage: first.storage, quotaAccounts: [] });
    assert.deepEqual(values(revoked), ['41%']);
    assert.doesNotMatch(text(revoked), /73\.5%/);
    assert.deepEqual(values(invoke({ source, quotaAccounts: [account], settings: { 'quota-source': 'bridge' } })), ['41%']);
});

test('specific aliases never fall back to another account, even after losing authorization', () => {
    const other = { ...account, name: 'Other', snapshot: { ...account.snapshot, windows: [{ ...quota, remaining: 20 }] } };
    const input = { source: ready(), quotaAccounts: [other, account] };
    const settings = { 'quota-account': account.name };
    assert.deepEqual(values(invoke({ ...input, settings })), ['73.5%']);
    assert.deepEqual(values(invoke({ ...input, settings, quotaAccounts: [other] })), []);
    assert.deepEqual(values(invoke({ ...input, settings, quotaAccounts: [account, account] })), []);
    assert.deepEqual(values(invoke({ ...input, settings: { 'quota-source': 'native' } })), []);
});

test('old, paused and expired snapshots remain distinguishable from fresh quota and zero remaining', () => {
    const source = ready(), settings = { 'quota-source': 'native' };
    const stale = { ...account, stale: true, reason: 'paused' };
    assert.deepEqual(values(invoke({ source, quotaAccounts: [stale] })), ['41%']);
    assert.match(values(invoke({ source, settings, quotaAccounts: [stale] }))[0], /旧快照/);
    const native = snapshot => invoke({ source, settings, quotaAccounts: [{ ...account, snapshot }] });
    assert.match(values(native({ ...account.snapshot, at: seconds - 3601 }))[0], /旧快照/);
    assert.deepEqual(values(native({ at: seconds, windows: [{ ...quota, reset: seconds }] })), ['待更新']);
    assert.deepEqual(values(native({ at: seconds, windows: [{ ...quota, remaining: 0 }] })), ['0%']);
    for (const invalid of [null, { at: T, windows: [quota] }, { at: seconds, windows: [{ ...quota, remaining: 101 }] }]) {
        assert.deepEqual(values(native(invalid)), []);
    }
});

test('source-free helper renders native quota and starts only the authorized executable on click', () => {
    const input = { localApps: [app], quotaAccounts: [account] };
    const helper = invoke(input);
    assert.equal(helper.status.label, 'Codex 助手');
    assert.deepEqual(values(helper), ['73.5%']);
    assert.ok(canStart(helper));
    assert.equal(helper.launchApp, undefined);
    assert.equal(invoke({ ...input, action: { id: 'start-bridge' } }).launchApp, undefined);
    assert.equal(click('start-bridge', input).launchApp, app.id);
    const revoked = invoke({ storage: helper.storage });
    assert.deepEqual(values(revoked), []);
    assert.equal(canStart(revoked), false);
    assert.doesNotMatch(JSON.stringify(revoked), /73\.5%|Synthetic account/);
});

test('wrong, missing, ambiguous or revoked targets cannot be launched', () => {
    for (const localApps of [[], [{ ...app, name: 'CodexBridge-backup' }], [{ ...app, id: 'C:/other.exe' }],
        [app, { ...app, id: 'b'.repeat(32) }]]) {
        const out = click('start-bridge', { localApps });
        assert.equal(out.launchApp, undefined);
        assert.equal(canStart(out), false);
    }
    const input = { source: ready(), localApps: [app] };
    const help = click('bridge-help', input);
    assert.ok(canStart(help));
    assert.equal(help.launchApp, undefined);
    assert.equal(click('start-bridge', { ...input, storage: help.storage }).launchApp, app.id);
    assert.equal(click('start-bridge', { source: ready(), storage: help.storage }).launchApp, undefined);
});

test('pinned animation covers 66 seconds, keeping a four-second revolution through background refresh', () => {
    const out = invoke({ source: ready() });
    const canvas = out.pinned.canvas;
    assert.deepEqual(canvas.binds.spin.progress, [seconds, seconds + 66]);
    const rotations = nodes(canvas.nodes).filter(n => n.rotate?.bind === 'spin');
    const degrees = rotations.reduce((sum, n) => sum + n.rotate.map[1] - n.rotate.map[0], 0);
    assert.equal(degrees / 66, 90);
    assert.equal(invoke({ source: { status: 'offline' }, storage: out.storage }).pinned, null);
});

const logoContext = vm.createContext({});
script.runInContext(logoContext);
const logo = logoContext.CODEX_LOGO_PATH;
const actions = out => nodes(out.canvas.nodes).map(n => n.hit?.action).filter(Boolean);
const completionHint = out => nodes(out.canvas.nodes).find(n=>n.hit?.action.startsWith('done-'))?.hover.hint;
function checkIcon(canvas, unread) {
    const all=nodes(canvas.nodes);
    assert(all.some(n=>n.path===logo));
    const dots=all.filter(n=>n.id==='codex-unread');
    assert.equal(dots.length,unread?1:0);
    if(unread)assert.equal(dots[0].fill,'#FF3B30');
}
function checkUnreadPin(out) {
    const pin=out.pinned.canvas;
    checkIcon(pin,true);
    assert.equal(pin.width,28);
    assert.equal(pin.height,26);
    assert(!nodes(pin.nodes).some(n=>n.text||n.hit));
    const [x,y,r]=pin.nodes.find(n=>n.id==='codex-unread').circle;
    assert(x>pin.width/2 && y<pin.height/2 && x+r<=pin.width && y-r>=0);
}
function checkRunningPin(out) {
    const canvas=out.pinned.canvas;
    assert.ok(canvas.binds.spin && nodes(canvas.nodes).some(n=>n.id==='pinned-codex-running'));
    assert.ok(nodes(canvas.nodes).some(n=>n.text==='Codex 运行中'));
    assert.doesNotMatch(JSON.stringify(out.pinned),/已完成/);
    assert.equal(out.pinned.primary,undefined);
    assert(!out.status.actions?.some(a=>a.id.startsWith('done-')));
}
function checkAlert(out, count) {
    assert.equal(out.notice, undefined);
    assert.equal(out.storage.pendingNotices, undefined);
    const active = out.storage.alerts.active;
    if (!count) {
        assert.equal(active, null);
        assert.ok(!actions(out).includes('dismiss-alert'));
        return;
    }
    assert.equal(active.kind, 'done');
    assert.equal(active.count, count);
    assert.ok(typeof logo === 'string' && logo.startsWith('M'));
    assert.ok(actions(out).includes('dismiss-alert'));
    if(out.storage.snapshot.native){
        checkIcon(out.canvas,!active.read);
        assert.ok(completionHint(out));
        if(out.status.state==='running')checkRunningPin(out);
        else if(active.read)assert(!out.pinned?.primary);
        else checkUnreadPin(out);
        return;
    }
    if(out.status.state==='running'){
        checkRunningPin(out);
        assert.match(text(out),/上轮完成于|最近完成|会话 [1-8] 已完成/);
        return;
    }
    for (const canvas of [out.canvas, out.pinned.canvas]) {
        const all = nodes(canvas.nodes);
        assert.ok(all.some(n => n.path === logo));
        assert.ok(all.some(n => n.text?.includes(count === 1 ? '任务已完成' : count + ' 项已完成')));
    }
}

test('old bridge recognizes a late completion with ChatGPT on both canvases and no host notification', () => {
    const first = invoke({ source: ready() });
    const task = { ...running, status: 'completed', completedAt: T - 1000 };
    const next = invoke({ now: T + 5000, source: ready({ tasks: [task] }, T + 5000), storage: first.storage,
        supports_codex_notice: true, settings: { 'legacy-codex-notice': 'true' } });
    checkAlert(next, 1);
    const after = invoke({ now: T + 70000, source: ready({ tasks: [task] }, T + 70000), storage: next.storage });
    checkAlert(after, 0);
    assert.equal(after.pinned, null);
});

const done = (offset, name = project) => ({ id, project: name, at: T + offset });
function poll(offset, previous, events, settings = {}, epoch = 'boot-a', cursor = events.length) {
    const now = T + offset;
    return invoke({ now, settings, storage: previous?.storage, source: ready({
        bridgeVersion: '1.11.0', completionEpoch: epoch, completionCursor: cursor, completions: events
    }, now) });
}

test('first read establishes the cursor, late events and multiple turns in one thread are delivered once', () => {
    const history = [done(-15000)];
    const base = poll(0, null, history);
    checkAlert(base, 0);
    const events = [...history, done(-1000), done(1000)];
    const next = poll(5000, base, events);
    checkAlert(next, 2);
    assert.equal(next.storage.snapshot.completionCursor, 3);
    const repeated = poll(10000, next, events);
    checkAlert(repeated, 2);
    assert.equal(repeated.storage.alerts.active.until, T + 65000);
    checkAlert(poll(70000, repeated, events), 0);
    // A full ring drops its oldest entry without changing its length.
    const full = Array.from({ length: 32 }, (_, i) => done(i - 32));
    const wrapped = poll(5000, poll(0, null, full), [...full.slice(1), done(1000)], {}, 'boot-a', 33);
    checkAlert(wrapped, 1);
});

test('restart ignores replayed history and retains genuine completions during downtime', () => {
    const previous = poll(0, null, [done(-2000), done(-1000)]);
    const restart = poll(10000, previous, [done(-1000), done(2000)], {}, 'boot-b');
    checkAlert(restart, 1);
    checkAlert(poll(80000, restart, [done(-1000), done(2000)], {}, 'boot-c'), 0);
});

test('project filters and disabled notifications advance the cursor without later replay', () => {
    const base = poll(0, null, []);
    const events = [done(1000), done(2000, 'synthetic-beta')];
    const next = poll(5000, base, events, { project: 'ALPHA' });
    checkAlert(next, 1);
    checkAlert(poll(5000, base, events, { project: 'gamma' }), 0);
    const off = poll(10000, next, [...events, done(9000)], { 'notify-complete': 'false' });
    checkAlert(off, 0);
    assert.equal(off.storage.snapshot.completionCursor, 3);
    checkAlert(poll(15000, off, [...events, done(9000)]), 0);
});

test('bridge completions merge for 60 seconds without overriding the running pin', () => {
    const one = poll(5000, poll(0, null, []), [done(1000)]);
    checkRunningPin(one);
    const events = [done(1000), done(6000), done(8000, 'synthetic-beta')];
    const merged = poll(10000, one, events);
    checkAlert(merged, 3);
    checkAlert(poll(10000, one, events, { project: 'beta' }), 1);
    checkAlert(poll(69999, merged, events), 3);
    const expired = poll(70000, merged, events);
    checkAlert(expired, 0);
    assert.ok(expired.pinned.canvas.binds.spin);
    const closed = click('dismiss-alert', { now: T + 12000, storage: merged.storage,
        source: ready({completionEpoch: 'boot-a', completionCursor: 3, completions: events}, T + 12000) });
    checkAlert(closed, 0);
    assert.ok(closed.pinned.canvas.binds.spin);
    checkAlert(poll(13000, closed, events), 0);
    checkAlert(poll(15000, closed, [...events, done(14000)]), 1);
});

test('native approval comes first, stable aliases hide IDs and only the active detail can open a task', () => {
    const a = {id: 'a'.repeat(32), title: 'Codex 会话 aaaaa', status: 'running', updatedAt: T};
    const b = {id: 'b'.repeat(32), title: 'Codex 会话 bbbbb', status: 'waitingApproval', updatedAt: T - 1};
    const input = {codexTasks: {connected: true, tasks: [a, b]}};
    const home = invoke(input);
    assert.deepEqual(home.status.items.map(t => t.state), ['paused', 'running']);
    assert.equal(home.status.state,'paused');
    assert.match(JSON.stringify(home.pinned), /待审批/);
    assert.match(text(home), /处理审批/);
    assert.doesNotMatch(text(home), /aaaaa|bbbbb|用量统计|Token/);
    assert.equal(home.storage.stats, undefined);
    const [waiting, running] = actions(home).filter(a => a.startsWith('detail-'));
    const jump = waiting.replace('detail-', 'open-');
    assert.equal(click(jump, {...input, storage: home.storage}).openCodexTask, undefined);
    const detail = click(waiting, {...input, storage: home.storage});
    assert.ok(actions(detail).includes(jump));
    const reordered = {codexTasks: {connected: true, tasks: [b, a]}, storage: detail.storage};
    assert.deepEqual(click(jump, reordered).openCodexTask, {id: b.id});
    assert.equal(click(running.replace('detail-', 'open-'), reordered).openCodexTask, undefined);
    const back = click('home', reordered);
    assert.deepEqual(back.status.items.map(t => t.label), home.status.items.map(t => t.label));
    for (const codexTasks of [null, {connected: false, tasks: [a, b]}, {connected: true, tasks: [a]}]) {
        assert.equal(click(jump, {codexTasks, storage: detail.storage}).openCodexTask, undefined);
    }
});

test('native task completion establishes a baseline and clears retained task data on revoked access', () => {
    const t = {id: 'f'.repeat(32), status: 'running', updatedAt: T, completedAt: null};
    const finished = {...t, status: 'completed', completedAt: T + 1000, updatedAt: T + 1000};
    const input = {codexTasks: {connected: true, tasks: [finished]}, now: T + 5000};
    checkAlert(invoke(input), 0);
    const initial = invoke({codexTasks: {connected: true, tasks: [t]}});
    const out = invoke({...input, storage: initial.storage});
    checkAlert(out, 1);
    const revoked = invoke({now: T + 10000, storage: out.storage});
    checkAlert(revoked, 0);
    assert.equal(revoked.storage.snapshot, undefined);
    assert.ok(!JSON.stringify(revoked).includes(t.id));
});

test('task pagination reaches every session, keeps the page across details and clamps after filtering', () => {
    const tasks = Array.from({length: 5}, (_, i) => ({...running, id: 'task-' + i, project: 'demo-' + i, updatedAt: T - i}));
    const input = {source: ready({tasks}), settings: {'max-tasks': '2'}};
    const home = invoke(input);
    const labels = out => out.status.items.map(t => t.label);
    assert.deepEqual(labels(home), ['demo-0', 'demo-1']);
    assert.ok(!actions(home).includes('tasks-prev'));
    const second = click('tasks-next', {...input, storage: home.storage});
    assert.deepEqual(labels(second), ['demo-2', 'demo-3']);
    const detail = click(actions(second).find(a => a.startsWith('detail-')), {...input, storage: second.storage});
    assert.match(text(detail), /demo-2/);
    assert.ok(!actions(detail).some(a => a.startsWith('open-')));
    const back = click('home', {...input, storage: detail.storage});
    assert.deepEqual(labels(back), labels(second));
    const last = click('tasks-next', {...input, storage: back.storage});
    assert.deepEqual(labels(last), ['demo-4']);
    assert.ok(!actions(last).includes('tasks-next'));
    assert.deepEqual(labels(click('tasks-prev', {...input, storage: last.storage})), labels(second));
    const filtered = invoke({...input, storage: last.storage, settings: {...input.settings, project: 'demo-1'}});
    assert.deepEqual(labels(filtered), ['demo-1']);
    assert.equal(filtered.storage.taskPage, 0);
});

test('account selection survives reordering and fails closed on revoked or duplicate aliases', () => {
    const other = {...account, name: 'Other', snapshot: {...account.snapshot, windows: [{...quota, remaining: 56}]}};
    const input = {source: ready(), quotaAccounts: [{...account, name: 'Ignored', provider: 'Claude'}, account, other]};
    const list = click('accounts', input);
    assert.doesNotMatch(text(list), /Ignored/);
    const buttons = actions(list).filter(a => a.startsWith('account-use-'));
    assert.equal(buttons.length, 2);
    const selected = click(buttons[1], {...input, storage: list.storage});
    assert.deepEqual(values(selected), ['56%']);
    assert.doesNotMatch(JSON.stringify(selected.storage), /Synthetic account|Other|56%/);
    const again = quotaAccounts => invoke({...input, storage: selected.storage, quotaAccounts});
    assert.deepEqual(values(again([other, account])), ['56%']);
    assert.deepEqual(values(again([other, other])), []);
    const revoked = again([account]);
    assert.deepEqual(values(revoked), []);
    assert.deepEqual(values(click('account-default', {...input, quotaAccounts: [account], storage: revoked.storage})), ['73.5%']);
    const duplicate = click('accounts', {...input, quotaAccounts: [account, account]});
    assert.ok(!actions(duplicate).some(a => a.startsWith('account-use-')));
});

test('quota alerts appear on downward crossings only, expire and clear after a reset', () => {
    function sample(at, remainingPct, storage, settings = {}, resetAt=seconds+1000, age=0) {
        const now=T+at;
        const windows=[{label:'7天',remainingPct,resetAt}];
        const result=invoke({now,source:ready({windows,quotaAt:now-age},now),settings,storage});
        assert(!result.notice);
        return result.storage;
    }
    const first=sample(0,22);
    const warn=sample(1000,20,first);
    assert.match(warn.alerts.active.text,/20%/);
    const quiet=sample(62000,19,warn);
    assert(!quiet.alerts.active);
    const low=sample(65000,6,quiet);
    assert.match(low.alerts.active.text,/10%/);
    assert(!sample(68000,12,low).alerts.active);
    assert(!sample(71000,3,low,{'quota-alerts':'0'}).alerts.active);
    assert(!sample(71000,3,low,{},seconds+60).alerts.active);
    assert(!sample(71000,3,low,{},seconds+1000,3600000).alerts.active);
    assert.match(sample(72000,3,low,{'quota-alerts':'13，4'}).alerts.active.text,/4%/);
});

// A real bridge cursor and a fresh quota reading can advance in the same refresh.
function quotaWithCompletion(ms, remainingPct, previous, { dismiss=false, age=0, resetAt=seconds+1000, settings={} }={}) {
    const now=T+ms, events=ms ? [done(1000)] : [];
    const source=ready({tasks:[], quotaAt:now-age, windows:[{label:'7天',remainingPct,resetAt}],
        completionEpoch:'boot', completionCursor:events.length, completions:events},now);
    const input={now,source,settings,storage:previous?.storage};
    return dismiss ? click('dismiss-alert',input) : invoke(input);
}

test('a concurrent 22% to 19% crossing is shown once after completion expires or is dismissed', () => {
    const start=quotaWithCompletion(0,22);
    const completed=quotaWithCompletion(1000,19,start);
    checkAlert(completed,1);
    const waiting=quotaWithCompletion(6000,19,completed);
    checkAlert(waiting,1);
    for (const [at,dismiss] of [[61000,false],[11000,true]]) {
        const shown=quotaWithCompletion(at,19,waiting,{dismiss});
        assert.equal(shown.storage.alerts.active?.kind,'warning');
        assert.match(text(shown),/额度 ≤20%/);
        assert.equal(shown.storage.alerts.active.until,T+at+60000);
        const repeat=quotaWithCompletion(at+5000,19,shown);
        assert.equal(repeat.storage.alerts.active.until,shown.storage.alerts.active.until);
        checkAlert(quotaWithCompletion(at+60000,19,repeat),0);
        checkAlert(quotaWithCompletion(at+5000,19,shown,{dismiss:true}),0);
    }
});

test('deferred quota warnings recheck the current level, validity and settings before display', () => {
    const completed=quotaWithCompletion(1000,19,quotaWithCompletion(0,22));
    for (const options of [{age:3600000},{resetAt:seconds+60},{settings:{'quota-alerts':'0'}}])
        checkAlert(quotaWithCompletion(61000,19,completed,options),0);
    checkAlert(quotaWithCompletion(61000,22,completed),0);
    const lower=quotaWithCompletion(6000,9,completed);
    assert.match(text(quotaWithCompletion(61000,9,lower)),/额度 ≤10%/);
    const alreadyShown=quotaWithCompletion(0,19);
    const again=quotaWithCompletion(1000,19,alreadyShown);
    checkAlert(quotaWithCompletion(61000,19,again),0);
    const dipped=quotaWithCompletion(6000,9,again);
    checkAlert(quotaWithCompletion(61000,19,dipped),0);
    assert.match(text(quotaWithCompletion(61000,9,dipped)),/额度 ≤10%/);
});

test('context warnings are per live session and require fresh, meaningful context', () => {
    const usage={contextUsedTokens:900,contextWindow:1000};
    function render(extra,settings={}){
        return invoke({settings,source:ready({tasks:[{...running,usageAt:T,usage,...extra}]})});
    }
    const warning=render({});
    assert.match(warning.storage.alerts.active.text,/上下文/);
    assert.ok(nodes(warning.pinned.canvas.nodes).some(n=>n.path===logo));
    for (const extra of [{usageAt:T-301000},{status:'completed'},{usage:null},{usage:{...usage,contextWindow:0}}])
        assert(!render(extra).storage.alerts.active);
    assert(!render({}, {'context-alert':'0'}).storage.alerts.active);
    assert(!render({}, {'context-alert':'9'}).storage.alerts.active);
});

test('1.12 bridge timing overrides observation estimates while a 1.11 bridge keeps an approximate duration', () => {
    const first=invoke({source:ready()});
    assert(first.storage.snapshot.tasks[0].estimatedStart);
    const second=invoke({now:T+8000,storage:first.storage,source:ready({tasks:[{...running,updatedAt:T+8000}]},T+8000)});
    assert.equal(second.storage.snapshot.tasks[0].startedAt,T);
    const timed=invoke({now:T+10000,storage:second.storage,source:ready({tasks:[{...running,startedAt:T-50000,updatedAt:T+10000}]},T+10000)});
    assert.ok(!timed.storage.snapshot.tasks[0].estimatedStart);
    assert.match(text(timed),/01:00/);
});

// The native helper receives opaque task IDs. No command, URL or process is invoked here.
function hookTask(letter, finishedAt) {
    return {id:letter.repeat(32),status:finishedAt?'completed':'running',
        completedAt:finishedAt?T+finishedAt:null,updatedAt:T+(finishedAt||0)};
}
function hookFrame(tasks, at, previous, primary=true) {
    return {now:T+at,storage:previous?.storage,supports_pinned_primary:primary,
        codexTasks:{connected:true,tasks}};
}
test('native popups announce each fresh batch once and keep the pinned session target', () => {
    const settings={'completion-popup':'true'};
    const start=invoke({...hookFrame([hookTask('a'),hookTask('b')],0),settings});
    assert(!start.notice);
    const tasks=[hookTask('a',1000),{...hookTask('b',2000),title:'private synthetic name'}];
    const input={...hookFrame(tasks,3000,start),settings};
    const done=invoke(input);
    assert.equal(done.notice.title,'2 项任务已完成');
    assert.equal(done.notice.icon,'flag');
    assert.match(done.notice.body,/12\/14 10:00/);
    assert.match(done.notice.body,/ChatGPT 图标/);
    assert(!JSON.stringify(done.notice).includes('private'));
    for(const t of tasks)assert(!JSON.stringify(done.notice).includes(t.id));
    assert.equal(invoke(input).notice.id,done.notice.id);
    assert(!invoke({...input,storage:undefined}).notice);
    const follow={...hookFrame(tasks,68000,done),settings};
    assert(!invoke(follow).notice);
    const opened=click(done.pinned.primary.action,follow);
    assert.deepEqual(opened.openCodexTask,{id:tasks[1].id});
    assert(!opened.notice);
    assert(!click('dismiss-alert',follow).notice);
    const next=invoke({...hookFrame([tasks[0],hookTask('b',70000)],72000,opened),settings});
    assert.equal(next.notice.title,'任务已完成');
    assert.notEqual(next.notice.id,done.notice.id);
});
test('popup switch respects the master setting, authorization and native-only scope', () => {
    const baseline=invoke(hookFrame([hookTask('a')],0));
    const tasks=[hookTask('a',1000)];
    const input=hookFrame(tasks,2000,baseline);
    const settings={'completion-popup':'true'};
    const silent=invoke({...input,settings:{'completion-popup':'false'}});
    assert(silent.pinned.primary && !silent.notice);
    assert(!invoke({...hookFrame(tasks,3000,silent),settings}).notice);
    const off=invoke({...input,settings:{...settings,'notify-complete':'false'}});
    assert(!off.notice && !off.storage.alerts.active);
    assert(!invoke({...input,settings,codexTasks:{connected:false,tasks:[]}}).notice);
    const before=invoke({source:ready()});
    const bridge=invoke({settings,storage:before.storage,now:T+2000,
        source:ready({tasks:[{...running,status:'completed',completedAt:T+1000,updatedAt:T+1000}]},T+2000)});
    checkAlert(bridge,1);
});
function firstNativeAlert(primary=true) {
    const idle={...hookTask('b'),status:'unknown'};
    const baseline=invoke(hookFrame([hookTask('a'),idle],0,null,primary));
    const tasks=[hookTask('a',1000),idle];
    const alert=invoke(hookFrame(tasks,2000,baseline,primary));
    checkAlert(alert,1);
    return {tasks,alert};
}

test('native completion binds one matching host action and two non-overlapping page hit areas', () => {
    const {alert,tasks}=firstNativeAlert();
    const primary=alert.pinned.primary;
    assert.match(primary.action,/^done-[a-z0-9_-]+$/);
    assert.ok(primary.action.length<=40);
    assert.equal(primary.label,'回到会话');
    assert.ok(alert.status.actions.some(button=>button.id===primary.action&&button.label===primary.label));
    assert.ok(!nodes(alert.pinned.canvas.nodes).some(n=>n.hit));
    const controls=nodes(alert.canvas.nodes).filter(n=>n.hit);
    const body=controls.find(n=>n.hit.action===primary.action).rect;
    const close=controls.find(n=>n.hit.action==='dismiss-alert').rect;
    assert.ok(body[2]>0&&body[3]>0&&close[2]>0&&close[3]>0);
    assert.ok(body[0]+body[2]<=close[0]&&close[0]+close[2]<=387);
    assert.ok(body[1]<close[1]+close[3]&&close[1]<body[1]+body[3]);
    assert.equal(alert.openCodexTask,undefined);
    const clicked=click(primary.action,hookFrame(tasks,2500,alert));
    assert.deepEqual(clicked.openCodexTask,{id:tasks[0].id});
    checkAlert(clicked,1);
    assert.equal(clicked.storage.alerts.active.read,true);
    assert(!clicked.pinned);
    const again=invoke(hookFrame(tasks,2800,clicked));
    assert(!again.pinned && !again.notice);
    checkIcon(again.canvas,false);
    assert(actions(again).includes(primary.action));
    const unread=invoke(hookFrame([hookTask('a',3000)],3200,again));
    checkAlert(unread,1);
    assert.notEqual(unread.pinned.primary.action,primary.action);
    const stale=click(primary.action,hookFrame([hookTask('a',3000)],3300,unread));
    assert(!stale.openCodexTask);
    checkUnreadPin(stale);
    const dismissed=click('dismiss-alert',hookFrame([hookTask('a',3000)],3400,stale));
    assert(!dismissed.openCodexTask && !dismissed.pinned && !completionHint(dismissed));
});

test('new turn immediately restores the running pin and keeps only a dated completion on the page', () => {
    const {alert,tasks}=firstNativeAlert();
    const again=[tasks[1],{...tasks[0],status:'running',updatedAt:T+2100}];
    const quick=invoke(hookFrame(again,2200,alert));
    checkRunningPin(quick);
    assert.match(completionHint(quick),/上轮完成于 10:00/);
    assert.doesNotMatch(text(quick),/任务已完成/);
    const held=invoke(hookFrame(again,85000,quick));
    checkAlert(held,1);
    const jump=actions(held).find(a=>a.startsWith('done-'));
    assert.equal(jump,alert.pinned.primary.action);
    const opened=click(jump,hookFrame(again,86000,held));
    assert.deepEqual(opened.openCodexTask,{id:tasks[0].id});
    checkAlert(opened,1);
    const closed=click('dismiss-alert',hookFrame(again,87000,opened));
    assert.equal(closed.openCodexTask,undefined);
    checkAlert(closed,0);
    const stale=click(jump,hookFrame(again,88000,closed));
    assert.equal(stale.openCodexTask,undefined);
    checkAlert(stale,0);
    checkRunningPin(stale);
    const finished=invoke({...hookFrame([hookTask('a',90000)],91000,stale),settings:{'completion-popup':'true'}});
    assert.equal(finished.notice.title,'任务已完成');
    assert.notEqual(finished.pinned.primary.action,jump);
    checkUnreadPin(finished);
    assert(!finished.pinned.canvas.binds?.spin);
});

test('an approval or another live conversation takes priority over a completion shortcut', () => {
    const baseline=invoke(hookFrame([hookTask('a'),hookTask('b')],0));
    const tasks=[hookTask('a',1000),hookTask('b')];
    const alert=invoke({...hookFrame(tasks,2000,baseline),settings:{'completion-popup':'true'}});
    checkRunningPin(alert);
    assert.match(alert.notice.body,/打开「Codex 助手」/);
    assert.match(completionHint(alert),/会话 1 已完成/);
    const key=actions(alert).find(a=>a.startsWith('done-'));
    const clicked=click(key,hookFrame(tasks,2100,alert));
    assert.deepEqual(clicked.openCodexTask,{id:tasks[0].id});
    checkRunningPin(clicked);
    const waiting=invoke(hookFrame([tasks[0],{...tasks[1],status:'waitingApproval',updatedAt:T+2500}],2600,clicked));
    assert.match(JSON.stringify(waiting.pinned),/待审批/);
    assert.doesNotMatch(JSON.stringify(waiting.pinned),/已完成/);
    assert(!waiting.pinned.primary);
    const ended=invoke(hookFrame([tasks[0],hookTask('b',3200)],3500,waiting));
    checkAlert(ended,1);
    assert.notEqual(ended.pinned.primary.action,key);
});

test('missed Stop followed by a new turn advances the cursor without a stale popup', () => {
    const settings={'completion-popup':'true'};
    const start=invoke(hookFrame([hookTask('a')],0));
    for(const status of ['running','waitingApproval','unknown']){
        const row={...hookTask('a',1000),status,updatedAt:T+2100};
        const resumed=invoke({...hookFrame([row],2300,start),settings});
        checkAlert(resumed,0);
        assert.equal(resumed.storage.completionSeen[row.id],T+1000);
        if(status==='running')checkRunningPin(resumed);
        const repeat=invoke({...hookFrame([hookTask('a',1000)],2400,resumed),settings});
        checkAlert(repeat,0);
        const done=invoke({...hookFrame([hookTask('a',3500)],4000,resumed),settings});
        assert.equal(done.notice.title,'任务已完成');
        assert.equal(done.storage.alerts.active.count,1);
    }
});

test('native merged alert targets the latest completion independently of list order', () => {
    const baseline=invoke(hookFrame([hookTask('a'),hookTask('b')],0));
    const first=hookTask('a',1000),latest=hookTask('b',2000);
    for (const tasks of [[latest,first],[first,latest]]) {
        const merged=invoke(hookFrame(tasks,3000,baseline));
        checkAlert(merged,2);
        const clicked=click(merged.pinned.primary.action,hookFrame(tasks.slice().reverse(),4000,merged));
        assert.deepEqual(clicked.openCodexTask,{id:latest.id});
        checkAlert(clicked,2);
    }
});

test('an action for an older completion cannot open or dismiss a newly arriving one', () => {
    const {alert,tasks}=firstNativeAlert();
    const latest=hookTask('b',4000),next=[tasks[0],latest];
    const merged=invoke(hookFrame(next,5000,alert));
    checkAlert(merged,2);
    assert.notEqual(alert.pinned.primary.action,merged.pinned.primary.action);
    const stale=click(alert.pinned.primary.action,hookFrame(next,5500,merged));
    assert.equal(stale.openCodexTask,undefined);
    checkAlert(stale,2);
    // The host can deliver a new snapshot while a click on the previous × is queued.
    const raced=click('dismiss-alert',hookFrame(next,5000,alert));
    assert.equal(raced.openCodexTask,undefined);
    assert.equal(raced.storage.alerts.active?.kind,'done');
    const opened=click(raced.pinned.primary.action,hookFrame(next,6000,raced));
    assert.deepEqual(opened.openCodexTask,{id:latest.id});
});

test('without pinned shortcuts the expanded alert still opens, but stale or revoked targets fail closed', () => {
    const {alert,tasks}=firstNativeAlert(false);
    assert.equal(alert.pinned.primary,undefined);
    const key=actions(alert).find(a=>a.startsWith('done-'));
    assert.ok(key);
    const current=hookFrame(tasks,3000,alert,false);
    const opened=click(key,current);
    assert.deepEqual(opened.openCodexTask,{id:tasks[0].id});
    checkAlert(opened,1);
    for(const delta of [{codexTasks:null},{codexTasks:{connected:false,tasks}},
        {codexTasks:{connected:true,tasks:[tasks[1]]}},{settings:{'notify-complete':'false'}}]){
        const result=click(key,{...current,...delta});
        assert.equal(result.openCodexTask,undefined);
        assert.ok(!actions(result).includes(key));
    }
});
