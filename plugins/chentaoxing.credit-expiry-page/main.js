// 积分到期：只解析 credit-scope 导出的 dashboard.json。
// 插件不访问平台账号、不领取积分、不创建定时任务，也不保存凭据。
var PLATFORM_NAMES = {
    trae: "Trae",
    qoder: "Qoder CN",
    qoder_cn: "Qoder CN",
    work_buddy: "WorkBuddy",
    workbuddy: "WorkBuddy",
    doubao: "豆包",
    mini_max: "MiniMax",
    minimax: "MiniMax",
    qwen_work: "QwenWork",
    qwenwork: "QwenWork",
    z_code: "ZCode",
    zcode: "ZCode",
};


var PLATFORM_KEYS = {
    workbuddy: "work_buddy",
    "qoder cn": "qoder",
    "qodercn": "qoder_cn",
    "豆包": "doubao",
    minimax: "mini_max",
    qwenwork: "qwen_work",
    zcode: "z_code",
};


var PLATFORM_URLS = {
    trae: "https://www.trae.cn/",
    qoder: "https://qoder.cn/account/usage",
    qoder_cn: "https://qoder.cn/account/usage",
    work_buddy: "https://www.workbuddy.ai/",
    workbuddy: "https://www.workbuddy.ai/",
    doubao: "https://www.doubao.com/chat/",
    mini_max: "https://agent.minimax.cn/",
    minimax: "https://agent.minimax.cn/",
};


var NUMERIC_PLATFORM_KEYS = {
    trae: true,
    qoder: true,
    qoder_cn: true,
    work_buddy: true,
    workbuddy: true,
    doubao: true,
    mini_max: true,
    minimax: true,
};


function platformKey(value) {
    var key = value.toLowerCase();
    return PLATFORM_KEYS[key] || key;
}


function cleanText(value, fallback, limit) {
    var text = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim() : "";
    if (!text) return fallback;
    return Array.from(text).slice(0, limit || 40).join("");
}


function amount(value) {
    return typeof value === "number" && isFinite(value) && value >= 0 ? value : null;
}


function formatPoints(value) {
    var text = Number(value).toFixed(Number.isInteger(value) ? 0 : 2);
    var parts = text.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
}


function formatExpiry(value, known) {
    return known ? formatPoints(value) : "金额未知";
}


function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    var date = new Date(value + "T00:00:00Z");
    return isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}


function addDays(value, days) {
    var date = new Date(value + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}


function timestamp(value) {
    if (typeof value === "number") return isFinite(value) ? Math.floor(value / 1000) : null;
    if (typeof value !== "string" || !value) return null;
    // Rust 可能输出 9 位小数；Date 只接受毫秒精度。
    var normalized = value.replace(/(\.\d{6})\d+(?=Z|[+-]\d\d:\d\d$)/, "$1");
    var result = Date.parse(normalized);
    return isFinite(result) ? Math.floor(result / 1000) : null;
}


function localToday(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (!isFinite(date.getTime())) return "";
    return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}


function parseDashboard(payload, today, now) {
    if (!payload || typeof payload !== "object" || !payload.report || typeof payload.report !== "object") {
        throw new Error("不是 credit-scope 看板");
    }
    var report = payload.report;
    if (!Array.isArray(report.platforms) || !report.platforms.length) {
        throw new Error("看板没有平台余额");
    }
    var totalRemaining = amount(report.total_remaining);
    if (totalRemaining === null && report.total_remaining !== undefined) {
        throw new Error("总余额不是有效数字");
    }
    // 快照日期只有 report.today 明确给出才算可核实；缺失时不把汇总里的「今日」当宿主今天。
    var reportToday = validDate(report.today) ? report.today : "";
    if (!reportToday && !validDate(today)) throw new Error("看板缺少日期");
    // 到期窗口按宿主今天日期计算，而不是看板生成日：跨零点后读数仍然对。
    var anchor = validDate(today) ? today : reportToday;
    var summaryUsable = reportToday !== "" && reportToday === anchor;
    var endDate = addDays(anchor, 6);
    var batches = [];
    var bucketMap = Object.create(null);
    var byPlatform = Object.create(null);
    var rawBatches = Array.isArray(report.batches) ? report.batches : [];


    for (var i = 0; i < rawBatches.length; i += 1) {
        var raw = rawBatches[i];
        if (!raw || typeof raw !== "object" || typeof raw.platform !== "string") continue;
        if (raw.expires !== null && raw.expires !== undefined && !validDate(raw.expires)) continue;
        var points = amount(raw.amount);
        if (points === null) continue;
        var expiry = validDate(raw.expires) ? raw.expires : null;
        var key = platformKey(raw.platform);
        var batch = { id: raw.id, platform: key, amount: points, expires: expiry };
        batches.push(batch);
        if (!byPlatform[key]) byPlatform[key] = [];
        byPlatform[key].push(batch);
        if (expiry && expiry >= anchor) {
            if (!bucketMap[expiry]) bucketMap[expiry] = { date: expiry, amount: 0, batchCount: 0 };
            bucketMap[expiry].amount += points;
            bucketMap[expiry].batchCount += 1;
        }
    }


    var platforms = [];
    var platformSum = 0;
    for (var j = 0; j < report.platforms.length; j += 1) {
        var item = report.platforms[j];
        if (!item || typeof item !== "object" || typeof item.platform !== "string") continue;
        var remaining = amount(item.remaining);
        if (remaining === null) continue;
        var platformKeyName = platformKey(item.platform);
        var dated = (byPlatform[platformKeyName] || []).filter(function (batch) { return batch.expires !== null; });
        var todayPoints = 0;
        var weekPoints = 0;
        var nearest = null;
        for (var k = 0; k < dated.length; k += 1) {
            var batchDate = dated[k].expires;
            if (batchDate === anchor) todayPoints += dated[k].amount;
            if (batchDate >= anchor && batchDate <= endDate) weekPoints += dated[k].amount;
            if (batchDate >= anchor && (nearest === null || batchDate < nearest)) nearest = batchDate;
        }
        var nearestFieldPresent = Object.prototype.hasOwnProperty.call(item, "nearest_expiry");
        var nearestValid = validDate(item.nearest_expiry);
        if (nearestValid && item.nearest_expiry >= anchor && (nearest === null || item.nearest_expiry < nearest)) {
            nearest = item.nearest_expiry;
        }
        var nearestNone = nearestFieldPresent && item.nearest_expiry === null;
        var nearestPast = nearestValid && item.nearest_expiry < anchor;
        var hasDated = dated.length > 0;
        var summaryToday = amount(item.expiring_today);
        var summary7d = amount(item.expiring_7d);
        var todayKnown = hasDated;
        var weekKnown = hasDated;
        if (!hasDated) {
            if (summaryToday !== null && summaryUsable) {
                todayPoints = summaryToday;
                todayKnown = true;
            } else if (nearestNone || nearestPast || (nearestValid && item.nearest_expiry > anchor)) {
                todayKnown = true;
            }
            if (summary7d !== null && summaryUsable) {
                weekPoints = summary7d;
                weekKnown = true;
            } else if (nearestNone || nearestPast || (nearestValid && item.nearest_expiry > endDate)) {
                weekKnown = true;
            }
        }
        // 「今天是否到期」与「今天的到期金额是否已知」分开：只有到期日没有金额也计入今日到期。
        var expiresToday = todayPoints > 0 || (nearestValid && item.nearest_expiry === anchor);
        var nearestDayAmount = 0;
        if (nearest !== null) {
            for (var n = 0; n < dated.length; n += 1) {
                if (dated[n].expires === nearest) nearestDayAmount += dated[n].amount;
            }
            if (nearestDayAmount === 0) nearestDayAmount = amount(item.expiring_today) || amount(item.expiring_7d) || 0;
        }
        platforms.push({
            key: platformKeyName,
            name: cleanText(PLATFORM_NAMES[platformKeyName] || item.platform, platformKeyName, 28),
            remaining: remaining,
            expiringToday: todayPoints,
            expiringTodayKnown: todayKnown,
            expiresToday: expiresToday,
            expiring7d: weekPoints,
            expiring7dKnown: weekKnown,
            nearestExpiry: nearest,
            nearestDayAmount: nearestDayAmount,
            expiryKnown: nearest !== null || hasDated,
            accountCount: amount(item.account_count) || 0,
        });
        platformSum += remaining;
    }
    if (!platforms.length) throw new Error("平台余额格式不正确");
    if (totalRemaining === null) totalRemaining = platformSum;


    var expiringToday = 0;
    var expiring7d = 0;
    var datedCount = 0;
    for (var b = 0; b < batches.length; b += 1) {
        if (!batches[b].expires) continue;
        datedCount += 1;
        if (batches[b].expires === anchor) expiringToday += batches[b].amount;
        if (batches[b].expires >= anchor && batches[b].expires <= endDate) expiring7d += batches[b].amount;
    }
    if (!datedCount && summaryUsable) {
        expiringToday = amount(report.expiring_today) || 0;
        expiring7d = amount(report.expiring_7d) || 0;
    }
    var buckets = Object.keys(bucketMap).sort().map(function (date) { return bucketMap[date]; });
    var generatedAt = timestamp(report.generated_at);
    var observedAt = generatedAt !== null ? generatedAt : timestamp(now);
    var staleMissing = generatedAt === null;
    var staleNoDate = reportToday === "";
    var staleOld = !staleMissing && timestamp(now) !== null && timestamp(now) - observedAt > 24 * 3600;
    var staleRolled = reportToday !== "" && reportToday < anchor;
    var stale = staleMissing || staleNoDate || staleOld || staleRolled;
    var staleReason = staleMissing ? "missing" : (staleNoDate ? "unknown-date" : (staleOld ? "old" : (staleRolled ? "rolled" : null)));
    var discovered = Array.isArray(payload.discovered) ? payload.discovered : [];
    var nonNumericNames = [];
    var missingNumericNames = [];
    var knownKeys = Object.create(null);
    platforms.forEach(function (entry) { knownKeys[entry.key] = true; });
    discovered.forEach(function (entry) {
        if (!entry || typeof entry.platform !== "string") return;
        var key = platformKey(entry.platform);
        if (knownKeys[key]) return;
        var name = cleanText(PLATFORM_NAMES[key] || entry.platform, key, 28);
        if (NUMERIC_PLATFORM_KEYS[key]) missingNumericNames.push(name);
        else nonNumericNames.push(name);
    });
    nonNumericNames.sort();
    missingNumericNames.sort();
    var discoveredNames = nonNumericNames.concat(missingNumericNames);


    return {
        totalRemaining: totalRemaining,
        expiringToday: expiringToday,
        expiring7d: expiring7d,
        platforms: platforms,
        batches: batches,
        buckets: buckets,
        snapshotToday: reportToday,
        anchorToday: anchor,
        weekEnd: endDate,
        observedAt: observedAt,
        stale: stale,
        staleReason: staleReason,
        discoveredWithoutBalance: discoveredNames,
        nonNumericPlatforms: nonNumericNames,
        missingNumericPlatforms: missingNumericNames,
        today: anchor,
        now: now,
    };
}


function unavailable(state, label, summary, note) {
    return {
        pinned: null,
        notice: null,
        status: {
            state: state,
            label: label,
            summary: summary,
            note: note,
            tags: ["本地只读"],
        },
    };
}


function buildOutput(model, settings, storage) {
    settings = settings || {};
    var notice = null;
    var nextStorage = storage && typeof storage === "object" ? storage : {};
    var todayPlatformCount = model.platforms.filter(function (entry) { return entry.expiresToday; }).length;
    var todayKnownAmountCount = model.platforms.filter(function (entry) { return entry.expiresToday && entry.expiringTodayKnown; }).length;
    var weekPlatformCount = model.platforms.filter(function (entry) { return entry.expiring7dKnown && entry.expiring7d > 0; }).length;
    var unavailableCount = (model.missingNumericPlatforms || []).length + (model.nonNumericPlatforms || []).length;
    var platformCount = model.platforms.length + unavailableCount;
    if (settings.reminders !== "false" && todayPlatformCount > 0 && nextStorage.notifiedDate !== model.anchorToday) {
        notice = {
            id: "credit-expiry-" + model.anchorToday,
            title: todayKnownAmountCount > 0
                ? todayPlatformCount + " 个平台今日有积分到期"
                : todayPlatformCount + " 个平台今日到期（金额未知）",
            body: "今日有积分到期，完整明细见「积分到期」详情页。",
        };
        nextStorage = { notifiedDate: model.anchorToday };
    }


    var sortedPlatforms = model.platforms.slice().sort(function (a, b) {
        if (a.expiringToday !== b.expiringToday) return b.expiringToday - a.expiringToday;
        if (!!a.nearestExpiry !== !!b.nearestExpiry) return a.nearestExpiry ? -1 : 1;
        if (a.nearestExpiry !== b.nearestExpiry) return (a.nearestExpiry || "9999") < (b.nearestExpiry || "9999") ? -1 : 1;
        return b.remaining - a.remaining;
    });
    var platformItems = sortedPlatforms.map(function (entry) {
        var expiry = entry.nearestExpiry ? "最近 " + entry.nearestExpiry.slice(5) : "最近到期 未知";
        var statusItem = {
            label: entry.name,
            detail: "即将到期 " + formatExpiry(entry.expiringToday, entry.expiringTodayKnown) + " · 当前剩余 " + formatPoints(entry.remaining) + " · 近7日 " + formatExpiry(entry.expiring7d, entry.expiring7dKnown) + " · " + expiry,
            state: entry.expiresToday ? "error" : (entry.nearestExpiry ? "running" : "idle"),
        };
        if (PLATFORM_URLS[entry.key]) statusItem.copy = PLATFORM_URLS[entry.key];
        return statusItem;
    });
    (model.missingNumericPlatforms || []).forEach(function (name) {
        platformItems.push({ label: name, detail: "即将到期 0 · 当前剩余 无法获取 · 近7日 0 · 本次未取到余额", state: "idle" });
    });
    (model.nonNumericPlatforms || []).forEach(function (name) {
        platformItems.push({ label: name, detail: "即将到期 0 · 当前剩余 无法获取 · 近7日 0 · 无数字额度体系", state: "idle" });
    });
    if (platformItems.length > 8) platformItems = platformItems.slice(0, 8);


    var note = "入口：设置→页面管理→插件页面→积分到期看板→打开，点平台行复制官方地址。逐平台显示即将到期/当前剩余/近7日/最近到期，不跨平台总计。JSON 存为 %APPDATA%\\credit-scope\\dashboard.json，在插件页「授权数据源」选中。格式：report{today,generated_at,platforms:[{platform,remaining,nearest_expiry}],batches}+discovered；日期 YYYY-MM-DD/null，≤128KB。只整理手动填写或官方导出数据，不读凭据、不调私有接口。";
    var status = {
        state: model.stale ? "paused" : "succeeded",
        label: model.stale ? "看板已过期" : (todayPlatformCount > 0 ? "今日有积分到期" : "积分余额正常"),
        summary: platformCount + " 个平台 · " + model.platforms.length + " 个可获取余额 · " + todayPlatformCount + " 个今日到期",
        metrics: [
            { label: "余额可获取", value: model.platforms.length + " 个" },
            { label: "余额无法获取", value: unavailableCount + " 个" },
            { label: "今日到期平台", value: todayPlatformCount + " 个" },
            { label: "近7日到期平台", value: weekPlatformCount + " 个" },
            { label: "快照日期", value: model.snapshotToday || "未知" },
        ],
        items: platformItems,
        note: Array.from(note).slice(0, 300).join(""),
        tags: ["本地只读", platformCount + " 平台"],
    };
    if (model.observedAt !== null) status.observed_at = model.observedAt;
    if (model.stale) {
        if (model.staleReason === "rolled") {
            status.alert = "看板日期还停在 " + model.snapshotToday + "，跑一次 credit-scope fetch 后读数会跟上。";
        } else if (model.staleReason === "unknown-date") {
            status.alert = "看板缺少 today 日期字段，无法确认数据属于哪一天；请重新导出 dashboard.json。";
        } else if (model.staleReason === "missing") {
            status.alert = "看板缺少生成时间，无法判断新鲜度；请重新导出 dashboard.json。";
        } else {
            status.alert = "看板超过 24 小时未更新，读数可能过时；请更新 dashboard.json。";
        }
    }


    return {
        status: status,
        pinned: todayPlatformCount > 0 ? {
            text: "今日到期",
            value: todayPlatformCount + " 个平台",
            icon: "calendar",
        } : null,
        notice: notice,
        storage: nextStorage,
    };
}


function refresh(input) {
    input = input || {};
    var now = input.now;
    var today = validDate(input.today) ? input.today : localToday(now);
    var source = input.source;
    if (!source || source.status === "unconfigured") {
        return unavailable("idle", "待授权文件", "选中积分看板文件即可查看", "点「授权数据源」→「选择并授权读取文件」，选中 %APPDATA%\\credit-scope\\dashboard.json。还没有这个文件？按状态页的用法说明准备一份。");
    }
    if (source.status !== "ready" || typeof source.text !== "string") {
        return unavailable("offline", "数据源不可用", "暂时读不到看板文件", "确认 dashboard.json 仍在原路径、文件可读且为 UTF-8，然后在岛仔中手动刷新。");
    }
    try {
        var model = parseDashboard(JSON.parse(source.text), today, now);
        return buildOutput(model, input.settings, input.storage);
    } catch (error) {
        return unavailable("error", "看板格式有误", "无法解析积分数据", "请选择你的积分看板 JSON；字段格式见状态页的用法说明。");
    }
}
