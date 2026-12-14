import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync, readdirSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {fileURLToPath} from "node:url";

const dir = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, dir), "utf8");
const manifest = JSON.parse(read("plugin.json"));
const defaults = Object.fromEntries(manifest.settings.map(field => [field.key, field.default]));
const realm = runInNewContext(`${read("main.js")}\n({refresh, action})`);
// vm 里的对象原型不同，先走一趟 JSON 再比较，等价于宿主传递一次的结果。
const plain = value => JSON.parse(JSON.stringify(value));
const engine = {
    refresh: value => plain(realm.refresh(value)),
    action: value => plain(realm.action(value)),
};
const exe = process.argv[2];

const HOSTS = manifest.network.hosts;
const ZONE = "Asia/Shanghai";

function todayOf(now) {
    const local = new Date(now + 8 * 3600 * 1000);
    return local.toISOString().slice(0, 10);
}

function input(mock, storage) {
    return {
        settings: {...defaults, ...mock.settings},
        storage: storage === undefined ? (mock.storage ?? null) : storage,
        today: todayOf(mock.now),
        now: mock.now,
        tz: {name: ZONE, offset_minutes: 480},
    };
}

function length(text) {
    return Array.from(text).length;
}

// 宿主会直接拒收超长的状态页字段，这里把 SDK 的上限逐条钉住。
function checkOutput(out, name) {
    assert.equal(typeof out, "object", `${name}：refresh 必须返回对象`);
    const keys = Object.keys(out).sort();
    assert.ok(["canvas", "status", "storage"].every(key => keys.includes(key)),
        `${name}：缺少 status、canvas 或 storage`);
    assert.ok(keys.every(key => ["canvas", "next_refresh_at", "status", "storage"].includes(key)),
        `${name}：返回了未支持的字段 ${keys.join(",")}`);
    if (out.next_refresh_at !== undefined) {
        assert.ok(Number.isInteger(out.next_refresh_at), `${name}：next_refresh_at 必须是整数秒`);
    }
    const {status, canvas, storage} = out;
    assert.ok(["running", "paused", "succeeded", "error", "offline", "idle"].includes(status.state),
        `${name}：status.state 非法`);
    assert.ok(length(status.label) >= 1 && length(status.label) <= 40, `${name}：status.label 超限`);
    if (status.summary !== undefined) assert.ok(length(status.summary) <= 120, `${name}：summary 超限`);
    if (status.note !== undefined) assert.ok(length(status.note) <= 300, `${name}：note 超限`);
    // 站点列表已经画在画布上，status.items 再列一遍就是重复。真返回了也要守住上限。
    const items = status.items ?? [];
    assert.ok(items.length <= 8, `${name}：items 超过 8 项`);
    for (const item of items) {
        assert.ok(length(item.label) >= 1 && length(item.label) <= 28, `${name}：item.label 超限`);
        if (item.detail !== undefined) assert.ok(length(item.detail) <= 80, `${name}：item.detail 超限`);
        assert.ok(!(item.open && item.copy), `${name}：同一项不能既有 open 又有 copy`);
        if (item.action !== undefined) assert.match(item.action, /^[a-z][a-z0-9_-]{0,39}$/, `${name}：action 非法`);
    }
    assert.ok(canvas.height >= 40 && canvas.height <= 360, `${name}：画布高度超限`);
    let text = 0;
    const hits = [];
    for (const node of canvas.nodes) {
        if (node.text !== undefined) text += length(node.text);
        if (node.at) {
            assert.ok(node.at[0] >= -2000 && node.at[0] <= 2000, `${name}：画布 x 越界`);
            assert.ok(node.at[1] >= -2000 && node.at[1] <= 2000, `${name}：画布 y 越界`);
            // at 的 y 必须落在画布高度之内，否则宿主会裁掉这行字。
            assert.ok(node.at[1] >= 0 && node.at[1] <= canvas.height, `${name}：文字超出画布高度`);
        }
        if (node.size !== undefined && typeof node.size === "number") {
            assert.ok(node.size >= 6 && node.size <= 96, `${name}：字号超限`);
        }
        if (node.hit) {
            hits.push(node.hit);
            const kinds = ["action", "open", "copy"].filter(key => node.hit[key] !== undefined);
            assert.equal(kinds.length, 1, `${name}：hit 只能是 action/open/copy 之一`);
            if (node.hit.open) {
                assert.match(node.hit.open, /^https:\/\//i, `${name}：画布 open 必须为 https`);
                const host = node.hit.open.replace(/^https:\/\//i, "").split(/[/?#]/)[0];
                assert.ok(HOSTS.includes(host), `${name}：画布 open 的域名不在 network.hosts 内`);
            }
            if (node.hit.copy) assert.ok(length(node.hit.copy) <= 2000, `${name}：画布 copy 超限`);
            if (node.hit.action) assert.match(node.hit.action, /^[a-z][a-z0-9_-]{0,39}$/, `${name}：画布 action 非法`);
        }
        if (node.hover && node.hover.hint !== undefined) {
            assert.ok(length(node.hover.hint) <= 40, `${name}：hover.hint 超限`);
        }
    }
    assert.ok(text <= 2000, `${name}：画布文字超限`);
    assert.ok(hits.length <= 64, `${name}：画布热区超限`);
    assert.equal(typeof storage.selected, "string", `${name}：storage.selected 必须是字符串`);
    assert.equal(typeof storage.since, "string", `${name}：storage.since 必须是字符串`);
    // 收藏天数靠 storage.seen 记：一段 JSON 字符串，键是网址钥匙，值是首次收藏日。
    assert.equal(typeof storage.seen, "string", `${name}：storage.seen 必须是字符串`);
    const seen = JSON.parse(storage.seen);
    assert.equal(typeof seen, "object", `${name}：storage.seen 必须是 JSON 对象`);
    for (const [key, day] of Object.entries(seen)) {
        assert.match(key, /^u:https?:\/\//, `${name}：seen 的键必须是网址钥匙`);
        assert.match(day, /^\d{4}-\d{2}-\d{2}$/, `${name}：seen 的值必须是 YYYY-MM-DD`);
    }
}

// 每行一个打开热区（row_N）+ 一个置顶热区（pin_N），顺序按下标排。
const nodes = out => out.canvas.nodes;
const rowNodes = out => nodes(out).filter(node => /^row_\d+$/.test(node.id ?? ""));
const pinNodes = out => nodes(out).filter(node => /^pin_\d+$/.test(node.id ?? ""));
const textOf = (out, needle) => nodes(out).find(node => (node.text ?? "").includes(needle));

function checkShape(out, name, count) {
    assert.equal(rowNodes(out).length, count, `${name}：打开热区数量不对`);
    assert.equal(pinNodes(out).length, count, `${name}：置顶热区数量不对`);
    rowNodes(out).forEach(node => {
        assert.ok(node.hit.open || node.hit.copy, `${name}：每行左边必须能打开或复制`);
    });
    pinNodes(out).forEach(node => {
        assert.match(node.hit.action, /^pin_\d+_[a-z0-9]+$/, `${name}：置顶热区的动作 ID 不对`);
    });
}

// 用 --plugin-test 的宿主输出，核对脚本在真实宿主里的结果与本地一致。
// 某些受限环境（例如只能经由外层 shell 启动进程的沙箱）会拒掉子进程，这时如实报「跳过」，
// 不把权限问题伪装成校验通过。
let hostBlocked = "";
function hostRun(mock, file) {
    const result = spawnSync(exe, ["--plugin-test", fileURLToPath(new URL("plugin.json", dir)),
        "--input", file], {encoding: "utf8", cwd: fileURLToPath(dir)});
    if (result.error) {
        hostBlocked = String(result.error.code || result.error.message);
        return null;
    }
    assert.equal(result.status, 0, `${file}：宿主校验未通过\n${result.stderr}`);
    const payload = result.stdout.split("\n").filter(line => line.startsWith("{")).pop();
    assert.ok(payload, `${file}：宿主没有输出 refresh 结果`);
    return JSON.parse(payload);
}

const expectations = {
    "default.json": out => {
        assert.equal(out.status.state, "idle");
        checkShape(out, "default", 2);
        assert.equal(out.storage.selected, "");
        assert.deepEqual(rowNodes(out)[0].hit, {open: "https://github.com"});
        assert.equal(textOf(out, "2 / 2 个可用")?.text, "2 / 2 个可用");
    },
    "selected.json": out => {
        assert.equal(out.status.summary, "2 个站点 · 当前是「B 站」");
        checkShape(out, "selected", 2);
        assert.equal(textOf(out, "已置顶")?.text, "已置顶");
        assert.ok(nodes(out).some(node => node.id === "pin_1" && node.fill === "#D08A5B"), "置顶胶囊应高亮");
    },
    "per-host-off.json": out => {
        // GitHub 的开关被关掉：左边退回复制，B 站仍是打开。
        checkShape(out, "per-host-off", 2);
        assert.deepEqual(rowNodes(out)[0].hit, {copy: "https://github.com"});
        assert.deepEqual(rowNodes(out)[1].hit, {open: "https://www.bilibili.com"});
        assert.equal(textOf(out, "1 / 2 个能直接打开")?.text, "1 / 2 个能直接打开");
        assert.match(out.status.note, /关掉了/);
    },
    "since-edit.json": out => {
        // 用户手填的日期照用；只留清单默认值（2026-01-01）的那一行按「今天」算。
        assert.ok(textOf(out, "github.com · 已收藏 26 天"), "手填的日期应当生效");
        assert.ok(textOf(out, "zhihu.com · 今天刚收藏"), "留默认值的那一行不该显示成几百天");
        assert.ok(textOf(out, "baidu.com · 已收藏 331 天"), "更早的日期也要算对");
        const seen = JSON.parse(out.storage.seen);
        assert.equal(seen["u:https://github.com"], "2026-11-01", "手填日期应当记进 seen");
        assert.equal(seen["u:https://www.zhihu.com/hot"], "2026-11-27", "默认日期应当从今天开始记");
        assert.equal(seen["u:https://www.baidu.com"], "2025-12-31", "更早的日期也要记下来");
    },
    "all-off.json": out => {
        checkShape(out, "all-off", 4);
        rowNodes(out).forEach(node => assert.ok(node.hit.copy, "全关时每行左边都该是复制"));
        assert.equal(textOf(out, "0 / 4 个能直接打开")?.text, "0 / 4 个能直接打开");
    },
    "outside.json": out => {
        checkShape(out, "outside", 2);
        assert.deepEqual(rowNodes(out)[1].hit, {copy: "https://sspai.com/post/1"});
        assert.equal(out.status.summary, "2 个站点 · 当前是「少数派」");
    },
    "mixed.json": out => {
        assert.equal(out.status.state, "idle");
        assert.match(out.status.summary, /1 个网址待修/);
        checkShape(out, "mixed", 2);
        // 坏网址那一行没有热区，改成红字提示。
        assert.equal(rowNodes(out).length, 2);
        assert.ok(textOf(out, "待修"), "坏网址行应有待修标记");
    },
    "empty.json": out => {
        assert.equal(out.status.state, "idle");
        assert.equal(out.status.summary, "还没有站点，去设置里添加");
        checkShape(out, "empty", 0);
        assert.ok(textOf(out, "还没有站点"));
    },
    "full.json": out => {
        assert.equal(out.status.state, "idle");
        checkShape(out, "full", 8);
        assert.ok(out.canvas.height <= 360, "八个站点也不能超出画布高度");
    },
};

const files = readdirSync(new URL("fixtures/", dir))
    .filter(name => name.endsWith(".json"))
    .sort();
assert.ok(files.length >= 8, "至少需要 8 份模拟输入");

for (const file of files) {
    const name = file.replace(/\.json$/, "");
    const mock = JSON.parse(read(`fixtures/${file}`));
    const out = engine.refresh(input(mock));
    checkOutput(out, name);
    const expect = expectations[file];
    if (expect) expect(out, name);
    if (exe) {
        const hosted = hostRun(mock, fileURLToPath(new URL(`fixtures/${file}`, dir)));
        if (hosted) {
            assert.deepEqual(hosted, JSON.parse(JSON.stringify(out)), `${name}：宿主结果与本地脚本不一致`);
        }
    }
    console.log(`ok ${name}`);
}

// 1.0.0 的老值是「每行带 since、四个开关分开」：这条只验证脚本能读旧值（宿主升级检查
// 另由 upgrade-check 覆盖，因为 --plugin-test 会用清单默认值重算设置）。
const legacy = engine.refresh({
    settings: {...defaults, links: JSON.stringify([
        {name: "GitHub", url: "https://github.com", since: "2026-11-01"},
        {name: "B 站", url: "https://www.bilibili.com", since: "2026-11-20"},
    ])},
    storage: {selected: "u:https://www.bilibili.com", since: "2026-11-20"},
    today: "2026-11-27",
    now: 1795742309381,
    tz: {name: ZONE, offset_minutes: 480},
});
checkOutput(legacy, "legacy-rows");
assert.match(legacy.status.note, /「B 站」已收藏 7 天/, "旧 since 应当继续算收藏天数");
const legacySeen = JSON.parse(legacy.storage.seen);
assert.equal(legacySeen["u:https://github.com"], "2026-11-01");
assert.equal(legacySeen["u:https://www.bilibili.com"], "2026-11-20");

// 关掉某个域名的开关后，旧设置里的开关值必须继续生效（1.0.0 的开关就是这个语义）。
const switched = engine.refresh({
    settings: {...defaults, open_github: "false", links: JSON.stringify([
        {name: "GitHub", url: "https://github.com", since: "2026-11-01"},
    ])},
    today: "2026-11-27",
    now: 1795742309381,
    tz: {name: ZONE, offset_minutes: 480},
});
checkShape(switched, "switch-off", 1);
assert.deepEqual(rowNodes(switched)[0].hit, {copy: "https://github.com"});
assert.equal(textOf(switched, "0 / 1 个能直接打开")?.text, "0 / 1 个能直接打开");

// 生命周期：点一下置顶、再点一下取消，中间只靠 storage 传递状态。
const mock = JSON.parse(read("fixtures/default.json"));
const first = engine.refresh(input(mock));
const pinAction = pinNodes(first)[0].hit.action;
const pinned = engine.action({...input(mock), action: {id: pinAction, form: {}}});
checkOutput(pinned, "lifecycle-pin");
assert.ok(pinned.storage.selected.startsWith("u:https://github.com"));
assert.ok(nodes(pinned).some(node => node.id === "pin_0" && node.fill === "#D08A5B"), "置顶后胶囊应高亮");
assert.equal(pinned.status.summary, "2 个站点 · 当前是「GitHub」");

const again = engine.refresh(input(mock, pinned.storage));
assert.deepEqual(again.storage, pinned.storage, "置顶状态必须能从 storage 复原");

// 置顶之后，行左边的打开热区不受影响：仍然是 open，不会被置顶动作吃掉。
assert.deepEqual(rowNodes(pinned)[0].hit, {open: "https://github.com"});

const cleared = engine.action({...input(mock, pinned.storage), action: {id: pinAction, form: {}}});
checkOutput(cleared, "lifecycle-clear");
assert.equal(cleared.storage.selected, "");
assert.equal(textOf(cleared, "已置顶"), undefined);

// 置顶第二个站点时，第一个自动让位（同一时刻只有一个当前站点）。
const second = engine.action({...input(mock, pinned.storage), action: {id: pinNodes(pinned)[1].hit.action, form: {}}});
assert.equal(second.storage.selected, "u:https://www.bilibili.com");
assert.equal((second.status.note.match(/刚收藏|已收藏/g) ?? []).length, 1, "note 里只该提到一个当前站点");

// 设置改动后旧动作失效：指纹对不上就不该把置顶打到别的站点上。
const stale = engine.action({...input(mock), action: {id: "pin_0_zzzzzz", form: {}}});
assert.equal(stale.storage.selected, "", "过期动作不应生效");

// 越界与异常输入不能抛异常。
for (const id of ["pin_99", "pin_abc", "", "PIN_0"]) {
    const out = engine.action({...input(mock), action: {id, form: {}}});
    assert.equal(out.storage.selected, "", `${id} 不应生效`);
}
for (const bad of [{}, {settings: null, storage: null, today: null}, {settings: {}, storage: "oops"}]) {
    const out = engine.refresh(bad);
    checkOutput(out, "bad-input");
    assert.equal(out.next_refresh_at, undefined, "缺少 today 时不输出 next_refresh_at");
}

console.log(`通过：${files.length} 份模拟输入、生命周期、异常回退${exe ? (hostBlocked ? "（宿主比对被环境拒绝：" + hostBlocked + "）" : "、宿主比对") : ""}`);
