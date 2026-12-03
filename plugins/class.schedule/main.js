const WEEK_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const DAY_CHARS = "一二三四五六日";
const PLACE_COLOR = "#F0A65A";

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function parseClock(text) {
    const matched = /^(\d{1,2})\s*:\s*(\d{2})$/.exec(String(text || "").trim());
    if (!matched) return -1;
    const hour = Number(matched[1]);
    const minute = Number(matched[2]);
    if (hour > 23 || minute > 59) return -1;
    return hour * 60 + minute;
}

function clockText(minutes) {
    return pad2(Math.floor(minutes / 60)) + ":" + pad2(minutes % 60);
}

function inWeeks(text, week, totalWeeks) {
    const raw = String(text || "").trim();
    if (!raw) return true;
    if (week < 1) return true;
    const limit = totalWeeks > 0 ? totalWeeks : 18;
    if (raw === "\u5355\u5468") return week <= limit && week % 2 === 1;
    if (raw === "\u53cc\u5468") return week <= limit && week % 2 === 0;
    for (const segment of raw.split(/[,，、\s]+/)) {
        if (!segment) continue;
        const range = /^(\d{1,2})\s*[-~—至]\s*(\d{1,2})$/.exec(segment);
        if (range) {
            const low = Math.min(Number(range[1]), Number(range[2]));
            const high = Math.max(Number(range[1]), Number(range[2]));
            if (week >= low && week <= high) return true;
            continue;
        }
        const single = /^(\d{1,2})$/.exec(segment);
        if (single && Number(single[1]) === week) return true;
    }
    return false;
}

function isoToday(input) {
    if (typeof input.today === "string") return input.today.slice(0, 10);
    const date = new Date((input.today || 0) * 86400000);
    return date.toISOString().slice(0, 10);
}

function localNow(input) {
    const offset = (input.tz && input.tz.offset_minutes) || 0;
    const date = new Date((input.now || 0) + offset * 60000);
    const day = date.getUTCDay();
    return { hour: date.getUTCHours(), minute: date.getUTCMinutes(), weekday: day === 0 ? 7 : day };
}

function weekNumber(termStart, todayIso) {
    const start = Date.parse(termStart);
    const current = Date.parse(todayIso);
    if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
    const elapsed = Math.floor((current - start) / 86400000);
    return elapsed < 0 ? 0 : Math.floor(elapsed / 7) + 1;
}

function readCourses(settings, overrides) {
    let rows = [];
    try {
        rows = JSON.parse(settings.courses || "[]");
    } catch (error) {
        rows = [];
    }
    if (!Array.isArray(rows)) return [];
    const courses = [];
    rows.slice(0, 20).forEach((row, index) => {
        if (!row || typeof row !== "object") return;
        const start = parseClock(row.start);
        const end = parseClock(row.end);
        if (start < 0 || end < 0 || end <= start) return;
        const weekday = Number(row.weekday || 1);
        if (weekday < 1 || weekday > 7) return;
        const name = String(row.name || "").trim().slice(0, 12);
        const base = {
            baseIndex: index,
            baseKey: weekday + "|" + start + "|" + name,
            name: name || "未命名课程",
            weekday, start, end,
            place: String(row.place || "").trim().slice(0, 12),
            teacher: String(row.teacher || "").trim().slice(0, 12),
            weeks: String(row.weeks || "")
        };
        const patch = overrides && overrides[base.baseKey];
        if (patch) {
            if (patch.name) base.name = String(patch.name).slice(0, 12);
            if (typeof patch.place === "string") base.place = patch.place.slice(0, 12);
            if (typeof patch.weekday === "number" && patch.weekday >= 1 && patch.weekday <= 7) {
                base.weekday = patch.weekday;
            }
            if (typeof patch.weeks === "string") base.weeks = patch.weeks;
            if (typeof patch.start === "number" && patch.start >= 0) base.start = patch.start;
            if (typeof patch.end === "number" && patch.end >= 0) base.end = patch.end;
            if (base.end <= base.start) base.end = Math.min(1439, base.start + 45);
        }
        courses.push(base);
    });
    return courses;
}

function coursesOn(courses, weekday, week, totalWeeks) {
    return courses
        .filter(course => course.weekday === weekday && inWeeks(course.weeks, week, totalWeeks))
        .sort((left, right) => left.start - right.start);
}

function findNextStudyDay(courses, fromIso, fromWeekday, week, totalWeeks, termEndIso, includeToday) {
    const base = Date.parse(fromIso);
    if (!Number.isFinite(base)) return null;
    const limit = totalWeeks > 0 ? totalWeeks : 18;
    const maxDays = Math.min(400, (limit - week + 1) * 7 + 7);
    const startOffset = includeToday ? 0 : 1;
    for (let offset = startOffset; offset <= maxDays; offset++) {
        const target = new Date(base + offset * 86400000);
        const iso = target.toISOString().slice(0, 10);
        if (termEndIso !== "" && iso > termEndIso) return null;
        const index = fromWeekday - 1 + offset;
        const targetWeekday = (index % 7) + 1;
        const targetWeek = week + Math.floor(index / 7);
        if (targetWeek > limit) return null;
        const list = coursesOn(courses, targetWeekday, targetWeek, limit);
        if (list.length) {
            return { offset, weekday: targetWeekday, week: targetWeek, list, date: iso };
        }
    }
    return null;
}

function isoWeekday(iso) {
    const base = Date.parse(iso);
    if (!Number.isFinite(base)) return 0;
    const day = new Date(base).getUTCDay();
    return day === 0 ? 7 : day;
}

function isoAddDays(iso, days) {
    const base = Date.parse(iso);
    if (!Number.isFinite(base)) return "";
    return new Date(base + days * 86400000).toISOString().slice(0, 10);
}

function dateText(iso) {
    const base = Date.parse(iso);
    if (!Number.isFinite(base)) return "";
    const date = new Date(base);
    return (date.getUTCMonth() + 1) + "月" + date.getUTCDate() + "日";
}

function dayShort(info, todayIso) {
    if (!info || !info.date) return "";
    const day = "周" + DAY_CHARS[info.weekday - 1];
    const diff = Math.round((Date.parse(info.date) - Date.parse(todayIso)) / 86400000);
    if (diff === 0) return "今天 " + day;
    if (diff === 1) return "明天 " + day;
    return dateText(info.date) + " " + day;
}

function dayHeadline(info, todayIso) {
    if (!info || !info.date) return "下节课";
    const day = "周" + DAY_CHARS[info.weekday - 1];
    const diff = Math.round((Date.parse(info.date) - Date.parse(todayIso)) / 86400000);
    if (diff === 0) return "今天 · " + day;
    if (diff === 1) return "明天 · " + day;
    return dateText(info.date) + " " + day;
}

function label(value, x, y, size, options) {
    const node = { text: value, at: [x, y], size };
    if (options) for (const key in options) node[key] = options[key];
    return node;
}

function courseRow(course, top, minutes, hitAction, dayTag) {
    const nodes = [];
    const active = course.start <= minutes && minutes < course.end;
    const finished = minutes >= course.end;
    const card = { rect: [0, top, 387, 54], r: 12, fill: active ? "$track" : "$card" };
    if (hitAction) card.hit = { action: hitAction };
    nodes.push(card);
    if (active) nodes.push({ rect: [0, top + 10, 3, 34], r: 2, fill: "$accent" });
    nodes.push(label(clockText(course.start), 16, top + 24, 14,
        { weight: 700, fill: finished ? "$muted" : "$accent" }));
    nodes.push(label(clockText(course.end), 16, top + 42, 10, { fill: "$muted" }));
    nodes.push(label(course.name, 84, top + 24, 12,
        { weight: 700, fill: "$text", max_width: 188 }));
    if (course.place) {
        nodes.push(label(course.place, 84, top + 42, 10,
            { weight: 700, fill: PLACE_COLOR, max_width: 168 }));
    }
    const state = dayTag || (active ? "正在上" : finished ? "已结束" : "待上");
    nodes.push(label(state, 371, top + 32, 10,
        { align: "right", fill: active ? "$accent" : "$muted" }));
    return nodes;
}

function buildCanvas(state) {
    const { todays, minutes, week, weekdayName, nextInfo, view, semesterTitle,
        semesterOver, beforeTerm, todayIso, todayPage, dayPage } = state;

    if (view === "tomorrow" && nextInfo) {
        const pageSize = 4;
        const total = nextInfo.list.length;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(Math.max(0, Number(dayPage) || 0), pages - 1);
        const rows = nextInfo.list.slice(page * pageSize, page * pageSize + pageSize);
        const bodyHeight = 30 + rows.length * 60 + 4;
        const nodes = [];

        const shell = { rect: [0, 0, 387, bodyHeight], r: 14, fill: "$bg" };
        shell.hit = { action: "back-today" };
        nodes.push(shell);

        nodes.push(label(dayHeadline(nextInfo, todayIso), 0, 16, 13,
            { weight: 700, fill: "$text", max_width: 250 }));

        let y = 30;
        rows.forEach(course => {
            nodes.push.apply(nodes, courseRow(course, y, -1, "back-today", ""));
            y += 60;
        });

        if (pages > 1) {
            nodes.push({ rect: [0, bodyHeight + 4, 387, 26], r: 8, fill: "$card" });
            nodes.push(label("第 " + (page + 1) + "/" + pages + " 页 · 共 " + total + " 节",
                12, bodyHeight + 21, 9, { fill: "$muted" }));
            if (page > 0) {
                const prev = { rect: [228, bodyHeight + 4, 70, 26], r: 8, fill: "$track" };
                prev.hit = { action: "day-prev" };
                nodes.push(prev);
                nodes.push(label("上一页", 263, bodyHeight + 21, 9,
                    { align: "center", fill: "$accent" }));
            }
            if (page < pages - 1) {
                const next = { rect: [305, bodyHeight + 4, 82, 26], r: 8, fill: "$track" };
                next.hit = { action: "day-next" };
                nodes.push(next);
                nodes.push(label("下一页", 346, bodyHeight + 21, 9,
                    { align: "center", fill: "$accent" }));
            }
            return { height: bodyHeight + 34, nodes };
        }
        return { height: bodyHeight, nodes };
    }

    const nodes = [];
    nodes.push(label(semesterTitle || "今日课程", 0, 16, 14, { weight: 700, fill: "$text", max_width: 250 }));
    nodes.push(label(week > 0 ? "第 " + week + " 周 · " + weekdayName : weekdayName, 387, 16, 10,
        { align: "right", fill: "$muted" }));

    let y = 30;
    if (todays.length) {
        const pageSize = 4;
        const pages = Math.max(1, Math.ceil(todays.length / pageSize));
        const page = Math.min(Math.max(0, Number(todayPage) || 0), pages - 1);
        todays.slice(page * pageSize, page * pageSize + pageSize).forEach(course => {
            nodes.push.apply(nodes, courseRow(course, y, minutes, null));
            y += 60;
        });
        if (pages > 1) {
            nodes.push({ rect: [0, y, 387, 26], r: 8, fill: "$card" });
            nodes.push(label("第 " + (page + 1) + "/" + pages + " 页 · 共 " + todays.length + " 节",
                12, y + 17, 9, { fill: "$muted" }));
            if (page > 0) {
                const prev = { rect: [228, y, 70, 26], r: 8, fill: "$track" };
                prev.hit = { action: "today-prev" };
                nodes.push(prev);
                nodes.push(label("上一页", 263, y + 17, 9, { align: "center", fill: "$accent" }));
            }
            if (page < pages - 1) {
                const next = { rect: [305, y, 82, 26], r: 8, fill: "$track" };
                next.hit = { action: "today-next" };
                nodes.push(next);
                nodes.push(label("下一页", 346, y + 17, 9, { align: "center", fill: "$accent" }));
            }
            y += 32;
        }
    } else {
        nodes.push({ rect: [0, y, 387, 44], r: 12, fill: "$card" });
        nodes.push(label(beforeTerm ? "学期未开始" : (semesterOver ? "学期已结束" : "今天没课"),
            194, y + 28, 12, { align: "center", fill: "$muted" }));
        y += 50;
    }

    if (nextInfo) {
        const block = { rect: [0, y, 387, 48], r: 12, fill: "$track" };
        block.hit = { action: "toggle-tomorrow" };
        nodes.push(block);
        nodes.push({ icon: "moon", rect: [15, y + 17, 14, 14],
            stroke: "$accent", width: 1.2, cap: "round" });
        const prefix = dayShort(nextInfo, todayIso);
        const first = nextInfo.list[0];
        nodes.push(label(prefix + " " + clockText(first.start), 40, y + 22, 12,
            { weight: 700, fill: "$text" }));
        nodes.push(label(first.name + (first.place ? " · " + first.place : "")
            + " · 共 " + nextInfo.list.length + " 节", 40, y + 38, 9,
            { fill: "$muted", max_width: 296 }));
        nodes.push(label("›", 371, y + 30, 14, { align: "right", fill: "$muted" }));
        y += 54;
    }

    return { height: Math.min(360, y + 2), nodes };
}

function refresh(input) {
    const settings = input.settings || {};
    const storage = input.storage || {};
    const overrides = storage.overrides || {};
    const todayIso = isoToday(input);
    const now = localNow(input);
    const minutes = now.hour * 60 + now.minute;
    const manualWeek = Number(settings.current_week || 0);
    const week = manualWeek > 0 ? manualWeek : weekNumber(settings.term_start || "", todayIso);
    const totalWeeks = Math.max(1, Math.min(60, Number(settings.total_weeks) || 18));
    const termStartIso = String(settings.term_start || "").trim();
    const termEndIso = String(settings.term_end || "").trim()
        || (termStartIso ? isoAddDays(termStartIso, totalWeeks * 7 - 1) : "");
    const beforeTerm = termStartIso !== "" && todayIso < termStartIso;
    const semesterOver = termEndIso !== "" ? todayIso > termEndIso : week > totalWeeks;
    const weekdayName = WEEK_NAMES[now.weekday - 1];
    const courses = readCourses(settings, overrides);

    if (!courses.length) {
        const seenBefore = storage.seenCourses === true;
        return {
            status: {
                state: "idle",
                label: "课程表",
                summary: seenBefore ? "课程已清空" : "还没有课程"
            },
            canvas: {
                height: 96,
                nodes: [
                    label("今日课程", 0, 16, 14, { weight: 700, fill: "$text" }),
                    { rect: [0, 30, 387, 48], r: 12, fill: "$card" },
                    label(seenBefore
                        ? "课程已清空 · 在设置里添加"
                        : "还没有课程 · 在设置里添加", 194, 59, 12,
                        { align: "center", fill: "$muted" })
                ]
            },
            storage: Object.assign({}, storage, { lastDay: todayIso, lastKey: "" })
        };
    }

    const todays = (semesterOver || beforeTerm) ? [] : coursesOn(courses, now.weekday, week, totalWeeks);
    const ongoing = todays.find(course => course.start <= minutes && minutes < course.end);
    const upcoming = todays.find(course => course.start > minutes);
    const lead = Math.max(0, Number(settings.lead_min || 0));
    let nextInfo = null;
    if (!ongoing && !upcoming && !semesterOver) {
        if (beforeTerm) {
            const startWeekday = isoWeekday(termStartIso) || 1;
            nextInfo = findNextStudyDay(courses, termStartIso, startWeekday, 1, totalWeeks, termEndIso, true);
        } else {
            nextInfo = findNextStudyDay(courses, todayIso, now.weekday, week, totalWeeks, termEndIso, false);
        }
    }

    const view = storage.showTomorrow && nextInfo ? "tomorrow" : "today";

    let summary;
    if (ongoing) {
        summary = "正在上 " + ongoing.name + "，" + clockText(ongoing.end) + " 下课";
    } else if (upcoming) {
        const remain = upcoming.start - minutes;
        summary = lead > 0 && remain <= lead
            ? upcoming.name + " " + remain + " 分钟后上课"
            : "下一节 " + upcoming.name + " " + clockText(upcoming.start);
    } else if (nextInfo) {
        const head = beforeTerm ? "学期未开始" : (todays.length ? "今天已结束" : "今天没课");
        summary = head + " · " + dayShort(nextInfo, todayIso) + " "
            + clockText(nextInfo.list[0].start) + " " + nextInfo.list[0].name;
    } else if (beforeTerm) {
        summary = "学期未开始";
    } else if (semesterOver) {
        summary = "学期已结束";
    } else if (todays.length) {
        summary = "今天的课已结束";
    } else {
        summary = "今天没课";
    }

    const pinMode = String(settings.pin_mode || "next");
    const pinTarget = ongoing || upcoming || (nextInfo ? nextInfo.list[0] : null);
    let pinned;
    if (!pinTarget) {
        pinned = undefined;
    } else if (pinMode === "detail") {
        pinned = {
            text: clockText(pinTarget.start),
            value: (pinTarget.name + " " + (pinTarget.place || "")).trim().slice(0, 24),
            icon: "calendar"
        };
    } else if (ongoing) {
        const endText = clockText(ongoing.end);
        pinned = {
            canvas: {
                width: 122,
                fit_width: true,
                nodes: [
                    label("正在上课", 2, 16, 12, { weight: 700, fill: "$text" }),
                    label(endText, 56, 16, 12, { weight: 700, fill: "#6BA5F5" }),
                    label("下课", 94, 16, 11, { fill: "$muted" })
                ]
            }
        };
    } else {
        pinned = {
            text: nextInfo
                ? (beforeTerm ? "开学首节" : (nextInfo.offset === 1 ? "明天首节" : "下节课"))
                : "下节课",
            value: clockText(pinTarget.start),
            icon: "calendar"
        };
    }

    const result = {
        status: {
            state: ongoing || upcoming ? "running" : "idle",
            label: "课程表",
            summary
        },
        canvas: buildCanvas({ todays, minutes, week, weekdayName, nextInfo, view,
            semesterTitle: settings.semester_title || "", semesterOver, beforeTerm, todayIso,
            todayPage: storage.todayPage, dayPage: storage.dayPage }),
        pinned,
        storage: Object.assign({}, storage, {
            lastDay: todayIso,
            lastKey: upcoming ? todayIso + "|" + upcoming.name + "|" + upcoming.start : "",
            week, weekday: weekdayName,
            todayCount: todays.length,
            seenCourses: true,
            nextDay: nextInfo ? nextInfo.list[0].name : ""
        }),
        next_refresh_at: Math.min(
            upcoming ? Math.floor(Date.parse(todayIso) / 1000) + upcoming.start * 60
                : Math.floor(Date.parse(todayIso) / 1000) + 86400,
            Math.floor((input.now || 0) / 1000) + 60
        )
    };


    return result;
}

function action(input) {
    const storage = Object.assign({}, input.storage || {});
    const id = (input.action && input.action.id) || "";
    if (id === "back-today") {
        storage.showTomorrow = false;
        storage.todayPage = 0;
        storage.dayPage = 0;
    } else if (id === "toggle-tomorrow") {
        storage.showTomorrow = !storage.showTomorrow;
        storage.dayPage = 0;
    } else if (id === "today-next") {
        storage.todayPage = (Number(storage.todayPage) || 0) + 1;
    } else if (id === "today-prev") {
        storage.todayPage = Math.max(0, (Number(storage.todayPage) || 0) - 1);
    } else if (id === "day-next") {
        storage.dayPage = (Number(storage.dayPage) || 0) + 1;
    } else if (id === "day-prev") {
        storage.dayPage = Math.max(0, (Number(storage.dayPage) || 0) - 1);
    }
    return refresh(Object.assign({}, input, { storage }));
}
