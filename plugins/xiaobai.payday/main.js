// 岛仔插件 SDK v1：refresh 每次从头运行，需记住的内容放进返回的 storage。

const DAY_MS = 86400000;
const MIN_ALLOWANCE_HOURS = 5;
const FULL_ALLOWANCE_HOURS = 8;
const OVERTIME_DAYS_PER_MONTH = 22;
const HOURS_PER_DAY = 8;

function pad2(n) {
    return String(n).padStart(2, "0");
}

function parseDate(value) {
    const text = String(value === undefined || value === null ? "" : value).trim();
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const ms = Date.UTC(year, month - 1, day);
    const date = new Date(ms);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return ms;
}

function formatDate(ms) {
    const date = new Date(ms);
    return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
}

function shortDate(ms) {
    const date = new Date(ms);
    return (date.getUTCMonth() + 1) + "月" + date.getUTCDate() + "日";
}

function parseTime(value, fallback) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value === undefined || value === null ? "" : value).trim());
    if (!match) return fallback;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return fallback;
    return hour * 60 + minute;
}

function localMinutes(now, tz) {
    const offset = Number(tz && tz.offset_minutes) || 0;
    const date = new Date(now + offset * 60000);
    return date.getUTCHours() * 60 + date.getUTCMinutes();
}

function amount(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
}

function money(value) {
    const cents = Math.round(value * 100);
    const yuan = Math.abs(cents) / 100;
    let text = Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2);
    text = text.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (cents < 0 ? "-" : "") + "¥" + text;
}

function plainMoney(value) {
    return money(value).replace("¥", "");
}

function round2(value) {
    return Math.round(value * 100) / 100;
}

// 每月同一天发薪；日期已过则滚到下个月，日号超出当月长度时取当月最后一天。
function addMonths(ms, count) {
    const date = new Date(ms);
    const day = date.getUTCDate();
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, lastDay));
}

function nextPayday(anchor, todayMs) {
    if (anchor === null) return { ms: null, step: 0 };
    let step = 0;
    let ms = anchor;
    while (ms < todayMs && step < 1200) {
        step += 1;
        ms = addMonths(anchor, step);
    }
    return { ms, step };
}

function shifted(anchor, step) {
    if (anchor === null) return null;
    return step > 0 ? addMonths(anchor, step) : anchor;
}

// ---- 月排班表：一行一天，支持单日、日期范围，默认时间可留空继承 ----
function parseMonthDay(text, refYear, nextYear) {
    const value = String(text || "").trim();
    const full = parseDate(value);
    if (full !== null) return full;
    const match = /^(\d{1,2})-(\d{1,2})$/.exec(value);
    if (!match) return null;
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const year = nextYear && month < refYear.month ? refYear.year + 1 : refYear.year;
    return parseDate(year + "-" + pad2(month) + "-" + pad2(day));
}

function scheduleKind(value) {
    const text = String(value === undefined || value === null ? "" : value).trim().toLowerCase();
    if (text === "加班" || text === "overtime" || text === "ot") return "overtime";
    if (text === "休息" || text === "休" || text === "off" || text === "rest") return "off";
    return "normal";
}

function parseSchedule(value, periodStart) {
    let rows;
    try {
        rows = JSON.parse(String(value === undefined || value === null ? "" : value) || "[]");
    } catch (e) {
        return [];
    }
    if (!Array.isArray(rows)) return [];
    const anchorDate = periodStart === null ? new Date() : new Date(periodStart);
    const ref = { year: anchorDate.getUTCFullYear(), month: anchorDate.getUTCMonth() + 1 };
    const out = [];
    rows.forEach(function (row) {
        if (!row || typeof row !== "object") return;
        const dateText = String(row.date || "").trim();
        if (!dateText) return;
        const parts = dateText.split(/[~～至,，;；]/).filter(function (p) { return String(p).trim(); });
        const first = parseMonthDay(parts[0], ref, true);
        if (first === null) return;
        const last = parts.length > 1 ? parseMonthDay(parts[1], ref, true) : first;
        const end = last === null || last < first ? first : last;
        const kind = scheduleKind(row.kind);
        const startText = String(row.start || "").trim();
        const endText = String(row.end || "").trim();
        const extraHours = Number(row.overtime_hours);
        const overtimeHours = Number.isFinite(extraHours) && extraHours > 0 ? Math.min(extraHours, 24) : 0;
        const leaveValue = Number(row.leave_hours);
        const leaveHours = Number.isFinite(leaveValue) && leaveValue > 0 ? Math.min(leaveValue, 24) : 0;
        for (let t = first; t <= end && out.length < 400; t += DAY_MS) {
            out.push({
                date: formatDate(t), kind: kind,
                start: parseTime(startText, -1) >= 0 ? startText : "",
                end: parseTime(endText, -1) >= 0 ? endText : "",
                overtimeHours: overtimeHours,
                leaveHours: leaveHours
            });
        }
    });
    // 同一天以表中靠后的行覆盖靠前的行。
    const map = {};
    out.forEach(function (r) { map[r.date] = r; });
    return Object.keys(map).sort().map(function (k) { return map[k]; });
}

function findOverride(overrides, dayMs) {
    const key = formatDate(dayMs);
    for (let i = 0; i < overrides.length; i += 1) {
        if (overrides[i] && overrides[i].date === key) return overrides[i];
    }
    return null;
}

function dayRule(dayMs, ctx) {
    const override = findOverride(ctx.overrides, dayMs);
    let startMin = ctx.startMin;
    let endMin = ctx.endMin;
    let kind;
    if (override) {
        kind = override.kind;
        const customStart = parseTime(override.start, NaN);
        const customEnd = parseTime(override.end, NaN);
        if (!Number.isNaN(customStart)) startMin = customStart;
        if (!Number.isNaN(customEnd)) endMin = customEnd;
    } else {
        kind = "off";
    }
    // endMin < startMin 表示跨夜班（下班时间属于次日），必须保留原始时间，不得折叠成 1 分钟。
    if (endMin === startMin) endMin = startMin + 1;
    return {
        kind: kind, startMin: startMin, endMin: endMin,
        overnight: endMin < startMin,
        overtimeHours: override ? override.overtimeHours : 0,
        leaveHours: override ? override.leaveHours : 0
    };
}

function countNormalDays(startMs, endMs, ctx) {
    if (startMs === null || endMs === null || endMs < startMs) return 0;
    let count = 0;
    for (let t = startMs; t <= endMs && count < 400; t += DAY_MS) {
        if (dayRule(t, ctx).kind === "normal") count += 1;
    }
    return count;
}

// 午休不计薪，返回区间内扣除午休后的有效工作分钟。
function workMinutesBetween(from, to, ctx) {
    if (to <= from) return 0;
    if (!ctx || !ctx.lunchEnabled || ctx.lunchEnd <= ctx.lunchStart) return to - from;
    const lunchFrom = Math.max(from, ctx.lunchStart);
    const lunchTo = Math.min(to, ctx.lunchEnd);
    const overlap = Math.max(0, lunchTo - lunchFrom);
    return Math.max(0, to - from - overlap);
}

// 班次结束相对归属日 00:00 的分钟数；跨夜班下班在次日，需加一天。
function shiftEndAbs(rule) {
    return rule.endMin + (rule.overnight ? 1440 : 0);
}

// 班次全天有效工时（分钟）。跨夜班拆成「当日 startMin→24:00」+「次日 00:00→endMin」两段。
function shiftFullMinutes(rule, ctx) {
    if (rule.overnight) {
        return workMinutesBetween(rule.startMin, 1440, ctx) + workMinutesBetween(0, rule.endMin, ctx);
    }
    return workMinutesBetween(rule.startMin, rule.endMin, ctx);
}

// 截至 upto（相对班次归属日 00:00 的分钟，可超过 1440）已工作的有效分钟。
function workedMinutes(upto, rule, ctx) {
    if (rule.overnight) {
        const first = workMinutesBetween(rule.startMin, Math.min(upto, 1440), ctx);
        const second = upto > 1440 ? workMinutesBetween(0, Math.min(upto - 1440, rule.endMin), ctx) : 0;
        return first + second;
    }
    return workMinutesBetween(rule.startMin, Math.min(upto, rule.endMin), ctx);
}

function dayWorkInfo(dayMs, todayMs, minutes, rule, ctx) {
    const full = shiftFullMinutes(rule, ctx);
    // dayDiff：>0 归属日在过去，=0 今天，<0 未来
    const dayDiff = Math.round((todayMs - dayMs) / DAY_MS);
    if (full === 0 || dayDiff < 0) return { full, worked: 0, ratio: 0, hours: 0 };
    let upto;
    if (dayDiff > 0) {
        // 归属日已过去：跨夜班若延续到今天凌晨且尚未下班，按实际进度计，不全额。
        if (rule.overnight && dayDiff === 1 && minutes < rule.endMin) {
            upto = 1440 + minutes;
        } else {
            return { full, worked: full, ratio: 1, hours: full / 60 };
        }
    } else {
        upto = minutes;
    }
    const worked = Math.min(full, workedMinutes(upto, rule, ctx));
    return { full, worked, ratio: full > 0 ? worked / full : 0, hours: worked / 60 };
}

function allowanceFactor(hours) {
    if (hours >= FULL_ALLOWANCE_HOURS) return 1;
    if (hours >= MIN_ALLOWANCE_HOURS) return 0.5;
    return 0;
}

function accumulate(startMs, endMs, todayMs, minutes, ctx) {
    let post = 0;
    let meal = 0;
    let transport = 0;
    let overtime = 0;
    let overtimeHours = 0;
    let leaveHours = 0;
    let leaveDeduction = 0;
    let workdays = 0;
    let overtimeDays = 0;
    let halfDays = 0;
    if (startMs === null || endMs === null || endMs < startMs) {
        return { post, meal, transport, overtime, overtimeHours, leaveHours, leaveDeduction, workdays, overtimeDays, halfDays, total: 0 };
    }
    for (let t = startMs; t <= endMs && workdays + overtimeDays < 400; t += DAY_MS) {
        const rule = dayRule(t, ctx);
        if (rule.kind === "off") continue;
        const info = dayWorkInfo(t, todayMs, minutes, rule, ctx);
        if (info.worked <= 0) continue;
        // 请假时长从当天有效工时中扣除，岗位工资与补助档位同步按扣减后的工时计算。
        const plannedLeave = info.full > 0 ? Math.min((rule.leaveHours || 0) * 60, info.full) : 0;
        const leaveFactor = info.full > 0 ? Math.max(0, info.full - plannedLeave) / info.full : 1;
        const effectiveHours = info.hours * leaveFactor;
        const factor = allowanceFactor(effectiveHours);
        if (factor === 0.5) halfDays += 1;
        const explicitOt = rule.overtimeHours || 0;
        if (explicitOt > 0) {
            // 填了加班时长：按填写的净时长 × 加班时薪；加班时段从下班起算（跨夜班从次日下班起算）。
            let otRatio = 1;
            const dayDiff = Math.round((todayMs - t) / DAY_MS);
            const otStartAbs = shiftEndAbs(rule);
            const otEndAbs = otStartAbs + explicitOt * 60;
            // dayDiff：0 归属当天，>0 归属日在过去（跨夜延续到今天凌晨），<0 未来
            // 加班时段从下班后开始；跨夜班下班在次日，故其加班时段落在 dayDiff=1 的凌晨。
            const nowAbs = dayDiff === 0 ? minutes : dayDiff === 1 && rule.overnight ? 1440 + minutes : -1;
            if (nowAbs >= 0) {
                otRatio = nowAbs <= otStartAbs ? 0 : nowAbs >= otEndAbs ? 1 : (nowAbs - otStartAbs) / (explicitOt * 60);
            } else if (dayDiff > 0) {
                otRatio = 1; // 归属日已彻底过去，加班时长全额计入
            }
            overtime += ctx.overtimeRate * explicitOt * otRatio;
            overtimeHours += explicitOt * otRatio;
            if (otRatio > 0) overtimeDays += 1;
        }
        if (rule.kind === "overtime" && explicitOt === 0) {
            overtime += ctx.overtimeRate * effectiveHours;
            overtimeHours += effectiveHours;
            overtimeDays += 1;
        } else if (rule.kind === "normal") {
            post += ctx.dailyPost * leaveFactor * info.ratio;
            leaveDeduction += ctx.dailyPost * (1 - leaveFactor) * info.ratio;
            workdays += 1;
        }
        if (plannedLeave > 0) leaveHours += (plannedLeave / 60) * info.ratio;
        meal += ctx.mealAllowance * factor;
        transport += ctx.transportAllowance * factor;
    }
    return {
        post, meal, transport, overtime, overtimeHours, leaveHours, leaveDeduction, workdays, overtimeDays, halfDays,
        total: post + meal + transport + overtime
    };
}

// 当前时刻归属的班次：跨夜班在次日凌晨仍归属前一天，避免进度轴回到起点。
// daySec 为「本地午夜」对应的 UTC 秒，与前一天相差 86400。
function activeShift(todayMs, minutes, ctx, daySec) {
    const prevRule = dayRule(todayMs - DAY_MS, ctx);
    // 前一天的跨夜班延续到今天凌晨（以 1440+minutes 表示）。归属窗口必须覆盖
    // 下班后的填写加班时段，否则 06:00–08:00 画布会误判成休息、增速归零，
    // 而累计金额仍含加班费，刷新时就会跳高。
    const otEndAbs = shiftEndAbs(prevRule) + (prevRule.overtimeHours || 0) * 60;
    if (prevRule.overnight && prevRule.kind !== "off" && 1440 + minutes < otEndAbs) {
        return { rule: prevRule, daySec: daySec - 86400, nowAbs: 1440 + minutes };
    }
    return { rule: dayRule(todayMs, ctx), daySec: daySec, nowAbs: minutes };
}

// ---- 自绘画布 ----
const C_GREEN = "#3DDC84";
const C_PURPLE = "#D7C7FF";
const C_TITLE = "#EAF7F0";
const C_MUTED = "#8FB3A5";
const C_DIM = "#6C8F80";
const C_CARD = "#1B332B";

function fmtClock(min) {
    return pad2(Math.floor(min / 60)) + ":" + pad2(min % 60);
}

function tx(value, x, y, size, fill, extra) {
    return { text: value, at: [x, y], size: size, fill: fill || C_TITLE, ...(extra || {}) };
}

function box(x, y, w, h, fill, r, extra) {
    return { rect: [x, y, w, h], fill: fill, r: r || 0, ...(extra || {}) };
}

function refresh(input) {
    const config = input.settings || {};
    const name = String(config.name || "").trim() || "超级工资条";

    const currentDate = parseDate(input.today);
    const todayMs = currentDate === null ? Date.now() : currentDate;
    const now = Number(input.now) || Date.now();
    const minutes = localMinutes(now, input.tz);

    const startMin = parseTime(config.work_start, 9 * 60);
    const endMin = Math.max(startMin + 1, parseTime(config.work_end, 18 * 60));

    const payAnchor = parseDate(config.target);
    const periodAnchor = parseDate(config.period_start);
    const pay = nextPayday(payAnchor, todayMs);
    const periodStart = shifted(periodAnchor, pay.step);
    const days = pay.ms === null ? null : Math.round((pay.ms - todayMs) / DAY_MS);

    const base = amount(config.base_salary, 0);
    const performance = amount(config.performance, 0);
    const special = amount(config.special_performance, 0);
    const seniority = amount(config.seniority_pay, 0);
    const specialPay = amount(config.special_pay, 0);
    const mealAllowance = amount(config.meal_allowance, 0);
    const transportAllowance = amount(config.transport_allowance, 0);

    const lunchEnabled = String(config.lunch_enabled === undefined || config.lunch_enabled === null ? "true" : config.lunch_enabled).toLowerCase() !== "false";
    const lunchStart = parseTime(config.lunch_start, 12 * 60);
    const lunchEnd = parseTime(config.lunch_end, 13 * 60);

    // 月排班表完全来自设置项，不再有按星期的隐式排班。
    const overrides = parseSchedule(config.schedule, periodStart);
    const ctx = {
        startMin, endMin, overrides, lunchEnabled, lunchStart, lunchEnd,
        overtimeRate: 0, dailyPost: 0, mealAllowance, transportAllowance
    };
    const normalDays = countNormalDays(periodStart, pay.ms, ctx);

    const salaryDaysMode = String(config.salary_days || "actual");
    const divisorDays = salaryDaysMode === "actual" ? normalDays :
        salaryDaysMode === "custom" ? amount(config.salary_days_custom, OVERTIME_DAYS_PER_MONTH) :
        Number(salaryDaysMode) > 0 ? Number(salaryDaysMode) : OVERTIME_DAYS_PER_MONTH;
    const dailyPost = (base + performance + special + seniority + specialPay) / Math.max(1, divisorDays);
    const overtimeRate = base / OVERTIME_DAYS_PER_MONTH / HOURS_PER_DAY;
    ctx.dailyPost = dailyPost;
    ctx.overtimeRate = overtimeRate;

    const live = accumulate(periodStart, pay.ms, todayMs, minutes, ctx);
    const plan = accumulate(periodStart, pay.ms, pay.ms === null ? todayMs : pay.ms, 24 * 60, ctx);

    const when = pay.ms === null ? "未设置发薪日" :
        days === 0 ? "今天发薪（" + shortDate(pay.ms) + "）" :
        days > 0 ? "距发薪 " + days + " 天（" + shortDate(pay.ms) + "）" :
        "发薪日已过 " + (-days) + " 天（" + shortDate(pay.ms) + "）";
    const summary = when + "｜实时 " + money(live.total) + " / 预计 " + money(plan.total);

    // 画布时间轴
    const offsetSec = Number(input.tz && input.tz.offset_minutes) * 60 || 0;
    const todaySec = Math.floor(todayMs / 1000) - offsetSec;
    const nowSec = Math.floor(now / 1000);
    // 跨夜班：下班、进度条与滚动轴都要延伸到次日；凌晨时段归属到前一天尚未结束的班次。
    const active = activeShift(todayMs, minutes, ctx, todaySec);
    const rule = active.rule;
    const ruleStartSec = active.daySec + rule.startMin * 60;
    const ruleEndSec = active.daySec + shiftEndAbs(rule) * 60;
    const spanSec = Math.max(1, ruleEndSec - ruleStartSec);
    const fullMinutes = shiftFullMinutes(rule, ctx);
    const explicitOtToday = rule.overtimeHours || 0;
    const leaveMinutesToday = fullMinutes > 0 ? Math.min((rule.leaveHours || 0) * 60, fullMinutes) : 0;
    const leaveFactorToday = fullMinutes > 0 ? Math.max(0, fullMinutes - leaveMinutesToday) / fullMinutes : 1;
    const nowAbs = active.nowAbs;

    // 与 accumulate 共用同一套时薪：正常班把日薪摊到全天有效工时，加班日（不填时长）按加班时薪×实际工时，
    // 填了加班时长的工作时段不计薪、只按下班后的加班时段滚动。
    let ratePerSec = 0;
    if (rule.kind === "normal") {
        ratePerSec = fullMinutes > 0 ? dailyPost * leaveFactorToday / (fullMinutes * 60) : 0;
    } else if (rule.kind === "overtime" && explicitOtToday === 0) {
        ratePerSec = overtimeRate * leaveFactorToday / 3600;
    }

    const otStartSec = active.daySec + shiftEndAbs(rule) * 60;
    const otEndSec = otStartSec + explicitOtToday * 3600;
    const lunchAbsStart = active.daySec + lunchStart * 60;
    const lunchAbsEnd = active.daySec + lunchEnd * 60;
    const lunchActive = lunchEnabled && lunchEnd > lunchStart;

    let perSecond = 0;
    let untilSec = ruleEndSec;
    if (rule.kind !== "off") {
        if (nowAbs < rule.startMin) {
            // 班次尚未开始
            untilSec = ruleStartSec;
        } else if (lunchActive && nowAbs >= lunchStart && nowAbs < lunchEnd) {
            // 午休停薪：仅在开启午休不计薪时生效
            untilSec = lunchAbsEnd;
        } else if (nowAbs < shiftEndAbs(rule)) {
            // 工作时段：正常班摊日薪，加班日按加班时薪滚动
            perSecond = ratePerSec;
            if (lunchActive && nowAbs < lunchStart) {
                untilSec = Math.min(lunchAbsStart, ruleEndSec);
            } else {
                untilSec = ruleEndSec;
            }
        } else if (explicitOtToday > 0 && nowAbs < shiftEndAbs(rule) + explicitOtToday * 60) {
            // 下班后按填写的加班时长继续滚动实时工资。
            perSecond = overtimeRate / 3600;
            untilSec = otEndSec;
        }
    }
    if (untilSec <= nowSec) untilSec = nowSec + 1;

    // 倒计时口径与「今天发薪」文字一致：都用本地日历日。pay.ms/todayMs 是本地日期的 UTC 午夜，
    // 减去时区偏移即本地午夜对应的真实 UTC 秒，这样 UTC+8 的发薪日 00:00 正好归零，不会多倒数 8 小时。
    const paySec = pay.ms === null ? nowSec + 30 * 86400 : Math.floor(pay.ms / 1000) - offsetSec;
    const pctStart = rule.kind === "off" ? 0 : Math.max(0, Math.min(100, (nowSec - ruleStartSec) * 100 / spanSec));
    const pctPerSec = rule.kind === "off" ? 0 : 100 / spanSec;

    // 未来一周排班色块
    const strip = [];
    const cellW = 47;
    const gap = 3;
    const x0 = 20;
    for (let i = 0; i < 7; i += 1) {
        const t = todayMs + i * DAY_MS;
        const rule = dayRule(t, ctx);
        const x = x0 + i * (cellW + gap);
        const color = rule.kind === "normal" ? C_GREEN : rule.kind === "overtime" ? C_PURPLE : "#54766A";
        const label = rule.kind === "normal" ? "班" : rule.kind === "overtime" ? "加" : "休";
        strip.push(box(x, 246, cellW, 36, C_CARD, 7));
        strip.push(box(x + 9, 246, cellW - 18, 2, color, 1));
        strip.push(tx(String(new Date(t).getUTCDate()), x + cellW / 2, 264, 11, C_TITLE, { align: "center", weight: 700 }));
        strip.push(tx(label, x + cellW / 2, 277, 9, color, { align: "center", weight: 700 }));
    }

    // 底部五项精简信息：标签在上、数值在下，替代原来挤成一行的小字
    const stats = [
        { label: "工龄", value: plainMoney(seniority), color: C_TITLE },
        { label: "特殊", value: plainMoney(specialPay), color: C_TITLE },
        { label: "请假" + (plan.leaveHours > 0 ? " " + round2(plan.leaveHours) + "h" : ""), value: plan.leaveDeduction > 0 ? "-" + plainMoney(plan.leaveDeduction) : "0", color: "#EBC253" },
        { label: "加班" + (plan.overtimeHours > 0 ? " " + round2(plan.overtimeHours) + "h" : ""), value: plainMoney(plan.overtime), color: C_PURPLE },
        { label: "补助", value: plainMoney(plan.meal + plan.transport), color: C_GREEN }
    ];
    const statsNodes = [];
    stats.forEach(function (s, i) {
        const cx = 42 + i * 74;
        statsNodes.push(tx(s.label, cx, 298, 9, C_MUTED, { align: "center" }));
        statsNodes.push(tx(s.value, cx, 312, 12, s.color, { align: "center", weight: 700 }));
    });

    const noSchedule = overrides.length === 0;
    const canvas = {
        height: 332,
        binds: {
            cash: { counter: { start_value: live.total, start_at: nowSec, per_second: perSecond, until: untilSec, decimals: 2 } },
            remaining: { countdown: { target_at: paySec, format: "d天 HH:mm" } },
            worked: { progress: [ruleStartSec, ruleEndSec] },
            percent: { counter: { start_value: pctStart, per_second: pctPerSec, start_at: ruleStartSec, until: ruleEndSec, decimals: 0 } }
        },
        nodes: [
            box(0, 6, 387, 320, { linear: [[0, 0], [387, 326]], stops: [[0, "#17332B"], [1, "#0A1613"]] }, 14),
            tx(name, 16, 30, 13, C_TITLE, { weight: 800 }),
            tx("LIVE", 371, 30, 10, C_GREEN, { align: "right", weight: 800, loop: { kind: "pulse", period_ms: 1600 } }),
            tx(noSchedule ? "请在设置中填写月排班表" : rule.kind === "off" ? "今天休息" : explicitOtToday > 0 ? "今天加班 " + round2(explicitOtToday) + "h · 已赚" : rule.leaveHours > 0 ? "今天请假 " + round2(rule.leaveHours) + "h · 已赚" : rule.kind === "overtime" ? "今天加班 · 已赚" : "今天已赚",
                193.5, 58, 11, noSchedule ? "#EBC253" : C_MUTED, { align: "center" }),
            tx("¥{cash}", 193.5, 104, 40, C_GREEN, { align: "center", weight: 800, glow: true, roll: true }),
            box(16, 122, 355, 12, "#27433A", 6),
            box(16, 122, { bind: "worked", map: [0, 355] }, 12, C_GREEN, 6, { glow: C_GREEN, loop: { kind: "flow", period_ms: 1400 } }),
            tx(fmtClock(rule.startMin), 16, 155, 10, C_DIM),
            tx("{percent}%", 193.5, 155, 10, C_GREEN, { align: "center", weight: 700 }),
            tx(fmtClock(rule.endMin) + (rule.overnight ? " 次日" : "") + " 通关", 371, 155, 10, C_DIM, { align: "right" }),
            box(16, 168, 173, 52, C_CARD, 10),
            box(198, 168, 173, 52, C_CARD, 10),
            tx("距发薪", 26, 188, 10, C_MUTED),
            tx("{remaining}", 26, 212, 17, C_PURPLE, { weight: 800 }),
            tx("预计工资", 208, 188, 10, C_MUTED),
            tx("¥" + plainMoney(plan.total), 208, 212, 17, C_TITLE, { weight: 800 }),
            tx("未来 7 天", 16, 240, 9, C_MUTED),
            box(16, 242, 355, 1, "#27433A", 0)
        ].concat(strip, statsNodes)
    };

    const status = {
        state: "succeeded",
        label: name,
        summary: summary,
        observed_at: nowSec
    };

    return {
        status,
        canvas,
        storage: {
            lastDays: days,
            payday: pay.ms === null ? "" : formatDate(pay.ms),
            periodStart: periodStart === null ? "" : formatDate(periodStart),
            liveYuan: round2(live.total),
            planYuan: round2(plan.total),
            overtimeYuan: round2(plan.overtime),
            overtimeHours: round2(plan.overtimeHours),
            overtimeDays: plan.overtimeDays,
            leaveHours: round2(plan.leaveHours),
            leaveDeduction: round2(plan.leaveDeduction),
            overtimeRate: round2(overtimeRate),
            workdays: plan.workdays,
            halfDays: plan.halfDays,
            mealYuan: round2(plan.meal),
            transportYuan: round2(plan.transport),
            specialPayYuan: specialPay,
            divisorDays,
            scheduleCount: overrides.length,
            name,
            todayKind: rule.kind,
            overnight: rule.overnight,
            normalDays,
            checkedAt: formatDate(todayMs)
        }
    };
}
