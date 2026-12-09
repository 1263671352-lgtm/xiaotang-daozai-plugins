/**
 * 今日油价 · 岛仔插件
 * 全国 31 省 92/95/98/0# 最高零售限价、历次调价窗口的真实价格曲线、
 * 全国比价排行、下一轮调价窗口与媒体测算区间。
 * 数据源：今日油价查询（当前价）、金投网（媒体测算）、东方财富（分省调价历史）。
 */

const DAY = 86400000;
// 动画时长下限 120 ms，低于这个值引擎会判「画面有误」
const EASE = { ms: 240, ease: "spring" };
const PROVINCES = [
    "北京", "上海", "天津", "重庆", "广东", "浙江", "江苏", "山东", "四川", "河南",
    "湖北", "湖南", "福建", "安徽", "河北", "陕西", "辽宁", "黑龙江", "山西", "江西",
    "云南", "贵州", "广西", "海南", "内蒙古", "吉林", "甘肃", "新疆", "宁夏", "青海", "西藏"
];
const GRADES = {
    "92": { label: "92#", field: "p92", diesel: false },
    "95": { label: "95#", field: "p95", diesel: false },
    "98": { label: "98#", field: "p98", diesel: false },
    "0": { label: "0#", field: "d0", diesel: true }
};
// 时间档位只有三档：来源保留最近十六轮上下，撑不起「今年」这样的长区间，
// 与其让首点缩在四月给用户「漏了年初」的错觉，不如只提供确定能覆盖满的档位。
const RANGES = [
    { key: "1m", label: "近1月", months: 1 },
    { key: "3m", label: "近3月", months: 3 },
    { key: "6m", label: "近半年", months: 6 }
];
const COLORS = {
    up: "#E5484D",
    down: "#1F9D63",
    warn: "#D97706"
};
// 对比页三条线的固定色：92# 沿用强调橙，95# 用蓝，98# 用金，色相拉开便于区分
const SERIES_COLORS = {
    "92": "#E4572E",
    "95": "#5B8DEF",
    "98": "#E0B84C"
};

// 2026 年剩余窗口取自已公布的调价日历，2027 年按十个工作日推算。
// 插件运行时无法核对发改委公告，所以文案统一写「预计」，不说「确定」。
const WINDOWS = [
    { date: "2026-12-10" },
    { date: "2026-12-24" }
].concat([
    "2027-01-08", "2027-01-22", "2027-02-04", "2027-02-25", "2027-03-11",
    "2027-03-25", "2027-04-09", "2027-04-23", "2027-05-11", "2027-05-25",
    "2027-06-08", "2027-06-23", "2027-07-07", "2027-07-21", "2027-08-04",
    "2027-08-18", "2027-09-01", "2027-09-16", "2027-09-29", "2027-10-19",
    "2027-11-02", "2027-11-16", "2027-11-30", "2027-12-14", "2027-12-28"
].map(date => ({ date: date })));

/* ---------- 基础工具 ---------- */

function text(value, x, y, size, options) {
    return Object.assign({ text: String(value), at: [x, y], size: size }, options || {});
}

function money(value) {
    return Number(value).toFixed(2);
}

function textWidth(value, size) {
    let width = 0;
    for (const char of String(value)) {
        width += /[0-9A-Za-z.%+\-–]/.test(char) ? 0.58 : 1;
    }
    return width * size;
}

function fitSize(value, width, preferred, minimum) {
    const raw = textWidth(value, preferred);
    if (raw <= width) return preferred;
    return Math.max(minimum || 8, Math.floor((width / raw) * preferred));
}

function monthDay(iso) {
    return iso ? iso.slice(5, 7) + "/" + iso.slice(8, 10) : "";
}

/** 轴上的短日期，去掉前导零，省出横向空间给更多刻度 */
function shortDay(iso) {
    return iso ? Number(iso.slice(5, 7)) + "/" + Number(iso.slice(8, 10)) : "";
}

/* ---------- 数据解析 ---------- */

/** 解析今日油价查询的全国表格 */
function parsePriceTable(html) {
    const rows = [];
    const seen = {};
    const anchor = /<td[^>]*>\s*北京\s*<\/td>/.exec(html);
    const first = anchor ? anchor.index : -1;
    // 从北京所在的那张表开头扫：省份顺序变了也不会漏掉排在它前面的行
    const tableStart = first >= 0 ? html.lastIndexOf("<table", first) : -1;
    const start = tableStart >= 0 ? tableStart : first >= 0 ? html.lastIndexOf("<tr", first) : -1;
    const tableEnd = first >= 0 ? html.indexOf("</table>", first) : -1;
    const chunk = start >= 0 ? html.slice(start, tableEnd > 0 ? tableEnd : start + 24000) : html;
    const cell = "<td[^>]*>\\s*";
    const pattern = new RegExp("<tr[^>]*>\\s*" + cell + "([^<]{2,6}?)\\s*</td>\\s*" +
        cell + "([0-9.]+)\\s*</td>\\s*" + cell + "([0-9.]+)\\s*</td>\\s*" +
        cell + "([0-9.]+)\\s*</td>\\s*" + cell + "([0-9.]+)\\s*</td>", "g");
    let match;
    while ((match = pattern.exec(chunk)) !== null) {
        const name = match[1].trim();
        if (!PROVINCES.includes(name) || seen[name]) continue;
        // 零售价只到分，来源偶尔给多位小数，解析时统一收敛，
        // 否则主价、曲线末端、涨跌会各差半分钱
        const row = {
            name: name,
            p92: Math.round(Number(match[2]) * 100) / 100,
            p95: Math.round(Number(match[3]) * 100) / 100,
            p98: Math.round(Number(match[4]) * 100) / 100,
            d0: Math.round(Number(match[5]) * 100) / 100
        };
        if (row.p92 > 0 && row.p95 > 0 && row.p98 > 0 && row.d0 > 0) {
            seen[name] = true;
            rows.push(row);
        }
    }
    let stampAt = html.indexOf("oil-price-update-time");
    if (stampAt < 0) stampAt = html.indexOf("更新时间");
    const stamp = stampAt >= 0 ? html.slice(stampAt, stampAt + 160) : "";
    const updated = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/.exec(stamp);
    return { rows: rows, updatedAt: updated ? updated[1] : "" };
}

/** 从金投网首页标题解析「油价预计上调 75 元/吨」 */
/**
 * 从金投网页面取媒体测算。
 * 标题括号里的日期是文章发布日，用它判断这条测算属于哪一轮：
 * 只认「本轮窗口当天」到「窗口前 12 天」之间的条目。
 * 更早的属于上一轮，更晚的属于下一轮，宁可显示待更新，也不能把别轮的幅度安到本轮。
 */
function parseForecast(html, windowDate) {
    if (!windowDate) return null;
    const windowValue = Date.parse(windowDate);
    const year = Number(windowDate.slice(0, 4));
    const items = [];
    let cursor = -1;
    while ((cursor = html.indexOf("油价预计", cursor + 1)) >= 0) {
        const body = /油价预计\s*(上调|下调|搁浅)\s*(?:(\d+(?:\.\d+)?)\s*元\/吨)?/.exec(html.slice(cursor, cursor + 80));
        if (!body) continue;
        // 标题必须来自包含这段文字的那个 <a>，否则会把上一条链接的日期安到这一条上
        const tagStart = html.lastIndexOf("<a", cursor);
        const tagEnd = tagStart >= 0 ? html.indexOf(">", tagStart) : -1;
        const closeAt = html.indexOf("</a>", cursor);
        const title = tagStart >= 0 && tagEnd > tagStart && tagEnd < cursor && closeAt > cursor
            ? (/title="([^"]*)"/.exec(html.slice(tagStart, tagEnd + 1)) || ["", ""])[1]
            : "";
        const date = /\((\d{1,2})月(\d{1,2})日\)/.exec(title);
        if (!date) continue;
        const month = Number(date[1]);
        const day = Number(date[2]);
        if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
        // 标题不带年份：先按窗口年份补，跨年的条目（1 月窗口配 12 月文章）再折回上一年
        let slot = Date.UTC(year, month - 1, day);
        if (slot > windowValue + 60 * DAY) slot = Date.UTC(year - 1, month - 1, day);
        items.push({
            direction: body[1],
            amount: body[2] ? Number(body[2]) : 0,
            slot: slot,
            month: month,
            day: day
        });
        if (items.length >= 12) break;
    }
    if (!items.length) return null;

    // 同一轮里取最新的一条，避免旧文重复出现
    let match = null;
    for (const item of items) {
        const age = (windowValue - item.slot) / DAY;
        if (age < 0 || age > 12) continue;
        if (!match || item.slot > match.slot) match = item;
    }
    if (!match) return null;
    return {
        direction: match.direction,
        amount: match.amount,
        date: match.month + "月" + match.day + "日"
    };
}

/** 解析东方财富的分省调价历史，返回 { 省份: [{date,p92,p95,d0}] } 日期升序 */
function parseHistory(raw) {
    if (!raw) return null;
    let payload;
    try {
        payload = JSON.parse(String(raw));
    } catch (error) {
        return null;
    }
    const body = payload && payload.result;
    const list = body && Array.isArray(body.data) ? body.data : null;
    if (!list || !list.length) return null;
    const bucket = {};
    for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const city = String(item.CITYNAME || "").trim();
        const date = String(item.DIM_DATE || "").slice(0, 10);
        if (date.length !== 10 || !PROVINCES.includes(city)) continue;
        const row = {
            date: date,
            p92: Number(item.V92) || 0,
            p95: Number(item.V95) || 0,
            d0: Number(item.V0) || 0
        };
        if (row.p92 <= 0 && row.p95 <= 0) continue;
        (bucket[city] || (bucket[city] = [])).push(row);
    }
    const result = {};
    for (const city of Object.keys(bucket)) {
        const seen = {};
        const rows = bucket[city].filter(row => (seen[row.date] ? false : (seen[row.date] = true)));
        rows.sort((left, right) => left.date < right.date ? -1 : 1);
        if (rows.length >= 3) result[city] = rows;
    }
    return Object.keys(result).length ? result : null;
}

/**
 * 把某省历史整理成当前油品的价格序列，价格一律取来源原始值，不做整体平移。
 * 历史表没有 98# 字段，98# 由 compute 按 95# 的本轮生效价推算，这里不处理。
 */
function buildSeries(rows, gradeKey) {
    if (!rows || rows.length < 3 || gradeKey === "98") return [];
    const field = gradeKey === "0" ? "d0" : gradeKey === "92" ? "p92" : "p95";
    const series = rows
        .filter(row => row[field] > 0)
        // 零售价只到分，来源偶尔给出多位小数，统一到 2 位后再参与比较
        .map(row => ({ date: row.date, price: Math.round(row[field] * 100) / 100 }));
    return series.length >= 3 ? series : [];
}

/**
 * 按生效日期确定轮次。两个来源各有自己的时间：
 * - 历史行的 DIM_DATE 是生效日（当天 00:00 起执行）；
 * - 报价表的「更新时间」是采集时刻，只有采集日严格晚于历史末条，才可能是历史还没收录的新价。
 * 规则：
 * - 历史已录入今天：原值就是本轮生效价，任何情况下不覆盖；报价不是今天采集的，涨跌按历史算，
 *   两份都属于今天却对不上，说明判断不了，干脆不出涨跌；
 * - 历史还没录入今天：报价采集日晚于末条、且价格不同，才把报价接到末端——采集日与生效日的
 *   先后是唯一依据，日期更新说明报价页先看到了新一轮；采集日不晚于末条（或没有采集日）
 *   说明这是旧报价，不描点、也不拿它推涨跌；
 * - 今天正是窗口日但报价未更新：新价未生效，不出本轮涨跌；
 * - 其余情况取历史末条相对前一轮的幅度（那是最近一轮的真实调价）；
 * - 末条超过 20 天（来源停更）：不出涨跌，只有采集日更晚且价格不同的当天报价才补当前点；
 *   其余报价不描点，主价跟曲线末端统一取历史值。
 */
function resolveRound(series, today, price, options) {
    const opts = options || {};
    const live = price > 0 ? price : null;
    const last = series.length ? series[series.length - 1] : null;
    if (!last || last.date > today) return { series: series, delta: null, price: live, chosen: "live", historyDate: "" };

    const prev = series.length >= 2 ? series[series.length - 2] : null;
    // 采集日必须能证明「晚于历史末条」，否则一律按旧报价处理；没有采集日期同样不算新价
    const later = !!opts.priceDate && opts.priceDate > last.date;
    const collectedToday = !!opts.priceDate && opts.priceDate === today;

    if (last.date === today) {
        if (live === null || Math.abs(live - last.price) < 0.005 || !collectedToday) {
            return { series: series, delta: prev ? last.price - prev.price : null, price: last.price, chosen: "history", historyDate: last.date };
        }
        // 两份都属于今天却对不上：判断不了哪份是现行价，原值不动、不出本轮涨跌，
        // 主价格跟曲线末端统一取历史生效价，避免「价格 8.02、曲线末端 8.60」自相矛盾
        return { series: series, delta: null, price: last.price, chosen: "history", historyDate: last.date };
    }

    const age = Math.round((Date.parse(today) - Date.parse(last.date)) / DAY);

    // 历史还没收录这次变动：只有采集日更晚的报价才是新价，旧报价不描点。
    // 采集日与生效日的先后就是唯一依据：日期更新说明报价页先看到了新一轮，
    // 哪怕只晚一两天——调价节奏的猜测不能越过来源日期本身
    if (live !== null && later && Math.abs(live - last.price) >= 0.005) {
        return {
            series: series.concat([{ date: today, price: live, live: true }]),
            // 来源停更超过 20 天时只补当前价，不把这段变化算成「上一轮」
            delta: age > 20 ? null : live - last.price,
            price: live,
            chosen: "live",
            historyDate: ""
        };
    }

    // 来源停更超 20 天，曲线一律以历史末条收尾：当天采集的新价已在前一分支补点；
    // 没有可信日期、或日期不比历史新的报价都不描点，主价也跟曲线末端保持一致，
    // 不出现「价格 8.90、曲线末端 8.60」这种自相矛盾
    if (age > 20) return { series: series, delta: null, price: last.price, chosen: "history", historyDate: last.date };

    // 窗口日价格没变：新价还没出来，一律不出涨跌；只有今天采集的报价才补一个平点
    if (opts.pending) {
        const extend = collectedToday && live !== null;
        return {
            series: extend ? series.concat([{ date: today, price: live, live: true }]) : series,
            delta: null,
            price: extend ? live : last.price,
            chosen: extend ? "live" : "history",
            historyDate: extend ? "" : last.date
        };
    }

    // 报价不足以证明有新变化：历史末条就是现行价，涨跌取它相对前一轮的幅度
    return { series: series, delta: prev ? last.price - prev.price : null, price: last.price, chosen: "history", historyDate: last.date };
}

/**
 * 某省某一油品在当前时点的曲线、主价与涨跌。
 * 98# 没有历史字段，用 95# 曲线整体平移估算；其余油品直接取历史生效价。
 */
function resolveGrade(rowsOfRegion, today, currentRow, gradeKey, options) {
    const notFuture = series => series.filter(point => point.date <= today);
    if (gradeKey === "98") {
        const base95 = rowsOfRegion ? notFuture(buildSeries(rowsOfRegion, "95")) : [];
        if (base95.length >= 3 && currentRow && currentRow.p95 > 0 && currentRow.p98 > 0) {
            const round95 = resolveRound(base95, today, currentRow.p95, options);
            const shift = currentRow.p98 - currentRow.p95;
            return {
                full: round95.series.map(point => ({
                    date: point.date,
                    price: Math.round((point.price + shift) * 100) / 100,
                    live: point.live
                })),
                price: Math.round(((round95.price > 0 ? round95.price : currentRow.p95) + shift) * 100) / 100,
                delta: round95.delta,
                chosen: round95.chosen,
                historyDate: round95.historyDate
            };
        }
        return {
            full: [],
            price: currentRow ? currentRow.p98 : null,
            delta: null,
            chosen: "live",
            historyDate: ""
        };
    }
    const base = rowsOfRegion ? notFuture(buildSeries(rowsOfRegion, gradeKey)) : [];
    const live = currentRow ? currentRow[GRADES[gradeKey].field] : null;
    const round = resolveRound(base, today, live, options);
    return {
        full: round.series,
        price: round.price > 0 ? round.price : live,
        delta: round.delta,
        chosen: round.chosen,
        historyDate: round.historyDate
    };
}

/** 历史已给出本轮生效价时，主价格也要跟着它走，否则会出现「价格 8.20、涨跌 +0.40」的矛盾 */
function withPrice(row, field, value) {
    if (!row || !(value > 0) || Math.abs(row[field] - value) < 0.005) return row;
    const copy = Object.assign({}, row);
    copy[field] = value;
    return copy;
}

/**
 * 按区间裁切曲线：取最近 N 个自然月的调价窗口。
 * 来源覆盖不足时首点会晚于区间起点，页脚会写明真实起点，不假装数据更早。
 */
function sliceSeries(series, range, today) {
    if (!series.length) return [];
    const config = RANGES.find(item => item.key === range);
    if (!config) return series;
    const limit = Date.parse(today) - config.months * 30 * DAY;
    const picked = series.filter(point => Date.parse(point.date) >= limit);
    // 单点连不成线，也不拿区间外的旧点凑数
    return picked;
}

// 设置里填省会或主要城市也能落到对应省份；区县一级没有可靠的归属表，
// 不强行猜测，由调用方回退到默认省份并给出说明。
const CITY_PROVINCE = {
    "石家庄": "河北", "太原": "山西", "呼和浩特": "内蒙古", "沈阳": "辽宁", "长春": "吉林",
    "哈尔滨": "黑龙江", "南京": "江苏", "杭州": "浙江", "合肥": "安徽", "福州": "福建",
    "南昌": "江西", "济南": "山东", "郑州": "河南", "武汉": "湖北", "长沙": "湖南",
    "广州": "广东", "南宁": "广西", "海口": "海南", "成都": "四川", "贵阳": "贵州",
    "昆明": "云南", "拉萨": "西藏", "西安": "陕西", "兰州": "甘肃", "西宁": "青海",
    "银川": "宁夏", "乌鲁木齐": "新疆",
    "深圳": "广东", "东莞": "广东", "佛山": "广东", "珠海": "广东",
    "大连": "辽宁", "青岛": "山东", "宁波": "浙江", "温州": "浙江", "厦门": "福建",
    "苏州": "江苏", "无锡": "江苏", "常州": "江苏", "烟台": "山东", "洛阳": "河南",
    "襄阳": "湖北", "宜昌": "湖北", "绵阳": "四川", "遵义": "贵州", "柳州": "广西"
};

function normalizeProvince(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const name = raw.replace(/省|市|自治区|维吾尔|壮族|回族|特别行政区|自治州|地区|盟/g, "");
    if (PROVINCES.includes(name)) return name;
    // 城市名可能带区县后缀（如「杭州市西湖区」），按前缀落到省会再整体归省
    for (const city in CITY_PROVINCE) {
        if (name === city || name.indexOf(city) === 0) return CITY_PROVINCE[city];
    }
    const found = PROVINCES.find(province => name.indexOf(province) === 0 || province.indexOf(name) === 0);
    return found || "";
}

function nextWindow(today) {
    for (const window of WINDOWS) {
        if (window.date >= today) return window;
    }
    return null;
}

function nationalStats(rows, field, region, override) {
    const valueFor = row => row.name === region && override > 0 ? override : row[field];
    const values = rows.map(row => ({ name: row.name, value: valueFor(row) })).filter(item => item.value > 0);
    if (!values.length) return null;
    const sorted = rows
        .filter(row => valueFor(row) > 0)
        .sort((left, right) => valueFor(right) - valueFor(left))
        .map(row => Object.assign({}, row, { value: valueFor(row) }));
    const total = values.reduce((sum, item) => sum + item.value, 0);
    const index = sorted.findIndex(item => item.name === region);
    return {
        avg: total / values.length,
        max: sorted[0],
        min: sorted[sorted.length - 1],
        rank: index + 1,
        total: values.length,
        sorted: sorted
    };
}

function forecastLiter(amount, diesel) {
    if (!amount) return null;
    return {
        low: amount / (diesel ? 1250 : 1400),
        high: amount / (diesel ? 1050 : 1100)
    };
}

function riskOf(forecast) {
    if (!forecast) return { label: "", tone: "muted" };
    if (forecast.direction === "搁浅") return { label: "搁浅", tone: "muted" };
    if (!forecast.amount) return { label: "幅度待公布", tone: "muted" };
    const gap = Math.round(forecast.amount) - 50;
    if (gap >= 0) {
        return { label: "超调价线 " + gap + " 元/吨", tone: forecast.direction === "上调" ? "up" : "down" };
    }
    return { label: "距调价线 " + Math.abs(gap) + " 元/吨", tone: "warn" };
}

/* ---------- 状态计算 ---------- */

// 数据源在同一进程里通常不变，解析结果按内容签名缓存，切页/切油品时不再重复解析
const PARSED = {};

/**
 * 数据源每轮刷新都是全新文本，判断「是否同一份」只能靠内容比对；
 * 首尾采样会漏掉中间的改价（审核实测 8.20→8.60 读不到），全文哈希又要多花几十毫秒。
 * 解析本身只要十几毫秒，这里直接解析，只在同一轮里按文本引用复用一次结果。
 */
function memo(kind, text, build) {
    const slot = PARSED[kind];
    if (slot && slot.text === text) return slot.value;
    const value = build();
    PARSED[kind] = { text: text, value: value };
    return value;
}

function compute(input) {
    const source = input || {};
    const settings = source.settings || {};
    const storage = source.storage || {};
    const sources = source.sources || {};
    // 宿主传入的时间戳做了上下限保护：极端值会让 Date 溢出，直接抛错整页白掉
    const rawNow = Number(source.now);
    const now = Number.isFinite(rawNow)
        ? Math.min(Math.max(rawNow, Date.UTC(2000, 0, 1)), Date.UTC(2100, 0, 1))
        : Date.now();
    // 调价窗口和当晚提醒都按北京时间判断，不跟随宿主系统时区
    const offset = 480;
    const today = new Date(now + offset * 60000).toISOString().slice(0, 10);
    const window = nextWindow(today);

    const pricesText = sources.prices && sources.prices.status === "ready" ? String(sources.prices.text || "") : "";
    const parsed = pricesText ? memo("prices", pricesText, () => parsePriceTable(pricesText)) : null;

    const forecastText = sources.forecast && sources.forecast.status === "ready" ? String(sources.forecast.text || "") : "";
    const forecast = forecastText && window
        ? memo("forecast", window.date + "#" + forecastText, () => parseForecast(forecastText, window.date))
        : null;

    const historyText = sources.history && sources.history.status === "ready" ? String(sources.history.text || "") : "";
    // 单页 500 条约 16 轮，覆盖「近半年」足够；来源起点不足时页脚标出真实日期
    const history = historyText
        ? memo("history", historyText, () => parseHistory(historyText))
        : null;

    const rows = parsed ? parsed.rows : [];

    // 设置改了就以设置为准，点选列表才是临时覆盖；地区没有报价时如实显示「暂无」，不擅自换成别的省。
    // 留空视为未设置，用默认北京；填了但识别不了绝不悄悄退回默认省——
    // 默认省的价格会冒充用户所在地的真实走向，页面直接报「地区无效」，由用户去设置里修正。
    const wanted = String(settings.province || "").trim();
    const normalized = normalizeProvince(wanted);
    const baseRegion = normalized || (wanted === "" ? "北京" : "");
    const regionInvalid = wanted !== "" && !normalized;
    const baseGrade = GRADES[settings.grade] ? settings.grade : "92";
    const sameBase = storage.baseRegion === baseRegion && storage.baseGrade === baseGrade;
    const picked = sameBase ? storage.pickRegion : "";
    const pickedGrade = sameBase ? storage.pickGrade : "";

    const region = PROVINCES.includes(picked) ? picked : baseRegion;

    const gradeKey = GRADES[pickedGrade] ? pickedGrade : baseGrade;
    const grade = GRADES[gradeKey];

    const currentRow = rows.find(row => row.name === region) || null;
    const livePrice = currentRow ? currentRow[grade.field] : null;
    // 报价表的采集日：和历史行的生效日分开判断，谁属于本轮一目了然
    const priceDate = parsed && parsed.updatedAt ? parsed.updatedAt.slice(0, 10) : "";
    const days = window ? Math.round((Date.parse(window.date) - Date.parse(today)) / DAY) : null;

    const rowsOfRegion = history && history[region] ? history[region] : null;
    const roundOptions = { pending: days === 0, priceDate: priceDate };
    // 主价选用哪个源、显示时间跟哪个源走：历史当选用生效日，报价当选用采集时刻。
    // 这样 observed_at / expires_at 不会被「被舍弃的旧报价时间」带着跑，导致历史价误判过期。
    const resolved = resolveGrade(rowsOfRegion, today, currentRow, gradeKey, roundOptions);
    const full = resolved.full;
    const delta = resolved.delta;
    const price = resolved.price > 0 ? resolved.price : livePrice;
    const chosen = resolved.chosen;
    const historyDate = resolved.historyDate;

    // 「当前价格的确认时间」与「调价生效日」分开算：
    // - 报价当选（新价）：确认时间 = 报价采集时刻，48h 新鲜度从这起算；
    // - 历史当选但报价是「较新的可信同价报价」：价格没变、报价只是当天再确认一遍，
    //   显示有效期跟着报价采集时刻走（不因生效日超 48h 被判过期），生效日/涨跌/曲线都不动；
    // - 报价确实旧、不同价、或没有采集日期：保留历史回退，确认时间 = 生效日，不受旧报价限制。
    const quoteUpdatedAt = parsed ? parsed.updatedAt : "";
    const quoteConfirmsSame = chosen === "history" && livePrice > 0 && Math.abs(livePrice - price) < 0.005;
    const quoteNotOlder = !!priceDate && historyDate !== "" && priceDate >= historyDate;
    const updatedAt = chosen === "live"
        ? quoteUpdatedAt
        : (quoteConfirmsSame && quoteNotOlder)
            ? quoteUpdatedAt
            : (historyDate ? historyDate + " 00:00:00" : quoteUpdatedAt);

    const current = withPrice(currentRow, grade.field, price);
    // 排行榜与首页用同一个价：名次按展示价重算，避免 8.60 排在 8.16 后面
    const stats = rows.length ? nationalStats(rows, grade.field, region, price) : null;

    // 旧版存过 "all"（全部）和 "ytd"（今年），来源撑不起长区间后都归入最长档「近半年」
    const legacy = storage.range === "all" || storage.range === "ytd" ? "6m" : storage.range;
    const range = RANGES.some(item => item.key === legacy) ? legacy : "6m";
    const series = sliceSeries(full, range, today);
    const cumulative = series.length >= 2 ? series[series.length - 1].price - series[0].price : null;

    // 对比页一次算齐 92# / 95# / 98#：各自沿用同一套轮次判定，
    // 98# 仍按 95# 同幅调整估算，避免对比页和首页出现两套价格口径
    const compare = ["92", "95", "98"].map(key => {
        const item = resolveGrade(rowsOfRegion, today, currentRow, key, roundOptions);
        return {
            key: key,
            label: GRADES[key].label,
            price: item.price > 0 ? item.price : null,
            delta: item.delta,
            full: item.full,
            series: sliceSeries(item.full, range, today),
            estimated: key === "98"
        };
    });

    // 旧版本没有 compare，非法值一律回首页，避免导航状态卡死
    const view = storage.view === "all" ? "all" : storage.view === "compare" ? "compare" : "home";

    const tank = Math.max(20, Math.min(200, Number(settings.tank) || 50));
    const liter = forecast && forecast.amount ? forecastLiter(forecast.amount, grade.diesel) : null;
    const tankCost = liter ? (liter.low + liter.high) / 2 * tank : null;

    return {
        today: today,
        now: now,
        offset: offset,
        region: region,
        baseRegion: baseRegion,
        pickedRegion: region !== baseRegion ? region : "",
        regionInvalid: regionInvalid && !PROVINCES.includes(picked),
        gradeKey: gradeKey,
        grade: grade,
        tank: tank,
        rows: rows,
        updatedAt: updatedAt,
        priceFromHistory: chosen === "history" && !(quoteConfirmsSame && quoteNotOlder),
        current: current,
        stats: stats,
        forecast: forecast,
        window: window,
        days: days,
        delta: delta,
        series: series,
        full: full,
        range: range,
        cumulative: cumulative,
        liter: liter,
        tankCost: tankCost,
        risk: riskOf(forecast),
        compare: compare,
        view: view,
        storage: {
            baseRegion: baseRegion,
            baseGrade: baseGrade,
            pickRegion: region,
            pickGrade: gradeKey,
            view: view,
            range: range,
            rank: stats ? stats.rank : 0
        }
    };
}

/* ---------- 画布：宽 390，左右内边距 14，内容区 14–376 ---------- */

const PAD = 14;
const EDGE = 376;
const WIDTH = EDGE - PAD;
const ACCENT_HEX = "#E4572E";

function block(nodes, x, y, width, height, options) {
    const opts = options || {};
    nodes.push({
        rect: [x, y, width, height],
        r: opts.r === undefined ? 8 : opts.r,
        fill: opts.fill || "$card",
        hover: opts.action ? { fill: "$track" } : undefined,
        animate: opts.action ? EASE : undefined,
        hit: opts.action ? { action: opts.action } : undefined
    });
}

function segmented(nodes, items, active, x, y, width, height, prefix) {
    const step = width / items.length;
    nodes.push({ rect: [x, y, width, height], r: 8, fill: "$card" });
    // 滑块只有唯一一个节点：切档时同一 id 的位置交给引擎做弹簧过渡，
    // 旧实现「旧块消失、新块出现」必然跳变，这里才会真正滑过去
    const onIndex = Math.max(0, items.findIndex(item => item.key === active));
    nodes.push({
        id: prefix + "-thumb",
        rect: [x + 2 + step * onIndex, y + 2, step - 4, height - 4],
        r: 6,
        fill: "$accent",
        animate: EASE
    });
    items.forEach((item, index) => {
        const left = x + step * index;
        const on = item.key === active;
        // 热区内缩 1px + 圆角：悬停时是独立胶囊块，不会和相邻段连成一条直角矩形（对齐金价组件的做法）
        nodes.push({
            rect: [left + 1, y + 1, step - 2, height - 2],
            r: 7,
            fill: "#00000000",
            hover: on ? undefined : { fill: "$track" },
            animate: EASE,
            hit: { action: prefix + "-" + item.key }
        });
        nodes.push(text(item.label, left + step / 2, y + 16, 10.5, {
            align: "center",
            weight: on ? 700 : 400,
            fill: on ? "#FFFFFF" : "$muted"
        }));
    });
}

/** 时间范围切换：与油品分段同款（容器 r:8、滑块 r:6、热区 r:7），
 *  选中项实底白字，可读性优先于淡底描边。UI 几何完全对齐油品筛选器。 */
function rangeTabs(nodes, active, x, y, width, height) {
    const step = width / RANGES.length;
    nodes.push({ rect: [x, y, width, height], r: 8, fill: "$card" });
    const onIndex = Math.max(0, RANGES.findIndex(item => item.key === active));
    nodes.push({
        id: "range-thumb",
        rect: [x + 2 + step * onIndex, y + 2, step - 4, height - 4],
        r: 6,
        fill: "$accent",
        animate: EASE
    });
    RANGES.forEach((item, index) => {
        const on = item.key === active;
        const left = x + step * index;
        // 热区内缩 1px + 圆角 r:7：悬停是独立胶囊块，不与相邻段连成矩形（对齐油品筛选器）
        nodes.push({
            rect: [left + 1, y + 1, step - 2, height - 2],
            r: 7,
            fill: "#00000000",
            hover: on ? undefined : { fill: "$track" },
            animate: EASE,
            hit: { action: "range-" + item.key }
        });
        nodes.push(text(item.label, left + step / 2, y + height / 2 + 4, 10.5, {
            align: "center",
            weight: on ? 700 : 400,
            fill: on ? "#FFFFFF" : "$muted"
        }));
    });
}

/** 纵轴取整：把上下界落到 0.02/0.05/0.1… 这类整齐刻度上，避免出现 6.87 这种怪数字 */
function niceBounds(min, max) {
    const span = Math.max(max - min, 0.03);
    const steps = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
    let step = steps[steps.length - 1];
    for (const candidate of steps) {
        if (span / candidate <= 2.6) { step = candidate; break; }
    }
    let low = Math.floor(min / step) * step;
    let high = Math.ceil(max / step) * step;
    if (high - max < span * 0.02) high += step;
    if (min - low < span * 0.02) low -= step;
    return { low: Number(low.toFixed(2)), high: Number(high.toFixed(2)), step: step };
}

/**
 * 历次调价窗口的价格曲线：纵轴刻度 + 面积 + 折线 + 末端光点 + 逐点 hover。
 * x 轴按日期线性映射（不再是按轮次等距）：近1月/近3月/近半年是同一根时间轴的缩放，
 * 曲线节点 id 固定，切档时同一日期的点向新位置弹簧过渡，而不是整条重画。
 */
function historyChart(nodes, series, top, height) {
    const left = PAD;
    const right = EDGE - 30;
    const width = right - left;
    const bottom = top + height;
    const prices = series.map(point => point.price);
    const bounds = niceBounds(Math.min.apply(null, prices), Math.max.apply(null, prices));
    const low = bounds.low;
    const high = bounds.high;

    const y = price => top + (high - price) / (high - low) * height;
    const t0 = Date.parse(series[0].date);
    const t1 = Date.parse(series[series.length - 1].date);
    const span = Math.max(1, t1 - t0);
    const xAt = t => left + (t - t0) / span * width;
    const coords = series.map(point => [xAt(Date.parse(point.date)), y(point.price)]);

    // 纵轴：按整刻度画线，中间刻度用虚线，右侧标出价格量级
    const axisTicks = [];
    for (let value = low; value <= high + 0.001; value += bounds.step) axisTicks.push(Number(value.toFixed(2)));
    for (let index = 0; index < axisTicks.length; index++) {
        const axisY = y(axisTicks[index]);
        const edgeTick = index === 0 || index === axisTicks.length - 1;
        nodes.push({
            line: [left, axisY, right, axisY],
            stroke: "$track",
            width: 1,
            dash: edgeTick ? undefined : [3, 4]
        });
        nodes.push(text(axisTicks[index].toFixed(2), EDGE, axisY + 3, 8, {
            align: "right", fill: "$dim"
        }));
    }

    nodes.push({
        id: "trend",
        points: coords,
        area: bottom,
        width: 2,
        cap: "round",
        stroke: "$accent",
        animate: { ms: 320, ease: "spring" },
        fill: {
            linear: [[left, top], [left, bottom]],
            stops: [[0, ACCENT_HEX + "52"], [1, ACCENT_HEX + "00"]]
        },
        tips: series.map((point, index) => ({
            x: coords[index][0],
            label: monthDay(point.date),
            value: money(point.price)
        }))
    });

    for (let index = 0; index < coords.length - 1; index++) {
        nodes.push({ circle: [coords[index][0], coords[index][1], 1.7], fill: "$accent" });
    }

    const head = coords[coords.length - 1];
    nodes.push({ id: "trend-halo", circle: [head[0], head[1], 7], fill: ACCENT_HEX + "2E", animate: EASE });
    nodes.push({ id: "trend-head", circle: [head[0], head[1], 2.8], fill: "$accent", glow: true, animate: EASE });

    // 横轴：刻度直接标在真实数据点（调价窗口日）的位置上，日期与逐点 hover 的 label
    // 严格一致，不再用均匀时间步长凑出「10/12」这种实际没有调价的假刻度，避免「x 轴标 10/12、
    // hover 却识别到 10/30」的错位。首末点强制保留，中间点太挤就让位（近半年点密时宁可稀一点）。
    dateTicks(nodes, series.map(point => point.date), date => xAt(Date.parse(date)), bottom);
}

/** 横轴日期刻度：首末锚定，中间按实际间距自动避让；首页与对比页共用 */
function dateTicks(nodes, dates, xOf, bottom) {
    const placed = [];
    for (let index = 0; index < dates.length; index++) {
        const label = monthDay(dates[index]);
        const boxWidth = textWidth(label, 8);
        const x = xOf(dates[index]);
        const first = index === 0;
        const last = index === dates.length - 1;
        const x0 = first ? x : (last ? x - boxWidth : x - boxWidth / 2);
        const anchor = first ? "left" : (last ? "right" : "center");
        if (first || last) {
            // 首末点无条件保留，是时间轴的两端基准
            placed.push({ label: label, x: x, anchor: anchor, x1: x0 + boxWidth });
            continue;
        }
        const prev = placed[placed.length - 1];
        if (prev && x0 < prev.x1 + 12) continue;
        placed.push({ label: label, x: x, anchor: anchor, x1: x0 + boxWidth });
    }
    for (const tick of placed) {
        nodes.push(text(tick.label, tick.x, bottom + 13, 8, {
            align: tick.anchor, fill: tick.anchor === "right" ? "$muted" : "$dim"
        }));
    }
}

function homeCanvas(state) {
    const nodes = [];
    const g = state.grade;
    // 有该省记录但这一档没报价，也按「暂无」处理，不能显示 0.00
    const row = state.current && state.current[g.field] > 0 ? state.current : null;
    const series = state.series;
    // 两点也能连出真实的涨跌线：近1月通常只有两个调价窗口，卡三点会让这一档长期空白
    const hasChart = series.length >= 2;

    segmented(nodes, [
        { key: "92", label: "92#" },
        { key: "95", label: "95#" },
        { key: "98", label: "98#" },
        { key: "0", label: "0#" }
    ], state.gradeKey, PAD, 0, 152, 24, "grade");

    if (state.rows.length) {
        // 排名入口：胶囊宽度跟文字走，右缘贴齐内容边界，不再出现大片空白；
        // 文字只保留地区名 + 箭头，hover 提示统一挂在整块胶囊上（不是只挂在文字上）；
        // 地区无效时退化为「排名 ›」，仍可点进全国榜
        const rankLabel = (state.region ? state.region + " " : "排名 ") + "›";
        const rankWidth = Math.ceil(textWidth(rankLabel, 9.5)) + 20;
        // 右上角从右往左依次排：地区排名 › / 重置 / 对比，
        // 对比入口层级与排名一致，重置仍是更小更淡的临时操作
        const rankX = EDGE - rankWidth;
        let tailX = rankX - 8;
        let resetX = null;
        if (state.pickedRegion && state.baseRegion) {
            const resetWidth = Math.ceil(textWidth("重置", 9)) + 16;
            resetX = tailX - resetWidth;
            tailX = resetX - 8;
        }
        const compareWidth = Math.ceil(textWidth("对比", 9.5)) + 18;
        const compareX = tailX - compareWidth;
        nodes.push({
            rect: [compareX, 1, compareWidth, 24],
            r: 12,
            fill: "#00000000",
            hover: { fill: "$card", hint: "对比 92# / 95# / 98# 价格" },
            animate: EASE,
            hit: { action: "view-compare" }
        });
        nodes.push(text("对比", compareX + compareWidth / 2, 17, 9.5, {
            align: "center", fill: "$muted"
        }));
        nodes.push({
            rect: [rankX, 1, rankWidth, 24],
            r: 12,
            fill: "#00000000",
            hover: { fill: "$card", hint: "查看全国 " + g.label + " 排名" },
            animate: EASE,
            hit: { action: "view-all" }
        });
        nodes.push(text(rankLabel, rankX + rankWidth / 2, 17, 9.5, {
            align: "center", fill: "$muted"
        }));
        // 从排名页点进来的省份只是临时查看：出现文字「重置」，点一下回到默认地区；
        // 层级低于排名入口（字号更小、颜色更淡），只有真的被切走后才显示
        if (resetX !== null) {
            const resetLabel = "重置";
            const resetWidth = Math.ceil(textWidth(resetLabel, 9)) + 16;
            nodes.push({
                rect: [resetX, 1, resetWidth, 24],
                r: 12,
                fill: "#00000000",
                hover: { fill: "$card", hint: "恢复默认地区 " + state.baseRegion },
                animate: EASE,
                hit: { action: "reset-region" }
            });
            nodes.push(text(resetLabel, resetX + resetWidth / 2, 16.5, 9, {
                align: "center", fill: "$dim"
            }));
        }
    }

    // 设置里的地区识别不了：不显示任何默认省的数据，直接报无效
    if (state.regionInvalid) {
        nodes.push(
            text("默认地区无效", 195, 122, 15, { align: "center", weight: 700, fill: "$text" }),
            text("设置里的地区识别不了：需精确到省级（如 浙江），填省会城市也可以", 195, 150, 10, {
                align: "center", fill: "$muted", max_width: 330
            }),
            text("到插件设置里修正后回到本页；排名页可继续查看全国价格", 195, 170, 9, {
                align: "center", fill: "$dim", max_width: 330
            })
        );
        return { height: 200, nodes: nodes };
    }

    if (!row) {
        const otherExists = state.rows.length > 0;
        nodes.push(
            text(otherExists ? state.region + " 暂无 " + g.label + " 报价" : "暂未取到油价数据", 195, 128, 15, {
                align: "center", weight: 700, fill: "$text", max_width: 340
            }),
            text(otherExists ? "数据源暂未覆盖该地区，可在设置里换一个省份" : "在插件详情里允许读取油价数据源，稍后自动重试",
                195, 152, 10.5, { align: "center", fill: "$muted", max_width: 340 })
        );
        return { height: 200, nodes: nodes };
    }

    // 主价格：数字 + 紧贴单位，右侧同基线的涨跌胶囊
    const priceText = money(row[g.field]);
    const priceSize = fitSize(priceText, 132, 40, 26);
    nodes.push(text(priceText, PAD, 68, priceSize, {
        id: "price-" + state.gradeKey + "-" + priceText,
        animate: { ms: 260, ease: "spring" },
        weight: 800, fill: "$text", max_width: 140
    }));
    nodes.push(text("元/升", PAD + textWidth(priceText, priceSize) + 7, 68, 9.5, { fill: "$dim" }));

    if (state.delta !== null && Math.abs(state.delta) >= 0.005) {
        const rising = state.delta > 0;
        const color = rising ? COLORS.up : COLORS.down;
        // 98# 的涨跌由 95# 同步调整推算，数值旁必须写明估算
        const estimated = state.gradeKey === "98";
        const labelSize = estimated ? 10 : 11;
        const label = (rising ? "↑ " : "↓ ") + Math.abs(state.delta).toFixed(2) + (estimated ? " 估算" : "");
        // 胶囊宽度跟文字走，不写死：估算字样出现/消失时胶囊不会出现大片留白或挤压
        const boxWidth = Math.max(64, Math.ceil(textWidth(label, labelSize)) + 26);
        block(nodes, EDGE - boxWidth, 42, boxWidth, 24, { fill: color + "26", r: 12 });
        nodes.push(text(label, EDGE - boxWidth / 2, 58, labelSize, {
            align: "center", weight: 700, fill: color, max_width: boxWidth - 10,
            hover: { hint: "较上一轮调价" + (rising ? "上调 " : "下调 ") + Math.abs(state.delta).toFixed(2) + " 元/升" + (estimated ? "（按 95# 同步调整估算）" : "") }
        }));
    } else if (state.cumulative !== null && Math.abs(state.cumulative) >= 0.005) {
        const rising = state.cumulative > 0;
        const color = rising ? COLORS.up : COLORS.down;
        const label = "累计 " + (rising ? "↑ " : "↓ ") + Math.abs(state.cumulative).toFixed(2);
        const boxWidth = Math.max(64, Math.ceil(textWidth(label, 9.5)) + 24);
        block(nodes, EDGE - boxWidth, 42, boxWidth, 24, { fill: color + "1F", r: 12 });
        nodes.push(text(label, EDGE - boxWidth / 2, 58, 9.5, {
            align: "center", weight: 700, fill: color, max_width: boxWidth - 10
        }));
    }

    if (state.stats && state.stats.rank) {
        nodes.push(text("全国第 " + state.stats.rank + " / " + state.stats.total, EDGE, 84, 9.5, {
            align: "right", fill: "$dim"
        }));
    }

    nodes.push({ line: [PAD, 96, EDGE, 96], stroke: "$track", width: 1 });

    // 下一轮调价：拿不到本轮公告，日期一律按「预计」表述
    if (state.window) {
        const tonight = state.days === 0;
        let cursor = PAD;
        if (!tonight) {
            nodes.push(text("还有", cursor, 122, 10, { fill: "$muted" }));
            cursor += textWidth("还有", 10) + 4;
        }
        if (tonight) {
            nodes.push(text("今晚", cursor, 122, 15, { weight: 800, fill: "$accent" }));
            cursor += textWidth("今晚", 15) + 5;
            nodes.push(text("预计 24 时生效", cursor, 122, 9.5, { fill: "$dim" }));
        } else {
            nodes.push(text(String(state.days), cursor, 122, 17, { weight: 800, fill: "$accent" }));
            cursor += textWidth(String(state.days), 17) + 3;
            nodes.push(text("天", cursor, 122, 10, { fill: "$muted" }));
            cursor += textWidth("天", 10) + 8;
            nodes.push(text("·  预计 " + monthDay(state.window.date) + " 24 时", cursor, 122, 9.5, { fill: "$dim" }));
        }
    } else {
        nodes.push(text("调价窗口待更新", PAD, 122, 11, { fill: "$muted" }));
    }

    // 时间筛选与油品分段同宽（152），三个中文档位各留出足够内边距，
    // 不再为了给倒计时让位而压到 36px/档
    rangeTabs(nodes, state.range, EDGE - 152, 102, 152, 24);

    // 价格曲线
    if (hasChart) {
        historyChart(nodes, series, 138, 104);
        nodes.push({ line: [PAD, 266, EDGE, 266], stroke: "$track", width: 1 });
    } else {
        const no98 = state.gradeKey === "98";
        // 历史本身是有的，只是这个区间内画不出线：说清是区间记录不足，不是来源坏了
        const emptyRange = !no98 && state.full.length >= 2;
        nodes.push(
            text(no98 ? "98# 暂无可靠估算基准" : emptyRange ? "这个区间调价记录不足" : "历次调价记录暂不可用", 195, 186, 11, {
                align: "center", fill: "$muted"
            }),
            text(no98 ? "历史表没有 98# 记录，换 92# 或 95# 可看曲线" : emptyRange ? "换「近半年」或等下一轮调价后再看" : "当前价格与调价窗口不受影响", 195, 204, 9, {
                align: "center", fill: "$dim"
            })
        );
        nodes.push({ line: [PAD, 226, EDGE, 226], stroke: "$track", width: 1 });
    }

    // 媒体测算：金投网只是媒体汇总，不是官方口径，界面上始终带「媒体测算」前缀
    const forecastY = hasChart ? 286 : 246;
    const footerY = hasChart ? 310 : 270;
    const f = state.forecast;
    if (f && state.liter) {
        const color = f.direction === "上调" ? COLORS.up : f.direction === "下调" ? COLORS.down : "$muted";
        const lowText = state.liter.low.toFixed(2);
        const highText = state.liter.high.toFixed(2);
        const rangeText = lowText === highText ? lowText : lowText + "–" + highText;
        let cursor = PAD;
        nodes.push(text("媒体测算", cursor, forecastY, 8.5, { fill: "$dim" }));
        cursor += textWidth("媒体测算", 8.5) + 5;
        nodes.push(text("预计" + f.direction, cursor, forecastY, 10, { fill: color }));
        cursor += textWidth("预计" + f.direction, 10) + 6;
        nodes.push(text(rangeText, cursor, forecastY, 15, { weight: 800, fill: color, max_width: 120 }));
        cursor += textWidth(rangeText, 15) + 5;
        nodes.push(text("元/升", cursor, forecastY, 9.5, { fill: "$muted" }));

        const cost = state.tankCost
            ? (Math.abs(state.tankCost) >= 10 ? String(Math.round(state.tankCost)) : String(Math.round(Math.abs(state.tankCost) * 10) / 10))
            : "";
        const side = state.risk.tone === "warn"
            ? state.risk.label
            : cost ? "加满 " + state.tank + "L " + (f.direction === "下调" ? "省" : "多花") + " ¥" + cost : "";
        if (side) {
            nodes.push(text(side, EDGE, forecastY, 9, {
                align: "right", fill: state.risk.tone === "warn" ? COLORS.warn : "$dim", max_width: 160
            }));
        }
    } else if (f) {
        const color = f.direction === "上调" ? COLORS.up : f.direction === "下调" ? COLORS.down : "$muted";
        let cursor = PAD;
        nodes.push(text("媒体测算", cursor, forecastY, 8.5, { fill: "$dim" }));
        cursor += textWidth("媒体测算", 8.5) + 5;
        nodes.push(text("预计" + f.direction, cursor, forecastY, 13, { weight: 800, fill: color }));
        cursor += textWidth("预计" + f.direction, 13) + 6;
        if (f.direction !== "搁浅") {
            nodes.push(text("幅度待公布", cursor, forecastY, 9.5, { fill: "$dim" }));
        }
    } else {
        nodes.push(text("媒体测算待更新", PAD, forecastY, 10.5, { fill: "$muted" }));
    }

    nodes.push(text(state.updatedAt ? "更新 " + (state.priceFromHistory ? state.updatedAt.slice(5, 10) : state.updatedAt.slice(5, 16)) : "等待更新", PAD, footerY, 8.5, { fill: "$dim" }));
    // 没有历史时右侧留空，避免下发一个空文案节点
    const span = rangeSpan(state);
    if (span) {
        nodes.push(text(span, EDGE, footerY, 8.5, { align: "right", fill: "$dim" }));
    }

    return { height: footerY + 12, nodes: nodes };
}

function rangeSpan(state) {
    if (!state.series.length) return "";
    const prices = state.series.map(point => point.price);
    const from = state.series[0].date;
    // 任何档位下，来源起点晚于区间起点都如实标出（比如来源只有 16 轮、
    // 「近半年」实际只从五个月前开始），用户一眼能看出是数据源覆盖范围。
    // 起点落在正常窗口附近（半个月内）不算缺口，不标注。
    const config = RANGES.find(item => item.key === state.range) || { months: 6 };
    const rangeStart = Date.parse(state.today) - config.months * 30 * DAY;
    const clipped = Date.parse(from) > rangeStart + 15 * DAY;
    const head = state.series.length + " 轮" + (clipped ? " · 来源自 " + shortDay(from) : "");
    const span = head + " · " + money(Math.min.apply(null, prices)) + "–" + money(Math.max.apply(null, prices));
    // 98# 历史是按 95# 同步调价推算的，页脚必须点明
    return state.gradeKey === "98" ? span + " 元/升 · 98#估算" : span + " 元/升";
}

/** 对比页的三条价格线：同一时间轴、同一纵轴，颜色与图例固定 */
function compareChart(nodes, entries, top, height) {
    const left = PAD;
    const right = EDGE - 30;
    const width = right - left;
    const bottom = top + height;
    const points = [];
    for (const entry of entries) {
        for (const point of entry.series) points.push(point);
    }
    if (points.length < 2) {
        nodes.push(text("历史记录不足，暂时画不出走势", 195, top + 44, 10.5, {
            align: "center", fill: "$muted"
        }));
        return;
    }

    const prices = points.map(point => point.price);
    const bounds = niceBounds(Math.min.apply(null, prices), Math.max.apply(null, prices));
    const low = bounds.low;
    const high = bounds.high;
    const y = price => top + (high - price) / (high - low) * height;

    // 三档调价窗口日期基本一致，取并集后按真实日期定位，缺点的线不会错位
    const dates = [];
    const seen = {};
    for (const point of points) {
        if (!seen[point.date]) {
            seen[point.date] = true;
            dates.push(point.date);
        }
    }
    dates.sort();
    const t0 = Date.parse(dates[0]);
    const t1 = Date.parse(dates[dates.length - 1]);
    const span = Math.max(1, t1 - t0);
    const xAt = t => left + (t - t0) / span * width;

    const axisTicks = [];
    for (let value = low; value <= high + 0.001; value += bounds.step) axisTicks.push(Number(value.toFixed(2)));
    for (let index = 0; index < axisTicks.length; index++) {
        const axisY = y(axisTicks[index]);
        const edgeTick = index === 0 || index === axisTicks.length - 1;
        nodes.push({
            line: [left, axisY, right, axisY],
            stroke: "$track",
            width: 1,
            dash: edgeTick ? undefined : [3, 4]
        });
        nodes.push(text(axisTicks[index].toFixed(2), EDGE, axisY + 3, 8, {
            align: "right", fill: "$dim"
        }));
    }

    for (const entry of entries) {
        if (entry.series.length < 2) continue;
        const coords = entry.series.map(point => [xAt(Date.parse(point.date)), y(point.price)]);
        nodes.push({
            id: "compare-" + entry.key,
            points: coords,
            width: 2,
            cap: "round",
            stroke: SERIES_COLORS[entry.key],
            animate: { ms: 300, ease: "spring" },
            tips: entry.series.map((point, index) => ({
                x: coords[index][0],
                label: monthDay(point.date),
                value: money(point.price)
            }))
        });
        const head = coords[coords.length - 1];
        nodes.push({ circle: [head[0], head[1], 2.6], fill: SERIES_COLORS[entry.key] });
    }

    dateTicks(nodes, dates, date => xAt(Date.parse(date)), bottom);
}

/**
 * 多油品对比：92# / 95# / 98# 的当前价、较上轮涨跌、较 92# 价差，
 * 下方用同一根时间轴看三条历史曲线。0# 柴油量纲和用途不同，留在首页单看。
 */
function compareCanvas(state) {
    const nodes = [];
    const entries = state.compare || [];
    const available = entries.filter(entry => entry.price > 0);

    nodes.push(text("油品对比", PAD, 17, 13, { weight: 700, fill: "$text" }));
    nodes.push({
        id: "compare-back",
        rect: [EDGE - 52, 0, 52, 22],
        r: 11,
        fill: "$card",
        hover: { fill: "$track" },
        animate: EASE,
        hit: { action: "view-home" }
    });
    nodes.push(text("‹ 返回", EDGE - 26, 14.5, 10, {
        align: "center", fill: "$muted", max_width: 44
    }));
    nodes.push(text("当前价 · 全国 31 省", PAD, 46, 9, { fill: "$dim" }));
    rangeTabs(nodes, state.range, EDGE - 152, 30, 152, 24);

    if (!available.length) {
        nodes.push(
            text("暂未取到油价数据", 195, 150, 13, { align: "center", fill: "$muted" }),
            text("在插件详情里允许读取油价数据源后重试", 195, 172, 9.5, {
                align: "center", fill: "$dim", max_width: 330
            })
        );
        return { height: 220, nodes: nodes };
    }

    // 当前价卡片：三行分别是油品、当前价、较上轮、较 92# 价差
    block(nodes, PAD, 64, WIDTH, 92, { fill: "$card", r: 10 });
    const base = available.find(entry => entry.key === "92") || null;
    entries.forEach((entry, index) => {
        const baseline = 84 + index * 28;
        const color = SERIES_COLORS[entry.key];
        nodes.push({ circle: [25, baseline - 4, 3.4], fill: color });
        nodes.push(text(entry.label, 34, baseline, 11.5, {
            weight: 700, fill: "$text"
        }));
        nodes.push(text(entry.price > 0 ? money(entry.price) : "暂无", 140, baseline, 13.5, {
            align: "right", weight: 700,
            fill: entry.price > 0 ? "$text" : "$dim"
        }));

        if (entry.delta !== null && Math.abs(entry.delta) >= 0.005) {
            const rising = entry.delta > 0;
            nodes.push(text((rising ? "↑ " : "↓ ") + Math.abs(entry.delta).toFixed(2), 152, baseline, 9.5, {
                weight: 700, fill: rising ? COLORS.up : COLORS.down
            }));
        }

        let spread = "—";
        let spreadColor = "$dim";
        if (entry.key === "92" && entry.price > 0) {
            spread = "基准";
        } else if (base && entry.price > 0) {
            const diff = entry.price - base.price;
            spread = "较92# " + (diff >= 0 ? "+" : "-") + Math.abs(diff).toFixed(2);
            spreadColor = "$muted";
        }
        if (entry.estimated && entry.price > 0) spread += " · 估算";
        nodes.push(text(spread, EDGE - 10, baseline, 9, {
            align: "right", fill: spreadColor, max_width: 130
        }));

        if (index < entries.length - 1) {
            nodes.push({ line: [24, baseline + 8, EDGE - 10, baseline + 8], stroke: "$track", width: 1 });
        }
    });

    // 图例：颜色与上方圆点、下方折线一一对应
    entries.forEach((entry, index) => {
        const left = PAD + index * 62;
        nodes.push({ circle: [left + 3, 168, 3.2], fill: SERIES_COLORS[entry.key] });
        nodes.push(text(entry.label, left + 11, 172, 9, { fill: "$muted" }));
    });

    compareChart(nodes, entries, 182, 92);
    nodes.push({ line: [PAD, 298, EDGE, 298], stroke: "$track", width: 1 });

    nodes.push(text(state.updatedAt ? "更新 " + (state.priceFromHistory ? state.updatedAt.slice(5, 10) : state.updatedAt.slice(5, 16)) : "等待更新",
        PAD, 312, 8.5, { fill: "$dim" }));
    nodes.push(text("全国最高零售限价", EDGE, 312, 8.5, { align: "right", fill: "$dim" }));

    return { height: 324, nodes: nodes };
}

/**
 * 全国排名：31 个省一次性排好放进可滚动区域，用滚轮浏览，不分页。
 * 31 行一共一百多个节点，比来回翻页更省事，也不会因为翻页丢掉当前位置。
 */
function allCanvas(state) {
    const nodes = [];
    const g = state.grade;
    const sorted = state.stats ? state.stats.sorted : [];
    const rowHeight = 27;
    const listTop = 62;
    // 视口正好 8 行，底部不会露出半截行
    const listHeight = rowHeight * 8;

    nodes.push(text("全国排名", PAD, 17, 13, { weight: 700, fill: "$text" }));
    nodes.push({
        id: "rank-back",
        rect: [EDGE - 52, 0, 52, 22],
        r: 11,
        fill: "$card",
        hover: { fill: "$track" },
        animate: EASE,
        hit: { action: "view-home" }
    });
    nodes.push(text("‹ 返回", EDGE - 26, 14.5, 10, {
        align: "center", fill: "$muted", max_width: 44
    }));

    if (!sorted.length) {
        nodes.push(text("暂未取到全国油价", 195, 140, 13, { align: "center", fill: "$muted" }));
        return { height: 200, nodes: nodes };
    }

    // 排行榜里也能直接换油品，不用退回首页
    segmented(nodes, [
        { key: "92", label: "92#" },
        { key: "95", label: "95#" },
        { key: "98", label: "98#" },
        { key: "0", label: "0#" }
    ], state.gradeKey, PAD, 30, 152, 24, "grade");
    // 无关的操作提示一律不上页面：设置地区无效时如实说明，而不是报一个错位名次；
    // 数据还没到时留空，由下方空态说明，避免误报「地区无效」
    const rankLine = state.stats
        ? (state.regionInvalid || !state.stats.rank
            ? "默认地区无效"
            : "第 " + state.stats.rank + " / " + state.stats.total + " 名")
        : "";
    if (rankLine) {
        nodes.push(text(rankLine, EDGE, 45, 9, {
            align: "right", fill: "$dim", max_width: 120
        }));
    }
    nodes.push({ line: [PAD, 59, EDGE, 59], stroke: "$track", width: 1 });

    const minValue = state.stats.min.value;
    const maxValue = state.stats.max.value;
    const avgValue = state.stats.avg;

    const items = [];
    sorted.forEach((row, index) => {
        const rank = index + 1;
        const y = index * rowHeight;
        const active = row.name === state.region;
        const diff = row.value - avgValue;

        // 行内已完整显示「排名/省名/价格/涨幅」，hover 提示纯属重复，直接去掉；
        // 保留整行可点击切换地区，不加多余的悬停高亮
        items.push({
            rect: [PAD, y, WIDTH, rowHeight],
            fill: "#00000000",
            hit: { action: "pick-" + PROVINCES.indexOf(row.name) }
        });
        if (active) {
            // 高亮胶囊与行同宽；行内文字左右各留 8px，视觉上左右边距对称
            items.push({ rect: [PAD, y + 1, WIDTH, rowHeight - 2], r: 7, fill: ACCENT_HEX + "1F" });
            items.push({ rect: [PAD, y + 7, 2.5, rowHeight - 14], r: 1.2, fill: "$accent" });
        }

        items.push(text(String(rank), PAD + 20, y + 18.5, 8.5, {
            align: "right", weight: rank <= 3 ? 700 : 400,
            fill: rank <= 3 ? "$accent" : "$dim"
        }));
        items.push(text(row.name, PAD + 27, y + 18.8, 11.5, {
            weight: active ? 700 : 500,
            fill: "$text",
            max_width: 74
        }));

        items.push(text(money(row.value), 314, y + 18.8, 13, {
            align: "right",
            weight: active ? 700 : 600,
            fill: row.value === maxValue ? COLORS.up : row.value === minValue ? COLORS.down : active ? "$accent" : "$text"
        }));
        const gap = Math.abs(diff);
        items.push(text(gap < 0.005 ? "0.00" : (diff > 0 ? "+" : "-") + gap.toFixed(2), EDGE - 8, y + 18.2, 9.5, {
            align: "right",
            fill: gap < 0.005 ? "$dim" : diff > 0 ? COLORS.up : COLORS.down
        }));

        if (index < sorted.length - 1) {
            items.push({ line: [PAD + 27, y + rowHeight - 0.5, EDGE - 8, y + rowHeight - 0.5], stroke: "$track", width: 1 });
        }
    });

    // 位置用局部坐标，clip 也写局部：滚动只动内容，裁剪窗口固定在标题下方。
    // 省份不足一屏时不给滚动，避免滚轮拉出空白。
    const contentHeight = sorted.length * rowHeight + 4;
    const listNode = {
        id: "rank-list-" + state.gradeKey,
        translate: [0, listTop],
        clip: [PAD, 0, WIDTH, listHeight],
        animate: { ms: 260, ease: "spring" },
        group: items
    };
    if (contentHeight > listHeight) listNode.scroll = { axis: "y", content: contentHeight };
    nodes.push(listNode);

    const footY = listTop + listHeight + 12;
    nodes.push(text("均价 " + money(avgValue), PAD, footY, 8.5, { fill: "$dim" }));
    nodes.push(text("最高 " + state.stats.max.name + " " + money(maxValue), 195, footY, 8.5, {
        align: "center", fill: COLORS.up
    }));
    nodes.push(text("最低 " + state.stats.min.name + " " + money(minValue), EDGE, footY, 8.5, {
        align: "right", fill: COLORS.down
    }));

    return { height: footY + 10, nodes: nodes };
}

/* ---------- 对外接口 ---------- */

function toPinned(state) {
    if (!state.current) return null;
    // 98# 的涨跌是推算值，常驻位只放价格，避免把估算值当实数
    const delta = state.gradeKey === "98" || state.delta === null || Math.abs(state.delta) < 0.005
        ? ""
        : (state.delta > 0 ? " ↑" : " ↓") + Math.abs(state.delta).toFixed(2);
    return {
        text: (state.region + state.grade.label).slice(0, 12),
        value: money(state.current[state.grade.field]) + delta
    };
}

function refresh(input) {
    const state = compute(input);
    // 只要拿到了全国表就算成功；某个地区缺报价只影响那一页，不能整块判成未授权
    const ready = state.rows.length > 0;
    const f = state.forecast;
    const price = state.current ? state.current[state.grade.field] : 0;
    const estimate = state.gradeKey === "98" ? "（估算）" : "";
    const summary = !ready
        ? "请授权油价数据源"
        : state.regionInvalid
            ? "默认地区无效，请在插件设置中填省级名称（如 浙江）"
            : price > 0
                ? state.region + " " + state.grade.label + " " + money(price) + " 元/升" +
                  (state.delta !== null && Math.abs(state.delta) >= 0.005 ? "，较上轮" + (state.delta > 0 ? "涨 " : "降 ") + Math.abs(state.delta).toFixed(2) + estimate : "") +
                  (state.liter ? "；媒体测算下轮预计" + f.direction + " " + state.liter.low.toFixed(2) + "–" + state.liter.high.toFixed(2) + " 元/升" : "")
                : state.region + " 暂无 " + state.grade.label + " 报价";

    const stamp = state.updatedAt ? Date.parse(state.updatedAt.replace(" ", "T") + "+08:00") : NaN;
    const stampSeconds = Number.isFinite(stamp) ? Math.floor(stamp / 1000) : null;

    const status = ready ? {
        state: "succeeded",
        label: "油价",
        summary: summary,
        metrics: ["92", "95", "98", "0"].map(key => ({
            label: GRADES[key].label + (GRADES[key].diesel ? " 柴油" : " 汽油"),
            value: state.current && state.current[GRADES[key].field] > 0
                ? money(state.current[GRADES[key].field]) + " 元/升"
                : "暂无"
        })),
        note: "各省价格为最高零售限价，实际以加油站挂牌为准。历史曲线取自历次调价窗口生效后的省级价格，98# 按与 95# 同步调整估算。" +
              "媒体测算取自金投网公开报道，基于 10 个工作日原油均价变化，幅度低于 50 元/吨将搁浅；国际油价高于 130 或低于 40 美元时触发天花板/地板价，最终以发改委公告为准。",
        observed_at: stampSeconds === null ? undefined : stampSeconds,
        expires_at: stampSeconds === null ? undefined : stampSeconds + 2 * 86400
    } : {
        state: "offline",
        label: "油价",
        summary: "请授权油价数据源",
        note: "在「设置 → 插件 → 已安装 → 授权数据源」允许读取全国油价表、媒体测算与调价历史。"
    };

    // 先切视图再判断数据：数据没到也进对应的空态，否则点击看起来毫无反应，
    // 等下次刷新数据回来又突然跳页，像是状态丢了
    const canvas = state.view === "all"
        ? allCanvas(state)
        : state.view === "compare"
            ? compareCanvas(state)
            : homeCanvas(state);
    const notice = ready && state.window && state.days === 0 ? windowNotice(state) : undefined;

    return {
        status: status,
        canvas: canvas,
        pinned: toPinned(state),
        notice: notice,
        storage: state.storage
    };
}

function windowNotice(state) {
    // state.offset 固定为 480，无论宿主用什么系统时区，20:00 都按北京时间算
    const minutes = (((state.now + state.offset * 60000) % DAY) + DAY) % DAY / 60000;
    if (minutes < 20 * 60) return undefined;
    const f = state.forecast;
    // 没有拿到本轮测算，就没有任何可以引用给用户看的幅度，只提示窗口
    return {
        id: "window-" + state.window.date,
        title: f ? "今晚 24 时油价调整（预计）" : "预计今晚 24 时有调价窗口",
        body: f && state.liter
            ? "媒体测算，预计" + f.direction + " " +
              state.liter.low.toFixed(2) + "–" + state.liter.high.toFixed(2) + " 元/升" +
              (state.gradeKey === "98" ? "（按 95# 估算）" : "") + "，顺路加油"
            : "窗口日期为预计，幅度以发改委公告为准"
    };
}

function action(input) {
    const source = input || {};
    const id = source.action && source.action.id ? source.action.id : "";
    const storage = Object.assign({}, source.storage || {});
    if (id.indexOf("grade-") === 0) {
        const key = id.slice(6);
        if (GRADES[key]) storage.pickGrade = key;
    } else if (id === "view-all") {
        storage.view = "all";
    } else if (id === "view-compare") {
        storage.view = "compare";
    } else if (id === "view-home") {
        storage.view = "home";
    } else if (id.indexOf("range-") === 0) {
        const key = id.slice(6);
        if (RANGES.some(item => item.key === key)) storage.range = key;
    } else if (id === "reset-region") {
        // 清掉临时选中的省份，回到设置里的默认地区
        storage.pickRegion = "";
    } else if (id.indexOf("pick-") === 0) {
        const index = Number(id.slice(5));
        if (PROVINCES[index]) storage.pickRegion = PROVINCES[index];
        storage.view = "home";
    }
    return refresh(Object.assign({}, source, { storage: storage }));
}
