// 快捷网址：把常去的站点收进一张状态页。每行左边整块是「打开」（没登记域名时给复制），
// 右边的小胶囊才是「置顶为当前站点」。
//
// 改 plugin.json 的 settings 之前先看这里：正式集市的升级检查（spike/market_state.rs 的
// prepare_record）要求新清单保留旧版的每个设置项（key 与 type 都不能变），并且旧值能被原样
// 保留下来。1.0.0 有 title、links（子项 name/url/since）和 open_github/open_bilibili/
// open_zhihu/open_baidu 四个开关，所以这些谁都不能删、子项也不能改名或换类型，否则老用户
// 在集市里升级会被直接拒绝。能改的只有 label、默认值、statusLayout 和这里的脚本逻辑。
//
// 三个平台约束决定了这里的写法：
// 1. refresh 每次都是全新运行，脚本里的变量不会保留。要记住的东西放在返回的 storage 里
//    （这里记 { selected, since, seen }：seen 是每个网址第一次出现的那天，收藏天数由它算），
//    下一次 refresh 从 input.storage 读回来。
// 2. 只有 plugin.json 的 network.hosts 里登记过的域名才能用 open 直接打开，而且最多 4 个
//    （4 是宿主写死的上限，插件改不了）。其余站点只能复制网址，粘到地址栏一样能去。
// 3. 宿主没有右键/次键事件，同一行也给不了两个动作：open 会把整行变成链接，action 只能挂一个。
//    所以列表画在画布上，每行自己切两个热区：左边打开、右边置顶。状态页的 list 组件留给
//    宿主去画时，就只能二选一，做不到「打开为主、置顶为辅」。
const MAX_ITEMS = 8;
const MAX_URL = 300;
// storage.seen 是一段 JSON 字符串，读之前先看一眼长度，免得坏数据把整次刷新拖垮。
const SEEN_LIMIT = 4096;
const CARD_WIDTH = 387;
const ROW_H = 36;
const ROW_GAP = 2;
const LIST_TOP = 24;
const FOOT = 32;
const EMPTY_H = 72;
const BODY_W = CARD_WIDTH - 76;
const PILL_W = 62;
const PILL_X = CARD_WIDTH - PILL_W - 8;
// 与 plugin.json 的 network.hosts 保持一致：这几个域名才允许 open，其余只能 copy。
const OPEN_HOSTS = ["github.com", "www.bilibili.com", "www.zhihu.com", "www.baidu.com"];
// 每个可打开的域名对应一个设置开关。这四个开关 1.0.0 就有，升级检查要求保留，不能并进站点行里。
const OPEN_SWITCH = {
    "github.com": "open_github",
    "www.bilibili.com": "open_bilibili",
    "www.zhihu.com": "open_zhihu",
    "www.baidu.com": "open_baidu"
};
// 站点行里「收藏日期」的清单默认值。留成默认值就当没填，按第一次出现的那天算，
// 免得新加的站点一上来就显示成「收藏 300 多天」。这个值和 plugin.json 里 since 的 default 一致。
const DEFAULT_SINCE = "2026-01-01";
// 用户常写的裸域名也认，发出去的链接统一换成清单里的那个写法。
const OPEN_ALIASES = {};
for (let alias = 0; alias < OPEN_HOSTS.length; alias += 1) {
    const host = OPEN_HOSTS[alias];
    OPEN_ALIASES[host] = host;
    if (host.indexOf("www.") === 0) OPEN_ALIASES[host.slice(4)] = host;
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

// 返回清单里登记的写法；没登记就返回空串，说明这个站点只能复制。
// 只回答「域名在不在白名单里」，允不允许打开由每个站点自己的开关决定。
function openHostFor(host) {
    if (!host) return "";
    const pick = function (candidate) {
        if (!Object.prototype.hasOwnProperty.call(OPEN_ALIASES, candidate)) return "";
        return OPEN_ALIASES[candidate];
    };
    return pick(host) || pick(host.replace(/^www\./, "")) || "";
}

// 设置里的开关是字符串 true/false；没填过按开启算。
function isOff(value) {
    if (value === undefined || value === null || value === "") return false;
    const text = String(value).toLowerCase();
    return text === "false" || text === "0" || text === "off";
}

// 「每个可打开的域名一个开关」：域名没登记就直接不能开；登记了再看这个域名的开关。
function allowsOpen(knownHost, settings) {
    if (!knownHost) return false;
    const name = OPEN_SWITCH[knownHost];
    if (!name) return true;
    return !isOff(settings[name]);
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

function isDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value === null || value === undefined ? "" : value));
}

// 0 天不说「收藏 0 天」，听起来像没收藏成功。
function daysText(days) {
    return days > 0 ? "已收藏 " + days + " 天" : "今天刚收藏";
}

function parseLinks(value, settings) {
    const config = settings || {};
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
        const known = url ? openHostFor(host) : "";
        const allowed = allowsOpen(known, config);
        // 收藏日期是用户填的；留成清单默认值就当没填，迁移和首次出现都按 stored 的那天算。
        const since = isDate(row.since) ? String(row.since) : "";
        const name = clean(row.name, 24);
        links.push({
            index: index,
            // 记住的是网址本身，不是行号：以后在设置里调整站点顺序，置顶的站点不会跟着串位。
            key: url ? keyOf(url) : "i:" + index,
            url: url,
            host: host,
            openUrl: allowed ? withHost(url, known) : "",
            openable: allowed,
            // 域名在名单里、但站点自己的开关关掉了：提示里要能分开说，别让人以为是域名没登记。
            switchedOff: !!known && !allowed,
            since: since,
            name: name || clip(url ? prettyHost(host) : "站点 " + (index + 1), 24)
        });
    }
    return { links: links, broken: false };
}

function readMemory(storage) {
    const source = storage && typeof storage === "object" ? storage : {};
    // seen 存成一段 JSON 字符串，形如 { "u:https://github.com": "2026-12-07" }。
    // 读坏了就当没记过：最差是收藏天数从今天重新算，不会影响别的功能。
    const seen = {};
    if (typeof source.seen === "string" && source.seen.length <= SEEN_LIMIT) {
        try {
            const parsed = JSON.parse(source.seen);
            if (parsed && typeof parsed === "object") {
                Object.keys(parsed).forEach(function (key) {
                    if (isDate(parsed[key]) && key.length <= MAX_URL + 16) seen[key] = parsed[key];
                });
            }
        } catch (error) {
            // 坏数据直接忽略。
        }
    }
    return {
        // key 是 "u:" 加上归一化后的网址，网址本身可能比 MAX_URL 长（补 https:// 之后），
        // 所以这里要比 MAX_URL 宽一点，不然长网址的置顶状态会被截断、下次刷新就丢了。
        selected: typeof source.selected === "string" ? source.selected.slice(0, MAX_URL + 16) : "",
        since: isDate(source.since) ? source.since : "",
        seen: seen
    };
}

function computeState(input) {
    const settings = input.settings || {};
    const today = /^\d{4}-\d{2}-\d{2}$/.test(String(input.today || "")) ? String(input.today) : "";
    const parsed = parseLinks(settings.links, settings);
    const memory = readMemory(input.storage);
    // 收藏天数：用户填了日期就用用户的；只留默认值就当没填，按这个网址第一次出现的那天算，
    // 记进 storage.seen。只记当前列表里还有的网址，删掉的站点不会在存储里留垃圾。
    const seen = {};
    const rows = parsed.links.map(function (link) {
        const picked = link.since && link.since !== DEFAULT_SINCE ? link.since : "";
        const since = link.url ? picked || memory.seen[link.key] || today : "";
        if (since) seen[link.key] = since;
        return {
            index: link.index,
            key: link.key,
            url: link.url,
            host: link.host,
            openUrl: link.openUrl,
            openable: link.openable,
            switchedOff: link.switchedOff,
            since: since,
            name: link.name,
            days: since ? daysBetween(since, today) : null
        };
    });
    let selected = null;
    for (let index = 0; index < rows.length; index += 1) {
        if (rows[index].key === memory.selected && rows[index].url) selected = rows[index];
    }
    const knownDays = rows.map(function (row) { return row.days; }).filter(function (value) { return value !== null; });
    const state = {
        title: clean(settings.title, 12) || "常用网址",
        today: today,
        rows: rows,
        selected: selected,
        memory: {
            selected: selected ? selected.key : "",
            since: selected ? memory.since : "",
            seen: JSON.stringify(seen)
        },
        broken: parsed.broken,
        maxDays: knownDays.length ? Math.max.apply(null, knownDays) : null,
        total: rows.length,
        ready: rows.filter(function (row) { return !!row.url; }).length,
        direct: rows.filter(function (row) { return !!row.openUrl; }).length,
        offCount: rows.filter(function (row) { return row.switchedOff; }).length
    };
    return markPinned(state);
}

// 同一时刻只有一个「当前站点」，画布上的高亮就从它推出来，action 改完状态再算一次即可。
function markPinned(state) {
    for (let index = 0; index < state.rows.length; index += 1) {
        state.rows[index].pinned = !!state.selected && state.selected.key === state.rows[index].key;
    }
    return state;
}

function detailOf(row) {
    if (!row.url) return "网址还不对：以 https:// 开头，或直接写域名";
    // 先单独收一下域名，免得超长域名把后面的「收藏 N 天」挤掉。
    const parts = [clip(prettyHost(row.host), 40)];
    if (row.days !== null) parts.push(daysText(row.days));
    return clip(parts.join(" · "), 80);
}

function summaryOf(state) {
    if (state.broken) return "站点列表读不出来，去设置里重新保存一次";
    if (!state.total) return "还没有站点，去设置里添加";
    const parts = [state.total + " 个站点"];
    if (state.total > state.ready) parts.push((state.total - state.ready) + " 个网址待修");
    parts.push(state.selected ? "当前是「" + state.selected.name + "」" : "点右边「置顶」定当前站点");
    return clip(parts.join(" · "), 120);
}

function toStatus(state) {
    const status = {
        // 还没填站点不算出错，只有列表读不出来、或者填了却一个能用的都没有才标红。
        state: state.broken || (state.total > 0 && !state.ready) ? "error" : "idle",
        label: state.title,
        summary: summaryOf(state)
    };
    const note = state.rows.length
        ? [
            "点一行的左边直接打开；域名不在登记名单里的那几行，点一下是复制网址。",
            "点行尾的「置顶」，把它设成当前站点；再点一次取消。",
            state.offCount ? "有 " + state.offCount + " 个站点关掉了对应域名的打开开关，点它们只会复制网址。" : "",
            state.selected && state.selected.days !== null ? "「" + state.selected.name + "」" + daysText(state.selected.days) + "。" : ""
        ].filter(Boolean).join("\n")
        : "打开插件设置，在「站点」里添加名字和网址；网址最多 80 个字符，超长请用短链接。收藏日期留默认就行，天数会从第一次保存那天算。";
    // 列表由画布自己画（每行两个热区），所以这里不再返回 status.items，免得同一份站点出现两次。
    status.note = clip(note, 300);
    return status;
}

function canvasHeight(state) {
    if (!state.rows.length) return EMPTY_H;
    return LIST_TOP + state.rows.length * ROW_H + (state.rows.length - 1) * ROW_GAP + FOOT;
}

// 一行的两个热区：左边整块（打开或复制）、右边胶囊（置顶/取消置顶）。
function rowNodes(state, row, y0, nodes) {
    const base = { rect: [0, y0, CARD_WIDTH, ROW_H], r: 9, fill: row.pinned ? "#202836" : "#1B2230" };
    if (row.pinned) base.stroke = "#D08A5B";
    nodes.push(base);

    if (row.url) {
        nodes.push({
            rect: [0, y0, BODY_W, ROW_H], r: 9, fill: "#00000000",
            hit: row.openable ? { open: row.openUrl } : { copy: row.url },
            hover: { fill: "#FFFFFF0A", hint: row.openable ? "打开 " + row.name : "复制 " + row.name },
            id: "row_" + row.index
        });
    }

    nodes.push({ text: clip(row.name, 16), at: [14, y0 + 15], size: 12, weight: 600, fill: "#F2F5FA", max_width: 210 });
    nodes.push({
        text: clip(row.url ? detailOf(row) : "网址填错了，去设置里改一下", 40),
        at: [14, y0 + 28], size: 9, fill: row.url ? "#7C8798" : "#E06C75", max_width: 210
    });

    if (row.url) {
        nodes.push({
            text: row.openable ? "↗" : "复制",
            at: [BODY_W - 10, y0 + 21], size: row.openable ? 12 : 10,
            fill: row.openable ? "#D08A5B" : "#7C8798", align: "right"
        });
        nodes.push({
            rect: [PILL_X, y0 + 8, PILL_W, 20], r: 10,
            fill: row.pinned ? "#D08A5B" : "#252C39",
            hit: { action: "pin_" + row.index + "_" + stamp(row.key) },
            hover: { fill: row.pinned ? "#E09A6B" : "#2E3746", hint: row.pinned ? "取消置顶" : "置顶为当前站点" },
            id: "pin_" + row.index
        });
        nodes.push({
            text: row.pinned ? "已置顶" : "置顶",
            at: [PILL_X + PILL_W / 2, y0 + 21], size: 10,
            fill: row.pinned ? "#151A23" : "#A8B2C2", align: "center"
        });
    } else {
        nodes.push({ text: "待修", at: [BODY_W - 10, y0 + 21], size: 10, fill: "#E06C75", align: "right" });
    }
}

function toCanvas(state) {
    const height = canvasHeight(state);
    const nodes = [{ rect: [0, 0, CARD_WIDTH, height], r: 14, fill: "#151A23" }];
    if (!state.rows.length) {
        nodes.push(
            { text: "还没有站点", at: [16, 30], size: 15, weight: 600, fill: "#F2F5FA" },
            { text: "打开插件设置，添加名字和网址（最多 80 个字符）", at: [16, 50], size: 10, fill: "#7C8798", max_width: 350 },
            { text: "收藏日期留默认就行，天数从第一次保存那天算", at: [16, 66], size: 9, fill: "#5B6472", max_width: 350 }
        );
        return { height: height, nodes: nodes };
    }

    nodes.push({ text: "左：打开 · 右：置顶", at: [16, 13], size: 9, fill: "#7C8798" });
    let y0 = LIST_TOP;
    for (let index = 0; index < state.rows.length; index += 1) {
        rowNodes(state, state.rows[index], y0, nodes);
        y0 += ROW_H + ROW_GAP;
    }

    nodes.push({ line: [16, height - 24, CARD_WIDTH - 16, height - 24], stroke: "#252C39", width: 1 });
    nodes.push({
        // 关掉某个站点的开关后，更有用的数字是「有几个能点开」，而不是「有几个网址填对了」。
        text: state.offCount > 0 && state.direct !== state.ready
            ? state.direct + " / " + state.ready + " 个能直接打开"
            : state.ready + " / " + state.total + " 个可用",
        at: [16, height - 10], size: 10, fill: "#7C8798"
    });
    if (state.maxDays !== null) {
        nodes.push({
            text: state.maxDays > 0 ? "最长收藏 " + state.maxDays + " 天" : "今天起记录收藏天数",
            at: [CARD_WIDTH - 16, height - 10], size: 10, fill: "#7C8798", align: "right"
        });
    }
    return { height: height, nodes: nodes };
}

// 把算好的状态渲染成返回值。refresh 和 action 都走这里，action 就不必再算一遍。
function render(state, input) {
    const dayStart = dayNumber(state.today);
    const offset = input.tz && Number.isFinite(input.tz.offset_minutes) ? input.tz.offset_minutes : 0;
    const result = {
        status: toStatus(state),
        canvas: toCanvas(state),
        storage: { selected: state.memory.selected, since: state.memory.since, seen: state.memory.seen }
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
    // 点行尾的胶囊：置顶这一行；已经是当前站点就取消。
    if (index >= 0 && index < state.rows.length && state.rows[index].url) {
        const row = state.rows[index];
        if (!match[2] || match[2] === stamp(row.key)) {
            const keep = state.selected && state.selected.key === row.key;
            state.memory = { selected: keep ? "" : row.key, since: keep ? "" : state.today || "", seen: state.memory.seen };
            state.selected = keep ? null : row;
            markPinned(state);
        }
    }
    return render(state, input);
}
