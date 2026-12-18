// Only synthetic quota windows. Run from any directory with node --test.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'));
function realm() {
    const ctx = vm.createContext({});
    script.runInContext(ctx);
    return ctx;
}
const now = Date.parse('2026-12-30T16:01:00Z');
const weekly = {label:'7天', remainingPct:80, resetAt:Date.parse('2026-12-31T02:00:00Z') / 1000};
const hourly = {label:'5小时', remainingPct:12.3, resetAt:now / 1000 + 300};
const flat = nodes => nodes.flatMap(n => [n, ...flat(n.group || [])]);

test('跨年直接跳到选中月份，小时周期仅标记已上报时间', () => {
    const c = realm();
    const dec = c.resetCalendar([weekly,hourly],now,480);
    assert.equal(dec.today,31);
    assert.equal(dec.marks[31].labels.length,2);
    assert.ok(dec.marks[31].known);
    const jan = c.resetCalendar([weekly,hourly],now,480,1);
    assert.equal(jan.year,2027);
    assert.equal(jan.month,1);
    assert.equal(jan.today,null);
    assert.deepEqual(Object.keys(jan.marks),['7','14','21','28']);
    assert.ok(!jan.marks[7].known);
    assert.match(jan.marks[7].labels[0],/推算 01\/07 10:00/);
    const projected = c.resetCalendar([{...weekly,label:'1天'}],now,480,12);
    assert.equal(Object.keys(projected.marks).length,31);
    assert.ok(!projected.marks[31].known);
});

test('闰年、负时区、首日零点和过期上报', () => {
    const c = realm(), t = Date.parse('2028-02-01T02:00:00Z');
    const w = {...weekly,resetAt:Date.parse('2028-02-01T08:00:00Z') / 1000};
    assert.equal(c.resetCalendar([w],t,-480).today,31);
    const feb = c.resetCalendar([w],t,-480,1);
    assert.equal(feb.days,29);
    assert.deepEqual(Object.keys(feb.marks),['1','8','15','22','29']);
    assert.equal(feb.marks[1].known,true);
    assert.match(feb.marks[1].labels[0],/已上报 02\/01 00:00/);
    assert.deepEqual(Object.keys(c.resetCalendar([w],w.resetAt*1000,-480,1).marks),[]);
});

test('月历有上下月边界、返回本月和空心重置日', () => {
    const c = realm(), a = c.readAppearance({});
    function render(delta) {
        return c.calendarNodes(c.resetCalendar([weekly],now,480,delta),0,0,147,a).nodes;
    }
    const actions = delta => Array.from(render(delta),n=>n.hit?.action).filter(Boolean);
    assert.deepEqual(actions(0),['month-next']);
    assert.deepEqual(actions(1),['month-prev','month-now','month-next']);
    assert.deepEqual(actions(12),['month-prev','month-now']);
    const jan = render(1);
    assert.equal(jan.filter(n=>n.rect&&n.stroke===a.accent&&n.fill==='#00000000').length,4);
    assert.ok(jan.some(n=>n.text==='推算重置时间'));
    assert.ok(!jan.some(n=>n.opacity===0.35));
});

test('双周期每秒计时绑定独立，隐藏月历后继续计时', () => {
    const c = realm(), model = {now,offset:480};
    const windows = [hourly,weekly], a = c.readAppearance({'show-reset-calendar':'false'});
    const geometry = c.quotaLayout(windows,a,371,model);
    assert.equal(geometry.calendar,null);
    windows.forEach((w,i)=>{
        const tile = c.quotaTile(w,i,2,0,0,174,{quotaAt:now},model,a,geometry.tileHeight);
        assert.ok(tile.nodes.some(n => n.text?.includes('{quotaReset'+i+'}')));
        assert.ok(tile.nodes.some(n => n.text?.includes(c.timeText(w.resetAt,480))));
        const countdown = model.binds['quotaReset'+i].countdown;
        assert.equal(countdown.target_at,w.resetAt);
        assert.equal(countdown.format,'HH:mm:ss');
    });
});

test('无效或到期时间不建立绑定，过期后不再展示剩余百分比', () => {
    const c = realm(), model = {now,offset:480,binds:{}};
    for (const resetAt of [null,NaN,-1,1e15,now/1000]) {
        const tile = c.quotaTile({...weekly,resetAt},0,1,0,0,215,{quotaAt:now},model,c.readAppearance({}),152);
        assert.equal(Object.keys(model.binds).length,0);
        if (resetAt===now/1000)assert.equal(tile.value,'待更新');
    }
});

test('大字号、最大留白及窄列中，额度图形不越界', () => {
    const c = realm(), model = {now,offset:480};
    for (const style of ['ring','arc','line']) {
        const a = c.readAppearance({'padding':'24','block-gap':'24','gauge-radius':'40','stroke-width':'8',
            'detail-size':'16','text-size':'22','quota-size':'32','quota-style':style});
        const g = c.quotaLayout([hourly,weekly],a,339,model);
        assert.equal(g.columns,1);
        const tile = c.quotaTile(weekly,0,1,0,0,g.tileArea,{quotaAt:now},model,a,g.tileHeight);
        for(const n of tile.nodes){
            if(n.text)assert.ok(n.at[1]>=0 && n.at[1]<=g.tileHeight && n.size>=6 && n.max_width<=g.tileArea);
            if(n.arc)assert.ok(n.arc.c[0]>=n.arc.r && n.arc.c[0]+n.arc.r<=g.tileArea);
        }
    }
});

test('跨 refresh 保持选中月份并为每个倒计时提供可用绑定', () => {
    let storage;
    function step(id) {
        const c = realm(), input={now,settings:{},storage,tz:{offset_minutes:480},source:{status:'ready',
            text:JSON.stringify({schema:1,observedAt:now,quotaAt:now,tasks:[],windows:[hourly,weekly]})}};
        const out = id ? c.action({...input,action:{id}}) : c.refresh(input);
        storage = JSON.parse(JSON.stringify(out.storage));
        const nodes = flat(out.canvas.nodes);
        assert.equal(out.canvas.binds.quotaReset0.countdown.target_at,hourly.resetAt);
        assert.equal(out.canvas.binds.quotaReset1.countdown.target_at,weekly.resetAt);
        return nodes.find(n=>/^\d{4}年\d+月$/.test(n.text))?.text;
    }
    assert.equal(step(),'2026年12月');
    assert.equal(step('month-next'),'2027年1月');
    assert.equal(step(),'2027年1月');
    assert.equal(step('month-next'),'2027年2月');
    assert.equal(step('month-prev'),'2027年1月');
    assert.equal(step('month-now'),'2026年12月');
});
