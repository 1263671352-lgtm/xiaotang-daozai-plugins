// 每日打卡 · 岛仔插件（api 1 / js）
//
// 一个插件装两种记录，顶部两个 tab 切换，两套数据各存一份、互不干扰：
//   · 拉屎   —— 单位「次」，越多越好，达标线是「每天目标次数」
//   · 点烟   —— 单位「根」，越少越好，上限是「每天上限几根」，超了才扎眼
//
// refresh 每次从头运行，跨次保留的内容只放在返回的 storage 里。

const MIN_MS = 60000;
const DUP_MS = 10 * 1000;      // 十秒内重复点击算手滑，不入库
const UNDO_MS = 10 * MIN_MS;   // 十分钟内可以撤销最后一笔
const MAX_LOGS = 1500;         // 每种习惯各自上限（400 天里每天 3.75 次也存得下）
const KEEP_DAYS = 400;         // 记录只留最近 400 天
const CHIP_PAGE = 10;          // 详情页一页 10 条，看和改都靠翻页，不截断

// 版面：画布宽 387，原点在标题行下方的内容区左上角
const PAD = 16;
const RIGHT = 371;
const INNER = RIGHT - PAD;     // 355
const BASE = 186;              // 图表基线
const PLOT_H = 86;             // 打满目标那天，柱子满高
const HEIGHT = 320;

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

// 两种习惯各自的文案、配色、口径
const KINDS = {
    poop: {
        key: "poop",
        label: "拉屎",
        unit: "次",
        verb: "今天打个卡",
        verbMore: "再记一次",
        hintAdd: "记下这一次",
        rule: "goal",                 // 达到目标算「达标」
        accent: "#B5793F",
        deep: "#8C5727",
        soft: "#E8A33D",
        warn: "#B5793F",
        chipLabel: "每一次",
        none: "这天未记录",
        noneHint: "未记录"
    },
    smoke: {
        key: "smoke",
        label: "点烟",
        unit: "根",
        verb: "燃一根",
        verbMore: "再燃一根",
        hintAdd: "记一根，如实就好",
        rule: "cap",                  // 超过上限算「超标」
        accent: "#3F8F6B",
        deep: "#2E6E51",
        soft: "#7FB79C",
        warn: "#D97742",
        tagline: "希望你的数据每一天都在下降",
        chipLabel: "每一根",
        none: "这天未记录",
        noneHint: "未记录"
    }
};

const TAB_ORDER = ["poop", "smoke"];

function toInt(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
}

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function round1(value) {
    return Math.round(value * 10) / 10;
}

// 本机日序：0 = 1970-01-01（周四）。先换成本地分钟再按整日取整，跨时区不串天。
function dayOf(ms, offsetMin) {
    return Math.floor((Math.floor(ms / MIN_MS) + offsetMin) / 1440);
}

function dayStart(idx, offsetMin) {
    return (idx * 1440 - offsetMin) * MIN_MS;
}

// 日序 → 公历（Howard Hinnant 整数算法，不依赖 Date 的时区实现）
function civilFromDays(z) {
    const shifted = z + 719468;
    const era = Math.floor(shifted / 146097);
    const doe = shifted - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const month = mp + (mp < 10 ? 3 : -9);
    return { y: yoe + era * 400 + (month <= 2 ? 1 : 0), m: month, d: day };
}

function daysFromCivil(year, month, day) {
    const y = year - (month <= 2 ? 1 : 0);
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}

function parseDay(text) {
    if (typeof text !== "string") return null;
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
    if (!match) return null;
    const year = toInt(match[1], 0);
    const month = toInt(match[2], 0);
    const day = toInt(match[3], 0);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return daysFromCivil(year, month, day);
}

function clockOf(ms, offsetMin) {
    const minute = ((Math.floor(ms / MIN_MS) + offsetMin) % 1440 + 1440) % 1440;
    return pad2(Math.floor(minute / 60)) + ":" + pad2(minute % 60);
}

function monthDay(idx) {
    const date = civilFromDays(idx);
    return date.m + "/" + date.d;
}

// 「今天 09:12」「昨天 21:40」「11/27 08:15」
function fullWhen(ms, nowMs, offsetMin) {
    const idx = dayOf(ms, offsetMin);
    const todayIdx = dayOf(nowMs, offsetMin);
    const clock = clockOf(ms, offsetMin);
    if (idx === todayIdx) return "今天 " + clock;
    if (idx === todayIdx - 1) return "昨天 " + clock;
    return monthDay(idx) + " " + clock;
}

// 统计格里「上次」那一格：够短，不撑破格子
function lastLabel(ms, todayIdx, offsetMin, empty) {
    if (!ms) return empty;
    const idx = dayOf(ms, offsetMin);
    if (idx === todayIdx) return clockOf(ms, offsetMin);
    if (idx === todayIdx - 1) return "昨天";
    if (idx === todayIdx - 2) return "前天";
    return monthDay(idx);
}

function unitsOf(text) {
    return [...text].reduce((sum, ch) => sum + (/[0-9]/.test(ch) ? 0.62 : 1), 0);
}

function fitSize(text, width, preferred, least) {
    return clamp(Math.floor(width / Math.max(1, unitsOf(text))), least || 8, preferred);
}

function dateHint(idx) {
    return monthDay(idx) + " 周" + WEEKDAY[(idx + 4) % 7];
}

// 数量配刻度：「3/10 次」；刻度只有 1 时省掉分母
function countText(count, scale, unit) {
    return scale > 1 ? count + "/" + scale + " " + unit : count + " " + unit;
}

// 脏数据挡在门外：非数字、非正的扔掉。
// 「落在未来」的不扔——系统时间被往回调时，已经记下的会突然变成未来，
// 那是用户的真实记录，只能暂时不算进统计，不能刷新一次就抹掉。
function cleanLogs(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
        const ms = Number(item);
        if (!Number.isFinite(ms) || ms <= 0) continue;
        out.push(Math.trunc(ms));
    }
    out.sort((a, b) => a - b);
    return out;
}

function computeState(input) {
    const settings = input.settings || {};
    const saved = input.storage || {};
    const offsetMin = input.tz && Number.isFinite(input.tz.offset_minutes)
        ? Math.trunc(input.tz.offset_minutes) : 480;

    // 输入缺 now 时用 today 兜底，方便只填日期的试跑
    let nowMs = toInt(input.now, 0);
    const todayFromSetting = parseDay(input.today);
    if (!(nowMs > 0)) {
        nowMs = todayFromSetting === null ? 0 : dayStart(todayFromSetting, offsetMin) + 12 * 3600000;
    }
    const todayIdx = dayOf(nowMs, offsetMin);
    const nowSec = Math.floor(nowMs / 1000);

    const rawName = typeof settings.name === "string" ? settings.name.replace(/[\x00-\x1f\x7f]/g, "").trim() : "";
    const name = rawName ? [...rawName].slice(0, 8).join("") : "";
    // 常驻默认关闭：这两本账比较私密，得用户自己去设置里打开
    const showPinned = String(settings.pinned === undefined ? "false" : settings.pinned) === "true";
    const startIdx = parseDay(settings.start_date);

    const actionId = (input.action && input.action.id) || "";

    // —— 顶部 tab：点哪个看哪个，切过去就把焦点清掉（两套数据不串） ——
    let tab = saved.tab === "smoke" ? "smoke" : "poop";
    if (actionId === "tab_poop") tab = "poop";
    else if (actionId === "tab_smoke") tab = "smoke";
    const switched = actionId === "tab_poop" || actionId === "tab_smoke";
    const kind = KINDS[tab];

    // 口径跟着 tab 走：拉屎看目标，点烟看上限
    const scale = tab === "poop"
        ? clamp(toInt(settings.poop_goal, 2), 1, 20)
        : clamp(toInt(settings.smoke_cap, 10), 1, 60);

    // 视图：点过药丸就用药丸的，否则沿用上次存的
    // 周视图按自然周排（周一到周日），「上周」单独一个窗口——不然补到上周的记录永远看不见
    const savedView = saved.view === "month" || saved.view === "last" ? saved.view : "week";
    let view = savedView;
    if (actionId === "view_week") view = "week";
    else if (actionId === "view_last") view = "last";
    else if (actionId === "view_month") view = "month";
    const span = view === "month" ? 30 : 7;

    // —— 两套记录各自独立 ——
    let poop = cleanLogs(saved.poop);
    let smoke = cleanLogs(saved.smoke);
    let logs = tab === "poop" ? poop : smoke;

    // 落在未来 = 系统时钟被往回调过。这类记录留在账本里，只是不计入统计
    const later = ms => nowMs > 0 && ms > nowMs;
    const upto = () => logs.filter(ms => !later(ms));

    let checked = 0;
    let removed = 0;
    let problem = "";

    // 打卡：一天能记多次，只挡十秒内的手滑重复
    if (actionId === "checkin" && nowMs > 0) {
        const past = upto();
        const last = past.length ? past[past.length - 1] : 0;
        // 最后一笔在未来说明时钟倒退过，这时不该判成「刚记过」而挡掉打卡
        if (last && nowMs - last < DUP_MS) problem = "dup";
        else {
            logs.push(nowMs);
            checked = nowMs;
        }
    } else if (actionId === "undo") {
        const past = upto();
        const last = past.length ? past[past.length - 1] : 0;
        if (!last) problem = "empty";
        else if (nowMs - last > UNDO_MS) problem = "too_old";
        else {
            const at = logs.indexOf(last);
            if (at >= 0) {
                logs.splice(at, 1);
                removed = last;
            } else problem = "empty";
        }
    }

    // —— 详情页：focus 是正在看的那一天，null 表示看图表 ——
    // 周视图固定在本周一 → 本周日，和底下的日期列表对得上；「上周」是同一个框往前挪一周
    const mondayIdx = todayIdx - (((todayIdx + 3) % 7 + 7) % 7);
    const firstIdx = view === "month" ? todayIdx - span + 1 : mondayIdx - (view === "last" ? 7 : 0);
    // 窗口的最后一天：本周只算到今天，上周整周都过去了
    const lastIdx = view === "month" ? todayIdx : Math.min(firstIdx + 6, todayIdx);

    // 能往前翻到哪天：窗口开头、有记录的最早那天、至少 30 天前，取最早的一个。
    // 只夹在本周里的话，上周补的记录就再也点不开了
    let earliestLog = todayIdx;
    for (const ms of logs) {
        const idx = dayOf(ms, offsetMin);
        if (idx < earliestLog) earliestLog = idx;
    }
    const oldestFocus = Math.max(
        Math.min(firstIdx, earliestLog, todayIdx - 30),
        todayIdx - KEEP_DAYS + 1
    );
    let focus = Number.isFinite(saved.focus) ? Math.trunc(saved.focus) : null;
    if (switched) focus = null;
    // 柱子点击传列号，重算日期，避免把超长日期数字塞进动作 ID
    const colMatch = /^col_(\d{1,2})$/.exec(actionId);
    if (colMatch) focus = firstIdx + toInt(colMatch[1], 0);
    else if (actionId === "history") focus = todayIdx;
    else if (actionId === "close") focus = null;

    if (focus !== null) {
        if (actionId === "day_prev") focus -= 1;
        else if (actionId === "day_next") focus += 1;
        else if (actionId === "week_prev") focus -= 7;
        else if (actionId === "week_next") focus += 7;
        focus = clamp(focus, oldestFocus, todayIdx);
    }

    // —— 二级页的编辑：改时间、补一条、删一条。改的是当前 tab 这本账 ——
    let editing = saved.editing === true;
    let sel = Number.isFinite(saved.sel) ? Math.trunc(saved.sel) : -1;
    if (actionId === "edit_on") { editing = true; sel = -1; }
    else if (actionId === "edit_off" || actionId === "close" || switched) { editing = false; sel = -1; }
    if (focus === null) { editing = false; sel = -1; }

    // 一天可能记了十几条，一页放不下就分页：第 11 条也得能选中、能删
    let page = Number.isFinite(saved.page) ? Math.max(0, Math.trunc(saved.page)) : 0;
    if (actionId === "page_prev") page -= 1;
    else if (actionId === "page_next") page += 1;
    // 换了一天/一周才回到第一页；进出编辑态不动页码，看到第 2 页就还在第 2 页
    if (/^col_\d+$/.test(actionId) || actionId === "history" || actionId === "close"
        || actionId === "day_prev" || actionId === "day_next" || switched
        || actionId === "week_prev" || actionId === "week_next") page = 0;

    let touched = false;
    if (editing && nowMs > 0) {
        const dayTimes = () => logs.filter(ms => dayOf(ms, offsetMin) === focus);
        const pick = /^pick_(\d{1,3})$/.exec(actionId);
        const drop = /^del_(\d{1,3})$/.exec(actionId);
        const times = dayTimes();
        // 一条记录只允许待在它自己那天里，也不能落到未来。
        // 下界就是当天 00:00 —— 别写成 00:01，否则凌晨刚过几秒补的那条会被推到未来
        const loEdge = dayStart(focus, offsetMin);
        const lastMinute = dayStart(focus + 1, offsetMin) - MIN_MS;
        const hiEdge = focus === todayIdx ? Math.max(loEdge, Math.min(nowMs, lastMinute)) : lastMinute;
        // 改完重新排序，选中项跟着那条记录走，别让它跑偏；翻到它所在的那一页
        const reselect = ms => {
            logs.sort((a, b) => a - b);
            const at = dayTimes().indexOf(ms);
            sel = at >= 0 ? at : -1;
            if (at >= 0) page = Math.floor(at / CHIP_PAGE);
        };

        if (pick) {
            const index = toInt(pick[1], -1);
            sel = index >= 0 && index < times.length ? index : -1;
        } else if (drop) {
            const index = toInt(drop[1], -1);
            if (index >= 0 && index < times.length) {
                const at = logs.indexOf(times[index]);
                if (at >= 0) { logs.splice(at, 1); touched = true; }
            }
            sel = -1;
        } else if (actionId === "add_here") {
            // 新的一条默认接在这天最后一笔之后一小时；空的一天就落在中午
            const seed = times.length
                ? times[times.length - 1] + 3600000
                : dayStart(focus, offsetMin) + 12 * 3600000;
            const ms = Math.trunc(clamp(seed, loEdge, hiEdge));
            logs.push(ms);
            touched = true;
            reselect(ms);
        } else {
            const step = actionId === "shift_back_h" ? -60 * MIN_MS
                : actionId === "shift_fwd_h" ? 60 * MIN_MS
                    : actionId === "shift_back" ? -5 * MIN_MS
                        : actionId === "shift_fwd" ? 5 * MIN_MS : 0;
            if (step && sel >= 0 && sel < times.length) {
                const at = logs.indexOf(times[sel]);
                if (at >= 0) {
                    const next = Math.trunc(clamp(times[sel] + step, loEdge, hiEdge));
                    logs.splice(at, 1);
                    logs.push(next);
                    touched = true;
                    reselect(next);
                }
            }
        }
    }

    // 只留最近 400 天，再有条数上限，存储不会越用越胖
    const cutoff = dayStart(todayIdx - KEEP_DAYS, offsetMin);
    logs = logs.filter(ms => ms >= cutoff);
    if (touched) logs.sort((a, b) => a - b);
    if (logs.length > MAX_LOGS) logs = logs.slice(logs.length - MAX_LOGS);

    // 删掉几条之后页数会变少，把页码和选中项收回到有效范围
    if (focus !== null) {
        const dayTotal = logs.filter(ms => dayOf(ms, offsetMin) === focus).length;
        page = clamp(page, 0, Math.max(0, Math.ceil(dayTotal / CHIP_PAGE) - 1));
        if (sel >= dayTotal) sel = -1;
    }

    // —— 按天归并：次数、第一次、最后一次、全部时间点（编辑之后才算，才会跟着变） ——
    // count / times 只装「不算未来」的那些，统计不受时钟倒退影响；
    // ahead 单独挂一份，详情页照样列出来，好让用户自己删掉或改回来
    const dayMap = {};
    for (const ms of logs) {
        const idx = dayOf(ms, offsetMin);
        let slot = dayMap[idx];
        if (!slot) slot = dayMap[idx] = { count: 0, first: 0, last: 0, times: [], ahead: [] };
        if (later(ms)) {
            slot.ahead.push(ms);
            continue;
        }
        slot.count++;
        if (!slot.first) slot.first = ms;
        slot.last = ms;
        slot.times.push(ms);
    }

    // 统计起点取「设置里的开始日期」和「第一条记录那天」里较早的一个：
    // 手补到更早那天的记录也算数，不能被开始日期挡在统计和柱子外面。
    // 这条比后面那个「较晚」重要——晚的那版会把编辑补的记录整条吞掉
    const floorIdx = startIdx === null ? firstIdx : startIdx;
    const firstLogIdx = logs.length ? earliestLog : null;
    const dataFrom = firstLogIdx === null ? floorIdx : Math.min(floorIdx, firstLogIdx);
    const effectiveFrom = clamp(dataFrom, firstIdx, lastIdx);

    const bars = [];
    let total = 0;
    let hitDays = 0;
    let overDays = 0;
    for (let i = 0; i < span; i++) {
        const idx = firstIdx + i;
        const slot = dayMap[idx];
        const count = slot ? slot.count : 0;
        // 落在窗口里、而且已经过去的才算进统计；本周剩下的几天先不算
        const active = idx >= effectiveFrom && idx <= lastIdx;
        if (active) {
            total += count;
            if (kind.rule === "goal") {
                if (count >= scale) hitDays++;
            } else if (count > scale) overDays++;
        }
        bars.push({ idx, count, active: active, today: idx === todayIdx, hit: count >= scale, over: count > scale });
    }

    const effectiveDays = Math.max(1, lastIdx - effectiveFrom + 1);

    // 比上周只比「上周的同一天」：周一对周一，周三对周三。
    // 窗口最后一天跟七天前那天比，同一天的长度天然一样，直接比根数就行
    const refIdx = lastIdx;
    const refSlot = dayMap[refIdx] && dayMap[refIdx].count > 0 ? dayMap[refIdx] : null;
    const refCount = refSlot ? refSlot.count : 0;
    const prevIdx = refIdx - 7;
    const prevSlot = dayMap[prevIdx] && dayMap[prevIdx].count > 0 ? dayMap[prevIdx] : null;
    const prevCount = prevSlot ? prevSlot.count : 0;
    const prevKnown = !!prevSlot;

    // 上周视图是整周，往前的整周也一样长，直接比总量，不必缩到一天
    let prevWeekTotal = 0;
    let prevWeekKnown = false;
    if (view === "last") {
        for (let i = 1; i <= 7; i++) {
            const slot = dayMap[firstIdx - i];
            if (slot && slot.count > 0) {
                prevWeekTotal += slot.count;
                prevWeekKnown = true;
            }
        }
    }

    // 今天的记录要是在未来（时钟被回调过），就当作今天还没数据，别显示「今天 0 次」
    const todaySlot = dayMap[todayIdx] && dayMap[todayIdx].count > 0 ? dayMap[todayIdx] : null;
    const counted = upto();
    const lastMs = counted.length ? counted[counted.length - 1] : 0;
    const aheadCount = logs.length - counted.length;

    // 把改过的记录写回各自的账本
    if (tab === "poop") poop = logs;
    else smoke = logs;

    return {
        tab, kind, name, scale, view, span, bars, todayIdx, todaySlot,
        todayCount: todaySlot ? todaySlot.count : 0,
        total, hitDays, overDays, effectiveDays, prevIdx, prevCount, prevKnown,
        prevWeekTotal, prevWeekKnown,
        refIdx, refCount, firstIdx, lastIdx, oldestFocus,
        lastMs, nowMs, nowSec, offsetMin, showPinned,
        poop, smoke, logs, focus, dayMap, editing, sel, page, aheadCount,
        canUndo: lastMs > 0 && nowMs - lastMs <= UNDO_MS,
        checked, removed, problem
    };
}

// —— 顶部：两种习惯的分段切换 ——
function pushKindTabs(nodes, state) {
    const boxW = 172;
    const boxH = 28;
    const gap = INNER - boxW * 2;   // 355 - 344 = 11
    TAB_ORDER.forEach((key, index) => {
        const kind = KINDS[key];
        const on = state.tab === key;
        const x = PAD + index * (boxW + gap);
        const box = {
            rect: [x, 8, boxW, boxH], r: 14,
            fill: on ? kind.accent : "$track",
            hit: { action: "tab_" + key }
        };
        if (!on) box.hover = { fill: kind.deep, hint: "切到" + kind.label };
        nodes.push(box);
        nodes.push({
            text: kind.label, at: [x + boxW / 2, 26], size: 12.5, align: "center",
            weight: 700, fill: on ? "#FFFFFF" : "$muted"
        });
    });
}

// —— 周期药丸：上周 / 本周 / 近一月 ——
function pushViewPills(nodes, state) {
    const kind = state.kind;
    const items = [
        { key: "last", label: "上周" },
        { key: "week", label: "本周" },
        { key: "month", label: "近一月" }
    ];
    const boxW = 52;
    const gap = 6;
    let x = RIGHT - (boxW * items.length + gap * (items.length - 1));
    for (const item of items) {
        const on = state.view === item.key;
        const box = {
            rect: [x, 62, boxW, 24], r: 12,
            fill: on ? kind.accent : "$track",
            hit: { action: "view_" + item.key }
        };
        if (!on) box.hover = { fill: kind.deep, hint: "看" + item.label };
        nodes.push(box);
        nodes.push({
            text: item.label, at: [x + boxW / 2, 78], size: 10.5, align: "center",
            weight: 700, fill: on ? "#FFFFFF" : "$muted"
        });
        x += boxW + gap;
    }
}

// 底部那一条：打卡按钮 + 撤销（撤销只在十分钟内可点）
function pushFooter(nodes, state, topY) {
    const { kind, canUndo, todaySlot, todayCount, scale, tab } = state;
    const mainW = INNER - 82;
    const top = topY === undefined ? 262 : topY;

    nodes.push({
        rect: [PAD, top, mainW, 46], r: 15, fill: kind.accent,
        hover: { fill: kind.deep, lift: 1, hint: kind.hintAdd },
        hit: { action: "checkin" }
    });
    const label = tab === "poop" && todaySlot && todayCount >= scale ? kind.verbMore : kind.verb;
    nodes.push({
        text: label, at: [PAD + mainW / 2, top + 29], size: 15, align: "center",
        weight: 800, fill: "#FFFFFF"
    });

    const undo = { rect: [RIGHT - 72, top, 72, 46], r: 15, fill: kind.accent };
    if (canUndo) {
        undo.opacity = 0.9;
        undo.hover = { fill: kind.deep, lift: 1, hint: "删掉刚才那一笔" };
        undo.hit = { action: "undo" };
    } else {
        undo.fill = "$track";
        undo.hover = { hint: "只能撤销十分钟内的记录" };
    }
    nodes.push(undo);
    nodes.push({
        text: "撤销", at: [RIGHT - 36, top + 28], size: 13, align: "center", weight: 800,
        fill: canUndo ? "#FFFFFF" : "$muted"
    });
}

// —— 主视图：按数量画柱高，点任意一列看当天每一次的时间 ——
function toChart(state) {
    const { kind, tab, view, span, bars, todayCount, total, scale, hitDays, overDays,
        refCount, prevCount, prevKnown, prevWeekTotal, prevWeekKnown, effectiveDays,
        lastMs, todayIdx, firstIdx, lastIdx, offsetMin, dayMap, name } = state;
    const nodes = [];

    pushKindTabs(nodes, state);

    // 上周那个窗口里「今天」不再是今天，标题换成整周的合计
    let sub;
    if (view === "last") {
        sub = monthDay(firstIdx) + " – " + monthDay(lastIdx)
            + (tab === "poop" ? " · 目标 " + scale + " 次" : "");
    } else if (tab === "poop") {
        sub = (name ? name + "的打卡" : "拉屎打卡") + " · 目标 " + scale + " 次";
    } else {
        sub = kind.tagline;
    }
    nodes.push({
        text: sub, at: [PAD, 54], size: fitSize(sub, 200, 11, 9),
        fill: tab === "poop" ? "$muted" : kind.soft, max_width: 200
    });

    const over = tab === "smoke" && view !== "last" && todayCount > scale;
    const head = view === "last"
        ? "共 " + total + " " + kind.unit
        : "今天 " + countText(todayCount, scale, kind.unit);
    nodes.push({
        text: head, at: [PAD, 82], size: fitSize(head, 185, 20, 14),
        weight: 800, fill: over ? kind.warn : "$text", max_width: 185
    });

    pushViewPills(nodes, state);

    const slot = INNER / span;
    const barW = span === 7 ? 26 : 8;
    const lineY = BASE - PLOT_H;

    // 第一遍只铺点击层：它垫在最底下，否则 4% 的底色会把刻度线盖成虚线
    for (let i = 0; i < span; i++) {
        const bar = bars[i];
        const day = dayMap[bar.idx] || null;
        const future = bar.idx > todayIdx;
        const zone = {
            rect: [round1(PAD + slot * i), lineY - 6, Math.round(slot) - 1, BASE - lineY + 12],
            r: 6, fill: "$track", opacity: 0.04,
            hover: {
                hint: future
                    ? dateHint(bar.idx) + " · 还没到"
                    : day && day.count > 0
                        ? dateHint(bar.idx) + " · " + day.count + " " + kind.unit
                        : day && day.ahead.length
                            ? dateHint(bar.idx) + " · 未来 " + day.ahead.length + " 条待生效"
                            : dateHint(bar.idx) + " · " + kind.noneHint
            }
        };
        // 还没到的日子点了也进不去（会被夹回今天），干脆不给点击
        if (!future) zone.hit = { action: "col_" + i };
        nodes.push(zone);
    }

    // 刻度线：拉屎是达标线，点烟是上限线（垫在柱子下面，柱子压上去才像「顶到线」）
    // 一条记录都没有的时候不画，否则那根线会看起来像一条莫名其妙的分割线
    const fresh = state.logs.length <= state.aheadCount;
    if (!fresh) {
        nodes.push({ line: [PAD, lineY, RIGHT, lineY], stroke: "$dim", width: 1, opacity: 0.7 });
    }
    nodes.push({ line: [PAD, BASE, RIGHT, BASE], stroke: "$track", width: 1 });

    // 第二遍才画柱子和刻度文字
    for (let i = 0; i < span; i++) {
        const bar = bars[i];
        const cx = round1(PAD + slot * (i + 0.5));
        const future = bar.idx > todayIdx;

        // 有记录就画柱子，不管它算不算在统计区间里——否则补出来的那条会凭空消失
        if (bar.count > 0) {
            const ratio = Math.min(1, bar.count / scale);
            const h = Math.max(6, Math.round(PLOT_H * ratio));
            let fill;
            if (tab === "poop") fill = bar.today ? kind.soft : (bar.hit ? kind.accent : kind.deep);
            else fill = bar.over ? kind.warn : kind.accent;
            const pillar = {
                rect: [cx - barW / 2, BASE - h, barW, h], r: Math.min(5, barW / 2),
                fill: fill, opacity: bar.today ? 1 : (tab === "poop" ? 0.82 : 0.7)
            };
            // 周视图柱宽够，单独挂一份点击；月视图柱子窄，靠列区接住，省命中额度
            if (span === 7) pillar.hit = { action: "col_" + i };
            nodes.push(pillar);
        } else if (!future && !fresh) {
            const stub = {
                rect: [cx - barW / 2, BASE - 4, barW, 4], r: 2,
                fill: bar.today ? kind.soft : "$track",
                opacity: bar.today ? 0.5 : 1
            };
            if (span === 7) stub.hit = { action: "col_" + i };
            nodes.push(stub);
        }

        if (span === 7) {
            // 日期固定从周一到周日排，今天只换个颜色，不换字，列表才对得上
            nodes.push({
                text: "周" + WEEKDAY[(bar.idx + 4) % 7],
                at: [cx, 206], size: 9.5, align: "center", weight: bar.today ? 700 : 400,
                fill: bar.today ? kind.accent : "$dim",
                max_width: Math.round(slot + 2)
            });
        } else if (i % 7 === 0) {
            nodes.push({
                text: monthDay(bar.idx), at: [cx, 206], size: 9, align: "center",
                fill: bar.today ? kind.accent : "$dim"
            });
        }
    }

    // 空图表区给句话，别让人以为画面没加载出来
    if (fresh) {
        nodes.push({
            text: view === "last" ? "上周没有记录" : "还没有记录", at: [round1(PAD + INNER / 2), 142], size: 13,
            align: "center", weight: 700, fill: "$muted"
        });
        nodes.push({
            text: view === "last" ? "点下面的日期也能补记" : "点下面的按钮记第一次",
            at: [round1(PAD + INNER / 2), 162], size: 10.5,
            align: "center", fill: "$dim"
        });
    }

    const daily = (Math.round((total / effectiveDays) * 10) / 10) + " " + kind.unit;
    let cells;
    if (tab === "poop") {
        cells = [
            { label: "总计", value: total + " 次" },
            { label: "日均", value: daily },
            { label: "达标", value: hitDays + "/" + effectiveDays + " 天" },
            { label: "上次", value: lastLabel(lastMs, todayIdx, offsetMin, "还没记") }
        ];
    } else if (view === "month") {
        // 近一月横跨四五周，跟「上周同一天」比根本不是一个量级，索性不比：
        // 只留三格，按三格重新摊开，不留一个空位假装那里有数
        cells = [
            { label: "总计", value: total + " 根" },
            { label: "日均", value: daily },
            { label: "超标", value: overDays + "/" + effectiveDays + " 天", color: overDays > 0 ? kind.warn : "$text" }
        ];
    } else {
        // 口径：本周比「上周的同一天」（周一对周一）；
        // 上周视图整周都过去了，两个窗口都是 7 天，直接比总量，叫「比前周」
        const whole = view === "last";
        const curValue = whole ? total : refCount;
        const baseValue = whole ? prevWeekTotal : prevCount;
        const baseKnown = whole ? prevWeekKnown : prevKnown;
        let diffText = whole ? "前周未记录" : "上周未记录";
        let diffColor = "$dim";
        if (curValue <= 0) {
            diffText = "—";
        } else if (baseKnown) {
            const diff = curValue - baseValue;
            if (diff < 0) {
                diffText = "少 " + (-diff) + " 根";
                diffColor = kind.accent;
            } else if (diff > 0) {
                diffText = "多 " + diff + " 根";
                diffColor = kind.warn;
            } else {
                diffText = "持平";
                diffColor = "$muted";
            }
        }
        cells = [
            { label: "总计", value: total + " 根" },
            { label: "日均", value: daily },
            { label: "超标", value: overDays + "/" + effectiveDays + " 天", color: overDays > 0 ? kind.warn : "$text" },
            { label: whole ? "比前周" : "比上周同天", value: diffText, color: diffColor, max: 12.5 }
        ];
    }

    const cellW = INNER / cells.length;
    cells.forEach((cell, index) => {
        const cx = round1(PAD + cellW * (index + 0.5));
        nodes.push({ text: cell.label, at: [cx, 228], size: 9.5, align: "center", fill: "$dim" });
        nodes.push({
            text: cell.value, at: [cx, 248], size: fitSize(cell.value, cellW - 10, cell.max || 14, 9),
            align: "center", weight: 800, fill: cell.color || "$text",
            max_width: Math.round(cellW - 6), roll: true
        });
    });

    pushFooter(nodes, state);
    return { height: HEIGHT, nodes };
}

// —— 二级页：某一天每一次的时间，能翻前后一天，也能改 ——
function toDetail(state) {
    const { kind, focus, dayMap, logs, offsetMin, todayIdx, oldestFocus, scale, editing, sel, page, nowMs } = state;
    const nodes = [];
    const oldest = oldestFocus;
    const slot = dayMap[focus] || null;
    const isToday = focus === todayIdx;
    const dayTitle = isToday ? "今天" : monthDay(focus) + " 周" + WEEKDAY[(focus + 4) % 7];
    // 这一天的全部记录（含「落在未来」的），未来那几条照样列出来，好让人自己处理
    const times = logs.filter(ms => dayOf(ms, offsetMin) === focus);
    const isAhead = ms => nowMs > 0 && ms > nowMs;
    const countedCount = slot ? slot.count : 0;
    const aheadCount = slot ? slot.ahead.length : 0;

    nodes.push({
        rect: [PAD, 8, 46, 26], r: 13, fill: "$track",
        hover: { hint: editing ? "收起编辑，回图表" : "回到图表" }, hit: { action: "close" }
    });
    nodes.push({ text: "返回", at: [PAD + 23, 26], size: 11, align: "center", weight: 700, fill: "$muted" });

    // 四个箭头常驻，编辑态也在：否则想改前一天得先退出编辑、翻过去、再进编辑
    const arrows = [
        { id: "week_prev", x: RIGHT - 166, glyph: "«", on: focus - 7 >= oldest, hint: "往前一周" },
        { id: "day_prev", x: RIGHT - 136, glyph: "‹", on: focus > oldest, hint: "前一天" },
        { id: "day_next", x: RIGHT - 106, glyph: "›", on: focus < todayIdx, hint: "后一天" },
        { id: "week_next", x: RIGHT - 76, glyph: "»", on: focus + 7 <= todayIdx, hint: "往后一周" }
    ];
    for (const arrow of arrows) {
        const box = { rect: [arrow.x, 8, 26, 26], r: 13, fill: "$track" };
        if (arrow.on) {
            box.hover = { hint: arrow.hint };
            box.hit = { action: arrow.id };
        }
        nodes.push(box);
        nodes.push({
            text: arrow.glyph, at: [arrow.x + 13, 26], size: 14, align: "center",
            weight: 700, fill: arrow.on ? "$muted" : "$dim"
        });
    }

    if (editing) {
        nodes.push({
            rect: [RIGHT - 46, 8, 46, 26], r: 13, fill: kind.accent,
            hover: { fill: kind.deep, hint: "收起来" }, hit: { action: "edit_off" }
        });
        nodes.push({ text: "完成", at: [RIGHT - 23, 26], size: 11, align: "center", weight: 800, fill: "#FFFFFF" });
    } else {
        nodes.push({
            rect: [RIGHT - 46, 8, 46, 26], r: 13, fill: "$track",
            hover: { hint: "改时间、加删记录" }, hit: { action: "edit_on" }
        });
        nodes.push({ text: "编辑", at: [RIGHT - 23, 26], size: 11, align: "center", weight: 700, fill: "$muted" });
    }

    nodes.push({
        text: dayTitle, at: [PAD, 72], size: fitSize(dayTitle, 260, 20, 14), weight: 800,
        fill: isToday ? kind.accent : "$text", max_width: 260
    });

    // 「共 N 次」只算已经发生的；落在未来的单独说一句，别假装它们不存在
    let sub;
    if (!slot) sub = kind.none;
    else if (!countedCount) sub = "未记录 · 还有 " + aheadCount + " 条时间在未来";
    else if (kind.rule === "goal") {
        sub = kind.label + " · 共 " + countText(countedCount, scale, kind.unit)
            + (countedCount >= scale ? " · 达标了" : " · 差 " + (scale - countedCount) + " 次")
            + (aheadCount ? " · 另有 " + aheadCount + " 条在未来" : "");
    } else {
        sub = kind.label + " · 共 " + countText(countedCount, scale, kind.unit)
            + (countedCount > scale ? " · 超了 " + (countedCount - scale) + " 根" : " · 在上限内")
            + (aheadCount ? " · 另有 " + aheadCount + " 条在未来" : "");
    }
    nodes.push({
        text: sub, at: [PAD, 94], size: fitSize(sub, INNER, 11.5, 9),
        fill: countedCount ? "$muted" : "$dim", max_width: INNER
    });

    // —— 编辑态：选中一条才能调，一次 5 分钟，跨得远就用 ±1 时 ——
    if (editing) {
        // 一天十几条时按 10 条一页翻，第 11 条也得选得中、删得掉
        const pages = Math.max(1, Math.ceil(times.length / CHIP_PAGE));
        const pageIndex = Math.min(Math.max(0, page), pages - 1);
        const pageStart = pageIndex * CHIP_PAGE;
        const pageTimes = times.slice(pageStart, pageStart + CHIP_PAGE);
        const shown = pageTimes.length;

        if (times.length) {
            nodes.push({
                text: "点时间选中，再用下面的按钮调", at: [PAD, 114], size: 9.5, fill: "$dim", max_width: 210
            });
        }
        if (pages > 1) {
            const navs = [
                { id: "page_prev", x: RIGHT - 74, glyph: "‹", on: pageIndex > 0, hint: "上一页" },
                { id: "page_next", x: RIGHT - 26, glyph: "›", on: pageIndex < pages - 1, hint: "下一页" }
            ];
            for (const nav of navs) {
                const box = { rect: [nav.x, 105, 24, 20], r: 10, fill: "$track" };
                if (nav.on) {
                    box.hover = { hint: nav.hint };
                    box.hit = { action: nav.id };
                }
                nodes.push(box);
                nodes.push({
                    text: nav.glyph, at: [nav.x + 12, 120], size: 13, align: "center",
                    weight: 700, fill: nav.on ? "$muted" : "$dim"
                });
            }
            nodes.push({
                text: (pageIndex + 1) + "/" + pages, at: [RIGHT - 38, 120],
                size: 9.5, align: "center", weight: 700, fill: "$dim"
            });
        }

        let y = 126;
        if (!shown) {
            nodes.push({
                text: "这一天还没记，点下面「加一条」", at: [round1(PAD + INNER / 2), 150],
                size: 11.5, align: "center", fill: "$dim"
            });
            y = 162;
        } else {
            const cols = Math.min(4, shown);
            const gap = 8;
            // 一格 = 时间块 + 删除钮。上限 112，免得只有一条时拉成一整行长条
            const unitW = Math.min(112, (INNER - gap * (cols - 1)) / cols);
            const chipW = Math.min(88, unitW - 24);
            for (let start = 0; start < shown; start += cols) {
                const rowTimes = pageTimes.slice(start, Math.min(start + cols, shown));
                const count = rowTimes.length;
                const rowW = count * unitW + (count - 1) * gap;
                const x0 = PAD + (INNER - rowW) / 2;
                rowTimes.forEach((ms, k) => {
                    const index = pageStart + start + k;
                    const fut = isAhead(ms);
                    const x = round1(x0 + k * (unitW + gap));
                    const on = index === sel;
                    nodes.push({
                        rect: [x, y, round1(chipW), 30], r: 10, fill: on ? kind.accent : "$track",
                        hover: { hint: on ? "已经选中" : fut ? "时间在未来，可以改回来或删掉" : "选中这条" },
                        hit: { action: "pick_" + index }
                    });
                    nodes.push({
                        text: clockOf(ms, offsetMin), at: [round1(x + chipW / 2), y + 19.5], size: 12.5,
                        align: "center", weight: 700, fill: on ? "#FFFFFF" : (fut ? "$dim" : "$text")
                    });
                    nodes.push({
                        rect: [round1(x + chipW + 4), y + 4, 20, 22], r: 11, fill: "$track",
                        hover: { hint: "删掉这条" }, hit: { action: "del_" + index }
                    });
                    nodes.push({
                        text: "×", at: [round1(x + chipW + 14), y + 19], size: 13,
                        align: "center", weight: 700, fill: "$muted"
                    });
                });
                y += 38;
            }
        }

        const usable = sel >= 0 && sel < times.length;
        const btnH = 34;
        const shiftTop = Math.max(y + 12, 172);
        const shifts = [
            { id: "shift_back_h", label: "−1时", hint: "往前一小时" },
            { id: "shift_back", label: "−5分", hint: "往前五分钟" },
            { id: "shift_fwd", label: "+5分", hint: "往后五分钟" },
            { id: "shift_fwd_h", label: "+1时", hint: "往后一小时" }
        ];
        const shiftW = (INNER - 6 * (shifts.length - 1)) / shifts.length;
        shifts.forEach((item, index) => {
            const x = round1(PAD + index * (shiftW + 6));
            const box = { rect: [x, shiftTop, round1(shiftW) - 1, btnH], r: 12, fill: "$track" };
            if (usable) {
                box.hover = { hint: item.hint };
                box.hit = { action: item.id };
            }
            nodes.push(box);
            nodes.push({
                text: item.label, at: [round1(x + shiftW / 2), shiftTop + 22], size: 12.5,
                align: "center", weight: 700, fill: usable ? "$text" : "$dim"
            });
        });

        const actTop = shiftTop + btnH + 8;
        const halfW = (INNER - 8) / 2;
        nodes.push({
            rect: [PAD, actTop, round1(halfW), btnH], r: 12, fill: kind.accent,
            hover: { fill: kind.deep, lift: 1, hint: "在这天补一条" }, hit: { action: "add_here" }
        });
        nodes.push({
            text: "＋ 加一条", at: [round1(PAD + halfW / 2), actTop + 22], size: 13,
            align: "center", weight: 800, fill: "#FFFFFF"
        });

        const dropX = round1(PAD + halfW + 8);
        const dropBox = { rect: [dropX, actTop, round1(halfW), btnH], r: 12, fill: "$track" };
        if (usable) {
            dropBox.hover = { hint: "删掉 " + clockOf(times[sel], offsetMin) + " 那条" };
            dropBox.hit = { action: "del_" + sel };
        }
        // 选中项在别的页时报一下页码，别让人对着一块没高亮的画布猜在删谁
        const selPage = usable ? Math.floor(sel / CHIP_PAGE) : 0;
        const offPage = usable && selPage !== pageIndex;
        const dropLabel = usable
            ? "删掉 " + clockOf(times[sel], offsetMin) + (offPage ? " ·" + (selPage + 1) + "/" + pages : "")
            : "先选一条";
        nodes.push(dropBox);
        nodes.push({
            text: dropLabel,
            at: [round1(dropX + halfW / 2), actTop + 22], size: offPage ? 11 : 12.5,
            align: "center", weight: 700, fill: usable ? kind.warn : "$muted"
        });

        return { height: actTop + btnH + 16, nodes };
    }

    // 一天记了十几条也照样能一条条看：一页 10 条，翻页看完，不截断、不藏尾巴
    const pages = Math.max(1, Math.ceil(times.length / CHIP_PAGE));
    const pageIndex = Math.min(Math.max(0, page), pages - 1);
    const pageStart = pageIndex * CHIP_PAGE;
    const pageTimes = times.slice(pageStart, pageStart + CHIP_PAGE);

    let bottom = 150;
    if (times.length) {
        nodes.push({ text: kind.chipLabel, at: [PAD, 122], size: 10, fill: "$dim", max_width: 120 });

        // 翻页按钮和编辑态同一套位置、同一套页码，来回切不会跳页
        if (pages > 1) {
            const navs = [
                { id: "page_prev", x: RIGHT - 74, glyph: "‹", on: pageIndex > 0, hint: "上一页" },
                { id: "page_next", x: RIGHT - 26, glyph: "›", on: pageIndex < pages - 1, hint: "下一页" }
            ];
            for (const nav of navs) {
                const box = { rect: [nav.x, 105, 24, 20], r: 10, fill: "$track" };
                if (nav.on) {
                    box.hover = { hint: nav.hint };
                    box.hit = { action: nav.id };
                }
                nodes.push(box);
                nodes.push({
                    text: nav.glyph, at: [nav.x + 12, 120], size: 13, align: "center",
                    weight: 700, fill: nav.on ? "$muted" : "$dim"
                });
            }
            nodes.push({
                text: (pageIndex + 1) + "/" + pages, at: [RIGHT - 38, 120],
                size: 9.5, align: "center", weight: 700, fill: "$dim"
            });
        }

        // 时间块按个数自适应宽度：三个就摊成三块大的，五个以上退回小格
        const shown = pageTimes.length;
        const chipH = 30;
        // 同一页所有行共用一套宽度，末行不足也居中，别让第二行突然变大
        const cols = Math.min(5, shown);
        const chipW = Math.min(88, (INNER - 8 * (cols - 1)) / cols);
        let y = 134;
        for (let start = 0; start < shown; start += cols) {
            const rowTimes = pageTimes.slice(start, Math.min(start + cols, shown));
            const count = rowTimes.length;
            const rowW = count * chipW + (count - 1) * 8;
            const x0 = PAD + (INNER - rowW) / 2;
            rowTimes.forEach((ms, k) => {
                const x = round1(x0 + k * (chipW + 8));
                nodes.push({ rect: [x, y, round1(chipW), chipH], r: 10, fill: "$track" });
                nodes.push({
                    text: clockOf(ms, offsetMin), at: [round1(x + chipW / 2), y + 19.5], size: 13,
                    align: "center", weight: 700, fill: isAhead(ms) ? "$dim" : "$text"
                });
            });
            y += chipH + 8;
        }
        bottom = y - 8;

        const spanText = times.length > 1
            ? "第一次 " + clockOf(times[0], offsetMin) + " · 最后一次 " + clockOf(times[times.length - 1], offsetMin)
            : "只记了这一次";
        nodes.push({
            text: spanText, at: [PAD, bottom + 28], size: 10.5, fill: "$dim", max_width: INNER
        });
        bottom += 28;
    } else {
        nodes.push({
            text: "点图上的柱子也能翻到这里", at: [PAD, 132], size: 11.5, fill: "$dim", max_width: INNER
        });
        bottom = 132;
    }

    // 卡片高度跟着内容走，别留一大片空
    const footTop = Math.max(212, bottom + 34);
    pushFooter(nodes, state, footTop);
    return { height: footTop + 58, nodes };
}

function toPinned(state) {
    if (!state.showPinned) return undefined;
    const { tab, kind, todaySlot, todayCount, scale } = state;
    const over = tab === "smoke" && todayCount > scale;
    const label = todaySlot ? "今日 " + todayCount + " " + kind.unit : "还没记";
    const dot = todaySlot ? (over ? kind.warn : kind.accent) : "$track";
    return {
        canvas: {
            width: 100,
            fit_width: true,
            nodes: [
                { circle: [9, 11, 3.4], fill: dot },
                { text: label, at: [18, 15], size: 11.5, weight: 700, fill: over ? kind.warn : "$text", max_width: 78 }
            ]
        }
    };
}

function summaryOf(state) {
    const { tab, kind, todaySlot, todayCount, scale, lastMs, nowMs, offsetMin, aheadCount } = state;
    if (state.problem === "dup") return "刚记过，等十秒再点";
    if (state.problem === "too_old") return "超过十分钟，撤不掉了";
    if (state.editing) return "选中一条改时间，或补一条";

    // 时钟被往回调过时，会有记录落在未来：留着但不计入，嘴上说清楚
    const tail = aheadCount > 0 ? " · 另有 " + aheadCount + " 条在未来" : "";
    if (todaySlot) {
        if (tab === "smoke" && todayCount > scale) {
            return "今天 " + todayCount + " 根 · 超了 " + (todayCount - scale) + " 根" + tail;
        }
        return "今天 " + countText(todayCount, scale, kind.unit) + tail;
    }
    if (aheadCount > 0) return "有 " + aheadCount + " 条时间在未来，暂不计入";
    if (lastMs) {
        return "今天还没记 · 上次 " + fullWhen(lastMs, nowMs, offsetMin);
    }
    return tab === "poop" ? "今天还没记 · 还没开始" : "今天还没记 · 从零开始";
}

// 万一哪里算炸了，也别让卡片空着：退回一个只有一行字的合法画面
function fallback(input, error) {
    const note = error && error.message ? String(error.message).slice(0, 60) : "未知错误";
    return {
        status: {
            state: "idle",
            label: "每日打卡",
            summary: "这一下没算出来，点一下重试"
        },
        canvas: {
            height: 120,
            nodes: [
                { text: "画面没画出来", at: [PAD, 40], size: 15, weight: 800, fill: "$text" },
                { text: note, at: [PAD, 66], size: 10, fill: "$dim", max_width: INNER }
            ]
        },
        storage: (input && input.storage) || {}
    };
}

function build(input) {
    const state = computeState(input);
    const { tab, kind, todayCount, todaySlot, focus, nowSec, nowMs } = state;

    const result = {
        status: {
            state: "idle",
            label: "每日打卡",
            // 不再往宿主那条动作栏塞「打卡 / 看时间 / 撤销」：
            // 卡片底部自己有一排，再去底部占三块黑按钮就是重复，还白占一行
            summary: summaryOf(state)
        },
        canvas: focus === null ? toChart(state) : toDetail(state),
        storage: {
            v: 1,
            tab: tab,
            view: state.view,
            focus: state.focus,
            editing: state.editing,
            sel: state.sel,
            page: state.page,
            poop: state.poop,
            smoke: state.smoke,
            updated_ms: nowMs
        },
        next_refresh_at: nowSec + 60
    };

    const pinned = toPinned(state);
    if (pinned) result.pinned = pinned;

    return result;
}

function refresh(input) {
    try {
        return build(input || {});
    } catch (error) {
        return fallback(input, error);
    }
}

function action(input) {
    return refresh(input);
}
