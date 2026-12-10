// 月历小记 · 岛仔插件（api 1 / js）
// 在状态详情画出当月日历，点日期即可标记，选中后写备注；标记与备注保存在插件私有存储。
// refresh 每次从头运行，跨次保留的内容只放在返回的 storage 里。

var MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var WEEK = ["一", "二", "三", "四", "五", "六", "日"];
var LEFT = 16;
var CELL_W = 49;
var CELL_GAP = 2;
var ROW_H = 34;
var ROW_GAP = 2;
var GRID_TOP = 62;
var CANVAS_H = 340;
var MAX_NOTE = 200;
var MAX_ENTRIES = 400;

function toInt(value, fallback) {
  var n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}
function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}
function pad2(value) {
  return value < 10 ? "0" + value : String(value);
}
// 1970-01-01 为第 0 天（Howard Hinnant 整数算法，避开时区实现差异）
function daysFromCivil(year, month, day) {
  var y = year - (month <= 2 ? 1 : 0);
  var era = Math.floor(y / 400);
  var yoe = y - era * 400;
  var mp = month + (month > 2 ? -3 : 9);
  var doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  var doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
function civilFromDays(z) {
  var shifted = z + 719468;
  var era = Math.floor(shifted / 146097);
  var doe = shifted - era * 146097;
  var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  var mp = Math.floor((5 * doy + 2) / 153);
  var day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  var month = mp + (mp < 10 ? 3 : -9);
  return { y: yoe + era * 400 + (month <= 2 ? 1 : 0), m: month, d: day };
}
function isLeap(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}
function monthDays(year, month) {
  return month === 2 && isLeap(year) ? 29 : MONTH_DAYS[month - 1];
}
function parseDay(text) {
  if (typeof text !== "string") return null;
  var match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
  if (!match) return null;
  var y = toInt(match[1], 0);
  var m = toInt(match[2], 0);
  var d = toInt(match[3], 0);
  if (y < 1970 || y > 9999 || m < 1 || m > 12 || d < 1 || d > monthDays(y, m)) return null;
  return daysFromCivil(y, m, d);
}
function dayKey(idx) {
  var date = civilFromDays(idx);
  return date.y + "-" + pad2(date.m) + "-" + pad2(date.d);
}
function firstOfMonth(year, month) {
  return daysFromCivil(year, month, 1);
}
function shiftMonth(year, month, delta) {
  var total = year * 12 + (month - 1) + delta;
  var y = Math.floor(total / 12);
  var m = total - y * 12 + 1;
  return { y: y, m: m };
}
function monthLabel(idx) {
  var date = civilFromDays(idx);
  return date.y + " 年 " + date.m + " 月";
}
function shortDate(idx) {
  var date = civilFromDays(idx);
  return date.m + " 月 " + date.d + " 日";
}
function cleanText(value) {
  if (typeof value !== "string") return "";
  return Array.from(value.replace(/[\x00-\x1f\x7f]/g, "").trim()).slice(0, MAX_NOTE).join("");
}
function cleanEntries(raw) {
  var out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (var key in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    var idx = -1;
    if (/^\d+$/.test(key)) {
      idx = toInt(key, -1);
      if (idx < 0 || idx > 2932896) continue; // 10000-01-01 之前
    } else {
      idx = parseDay(key);
      if (idx === null) continue;
    }
    var item = raw[key];
    if (!item || typeof item !== "object") continue;
    var note = cleanText(item.n);
    var mark = item.m === true || item.m === 1;
    if (!note && !mark) continue;
    out[idx] = { n: note, m: mark };
  }
  var keys = Object.keys(out).map(function (k) { return toInt(k, 0); }).sort(function (a, b) { return b - a; });
  if (keys.length > MAX_ENTRIES) keys = keys.slice(0, MAX_ENTRIES);
  var kept = {};
  for (var i = 0; i < keys.length; i++) kept[String(keys[i])] = out[String(keys[i])];
  return kept;
}
function entryAt(entries, idx) {
  return entries[String(idx)] || null;
}
function isMarked(entry) {
  return !!entry && (!!entry.n || entry.m);
}
function todayIndex(input) {
  var fromToday = parseDay(input.today);
  if (fromToday !== null) return fromToday;
  var now = toInt(input.now, 0);
  if (now > 0) return Math.floor(Math.floor(now / 60000) / 1440);
  return 0;
}

function compute(input) {
  var settings = input.settings || {};
  var saved = input.storage && typeof input.storage === "object" ? input.storage : {};
  var act = input.action && typeof input.action === "object" ? input.action : {};
  var id = typeof act.id === "string" ? act.id : "";
  var form = act.form && typeof act.form === "object" ? act.form : {};
  var nowIdx = todayIndex(input);
  var nowDate = civilFromDays(nowIdx);
  var entries = cleanEntries(saved.entries);

  var view = parseDay(saved.view);
  var viewYear = view === null ? nowDate.y : civilFromDays(view).y;
  var viewMonth = view === null ? nowDate.m : civilFromDays(view).m;
  var firstIdx = firstOfMonth(viewYear, viewMonth);
  var span = monthDays(viewYear, viewMonth);

  var selected = parseDay(saved.selected);
  if (selected === null || civilFromDays(selected).y !== viewYear || civilFromDays(selected).m !== viewMonth) {
    selected = nowIdx >= firstIdx && nowIdx < firstIdx + span ? nowIdx : firstIdx;
  }

  var problem = "";
  var savedNote = "";

  if (id === "prev" || id === "next") {
    var moved = shiftMonth(viewYear, viewMonth, id === "prev" ? -1 : 1);
    viewYear = moved.y;
    viewMonth = moved.m;
    firstIdx = firstOfMonth(viewYear, viewMonth);
    span = monthDays(viewYear, viewMonth);
    var oldDate = civilFromDays(selected);
    var day = clamp(oldDate.d, 1, span);
    selected = firstIdx + day - 1;
  } else if (id === "today") {
    viewYear = nowDate.y;
    viewMonth = nowDate.m;
    firstIdx = firstOfMonth(viewYear, viewMonth);
    span = monthDays(viewYear, viewMonth);
    selected = nowIdx;
  } else if (id === "save") {
    var text = cleanText(form.note);
    var key = String(selected);
    var old = entryAt(entries, selected);
    if (text) {
      entries[key] = { n: text, m: true };
      savedNote = text;
    } else if (old && old.m) {
      entries[key] = { n: "", m: true };
    } else if (old) {
      delete entries[key];
    } else {
      problem = "空备注";
    }
  } else if (id === "toggle") {
    var current = entryAt(entries, selected);
    if (current && current.m) {
      if (current.n) entries[String(selected)] = { n: current.n, m: false };
      else delete entries[String(selected)];
    } else {
      entries[String(selected)] = { n: current ? current.n : "", m: true };
    }
  } else if (id === "delete") {
    if (entryAt(entries, selected)) delete entries[String(selected)];
    else problem = "这天没有记录";
  } else {
    var dayMatch = /^day_(\d{1,6})$/.exec(id);
    if (dayMatch) {
      var picked = toInt(dayMatch[1], -1);
      var dayDate = civilFromDays(picked);
      if (picked >= 0 && picked >= firstIdx && picked < firstIdx + span && dayDate.y === viewYear && dayDate.m === viewMonth) {
        selected = picked;
      }
    }
  }

  var monthCount = 0;
  for (var ekey in entries) {
    if (!Object.prototype.hasOwnProperty.call(entries, ekey)) continue;
    var idx = toInt(ekey, -1);
    if (idx >= firstIdx && idx < firstIdx + span) monthCount++;
  }
  var selectedEntry = entryAt(entries, selected);
  var note = selectedEntry ? selectedEntry.n : "";
  var editValue = id === "save" && savedNote ? savedNote : note;

  return {
    viewYear: viewYear, viewMonth: viewMonth, firstIdx: firstIdx, span: span,
    selected: selected, entries: entries, monthCount: monthCount,
    note: note, editValue: editValue, problem: problem,
    nowIdx: nowIdx, settings: settings, actionId: id
  };
}

function buildCanvas(state) {
  var nodes = [];
  nodes.push({ rect: [0, 0, 387, CANVAS_H], r: 12, fill: "$card" });

  // 月份导航
  nodes.push({ rect: [LEFT, 8, 26, 24], r: 6, fill: "$track", hit: { action: "prev" } });
  nodes.push({ text: "‹", at: [LEFT + 13, 25], size: 17, align: "center", fill: "$text" });
  nodes.push({ rect: [347, 8, 26, 24], r: 6, fill: "$track", hit: { action: "next" } });
  nodes.push({ text: "›", at: [360, 25], size: 17, align: "center", fill: "$text" });
  nodes.push({ rect: [80, 8, 44, 24], r: 6, fill: "$track", hit: { action: "today" } });
  nodes.push({ text: "今天", at: [102, 25], size: 12, align: "center", fill: "$text" });
  nodes.push({ text: monthLabel(state.firstIdx), at: [193.5, 26], size: 14, weight: 700, align: "center", fill: "$text" });

  // 星期表头
  for (var w = 0; w < 7; w++) {
    nodes.push({
      text: WEEK[w],
      at: [LEFT + w * (CELL_W + CELL_GAP) + CELL_W / 2, GRID_TOP - 6],
      size: 11, align: "center", fill: "$muted"
    });
  }

  var offset = ((state.firstIdx + 3) % 7 + 7) % 7;
  for (var d = 1; d <= state.span; d++) {
    var idx = state.firstIdx + d - 1;
    var col = (offset + d - 1) % 7;
    var row = Math.floor((offset + d - 1) / 7);
    var x = LEFT + col * (CELL_W + CELL_GAP);
    var y = GRID_TOP + row * (ROW_H + ROW_GAP);
    var marked = isMarked(entryAt(state.entries, idx));
    var chosen = idx === state.selected;
    var todayCell = idx === state.nowIdx;
    var cell = {
      rect: [x, y, CELL_W, ROW_H],
      r: 7,
      fill: chosen ? "$accent" : marked ? "$track" : "$bg",
      hit: { action: "day_" + idx }
    };
    if (todayCell && !chosen) {
      cell.stroke = "$accent";
      cell.width = 1;
    }
    nodes.push(cell);
    nodes.push({
      text: String(d),
      at: [x + CELL_W / 2, y + 22],
      size: 13,
      align: "center",
      fill: chosen ? "$bg" : marked ? "$accent" : "$text"
    });
    if (marked) {
      nodes.push({
        circle: [x + CELL_W / 2 - 4, y + 27, 2],
        fill: chosen ? "$bg" : "$accent"
      });
    }
  }

  // 备注区
  nodes.push({
    text: state.viewMonth + " 月已标记 " + state.monthCount + " 天 · " + shortDate(state.selected),
    at: [LEFT, 292], size: 11, fill: "$muted"
  });
  var markedNow = isMarked(entryAt(state.entries, state.selected));
  nodes.push({ rect: [LEFT, 300, 150, 28], r: 6, fill: "$bg", stroke: "$track", width: 1 });
  nodes.push({ rect: [170, 300, 66, 28], r: 6, fill: "$accent", hit: { action: "save" } });
  nodes.push({ text: "记下", at: [203, 319], size: 12, align: "center", fill: "$bg" });
  nodes.push({ rect: [240, 300, 66, 28], r: 6, fill: "$track", hit: { action: "toggle" } });
  nodes.push({ text: markedNow ? "取消" : "标记", at: [273, 319], size: 12, align: "center", fill: "$text" });
  nodes.push({ rect: [310, 300, 66, 28], r: 6, fill: "$track", hit: { action: "delete" } });
  nodes.push({ text: "删除", at: [343, 319], size: 12, align: "center", fill: "$text" });

  return { height: CANVAS_H, nodes: nodes };
}

function refresh(input) {
  try {
    var state = compute(input || {});
    var noteField = { key: "note", label: "当天小事", value: state.editValue, max: MAX_NOTE };
    var markedNow = isMarked(entryAt(state.entries, state.selected));
    var status = {
      state: "idle",
      label: "月历小记",
      summary: state.problem || (state.note ? state.note : "本月已标记 " + state.monthCount + " 天"),
      fields: [noteField],
      actions: [
        { id: "save", label: "记下" },
        { id: "toggle", label: markedNow ? "取消" : "标记" },
        { id: "delete", label: "删除" }
      ]
    };
    var out = {
      status: status,
      canvas: buildCanvas(state),
      storage: {
        view: dayKey(state.firstIdx),
        selected: dayKey(state.selected),
        entries: state.entries
      }
    };
    if (String(state.settings.pin) === "true") {
      out.pinned = { text: "月历", value: state.monthCount + " 天", icon: "calendar" };
    }
    return out;
  } catch (error) {
    return {
      status: { state: "idle", label: "月历小记", summary: "出错了，点一下重试" },
      storage: {}
    };
  }
}

function action(input) {
  return refresh(input);
}
