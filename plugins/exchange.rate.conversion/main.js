// 汇率换算 · 岛仔插件（api 1 / QuickJS）
//
// 每次 refresh / action 都从头运行，只依据入参计算；
// 需要跨次记住的内容（汇率表、选中的货币对、展开的下拉列表）放进返回的 storage。
//
// 岛上一行：状态圆点 + 货币对 + 汇率（pinned.canvas，高 22）
// 展开态：左侧输入金额、右侧换算结果，画布自绘（canvas + status.page）

// 代码 → [中文名, 符号]
var CURRENCIES = {
    CNY: ["人民币", "¥"], USD: ["美元", "$"], EUR: ["欧元", "€"], JPY: ["日元", "JP¥"],
    GBP: ["英镑", "£"], HKD: ["港币", "HK$"], KRW: ["韩元", "₩"], AUD: ["澳元", "A$"],
    CAD: ["加元", "C$"], SGD: ["新加坡元", "S$"],
    TWD: ["新台币", "NT$"], MOP: ["澳门元", "MOP$"], THB: ["泰铢", "฿"], MYR: ["林吉特", "RM"],
    PHP: ["比索", "₱"], VND: ["越南盾", "₫"], INR: ["卢比", "₹"], RUB: ["卢布", "₽"],
    CHF: ["瑞郎", "CHF"], NZD: ["新西兰元", "NZ$"], SEK: ["瑞典克朗", "kr"], NOK: ["挪威克朗", "kr"],
    DKK: ["丹麦克朗", "kr"], BRL: ["雷亚尔", "R$"], MXN: ["墨西哥比索", "MX$"], TRY: ["里拉", "₺"],
    ZAR: ["兰特", "R"], AED: ["迪拉姆", "AED"], SAR: ["里亚尔", "SAR"], XAU: ["黄金", "XAU"]
};

// 小数位按计价惯例，没列出的默认 2 位
var DECIMALS = {
    JPY: 0, KRW: 0, VND: 0, TWD: 0, CLP: 0, COP: 0, HUF: 0,
    KWD: 3, BHD: 3, OMR: 3, JOD: 3, XAU: 4
};

// 全球汇率：按世界银行名义 GDP 顺位排的前 50 个经济体货币。
// 欧元区各国共用 EUR，合并为一档，再按顺位往下补足 50 种。
var RANKING = [
    ["美国", "USD"], ["中国", "CNY"], ["欧元区", "EUR"], ["日本", "JPY"],
    ["印度", "INR"], ["英国", "GBP"], ["加拿大", "CAD"], ["巴西", "BRL"],
    ["俄罗斯", "RUB"], ["韩国", "KRW"], ["澳大利亚", "AUD"], ["墨西哥", "MXN"],
    ["印度尼西亚", "IDR"], ["沙特", "SAR"], ["土耳其", "TRY"], ["瑞士", "CHF"],
    ["波兰", "PLN"], ["中国台湾", "TWD"], ["阿根廷", "ARS"], ["瑞典", "SEK"],
    ["泰国", "THB"], ["以色列", "ILS"], ["阿联酋", "AED"], ["新加坡", "SGD"],
    ["挪威", "NOK"], ["孟加拉", "BDT"], ["越南", "VND"], ["马来西亚", "MYR"],
    ["菲律宾", "PHP"], ["丹麦", "DKK"], ["南非", "ZAR"], ["哥伦比亚", "COP"],
    ["罗马尼亚", "RON"], ["埃及", "EGP"], ["智利", "CLP"], ["巴基斯坦", "PKR"],
    ["捷克", "CZK"], ["尼日利亚", "NGN"], ["秘鲁", "PEN"], ["哈萨克斯坦", "KZT"],
    ["乌克兰", "UAH"], ["卡塔尔", "QAR"], ["科威特", "KWD"], ["摩洛哥", "MAD"],
    ["匈牙利", "HUF"], ["斯里兰卡", "LKR"], ["乌兹别克斯坦", "UZS"],
    ["肯尼亚", "KES"], ["埃塞俄比亚", "ETB"], ["加纳", "GHS"]
];

// 货币选择列表：港币、澳门元等常用币不在 50 国名单里，补在最前面，
// 后面接上 50 国名单并按代码去重，两种入口共用同一份数据。
var PICKER_ALL = (function () {
    var head = [["人民币", "CNY"], ["港币", "HKD"], ["澳门元", "MOP"]];
    var list = head.slice();
    var seen = {};
    for (var i = 0; i < head.length; i++) seen[head[i][1]] = true;
    for (var j = 0; j < RANKING.length; j++) {
        var code = RANKING[j][1];
        if (seen[code]) continue;
        seen[code] = true;
        list.push(RANKING[j]);
    }
    return list;
})();

// 颜色只用来表达状态，其余交给皮肤的中性色
var DOT_OK = "#4CD07D";
var DOT_BAD = "#F0A23A";

var CACHE_HOURS = 12;

// 金额上限，与设置项一致
var MAX_AMOUNT = 100000000;

// 默认金额：第一次进来没有设置也没有手输时用它
var DEFAULT_AMOUNT = 100;

// 金额区排版：符号右对齐贴到数字左边，数字固定从 AMOUNT_X 起。
// 输入框 rect 也从 AMOUNT_X 起，所以编辑时符号留在框外照常显示。
// 宽度按「2.31万」「23.10万」这类缩写后最长形态留足，五位数以上才不会挤。
var AMOUNT_X = 40;
var AMOUNT_W = 96;
var AMOUNT_SIZE = 26;
// 货币符号可用宽度：从左边缘到输入框之前
var SYMBOL_W = AMOUNT_X - 8;
// 金额最低字号。百万级金额缩写后形如 123.46万，18 号放不进 96px，降到 13 才完整
var AMOUNT_MIN = 13;

// 界面上的可选货币代码（与 PICKER_ALL 一致），用来校验设置页传来的值
var KNOWN_CODES = (function () {
    var out = {};
    for (var i = 0; i < PICKER_ALL.length; i++) out[PICKER_ALL[i][1]] = true;
    return out;
})();

// 清单声明的最小刷新间隔（秒），next_refresh_at 不早于它
var MIN_REFRESH_SECONDS = 1800;

// ---------------------------------------------------------------- 基础

function text(value) {
    if (value === undefined || value === null) return "";
    return String(value).replace(/[\r\n\t]/g, " ").trim();
}

function pad2(n) { return n < 10 ? "0" + n : String(n); }

function toNumber(value) {
    var raw = text(value).replace(/,/g, "");
    if (!raw) return NaN;
    var n = Number(raw);
    return isFinite(n) ? n : NaN;
}

// 用户在画布里手输的金额：允许空串、逗号、空格和全角数字
function parseAmount(value) {
    var raw = text(value);
    // 空白一律视为「没输入」，返回 NaN 让调用方保留原金额
    if (!raw) return NaN;
    // 全角数字和全角句点转成半角
    raw = raw.replace(/[０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    }).replace(/[。．]/g, ".").replace(/\s/g, "");
    // 逗号只在标准千分位位置时当分隔符去掉；单独一个逗号且后面只有 1-2 位数字
    // （欧洲写法 1,5）按小数点处理，避免把 1.5 放大成 15。
    // 「1.234,56」这类混合写法歧义太大，直接判为无效，让用户重填而不是算错。
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw)) {
        raw = raw.replace(/,/g, "");
    } else if (/^-?\d+,\d{1,2}$/.test(raw)) {
        raw = raw.replace(",", ".");
    }
    if (!/^-?\d*\.?\d*$/.test(raw)) return NaN;
    // 只有符号、没有数字的写法（"."、"-"）也算无效
    if (!/\d/.test(raw)) return NaN;
    var n = Number(raw);
    // 负数和无法解析的都无效；0 是合法输入，按 0 换算
    if (!isFinite(n) || n < 0) return NaN;
    // 与设置项的上限保持一致，避免输入天文数字
    return n > MAX_AMOUNT ? MAX_AMOUNT : n;
}

// 三字母代码；认识的名字在 table 里，不认识的也放行，交给汇率表说话
function currencyCode(value) {
    var code = text(value).toUpperCase().replace(/\s+/g, "");
    return /^[A-Z]{3}$/.test(code) ? code : "";
}

// 设置页传来的货币代码：只认界面可选的那几种，避免填错后插件永久无汇率
function knownCode(value) {
    var code = currencyCode(value);
    return code && KNOWN_CODES[code] ? code : "";
}

function symbolOf(code) {
    var pair = CURRENCIES[code];
    return pair && pair[1] ? pair[1] : code + " ";
}

// 有没有专属符号：CHF / AED / SAR / XAU 的符号就是代码本身，
// 不能靠「符号等于代码加空格」来判断，否则这四种会走成前缀排版
function hasSymbol(code) {
    var pair = CURRENCIES[code];
    return !!(pair && pair[1] && pair[1] !== code);
}

function decimalsFor(code) {
    return DECIMALS[code] !== undefined ? DECIMALS[code] : 2;
}

function group(digits) {
    // 溢出到指数形式时（1e+21）不做千分位，否则会插进指数中间变成「1e,+21」
    if (digits.indexOf("e") >= 0 || digits.indexOf("E") >= 0) return digits;
    var negative = digits.charAt(0) === "-";
    if (negative) digits = digits.slice(1);
    var dot = digits.indexOf(".");
    var head = dot < 0 ? digits : digits.slice(0, dot);
    var tail = dot < 0 ? "" : digits.slice(dot);
    var out = "";
    for (var i = 0; i < head.length; i++) {
        if (i > 0 && (head.length - i) % 3 === 0) out += ",";
        out += head.charAt(i);
    }
    return (negative ? "-" : "") + out + tail;
}

function fmt(value, decimals) {
    if (!isFinite(value)) return "--";
    var floor = Math.pow(10, -decimals);
    // 极小值保留符号，否则负的极小值会显示成无符号的「<0.01」
    if (value !== 0 && Math.abs(value) < floor) {
        return (value < 0 ? "-<" : "<") + floor.toFixed(decimals);
    }
    return group(value.toFixed(decimals));
}

// 万/亿缩写正文：一万起用「万」；一千万以上、或万位进位成 1000.00万 的，改用「亿」
function wanText(value) {
    if (Math.abs(value) >= 10000000) return group((value / 100000000).toFixed(2)) + "亿";
    var wan = (value / 10000).toFixed(2);
    // 取绝对值判断，负数也要能进位到「亿」，否则会留下「-1000.00万」这种长串
    return Math.abs(Number(wan)) >= 1000 ? group((value / 100000000).toFixed(2)) + "亿" : wan + "万";
}

// 大数缩写：一万起用「万」，一千万起用「亿」，缩写后固定两位小数。
// 岛上一行放不下长数字，缩写后能稳定单行显示。
function moneyShort(code, value) {
    if (!isFinite(value)) return hasSymbol(code) ? symbolOf(code) + "--" : "-- " + code;

    var abs = Math.abs(value);
    var body;
    if (abs >= 100000000) {
        body = group((value / 100000000).toFixed(2)) + "亿";
    } else if (abs >= 10000) {
        body = wanText(value);
    } else {
        // 小额结果按货币惯例保留完整小数位（日元取整、其余两位）
        body = fmt(value, decimalsFor(code));
    }

    if (!hasSymbol(code)) return body + " " + code;
    return symbolOf(code) + body;
}

// 完整数值，供小字副行使用；整数不补零
function moneyFull(code, value) {
    // fmt 已经做过千分位，这里只去掉小数末尾的 .00
    var body = fmt(value, decimalsFor(code)).replace(/\.00$/, "");
    if (!hasSymbol(code)) return body + " " + code;
    return symbolOf(code) + body;
}

function plain(code, value) {
    return fmt(value, decimalsFor(code)) + " " + code;
}

// status.label：上限 40 字。超长时不能硬切——切点会落在数字或币种代码中间，
// 用户看到的是残缺数值。改为压缩金额侧、保留完整的「→ 目标币代码」。
function statusLabel(from, to, amount, value, hasData) {
    if (!hasData) return "汇率暂不可用";
    var full = plain(from, amount) + " → " + plain(to, value);
    if (full.length <= 40) return full;
    // 金额侧换成万/亿缩写再试一次
    var short = amountShort(amount) + " " + from + " → " + plain(to, value);
    if (short.length <= 40) return short;
    // 还放不下就只留「缩写金额 → 缩写结果 + 目标币」，中间省略
    var tail = amountShort(value) + " " + to;
    var head = amountShort(amount) + " " + from;
    var room = 40 - head.length - tail.length - 4;
    if (room >= 1) return head + " → " + tail;
    return tail.length <= 40 ? tail : tail.slice(0, 40);
}

// 汇率行文字：按量级自适应给够有效位，弱币→强币（1e-5 量级）不再一律显示「<0.0001」。
// 取整货币在汇率 ≥ 1 时保留 4 位小数（如 21.2300），与原来的显示习惯一致。
function rateText(code, value) {
    var base = decimalsFor(code);
    var abs = Math.abs(value);
    if (!(abs > 0)) return fmt(value, base);
    // 至少给出 4 位有效数字，最多 8 位小数，再按货币惯例补足
    var want = Math.max(base, Math.min(8, Math.max(0, 3 - Math.floor(Math.log(abs) / Math.LN10))));
    // 取整货币（JPY 等）的小汇率沿用 4 位；大汇率收成 2 位
    if (base === 0) want = abs >= 100 ? 2 : 4;
    return fmt(value, want);
}

// 时间戳 → 「21:04」，按本机时区
function clockText(seconds, offsetMinutes) {
    var ms = Number(seconds);
    if (!isFinite(ms) || ms <= 0) return "";
    var offset = isFinite(Number(offsetMinutes)) ? Number(offsetMinutes) : 0;
    // offset 超出 ±14 小时视为异常（宿主给错单位），按 UTC 显示而不是 NaN:NaN
    if (Math.abs(offset) > 14 * 60) offset = 0;
    var d = new Date(ms * 1000 + offset * 60000);
    if (isNaN(d.getTime())) return "";
    return pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
}

// ---------------------------------------------------------------- 取数

function rateOf(table, code) {
    if (!table) return NaN;
    var value = Number(table[code]);
    return isFinite(value) && value > 0 ? value : NaN;
}

// 表里 table[X] = 1 单位 fromBase 折合多少 X；改成相对 toBase 的表要整体除以 table[toBase]
function rebase(table, fromBase, toBase) {
    if (!table || !fromBase) return null;
    if (fromBase === toBase) return table;
    var anchor = rateOf(table, toBase);
    if (!isFinite(anchor)) return null;
    var out = {};
    for (var code in table) {
        var value = rateOf(table, code);
        if (isFinite(value)) out[code] = value / anchor;
    }
    // 锚点本身是 1；fromBase 只有在原表确实有报价时才写入，
    // 否则等于凭锚点反推出一个来源没给过的汇率
    out[toBase] = 1;
    if (rateOf(table, fromBase)) out[fromBase] = 1 / anchor;
    return out;
}

function readSource(source) {
    if (!source || typeof source !== "object") return { state: "offline" };
    var state = text(source.status) || "offline";
    if (state !== "ready") return { state: state };
    var raw = typeof source.text === "string" ? source.text : text(source.text);
    if (!raw) return { state: "empty" };
    var json;
    try { json = JSON.parse(raw); } catch (err) { return { state: "bad-json" }; }
    if (!json || typeof json !== "object") return { state: "bad-json" };
    // 接口在错误体里也会带 result / error-type，先判失败再读 rates，
    // 免得某个带部分 rates 的错误响应被当成正常报价
    if (json.result !== undefined && text(json.result).toLowerCase() !== "success") {
        return { state: "bad-json" };
    }
    if (text(json["error-type"]) || text(json.error)) return { state: "bad-json" };
    var rates = json.rates;
    if (!rates || typeof rates !== "object" || Array.isArray(rates)) return { state: "bad-json" };    var base = currencyCode(json.base_code || json.base);
    if (!base) return { state: "bad-json" };
    var table = {};
    var count = 0;
    for (var key in rates) {
        var code = currencyCode(key);
        if (!code) continue;
        var value = Number(rates[key]);
        if (!isFinite(value) || value <= 0) continue;
        table[code] = value;
        count++;    }
    if (!count) return { state: "bad-json" };
    // frankfurter 的 rates 不含基准货币本身
    if (table[base] === undefined) table[base] = 1;
    var stamp = text(json.date) || "";
    var next = Number(json.time_next_update_unix);
    // 报价时间：接口自己声明这份数据是什么时候的，用来判断「同一份响应」
    var quotedAt = Number(json.time_last_update_unix);
    // frankfurter v1 没有 time_last_update_unix，只有 date（YYYY-MM-DD）。
    // 用当天 00:00 UTC 的时间戳当报价标识，同一天的同一份响应就不会被当成新报价，
    // 用户在备用源接管期间反复操作也不会把缓存时间刷成现在。
    if (!(quotedAt > 0) && /^\d{4}-\d{2}-\d{2}$/.test(stamp)) {
        quotedAt = Math.floor(Date.parse(stamp + "T00:00:00Z") / 1000);
    }
    return {
        state: "ready", base: base, table: table, stamp: stamp,
        nextUpdate: isFinite(next) ? next : 0,
        quotedAt: isFinite(quotedAt) ? quotedAt : 0
    };
}

// 判断一张汇率表是否同时包含这两种货币的报价
function covers(table, a, b) {
    return !!table && isFinite(rateOf(table, a)) && isFinite(rateOf(table, b));
}

// 依次尝试数据源：只有能同时给出 from 和 to 报价的才接管。
// 返回 chosen（含来源键与报价时间）或 null。
function pickSource(sources, apiBase, from, to, keys) {
    var chosen = null;
    var failed = 0;
    var incomplete = 0;
    for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var result = readSource(sources ? sources[key] : null);
        if (result.state === "unconfigured") continue;
        if (result.state !== "ready") { failed++; continue; }
        var table = rebase(result.table, result.base, apiBase);
        if (!table) { failed++; continue; }
        // 备用源（frankfurter）只覆盖 30 种货币，缺澳门元、越南盾等；
        // 缺任何一种就跳过，不要用它顶替导致显示无汇率。
        if (!covers(table, from, to)) { incomplete++; continue; }
        if (chosen) continue;
        chosen = {
            key: key,
            table: table,
            stamp: result.stamp,
            nextUpdate: result.nextUpdate,
            quotedAt: result.quotedAt
        };
    }
    return { chosen: chosen, incomplete: incomplete };
}

// 只取槽里的元信息（报价时间、原始取数时刻、数据日期），不要求 rates 还在。
// 过期槽写入时只留元信息，靠它跨轮记住「以前见过多新的报价」。
function cachedMeta(previous, sourceKey, apiBase) {
    var bag = previous && previous.cache && typeof previous.cache === "object" ? previous.cache : null;
    if (!bag) return null;
    var slot = bag[sourceKey];
    if (!slot || typeof slot !== "object") return null;
    if (text(slot.apiBase).toUpperCase() !== apiBase) return null;
    var fetchedAt = Number(slot.fetchedAt);
    if (!isFinite(fetchedAt) || fetchedAt <= 0) return null;
    return {
        fetchedAt: fetchedAt,
        quotedAt: Number(slot.quotedAt) || 0,
        stamp: text(slot.stamp)
    };
}

// 取某一路来源的缓存。两条来源分开存，互不覆盖。
// allowExpired：为 true 时连过期的缓存也返回（带 expired 标记），
// 只用来知道「以前见过多新的报价」，不会拿过期的表去换算
function cachedTable(previous, sourceKey, apiBase, nowSec, allowExpired) {
    var bag = previous && previous.cache && typeof previous.cache === "object" ? previous.cache : null;
    if (!bag) return null;
    var slot = bag[sourceKey];
    if (!slot || typeof slot !== "object") return null;
    if (text(slot.apiBase).toUpperCase() !== apiBase) return null;
    var table = slot.rates;
    if (!table || typeof table !== "object") return null;
    var fetchedAt = Number(slot.fetchedAt);
    if (!isFinite(fetchedAt) || fetchedAt <= 0) return null;
    // 有效期按「真正取数的时刻」算，不看用户操作
    var expired = (nowSec - fetchedAt) / 3600 > CACHE_HOURS;
    if (expired && !allowExpired) return null;
    // 有的来源（frankfurter）返回的表不含基准货币本身，补上再判断
    if (table[apiBase] === undefined) {
        var patched = {};
        for (var code in table) patched[code] = table[code];
        patched[apiBase] = 1;
        table = patched;
    }
    if (!rateOf(table, apiBase)) return null;
    return {
        table: table,
        fetchedAt: fetchedAt,
        quotedAt: Number(slot.quotedAt) || 0,
        stamp: text(slot.stamp),
        expired: expired
    };
}

// 报价新旧按「报价日」比较，不按请求时刻：主源一天更新一次，备用源只有日期，
// 同一天的两份报价视为一样新（周末备用源给出周五的报价属正常，不算更旧）。
// a 比 b 新（或 b 没有报价时间）时返回 true
function quoteNewer(a, b) {
    if (!(a > 0)) return false;
    if (!(b > 0)) return true;
    return Math.floor(a / 86400) > Math.floor(b / 86400);
}

// 汇率表瘦身：保留 12 位有效数字，storage 体积小一半，
// 同时不会把极小汇率（弱币基准下的表内值）截成 0
function compactRates(table) {
    var out = {};
    if (!table || typeof table !== "object") return out;
    for (var code in table) {
        var value = rateOf(table, code);
        if (isFinite(value)) out[code] = Number(value.toPrecision(12));
    }
    return out;
}

// ---------------------------------------------------------------- 入口

// 宿主调用：定时刷新。只刷新数据，不碰交互态——
// 退出编辑态会让输入框连同未提交的内容一起消失。
function refresh(input) {
    return compute(input && typeof input === "object" ? input : {});
}

function action(input) {
    var data = input && typeof input === "object" ? input : {};
    var id = data.action && text(data.action.id);
    var previous = data.storage && typeof data.storage === "object" ? data.storage : {};
    var patch = {};

    if (id === "swap") {
        // 两侧都得是有效代码才互换，否则 storage 会被写进空串
        var swapFrom = currencyCode(previous.to);
        var swapTo = currencyCode(previous.from);
        if (swapFrom && swapTo) {
            patch.from = swapFrom;
            patch.to = swapTo;
        }
        patch.picker = "";
    } else if (id === "pick-from" || id === "pick-to") {
        // 再点一次同一个代码就收起列表
        var side = id.slice(5);
        patch.picker = previous.picker === side ? "" : side;
        // 列表视图不画金额，统一退出输入态，免得编辑态穿越视图
        patch.editing = false;
    } else if (id === "pick-close") {
        patch.picker = "";
        patch.editing = false;
    } else if (id === "set-amount") {
        // 提交画布/输入框里的金额。规则：
        //   能解析 → 采用（0 也照 0 换算）
        //   空白或无法解析 → 保留原金额，不能重置
        var form = data.action && data.action.form;
        if (form && typeof form === "object") {
            var typed = parseAmount(form.amount);
            patch.editing = false;
            // 解析不出来就不写 amount，显式保留原金额
            if (isFinite(typed)) patch.amount = typed;
        }
        // 拿不到 form 时保持输入态，用户可以重试而不是丢掉已敲内容
    } else if (id === "edit-amount") {
        // 进入/退出输入态。进入时保留当前金额作为初值，不清零。
        patch.editing = !previous.editing;
    } else if (id === "open-ranking") {
        // 切到全球汇率
        patch.view = "ranking";
        patch.editing = false;
        patch.picker = "";
    } else if (id === "close-ranking") {
        patch.view = "";
        patch.editing = false;
    } else if (id && id.indexOf("rank-") === 0) {
        // rank-usd 这种：直接把该行货币设为目标货币
        var code2 = currencyCode(id.slice(5));
        if (code2) patch.to = code2;
        patch.view = "";
        patch.editing = false;
    } else if (id && id.indexOf("set-") === 0) {
        var code = currencyCode(id.slice(4));
        var picking = text(previous.picker);
        if (code && picking === "from") patch.from = code;
        if (code && picking === "to") patch.to = code;
        patch.picker = "";
        patch.editing = false;
    }

    var next = {};
    var key;
    for (key in data) next[key] = data[key];
    next.storage = {};
    for (key in previous) next.storage[key] = previous[key];
    for (key in patch) {
        if (patch[key] === "" || patch[key] === false || patch[key] || patch[key] === 0) {
            next.storage[key] = patch[key];
        }
    }
    // 已经在输入态时，除提交和进出输入态以外的点击都不该用旧金额覆盖输入框，
    // 让 compute 省略 fields.value，保留用户正在敲的内容
    next.keepDraft = previous.editing === true && id !== "set-amount" && id !== "edit-amount";
    return compute(next);
}

function compute(input) {
    var data = input && typeof input === "object" ? input : {};
    var settings = data.settings || {};
    var sources = data.sources || {};
    var previous = data.storage && typeof data.storage === "object" ? data.storage : {};
    var tz = data.tz && typeof data.tz === "object" ? data.tz : {};

    var nowMs = Number(data.now);
    if (!isFinite(nowMs) || nowMs <= 0) nowMs = Date.now();
    var nowSec = Math.round(nowMs / 1000);

    // 画布内输入框是否展开
    var editing = previous.editing === true;
    var notes = [];

    // ---- 金额：设置项与画布输入的优先级 ----
    // 记住上一次生效的设置值，用于识别「用户刚在设置页改了」。
    // 设置值先夹到合法区间，0 也是合法金额，和画布输入口径一致
    var settingsAmount = toNumber(settings.amount);
    if (isFinite(settingsAmount) && settingsAmount < 0) settingsAmount = NaN;
    if (settingsAmount > MAX_AMOUNT) settingsAmount = MAX_AMOUNT;
    var hasSettingsAmount = isFinite(settingsAmount);
    var lastSettingsAmount = toNumber(previous.lastSettingsAmount);
    var lastHasSettingsAmount = previous.lastSettingsAmount !== undefined &&
        previous.lastSettingsAmount !== null && previous.lastSettingsAmount !== "";
    var settingsAmountChanged = hasSettingsAmount &&
        (!lastHasSettingsAmount || !isFinite(lastSettingsAmount) || settingsAmount !== lastSettingsAmount);

    var storedAmount = toNumber(previous.amount);
    var amount;
    if (editing) {
        // 编辑中：保留用户正在敲的内容；存档无效时退回当前生效值
        amount = isFinite(storedAmount) && storedAmount >= 0
            ? storedAmount
            : (hasSettingsAmount ? settingsAmount : DEFAULT_AMOUNT);
    } else if (settingsAmountChanged) {
        // 设置页刚改过金额，设置优先
        amount = settingsAmount;
    } else if (isFinite(storedAmount) && storedAmount >= 0) {
        // 否则沿用画布里输入的值（0 也是合法值，明确输入 0 就按 0 换算）
        amount = storedAmount;
    } else if (hasSettingsAmount) {
        amount = settingsAmount;
    } else {
        amount = DEFAULT_AMOUNT;
    }
    if (amount > MAX_AMOUNT) amount = MAX_AMOUNT;

    // ---- 货币对：设置页改动同样要生效 ----
    // 设置页只给界面可选的代码；填错就回落默认并在界面上说清原因，
    // 不然插件会永久拿不到汇率却只提示「稍后重试」
    var rawBase = text(settings.base);
    var rawTo = text(settings.to);
    var apiBase = knownCode(settings.base) || "CNY";
    var settingsTo = knownCode(settings.to);
    var baseInvalid = !!rawBase && !knownCode(settings.base);
    var toInvalid = !!rawTo && !settingsTo;
    var settingsFrom = apiBase;
    var lastBase = currencyCode(previous.lastBase);
    // lastTo 用 null 表示「从未记录」，空串是「设置里就是空的」，两者要分清
    var lastToRaw = previous.lastTo === undefined || previous.lastTo === null ? null : text(previous.lastTo);
    var lastTo = lastToRaw === null ? "" : currencyCode(lastToRaw);

    var from = currencyCode(previous.from) || settingsFrom;
    var to = currencyCode(previous.to) || settingsTo || "JPY";

    // 设置页改过基准币或目标币，就丢弃画布里的旧选择，改用设置
    var baseChanged = lastBase && lastBase !== settingsFrom;
    var toChanged = lastToRaw !== null && lastTo !== settingsTo;
    if (baseChanged) {
        from = settingsFrom;
        to = settingsTo || to;
    }
    if (toChanged) {
        to = settingsTo || to;
    }
    // 互换后 from 可能不等于 apiBase，但两者相同时无法互换，兜一下
    if (!to || to === from) to = from === "JPY" ? "USD" : "JPY";

    if (baseInvalid) notes.push("设置的基准货币 " + rawBase.toUpperCase() + " 无效，已改用 CNY");
    if (toInvalid) notes.push("设置的目标货币 " + rawTo.toUpperCase() + " 无效，已改用 " + to);

    // ---- 取数：只用能同时给出这两种货币报价的来源 ----
    var primary = pickSource(sources, apiBase, from, to, ["latest", "alt_latest"]);
    var table = null;
    var stamp = "";
    var sourceKey = "";
    var quotedAt = 0;
    var fetchedAt = 0;
    var stale = false;
    var nextRefreshAt = 0;

    var staleLabel = "缓存";

    // 在线拿到的报价：可能是主源，也可能是主源断开后接管的备用源
    var live = primary.chosen ? {
        table: primary.chosen.table,
        stamp: primary.chosen.stamp,
        sourceKey: primary.chosen.key,
        quotedAt: primary.chosen.quotedAt,
        nextUpdate: primary.chosen.nextUpdate
    } : null;

    // 两路缓存里，覆盖当前币对且仍在有效期内的那份，取报价日期最新的；
    // 过期的缓存只用来记下「以前见过多新的报价」
    var bestCache = null;
    var newestKnownQuote = 0;
    var keys = ["latest", "alt_latest"];
    for (var ci = 0; ci < keys.length; ci++) {
        // 先看元信息：过期槽也要参与「以前见过多新的报价」累计
        var slotMeta = cachedMeta(previous, keys[ci], apiBase);
        if (!slotMeta) continue;
        var slotQuote = cachedTable(previous, keys[ci], apiBase, nowSec, true);
        if (slotQuote && !covers(slotQuote.table, from, to)) continue;
        if (quoteNewer(slotMeta.quotedAt, newestKnownQuote)) newestKnownQuote = slotMeta.quotedAt;
        if (!slotQuote || slotQuote.expired) continue;
        if (!bestCache || quoteNewer(slotQuote.quotedAt, bestCache.quotedAt)) {
            slotQuote.key = keys[ci];
            bestCache = slotQuote;
        }
    }

    // 选哪份报价：比的是报价日期，不是请求成功的时间。
    // 主源离线时备用源的在线报价可能比主源缓存里的旧（例如一周前），
    // 这时保留更新且仍在有效期内的缓存，并明确标成缓存状态，不能标绿。
    var useCache = bestCache && (!live || quoteNewer(bestCache.quotedAt, live.quotedAt));

    if (useCache) {
        table = bestCache.table;
        stamp = bestCache.stamp;
        sourceKey = bestCache.key;
        quotedAt = bestCache.quotedAt;
        fetchedAt = bestCache.fetchedAt;
        stale = true;
    } else if (live) {
        table = live.table;
        stamp = live.stamp;
        sourceKey = live.sourceKey;
        quotedAt = live.quotedAt;
        // 真正的取数时刻只在「拿到了一份新报价」时更新。
        // 同一份报价（含过期槽里只留元信息的那份）沿用原始取数时刻，
        // 这样缓存有效期不会被重新起算
        var prevMeta = cachedMeta(previous, sourceKey, apiBase);
        var sameQuote = prevMeta && prevMeta.quotedAt === quotedAt && quotedAt > 0;
        fetchedAt = sameQuote ? prevMeta.fetchedAt : nowSec;
        // 下次刷新不早于清单声明的最小间隔，也不晚于一天，避免源返回异常值
        if (live.nextUpdate > nowSec + 60) {
            nextRefreshAt = Math.min(Math.max(live.nextUpdate + 60, nowSec + MIN_REFRESH_SECONDS), nowSec + 86400);
        }
        // 在线报价比以前见过的还旧（例如只剩备用源，而它的报价日期更早）：
        // 照常使用，但标清是旧报价，时间行会显示它的报价日期
        if (quoteNewer(newestKnownQuote, quotedAt)) {
            stale = true;
            staleLabel = "旧报价";
        }
    } else {
        if (primary.incomplete > 0) {
            notes.push("数据源不含 " + from + "/" + to + " 报价");
        } else {
            notes.push("汇率暂不可用，稍后重试");
        }
    }

    // 换成相对当前货币对的表
    var pair = table ? rebase(table, apiBase, from) : null;
    var rate = rateOf(pair, to);
    var value = isFinite(rate) ? amount * rate : NaN;
    var online = isFinite(rate) && !stale;

    var view = {
        from: from,
        to: to,
        amount: amount,
        rate: rate,
        value: value,
        stamp: stamp,
        // 取数时刻：只有真的拿到新报价才变
        time: clockText(fetchedAt, tz.offset_minutes),
        online: online,
        hasData: isFinite(rate),
        stale: stale,
        // 用了缓存或旧报价时，时间行末尾标注的原因
        staleLabel: staleLabel,
        // 实际使用的来源，署名要跟着它走
        sourceKey: sourceKey,
        picker: text(previous.picker),
        editing: editing,
        view: text(previous.view),
        notes: notes
    };

    // 两路来源的缓存分开存，互不覆盖；有效期按 fetchedAt 算
    var cache = {};
    var cacheKeys = ["latest", "alt_latest"];
    for (var ck = 0; ck < cacheKeys.length; ck++) {
        var k = cacheKeys[ck];
        if (table && k === sourceKey) {
            // 刚拿到的这一路
            if (table && isFinite(rateOf(table, apiBase))) {
                cache[k] = {
                    apiBase: apiBase,
                    rates: compactRates(table),
                    stamp: stamp,
                    quotedAt: quotedAt,
                    fetchedAt: fetchedAt || nowSec
                };
            }
            continue;
        }
        // 另一路原样保留，避免被本次结果覆盖
        var kept = cachedTable(previous, k, apiBase, nowSec);
        if (kept) {
            cache[k] = {
                apiBase: apiBase,
                rates: compactRates(kept.table),
                stamp: kept.stamp,
                quotedAt: kept.quotedAt,
                fetchedAt: kept.fetchedAt
            };
            continue;
        }
        // 过期的槽也留下「见过多新的报价」和原始取数时刻（不带 rates），
        // 否则下一轮 newestKnownQuote 归零，旧报价会被标成在线成功，
        // 同一份旧报价重新写入时还会把 12 小时有效期从现在重新起算
        var staleMeta = cachedMeta(previous, k, apiBase);
        if (staleMeta) {
            cache[k] = {
                apiBase: apiBase,
                rates: null,
                stamp: staleMeta.stamp,
                quotedAt: staleMeta.quotedAt,
                fetchedAt: staleMeta.fetchedAt
            };
        }
    }

    var storage = {
        version: 5,
        apiBase: apiBase,
        from: from,
        to: to,
        amount: amount,
        editing: editing,
        picker: view.picker,
        view: view.view,
        cache: cache,
        // 记下这次生效的设置值，下次据此判断设置是否被改过。
        // 没拿到有效设置值时写 null，和「设置里就是 0」区分开
        lastSettingsAmount: hasSettingsAmount ? settingsAmount : null,
        lastBase: apiBase,
        lastTo: rawTo,
        fetchedAt: fetchedAt,
        stamp: stamp
    };

    // 三种界面：货币选择列表 / 全球汇率 / 主换算界面
    var canvas;
    if (view.picker) canvas = pickerCanvas(view);
    else if (view.view === "ranking") canvas = rankingCanvas(view, pair);
    else canvas = mainCanvas(view);
    var pinned = { canvas: pinnedCanvas(view) };

    var out = {
        // 状态页只放一张自绘画布，占满页内内容区
        canvas: canvas,
        status: {
            state: isFinite(rate) ? (stale ? "paused" : "succeeded") : "offline",
            // label 上限 40 字，超大金额也要处理，否则整个 status 会被判为无效
            label: statusLabel(from, to, amount, value, isFinite(rate))
        },
        pinned: pinned,
        storage: storage
    };

    // 画布内输入框：key 与 canvasFields 一致。
    // set-amount 必须始终声明——宿主要靠它在 status.actions 里找到输入框的提交入口，
    // 缺了它点击就没反应。canvasFields 是静态声明，列表和榜单视图下也要给，
    // 否则宿主按清单坐标画了输入框却没有提交入口，点击静默无响应。
    out.status.actions = [
        { id: "set-amount", label: "换算" },
        { id: "edit-amount", label: "金额" }
    ];
    if (!view.picker && view.view !== "ranking" && view.editing) {
        var field = {
            key: "amount",
            label: "金额",
            max: 14
        };
        // 编辑态下点其他控件时省略 value，宿主就不会用旧金额覆盖正在敲的内容
        if (!data.keepDraft) field.value = fieldText(view.amount);
        out.status.fields = [field];
    }

    if (nextRefreshAt) out.next_refresh_at = nextRefreshAt;
    return out;
}

// 估算结果文字在给定字号下要占多宽。
// QuickJS 里量不到字体，用微软雅黑 Bold 的实测比例（去留白）：
//   数字和 $ ¥ 0.822、逗号点号 0.381、万/亿 1.333、
//   大写字母 0.45~1.44（M/W 最宽），₫ 0.923、₩ 1.072。
// 取略偏大的值，宁可早一点降字号，也不要被截成省略号。
function charWidthRatio(ch) {
    var code = ch.charCodeAt(0);
    if (code > 0x2E80) return 1.35;                 // 中文、万、亿
    if (ch === "." || ch === ",") return 0.40;
    if (ch === " ") return 0.30;
    if (ch >= "A" && ch <= "Z") {
        // 实测表，未列出的按 1.0
        var table = {
            M: 1.371, W: 1.435, N: 1.131, H: 1.095, O: 1.091, Q: 1.091,
            D: 1.055, U: 1.035, G: 1.020, A: 1.003, V: 0.953, X: 0.934,
            R: 0.931, K: 0.924, B: 0.911, C: 0.898, P: 0.876, Z: 0.867,
            Y: 0.865, T: 0.834, S: 0.802, E: 0.762, F: 0.744, L: 0.729,
            J: 0.627, I: 0.447
        };
        return table[ch] || 1.0;
    }
    if (ch === "\u20ab") return 0.95;               // ₫
    if (ch === "\u20a9") return 1.10;               // ₩
    return 0.85;                                    // 数字与常见货币符号
}

function textWidth(s, size) {
    var total = 0;
    for (var i = 0; i < s.length; i++) total += charWidthRatio(s.charAt(i)) * size;
    return total;
}

// 通用字号自适应：从 maxSize 逐档降到 minSize，找到装得下的最大字号
function fitTextSize(text, maxWidth, maxSize, minSize) {
    for (var s = maxSize; s >= minSize; s -= 1) {
        if (textWidth(text, s) <= maxWidth) return s;
    }
    return minSize;
}

// 结果区可用宽度：装不下就按档降字号。
// 最低到 12 号，极弱币 + 大金额（286,782.83亿 IRR）也能完整显示。
function fitResultSize(text, maxWidth) {
    var sizes = [36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16, 14, 12];
    for (var i = 0; i < sizes.length; i++) {
        if (textWidth(text, sizes[i]) <= maxWidth) return sizes[i];
    }
    return sizes[sizes.length - 1];
}

// 金额显示：整数不补零（100），有小数保留有效位（88.5），最多两位
function amountText(value) {
    if (!isFinite(value) || value <= 0) return "0";
    // 小于 0.005 会四舍五入成 0，与结果列的「<0.01」保持一致
    if (value < 0.005) return "<0.01";
    var fixed = value.toFixed(2);
    fixed = fixed.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
    return group(fixed);
}

// 输入金额的显示：与目标货币一样的「万/亿」缩写逻辑，
// 否则五位数以上会撑爆左栏。不带货币符号，符号单独画。
function amountShort(value) {
    if (!isFinite(value) || value <= 0) return "0";
    var abs = Math.abs(value);
    // 9999.995 四舍五入后会变成 10,000，这时要按进位后的值走「万」
    if (abs >= 9999.995) return wanText(value);
    return amountText(value);
}

// 左栏的大字号货币符号。符号右边只有 SYMBOL_W 可用（输入框从 AMOUNT_X 起，
// 符号必须留在框外），JP¥ / HK$ / MOP$ 这类多字符符号放不下时先降字号，
// 还放不下就去掉末尾的 $ / ¥ 只留字母；仍然放不下就不画，
// 下方的货币代码行已经写着同一个代码，不会丢信息。
function symbolLabel(code) {
    var sign = symbolOf(code).trim() || code;
    var size = fitTextSize(sign, SYMBOL_W, AMOUNT_SIZE, 12);
    if (textWidth(sign, size) > SYMBOL_W && sign.length > 2 && !/[A-Z]$/.test(sign)) {
        sign = sign.slice(0, -1);
        size = fitTextSize(sign, SYMBOL_W, AMOUNT_SIZE, 12);
    }
    if (textWidth(sign, size) > SYMBOL_W) return { text: "", size: AMOUNT_SIZE };
    return { text: sign, size: size };
}

// 输入框里的初值：回填当前金额，用户改数字即可，不用先记原值。
// 保留有效精度，避免 1.234 往返后被压成 1.23、0.001 被压成 0。
function fieldText(value) {
    if (!isFinite(value) || value < 0) return "";
    return String(Number(value.toPrecision(12)));
}

// ---------------------------------------------------------------- 画布：展开态

// 左：输入金额 + 源货币；右：换算结果 + 汇率。结果字号最大。
function mainCanvas(view) {
    var W = 387;
    // 输入态下金额还没定，结果位显示占位，别留着上一次的旧数误导人
    var result = view.editing ? "--" : (view.hasData ? moneyShort(view.to, view.value) : "--");
    var rateLine;
    if (view.hasData) {
        // 这行右边留给它 210px，加任何尾注都会顶到左下的「全球汇率」上，
        // 所以旧报价不再挂在这行：圆点转橙 + 顶部时间行末尾的「缓存」已经说明清楚。
        rateLine = "1 " + view.from + " = " + rateText(view.to, view.rate) + " " + view.to;
    } else {
        // 取不到时优先说明真实原因（例如备用源不含该币种）
        rateLine = (view.notes && view.notes.length) ? view.notes[0] : "汇率暂不可用，稍后重试";
    }
    var stampLine = view.time
        ? view.time + (view.stamp ? " · " + view.stamp : "") + (view.stale ? " " + view.staleLabel : "")
        : (view.stamp || "");
    // 设置填错等「有汇率但要提示用户」的情况，提示走时间行右侧（汇率行只留给汇率）
    var hint = (view.hasData && view.notes && view.notes.length) ? view.notes[0] : "";

    var nodes = [];

    // 状态圆点：绿=在线，橙=离线/缓存
    nodes.push({
        circle: [7, 16, 3.5],
        fill: view.online ? DOT_OK : DOT_BAD,
        id: "dot",
        animate: { ms: 220 }
    });
    nodes.push({ text: stampLine, at: [17, 20], size: 10, fill: "$muted", id: "time" });
    if (hint) {
        // 有汇率时的提示（如设置里的基准货币填错已回落），右对齐放在时间行
        nodes.push({
            text: hint,
            at: [385, 20],
            size: 9,
            fill: DOT_BAD,
            align: "right",
            max_width: 200,
            id: "hint"
        });
    }

    // 左栏金额。符号右对齐贴到数字左边，数字固定从 AMOUNT_X 起。
    // 输入框 rect 也从 AMOUNT_X 起，所以编辑时符号留在框外，照常可见。
    var symbol = symbolLabel(view.from);
    if (symbol.text) nodes.push({
        text: symbol.text,
        at: [AMOUNT_X - 6, 58],
        size: symbol.size,
        weight: 600,
        align: "right",
        fill: "$text",
        max_width: SYMBOL_W,
        id: "amount-symbol",
        hit: { action: "edit-amount" },
        hover: { opacity: 1, hint: "点击输入金额" }
    });
    if (!view.editing) {
        // 与目标货币同样的策略：先做万/亿缩写，再按可用宽度收字号，
        // 五位数以上的金额也不会被截断。
        var amountStr = amountShort(view.amount);
        var amountFontSize = fitTextSize(amountStr, AMOUNT_W, AMOUNT_SIZE, AMOUNT_MIN);
        nodes.push({
            text: amountStr,
            at: [AMOUNT_X, 58],
            size: amountFontSize,
            weight: 700,
            fill: "$text",
            max_width: AMOUNT_W,
            id: "amount",
            hit: { action: "edit-amount" },
            hover: { opacity: 1, hint: "点击输入金额" }
        });
    }
    // 源货币：可点，弹出选择列表。字重跟右边目标货币对齐，两边视觉一致
    nodes.push({
        text: view.from,
        at: [2, 82],
        size: 13,
        weight: 600,
        fill: "$text",
        id: "from-code",
        hit: { action: "pick-from" },
        hover: { opacity: 1, hint: "选择源货币" },
        animate: { ms: 200 }
    });
    nodes.push({ line: [2, 86, 30, 86], stroke: "$muted", width: 1 });

    // 左下：最左边是数据来源署名，紧跟着才是「全球汇率」入口。
    // 署名必须跟着实际使用的来源走：备用源（frankfurter）接管时不能还写主源的名字，
    // 那会指向并没有提供这份数据的机构。链接只用已授权的域名，不新增授权范围。
    var credit = view.sourceKey === "alt_latest"
        ? { text: "Frankfurter · 欧洲央行", url: "https://api.frankfurter.dev", hint: "数据来源，点击打开官网" }
        : { text: "Rates By Exchange Rate API", url: "https://www.exchangerate-api.com", hint: "数据来源，点击打开官网" };
    nodes.push({
        text: credit.text,
        at: [2, 102],
        size: 9,
        fill: "$dim",
        max_width: 124,
        id: "credit",
        hit: { open: credit.url },
        hover: { opacity: 1, fill: "$muted", hint: credit.hint }
    });
    nodes.push({
        text: "全球汇率",
        at: [130, 102],
        size: 11,
        fill: "$text",
        max_width: 62,
        id: "open-ranking",
        hit: { action: "open-ranking" },
        hover: { opacity: 1, fill: "$text", hint: "全球 50 国汇率" }
    });
    nodes.push({
        // 右侧小箭头，纯路径绘制，不依赖字体
        path: "M196 98 L200 102 L196 106",
        stroke: "$muted",
        width: 1.4,
        cap: "round",
        id: "ranking-arrow"
    });

    // 中间：互换。用画布线段画左右双向箭头，
    // 不依赖任何字体字形，避免宿主字体缺字时渲染成方块。
    // 位置尽量靠左，把右侧留给结果数字（MOP$ 这类长符号需要更多宽度）。
    var SWAP_X = 150;
    nodes.push({
        // 上横线 + 左箭头
        line: [SWAP_X, 50, SWAP_X + 14, 50],
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "swap-line-top"
    });
    nodes.push({
        path: "M" + SWAP_X + " 50 L" + (SWAP_X + 4) + " 47 M" + SWAP_X + " 50 L" + (SWAP_X + 4) + " 53",
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    // 下横线 + 右箭头
    nodes.push({
        line: [SWAP_X, 58, SWAP_X + 14, 58],
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    nodes.push({
        path: "M" + (SWAP_X + 14) + " 58 L" + (SWAP_X + 10) + " 55 M" + (SWAP_X + 14) + " 58 L" + (SWAP_X + 10) + " 61",
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    // 点击热区盖住整个箭头
    nodes.push({
        rect: [SWAP_X - 5, 42, 26, 24],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "swap",
        hit: { action: "swap" },
        hover: { opacity: 0.12, fill: "$track", hint: "互换方向" }
    });

    // 右栏：结果（字号最大）。大数走「万/亿」缩写，再按可用宽度自动收字号，
    // 双保险确保任何金额都能完整显示，不会被截成省略号。
    // 结果区让出中间互换图标的位置：热区右端到 171，结果从左 180 起
    var RESULT_W = 205;
    var resultSize = fitResultSize(result, RESULT_W);
    nodes.push({
        text: result,
        at: [385, 56],
        size: resultSize,
        weight: 700,
        align: "right",
        fill: "$text",
        max_width: RESULT_W,
        id: "result",
        roll: true,
        animate: { ms: 260, ease: "spring" }
    });
    // 缩写时在货币代码旁补一份完整数值，想看准确数不用去别处
    var fullLine = "";
    if (view.hasData && Math.abs(view.value) >= 10000) {
        fullLine = moneyFull(view.to, view.value);
    }
    // 目标货币代码和它下面那一行（完整数值 / 汇率）统一用最亮档 $text，
    // 层次靠字号区分，不再靠灰度压暗，读起来更清楚。
    nodes.push({
        text: view.to,
        at: [385, 80],
        size: 13,
        weight: 600,
        align: "right",
        fill: "$text",
        max_width: 60,
        id: "to-code",
        hit: { action: "pick-to" },
        hover: { opacity: 1, hint: "选择目标货币" }
    });
    if (fullLine) {
        nodes.push({
            text: fullLine,
            at: [385, 94],
            size: 10,
            align: "right",
            fill: "$text",
            max_width: 230,
            id: "result-full"
        });
    }
    // 下划线跟左栏的源货币保持一致（$muted），不再用更淡的 $track
    nodes.push({ line: [357, 84, 385, 84], stroke: "$muted", width: 1 });

    // 底部：汇率行。和上面的货币代码一起提到最亮档，并加一点字重，
    // 小字号在暗底上也能看清（宽度已按加粗预留，最长的「旧报价」也有余量）
    nodes.push({
        text: rateLine,
        at: [385, fullLine ? 108 : 95],
        size: 10,
        weight: 600,
        align: "right",
        fill: "$text",
        max_width: 210,
        id: "rate"
    });

    // 无副行时 height=104，但「全球汇率」箭头尖端到 106、署名与入口基线在 102，
    // 宿主按 height 裁切的话箭头尖和文字下缘会被切掉。统一给 110。
    return { height: fullLine ? 116 : 110, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：全球汇率

// 50 国货币滚动列表：每行「名次 国家 代码 / 换算结果」，
// 点一行就把它设成目标货币并回到主界面。
function rankingCanvas(view, table) {
    var W = 387;
    var ROW_H = 30;
    var VISIBLE = 6;                    // 一屏可见行数
    var HEADER = 34;                    // 顶部标题占位
    var height = HEADER + VISIBLE * ROW_H;
    var contentH = RANKING.length * ROW_H;

    var nodes = [];

    // 顶部：返回 + 标题（金额随基准货币换算）
    nodes.push({
        path: "M8 22 L3 17 L8 12",
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "back"
    });
    nodes.push({
        rect: [0, 4, 24, 26],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "back-hit",
        hit: { action: "close-ranking" },
        hover: { opacity: 0.12, fill: "$track", hint: "返回" }
    });
    nodes.push({
        text: "全球汇率 50 国",
        at: [30, 22],
        size: 13,
        weight: 600,
        fill: "$text",
        max_width: 130,
        id: "rank-title"
    });
    nodes.push({
        // 与左栏同一套万/亿缩写，一亿不会写成 100,000,000 撞到宽度上限
        text: amountShort(view.amount) + " " + view.from,
        at: [W, 22],
        size: 11,
        align: "right",
        fill: "$muted",
        max_width: 130,
        id: "rank-base"
    });

    // 滚动区：50 行内容，一屏显示 6 行
    var rows = [];
    for (var i = 0; i < RANKING.length; i++) {
        var name = RANKING[i][0];
        var code = RANKING[i][1];
        var y = i * ROW_H;
        var rate = table ? rateOf(table, code) : NaN;
        var has = isFinite(rate);
        var isTarget = code === view.to;

        // 整行热区。hover 时当前目标行要保持高亮，不能被 0.14 的通用值盖掉
        rows.push({
            rect: [4, y + 1, W - 8, ROW_H - 2],
            r: 8,
            fill: isTarget ? "$card" : "$bg",
            opacity: isTarget ? 1 : 0.01,
            id: "row-" + code,
            hit: { action: "rank-" + code.toLowerCase() },
            hover: { opacity: isTarget ? 1 : 0.14, fill: isTarget ? "$card" : "$track", hint: name }
        });
        // 名次
        rows.push({
            text: String(i + 1),
            at: [6, y + 19],
            size: 10,
            fill: "$muted",
            max_width: 20
        });
        // 国家名（五六个字的国家名如「乌兹别克斯坦」需要 96px）
        rows.push({
            text: name,
            at: [26, y + 19],
            size: 12,
            fill: isTarget ? "$text" : "$muted",
            max_width: 100
        });
        // 货币代码
        rows.push({
            text: code,
            at: [134, y + 19],
            size: 11,
            weight: 600,
            fill: "$muted",
            max_width: 38
        });
        // 换算结果
        rows.push({
            text: has ? moneyShort(code, view.amount * rate) : "--",
            at: [W - 4, y + 19],
            size: 13,
            weight: 600,
            align: "right",
            fill: has ? "$text" : "$muted",
            max_width: 150
        });
    }

    nodes.push({
        translate: [0, HEADER],
        clip: [0, 0, W, VISIBLE * ROW_H],
        scroll: { axis: "y", content: contentH },
        id: "rank-scroll",
        group: rows
    });

    return { height: height, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：选择列表

// 货币选择：与全球汇率同一份 50 国名单，滚动列表。
// 每行「国家 代码」，当前选中的高亮；点一行即选定，点顶部空白收起。
function pickerCanvas(view) {
    var W = 387;
    var ROW_H = 28;
    var VISIBLE = 6;                    // 一屏可见行数
    var HEADER = 30;
    var height = HEADER + VISIBLE * ROW_H;
    var contentH = PICKER_ALL.length * ROW_H;

    var nodes = [];
    // 底色铺满，点它收起
    nodes.push({
        rect: [0, 0, W, height],
        r: 12,
        fill: "$bg",
        id: "backdrop",
        hit: { action: "pick-close" }
    });

    var pickingFrom = view.picker === "from";
    var current = pickingFrom ? view.from : view.to;

    // 顶部：返回箭头 + 正在选哪一个
    nodes.push({
        path: "M9 24 L4 19 L9 14",
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "picker-back"
    });
    nodes.push({
        rect: [0, 6, 24, 26],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "picker-back-hit",
        hit: { action: "pick-close" },
        hover: { opacity: 0.12, fill: "$track", hint: "返回" }
    });
    nodes.push({
        text: pickingFrom ? "选择源货币" : "选择目标货币",
        at: [30, 21],
        size: 11,
        fill: "$muted",
        max_width: 100,
        id: "picker-title"
    });
    // 右侧显示当前货币，方便对照
    nodes.push({
        text: current,
        at: [W - 10, 21],
        size: 11,
        weight: 600,
        align: "right",
        fill: "$muted",
        max_width: 50,
        id: "picker-current"
    });

    var rows = [];
    for (var i = 0; i < PICKER_ALL.length; i++) {
        var name = PICKER_ALL[i][0];
        var code = PICKER_ALL[i][1];
        var y = i * ROW_H;
        var active = code === current;

        rows.push({
            rect: [4, y + 1, W - 8, ROW_H - 2],
            r: 7,
            fill: active ? "$card" : "$bg",
            opacity: active ? 1 : 0.01,
            id: "cell-" + code,
            hit: { action: "set-" + code.toLowerCase() },
            hover: { opacity: active ? 1 : 0.14, fill: "$track", hint: name }
        });
        rows.push({
            text: name,
            at: [16, y + 19],
            size: 12,
            fill: active ? "$text" : "$muted",
            max_width: 120,
            id: "name-" + code
        });
        rows.push({
            text: code,
            at: [W - 16, y + 19],
            size: 11,
            weight: 600,
            align: "right",
            fill: active ? "$text" : "$muted",
            max_width: 44,
            id: "code-" + code
        });
    }

    nodes.push({
        translate: [0, HEADER],
        clip: [0, 0, W, VISIBLE * ROW_H],
        scroll: { axis: "y", content: contentH },
        id: "picker-scroll",
        group: rows
    });

    return { height: height, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：岛上收起态

// 岛上只有 62px 放汇率，去掉对一眼看懂没有帮助的尾零：
// 23.9900 → 23.99，3,868.00 → 3,868；一万以上沿用「万/亿」缩写。
function pinnedRateText(code, value) {
    if (!isFinite(value)) return "--";
    var abs = Math.abs(value);
    // 大汇率走同一套万/亿缩写，1e8 级别不会再出现「10000.00万」这种长串
    if (abs >= 10000) return wanText(value);
    if (abs >= 1000) return group(value.toFixed(0));
    var t = rateText(code, value);
    if (/\.\d+$/.test(t) && Number(t.replace(/,/g, "")) === Math.round(Number(t.replace(/,/g, "")))) {
        t = t.replace(/\.\d+$/, "");
    }
    return t;
}

// 只放一组「货币对 + 汇率」，宽高都很省。
// 汇率右对齐占 RATE_W 并按需降字号，货币对拿剩余宽度也按需降字号，两者不再互相压盖。
// 宽度 156 与其他常驻插件一致（原 124 放不下「VND/KWD + 0.00001197」这类组合）。
function pinnedCanvas(view) {
    var W = 156;
    var CODE_X = 14;
    var RATE_RIGHT = W - 4;
    var RATE_W = 78;
    var GAP = 4;
    var nodes = [];

    nodes.push({
        circle: [6, 11, 3],
        fill: view.online ? DOT_OK : DOT_BAD,
        id: "pdot"
    });

    var rateTextValue = view.hasData ? pinnedRateText(view.to, view.rate) : "--";
    // 汇率过长时先降字号，让它真的装进 RATE_W，而不是被宿主截成省略号
    var rateSize = fitTextSize(rateTextValue, RATE_W, 13, 9);
    var rateLeft = RATE_RIGHT - Math.min(RATE_W, textWidth(rateTextValue, rateSize));
    // 货币对可用宽度 = 汇率实际左缘 - 起点 - 间隙；至少留 44px
    var codeMax = Math.max(44, rateLeft - CODE_X - GAP);
    var codeText = view.from + "/" + view.to;
    nodes.push({
        text: codeText,
        at: [CODE_X, 15],
        size: fitTextSize(codeText, codeMax, 11, 8),
        fill: "$muted",
        max_width: codeMax,
        id: "pcode"
    });
    nodes.push({
        text: rateTextValue,
        at: [RATE_RIGHT, 15],
        size: rateSize,
        weight: 600,
        align: "right",
        fill: "$text",
        max_width: RATE_W,
        id: "prate",
        // 收起态只有 22px 高，宿主不支持在这里做动画，翻动留给展开态
        roll: true
    });

    return { width: W, height: 22, nodes: nodes };
}
