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
    const items = status.items ?? [];
    assert.ok(items.length <= 8, `${name}：items 超过 8 项`);
    for (const item of items) {
        assert.ok(length(item.label) >= 1 && length(item.label) <= 28, `${name}：item.label 超限`);
        if (item.detail !== undefined) assert.ok(length(item.detail) <= 80, `${name}：item.detail 超限`);
        assert.ok(!(item.open && item.copy), `${name}：同一项不能既有 open 又有 copy`);
        if (item.copy !== undefined) assert.ok(length(item.copy) <= 2000, `${name}：copy 超限`);
        if (item.open !== undefined) {
            // open 只认清单里的域名，否则整页会被宿主判为无效。
            assert.match(item.open, /^https:\/\//i, `${name}：open 必须为 https`);
            const host = item.open.replace(/^https:\/\//i, "").split(/[/?#]/)[0];
            assert.ok(HOSTS.includes(host), `${name}：open 的域名不在 network.hosts 内`);
        }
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
        }
    }
    assert.ok(text <= 2000, `${name}：画布文字超限`);
    assert.ok(hits.length <= 64, `${name}：画布热区超限`);
    assert.equal(typeof storage.selected, "string", `${name}：storage.selected 必须是字符串`);
    assert.equal(typeof storage.since, "string", `${name}：storage.since 必须是字符串`);
}

// 用 --plugin-test 的宿主输出，核对脚本在真实宿主里的结果与本地一致。
function hostRun(mock, file) {
    const result = spawnSync(exe, ["--plugin-test", fileURLToPath(new URL("plugin.json", dir)),
        "--input", file], {encoding: "utf8", cwd: fileURLToPath(dir)});
    assert.equal(result.status, 0, `${file}：宿主校验未通过\n${result.stderr}`);
    const payload = result.stdout.split("\n").filter(line => line.startsWith("{")).pop();
    assert.ok(payload, `${file}：宿主没有输出 refresh 结果`);
    return JSON.parse(payload);
}

const expectations = {
    "default.json": out => {
        assert.equal(out.status.state, "idle");
        assert.equal(out.status.items.length, 2);
        assert.equal(out.storage.selected, "");
    },
    "selected.json": out => {
        assert.equal(out.status.summary, "2 个站点 · 当前是「B 站」");
        assert.equal(out.status.items[1].state, "succeeded");
        const hero = out.canvas.nodes.find(node => node.id === "hero");
        assert.deepEqual(hero.hit, {open: "https://www.bilibili.com"});
    },
    "switches-partial.json": out => {
        assert.equal(out.status.state, "idle");
        const hero = out.canvas.nodes.find(node => node.id === "hero");
        assert.deepEqual(hero.hit, {copy: "https://www.zhihu.com/hot"});
        const foot = out.canvas.nodes.find(node => node.text?.includes("个能直接打开") || node.text?.includes("个可用"));
        assert.equal(foot.text, "2 / 4 个能直接打开");
        assert.match(out.status.note, /不能直接打开/);
    },
    "switches-off.json": out => {
        const hero = out.canvas.nodes.find(node => node.id === "hero");
        assert.deepEqual(hero.hit, {copy: "https://github.com"});
        const foot = out.canvas.nodes.find(node => node.text?.includes("个能直接打开") || node.text?.includes("个可用"));
        assert.equal(foot.text, "0 / 2 个能直接打开");
    },
    "outside.json": out => {
        const hero = out.canvas.nodes.find(node => node.id === "hero");
        assert.deepEqual(hero.hit, {copy: "https://sspai.com/post/1"});
        assert.equal(out.status.items[1].state, "succeeded");
        assert.equal(out.status.items[1].open, undefined);
    },
    "mixed.json": out => {
        assert.equal(out.status.state, "idle");
        assert.match(out.status.summary, /1 个网址待修/);
        const broken = out.status.items.find(item => item.state === "error");
        assert.ok(broken, "坏网址应标为 error");
        assert.equal(broken.copy, undefined);
    },
    "empty.json": out => {
        assert.equal(out.status.state, "idle");
        assert.equal(out.status.summary, "还没有站点，去设置里添加");
        assert.equal(out.status.items, undefined);
    },
    "full.json": out => {
        assert.equal(out.status.state, "idle");
        assert.equal(out.status.items.length, 8);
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
        assert.deepEqual(hosted, JSON.parse(JSON.stringify(out)), `${name}：宿主结果与本地脚本不一致`);
    }
    console.log(`ok ${name}`);
}

// 生命周期：点一下选中、再点一下取消，中间只靠 storage 传递状态。
const mock = JSON.parse(read("fixtures/default.json"));
const first = engine.refresh(input(mock));
const id = first.status.items[0].action;
const pinned = engine.action({...input(mock), action: {id, form: {}}});
checkOutput(pinned, "lifecycle-pin");
assert.equal(pinned.status.items[0].state, "succeeded");
assert.ok(pinned.storage.selected.startsWith("u:https://github.com"));

const again = engine.refresh(input(mock, pinned.storage));
assert.deepEqual(again.storage, pinned.storage, "选中状态必须能从 storage 复原");

const cleared = engine.action({...input(mock, pinned.storage), action: {id, form: {}}});
checkOutput(cleared, "lifecycle-clear");
assert.equal(cleared.storage.selected, "");
assert.equal(cleared.status.items[0].state, "idle");

// 设置改动后旧动作失效：指纹对不上就不该把选中打到别的站点上。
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

console.log(`通过：${files.length} 份模拟输入、生命周期、异常回退${exe ? "、宿主比对" : ""}`);
