// 期货岛屿：静态快照 + 本地映射（v3.0.0）
// 宿主按设置原值拼 URL，无法改写请求参数，所以三个数据源都是与输入无关的「按市场拉全量」，
// 由脚本在响应里按品种名/代码 + 月份匹配具体合约，并输出每一步的映射过程。

var VARIETIES = {
    // 上期所 113
    "螺纹钢": ["113", "rb"], "热卷": ["113", "hc"], "铜": ["113", "cu"], "铝": ["113", "al"],
    "锌": ["113", "zn"], "铅": ["113", "pb"], "镍": ["113", "ni"], "锡": ["113", "sn"],
    "黄金": ["113", "au"], "白银": ["113", "ag"], "橡胶": ["113", "ru"], "沥青": ["113", "bu"],
    "燃料油": ["113", "fu"], "纸浆": ["113", "sp"], "不锈钢": ["113", "ss"], "氧化铝": ["113", "ao"],
    "丁二烯橡胶": ["113", "br"], "原油": ["113", "sc"], "20号胶": ["113", "nr"], "低硫燃料油": ["113", "lu"],
    // 大商所 114
    "豆粕": ["114", "m"], "豆油": ["114", "y"], "棕榈油": ["114", "p"], "玉米": ["114", "c"],
    "淀粉": ["114", "cs"], "铁矿石": ["114", "i"], "焦炭": ["114", "j"], "焦煤": ["114", "jm"],
    "PVC": ["114", "v"], "聚丙烯": ["114", "pp"], "塑料": ["114", "l"], "乙二醇": ["114", "eg"],
    "苯乙烯": ["114", "eb"], "液化石油气": ["114", "pg"], "生猪": ["114", "lh"], "豆一": ["114", "a"],
    "豆二": ["114", "b"], "粳米": ["114", "rr"], "鸡蛋": ["114", "jd"], "原木": ["114", "lg"],
    // 郑商所 115（东财代码为大写字母 + 三位月份）
    "烧碱": ["115", "SH"], "甲醇": ["115", "MA"], "PTA": ["115", "TA"], "白糖": ["115", "SR"],
    "棉花": ["115", "CF"], "棉纱": ["115", "CY"], "菜油": ["115", "OI"], "菜粕": ["115", "RM"],
    "油菜籽": ["115", "RS"], "玻璃": ["115", "FG"], "纯碱": ["115", "SA"], "尿素": ["115", "UR"],
    "短纤": ["115", "PF"], "对二甲苯": ["115", "PX"], "苹果": ["115", "AP"], "红枣": ["115", "CJ"],
    "花生": ["115", "PK"], "锰硅": ["115", "SM"], "硅铁": ["115", "SF"], "动力煤": ["115", "ZC"],
    "强麦": ["115", "WH"], "普麦": ["115", "PM"], "早稻": ["115", "RI"], "晚稻": ["115", "LR"],
    "粳稻": ["115", "JR"],
    // 广期所 225（代码为四位月份，与上期/大商一致）
    "碳酸锂": ["225", "lc"], "工业硅": ["225", "si"], "多晶硅": ["225", "ps"]
};

var MARKETS = { "113": "上期所", "114": "大商所", "115": "郑商所", "225": "广期所" };
// 三个数据源：上期/郑商用「按市场全量快照」（可做品种名 + 月份映射），
// 大商与广期合并成一个按代码直查的请求（四个市场总共只能 3 个源）
var SOURCE_KEYS = ["s113", "s115", "s114_225"];
// 固定市场的快照源：行内市场号必须与绑定市场一致，混入其它市场的行一律跳过
var SOURCE_MARKET = { "s113": "113", "s115": "115" };
var CZCE = "115";
var CODE_ONLY = { "114": true, "225": true };

function textOf(value) {
    return String(value == null ? "" : value).trim();
}

// 从三个静态快照里建索引：market -> code(小写) -> 行
// s113 / s115 是列表快照（data.list），只接收行内市场号与绑定市场一致的行；
// s114_225 是直查结果（data.diff），按响应里的 f13 判断市场
function buildIndex(sources) {
    var index = {};
    var counts = {};
    for (var i = 0; i < SOURCE_KEYS.length; i++) {
        var key = SOURCE_KEYS[i];
        var bound = SOURCE_MARKET[key] || "";
        var source = sources[key] || {};
        var rows = [];
        if (source.text) {
            try {
                var parsed = JSON.parse(source.text);
                var data = (parsed && parsed.data) || {};
                rows = parsed.list || data.list || data.diff || [];
            } catch (error) {
                rows = [];
            }
        }
        for (var j = 0; j < rows.length; j++) {
            var raw = rows[j];
            if (!raw) {
                continue;
            }
            var own = String(raw.f13 != null ? raw.f13 : "");
            if (bound && own && own !== bound) {
                // 固定市场快照里混入其它市场的行：跳过，不写入索引，也不覆盖同代码的已有报价
                continue;
            }
            var market = bound || own || key.slice(1);
            var row = {
                dm: raw.dm || raw.f12 || "",
                name: raw.name || raw.f14 || "",
                p: raw.p != null ? raw.p : raw.f2,
                rzjsj: raw.rzjsj != null ? raw.rzjsj : raw.f28,
                qrspj: raw.qrspj != null ? raw.qrspj : raw.f18
            };
            if (!row.dm) {
                continue;
            }
            if (!index[market]) {
                index[market] = {};
                counts[market] = 0;
            }
            index[market][String(row.dm).toLowerCase()] = row;
            counts[market] += 1;
        }
    }
    return { index: index, counts: counts };
}

// 把「烧碱 2701」「sh2701」「115.SH703」这类输入拆成品种与月份
function parseInput(raw) {
    var text = textOf(raw).replace(/\s+/g, "");
    if (!text) {
        return { ok: false, reason: "未填写" };
    }
    text = text.replace(/合约$/, "");
    var prefixed = /^(\d{3})\.(.+)$/.exec(text);
    if (prefixed) {
        return { ok: true, market: prefixed[1], token: prefixed[2] };
    }
    var cjk = /^([\u4e00-\u9fa5]+)(\d{2,4})$/.exec(text);
    if (cjk) {
        return { ok: true, name: cjk[1], month: cjk[2] };
    }
    var latin = /^([A-Za-z]{1,3})(\d{2,4})$/i.exec(text);
    if (latin) {
        return { ok: true, letters: latin[1], month: latin[2] };
    }
    if (/^\d{2,4}$/.test(text)) {
        return { ok: true, month: text };
    }
    return { ok: false, reason: "写法看不懂" };
}

// 郑商所月份是三位：2701 -> 701
function czceMonth(month) {
    return month.length === 4 ? month.slice(1) : month;
}

function resolve(input, index) {
    var parsed = parseInput(input);
    if (!parsed.ok) {
        return { ok: false, step: "解析", detail: parsed.reason };
    }
    var variety = null;
    if (parsed.name) {
        variety = VARIETIES[parsed.name] || VARIETIES[parsed.name.toUpperCase()] || null;
        if (!variety) {
            return { ok: false, step: "品种", detail: "未收录品种「" + parsed.name + "」" };
        }
    } else if (parsed.letters) {
        var letters = parsed.letters.toUpperCase();
        for (var name in VARIETIES) {
            if (VARIETIES[name][1].toUpperCase() === letters) {
                variety = VARIETIES[name];
                break;
            }
        }
        if (!variety) {
            return { ok: false, step: "品种", detail: "未收录代码「" + parsed.letters + "」" };
        }
    }

    var market = parsed.market || (variety ? variety[0] : "");
    var prefix = variety ? variety[1] : "";
    var month = parsed.month || "";
    if (!market) {
        return { ok: false, step: "市场", detail: "缺少市场" };
    }
    if (!MARKETS[market]) {
        return { ok: false, step: "市场", detail: "不支持的市场 " + market };
    }
    if (CODE_ONLY[market] && parsed.name) {
        return {
            ok: false, step: "写法",
            detail: MARKETS[market] + "请填代码，如 " + prefix + "2701"
        };
    }
    if (!index[market]) {
        // 该市场本次没有任何返回，只说明没有行情，不涉及任何其它合约
        var target = parsed.token || ((prefix || "") + (month || ""));
        return { ok: false, step: "匹配", detail: "无行情（" + (target || MARKETS[market]) + "）" };
    }
    if (!month && parsed.token) {
        var token = parsed.token;
        var direct = index[market][String(token).toLowerCase()];
        // 只认代码完全一致的报价，绝不拿同市场里别的合约顶替
        if (direct && String(direct.dm).toLowerCase() === String(token).toLowerCase()) {
            return finish(market, String(direct.dm), direct, variety, input);
        }
        return { ok: false, step: "匹配", detail: "无行情（" + token + "）" };
    }
    if (!month) {
        return { ok: false, step: "月份", detail: "缺少合约月份" };
    }
    var code = market === CZCE ? prefix + czceMonth(month) : prefix + month;
    var row = index[market][code.toLowerCase()];
    if (!row || String(row.dm).toLowerCase() !== code.toLowerCase()) {
        return { ok: false, step: "匹配", detail: "无行情（" + code + "）" };
    }
    return finish(market, code, row, variety, input);
}

function finish(market, code, row, variety, input) {
    var last = Number(row.p);
    var settle = Number(row.rzjsj);
    var close = Number(row.qrspj);
    return {
        ok: true,
        input: input,
        market: market,
        code: code,
        name: row.name || code,
        variety: variety ? variety[1] : "",
        last: isFinite(last) ? last : null,
        prevSettle: isFinite(settle) && settle > 0 ? settle : null,
        prevClose: isFinite(close) && close > 0 ? close : null
    };
}

function decimalsOf(value) {
    if (value == null || !isFinite(value)) {
        return 0;
    }
    var text = String(value);
    var dot = text.indexOf(".");
    return dot < 0 ? 0 : Math.min(2, text.length - dot - 1);
}

function round(value, digits) {
    var scale = Math.pow(10, digits);
    return Math.round(value * scale) / scale;
}

function fmtPrice(value, digits) {
    var text = Number(value).toFixed(digits);
    var parts = text.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
}

function fmtSigned(value, digits) {
    var text = round(value, digits).toFixed(digits);
    return value > 0 ? "+" + text : text;
}

function quoteOf(hit, basisClose) {
    var base = basisClose ? hit.prevClose : hit.prevSettle;
    if (!base || hit.last == null) {
        return { ok: false };
    }
    var digits = decimalsOf(hit.last);
    var change = round(hit.last - base, digits);
    var rate = round((hit.last - base) / base * 100, 2);
    return { ok: true, last: hit.last, change: change, rate: rate, digits: digits };
}

function refresh(ctx) {
    var settings = (ctx && ctx.settings) || {};
    var storage = (ctx && ctx.storage) || {};
    var sources = (ctx && ctx.sources) || {};
    var now = (ctx && ctx.now) || Date.now();
    var basisClose = textOf(settings.basis_close) === "true";
    var showDelta = textOf(settings.show_delta) !== "false";
    var slots = Math.max(1, Math.min(3, Number(settings.slots) || 3));

    var built = buildIndex(sources);
    var index = built.index;
    var loaded = 0;
    for (var mk in built.counts) {
        loaded += built.counts[mk] || 0;
    }
    var empty = loaded === 0;

    var rows = [];
    for (var i = 1; i <= slots; i++) {
        var label = textOf(settings["name_" + i]) || ("品种" + i);
        var input = textOf(settings["code_" + i]);
        if (!input) {
            rows.push({ label: label, input: "", state: "empty", text: "未填写" });
            continue;
        }
        if (empty) {
            rows.push({ label: label, input: input, state: "offline", text: "无网络" });
            console.log("[期货岛屿] " + input + " | 无网络（数据源未返回任何合约）");
            continue;
        }
        var hit = resolve(input, index);
        if (!hit.ok) {
            rows.push({ label: label, input: input, state: "miss", text: hit.step + "：" + hit.detail });
            console.log("[期货岛屿] " + input + " 未解析 | " + hit.step + "：" + hit.detail);
            continue;
        }
        var quote = quoteOf(hit, basisClose);
        if (!quote.ok) {
            rows.push({
                label: label, input: input, hit: hit, state: "miss",
                text: "无有效报价"
            });
            console.log("[期货岛屿] " + input + " => " + hit.market + "." + hit.code + " | 无报价");
            continue;
        }
        rows.push({ label: label, input: input, hit: hit, quote: quote, state: "ok" });
        console.log("[期货岛屿] " + input + " => " + hit.market + "." + hit.code +
            " (" + hit.name + ") | 最新=" + quote.last + " 基准=" + (basisClose ? hit.prevClose : hit.prevSettle));
    }

    var okRows = rows.filter(function (row) { return row.state === "ok"; });

    function lineOf(row) {
        if (row.state !== "ok") {
            return row.label + "  " + row.text;
        }
        var text = row.label + "  " + fmtPrice(row.quote.last, row.quote.digits);
        if (showDelta) {
            text += "  " + fmtSigned(row.quote.change, row.quote.digits) + " " + fmtSigned(row.quote.rate, 2) + "%";
        }
        return text;
    }

    function traceOf(row) {
        if (row.state !== "ok") {
            return row.input ? row.input + " → " + row.text : "";
        }
        return row.input + " → " + row.hit.market + "." + row.hit.code + " → " + fmtPrice(row.quote.last, row.quote.digits);
    }

    // 状态页：每个合约一张卡，卡下方一行映射过程
    var nodes = [];
    var pageWidth = 387;
    var y = 18;
    nodes.push({ text: "期货岛屿", at: [0, y], size: 13, weight: 700, fill: "$text" });
    var stamp = okRows.length ? "已映射 " + okRows.length + "/" + slots : (empty ? "无网络" : "无行情");
    nodes.push({ text: stamp, at: [pageWidth, y], size: 9.5, align: "right", fill: "$dim" });
    y += 16;
    for (var k = 0; k < rows.length; k++) {
        var row = rows[k];
        nodes.push({ rect: [0, y, pageWidth, 58], r: 9, fill: "$card" });
        nodes.push({ text: row.label, at: [12, y + 17], size: 12, weight: 700, fill: "$text", max_width: 160 });
        if (row.state === "ok") {
            var tone = row.quote.change > 0 ? "#FF6B6B" : (row.quote.change < 0 ? "#2FBF71" : "$text");
            nodes.push({
                text: fmtPrice(row.quote.last, row.quote.digits), at: [pageWidth - 12, y + 18],
                size: 15, weight: 700, align: "right", fill: tone, max_width: 140
            });
            nodes.push({
                text: fmtSigned(row.quote.change, row.quote.digits) + " " + fmtSigned(row.quote.rate, 2) + "%",
                at: [pageWidth - 12, y + 34], size: 10, align: "right", fill: tone, max_width: 150
            });
        } else {
            nodes.push({ text: "—", at: [pageWidth - 12, y + 18], size: 15, align: "right", fill: "$dim" });
        }
        var trace = traceOf(row);
        if (trace) {
            nodes.push({ text: trace, at: [12, y + 51], size: 9, fill: "$dim", max_width: 360 });
        }
        y += 66;
    }
    var helpTop = y + 2;
    nodes.push({ text: "填写说明", at: [0, helpTop + 9], size: 10, weight: 700, fill: "$text" });
    var helpLines = [
        "上期 / 郑商：可写「螺纹钢 2701」、rb2701 或 SH701",
        "大商 / 广期：只能写代码，如 m2701、lc2701",
        "原因：数据源只有 3 个，按名字匹配需整份快照"
    ];
    for (var h = 0; h < helpLines.length; h++) {
        nodes.push({
            text: helpLines[h], at: [0, helpTop + 22 + h * 11],
            size: 9, fill: "$dim", max_width: pageWidth
        });
    }
    nodes.push({
        text: (empty ? "无网络：检查网络或数据源授权" : ("已加载 " + loaded + " 个合约")) +
            " · 上期/郑商走快照，大商/广期走直查",
        at: [0, helpTop + 22 + helpLines.length * 11 + 6], size: 8.5, fill: "$dim"
    });
    var pageHeight = helpTop + 22 + helpLines.length * 11 + 16;

    var status = {
        state: okRows.length ? "succeeded" : (empty ? "offline" : "error"),
        label: "期货岛屿",
        summary: okRows.length ? (okRows.length + " 个合约 · " + new Date(now).toTimeString().slice(0, 5)) : (empty ? "无网络" : "无行情")
    };
    var canvas = { height: pageHeight, nodes: nodes };

    // 岛上：三行小字，或 8 秒轮播单条
    var pinned = null;
    var rotate = textOf(settings.rotate) === "true";
    var shown = rows.slice(0, Math.max(1, Math.min(3, rows.length)));
    if (okRows.length || rows.length) {
        if (rotate) {
            var one = okRows[0] || rows[0];
            var textOne = one.state === "ok"
                ? one.label + " " + fmtPrice(one.quote.last, one.quote.digits) +
                  (showDelta ? " " + fmtSigned(one.quote.rate, 2) + "%" : "")
                : one.label + " " + (empty ? "无网络" : "无行情");
            pinned = {
                canvas: {
                    width: Math.max(48, Math.min(156, textOne.length * 6 + 6)),
                    nodes: [{ text: textOne, at: [0, 15], size: 11, weight: 600, fill: "$text", max_width: 150 }]
                }
            };
        } else {
            var pinnedNodes = [];
            for (var m = 0; m < 3; m++) {
                var cell = shown[m];
                var line = "";
                if (!cell) {
                    line = "";
                } else if (cell.state === "ok") {
                    line = cell.label + " " + fmtPrice(cell.quote.last, cell.quote.digits) +
                        (showDelta ? " " + fmtSigned(cell.quote.rate, 2) + "%" : "");
                } else {
                    line = cell.label + " " + (cell.state === "offline" ? "无网络" : "无行情");
                }
                pinnedNodes.push({
                    text: line, at: [0, 7 + m * 6.5], size: 6, weight: 500,
                    fill: cell && cell.state === "ok" && cell.quote.change < 0 ? "#2FBF71" : "$text",
                    max_width: 72
                });
            }
            var widest = 0;
            for (var n = 0; n < pinnedNodes.length; n++) {
                widest = Math.max(widest, pinnedNodes[n].text.length);
            }
            pinned = {
                canvas: {
                    width: Math.max(48, Math.min(156, widest * 6 + 4)),
                    nodes: pinnedNodes
                }
            };
        }
    }

    // 不保留任何本地行情缓存：只用本次响应，取不到就显示无网络/无行情
    return {
        status: status,
        canvas: canvas,
        pinned: pinned,
        storage: { checkedAt: Math.floor(now / 1000), loaded: loaded }
    };
}
