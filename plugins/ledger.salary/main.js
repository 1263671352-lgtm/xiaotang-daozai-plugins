const MONTH_NAMES = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const KEEP_DAYS = 180;
const KEEP_ENTRIES = 400;
const BILL_PAGE = 4;
const FADE = { ms: 220, ease: "linear" };
const BASE_MAX = 1000000;
const TODAY_MAX = 100000;

function pad(value) {
    return String(value).padStart(2, "0");
}

// 本月已记多少笔（上限按本月算，旧月份不占本月名额）
function monthEntryCount(list, monthPrefix) {
    return list.filter(item => String(item.day ?? "").startsWith(monthPrefix)).length;
}

// 上月及更早的逐笔合并成「每个日期一条」的历史明细：金额和历史合计都保留，本月的仍逐笔
function archivePastEntries(list, monthPrefix) {
    const byDay = new Map();
    const current = [];
    for (const item of list) {
        if (String(item.day ?? "").startsWith(monthPrefix)) { current.push(item); continue; }
        const slot = byDay.get(item.day) ?? {
            id: "x" + item.day, at: item.at, day: item.day, note: "历史明细",
            cents: 0, archived: true, count: 0
        };
        slot.cents += item.cents;
        slot.count += item.archived ? Number(item.count ?? 1) : 1;
        slot.at = Math.min(slot.at, item.at);
        byDay.set(item.day, slot);
    }
    return [...byDay.values(), ...current];
}

function localDate(ms, offset) {
    const date = new Date(ms + offset * 60 * 1000);
    return {
        key: date.getUTCFullYear() + "-" + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate()),
        month: date.getUTCMonth(),
        day: date.getUTCDate()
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

// 「记一笔」拆成用途 + 金额片段：把符号、币种、分隔符都算进金额，别让前半段数字被当备注
function splitEntryText(raw) {
    let text = String(raw ?? "").trim();
    if (!text) return { note: "", token: "" };
    text = text.replace(/\s*(?:元|块)$/, "");
    const allowed = /[0-9０-９\s.,，、．。¥￥\-－−＋+]/;
    let index = text.length;
    while (index > 0 && allowed.test(text[index - 1])) index -= 1;
    return {
        note: text.slice(0, index).replace(/[\s,，、:：;；]+$/, "").trim(),
        token: text.slice(index).trim()
    };
}

// 整个金额片段一起校验：支持 1,025.50 / 1，025 / 1 025；负数、三位小数、格式不对一律不落库
function parseEntryAmount(raw) {
    let text = String(raw ?? "").replace(/[¥￥]/g, "").trim();
    if (!text) return { error: "format" };
    text = text
        .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/[，、]/g, ",")
        .replace(/[．。]/g, ".")
        .replace(/[－−]/g, "-")
        .replace(/＋/g, "+")
        .replace(/\u3000|\u00a0/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (text[0] === "-") return { error: "negative" };
    if (text[0] === "+") text = text.slice(1).trim();
    if (!text) return { error: "format" };
    let valueStr = null;
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)) valueStr = text.replace(/,/g, "");
    else if (/^\d{1,3}( \d{3})+(\.\d{1,2})?$/.test(text)) valueStr = text.replace(/ /g, "");
    else if (/^\d+(\.\d{1,2})?$/.test(text)) valueStr = text;
    if (valueStr === null) {
        return { error: /\.\d{3,}$/.test(text) ? "decimal" : "format" };
    }
    const cents = parseAmount(valueStr);
    if (cents === null) return { error: "format" };
    if (cents <= 0) return { error: "zero" };
    return { cents };
}

function digits(value) {    const [integer, fraction] = value.toFixed(2).split(".");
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

function shortDay(key) {
    return key.slice(5).replace("-", "-");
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
function resolveSalary(storage, seenKey, centsKey, settingString) {
    const parsed = parseAmount(settingString);
    const seen = storage[seenKey];
    const stored = Number(storage[centsKey]);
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
    let history = [...(storage.history ?? [])];
    let entries = Array.isArray(storage.entries) ? storage.entries.map(item => ({
        id: String(item.id ?? ""), at: Number(item.at) || 0, day: String(item.day ?? ""),
        note: String(item.note ?? ""), cents: Math.round(Number(item.cents) || 0)
    })) : [];
    // 从 1.2.x 升级上来时，老账本只有每日总额没有逐笔明细：给每天补一条「历史账目」，让明细和总额对得上
    if (storage.entriesSeeded !== 1) {
        const haveDay = new Set(entries.map(item => item.day));
        Object.keys(days).sort().forEach(day => {
            const cents = Number(days[day] ?? 0);
            if (!haveDay.has(day) && cents > 0) {
                const [yy, mm, dd] = day.split("-").map(Number);
                entries.push({
                    id: "h" + day, at: Date.UTC(yy, mm - 1, dd, 12, 0) - offset * 60000,
                    day, note: "历史账目", cents
                });
            }
        });
    }
    const settingValue = String(settings.today_input ?? "0");
    const settingCents = parseAmount(settingValue);
    let entryDraft = String(storage.entryDraft ?? "");
    let typed = storage.typed ?? "";
    let typedDay = storage.typedDay ?? "";

    // 跨天：只初始化还没记录的日期，已有账目（含时钟回拨）一律保留
    if (!typedDay) {
        typedDay = today.key;
        typed = settingValue;
        if (days[today.key] === undefined) {
            // 空账本首次打开：设置里已有的今日开支要同时落一条明细，避免合计有数、明细为 0
            const seed = settingCents === null ? 0 : Math.max(0, settingCents);
            days[today.key] = seed;
            if (seed > 0) {
                entries.push({ id: "s" + now, at: now, day: today.key, note: "今日开支（设置）", cents: seed });
            }
        }
    } else if (typedDay !== today.key) {
        typedDay = today.key;
        typed = settingValue;
        if (days[today.key] === undefined) days[today.key] = 0;
    } else if (settingValue !== typed && settingCents !== null) {
        // 用户在设置页改了今日开支：保留已有明细，只按差额补一条「手动调整」，让总额和明细对得上
        const current = Number(days[today.key] ?? 0);
        const target = Math.max(0, settingCents);
        if (target !== current) {
            const delta = target - current;
            entries.push({ id: "a" + now, at: now, day: today.key, note: "手动调整", cents: delta });
            days[today.key] = target;
            history.push({ at: now, day: today.key, cents: delta });
        }
        typed = settingValue;
    }

    const [control, argument] = (input.action?.id ?? "").split("-");
    const form = input.action?.form ?? {};
    let notice;
    let view = storage.view === "bills" ? "bills" : "home";
    let billPage = Math.max(0, Math.round(Number(storage.billPage) || 0));

    if (control === "add" || (control === "save" && argument === "entry")) {
        // 记一笔：输入框里先写用途再写金额，如「午餐25」
        const rawEntry = String(form.entry !== undefined && form.entry !== null && form.entry !== "" ? form.entry : entryDraft).trim();
        const typedEntry = rawEntry;
        // 整个金额片段（含符号、币种、分隔符）一起校验，不截取尾巴入账
        const split = splitEntryText(typedEntry);
        const amountResult = parseEntryAmount(split.token);
        const cents = amountResult.cents ?? null;
        const typedNote = split.note.replace(/\s+/g, " ").slice(0, 16);
        const note = typedNote || "未备注";
        if (amountResult.error === "negative") {
            notice = { id: "ledger2-negative-" + now, title: "工资记账", body: "金额不能是负数" };
        } else if (amountResult.error === "decimal") {
            notice = {
                id: "ledger2-decimal-" + now, title: "工资记账",
                body: "金额要写完整，最多两位小数，例如 午餐12.5"
            };
        } else if (amountResult.error) {
            notice = {
                id: "ledger2-invalid-" + now, title: "工资记账",
                body: "写成「午餐25」这样：先写用途，再写金额"
            };
        } else if (cents <= 0) {
            notice = { id: "ledger2-zero-" + now, title: "工资记账", body: "金额要大于 0" };
        } else if (monthEntryCount(entries, monthPrefix) >= KEEP_ENTRIES) {
            // 上限按「本月」算：本月到顶就明确拒绝写入，上月旧账不占本月的名额，也不再悄悄挤掉
            notice = {
                id: "ledger2-full-" + now, title: "工资记账",
                body: "本月明细已满 " + KEEP_ENTRIES + " 笔，先删几条本月记录再记"
            };
        } else {
            const value = Math.min(cents, Math.round(TODAY_MAX * 100));
            entries.push({ id: "e" + now + "-" + entries.length, at: now, day: today.key, note: note || "未备注", cents: value });
            days[today.key] = Number(days[today.key] ?? 0) + value;
            history.push({ at: now, day: today.key, cents: value });
            entryDraft = "";
            notice = {
                id: "ledger2-add-" + now, title: "工资记账",
                body: "已记 " + (note || "未备注") + " " + money(value)
            };
        }
    } else if (control === "undo") {
        // 撤销今天最近的一笔，明细与总额同步回退
        let position = -1;
        for (let index = entries.length - 1; index >= 0; index -= 1) {
            if (entries[index].day === today.key) { position = index; break; }
        }
        if (position >= 0) {
            const last = entries[position];
            entries.splice(position, 1);
            days[last.day] = Math.max(0, Number(days[last.day] ?? 0) - last.cents);
            for (let index = history.length - 1; index >= 0; index -= 1) {
                if (history[index].day === today.key) { history.splice(index, 1); break; }
            }
            notice = {
                id: "ledger2-undo-" + now, title: "工资记账",
                body: "已撤销 " + (last.note || "未备注") + " " + money(last.cents)
            };
        } else {
            let fallback = -1;
            for (let index = history.length - 1; index >= 0; index -= 1) {
                if (history[index].day === today.key) { fallback = index; break; }
            }
            if (fallback >= 0) {
                const last = history[fallback];
                history.splice(fallback, 1);
                days[last.day] = Math.max(0, Number(days[last.day] ?? 0) - last.cents);
                notice = { id: "ledger2-undo2-" + now, title: "工资记账", body: "已撤销 " + money(last.cents) };
            }
        }
    } else if (control === "del") {
        // 明细里点某条的 ✕：只删这一条，当天的总额跟着减
        const index = Number(argument);
        const list = entries.filter(item => item.day.startsWith(monthPrefix)).sort((a, b) => b.at - a.at);
        const target = Number.isInteger(index) && index >= 0 && index < list.length ? list[index] : null;
        if (target) {
            const dayBefore = Number(days[target.day] ?? 0);
            if (dayBefore - target.cents < 0) {
                // 删掉这笔会让当天合计变负（例如先改小今日开支再删原记录）：直接拒绝，总额与明细保持对得上
                notice = {
                    id: "ledger2-del-over-" + now, title: "工资记账",
                    body: "删掉「" + (target.note || "未备注") + "」会让当天合计变负，先把今日开支调高再删"
                };
            } else {
                const position = entries.findIndex(item => item.id === target.id && item.at === target.at);
                if (position >= 0) entries.splice(position, 1);
                days[target.day] = dayBefore - target.cents;
                for (let cursor = history.length - 1; cursor >= 0; cursor -= 1) {
                    if (history[cursor].day === target.day && history[cursor].cents === target.cents) { history.splice(cursor, 1); break; }
                }
                notice = {
                    id: "ledger2-del-" + now, title: "工资记账",
                    body: "已删除 " + (target.note || "未备注") + " " + money(target.cents)
                };
            }
        }
    } else if (control === "bills") {
        view = "bills";
        billPage = 0;
    } else if (control === "home") {
        view = "home";
    } else if (control === "bill") {
        const delta = argument === "prev" ? -1 : 1;
        billPage = Math.max(0, billPage + delta);
    } else if (control === "clear") {
        // 清零是一组操作：当天的明细和当天的撤销记录一起清掉，避免撤销只把金额加回来、明细却是空的
        days[today.key] = 0;
        entries = entries.filter(item => item.day !== today.key);
        history = history.filter(item => item.day !== today.key);
        notice = { id: "ledger2-clear-" + now, title: "工资记账", body: "今日开支已清零" };
    } else if (control === "save") {
        // 输入框先校验再写入：空白/非法格式一律不落库，保留原金额与记录
        const labels = { base: "基本工资", commission: "绩效/提成", today: "今日开支" };
        const parsed = labels[argument] ? parseAmount(form[argument]) : null;
        if (labels[argument] && parsed === null) {
            notice = {
                id: "ledger2-invalid-" + argument + "-" + now, title: "工资记账",
                body: labels[argument] + "要填数字，例如 1000 或 1,000.00，已保留原金额"
            };
        } else if (argument === "base") {
            const next = Math.min(parsed, Math.round(BASE_MAX * 100));
            if (next !== base) {
                base = next;
                notice = { id: "ledger2-base-" + now, title: "工资记账", body: "基本工资改为 " + money(next) };
            }
        } else if (argument === "commission") {
            const next = Math.min(parsed, Math.round(BASE_MAX * 100));
            if (next !== commission) {
                commission = next;
                notice = { id: "ledger2-commission-" + now, title: "工资记账", body: "当月绩效/提成改为 " + money(next) };
            }
        } else if (argument === "today") {
            const current = Number(days[today.key] ?? 0);
            const next = Math.min(parsed, Math.round(TODAY_MAX * 100));
            if (next !== current) {
                // 保留已有明细，按差额补一条「手动调整」
                entries.push({ id: "a" + now, at: now, day: today.key, note: "手动调整", cents: next - current });
                days[today.key] = next;
                history.push({ at: now, day: today.key, cents: next - current });
                typed = plain(next);
                notice = { id: "ledger2-today-" + now, title: "工资记账", body: "今日开支改为 " + money(next) + "，明细已保留" };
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
    // 不在这里截断明细：本月满了由「记一笔」明确拒绝写入；上月及更早按天归档，金额和历史合计都保留
    entries = archivePastEntries(entries.filter(item => days[item.day] !== undefined), monthPrefix)
        .sort((a, b) => a.at - b.at);

    const todayCents = Number(days[today.key] ?? 0);
    const monthCents = Object.keys(days)
        .filter(key => key.startsWith(monthPrefix))
        .reduce((sum, key) => sum + Number(days[key] ?? 0), 0);
    const total = base + commission;
    const remaining = total - monthCents;
    const spentRatio = total > 0 ? monthCents / total : 0;
    const dayCount = Object.keys(days).filter(key => key.startsWith(monthPrefix)).length;
    const average = dayCount > 0 ? Math.round(monthCents / dayCount) : 0;

    // 明细只看本月，按时间倒序
    const monthEntries = entries
        .filter(item => item.day.startsWith(monthPrefix))
        .sort((a, b) => b.at - a.at);
    const billPages = Math.max(1, Math.ceil(monthEntries.length / BILL_PAGE));
    if (billPage > billPages - 1) billPage = billPages - 1;
    const billSlice = monthEntries.slice(billPage * BILL_PAGE, billPage * BILL_PAGE + BILL_PAGE);
    const billSum = monthEntries.reduce((sum, item) => sum + item.cents, 0);

    return {
        base, commission, total, todayCents, monthCents, remaining, spentRatio, average,
        monthLabel: MONTH_NAMES[today.month],
        payday: paydayInfo(now, offset, settings.payday, settings.payday_mode),
        notice, view, billPage, billPages, billSlice, billSum, billCount: 0, entryDraft, billPages, billSlice, billSum, billCount: monthEntries.length, entryDraft,
        storage: {
            days, history: keptHistory, entries, typed, typedDay, entryDraft,
            baseCents: base, commissionCents: commission,
            baseSeen, commissionSeen, view, billPage, entriesSeeded: 1
        }
    };
}

function toHome(state, offset, now) {
    const nodes = [];
    const tone = state.remaining >= 0 ? "#58D791" : "#FF6B6B";

    nodes.push(text("工资记账", 0, 16, 11.5, { weight: 700, fill: "$text" }));
    nodes.push(text(state.monthLabel + " · " + clock(now, offset), 300, 16, 9.5, { align: "right", fill: "$dim" }));
    nodes.push({ rect: [318, 2, 70, 19], r: 5, fill: "#00000000", hover: { fill: "$card" }, hit: { action: "refresh" } });
    nodes.push(text("刷新", 353, 16, 9.5, { align: "center", fill: "$muted" }));

    nodes.push(text("合计工资", 0, 40, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.total), 0, 70, 27, { weight: 800, max_width: 240, fill: "$text" }));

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
    nodes.push(text(money(state.todayCents), 0, 152, 15, { weight: 700, max_width: 186, fill: "$text" }));
    nodes.push(text("本月开支", 196, 126, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.monthCents), 196, 152, 15, { weight: 700, max_width: 186, fill: "$text" }));

    nodes.push({ line: [0, 160, 388, 160], stroke: "$track", width: 1 });

    nodes.push(text("剩余工资", 0, 174, 9.5, { fill: "$dim" }));
    nodes.push(text(money(state.remaining), 0, 199, 22, { weight: 800, max_width: 246, fill: tone }));
    nodes.push(text("日均 " + money(state.average), 300, 188, 9.5, { align: "right", fill: "$dim" }));
    nodes.push(text(Math.round(state.spentRatio * 100) + "% 已花", 300, 202, 9.5, {
        align: "right", fill: state.spentRatio >= 1 ? "#FF6B6B" : "$muted"
    }));

    // 记一笔：一个输入框写「午饭 25」，占位提示已在输入框里，不再另画标题避免压住上面的数字
    nodes.push({ id: "spent-bar-bg", rect: [0, 210, 388, 4], r: 2, fill: "$track" });
    if (state.spentRatio > 0) {
        nodes.push({
            id: "spent-bar", rect: [0, 210, Math.max(3, Math.min(388, 388 * state.spentRatio)), 4], r: 2,
            fill: spentTone(state.spentRatio), animate: FADE
        });
    }
    nodes.push({ id: "field-bg-entry", rect: [0, 220, 196, 24], r: 6, fill: "$card", stroke: "$track", width: 1 });
    nodes.push(text("记一笔：先写用途再写金额，如 午餐25", 0, 257, 7.8, { fill: "$dim", max_width: 200 }));
    nodes.push({
        id: "btn-add", rect: [204, 220, 52, 24], r: 6, fill: "$card", hover: { fill: "$track" },
        animate: { ms: 140 }, hit: { action: "add" }
    });
    nodes.push(text("记上", 230, 236, 9.5, { align: "center", weight: 600, fill: "$text" }));
    nodes.push({
        id: "btn-bills", rect: [260, 220, 60, 24], r: 6, fill: "$card", hover: { fill: "$track" },
        animate: { ms: 140 }, hit: { action: "bills" }
    });
    nodes.push(text("明细", 290, 236, 9.5, { align: "center", weight: 600, fill: "$text" }));
    nodes.push({
        id: "btn-undo", rect: [324, 220, 64, 24], r: 6, fill: "$card", hover: { fill: "$track" },
        animate: { ms: 140 }, hit: { action: "undo" }
    });
    nodes.push(text("撤销", 356, 236, 9.5, { align: "center", fill: "$muted", weight: 600 }));

    return { height: 262, nodes };
}

function toBills(state, offset) {
    const nodes = [];
    nodes.push(text("账单明细", 0, 16, 11.5, { weight: 700, fill: "$text" }));
    nodes.push(text(state.monthLabel + " · " + state.billCount + " 笔", 388, 16, 9, { align: "right", fill: "$dim" }));
    nodes.push({ line: [0, 30, 388, 30], stroke: "$track", width: 1 });

    nodes.push(text("本月花掉", 0, 44, 8.8, { fill: "$dim" }));
    nodes.push(text(money(state.billSum), 0, 64, 20, { weight: 800, max_width: 200, fill: "#FF8A8A" }));
    nodes.push(text("日均 " + money(state.average), 300, 50, 9, { align: "right", fill: "$dim" }));
    nodes.push(text("第 " + (state.billPage + 1) + "/" + state.billPages + " 页", 300, 64, 9, { align: "right", fill: "$muted" }));

    // 宿主的两个工资输入框固定浮在 y≈84 这一带，这里补上标签，让它们看着是有意排的
    nodes.push(text("基本", 0, 100, 9, { fill: "$dim" }));
    nodes.push(text("+", 126, 100, 9, { fill: "$dim" }));
    nodes.push(text("绩效/提成", 134, 100, 8.4, { fill: "$dim" }));
    nodes.push({ line: [0, 112, 388, 112], stroke: "$track", width: 1 });

    if (!state.billSlice.length) {
        nodes.push(text("本月还没有账单", 194, 150, 12, { align: "center", weight: 700, fill: "$text" }));
        nodes.push(text("回总览写「午餐25」，点「记上」就记一笔", 194, 170, 9, { align: "center", fill: "$muted" }));
    } else {
        state.billSlice.forEach((item, index) => {
            const y = 118 + index * 24;
            const globalIndex = state.billPage * BILL_PAGE + index;
            nodes.push(text(shortDay(item.day) + " " + clock(item.at, offset), 0, y + 8, 8.2, { fill: "$dim" }));
            nodes.push(text(item.note || "未备注", 68, y + 8, 10, { weight: 600, max_width: 180, fill: "$text" }));
            nodes.push(text(money(item.cents), 330, y + 8, 10.5, { align: "right", weight: 700, max_width: 96, fill: "$text" }));
            // 每行右侧的删除键：点一下就删掉这条
            nodes.push({
                id: "del-" + globalIndex, rect: [340, y + 1, 26, 18], r: 5, fill: "#00000000", hover: { fill: "#3A2525" },
                hit: { action: "del-" + globalIndex }
            });
            nodes.push(text("删", 353, y + 9, 8.6, { align: "center", weight: 600, fill: "#FF7B7B" }));
            if (index < state.billSlice.length - 1) {
                nodes.push({ line: [0, y + 18, 388, y + 18], stroke: "$track", width: 1 });
            }
        });
    }

    nodes.push({ id: "field-bg-entry", rect: [0, 220, 196, 24], r: 6, fill: "$card", stroke: "$track", width: 1 });
    nodes.push({
        id: "btn-add", rect: [204, 220, 56, 24], r: 6, fill: "$card", hover: { fill: "$track" },
        animate: { ms: 140 }, hit: { action: "add" }
    });
    nodes.push(text("记上", 232, 236, 9.5, { align: "center", weight: 600, fill: "$text" }));
    nodes.push({
        id: "btn-back", rect: [264, 220, 56, 24], r: 6, fill: "$card", hover: { fill: "$track" },
        animate: { ms: 140 }, hit: { action: "home" }
    });
    nodes.push(text("返回", 292, 236, 9.5, { align: "center", weight: 600, fill: "$text" }));
    if (state.billPages > 1) {
        nodes.push({
            id: "btn-next", rect: [324, 220, 64, 24], r: 6, fill: "$card", hover: { fill: "$track" },
            animate: { ms: 140 }, hit: { action: state.billPage + 1 >= state.billPages ? "bill-prev" : "bill-next" }
        });
        nodes.push(text(
            state.billPage + 1 >= state.billPages ? "回到首" : "下一页",
            356, 236, 9.5, { align: "center", weight: 600, fill: "$text" }
        ));
    } else {
        // 只有一页时不画翻页按钮，避免点着没反应
        nodes.push(text("共 1 页", 356, 236, 9, { align: "center", fill: "$muted" }));
    }

    return { height: 262, nodes };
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
    const canvas = state.view === "bills" ? toBills(state, offset) : toHome(state, offset, input.now);
    return {
        status: {
            state: "succeeded",
            label: "工资记账",
            observed_at: Math.floor(input.now / 1000),
            fields: [
                { key: "base", label: "基本工资", value: plain(state.base), max: 12 },
                { key: "commission", label: "当月绩效/提成", value: plain(state.commission), max: 12 },
                { key: "entry", label: "记一笔金额", value: String(state.entryDraft ?? ""), max: 12 }
            ],
            actions: [
                { id: "save-base", label: "保存" },
                { id: "save-commission", label: "保存" },
                { id: "save-entry", label: "记上" },

            ]
        },
        canvas,
        pinned: toPinned(state),
        notice: state.notice,
        storage: state.storage
    };
}

function action(input) {
    return refresh(input);
}
