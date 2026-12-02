// 快捷网址：把常去的站点收进一张状态页。点站点行选中它，页面上方的卡片就变成它的入口；
// 点卡片直接打开，没登记域名的一律复制网址。
//
// 三个平台约束决定了这里的写法：
// 1. refresh 每次都是全新运行，脚本里的变量不会保留。要记住的东西放在返回的 storage 里
//    （这里只记 { selected, since }），下一次 refresh 从 input.storage 读回来。
// 2. 只有 plugin.json 的 network.hosts 里登记过的域名才能用 open 直接打开，而且最多 4 个
//    （4 是宿主写死的上限，插件改不了）。清单里登记的四个域名各配了一个开关，
//    关掉的那个站点就退回 copy，粘到地址栏一样能去。
// 3. 列表行不能放 open：open 会把整行变成链接，点正文直接跳走，选站点就再也选不上了。
//    行的正文只给脚本动作，打开/复制统一放在上方那块画布卡片上。
const MAX_ITEMS = 8;
const MAX_URL = 300;
const CARD_WIDTH = 387;
const CARD_HEIGHT = 132;
// 与 plugin.json 的 network.hosts 保持一致：这几个站点点卡片就能直接打开，其余站点走「复制」。
// key 是设置里对应的开关；关掉的那一个退回复制，清单本身不动（宿主只认清单里这四个）。
const OPEN_HOSTS = [
    { host: "github.com", key: "open_github" },
    { host: "www.bilibili.com", key: "open_bilibili" },
    { host: "www.zhihu.com", key: "open_zhihu" },
    { host: "www.baidu.com", key: "open_baidu" }
];
// 用户常写的裸域名也认，发出去的链接统一换成清单里的那个写法。
const OPEN_ALIASES = {};
for (let alias = 0; alias < OPEN_HOSTS.length; alias += 1) {
    const entry = OPEN_HOSTS[alias];
    OPEN_ALIASES[entry.host] = entry;
    if (entry.host.indexOf("www.") === 0) OPEN_ALIASES[entry.host.slice(4)] = entry;
}

function clip(text, max) {
    return Array.from(String(text)).slice(0, max).join("");
}

function clean(value, max) {
    const text = String(value === null || value === undefined ? "" : value);
    const plain = text.replace(/[\r\n\t\u0000-\u001f\u007f-\u009f]/g, " ").trim();
    return clip(plain, max);
}

function normalizeUrl(value) {
    const text = String(value === null || value === undefined ? "" : value).trim();
    if (!text || text.length > MAX_URL) return "";
    // 网址里不该出现空白。这里直接判错，免得把「我的 博客」拼成看着能用、其实打不开的地址。
    if (/\s/.test(text)) return "";
    const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text;
    if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(full)) return "";
    return full;
}

function hostOf(url) {
    return url.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].toLowerCase();
}

function prettyHost(host) {
    return host.replace(/^www\./, "");
}

// 返回清单里登记的写法；没登记就返回空串，说明只能复制。
// 清单里每一项在设置里都有对应开关，用户关掉就退回 copy。
function openHostFor(host, settings) {
    if (!host) return "";
    const pick = function (candidate) {
        if (!Object.prototype.hasOwnProperty.call(OPEN_ALIASES, candidate)) return "";
        const entry = OPEN_ALIASES[candidate];
        return isOff(settings, entry.key) ? "" : entry.host;
    };
    return pick(host) || pick(host.replace(/^www\./, "")) || "";
}

// 设置里的开关是字符串 true/false；没填过就按开启算。
function isOff(settings, key) {
    const value = settings && settings[key] !== undefined && settings[key] !== null
        ? String(settings[key]).toLowerCase()
        : "true";
    return value === "false" || value === "0" || value === "off";
}

// 把用户写的 host 换成清单里的写法，保证点击时能对上白名单。
// 协议统一成 https：宿主只认 https 链接，用户手写 http:// 时也不能让它整页失败。
function withHost(url, nextHost) {
    return url.replace(/^(https?:\/\/)[^/?#]+/i, "https://" + nextHost);
}

// 拿网址当记忆的钥匙：协议和域名不区分大小写，其余部分照原样。
function keyOf(url) {
    return "u:" + url.replace(/^(https?:\/\/)([^/?#]+)/i, function (head, scheme, host) {
        return scheme.toLowerCase() + host.toLowerCase();
    });
}

// 动作 ID 里带一段钥匙的短指纹：设置里删掉或重排站点后，旧列表上残留的点击
// 不会把「置顶」打到另一个站点上。
function stamp(key) {
    let hash = 0;
    for (let index = 0; index < key.length; index += 1) {
        hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
    }
    return hash.toString(36);
}

function dayNumber(text) {
    const value = Date.parse(String(text) + "T00:00:00Z");
    return Number.isFinite(value) ? Math.floor(value / 86400000) : null;
}

function daysBetween(since, today) {
    const from = dayNumber(since);
    const to = dayNumber(today);
    if (from === null || to === null) return null;
    return Math.max(0, to - from);
}

function parseLinks(value, settings) {
    let rows = value;
    if (rows === null || rows === undefined || rows === "") return { links: [], broken: false };
    if (typeof value === "string") {
        try {
            rows = JSON.parse(value);
        } catch (error) {
            rows = null;
        }
    }
    if (!Array.isArray(rows)) return { links: [], broken: true };
    const links = [];
    for (let index = 0; index < rows.length && links.length < MAX_ITEMS; index += 1) {
        const row = rows[index] && typeof rows[index] === "object" ? rows[index] : {};
        const url = normalizeUrl(row.url);
        const host = url ? hostOf(url) : "";
        const known = url ? openHostFor(host, settings) : "";
        const since = /^\d{4}-\d{2}-\d{2}$/.test(String(row.since || "")) ? String(row.since) : "";
        const name = clean(row.name, 24);
        links.push({
            index: index,
            // 记住的是网址本身，不是行号：以后在设置里调整站点顺序，选中的站点不会跟着串位。
            key: url ? keyOf(url) : "i:" + index,
            url: url,
            host: host,
            openUrl: known ? withHost(url, known) : "",
            openable: !!known,
            since: since,
            name: name || clip(url ? prettyHost(host) : "站点 " + (index + 1), 24)
        });
    }
    return { links: links, broken: false };
}

function readSelected(storage) {
    const source = storage && typeof storage === "object" ? storage : {};
    return {
        // key 是 "u:" 加上归一化后的网址，网址本身可能比 MAX_URL 长（补 https:// 之后），
        // 所以这里要比 MAX_URL 宽一点，不然长网址的选中状态会被截断、下次刷新就丢了。
        selected: typeof source.selected === "string" ? source.selected.slice(0, MAX_URL + 16) : "",
        since: typeof source.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(source.since) ? source.since : ""
    };
}

function computeState(input) {
    const settings = input.settings || {};
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(input.today || "")) ? String(input.today) : "";
    const parsed = parseLinks(settings.links, settings);
    const memory = readSelected(input.storage);
    const rows = parsed.links.map(function (link) {
        return {
            index: link.index,
            key: link.key,
            url: link.url,
            host: link.host,
            openUrl: link.openUrl,
            openable: link.openable,
            since: link.since,
            name: link.name,
            days: link.since ? daysBetween(link.since, today) : null
        };
    });
    let selected = null;
    for (let index = 0; index < rows.length; index += 1) {
        if (rows[index].key === memory.selected && rows[index].url) selected = rows[index];
    }
    const knownDays = rows.map(function (row) { return row.days; }).filter(function (value) { return value !== null; });
    return {
        title: clean(settings.title, 12) || "常用网址",
        today: today,
        rows: rows,
        selected: selected,
        memory: { selected: selected ? selected.key : "", since: selected ? memory.since : "" },
        broken: parsed.broken,
        maxDays: knownDays.length ? Math.max.apply(null, knownDays) : null,
        total: rows.length,
        ready: rows.filter(function (row) { return !!row.url; }).length,
        // 有多少站点能一键打开（受直连开关影响），用来决定提示怎么写。
        direct: rows.filter(function (row) { return !!row.openUrl; }).length,
        offCount: OPEN_HOSTS.filter(function (entry) { return isOff(settings, entry.key); }).length
    };
}

function detailOf(row) {
    if (!row.url) return "网址还不对：以 https:// 开头，或直接写域名";
    // 先单独收一下域名，免得超长域名把后面的「收藏 N 天」挤掉。
    const parts = [clip(prettyHost(row.host), 40)];
    if (row.days !== null) parts.push("收藏 " + row.days + " 天");
    return clip(parts.join(" · "), 80);
}

function summaryOf(state) {
    if (state.broken) return "站点列表读不出来，去设置里重新保存一次";
    if (!state.total) return "还没有站点，去设置里添加";
    const parts = [state.total + " 个站点"];
    if (state.total > state.ready) parts.push((state.total - state.ready) + " 个网址待修");
    parts.push(state.selected ? "当前是「" + state.selected.name + "」" : "点一行选中站点");
    return clip(parts.join(" · "), 120);
}

function toStatus(state) {
    const status = {
        // 还没填站点不算出错，只有列表读不出来、或者填了却一个能用的都没有才标红。
        state: state.broken || (state.total > 0 && !state.ready) ? "error" : "idle",
        label: state.title,
        summary: summaryOf(state)
    };
    if (state.rows.length) {
        status.items = state.rows.map(function (row) {
            const item = { label: row.name, detail: detailOf(row), action: "pin_" + row.index + "_" + stamp(row.key) };
            item.state = !row.url ? "error" : state.selected && state.selected.key === row.key ? "succeeded" : "idle";
            // 列表行不放 open：open 会把整行变成链接，点正文直接跳走，就再也选不上了。
            // 打开和复制都留到上方画布卡片上做，行只负责「选中这个站点」。
            if (row.url) item.copy = row.url;
            return item;
        });
    }
    const note = state.rows.length
        ? [
            "点站点行选中它；再点一下取消，行尾「复制」直接拿到网址。",
            state.selected
                ? (state.selected.openable ? "点上方卡片直接打开「" + state.selected.name + "」。" : "「" + state.selected.name + "」不能直接打开，点卡片复制网址再粘到地址栏。")
                : "选中一个站点后，上方卡片就是它的入口。",
            state.selected && state.selected.days !== null ? "「" + state.selected.name + "」已收藏 " + state.selected.days + " 天。" : ""
        ].filter(Boolean).join("\n")
        : "打开插件设置，在「站点」里添加名字、网址和收藏日期。";
    status.note = clip(note, 300);
    return status;
}

function toCanvas(state) {
    const nodes = [
        { rect: [0, 0, CARD_WIDTH, CARD_HEIGHT], r: 14, fill: "#151A23" },
        { text: "当前站点", at: [18, 27], size: 9, fill: "#7C8798" }
    ];
    if (state.selected) {
        const row = state.selected;
        const action = row.openable ? "打开网址" : "复制网址";
        nodes.push(
            {
                rect: [0, 0, CARD_WIDTH, CARD_HEIGHT], r: 14, fill: "#00000000",
                hit: row.openable ? { open: row.openUrl } : { copy: row.url },
                hover: { opacity: 0.92, hint: action },
                id: "hero"
            },
            { text: clean(row.name, 16), at: [18, 62], size: 23, weight: 700, fill: "#F2F5FA", max_width: 240 },
            { text: clip(prettyHost(row.host) + (row.openable ? " · 可一键打开" : ""), 40), at: [18, 84], size: 11, fill: "#7C8798", max_width: 240 },
            {
                text: row.days === null ? "已选中" : "收藏 " + row.days + " 天",
                at: [369, 27], size: 10, fill: "#D08A5B", align: "right"
            },
            {
                text: row.openable ? "↗ 打开网址" : "复制网址",
                at: [369, 62], size: 12, weight: 700, fill: "#D08A5B", align: "right"
            },
            {
                text: row.openable ? "点卡片就去" : "粘到地址栏",
                at: [369, 84], size: 10, fill: "#7C8798", align: "right"
            }
        );
    } else {
        nodes.push(
            { text: state.rows.length ? "选一个站点" : "还没有站点", at: [18, 62], size: 22, weight: 700, fill: "#F2F5FA" },
            {
                text: state.rows.length ? "点下面的站点行，这里就变成它的入口" : "打开插件设置，添加名字、网址和收藏日期",
                at: [18, 84], size: 11, fill: "#7C8798", max_width: 340
            }
        );
    }
    nodes.push(
        { line: [18, 101, 369, 101], stroke: "#252C39", width: 1 },
        {
            // 关掉某个直连开关后，更有用的数字是「有几个能点开」，而不是「有几个网址填对了」。
            text: state.offCount > 0 && state.direct !== state.ready
                ? state.direct + " / " + state.ready + " 个能直接打开"
                : state.ready + " / " + state.total + " 个可用",
            at: [18, 119], size: 10, fill: "#7C8798"
        },
        {
            text: state.maxDays === null ? "收藏日期待填" : "最长收藏 " + state.maxDays + " 天",
            at: [369, 119], size: 10, fill: "#7C8798", align: "right"
        }
    );
    return { height: CARD_HEIGHT, nodes: nodes };
}

// 把算好的状态渲染成返回值。refresh 和 action 都走这里，action 就不必再算一遍。
function render(state, input) {
    const dayStart = dayNumber(state.today);
    const offset = input.tz && Number.isFinite(input.tz.offset_minutes) ? input.tz.offset_minutes : 0;
    const result = {
        status: toStatus(state),
        canvas: toCanvas(state),
        storage: { selected: state.memory.selected, since: state.memory.since }
    };
    if (dayStart !== null) result.next_refresh_at = (dayStart + 1) * 86400 - offset * 60;
    return result;
}

function refresh(input) {
    return render(computeState(input), input);
}

function action(input) {
    const state = computeState(input);
    const id = String(input.action && input.action.id ? input.action.id : "");
    // pin_<行号>_<钥匙指纹>：指纹对不上说明列表已经改过，这一次点击就不算数。
    const match = /^pin_(\d+)(?:_([a-z0-9]+))?$/.exec(id);
    const index = match ? Number(match[1]) : -1;
    // 点站点行的正文：选中这一行；再点一次取消。
    if (index >= 0 && index < state.rows.length && state.rows[index].url) {
        const row = state.rows[index];
        if (!match[2] || match[2] === stamp(row.key)) {
            const keep = state.selected && state.selected.key === row.key;
            state.memory = { selected: keep ? "" : row.key, since: keep ? "" : state.today || "" };
            state.selected = keep ? null : row;
        }
    }
    return render(state, input);
}
