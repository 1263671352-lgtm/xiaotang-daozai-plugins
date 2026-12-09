/* 超级小游戏 PRO · 黑金臻藏版
 * 首页 12 宫格游戏厅：精致扫雷 + 解压 / 摸鱼 / 怀旧经典。
 * 每次 refresh / action 从头运行，全部局面写入返回的 storage。
 * 画布点击区上限 64：扫雷 49 格 + 3 难度 + 1 模式 + 2 按钮 + 返回 = 56。
 */

var W = 387, H = 360, NOW = 0;
var K = {
    bg: "#090D16", bg2: "#0F1624", card: "#141E2E", card2: "#1B2739",
    line: "#33405A", gold: "#F2D99A", gold2: "#C9A45C", goldDim: "#6A5630",
    text: "#F4EEE0", muted: "#98A4BA", dim: "#5F6C82", white: "#FFFFFF",
    red: "#E4665F", green: "#58C69A", blue: "#6BA8E8", purple: "#A98BDE",
    cyan: "#5DD3D0", orange: "#E7A85C"
};
var MENU = [
    ["mines", "扫雷", "霸气 / 经典", "mine"],
    ["g2048", "2048", "怀旧 / 数字", "grid"],
    ["snake", "贪吃蛇", "怀旧 / 步进", "snake"],
    ["memory", "记忆翻牌", "怀旧 / 配对", "card"],
    ["jump", "跳一跳", "经典 / 手感", "jump"],
    ["tictac", "井字棋", "怀旧 / 对战", "tic"],
    ["guess", "猜数字", "怀旧 / 推理", "query"],
    ["bubble", "泡泡纸", "解压 / 戳破", "bubble"],
    ["woodfish", "电子木鱼", "摸鱼 / 积德", "fish"],
    ["balloon", "戳气球", "解压 / 爆破", "balloon"],
    ["busy", "假装忙碌", "摸鱼 / 进度", "bar"],
    ["whack", "打地鼠", "解压 / 手速", "hammer"]
];
var SCENES = [];
for (var MI = 0; MI < MENU.length; MI++) SCENES.push(MENU[MI][0]);
var N = 7, TOTAL = N * N, MINE_N = [7, 10, 13];
var NUM_COLOR = ["", "#6BA8E8", "#58C69A", "#E4665F", "#A98BDE", "#E7A85C", "#5DD3D0", "#98A4BA", "#98A4BA"];

function toInt(v, d) { var n = parseInt(v, 10); return isFinite(n) ? n : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function zeros(n) { var s = ""; for (var i = 0; i < n; i++) s += "0"; return s; }
function setChar(s, i, c) { return s.slice(0, i) + c + s.slice(i + 1); }
function nowMs(inp) { var n = toInt(inp && inp.now, 0); return n > 0 ? n : Date.now(); }
function fmtT(ms) {
    if (!ms || ms < 0) return "0:00";
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
}
function daysTo(dateStr, today) {
    var t = Date.parse(dateStr), d = Date.parse(today);
    if (!isFinite(t) || !isFinite(d)) return null;
    return Math.round((t - d) / 86400000);
}
function rng32(seed) {
    var a = seed | 0;
    return function () {
        a = a + 0x6D2B79F5 | 0;
        var t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
function shuffled(n, seed) {
    var r = rng32(seed), a = [], i, j, t;
    for (i = 0; i < n; i++) a.push(i);
    for (i = n - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
}

/* ---------- 状态 ---------- */
function sg(o, key) {
    if (!o.g[key] || typeof o.g[key] !== "object") o.g[key] = {};
    return o.g[key];
}
function load(input) {
    var s = input.settings || {}, st = input.storage || {};
    return {
        scene: SCENES.indexOf(String(st.scene)) >= 0 ? String(st.scene) : "home",
        player: String(s.player || "岛仔玩家"), target: String(s.target || ""),
        today: String(input.today || ""), now: nowMs(input),
        seed: toInt(st.seed, 20261209), round: toInt(st.round, 0),
        banner: String(st.banner || ""),
        best: st.best && typeof st.best === "object" ? st.best : {},
        g: st.g && typeof st.g === "object" ? st.g : {},
        action: input.action && input.action.id ? String(input.action.id) : ""
    };
}

/* ---------- 统一视觉语言 ---------- */
function backdrop(nodes) {
    nodes.push({ rect: [0, 0, W, H], fill: K.bg });
    nodes.push({ rect: [0, 0, W, 3], fill: K.gold2 });
    nodes.push({ rect: [230, 11, 145, 24], r: 6, fill: K.card, stroke: K.goldDim, width: 1 });
}
function topbar(nodes, title) {
    nodes.push({ rect: [10, 9, 52, 23], r: 6, fill: K.card, stroke: K.goldDim, width: 1, hit: { action: "home" } });
    nodes.push({ text: "‹ 返回", at: [36, 25], size: 10, align: "center", fill: K.gold });
    nodes.push({ text: title, at: [72, 26], size: 14, weight: 700, fill: K.gold });
    nodes.push({ line: [12, 40, W - 12, 40], stroke: K.goldDim, width: 1, opacity: 0.6 });
}
function stat(nodes, x, y, w, h, label, value, color) {
    nodes.push({ rect: [x, y, w, h], r: 6, fill: K.card, stroke: K.line, width: 1 });
    nodes.push({ rect: [x + 1, y + 8, 2, h - 16], r: 1, fill: K.gold2 });
    nodes.push({ text: label, at: [x + 10, y + 17], size: 9, fill: K.muted });
    nodes.push({ text: String(value).slice(0, 14), at: [x + 10, y + h - 9], size: 15, weight: 700, fill: color || K.text });
}
function btn(nodes, x, y, w, h, label, id, primary) {
    nodes.push({
        rect: [x, y, w, h], r: 6, fill: primary ? K.gold2 : K.card,
        stroke: primary ? K.gold : K.goldDim, width: 1, hit: { action: id }
    });
    nodes.push({ text: label, at: [x + w / 2, y + h / 2 + 4], size: 11, weight: 600, align: "center", fill: primary ? K.bg : K.gold });
}
function cap(nodes, x, y, w, label, active, id) {
    nodes.push({
        rect: [x, y, w, 21], r: 5, fill: active ? K.gold2 : K.card,
        stroke: active ? K.gold : K.line, width: 1, hit: { action: id }
    });
    nodes.push({ text: label, at: [x + w / 2, y + 15], size: 10, align: "center", weight: 600, fill: active ? K.bg : K.muted });
}
function track(nodes, x, y, w, h, pct, color) {
    nodes.push({ rect: [x, y, w, h], r: h / 2, fill: K.card2, stroke: K.line, width: 1 });
    if (pct > 0) nodes.push({ rect: [x + 1, y + 1, Math.max(2, (w - 2) * clamp(pct, 0, 1)), h - 2], r: (h - 2) / 2, fill: color || K.gold2 });
}
function icon(nodes, kind, cx, cy) {
    var g = K.gold, d = K.gold2;
    if (kind === "mine") {
        nodes.push({ circle: [cx, cy, 8], fill: d });
        nodes.push({ path: "M" + (cx - 12) + " " + cy + "L" + (cx + 12) + " " + cy + "M" + cx + " " + (cy - 12) + "L" + cx + " " + (cy + 12), stroke: g, width: 1.5 });
    } else if (kind === "grid") {
        nodes.push({ rect: [cx - 10, cy - 10, 8, 8], r: 1, fill: g });
        nodes.push({ rect: [cx + 2, cy + 2, 8, 8], r: 1, fill: g });
    } else if (kind === "snake") {
        nodes.push({ rect: [cx - 12, cy - 4, 8, 8], r: 2, fill: d });
        nodes.push({ rect: [cx - 2, cy - 4, 18, 8], r: 3, fill: g });
    } else if (kind === "card") {
        nodes.push({ rect: [cx - 11, cy - 9, 17, 19], r: 2, fill: d });
        nodes.push({ rect: [cx - 5, cy - 6, 17, 19], r: 2, fill: K.card, stroke: g, width: 1 });
    } else if (kind === "jump") {
        nodes.push({ rect: [cx - 12, cy + 7, 24, 5], r: 2, fill: d });
        nodes.push({ circle: [cx - 3, cy - 6, 6], fill: g });
    } else if (kind === "tic") {
        nodes.push({ line: [cx - 10, cy - 10, cx + 10, cy + 10], stroke: g, width: 2 });
        nodes.push({ circle: [cx + 4, cy - 4, 7], stroke: d, width: 2 });
    } else if (kind === "query") {
        nodes.push({ text: "?", at: [cx, cy + 9], size: 22, weight: 700, align: "center", fill: g });
    } else if (kind === "bubble") {
        nodes.push({ circle: [cx - 4, cy + 2, 9], fill: K.blue });
        nodes.push({ circle: [cx + 6, cy - 5, 6], fill: K.cyan });
    } else if (kind === "fish") {
        nodes.push({ circle: [cx, cy, 9], fill: d, stroke: g, width: 1 });
        nodes.push({ path: "M" + (cx - 8) + " " + cy + "Q" + cx + " " + (cy - 10) + " " + (cx + 8) + " " + cy, stroke: g, width: 1.5 });
    } else if (kind === "balloon") {
        nodes.push({ circle: [cx, cy - 3, 8], fill: K.red });
        nodes.push({ line: [cx, cy + 5, cx + 2, cy + 12], stroke: g, width: 1 });
    } else if (kind === "bar") {
        nodes.push({ rect: [cx - 12, cy - 6, 24, 12], r: 2, fill: K.card2, stroke: d, width: 1 });
        nodes.push({ rect: [cx - 10, cy - 4, 14, 8], r: 1, fill: g });
    } else if (kind === "hammer") {
        nodes.push({ line: [cx - 8, cy + 10, cx + 6, cy - 8], stroke: d, width: 3 });
        nodes.push({ rect: [cx + 2, cy - 13, 12, 9], r: 2, fill: g });
    }
}

/* ---------- 首页 ---------- */
function drawHome(o, nodes) {
    backdrop(nodes);
    nodes.push({ rect: [12, 12, 3, 36], fill: K.gold2 });
    nodes.push({ text: "游 戏 厅", at: [24, 34], size: 19, weight: 700, fill: K.gold });
    nodes.push({ text: "ARCADE  ·  12 GAMES  ·  RELAX / SLACK / RETRO", at: [24, 51], size: 8.5, fill: K.muted });
    nodes.push({ line: [12, 60, W - 12, 60], stroke: K.goldDim, width: 1, opacity: 0.6 });
    for (var i = 0; i < MENU.length; i++) {
        var c = i % 3, r = Math.floor(i / 3);
        var x = 12 + c * 124, y = 67 + r * 70;
        nodes.push({ rect: [x, y, 116, 64], r: 7, fill: K.card, stroke: K.line, width: 1, hit: { action: "go-" + MENU[i][0] } });
        nodes.push({ rect: [x + 1, y + 9, 2, 46], r: 1, fill: K.gold2 });
        icon(nodes, MENU[i][3], x + 25, y + 33);
        nodes.push({ text: MENU[i][1], at: [x + 45, y + 30], size: 12.5, weight: 700, fill: K.gold });
        nodes.push({ text: MENU[i][2], at: [x + 45, y + 48], size: 9, fill: K.muted });
    }
}

/* ---------- 1. 精致扫雷 ---------- */
function mineNeighbors(i) {
    var out = [], x = i % N, y = Math.floor(i / N), dx, dy, nx, ny;
    for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        nx = x + dx; ny = y + dy;
        if (nx >= 0 && nx < N && ny >= 0 && ny < N) out.push(ny * N + nx);
    }
    return out;
}
function mineCountAt(mines, i) {
    var ns = mineNeighbors(i), c = 0;
    for (var k = 0; k < ns.length; k++) if (mines.indexOf(ns[k]) >= 0) c++;
    return c;
}
function minePlace(first, seed, count) {
    var banned = {}, ns = mineNeighbors(first), i, pool = [];
    banned[first] = 1;
    for (i = 0; i < ns.length; i++) banned[ns[i]] = 1;
    for (i = 0; i < TOTAL; i++) if (!banned[i]) pool.push(i);
    var order = shuffled(pool.length, (seed + first * 7919) | 0), out = [];
    for (i = 0; i < count; i++) out.push(pool[order[i]]);
    return out;
}
function mineReset(s) {
    s.open = zeros(TOTAL); s.flag = zeros(TOTAL); s.mines = null;
    s.state = "idle"; s.t0 = 0; s.t1 = 0; s.boom = -1; s.mode = 0;
}
function mineDig(s, i, mines) {
    if (s.open.charAt(i) === "1" || s.flag.charAt(i) === "1") return;
    s.open = setChar(s.open, i, "1");
    if (mines.indexOf(i) >= 0) { s.boom = i; s.state = "lose"; s.t1 = NOW; return; }
    if (mineCountAt(mines, i) === 0) {
        var ns = mineNeighbors(i);
        for (var k = 0; k < ns.length; k++) if (mines.indexOf(ns[k]) < 0) mineDig(s, ns[k], mines);
    }
}
function mineSettle(o, s) {
    var opened = 0;
    for (var i = 0; i < TOTAL; i++) if (s.open.charAt(i) === "1") opened++;
    if (opened === TOTAL - MINE_N[s.level]) {
        s.state = "win"; s.t1 = NOW;
        var used = Math.max(1, Math.round((s.t1 - s.t0) / 1000));
        var key = "m" + s.level;
        if (!o.best[key] || used < o.best[key]) o.best[key] = used;
    }
}
function applyMines(o, id) {
    var s = sg(o, "mines"), i;
    if (s.level === undefined) { s.level = 1; mineReset(s); }
    if (id.indexOf("ml") === 0) {
        i = toInt(id.slice(2), -1);
        if (i >= 0 && i < 3) { s.level = i; mineReset(s); }
        return;
    }
    if (id === "mmode") { s.mode = s.mode ? 0 : 1; return; }
    if (id === "magain") { mineReset(s); return; }
    if (id === "mnew") { o.seed = (o.seed + 7919) % 2147483647; mineReset(s); return; }
    if (id.charAt(0) !== "k") return;
    i = toInt(id.slice(1), -1);
    if (i < 0 || i >= TOTAL) return;
    if (s.state === "win" || s.state === "lose") { o.seed = (o.seed + 7919) % 2147483647; mineReset(s); return; }
    if (s.mode) { s.flag = setChar(s.flag, i, s.flag.charAt(i) === "1" ? "0" : "1"); return; }
    if (s.state === "idle") { s.state = "play"; s.t0 = NOW; }
    if (!s.mines) s.mines = minePlace(i, o.seed, MINE_N[s.level]);
    if (s.open.charAt(i) === "1") {
        var ns = mineNeighbors(i), f = 0, k;
        for (k = 0; k < ns.length; k++) if (s.flag.charAt(ns[k]) === "1") f++;
        if (f === mineCountAt(s.mines, i)) for (k = 0; k < ns.length; k++) {
            if (s.flag.charAt(ns[k]) !== "1") mineDig(s, ns[k], s.mines);
            if (s.state === "lose") break;
        }
    } else mineDig(s, i, s.mines);
    mineSettle(o, s);
}
function drawMines(o, nodes) {
    var s = sg(o, "mines"), i, c, r, x, y, cnt, open, flag, boom;
    if (s.level === undefined) { s.level = 1; mineReset(s); }
    backdrop(nodes);
    topbar(nodes, "扫雷 · MINESWEEPER", ["轻松", "标准", "硬核"][s.level]);
    for (i = 0; i < 3; i++) cap(nodes, 12 + i * 82, 48, 76, ["轻松 7", "标准 10", "硬核 13"][i], s.level === i, "ml" + i);
    cap(nodes, 260, 48, 115, s.mode ? "旗子模式" : "挖开模式", !!s.mode, "mmode");
    for (i = 0; i < TOTAL; i++) {
        c = i % N; r = Math.floor(i / N);
        x = 16 + c * 34; y = 76 + r * 34;
        open = s.open.charAt(i) === "1"; flag = s.flag.charAt(i) === "1"; boom = s.boom === i;
        if (!open) {
            nodes.push({ rect: [x, y, 32, 32], r: 5, fill: K.card, stroke: K.goldDim, width: 1, hit: { action: "k" + i } });
            if (flag) {
                nodes.push({ line: [x + 15, y + 8, x + 15, y + 23], stroke: K.red, width: 2, cap: "round" });
                nodes.push({ path: "M" + (x + 16) + " " + (y + 9) + "L" + (x + 26) + " " + (y + 12) + "L" + (x + 16) + " " + (y + 15) + "Z", fill: K.red });
            }
        } else {
            cnt = boom ? -1 : mineCountAt(s.mines || [], i);
            nodes.push({ rect: [x, y, 32, 32], r: 5, fill: boom ? K.red : K.bg2, stroke: boom ? K.red : K.line, width: 1, hit: { action: "k" + i } });
            if (boom) {
                nodes.push({ circle: [x + 16, y + 16, 6], fill: K.white });
                nodes.push({ line: [x + 16, y + 5, x + 16, y + 9], stroke: K.white, width: 1.5 });
                nodes.push({ line: [x + 16, y + 23, x + 16, y + 27], stroke: K.white, width: 1.5 });
            } else if (cnt > 0) nodes.push({ text: String(cnt), at: [x + 16, y + 23], size: 15, weight: 700, align: "center", fill: NUM_COLOR[cnt] });
        }
    }
    var flags = s.flag.split("1").length - 1;
    var used = s.state === "idle" ? 0 : ((s.state === "play" ? NOW : s.t1) - s.t0);
    var bk = "m" + s.level;
    stat(nodes, 260, 76, 115, 54, "剩余地雷", Math.max(0, MINE_N[s.level] - flags), K.red);
    stat(nodes, 260, 136, 115, 54, "用时", fmtT(used), K.text);
    stat(nodes, 260, 196, 115, 54, "最佳 · 秒", o.best[bk] || "—", K.gold);
    stat(nodes, 260, 256, 115, 54, "当前局面", s.state === "idle" ? "待开局" : s.state === "play" ? "进行中" : s.state === "win" ? "已扫清" : "已踩雷",
        s.state === "win" ? K.green : s.state === "lose" ? K.red : K.muted);
    btn(nodes, 16, 322, 116, 28, "重开这局", "magain");
    btn(nodes, 140, 322, 116, 28, "换一局", "mnew", true);
    if (s.state === "win" || s.state === "lose") {
        nodes.push({ rect: [30, 158, 215, 66], r: 8, fill: K.bg2, stroke: s.state === "win" ? K.gold : K.red, width: 2, shadow: "lg" });
        nodes.push({ text: s.state === "win" ? "全 盘 扫 清" : "踩 雷 了", at: [137, 190], size: 19, weight: 700, align: "center", fill: s.state === "win" ? K.gold : K.red });
        nodes.push({ text: s.state === "win" ? "用时 " + fmtT(s.t1 - s.t0) : "换个位置再来", at: [137, 214], size: 10.5, align: "center", fill: K.muted });
    }
}

/* ---------- 2. 2048 ---------- */
function g2048New(o) {
    var s = sg(o, "g2048"), g = zeros(16), r = rng32(o.seed);
    var a = Math.floor(r() * 16), b;
    do { b = Math.floor(r() * 16); } while (b === a);
    g = g.split("").map(function (v, i) { return i === a || i === b ? "2" : "0"; });
    s.grid = g.map(Number); s.score = 0; s.state = "play";
}
function g2048Line(arr) {
    var a = [], out = [], gain = 0, i;
    for (i = 0; i < 4; i++) if (arr[i]) a.push(arr[i]);
    for (i = 0; i < a.length; i++) {
        if (i + 1 < a.length && a[i] === a[i + 1]) { out.push(a[i] * 2); gain += a[i] * 2; i++; }
        else out.push(a[i]);
    }
    while (out.length < 4) out.push(0);
    return { row: out, gain: gain };
}
function g2048Move(o, dir) {
    var s = sg(o, "g2048");
    if (!Array.isArray(s.grid) || s.grid.length !== 16) g2048New(o);
    var g = s.grid.slice(), gain = 0, i, j, res;
    for (i = 0; i < 4; i++) {
        var idx = [], line = [];
        for (j = 0; j < 4; j++) {
            if (dir === 0) idx.push(i * 4 + j);
            else if (dir === 1) idx.push((3 - i) * 4 + j);
            else if (dir === 2) idx.push(j * 4 + i);
            else idx.push(j * 4 + (3 - i));
        }
        for (j = 0; j < 4; j++) line.push(g[idx[j]]);
        res = g2048Line(line); gain += res.gain;
        for (j = 0; j < 4; j++) g[idx[j]] = res.row[j];
    }
    var changed = false;
    for (i = 0; i < 16; i++) if (g[i] !== s.grid[i]) changed = true;
    if (changed) {
        s.grid = g; s.score += gain;
        var empty = [], r = rng32((o.seed + s.score * 131) | 0);
        for (i = 0; i < 16; i++) if (!g[i]) empty.push(i);
        if (empty.length) g[empty[Math.floor(r() * empty.length)]] = r() < 0.9 ? 2 : 4;
        if (s.score > (o.best.g2048 || 0)) o.best.g2048 = s.score;
    }
}
function applyG2048(o, id) {
    var s = sg(o, "g2048");
    if (id === "gnew") { g2048New(o); return; }
    if (id === "gup") g2048Move(o, 0);
    else if (id === "gdown") g2048Move(o, 1);
    else if (id === "gleft") g2048Move(o, 2);
    else if (id === "gright") g2048Move(o, 3);
}
function drawG2048(o, nodes) {
    var s = sg(o, "g2048"), i, x, y, v;
    if (!Array.isArray(s.grid) || s.grid.length !== 16) g2048New(o);
    backdrop(nodes);
    topbar(nodes, "2048 · 数字方块", "得分 " + s.score);
    stat(nodes, 12, 48, 116, 42, "本局得分", s.score, K.gold);
    stat(nodes, 136, 48, 116, 42, "最高纪录", o.best.g2048 || 0, K.text);
    stat(nodes, 260, 48, 115, 42, "目标", "2048", K.cyan);
    var colors = { 2: K.goldDim, 4: K.gold2, 8: K.gold, 16: K.orange, 32: K.red, 64: K.purple, 128: K.blue, 256: K.cyan, 512: K.green };
    nodes.push({ rect: [12, 96, 250, 248], r: 8, fill: K.bg2, stroke: K.goldDim, width: 1 });
    for (i = 0; i < 16; i++) {
        x = 18 + (i % 4) * 61; y = 102 + Math.floor(i / 4) * 61;
        v = s.grid[i];
        nodes.push({ rect: [x, y, 56, 56], r: 6, fill: v ? (colors[v] || K.gold) : K.card, stroke: v ? K.goldDim : K.line, width: 1 });
        if (v) nodes.push({ text: String(v), at: [x + 28, y + 37], size: v > 999 ? 16 : 20, weight: 700, align: "center", fill: v <= 8 ? K.bg : K.white });
    }
    btn(nodes, 268, 102, 51, 40, "↑", "gup");
    btn(nodes, 325, 102, 51, 40, "↓", "gdown");
    btn(nodes, 268, 150, 51, 40, "←", "gleft");
    btn(nodes, 325, 150, 51, 40, "→", "gright");
    btn(nodes, 268, 208, 108, 40, "新一局", "gnew", true);
    nodes.push({ rect: [268, 264, 108, 80], r: 6, fill: K.card, stroke: K.line, width: 1 });
    nodes.push({ text: "操作提示", at: [278, 283], size: 9, fill: K.muted });
    nodes.push({ text: "点按方向键", at: [278, 304], size: 10, fill: K.gold });
    nodes.push({ text: "相同数字合并", at: [278, 323], size: 10, fill: K.gold });
}

/* ---------- 3. 贪吃蛇（步进） ---------- */
var SW = 13, SH = 9;
function snakeFood(o, s) {
    var free = [], i;
    for (i = 0; i < SW * SH; i++) if (s.body.indexOf(i) < 0) free.push(i);
    if (free.length) s.food = free[Math.floor(rng32((o.seed + s.score * 977) | 0)() * free.length)];
}
function snakeNew(o) {
    var s = sg(o, "snake");
    s.body = [4 * SW + 5, 4 * SW + 4, 4 * SW + 3]; s.dir = 1; s.score = 0; s.state = "play";
    snakeFood(o, s);
}
function snakeStep(o, dir) {
    var s = sg(o, "snake");
    if (!Array.isArray(s.body) || !s.body.length) snakeNew(o);
    if (s.state === "over") { snakeNew(o); return; }
    s.dir = dir;
    var head = s.body[0], x = head % SW, y = Math.floor(head / SW);
    x += [0, 1, 0, -1][dir]; y += [-1, 0, 1, 0][dir];
    if (x < 0 || x >= SW || y < 0 || y >= SH) { s.state = "over"; return; }
    var ni = y * SW + x;
    if (s.body.indexOf(ni) >= 0) { s.state = "over"; return; }
    s.body.unshift(ni);
    if (ni === s.food) {
        s.score++;
        if (s.score > (o.best.snake || 0)) o.best.snake = s.score;
        snakeFood(o, s);
    } else s.body.pop();
}
function applySnake(o, id) {
    if (id === "snnew") { snakeNew(o); return; }
    if (id === "snu") snakeStep(o, 0);
    else if (id === "snr") snakeStep(o, 1);
    else if (id === "snd") snakeStep(o, 2);
    else if (id === "snl") snakeStep(o, 3);
}
function drawSnake(o, nodes) {
    var s = sg(o, "snake"), i, x, y;
    if (!Array.isArray(s.body) || !s.body.length) snakeNew(o);
    backdrop(nodes);
    topbar(nodes, "贪吃蛇 · 步进", "长度 " + (s.body.length - 2));
    stat(nodes, 12, 48, 116, 42, "食物", s.score, K.gold);
    stat(nodes, 136, 48, 116, 42, "最佳", o.best.snake || 0, K.text);
    stat(nodes, 260, 48, 115, 42, "状态", s.state === "over" ? "已结束" : "进行中", s.state === "over" ? K.red : K.green);
    nodes.push({ rect: [34, 98, 319, 222], r: 7, fill: K.bg2, stroke: K.goldDim, width: 1 });
    for (i = 0; i < SW * SH; i++) {
        x = 38 + (i % SW) * 24; y = 102 + Math.floor(i / SW) * 24;
        if (i === s.food) {
            nodes.push({ circle: [x + 11, y + 11, 10], fill: K.red, glow: K.red });
            nodes.push({ circle: [x + 8, y + 8, 3], fill: K.white, opacity: 0.75 });
        }
        if (s.body.indexOf(i) >= 0) {
            nodes.push({ rect: [x, y, 22, 22], r: 5, fill: i === s.body[0] ? K.gold : K.gold2 });
            if (i === s.body[0]) {
                nodes.push({ circle: [x + 7, y + 7, 1.7], fill: K.bg });
                nodes.push({ circle: [x + 15, y + 7, 1.7], fill: K.bg });
            }
        }
    }
    if (s.state === "over") {
        nodes.push({ rect: [110, 176, 167, 48], r: 7, fill: K.bg2, stroke: K.red, width: 2, shadow: "lg" });
        nodes.push({ text: "撞线了 · 点方向重开", at: [193, 206], size: 12, align: "center", fill: K.red });
    }
    btn(nodes, 22, 328, 64, 26, "↑", "snu");
    btn(nodes, 94, 328, 64, 26, "←", "snl");
    btn(nodes, 166, 328, 64, 26, "↓", "snd");
    btn(nodes, 238, 328, 64, 26, "→", "snr");
    btn(nodes, 310, 328, 57, 26, "新局", "snnew", true);
}

/* ---------- 4. 记忆翻牌 ---------- */
function memNew(o) {
    var s = sg(o, "memory"), order = shuffled(16, (o.seed ^ 0x5F3A) | 0), cards = [], i;
    for (i = 0; i < 16; i++) cards.push(Math.floor(order[i] / 2));
    s.cards = cards; s.matched = zeros(16); s.shown = []; s.moves = 0; s.state = "play";
}
function applyMemory(o, id) {
    var s = sg(o, "memory"), i;
    if (!Array.isArray(s.cards) || s.cards.length !== 16) memNew(o);
    if (id === "mmanew") { memNew(o); return; }
    if (id.charAt(0) !== "c") return;
    i = toInt(id.slice(1), -1);
    if (i < 0 || i >= 16 || s.state === "win") return;
    if (s.matched.charAt(i) === "1" || s.shown.indexOf(i) >= 0) return;
    if (s.shown.length === 2) s.shown = [];
    s.shown.push(i); s.moves++;
    if (s.shown.length === 2 && s.cards[s.shown[0]] === s.cards[s.shown[1]]) {
        s.matched = setChar(s.matched, s.shown[0], "1");
        s.matched = setChar(s.matched, s.shown[1], "1");
        s.shown = [];
    }
    if (s.matched.split("1").length - 1 === 16) {
        s.state = "win";
        if (!o.best.memory || s.moves < o.best.memory) o.best.memory = s.moves;
    }
}
function drawMemory(o, nodes) {
    var s = sg(o, "memory"), i, c, r, x, y, face;
    if (!Array.isArray(s.cards) || s.cards.length !== 16) memNew(o);
    backdrop(nodes);
    topbar(nodes, "记忆翻牌 · 配对", "步数 " + s.moves);
    var sym = ["★", "◆", "●", "▲", "■", "✚", "♥", "✦"];
    var cols = [K.gold, K.blue, K.green, K.red, K.purple, K.cyan, K.orange, K.muted];
    for (i = 0; i < 16; i++) {
        c = i % 4; r = Math.floor(i / 4);
        x = 12 + c * 62; y = 52 + r * 62;
        face = s.matched.charAt(i) === "1" || s.shown.indexOf(i) >= 0;
        nodes.push({ rect: [x, y, 58, 58], r: 7, fill: face ? K.card : K.gold2, stroke: face ? K.line : K.gold, width: 1, hit: { action: "c" + i } });
        if (face) {
            nodes.push({ rect: [x + 4, y + 4, 50, 50], r: 5, fill: K.bg2, opacity: 0.55 });
            nodes.push({ text: sym[s.cards[i]], at: [x + 29, y + 38], size: 22, weight: 700, align: "center", fill: cols[s.cards[i]] });
        } else nodes.push({ text: "?", at: [x + 29, y + 37], size: 20, weight: 700, align: "center", fill: K.bg });
    }
    stat(nodes, 270, 52, 105, 54, "步数", s.moves, K.gold);
    stat(nodes, 270, 114, 105, 54, "最佳步数", o.best.memory || "—", K.text);
    stat(nodes, 270, 176, 105, 54, "已配对", (s.matched.split("1").length - 1) + " / 8", K.green);
    btn(nodes, 270, 242, 105, 36, "换一副牌", "mmanew", true);
    track(nodes, 12, 308, 363, 14, (s.matched.split("1").length - 1) / 8, K.gold2);
    if (s.state === "win") {
        nodes.push({ rect: [74, 148, 166, 52], r: 8, fill: K.bg2, stroke: K.gold, width: 2, shadow: "lg" });
        nodes.push({ text: "全部配对！ " + s.moves + " 步", at: [157, 181], size: 14, weight: 700, align: "center", fill: K.gold });
    }
}

/* ---------- 5. 跳一跳 ---------- */
function jumpPlats(seed, count) {
    var r = rng32(seed | 0), out = [], x = 0, i, w;
    for (i = 0; i < count; i++) {
        w = 34 + Math.floor(r() * 34); out.push({ x: x, w: w });
        x += w + 42 + Math.floor(r() * 46);
    }
    return out;
}
function jumpInit(o, s) {
    if (!Array.isArray(s.plats) || !s.plats.length || typeof s.pos !== "number" || s.pos < 0 || s.pos >= s.plats.length) {
        s.plats = jumpPlats(o.seed, 6); s.pos = 0;
    }
    if (typeof s.score !== "number") s.score = 0;
    if (typeof s.charging !== "number") s.charging = 0;
    if (typeof s.state !== "string") s.state = "play";
}
function jumpEnsure(o, s) {
    if (typeof s.pos !== "number") s.pos = 0;
    while (s.plats.length - s.pos < 5) {
        var last = s.plats[s.plats.length - 1], r = rng32((o.seed + s.plats.length * 3571) | 0);
        s.plats.push({ x: last.x + last.w + 42 + Math.floor(r() * 46), w: 34 + Math.floor(r() * 34) });
    }
}
function applyJump(o, id) {
    var s = sg(o, "jump"), power, dist, cur, next, need;
    jumpInit(o, s);
    if (id === "jpnew") {
        o.seed = (o.seed + 104729) % 2147483647;
        s.plats = jumpPlats(o.seed, 6); s.pos = 0; s.score = 0; s.charging = 0; s.t0 = 0; s.state = "play";
        return;
    }
    if (id !== "jpjump") return;
    if (s.state === "over") { o.seed = (o.seed + 104729) % 2147483647; s.plats = jumpPlats(o.seed, 6); s.pos = 0; s.score = 0; s.charging = 0; s.state = "play"; return; }
    if (!Array.isArray(s.plats) || !s.plats.length) s.plats = jumpPlats(o.seed, 6);
    if (!s.charging) { s.charging = 1; s.t0 = NOW; s.state = "play"; return; }
    power = clamp((NOW - s.t0) / 2000, 0, 1); s.charging = 0; s.power = power;
    dist = 40 + power * 170;
    jumpEnsure(o, s);
    cur = s.plats[s.pos]; next = s.plats[s.pos + 1];
    need = (next.x + next.w / 2) - (cur.x + cur.w / 2);
    if (Math.abs(dist - need) <= next.w / 2 + 8) {
        s.pos++; s.score++;
        if (s.score > (o.best.jump || 0)) o.best.jump = s.score;
        jumpEnsure(o, s);
    } else s.state = "over";
}
function drawJump(o, nodes, binds) {
    var s = sg(o, "jump"), i, p, sx, sy = 174, viewX;
    jumpInit(o, s);
    jumpEnsure(o, s);
    backdrop(nodes);
    topbar(nodes, "跳一跳 · 手感", "连跳 " + s.score);
    stat(nodes, 12, 48, 116, 42, "连跳", s.score, K.gold);
    stat(nodes, 136, 48, 116, 42, "最高纪录", o.best.jump || 0, K.text);
    stat(nodes, 260, 48, 115, 42, "蓄力", s.charging ? "松手起跳" : "点击蓄力", s.charging ? K.red : K.muted);
    nodes.push({ rect: [12, 100, 363, 132], r: 7, fill: K.bg2, stroke: K.goldDim, width: 1 });
    viewX = s.plats[s.pos].x - 70;
    for (i = s.pos; i < Math.min(s.plats.length, s.pos + 5); i++) {
        p = s.plats[i]; sx = p.x - viewX;
        if (sx > W + 20) break;
        nodes.push({ rect: [sx, sy, p.w, 34], r: 5, fill: i === s.pos ? K.gold2 : K.card, stroke: i === s.pos ? K.gold : K.line, width: 1 });
        nodes.push({ rect: [sx + 5, sy + 5, p.w - 10, 3], r: 1, fill: i === s.pos ? K.gold : K.line });
    }
    nodes.push({ line: [16, 216, W - 16, 216], stroke: K.goldDim, width: 1, dash: [4, 5] });
    var cur = s.plats[s.pos], px = cur.x + cur.w / 2 - viewX;
    var lift = s.charging ? clamp((NOW - s.t0) / 2000, 0, 1) * 14 : 0;
    nodes.push({ circle: [px, sy - 14 - lift, 12], fill: K.gold, shadow: "md" });
    nodes.push({ circle: [px - 4, sy - 17 - lift, 1.6], fill: K.bg });
    nodes.push({ circle: [px + 4, sy - 17 - lift, 1.6], fill: K.bg });
    nodes.push({ text: "先点蓄力，再点起跳；落在方块上得分", at: [W / 2, 252], size: 10, align: "center", fill: K.muted });
    nodes.push({ rect: [16, 264, W - 32, 8], r: 4, fill: K.card2, stroke: K.line, width: 1 });
    if (s.charging) {
        var start = Math.floor(s.t0 / 1000);
        binds.bar = { progress: [start, start + 2] };
        nodes.push({ rect: [16, 264, { bind: "bar", map: [0, W - 32] }, 8], r: 4, fill: K.red });
    } else if (s.power) nodes.push({ rect: [16, 264, (W - 32) * s.power, 8], r: 4, fill: K.gold2 });
    btn(nodes, 16, 292, 171, 40, s.state === "over" ? "重新开始" : (s.charging ? "松手起跳" : "蓄力 · 起跳"), "jpjump", true);
    btn(nodes, 199, 292, 172, 40, "换一关", "jpnew");
    if (s.state === "over") {
        nodes.push({ rect: [80, 138, 227, 46], r: 7, fill: K.bg2, stroke: K.red, width: 2, shadow: "lg" });
        nodes.push({ text: "落空了 · 连跳 " + s.score + " 次", at: [193, 168], size: 14, weight: 700, align: "center", fill: K.red });
    }
}

/* ---------- 6. 井字棋 ---------- */
var TIC_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function ticWinner(b) {
    for (var i = 0; i < 8; i++) {
        var a = TIC_LINES[i];
        if (b[a[0]] && b[a[0]] === b[a[1]] && b[a[1]] === b[a[2]]) return b[a[0]];
    }
    return 0;
}
function ticAI(o, s) {
    var b = s.b, i, k, a, pick = -1, r = rng32((o.seed + s.round * 31) | 0);
    for (k = 0; k < 8 && pick < 0; k++) {
        a = TIC_LINES[k];
        var two = 0, empty = -1;
        for (i = 0; i < 3; i++) { if (b[a[i]] === 2) two++; if (!b[a[i]]) empty = a[i]; }
        if (two === 2 && empty >= 0) pick = empty;
    }
    for (k = 0; k < 8 && pick < 0; k++) {
        a = TIC_LINES[k];
        var one = 0, empty2 = -1;
        for (i = 0; i < 3; i++) { if (b[a[i]] === 1) one++; if (!b[a[i]]) empty2 = a[i]; }
        if (one === 2 && empty2 >= 0) pick = empty2;
    }
    if (pick < 0 && !b[4]) pick = 4;
    if (pick < 0) {
        var free = [];
        for (i = 0; i < 9; i++) if (!b[i]) free.push(i);
        if (free.length) pick = free[Math.floor(r() * free.length)];
    }
    if (pick >= 0) b[pick] = 2;
    var w = ticWinner(b);
    if (w) s.state = "over";
    else {
        var full = true;
        for (i = 0; i < 9; i++) if (!b[i]) full = false;
        if (full) s.state = "over";
    }
}
function applyTic(o, id) {
    var s = sg(o, "tictac"), i;
    if (id === "ticnew") {
        s.b = [0, 0, 0, 0, 0, 0, 0, 0, 0]; s.state = "play"; s.round = (s.round || 0) + 1; return;
    }
    if (!Array.isArray(s.b) || s.b.length !== 9) { s.b = [0, 0, 0, 0, 0, 0, 0, 0, 0]; s.state = "play"; }
    if (id.indexOf("tc") !== 0 || s.state === "over") return;
    i = toInt(id.slice(2), -1);
    if (i < 0 || i > 8 || s.b[i]) return;
    s.b[i] = 1;
    if (ticWinner(s.b)) { s.state = "over"; return; }
    var full = true;
    for (i = 0; i < 9; i++) if (!s.b[i]) full = false;
    if (full) { s.state = "over"; return; }
    ticAI(o, s);
}
function drawTic(o, nodes) {
    var s = sg(o, "tictac"), i, x, y;
    if (!Array.isArray(s.b) || s.b.length !== 9) { s.b = [0, 0, 0, 0, 0, 0, 0, 0, 0]; s.state = "play"; }
    backdrop(nodes);
    topbar(nodes, "井字棋 · 对战", "先手 ×");
    var res = ticWinner(s.b);
    stat(nodes, 12, 48, 120, 44, "战况", res === 1 ? "你赢了" : res === 2 ? "电脑赢" : "进行中", res === 1 ? K.gold : res === 2 ? K.red : K.muted);
    stat(nodes, 140, 48, 120, 44, "回合", (s.round || 1), K.text);
    btn(nodes, 268, 48, 107, 44, "重新开局", "ticnew", true);
    nodes.push({ rect: [70, 100, 247, 247], r: 8, fill: K.bg2, stroke: K.goldDim, width: 1 });
    for (i = 0; i < 9; i++) {
        x = 76 + (i % 3) * 81; y = 106 + Math.floor(i / 3) * 81;
        nodes.push({ rect: [x, y, 75, 75], r: 6, fill: K.card, stroke: s.b[i] ? K.goldDim : K.line, width: 1, hit: { action: "tc" + i } });
        if (s.b[i] === 1) {
            nodes.push({ line: [x + 17, y + 17, x + 58, y + 58], stroke: K.gold, width: 4, cap: "round" });
            nodes.push({ line: [x + 58, y + 17, x + 17, y + 58], stroke: K.gold, width: 4, cap: "round" });
        } else if (s.b[i] === 2) nodes.push({ circle: [x + 37, y + 37, 21], stroke: K.blue, width: 4 });
    }
}

/* ---------- 7. 猜数字 ---------- */
function guessNew(o) {
    var s = sg(o, "guess");
    s.nonce = toInt(s.nonce, 0) + 1;
    s.secret = 1 + Math.floor(rng32((o.seed + 7919 + s.nonce * 104729) | 0)() * 100);
    s.buf = ""; s.hist = []; s.state = "play"; s.tries = 0; s.lo = 1; s.hi = 100;
}
function applyGuess(o, id) {
    var s = sg(o, "guess"), v;
    if (s.secret === undefined) guessNew(o);
    if (s.lo === undefined) { s.lo = 1; s.hi = 100; }
    if (id === "gunew") { guessNew(o); return; }
    if (id.indexOf("gd") === 0) {
        if (s.state !== "play") return;
        var d = id.slice(2);
        if (d === "x") s.buf = s.buf.slice(0, -1);
        else if (s.buf.length < 3) s.buf += d;
        return;
    }
    if (id === "gook") {
        if (s.state !== "play" || !s.buf) return;
        v = toInt(s.buf, -1);
        if (v < 1 || v > 100) { s.buf = ""; return; }
        s.tries++;
        if (v === s.secret) {
            s.state = "win";
            s.hist.unshift(v + " 命中！");
            if (!o.best.guess || s.tries < o.best.guess) o.best.guess = s.tries;
        } else {
            s.hist.unshift(v + (v < s.secret ? " 小了" : " 大了"));
            if (v < s.secret) s.lo = Math.max(s.lo, v + 1);
            else s.hi = Math.min(s.hi, v - 1);
        }
        s.hist = s.hist.slice(0, 4); s.buf = "";
    }
}
function drawGuess(o, nodes) {
    var s = sg(o, "guess"), i;
    if (s.secret === undefined) guessNew(o);
    if (s.lo === undefined) { s.lo = 1; s.hi = 100; }
    backdrop(nodes);
    topbar(nodes, "猜数字 · 推理", "1 ~ 100");
    stat(nodes, 12, 48, 116, 44, "输入", s.buf || "—", K.gold);
    stat(nodes, 136, 48, 116, 44, "次数", s.tries || 0, K.text);
    stat(nodes, 260, 48, 115, 44, "最佳", o.best.guess || "—", K.green);
    nodes.push({ rect: [12, 104, 363, 84], r: 7, fill: K.card, stroke: K.line, width: 1 });
    for (i = 0; i < 4; i++) {
        nodes.push({ text: s.hist[i] || "· · ·", at: [26, 124 + i * 18], size: 12, fill: s.hist[i] ? (s.hist[i].indexOf("命中") >= 0 ? K.gold : K.muted) : K.dim });
        nodes.push({ line: [24, 130 + i * 18, 362, 130 + i * 18], stroke: K.line, width: 1, opacity: 0.5 });
    }
    nodes.push({ text: "可能区间", at: [12, 204], size: 9, fill: K.muted });
    nodes.push({ rect: [12, 210, 363, 12], r: 6, fill: K.card2, stroke: K.line, width: 1 });
    var a = clamp((s.lo - 1) / 99, 0, 1), b2 = clamp((s.hi - 1) / 99, 0, 1);
    if (b2 >= a) nodes.push({ rect: [13 + 361 * a, 211, Math.max(3, 361 * (b2 - a)), 10], r: 5, fill: K.gold2 });
    nodes.push({ text: s.lo + " ~ " + s.hi, at: [W - 12, 204], size: 9, align: "right", fill: K.gold });
    if (s.state === "win") {
        nodes.push({ text: "猜中了！答案 " + s.secret, at: [12, 236], size: 11, weight: 700, fill: K.gold });
        btn(nodes, 268, 224, 107, 24, "再来一局", "gunew", true);
    }
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "x", "0", "确认"];
    for (i = 0; i < 12; i++) {
        var x = 16 + (i % 6) * 59, y = 260 + Math.floor(i / 6) * 32;
        btn(nodes, x, y, 54, 26, keys[i], keys[i] === "确认" ? "gook" : "gd" + keys[i], keys[i] === "确认");
    }
}

/* ---------- 8. 泡泡纸 ---------- */
function applyBubble(o, id) {
    var s = sg(o, "bubble"), i;
    if (typeof s.pop !== "string" || s.pop.length !== 48) s.pop = zeros(48);
    if (id === "bunew") {
        o.seed = (o.seed + 7919) % 2147483647;
        for (i = 0; i < 48; i++) s.pop = setChar(s.pop, i, rng32((o.seed + i * 97) | 0)() < 0.08 ? "1" : "0");
        return;
    }
    if (id.indexOf("bp") === 0) {
        i = toInt(id.slice(2), -1);
        if (i >= 0 && i < 48) s.pop = setChar(s.pop, i, "1");
    }
}
function drawBubble(o, nodes) {
    var s = sg(o, "bubble"), i, c, r, cx, cy, popped;
    if (typeof s.pop !== "string" || s.pop.length !== 48) s.pop = zeros(48);
    var done = s.pop.split("1").length - 1;
    backdrop(nodes);
    topbar(nodes, "泡泡纸 · 解压", "已戳 " + done + "/48");
    track(nodes, 12, 46, 363, 6, done / 48, K.blue);
    nodes.push({ rect: [14, 60, 359, 238], r: 8, fill: K.bg2, stroke: K.goldDim, width: 1 });
    for (i = 0; i < 48; i++) {
        c = i % 8; r = Math.floor(i / 8);
        cx = 36 + c * 42; cy = 78 + r * 40;
        popped = s.pop.charAt(i) === "1";
        if (popped) {
            nodes.push({ circle: [cx, cy, 15], fill: K.card, stroke: K.line, width: 1, hit: { action: "bp" + i } });
            nodes.push({ path: "M" + (cx - 6) + " " + (cy - 6) + "L" + (cx + 6) + " " + (cy + 6) + "M" + (cx + 6) + " " + (cy - 6) + "L" + (cx - 6) + " " + (cy + 6), stroke: K.dim, width: 1 });
        } else {
            nodes.push({ circle: [cx, cy, 16], fill: K.blue, stroke: K.cyan, width: 1, hit: { action: "bp" + i } });
            nodes.push({ circle: [cx - 5, cy - 6, 4], fill: K.white, opacity: 0.75 });
        }
    }
    btn(nodes, 12, 310, 363, 30, "换新一张", "bunew", true);
}

/* ---------- 9. 电子木鱼 ---------- */
function applyWoodfish(o, id) {
    var s = sg(o, "woodfish");
    s.merit = toInt(s.merit, 0);
    if (id === "wfhit") s.merit++;
    else if (id === "wfauto") { s.merit += 108; s.auto = (s.auto || 0) + 1; }
    else if (id === "wfreset") s.merit = 0;
}
function drawWoodfish(o, nodes) {
    var s = sg(o, "woodfish"), merit = toInt(s.merit, 0), i, a;
    backdrop(nodes);
    topbar(nodes, "电子木鱼 · 摸鱼", "功德无量");
    stat(nodes, 12, 48, 363, 48, "当前功德", merit, K.gold);
    nodes.push({ rect: [12, 108, 363, 194], r: 8, fill: K.bg2, stroke: K.goldDim, width: 1 });
    for (i = 0; i < 12; i++) {
        var a = i * Math.PI / 6;
        nodes.push({ circle: [193 + Math.cos(a) * 84, 197 + Math.sin(a) * 78, 2], fill: K.goldDim, opacity: 0.7 });
    }
    nodes.push({ circle: [193, 197, 68], fill: K.gold2, stroke: K.gold, width: 2, shadow: "lg" });
    nodes.push({ circle: [193, 197, 58], fill: "#8A6F3E", opacity: 0.45 });
    nodes.push({ path: "M135 197Q193 130 251 197", stroke: K.gold, width: 2, opacity: 0.8 });
    nodes.push({ path: "M145 214Q193 250 241 214", stroke: K.goldDim, width: 2 });
    nodes.push({ circle: [171, 183, 4], fill: K.bg });
    nodes.push({ circle: [215, 183, 4], fill: K.bg });
    nodes.push({ path: "M181 211Q193 222 205 211", stroke: K.bg, width: 2, cap: "round" });
    nodes.push({ text: "敲一下 · 功德 +1", at: [193, 288], size: 10.5, align: "center", fill: K.muted });
    btn(nodes, 12, 314, 118, 32, "敲 木 鱼", "wfhit", true);
    btn(nodes, 138, 314, 118, 32, "自动 108 次", "wfauto");
    btn(nodes, 264, 314, 111, 32, "功德清零", "wfreset");
}

/* ---------- 10. 戳气球 ---------- */
function balloonNew(o) {
    var s = sg(o, "balloon");
    o.seed = (o.seed + 7919) % 2147483647;
    s.pop = zeros(12); s.wave = (s.wave || 0) + 1;
}
function applyBalloon(o, id) {
    var s = sg(o, "balloon"), i;
    if (typeof s.pop !== "string" || s.pop.length !== 12) s.pop = zeros(12);
    if (id === "balnew") { balloonNew(o); return; }
    if (id.indexOf("ba") === 0) {
        i = toInt(id.slice(2), -1);
        if (i >= 0 && i < 12) {
            s.pop = setChar(s.pop, i, "1");
            if (s.pop.split("1").length - 1 === 12) balloonNew(o);
        }
    }
}
function drawBalloon(o, nodes) {
    var s = sg(o, "balloon"), i, c, r, x, y, popped, k, a;
    if (typeof s.pop !== "string" || s.pop.length !== 12) s.pop = zeros(12);
    var done = s.pop.split("1").length - 1;
    backdrop(nodes);
    topbar(nodes, "戳气球 · 解压", "已爆 " + done + "/12");
    track(nodes, 12, 46, 363, 6, done / 12, K.red);
    var cols = [K.red, K.gold, K.blue, K.green, K.purple, K.cyan];
    for (i = 0; i < 12; i++) {
        c = i % 4; r = Math.floor(i / 4);
        x = 56 + c * 92; y = 90 + r * 72;
        popped = s.pop.charAt(i) === "1";
        if (popped) {
            nodes.push({ circle: [x, y, 6], fill: K.card, stroke: K.line, width: 1, hit: { action: "ba" + i } });
            for (k = 0; k < 4; k++) {
                a = k * Math.PI / 2;
                nodes.push({ line: [x + Math.cos(a) * 8, y + Math.sin(a) * 8, x + Math.cos(a) * 14, y + Math.sin(a) * 14], stroke: cols[i % 6], width: 1.5 });
            }
        } else {
            nodes.push({ line: [x, y + 24, x + 3, y + 38], stroke: K.goldDim, width: 1 });
            nodes.push({ circle: [x, y, 24], fill: cols[i % 6], hit: { action: "ba" + i } });
            nodes.push({ circle: [x - 7, y - 8, 5], fill: K.white, opacity: 0.35 });
            nodes.push({ path: "M" + (x - 8) + " " + (y + 6) + "Q" + x + " " + (y - 14) + " " + (x + 8) + " " + (y + 6), stroke: K.white, width: 1.5, opacity: 0.6 });
        }
    }
    btn(nodes, 12, 316, 363, 30, "再来一波", "balnew", true);
}

/* ---------- 11. 假装忙碌 ---------- */
var TASKS = ["季度报表数据核对", "需求文档最终评审", "跨部门同步会议纪要", "系统日志巡检", "下周计划排期", "客户反馈整理"];
function busyNew(o) {
    var s = sg(o, "busy");
    s.task = TASKS[Math.floor(rng32((o.seed + (s.round || 0) * 131) | 0)() * TASKS.length)];
    s.pct = 0; s.round = (s.round || 0) + 1; s.logs = [];
}
function applyBusy(o, id) {
    var s = sg(o, "busy"), r = rng32((o.seed + s.pct * 31 + NOW) | 0);
    if (!s.task) busyNew(o);
    if (id === "bsnew") { busyNew(o); return; }
    if (id === "bspush") {
        if (s.pct >= 100) return;
        s.pct = Math.min(100, s.pct + 3 + Math.floor(r() * 12));
        s.logs = s.logs || [];
        s.logs.unshift("正在处理 · " + Math.floor(r() * 900 + 100) + " 条记录");
        s.logs = s.logs.slice(0, 3);
        if (s.pct >= 100) {
            o.best.busy = (o.best.busy || 0) + 1;
            s.logs.unshift("任务完成 · 摸鱼成功");
        }
    }
}
function drawBusy(o, nodes) {
    var s = sg(o, "busy"), i;
    if (!s.task) busyNew(o);
    backdrop(nodes);
    topbar(nodes, "假装忙碌 · 摸鱼", "完成 " + (o.best.busy || 0) + " 次");
    stat(nodes, 12, 48, 363, 52, "当前任务", s.task, K.gold);
    nodes.push({ text: "任务进度 " + s.pct + "%", at: [12, 118], size: 10, fill: K.muted });
    track(nodes, 12, 126, 363, 18, s.pct / 100, s.pct >= 100 ? K.green : K.gold2);
    nodes.push({ rect: [12, 158, 363, 130], r: 7, fill: K.card, stroke: K.line, width: 1 });
    nodes.push({ text: "实时日志", at: [26, 179], size: 9, fill: K.muted });
    for (i = 0; i < 4; i++) {
        nodes.push({ text: (s.logs && s.logs[i]) ? "> " + s.logs[i] : "> 等待任务推进…", at: [26, 204 + i * 21], size: 11, fill: (s.logs && s.logs[i]) ? K.muted : K.dim });
    }
    btn(nodes, 12, 302, 232, 40, "推进任务（假装很忙）", "bspush", true);
    btn(nodes, 254, 302, 121, 40, "新任务", "bsnew");
}

/* ---------- 12. 打地鼠 ---------- */
function whackMove(o, s) {
    var r = rng32((o.seed + (s.hits || 0) * 7919 + (s.miss || 0) * 3571 + NOW) | 0);
    s.cur = Math.floor(r() * 9);
}
function applyWhack(o, id) {
    var s = sg(o, "whack"), i;
    if (s.cur === undefined) { s.hits = 0; s.miss = 0; whackMove(o, s); }
    if (id === "whnew") { s.hits = 0; s.miss = 0; whackMove(o, s); return; }
    if (id.indexOf("wh") !== 0) return;
    i = toInt(id.slice(2), -1);
    if (i < 0 || i > 8) return;
    if (i === s.cur) {
        s.hits++;
        if (s.hits > (o.best.whack || 0)) o.best.whack = s.hits;
    } else s.miss = (s.miss || 0) + 1;
    whackMove(o, s);
}
function drawWhack(o, nodes) {
    var s = sg(o, "whack"), i, x, y;
    if (s.cur === undefined) { s.hits = 0; s.miss = 0; whackMove(o, s); }
    backdrop(nodes);
    topbar(nodes, "打地鼠 · 手速", "命中 " + s.hits);
    stat(nodes, 12, 48, 116, 42, "命中", s.hits, K.gold);
    stat(nodes, 136, 48, 116, 42, "落空", s.miss || 0, K.red);
    stat(nodes, 260, 48, 115, 42, "最佳", o.best.whack || 0, K.text);
    for (i = 0; i < 9; i++) {
        x = 84 + (i % 3) * 76; y = 96 + Math.floor(i / 3) * 76;
        nodes.push({ rect: [x, y, 68, 68], r: 9, fill: K.bg2, stroke: K.goldDim, width: 1, hit: { action: "wh" + i } });
        nodes.push({ rect: [x + 7, y + 42, 54, 18], r: 9, fill: K.card });
        if (i === s.cur) {
            nodes.push({ circle: [x + 34, y + 34, 20], fill: K.orange });
            nodes.push({ circle: [x + 27, y + 30, 2.5], fill: K.bg });
            nodes.push({ circle: [x + 41, y + 30, 2.5], fill: K.bg });
            nodes.push({ path: "M" + (x + 28) + " " + (y + 40) + "Q" + (x + 34) + " " + (y + 45) + " " + (x + 40) + " " + (y + 40), stroke: K.bg, width: 1.5 });
        }
    }
    btn(nodes, 12, 326, 363, 26, "重新开局", "whnew", true);
}

/* ---------- 分发与入口 ---------- */
function dispatch(o, id) {
    if (id === "home") { o.scene = "home"; return; }
    if (id.indexOf("go-") === 0) {
        var g = id.slice(3);
        if (SCENES.indexOf(g) >= 0) o.scene = g;
        return;
    }
    switch (o.scene) {
        case "mines": applyMines(o, id); break;
        case "g2048": applyG2048(o, id); break;
        case "snake": applySnake(o, id); break;
        case "memory": applyMemory(o, id); break;
        case "jump": applyJump(o, id); break;
        case "tictac": applyTic(o, id); break;
        case "guess": applyGuess(o, id); break;
        case "bubble": applyBubble(o, id); break;
        case "woodfish": applyWoodfish(o, id); break;
        case "balloon": applyBalloon(o, id); break;
        case "busy": applyBusy(o, id); break;
        case "whack": applyWhack(o, id); break;
    }
}
function defaultBanner(o) {
    var who = "玩家 " + o.player.slice(0, 10);
    if (o.target) {
        var d = daysTo(o.target, o.today);
        if (d !== null) who += " · " + (d > 0 ? "已挑战 " + d + " 天" : (d === 0 ? "挑战日" : "已过 " + (-d) + " 天"));
    }
    return who.slice(0, 60);
}
function compute(input) {
    NOW = nowMs(input);
    var o = load(input);
    if (o.action === "setbanner") {
        var form = input.action && input.action.form;
        o.banner = form && typeof form.banner === "string" ? form.banner.trim().slice(0, 60) : "";
    } else dispatch(o, o.action);
    var nodes = [], binds = {}, title = "游戏厅";
    if (o.scene === "home") drawHome(o, nodes);
    else {
        for (var i = 0; i < MENU.length; i++) if (MENU[i][0] === o.scene) title = MENU[i][1];
        if (o.scene === "mines") drawMines(o, nodes);
        else if (o.scene === "g2048") drawG2048(o, nodes);
        else if (o.scene === "snake") drawSnake(o, nodes);
        else if (o.scene === "memory") drawMemory(o, nodes);
        else if (o.scene === "jump") drawJump(o, nodes, binds);
        else if (o.scene === "tictac") drawTic(o, nodes);
        else if (o.scene === "guess") drawGuess(o, nodes);
        else if (o.scene === "bubble") drawBubble(o, nodes);
        else if (o.scene === "woodfish") drawWoodfish(o, nodes);
        else if (o.scene === "balloon") drawBalloon(o, nodes);
        else if (o.scene === "busy") drawBusy(o, nodes);
        else if (o.scene === "whack") drawWhack(o, nodes);
    }
    var canvas = { height: H, nodes: nodes };
    if (Object.keys(binds).length) canvas.binds = binds;
    var who = "玩家 " + o.player.slice(0, 12);
    var summary = o.scene === "home" ? "12 款小游戏 · " + who : title + " · " + who;
    return {
        status: {
            state: "idle", label: "超级小游戏 PRO", summary: summary.slice(0, 120),
            fields: [{ key: "banner", label: "自定义标语", value: o.banner || defaultBanner(o), max: 60 }],
            actions: [{ id: "setbanner", label: "应用" }]
        },
        canvas: canvas,
        pinned: { text: "小游戏", value: o.scene === "home" ? "12 款" : title, icon: "cup" },
        storage: { scene: o.scene, seed: o.seed, round: o.round, best: o.best, g: o.g, banner: o.banner },
        next_refresh_at: Math.floor(NOW / 1000) + 60
    };
}
function refresh(input) { return compute(input); }
function action(input) { return compute(input); }
