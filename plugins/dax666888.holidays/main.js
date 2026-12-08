/*
插件代码与封面

MIT License

Copyright (c) 2026 小唐的Token and Daozai contributors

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

节假日数据 (holidays-2025.json、holidays-2026.json、holidays-2027.json)

MIT License

Copyright (c) 2019 NateScarlet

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

// 节日与倒计时：把国务院公告日历做成岛仔的独立状态页。
//
// 数据来自 holiday-cn（按年一个文件，days 里 isOffDay=true 是放假、false 是调休上班），
// 连续放假日合成假期区间，关注节日由插件设置提供。

function localMidnight(date, tz) {
    return Date.parse(date + "T00:00:00Z") / 1000 - tz.offset_minutes * 60;
}

function daysBetween(from, to) {
    return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

function addDays(date, days) {
    const at = new Date(Date.parse(date + "T00:00:00Z") + days * 86400000);
    return at.toISOString().slice(0, 10);
}

// 同名的连续放假日合成假期。补班日期按同一年度公告中的节日名归属。
function ranges(data) {
    const days = [...(data.days || [])].sort((a, b) => a.date.localeCompare(b.date));
    const out = [];
    const work = new Map();
    for (const day of days) {
        if (!day.isOffDay) {
            const dates = work.get(day.name) || [];
            dates.push(day.date);
            work.set(day.name, dates);
            continue;
        }
        const last = out[out.length - 1];
        if (last && last.name === day.name && addDays(last.end, 1) === day.date) {
            last.end = day.date;
        } else {
            out.push({ name: day.name, start: day.date, end: day.date });
        }
    }
    return out.map((item) => ({ ...item, work: work.get(item.name) || [] }));
}

function formatDate(date) {
    return `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;
}

function formatPeriod({ start, end }, referenceYear) {
    const firstYear = start.slice(0, 4);
    const lastYear = end.slice(0, 4);
    const first = (firstYear === referenceYear ? "" : firstYear + "年") + formatDate(start);
    if (start === end) {
        return first;
    }
    const last = start.slice(0, 7) === end.slice(0, 7)
        ? `${Number(end.slice(8))}日`
        : (lastYear === firstYear ? "" : lastYear + "年") + formatDate(end);
    return first + "–" + last;
}

function holidayLength({ start, end }) {
    return daysBetween(start, end) + 1;
}

function annualDate(date, year) {
    const suffix = date.slice(4);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return year + (suffix === "-02-29" && !leap ? "-02-28" : suffix);
}

function nextFestival(today, festivals) {
    const year = Number(today.slice(0, 4));
    let best = null;
    for (const festival of festivals) {
        let date = festival.date;
        if (festival.yearly === "true") {
            date = annualDate(date, year);
            if (date < today) {
                date = annualDate(festival.date, year + 1);
            }
        }
        if (date >= today && (!best || date < best.date)) {
            best = { name: festival.name, date };
        }
    }
    return best;
}

const HOLIDAY_WIDTH = 238;
const COUNTDOWN_LEFT = 248;
const COUNTDOWN_WIDTH = 139;
const HOLIDAY_ACCENT = "#CA7946";
const COUNTDOWN_ACCENT = "#4C86BB";
const KEY_COUNTDOWN_ACCENT = "#D95760";

const HOLIDAY_CARD = { tint: ["#D78B6320", "#BE785811"], edge: "#B8744F5C", tile: "#C67C4B26" };
const COUNTDOWN_CARD = { tint: ["#5A8DBD1B", "#416B9509"], edge: "#5F8EBF55", tile: "#6396C92B" };

const HOLIDAY_ICONS = new Map([
    ["元旦", "spark"], ["春节", "lantern"], ["清明节", "leaf"], ["劳动节", "tools"],
    ["端午节", "zongzi"], ["中秋节", "moon"], ["国庆节", "flag"], ["国庆节、中秋节", "flag-moon"],
    ["情人节", "heart"], ["愚人节", "mask"], ["万圣节", "pumpkin"], ["平安夜", "bell"],
    ["圣诞节", "tree"],
]);

const HOLIDAY_GREETINGS = new Map([
    ["元旦", ["元旦快乐", "愿新的一年平安顺意，万事可期。"]],
    ["春节", ["春节快乐", "愿你和家人团团圆圆，新春顺遂。"]],
    ["清明节", ["清明安康", "愿思念有寄，也愿家人平安。"]],
    ["劳动节", ["五一假期愉快", "辛苦了，愿你在假期里好好休息。"]],
    ["端午节", ["端午安康", "愿艾香相伴，家人平安。"]],
    ["中秋节", ["中秋快乐", "愿月圆人团圆，阖家安康。"]],
    ["国庆节", ["国庆假期愉快", "愿你放慢脚步，享受假日好时光。"]],
    ["国庆节、中秋节", ["双节愉快", "愿你与家人共享团圆好时光。"]],
]);

const ICON_PATHS = {
    spark: "M12 2 Q12 10 20 10 Q12 10 12 18 Q12 10 4 10 Q12 10 12 2 Z M19 15 V21 M16 18 H22 M5 16 L3 19",
    lantern: "M12 2 V5 M7 5 H17 M7 18 H17 M12 18 V22 M12 5 C2 5 2 18 12 18 C22 18 22 5 12 5 Z M12 5 C8 7 8 16 12 18 C16 16 16 7 12 5",
    leaf: "M4 20 C7 15 13 10 17 7 M7 15 C4 7 10 3 21 3 C21 13 17 19 7 15 Z",
    tools: "M5 5 L19 19 M14 4 L20 4 L20 10 L17 10 L10 17 L10 20 H4 V14 H7 L14 7 Z",
    zongzi: "M3 18 L11 3 Q12 1 13 3 L21 18 Q22 20 20 20 H4 Q2 20 3 18 Z M7 12 L16 20 M16 10 L6 20",
    "flag-moon": "M3 21 V5 Q6 3 9 5 Q12 7 15 5 V12 Q12 14 9 12 Q6 10 3 12 M18 10 C13 15 17 21 22 17 C22 22 14 23 12 18 C11 14 14 11 18 10 Z",
    mask: "M3 7 Q6 9 12 8 Q18 9 21 7 Q20 17 15 17 L12 14 L9 17 Q4 17 3 7 Z M6 11 L9 12 M15 12 L18 11",
    pumpkin: "M12 7 C3 2 0 14 5 18 Q8 21 12 19 Q16 21 19 18 C24 14 21 2 12 7 Z M12 6 Q11 3 16 3 M9 10 L7 13 H10 M15 10 L17 13 H14 M8 15 Q12 19 16 15",
    bell: "M4 17 H20 L18 14 V10 C18 3 6 3 6 10 V14 Z M12 2 V4 M10 20 Q12 23 14 20",
    tree: "M12 2 L17 8 H15 L20 14 H17 L22 20 H2 L7 14 H4 L9 8 H7 Z M12 20 V22",
    timer: "M9 2 H15 M12 2 V5 M18 5 L20 7 M12 5 C3 5 1 15 6 20 C11 25 21 21 21 14 C21 9 17 5 12 5 Z M12 9 V14 L15 16",
    briefcase: "M3 7 H21 V20 H3 Z M8 7 V4 H16 V7 M3 12 Q12 15 21 12 M10 12 H14 V15 H10 Z",
};

function festivalIcon(name) {
    if (HOLIDAY_ICONS.has(name)) return HOLIDAY_ICONS.get(name);
    if (name.includes("生日")) return "cake";
    return "calendar";
}

function icon(kind, x, y, size, stroke) {
    if (ICON_PATHS[kind]) {
        return {
            group: [{ path: ICON_PATHS[kind], stroke, width: size < 15 ? 2.1 : 1.75, cap: "round" }],
            scale: size / 24, translate: [x, y],
        };
    }
    return { icon: kind, rect: [x, y, size, size], stroke, width: size < 15 ? 1.05 : 1.4, cap: "round" };
}

function text(label, x, y, size, style = {}) {
    return { text: label, at: [x, y], size, fill: "$text", ...style };
}

function card(width, height, { tint, edge }) {
    const rect = [0.5, 0.5, width - 1, height - 1];
    return [
        { rect, r: 14, fill: "$card" },
        {
            rect, r: 14, width: 1, stroke: edge,
            fill: { linear: [[0, 0], [width, height]], stops: [[0, tint[0]], [1, tint[1]]] },
        },
    ];
}

function heading(label, kind, tile) {
    return [
        { rect: [14, 10, 25, 25], r: 8, fill: tile },
        icon(kind, 18, 14, 17, "$text"),
        text(label, 47, 27, 12, { weight: 600 }),
    ];
}

function divider(width, y) {
    return { line: [14, y, width - 14, y], stroke: "$text", opacity: 0.13, width: 1 };
}

const SCHEDULE_LIST_TOP = 131;
const SCHEDULE_ROW_HEIGHT = 30;

function daysLabel(days) {
    return days === 0 ? "今天" : `${days} 天`;
}

function shortDate(date) {
    return `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
}

function scheduleCard(place, height, featured, upcoming, today) {
    place("surface", card(HOLIDAY_WIDTH, height, HOLIDAY_CARD), 0, 290, 11);
    const kind = featured ? festivalIcon(featured.name) : "calendar";
    place("heading", heading("下一个假期", kind, HOLIDAY_CARD.tile), 65, 275, 7);

    if (!featured) {
        place("feature", [text("暂无后续假期数据", 14, 69, 15, { weight: 600 })], 112, 280, 9);
        return;
    }

    const right = HOLIDAY_WIDTH - 14;
    const referenceYear = today.slice(0, 4);
    const feature = [
        text(featured.name, 14, 67, Math.min(28, 152 / featured.name.length), { weight: 700, max_width: 153 }),
        { rect: [right - 53, 49, 53, 22], r: 8, fill: HOLIDAY_CARD.tile },
        text(`休 ${holidayLength(featured)} 天`, right - 26.5, 64, 11, { align: "center", weight: 600 }),
        icon("calendar", 14, 77, 12, HOLIDAY_ACCENT),
        text("放假", 31, 87, 10, { fill: "$muted" }),
        text(formatPeriod(featured, referenceYear), 61, 87, 11, { weight: 600, max_width: 162 }),
        icon("briefcase", 14, 96, 12, HOLIDAY_ACCENT),
        text("补班", 31, 106, 10, { fill: "$muted" }),
        text(featured.work.length ? featured.work.map(formatDate).join("、") : "无",
            61, 106, 10.5, { max_width: 162 }),
    ];
    if (upcoming.length) {
        feature.push(divider(HOLIDAY_WIDTH, 116), text("后续假期", 14, SCHEDULE_LIST_TOP, 10, { fill: "$muted" }));
    }
    place("feature", feature, 112, 280, 9);

    for (const [index, item] of upcoming.entries()) {
        const y = SCHEDULE_LIST_TOP + 17 + index * SCHEDULE_ROW_HEIGHT;
        const period = formatPeriod(item, featured.start.slice(0, 4));
        const work = item.work.length ? "补 " + item.work.map(shortDate).join("、") : "";
        place(`row-${index}`, [
            icon(festivalIcon(item.name), 14, y - 10, 11, HOLIDAY_ACCENT),
            text(item.name, 31, y, Math.min(11, 105 / item.name.length), { weight: 600, max_width: 107 }),
            text(daysLabel(daysBetween(today, item.start)), right, y, 11, { align: "right", weight: 600 }),
            text(period, 31, y + 13, 9.5, { fill: "$muted", max_width: 101 }),
            text(work || `休 ${holidayLength(item)} 天`, right, y + 13, 9.5, {
                fill: "$muted", align: "right", max_width: 94,
            }),
        ], 193 + index * 27, 265, 7);
    }
}

function countdownCard(place, height, featured, current, festival, nextWork, today, keyColor) {
    place("surface", card(COUNTDOWN_WIDTH, height, COUNTDOWN_CARD), 33, 300, 11);
    const holiday = current || featured;
    const target = holiday || festival;
    const kind = !holiday && festival ? festivalIcon(festival.name) : "timer";
    place("heading", heading("倒计时", kind, COUNTDOWN_CARD.tile), 95, 270, 7);

    if (!target) {
        place("value", [text("暂无倒计时", 14, 69, 14, { fill: "$muted", weight: 600 })], 162, 305, 11);
    } else {
        const days = current ? daysBetween(today, current.end) + 1
            : daysBetween(today, featured ? featured.start : festival.date);
        const caption = current ? `${current.name}剩余（含今天）` : `距${target.name}`;
        const mainSize = days > 999 ? 23 : 36;
        place("value", [
            text(caption, 14, 55, 10.5, { fill: "$muted", max_width: 112 }),
            text(daysLabel(days), 14, 92, mainSize, { fill: keyColor, weight: 700, max_width: 111 }),
        ], 162, 305, 11);
    }

    if (festival) {
        const date = formatPeriod({ start: festival.date, end: festival.date }, today.slice(0, 4));
        const focus = holiday ? [
            divider(COUNTDOWN_WIDTH, 109),
            icon(festivalIcon(festival.name), 14, 118, 13, COUNTDOWN_ACCENT),
            text("关注节日", 32, 129, 10, { fill: "$muted" }),
            text(festival.name, 14, 151, Math.max(10, Math.min(14, 62 / festival.name.length)), {
                weight: 700, max_width: 66,
            }),
            text(daysLabel(daysBetween(today, festival.date)), COUNTDOWN_WIDTH - 14, 151, 10.5, {
                align: "right", weight: 600, max_width: 43,
            }),
            text(date, 14, 167, 10, { fill: "$muted", max_width: 110 }),
        ] : [text(date, 14, 114, 10.5, { fill: "$muted", max_width: 110 })];
        place("focus", focus, 235, 275, 7);
    }

    if (nextWork) {
        const workDate = formatPeriod({ start: nextWork.date, end: nextWork.date }, today.slice(0, 4));
        place("work", [
            divider(COUNTDOWN_WIDTH, height - 44),
            icon("briefcase", 14, height - 37, 12, COUNTDOWN_ACCENT),
            text("下次补班", 31, height - 27, 10, { fill: "$muted" }),
            text(workDate + " · " + nextWork.name, 14, height - 11, 10.5, {
                weight: 600, max_width: 112,
            }),
        ], 252, 265, 7);
    }
}

function holidayPage(today, featured, current, upcoming, festival, makeupToday, nextWork, keyColor, appear, staggered) {
    const separateFestival = Boolean(festival && (featured || current));
    const scheduleHeight = upcoming.length ? SCHEDULE_LIST_TOP + upcoming.length * SCHEDULE_ROW_HEIGHT + 10 : 127;
    const height = Math.max(scheduleHeight, separateFestival ? 182 : 127,
        nextWork ? (separateFestival ? 220 : 157) : 0);
    const greetingHeight = 46;
    const top = current ? greetingHeight + 9 : makeupToday ? 35 : 0;
    const nodes = [];
    const entrance = {};
    function layer(id, group, x, y, delay_ms, duration_ms, rise) {
        nodes.push({ id, group, translate: [x, y] });
        if (staggered) entrance[id] = { delay_ms, duration_ms, rise };
    }
    if (current) {
        const [title, wish] = HOLIDAY_GREETINGS.get(current.name) ||
            ["假期愉快", "愿你放松身心，享受假日好时光。"];
        layer("greeting", [
            ...card(COUNTDOWN_LEFT + COUNTDOWN_WIDTH, greetingHeight, HOLIDAY_CARD),
            { rect: [12, 9, 28, 28], r: 8, fill: HOLIDAY_CARD.tile },
            icon(festivalIcon(current.name), 16, 13, 20, HOLIDAY_ACCENT),
            text(title, 50, 20, 13, { weight: 700 }),
            text(wish, 50, 35, 10.5, { fill: "$muted", max_width: 320 }),
        ], 0, 0, 0, 275, 7);
    } else if (makeupToday) {
        layer("workday", [
            { rect: [1, 0.5, COUNTDOWN_LEFT + COUNTDOWN_WIDTH - 2, 26], r: 8, fill: "#CD80531D", stroke: HOLIDAY_CARD.edge },
            icon("briefcase", 12, 6, 15, HOLIDAY_ACCENT),
            text(`今天补班 · ${makeupToday.name}调休`, 34, 18, 11.5, { weight: 600 }),
        ], 0, 0, 0, 250, 5);
    }
    const left = (id, group, delay, duration, rise) => layer("schedule-" + id, group, 0, top, delay, duration, rise);
    const right = (id, group, delay, duration, rise) => layer("countdown-" + id, group, COUNTDOWN_LEFT, top, delay, duration, rise);
    scheduleCard(left, height, featured, upcoming, today);
    countdownCard(right, height, featured, current, festival, nextWork, today, keyColor);

    const canvas = { height: top + height, nodes };
    if (appear) canvas.appear = true;
    if (staggered) canvas.entrance = entrance;
    return canvas;
}

function refresh({ today, tz, data, settings, supports_canvas_appearance, supports_canvas_staggered_entrance }) {
    const referenceYear = today.slice(0, 4);
    const year = Number(referenceYear);
    const loaded = [];
    for (const y of [year - 1, year, year + 1]) {
        const file = data["holidays-" + y + ".json"];
        if (file) {
            loaded.push(...ranges(file));
        }
    }
    loaded.sort((a, b) => a.start.localeCompare(b.start));

    const current = loaded.find((item) => item.start <= today && today <= item.end);
    const upcoming = loaded.filter((item) => item.start > today);
    const featured = upcoming.shift();
    const makeupToday = loaded.find((item) => item.work.includes(today));
    let nextWork;
    for (const item of loaded) {
        const date = item.work.find((day) => day > today);
        if (date && (!nextWork || date < nextWork.date)) nextWork = { name: item.name, date };
    }
    const festival = nextFestival(today, JSON.parse(settings.festivals || "[]"));
    const keyColor = settings.red_countdown === "false" ? COUNTDOWN_ACCENT : KEY_COUNTDOWN_ACCENT;
    const appear = supports_canvas_appearance;
    const staggered = appear && supports_canvas_staggered_entrance;

    return {
        canvas: holidayPage(today, featured, current, upcoming.slice(0, 3), festival, makeupToday, nextWork, keyColor, appear, staggered),
        marker: current ? current.name + "放假" : makeupToday ? "调休上班" : "",
        next_refresh_at: localMidnight(addDays(today, 1), tz),
    };
}
