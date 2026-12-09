/* 数字方块 2048 —— 岛仔状态页小游戏
 *
 * 页面只用一个画布组件，占满内容区，一屏不滚动；所有信息自绘。
 * 控制：数字键 8↑ 4← 6→ 2↓ 直达（只声明 4 个键，其余留给宿主切页）
 *      + 画布内方向键帽 / 功能按钮（点击），无输入框。
 *
 * SDK v1：每次调用都从头运行，需要记住的一切都放进返回的 storage。
 * 三个入口：refresh（60 秒定时，只重画）、action（按钮 / 键帽点击）、
 *          event（keyboard.key 数字键直达）。
 */

const W = 387, H = 356;
const GX = 10, GY = 38, CELL = 54, GAP = 6;
const GW = CELL * 4 + GAP * 5;              /* 246 */
const PX = GX + GW + 6;                     /* 262 */
const PW = W - PX - 8;                      /* 117 */
const PAD_X = 10, PAD_W = W - 20;           /* 367 */
const ROW_Y = 288, ROW_H = 28, BW = 119, BGAP = 5;
const GUIDE_Y = 326;
const KP_Y = 148, KP_C = 37, KP_H = 32, KP_G = 2;
const KP_COLS = [PX, PX + KP_C + KP_G, PX + 2 * (KP_C + KP_G)];
const KP_ROWS = [KP_Y, KP_Y + KP_H + KP_G, KP_Y + 2 * (KP_H + KP_G)];

const PALETTES = {
  classic: {
    bg: ["#FAF8EF", "#EFE4D2"], grid: "#BBADA0", empty: "#CFC2B4",
    title: "#776E65", sub: "#9A8E7F", panel: "#F4EEE3", line: "#DFD3C2",
    label: "#8C8072", value: "#5A5048", btn: "#8F7A66", btnText: "#FFF8EC",
    hint: "#8A6D3B", over: "#776E65",
    small: "#776E65", big: "#FFF9F0",
    t: ["#EEE4DA", "#EDE0C8", "#F2B179", "#F59563", "#F67C5F", "#F65E3B",
        "#EDCF72", "#EDCC61", "#EDC850", "#EDC53F", "#EDC22E", "#3C3A32"]
  },
  night: {
    bg: ["#0E1428", "#1B2547"], grid: "#222E56", empty: "#2A3866",
    title: "#EAF2FF", sub: "#8FA6D8", panel: "#182246", line: "#33457E",
    label: "#9AB0E0", value: "#FFFFFF", btn: "#3D57A0", btnText: "#FFFFFF",
    hint: "#FFD25A", over: "#FF8A7A",
    small: "#EAF2FF", big: "#FFFFFF",
    t: ["#3E5AA8", "#4F72C4", "#5F8FE0", "#6FA8EC", "#7BC0F0", "#8FD2E8",
        "#A6E0C8", "#C2E89A", "#F2DA6B", "#F5B74A", "#F58A5A", "#F25F7A"]
  },
  candy: {
    bg: ["#FFF3F8", "#FDE4EF"], grid: "#E7B9CE", empty: "#F5D3E2",
    title: "#A4467A", sub: "#C58AA9", panel: "#FFE9F2", line: "#F0C6DA",
    label: "#B87A9C", value: "#8E3F6C", btn: "#D96FA0", btnText: "#FFFFFF",
    hint: "#B2588C", over: "#C0507F",
    small: "#8E3F6C", big: "#FFFFFF",
    t: ["#FBE0EC", "#F7C6DE", "#F3A8CE", "#EF8CBD", "#E872AC", "#DD5E9E",
        "#C97BD8", "#B48EE6", "#9E9FEE", "#89B2F0", "#74C6E8", "#5FD8C8"]
  }
};

const DIR_KEYS = [
  { id: "up", key: "8", arrow: "↑", cn: "上", col: 1, row: 0 },
  { id: "left", key: "4", arrow: "←", cn: "左", col: 0, row: 1 },
  { id: "right", key: "6", arrow: "→", cn: "右", col: 2, row: 1 },
  { id: "down", key: "2", arrow: "↓", cn: "下", col: 1, row: 2 }
];
/* 数字小键盘方位：8 上 / 2 下 / 4 左 / 6 右 */
const KEY_ACTION = { "8": "up", "4": "left", "6": "right", "2": "down" };
const FUN_KEYS = [
  { id: "new", label: "重开" },
  { id: "undo", label: "撤销" },
  { id: "hint", label: "提示" }
];
const DIR_CN = { up: "上", left: "左", right: "右", down: "下" };

/* ---------- 小工具 ---------- */

function fmt(v) {
  const s = String(Math.max(0, Math.floor(v || 0)));
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ",";
    out += s.charAt(i);
  }
  return out;
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function rnd(st) {
  st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0;
  return st.seed / 4294967296;
}
function box(x, y, w, h, fill, extra) {
  return Object.assign({ rect: [x, y, w, h], fill: fill }, extra || {});
}
function txt(s, x, y, size, fill, extra) {
  return Object.assign({ text: String(s), at: [x, y], size: size, fill: fill }, extra || {});
}
function idx(r, c) { return r * 4 + c; }
function cloneBoard(b) {
  return b.map(function (x) { return x ? { v: x.v, id: x.id } : 0; });
}
function tileStyle(pal, v) {
  const k = clamp(Math.round(Math.log(v) / Math.LN2) - 1, 0, pal.t.length - 1);
  return { fill: pal.t[k], text: v <= 4 ? pal.small : pal.big };
}
function maxTile(b) {
  let m = 0;
  for (let i = 0; i < 16; i++) if (b[i] && b[i].v > m) m = b[i].v;
  return m;
}
function nowMs(input) {
  return (typeof input.now === "number" && isFinite(input.now)) ? input.now : Date.now();
}
function settingsSig(set) {
  return [set.target, set.theme, set.anim, set.player_name].join("|");
}
function config(set) {
  const target = clamp(Number(set.target) || 2048, 128, 131072);
  return {
    target: target,
    theme: PALETTES[set.theme] ? set.theme : "classic",
    anim: set.anim !== "false",
    player: String(set.player_name || "岛仔玩家").slice(0, 8)
  };
}

/* ---------- 棋盘逻辑 ---------- */

/* 一条线按「移动方向的起点」排列：line[0] 是最靠目标边缘的格子 */
function lineCells(dir, k) {
  const cells = [];
  for (let i = 0; i < 4; i++) {
    if (dir === "left") cells.push(idx(k, i));
    else if (dir === "right") cells.push(idx(k, 3 - i));
    else if (dir === "up") cells.push(idx(i, k));
    else cells.push(idx(3 - i, k));
  }
  return cells;
}
function slideLine(st, line) {
  const items = [];
  for (let i = 0; i < 4; i++) if (line[i]) items.push(line[i]);
  const out = [], merged = [];
  let gained = 0, i = 0;
  while (i < items.length) {
    if (i + 1 < items.length && items[i].v === items[i + 1].v) {
      const v = items[i].v * 2;
      const t = { v: v, id: st.next_id++ };
      out.push(t); merged.push(t.id); gained += v;
      i += 2;
    } else {
      out.push(items[i]); i += 1;
    }
  }
  while (out.length < 4) out.push(0);
  return { line: out, gained: gained, merged: merged };
}
function canMove(b) {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const v = b[idx(r, c)] ? b[idx(r, c)].v : 0;
    if (!v) return true;
    if (c < 3 && b[idx(r, c + 1)] && b[idx(r, c + 1)].v === v) return true;
    if (r < 3 && b[idx(r + 1, c)] && b[idx(r + 1, c)].v === v) return true;
  }
  return false;
}
function spawn(st) {
  const empty = [];
  for (let i = 0; i < 16; i++) if (!st.board[i]) empty.push(i);
  if (!empty.length) return null;
  const k = empty[Math.floor(rnd(st) * empty.length)];
  const v = rnd(st) < 0.9 ? 2 : 4;
  const t = { v: v, id: st.next_id++ };
  st.board[k] = t;
  return { id: t.id, v: v, index: k };
}
function submitScore(st) {
  const list = st.hiscores.slice();
  list.push(st.score);
  list.sort(function (a, b) { return b - a; });
  st.hiscores = list.slice(0, 5);
}

function freshState(set) {
  const cfg = config(set);
  const st = {
    v: 1,
    board: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    seed: 20260824, next_id: 1,
    score: 0, best: 0, moves: 0, games: 1,
    won: false, over: false, just_won: false,
    undo: null, spawn_id: 0, last_gain: 0,
    last_event: "开局 · 合并相同数字，冲上 " + cfg.target,
    hint_dir: "", hint_text: "", notice: null,
    hiscores: [0, 0, 0, 0, 0],
    target: cfg.target, theme: cfg.theme, anim_on: cfg.anim,
    player: cfg.player, settings_sig: settingsSig(set || {}),
    last_at: 0
  };
  spawn(st); spawn(st);
  st.spawn_id = 0;
  return st;
}
function loadState(saved, settings) {
  const set = settings || {};
  const cfg = config(set);
  const st = freshState(set);
  if (!saved || typeof saved !== "object" || saved.v !== 1) return st;
  const b = Array.isArray(saved.board) && saved.board.length === 16
    ? saved.board.map(function (x) {
        return (x && isFinite(x.v) && x.v >= 2 && isFinite(x.id) && x.id > 0)
          ? { v: Math.floor(x.v), id: Math.floor(x.id) } : 0;
      }) : null;
  if (!b) return st;
  Object.assign(st, saved);
  st.board = b;
  let maxId = 0;
  for (let i = 0; i < 16; i++) if (b[i] && b[i].id > maxId) maxId = b[i].id;
  st.next_id = Math.max(Number(saved.next_id) || 1, maxId + 1);
  st.seed = Number.isFinite(saved.seed) ? saved.seed >>> 0 : 20260824;
  st.score = clamp(Number(saved.score) || 0, 0, 99999999);
  st.best = clamp(Number(saved.best) || 0, 0, 99999999);
  st.moves = clamp(Number(saved.moves) || 0, 0, 999999);
  st.games = clamp(Number(saved.games) || 1, 1, 999999);
  st.hiscores = Array.isArray(saved.hiscores) ? saved.hiscores.slice(0, 5) : [0, 0, 0, 0, 0];
  /* 设置变化只更新显示与目标，不清空棋盘 */
  st.target = cfg.target;
  st.theme = cfg.theme;
  st.anim_on = cfg.anim;
  st.player = cfg.player;
  st.settings_sig = settingsSig(set);
  st.undo = saved.undo && Array.isArray(saved.undo.board) && saved.undo.board.length === 16
    ? { board: saved.undo.board.map(function (x) {
        return (x && isFinite(x.v) && isFinite(x.id)) ? { v: x.v, id: x.id } : 0;
      }), score: Number(saved.undo.score) || 0, moves: Number(saved.undo.moves) || 0,
      seed: Number(saved.undo.seed) || 0, next_id: Number(saved.undo.next_id) || 1,
      won: Boolean(saved.undo.won), over: Boolean(saved.undo.over) } : null;
  st.notice = null; st.just_won = false;
  st.spawn_id = 0; st.hint_dir = ""; st.hint_text = "";
  /* 每次加载都按棋盘重算，避免旧存储或手工构造的状态标错「结束」 */
  st.over = !canMove(st.board);
  return st;
}

/* 提示：在副本上试四个方向，选「得分 + 空格」最高的 */
function bestDir(st) {
  const dirs = ["up", "left", "right", "down"];
  let best = "", score = -1;
  for (let d = 0; d < dirs.length; d++) {
    const tmp = { next_id: st.next_id };
    let gained = 0, changed = false, empty = 0;
    for (let k = 0; k < 4; k++) {
      const cells = lineCells(dirs[d], k);
      const line = cells.map(function (i) { return st.board[i] || 0; });
      const res = slideLine(tmp, line);
      gained += res.gained;
      for (let i = 0; i < 4; i++) {
        const a = line[i] ? line[i].id : 0, b2 = res.line[i] ? res.line[i].id : 0;
        if (a !== b2) changed = true;
        if (!res.line[i]) empty++;
      }
    }
    if (!changed) continue;
    const s = gained + empty * 12;
    if (s > score) { score = s; best = dirs[d]; }
  }
  return best;
}

function move(st, dir) {
  const snap = {
    board: cloneBoard(st.board), score: st.score, moves: st.moves,
    seed: st.seed, next_id: st.next_id, won: st.won, over: st.over
  };
  let gained = 0, changed = false;
  const mergedIds = [];
  for (let k = 0; k < 4; k++) {
    const cells = lineCells(dir, k);
    const line = cells.map(function (i) { return st.board[i] || 0; });
    const res = slideLine(st, line);
    gained += res.gained;
    for (let i = 0; i < 4; i++) {
      const a = line[i] ? line[i].id : 0, b = res.line[i] ? res.line[i].id : 0;
      if (a !== b) changed = true;
      st.board[cells[i]] = res.line[i];
      if (res.merged.indexOf(b) >= 0) mergedIds.push(b);
    }
  }
  if (!changed) {
    st.next_id = snap.next_id;
    st.last_event = "向" + DIR_CN[dir] + "无可移动 · 换个方向";
    return false;
  }
  st.undo = snap;
  const prevBest = st.best;
  st.score += gained;
  st.best = Math.max(st.best, st.score);
  st.moves += 1;
  st.last_gain = gained;
  const born = spawn(st);
  st.spawn_id = born ? born.id : 0;
  st.last_event = "向" + DIR_CN[dir] + "合并 · +" + fmt(gained) + " 分";
  const maxv = maxTile(st.board);
  if (!st.won && maxv >= st.target) {
    st.won = true; st.just_won = true;
    st.notice = { id: "win_" + st.games + "_" + st.target,
      title: "目标达成 " + st.target + "！", body: "用了 " + st.moves + " 步，可以继续冲更高分。" };
  } else if (st.best > prevBest && st.best >= 1000 &&
             Math.floor(st.best / 1000) > Math.floor(prevBest / 1000)) {
    st.notice = { id: "rec_" + st.games + "_" + Math.floor(st.best / 1000),
      title: "新纪录 " + fmt(st.best) + " 分", body: st.player + " · 第 " + st.games + " 局" };
  }
  st.over = !canMove(st.board);
  if (st.over) {
    submitScore(st);
    if (!st.notice) st.notice = { id: "over_" + st.games, title: "本局结束",
      body: fmt(st.score) + " 分 · 点「重开」再来一局" };
  }
  return true;
}
function resetGame(st, set) {
  const keep = {
    best: st.best, hiscores: st.hiscores.slice(), games: st.games + 1,
    player: st.player, target: st.target, settings_sig: settingsSig(set || {})
  };
  Object.assign(st, freshState(set || {}));
  Object.assign(st, keep);
  st.last_event = "新的一局 · 合并相同数字，冲上 " + st.target;
}
function undo(st) {
  if (!st.undo) { st.last_event = "没有可撤销的一步"; return; }
  const u = st.undo;
  st.board = cloneBoard(u.board);
  st.score = u.score; st.moves = u.moves;
  st.seed = u.seed; st.next_id = u.next_id;
  st.won = u.won; st.over = u.over;
  st.undo = null; st.spawn_id = 0; st.last_gain = 0;
  st.last_event = "已撤销上一步";
}

/* ---------- 画布 ---------- */

function drawHeader(n, pal, st) {
  n.push(box(0, 0, W, 34, {
    linear: [[0, 0], [W, 0]],
    stops: [[0, pal.grid], [1, pal.title]]
  }));
  n.push(txt("2048", 12, 25, 21, "#FFFFFF", { weight: 700 }));
  n.push(txt("MERGE · 岛仔状态页小游戏", 92, 23, 9, "#FFFFFF",
    { opacity: 0.85, max_width: 180 }));
  n.push(txt("第 " + st.games + " 局", W - 12, 23, 10, "#FFFFFF",
    { align: "right", weight: 700, max_width: 70 }));
}

function drawBoard(n, pal, st, cfg) {
  n.push(box(GX, GY, GW, GW, pal.grid, { r: 8 }));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    n.push(box(GX + GAP + c * (CELL + GAP), GY + GAP + r * (CELL + GAP),
      CELL, CELL, pal.empty, { r: 6 }));
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const t = st.board[idx(r, c)];
    if (!t) continue;
    const x = GX + GAP + c * (CELL + GAP), y = GY + GAP + r * (CELL + GAP);
    const s = tileStyle(pal, t.v);
    const extra = {
      r: 6, id: "tile_" + t.id,
      stroke: t.v >= 128 ? "#FFFFFF" : pal.line, width: t.v >= 128 ? 1.2 : 0.6,
      opacity: 0.98
    };
    if (cfg.anim) extra.animate = { ms: 220, ease: "spring" };
    if (cfg.anim && t.id === st.spawn_id) extra.loop = { kind: "pulse", period_ms: 900 };
    if (cfg.anim && st.just_won && t.v >= st.target) extra.burst = "confetti";
    n.push(box(x, y, CELL, CELL, {
      linear: [[x, y], [x + CELL, y + CELL]],
      stops: [[0, s.fill], [1, s.fill]]
    }, extra));
    const digits = String(t.v).length;
    const size = digits >= 4 ? 15 : digits === 3 ? 19 : 24;
    n.push(txt(String(t.v), x + CELL / 2, y + CELL / 2 + size * 0.34, size, s.text, {
      align: "center", weight: 700, max_width: CELL - 4
    }));
  }
  if (st.over) {
    n.push(box(GX, GY, GW, GW, "#000000", { r: 8, opacity: 0.55 }));
    n.push(txt("GAME OVER", W / 2 - 60, GY + 108, 20, "#FFFFFF",
      { align: "center", weight: 700, max_width: 200 }));
    n.push(txt(fmt(st.score) + " 分 · 点「重开」再来", GX, GY + 138, 11, "#FFE58A",
      { align: "center", max_width: GW }));
  }
}

function drawPanel(n, pal, st, cfg) {
  n.push(box(PX, 38, PW, 48, pal.panel, { r: 7, stroke: pal.line, width: 1 }));
  n.push(txt("分数", PX + 8, 54, 9, pal.label, { max_width: PW - 16 }));
  n.push(txt(fmt(st.score), PX + 8, 76, 18, pal.value,
    { weight: 700, max_width: PW - 16, roll: true }));
  n.push(box(PX, 90, PW, 48, pal.panel, { r: 7, stroke: pal.line, width: 1 }));
  n.push(txt("目标 " + st.target + " · " + st.moves + " 步", PX + 8, 104, 9, pal.label,
    { max_width: PW - 16 }));
  const state = st.over ? "本局结束" : st.won ? "目标达成！" : "进行中";
  n.push(txt(state, PX + 8, 120, 12, st.over ? pal.over : pal.value,
    { weight: 700, max_width: PW - 16 }));
  n.push(txt("最高 " + fmt(st.best), PX + 8, 134, 8,
    pal.label, { max_width: PW - 16 }));
  const msg = st.hint_text || st.last_event;
  n.push(txt(String(msg).slice(0, 14), PX, 262, 8, pal.hint, { max_width: PW }));
  if (st.hiscores[0] > 0)
    n.push(txt("榜首 " + fmt(st.hiscores[0]), PX, 276, 8, pal.label, { max_width: PW }));
}

function drawKeypad(n, pal, st, cfg) {
  for (let i = 0; i < DIR_KEYS.length; i++) {
    const k = DIR_KEYS[i];
    const x = KP_COLS[k.col], y = KP_ROWS[k.row];
    n.push(box(x, y, KP_C, KP_H, pal.btn, {
      r: 6, hit: { action: k.id },
      hover: { fill: pal.title, hint: "向" + k.cn + "合并（按 " + k.key + " 键或点击）" }
    }));
    n.push(txt(k.key, x + KP_C / 2, y + 15, 14, pal.btnText,
      { align: "center", weight: 700, max_width: KP_C - 4 }));
    n.push(txt(k.arrow + k.cn, x + KP_C / 2, y + 28, 8, pal.btnText,
      { align: "center", opacity: 0.85, max_width: KP_C - 4 }));
  }
  const cx = KP_COLS[1], cy = KP_ROWS[1];
  n.push(box(cx, cy, KP_C, KP_H, pal.panel, { r: 6, stroke: pal.line, width: 1 }));
  n.push(txt(String(maxTile(st.board)), cx + KP_C / 2, cy + 19, 12, pal.value,
    { align: "center", weight: 700, max_width: KP_C - 4 }));
  n.push(txt("最大", cx + KP_C / 2, cy + 29, 7, pal.label,
    { align: "center", max_width: KP_C - 4 }));
}

function drawActionBar(n, pal) {
  for (let i = 0; i < FUN_KEYS.length; i++) {
    const f = FUN_KEYS[i], x = PAD_X + i * (BW + BGAP);
    n.push(box(x, ROW_Y, BW, ROW_H, pal.panel, {
      r: 6, stroke: pal.line, width: 1, hit: { action: f.id },
      hover: { fill: pal.btn, hint: f.label }
    }));
    n.push(txt(f.label, x + BW / 2, ROW_Y + 19, 11, pal.value,
      { align: "center", weight: 700, max_width: BW - 6 }));
  }
}

function drawGuide(n, pal) {
  n.push(txt("点标题旁「键盘切页」后按 8↑ 4← 6→ 2↓ 走棋",
    W / 2, GUIDE_Y + 4, 8, pal.label,
    { align: "center", max_width: PAD_W - 8 }));
  n.push(txt("或直接点击键帽 / 按钮 · 只占用 4 个数字键",
    W / 2, GUIDE_Y + 18, 8, pal.sub,
    { align: "center", max_width: PAD_W - 8 }));
}

function renderCanvas(st, cfg) {
  const pal = PALETTES[cfg.theme] || PALETTES.classic;
  const n = [];
  n.push(box(0, 0, W, H, {
    linear: [[0, 0], [0, H]], stops: [[0, pal.bg[0]], [1, pal.bg[1]]]
  }));
  if (cfg.anim) {
    n.push({
      circle: [W - 22, 40, 5], fill: pal.hint, opacity: 0.35,
      id: "ambient", loop: { kind: "bob", period_ms: 2600 }
    });
  }
  drawHeader(n, pal, st);
  drawBoard(n, pal, st, cfg);
  drawPanel(n, pal, st, cfg);
  drawKeypad(n, pal, st, cfg);
  drawActionBar(n, pal);
  drawGuide(n, pal);
  return { height: H, nodes: n };
}

/* ---------- 输出 ---------- */

function output(st, input, cfg) {
  const mv = maxTile(st.board);
  let alertText;
  if (st.over) alertText = "无可移动方块 · 本局 " + fmt(st.score) + " 分 · 点「重开」再来一局";
  else if (st.hint_text) alertText = st.hint_text;
  else if (st.won) alertText = "目标 " + st.target + " 已达成，可以继续冲更高分";
  else alertText = "键盘切页后按 8↑ 4← 6→ 2↓ 走棋，或点击键帽 / 按钮";
  const status = {
    state: st.over ? "paused" : "running",
    label: "2048 · 第 " + st.games + " 局",
    summary: "第 " + st.games + " 局 · " + st.moves + " 步 · 最大 " + mv +
      " · 目标 " + st.target + " · " + st.last_event,
    metrics: [
      { label: "当前分数", value: fmt(st.score) },
      { label: "最高分", value: fmt(st.best) },
      { label: "最大方块", value: String(mv) },
      { label: "步数", value: st.moves + " 步" }
    ],
    actions: [
      { id: "new", label: "重开" },
      { id: "undo", label: "撤销" },
      { id: "hint", label: "提示" }
    ],
    alert: alertText
  };
  const result = {
    status: status,
    canvas: renderCanvas(st, cfg),
    pinned: { text: "2048", value: fmt(st.score) + " 分", icon: "chart" },
    storage: st
  };
  if (st.notice) result.notice = st.notice;
  return result;
}

/* ---------- 指令与入口 ---------- */

function applyAction(st, id, set, input) {
  if (id === "up" || id === "left" || id === "right" || id === "down") {
    move(st, id);
  } else if (id === "new") {
    resetGame(st, set);
  } else if (id === "undo") {
    undo(st);
  } else if (id === "hint") {
    const d = bestDir(st);
    st.hint_dir = d;
    st.hint_text = d ? "提示：建议向" + DIR_CN[d] + "合并" : "提示：当前没有可移动方向";
    st.last_event = st.hint_text;
  } else {
    st.hint_text = "无效操作 · 按数字键或点击键帽";
    st.last_event = st.hint_text;
  }
  st.last_at = nowMs(input);
}

function refresh(input) {
  const set = input.settings || {};
  const st = loadState(input.storage, set);
  st.last_at = nowMs(input);
  return output(st, input, config(set));
}
function action(input) {
  const set = input.settings || {};
  const st = loadState(input.storage, set);
  const a = input.action || {};
  applyAction(st, a.id || "", set, input);
  return output(st, input, config(set));
}
function event(input) {
  const set = input.settings || {};
  const st = loadState(input.storage, set);
  const e = input.event || {};
  const id = KEY_ACTION[String(e.key)] || "";
  if (id) applyAction(st, id, set, input);
  else st.last_at = nowMs(input);
  return output(st, input, config(set));
}
