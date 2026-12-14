// 下班倒计时 · 岛仔插件（独立状态页 + 自绘详情）
// 设置按令时分组，每组三项：上午上班时间、午休时间段、下午下班时间；
// 再配上冬令时 / 夏令时各自的开始日期（MM-DD），按当前日期自动切换。
// 页面进度条分上午段与下午段，用两种色块区分，中间午休留空。
// 小岛常驻只显示剩余时长，不显示时间点。
// 基于岛仔官方 date-countdown 模板改写，保留原 MIT 许可（见 LICENSE）。

var DEFAULT_WINTER_WORK = 9 * 60;
var DEFAULT_WINTER_LUNCH = { start: 12 * 60, end: 13 * 60 };
var DEFAULT_WINTER_OFF = 17 * 60 + 30;

var DEFAULT_SUMMER_WORK = 9 * 60;
var DEFAULT_SUMMER_LUNCH = { start: 12 * 60, end: 13 * 60 + 30 };
var DEFAULT_SUMMER_OFF = 18 * 60;

var PAGE_HEIGHT = 168;
var TRACK_X = 8;
var TRACK_Y = 112;
var TRACK_H = 8;
var TRACK_W = 371;
// 状态强调色：工作日蓝 / 休息日暖橙，全页强调元素统一取这两个常量，不在别处硬编码色值
var WORKDAY_ACCENT = '#4C8DFF';
var RESTDAY_ACCENT = '#FF8A4C';

// 字号基准（v1.5.0：整体放大一级）
var SIZE_MODE_LABEL = 11.5;
var SIZE_CAPTION = 13;
// 左栏大数字号分两态取值：工作日读数由短（"7:30"/"30"）撑大字号，休息日文案较长故略收
var SIZE_BIG_WORKDAY = 36;
var SIZE_BIG_REST = 28;
var SIZE_SUB = 14;
var SIZE_FOOT = 13;
var SIZE_DATE = 11;
var SIZE_ROW = 14;
var SIZE_SMALL = 10;
var LEFT_TEXT_W = 160;

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function trimText(v) { return typeof v === 'string' ? v.replace(/^\s+|\s+$/g, '') : ''; }

// 粗估文本像素宽度：中日韩字符按 1em，数字/字母按 0.56em，空格按 0.28em
function estimateTextWidth(text, size) {
    var s = typeof text === 'string' ? text : '';
    var w = 0;
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 32) w += 0.28;
        else if (c > 127) w += 1;
        else w += 0.56;
    }
    return w * size;
}

// 缩字号时预留 10% 余量：估算宽度偏乐观（真实字形略宽于 0.56em/1em 的粗估），
// 收到恰好等于 maxWidth 时渲染端仍会判定超宽而加省略号，故按 FIT_SAFETY 折算可用宽度
var FIT_SAFETY = 0.9;
function fitTextSize(text, size, maxWidth) {
    var limit = maxWidth * FIT_SAFETY;
    var w = estimateTextWidth(text, size);
    if (!(w > limit) || !(w > 0)) return size;
    var s = Math.floor(size * limit / w * 10) / 10;
    return s < 12 ? 12 : s;
}

// —— 小岛常驻静态文案的宽度自适应 ——
// 小岛画布固定宽 68，文本起点 x=11，右侧留 4 的余量，静态文案可用宽度只有 53。
// 自定义标题会进 pinText（如自定义「下班回家」→ pinText「已下班回家」5 个字，13 号粗估 65px，
// 11+65=76 已越过画布 68），宿主会把文本截成半截。故静态文案统一走 fitPinnedText：
// 先按可用宽度等比缩字号（下限 PIN_SIZE_MIN），缩到下限仍放不下才逐字截断并补省略号。
// 只作用于静态文本；秒级倒计时那条走宿主 countdown 绑定，宽度由宿主按 HH:MM:SS 自行测量。
var PIN_CANVAS_W = 68;
var PIN_TEXT_X = 11;
var PIN_TEXT_PAD = 4;
var PIN_TEXT_AVAIL = PIN_CANVAS_W - PIN_TEXT_X - PIN_TEXT_PAD;
var PIN_SIZE = 13;
var PIN_SIZE_MIN = 10;

// startSize 可选：静态文案的起始字号，默认 PIN_SIZE（13）。「找个班上吧」这类 5 汉字长文案
// 在 13 号下必然缩字号，调用方可直接以 PIN_SIZE_MIN（10）起排，避免落在 10.6 这种临界值上
// 被宿主的实际字形宽度判成超宽而加省略号。
function fitPinnedText(text, startSize) {
    var base = (typeof startSize === 'number' && startSize > 0) ? startSize : PIN_SIZE;
    var t = trimText(typeof text === 'string' ? text : '');
    if (!t) return { text: '', size: base };
    var w = estimateTextWidth(t, base);
    if (w <= PIN_TEXT_AVAIL) return { text: t, size: base };
    var size = Math.floor(base * PIN_TEXT_AVAIL / w * 10) / 10;
    if (size < PIN_SIZE_MIN) size = PIN_SIZE_MIN;
    if (estimateTextWidth(t, size) <= PIN_TEXT_AVAIL) return { text: t, size: size };
    var ell = estimateTextWidth('…', size);
    var keep = '';
    for (var i = 0; i < t.length; i++) {
        var cand = keep + t.charAt(i);
        if (estimateTextWidth(cand, size) + ell > PIN_TEXT_AVAIL) break;
        keep = cand;
    }
    return { text: (keep || t.charAt(0)) + '…', size: size };
}

// 解析 MM-DD（也容忍 M/D、M.D、M月D日），非法返回 null
function parseMonthDay(raw) {
    var s = trimText(raw);
    if (!s) return null;
    var m = s.match(/^(\d{1,2})\s*(?:-|\/|\.|月)\s*(\d{1,2})/);
    if (!m) return null;
    var mo = parseInt(m[1], 10), d = parseInt(m[2], 10);
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(2001, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
    return { m: mo, d: d };
}

// 单个时间点 -> 当天分钟数；支持 9:00 / 09:00 / 0900 / 900 / 9
function toClock(raw) {
    var s = trimText(raw).replace(/：/g, ':').replace(/\s+/g, '');
    if (!s) return null;
    var h, mi;
    if (s.indexOf(':') >= 0) {
        var p = s.split(':');
        if (p.length !== 2) return null;
        h = parseInt(p[0], 10);
        mi = parseInt(p[1], 10);
    } else {
        if (!/^\d{1,4}$/.test(s)) return null;
        var n = parseInt(s, 10);
        if (s.length <= 2) { h = n; mi = 0; }
        else { h = Math.floor(n / 100); mi = n % 100; }
    }
    if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
    return h * 60 + mi;
}

// 时间点字符串，非法时用默认值
function parseClock(raw, fallback) {
    var v = toClock(raw);
    return v === null ? fallback : v;
}

// 午休时间段：接受 "12:00-13:00" / "12:00~13:30" / "12:00 13:00" / "1200-1330"
function parseSpan(raw, fallback) {
    var s = trimText(raw).replace(/：/g, ':');
    if (!s) return { start: fallback.start, end: fallback.end };
    var toks = s.match(/\d{1,2}\s*:\s*\d{1,2}|\d{1,4}/g);
    if (!toks || toks.length < 2) return { start: fallback.start, end: fallback.end };
    var a = toClock(toks[0]);
    var b = toClock(toks[1]);
    if (a === null || b === null || b <= a) return { start: fallback.start, end: fallback.end };
    return { start: a, end: b };
}

function dayOfYear(y, m, d) {
    return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
}

function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

// 把起始日折算成“今天之前最近一次”的日序号；还没到就退到上一年
function lastStartDoy(md, y, todayDoy) {
    if (!md) return null;
    var doy = dayOfYear(y, md.m, md.d);
    if (doy > todayDoy) doy -= isLeap(y) ? 366 : 365;
    return doy;
}

function clockText(minutes) {
    var m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
}

function humanSpan(minutes) {
    var total = Math.max(0, Math.round(minutes));
    var h = Math.floor(total / 60), mi = total % 60;
    if (h > 0 && mi > 0) return h + ' 小时 ' + mi + ' 分';
    if (h > 0) return h + ' 小时';
    return mi + ' 分';
}

// 小岛常驻读数按时分秒：把总秒数格式化为两位时分秒 HH:MM:SS（小时补零到两位，超 99 小时按实际位数）
function secSpan(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    var h = Math.floor(total / 3600), mi = Math.floor((total % 3600) / 60), se = total % 60;
    var hs = h < 10 ? '0' + h : '' + h;
    return hs + ':' + pad2(mi) + ':' + pad2(se);
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// —— 休息日（未勾选为工作日的星期几 + 法定节假日）——
// holidays.json 支持三种写法：YYYY-MM-DD 单日、YYYY-MM-DD~YYYY-MM-DD 区间、MM-DD 任意年份
// 向前找下一个工作日的最大扫描天数：必须能覆盖「整段连续假期」的最长情形
// （法定节假日 + 未勾选的工作日可以连成很长一段），取与 REST_SEARCH_DAYS 同量级的 400 天，
// 否则超长假期中途会扫不到任何工作日，误落到「无下次上班日」分支，出现
// 「未设置工作日」与「假期第 N 天」自相矛盾的显示
var REST_LOOKAHEAD = 400;
// 假期最后一天（次日即开工）从当天 15:00 起，小岛常驻切为上班倒计时
var LEAVE_SWITCH_MIN = 15 * 60;

// 设置项「工作日」：一周七天多选，1=周一 … 7=周日，形如 "1,2,3,4,5"
// 缺省与解析不到任何合法值时回退默认周一至周五（1–5），永不抛错
var WORKDAYS_DEFAULT = '1,2,3,4,5';
// 设置项「参考法定节假日」：默认开启；关闭时只按 workdays 勾选判定
var USE_HOLIDAYS_DEFAULT = true;
// 找休息日的最大回溯天数（只勾少数几天时最近的休息日可能隔得很远）
var REST_SEARCH_DAYS = 400;

function parseDayToken(raw) {
    var s = trimText(raw).replace(/年|月/g, '-').replace(/日|号/g, '').replace(/[\/\.]/g, '-').replace(/\s+/g, '');
    if (!s) return null;
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    var y = null, mo, d;
    if (m) { y = parseInt(m[1], 10); mo = parseInt(m[2], 10); d = parseInt(m[3], 10); }
    else {
        m = s.match(/^(\d{1,2})-(\d{1,2})$/);
        if (!m) return null;
        mo = parseInt(m[1], 10); d = parseInt(m[2], 10);
    }
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(y === null ? 2001 : y, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
}

// 清单 -> 区间数组；kind 为 abs（带年份，按绝对日期比较）或 md（只有月日，每年重复）
// 条目兼容两种写法：旧纯字符串 "2026-01-01~2026-01-03"，或对象 { range, name }。
// 对象条目的 range 参与日期解析，name 透传到区间上供假期名称展示；works 仍为纯字符串，name 为空
function buildDayRanges(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var raw = item;
        var name = '';
        if (item && typeof item === 'object' && !Array.isArray(item)) {
            raw = item.range;
            name = trimText(item.name);
        }
        if (typeof raw !== 'string') continue;
        var parts = raw.split(/[~～]/);
        var a = parseDayToken(parts[0]);
        if (!a) continue;
        var b = parts.length > 1 ? parseDayToken(parts[1]) : null;
        if (!b) b = a;
        var kind = (a.y === null && b.y === null) ? 'md' : 'abs';
        var k1, k2;
        if (kind === 'md') {
            k1 = a.m * 100 + a.d;
            k2 = b.m * 100 + b.d;
        } else {
            var ay = a.y === null ? (b.y === null ? 2000 : b.y) : a.y;
            var by = b.y === null ? ay : b.y;
            k1 = ay * 10000 + a.m * 100 + a.d;
            k2 = by * 10000 + b.m * 100 + b.d;
            if (k1 > k2) { var tmp = k1; k1 = k2; k2 = tmp; }
        }
        out.push({ kind: kind, k1: k1, k2: k2, name: name });
    }
    return out;
}

function dayRangeHit(r, y, m, d) {
    if (r.kind === 'abs') {
        var k = y * 10000 + m * 100 + d;
        return k >= r.k1 && k <= r.k2;
    }
    var md = m * 100 + d;
    if (r.k1 <= r.k2) return md >= r.k1 && md <= r.k2;
    return md >= r.k1 || md <= r.k2; // 跨年区间，如 12-28~01-03
}

function listHit(list, y, m, d) {
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
        if (dayRangeHit(list[i], y, m, d)) return true;
    }
    return false;
}

// 按日期取法定节假日名称：只在 rests 命中且条目带 name 时返回名称（如「元旦」）。
// MM-DD 型（每年重复）不知道对应的是哪一年的哪个节日，旧纯字符串条目本就没有名称，
// 两种情况一律返回空串，由调用方回退到「今天休息 / 休息」原文案。
function restNameOf(list, y, m, d) {
    if (!list || !list.length) return '';
    for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || r.kind !== 'abs') continue;
        if (!r.name) continue;
        if (dayRangeHit(r, y, m, d)) return r.name;
    }
    return '';
}

// 取日期串里的年月日并按 YYYYMMDD 折算成可比较的整数键（只认开头的 YYYY-MM-DD，其余返回 null）
function dateKeyOf(raw) {
    var s = trimText(String(raw === null || raw === undefined ? '' : raw));
    if (!s) return null;
    var m = s.match(/^(\d{4})\s*[-\/\.]\s*(\d{1,2})\s*[-\/\.]\s*(\d{1,2})/);
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(y, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
    return y * 10000 + mo * 100 + d;
}

// 整数键 -> YYYY-MM-DD 文案
function dateKeyText(key) {
    var y = Math.floor(key / 10000), mo = Math.floor((key % 10000) / 100), d = key % 100;
    return y + '-' + pad2(mo) + '-' + pad2(d);
}

// 节假日数据的覆盖边界：取「数据里实际出现的最晚日期」与 updated 字段两者中较晚的那个。
// 只用 updated 不够：它是数据维护时间，通常早于数据覆盖的最后一天（如 updated 2026-12-05
// 而数据已覆盖到 2027-10-09），单看 updated 会在数据仍然有效的区间里误报「需更新」。
// 只用数据末日也不够：数据被整体后移时 updated 才是更可靠的边界。故取二者较大值。
function holidayDataMax(list, updatedKey) {
    var max = (typeof updatedKey === 'number' && updatedKey > 0) ? updatedKey : 0;
    if (Array.isArray(list)) {
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            if (!r || r.kind !== 'abs') continue; // MM-DD（任意年份）无法定位到具体年份，不参与边界计算
            if (r.k2 > max) max = r.k2;
        }
    }
    return max > 0 ? max : 0;
}

// 解析失败或无数据时 ready=false，静默降级为「仅按工作日勾选判定」
// input.data 传入的 holidays.json 已是对象，同时兼容 JSON 文本
function parseHolidays(raw) {
    var cal = { rests: [], works: [], ready: false, dataMax: 0 };
    var obj = null;
    if (raw && typeof raw === 'object') {
        obj = raw;
    } else if (typeof raw === 'string' && trimText(raw)) {
        try { obj = JSON.parse(raw); } catch (e) { return cal; }
    } else {
        return cal;
    }
    if (!obj || typeof obj !== 'object') return cal;
    var hasRest = Array.isArray(obj.rests);
    var hasWork = Array.isArray(obj.works);
    if (!hasRest && !hasWork) return cal;
    if (hasRest) cal.rests = buildDayRanges(obj.rests);
    if (hasWork) cal.works = buildDayRanges(obj.works);
    // 数据覆盖边界：updated（缺失时回退 meta.updated）与数据末日取较晚者，见 holidayDataMax
    var updRaw = obj.updated;
    if (updRaw === null || updRaw === undefined) {
        if (obj.meta && typeof obj.meta === 'object') updRaw = obj.meta.updated;
    }
    var updKey = dateKeyOf(updRaw);
    var restMax = holidayDataMax(cal.rests, updKey);
    var workMax = holidayDataMax(cal.works, updKey);
    cal.dataMax = restMax > workMax ? restMax : workMax;
    cal.ready = true;
    return cal;
}

// 设置项「工作日」解析：返回 { mask, unset }。
//   mask  长度 8 的布尔数组，下标 1=周一 … 7=周日（下标 0 不用）
//   unset 是否为「从未设置」（宿主未下发该 key，即 undefined / null）
// 兼容 "1,2,3,4,5"、"1,2,3,4,5,6,7"、空格、中文逗号/顿号/分号、重复值与乱序；
// 「从未设置」（仅未下发 undefined / null）时内部按默认周一至周五（1–5）运行，保留 unset 标记供下游区分；
// 空串（宿主在用户把七天全部取消勾选时下发的值，已用落库文件实测确认）与解析不到任何合法星期号
// （如 abc、0、9）一样判定为「全周不勾」，mask 全 false，交给下游显示「找个班上吧」。
// plugin.json 已声明 default="1,2,3,4,5"，宿主首次安装必下发该默认值，故空串只可能来自用户手动全取消。
// 任何情况都不抛错。
function parseWorkdays(raw) {
    var mask = [false, false, false, false, false, false, false, false];
    var fill = function (text) {
        var parts = String(text).replace(/[，、;；\/|]+/g, ',').replace(/\s+/g, ',').split(',');
        var hit = 0;
        for (var i = 0; i < parts.length; i++) {
            var t = trimText(parts[i]);
            if (!/^[1-7]$/.test(t)) continue; // 只接受单个数字 1–7，其余（含 abc、0、8、9）一律忽略
            var n = parseInt(t, 10);
            if (!mask[n]) { mask[n] = true; hit++; }
        }
        return hit;
    };
    // 「从未设置」：只在宿主根本没下发该 key（undefined / null）时成立，回退默认周一至周五；
    // 空串按用户「把七天全部取消勾选」处理，不再回退默认，否则全周不勾的状态永远显示不出来。
    var text = trimText(String(raw === null || raw === undefined ? '' : raw));
    var unset = raw === null || raw === undefined;
    var hit = fill(unset ? '' : text);
    if (!hit && unset) fill(WORKDAYS_DEFAULT);
    return { mask: mask, unset: unset };
}

// 工作日掩码是否至少勾选了一天（下标 0 不用）
function maskHasAny(mask) {
    if (!mask) return false;
    for (var i = 1; i < mask.length; i++) {
        if (mask[i]) return true;
    }
    return false;
}

// 设置项「参考法定节假日」解析：默认开启，只有明确填 false/0/no/off/否 才关闭，永不抛错
function parseUseHolidays(raw) {
    if (raw === true || raw === false) return raw;
    var t = trimText(String(raw === null || raw === undefined ? '' : raw)).toLowerCase();
    if (!t) return USE_HOLIDAYS_DEFAULT;
    if (t === 'false' || t === '0' || t === 'no' || t === 'off' || t === 'n' || t === '否') return false;
    return true;
}

// 判定顺序（优先级从高到低，必须严格保持）：
//   1. works 调休补班日 —— 强制算工作日，即使未勾选该星期几、即使是法定节假日
//   2. rests 法定节假日 —— 强制算休息日，即使勾选了该星期几
//   3. workdays 勾选 —— 勾选的日子算工作日，未勾选的算休息日
// workdays 为 parseWorkdays 的解析结果 { mask, unset }（mask 下标 1=周一 … 7=周日）
function isWorkday(cal, y, m, d, workdays) {
    if (cal && listHit(cal.works, y, m, d)) return true;
    if (cal && listHit(cal.rests, y, m, d)) return false;
    var wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=周日 … 6=周六
    var idx = wd === 0 ? 7 : wd; // 转成 1=周一 … 7=周日
    var mask = workdays && workdays.mask;
    return !!(mask && mask[idx]);
}

// 相对某天偏移 k 天的日期
function shiftDay(y, m, d, k) {
    var t = new Date(Date.UTC(y, m - 1, d) + k * 86400000);
    return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

// 向后找最近的工作日（不含当天）；找不到（如全周休息）返回 null，表示「无下次上班日」
function nextWorkdayInfo(cal, y, m, d, workdays) {
    for (var k = 1; k <= REST_LOOKAHEAD; k++) {
        var p = shiftDay(y, m, d, k);
        if (isWorkday(cal, p.y, p.mo, p.d, workdays)) return { gap: k, y: p.y, mo: p.mo, d: p.d };
    }
    return null;
}

// 向后找最近的休息日（不含当天）；找不到返回 null
function nextRestDayInfo(cal, y, m, d, workdays) {
    for (var k = 1; k <= REST_SEARCH_DAYS; k++) {
        var p = shiftDay(y, m, d, k);
        if (!isWorkday(cal, p.y, p.mo, p.d, workdays)) return { gap: k, y: p.y, mo: p.mo, d: p.d };
    }
    return null;
}

// 假期第 N 天：从今天往前回溯连续休息日天数（含今天，遇到工作日即停）
function restStreakDays(cal, y, m, d, workdays) {
    var n = 0;
    for (var k = 0; k < REST_SEARCH_DAYS; k++) {
        var p = shiftDay(y, m, d, -k);
        if (!isWorkday(cal, p.y, p.mo, p.d, workdays)) n++;
        else break;
    }
    return n;
}

// 指定日期所属令时的班次（判定规则与原实现一致）
function scheduleAt(s, y, mo, d) {
    var doy = dayOfYear(y, mo, d);
    var winterDoy = lastStartDoy(parseMonthDay(s.winter_start), y, doy);
    var summerDoy = lastStartDoy(parseMonthDay(s.summer_start), y, doy);
    var isSummer;
    if (winterDoy === null && summerDoy === null) isSummer = mo >= 5 && mo <= 9;
    else if (winterDoy === null) isSummer = true;
    else if (summerDoy === null) isSummer = false;
    else isSummer = summerDoy > winterDoy;

    var workMin, lunchStart, lunchEnd, offMin;
    if (isSummer) {
        workMin = parseClock(s.summer_work_start, DEFAULT_SUMMER_WORK);
        var sl = parseSpan(s.summer_lunch, DEFAULT_SUMMER_LUNCH);
        lunchStart = sl.start; lunchEnd = sl.end;
        offMin = parseClock(s.summer_off, DEFAULT_SUMMER_OFF);
    } else {
        workMin = parseClock(s.winter_work_start, DEFAULT_WINTER_WORK);
        var wl = parseSpan(s.winter_lunch, DEFAULT_WINTER_LUNCH);
        lunchStart = wl.start; lunchEnd = wl.end;
        offMin = parseClock(s.winter_off, DEFAULT_WINTER_OFF);
    }
    // 下班时间不晚于上班时间（含用户误填的跨零点班次 22:00–06:00）判为非法配置：
    // 原实现静默回退默认班次，用户看不出自己的设置没有生效。现在打上 invalid 标记，
    // 由 computeState 在底部明确提示；跨零点班次本插件不支持（进度条按当天分钟轴线性映射，
    // 无法表达跨日读数），故仍回退，但不再静默。
    var invalid = false;
    if (!(offMin > workMin)) {
        invalid = true;
        workMin = isSummer ? DEFAULT_SUMMER_WORK : DEFAULT_WINTER_WORK;
        offMin = workMin + 8 * 60;
    }
    return {
        isSummer: isSummer,
        mode: isSummer ? 'summer' : 'winter',
        modeLabel: isSummer ? '夏令时' : '冬令时',
        invalid: invalid,
        workMin: workMin,
        lunchStart: lunchStart,
        lunchEnd: lunchEnd,
        offMin: offMin
    };
}

// 休息日大字：2 天 3 小时 / 3 小时 20 分 / 40 分
function restSpanText(total) {
    var t = Math.max(0, Math.round(total));
    var days = Math.floor(t / 1440);
    var h = Math.floor((t % 1440) / 60);
    var mi = t % 60;
    if (days > 0) return days + ' 天' + (h > 0 ? ' ' + h + ' 小时' : '');
    if (h > 0) return h + ' 小时' + (mi > 0 ? ' ' + mi + ' 分' : '');
    return mi + ' 分';
}

function computeState(input) {
    input = input || {};
    var s = input.settings || {};
    var tz = input.tz || {};
    var prev = (input.storage && typeof input.storage === 'object') ? input.storage : null;

    // 设置项「工作日」：一周七天多选，勾选为工作日、未勾选为休息日（优先级低于调休补班日与法定节假日）
    var workdays = parseWorkdays(s.workdays);
    // 工作日一天都没勾选（且不是「从未设置」）＝ 全周不勾，下游统一显示「找个班上吧」
    var allRest = !workdays.unset && !maskHasAny(workdays.mask);

    // 节假日数据随包内置，无需授权：plugin.json 的 data 声明后由宿主通过 input.data 交付
    var cal = parseHolidays(input.data ? input.data['holidays.json'] : null);
    // 设置项「参考法定节假日」关闭时置空，判定退化为纯按 workdays 勾选
    if (!parseUseHolidays(s.use_holidays)) cal = { rests: [], works: [], ready: false };
    // 全周休息同样置空（等价于不参考节假日），否则近期恰好有调休补班日时会凭空冒出一个「某日上班」
    if (allRest) cal = { rests: [], works: [], ready: false };
    var sourceReady = cal.ready;

    var title = trimText(s.title) || '下班';
    var offTz = (typeof tz.offset_minutes === 'number') ? tz.offset_minutes : 480;
    var nowMs = (typeof input.now === 'number' && isFinite(input.now)) ? input.now : Date.now();

    // 沙箱内的时区可能不是本地时区，统一用 now + 时区偏移后按 UTC 读法取本地时间
    var local = new Date(nowMs + offTz * 60000);
    var y = local.getUTCFullYear();
    var mo = local.getUTCMonth() + 1;
    var d = local.getUTCDate();
    var curMin = local.getUTCHours() * 60 + local.getUTCMinutes();
    // 秒级读数用：当天本地时间的总秒数（时区沿用上面的 offTz，不写死 UTC+8）
    var curSec = curMin * 60 + local.getUTCSeconds();
    var todayDoy = dayOfYear(y, mo, d);

    // 每个令时共三项：上午上班时间、午休时间段、下午下班时间（跨令时判定统一在 scheduleAt 里）
    var sch = scheduleAt(s, y, mo, d);
    var schInvalid = sch.invalid === true;
    var isSummer = sch.isSummer;
    var mode = sch.mode;
    var modeLabel = sch.modeLabel;
    var workMin = sch.workMin;
    var lunchStart = sch.lunchStart;
    var lunchEnd = sch.lunchEnd;
    var offMin = sch.offMin;

    var remain = offMin - curMin;

    // 午休分段：只有落在班次内且顺序合法时才启用，否则退化成单条进度条
    var split = lunchStart > workMin && lunchEnd > lunchStart && lunchStart < offMin;
    if (split && lunchEnd > offMin) lunchEnd = offMin;

    var spanTotal = offMin - workMin;
    if (!(spanTotal > 0)) spanTotal = 8 * 60;

    var effectiveTotal = split ? (lunchStart - workMin) + (offMin - lunchEnd) : spanTotal;
    if (!(effectiveTotal > 0)) { split = false; effectiveTotal = spanTotal; }

    var elapsed;
    if (curMin <= workMin) elapsed = 0;
    else if (curMin >= offMin) elapsed = effectiveTotal;
    else if (!split) elapsed = curMin - workMin;
    else if (curMin <= lunchStart) elapsed = curMin - workMin;
    else if (curMin <= lunchEnd) elapsed = lunchStart - workMin;
    else elapsed = (lunchStart - workMin) + (curMin - lunchEnd);
    elapsed = clamp(elapsed, 0, effectiveTotal);

    var progress = effectiveTotal > 0 ? elapsed / effectiveTotal : 0;

    var phase;
    if (curMin < workMin) phase = 'before';
    else if (split && curMin >= lunchStart && curMin < lunchEnd) phase = 'lunch';
    else if (remain > 0) phase = 'working';
    else if (remain === 0) phase = 'now';
    else phase = 'done';

    // 两个色段的已过进度（各自 0—1）
    var morningShare = split ? clamp((clamp(curMin, workMin, lunchStart) - workMin) / Math.max(1, lunchStart - workMin), 0, 1) : 0;
    var afternoonShare = split ? clamp((clamp(curMin, lunchEnd, offMin) - lunchEnd) / Math.max(1, offMin - lunchEnd), 0, 1) : 0;
    var singleShare = split ? 0 : clamp(elapsed / Math.max(1, spanTotal), 0, 1);

    var caption, big, pinText, hint, rangeText;
    // 小岛静态文案是否降字号起排：仅「工作日一天都没勾选」这一分支需要（5 个汉字在 13 号下会超宽）
    var pinTiny = false;
    // 小岛常驻读数是否为秒级倒计时：为真时把结束时刻交给宿主 countdown 绑定，
    // 由宿主本地每秒渲染 HH:MM:SS；插件刷新粒度最短 60 秒（manifest refreshSeconds 下限），
    // 自拼的秒数串在两次刷新之间不会跳动，必须走绑定
    var pinSecTick = false;
    // 当前阶段的结束时刻，单位「本地当日秒数」；返回前换算成 epoch 秒交给绑定
    var pinTargetSec = 0;
    // 倒计时归零那一刻要表达的文案（开工了 / 下班了）。
    // 注意：宿主 canvas 绑定的 countdown 只接受 target_at + format，无法通过 done_label 自定义
    // 到期文案，因此这里不交给绑定，而是让到期所在的这一分钟直接输出这句静态文案。
    var pinDoneText = '';
    // 倒计时最后 1 分钟要表达的文案：按本阶段「要去做什么」区分，
    // 下班阶段是「就要下班」，其余阶段都是「就要开工」
    var pinSoonText = '';
    // 倒计时已进入最后 1 分钟：宿主对到期的绑定会渲染自己的默认文案（「结束」），
    // 故此时不再输出绑定，改用静态短文案过渡，避免露出「结束」
    var pinLastMinute = false;
    if (phase === 'before') {
        caption = clockText(workMin) + ' 开工，还没到点';
        big = '未开始';
        pinText = secSpan(workMin * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = workMin * 60;
        pinSoonText = '就要开工';
        hint = '距上班 ' + humanSpan(workMin - curMin);
        rangeText = '上午';
    } else if (phase === 'lunch') {
        caption = '午休中 · 距离' + title;
        big = humanSpan(remain);
        pinText = secSpan(lunchEnd * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = lunchEnd * 60;
        pinSoonText = '就要开工';
        hint = clockText(lunchEnd) + ' 开始下午班';
        rangeText = '午休';
    } else if (phase === 'working') {
        caption = '距离' + title;
        big = humanSpan(remain);
        pinText = secSpan(offMin * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = offMin * 60;
        pinSoonText = '就要下班';
        // 上班倒计时 / 午休倒计时刚刚归零的那一分钟，先给一句「开工了」，下一分钟恢复距下班倒计时
        if (curMin === workMin || (split && curMin === lunchEnd)) pinDoneText = '开工了';
        // 未到下班时间不可能「已过 100%」：Math.round 会把 99.8% 舍入成 100%，
        // 导致 17:29 就显示「今日已过 100%」。改为向下取整，并在 remain > 0 时封顶 99%
        var pct = Math.floor(progress * 100 + 1e-9);
        if (pct < 0) pct = 0;
        if (pct > 99 && remain > 0) pct = 99;
        hint = '今日已过 ' + pct + '%';
        rangeText = curMin < lunchStart ? '上午' : '下午';
    } else if (phase === 'now') {
        caption = '到点了';
        big = '可以走了';
        // 到点这一分钟小岛直接说「下班了」，下一分钟再切到「已下班」
        pinDoneText = '下班了';
        pinText = pinDoneText;
        hint = '就是现在';
        rangeText = '下午';
    } else {
        caption = '已经' + title;
        big = humanSpan(-remain);
        pinText = '已' + title;
        hint = '今天辛苦了';
        rangeText = '下班后';
    }

    // 今天休息：显示距下一个工作日上班（开工）的总时长
    var restday = !isWorkday(cal, y, mo, d, workdays);
    var footText = '';
    if (restday) {
        phase = 'restday';
        // 休息日不存在「归零那一分钟」的静态文案：pinDoneText / pinSoonText 都是工作日各阶段的产物
        // （到点这一分钟「下班了」、归零前最后 1 分钟「就要下班 / 就要开工」）。走进休息日必须先清空，
        // 否则 toPinned 里 pinDoneText 优先级最高，会让「休息日 / 假期末日」的下班整分钟显示「下班了」。
        pinDoneText = '';
        pinSoonText = '';
        pinLastMinute = false;
        var nw = nextWorkdayInfo(cal, y, mo, d, workdays);
        // 法定节假日名称（如「元旦」）：仅 rests 中带 name 的绝对日期条目命中时非空，
        // 普通周末、旧纯字符串条目、MM-DD 条目均为空串，后续文案完全按原逻辑走
        var restNm = restNameOf(cal.rests, y, mo, d);
        rangeText = '休息';
        if (nw) {
            var gap = nw.gap;
            var ny = nw.y, nm = nw.mo, nd = nw.d;
            var nextWork = scheduleAt(s, ny, nm, nd).workMin; // 该工作日可能落在另一令时，取其上班时间
            var totalMin = Math.max(0, gap * 1440 + nextWork - curMin);
            var nextWeek = WEEK[new Date(Date.UTC(ny, nm - 1, nd)).getUTCDay()];
            // 副行：法定节假日给出「名称假期」（如「元旦假期」），普通周末仍是「今天休息」；
            // 大字始终是距下一个工作日的时长，不因名称改变
            caption = restNm ? restNm + '假期' : '今天休息';
            big = restSpanText(totalMin);
            // 副行：明天开工保留「明天」，隔 2 天以上补出间隔天数，长假不再只给星期几
            if (gap === 1) hint = '明天 ' + clockText(nextWork) + ' 上班';
            else hint = gap + ' 天后 ' + nextWeek + ' ' + clockText(nextWork) + ' 上班';
            // 假期最后一天 15:00 起，小岛改为距明天上班的秒级倒计时；其余休息日只显示「休息」
            if (gap === 1 && curMin >= LEAVE_SWITCH_MIN) {
                pinText = secSpan(gap * 1440 * 60 + nextWork * 60 - curSec);
                pinSecTick = true;
                pinTargetSec = gap * 1440 * 60 + nextWork * 60;
                // 只有这一条分支会进倒计时，故「就要开工」也只在这里赋，休息日本身不再残留「就要下班」
                pinSoonText = '就要开工';
            } else {
                // 常驻小岛：假期命中名称时直接显示名称（如「元旦」），普通周末仍是「休息」；
                // 秒级倒计时分支（gap===1 且已过 LEAVE_SWITCH_MIN）优先，仍显示读数
                pinText = restNm ? restNm : '休息';
                pinSecTick = false;
                pinTargetSec = 0;
            }
            remain = totalMin;
            // 底部：假期第 N 天（从今天往前数连续休息日天数，含今天）；清单缺失无法回溯时退化为「假期中」
            var streak = sourceReady ? restStreakDays(cal, y, mo, d, workdays) : 0;
            footText = streak >= 1 ? '假期第 ' + streak + ' 天' : '假期中';
        } else {
            // 无下次上班日（工作日一天都没勾选）：不显示任何具体上班时间与倒计时，
            // 说明文案、大字、副行、底部脚注、常驻小岛全部统一为「找个班上吧」。
            // 此状态下 restStreakDays 会一直回溯到上限，故不再计算「假期第 N 天」，避免显示无意义的巨大天数。
            caption = '找个班上吧';
            big = '找个班上吧';
            hint = '找个班上吧';
            pinText = '找个班上吧';
            // 小岛画布仅 68 宽、可用 53，5 个汉字在 13 号下约 65px 会被截断，此状态改用 10 号起排
            pinTiny = true;
            pinSecTick = false;
            pinTargetSec = 0;
            remain = 0;
            footText = '找个班上吧';
        }
    } else {
        // 工作日底部：距放假天数。起点 = 休息段前一个工作日的下班时刻（按该工作日令时取）
        var firstRest = shiftDay(y, mo, d, 1);
        var startMin = null, startGap = 0;
        if (!isWorkday(cal, firstRest.y, firstRest.mo, firstRest.d, workdays)) {
            startMin = offMin; // 明天就放假，起点是今天的下班时刻
            startGap = 0;
        } else {
            var nr = nextRestDayInfo(cal, y, mo, d, workdays);
            if (nr) {
                var lastWork = shiftDay(y, mo, d, nr.gap - 1);
                startMin = scheduleAt(s, lastWork.y, lastWork.mo, lastWork.d).offMin;
                startGap = nr.gap - 1;
            }
        }
        // 七天全勾为工作日、又没参考节假日（或数据区间内整段没有休息日）时，
        // 400 天扫描也找不到休息日，原来的「假期未知」分不清是「算不出」还是「真的没有休息日」
        if (startMin === null) footText = '暂无休息日';
        else {
            var leftMin = startGap * 1440 + startMin - curMin;
            footText = leftMin <= 0 ? '已放假' : '距放假 ' + Math.ceil(leftMin / 1440) + ' 天';
        }
    }

    // storage 里的读数只在上一次刷新当天才有比较意义：跨天之后 prev.remain 是昨天那一刻的
    // 剩余分钟，拿它和今天的 remain <= 0 相减，会把「昨天还剩一小时」与「今天已过下班点」
    // 凑成一个假事件——昨天关机、今天开机就误报「到点了，今天可以走了」。
    // 故只有 prev.day 与今天同日时才做基线比较，跨天一律重新开始。
    var dayKey = y + '-' + pad2(mo) + '-' + pad2(d);
    var prevSameDay = !!prev && prev.day === dayKey;
    var note;
    // 配置非法优先于其它提示：当前展示的班次已被回退成默认值，必须先让用户知道
    if (schInvalid) note = '下班早于上班，已用默认';
    else if (prevSameDay && !restday) {
        if (prev.mode && prev.mode !== mode) note = '已切到' + modeLabel + '，' + clockText(offMin) + ' 下班';
        else if (typeof prev.remain === 'number' && prev.remain > 0 && remain <= 0) note = '到点了，今天可以走了';
    }
    // 法定节假日数据覆盖不足时不再静默：开启「参考法定节假日」且今天已晚于数据覆盖的最后一天，
    // 判定会退化为「只按工作日勾选」，用户看不出春节等假期为何没被识别，故在底部一行给出提示。
    // 只写底部提示，不影响大字、副行与任何判定逻辑；数据边界见 holidayDataMax（updated 与数据末日取较晚者）
    if (!schInvalid && parseUseHolidays(s.use_holidays) && cal.ready && cal.dataMax > 0
        && (y * 10000 + mo * 100 + d) > cal.dataMax) {
        note = '节假日数据需更新';
    }

    // 剩余不足 1 分钟：本分钟内就会归零，宿主会把到期后的绑定渲染成默认的「结束」，
    // 而绑定字段无法自定义该文案，故提前改走静态短文案（见 toPinned）
    pinLastMinute = pinSecTick && (pinTargetSec - curSec) <= 60;

    // 结束时刻换算成 epoch 秒：now 的 epoch 秒减去本地当日已过秒数，即本地午夜基准
    var pinTargetAt = pinSecTick ? (Math.floor(nowMs / 1000) - curSec + pinTargetSec) : 0;

    return {
        title: title,
        mode: mode,
        modeLabel: modeLabel,
        offMin: offMin,
        workMin: workMin,
        lunchStart: lunchStart,
        lunchEnd: lunchEnd,
        split: split,
        remain: remain,
        phase: phase,
        progress: progress,
        morningShare: morningShare,
        afternoonShare: afternoonShare,
        singleShare: singleShare,
        caption: caption,
        big: big,
        pinText: pinText,
        hint: hint,
        rangeText: rangeText,
        footText: footText,
        offText: clockText(offMin),
        workText: clockText(workMin),
        lunchText: clockText(lunchStart) + '–' + clockText(lunchEnd),
        dateLabel: mo + '月' + d + '日 ' + WEEK[local.getUTCDay()],
        note: note,
        curMin: curMin,
        curSec: curSec,
        pinSecTick: pinSecTick,
        pinTargetAt: pinTargetAt,
        pinDoneText: pinDoneText,
        pinSoonText: pinSoonText,
        pinLastMinute: pinLastMinute,
        pinTiny: pinTiny,
        restday: restday,
        sourceReady: sourceReady,
        day: dayKey
    };
}

// 进度条横坐标：按当天班次跨度映射
function xAt(st, minute) {
    var span = st.offMin - st.workMin;
    if (!(span > 0)) span = 8 * 60;
    return TRACK_X + TRACK_W * clamp((minute - st.workMin) / span, 0, 1);
}

function toCanvas(st) {
    var nodes = [];
    var dim = st.phase === 'done' || st.phase === 'now' || st.phase === 'restday';
    var resting = st.phase === 'restday';
    // 状态色：工作日蓝 / 休息日暖橙；大字、副行、底部行、右栏高亮统一取 accent
    var accent = resting ? RESTDAY_ACCENT : WORKDAY_ACCENT;
    var accentFill = dim ? '$muted' : accent;
    var curMin = (typeof st.curMin === 'number') ? st.curMin : st.offMin - st.remain;

    // 左栏 · 令时徽标（外环 + 内点）+ 标签
    nodes.push({ circle: [13, 14, 5.2], stroke: accentFill, width: 1.4, opacity: 0.5 });
    var badgeDot = { circle: [13, 14, 2.6], fill: accentFill };
    if (!dim) badgeDot.glow = accent;
    nodes.push(badgeDot);
    nodes.push({ text: st.modeLabel, at: [22, 18], size: SIZE_MODE_LABEL, weight: 650, fill: accentFill, max_width: 120 });

    // 左栏 · 说明文案（法定节假日为「清明节假期」这类 5 字文案，按需收字号避免被省略号截断）
    nodes.push({ text: st.caption, at: [8, 46], size: fitTextSize(st.caption, SIZE_CAPTION, LEFT_TEXT_W), fill: '$muted', max_width: LEFT_TEXT_W });

    // 左栏 · 大数字读数
    if (resting) {
        // 休息日：大字是到下一个工作日下班的天数跨度，超长文案等比缩字号以免溢出左栏；原单位行改为下一个工作日说明
        var restBigSize = fitTextSize(st.big, SIZE_BIG_REST, LEFT_TEXT_W);
        nodes.push({ text: st.big, at: [8, 90], size: restBigSize, weight: 800, fill: accent, max_width: LEFT_TEXT_W });
        // 副行可能带间隔天数（如「9 天后 周二 09:00 上班」），按需收字号避免末尾被省略号截断
        nodes.push({ text: st.hint, at: [8, 110], size: fitTextSize(st.hint, SIZE_SUB, LEFT_TEXT_W), fill: accent, max_width: LEFT_TEXT_W });
    } else {
        var mins;
        if (st.phase === 'before') mins = st.workMin - curMin;
        else if (st.phase === 'working' || st.phase === 'lunch') mins = st.remain;
        else if (st.phase === 'now') mins = 0;
        else mins = -st.remain;
        if (!(mins >= 0)) mins = 0;

        var hh = Math.floor(mins / 60);
        var mm = mins % 60;
        var bigValue = hh > 0 ? hh + ':' + pad2(mm) : '' + mm;
        var unitText = hh > 0 ? '小时 : 分钟' : '分钟';

        var bigSize = fitTextSize(bigValue, SIZE_BIG_WORKDAY, LEFT_TEXT_W);
        nodes.push({ text: bigValue, at: [8, 90], size: bigSize, weight: 800, fill: accent, max_width: LEFT_TEXT_W });
        nodes.push({ text: unitText, at: [8, 110], size: SIZE_SUB, fill: accent, max_width: LEFT_TEXT_W });
    }

    // 左栏 · 底部一行（有状态提示优先展示，否则展示距放假天数 / 假期第 N 天）
    // 底部提示均为短文案（最长「节假日数据需更新」），左栏宽度足够，不再为长提示放宽行宽
    var footLine = st.note ? st.note : (st.footText || '');
    nodes.push({ text: footLine, at: [8, 150], size: SIZE_FOOT, fill: accent, max_width: LEFT_TEXT_W });

    // 右栏 · 日期星期
    nodes.push({ text: st.dateLabel, at: [379, 18], size: SIZE_DATE, fill: '$muted', align: 'right', max_width: 190 });

    // 右栏 · 竖轴
    nodes.push({ line: [172, 38, 172, 144], stroke: '$muted', width: 1, cap: 'round' });

    // 右栏 · 分段节点（三段 / 未分段两段）
    var rows;
    if (st.split) {
        var morningLive = !resting && curMin >= st.workMin && curMin < st.lunchStart;
        var lunchLive = !resting && curMin >= st.lunchStart && curMin < st.lunchEnd;
        var afternoonLive = !resting && curMin >= st.lunchEnd && curMin < st.offMin;

        rows = [
            { y: 46, name: '上午', span: st.workText + '–' + clockText(st.lunchStart), live: morningLive, color: accent, passed: !resting && curMin >= st.lunchStart },
            { y: 92, name: '午休', span: st.lunchText, live: lunchLive, color: '$muted', passed: !resting && curMin >= st.lunchEnd },
            { y: 138, name: '下午', span: clockText(st.lunchEnd) + '–' + st.offText, live: afternoonLive, color: accent, passed: !resting && curMin >= st.offMin }
        ];
    } else {
        rows = [
            { y: 60, name: '上班', span: st.workText + '–' + st.offText, live: !resting && curMin >= st.workMin && curMin < st.offMin, color: accent, passed: !resting && curMin >= st.offMin },
            { y: 120, name: '下班后', span: st.offText + ' 之后', live: !resting && curMin >= st.offMin, color: '$muted', passed: false }
        ];
    }

    for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var rowFill = row.live ? row.color : '$muted';
        // 节点区分三种状态：当前进行中 = 实心 + 光晕；已过 = 实心；未到（含休息日全部）= 空心
        if (!resting && row.live) {
            nodes.push({ circle: [172, row.y - 4, 4], fill: accent, glow: accent });
        } else if (!resting && row.passed) {
            nodes.push({ circle: [172, row.y - 4, 4], fill: accent });
        } else {
            nodes.push({ circle: [172, row.y - 4, 4], stroke: '$muted', width: 1.4 });
        }
        nodes.push({ text: row.name, at: [186, row.y], size: SIZE_ROW, weight: row.live ? 800 : 650, fill: rowFill, max_width: 60 });
        nodes.push({ text: row.span, at: [379, row.y], size: SIZE_ROW, align: 'right', fill: '$muted', max_width: 170 });
    }

    // 底部 · 横跨整页的进度条（休息日完全不绘制）
    if (!resting) {
        var barProgress = st.progress;
        if (!(barProgress >= 0)) barProgress = 0;
        if (barProgress > 1) barProgress = 1;
        nodes.push({ rect: [8, 160, 371, 5], r: 2.5, fill: accent, opacity: 0.18 });
        if (barProgress > 0) {
            nodes.push({ rect: [8, 160, 371 * barProgress, 5], r: 2.5, fill: accent });
        }
        var barKnob = { circle: [8 + 371 * barProgress, 162.5, 3.2], fill: '#FFFFFF', stroke: accent, width: 1.6 };
        if (!dim) barKnob.glow = accent;
        nodes.push(barKnob);
    }

    // 右栏 · 时间轴下方小字：工作日展示今日已过进度（原在左栏底部），休息日不显示
    if (!resting && st.hint) {
        nodes.push({ text: st.hint, at: [379, 150], size: SIZE_SMALL, fill: '$muted', align: 'right', max_width: 190 });
    }

    return { height: PAGE_HEIGHT, nodes: nodes };
}

// 小岛常驻只显示剩余时长，不显示下班时间点
function toPinned(st) {
    var resting = st.phase === 'restday';
    // 小岛常驻文本跟随状态色：休息日暖橙；工作日强调蓝，已下班/午休/当前时刻沿用弱化的灰
    var dim = st.phase === 'lunch' || st.phase === 'done' || st.phase === 'now' || resting;
    var color = resting ? RESTDAY_ACCENT : (dim ? '$muted' : WORKDAY_ACCENT);
    var nodes = [{ circle: [5, 11, 2.8], fill: color }];
    if (st.pinTargetAt > 0) {
        // 宿主对已到期的 countdown 绑定会渲染固定文案（默认「结束」），且绑定只接受
        // target_at + format、无法自定义该文案。因此两种时刻改走静态文本：
        // ① 归零所在的这一分钟（pinDoneText：开工了 / 下班了）；
        // ② 归零前最后 1 分钟（pinSoonText：就要开工 / 就要下班）。
        // 到期后由下一次分钟级刷新接上「到点了 / 已经下班」，全程不会露出「结束」
        var pinStatic = st.pinDoneText
            ? st.pinDoneText
            : (st.pinLastMinute === true ? (st.pinSoonText ? st.pinSoonText : st.pinText) : '');
        if (pinStatic) {
            // 静态短文案（开工了 / 下班了 / 就要下班）也要过宽度自适应：
            // 「就要下班」这类 4 字文案在自定义字体度量下同样可能贴边
            var pinFit = fitPinnedText(pinStatic);
            return {
                canvas: {
                    width: PIN_CANVAS_W,
                    nodes: nodes.concat([
                        { text: pinFit.text, at: [PIN_TEXT_X, 16], size: pinFit.size, weight: 700, fill: color, max_width: 56 }
                    ])
                }
            };
        }
        // 秒级读数交给宿主 countdown 绑定，由宿主本地每秒渲染 HH:MM:SS，
        // 不依赖插件的 60 秒刷新节拍。
        // text 必须是占位符：宿主靠把节点里的 {绑定名} 替换成绑定值来渲染，
        // 写成真实读数就不会替换，读数退回静态、不再跳动。
        // 绑定名取 6 位数字（不是 'pin' 这类短文）：占位符 {073000} 共 8 个字符，
        // 与 HH:MM:SS 读数等长，宿主替换后不会因为占位符过短而撑不开画布。
        // 宽度改为固定 68（起点 x=11 + 读数实测 50~56），不再开 fit_width：
        // 宿主对带 binds 的画布按占位符字面宽度测出的值偏大，会在右侧留白，
        // 固定 68 可让读数右端紧贴画布边缘。
        // 说明：宿主 canvas 绑定的 countdown 结构只接受 target_at + format 两个字段
        // （多传字段会导致 pinned 结构校验失败），因此无法用 done_label 指定到期文案。
        return {
            canvas: {
                width: 68,
                binds: {
                    '073000': { countdown: { target_at: st.pinTargetAt, format: 'HH:mm:ss' } }
                },
                nodes: nodes.concat([
                    { id: '073000', text: '{073000}', at: [11, 16], size: 13, weight: 700, fill: color, max_width: 56 }
                ])
            }
        };
    }
    // 静态主文案：pinText 会被自定义标题拉长（标题「下班回家」→「已下班回家」5 字），
    // 在 13 号下约 65px，11+65=76 已越过画布 68，宿主会把字截掉一半，故统一做宽度自适应；
    // 「找个班上吧」这类 5 汉字长文案（pinTiny）直接以 10 号起排，稳放在 53 的可用宽内
    var pinFitText = fitPinnedText(st.pinText, st.pinTiny ? PIN_SIZE_MIN : PIN_SIZE);
    return {
        canvas: {
            width: PIN_CANVAS_W,
            nodes: nodes.concat([
                { text: pinFitText.text, at: [PIN_TEXT_X, 16], size: pinFitText.size, weight: 700, fill: color, max_width: 56 }
            ])
        }
    };
}

function refresh(input) {
    var st = computeState(input);
    var nowMs = (typeof input.now === 'number' && isFinite(input.now)) ? input.now : Date.now();
    // 插件侧刷新维持分钟级：宿主的 countdown 绑定自己每秒渲染秒数，
    // 且宿主会把 next_refresh_at 夹到「本次刷新 + refreshSeconds」下限，秒级请求不会生效
    var nextRefreshAt = (Math.floor(nowMs / 60000) + 1) * 60;
    return {
        canvas: toCanvas(st),
        pinned: toPinned(st),
        next_refresh_at: nextRefreshAt,
        storage: {
            day: st.day,
            mode: st.mode,
            workMin: st.workMin,
            offMin: st.offMin,
            remain: st.remain,
            restday: st.restday === true,
            sourceReady: st.sourceReady === true,
            updatedAt: nowMs
        }
    };
}
