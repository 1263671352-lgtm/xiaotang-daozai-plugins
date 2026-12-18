// Only synthetic task data. Each case evaluates the same script shipped to Daozai.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'));
const now = Date.UTC(2026, 11, 14, 2, 0), model = {now, offset: 480, settings: {}};
const task = {
    key: 'synthetic1', id: '01900000-0000-7000-8000-000000000001', project: '模拟项目',
    status: 'running', startedAt: now - 206000, updatedAt: now - 5000,
    done: 2, total: 5, turnUsage: {inputTokens: 2000, outputTokens: 350, cachedInputTokens: 1900},
    usage: {totalTokens: 987654, contextUsedTokens: 6250, contextWindow: 10000}
};
function load() {
    const ctx = vm.createContext({});
    script.runInContext(ctx);
    return ctx;
}
const text = nodes => nodes.map(n => n.text || '').join(' ');
const has = (nodes, id) => nodes.some(n => n.hit?.action === id);
function row(ctx, t, input = model) {
    const a = ctx.readAppearance(input.settings), h = ctx.taskRowHeight(a);
    return ctx.taskRowNodes(t, a.padding, 0, 387 - 2 * a.padding, h, input, a);
}

test('duration follows the current turn, freezes at completion or when activity goes stale', () => {
    const {taskElapsed} = load();
    assert.equal(taskElapsed(task, now), '03:26');
    assert.equal(taskElapsed(task, now + 1000), '03:27');
    assert.equal(taskElapsed({...task, startedAt: now - 3661000, estimatedStart: true}, now), '约 01:01:01');
    assert.equal(taskElapsed({...task, startedAt: now, updatedAt: now}, now), '00:00');
    assert.equal(taskElapsed({...task, status: 'completed', completedAt: now - 24000}, now + 600000), '03:02');
    assert.equal(taskElapsed({...task, status: 'waiting'}, now), '03:26');
    assert.equal(taskElapsed({...task, status: 'interrupted'}, now), '03:21');
    assert.equal(taskElapsed(task, now + 610000), '03:21');
    assert.equal(taskElapsed(task, now, true), '03:21');
    for (const change of [{startedAt: null}, {startedAt: now + 1}, {status: 'completed'},
        {status: 'completed', completedAt: task.startedAt - 1}, {status: 'unknown'}]) {
        assert.equal(taskElapsed({...task, ...change}, now), '未知');
    }
});

test('row keeps usage, cache hit, context, running indicator, click target and measured progress', () => {
    const ctx = load();
    const nodes = row(ctx, task);
    assert.ok(has(nodes, 'detail-' + task.key));
    assert.ok(nodes.some(n => n.loop?.kind === 'spin'));
    for (const part of ['模拟项目', '03:26', '2/5', '2350 Token', '95%', '上下文剩 37.5%']) {
        assert.ok(text(nodes).includes(part), part);
    }
    const bars = nodes.filter(n => n.rect?.[3] === 4);
    assert.equal(bars.length, 2);
    assert.equal(bars[1].rect[2], bars[0].rect[2] * 0.4);
    assert.equal(row(ctx, {...task, done: 0}).filter(n => n.rect?.[3] === 4).length, 1);
    for (const bad of [{total: 0}, {done: -1}, {done: 6}, {done: 1.5}, {total: null}]) {
        assert.equal(row(ctx, {...task, ...bad}).filter(n => n.rect?.[3] === 4).length, 0);
    }
    assert.ok(!has(row(ctx, {...task, key: undefined}), 'detail-undefined'));
});

test('detail respects native jump eligibility and hides thread identifiers', () => {
    const ctx = load(), pinned = {text: 'Codex'};
    for (const canOpen of [false, true]) {
        const out = ctx.renderTaskDetail(model, {...task, canOpen}, pinned);
        const nodes = out.canvas.nodes;
        assert.equal(out.pinned, pinned);
        assert.equal(out.status.state, 'running');
        assert.ok(out.canvas.height <= 360);
        assert.ok(has(nodes, 'home'));
        assert.equal(has(nodes, 'open-' + task.key), canOpen);
        for (const part of ['03:26', '上次活动 12/14 09:59', '2/5', '2,350', '1,900', '95%', '3,750 / 10,000', '37.5%']) {
            assert.ok(text(nodes).includes(part), part);
        }
        assert.ok(!text(nodes).includes(task.id));
    }
    for (const project of [task.id, 'Codex 会话 0cd23']) {
        const t = {...task, project};
        assert.ok(!text(row(ctx, t)).includes(project));
        assert.ok(!text(ctx.renderTaskDetail(model, t, null).canvas.nodes).includes(project));
    }
});

test('unknown turn usage does not leak session totals into the current turn', () => {
    const ctx = load(), t = {...task, turnUsage: null, startedAt: null, done: 0, total: 0};
    const out = ctx.renderTaskDetail(model, t, null);
    assert.match(text(out.canvas.nodes), /耗时 未知/);
    assert.match(text(out.canvas.nodes), /命中率 未知/);
    assert.match(text(out.canvas.nodes), /暂无计划步骤/);
    assert.match(text(out.canvas.nodes), /37\.5%/);
    assert.doesNotMatch(text(out.canvas.nodes) + text(row(ctx, t)), /987,654|987654|987\.65k|NaN|Infinity/);
});

test('custom task fonts, density and padding keep row and detail elements in bounds', () => {
    const ctx = load();
    for (const density of ['compact', 'comfortable']) for (const size of [10, 22]) for (const detail of [8, 16]) {
        const settings = {density, 'text-size': size, 'detail-size': detail, 'row-height': 44,
            padding: 24, 'block-gap': 24, 'quota-size': 32, 'title-size': 26};
        const input = {...model, settings}, a = ctx.readAppearance(settings);
        const h = ctx.taskRowHeight(a) - a.gap, detailOut = ctx.renderTaskDetail(input, {...task, canOpen: true}, null);
        for (const [nodes, max] of [[row(ctx, task, input), h], [detailOut.canvas.nodes, detailOut.canvas.height]]) {
            for (const n of nodes) {
                if (n.rect) {
                    const [x, y, w, height] = n.rect;
                    assert.ok(x >= 0 && y >= 0 && w > 0 && height > 0 && x + w <= 387 && y + height <= max);
                }
                if (n.text) {
                    const [x, y] = n.at, left = x - n.max_width * (n.align === 'right' ? 1 : n.align === 'center' ? 0.5 : 0);
                    assert.ok(left >= 0 && n.max_width > 0 && left + n.max_width <= 387 && y >= 0 && y <= max);
                }
            }
        }
    }
});
