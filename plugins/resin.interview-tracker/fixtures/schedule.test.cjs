const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const plugin = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8"), plugin);

function run(time, storage, id, form, data) {
    const input = {
        now: Date.parse(time + "+08:00"),
        tz: { offset_minutes: 480 },
        storage: structuredClone(storage),
        ...(data ? { data } : {})
    };
    return id ? plugin.action({ ...input, action: form ? { id, form } : { id } }) : plugin.refresh(input);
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

const presets = { "presets.json": JSON.parse(fs.readFileSync(path.join(__dirname, "..", "presets.json"), "utf8")) };

function collectTexts(nodes) {
    const out = [];
    for (const n of nodes ?? []) {
        if (typeof n.text === "string") out.push(n.text);
        if (Array.isArray(n.group)) out.push(...collectTexts(n.group));
    }
    return out;
}

test("常用公司与选公司界面不带轮数，并兼容旧存储格式", () => {
    const legacyStorage = { customCompanies: [{ name: "旧格式公司", rounds: 4 }] };
    let out = run("2026-12-10T10:00:00", legacyStorage, "open-config", null, presets);
    let texts = collectTexts(out.canvas.nodes);
    assert.ok(!texts.includes("默认轮数"));
    assert.ok(texts.includes("字节跳动"));
    assert.ok(texts.includes("旧格式公司"));
    assert.ok(!texts.some(t => /轮\)$/.test(t)));

    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "新公司" }, presets);
    assert.ok(out.storage.customCompanies.includes("新公司"));

    out = run("2026-12-10T10:00:00", out.storage, "cancel", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "open-add", null, presets);
    texts = collectTexts(out.canvas.nodes);
    assert.ok(texts.includes("字节跳动"));
    assert.ok(texts.includes("新公司"));
    assert.ok(!texts.some(t => /轮\)$/.test(t)));
});

test("新增面试支持手动填写早期日期时刻并校验格式", () => {
    let out = run("2026-12-10T10:00:00", {}, "open-add", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-2", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-3", null, presets);

    // 非法格式留在当前步骤并提示错误
    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "2026-02-30 10:00", f2: "早期面经" }, presets);
    assert.equal(out.storage.records.length, 0);
    assert.equal(out.storage.ui.mode, "add");
    assert.ok(collectTexts(out.canvas.nodes).some(t => t.includes("时间格式有误")));

    // 手动输入早期日期（支持斜杠和单位数小时）
    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "2025/9/5 9:30", f2: "早期面经" }, presets);
    assert.equal(out.storage.ui.mode, "browse");
    assert.equal(out.storage.records.length, 1);
    const saved = out.storage.records[0];
    assert.equal(saved.startTime, "2025-09-05 09:30");
    assert.equal(saved.endTime, "10:30");
    assert.equal(saved.appliedAt, "2025-09-05");
    assert.equal(saved.note, "早期面经");
    // 跨年历史记录在详情页保留年份
    assert.ok(collectTexts(out.canvas.nodes).some(t => t.includes("2025-09-05")));
});

test("修改时间支持手动填写面试时间与投递日期", () => {
    let out = run("2026-12-10T10:00:00", { records: [record()] }, "open-edit-time");
    // 在面试时间页手填任意早期时间，切到投递日期页手填更早日期，按回车(next-step)保存
    out = run("2026-12-10T10:00:00", out.storage, "et-tab-applied", { f1: "2026-05-20 13:15" });
    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "2026-05-01" });
    assert.equal(out.storage.ui.mode, "browse");
    const saved = out.storage.records[0];
    assert.equal(saved.startTime, "2026-05-20 13:15");
    assert.equal(saved.endTime, "14:15");
    assert.equal(saved.appliedAt, "2026-05-01");
});

test("边界场景：同毫秒新增不撞 ID、单行输入框清洗控制字符、同面试日跟随手填日期", () => {
    // 1. 同毫秒新增两条记录生成不同 ID
    let out = run("2026-12-10T10:00:00", {}, "open-add", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-2", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-3", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "2026-08-01 10:00", f2: "" }, presets);
    out = run("2026-12-10T10:00:00", out.storage, "open-add", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-2", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "add-step-3", null, presets);
    out = run("2026-12-10T10:00:00", out.storage, "next-step", { f1: "2026-08-02 10:00", f2: "" }, presets);
    assert.equal(out.storage.records.length, 2);
    assert.notEqual(out.storage.records[0].id, out.storage.records[1].id);

    // 2. 旧数据含换行或超长内容时，f1 字段回填会清洗控制字符并截断到 24 字以内
    const dirty = { ...record(), startTime: "2026-08-01\n14:30" + "x".repeat(30) };
    out = run("2026-12-10T10:00:00", { records: [dirty] }, "open-edit-time");
    const f1 = out.status.fields.find(f => f.key === "f1");
    assert.ok(f1.value.length <= 24);
    assert.ok(!/[\u0000-\u001F\u007F-\u009F]/.test(f1.value));

    // 3. 手填面试日期后点「同面试日」同步投递日期
    out = run("2026-12-10T10:00:00", { records: [record()] }, "open-edit-time");
    out = run("2026-12-10T10:00:00", out.storage, "et-tab-applied", { f1: "2026-04-12 16:00" });
    out = run("2026-12-10T10:00:00", out.storage, "et-app-same");
    out = run("2026-12-10T10:00:00", out.storage, "save-edit-time");
    assert.equal(out.storage.records[0].appliedAt, "2026-04-12");
    assert.equal(out.storage.records[0].startTime, "2026-04-12 16:00");
});

test("修改时间：手填新日期再点快捷时刻、手填新时刻再点快捷日期均只改对应一项", () => {
    // 1. 先手填新日期（含仅日期或日期+时间），再点快捷时刻，保留手填日期
    let out = run("2026-12-10T10:00:00", { records: [record()] }, "open-edit-time");
    out = run("2026-12-10T10:00:00", out.storage, "et-time-15-30", { f1: "2025-08-15" });
    assert.equal(out.storage.ui.draft.ivInput, "2025-08-15 15:30");
    out = run("2026-12-10T10:00:00", out.storage, "save-edit-time");
    assert.equal(out.storage.records[0].startTime, "2025-08-15 15:30");
    assert.equal(out.storage.records[0].endTime, "16:30");

    // 2. 先手填新时刻（支持仅时刻如 11:20 或完整日期+时刻），再点快捷日期，保留手填时刻
    out = run("2026-12-10T10:00:00", { records: [record()] }, "open-edit-time");
    out = run("2026-12-10T10:00:00", out.storage, "et-day-2", { f1: "11:20" });
    assert.equal(out.storage.ui.draft.ivInput, "2026-12-12 11:20");
    out = run("2026-12-10T10:00:00", out.storage, "save-edit-time");
    assert.equal(out.storage.records[0].startTime, "2026-12-12 11:20");
    assert.equal(out.storage.records[0].endTime, "12:20");
});
