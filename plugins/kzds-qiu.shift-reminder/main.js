const MINUTE = 60_000;
const DAY = 86_400_000;
const LEGACY_RECORD_LIMIT = 8;
const LOOKAHEAD_DAYS = 366;
const NOTICE_GAP = 65_000;
const DONE_PIN_DURATION = 5 * MINUTE;
const DAY_MINUTES = DAY / MINUTE;
const HANDOFF_MINUTE = 6 * 60;
const CANVAS_LAYOUT = { contextTop: 118, legacyFooterTop: 204, footerLine: 16, button: 35, buttonBottom: 10, footerGap: 6 };
const DEFAULT_SHIFT = { start: 600, end: 1140, lunchStart: 720, lunchEnd: 840, lead: 10 };
const SCREENS = ["main", "adjust", "rules", "rule-edit", "rule-delete", "rule-time", "roster"];
const RULES_PER_PAGE = 2;
const MAX_LATE_RULES = 20;
const ROSTER_DAYS = 365;
const MAX_ROSTER_CHANGES = 366;
const ACTION_TOKEN_VERSION = 6;
const RULE_DAYS = [["same", "当晚"], ["next", "次日凌晨"]];
const RULE_MODES = [["keep", "照常"], ["shift", "顺延"], ["fixed", "另设时间"]];
const RULE_TIMES = [["threshold", "下班时间"], ["start", "最晚到岗"], ["end", "提醒时间"]];
const TIME_STEPS = ["time-hour-up", "time-hour-down", "time-minute-up", "time-minute-down"];
const COLORS = {
    card: "$card", track: "$track", text: "$text", muted: "$muted", accent: "$accent",
    orange: "#E58B46", teal: "#4DADA5"
};

// State Council holiday and make-up dates supplied with the approved local design.
const CHINA_OFF_DAYS = [
    ["元旦", "2026-01-01", "2026-01-03"], ["春节", "2026-02-15", "2026-02-23"],
    ["清明节", "2026-04-04", "2026-04-06"], ["劳动节", "2026-05-01", "2026-05-05"],
    ["端午节", "2026-06-19", "2026-06-21"], ["中秋节", "2026-09-25", "2026-09-27"],
    ["国庆节", "2026-10-01", "2026-10-07"], ["元旦", "2027-01-01", "2027-01-03"],
    ["春节", "2027-02-05", "2027-02-13"], ["清明节", "2027-04-03", "2027-04-05"],
    ["劳动节", "2027-05-01", "2027-05-05"], ["端午节", "2027-06-09", "2027-06-09"],
    ["中秋节", "2027-09-15", "2027-09-15"], ["国庆节", "2027-10-01", "2027-10-07"]
];
const CHINA_MAKEUP = ["2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10",
    "2027-01-31", "2027-02-14", "2027-05-08", "2027-09-26", "2027-10-09"];
const chinaDays = Object.create(null);
for (const [label, start, end] of CHINA_OFF_DAYS) {
    const last = calendarDay(end);
    for (let day = calendarDay(start); day <= last; day += 1) chinaDays[day] = { kind: "rest", label };
}
for (const date of CHINA_MAKEUP) chinaDays[calendarDay(date)] = { kind: "work", label: "补班" };

function integer(value, min, max) {
    return typeof value === "number" && value % 1 === 0 && value >= min && value <= max;
}

function clockMinute(value) {
    if (typeof value !== "string" || value.length !== 5 || value[2] !== ":") return null;
    const a = value[0];
    const b = value[1];
    const c = value[3];
    const d = value[4];
    if (a < "0" || a > "2" || b < "0" || b > "9" || c < "0" || c > "5" || d < "0" || d > "9") return null;
    const hour = a * 10 + (b - "0");
    return hour < 24 ? hour * 60 + c * 10 + (d - "0") : null;
}

function minuteText(minutes) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    return hour + ":" + String(minutes % 60).padStart(2, "0");
}

function dateText(day) {
    return new Date(day * DAY).toISOString().slice(0, 10);
}

function calendarDay(value) {
    if (typeof value !== "string" || value.length !== 10 || value[4] !== "-" || value[7] !== "-") return null;
    const day = Date.parse(value + "T00:00:00Z") / DAY;
    return day % 1 === 0 && new Date(day * DAY).toISOString().slice(0, 10) === value ? day : null;
}

function wallDay(timestamp, offset) {
    return Math.floor((timestamp + offset * MINUTE) / DAY);
}

function clockAt(day, minute, offset) {
    return day * DAY + (minute - offset) * MINUTE;
}

function settingNumber(value, fallback, min, max) {
    if (typeof value === "string") {
        if (!value || value.length > 4) return fallback;
        for (const digit of value) {
            if (digit < "0" || digit > "9") return fallback;
        }
        value = +value;
    }
    return typeof value === "number" && value % 1 === 0 && value >= min && value <= max ? value : fallback;
}

function latePlan(shift, start, mode, fixedEnd) {
    if (start === null) return null;
    let end;
    if (mode === "keep") end = shift.end;
    else if (mode === "shift") end = shift.end + Math.max(0, start - shift.start);
    else if (mode === "fixed") end = fixedEnd;
    else return null;
    return end !== null && start < end && end < DAY_MINUTES ? { start, end } : null;
}

function describeLateRule(shift, number, day, minute, plan) {
    let issue = null;
    const next = day === "next";
    if (!next && day !== "same") issue = "请选择「当晚」或「次日凌晨」";
    else if (minute === null) issue = "请填写有效的起始时间";
    else if (next && minute >= HANDOFF_MINUTE) issue = "次日凌晨请填 00:00–05:59";
    else if (!next && minute < shift.end) {
        issue = minute < HANDOFF_MINUTE
            ? minuteText(minute) + " 请选次日凌晨"
            : "当晚请选择 " + minuteText(shift.end) + " 或更晚";
    } else if (!plan) issue = "下班提醒须晚于到岗，且在当天";
    return { number, issue, next, minute, plan, threshold: minute === null ? null : minute + (next ? DAY_MINUTES : 0) };
}

function lateOptions(enabled, rows, shift) {
    const entries = [];
    const claimed = [];
    let invalid = false;
    // A valid later row wins ties. Keep the display order and mark the earlier row.
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        const plan = latePlan(shift, clockMinute(row.start), row.mode, clockMinute(row.end));
        const entry = describeLateRule(shift, index + 1, row.day, clockMinute(row.threshold), plan);
        entry.mode = row.mode;
        if (entry.issue) invalid = true;
        else {
            entry.shadowed = claimed.includes(entry.threshold);
            claimed.push(entry.threshold);
        }
        entries[index] = entry;
    }
    return { enabled, entries, warning: enabled && invalid ? "晚到规则中有无效项，已跳过" : null };
}

function ruleTimeText(value) {
    if (typeof value !== "string" || value.length > 5) return "";
    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index);
        if (code < 32 || (code >= 127 && code <= 159)) return "";
    }
    return value;
}

function timePartText(value) {
    return typeof value === "string" && value.length <= 2 ? ruleTimeText(value) : "";
}

function timePart(value, limit) {
    if (!value || value.length > 2) return null;
    for (const digit of value) {
        if (digit < "0" || digit > "9") return null;
    }
    const number = Number(value);
    return number < limit ? number : null;
}

function twoDigits(number) {
    return String(number).padStart(2, "0");
}

function readRule(row) {
    return {
        day: typeof row?.day === "string" && row.day.length <= 16 ? row.day : "",
        threshold: ruleTimeText(row?.threshold),
        start: ruleTimeText(row?.start),
        mode: typeof row?.mode === "string" && row.mode.length <= 16 ? row.mode : "",
        end: ruleTimeText(row?.end)
    };
}

function normalizeSettings(values, times) {
    const warnings = [];
    const shift = {
        start: times.start ?? DEFAULT_SHIFT.start,
        end: times.end ?? DEFAULT_SHIFT.end,
        lunchStart: times.lunchStart ?? DEFAULT_SHIFT.lunchStart,
        lunchEnd: times.lunchEnd ?? DEFAULT_SHIFT.lunchEnd,
        lead: settingNumber(values.lead, DEFAULT_SHIFT.lead, 0, 60)
    };
    if (shift.start >= shift.end) {
        warnings.push("常规上下班时刻冲突，暂用 10:00 / 19:00");
        shift.start = DEFAULT_SHIFT.start;
        shift.end = DEFAULT_SHIFT.end;
    }
    if (shift.lunchStart > shift.lunchEnd) {
        warnings.push("午休时段有误，暂不显示午休");
        shift.lunchStart = shift.lunchEnd;
    }
    const weekdays = [];
    for (const value of (typeof values.weekdays === "string" ? values.weekdays : "1,2,3,4,5").split(",")) {
        if (value >= "1" && value <= "7" && value.length === 1) weekdays[+value] = true;
    }
    const exceptions = {};
    let rows = values.exceptions;
    try {
        if (typeof rows === "string") rows = JSON.parse(rows);
    } catch {
        rows = null;
    }
    let invalidExceptions = values.exceptions !== undefined && !Array.isArray(rows);
    if (Array.isArray(rows)) {
        for (const row of rows.slice(0, 20)) {
            const day = calendarDay(row?.date);
            if (day !== null && (row.kind === "work" || row.kind === "rest")) exceptions[day] = row.kind;
            else invalidExceptions = true;
        }
    }
    if (invalidExceptions) warnings.push("调休与补班有无效项目，请检查日期");
    return {
        shift, weekdays, exceptions, warnings, chinaCalendar: values.china_calendar !== "false" && values.china_calendar !== false,
        repeat: settingNumber(values.repeat, 5, 2, 60),
        snooze: settingNumber(values.snooze, 5, 2, 60),
        overtime: settingNumber(values.overtime, 30, 2, 360),
        workPin: values.work_pin === "true" || values.work_pin === true
    };
}

function validTime(value) {
    return integer(value, 1, 253_402_214_399_999);
}

function readStamp(raw, offset) {
    // A partial backup may have kept the timestamp without its original offset.
    const at = typeof raw === "number" ? raw : raw?.at;
    if (!validTime(at)) return null;
    const zone = integer(raw?.offset, -840, 840) ? raw.offset : offset;
    return { at, offset: zone };
}

function readPunch(raw, day, offset) {
    const stamp = readStamp(raw, offset);
    if (!stamp) return null;
    const local = wallDay(stamp.at, stamp.offset);
    return local === day || local === day + 1 ? stamp : null;
}

function readWindow(raw, kinds) {
    if (!raw || !validTime(raw.due) || !kinds.includes(raw.kind)) return null;
    if (typeof raw.round !== "string" || raw.round.length < 1 || raw.round.length > 28) return null;
    for (const char of raw.round) {
        if (char !== "-" && !(char >= "0" && char <= "9") && !(char >= "a" && char <= "z")) return null;
    }
    const limit = raw.limit === 1 ? 1 : 3;
    return { due: raw.due, kind: raw.kind, round: raw.round, limit,
        count: integer(raw.count, 0, limit) ? raw.count : 0 };
}

function readPlan(raw) {
    if (!raw || !integer(raw.start, 0, 1439) || !integer(raw.end, raw.start + 1, 1439)) return null;
    return { start: raw.start, end: raw.end };
}

function readShift(raw, ctx) {
    const day = calendarDay(raw?.date);
    if (day === null) return null;
    const schedule = readPlan(raw.schedule);
    const upAt = validTime(raw.upAt) ? raw.upAt : readPunch(raw.up, day, ctx.offset)?.at ?? null;
    const down = readPunch(raw.down, day, ctx.offset);
    if (!schedule && !upAt && !down) return null;
    const shift = ctx.config.shift;
    const downWindow = readWindow(raw.downWindow, ["down", "down-snooze", "overtime", "check", "check-snooze"]);
    if (!upAt && !down && downWindow && ["down-snooze", "overtime"].includes(downWindow.kind)) {
        downWindow.kind = "check-snooze";
    }
    return {
        day,
        schedule: {
            ...(schedule || shift),
            lunchStart: integer(raw.schedule?.lunchStart, 0, 1439) ? raw.schedule.lunchStart : shift.lunchStart,
            lunchEnd: integer(raw.schedule?.lunchEnd, 0, 1439) ? raw.schedule.lunchEnd : shift.lunchEnd,
            lead: integer(raw.schedule?.lead, 0, 60) ? raw.schedule.lead : shift.lead,
            source: ["late", "manual"].includes(raw.schedule?.source) ? raw.schedule.source : "regular"
        },
        upAt,
        down,
        upWindow: readWindow(raw.upWindow, ["up", "up-snooze"]),
        downWindow,
        paused: raw.paused === true && !upAt && !down,
        ...(raw.checkAck === true && !upAt && !down ? { checkAck: true } : {}),
        ...(raw.earlyIn === true && upAt && !down ? { earlyIn: true } : {})
    };
}

function checkoutBasis(shift) {
    if (!shift.upAt || shift.down.at < shift.upAt) return null;
    const { at, offset } = shift.down;
    const minute = Math.floor((at + offset * MINUTE - shift.day * DAY) / MINUTE);
    return integer(minute, 0, DAY_MINUTES + HANDOFF_MINUTE - 1) ? { day: shift.day, minute } : null;
}

function readBasis(raw) {
    // Older compact bases did not say whether check-in had been confirmed.
    if (raw?.confirmedUp !== true) return null;
    const day = calendarDay(raw?.date);
    if (day === null || !integer(raw.minute, 0, DAY_MINUTES + HANDOFF_MINUTE - 1)) return null;
    // Older versions extended eligibility through skipped days. The checkout date is authoritative.
    return { day, minute: raw.minute };
}

function readLegacyShift(rows, ctx) {
    let newest = null;
    const candidates = [];
    for (const row of rows.slice(0, LEGACY_RECORD_LIMIT)) {
        const shift = readShift(row, ctx);
        if (!shift) continue;
        candidates.push({ shift, closed: validTime(row.closedAt) });
        if (!newest || shift.day > newest.shift.day) newest = candidates[candidates.length - 1];
    }
    if (!newest) return { shift: null, basis: null };
    // A newer started shift uses up the older checkout; only a paused or still
    // reversible current shift may carry the previous completed shift forward.
    const shift = newest.closed && newest.shift.day <= ctx.today ? null : newest.shift;
    if (newest.shift.down) return { shift, basis: shift ? null : checkoutBasis(newest.shift) };
    if (!shift || shift.upAt || (!shift.paused && shift.day !== ctx.today)) return { shift, basis: null };
    let basis = null;
    let blocked = false;
    for (const entry of candidates) {
        if (entry === newest || entry.shift.paused) continue;
        if (entry.shift.down && (!basis || entry.shift.day > basis.day)) basis = checkoutBasis(entry.shift) || basis;
    }
    for (const entry of candidates) {
        if (basis && entry !== newest && !entry.shift.paused && entry.shift.day > basis.day) blocked = true;
    }
    return { shift, basis: blocked ? null : basis };
}

function readRoster(raw) {
    const roster = Object.create(null);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        for (const date of Object.keys(raw).slice(0, MAX_ROSTER_CHANGES)) {
            const day = calendarDay(date);
            const kind = raw[date];
            if (day !== null && (kind === "work" || kind === "rest")) roster[day] = kind;
        }
    }
    return roster;
}

function saveRoster(roster) {
    const result = {};
    for (const day of Object.keys(roster)) result[dateText(Number(day))] = roster[day];
    return result;
}

function readStorage(raw, ctx) {
    const data = raw || {};
    const { shift, basis } = Array.isArray(data.records) && data.shift === undefined && data.lateBasis === undefined
        ? readLegacyShift(data.records, ctx) : { shift: readShift(data.shift, ctx), basis: readBasis(data.lateBasis) };
    const choice = data.manual;
    const manualDay = calendarDay(choice?.date);
    const manual = manualDay !== null && ["work", "rest"].includes(choice.kind) ? { day: manualDay, kind: choice.kind } : null;
    const futureShift = shift?.day > ctx.today || basis?.day > ctx.today ||
        manual?.day > ctx.today || (!shift && basis?.day === ctx.today);
    const screen = data.screen;
    return {
        shift, basis, manual, futureShift, roster: readRoster(data.roster),
        revision: integer(data.revision, 0, Number.MAX_SAFE_INTEGER - 1000) ? data.revision : 0,
        serial: integer(data.serial, 0, Number.MAX_SAFE_INTEGER - 1000) ? data.serial : 0,
        lastNotice: validTime(data.lastNotice) ? data.lastNotice : null,
        lateRules: Array.isArray(data.lateRules) ? data.lateRules.slice(0, MAX_LATE_RULES).map(readRule) : [],
        lastRuleSwitch: typeof data.lastRuleSwitch === "boolean" ? data.lastRuleSwitch : null,
        screen: screen?.today === dateText(ctx.today) && SCREENS.includes(screen.mode)
            ? { mode: screen.mode, day: calendarDay(screen.date),
                delay: integer(screen.delay, 2, 360) ? screen.delay : null,
                page: integer(screen.page, 0, 9) ? screen.page : 0,
                ruleIndex: integer(screen.ruleIndex, -1, MAX_LATE_RULES - 1) ? screen.ruleIndex : null,
                ruleDraft: screen.ruleDraft ? readRule(screen.ruleDraft) : null,
                timeField: screen.mode === "rule-time" && RULE_TIMES.some(([key]) => key === screen.timeField)
                    ? screen.timeField : null,
                hour: timePartText(screen.hour), minute: timePartText(screen.minute),
                 timeInput: screen.mode === "rule-time" && screen.timeInput === true,
                 ...(screen.mode === "roster" && screen.rosterDraft ? { rosterMonth: calendarDay(screen.rosterMonth),
                     rosterDraft: readRoster(screen.rosterDraft) } : {}) }
            : { mode: "main", day: null }
    };
}

function saveStorage(ctx) {
    const { state, today } = ctx;
    const { shift, basis, manual, screen } = state;
    const { day, ...shiftData } = shift || {};
    return {
        shift: shift ? { date: dateText(day), ...shiftData } : null,
        lateBasis: basis ? { date: dateText(basis.day), minute: basis.minute, skipThrough: dateText(basis.day),
            confirmedUp: true } : null,
        manual: manual ? { date: dateText(manual.day), kind: manual.kind } : null,
        revision: state.revision,
        serial: state.serial,
        lastNotice: state.lastNotice,
        lateRules: state.lateRules,
        roster: saveRoster(state.roster),
        lastRuleSwitch: ctx.config.late.enabled,
        screen: { mode: screen.mode, date: screen.day === null ? "" : dateText(screen.day),
            today: dateText(today), ...(screen.delay ? { delay: screen.delay } : {}),
            ...(screen.page ? { page: screen.page } : {}),
            ...(screen.ruleDraft ? { ruleIndex: screen.ruleIndex, ruleDraft: screen.ruleDraft } : {}),
            ...(screen.mode === "rule-time" ? { timeField: screen.timeField, hour: screen.hour, minute: screen.minute,
                 ...(screen.timeInput ? { timeInput: true } : {}) } : {}),
             ...(screen.mode === "roster" ? { rosterMonth: dateText(screen.rosterMonth),
                 rosterDraft: saveRoster(screen.rosterDraft) } : {}) }
    };
}

function workday(ctx, day, ignoreOverrides = false) {
    const { state, config } = ctx;
    const { shift, manual, roster } = state;
    if (!ignoreOverrides && shift?.day === day && (shift.upAt || shift.down)) return true;
    const personal = !ignoreOverrides && ((manual?.day === day && manual.kind) || roster[day]);
    const choice = personal || config.exceptions[day] || (config.chinaCalendar && chinaDays[day]?.kind);
    if (choice) return choice === "work";
    const weekday = ((day + 3) % 7 + 7) % 7 + 1;
    return config.weekdays[weekday] === true;
}

function nextWorkday(ctx, day) {
    for (let candidate = day + 1; candidate <= day + LOOKAHEAD_DAYS; candidate += 1) {
        if (workday(ctx, candidate)) return candidate;
    }
    return null;
}

function planFor(ctx, day, includeRule = false) {
    const { shift, basis } = ctx.state;
    if (shift?.day === day && !shift.paused) return shift.schedule;
    const regular = { ...ctx.config.shift, source: "regular" };
    if (!ctx.config.late.enabled) return regular;
    const origin = shift?.down && shift.day < day ? checkoutBasis(shift) : basis;
    if (!origin || origin.day + 1 !== day || !workday(ctx, day)) return regular;
    const checkout = origin.minute;
    // A next-day rule cannot extend the time window in which it qualifies.
    const regularCutoff = Math.max(0, regular.start - regular.lead);
    let late = null;
    for (const rule of ctx.config.late.entries) {
        if (rule.issue || checkout < rule.threshold || late && rule.threshold < late.threshold) continue;
        if (rule.threshold >= DAY_MINUTES) {
            const ruleCutoff = Math.max(0, rule.plan.start - regular.lead);
            if (checkout >= DAY_MINUTES + Math.min(HANDOFF_MINUTE, regularCutoff, ruleCutoff)) continue;
        }
        late = rule;
    }
    if (late) {
        return { ...regular, ...late.plan, source: "late", ...(includeRule ? { ruleNumber: late.number } : {}) };
    }
    return regular;
}

function firstReminder(ctx, day, schedule) {
    return clockAt(day, Math.max(0, schedule.start - schedule.lead), ctx.offset);
}

function handoff(ctx, day) {
    const tomorrow = day + 1;
    const morning = clockAt(tomorrow, HANDOFF_MINUTE, ctx.offset);
    return workday(ctx, tomorrow) ? Math.min(morning, firstReminder(ctx, tomorrow, planFor(ctx, tomorrow))) : morning;
}

function ensureRecord(ctx, day, schedule) {
    let record = ctx.state.shift;
    if (record?.day !== day) {
        record = { day, schedule, upAt: null, down: null, upWindow: null, downWindow: null, paused: false };
        ctx.state.shift = record;
    }
    return record;
}

function newWindow(ctx, kind, due, limit = 3) {
    ctx.state.serial += 1;
    return { kind, due, count: 0, limit, round: ctx.now.toString(36) + "-" + ctx.state.serial.toString(36) };
}

function reopenWindow(ctx, previous) {
    if (!previous) return null;
    const expired = previous.due <= ctx.now;
    return newWindow(ctx, previous.kind, Math.max(ctx.now, previous.due), expired ? 1 : 3);
}

function reconcile(ctx) {
    const { state, today, now } = ctx;
    if (state.futureShift) return { day: today, record: null, schedule: null };
    let record = state.shift;
    if (record?.earlyIn && now >= firstReminder(ctx, record.day, record.schedule)) {
        delete record.earlyIn;
        state.basis = null;
    }
    if (record && record.day < today && !record.paused && now < handoff(ctx, record.day)) {
        return { day: record.day, record, schedule: record.schedule };
    }
    if (record && record.day < today) {
        if (record.down) state.basis = checkoutBasis(record);
        record = state.shift = null;
    }
    // Keep a checkout throughout its following day, even while that day is marked off.
    if (state.basis && state.basis.day + 1 < today) state.basis = null;
    for (const key of Object.keys(state.roster)) {
        const day = Number(key);
        if (day < today) delete state.roster[day];
    }
    if (state.manual?.day < today) state.manual = null;
    if (!workday(ctx, today)) {
        if (record) record.paused = true;
        return { day: today, record: null, schedule: null };
    }
    const schedule = planFor(ctx, today);
    if (record?.paused && now >= firstReminder(ctx, today, schedule)) {
        record.schedule = schedule;
        record.paused = false;
    }
    if (now >= firstReminder(ctx, today, schedule)) record = ensureRecord(ctx, today, schedule);
    return { day: today, record: record?.paused ? null : record, schedule };
}

function canRemindUp(ctx, day, schedule, at) {
    const lunchStart = Math.max(schedule.start, schedule.lunchStart);
    return at <= clockAt(day, schedule.start + 60, ctx.offset)
        && at < clockAt(day, schedule.end, ctx.offset)
        && (lunchStart >= schedule.lunchEnd || at < clockAt(day, lunchStart, ctx.offset));
}

function phaseFor(ctx, active) {
    const { day, record, schedule } = active;
    const { now, offset } = ctx;
    if (ctx.state.futureShift) return { kind: "clock-check" };
    if (!schedule) return { kind: "rest" };
    if (record?.down) return { kind: "done" };
    if (record?.checkAck) return { kind: "check-ack" };
    const end = clockAt(day, schedule.end, offset);
    if (now >= end || record?.downWindow) {
        const window = record?.downWindow;
        if (!record?.upAt) {
            if (window?.kind === "check-snooze" && window.count === 0 && now < window.due) return { kind: "check-wait", window };
            return { kind: "check", window, due: end };
        }
        if (window && window.kind !== "down" && window.count === 0 && now < window.due) return { kind: "down-wait", window };
        return { kind: "down", window, due: end };
    }
    if (!record?.upAt) {
        const first = firstReminder(ctx, day, schedule);
        if (now < first) return { kind: "before", deadline: first };
        if (!canRemindUp(ctx, day, schedule, now)) return { kind: "up-quiet" };
        const window = record?.upWindow;
        if (window?.kind === "up-snooze" && window.count === 0 && now < window.due) return { kind: "up-wait", window };
        return { kind: "up", window, due: first };
    }
    const lunchStart = clockAt(day, Math.max(schedule.start, schedule.lunchStart), offset);
    const lunchEnd = clockAt(day, schedule.lunchEnd, offset);
    if (now >= lunchStart && now < lunchEnd) return { kind: "lunch", deadline: Math.min(lunchEnd, end) };
    return { kind: "work", deadline: end };
}

function reminder(ctx, active, phase) {
    const { now, state } = ctx;
    const record = active.record;
    if (!record || !["up", "down", "check"].includes(phase.kind)) return undefined;
    const field = phase.kind === "up" ? "upWindow" : "downWindow";
    const window = record[field] ||= newWindow(ctx, phase.kind, phase.due);
    if (window.count >= window.limit || now < window.due ||
        (state.lastNotice !== null && now - state.lastNotice < NOTICE_GAP)) return undefined;
    window.count += 1;
    window.due = now + ctx.config.repeat * MINUTE;
    state.lastNotice = now;
    const goingIn = phase.kind === "up";
    return {
        id: [dateText(record.day), phase.kind, window.round, window.count].join("-"),
        title: goingIn ? "请打上班卡" : phase.kind === "check" ? "请查看手机打卡"
            : window.kind === "overtime" ? "加班提醒到点" : "请打下班卡",
        body: goingIn ? "请用手机打开企业微信。打完上班卡后，回岛仔确认。" :
            phase.kind === "check" ? "这班尚未确认上班，请在手机上查看打卡状态。" :
                window.kind === "overtime" ? "加班提醒到点。准备走时先用手机打卡，再回岛仔确认。" :
                "请用手机打开企业微信。打完下班卡后，回岛仔确认。",
        icon: "calendar"
    };
}

function checkoutPreview(ctx) {
    const { shift, futureShift } = ctx.state;
    if (!shift?.upAt || shift.down || shift.paused || futureShift || ctx.now < shift.upAt) return ctx;
    const preview = { ...shift, down: { at: ctx.now, offset: ctx.offset } };
    return { ...ctx, state: { ...ctx.state, shift: preview, basis: null } };
}

function relativeDate(day, today) {
    const difference = day - today;
    if (difference === 0) return "今天";
    if (difference === 1) return "明天";
    const date = new Date(day * DAY);
    const weekday = "日一二三四五六"[date.getUTCDay()];
    const monday = today - (new Date(today * DAY).getUTCDay() + 6) % 7;
    if (day >= monday + 7 && day < monday + 14) return "下周" + weekday;
    if (difference === 2) return "后天";
    if (difference > 0 && day < monday + 7) return "周" + weekday;
    return (date.getUTCMonth() + 1) + "月" + date.getUTCDate() + "日 周" + weekday;
}

function describePlan(ctx, day) {
    if (day === null) return { date: "未排班", times: "可在调整排班中安排工作日", source: "" };
    const preview = checkoutPreview(ctx);
    const plan = planFor(preview, day);
    const start = minuteText(plan.start);
    const override = ctx.state.roster[day];
    const officialMakeup = ctx.config.chinaCalendar && !ctx.config.exceptions[day] && chinaDays[day]?.kind === "work";
    const badge = override === "work" ? " · 加班" : !override && officialMakeup ? " · 补班" : "";
    return {
        day, date: relativeDate(day, ctx.today) + badge,
        times: (preview === ctx ? "" : "若现在下班，预计 ") + start + " 到岗",
        start, source: plan.source === "late" && preview === ctx ? "规则生效" : ""
    };
}

function windowStatus(phase) {
    if (phase.window && phase.window.count >= phase.window.limit) return "本轮已停止弹出提醒，仍可确认";
    return null;
}

function waitDetails(ctx, active, phase, choices) {
    const window = phase.window;
    const local = Math.floor((window.due + ctx.offset * MINUTE - wallDay(window.due, ctx.offset) * DAY) / MINUTE);
    const later = wallDay(window.due, ctx.offset) > active.day ? "次日 " : "";
    const valid = window.due < handoff(ctx, active.day);
    const overtime = window.kind === "overtime";
    return {
        title: overtime ? "加班中" : "已延后提醒",
        hero: valid ? "{remaining}" : "等待班次交接",
        detail: valid ? later + minuteText(local) + " 再提醒" : "本班仍可手动确认",
        until: valid ? window.due : null,
        color: overtime ? COLORS.orange : COLORS.accent,
        pin: overtime ? "加班中" : phase.kind === "up-wait" ? "上班待确认" : "下班待确认",
        side: overtime ? "加班" : phase.kind === "up-wait" ? "待上" : "待下",
        pinClock: valid,
        buttons: phase.kind === "up-wait"
            ? [["in", "上班已打卡"], ...choices]
            : [["out", "下班已打卡"], ["adjust", "调整提醒"]]
    };
}

function mainPage(ctx, active, phase) {
    if (phase.kind === "clock-check") {
        return { day: active.day, title: "请核对系统日期", state: "paused", color: COLORS.orange,
            hero: dateText(ctx.today),
            detail: "系统日期与提醒状态不一致，校准后恢复提醒",
            next: { date: "待核对系统日期", times: "校准后显示下一班安排" },
            buttons: [] };
    }
    const schedule = active.schedule;
    const record = active.record;
    const manual = ctx.state.manual?.day === ctx.today ? ctx.state.manual.kind : null;
    const choices = record?.upAt ? [["undo-in", "撤销上班"]] :
        active.day === ctx.today && manual === "work" ? [["undo-day", "恢复排班"]] : [];
    const next = describePlan(ctx, nextWorkday(ctx, active.day));
    if (!next.source && ctx.config.late.enabled && !ctx.config.late.entries.length) next.source = "待添加规则";
    const page = {
        day: active.day, next, color: COLORS.accent,
        title: "等待上班", detail: "最晚到岗 " + (schedule ? minuteText(schedule.start) : ""),
        buttons: [["in", "上班已打卡"], ...choices], hero: "{remaining}",
        until: phase.deadline, state: "idle", rosterShortcut: true, extraActions: ["roster"]
    };
    switch (phase.kind) {
    case "rest": {
        const scheduledRest = manual === "rest" || ctx.state.roster[ctx.today] === "rest" ||
            ctx.config.exceptions[ctx.today] === "rest" || ctx.config.chinaCalendar && chinaDays[ctx.today]?.kind === "rest";
        Object.assign(page, {
            title: scheduledRest ? "休息日" : "今天未排班",
            hero: scheduledRest ? null : "休息日",
            detail: manual === "rest" ? "撤销后按原排班提醒" : "如临时上班，可仅为今天开启提醒",
            buttons: manual === "rest" ? [["undo-day", "撤销休息"]] : [["work-day", "今天上班"]]
        });
        break;
    }
    case "up":
        Object.assign(page, {
            title: "上班待确认", hero: minuteText(schedule.start), color: COLORS.orange,
            detail: "先用手机打卡，再回岛仔确认", note: windowStatus(phase),
            pin: "上班待确认", side: "待上",
            buttons: [["in", "上班已打卡"], ["snooze", "稍后提醒"], ...choices]
        });
        break;
    case "up-quiet":
        Object.assign(page, {
            title: "上班待确认", hero: "未开始计时", color: COLORS.orange,
            detail: "先用手机打卡，再点「上班已打卡」",
            pin: "上班待确认", side: "待上",
            buttons: [["in", "上班已打卡"], ...choices]
        });
        break;
    case "lunch":
    case "work": {
        const lunch = phase.kind === "lunch";
        Object.assign(page, {
            title: lunch ? "午休中" : "工作中", state: "running",
            detail: lunch ? minuteText(Math.max(schedule.start, schedule.lunchStart)) + "–" +
                minuteText(Math.min(schedule.lunchEnd, schedule.end)) + " 午休" :
                minuteText(schedule.end) + " 下班提醒",
            side: lunch ? "午休" : "在岗",
            buttons: [["out", "下班已打卡"], ...choices]
        });
        break;
    }
    case "up-wait":
    case "down-wait":
        Object.assign(page, waitDetails(ctx, active, phase, choices), { state: "paused" });
        break;
    case "down": {
        const overtime = phase.window?.kind === "overtime";
        Object.assign(page, {
            title: "下班待确认", hero: overtime ? "加班提醒到点" : "请打下班卡", color: COLORS.orange,
            detail: "先用手机打卡，再回岛仔确认", note: windowStatus(phase),
            pin: "下班待确认", side: "待下",
            buttons: [["out", "下班已打卡"], ["overtime", overtime ? "继续加班" : "还在加班"], ["snooze", "稍后提醒"]]
        });
        break;
    }
    case "check":
        Object.assign(page, {
            title: "打卡提醒", hero: "请查看手机打卡", color: COLORS.orange,
            detail: "这班尚未确认上班",
            pin: "查看手机打卡", side: "打卡",
            buttons: [["check-ack", "知道了"], ["snooze", "稍后提醒"]]
        });
        break;
    case "check-wait": {
        const valid = phase.window.due < handoff(ctx, active.day);
        Object.assign(page, {
            title: "打卡提醒已延后", hero: valid ? "{remaining}" : "等待班次交接",
            detail: "稍后提醒你查看手机打卡", until: valid ? phase.window.due : null, state: "paused",
            pin: "打卡提醒", side: "打卡", pinClock: valid,
            buttons: [["check-ack", "知道了"], ["check-cancel", "取消稍后"]]
        });
        break;
    }
    case "check-ack":
        Object.assign(page, {
            title: "本班提醒已结束", hero: null, until: null,
            detail: next.times, done: true, buttons: []
        });
        break;
    case "done": {
        const elapsed = ctx.now - record.down.at;
        Object.assign(page, {
            title: "已确认下班", hero: null, color: COLORS.teal,
            detail: next.times, done: true,
            pin: elapsed >= 0 && elapsed < DONE_PIN_DURATION ? "已确认下班" : undefined,
            side: "已下", state: "succeeded",
            buttons: [["roster", "调整排班"], ["undo-out", "撤销下班"]], rosterShortcut: false, extraActions: []
        });
        break;
    }
    }
    return page;
}

function rulesPage(ctx, active) {
    const { screen } = ctx.state;
    const { enabled, entries } = ctx.config.late;
    const total = Math.max(1, Math.ceil(entries.length / RULES_PER_PAGE));
    const index = Math.min(screen.page || 0, total - 1);
    screen.page = index;
    const rows = entries.slice(index * RULES_PER_PAGE, (index + 1) * RULES_PER_PAGE);
    const canAdd = enabled && entries.length < MAX_LATE_RULES;
    const preview = checkoutPreview(ctx);
    const previewing = preview !== ctx;
    const { shift, basis, futureShift } = preview.state;
    const origin = enabled && !futureShift ? (shift?.down ? checkoutBasis(shift) : basis) : null;
    const target = origin && origin.day + 1 >= ctx.today ? origin.day + 1 : null;
    const frozen = target !== null && shift?.day === target && !shift.paused;
    const resting = target !== null && !frozen && !workday(ctx, target);
    const plan = target !== null && !frozen && !resting ? planFor(preview, target, true) : null;
    let note = null;
    if (!enabled) note = "在插件设置打开「加班后次日晚到」";
    else if (!entries.length) note = "点击上方「＋ 添加规则」，设置何时可以晚到";
    else if (frozen) note = "上一笔下班对应的班次已开始，作息已锁定";
    else if (ctx.state.futureShift) note = "校准系统日期后恢复计算";
    else if (resting) note = "次日休息，本次晚到不顺延";
    else if (plan?.source === "regular") note = previewing ? "若现在下班，次日按常规作息" : "这次未匹配可用规则，次日按常规作息";
    else if (plan?.ruleNumber !== undefined) {
        note = previewing ? "若现在下班，预计按第" + plan.ruleNumber + "条安排次日" :
            "这次匹配第" + plan.ruleNumber + "条，将用于次日";
    }
    return {
        title: "晚到规则", day: active.day, color: enabled ? COLORS.accent : COLORS.muted,
        detail: (enabled ? "已开启" : "已关闭") + "  ·  " +
            (entries.length ? "已设置 " + entries.length + " 条" : "暂无规则") +
            (entries.length === MAX_LATE_RULES ? "  ·  已达上限" : "") +
            (total > 1 ? "  ·  " + (index + 1) + " / " + total : ""),
        note, rules: rows,
        ruleView: { enabled, canAdd, matched: plan?.ruleNumber, previewing },
        extraActions: enabled ? [...(canAdd ? ["rule-add"] : []), ...rows.map(rule => "rule-edit-" + (rule.number - 1))] : [],
        buttons: [
            ...(index > 0 ? [["rules-prev", "上页"]] : []),
            ...(index + 1 < total ? [["rules-next", "下页"]] : []),
            ["rules-back", "返回"]
        ]
    };
}

function ruleEditorPage(ctx, active) {
    const { ruleIndex, ruleDraft } = ctx.state.screen;
    const editing = ruleIndex >= 0;
    const timeRows = RULE_TIMES.filter(([key]) => key !== "end" || ruleDraft.mode === "fixed");
    return { title: editing ? "编辑晚到规则" : "添加晚到规则", day: active.day, color: COLORS.accent,
        ruleEditor: ruleDraft, timeRows,
        extraActions: [...RULE_DAYS.map(([key]) => "rule-day-" + key), ...RULE_MODES.map(([key]) => "rule-mode-" + key),
            ...timeRows.map(([key]) => "time-open-" + key)],
        buttons: [["rule-save", "保存规则"], ...(editing ? [["rule-delete", "删除"]] : []), ["rule-cancel", "取消"]] };
}

function ruleTimePage(active, screen, label) {
    const timeInput = screen.timeInput === true;
    return { title: "设置" + label, day: active.day, color: COLORS.accent, timeEditor: true, timeInput,
        fields: timeInput ? [{ key: "hour", label: "小时", max: 2, value: screen.hour ?? "" },
            { key: "minute", label: "分钟", max: 2, value: screen.minute ?? "" }] : undefined,
        extraActions: [...TIME_STEPS, timeInput ? "time-accept" : "time-input"],
        buttons: [["time-confirm", "确定时间"], ["time-cancel", "取消"]] };
}

function monthStart(day, offset = 0) {
    const date = new Date(day * DAY);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1) / DAY;
}

function rosterPage(ctx, active) {
    const { screen, roster } = ctx.state;
    const first = Math.max(active.day + 1, ctx.today);
    const last = first + ROSTER_DAYS - 1;
    const month = Math.min(monthStart(last), Math.max(monthStart(first), monthStart(screen.rosterMonth ?? first)));
    screen.rosterMonth = month;
    const end = monthStart(month, 1);
    const date = new Date(month * DAY);
    const year = date.getUTCFullYear();
    const draft = screen.rosterDraft;
    const draftDays = Object.keys(draft);
    const preview = { ...ctx, state: { ...ctx.state, roster: draft } };
    const next = describePlan(preview, nextWorkday(preview, active.day));
    const canClear = draftDays.some(day => Number(day) >= first && Number(day) <= last);
    const changed = draftDays.length !== Object.keys(roster).length || draftDays.some(day => draft[day] !== roster[day]);
    const atLimit = draftDays.length >= MAX_ROSTER_CHANGES;
    const cells = [];
    const extraActions = [];
    const offset = (date.getUTCDay() + 6) % 7;
    for (let day = month; day < end; day += 1) {
        const working = workday(ctx, day, true);
        const override = draft[day];
        const enabled = day >= first && day <= last && (!atLimit || override);
        const official = ctx.config.chinaCalendar && !ctx.config.exceptions[day] ? chinaDays[day] : null;
        const marker = override ? override === "work" ? "加班" : "请假"
            : official?.label || (next.day === day ? "上班" : working ? "" : "休");
        const command = enabled ? "roster-day-" + dateText(day).replaceAll("-", "") : null;
        cells.push({ slot: day - month + offset, number: day - month + 1, marker, working, override,
            next: day === next.day, command });
        if (command) extraActions.push(command);
    }
    const controls = { prev: month > monthStart(first), next: end <= last, clear: canClear, save: changed };
    for (const key of ["prev", "next", "clear", "save"]) {
        if (controls[key]) extraActions.push("roster-" + key);
    }
    extraActions.push("roster-cancel");
    return { title: "调整排班", day: active.day, buttons: [], extraActions,
        rosterCalendar: { first, last, cells, next, controls, atLimit, monthLabel: year + "年" + (date.getUTCMonth() + 1) + "月",
            uncovered: ctx.config.chinaCalendar && (year < 2026 || year > 2027) } };
}

function pageFor(ctx, active, phase, main) {
    const { screen } = ctx.state;
    if (screen.mode === "main") return main;
    if (screen.mode === "roster" && screen.rosterDraft && screen.day === active.day && !ctx.state.futureShift) {
        return rosterPage(ctx, active);
    }
    if (screen.mode === "rules") return rulesPage(ctx, active);
    if (screen.mode === "rule-edit" || screen.mode === "rule-delete" || screen.mode === "rule-time") {
        const valid = screen.ruleDraft && screen.ruleIndex !== null && (screen.ruleIndex < 0
            ? ctx.state.lateRules.length < MAX_LATE_RULES : screen.ruleIndex < ctx.state.lateRules.length);
        if (!ctx.config.late.enabled || !valid || (screen.mode === "rule-delete" && screen.ruleIndex < 0)) {
            returnToRules(ctx, active.day);
            return rulesPage(ctx, active);
        }
        if (screen.mode === "rule-edit") return ruleEditorPage(ctx, active);
        if (screen.mode === "rule-time") {
            const field = RULE_TIMES.find(([key]) => key === screen.timeField);
            if (!field || (screen.timeField === "end" && screen.ruleDraft.mode !== "fixed")) {
                screen.mode = "rule-edit";
                return ruleEditorPage(ctx, active);
            }
            return ruleTimePage(active, screen, field[1]);
        }
        return { title: "删除第" + (screen.ruleIndex + 1) + "条规则？", day: active.day, color: COLORS.orange,
            detail: "删除后重新计算未开始的班次", buttons: [["rule-confirm-delete", "确认删除"], ["rule-edit-back", "返回"]] };
    }
    if (screen.mode === "adjust" && phase.kind === "down-wait" && active.day === screen.day) {
        // Keep the field's initial value stable so v0.6.77 can keep an edited draft.
        screen.delay ??= Math.max(2, Math.min(360, Math.ceil((phase.window.due - ctx.now) / MINUTE)));
        return { title: "调整下次提醒", day: active.day, color: COLORS.accent,
            hero: main.hero, until: main.until, detail: main.detail,
            formLine: "从保存时重新倒计时  ·  2–360 分钟", note: "输入 2 至 360 分钟", compactNote: "",
            fields: [{ key: "delay", label: "分钟", max: 3, value: String(screen.delay) }],
            buttons: [["save-delay", "保存提醒"], ["home", "返回"]] };
    }
    ctx.state.screen = { mode: "main", day: null };
    return main;
}

function pageToken(ctx, active, phase, page) {
    // The host also checks the last visible output. These guards protect persisted state
    // when the clock, roster or phase advances between rendering and handling a click.
    const { screen } = ctx.state;
    const signature = JSON.stringify([ACTION_TOKEN_VERSION, ctx.today, active.day, phase.kind, active.schedule, ctx.state.manual,
        phase.window?.round, screen.mode, screen.page || 0, screen.ruleIndex, screen.ruleDraft?.day, screen.ruleDraft?.mode,
        screen.timeField, screen.timeInput === true,
        ctx.config.late.enabled, ctx.config.chinaCalendar, page.day, page.buttons, page.extraActions,
        screen.rosterMonth, page.rosterCalendar?.cells.map(cell => [cell.working, cell.override])]);
    let hash = 0;
    for (let index = 0; index < signature.length; index += 1) {
        hash = Math.imul(31, hash) + signature.charCodeAt(index) | 0;
    }
    return "-" + ctx.state.revision.toString(36) + "-" + (hash >>> 0).toString(36);
}

function setScreen(ctx, mode, day = null) {
    ctx.state.screen = { mode, day };
}

function returnToRules(ctx, day, page = ctx.state.screen.page || 0) {
    setScreen(ctx, "rules", day);
    const lastPage = Math.max(0, Math.ceil(ctx.state.lateRules.length / RULES_PER_PAGE) - 1);
    ctx.state.screen.page = Math.min(page, lastPage);
}

function beginRuleEdit(ctx, day, index) {
    const page = ctx.state.screen.page || 0;
    setScreen(ctx, "rule-edit", day);
    const { screen } = ctx.state;
    screen.page = page;
    screen.ruleIndex = index;
    screen.ruleDraft = index < 0 ? { day: "same", threshold: "", start: "", mode: "keep", end: minuteText(ctx.config.shift.end) }
        : { ...ctx.state.lateRules[index] };
}

function returnFromTime(screen) {
    screen.mode = "rule-edit";
    delete screen.timeField;
    delete screen.hour;
    delete screen.minute;
    delete screen.timeInput;
}

function scheduleDelay(ctx, record, kind, minutes) {
    const due = ctx.now + minutes * MINUTE;
    if (kind !== "up-snooze" && due >= handoff(ctx, record.day)) return "这次提醒会超过交接时间，请缩短间隔";
    if (kind === "up-snooze") {
        if (!canRemindUp(ctx, record.day, record.schedule, due)) return "已接近上班提醒截止，仍可手动确认";
        record.upWindow = newWindow(ctx, kind, due);
    } else {
        record.downWindow = newWindow(ctx, kind, due, kind === "check-snooze" ? 1 : 3);
    }
    return null;
}

function applyAction(ctx, active, phase, page, command, form) {
    const record = active.record;
    const { screen } = ctx.state;
    if (command.startsWith("roster-day-")) {
        const digits = command.slice(11);
        const day = calendarDay(digits.slice(0, 4) + "-" + digits.slice(4, 6) + "-" + digits.slice(6));
        const draft = screen.rosterDraft;
        if (draft[day]) delete draft[day];
        else draft[day] = workday(ctx, day, true) ? "rest" : "work";
        return null;
    }
    if (command.startsWith("rule-edit-") && command !== "rule-edit-back") {
        beginRuleEdit(ctx, page.day, Number(command.slice(10)));
        return null;
    }
    if (command.startsWith("rule-day-") || command.startsWith("rule-mode-")) {
        if (command.startsWith("rule-day-")) screen.ruleDraft.day = command.slice(9);
        else screen.ruleDraft.mode = command.slice(10);
        return null;
    }
    if (command.startsWith("time-open-")) {
        const key = command.slice(10);
        const time = clockMinute(screen.ruleDraft[key]);
        screen.mode = "rule-time";
        screen.timeField = key;
        screen.timeInput = false;
        screen.hour = time === null ? "" : twoDigits(Math.floor(time / 60));
        screen.minute = time === null ? "" : twoDigits(time % 60);
        return null;
    }
    if (TIME_STEPS.includes(command)) {
        const isHour = command.startsWith("time-hour-");
        const step = command.endsWith("-up") ? 1 : -1;
        const typedHour = form.hour ?? screen.hour;
        const typedMinute = form.minute ?? screen.minute;
        const hour = timePartText(typedHour);
        const minute = timePartText(typedMinute);
        const hours = timePart(hour, 24);
        const minutes = timePart(minute, 60);
        if ((typedHour && hours === null) || (typedMinute && minutes === null)) return "请输入 0–23 小时和 0–59 分钟";
        const entered = isHour ? hours : minutes;
        const limit = isHour ? 24 : 60;
        const adjusted = twoDigits(((entered ?? 0) + step + limit) % limit);
        screen.hour = isHour ? adjusted : hour;
        screen.minute = isHour ? minute : adjusted;
        return null;
    }
    switch (command) {
    case "roster":
        ctx.state.screen = { mode: "roster", day: active.day, rosterMonth: monthStart(Math.max(active.day + 1, ctx.today)),
            rosterDraft: { ...ctx.state.roster } };
        break;
    case "roster-prev":
    case "roster-next":
        screen.rosterMonth = monthStart(screen.rosterMonth, command === "roster-prev" ? -1 : 1);
        break;
    case "roster-clear": {
        const { first, last } = page.rosterCalendar;
        for (const day of Object.keys(screen.rosterDraft)) {
            if (Number(day) >= first && Number(day) <= last) delete screen.rosterDraft[day];
        }
        break;
    }
    case "roster-save": {
        const { first, last } = page.rosterCalendar;
        const roster = ctx.state.roster;
        for (let day = first; day <= last; day += 1) {
            const change = screen.rosterDraft[day];
            if (change) roster[day] = change;
            else delete roster[day];
        }
        setScreen(ctx, "main");
        break;
    }
    case "roster-cancel":
        setScreen(ctx, "main");
        break;
    case "home":
        setScreen(ctx, "main");
        break;
    case "adjust":
    case "rules":
        setScreen(ctx, command, page.day);
        break;
    case "rules-prev":
    case "rules-next":
        screen.page += command === "rules-next" ? 1 : -1;
        break;
    case "rules-back": {
        setScreen(ctx, "main");
        break;
    }
    case "rule-add":
        beginRuleEdit(ctx, page.day, -1);
        break;
    case "rule-cancel":
        returnToRules(ctx, page.day);
        break;
    case "rule-delete":
        screen.mode = "rule-delete";
        break;
    case "rule-edit-back":
        screen.mode = "rule-edit";
        break;
    case "rule-confirm-delete":
        ctx.state.lateRules.splice(screen.ruleIndex, 1);
        returnToRules(ctx, page.day);
        break;
    case "rule-save": {
        const draft = screen.ruleDraft;
        const threshold = clockMinute(draft.threshold.trim());
        const start = clockMinute(draft.start.trim());
        const end = clockMinute(draft.end.trim());
        if (threshold === null) return "请先设置下班时间";
        if (start === null) return "请先设置最晚到岗时间";
        if (!RULE_MODES.some(([mode]) => mode === draft.mode)) return "请选择下班提醒方式";
        if (draft.mode === "fixed" && end === null) return "请先设置提醒时间";
        const plan = latePlan(ctx.config.shift, start, draft.mode, end);
        const { issue } = describeLateRule(ctx.config.shift, 1, draft.day, threshold, plan);
        if (issue) return issue;
        const index = screen.ruleIndex < 0 ? ctx.state.lateRules.length : screen.ruleIndex;
        ctx.state.lateRules[index] = { day: draft.day, threshold: minuteText(threshold),
            start: minuteText(start), mode: draft.mode, end: minuteText(end ?? ctx.config.shift.end) };
        returnToRules(ctx, page.day, Math.floor(index / RULES_PER_PAGE));
        break;
    }
    case "time-accept":
    case "time-confirm": {
        const hour = timePart(timePartText(form.hour ?? screen.hour), 24);
        const minute = timePart(timePartText(form.minute ?? screen.minute), 60);
        if (hour === null || minute === null) return "请输入 0–23 小时和 0–59 分钟";
        if (screen.timeInput) {
            screen.hour = twoDigits(hour);
            screen.minute = twoDigits(minute);
            screen.timeInput = false;
        } else {
            screen.ruleDraft[screen.timeField] = minuteText(hour * 60 + minute);
            returnFromTime(screen);
        }
        break;
    }
    case "time-input":
        screen.timeInput = true;
        break;
    case "time-cancel":
        returnFromTime(screen);
        break;
    case "in": {
        const shift = ensureRecord(ctx, active.day, active.schedule);
        if (shift.paused) {
            shift.paused = false;
            shift.schedule = active.schedule;
        }
        shift.upAt = ctx.now;
        if (!record && ctx.now < firstReminder(ctx, active.day, active.schedule)) shift.earlyIn = true;
        else ctx.state.basis = null;
        break;
    }
    case "out":
        if (!record?.upAt) return "请先确认上班";
        if (ctx.now < record.upAt) return "系统时间早于上班确认，请先核对时钟";
        record.down = { at: ctx.now, offset: ctx.offset };
        delete record.earlyIn;
        ctx.state.basis = null;
        break;
    case "undo-out": {
        record.down = null;
        const end = clockAt(record.day, record.schedule.end, ctx.offset);
        if (!record.upAt) {
            record.downWindow = ctx.now >= end ? newWindow(ctx, "check", ctx.now, 1) : null;
            setScreen(ctx, "main");
            break;
        }
        const prior = record.downWindow || (ctx.now >= end ? newWindow(ctx, "down", end) : null);
        record.downWindow = reopenWindow(ctx, prior);
        setScreen(ctx, "main");
        break;
    }
    case "undo-in":
        if (!record?.upAt || record.downWindow || record.down) return "当前已进入下班提醒";
        if (record.earlyIn) {
            ctx.state.shift = null;
            setScreen(ctx, "main");
            break;
        }
        record.upAt = null;
        if (phase.kind !== "down-wait" && canRemindUp(ctx, record.day, record.schedule, ctx.now)) {
            const first = firstReminder(ctx, record.day, record.schedule);
            const due = ctx.now >= first ? ctx.now + ctx.config.repeat * MINUTE : first;
            record.upWindow ||= newWindow(ctx, "up", due);
            record.upWindow.due = Math.max(record.upWindow.due, due);
        }
        setScreen(ctx, "main");
        break;
    case "work-day":
    case "undo-day":
        ctx.state.manual = command === "undo-day" ? null : { day: ctx.today, kind: "work" };
        setScreen(ctx, "main");
        break;
    case "overtime":
        if (!record?.upAt) return "请先确认上班";
        return scheduleDelay(ctx, record, "overtime", ctx.config.overtime);
    case "snooze":
        if (phase.kind === "up") return scheduleDelay(ctx, record, "up-snooze", ctx.config.snooze);
        if (phase.kind === "check") return scheduleDelay(ctx, record, "check-snooze", ctx.config.snooze);
        if (!record?.upAt) return "请先确认上班";
        return scheduleDelay(ctx, record, "down-snooze", ctx.config.snooze);
    case "check-ack":
        record.checkAck = true;
        record.downWindow = null;
        break;
    case "check-cancel":
        // Returning to the reminder is not another notification attempt.
        record.downWindow.kind = "check";
        record.downWindow.count = record.downWindow.limit;
        break;
    case "save-delay": {
        if (!record?.upAt) return "请先确认上班";
        const delay = settingNumber(form.delay, null, 2, 360);
        const message = delay === null ? "请输入 2 至 360 的整数" : scheduleDelay(ctx, record, phase.window.kind, delay);
        if (message) return message;
        setScreen(ctx, "main");
        break;
    }
    }
    return null;
}

function caption(value, x, y, size, fill = COLORS.text, width = 336, align = "left") {
    return { text: value, at: [x, y], size, fill, max_width: width, lines: 1, align };
}

function contextAction(page, main) {
    return page === main && page.next ? "rules" : null;
}

function rosterButton(nodes, rect, label, actionId, primary = false) {
    const [x, y, width, height] = rect;
    nodes.push({ rect, r: 8, fill: actionId && primary ? COLORS.accent : COLORS.track,
        ...(actionId ? { hit: { action: actionId }, hover: { opacity: 0.85 } } : {}) });
    nodes.push(caption(label, x + width / 2, y + height / 2 + 4, 13,
        actionId ? primary ? "#071323" : COLORS.text : COLORS.muted, width - 10, "center"));
}

function makeRosterCanvas(page, message, compact, token) {
    const { cells, next, controls, monthLabel, uncovered, atLimit } = page.rosterCalendar;
    const nodes = [
        { ...caption(page.title, 24, 25, 18), weight: 650 },
        { ...caption(monthLabel, 193.5, 53, 15, COLORS.text, 170, "center"), weight: 600 }
    ];
    rosterButton(nodes, [269, 7, 102, 25], "恢复默认", controls.clear ? "roster-clear" + token : null);
    rosterButton(nodes, [16, 34, 43, 22], "‹", controls.prev ? "roster-prev" + token : null);
    rosterButton(nodes, [328, 34, 43, 22], "›", controls.next ? "roster-next" + token : null);
    const top = 78;
    const step = compact ? 34 : 27;
    const cellHeight = compact ? 31 : 25;
    const lastRow = Math.floor(cells[cells.length - 1].slot / 7);
    const rowStep = compact ? step : 5 * step / lastRow;
    for (let column = 0; column < 7; column += 1) {
        nodes.push(caption("一二三四五六日"[column], 40.5 + column * 51, 71, 12, COLORS.muted, 36, "center"));
    }
    for (const cell of cells) {
        const x = 17 + cell.slot % 7 * 51;
        const y = top + Math.floor(cell.slot / 7) * rowStep;
        const fill = cell.override === "rest" ? "#316EE0" : cell.override === "work" ? "#F1A34B"
            : cell.working ? COLORS.card : COLORS.track;
        const ink = cell.override === "work" ? "#23160A" : cell.override ? "#FFFFFF"
            : cell.command && cell.working ? COLORS.text : COLORS.muted;
        nodes.push({ rect: [x, y, 47, cellHeight], r: 6, fill,
            ...(cell.next ? { stroke: COLORS.accent, width: 1 } : {}),
            ...(cell.command ? { hit: { action: cell.command + token }, hover: { opacity: 0.84 } } : {}) });
        const center = x + 23.5;
        nodes.push(caption(String(cell.number), center, y + (compact ? 15 : 12), compact ? 15 : 13, ink, 39, "center"));
        if (cell.marker) nodes.push(caption(cell.marker, center, y + (compact ? 26 : 22), compact ? 10 : 9,
            cell.override ? ink : cell.next ? COLORS.accent : cell.marker === "补班" ? "#F8AD59" : COLORS.muted, 43, "center"));
    }
    const note = message || (atLimit ? "已达调整上限，改回日期后可继续添加"
        : uncovered ? "本年无内置节假日，按每周排班显示" : "");
    const save = controls.save ? "roster-save" + token : null;
    if (compact) {
        const footer = top + lastRow * step + cellHeight + 6;
        nodes.push({ rect: [16, footer, 355, 28], r: 8, fill: COLORS.card });
        nodes.push({ ...caption("下次工作 · " + next.date, 27, footer + 19, 15, COLORS.text, 216), weight: 700 });
        if (next.start) nodes.push(caption(next.start + " 到岗", 358, footer + 19, 13, COLORS.muted, 100, "right"));
        rosterButton(nodes, [16, footer + 34, 174, 27], "取消", "roster-cancel" + token);
        rosterButton(nodes, [197, footer + 34, 174, 27], "保存排班", save, true);
        if (note) nodes.push(caption(note, 24, footer + 70, 10, message ? COLORS.orange : COLORS.muted));
        return { height: footer + 75, nodes };
    }
    // The old host needs the same safe exit targets in every month.
    const footer = top + 5 * step + cellHeight + 5;
    nodes.push({ rect: [16, footer, 183, 33], r: 8, fill: COLORS.card });
    nodes.push({ ...caption("下次工作 · " + next.date, 27, footer + 13, 11, COLORS.muted, 161), weight: 600 });
    if (next.start) nodes.push(caption(next.start + " 到岗", 27, footer + 27, 12, COLORS.text, 161));
    // Both release edges must still fit inside the 271-point legacy main canvas.
    rosterButton(nodes, [207, footer, 76, 28], "取消", "roster-cancel" + token);
    rosterButton(nodes, [291, footer, 80, 28], "保存排班", save, true);
    if (note) nodes.push(caption(note, 24, footer + 43, 10, message ? COLORS.orange : COLORS.muted));
    return { height: footer + 49, nodes };
}

function makeCanvas(ctx, page, message, compact, cardActionId, token) {
    const nodes = [];
    const binds = {};
    const note = message || (compact ? page.compactNote ?? page.note : page.note);
    const warnings = [...ctx.config.warnings, ...(ctx.config.late.warning ? [ctx.config.late.warning] : [])];
    const footer = ctx.supportsShrink
        ? [note, ...(compact && page.rules ? [] : warnings)].filter(Boolean)
        : [note, ...warnings];
    const controls = page.buttons;
    const layout = CANVAS_LAYOUT;
    const footerHeight = footer.length * layout.footerLine;
    const inlineHero = (compact || page.formLine) && Boolean(page.hero);
    const timeRowsTop = compact ? 92 : 78;
    const timeRowHeight = 34;
    const timeRowStep = timeRowHeight + 8;
    const cardsTop = 55;
    const cardHeight = 62;
    const cardGap = 10;
    const cardsBottom = page.rules?.length
        ? cardsTop + page.rules.length * (cardHeight + cardGap) - cardGap : 0;
    const contextTop = page.done ? 47 : compact ? 56 : layout.contextTop;
    const contextHeight = page.done ? 88 : 57;
    let height;
    let buttonTop;
    let footerTop;
    if (compact) {
        let contentEnd = page.formLine ? 110 : 51;
        if (page.ruleEditor) contentEnd = timeRowsTop + (page.timeRows.length - 1) * timeRowStep + timeRowHeight;
        if (page.timeEditor) contentEnd = 127;
        if (page.next) contentEnd = contextTop + contextHeight;
        if (cardsBottom) contentEnd = cardsBottom;
        footerTop = contentEnd + (page.ruleEditor || cardsBottom ? 6 : 2);
        buttonTop = footerTop + footerHeight + 5;
        height = controls.length ? buttonTop + layout.button + 8 : footerTop + footerHeight + 6;
    } else if (ctx.supportsShrink) {
        footerTop = contextTop + contextHeight + 12;
        buttonTop = footerTop + footerHeight + layout.footerGap;
        height = buttonTop + (controls.length ? layout.button + layout.buttonBottom : 0);
    } else {
        // Legacy hosts close on pointer exit. Keep the same height as the main page.
        height = layout.legacyFooterTop + footerHeight +
            layout.button + layout.buttonBottom + layout.footerGap;
        buttonTop = height - layout.buttonBottom - layout.button;
        footerTop = buttonTop - layout.footerGap - footerHeight;
    }

    nodes.push({ circle: [24, 20, 3.5], fill: page.color });
    nodes.push({ ...caption(page.title, 36, 25, page.done ? 18 : 15, COLORS.text,
        inlineHero || page.ruleEditor || page.timeEditor || page.rosterShortcut ? 192 : 323),
        weight: page.done ? 700 : 650 });
    if (page.rosterShortcut) {
        nodes.push({ rect: [253, 6, 118, 28], r: 8, fill: COLORS.track, hit: { action: "roster" + token }, hover: { fill: COLORS.card } });
        nodes.push({ path: "M 275 15 H 287 V 27 H 275 Z M 275 19 H 287 M 278 13 V 17 M 284 13 V 17 M 278 23 H 280 M 282 23 H 284",
            stroke: COLORS.accent, width: 1.15, cap: "round" });
        nodes.push(caption("调整排班", 297, 25, 13, COLORS.text, 70));
    }
    if (page.ruleEditor) {
        const segmentTop = compact ? 55 : 42;
        nodes.push(caption("点击时间项进行设置", 358, 24, 12, COLORS.muted, 150, "right"));
        nodes.push({ rect: [161.5, segmentTop - 14, 1, 38], r: 0, fill: COLORS.track });
        for (const [name, label, choices, x, breadth] of [
            ["day", "何时下班", RULE_DAYS, 16, 136], ["mode", "下班提醒", RULE_MODES, 172, 199]
        ]) {
            nodes.push(caption(label, x, compact ? 48 : 38, compact ? 12 : 10, COLORS.muted, breadth));
            const width = (breadth - (choices.length - 1) * 4) / choices.length;
            choices.forEach(([key, label], index) => {
                const left = x + index * (width + 4);
                const chosen = page.ruleEditor[name] === key;
                nodes.push({ rect: [left, segmentTop, width, 22], r: 6, fill: chosen ? COLORS.card : COLORS.track,
                    ...(chosen ? { stroke: COLORS.accent, width: 1.25 } : {}),
                    hit: { action: "rule-" + name + "-" + key + token },
                    hover: { fill: COLORS.card } });
                nodes.push(caption(label, left + width / 2, segmentTop + 15, 11, COLORS.text, width - 10, "center"));
            });
        }
        for (const [index, [key, label]] of page.timeRows.entries()) {
            const time = page.ruleEditor[key];
            const y = timeRowsTop + index * timeRowStep;
            nodes.push({ rect: [16, y, 355, timeRowHeight], r: 8, fill: COLORS.card,
                hit: { action: "time-open-" + key + token }, hover: { fill: COLORS.track } });
            const baseline = y + 22;
            nodes.push(caption(label, 34, baseline, 12, COLORS.text, 160));
            if (time) {
                nodes.push(caption(time + "  ›", 353, baseline, 12, COLORS.text, 100, "right"));
            } else {
                nodes.push({ rect: [270, y + 6, 64, 22], r: 6, fill: COLORS.track });
                nodes.push(caption("未设置", 302, baseline, 12, COLORS.muted, 52, "center"));
                nodes.push(caption("›", 353, baseline, 12, COLORS.muted, 18, "right"));
            }
        }
    } else if (page.timeEditor) {
        const { hour, minute } = ctx.state.screen;
        if (page.timeInput) {
            nodes.push(caption("输入小时和分钟，点确定或两侧空白", 24, 42, 12, COLORS.muted));
            // These regions accept input without overlapping either native field or a control.
            for (const x of [16, 259]) nodes.push({ rect: [x, 52, 112, 77],
                hit: { action: "time-accept" + token } });
        } else {
            nodes.push(caption("点数字可键入，也可用三角微调", 24, 42, 12, COLORS.muted));
            nodes.push({ rect: [141, 74, 105, 30], r: 7, fill: COLORS.track,
                hit: { action: "time-input" + token }, hover: { fill: COLORS.card } });
        }
        nodes.push(caption(":", 193.5, 94, 18, COLORS.text, 20, "center"));
        for (const [part, center, value] of [["hour", 165, hour], ["minute", 222, minute]]) {
            if (page.timeInput) {
                // The input extends right for the native editor's minimum width.
                nodes.push({ rect: [center - 11, 74, 22, 30], r: 7, fill: COLORS.track });
            } else if (value) {
                nodes.push({ ...caption(value, center, 97, 23, COLORS.text, 46, "center"), weight: 650 });
            } else {
                nodes.push(caption("00", center, 97, 21, COLORS.muted, 36, "center"));
            }
            for (const [direction, y, up] of [["up", 51, true], ["down", 109, false]]) {
                nodes.push({ rect: [center - 16, y, 32, 18], r: 5, fill: COLORS.track,
                    hit: { action: "time-" + part + "-" + direction + token }, hover: { fill: COLORS.card } });
                const tip = y + (up ? 6 : 12);
                const base = y + (up ? 12 : 6);
                nodes.push({ path: "M " + center + " " + tip + " L " + (center - 4) + " " + base +
                    " L " + (center + 4) + " " + base + " Z", fill: COLORS.muted });
            }
        }
    } else if (page.hero) {
        if (page.until > ctx.now) binds.remaining = { countdown: { target_at: Math.ceil(page.until / 1000), format: "HH:mm:ss" } };
        const hero = inlineHero ? caption(page.hero, 358, 28, 21, COLORS.text, 125, "right")
            : caption(page.hero, 23, 71, 35);
        nodes.push({ ...hero, weight: 700 });
        nodes.push(caption(page.detail, 24, inlineHero ? 47 : 96, 13, COLORS.muted));
        if (page.formLine) {
            nodes.push(caption(page.formLine, 24, 64, 12, COLORS.muted));
            nodes.push({ rect: [139, 80, 70, 30], r: 8, fill: COLORS.card });
            nodes.push(caption("分钟", 218, 100, 14, COLORS.muted, 72));
        }
    } else if (!page.done) {
        nodes.push(caption(page.detail, 24, 48, 13, COLORS.muted));
    }
    if (page.ruleView) {
        const { enabled, matched, canAdd, previewing } = page.ruleView;
        if (canAdd) {
            nodes.push({ rect: [254, 8, 117, 24], r: 7, fill: COLORS.track,
                hit: { action: "rule-add" + token }, hover: { fill: COLORS.card } });
            nodes.push(caption("＋ 添加规则", 312.5, 25, 12, COLORS.text, 102, "center"));
        }
        for (const [index, rule] of page.rules.entries()) {
            const y = cardsTop + index * (cardHeight + cardGap);
            const label = "第" + rule.number + "条";
            const state = rule.issue ? "请检查" : !enabled ? "关闭" : matched === rule.number ? (previewing ? "预计适用" : "用于次日")
                : rule.shadowed ? "同刻后条优先" : null;
            const when = rule.minute === null ? "下班时间待填写" :
                (rule.next ? "次日 " : "当晚 ") + minuteText(rule.minute) + " 起下班";
            const outcome = rule.issue || "次日 " + minuteText(rule.plan.start) + " 到岗" +
                (rule.mode === "keep" ? "" : " · " + minuteText(rule.plan.end) + " 提醒");
            const card = { rect: [16, y, 355, cardHeight], r: 9, fill: enabled ? COLORS.card : COLORS.track };
            if (enabled) {
                card.hit = { action: "rule-edit-" + (rule.number - 1) + token };
                card.hover = { fill: COLORS.track };
            }
            nodes.push(card);
            const ink = enabled ? COLORS.text : COLORS.muted;
            nodes.push({ ...caption(when, 34, y + 24, 14, ink, 205), weight: 650 });
            nodes.push(caption(state ? label + " · " + state : label, 353, y + 24, 11, COLORS.muted, 110, "right"));
            nodes.push(caption(outcome, 34, y + 45, 12, enabled && rule.issue ? COLORS.text : COLORS.muted, enabled ? 248 : 319));
            if (enabled) nodes.push(caption("编辑 ›", 353, y + 45, 12, COLORS.accent, 66, "right"));
        }
    }
    if (page.next) {
        const y = contextTop;
        const firstLine = y + 24;
        const card = { rect: [16, y, 355, contextHeight], r: 10, fill: COLORS.card };
        if (cardActionId) {
            card.hit = { action: cardActionId };
            card.hover = { fill: COLORS.track, ...(page.done ? {} : { hint: "查看晚到规则" }) };
        }
        nodes.push(card);
        if (page.done) {
            nodes.push(caption("下次工作", 34, firstLine, 11, COLORS.muted, 52));
            nodes.push({ ...caption(page.next.date, 92, firstLine, 14, COLORS.text, 169), weight: 630 });
            if (cardActionId) nodes.push(caption("晚到规则 ›", 353, firstLine, 12, COLORS.accent, 76, "right"));
            if (page.next.start) {
                nodes.push({ ...caption(page.next.start, 34, y + 69, 33, COLORS.text, 115), weight: 700 });
                nodes.push(caption("到岗", 150, y + 69, 14, COLORS.muted, 72));
                if (page.next.source) nodes.push(caption(page.next.source, 353, y + 69, 11, COLORS.muted, 100, "right"));
            } else {
                nodes.push(caption(page.next.times, 34, y + 67, 14, COLORS.muted, 319));
            }
        } else {
            nodes.push({ ...caption("下次工作  " + page.next.date, 34, firstLine, 13, COLORS.text, 230), weight: 630 });
            if (cardActionId) nodes.push(caption("晚到规则 ›", 353, firstLine, 12, COLORS.accent, 82, "right"));
            nodes.push(caption(page.next.times, 34, y + 44, 12, COLORS.muted, 252));
            if (page.next.source) nodes.push(caption(page.next.source, 353, y + 44, 11, COLORS.text, 65, "right"));
        }
    }
    for (const [index, detail] of footer.entries()) {
        if (!detail) continue;
        const important = detail !== page.note;
        nodes.push({ ...caption(detail, 24, footerTop + index * layout.footerLine + 12, 12, important ? COLORS.text : COLORS.muted),
            weight: important ? 650 : 400 });
    }
    if (controls.length) {
        const centered = page.timeEditor || page.formLine;
        const width = centered ? 106 : (355 - (controls.length - 1) * 7) / controls.length;
        controls.forEach(([command, label], index) => {
            const x = centered ? 76 + index * 129 : 16 + index * (width + 7);
            const primary = !page.ruleView && index === 0 && !command.startsWith("undo");
            const showHint = !page.ruleView && !centered && !(page.done && command === "undo-out");
            nodes.push({
                rect: [x, buttonTop, width, layout.button], r: 9, fill: primary ? COLORS.card : COLORS.track,
                ...(primary ? { stroke: COLORS.accent, width: 1.25 } : {}),
                hit: { action: command + token },
                hover: { fill: primary ? COLORS.track : COLORS.card, ...(showHint ? { hint: label } : {}) }
            });
            const center = x + width / 2;
            if (command === "undo-out") {
                nodes.push({ group: [{ path: "M 4.5 8 C 8.5 8 11 8 15 8 C 15 8 20 8 20 12.7059 C 20 18 15 18 15 18 C 11.5714 18 9.71429 18 6.28571 18 M 7.5 11.5 C 6.13317 10.1332 5.36683 9.36683 4 8 C 5.36683 6.63317 6.13317 5.86683 7.5 4.5",
                    stroke: COLORS.text, width: 1, cap: "round" }], translate: [center - 37, buttonTop + 10], scale: 0.67 });
            }
            nodes.push(caption(label, center + (command === "undo-out" ? 9 : 0), buttonTop + 23,
                13, COLORS.text, width - 14, "center"));
        });
    }
    return { height, nodes, binds };
}

function makePinned(input, ctx, page, record) {
    const worked = ctx.config.workPin && record?.upAt && !record.down && ctx.now >= record.upAt
        ? minuteText(Math.floor((ctx.now - record.upAt) / MINUTE)) : null;
    if (!page.pin && !worked) return undefined;
    const clock = page.pinClock && page.until > ctx.now;
    const combined = Boolean(worked && page.pin);
    const width = combined ? (clock ? 156 : 144) : worked ? 91 : clock ? 139 : 98;
    const binds = clock ? { remaining: { countdown: { target_at: Math.ceil(page.until / 1000), format: "HH:mm:ss" } } } : {};
    const alert = clock ? (page.side === "加班" ? "加班 {remaining}" : "稍后 {remaining}") : page.pin;
    const workedText = "已工作 " + worked;
    const nodes = worked ? [
        { circle: [6, 11, 2.4], fill: page.color },
        caption(combined ? alert + " · " + workedText : workedText, 12, 15,
            combined ? 10 : 11, COLORS.text, width - 16)
    ] : [
        { circle: [10, 11, 2.5], fill: page.color },
        caption(page.pin, 17, 15, 12, COLORS.text, 68),
        ...(clock ? [caption("{remaining}", width - 7, 15, 11, COLORS.text, 53, "right")] : [])
    ];
    const pinned = {
        canvas: { width, height: 22, binds, nodes }
    };
    if (input.supports_pinned_primary === true) pinned.primary = { view: "shift" };
    if (input.supports_pinned_side_canvas === true) {
        const tall = Boolean(worked && input.pinned_canvas_max_height >= 28);
        pinned.side_canvas = { width: 32, height: tall ? 28 : 22, nodes: tall ? [
            { ...caption(page.pin ? page.side : "已工作", 16, 10, 9, COLORS.text, 30, "center"), weight: 650 },
            caption((page.pin ? "工" : "") + worked, 16, 24, 8, COLORS.text, 30, "center")
        ] : worked && !page.pin ? [
            caption("工" + worked, 16, 15, 8, COLORS.text, 30, "center")
        ] : [
            { circle: [4, 11, 2], fill: page.color },
            { ...caption(page.side, 18, 15, 11, COLORS.text, 26, "center"), weight: 650 }
        ] };
    }
    return pinned;
}

function refresh(input) {
    const now = validTime(input.now) ? input.now : Date.now();
    const offset = integer(input.tz?.offset_minutes, -840, 840) ? input.tz.offset_minutes : 0;
    const values = input.settings || {};
    const times = {
        start: clockMinute(values.start), end: clockMinute(values.end),
        lunchStart: clockMinute(values.lunch_start), lunchEnd: clockMinute(values.lunch_end)
    };
    const config = normalizeSettings(values, times);
    const ctx = { now, offset, today: wallDay(now, offset), config, supportsShrink: input.supports_status_shrink_hover === true };
    ctx.state = readStorage(input.storage, ctx);
    const lateEnabled = values.late_enabled === "true" || values.late_enabled === true;
    config.late = lateOptions(lateEnabled, ctx.state.lateRules, config.shift);
    if (ctx.state.lastRuleSwitch !== null && ctx.state.lastRuleSwitch !== lateEnabled) ctx.state.revision += 1;
    let active = reconcile(ctx);
    let phase = phaseFor(ctx, active);
    let message = null;
    let rejectedForm = false;
    if (input.action) {
        const current = mainPage(ctx, active, phase);
        const page = pageFor(ctx, active, phase, current);
        let selected;
        const token = pageToken(ctx, active, phase, page);
        const cardCommand = contextAction(page, current);
        if (cardCommand && cardCommand + token === input.action.id) {
            selected = cardCommand;
        } else {
            for (const [command] of page.buttons) {
                if (command + token === input.action.id) {
                    selected = command;
                    break;
                }
            }
            if (!selected && page.extraActions) {
                for (const command of page.extraActions) {
                    if (command + token === input.action.id) {
                        selected = command;
                        break;
                    }
                }
            }
        }
        if (selected) {
            // The host wraps the form in a proxy. Read submitted fields at this level.
            const submitted = input.action.form || {};
            const timeForm = selected === "time-confirm" || selected === "time-accept" || TIME_STEPS.includes(selected);
            const form = selected === "save-delay" ? { delay: submitted.delay }
                    : timeForm ? { hour: submitted.hour, minute: submitted.minute } : {};
            message = applyAction(ctx, active, phase, page, selected, form);
            rejectedForm = message !== null && (timeForm || selected === "save-delay" || selected === "rule-save");
            if (message === null) {
                ctx.state.revision += 1;
                if (selected === "rule-save" || selected === "rule-confirm-delete") {
                    config.late = lateOptions(lateEnabled, ctx.state.lateRules, config.shift);
                }
            }
        } else {
            message = "班次状态已更新，请按当前页面操作";
        }
        active = reconcile(ctx);
        phase = phaseFor(ctx, active);
    }
    const notice = rejectedForm ? undefined : reminder(ctx, active, phase);
    phase = phaseFor(ctx, active);
    const main = mainPage(ctx, active, phase);
    const page = pageFor(ctx, active, phase, main);
    const token = pageToken(ctx, active, phase, page);
    const cardCommand = contextAction(page, main);
    const cardActionId = cardCommand ? cardCommand + token : null;
    const compact = ctx.supportsShrink && (page !== main || phase.kind === "check-ack");
    const status = { state: rejectedForm ? "error" : page.state || "idle", label: page.title };
    if (page.detail) status.summary = page.detail;
    if (page.fields) status.fields = page.fields;
    return {
        status,
        canvas: page.rosterCalendar ? makeRosterCanvas(page, message, ctx.supportsShrink, token)
            : makeCanvas(ctx, page, message, compact, cardActionId, token),
        pinned: makePinned(input, ctx, main, active.record),
        notice,
        storage: saveStorage(ctx)
    };
}

const action = refresh;

/*
MIT License

Copyright (c) 2026 KZDS-QIU

Iconoir Undo icon (adapted for the island canvas)
https://github.com/iconoir-icons/iconoir/blob/main/icons/regular/undo.svg
Copyright (c) 2021 Luca Burgio

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
