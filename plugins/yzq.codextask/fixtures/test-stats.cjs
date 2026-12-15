// Only synthetic bridge counters. Every sample crosses the same JSON boundary as plugin storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'));
const T = Date.UTC(2026, 11, 14, 2);
const copy = o => JSON.parse(JSON.stringify(o));
function invoke(method, ...args) {
    const ctx = vm.createContext({});
    script.runInContext(ctx);
    return copy(ctx[method](...copy(args)));
}
function task(usageAt, totalTokens, inputTokens, cachedInputTokens, id = 'thread-1', project = 'alpha') {
    return {id, project, usageAt, updatedAt: usageAt, usage: {totalTokens, inputTokens, cachedInputTokens}};
}
function sample(stats, observedAt, tasks, offset = 480) {
    return invoke('collectStats', stats, {observedAt, tasks}, observedAt, offset);
}
function chart(stats, period = 'day') {
    return invoke('renderStats', {now:T, offset:480, settings:{}}, stats, period, null);
}

test('new sessions establish a baseline, repeated and out-of-order samples cannot increase totals', () => {
    const old = task(T, 9000000, 8000000, 7800000);
    const next = task(T+1000, 9000100, 8000070, 7800060);
    let s = sample(null,T,[old]);
    assert.equal(s.day.total,0);
    s = sample(s,T+1000,[old,next,next]);
    assert.equal(s.day.total,100);
    assert.deepEqual(s.day.bars[10],{total:100,input:70,cached:60,partial:false});
    assert.deepEqual(sample(s,T+1000,[next]),s);
    assert.deepEqual(sample(s,T,[old]),s);
    s = sample(s,T+1500,[old]);
    s = sample(s,T+2000,[next]);
    assert.equal(s.day.total,100);
    assert.equal(s.month.total,100);
    assert.equal(s.week.total,100);
});

test('cache hit ratio is weighted by input deltas, project ranking groups different sessions', () => {
    let s = sample(null,T,[task(T,0,0,0),task(T,0,0,0,'thread-2','beta'),task(T,0,0,0,'thread-3')]);
    s = sample(s,T+1000,[task(T+1000,30,10,10),task(T+1000,200,90,0,'thread-2','beta'),task(T+1000,20,0,0,'thread-3')]);
    assert.deepEqual(s.day.projects,[{name:'alpha',total:50},{name:'beta',total:200}]);
    for (const period of ['day','week','month']) {
        const view = chart(s,period);
        assert.deepEqual(view.status.metrics.map(m=>m.value),['250','10%']);
        const list = view.canvas.nodes.find(n=>n.group).group;
        const text = list.map(n=>n.text).filter(Boolean);
        assert.deepEqual(text,['1','beta','200','2','alpha','50']);
        assert.doesNotMatch(JSON.stringify(view),/thread-/);
        assert.deepEqual(view.canvas.nodes.filter(n=>n.hit).map(n=>n.hit.action),['stats-day','stats-week','stats-month','home']);
    }
});

test('missing or inconsistent cache counters never appear as a false hit rate or extra tokens', () => {
    for (const invalid of [undefined,99,-1]) {
        let s = sample(null,T,[task(T,100,50,5)]);
        s = sample(s,T+1000,[task(T+1000,150,90,invalid)]);
        assert.equal(s.day.total,50);
        assert.equal(chart(s).status.metrics[1].value,'—');
    }
});

test('a counter reset, missing session or sampling gap re-establishes the baseline', () => {
    let s = sample(null,T,[task(T,5000)]);
    s = sample(s,T+1000,[task(T+1000,100)]);
    s = sample(s,T+2000,[task(T+2000,110)]);
    s = sample(s,T+3000,[]);
    s = sample(s,T+4000,[task(T+4000,3100)]);
    s = sample(s,T+305000,[task(T+305000,8000)]);
    s = sample(s,T+306000,[task(T+306000,8010)]);
    assert.equal(s.day.total,20);
    s = sample(s,T+490000,[task(T+306000,8010)]);
    s = sample(s,T+607000,[task(T+607000,9000)]);
    assert.equal(s.day.total,20);
    s = sample(s,T+608000,[{id:'thread-1',title:'native',status:'running',updatedAt:T+608000}]);
    assert.equal(s.day.total,20);
    assert.equal(s.bases.length,0);
});

test('local midnight, year change and Monday boundaries use the event time, including delayed observations', () => {
    const midnight = Date.UTC(2026,11,31,16);
    let s = sample(null,midnight-2000,[task(midnight-2000,100)]);
    s = sample(s,midnight-1000,[task(midnight-1000,120)]);
    assert.equal(s.month.bars[30].total,20);
    s = sample(s,midnight+100,[task(midnight-500,135)]);
    assert.equal(s.month.total,0);
    assert.equal(s.day.total,0);
    assert.equal(s.week.bars[3].total,35);
    s = sample(s,midnight+500,[task(midnight+500,160)]);
    assert.equal(s.day.bars[0].total,25);
    assert.equal(s.month.bars[0].total,25);
    assert.equal(s.week.total,60);
    const monday = Date.UTC(2026,11,14,5);
    s = sample(null,monday-2000,[task(monday-2000,250)],-300);
    s = sample(s,monday-1000,[task(monday-1000,300)],-300);
    assert.equal(s.week.bars[6].total,50);
    s = sample(s,monday,[task(monday,340)],-300);
    assert.equal(s.week.total,40);
    assert.equal(s.day.total,40);
    assert.equal(s.month.total,90);
});

test('empty native mode has no invented consumption, and stale snapshots are skipped', () => {
    const empty = invoke('collectStats',null,null,T,480);
    assert.deepEqual(chart(empty).status.metrics.map(m=>m.value),['—','—']);
    assert.deepEqual(invoke('collectStats',empty,{observedAt:T-301000,tasks:[task(T-301000,900)]},T,480),empty);
    assert.deepEqual(invoke('collectStats',empty,{observedAt:T+400000,tasks:[task(T+400000,900)]},T,480),empty);
});

test('many sessions and project names stay within the storage and canvas budgets', () => {
    let s = null;
    for (let group=0;group<3;group++) {
        const rows = Array.from({length:32},(_,i)=>'数据'.repeat(14)+'-'+String(group*32+i).padStart(3,'0'));
        const t = T+group*2000;
        s = sample(s,t,rows.map(name=>task(t,100,50,40,name+name,name)));
        s = sample(s,t+1000,rows.map(name=>task(t+1000,200,110,80,name+name,name)));
    }
    assert.equal(s.month.projects.length,48);
    assert.equal(s.month.other,4800);
    assert.equal(s.month.total,9600);
    assert.ok(Buffer.byteLength(JSON.stringify(s))<64*1024);
    const view = chart(s,'month');
    assert.ok(Buffer.byteLength(JSON.stringify(view))<64*1024);
    assert.ok(view.canvas.nodes.some(n=>n.scroll));
});
