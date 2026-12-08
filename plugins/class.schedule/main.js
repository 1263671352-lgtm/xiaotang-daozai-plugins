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
    let rows = settings.courses;
    if (typeof rows === "string") {
        try {
            rows = JSON.parse(rows || "[]");
        } catch (error) {
            rows = [];
        }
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

const ICS_BYDAY = { SU: 7, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function parseIcsStamp(value) {
    const raw = String(value || "").trim();
    const matched = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/.exec(raw);
    if (!matched) return null;
    let iso = matched[1] + "-" + matched[2] + "-" + matched[3];
    const timed = matched[4] !== undefined;
    let minutes = timed ? Number(matched[4]) * 60 + Number(matched[5]) : 0;
    if (timed && /Z$/i.test(raw)) {
        minutes += 480;
        if (minutes >= 1440) {
            minutes -= 1440;
            iso = isoAddDays(iso, 1);
        }
    }
    return { iso, minutes, timed };
}

function weekdayOfIso(iso) {
    const base = Date.parse(iso);
    if (!Number.isFinite(base)) return 0;
    const day = new Date(base).getUTCDay();
    return day === 0 ? 7 : day;
}

function weekIndexOfIso(iso, termStartIso) {
    const a = Date.parse(iso);
    const b = Date.parse(termStartIso);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.floor(Math.round((a - b) / 86400000) / 7) + 1;
}

function compactWeeks(list) {
    const sorted = Array.from(new Set(list)).sort((x, y) => x - y);
    if (!sorted.length) return "";
    const span = sorted[sorted.length - 1] - sorted[0] + 1;
    if (sorted.length >= 4 && span === sorted.length) {
        return sorted[0] + "-" + sorted[sorted.length - 1];
    }
    return sorted.join(",");
}

function weekMondayIso(iso) {
    const weekday = weekdayOfIso(iso);
    return weekday ? isoAddDays(iso, 1 - weekday) : iso;
}

function expandEventDates(event, termStartIso, limitWeeks) {
    const startIso = event.start.iso;
    const rule = String(event.rrule || "").trim();
    if (!rule) return { dates: [startIso], unsupported: false };
    if (!/FREQ=WEEKLY/.test(rule)) return { dates: [startIso], unsupported: true };
    if (event.hasRdate) return { dates: [startIso], unsupported: true };
    if (/BYMONTHDAY|BYSETPOS|BYMONTH=|BYWEEKNO|EXDATE|RDATE/.test(rule)) {
        return { dates: [startIso], unsupported: true };
    }

    const interval = Math.max(1, Number((/INTERVAL=(\d+)/.exec(rule) || [])[1] || 1));
    const count = Number((/COUNT=(\d+)/.exec(rule) || [])[1] || 0);
    const untilMatch = /UNTIL=([0-9TZ]+)/.exec(rule);
    const untilStamp = untilMatch ? parseIcsStamp(untilMatch[1]) : null;
    const untilIso = untilStamp ? untilStamp.iso : "";

    let bydays = [];
    const bydayMatch = /BYDAY=([A-Z,]+)/.exec(rule);
    if (bydayMatch) {
        bydays = bydayMatch[1].split(",")
            .map(token => ICS_BYDAY[token.replace(/[^A-Z]/g, "").slice(-2)])
            .filter(value => value > 0);
    }
    if (!bydays.length) bydays = [weekdayOfIso(startIso)];
    bydays.sort((left, right) => left - right);

    const dates = [];
    const excluded = {};
    if (event.exdates) {
        for (let i = 0; i < event.exdates.length; i++) excluded[event.exdates[i]] = true;
    }
    const finish = function (list) {
        if (!event.exdates || !event.exdates.length) return { dates: list, unsupported: false };
        const kept = [];
        for (let i = 0; i < list.length; i++) {
            if (!excluded[list[i]]) kept.push(list[i]);
        }
        return { dates: kept, unsupported: false };
    };
    const baseMonday = weekMondayIso(startIso);
    let maxWeek = Math.max(limitWeeks, 1) + 1;
    if (termStartIso) {
        const termEndIso = isoAddDays(termStartIso, Math.max(limitWeeks, 1) * 7 - 1);
        const spanDays = Math.round((Date.parse(termEndIso) - Date.parse(baseMonday)) / 86400000);
        if (Number.isFinite(spanDays)) {
            maxWeek = Math.max(maxWeek, Math.ceil(spanDays / 7) + 1);
        }
    }
    maxWeek = Math.min(maxWeek, 400);
    for (let offset = 0; offset <= maxWeek; offset++) {
        if (offset % interval !== 0) continue;
        const weekStart = isoAddDays(baseMonday, offset * 7);
        for (let index = 0; index < bydays.length; index++) {
            const iso = isoAddDays(weekStart, bydays[index] - 1);
            if (iso < startIso) continue;
            if (untilIso !== "" && iso > untilIso) continue;
            dates.push(iso);
            if (count > 0 && dates.length >= count) return finish(dates);
            if (dates.length >= 400) return finish(dates);
        }
        if (untilIso !== "" && isoAddDays(weekStart, 6) > untilIso) break;
    }

    return finish(dates);
}

function countIcsSessions(courses) {
    let total = 0;
    for (const course of courses) {
        const weeks = String(course.weeks || "");
        if (!weeks) continue;
        const parts = weeks.split(",");
        for (const part of parts) {
            const range = /^(\d+)\s*-\s*(\d+)$/.exec(part.trim());
            if (range) total += Math.max(0, Number(range[2]) - Number(range[1]) + 1);
            else if (/^\d+$/.test(part.trim())) total += 1;
        }
    }
    return total;
}

function parseIcs(text, termStartIso, totalWeeks) {
    const result = { courses: [], warnings: [] };
    if (!text || typeof text !== "string") return result;

    const unfolded = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
    const lines = unfolded.split("\n");
    const events = [];
    let current = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        if (line === "BEGIN:VEVENT") {
            current = {};
            continue;
        }
        if (line === "END:VEVENT") {
            if (current && current.start && current.summary) events.push(current);
            current = null;
            continue;
        }
        if (!current) continue;
        const sep = line.indexOf(":");
        if (sep < 0) continue;
        const key = line.slice(0, sep).split(";")[0].toUpperCase();
        const value = line.slice(sep + 1);
        if (key === "SUMMARY") {
            current.summary = value.replace(/\\,/g, ",").replace(/\\n/gi, " ").trim();
        } else if (key === "DTSTART") {
            current.start = parseIcsStamp(value);
        } else if (key === "DTEND") {
            current.end = parseIcsStamp(value);
        } else if (key === "LOCATION") {
            current.location = value.replace(/\\,/g, ",").trim();
        } else if (key === "RRULE") {
            current.rrule = value;
        } else if (key === "RDATE") {
            current.hasRdate = true;
        } else if (key === "EXDATE") {
            const stamps = String(value || "").split(",");
            current.exdates = current.exdates || [];
            for (let k = 0; k < stamps.length; k++) {
                const stamp = parseIcsStamp(stamps[k]);
                if (stamp) current.exdates.push(stamp.iso);
            }
        }
    }

    const grouped = new Map();
    let unsupported = 0;
    let outside = 0;

    let allDay = 0;
    for (const event of events) {
        if (!event.start) continue;
        if (!event.start.timed) {
            allDay++;
            continue;
        }
        const startMinutes = event.start.minutes;
        const endMinutes = event.end && event.end.timed ? event.end.minutes : startMinutes + 45;
        if (endMinutes <= startMinutes) continue;

        const name = String(event.summary || "").slice(0, 12);
        if (!name) continue;
        const place = String(event.location || "").slice(0, 12);

        const expanded = expandEventDates(event, termStartIso, totalWeeks);
        if (expanded.unsupported) unsupported++;

        let kept = 0;
        for (let index = 0; index < expanded.dates.length; index++) {
            const iso = expanded.dates[index];
            const weekNo = termStartIso ? weekIndexOfIso(iso, termStartIso) : 1;
            if (weekNo < 1 || weekNo > totalWeeks) continue;
            const weekday = weekdayOfIso(iso);
            const key = [name, weekday, startMinutes, endMinutes, place].join("|");
            const bucket = grouped.get(key) || { weeks: [] };
            bucket.weeks.push(weekNo);
            grouped.set(key, bucket);
            kept++;
        }
        if (!kept && expanded.dates.length) outside++;
    }

    grouped.forEach((bucket, key) => {
        const parts = key.split("|");
        const weeks = compactWeeks(bucket.weeks);
        if (!weeks) return;
        result.courses.push({
            baseIndex: result.courses.length,
            baseKey: key,
            name: parts[0],
            weekday: Number(parts[1]),
            start: Number(parts[2]),
            end: Number(parts[3]),
            place: parts[4] || "",
            teacher: "",
            weeks: weeks
        });
    });

    if (unsupported) result.warnings.push(unsupported + " 门重复规则未完整解析，按单次处理");
    if (allDay) result.warnings.push(allDay + " 个全天事件已跳过");
    if (outside) result.warnings.push(outside + " 门日期在学期外，已跳过");
    result.courses = result.courses.slice(0, 20);
    return result;
}

function coursesOn(courses, weekday, week, totalWeeks) {
    return courses
        .filter(course => course.weekday === weekday && inWeeks(course.weeks, week, totalWeeks))
        .sort((left, right) => left.start - right.start);
}

const ADJ_CANCEL = ["停课", "取消", "不上", "停上", "休课", "停一次", "不排课"];
const ADJ_PLACE = ["换教室", "换地点", "换课室", "改教室", "改地点", "换到教室"];
const ADJ_TIME = ["改时间", "调时间", "换时间", "改时段", "时间改"];
const ADJ_MOVE = ["移到", "挪到", "调到", "换到", "改到", "改为", "改成",
    "改日期", "调日期", "换日期", "提前到", "推迟到", "延后到", "延期到",
    "顺延", "提前", "推迟", "延后", "延期"];
const ADJ_ADD = ["补课", "加课", "补一次", "加一节", "补一节"];
const ADJ_WORDS = ADJ_CANCEL.concat(ADJ_PLACE, ADJ_TIME, ADJ_MOVE, ADJ_ADD);

function padTwo(value) {
    const text = String(Number(value));
    return text.length < 2 ? "0" + text : text;
}

function parseAdjDate(token, todayIso) {
    const text = String(token || "").trim();
    if (text === "今天" || text === "今日") return todayIso;
    if (text === "明天" || text === "明日") return isoAddDays(todayIso, 1);
    const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (full) return full[1] + "-" + padTwo(full[2]) + "-" + padTwo(full[3]);
    const short = /^(\d{1,2})-(\d{1,2})$/.exec(text);
    if (short) return todayIso.slice(0, 4) + "-" + padTwo(short[1]) + "-" + padTwo(short[2]);
    return "";
}

function parseAdjTime(token) {
    const text = String(token || "").trim();
    const range = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(text);
    if (range) {
        return { start: Number(range[1]) * 60 + Number(range[2]), end: Number(range[3]) * 60 + Number(range[4]) };
    }
    const single = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (single) {
        const start = Number(single[1]) * 60 + Number(single[2]);
        return { start: start, end: start + 90 };
    }
    return null;
}

function parseAdjustmentLine(rawLine, todayIso) {
    const line = String(rawLine || "").trim();
    if (!line) return null;
    const tokens = line.split(/\s+/).filter(Boolean);
    if (tokens.length < 2) return null;

    const date = parseAdjDate(tokens[0], todayIso);
    if (!date) return null;

    let actionIdx = -1;
    let action = "";
    let inlineValue = "";
    for (let i = 1; i < tokens.length; i++) {
        const token = tokens[i];
        if (ADJ_WORDS.indexOf(token) >= 0) {
            actionIdx = i;
            action = token;
            break;
        }
        let prefix = "";
        for (let w = 0; w < ADJ_WORDS.length; w++) {
            if (token.indexOf(ADJ_WORDS[w]) === 0 && token.length > ADJ_WORDS[w].length) {
                prefix = ADJ_WORDS[w];
                break;
            }
        }
        if (prefix) {
            actionIdx = i;
            action = prefix;
            inlineValue = token.slice(prefix.length);
            break;
        }
    }

    if (actionIdx < 0) {
        const last = tokens[tokens.length - 1];
        if (tokens.length >= 3 && /^\d{1,2}:\d{2}(-\d{1,2}:\d{2})?$/.test(last)) {
            const span = parseAdjTime(last);
            if (!span) return { bad: line };
            return {
                date: date, course: tokens.slice(1, tokens.length - 1).join(" "),
                action: "time", start: span.start, end: span.end, raw: line
            };
        }
        return null;
    }

    let timeHint;
    let courseEnd = actionIdx;
    if (actionIdx > 1 && /^\d{1,2}:\d{2}(-\d{1,2}:\d{2})?$/.test(tokens[actionIdx - 1])) {
        const span = parseAdjTime(tokens[actionIdx - 1]);
        if (span) {
            timeHint = span.start;
            courseEnd = actionIdx - 1;
        }
    }

    const course = tokens.slice(1, courseEnd).join(" ").trim();
    if (!course) return null;
    const value = (inlineValue + " " + tokens.slice(actionIdx + 1).join(" ")).trim();

    const item = { date: date, course: course, raw: line };
    if (timeHint !== undefined) item.hintStart = timeHint;

    if (action === "time" || ADJ_TIME.indexOf(action) >= 0) {
        const span = parseAdjTime(value);
        if (!span) return { bad: line };
        item.action = "time";
        item.start = span.start;
        item.end = span.end;
        return item;
    }
    if (ADJ_PLACE.indexOf(action) >= 0) {
        if (!value) return { bad: line };
        item.action = "place";
        item.value = value;
        return item;
    }
    if (ADJ_MOVE.indexOf(action) >= 0) {
        const span = parseAdjTime(value);
        if (span) {
            item.action = "time";
            item.start = span.start;
            item.end = span.end;
            return item;
        }
        const target = parseAdjDate(value, todayIso);
        if (!target) return { bad: line };
        item.action = "move";
        item.target = target;
        return item;
    }
    if (ADJ_ADD.indexOf(action) >= 0) {
        item.action = "add";
        if (value) {
            const span = parseAdjTime(value);
            if (!span) return { bad: line };
            item.start = span.start;
            item.end = span.end;
        }
        return item;
    }
    item.action = "cancel";
    return item;
}

function parseAdjustments(rawValue, todayIso) {
    let rows = rawValue;
    if (typeof rows === "string") {
        try {
            rows = JSON.parse(rows || "[]");
        } catch (error) {
            rows = [];
        }
    }
    if (!Array.isArray(rows)) rows = [];
    const list = [];
    const bad = [];
    for (let i = 0; i < rows.length && i < 20; i++) {
        const rule = rows[i] && typeof rows[i] === "object" ? rows[i].rule : rows[i];
        const parsed = parseAdjustmentLine(rule, todayIso);
        if (!parsed) continue;
        if (parsed.bad) {
            bad.push(parsed.bad);
            continue;
        }
        list.push(parsed);
    }
    return { list: list, bad: bad };
}

function matchCourseName(name, keyword) {
    const left = String(name || "").replace(/\s+/g, "");
    const right = String(keyword || "").replace(/\s+/g, "");
    if (!left || !right) return false;
    return left.indexOf(right) >= 0 || right.indexOf(left) >= 0;
}

function matchCoursesOnDate(courses, keyword, dateIso, totalWeeks, termStartIso, timeHint) {
    const found = [];
    if (!dateIso || !termStartIso) return found;
    const weekday = isoWeekday(dateIso);
    const week = weekIndexOfIso(dateIso, termStartIso);
    for (let i = 0; i < courses.length; i++) {
        const course = courses[i];
        if (!matchCourseName(course.name, keyword)) continue;
        if (course.weekday !== weekday) continue;
        if (!inWeeks(course.weeks, week, totalWeeks)) continue;
        if (timeHint !== undefined && course.start !== timeHint) continue;
        found.push(course);
    }
    return found;
}

function findCourseDef(courses, keyword, dateIso, totalWeeks, termStartIso, strict, timeHint) {
    const found = matchCoursesOnDate(courses, keyword, dateIso, totalWeeks, termStartIso, timeHint);
    if (strict) {
        return found.length === 1 ? found[0] : null;
    }
    if (found.length) return found[0];
    for (let i = 0; i < courses.length; i++) {
        if (matchCourseName(courses[i].name, keyword)) return courses[i];
    }
    return null;
}

function resolveAdjustments(courses, adjustments, totalWeeks, termStartIso) {
    const seen = {};
    const kept = [];
    let conflicts = 0;
    for (let i = 0; i < adjustments.length; i++) {
        const adj = adjustments[i];
        const hint = adj.action === "move" ? adj.hintStart : undefined;
        const found = matchCoursesOnDate(courses, adj.course, adj.date, totalWeeks, termStartIso, hint);
        let key = "";
        if (found.length === 1) {
            key = adj.date + "|" + found[0].name + "|" + found[0].start;
        } else if (found.length === 0 && adj.action === "add") {
            key = adj.date + "|" + adj.course + "|" + (adj.start === undefined ? "" : adj.start);
        }
        if (key) {
            if (seen[key]) {
                conflicts++;
                continue;
            }
            seen[key] = true;
        }
        kept.push(adj);
    }
    return { list: kept, conflicts: conflicts };
}

function countUnmatchedMoves(courses, adjustments, totalWeeks, termStartIso) {
    let count = 0;
    for (let i = 0; i < adjustments.length; i++) {
        const adj = adjustments[i];
        if (adj.action !== "move") continue;
        const found = matchCoursesOnDate(courses, adj.course, adj.date, totalWeeks, termStartIso, adj.hintStart);
        if (found.length !== 1) count++;
    }
    return count;
}

function coursesForDate(iso, courses, adjustments, totalWeeks, week, termStartIso) {
    let list = coursesOn(courses, isoWeekday(iso), week, totalWeeks).map(function (course) {
        const clone = Object.assign({}, course);
        clone.originStart = course.start;
        clone.originEnd = course.end;
        return clone;
    });
    adjustments = adjustments || [];
    for (let i = 0; i < adjustments.length; i++) {
        const adj = adjustments[i];
        if (adj.date === iso) {
            if (adj.action === "cancel") {
                list.forEach(function (course) {
                    if (!matchCourseName(course.name, adj.course)) return;
                    if (adj.hintStart !== undefined && course.originStart !== adj.hintStart) return;
                    course.adjustTag = "停课";
                    course.cancelled = true;
                });
            } else if (adj.action === "move") {
                const leaving = findCourseDef(courses, adj.course, adj.date, totalWeeks,
                    termStartIso, true, adj.hintStart);
                if (leaving) {
                    list = list.filter(function (course) {
                        const startKey = course.originStart !== undefined ? course.originStart : course.start;
                        const endKey = course.originEnd !== undefined ? course.originEnd : course.end;
                        return !(course.name === leaving.name && startKey === leaving.start
                            && endKey === leaving.end);
                    });
                }
            } else if (adj.action === "time") {
                list.forEach(function (course) {
                    if (!matchCourseName(course.name, adj.course)) return;
                    if (adj.hintStart !== undefined && course.originStart !== adj.hintStart) return;
                    course.start = adj.start;
                    course.end = adj.end;
                    course.adjustTag = "改时间";
                });
            } else if (adj.action === "place") {
                list.forEach(function (course) {
                    if (!matchCourseName(course.name, adj.course)) return;
                    if (adj.hintStart !== undefined && course.originStart !== adj.hintStart) return;
                    course.place = adj.value;
                    course.adjustTag = "改教室";
                });
            }
        }
        const movingIn = adj.action === "move" && adj.target === iso;
        const addingIn = adj.action === "add" && adj.date === iso;
        if (movingIn || addingIn) {
            const source = adj.action === "move"
                ? findCourseDef(courses, adj.course, adj.date, totalWeeks, termStartIso, true, adj.hintStart)
                : findCourseDef(courses, adj.course, adj.date, totalWeeks, termStartIso, false, adj.hintStart);
            if (!source) continue;
            const item = Object.assign({}, source);
            if (adj.action === "add" && adj.start !== undefined) {
                item.start = adj.start;
                item.end = adj.end;
            }
            item.adjustTag = adj.action === "move" ? "调课" : "补课";
            const duplicated = list.some(function (course) {
                return course.name === item.name && course.start === item.start;
            });
            if (!duplicated) list.push(item);
        }
    }
    const byKey = {};
    list.forEach(function (course) {
        const key = [course.name, course.start, course.end].join("|");
        const prev = byKey[key];
        if (!prev || (course.src === "ics" && prev.src !== "ics")) byKey[key] = course;
    });
    const deduped = [];
    Object.keys(byKey).forEach(function (key) { deduped.push(byKey[key]); });
    return deduped.sort(function (left, right) { return left.start - right.start; });
}

function findNextStudyDay(courses, fromIso, fromWeekday, week, totalWeeks, termEndIso, includeToday,
    adjustments, termStartIso) {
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
        const list = coursesForDate(iso, courses, adjustments || [], limit, targetWeek, termStartIso || "");
        const active = list.filter(function (course) { return !course.cancelled; });
        if (active.length) {
            return { offset, weekday: targetWeekday, week: targetWeek, list: list, date: iso };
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

function pinTextWidth(text, size) {
    let width = 0;
    const chars = String(text || "");
    for (let i = 0; i < chars.length; i++) {
        const code = chars.charCodeAt(i);
        const wide = (code >= 0x4e00 && code <= 0x9fa5) || code >= 0x3000;
        width += wide ? size : size * 0.58;
    }
    return Math.round(width);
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

function courseRow(course, top, minutes, hitAction, dayTag, animId) {
    const nodes = [];
    const active = course.start <= minutes && minutes < course.end;
    const finished = minutes >= course.end;
    const shift = 0;
    const fillColor = active ? "$track" : "$card";
    const card = { rect: [0, top + shift, 387, 54], r: 12, fill: fillColor };
    if (hitAction) card.hit = { action: hitAction };
    if (animId) {
        card.id = animId + "-bg";
        card.animate = { ms: 180, ease: "linear" };
        if (!course.cancelled) card.hover = { lift: 2, fill: "$track" };
    }
    nodes.push(card);
    const base = top + shift;
    if (active) nodes.push({ rect: [0, base + 10, 3, 34], r: 2, fill: "$accent" });
    const dimmed = finished || course.cancelled;
    nodes.push(label(clockText(course.start), 16, base + 24, 14,
        { weight: 700, fill: dimmed ? "$muted" : "$accent" }));
    nodes.push(label(clockText(course.end), 16, base + 42, 10, { fill: "$muted" }));
    nodes.push(label(course.name, 84, base + 24, 12,
        { weight: 700, fill: course.cancelled ? "$muted" : "$text", max_width: 188 }));
    if (course.cancelled) {
        const nameWidth = Math.min(pinTextWidth(course.name, 12), 188);
        nodes.push({ rect: [79, base + 19, nameWidth + 10, 1.5], r: 1, fill: "$text" });
    }
    if (course.place) {
        nodes.push(label(course.place, 84, base + 42, 10,
            { weight: 700, fill: PLACE_COLOR, max_width: 168 }));
    }
    const state = dayTag
        || (course.cancelled ? "停课"
            : active ? "正在上" : finished ? "已结束" : (course.adjustTag || "待上"));
    nodes.push(label(state, 371, base + 32, 10,
        { align: "right", fill: course.cancelled ? "$text" : (active ? "$accent" : "$muted") }));
    return nodes;
}

function buildCanvas(state) {
    const { todays, minutes, week, weekdayName, nextInfo, view, semesterTitle,
        semesterOver, beforeTerm, todayIso, todayPage, dayPage, sourceNotice, hasCourses,
        fromIcs, allCourses, importPage, icsWarnings } = state;

    if (view === "import") {
        const rowH = 52;
        const total = allCourses.length;
        const nodes = [];

        const note = icsWarnings.length ? icsWarnings.join("；") : "";
        const noteH = note ? 20 : 0;
        const viewH = 296 - noteH;
        const viewTop = 30 + noteH;
        const fullH = Math.min(360, viewTop + viewH);
        const shell = { rect: [0, 0, 387, fullH], r: 14, fill: "$bg" };
        shell.hit = { action: "back-today" };
        nodes.push(shell);
        const sessions = countIcsSessions(allCourses);
        nodes.push(label("导入 " + sessions + " 节 · " + total + " 条", 0, 16, 13,
            { weight: 700, fill: "$text" }));
        if (note) {
            nodes.push(label(note, 0, 33, 9, { fill: "#F0A65A", max_width: 387 }));
        }

        const inner = [];
        allCourses.forEach((course, index) => {
            const ry = viewTop + 4 + index * rowH;
            inner.push({
                rect: [2, ry, 383, 46], r: 10, fill: "$card",
                id: "i" + index + "-bg",
                animate: { ms: 180, ease: "linear" },
                hover: { lift: 2, fill: "$track" },
                hit: { action: "back-today" }
            });
            inner.push(label("周" + DAY_CHARS[course.weekday - 1], 14, ry + 18, 10,
                { weight: 700, fill: "$accent" }));
            inner.push(label(course.name, 44, ry + 18, 11,
                { weight: 700, fill: "$text", max_width: 200 }));
            inner.push(label(clockText(course.start) + "-" + clockText(course.end), 372, ry + 18, 9,
                { align: "right", fill: "$muted" }));
            const meta = (course.place || "未填地点")
                + (course.weeks ? " · " + course.weeks + " 周" : "");
            inner.push(label(meta, 44, ry + 36, 9, { fill: "$muted", max_width: 330 }));
        });

        nodes.push({
            clip: [0, viewTop, 387, viewH],
            scroll: { axis: "y", content: viewTop + 4 + total * rowH + 6 },
            group: inner
        });

        return { height: fullH, nodes };
    }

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
            nodes.push.apply(nodes, courseRow(course, y, -1, "back-today", "", "t" + course.baseIndex));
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
    nodes.push(label(semesterTitle || "今日课程", 0, 16, 14,
        { weight: 700, fill: "$text", max_width: 140 }));
    nodes.push(label(week > 0 ? "第 " + week + " 周 · " + weekdayName : weekdayName, 387, 16, 10,
        { align: "right", fill: "$muted" }));

    if (fromIcs && allCourses.length) {
        const btn = { rect: [152, 2, 78, 22], r: 11, fill: "$track" };
        btn.hit = { action: "show-import" };
        nodes.push(btn);
        nodes.push(label("预览课程", 191, 17, 9, { align: "center", fill: "$accent" }));
    }

    let y = 30;
    if (sourceNotice) {
        const text = hasCourses ? sourceNotice : sourceNotice + " · 请在设置中处理";
        nodes.push({ rect: [0, y, 387, 22], r: 7, fill: "$track" });
        nodes.push(label(text, 194, y + 15, 9, { align: "center", fill: "#F0A65A" }));
        y += 28;
    }
    if (todays.length) {
        const pageSize = 4;
        const pages = Math.max(1, Math.ceil(todays.length / pageSize));
        const page = Math.min(Math.max(0, Number(todayPage) || 0), pages - 1);
        todays.slice(page * pageSize, page * pageSize + pageSize).forEach(course => {
            nodes.push.apply(nodes, courseRow(course, y, minutes, null, null,
                "t" + course.baseIndex));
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
        block.id = "next-block";
        block.animate = { ms: 200, ease: "spring" };
        block.hover = { lift: 2, fill: "$card" };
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
    const src = (input.source && input.source.status)
        ? input.source
        : (input.sources && input.sources.file ? input.sources.file : null);
    const icsText = src && src.status === "ready" && typeof src.text === "string" ? src.text : "";
    let sourceNotice = "";
    if (src && src.status === "offline") sourceNotice = "课表文件（.ics）读取失败 · 使用设置中的课程";
    const icsParsed = icsText ? parseIcs(icsText, termStartIso, totalWeeks) : { courses: [], warnings: [] };
    const icsWarnings = icsParsed.warnings || [];
    const icsReady = icsText !== "";
    const adjParsed = parseAdjustments(settings.adjustments, todayIso);
    const adjustments = adjParsed.list;

    let courses = icsParsed.courses.slice();
    const fromIcs = icsReady;
    const listCourses = readCourses(settings, overrides);
    courses.forEach(function (course) { course.src = "ics"; });
    listCourses.forEach(function (course) { course.src = "list"; });
    if (!icsReady) {
        courses = listCourses;
    } else if (courses.length && listCourses.length) {
        listCourses.forEach(function (course) {
            course.baseIndex = 1000 + course.baseIndex;
        });
        const seen = {};
        courses.forEach(function (course) {
            seen[[course.name, course.weekday, course.start, course.end, course.weeks].join("|")] = true;
        });
        listCourses.forEach(function (course) {
            const key = [course.name, course.weekday, course.start, course.end, course.weeks].join("|");
            if (!seen[key]) {
                seen[key] = true;
                courses.push(course);
            }
        });
    }
    if (icsReady && !courses.length) icsWarnings.push("课表文件中没有本学期课程");
    const resolved = resolveAdjustments(courses, adjustments, totalWeeks, termStartIso);
    const activeAdjustments = resolved.list;
    const unmatched = countUnmatchedMoves(courses, activeAdjustments, totalWeeks, termStartIso);
    const problemCount = adjParsed.bad.length + unmatched + resolved.conflicts;
    if (problemCount) {
        const note = problemCount + " 条调整未生效";
        sourceNotice = sourceNotice ? sourceNotice + " · " + note : note;
    }
    const sourceUnconfigured = !!(src && src.status === "unconfigured");

    if (!courses.length) {
        const seenBefore = storage.seenCourses === true;
        if (fromIcs && storage.view === "import") {
            return {
                status: { state: "idle", label: "课程表", summary: "本学期没有课程" },
                canvas: buildCanvas({
                    todays: [], minutes: minutes, week: week, weekdayName: weekdayName,
                    nextInfo: null, view: "import",
                    semesterTitle: settings.semester_title || "",
                    semesterOver: semesterOver, beforeTerm: beforeTerm, todayIso: todayIso,
                    todayPage: 0, dayPage: 0, sourceNotice: sourceNotice,
                    hasCourses: false, fromIcs: true, allCourses: [],
                    importPage: 0, icsWarnings: icsWarnings
                }),
                storage: Object.assign({}, storage, { lastDay: todayIso, lastKey: "" })
            };
        }
        return {
            status: {
                state: "idle",
                label: "课程表",
                summary: sourceNotice
                    || (icsReady ? "本学期没有课程" : (seenBefore ? "课程已清空" : "还没有课程"))
            },
            canvas: {
                height: 96,
                nodes: [
                    label("今日课程", 0, 16, 14, { weight: 700, fill: "$text" }),
                    { rect: [0, 30, 387, 48], r: 12, fill: "$card" },
                    label(sourceNotice
                        ? sourceNotice + " · 请在设置中处理"
                        : (icsReady
                            ? "课表文件里没有本学期课程"
                            : (seenBefore
                                ? "课程已清空 · 添加课程或授权 .ics 文件"
                                : "还没有课程 · 添加课程或授权 .ics 文件")),
                        194, 59, 11,
                        { align: "center", fill: sourceNotice || icsReady ? "#F0A65A" : "$muted" })
                ]
            },
            storage: Object.assign({}, storage, { lastDay: todayIso, lastKey: "" })
        };
    }

    const todays = (semesterOver || beforeTerm)
        ? []
        : coursesForDate(todayIso, courses, activeAdjustments, totalWeeks, week, termStartIso);
    const activeTodays = todays.filter(course => !course.cancelled);
    const ongoing = activeTodays.find(course => course.start <= minutes && minutes < course.end);
    const upcoming = activeTodays.find(course => course.start > minutes);
    const lead = Math.max(0, Number(settings.lead_min || 0));
    let nextInfo = null;
    if (!ongoing && !upcoming && !semesterOver) {
        if (beforeTerm) {
            const startWeekday = isoWeekday(termStartIso) || 1;
            nextInfo = findNextStudyDay(courses, termStartIso, startWeekday, 1, totalWeeks, termEndIso,
                true, activeAdjustments, termStartIso);
        } else {
            nextInfo = findNextStudyDay(courses, todayIso, now.weekday, week, totalWeeks, termEndIso,
                false, activeAdjustments, termStartIso);
        }
    }

    const view = storage.view === "import" && fromIcs
        ? "import"
        : (storage.showTomorrow && nextInfo ? "tomorrow" : "today");

    let summary;
    if (ongoing) {
        summary = "正在上 " + ongoing.name + "，" + clockText(ongoing.end) + " 下课";
    } else if (upcoming) {
        const remain = upcoming.start - minutes;
        summary = lead > 0 && remain <= lead
            ? upcoming.name + " " + remain + " 分钟后上课"
            : "下一节 " + upcoming.name + " " + clockText(upcoming.start);
    } else if (nextInfo) {
        const head = beforeTerm ? "学期未开始"
            : (activeTodays.length ? "今天已结束"
                : (todays.length ? "今天课程已取消" : "今天没课"));
        const target = nextInfo.list.find(function (course) { return !course.cancelled; });
        summary = head + " · " + dayShort(nextInfo, todayIso) + " "
            + clockText(target.start) + " " + target.name;
    } else if (beforeTerm) {
        summary = "学期未开始";
    } else if (semesterOver) {
        summary = "学期已结束";
    } else if (activeTodays.length) {
        summary = "今天的课已结束";
    } else if (todays.length) {
        summary = "今天课程已取消";
    } else {
        summary = "今天没课";
    }

    const pinMode = String(settings.pin_mode || "next");
    const nextActive = nextInfo
        ? (nextInfo.list.find(function (course) { return !course.cancelled; }) || nextInfo.list[0])
        : null;
    const pinTarget = ongoing || upcoming || nextActive;
    let pinned;
    const remainMin = upcoming ? upcoming.start - minutes : -1;
    const countdown = upcoming && lead > 0 && remainMin <= lead;
    if (!pinTarget) {
        pinned = undefined;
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
    } else if (countdown) {
        const digits = String(remainMin);
        const numX = 2 + 3 * 12 + 5;
        pinned = {
            canvas: {
                width: numX + digits.length * 9 + 24 + 6,
                fit_width: true,
                nodes: [
                    label("距上课", 2, 16, 12, { weight: 700, fill: "$text" }),
                    label(digits, numX, 16, 12, { weight: 700, fill: "#6BA5F5" }),
                    label("分钟", numX + digits.length * 9 + 4, 16, 11, { fill: "$muted" })
                ]
            }
        };
    } else if (pinMode === "detail") {
        pinned = {
            text: clockText(pinTarget.start),
            value: (pinTarget.name + " " + (pinTarget.place || "")).trim().slice(0, 24),
            icon: "calendar"
        };
    } else {
        let pinText = "下节课";
        let dayText = "";
        if (nextInfo) {
            if (beforeTerm) {
                pinText = "开学首节";
            } else if (nextInfo.offset === 1) {
                pinText = "明天首节";
            } else if (nextInfo.offset >= 7 && nextInfo.date) {
                const stamp = new Date(Date.parse(nextInfo.date));
                dayText = (stamp.getUTCMonth() + 1) + "/" + stamp.getUTCDate();
            } else {
                dayText = "周" + DAY_CHARS[nextInfo.weekday - 1];
            }
        }
        const clockDigits = clockText(pinTarget.start);
        const dayIsDate = /[0-9]/.test(dayText);
        const daySize = dayIsDate ? 13 : 12;
        const clockSize = 13;
        const textW = pinTextWidth(pinText, 12);
        const dayW = pinTextWidth(dayText, daySize);
        const numW = pinTextWidth(clockDigits, clockSize);
        let cursor = 2;
        const nodes = [];
        nodes.push(label(pinText, cursor, 16, 12, { weight: 700, fill: "$text" }));
        cursor += textW + 4;
        if (dayText) {
            nodes.push(label(dayText, cursor, dayIsDate ? 16.5 : 16, daySize,
                { weight: 700, fill: "$text" }));
            cursor += dayW + 3;
        }
        nodes.push(label(clockDigits, cursor, 16.5, clockSize, { weight: 700, fill: "$text" }));
        pinned = {
            canvas: {
                width: cursor + numW + 6,
                fit_width: true,
                nodes: nodes
            }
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
            todayPage: storage.todayPage, dayPage: storage.dayPage, sourceNotice,
            hasCourses: courses.length > 0, fromIcs, allCourses: courses,
            importPage: storage.importPage, icsWarnings }),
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
        storage.view = "today";
        storage.todayPage = 0;
        storage.dayPage = 0;
        storage.importPage = 0;
    } else if (id === "show-import") {
        storage.view = "import";
        storage.importPage = 0;
    } else if (id === "import-next") {
        storage.importPage = (Number(storage.importPage) || 0) + 1;
    } else if (id === "import-prev") {
        storage.importPage = Math.max(0, (Number(storage.importPage) || 0) - 1);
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
