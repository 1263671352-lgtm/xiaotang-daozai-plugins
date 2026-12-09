const CARD_WIDTH = 375;
const CARD_LEFT = (387 - CARD_WIDTH) / 2;
const DAY_MS = 86400000;
const MAX_USAGE_DAYS = 15;
const USAGE_LIMIT_MESSAGE = "用量查询最多 15 天（含首尾），更多请前往小米 MiMo 官网查询。";

function toNum(value) {
    if (typeof value !== "number" && typeof value !== "string") return NaN;
    if (typeof value === "string" && value.trim() === "") return NaN;
    const number = Number(value);
    return Number.isFinite(number) ? number : NaN;
}

function round2(value) {
    return Math.round(value * 100) / 100;
}

function pinnedCanvas(amount, unit) {
    const label = unit === "元" ? "¥" + amount : amount + " " + unit;
    return {
        width: Math.min(156, Math.max(64, 30 + label.length * 10)),
        nodes: [
            { image: "images/wallet.png", rect: [0, 0, 21, 21], fit: "contain" },
            { text: label, at: [27, 17], size: label.length > 13 ? 13 : 16, weight: 650, fill: "$text" }
        ]
    };
}

function timeLabel(at, offsetMinutes) {
    if (!Number.isFinite(at) || at <= 0) return "";
    const offset = Number.isFinite(offsetMinutes) ? offsetMinutes : -new Date(at * 1000).getTimezoneOffset();
    const date = new Date(at * 1000 + offset * 60000);
    if (!Number.isFinite(date.getTime())) return "";
    const pad = (value) => String(value).padStart(2, "0");
    return "上次成功读取 " + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate()) +
        " " + pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes());
}

function sourceLink(y) {
    return {
        text: "数据来源 Xiaomi MiMo",
        at: [CARD_LEFT, y],
        size: 11,
        fill: "$accent",
        hit: { open: "https://platform.xiaomimimo.com/console" }
    };
}

function unavailable(state, message, storage, offsetMinutes) {
    const nodes = [
        { text: "小米 MiMo 账户余额", at: [CARD_LEFT + 15, 34], size: 16, weight: 650, fill: "$text" },
        { text: message, at: [CARD_LEFT + 15, 61], size: 13, fill: "$text" }
    ];
    const time = timeLabel(storage && storage.at, offsetMinutes);
    if (time) nodes.push({ text: time, at: [CARD_LEFT + 15, 85], size: 11, fill: "$muted" });
    nodes.push(sourceLink(107));
    return {
        quota: null, pinned: null, storage: storage || {},
        status: { state: state, label: "小米 MiMo 账户余额", summary: message },
        canvas: { height: 120, nodes: nodes }
    };
}

function usageDate(value) {
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? date.getTime()
        : NaN;
}

function usageRange(settings) {
    const start = settings.usage_start ?? "2026-11-23";
    const end = settings.usage_end ?? "2026-12-07";
    const startAt = usageDate(start);
    const count = (usageDate(end) - startAt) / DAY_MS + 1;
    if (!Number.isInteger(count) || count < 1) {
        return { message: "请在插件设置中填写有效的起止日期（UTC，YYYY-MM-DD）" };
    }
    if (count > MAX_USAGE_DAYS) {
        return { message: USAGE_LIMIT_MESSAGE };
    }
    return { startAt: startAt, count: count };
}

function usageChart(source, settings, range, currency, balanceUnit) {
    const metric = {
        cost: { title: "消费金额", field: "consumed_amount", unit: balanceUnit },
        tokens: { title: "Token 数", field: "total_tokens", unit: "Token" },
        requests: { title: "请求数", field: "request_count", unit: "次" }
    };
    const mode = Object.hasOwn(metric, settings.usage_metric) ? settings.usage_metric : "cost";
    const selected = metric[mode];
    const empty = (message) => ({ ...selected, count: range.count, message });
    if (range.message) return empty(range.message);
    if (!source || source.status !== "ready" || typeof source.text !== "string") {
        return empty("暂时无法读取日用量");
    }
    let records;
    try {
        records = JSON.parse(source.text)?.data;
    } catch {
        return empty("日用量返回格式异常");
    }
    if (!Array.isArray(records)) return empty("日用量返回格式异常");
    const days = Array.from({ length: range.count }, (_, index) =>
        new Date(range.startAt + index * DAY_MS).toISOString().slice(0, 10));
    const totals = new Map();
    for (const record of records) {
        if (!record || !days.includes(record.date)) continue;
        if (mode === "cost" && record.currency !== currency) continue;
        const value = toNum(record[selected.field]);
        if (Number.isFinite(value) && value >= 0) {
            totals.set(record.date, (totals.get(record.date) || 0) + value);
        }
    }
    if (!totals.size) return empty("所选日期暂无" + selected.title + "记录");
    return { ...selected, count: range.count, days, values: days.map((day) => totals.get(day) ?? null) };
}

function barLabel(value) {
    if (value >= 1000000000) return Number((value / 1000000000).toPrecision(2)) + "B";
    if (value >= 1000000) return Number((value / 1000000).toPrecision(2)) + "M";
    if (value >= 1000) return Number((value / 1000).toPrecision(2)) + "k";
    if (value > 0 && value < 0.01) return value.toExponential(0);
    return String(Number(value.toPrecision(value < 1 ? 2 : 3)));
}

function drawUsage(nodes, chart, left, top) {
    const inset = 3;
    const x = left + inset;
    const duration = chart.count ? chart.count + " 天" : "";
    nodes.push({ text: duration + chart.title + "（UTC，" + chart.unit + "）", at: [x, top], size: 14, weight: 650, fill: "$text" });
    if (chart.message) {
        const size = chart.message === USAGE_LIMIT_MESSAGE ? 13 : 11;
        nodes.push({ text: chart.message, at: [x, top + 21], size: size, fill: "$muted" });
        return top + 29;
    }
    const total = chart.values.reduce((sum, value) => sum + (value ?? 0), 0);
    const totalText = Number(total.toFixed(6)).toString();
    nodes.push({ text: "合计 " + totalText + " " + chart.unit, at: [x, top + 19], size: 12, fill: "$text" });

    const baseline = top + 83;
    const plotWidth = CARD_WIDTH - 2 * inset;
    const slot = plotWidth / chart.days.length;
    const barWidth = Math.min(32, Math.round(slot * 0.65));
    const max = Math.max(...chart.values);
    nodes.push({ rect: [x, baseline, plotWidth, 1], fill: "$text", opacity: 16 / 255 });
    chart.values.forEach((value, index) => {
        if (value === null) return;
        const height = value > 0 ? Math.max(2, Math.round(40 * value / max)) : 0;
        const center = x + (index + 0.5) * slot;
        if (height) nodes.push({ rect: [center - barWidth / 2, baseline - height, barWidth, height], r: 2, fill: "$accent" });
        nodes.push({ text: barLabel(value), at: [center, baseline - height - 4],
            align: "center", max_width: slot, size: 10, fill: "$text" });
    });
    if (chart.days.length <= 7) {
        chart.days.forEach((day, index) => {
            nodes.push({ text: day.slice(5), at: [x + (index + 0.5) * slot, baseline + 13],
                align: "center", size: 11, fill: "$muted" });
        });
    } else {
        nodes.push({ text: chart.days[0].slice(5), at: [x, baseline + 13], size: 11, fill: "$muted" });
        nodes.push({ text: chart.days.at(-1).slice(5), at: [x + plotWidth, baseline + 13], align: "right", size: 11, fill: "$muted" });
    }
    return baseline + 17;
}

function detailCanvas(label, amount, unit, metrics, missingFrozen, at, chart, offsetMinutes) {
    const left = CARD_LEFT;
    const balanceLift = 10;
    const primary = amount.toFixed(2) + " " + unit;
    const nodes = [
        { circle: [left + 16, 28 - balanceLift, 3], fill: "$accent" },
        { text: "小米 MiMo 账户余额", at: [left + 25, 33 - balanceLift], size: 16, weight: 650, fill: "$text" },
        { text: label, at: [left + 15, 59 - balanceLift], size: 12, fill: "$muted" },
        { text: primary, at: [left + 14, 91 - balanceLift], size: Math.min(28, Math.floor(265 / primary.length)), weight: 700, fill: "$text" }
    ];
    metrics.slice(1).forEach(function (metric, index) {
        const x = left + 15 + 85 * index;
        nodes.push({ text: metric.label, at: [x, 116 - balanceLift], size: 11, fill: "$muted" });
        nodes.push({ text: metric.value, at: [x, 136 - balanceLift], size: Math.min(14, Math.max(8, Math.floor(123 / metric.value.length))), fill: "$text" });
    });
    nodes.push({ text: timeLabel(at, offsetMinutes), at: [left + CARD_WIDTH - 15, 89 - balanceLift], align: "right", size: 11, fill: "$muted" });
    if (missingFrozen) nodes.push({ text: "缺少冻结金额，当前显示总余额", at: [left + 15, 155 - balanceLift], size: 11, fill: "$muted" });
    const bottom = drawUsage(nodes, chart, left, missingFrozen ? 176 : 158);
    nodes.push(sourceLink(bottom + 12));
    return { height: bottom + 21, nodes: nodes };
}

function refresh(input) {
    const source = input && input.sources && input.sources.balance;
    const storage = input && input.storage;
    const offsetMinutes = input?.tz?.offset_minutes;
    const settings = input?.settings || {};
    const range = usageRange(settings);
    if (!source || source.status === "unconfigured") {
        return unavailable("idle", "未配置数据源，请在插件设置中授权", storage, offsetMinutes);
    }
    if (source.status !== "ready") return unavailable("offline", "暂时无法读取余额", storage, offsetMinutes);
    if (typeof source.text !== "string") return unavailable("error", "余额返回格式异常", storage, offsetMinutes);

    let data;
    try {
        data = JSON.parse(source.text);
    } catch {
        return unavailable("error", "余额返回格式异常", storage, offsetMinutes);
    }

    const info = data && Array.isArray(data.balance_infos) && data.balance_infos[0];
    const total = toNum(info && info.total_available);
    if (!Number.isFinite(total)) return unavailable("error", "余额返回格式异常", storage, offsetMinutes);

    const currency = String(info.currency || "CNY").trim().toUpperCase();
    const unit = currency === "CNY" ? "元" : /^[A-Z]{3}$/.test(currency) ? currency : "币种未知";
    const frozen = toNum(info.frozen_balance);
    const hasFrozen = Number.isFinite(frozen) && frozen >= 0;
    const spendable = settings.balance_mode === "spendable" && hasFrozen;
    const amount = round2(spendable ? Math.max(0, total - frozen) : total);
    const label = spendable ? "可消费余额" : "总余额（含冻结）";
    const windows = [{ label: label, remaining: amount, unit: unit }];

    const cash = toNum(info.cash_balance);
    if (Number.isFinite(cash)) windows.push({ label: "现金余额", remaining: round2(cash), unit: unit });
    const gift = toNum(info.gift_balance);
    if (Number.isFinite(gift)) windows.push({ label: "赠送余额", remaining: round2(gift), unit: unit });

    const metrics = windows.map(function (window) {
        return { label: window.label, value: window.remaining + " " + window.unit };
    });
    if (hasFrozen) metrics.push({ label: "冻结余额", value: round2(frozen) + " " + unit });

    const credit = toNum(info.credit_available);
    if (Number.isFinite(credit)) metrics.push({ label: "可用授信", value: round2(credit) + " " + unit });

    let summary = label + " " + amount + " " + unit;
    if (settings.balance_mode === "spendable" && !hasFrozen) summary += "（缺少冻结金额）";

    const now = Number.isFinite(input.now) ? input.now : Date.now();
    const at = Math.floor(now / 1000);
    const chart = usageChart(input.sources.usage, settings, range, currency, unit);
    return {
        quota: { windows: windows },
        canvas: detailCanvas(label, amount, unit, metrics, settings.balance_mode === "spendable" && !hasFrozen, at, chart, offsetMinutes),
        pinned: { canvas: pinnedCanvas(amount, unit) },
        status: {
            state: "succeeded",
            label: "小米 MiMo 账户余额",
            summary: summary,
            metrics: metrics,
            observed_at: at,
            expires_at: at + 3600
        },
        storage: { mode: "balance", remaining: amount, unit: unit, at: at }
    };
}
