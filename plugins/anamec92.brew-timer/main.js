// 岛仔插件：冲泡计时
// MIT License, Copyright (c) 2026 Anamec92
// 泡茶 / 泡咖啡时，给每一泡单独计时。
//
// 交互：
// - 空闲时点「开始」，开始第 1 泡。
// - 计时中点「下一泡」，记下本泡用时，并马上开始下一泡。
// - 计时中点「结束」，记下本泡用时后停下。
// - 空闲时点「重置」，清空当前日期的全部记录。
// - 页面上方的计时卡也能点击，和「开始 / 下一泡」等价。
//
// refresh / action 每次都会从头执行，所以计时状态全部放在返回的 storage 里。
// storage 形状：{v, date, start, count, steeps}
//   v      数据格式版本
//   date   本轮记录的冲泡日期（跟着设置里的「冲泡日期」走，改日期等于开新一轮）
//   start  当前这一泡的开始时间（Unix 秒），null 表示没在计时
//   count  当前日期已经完成的泡数
//   steeps 最近完成的泡用时（秒），只留最近 8 泡
//
// 页面上的大数字和岛上常驻位都由岛仔按开始时间实时递增，脚本只负责状态切换。

var DATA_VERSION = 1;
var MAX_KEEP = 8;           // storage 里最多保留的泡数（秒数）
var SHOW_KEEP = 4;          // 页面上最多列出的泡数
var SESSION_LIMIT = 21600;  // 单泡超过 6 小时按忘记结束处理，自动收尾

function pad2(value) {
    return value < 10 ? "0" + value : "" + value;
}

// 秒数格式化为 分:秒，例如 75 -> 01:15。
function mmss(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    return pad2(Math.floor(total / 60)) + ":" + pad2(total % 60);
}

function numberOr(value, fallback) {
    return typeof value === "number" && isFinite(value) ? value : fallback;
}

// 清除控制字符、压缩空白，并限制字符数。
function cleanText(text, max) {
    var value = String(text == null ? "" : text)
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!value) return "";
    var chars = typeof Array.from === "function" ? Array.from(value) : value.split("");
    return chars.length > max ? chars.slice(0, max).join("") : value;
}

function todayOf(input, nowSeconds) {
    if (typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)) {
        return input.today;
    }
    var date = new Date(nowSeconds * 1000);
    return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function readConfig(input) {
    var settings = input.settings || {};
    var drink = cleanText(settings.drink, 40);
    if (!drink) drink = "茶";
    var now = Math.floor(numberOr(input.now, Date.now()) / 1000);
    var date = typeof settings.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(settings.date)
        ? settings.date
        : todayOf(input, now);
    return { drink: drink, date: date };
}

// 把设置 + storage 还原成本次调用要用的状态。
function readState(input, config) {
    var now = Math.floor(numberOr(input.now, Date.now()) / 1000);
    var raw = input.storage && typeof input.storage === "object" ? input.storage : null;
    var state = { date: config.date, start: null, count: 0, steeps: [], expired: false };
    // 日期变了就当作新一轮，之前日期的记录不带到新一轮里。
    if (raw && raw.date === config.date) {
        if (Array.isArray(raw.steeps)) {
            state.steeps = raw.steeps.filter(function (value) {
                return typeof value === "number" && isFinite(value) && value >= 0;
            }).map(function (value) {
                return Math.round(value);
            }).slice(-MAX_KEEP);
        }
        state.count = Math.max(numberOr(raw.count, state.steeps.length), state.steeps.length);
        var start = numberOr(raw.start, null);
        if (start !== null) {
            start = Math.round(start);
            if (start > now) start = now; // 系统时间被调快时不显示负数
            if (now - start > SESSION_LIMIT) {
                start = null;
                state.expired = true;
            }
        }
        state.start = start;
    }
    return { now: now, state: state };
}

function render(input, config, state, now, alert) {
    var today = todayOf(input, now);
    var running = state.start !== null;
    var elapsed = running ? Math.max(0, now - state.start) : 0;
    var name = cleanText(config.drink, 8);
    var canvasName = cleanText(config.drink, 12);
    var nth = state.count + 1;
    var last = state.steeps.length ? state.steeps[state.steeps.length - 1] : 0;

    // ---- 状态文字 ----
    var actions = [];
    if (running) {
        actions.push({ id: "next", label: "下一泡" });
        actions.push({ id: "end", label: "结束" });
    } else if (state.count) {
        actions.push({ id: "next", label: "下一泡" });
        actions.push({ id: "reset", label: "重置" });
    } else {
        actions.push({ id: "next", label: "开始" });
    }
    var status = {
        state: running ? "running" : "idle",
        label: running
            ? name + " · 第" + nth + "泡 计时中"
            : (state.count ? name + " · 已记 " + state.count + " 泡" : name + " · 待开始"),
        summary: running
            ? "已泡 " + mmss(elapsed) + " · 点「下一泡」记下本泡并开始下一泡"
            : (state.count
                ? "上一泡 " + mmss(last) + " · 共 " + state.count + " 泡，点「下一泡」继续"
                : "点「开始」计时第一泡，每一泡单独计时"),
        actions: actions
    };
    if (alert) status.alert = alert;

    // ---- 页面画布（387 x 212 逻辑像素）----
    var accent = "$accent";
    var text = "$text";
    var muted = "$muted";
    var track = "$track";
    var dim = "$dim";
    var nodes = [];

    // 底板与标题行
    nodes.push({ rect: [0, 0, 387, 212], r: 16, fill: "$card" });
    nodes.push({ icon: "coffee", rect: [18, 17, 20, 20], stroke: accent, width: 1.6 });
    nodes.push({ text: canvasName, at: [46, 33], size: 18, weight: 700, fill: text, max_width: 225, lines: 1 });
    nodes.push({ text: config.date, at: [369, 23], size: 10, weight: 500, align: "right", fill: muted });
    if (today && today !== config.date) {
        nodes.push({ text: "今天 " + today.slice(5), at: [369, 37], size: 9, align: "right", fill: dim });
    }
    nodes.push({ line: [18, 50, 369, 50], stroke: track, width: 1 });

    // 左边的计时卡：可点击，等价于「开始 / 下一泡」
    nodes.push({
        rect: [18, 64, 208, 112],
        r: 14,
        fill: track,
        opacity: 0.42,
        hit: { action: "next" },
        hover: { opacity: 0.62, hint: "开始 / 下一泡" }
    });
    nodes.push({
        circle: [31, 82, 3],
        fill: running ? accent : muted,
        loop: running ? { kind: "pulse", period_ms: 1600 } : undefined
    });
    nodes.push({
        text: running ? "第" + nth + "泡 · 计时中" : "第" + nth + "泡 · 待开始",
        at: [42, 86],
        size: 11,
        weight: 650,
        fill: running ? accent : muted
    });
    nodes.push({
        id: "sec",
        text: running ? "{sec}" : "0",
        at: [34, 158],
        size: 52,
        weight: 800,
        fill: accent,
        roll: true,
        max_width: 180,
        lines: 1
    });
    nodes.push({ text: "秒", at: [210, 158], size: 13, align: "right", fill: muted });

    // 右边列出最近几泡
    nodes.push({ rect: [238, 64, 131, 112], r: 14, fill: track, opacity: 0.42 });
    nodes.push({ text: "每一泡", at: [252, 84], size: 10, weight: 600, fill: muted });
    var shown = state.steeps.slice(-SHOW_KEEP);
    if (shown.length) {
        for (var index = shown.length - 1; index >= 0; index--) {
            var row = shown.length - 1 - index;
            var num = state.count - row;
            if (num < 1) continue;
            var y = 106 + row * 20;
            nodes.push({ text: "第" + num + "泡", at: [252, y], size: 10.5, fill: text });
            nodes.push({ text: mmss(shown[index]), at: [357, y], size: 10.5, align: "right", fill: muted });
        }
    } else {
        nodes.push({ text: "还没有记录", at: [252, 110], size: 10.5, fill: muted });
        nodes.push({ text: "点「开始」计时", at: [252, 130], size: 10.5, fill: dim });
    }

    // 底部提示
    nodes.push({
        text: running
            ? "点「下一泡」记录本泡并开始下一泡，点「结束」只收本泡"
            : (state.count
                ? "点「下一泡」继续第 " + nth + " 泡，点「重置」清空记录"
                : "点「开始」计时第一泡；也可以直接点上面的计时卡"),
        at: [18, 198],
        size: 9,
        fill: dim
    });

    var canvas = { height: 212, nodes: nodes };
    if (running) {
        canvas.binds = {
            sec: { counter: { start_value: 0, per_second: 1, start_at: state.start, decimals: 0 } }
        };
    }

    // ---- 岛上常驻位（岛收起时显示；需在插件设置里打开「在岛上常驻显示」）----
    var pinned;
    if (running) {
        pinned = {
            canvas: {
                width: 118,
                binds: {
                    sec: { counter: { start_value: 0, per_second: 1, start_at: state.start, decimals: 0 } }
                },
                nodes: [
                    { icon: "coffee", rect: [3, 4, 14, 14], stroke: accent },
                    { text: "第" + nth + "泡", at: [22, 15], size: 11, weight: 650, fill: text },
                    { text: "{sec}秒", at: [60, 15], size: 11, weight: 700, fill: accent, max_width: 54 }
                ]
            }
        };
    } else {
        pinned = {
            canvas: {
                width: 118,
                nodes: [
                    { icon: "coffee", rect: [3, 4, 14, 14], stroke: muted },
                    { text: cleanText(config.drink, 6) + " · 待开始", at: [22, 15], size: 10.5, fill: muted, max_width: 92 }
                ]
            }
        };
    }

    return {
        status: status,
        canvas: canvas,
        pinned: pinned,
        storage: {
            v: DATA_VERSION,
            date: config.date,
            start: state.start,
            count: state.count,
            steeps: state.steeps
        }
    };
}

function refresh(input) {
    var config = readConfig(input);
    var read = readState(input, config);
    var alert = read.state.expired ? "上次计时超过 6 小时，已自动结束。" : null;
    return render(input, config, read.state, read.now, alert);
}

function action(input) {
    var config = readConfig(input);
    var read = readState(input, config);
    var state = read.state;
    var now = read.now;
    var id = input.action && input.action.id ? input.action.id : "";
    if (id === "next") {
        if (state.start !== null) {
            var used = Math.round(now - state.start);
            if (used > 0) {
                state.steeps.push(used);
                state.steeps = state.steeps.slice(-MAX_KEEP);
                state.count += 1;
            }
        }
        state.start = now;
    } else if (id === "end") {
        if (state.start !== null) {
            var spent = Math.round(now - state.start);
            if (spent > 0) {
                state.steeps.push(spent);
                state.steeps = state.steeps.slice(-MAX_KEEP);
                state.count += 1;
            }
            state.start = null;
        }
    } else if (id === "reset") {
        state.start = null;
        state.count = 0;
        state.steeps = [];
    }
    return render(input, config, state, now, null);
}
