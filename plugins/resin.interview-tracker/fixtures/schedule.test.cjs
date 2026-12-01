const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const plugin = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8"), plugin);

function run(time, storage, id) {
    const input = {
        now: Date.parse(time + "+08:00"),
        tz: { offset_minutes: 480 },
        storage: structuredClone(storage)
    };
    return id ? plugin.action({ ...input, action: { id } }) : plugin.refresh(input);
}

function record(id = "a", company = "甲公司") {
    return {
        id, company, role: "开发", totalTechRounds: 2, techPassed: 0,
        status: "流程中", group: "active", appliedAt: "2026-11-26",
        startTime: "2026-12-01 14:30", endTime: "15:30", note: "",
        updatedAt: Date.parse("2026-11-30T12:00:00+08:00")
    };
}

const beforeMidnight = "2026-11-30T23:59:00";
const afterMidnight = "2026-12-01T00:00:15";

test("跨午夜只改时分，预览与保存都保留面试日期", () => {
    for (const startTime of ["2026-12-01 14:30", "12-01 14:30"]) {
        let out = run(beforeMidnight, { records: [{ ...record(), startTime }] }, "open-edit-time");
        out = run(beforeMidnight, out.storage, "et-time-15-30");
        out = run(afterMidnight, out.storage);
        const preview = out.canvas.nodes.find(node => node.text?.startsWith("面试时间 ("));
        const saved = run(afterMidnight, out.storage, "save-edit-time").storage.records[0];
        assert.equal(saved.startTime, "2026-12-01 15:30");
        assert.equal(saved.endTime, "16:30");
        assert.equal(saved.appliedAt, "2026-11-26");
        assert.equal(preview.text, "面试时间 (12-01 15:30~16:30)");
    }
});

test("跨午夜保留明确选中的日期", () => {
    let out = run(beforeMidnight, { records: [record()] }, "open-edit-time");
    out = run(beforeMidnight, out.storage, "et-day-2");
    out = run(afterMidnight, out.storage, "save-edit-time");
    assert.equal(out.storage.records[0].startTime, "2026-12-02 14:30");
});

test("同一时刻的两场面试同批提醒，刷新后不重复", () => {
    const records = [record(), record("b", "乙公司")];
    const beforeStart = "2026-12-01T14:29:45";
    const out = run(beforeStart, { records });
    assert.match(out.notice?.body ?? "", /甲公司/);
    assert.match(out.notice?.body ?? "", /乙公司/);
    assert.equal(out.storage.notifiedIds.length, 2);
    assert.equal(run("2026-12-01T14:29:50", out.storage).notice, undefined);
    assert.equal(run("2026-12-01T14:30:45", out.storage).notice, undefined);
});

test("同批超过 30 场时，窗口内仍能对每场去重", () => {
    const records = Array.from({ length: 31 }, (_, index) => record(`r_${index}`));
    const out = run("2026-12-01T14:29:45", { records });
    assert.match(out.notice?.title ?? "", /31 场/);
    assert.equal(out.storage.notifiedIds.length, 31);
    assert.equal(run("2026-12-01T14:29:50", out.storage).notice, undefined);
});

test("冷却期内夹一次用户操作，窗口过后仍能补发且不重复", () => {
    const records = [
        record("a", "甲公司"),
        { ...record("b", "乙公司"), startTime: "2026-12-01 14:31", endTime: "15:31" }
    ];
    let out = run("2026-12-01T14:15:45", { records });
    assert.match(out.notice?.title ?? "", /甲公司/);
    assert.equal(out.storage.notifiedIds.length, 1);

    // 冷却期内用户操作触发 render，第二场保留为待发送，不提前记为已发
    out = run("2026-12-01T14:16:05", out.storage, "open-edit-time");
    assert.equal(out.notice, undefined);
    assert.equal(out.storage.notifiedIds.length, 1);

    // 冷却期满后刷新补发第二场，后续重复刷新不再重发
    out = run("2026-12-01T14:16:45", out.storage);
    assert.match(out.notice?.title ?? "", /乙公司/);
    assert.equal(out.storage.notifiedIds.length, 2);
    assert.equal(run("2026-12-01T14:17:00", out.storage).notice, undefined);
    assert.equal(run("2026-12-01T14:18:00", out.storage).notice, undefined);
});
