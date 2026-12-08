const CURRENCY_META = {
    USD: { name: "美元", country: "美国", unit: 1 },
    JPY: { name: "日元", country: "日本", unit: 100 },
    HKD: { name: "港元", country: "中国香港", unit: 1 },
    EUR: { name: "欧元", country: "欧元区", unit: 1 },
    GBP: { name: "英镑", country: "英国", unit: 1 },
    KRW: { name: "韩元", country: "韩国", unit: 100 },
    SGD: { name: "新元", country: "新加坡", unit: 1 },
    AUD: { name: "澳元", country: "澳大利亚", unit: 1 },
    CAD: { name: "加元", country: "加拿大", unit: 1 },
    CHF: { name: "瑞郎", country: "瑞士", unit: 1 },
    THB: { name: "泰铢", country: "泰国", unit: 100 },
    TWD: { name: "新台币", country: "中国台湾", unit: 100 },
    MOP: { name: "澳门元", country: "中国澳门", unit: 1 },
    MYR: { name: "林吉特", country: "马来西亚", unit: 1 },
    NZD: { name: "纽元", country: "新西兰", unit: 1 },
    RUB: { name: "卢布", country: "俄罗斯", unit: 100 },
    VND: { name: "越南盾", country: "越南", unit: 1000 },
    IDR: { name: "印尼盾", country: "印尼", unit: 1000 },
    PHP: { name: "比索", country: "菲律宾", unit: 100 },
    INR: { name: "卢比", country: "印度", unit: 100 },
    AED: { name: "迪拉姆", country: "阿联酋", unit: 1 },
    SAR: { name: "里亚尔", country: "沙特", unit: 1 },
    TRY: { name: "里拉", country: "土耳其", unit: 1 },
    BRL: { name: "雷亚尔", country: "巴西", unit: 1 },
    MXN: { name: "比索", country: "墨西哥", unit: 1 },
    SEK: { name: "克朗", country: "瑞典", unit: 1 },
    NOK: { name: "克朗", country: "挪威", unit: 1 },
    DKK: { name: "克朗", country: "丹麦", unit: 1 },
    PLN: { name: "兹罗提", country: "波兰", unit: 1 },
    ZAR: { name: "兰特", country: "南非", unit: 1 }
};

const DEFAULT_CODES = ["USD", "JPY", "HKD", "EUR"];
const MAX_AGE = 24 * 3600;
const FADE = { ms: 200, ease: "linear" };

function getMeta(code, rate) {
    if (CURRENCY_META[code]) return CURRENCY_META[code];
    let unit = 1;
    if (Number.isFinite(rate) && rate > 0) {
        if (rate < 0.01) unit = 1000;
        else if (rate < 0.2) unit = 100;
    }
    return { name: code, country: code, unit };
}

function parseCodeList(raw) {
    if (typeof raw !== "string") return DEFAULT_CODES;
    const parts = raw.toUpperCase().split(/[\s,，;；/]+/).filter(Boolean);
    const seen = [];
    for (const p of parts) {
        if (/^[A-Z]{3}$/.test(p) && p !== "CNY" && !seen.includes(p)) {
            seen.push(p);
        }
    }
    if (seen.length === 0) return DEFAULT_CODES;
    while (seen.length < 4) {
        const next = DEFAULT_CODES.find(c => !seen.includes(c)) ?? "GBP";
        if (seen.includes(next)) break;
        seen.push(next);
    }
    return seen.slice(0, 24);
}

function parseTencent(source) {
    const out = {};
    if (source?.status !== "ready" || typeof source.text !== "string") return out;
    const rows = source.text.split(";").map(s => s.trim()).filter(Boolean);
    for (const row of rows) {
        const eq = row.indexOf('="');
        if (eq < 0 || !row.endsWith('"')) continue;
        const key = row.slice(0, eq);
        if (!key.startsWith("v_wh") || !key.endsWith("CNY")) continue;
        const code = key.slice(4, -3);
        const fields = row.slice(eq + 2, -1).split("~");
        const rawRate = typeof fields[3] === "string" ? fields[3].trim() : "";
        const rate = rawRate !== "" ? Number(rawRate) : NaN;
        const rawChange = typeof fields[12] === "string" ? fields[12].trim() : "";
        const change = rawChange !== "" ? Number(rawChange) : NaN;
        const rawPct = typeof fields[13] === "string" ? fields[13].trim() : "";
        const pct = rawPct !== "" ? Number(rawPct) : NaN;
        const stamp = fields[5] ?? "";
        let at = 0;
        if (stamp.length === 14) {
            const iso = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}+08:00`;
            const parsed = Date.parse(iso);
            if (Number.isFinite(parsed)) at = Math.floor(parsed / 1000);
        }
        if (Number.isFinite(rate) && rate > 0) {
            out[code] = {
                code,
                rate,
                change: Number.isFinite(change) ? change : 0,
                pct: Number.isFinite(pct) ? pct : 0,
                hasDelta: Number.isFinite(pct),
                at,
                source: "tencent"
            };
        }
    }
    return out;
}

function parseErApi(source) {
    const out = {};
    if (source?.status !== "ready" || typeof source.text !== "string") return out;
    let data;
    try {
        data = JSON.parse(source.text);
    } catch {
        return out;
    }
    if (data?.result !== "success" || !data.rates) return out;
    const at = Number.isFinite(data.time_last_update_unix) ? data.time_last_update_unix : 0;
    for (const [code, rawPerCny] of Object.entries(data.rates)) {
        const perCny = Number(rawPerCny);
        if (Number.isFinite(perCny) && perCny > 0) {
            out[code] = {
                code,
                rate: 1 / perCny,
                change: 0,
                pct: 0,
                hasDelta: false,
                at,
                source: "erapi"
            };
        }
    }
    return out;
}

function isFreshQuote(q, now) {
    return Boolean(q && q.at > 0 && q.at <= now + 60 && (now - q.at) < MAX_AGE);
}

function selectQuote(t, e, now) {
    const tFresh = isFreshQuote(t, now);
    const eFresh = isFreshQuote(e, now);
    if (tFresh) return { ...t, isStale: false };
    if (eFresh) return { ...e, isStale: false };
    if (t || e) {
        const picked = (t?.at ?? 0) >= (e?.at ?? 0) ? t : e;
        return { ...picked, isStale: true };
    }
    return null;
}

function evaluateAlert(primaryCode, primaryQuote, threshold, prior) {
    if (threshold <= 0) return { alert: null };
    if (!primaryQuote || primaryQuote.isStale) {
        if (prior && prior.code === primaryCode && prior.threshold === threshold) {
            return { alert: prior };
        }
        return { alert: null };
    }

    const side = Math.sign(primaryQuote.rate - threshold);
    const sameBaseline = prior
        && prior.code === primaryCode
        && prior.threshold === threshold
        && prior.source === primaryQuote.source;

    if (!sameBaseline) {
        return {
            alert: {
                code: primaryCode,
                threshold,
                source: primaryQuote.source,
                at: primaryQuote.at,
                side
            }
        };
    }

    if (primaryQuote.at <= prior.at) {
        return { alert: prior };
    }

    let notice;
    if (side !== 0 && prior.side !== 0 && prior.side * side < 0) {
        const dirWord = side > 0 ? "升破" : "跌破";
        const meta = getMeta(primaryCode, primaryQuote.rate);
        notice = {
            id: `fx-${primaryCode}-${threshold}-${primaryQuote.at}-${side > 0 ? "up" : "down"}`,
            title: `汇率提醒 · ${meta.name}`,
            body: `1 ${primaryCode} 已${dirWord} ${threshold.toFixed(4)} 人民币（当前 ${primaryQuote.rate.toFixed(4)}）`
        };
    }

    return {
        alert: {
            code: primaryCode,
            threshold,
            source: primaryQuote.source,
            at: primaryQuote.at,
            side: side !== 0 ? side : prior.side
        },
        notice
    };
}

function pickChoice(settingValue, allowed, saved, fallback) {
    const val = allowed.includes(settingValue) ? settingValue : fallback;
    if (saved && saved.setting === val && allowed.includes(saved.value)) {
        return saved;
    }
    return { setting: val, value: val };
}

function formatMoney(num) {
    if (!Number.isFinite(num)) return "—";
    const fixed = num >= 1000 ? num.toFixed(2) : num >= 1 ? num.toFixed(2) : num.toFixed(4);
    const [intPart, fracPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return fracPart ? `${grouped}.${fracPart}` : grouped;
}

function formatRate(val) {
    if (!Number.isFinite(val)) return "—";
    return val >= 100 ? val.toFixed(2) : val.toFixed(4);
}

function formatStamp(ts, offsetSec) {
    if (!ts) return "时间未知";
    const d = new Date((ts + offsetSec) * 1000);
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mi = String(d.getUTCMinutes()).padStart(2, "0");
    return `${mm}-${dd} ${hh}:${mi}`;
}

function text(value, x, y, size, opts = {}) {
    return { text: String(value), at: [x, y], size, ...opts };
}

function buildState(input) {
    const { settings = {}, storage = {}, sources = {}, action } = input;
    const now = Math.floor((input.now ?? Date.now()) / 1000);
    const offset = (input.tz?.offset_minutes ?? 480) * 60;

    const watchCodes = parseCodeList(settings.currencies);
    const primaryCode = watchCodes[0];

    const activeSel = pickChoice(primaryCode, watchCodes, storage?.selection?.active, primaryCode);
    const dirSetting = settings.direction === "from_cny" ? "from_cny" : "to_cny";
    const dirSel = pickChoice(dirSetting, ["to_cny", "from_cny"], storage?.selection?.dir, "to_cny");

    const totalPages = Math.max(1, Math.ceil(watchCodes.length / 4));
    let page = Number.isInteger(storage?.page) ? storage.page : 0;
    if (page >= totalPages || page < 0) page = 0;

    const actId = (action?.id ?? "").toLowerCase();
    if (actId.startsWith("pick-")) {
        const code = actId.slice(5).toUpperCase();
        if (watchCodes.includes(code)) {
            activeSel.value = code;
        }
    } else if (actId === "toggle-dir") {
        dirSel.value = dirSel.value === "to_cny" ? "from_cny" : "to_cny";
    } else if (actId === "page-prev") {
        page = (page - 1 + totalPages) % totalPages;
    } else if (actId === "page-next") {
        page = (page + 1) % totalPages;
    }

    const tabCodes = watchCodes.slice(page * 4, page * 4 + 4);
    const activeCode = activeSel.value;
    const direction = dirSel.value;

    const rawAmount = Number(settings.amount);
    const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 100;

    const tencent = parseTencent(sources?.tencent);
    const erapi = parseErApi(sources?.erapi);
    const merged = {};
    for (const code of watchCodes) {
        merged[code] = selectQuote(tencent[code], erapi[code], now);
    }

    const activeQuote = merged[activeCode];
    const primaryQuote = merged[primaryCode];

    const thresholdRaw = Number(settings.alert_rate);
    const threshold = Number.isFinite(thresholdRaw) && thresholdRaw > 0 ? thresholdRaw : 0;
    const alertRes = evaluateAlert(primaryCode, primaryQuote, threshold, storage?.alert ?? null);

    const rising = settings.up_color === "green" ? "#58D791" : "#FF6B6B";
    const falling = settings.up_color === "green" ? "#FF6B6B" : "#58D791";

    const others = watchCodes.filter(c => c !== activeCode);
    const listStart = totalPages > 1 ? (page * 3) % Math.max(1, others.length) : 0;
    const listCodes = [];
    for (let i = 0; i < Math.min(3, others.length); i++) {
        listCodes.push(others[(listStart + i) % others.length]);
    }

    return {
        now,
        offset,
        page,
        totalPages,
        tabCodes,
        listCodes,
        activeCode,
        activeQuote,
        merged,
        amount,
        direction,
        rising,
        falling,
        storage: {
            page,
            selection: { active: activeSel, dir: dirSel },
            alert: alertRes.alert
        },
        notice: alertRes.notice
    };
}

function toCanvas(state) {
    const { totalPages, tabCodes, listCodes, activeCode, activeQuote, merged, amount, direction, rising, falling, offset } = state;
    const nodes = [];

    const hasPaging = totalPages > 1;
    const barX = hasPaging ? 24 : 0;
    const barW = hasPaging ? 282 : 330;
    if (hasPaging) {
        nodes.push({
            rect: [0, 0, 20, 26],
            r: 7,
            fill: "$card",
            hover: { fill: "$track" },
            hit: { action: "page-prev" }
        }, text("‹", 10, 17, 13, { align: "center", fill: "$text", weight: 700 }));
        nodes.push({
            rect: [310, 0, 20, 26],
            r: 7,
            fill: "$card",
            hover: { fill: "$track" },
            hit: { action: "page-next" }
        }, text("›", 320, 17, 13, { align: "center", fill: "$text", weight: 700 }));
    }

    const segW = barW / Math.max(1, tabCodes.length);
    nodes.push({ rect: [barX, 0, barW, 26], r: 8, fill: "$card" });
    tabCodes.forEach((code, idx) => {
        const left = barX + idx * segW;
        const isActive = code === activeCode;
        nodes.push({
            id: `tab-${code}`,
            rect: [left + 1, 1, segW - 2, 24],
            r: 7,
            fill: isActive ? "$accent" : "#00000000",
            hover: isActive ? undefined : { fill: "$track" },
            animate: { ms: 160 },
            hit: { action: `pick-${code.toLowerCase()}` }
        });
        nodes.push(text(code, left + segW / 2, 17, 11.5, {
            align: "center",
            fill: isActive ? "#042F2E" : "$muted",
            weight: isActive ? 700 : 600
        }));
    });

    nodes.push({
        rect: [336, 0, 51, 26],
        r: 7,
        fill: "$card",
        hover: { fill: "$track" },
        hit: { action: "refresh" }
    }, text("刷新", 361.5, 17, 10.5, { align: "center", fill: "$text", weight: 600 }));

    if (!activeQuote) {
        nodes.push(
            text("汇率数据源暂不可用", 193.5, 98, 16, { align: "center", weight: 700, fill: "$text" }),
            text("请检查网络授权或点击右上角刷新", 193.5, 124, 11.5, { align: "center", fill: "$muted" })
        );
        return { height: 196, nodes };
    }

    const meta = getMeta(activeCode, activeQuote.rate);
    const displayRate = activeQuote.rate * meta.unit;
    const rateStr = formatRate(displayRate);
    const titleLabel = meta.country === activeCode
        ? `${activeCode} (${meta.unit} 单位)`
        : `${meta.country} · ${meta.name} (${meta.unit} ${activeCode})`;

    nodes.push(
        text(titleLabel, 0, 50, 12, { fill: "$text", weight: 600, max_width: 176 }),
        text(rateStr, 0, 90, 34, {
            id: `rate-${activeCode}`,
            animate: FADE,
            weight: 800,
            max_width: 176,
            fill: activeQuote.isStale ? "$muted" : "$text"
        })
    );

    if (activeQuote.isStale) {
        nodes.push(
            { rect: [0, 106, 52, 23], r: 6, fill: "#F59E0B30" },
            text("已过期", 26, 121.5, 10.5, { align: "center", weight: 700, fill: "#F59E0B" }),
            text(formatStamp(activeQuote.at, offset), 58, 121.5, 10, { fill: "$dim", max_width: 118 })
        );
    } else if (activeQuote.source === "tencent" && activeQuote.hasDelta) {
        const pct = activeQuote.pct;
        const deltaColor = pct > 0 ? rising : pct < 0 ? falling : "$muted";
        const sign = pct > 0 ? "+" : "";
        nodes.push(
            { rect: [0, 106, 78, 23], r: 6, fill: pct === 0 ? "$card" : deltaColor + "30" },
            text(`${sign}${pct.toFixed(2)}%`, 39, 121.5, 11, { align: "center", weight: 700, fill: deltaColor }),
            text("实时行情", 85, 121.5, 10.5, { fill: "$muted" })
        );
    } else if (activeQuote.source === "tencent") {
        nodes.push(
            { rect: [0, 106, 72, 23], r: 6, fill: "$card" },
            text("实时行情", 36, 121.5, 10.5, { align: "center", fill: "$muted" })
        );
    } else {
        nodes.push(
            { rect: [0, 106, 86, 23], r: 6, fill: "$card" },
            text("每日参考价", 43, 121.5, 10.5, { align: "center", fill: "$muted" })
        );
    }

    const converted = direction === "to_cny"
        ? `${formatMoney(amount)} ${activeCode} ≈ ¥${formatMoney(amount * activeQuote.rate)}`
        : `¥${formatMoney(amount)} ≈ ${formatMoney(amount / activeQuote.rate)} ${activeCode}`;
    nodes.push(
        {
            rect: [0, 144, 176, 40],
            r: 9,
            fill: "$card",
            hover: { fill: "$track" },
            hit: { action: "toggle-dir" }
        },
        text(converted, 10, 163, 12, { weight: 700, fill: "$accent", max_width: 156 }),
        text(direction === "to_cny" ? "外币 → 人民币（点击反转）" : "人民币 → 外币（点击反转）", 10, 178, 9.5, { fill: "$muted", max_width: 156 })
    );

    listCodes.forEach((code, idx) => {
        const q = merged[code];
        const m = getMeta(code, q?.rate);
        const y = 38 + idx * 51;
        nodes.push({
            id: `row-${code}`,
            rect: [186, y, 201, 45],
            r: 9,
            fill: "$card",
            hover: { fill: "$track" },
            hit: { action: `pick-${code.toLowerCase()}` }
        });
        const rowTitle = m.country === code ? code : `${m.country} · ${m.name}`;
        nodes.push(
            text(rowTitle, 196, y + 18, 11.5, { weight: 700, fill: "$text", max_width: 105 }),
            text(`${m.unit} ${code} 兑 CNY`, 196, y + 35, 10, { fill: "$muted" })
        );
        if (q) {
            const valStr = formatRate(q.rate * m.unit);
            const conv = direction === "to_cny"
                ? `¥${formatMoney(amount * q.rate)}`
                : `${formatMoney(amount / q.rate)} ${code}`;
            nodes.push(
                text(valStr, 377, y + 19, 13.5, { align: "right", weight: 800, fill: q.isStale ? "$muted" : "$text" }),
                text(q.isStale ? "已过期" : conv, 377, y + 35, 10.5, { align: "right", fill: q.isStale ? "#F59E0B" : "$accent", weight: 600, max_width: 96 })
            );
        } else {
            nodes.push(text("暂无", 377, y + 26, 11, { align: "right", fill: "$dim" }));
        }
    });

    return { height: 196, nodes };
}

function toPinned(state) {
    const { activeCode, activeQuote } = state;
    if (!activeQuote || activeQuote.isStale) return null;
    const meta = getMeta(activeCode, activeQuote.rate);
    const val = activeQuote.rate * meta.unit;
    const valStr = val >= 100 ? val.toFixed(2) : val.toFixed(3);
    const label = meta.unit === 1 ? activeCode : `${meta.unit}${activeCode}`;
    const labelW = label.length * 7 + 6;
    const nodes = [
        text(label, 2, 15, 10.5, { fill: "$accent", weight: 700 }),
        text(valStr, labelW + 4, 15, 11.5, { fill: "$text", weight: 700 })
    ];
    return {
        canvas: {
            width: labelW + valStr.length * 7 + 10,
            nodes,
            fit_width: true
        }
    };
}

function refresh(input) {
    const state = buildState(input);
    const quote = state.activeQuote;
    const meta = getMeta(state.activeCode, quote?.rate);
    let status;
    if (!quote) {
        status = { state: "offline", label: "汇率数据源暂不可用" };
    } else if (quote.isStale) {
        status = {
            state: "succeeded",
            label: "实时汇率（已过期）",
            summary: `${meta.unit} ${state.activeCode} = ${formatRate(quote.rate * meta.unit)} CNY · 更新于 ${formatStamp(quote.at, state.offset)}`,
            observed_at: quote.at || state.now,
            expires_at: (quote.at || state.now) + MAX_AGE
        };
    } else {
        const srcTag = quote.source === "tencent" ? "实时行情" : "每日参考价";
        status = {
            state: "succeeded",
            label: "实时汇率",
            summary: `${meta.unit} ${state.activeCode} = ${formatRate(quote.rate * meta.unit)} CNY · ${srcTag}`,
            observed_at: quote.at || state.now,
            expires_at: (quote.at || state.now) + MAX_AGE
        };
    }

    return {
        status,
        canvas: toCanvas(state),
        pinned: toPinned(state),
        notice: state.notice,
        storage: state.storage
    };
}

function action(input) {
    return refresh(input);
}
