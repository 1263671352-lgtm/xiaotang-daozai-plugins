const MONTH_NAMES = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const KEEP_DAYS = 180;
const FADE = { ms: 220, ease: "linear" };
const BASE_MAX = 1000000;
const TODAY_MAX = 100000;

function pad(value) {
    return String(value).padStart(2, "0");
}

function localDate(ms, offset) {
    const date = new Date(ms + offset * 60 * 1000);
    return {
        key: date.getUTCFullYear() + "-" + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate()),
        month: date.getUTCMonth()
    };
}

function toCents(value) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.round(numeric * 100) : 0;
}

// 严格解析用户输入：空白、负数、字母、错误分组一律返回 null（不当成 0）
function parseAmount(raw) {
    if (raw === undefined || raw === null) return null;
    let text = String(raw).trim().replace(/[¥￥\s]/g, "");
    if (!text) return null;
    if (text.indexOf(",") >= 0) {
        if (!/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)) return null;
        text = text.replace(/,/g, "");
    }
    if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
    const value = Number(text);
    if (!Number.isFinite(value)) return null;
    return Math.round(value * 100);
}

function clampCents(value, maxYuan) {
    const cents = toCents(value);
    return Math.min(Math.round(maxYuan * 100), Math.max(0, cents));
}

function digits(value) {
    const [integer, fraction] = value.toFixed(2).split(".");
    let end = integer.length % 3 || 3;
    let grouped = integer.slice(0, end);
    while (end < integer.length) {
        grouped += "," + integer.slice(end, end + 3);
        end += 3;
    }
    return grouped + "." + fraction;
}

function money(cents, symbol = "¥") {
    const negative = cents < 0;
    return (negative ? "-" : "") + symbol + digits(Math.abs(cents) / 100);
}

function plain(cents) {
    return (Math.round(cents) / 100).toFixed(2);
}

function clock(ms, offset) {
    const date = new Date(ms + offset * 60 * 1000);
    return pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes());
}

function text(value, x, y, size, options = {}) {
    return { text: value, at: [x, y], size, ...options };
}

function spentTone(ratio) {
    if (ratio >= 1) return "#FF6B6B";
    if (ratio >= 0.85) return "#FF9B6B";
    if (ratio >= 0.5) return "#E8B931";
    return "#58D791";
}

function paydayInfo(now, offset, setting, mode) {
    const wanted = Math.round(Number(setting));
    const payday = Number.isFinite(wanted) ? Math.min(31, Math.max(1, wanted)) : 15;
    const local = new Date(now + offset * 60 * 1000);
    let year = local.getUTCFullYear();
    let month = local.getUTCMonth();
    const todayStamp = Date.UTC(year, month, local.getUTCDate());

    const targetOf = (y, m) => {
        const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        return Date.UTC(y, m, Math.min(payday, daysInMonth));
    };

    const thisTarget = targetOf(year, month);
    let nextMonth = month + 1;
    let nextYear = year;
    if (nextMonth > 11) { nextMonth = 0; nextYear += 1; }
    const nextTarget = targetOf(nextYear, nextMonth);

    // month = 只看本月（过了就显示已发薪多少天）；next = 自动跳到下一次发薪日
    const monthOnly = mode === "month";
    const target = monthOnly ? thisTarget : (thisTarget < todayStamp ? nextTarget : thisTarget);
    const daysLeft = Math.round((target - todayStamp) / 86400000);
    const targetDate = new Date(target);
    return {
        payday,
        daysLeft,
        today: daysLeft === 0,
        passed: daysLeft < 0,
        label: (targetDate.getUTCMonth() + 1) + "月" + targetDate.getUTCDate() + "日"
    };
}

// 工资两项：设置页是默认值，岛上的输入框会把它改到 storage 里。
// baseSeen/commissionSeen 记住上次读到的设置值，用户改了设置页才用新值覆盖，否则沿用岛上改过的数字。
function resolveSalary(storage, seenKey, centsKey, settingString) {
    const parsed = parseAmount(settingString);
    const seen = storage[seenKey];
    const stored = Number(storage[centsKey]);
    // 设置里是空白或格式错误：保持已有金额不动，绝不当成 0
    if (parsed === null) {
        const cents = Number.isFinite(stored) ? Math.max(0, Math.round(stored)) : 0;
        return { cents, seen: seen === undefined || seen === null ? "" : seen };
    }
    if (seen === undefined || seen === null || String(seen) !== settingString) {
        return { cents: parsed, seen: settingString };
    }
    if (Number.isFinite(stored)) return { cents: Math.max(0, Math.round(stored)), seen: settingString };
    return { cents: parsed, seen: settingString };
}

function computeState(input) {
    const settings = input.settings ?? {};
    const storage = input.storage ?? {};
    const now = input.now;
    const offset = input.tz?.offset_minutes ?? 0;
    const today = localDate(now, offset);
    const monthPrefix = today.key.slice(0, 7);

    const baseSetting = String(settings.base_salary ?? "0");
    const commissionSetting = String(settings.commission ?? "0");
    const baseResolved = resolveSalary(storage, "baseSeen", "baseCents", baseSetting);
    const commissionResolved = resolveSalary(storage, "commissionSeen", "commissionCents", commissionSetting);
    let base = baseResolved.cents;
    let commission = commissionResolved.cents;
    const baseSeen = baseResolved.seen;
    const commissionSeen = commissionResolved.seen;

    const days = { ...(storage.days ?? {}) };
    const history = [...(storage.history ?? [])];
    const settingValue = String(settings.today_input ?? "0");
    const settingCents = parseAmount(settingValue);
    let typed = storage.typed ?? "";
    let typedDay = storage.typedDay ?? "";

    // 跨天：只初始化还没记录的日期，已有账目（含时钟回拨）一律保留
    if (!typedDay) {
        typedDay = today.key;
        typed = settingValue;
        if (days[today.key] === undefined) days[today.key] = settingCents === null ? 0 : settingCents;
    } else if (typedDay !== today.key) {
        typedDay = today.key;
        typed = settingValue;
        if (days[today.key] === undefined) days[today.key] = 0;
    } else if (settingValue !== typed && settingCents !== null) {
        // 用户在设置页改了数字：覆盖今天的总额，并清掉被覆盖前的加账历史
        days[today.key] = settingCents;
        typed = settingValue;
        for (let index = history.length - 1; index >= 0; index -= 1) {
            if (history[index].day === today.key) history.splice(index, 1);
        }
    }

    const [control, argument] = (input.action?.id ?? "").split("-");
    const form = input.action?.form ?? {};
    let notice;
    if (control === "add") {
        const amount = toCents(argument);
        if (amount > 0) {
            days[today.key] = Number(days[today.key] ?? 0) + amount;
            history.push({ at: now, day: today.key, cents: amount });
            notice = { id: "ledger-add-" + now, title: "工资记账", body: "已记一笔 " + money(amount) };
        }
    } else if (control === "undo") {
        // 只撤销今天最近的一笔加账，不会动到别的日期
        let position = -1;
        for (let index = history.length - 1; index >= 0; index -= 1) {
            if (history[index].day === today.key) { position = index; break; }
        }
        if (position >= 0) {
            const last = history[position];
            history.splice(position, 1);
            days[last.day] = Math.max(0, Number(days[last.day] ?? 0) - last.cents);
            notice = { id: "ledger-undo-" + now, title: "工资记账", body: "已撤销 " + money(last.cents) };
        }
    } else if (control === "clear") {
        days[today.key] = 0;
        notice = { id: "ledger-clear-" + now, title: "工资记账", body: "今日开支已清零" };
    } else if (control === "save") {
        // 三个输入框先校验再写入：空白/非法格式一律不落库，保留原金额与撤销记录
        const labels = { base: "基本工资", commission: "绩效/提成", today: "今日开支" };
        const parsed = labels[argument] ? parseAmount(form[argument]) : null;
        if (labels[argument] && parsed === null) {
            notice = {
                id: "ledger-invalid-" + argument + "-" + now, title: "工资记账",
                body: labels[argument] + "要填数字，例如 1000 或 1,000.00，已保留原金额"
            };
        } else if (argument === "base") {
            const next = Math.min(parsed, Math.round(BASE_MAX * 100));
            if (next !== base) {
                base = next;
                notice = { id: "ledger-base-" + now, title: "工资记账", body: "基本工资改为 " + money(next) };
            }
        } else if (argument === "commission") {
            const next = Math.min(parsed, Math.round(BASE_MAX * 100));
            if (next !== commission) {
                commission = next;
                notice = { id: "ledger-commission-" + now, title: "工资记账", body: "当月绩效/提成改为 " + money(next) };
            }
        } else if (argument === "today") {
            const current = Number(days[today.key] ?? 0);
            const next = Math.min(parsed, Math.round(TODAY_MAX * 100));
            // 数字没变就不动，避免误点回车把当天的加账历史清掉
            if (next !== current) {
                days[today.key] = next;
                for (let index = history.length - 1; index >= 0; index -= 1) {
                    if (history[index].day === today.key) history.splice(index, 1);
                }
                notice = { id: "ledger-today-" + now, title: "工资记账", body: "今日开支改为 " + money(next) };
            }
        }
    }

    const allKeys = Object.keys(days).sort();
    if (allKeys.length > KEEP_DAYS) {
        for (const key of allKeys.slice(0, allKeys.length - KEEP_DAYS)) {
            if (key !== today.key) delete days[key];
        }
    }
    const keptHistory = history.filter(item => days[item.day] !== undefined).slice(-40);

    const todayCents = Number(days[today.key] ?? 0);
    const monthCents = Object.keys(days)
        .filter(key => key.startsWith(monthPrefix))
        .reduce((sum, key) => sum + Number(days[key] ?? 0), 0);
    const total = base + commission;
    const remaining = total - monthCents;
    const spentRatio = total > 0 ? monthCents / total : 0;
    const dayCount = Object.keys(days).filter(key => key.startsWith(monthPrefix)).length;
    const average = dayCount > 0 ? Math.round(monthCents / dayCount) : 0;

    return {
        base, commission, total, todayCents, monthCents, remaining, spentRatio, average,
        monthLabel: MONTH_NAMES[today.month],
        payday: paydayInfo(now, offset, settings.payday, settings.payday_mode),
        notice,
        storage: {
            days, history: keptHistory, typed, typedDay,
            baseCents: base, commissionCents: commission,
            baseSeen, commissionSeen
        }
    };
}

function toCanvas(state, offset, now) {
    const nodes = [];
    const tone = state.remaining >= 0 ? "#58D791" : "#FF6B6B";

    nodes.push(text("工资记账", 0, 16, 11.5, { weight: 700, fill: "$text" }));
    nodes.push(text(state.monthLabel + " · " + clock(now, offset), 300, 16, 9.5, { align: "right", fill: "$dim" }));
    nodes.push({ rect: [318, 2, 70, 19], r: 5, fill: "#00000000", hover: { fill: "$card" }, hit: { action: "refresh" } });
    nodes.push(text("刷新", 353, 16, 9.5, { align: "center", fill: "$muted" }));

    nodes.push(text("合计工资", 0, 40, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.total), 0, 70, 27, { weight: 800, max_width: 240, fill: "$text" }));

    // 输入框直接盖在金额本来的位置：基本工资、绩效/提成、今日开支
    nodes.push(text("基本", 0, 100, 9.5, { fill: "$dim" }));
    nodes.push({ id: "field-bg-base", rect: [26, 84, 96, 22], r: 6, fill: "$card", stroke: "$track", width: 1 });
    nodes.push(text("+", 126, 100, 9.5, { fill: "$dim" }));
    nodes.push(text("绩效/提成", 134, 100, 8.6, { fill: "$dim" }));
    nodes.push({ id: "field-bg-commission", rect: [174, 84, 82, 22], r: 6, fill: "$card", stroke: "$track", width: 1 });

    const pay = state.payday;
    nodes.push({ id: "pay-chip", rect: [266, 44, 122, 54], r: 8, fill: "$card" });
    nodes.push(text(pay.passed ? "本月已发薪" : "距发薪日", 327, 60, 9, { align: "center", fill: "$dim", max_width: 112 }));
    nodes.push(text(
        pay.today ? "今天" : pay.passed ? Math.abs(pay.daysLeft) + " 天" : pay.daysLeft + " 天",
        327, 83, pay.today ? 15 : pay.passed ? 16 : 19,
        { align: "center", weight: 800, fill: pay.today ? "#58D791" : pay.passed ? "$muted" : "$text", max_width: 114 }
    ));
    nodes.push(text(pay.label, 327, 95, 8.5, { align: "center", fill: "$muted", max_width: 114 }));

    nodes.push({ line: [0, 112, 388, 112], stroke: "$track", width: 1 });

    nodes.push(text("今日开支", 0, 126, 9.5, { fill: "$dim" }));
    nodes.push({ id: "field-bg-today", rect: [0, 132, 110, 22], r: 6, fill: "$card", stroke: "$track", width: 1 });
    nodes.push(text("本月开支", 196, 126, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.monthCents), 196, 152, 15, { weight: 700, max_width: 186, fill: "$text" }));

    nodes.push({ line: [0, 160, 388, 160], stroke: "$track", width: 1 });

    nodes.push(text("剩余工资", 0, 174, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.remaining), 0, 199, 22, { weight: 800, max_width: 246, fill: tone }));
    nodes.push(text("日均 " + money(state.average), 300, 188, 9.5, { align: "right", fill: "$dim" }));
    nodes.push(text(Math.round(state.spentRatio * 100) + "% 已花", 300, 202, 9.5, {
        align: "right", fill: state.spentRatio >= 1 ? "#FF6B6B" : "$muted"
    }));

    nodes.push({ rect: [0, 212, 388, 4], r: 2, fill: "$track" });
    if (state.spentRatio > 0) {
        nodes.push({
            id: "spent-bar", rect: [0, 212, Math.max(3, Math.min(388, 388 * state.spentRatio)), 4], r: 2,
            fill: spentTone(state.spentRatio), animate: FADE
        });
    }

    const buttons = [["+10", "add-10"], ["+50", "add-50"], ["+100", "add-100"], ["撤销", "undo"]];
    const width = 94;
    buttons.forEach(([label, id], index) => {
        const left = index * 98;
        nodes.push({
            id: "btn-" + id, rect: [left, 224, width, 24], r: 6,
            fill: "$card", hover: { fill: "$track" }, animate: { ms: 140 },
            hit: { action: id }
        });
        nodes.push(text(label, left + width / 2, 240, 10.5, {
            align: "center", fill: index === 3 ? "$muted" : "$text", weight: 600, max_width: width - 6
        }));
    });

    return { height: 256, nodes };
}

function toPinned(state) {
    const value = money(state.remaining);
    const width = Math.min(96, 14 + [...value].reduce((sum, char) => sum + (char === "." || char === "," ? 4 : 7), 0));
    return {
        canvas: {
            width: width + 4,
            nodes: [
                text("余", 2, 15, 10, { fill: "#7DA88A", weight: 700 }),
                text(value, 16, 15, 11.5, {
                    fill: state.remaining >= 0 ? "$text" : "#FF6B6B", weight: 700, max_width: width, align: "left"
                })
            ],
            fit_width: true
        }
    };
}

function refresh(input) {
    const state = computeState(input);
    const offset = input.tz?.offset_minutes ?? 0;
    return {
        status: {
            state: "succeeded",
            label: "工资记账",
            observed_at: Math.floor(input.now / 1000),
            fields: [
                { key: "base", label: "基本工资", value: plain(state.base), max: 12 },
                { key: "commission", label: "当月绩效/提成", value: plain(state.commission), max: 12 },
                { key: "today", label: "今日开支", value: plain(state.todayCents), max: 12 }
            ],
            actions: [
                { id: "save-base", label: "保存" },
                { id: "save-commission", label: "保存" },
                { id: "save-today", label: "保存" }
            ]
        },
        canvas: toCanvas(state, offset, input.now),
        pinned: toPinned(state),
        notice: state.notice,
        storage: state.storage
    };
}

function action(input) {
    return refresh(input);
}
