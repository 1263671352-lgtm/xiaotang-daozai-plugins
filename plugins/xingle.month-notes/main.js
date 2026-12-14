// 月历小记 · 岛仔插件（api 1 / js）
// 在状态详情画出当月日历，点日期即可标记，选中后写备注；标记与备注保存在插件私有存储。
// refresh 每次从头运行，跨次保留的内容只放在返回的 storage 里。

var MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
var WEEK = ["一", "二", "三", "四", "五", "六", "日"];
var LEFT = 16;
var CELL_W = 49;
var CELL_GAP = 2;
var ROW_H = 30;
var ROW_GAP = 2;
var GRID_TOP = 62;
var CANVAS_H = 360;
var EMOJIS = ["😀", "😊", "😩", "😎", "♥", "👍", "👎", "💔"];
var EMOJI_COLORS = ["#EBC253", "#EF9A4F", "#A07CD4", "#D9A441", "#E26663", "#6398E5", "#E8A94A", "#E05263"];
var EMOJI_NAMES = ["开心", "微笑", "疲惫", "墨镜", "爱心", "点赞", "踩", "心碎"];
var MAX_NOTE = 200;
var MAX_ENTRIES = 400;
var MAX_STORAGE_BYTES = 256 * 1024;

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
// 计算字符串的 UTF-8 字节数，用于写入前核对宿主 256 KiB 私有存储上限
function utf8Bytes(text) {
  var bytes = 0;
  var chars = Array.from(text);
  for (var i = 0; i < chars.length; i++) {
    var cp = chars[i].codePointAt(0);
    if (cp < 0x80) bytes += 1;
    else if (cp < 0x800) bytes += 2;
    else if (cp < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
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
    var emoji = -1;
    if (typeof item.e === "number" && item.e >= 0 && item.e < EMOJIS.length && Math.floor(item.e) === item.e) emoji = item.e;
    if (!note && !mark && emoji < 0) continue;
    out[idx] = { n: note, m: mark, e: emoji };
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
// 已标记只看手动标记位 m：备注 n 与表情 e 是独立状态，不能让按钮/统计把「记下」当成「标记」
function isMarked(entry) {
  return !!entry && entry.m === true;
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
  // 卡片关闭标志：点关闭入口后收起，跨次保留；换日期/切月/记下时自动重新展开
  var cardClosed = saved.card_closed === "1" || saved.card_closed === true;
  if (id === "close_card") cardClosed = true;
  // 写入前快照：容量不足时回滚到操作前的记录，保证不静默裁掉已有数据
  var entriesBefore = {};
  for (var bk in entries) {
    if (Object.prototype.hasOwnProperty.call(entries, bk)) entriesBefore[bk] = entries[bk];
  }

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
    var oldEmoji = old ? old.e : -1;
    if (text) {
      // 记下只写备注，保留原有标记状态，避免与手动标记混淆
      entries[key] = { n: text, m: old ? (old.m === true || old.m === 1) : false, e: oldEmoji };
      savedNote = text;
    } else if (old && (old.m || oldEmoji >= 0)) {
      entries[key] = { n: "", m: old.m === true || old.m === 1, e: oldEmoji };
    } else if (old) {
      delete entries[key];
    } else {
      problem = "空备注";
    }
  } else if (id === "toggle") {
    var current = entryAt(entries, selected);
    var curEmoji = current ? current.e : -1;
    if (current && current.m) {
      if (current.n || curEmoji >= 0) entries[String(selected)] = { n: current.n, m: false, e: curEmoji };
      else delete entries[String(selected)];
    } else {
      entries[String(selected)] = { n: current ? current.n : "", m: true, e: curEmoji };
    }
  } else if (id === "delete") {
    // 只删除「记下的内容」，表情与正常标记属于独立状态，删除时原样保留
    var delEntry = entryAt(entries, selected);
    var delMark = !!delEntry && (delEntry.m === true || delEntry.m === 1);
    var delEmoji = delEntry && delEntry.e >= 0 && delEntry.e < EMOJIS.length ? delEntry.e : -1;
    if (!delEntry) problem = "这天没有记录";
    else if (!delEntry.n) problem = "这天没有记下内容";
    else if (delMark || delEmoji >= 0) entries[String(selected)] = { n: "", m: delMark, e: delEmoji };
    else delete entries[String(selected)];
  } else {
    var emojiMatch = /^emoji_(\d+)$/.exec(id);
    if (emojiMatch) {
      var emojiIndex = toInt(emojiMatch[1], -1);
      if (emojiIndex >= 0 && emojiIndex < EMOJIS.length) {
        var currentEmoji = entryAt(entries, selected);
        var sameEmoji = currentEmoji && currentEmoji.e === emojiIndex;
        if (sameEmoji) {
          // 再次点同一表情：只清图标，保留原有备注与正常标记；若全空则整条删除
          var remainNote = currentEmoji.n || "";
          var remainMark = currentEmoji.m === true || currentEmoji.m === 1;
          if (remainNote || remainMark) entries[String(selected)] = { n: remainNote, m: remainMark, e: -1 };
          else delete entries[String(selected)];
          problem = "已取消表情";
        } else {
          // 贴到当前选中日期左上角：只加表情，不改变备注与正常标记
          var baseMark = currentEmoji && (currentEmoji.m === true || currentEmoji.m === 1);
          entries[String(selected)] = { n: currentEmoji ? currentEmoji.n : "", m: !!baseMark, e: emojiIndex };
        }
      }
    } else {
      var dayMatch = /^day_(\d{1,6})$/.exec(id);
      if (dayMatch) {
        var picked = toInt(dayMatch[1], -1);
        var dayDate = civilFromDays(picked);
        if (picked >= 0 && picked >= firstIdx && picked < firstIdx + span && dayDate.y === viewYear && dayDate.m === viewMonth) {
          if (picked === selected) cardClosed = !cardClosed; // 再点当前日期：开/关切换（收起后可再次点开）
          else { selected = picked; cardClosed = false; }    // 换一天：重新展开
        }
      }
    }
  }

  // 切月 / 回今天 / 记下新内容时恢复卡片的常显状态
  if (id === "prev" || id === "next" || id === "today" || id === "save") cardClosed = false;

  // 容量核对：用最终要落盘的数据同时核对条数与 UTF-8 字节数；写不下时回滚并明确提示，
  // 保留原有记录与当前输入，绝不静默裁掉数据。
  var capacityMsg = "";
  var writesEntries = id === "save" || id === "toggle" || id === "delete" || /^emoji_\d+$/.test(id);
  if (writesEntries) {
    var entryCount = 0;
    for (var ck in entries) {
      if (Object.prototype.hasOwnProperty.call(entries, ck)) entryCount++;
    }
    var finalPayload = { view: dayKey(firstIdx), selected: dayKey(selected), entries: entries, card_closed: cardClosed ? "1" : "0" };
    var finalBytes = utf8Bytes(JSON.stringify(finalPayload));
    if (entryCount > MAX_ENTRIES) {
      capacityMsg = "容量已满（最多 " + MAX_ENTRIES + " 天），请先删除旧记录再保存";
    } else if (finalBytes > MAX_STORAGE_BYTES) {
      capacityMsg = "存储空间已满，请缩短备注或删除部分记录后再保存";
    }
    if (capacityMsg) {
      entries = entriesBefore;
      problem = capacityMsg;
      savedNote = "";
    }
  }

  var monthCount = 0;
  for (var ekey in entries) {
    if (!Object.prototype.hasOwnProperty.call(entries, ekey)) continue;
    var idx = toInt(ekey, -1);
    if (idx >= firstIdx && idx < firstIdx + span && isMarked(entries[ekey])) monthCount++;
  }
  var selectedEntry = entryAt(entries, selected);
  var note = selectedEntry ? selectedEntry.n : "";
  var selectedEmoji = !!selectedEntry && selectedEntry.e >= 0 && selectedEntry.e < EMOJIS.length;
  var editValue = capacityMsg ? (id === "save" ? cleanText(form.note) : note) : (id === "save" && savedNote ? savedNote : note);

  return {
    viewYear: viewYear, viewMonth: viewMonth, firstIdx: firstIdx, span: span,
    selected: selected, entries: entries, monthCount: monthCount,
    note: note, editValue: editValue, problem: problem, capacityProblem: capacityMsg,
    nowIdx: nowIdx, settings: settings, actionId: id,
    // 只贴表情（无备注）的日期也要弹卡片：悬停气泡会把表情名截成「微…」，由卡片完整承载
    showCard: (!!note || selectedEmoji || !!(selectedEntry && selectedEntry.m === true)) && !cardClosed,
    cardClosed: cardClosed
  };
}

// 悬浮提示只给短状态（已标记 / 表情名），与「已标记」一样鼠标移过去直接显示。
// 已记下的日期不在上方重复内容，完整备注交给下方浮出的卡片。
// 宿主提示气泡按文本长度估宽：两字表情名会被截成「微…」，只有表情时补足到四字即可完整显示。
function hoverHint(entry) {
  if (!entry || entry.n) return null;
  var bits = [];
  if (entry.m === true) bits.push("已标记");
  if (entry.e >= 0 && entry.e < EMOJIS.length) {
    bits.push(bits.length ? EMOJI_NAMES[entry.e] : "今日 " + EMOJI_NAMES[entry.e]);
  }
  if (!bits.length) return null;
  return { hint: bits.join("·") };
}

// 卡片定位：靠边的列把卡片整体放到该列左侧或右侧（取空间较大一侧，与日期格留 2px 水平间隙）；
// 中间几列左右都太窄，改放到当前日期所在行的下方（下方不够则上方），保持全宽 355。
// 最后一行下方已没有足够空间，所有列一律改为左右避让，不压缩卡片高度也不放到上方。
// 这样「当天的日期」始终完整可见，卡片也不会被挤成矮条。
function cardPlacement(state, offset) {
  var CARD_TOP = 140;
  var CARD_H = 148;
  var CARD_W = 355;
  var CANVAS_RIGHT = 379;
  var CARD_BOTTOM = 296;
  var SIDE_MIN_W = 240;
  var d = clamp(state.selected - state.firstIdx + 1, 1, state.span);
  var col = (offset + d - 1) % 7;
  var row = Math.floor((offset + d - 1) / 7);
  var lastRow = Math.floor((offset + state.span - 1) / 7);
  var cellX = LEFT + col * (CELL_W + CELL_GAP);
  var cellY = GRID_TOP + row * (ROW_H + ROW_GAP);
  var leftW = cellX - 2 - LEFT;
  var rightX = cellX + CELL_W + 2;
  var rightW = CANVAS_RIGHT - rightX;
  var sideW = Math.max(leftW, rightW);
  if (row >= lastRow || sideW >= SIDE_MIN_W) {
    var useRight = rightW >= leftW;
    return { x: useRight ? rightX : LEFT, w: sideW, top: CARD_TOP, h: CARD_H, mode: "side" };
  }
  // 中间列：垂直避让，优先放在该行下方；下方空间不足以容纳可读卡片时放到上方
  var belowTop = cellY + ROW_H + 2;
  var belowSpace = CARD_BOTTOM - belowTop;
  var aboveSpace = (cellY - 2) - GRID_TOP;
  if (belowSpace >= 74) {
    var belowH = Math.min(CARD_H, belowSpace);
    return { x: LEFT, w: CARD_W, top: belowTop, h: belowH, mode: "below" };
  }
  var aboveH = Math.min(CARD_H, Math.max(74, aboveSpace));
  return { x: LEFT, w: CARD_W, top: cellY - 2 - aboveH, h: aboveH, mode: "above" };
}

function buildCanvas(state) {
  var nodes = [];
  nodes.push({ rect: [0, 0, 387, CANVAS_H], r: 12, fill: "$card" });

  // 月份导航
  nodes.push({ rect: [LEFT, 8, 26, 24], r: 6, fill: "$track", hit: { action: "prev" } });
  nodes.push({ text: "‹", at: [LEFT + 13, 25], size: 17, align: "center", fill: "$text" });
  nodes.push({ rect: [347, 8, 26, 24], r: 6, fill: "$track", hit: { action: "next" } });
  nodes.push({ text: "›", at: [360, 25], size: 17, align: "center", fill: "$text" });
  nodes.push({ text: monthLabel(state.firstIdx), at: [193.5, 26], size: 14, weight: 700, align: "center", fill: "$text" });
  nodes.push({ rect: [268, 8, 44, 24], r: 6, fill: "$track", hit: { action: "today" } });
  nodes.push({ text: "今天", at: [290, 25], size: 12, align: "center", fill: "$text" });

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
    // 悬浮提示：已标记 / 表情名直接显示；已记下的日期不显示上方文字
    var hovered = entryAt(state.entries, idx);
    var hint = hoverHint(hovered);
    if (hint) cell.hover = hint;
    nodes.push(cell);
    // 表情贴在日期格左上角：只加表情，保留当天备注与原有标记状态
    // 上移并略缩小，避开日期数字与格底，避免单色 emoji 字形被裁成半个圆
    if (hovered && hovered.e >= 0 && hovered.e < EMOJIS.length) {
      nodes.push({
        text: EMOJIS[hovered.e],
        at: [x + 12, y + 11],
        size: 12,
        align: "center",
        fill: EMOJI_COLORS[hovered.e]
      });
    }
    nodes.push({
      text: String(d),
      at: [x + CELL_W / 2, y + 22],
      size: 13,
      align: "center",
      fill: chosen ? "$bg" : marked ? "$accent" : "$text"
    });
    // 两个标记点：记下的小事放左下角，手动标记放右下角，互不混淆
    if (hovered && hovered.n) {
      nodes.push({
        circle: [x + 12, y + 27, 2],
        fill: chosen ? "$bg" : "$accent"
      });
    }
    if (hovered && hovered.m) {
      nodes.push({
        circle: [x + CELL_W - 12, y + 27, 2],
        fill: chosen ? "$bg" : "$accent"
      });
    }
  }

  // 快捷表情行：放在日历底部与输入框之间的正中，行数变化也不会挤到统计区
  var rowCount = Math.ceil((offset + state.span) / 7);
  var gridBottom = GRID_TOP + rowCount * (ROW_H + ROW_GAP) - ROW_GAP;
  var inputTop = 308;
  var emojiTop = Math.round((gridBottom + inputTop) / 2 - 15);
  if (emojiTop > 258) emojiTop = 258;
  var emojiW = 44;
  var emojiGap = 0;
  var emojiStart = LEFT;
  for (var ei = 0; ei < EMOJIS.length; ei++) {
    var ex = emojiStart + ei * (emojiW + emojiGap);
    nodes.push({ rect: [ex, emojiTop, emojiW, 30], r: 6, fill: "$track", hit: { action: "emoji_" + ei } });
    nodes.push({ text: EMOJIS[ei], at: [ex + emojiW / 2, emojiTop + 13], size: 15, align: "center", fill: EMOJI_COLORS[ei] });
    nodes.push({ text: EMOJI_NAMES[ei], at: [ex + emojiW / 2, emojiTop + 27], size: 10, align: "center", fill: "$muted" });
  }

  // 备注区
  nodes.push({
    text: state.viewMonth + " 月已标记 " + state.monthCount + " 天",
    at: [LEFT, 301], size: 12, fill: "#D6A183"
  });
  nodes.push({
    text: shortDate(state.selected),
    at: [371, 301], size: 12, weight: 700, align: "right", fill: "$accent"
  });
  var markedNow = isMarked(entryAt(state.entries, state.selected));
  nodes.push({ rect: [LEFT, 308, 180, 36], r: 7, fill: "$bg", stroke: "$track", width: 1 });
  nodes.push({ rect: [200, 308, 56, 36], r: 7, fill: "$accent", hit: { action: "save" } });
  nodes.push({ text: "记下", at: [228, 331], size: 12, align: "center", fill: "$bg" });
  nodes.push({ rect: [260, 308, 56, 36], r: 7, fill: "$track", hit: { action: "toggle" } });
  nodes.push({ text: markedNow ? "取消" : "标记", at: [288, 331], size: 12, align: "center", fill: "$text" });
  nodes.push({ rect: [320, 308, 56, 36], r: 7, fill: "$track", hit: { action: "delete" } });
  nodes.push({ text: "删除", at: [348, 331], size: 12, align: "center", fill: "$text" });
  // 拒绝保存的原因直接画在输入框下方：布局只有自绘画布，status.summary 用户看不到
  if (state.capacityProblem) {
    nodes.push({
      text: state.capacityProblem,
      at: [LEFT, 356], size: 11, fill: "#E26663", max_width: 355
    });
  }

  // 当天小事卡片：已记下、只贴表情或只标记时都直接在日历上浮出，不用点击日期；
  // 悬停气泡会把表情名截成「微…」，完整状态由卡片状态行与正文承载
  // 右上角「× 收起」可关闭；再点当前日期则开/关切换，收起后仍能点开。正文不设 hit，点按可穿透到日期格
  // 正文完整画进带 clip 的纵向滚动分组，卡片内可滚动查看全文，不再截断加省略号
  // 靠边列左右避让、中间列上下避让，卡片与「当天的日期」格始终不相交，中间列仍保持全宽
  var pvCard = cardPlacement(state, offset);
  var pvX = pvCard.x;
  var pvW = pvCard.w;
  var pvTop = pvCard.top;
  var pvH = pvCard.h;
  var pvPad = 16;
  var pvInner = pvW - pvPad * 2;
  var pvPerLine = Math.max(8, Math.floor(pvInner / 12));
  if (state.showCard) {
    var pvEntry = entryAt(state.entries, state.selected);
    var pvChars = pvEntry ? Array.from(pvEntry.n || "") : [];
    var pvBits = [];
    if (pvEntry && pvEntry.m === true) pvBits.push("已标记");
    if (pvEntry && pvEntry.e >= 0 && pvEntry.e < EMOJIS.length) pvBits.push(EMOJI_NAMES[pvEntry.e]);
    if (pvChars.length) pvBits.push("共 " + pvChars.length + " 字");

    nodes.push({ rect: [pvX, pvTop, pvW, pvH], r: 10, fill: "$card", shadow: "lg" });
    nodes.push({ text: shortDate(state.selected) + " · 当天小事", at: [pvX + pvPad, pvTop + 26], size: pvW >= 260 ? 13 : 11, weight: 700, fill: "$text", max_width: pvInner });
    nodes.push({ rect: [pvX + pvW - 61, pvTop + 6, 55, 24], r: 6, fill: "$track", hit: { action: "close_card" } });
    nodes.push({ text: "× 收起", at: [pvX + pvW - 33.5, pvTop + 22], size: 11, align: "center", fill: "$muted" });

    var pvClip = [pvX + pvPad, pvTop + 56, pvInner, pvH - 64];
    var pvLineH = 20;
    var pvLines = [];
    var pvRest = pvChars.slice();
    while (pvRest.length) {
      pvLines.push(pvRest.slice(0, pvPerLine).join(""));
      pvRest = pvRest.slice(pvPerLine);
    }
    // 只贴表情或只标记的日期没有备注正文，补一行完整说明，避免出现空卡片
    if (!pvLines.length) {
      if (pvEntry && pvEntry.e >= 0 && pvEntry.e < EMOJIS.length) {
        pvLines = ["这天贴了「" + EMOJI_NAMES[pvEntry.e] + "」表情"];
      } else if (pvEntry && pvEntry.m === true) {
        pvLines = ["这天已标记，还没记下小事"];
      } else {
        pvLines = ["暂无小事"];
      }
    }
    var pvContentH = pvLines.length * pvLineH + 12;
    var pvScrollable = pvContentH > pvClip[3];
    nodes.push({ text: pvBits.join(" · "), at: [pvX + pvPad, pvTop + 45], size: 11, fill: "#D6A183", max_width: pvInner });
    var pvBody = [];
    for (var pli = 0; pli < pvLines.length; pli++) {
      pvBody.push({ text: pvLines[pli], at: [pvX + pvPad, pvTop + 68 + pli * pvLineH], size: 12, fill: "$text", max_width: pvInner });
    }
    var pvGroup = { id: "note-card-body-" + state.selected, group: pvBody, clip: pvClip };
    if (pvScrollable) pvGroup.scroll = { axis: "y", content: pvContentH };
    nodes.push(pvGroup);
  }

  return { height: CANVAS_H, nodes: nodes };
}

function refresh(input) {
  var safeInput = input && typeof input === "object" ? input : {};
  // 异常时原样返回传入的存储，避免空对象覆盖旧记录
  var savedStorage = safeInput.storage && typeof safeInput.storage === "object" ? safeInput.storage : {};
  try {
    var state = compute(safeInput);
    var noteField = { key: "note", label: "当天小事", value: state.editValue, max: MAX_NOTE };
    var markedNow = isMarked(entryAt(state.entries, state.selected));
    var status = {
      state: "idle",
      label: "月历小记",
      summary: state.problem || ("本月已标记 " + state.monthCount + " 天"),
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
        entries: state.entries,
        card_closed: state.cardClosed ? "1" : "0"
      }
    };
    var pinned = buildPinned(state);
    if (pinned) out.pinned = pinned;
    return out;
  } catch (error) {
    return {
      status: { state: "idle", label: "月历小记", summary: "出错了，点一下重试" },
      storage: savedStorage
    };
  }
}

function buildPinned(state) {
  var settings = state.settings || {};
  var wantCount = String(settings.pin) === "true";
  var wantNote = String(settings.pin_note) === "true";
  var wantEmoji = String(settings.pin_emoji) === "true";
  if (!wantCount && !wantNote && !wantEmoji) return null;

  var todayEntry = entryAt(state.entries, state.nowIdx);
  var pieces = [];
  if (wantEmoji && todayEntry && todayEntry.e >= 0 && todayEntry.e < EMOJIS.length) {
    pieces.push(EMOJIS[todayEntry.e]);
  }
  if (wantNote && todayEntry && todayEntry.n) {
    pieces.push(todayEntry.n);
  }
  if (wantCount) {
    pieces.push("本月 " + state.monthCount + " 天");
  }
  var value = pieces.join(" ");
  var chars = Array.from(value);
  if (chars.length > 24) value = chars.slice(0, 23).join("") + "…";
  if (!value) value = "今天暂无记录";
  return { text: "月历", value: value, icon: "calendar" };
}

function action(input) {
  return refresh(input);
}
