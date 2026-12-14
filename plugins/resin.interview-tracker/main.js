/*
MIT License

Copyright (c) 2026 Resin
*/

const WIDTH = 387;
const HEIGHT = 278;
const PANEL_TOP = 30;
const PANEL_H = HEIGHT - PANEL_TOP;
const PAD = 8;
const LEFT_W = 132;
const RIGHT = 140;
const RIGHT_W = WIDTH - RIGHT;
const LEFT_X = PAD;
const LEFT_INNER_W = LEFT_W - PAD * 2;
const CONTENT_X = RIGHT + PAD;
const CONTENT_W = RIGHT_W - PAD * 2;
const FOOTER_H = 24;
const FOOTER_Y = HEIGHT - PAD - FOOTER_H;
const BODY_TOP = PANEL_TOP + PAD;
const MINUTE_MS = 60000;
const NOTICE_COOLDOWN_MS = MINUTE_MS;
const DAY_MS = 86400000;
const PINNED_WIDTH = 156;
const NOTE_FIELD_MAX = 200;
const RECORDS_PER_PAGE = 20;
const OPTIONS_PER_PAGE = 36;

const ROUND_NAMES = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const ROUND_OPTIONS = ROUND_NAMES.map((_, index) => index + 1);
const START_TIMES = ["09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "19:00", "19:30", "20:00"];
const QUICK_ADD_TIMES = ["10:00", "11:00", "14:00", "14:30", "15:00", "16:00", "19:00"];
const DURATIONS = [30, 45, 60, 90];

const COLOR = {
    panel: "$card",
    button: "$track",
    hover: "$track",
    line: "$track",
    accent: "#D97724",
    accentHover: "#E58735",
    accentInk: "#FFFDF9",
    text: "$text",
    muted: "$muted",
    dim: "$dim",
    inverse: "$bg",
    fail: "#DC2626",
    failBg: "#DC262618",
    stripTime: "#FAF5EA24",
    stripRound: "#D9772416",
    stripNote: "#D9772412"
};

function label(text, x, y, options = {}) {
    return { text: String(text ?? ""), at: [x, y], size: 11, fill: COLOR.text, ...options };
}

function panel(rect, fill, options = {}) {
    return { rect, r: 7, fill, ...options };
}

function button(text, x, y, width, hit, kind = "neutral", options = {}) {
    const h = options.height ?? 24;
    const primary = kind === "primary";
    const danger = kind === "danger";
    const fill = primary ? COLOR.accent : danger ? COLOR.failBg : COLOR.button;
    const hoverFill = primary ? COLOR.accentHover : danger ? "#DC262628" : COLOR.hover;
    const ink = primary ? COLOR.accentInk : danger ? COLOR.fail : COLOR.text;
    const actionObj = typeof hit === "string" ? { action: hit } : hit;
    return [
        panel([x, y, width, h], fill, { r: options.r ?? 7, hit: actionObj, hover: { fill: hoverFill } }),
        label(text, x + width / 2, y + h / 2 + 3.5, {
            align: "center",
            size: options.size ?? 10,
            weight: primary ? 650 : 550,
            fill: ink,
            max_width: width - 6
        })
    ];
}

function hoverDelete(row, action) {
    const [x, y, w, h] = row;
    const center = x + w - 13;
    return {
        // 全行作为悬停范围。宿主跳过完全不透明度为零的交互节点。
        opacity: 0.001,
        hover: { opacity: 1 },
        group: [
            panel(row, COLOR.hover, { r: 5 }),
            panel([center - 11, y + 2, 22, h - 4], COLOR.failBg, { r: 4, hit: { action } }),
            label("×", center, y + h / 2 + 4, { align: "center", size: 12, weight: 700, fill: COLOR.fail })
        ]
    };
}

function drawOptionGrid(nodes, state, items, layout, drawItem) {
    const { id, top, height, spacing, pagerX, pagerY = FOOTER_Y } = layout;
    const pages = Math.max(1, Math.ceil(items.length / OPTIONS_PER_PAGE));
    const page = Math.min(state.ui.optionPage, pages - 1);
    state.ui.optionPage = page;
    const start = page * OPTIONS_PER_PAGE;
    const visible = items.slice(start, start + OPTIONS_PER_PAGE);
    const content = Math.ceil(visible.length / 3) * spacing;
    // 离屏按钮也计入宿主每个画布最多 64 个点击区域的上限。
    nodes.push({
        id: `${id}-${page}`,
        clip: [12, top, WIDTH - 24, height],
        ...(content > height ? { scroll: { axis: "y", content } } : {}),
        group: visible.flatMap((item, i) => {
            const x = 16 + (i % 3) * 118;
            const y = top + Math.floor(i / 3) * spacing;
            return drawItem(item, start + i, x, y, 112);
        })
    });
    if (pages > 1) {
        const control = { height: 20, r: 5, size: 9 };
        if (page > 0) nodes.push(...button("‹", pagerX, pagerY, 20, "previous-option-page", "neutral", control));
        nodes.push(label(`${page + 1}/${pages}`, pagerX + 39, pagerY + 13.5, { align: "center", size: 9, fill: COLOR.muted }));
        if (page + 1 < pages) nodes.push(...button("›", pagerX + 58, pagerY, 20, "next-option-page", "neutral", control));
    }
}

function trimStr(value, max = 300) {
    return [...String(value ?? "").replace(/\r\n?/g, "\n")].slice(0, max).join("");
}

function singleLineValue(value, max = 24) {
    return trimStr(String(value ?? "").replace(/[\u0000-\u001F\u007F-\u009F]/g, ""), max);
}

function nextRecordId(state) {
    const base = "r_" + state.now;
    const ids = new Set(state.records.map(r => r?.id));
    if (!ids.has(base)) return base;
    let n = 1;
    while (ids.has(`${base}_${n}`)) n++;
    return `${base}_${n}`;
}

function noteValue(value, max = NOTE_FIELD_MAX) {
    // 宿主多行输入只接受换行。旧记录中的其他控制字符不能直接回填。
    return trimStr(String(value ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, ""), max);
}

function formatYMD(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}

function formatMD(ms) {
    return formatYMD(ms).slice(5);
}

function localYear(state) {
    return new Date(state.localNow).getUTCFullYear();
}

function formatDateShort(ms, state) {
    return new Date(ms).getUTCFullYear() === localYear(state) ? formatMD(ms) : formatYMD(ms);
}

function validUtcDate(year, month, day) {
    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const ms = Date.UTC(year, month - 1, day);
    const d = new Date(ms);
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
    return ms;
}

function parseDateInput(raw, state) {
    const text = String(raw ?? "").trim();
    if (!text) return null;
    let year, month, day;
    let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (m) {
        [, year, month, day] = m.map(Number);
    } else if ((m = text.match(/^(\d{4})(\d{2})(\d{2})$/))) {
        [, year, month, day] = m.map(Number);
    } else if ((m = text.match(/^(\d{1,2})[-/.](\d{1,2})$/))) {
        year = localYear(state);
        month = Number(m[1]);
        day = Number(m[2]);
    } else {
        return null;
    }
    const localDate = validUtcDate(year, month, day);
    if (localDate === null) return null;
    return { localDate, ymd: formatYMD(localDate) };
}

function normalizeHHMM(raw) {
    const minutes = minutesOfDay(String(raw ?? "").trim().replace("：", ":"));
    if (minutes === null) return null;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function parseScheduleInput(raw, state, fallbackTime = "14:30") {
    const text = String(raw ?? "").trim().replace(/：/g, ":").replace(/[T\s]+/g, " ");
    if (!text || text === "待约面" || text === "待定" || text === "无") {
        return { pending: true };
    }
    const parts = text.split(" ");
    if (parts.length > 2) return null;
    const date = parseDateInput(parts[0], state);
    if (!date) return null;
    const time = parts.length === 2 ? normalizeHHMM(parts[1]) : normalizeHHMM(fallbackTime);
    if (!time) return null;
    return { pending: false, localDate: date.localDate, ymd: date.ymd, time, text: `${date.ymd} ${time}` };
}

function extractScheduleParts(raw, state, fallbackDate, fallbackTime = "14:30") {
    const parsed = parseScheduleInput(raw, state, fallbackTime);
    if (parsed) {
        return {
            date: parsed.pending ? null : parsed.localDate,
            time: parsed.pending ? fallbackTime : parsed.time
        };
    }
    const timeOnly = normalizeHHMM(raw);
    if (timeOnly) return { date: fallbackDate, time: timeOnly };
    return { date: fallbackDate, time: fallbackTime };
}

function interviewDateByOffset(state, offset) {
    return (Math.floor(state.localNow / DAY_MS) + offset) * DAY_MS;
}

function editInterviewDate(state, current) {
    const draft = state.ui.draft;
    if (draft.ivDate !== undefined) return draft.ivDate;
    if (draft.ivDayOffset == null) return null;
    // 旧编辑草稿缺少选中日期的基准日，优先保留记录原来的日期。
    return interviewSchedule(current, state)?.localDate ?? interviewDateByOffset(state, draft.ivDayOffset);
}

function minutesOfDay(hhmm) {
    const m = String(hhmm ?? "").match(/^(\d{1,2}):(\d{2})$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
    return Number(m[1]) * 60 + Number(m[2]);
}

function addMinutesToTime(hhmm, mins) {
    const minutes = minutesOfDay(hhmm);
    if (minutes === null) return "";
    const total = minutes + mins;
    const hh = String(Math.floor(total / 60) % 24).padStart(2, "0");
    const mm = String(total % 60).padStart(2, "0");
    return `${hh}:${mm}`;
}

function shortDate(str, state) {
    const s = String(str ?? "").trim();
    const m = s.match(/^(\d{4})-(\d{2}-\d{2})\b/);
    if (m) return state && Number(m[1]) !== localYear(state) ? `${m[1]}-${m[2]}` : m[2];
    const md = s.match(/^(\d{2}-\d{2})\b/);
    return md ? md[1] : s || "待定";
}

function interviewSchedule(record, state) {
    const match = String(record.startTime ?? "").trim().match(/^(?:(\d{4})-)?(\d{2})-(\d{2})\s+(\d{1,2}:\d{2})$/);
    if (!match) return null;
    const [, yearText, monthText, dayText, time] = match;
    const minutes = minutesOfDay(time);
    if (minutes === null) return null;
    const anchor = (record.updatedAt || state.now) + state.offsetMs;
    const year = new Date(anchor).getUTCFullYear();
    const month = Number(monthText) - 1;
    const day = Number(dayText);
    // 旧记录只保存月日。以记录更新时间为锚点，避免同一条面试每年重新进入倒计时。
    const years = yearText ? [Number(yearText)] : [year - 1, year, year + 1];
    const dates = years.flatMap(candidate => {
        const date = Date.UTC(candidate, month, day);
        const value = new Date(date);
        const valid = value.getUTCFullYear() === candidate && value.getUTCMonth() === month && value.getUTCDate() === day;
        return valid ? [date] : [];
    });
    dates.sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
    if (!dates.length) return null;
    const localDate = dates[0];
    const start = localDate + minutes * MINUTE_MS - state.offsetMs;
    const endMinutes = minutesOfDay(record.endTime);
    const duration = endMinutes === null ? 60 : (endMinutes - minutes + 1440) % 1440 || 60;
    return { start, end: start + duration * MINUTE_MS, localDate, time, duration };
}

function rounds(value, fallback = 2) {
    return Math.max(1, Math.min(ROUND_NAMES.length, Math.trunc(Number(value)) || fallback));
}

function companyName(item) {
    return typeof item === "string" ? item.trim() : String(item?.name ?? "").trim();
}

function mergeCompanies(bundled, custom, removed) {
    const hidden = new Set(removed ?? []);
    const set = new Set([...bundled, ...custom].map(companyName).filter(name => name && !hidden.has(name)));
    return [...set];
}

function mergeRoles(bundled, custom, removed) {
    const hidden = new Set(removed ?? []);
    const set = new Set([...bundled, ...custom].map(s => String(s).trim()).filter(s => s && !hidden.has(s)));
    return [...set];
}

function wrapLines(text, maxChars = 19, firstLineMax = maxChars) {
    const out = [];
    for (const rawLine of String(text ?? "").split("\n")) {
        if (!rawLine) {
            out.push("");
            continue;
        }
        let buf = "";
        let weight = 0;
        for (const ch of rawLine) {
            const limit = out.length === 0 ? firstLineMax : maxChars;
            const w = ch.charCodeAt(0) > 127 ? 1 : 0.55;
            if (weight + w > limit) {
                out.push(buf);
                buf = ch;
                weight = w;
            } else {
                buf += ch;
                weight += w;
            }
        }
        if (buf) out.push(buf);
    }
    return out;
}

function init(input) {
    const now = input.now ?? Date.now();
    // QuickJS 的 Date 时区由宿主提供。把本地日历计算和 Unix 时间戳分开。
    const offsetMs = (input.tz?.offset_minutes ?? -new Date(now).getTimezoneOffset()) * MINUTE_MS;
    const saved = input.storage ?? {};
    const settings = input.settings ?? {};
    const presetFiles = Object.values(input.data ?? {});
    const bundledCompanies = presetFiles.flatMap(f => f.companies ?? []);
    const bundledRoles = presetFiles.flatMap(f => f.roles ?? []);

    const customCompanies = Array.isArray(saved.customCompanies) ? saved.customCompanies : [];
    const customRoles = Array.isArray(saved.customRoles) ? saved.customRoles : [];
    const removedCompanies = Array.isArray(saved.removedCompanies) ? saved.removedCompanies : [];
    const removedRoles = Array.isArray(saved.removedRoles) ? saved.removedRoles : [];

    const companies = mergeCompanies(bundledCompanies, customCompanies, removedCompanies);
    const roles = mergeRoles(bundledRoles, customRoles, removedRoles);

    const records = Array.isArray(saved.records)
        ? saved.records.map(r => r?.status === "Offer" && r.group !== "ended" ? { ...r, group: "ended" } : r)
        : [];
    const ui = {
        tab: saved.ui?.tab === "ended" ? "ended" : "active",
        mode: saved.ui?.mode ?? "browse",
        selectedId: saved.ui?.selectedId ?? null,
        confirmDelete: typeof saved.ui?.confirmDelete === "string"
            ? { kind: "record", key: saved.ui.confirmDelete }
            : saved.ui?.confirmDelete ?? null,
        optionPage: Number.isInteger(saved.ui?.optionPage) ? Math.max(0, saved.ui.optionPage) : 0,
        cfgTab: saved.ui?.cfgTab === "roles" ? "roles" : "companies",
        cfgMsg: saved.ui?.cfgMsg ?? null,
        configReturnToAdd: saved.ui?.configReturnToAdd === true,
        configText: saved.ui?.configText ?? "",
        draft: saved.ui?.draft ?? {}
    };

    const remindMinutes = Math.max(5, Math.min(120, Number(settings.remind_minutes) || 15));
    const staleDays = Math.max(1, Math.min(30, Number(settings.stale_days) || 7));
    const pinnedMode = ["next", "summary", "off"].includes(settings.pinned_mode) ? settings.pinned_mode : "next";

    return {
        now,
        offsetMs,
        localNow: now + offsetMs,
        companies,
        roles,
        customCompanies,
        customRoles,
        removedCompanies,
        removedRoles,
        records,
        ui,
        remindMinutes,
        staleDays,
        pinnedMode,
        notifiedIds: Array.isArray(saved.notifiedIds) ? saved.notifiedIds : [],
        lastNoticeAt: Number.isFinite(saved.lastNoticeAt) ? saved.lastNoticeAt : 0
    };
}

function makeNotice(state) {
    const notified = new Set(state.notifiedIds);
    const upcomingNotified = new Set();
    const due = [];
    // 宿主对同一插件的通知有 60 秒冷却；冷却期内保持待发送，避免先记为已发而被丢弃。
    const inCooldown = state.lastNoticeAt > 0
        && state.now >= state.lastNoticeAt
        && state.now - state.lastNoticeAt < NOTICE_COOLDOWN_MS;
    for (const record of state.records) {
        if (record.group !== "active" || record.status === "Offer") continue;
        const schedule = interviewSchedule(record, state);
        if (!schedule) continue;
        const remaining = schedule.start - state.now;
        if (remaining < 0) continue;
        const key = `${record.id}@${schedule.start}`;
        if (notified.has(key)) {
            upcomingNotified.add(key);
        } else if (!inCooldown && remaining <= state.remindMinutes * MINUTE_MS) {
            due.push({ record, remaining, key });
            notified.add(key);
            upcomingNotified.add(key);
        }
    }
    // 面试开始前保留每场的去重键，历史提醒仍只保留最近 30 条。
    const history = state.notifiedIds.filter(key => !upcomingNotified.has(key)).slice(-30);
    state.notifiedIds = [...history, ...upcomingNotified];
    if (!due.length) return null;

    state.lastNoticeAt = state.now;

    const { record, remaining, key } = due[0];
    if (due.length === 1) {
        const minutes = Math.ceil(remaining / MINUTE_MS);
        const when = minutes === 0 ? "现在开始" : `将在 ${minutes} 分钟后开始`;
        return {
            id: "iv-" + key,
            title: `面试提醒 · ${trimStr(record.company, 33)}`,
            body: `${trimStr(record.role, 60)}（${record.status}）${when}`
        };
    }
    // 宿主每次接收一条提醒。正文展示前两场，标题包含本次提醒的总数。
    const summary = due.slice(0, 2)
        .map(({ record }) => `${trimStr(record.company, 20)} · ${trimStr(record.role, 20)}`)
        .join("、");
    return {
        id: "iv-" + key,
        title: `面试提醒 · ${due.length} 场`,
        body: due.length === 2 ? `${summary} 即将开始` : `${summary} 等面试即将开始，请查看面试进度本。`
    };
}

function getList(state) {
    return state.records.filter(r => r.group === state.ui.tab);
}

function getCurrent(state, list) {
    if (!list.length) return null;
    return list.find(r => r.id === state.ui.selectedId) || list[0];
}

function toPinned(state) {
    if (state.pinnedMode === "off") return null;
    const active = state.records.filter(r => r.group === "active");

    if (state.pinnedMode === "next") {
        let nearest = null;
        let nearestSchedule = null;
        for (const r of active) {
            if (r.status === "Offer") continue;
            const schedule = interviewSchedule(r, state);
            if (schedule && schedule.end > state.now && (!nearestSchedule || schedule.start < nearestSchedule.start)) {
                nearestSchedule = schedule;
                nearest = r;
            }
        }
        if (nearest) {
            const diffMin = Math.ceil((nearestSchedule.start - state.now) / MINUTE_MS);
            const timeTag = diffMin > 60
                ? formatMD(nearestSchedule.localDate)
                : diffMin > 0 ? `${diffMin}m后` : "进行中";
            return {
                canvas: {
                    // 常驻画布超过 156 像素时，宿主会拒绝整个插件输出。
                    width: PINNED_WIDTH,
                    fit_width: true,
                    nodes: [
                        { circle: [7, 11, 3.5], fill: COLOR.accent },
                        label(`${nearest.company} · ${timeTag}`, 16, 15, { size: 10.5, weight: 650, fill: COLOR.text, max_width: 138 })
                    ]
                }
            };
        }
    }

    const text = active.length ? `面试推进中 ${active.length} 家` : "面试进度本 · 空闲";
    return {
        canvas: {
            width: 146,
            fit_width: true,
            nodes: [
                { circle: [7, 11, 3.2], fill: active.length ? COLOR.accent : COLOR.muted },
                label(text, 16, 15, { size: 10.5, weight: 650, fill: COLOR.text, max_width: 128 })
            ]
        }
    };
}

function drawTopBar(nodes, state) {
    const activeCount = state.records.filter(r => r.group === "active").length;
    const endedCount = state.records.filter(r => r.group === "ended").length;
    const tabs = [["active", `推进中 ${activeCount}`], ["ended", `已结束 ${endedCount}`]];
    const tabW = 148;
    const segW = tabW / 2;

    nodes.push(panel([8, 0, tabW, 23], COLOR.panel, { r: 7 }));
    tabs.forEach(([key, title], idx) => {
        const left = 8 + idx * segW;
        const active = state.ui.tab === key;
        nodes.push({
            id: "tab-" + key,
            rect: [left + 1.5, 1.5, segW - 3, 20],
            r: 6,
            fill: active ? COLOR.accent : "#00000000",
            hover: active ? undefined : { fill: COLOR.hover },
            hit: { action: "tab-" + key }
        });
        nodes.push(label(title, left + segW / 2, 15.5, {
            align: "center", size: 10.5, weight: active ? 700 : 500,
            fill: active ? COLOR.accentInk : COLOR.muted
        }));
    });

    nodes.push(
        ...button("常用选项", 244, 0, 66, "open-config", "neutral", { height: 23, r: 6, size: 10.5 }),
        ...button("记一场", 315, 0, 64, "open-add", "primary", { height: 23, r: 6, size: 10.5 })
    );
}

function drawSidebar(nodes, state, list, current) {
    const rowH = 34;
    const topY = BODY_TOP;
    const pages = Math.ceil(list.length / RECORDS_PER_PAGE);
    const page = Math.floor(Math.max(0, list.indexOf(current)) / RECORDS_PER_PAGE);
    const start = page * RECORDS_PER_PAGE;
    const visible = list.slice(start, start + RECORDS_PER_PAGE);
    const listH = (pages > 1 ? FOOTER_Y : HEIGHT) - topY - PAD;
    const rows = [];

    if (!list.length) {
        nodes.push(label("暂无记录", LEFT_X + LEFT_INNER_W / 2, topY + 24, {
            align: "center", size: 11, fill: COLOR.muted
        }));
        return;
    }

    // 滚动裁剪后，离屏节点仍计入宿主 2000 字的画布预算，因此长列表还要分页。
    visible.forEach((rec, idx) => {
        const y = topY + idx * rowH;
        const active = current && rec.id === current.id;
        const failed = rec.status.endsWith("挂");
        const barCol = failed ? COLOR.fail : COLOR.accent;
        const staleDays = Math.floor((state.now - (rec.updatedAt || state.now)) / DAY_MS);
        const isStale = rec.group === "active" && staleDays >= state.staleDays;
        const row = [LEFT_X, y, LEFT_INNER_W, 31];

        rows.push(
            panel(row, active ? COLOR.hover : "#00000000", { r: 6 }),
            panel([LEFT_X, y, LEFT_INNER_W - 24, 31], "#00000000", { hit: { action: "select-" + rec.id } }),
            hoverDelete(row, "del-" + rec.id),
            { rect: [LEFT_X + 4, y + 6, 3, 19], r: 1.5, fill: barCol },
            label(`${start + idx + 1}. ${trimStr(rec.company, 24)}`, LEFT_X + 11, y + 13.5, {
                size: 11.5, weight: active ? 700 : 500,
                fill: active ? (failed ? COLOR.fail : COLOR.accent) : COLOR.text,
                max_width: LEFT_INNER_W - 37
            }),
            label(`${trimStr(rec.role, 20)} · ${rec.status}${isStale ? " · 久未动" : ""}`, LEFT_X + 11, y + 26, {
                size: 9.5, fill: isStale ? COLOR.accent : COLOR.muted, max_width: LEFT_INNER_W - 37
            })
        );
    });

    const contentH = visible.length * rowH;
    nodes.push({
        id: `records-${state.ui.tab}-${page}`,
        clip: [LEFT_X, topY, LEFT_INNER_W, listH],
        ...(contentH > listH ? { scroll: { axis: "y", content: contentH } } : {}),
        group: rows
    });
    if (pages > 1) {
        if (page > 0) nodes.push(...button("‹", LEFT_X, FOOTER_Y, 26, "previous-record-page"));
        nodes.push(label(`${page + 1}/${pages}`, LEFT_W / 2, FOOTER_Y + 15.5, { align: "center", size: 10.5, fill: COLOR.muted }));
        if (page + 1 < pages) nodes.push(...button("›", LEFT_W - PAD - 26, FOOTER_Y, 26, "next-record-page"));
    }
}

function noteLine(text, y, fill) {
    if (y <= 1500) return label(text, CONTENT_X + 6, y, { size: 11, fill });
    // 旧备注可有数百行。分段平移保持字体坐标在宿主允许范围内。
    return { translate: [0, 1500], group: [noteLine(text, y - 1500, fill)] };
}

function drawDetail(nodes, state, current) {
    if (!current) {
        if (state.ui.tab === "ended") {
            nodes.push(label("还没有已结束的面试", CONTENT_X, BODY_TOP + 20, { size: 14, weight: 700 }));
            return;
        }
        nodes.push(
            label("还没有推进中的面试", CONTENT_X, BODY_TOP + 20, { size: 14, weight: 700 }),
            label("点击右上角「记一场」，直接点选", CONTENT_X, BODY_TOP + 44, { size: 11, fill: COLOR.muted }),
            label("预设公司与岗位，无需打字即可记录。", CONTENT_X, BODY_TOP + 62, { size: 11, fill: COLOR.muted })
        );
        if (!state.records.length) nodes.push(...button("填入示例数据", CONTENT_X, BODY_TOP + 82, 102, "seed-demo", "primary", { size: 11 }));
        return;
    }

    const isFailed = current.status.endsWith("挂");
    const badgeBg = isFailed ? COLOR.failBg : COLOR.stripRound;
    const badgeCol = isFailed ? COLOR.fail : COLOR.accent;

    nodes.push(
        label(`${trimStr(current.company, 36)} · ${trimStr(current.role, 36)}`, CONTENT_X, BODY_TOP + 14, {
            size: 14, weight: 700, max_width: CONTENT_W - 62
        }),
        panel([CONTENT_X + CONTENT_W - 56, BODY_TOP, 56, 20], badgeBg, { r: 5 }),
        label(current.status, CONTENT_X + CONTENT_W - 28, BODY_TOP + 13.5, {
            align: "center", size: 10.5, weight: 700, fill: badgeCol
        })
    );

    const timeY = BODY_TOP + 25;
    const rawStart = current.startTime || "待约面";
    const yearPrefix = `${localYear(state)}-`;
    const start = rawStart.startsWith(yearPrefix) ? rawStart.slice(yearPrefix.length) : rawStart;
    const timeStr = current.endTime ? `${start}~${current.endTime}` : start;
    nodes.push(
        panel([CONTENT_X, timeY, CONTENT_W, 25], COLOR.stripTime, {
            r: 6, hit: { action: "open-edit-time" }, hover: { fill: COLOR.hover }
        }),
        label("时间", CONTENT_X + 6, timeY + 16.5, { size: 11, weight: 700, fill: COLOR.accent }),
        label(`投 ${shortDate(current.appliedAt, state)} · ${timeStr}`, CONTENT_X + 37, timeY + 16.5, {
            size: 11, fill: COLOR.text, max_width: CONTENT_W - 68
        }),
        label("修改", CONTENT_X + CONTENT_W - 16, timeY + 16.5, { align: "center", size: 9.5, fill: COLOR.muted })
    );

    // Clickable rounds strip
    const roundY = timeY + 29;
    const totalR = rounds(current.totalTechRounds);
    const passed = Math.max(0, Number(current.techPassed) || 0);
    const isActive = current.group === "active";
    nodes.push(
        panel([CONTENT_X, roundY, CONTENT_W, 42], COLOR.stripRound, { r: 6 }),
        label(`轮次 (共${totalR}轮+HR)`, CONTENT_X + 6, roundY + 14.5, { size: 10.5, weight: 700, fill: COLOR.accent }),
        ...(isActive ? [
            ...button("-", CONTENT_X + CONTENT_W - 42, roundY + 3, 17, "rounds-dec", "neutral", { height: 16, r: 4, size: 10 }),
            ...button("+", CONTENT_X + CONTENT_W - 21, roundY + 3, 17, "rounds-inc", "neutral", { height: 16, r: 4, size: 10 })
        ] : [])
    );

    const pills = [];
    for (let i = 1; i <= totalR; i++) {
        const done = passed >= i;
        const active = isActive && passed === i - 1 && current.status !== "HR 面" && current.status !== "Offer";
        pills.push({ text: `${ROUND_NAMES[i - 1]}面`, done, active, hit: `set-round-${i}` });
    }
    pills.push({ text: "HR", done: current.status === "Offer", active: isActive && current.status === "HR 面", hit: "set-round-hr" });

    let px = CONTENT_X + 6;
    const pw = Math.min(34, Math.floor((CONTENT_W - 12 - (pills.length - 1) * 3) / pills.length));
    pills.forEach(p => {
        nodes.push(
            panel([px, roundY + 21, pw, 17], p.done ? COLOR.accent : (p.active ? COLOR.inverse : COLOR.button), {
                r: 4,
                ...(isActive ? { hit: { action: p.hit }, hover: { fill: p.done ? COLOR.accentHover : COLOR.hover } } : {}),
                ...(p.active ? { stroke: COLOR.accent, width: 1 } : {})
            }),
            label(p.text, px + pw / 2, roundY + 32.5, {
                align: "center", size: 9.5, weight: p.done || p.active ? 700 : 500,
                fill: p.done ? COLOR.accentInk : (p.active ? COLOR.accent : COLOR.muted)
            })
        );
        px += pw + 3;
    });

    // Multi-line Note box (no hover hint popup)
    const noteY = roundY + 46;
    const noteH = FOOTER_Y - 6 - noteY;
    const noteText = noteValue(current.note, 300) || "暂无备注，点击右上角「编辑」添加面经或提示";
    const lines = wrapLines(noteText, 18);
    const noteNodes = lines.flatMap((line, i) => line ? [noteLine(line, noteY + 34 + i * 16, current.note ? COLOR.text : COLOR.muted)] : []);
    const noteContentH = 24 + lines.length * 16 + 6;

    nodes.push(
        panel([CONTENT_X, noteY, CONTENT_W, noteH], isFailed ? COLOR.failBg : COLOR.stripNote, { r: 6 }),
        label("备注提示", CONTENT_X + 6, noteY + 15, {
            size: 10.5, weight: 700, fill: isFailed ? COLOR.fail : COLOR.accent
        }),
        ...button("编辑", CONTENT_X + CONTENT_W - 44, noteY + 3, 38, "open-edit-note", "neutral", { height: 17, r: 4, size: 9.5 }),
        {
            clip: [CONTENT_X, noteY + 21, CONTENT_W, noteH - 24],
            ...(noteContentH > noteH ? { scroll: { axis: "y", content: noteContentH } } : {}),
            group: noteNodes
        }
    );

    if (current.group === "ended") {
        nodes.push(
            ...button("恢复到推进中", CONTENT_X, FOOTER_Y, 145, "restore", "primary", { size: 11 }),
            ...button("删除", CONTENT_X + 151, FOOTER_Y, CONTENT_W - 151, "ask-delete", "danger", { size: 11 })
        );
    } else {
        const nextLabel = current.status === "HR 面"
            ? "拿到 Offer"
            : passed >= totalR ? "进入 HR 面" : `通过${ROUND_NAMES[passed]}面`;
        const showJumpHR = current.status !== "HR 面";
        if (showJumpHR) {
            nodes.push(
                ...button(nextLabel, CONTENT_X, FOOTER_Y, 108, "advance", "primary", { size: 11 }),
                ...button("直达HR", CONTENT_X + 113, FOOTER_Y, 56, "jump-hr", "neutral", { size: 10.5 }),
                ...button("挂了", CONTENT_X + 174, FOOTER_Y, CONTENT_W - 174, "fail", "danger", { size: 11 })
            );
        } else {
            nodes.push(
                ...button(nextLabel, CONTENT_X, FOOTER_Y, 168, "advance", "primary", { size: 11 }),
                ...button("挂了", CONTENT_X + 174, FOOTER_Y, CONTENT_W - 174, "fail", "danger", { size: 11 })
            );
        }
    }
}

function drawAddMode(nodes, state) {
    const draft = state.ui.draft ?? {};
    const step = draft.step || 1;
    const title = step === 1 ? "第 1/3 步 · 点选公司" : step === 2 ? "第 2/3 步 · 岗位与轮数" : "第 3/3 步 · 选时间与备注";
    nodes.push(
        label(title, 22, 16, { size: 12, weight: 700 }),
        ...button("取消", 328, 0, 51, "cancel", "neutral", { height: 22, r: 6, size: 9.5 }),
        panel([8, PANEL_TOP, WIDTH - 16, PANEL_H], COLOR.panel, { r: 10 })
    );

    if (step === 1) {
        const areaTop = PANEL_TOP + 10;
        drawOptionGrid(nodes, state, state.companies, {
            id: "pick-companies", top: areaTop, height: FOOTER_Y - 8 - areaTop, spacing: 28, pagerX: 192
        }, (c, i, x, y, w) => button(trimStr(c, 24), x, y, w,
            `pick-co-${i}`, draft.company === c ? "primary" : "neutral", { height: 23, size: 9 }));
        nodes.push(...button("常用选项", 16, FOOTER_Y, 84, "open-config", "neutral", { size: 9.5 }));
        if (state.companies.length) {
            nodes.push(...button("下一步", 279, FOOTER_Y, 92, "add-step-2", "primary", { size: 10 }));
        } else {
            nodes.push(label("请先添加一个常用公司", 16, areaTop + 18, { size: 10, fill: COLOR.muted }));
        }
        return { state: "idle", label: "选择公司" };
    }

    if (step === 2) {
        drawOptionGrid(nodes, state, state.roles, {
            id: "pick-roles", top: PANEL_TOP + 10, height: 98, spacing: 26, pagerX: 192
        }, (r, i, x, y, w) => button(trimStr(r, 24), x, y, w,
            `pick-ro-${i}`, draft.role === r ? "primary" : "neutral", { height: 21, size: 9 }));
        const ry = PANEL_TOP + 116;
        nodes.push(label("技术面轮数", 16, ry + 14, { size: 9.5, weight: 600 }));
        ROUND_OPTIONS.forEach((n, i) => {
            const picked = (draft.rounds || 2) === n;
            nodes.push(...button(String(n), 82 + i * 29, ry, 27, `pick-rd-${n}`, picked ? "primary" : "neutral", { height: 22, size: 9.5 }));
        });
        nodes.push(
            ...button("上一步", 16, FOOTER_Y, 76, "add-step-1", "neutral", { size: 10 }),
            ...button("常用选项", 101, FOOTER_Y, 84, "open-config", "neutral", { size: 9.5 })
        );
        if (state.roles.length) {
            nodes.push(...button("下一步", 279, FOOTER_Y, 92, "add-step-3", "primary", { size: 10 }));
        } else {
            nodes.push(label("请先添加一个常用岗位", 16, PANEL_TOP + 28, { size: 10, fill: COLOR.muted }));
        }
        return { state: "idle", label: "选择岗位" };
    }

    // Step 3: Quick date/time chips + manual date/time input (f1) + optional note (f2)
    const fallbackIv = draft.ivDayOffset === null
        ? "待约面"
        : `${formatYMD(interviewDateByOffset(state, draft.ivDayOffset ?? 1))} ${draft.ivTime ?? "14:30"}`;
    const ivInput = typeof draft.ivInput === "string" ? draft.ivInput : fallbackIv;
    const parsedIv = parseScheduleInput(ivInput, state, draft.ivTime ?? "14:30");
    const isScheduled = Boolean(parsedIv && !parsedIv.pending);
    const sTime = isScheduled ? parsedIv.time : (draft.ivTime ?? "14:30");
    const dur = draft.ivDur ?? 60;
    const dayChips = [
        { label: "待约面", val: null },
        { label: "今天", val: 0 },
        { label: "明天", val: 1 },
        { label: "后天", val: 2 },
        { label: "3天后", val: 3 }
    ];

    nodes.push(label("快捷日期", 16, 49, { size: 9.5, weight: 700, fill: COLOR.accent }));
    dayChips.forEach((c, i) => {
        const picked = c.val === null
            ? Boolean(parsedIv?.pending)
            : isScheduled && parsedIv.localDate === interviewDateByOffset(state, c.val);
        nodes.push(...button(c.label, 68 + i * 61, 36, 57, `add-day-${c.val === null ? "none" : c.val}`, picked ? "primary" : "neutral", { height: 20, r: 5, size: 9 }));
    });

    // Input box matching f1 rect [68, 66, 303, 26]
    nodes.push(
        label("面试时间", 16, 83, { size: 9.5, weight: 700, fill: COLOR.accent }),
        panel([68, 66, 303, 26], COLOR.inverse, { r: 7, stroke: draft.timeErr ? COLOR.fail : COLOR.line })
    );

    nodes.push(label("快捷时刻", 16, 111, { size: 9.5, weight: 700, fill: COLOR.accent }));
    QUICK_ADD_TIMES.forEach((t, i) => {
        const picked = isScheduled && sTime === t;
        nodes.push(...button(t, 68 + i * 43, 98, 40, `add-time-${t.replace(":", "-")}`, picked ? "primary" : "neutral", { height: 19, r: 5, size: 8.5 }));
    });

    nodes.push(label("预计时长", 16, 135, { size: 9.5, weight: 700, fill: COLOR.accent }));
    DURATIONS.forEach((d, i) => {
        const picked = isScheduled && dur === d;
        nodes.push(...button(`${d}分钟`, 68 + i * 76, 122, 70, `add-dur-${d}`, picked ? "primary" : "neutral", { height: 19, r: 5, size: 9 }));
    });

    const noteHint = draft.timeErr || "可手填如 2026-08-15 14:30 或 待约面";
    nodes.push(
        label("备注提示", 16, 154, { size: 9.5, fill: COLOR.muted }),
        label(noteHint, 371, 154, { align: "right", size: 9, fill: draft.timeErr ? COLOR.fail : COLOR.muted, max_width: 280 }),
        panel([16, 160, 355, 54], COLOR.inverse, { r: 7, stroke: COLOR.line }),
        ...button("上一步", 16, FOOTER_Y, 76, "add-step-2", "neutral", { size: 10 }),
        ...button("保存记录", 279, FOOTER_Y, 92, "next-step", "primary", { size: 10 })
    );
    return {
        state: "idle",
        label: "填写时间与备注",
        fields: [
            { key: "f1", label: "面试时间", max: 24, multiline: false, value: singleLineValue(ivInput, 24) },
            { key: "f2", label: "备注提示", max: NOTE_FIELD_MAX, multiline: true, value: noteValue(draft.note) }
        ],
        // 输入框的 action 必须同时登记在 status.actions，宿主才会按清单坐标绘制。
        actions: [{ id: "next-step", label: "保存记录" }]
    };
}

function drawEditTimeMode(nodes, state, current) {
    const draft = state.ui.draft ?? {};
    const isAppliedTab = draft.etTab === "applied";
    const dur = draft.ivDur ?? 60;

    const currentSchedule = interviewSchedule(current, state);
    const defaultIvInput = currentSchedule
        ? `${formatYMD(currentSchedule.localDate)} ${currentSchedule.time}`
        : (current.startTime || "待约面");
    const ivInput = typeof draft.ivInput === "string" ? draft.ivInput : defaultIvInput;
    const parsedIv = parseScheduleInput(ivInput, state, draft.ivTime ?? "14:30");
    const ivDate = parsedIv ? (parsedIv.pending ? null : parsedIv.localDate) : editInterviewDate(state, current);
    const sTime = parsedIv && !parsedIv.pending ? parsedIv.time : (draft.ivTime ?? "14:30");

    const defaultAppInput = current.appliedAt || formatYMD(state.localNow);
    const appInput = typeof draft.appInput === "string"
        ? draft.appInput
        : (draft.appDaysAgo == null ? defaultAppInput : formatYMD(state.localNow - draft.appDaysAgo * DAY_MS));
    const parsedApp = parseDateInput(appInput, state);

    const previewApplied = parsedApp ? parsedApp.ymd : (appInput.trim() || current.appliedAt || "待定");
    const previewIv = draft.scheduleChanged
        ? (parsedIv
            ? (parsedIv.pending ? "待约面" : `${formatDateShort(parsedIv.localDate, state)} ${parsedIv.time}~${addMinutesToTime(parsedIv.time, dur)}`)
            : (ivInput.trim() || "格式有误"))
        : `${current.startTime || "待约面"}${current.endTime ? `~${current.endTime}` : ""}`;

    nodes.push(
        label(`修改时间 · ${current.company}`, 22, 16, { size: 12, weight: 700, max_width: 296 }),
        ...button("取消", 328, 0, 51, "cancel", "neutral", { height: 22, r: 6, size: 9.5 }),
        panel([8, PANEL_TOP, WIDTH - 16, PANEL_H], COLOR.panel, { r: 10 }),
        ...button("面试时间", 16, PANEL_TOP + 8, 86, "et-tab-interview", !isAppliedTab ? "primary" : "neutral", { height: 21, r: 6, size: 9.5 }),
        ...button("投递日期", 108, PANEL_TOP + 8, 86, "et-tab-applied", isAppliedTab ? "primary" : "neutral", { height: 21, r: 6, size: 9.5 }),
        label("支持手填任意日期", 371, PANEL_TOP + 22, { align: "right", size: 9, fill: COLOR.muted })
    );

    // Input box matching f1 rect [68, 66, 303, 26]
    nodes.push(
        label(isAppliedTab ? "投递日期" : "面试时间", 16, 83, { size: 10, weight: 600, fill: COLOR.muted }),
        panel([68, 66, 303, 26], COLOR.inverse, { r: 7, stroke: draft.timeErr ? COLOR.fail : COLOR.line })
    );

    if (!isAppliedTab) {
        const ivStatusText = draft.timeErr || `面试时间 (${previewIv})`;
        nodes.push(label(ivStatusText, 16, 107, {
            size: 9.5, weight: 700, fill: draft.timeErr ? COLOR.fail : COLOR.accent, max_width: 355
        }));

        const ivOpts = [
            { label: "待约面", val: null },
            { label: "今天", val: 0 },
            { label: "明天", val: 1 },
            { label: "后天", val: 2 },
            { label: "3天后", val: 3 },
            { label: "7天后", val: 7 }
        ];
        ivOpts.forEach((o, i) => {
            const date = o.val === null ? null : interviewDateByOffset(state, o.val);
            const picked = parsedIv && (o.val === null ? parsedIv.pending : !parsedIv.pending && ivDate === date);
            nodes.push(...button(o.label, 16 + i * 59, 114, 55, `et-day-${o.val === null ? "none" : o.val}`, picked ? "primary" : "neutral", { height: 20, r: 5, size: 9 }));
        });

        START_TIMES.slice(0, 7).forEach((t, i) => {
            const picked = ivDate !== null && sTime === t;
            nodes.push(...button(t, 16 + i * 51, 139, 47, `et-time-${t.replace(":", "-")}`, picked ? "primary" : "neutral", { height: 19, r: 5, size: 8.5 }));
        });
        START_TIMES.slice(7).forEach((t, i) => {
            const picked = ivDate !== null && sTime === t;
            nodes.push(...button(t, 16 + i * 51, 161, 47, `et-time-${t.replace(":", "-")}`, picked ? "primary" : "neutral", { height: 19, r: 5, size: 8.5 }));
        });

        nodes.push(label("面试时长", 16, 198, { size: 9.5, weight: 700, fill: COLOR.accent }));
        DURATIONS.forEach((d, i) => {
            const picked = ivDate !== null && dur === d;
            nodes.push(...button(`${d}分钟`, 74 + i * 74, 185, 68, `et-dur-${d}`, picked ? "primary" : "neutral", { height: 20, r: 5, size: 9 }));
        });

        nodes.push(label("格式：2026-08-15 14:30 / 08-15 14:30 / 待约面", 16, 224, { size: 9, fill: COLOR.muted }));
    } else {
        const appStatusText = draft.timeErr || `投递日期 (${previewApplied})`;
        nodes.push(label(appStatusText, 16, 107, {
            size: 9.5, weight: 700, fill: draft.timeErr ? COLOR.fail : COLOR.accent, max_width: 355
        }));

        const appOpts = [
            { label: "今天", val: 0 },
            { label: "昨天", val: 1 },
            { label: "3天前", val: 3 },
            { label: "7天前", val: 7 },
            { label: "14天前", val: 14 }
        ];
        appOpts.forEach((o, i) => {
            const targetYmd = formatYMD(interviewDateByOffset(state, -o.val));
            const picked = parsedApp?.ymd === targetYmd;
            nodes.push(...button(o.label, 16 + i * 71, 114, 66, `et-app-${o.val}`, picked ? "primary" : "neutral", { height: 21, r: 5, size: 9 }));
        });
        const thirtyAgoYmd = formatYMD(interviewDateByOffset(state, -30));
        nodes.push(
            ...button("30天前", 16, 141, 66, "et-app-30", parsedApp?.ymd === thirtyAgoYmd ? "primary" : "neutral", { height: 21, r: 5, size: 9 }),
            ...(ivDate !== null
                ? button("同面试日", 87, 141, 66, "et-app-same", parsedApp?.ymd === formatYMD(ivDate) ? "primary" : "neutral", { height: 21, r: 5, size: 9 })
                : []),
            label("格式：2026-08-15 或 08-15（支持过去任意日期）", 16, 184, { size: 9, fill: COLOR.muted })
        );
    }

    nodes.push(
        ...button("保存时间", 279, FOOTER_Y, 92, "save-edit-time", "primary", { size: 10 })
    );
    return {
        state: "idle",
        label: "修改时间",
        fields: [{ key: "f1", label: isAppliedTab ? "投递日期" : "面试时间", max: 24, multiline: false, value: singleLineValue(isAppliedTab ? appInput : ivInput, 24) }],
        actions: [{ id: "next-step", label: "保存时间" }]
    };
}

function drawConfigMode(nodes, state) {
    const isCompanies = state.ui.cfgTab === "companies";
    nodes.push(
        label("常用选项", 22, 16, { size: 12, weight: 700 }),
        ...button("返回", 328, 0, 51, "cancel", "neutral", { height: 22, r: 6, size: 9.5 }),
        panel([8, PANEL_TOP, WIDTH - 16, PANEL_H], COLOR.panel, { r: 10 }),
        ...button(`常用公司 (${state.companies.length})`, 16, PANEL_TOP + 8, 96, "cfg-tab-companies", isCompanies ? "primary" : "neutral", { height: 21, r: 6, size: 9.5 }),
        ...button(`常用岗位 (${state.roles.length})`, 118, PANEL_TOP + 8, 96, "cfg-tab-roles", !isCompanies ? "primary" : "neutral", { height: 21, r: 6, size: 9.5 }),
        ...button("恢复默认", 295, PANEL_TOP + 8, 76, "cfg-reset", "neutral", { height: 21, r: 6, size: 9 })
    );

    // Input box matching f1 rect [68, 66, 303, 26]
    nodes.push(
        label(isCompanies ? "公司名称" : "岗位名称", 16, 83, { size: 10.5, weight: 600, fill: COLOR.muted }),
        panel([68, 66, 303, 26], COLOR.inverse, { r: 7, stroke: COLOR.line }),
        label("输入名称后按回车或点右侧按钮添加", 16, 111, { size: 9.5, fill: COLOR.muted }),
        ...button(isCompanies ? "添加公司" : "添加岗位", 289, 98, 82, "next-step", "primary", { height: 20, r: 5, size: 10 })
    );

    const items = isCompanies ? state.companies : state.roles;
    const hasFooter = items.length > OPTIONS_PER_PAGE || Boolean(state.ui.cfgMsg?.text);
    drawOptionGrid(nodes, state, items, {
        id: `options-${state.ui.cfgTab}`, top: 126, height: (hasFooter ? FOOTER_Y - 6 : HEIGHT - 10) - 126, spacing: 24, pagerX: 293
    }, (item, i, x, y, w) => {
        const text = trimStr(item, 24);
        const row = [x, y, w, 20];
        return [
            panel(row, COLOR.button, { r: 5 }),
            hoverDelete(row, isCompanies ? `cfg-del-co-${i}` : `cfg-del-ro-${i}`),
            label(text, x + 7, y + 13.5, { size: 9.5, weight: 550, max_width: w - 34 })
        ];
    });
    if (state.ui.cfgMsg?.text) {
        nodes.push(
            label(state.ui.cfgMsg.text, 16, FOOTER_Y + 15, {
                size: 9.5, fill: state.ui.cfgMsg.ok === false ? COLOR.fail : COLOR.muted, max_width: 267
            })
        );
    }

    return {
        state: "idle",
        label: "常用选项",
        fields: [{ key: "f1", label: isCompanies ? "公司名称" : "岗位名称", max: 24, multiline: false, value: singleLineValue(state.ui.configText, 24) }],
        // 锚点只有在页面登记了同名动作时才会挂载原生输入框。
        actions: [{ id: "next-step", label: isCompanies ? "添加公司" : "添加岗位" }]
    };
}

function drawEditNoteMode(nodes, current) {
    nodes.push(
        label(`编辑备注 · ${current.company}`, 10, 16, { size: 12.5, weight: 700, max_width: 308 }),
        ...button("取消", 328, 0, 51, "cancel", "neutral", { height: 22, r: 6, size: 10 }),
        panel([8, PANEL_TOP, WIDTH - 16, FOOTER_Y - 8 - PANEL_TOP], COLOR.panel, { r: 10, stroke: COLOR.line }),
        ...button("保存备注", 287, FOOTER_Y, 92, "save-note", "primary", { size: 11 })
    );
    return {
        state: "idle",
        label: "编辑备注",
        fields: [{ key: "note", label: "备注提示", max: NOTE_FIELD_MAX, multiline: true, value: noteValue(current.note) }],
        actions: [{ id: "save-note", label: "保存备注" }]
    };
}

function deleteTarget(state, list) {
    const request = state.ui.confirmDelete;
    if (!request) return null;
    const { kind, key } = request;
    if (kind === "record" && state.ui.mode === "browse") {
        const record = list.find(row => row.id === key);
        if (record) {
            return { kind, key, name: `${record.company} · ${record.role}`, title: "删除面试记录？", hint: "删除后无法恢复。" };
        }
    }
    if (state.ui.mode === "config") {
        const company = kind === "company" && state.ui.cfgTab === "companies" && state.companies.includes(key);
        const role = kind === "role" && state.ui.cfgTab === "roles" && state.roles.includes(key);
        if (company || role) {
            return { kind, key, name: key, title: company ? "移除常用公司？" : "移除常用岗位？", hint: "已有面试记录会保留。" };
        }
    }
    return null;
}

function drawDeleteDialog(nodes, target) {
    nodes.push(
        panel([47, 63, 293, 150], COLOR.panel, { r: 12 }),
        label(target.title, WIDTH / 2, 96, { align: "center", size: 15, weight: 700 }),
        label(trimStr(target.name, 56), WIDTH / 2, 121, { align: "center", size: 11, weight: 650, max_width: 257 }),
        label(target.hint, WIDTH / 2, 144, { align: "center", size: 10, fill: COLOR.muted }),
        ...button("取消", 130, 169, 73, "cancel-delete", "neutral"),
        ...button("确认删除", 214, 169, 91, "confirm-delete", "danger")
    );
    return { state: "idle", label: "确认删除" };
}

function snapshot(state) {
    return {
        records: state.records,
        customCompanies: state.customCompanies,
        customRoles: state.customRoles,
        removedCompanies: state.removedCompanies,
        removedRoles: state.removedRoles,
        notifiedIds: state.notifiedIds,
        lastNoticeAt: state.lastNoticeAt,
        ui: state.ui
    };
}

function render(state) {
    const nodes = [];
    const notice = makeNotice(state);
    let status = { state: "idle", label: "面试进度本" };
    const list = getList(state);
    const current = getCurrent(state, list);
    const target = deleteTarget(state, list);
    if (!target) state.ui.confirmDelete = null;

    if (target) {
        status = drawDeleteDialog(nodes, target);
    } else if (state.ui.mode === "add") {
        status = drawAddMode(nodes, state);
    } else if (state.ui.mode === "config") {
        status = drawConfigMode(nodes, state);
    } else if (state.ui.mode === "edit-note" && current) {
        status = drawEditNoteMode(nodes, current);
    } else if (state.ui.mode === "edit-time" && current) {
        status = drawEditTimeMode(nodes, state, current);
    } else {
        state.ui.mode = "browse";
        drawTopBar(nodes, state);
        nodes.push(
            panel([0, PANEL_TOP, LEFT_W, PANEL_H], COLOR.panel, { r: 10 }),
            panel([RIGHT, PANEL_TOP, RIGHT_W, PANEL_H], COLOR.panel, { r: 10 })
        );
        drawSidebar(nodes, state, list, current);
        drawDetail(nodes, state, current);
    }

    return {
        status,
        canvas: { height: HEIGHT, nodes },
        pinned: toPinned(state),
        ...(notice ? { notice } : {}),
        storage: snapshot(state)
    };
}

function refresh(input) {
    const state = init(input);
    // 定时刷新也会调用此入口。保留已提交给脚本的步骤和草稿。
    return render(state);
}

function action(input) {
    const state = init(input);
    let id = String(input.action?.id ?? input.action ?? "");
    const form = input.action?.form ?? {};
    const list = getList(state);
    const current = getCurrent(state, list);
    const target = deleteTarget(state, list);
    if (target) {
        // 确认窗口只处理确认和取消，删除始终绑定打开窗口时的记录 ID 或选项名称。
        if (id === "cancel-delete") state.ui.confirmDelete = null;
        if (id !== "confirm-delete") return render(state);
        state.ui.confirmDelete = null;
        if (target.kind === "record") {
            state.records = state.records.filter(row => row.id !== target.key);
            if (current?.id === target.key) {
                const index = list.indexOf(current);
                state.ui.selectedId = (list[index + 1] ?? list[index - 1])?.id ?? null;
            }
            return render(state);
        }
        if (target.kind === "company") {
            state.customCompanies = state.customCompanies.filter(company => companyName(company) !== target.key);
            state.removedCompanies.push(target.key);
        } else {
            state.customRoles = state.customRoles.filter(role => role !== target.key);
            state.removedRoles.push(target.key);
        }
        state.ui.cfgMsg = { ok: true, text: `已移除「${target.key}」` };
        return render(init({ ...input, storage: snapshot(state) }));
    }
    if (state.ui.mode === "add" && state.ui.draft.step === 3) {
        if (typeof form.f1 === "string") {
            state.ui.draft.ivInput = singleLineValue(form.f1, 24);
            state.ui.draft.timeErr = null;
        }
        if (typeof form.f2 === "string") {
            state.ui.draft.note = noteValue(form.f2);
        }
    }
    if (state.ui.mode === "edit-time") {
        if (typeof form.f1 === "string") {
            const val = singleLineValue(form.f1, 24);
            if (state.ui.draft.etTab === "applied") {
                if (val !== state.ui.draft.appInput) {
                    state.ui.draft.appInput = val;
                    state.ui.draft.appliedChanged = true;
                    state.ui.draft.timeErr = null;
                }
            } else if (val !== state.ui.draft.ivInput) {
                state.ui.draft.ivInput = val;
                state.ui.draft.scheduleChanged = true;
                state.ui.draft.timeErr = null;
                const parsed = parseScheduleInput(val, state, state.ui.draft.ivTime ?? "14:30");
                if (parsed) {
                    state.ui.draft.ivDate = parsed.pending ? null : parsed.localDate;
                    if (!parsed.pending) state.ui.draft.ivTime = parsed.time;
                }
            }
        }
        if (id === "next-step") id = "save-edit-time";
    }
    if (state.ui.mode === "config") {
        if (typeof form.f1 === "string") state.ui.configText = singleLineValue(form.f1, 24);
        if (id === "next-step") id = state.ui.cfgTab === "companies" ? "cfg-add-co" : "cfg-add-ro";
    }

    if (id === "tab-active" || id === "tab-ended") {
        state.ui.tab = id === "tab-ended" ? "ended" : "active";
        state.ui.mode = "browse";
        state.ui.confirmDelete = null;
        const first = getList(state)[0];
        state.ui.selectedId = first ? first.id : null;
    } else if (id.startsWith("select-")) {
        state.ui.selectedId = id.slice(7);
        state.ui.confirmDelete = null;
    } else if (id === "previous-record-page" || id === "next-record-page") {
        const page = Math.floor(Math.max(0, list.indexOf(current)) / RECORDS_PER_PAGE);
        const next = page + (id === "next-record-page" ? 1 : -1);
        if (list[next * RECORDS_PER_PAGE]) state.ui.selectedId = list[next * RECORDS_PER_PAGE].id;
        state.ui.confirmDelete = null;
    } else if (id === "open-add") {
        const tomorrow = interviewDateByOffset(state, 1);
        state.ui.mode = "add";
        state.ui.optionPage = 0;
        state.ui.draft = {
            step: 1, company: state.companies[0] ?? null, rounds: 2,
            role: state.roles[0] ?? null, ivDayOffset: 1, ivTime: "14:30", ivDur: 60,
            ivInput: `${formatYMD(tomorrow)} 14:30`, timeErr: null, note: ""
        };
    } else if (id === "open-config") {
        state.ui.configReturnToAdd = state.ui.mode === "add";
        if (state.ui.configReturnToAdd) state.ui.cfgTab = state.ui.draft.step === 2 ? "roles" : "companies";
        state.ui.configText = "";
        state.ui.cfgMsg = null;
        state.ui.optionPage = 0;
        state.ui.mode = "config";
    } else if (id === "cancel") {
        state.ui.mode = state.ui.mode === "config" && state.ui.configReturnToAdd ? "add" : "browse";
        if (state.ui.mode === "add") {
            const draft = state.ui.draft;
            if (!state.companies.includes(draft.company)) {
                draft.company = state.companies[0] ?? null;
            }
            if (!state.roles.includes(draft.role)) draft.role = state.roles[0] ?? null;
        }
        state.ui.configReturnToAdd = false;
        state.ui.configText = "";
        state.ui.optionPage = 0;
    } else if (id === "open-edit-note" && current) {
        state.ui.mode = "edit-note";
    } else if (id === "save-note" && state.ui.mode === "edit-note" && current && typeof form.note === "string") {
        const nextNote = noteValue(form.note);
        // 原有备注超过输入上限时，原样保存只会提交可见前缀，保留旧正文。
        if (nextNote !== noteValue(current.note)) current.note = nextNote;
        current.updatedAt = state.now;
        state.ui.mode = "browse";
    } else if (id === "open-edit-time" && current) {
        const schedule = interviewSchedule(current, state);
        state.ui.mode = "edit-time";
        state.ui.draft = {
            etTab: "interview",
            appDaysAgo: null,
            appInput: current.appliedAt || formatYMD(state.localNow),
            appliedChanged: false,
            ivDate: schedule?.localDate ?? null,
            ivTime: schedule?.time ?? "14:30",
            ivDur: schedule?.duration ?? 60,
            ivInput: schedule ? `${formatYMD(schedule.localDate)} ${schedule.time}` : (current.startTime || "待约面"),
            scheduleChanged: false,
            timeErr: null
        };
    } else if (id === "et-tab-interview" || id === "et-tab-applied") {
        state.ui.draft.etTab = id === "et-tab-applied" ? "applied" : "interview";
        state.ui.draft.timeErr = null;
    } else if (id === "et-app-same") {
        const parsedIv = parseScheduleInput(state.ui.draft.ivInput, state, state.ui.draft.ivTime || "14:30");
        const date = parsedIv ? (parsedIv.pending ? null : parsedIv.localDate) : editInterviewDate(state, current);
        if (date !== null) {
            state.ui.draft.appInput = formatYMD(date);
            state.ui.draft.appDaysAgo = null;
            state.ui.draft.appliedChanged = true;
            state.ui.draft.timeErr = null;
        }
    } else if (id.startsWith("et-app-")) {
        const days = Number(id.slice(7)) || 0;
        state.ui.draft.appDaysAgo = days;
        state.ui.draft.appInput = formatYMD(interviewDateByOffset(state, -days));
        state.ui.draft.appliedChanged = true;
        state.ui.draft.timeErr = null;
    } else if (id.startsWith("et-day-")) {
        const v = id.slice(7);
        const date = v === "none" ? null : interviewDateByOffset(state, Number(v));
        const { time } = extractScheduleParts(
            state.ui.draft.ivInput,
            state,
            editInterviewDate(state, current),
            state.ui.draft.ivTime || "14:30"
        );
        state.ui.draft.ivDate = date;
        state.ui.draft.ivTime = time;
        state.ui.draft.ivInput = date === null ? "待约面" : `${formatYMD(date)} ${time}`;
        state.ui.draft.scheduleChanged = true;
        state.ui.draft.timeErr = null;
    } else if (id.startsWith("et-time-")) {
        const time = id.slice(8).replace("-", ":");
        const { date } = extractScheduleParts(
            state.ui.draft.ivInput,
            state,
            editInterviewDate(state, current),
            time
        );
        const nextDate = date !== null ? date : interviewDateByOffset(state, 0);
        state.ui.draft.ivDate = nextDate;
        state.ui.draft.ivTime = time;
        state.ui.draft.ivInput = `${formatYMD(nextDate)} ${time}`;
        state.ui.draft.scheduleChanged = true;
        state.ui.draft.timeErr = null;
    } else if (id.startsWith("et-dur-")) {
        state.ui.draft.ivDur = Number(id.slice(7)) || 60;
        state.ui.draft.scheduleChanged = true;
        state.ui.draft.timeErr = null;
    } else if (id === "save-edit-time" && state.ui.mode === "edit-time" && current) {
        const d = state.ui.draft;
        let nextApplied = null;
        if (d.appliedChanged || d.appDaysAgo != null) {
            if (typeof d.appInput === "string") {
                const parsedApp = parseDateInput(d.appInput, state);
                if (!parsedApp) {
                    d.etTab = "applied";
                    d.timeErr = "投递日期格式有误，如 2026-08-15";
                    return render(state);
                }
                nextApplied = parsedApp.ymd;
            } else if (d.appDaysAgo != null) {
                nextApplied = formatYMD(state.localNow - d.appDaysAgo * DAY_MS);
            }
        }
        let nextStart = null;
        let nextEnd = null;
        if (d.scheduleChanged) {
            if (typeof d.ivInput === "string") {
                const parsedIv = parseScheduleInput(d.ivInput, state, d.ivTime || "14:30");
                if (!parsedIv) {
                    d.etTab = "interview";
                    d.timeErr = "面试时间格式有误，如 2026-08-15 14:30";
                    return render(state);
                }
                nextStart = parsedIv.pending ? "待约面" : parsedIv.text;
                nextEnd = parsedIv.pending ? "" : addMinutesToTime(parsedIv.time, d.ivDur || 60);
            } else {
                const date = editInterviewDate(state, current);
                nextStart = date === null ? "待约面" : `${formatYMD(date)} ${d.ivTime}`;
                nextEnd = date === null ? "" : addMinutesToTime(d.ivTime, d.ivDur);
            }
        }
        if (nextApplied !== null) current.appliedAt = nextApplied;
        if (nextStart !== null) {
            current.startTime = nextStart;
            current.endTime = nextEnd;
        }
        current.updatedAt = state.now;
        state.ui.mode = "browse";
    } else if (id.startsWith("pick-co-")) {
        const c = state.companies[Number(id.slice(8))];
        if (c) state.ui.draft.company = c;
    } else if (id.startsWith("pick-ro-")) {
        const r = state.roles[Number(id.slice(8))];
        if (r) state.ui.draft.role = r;
    } else if (id.startsWith("pick-rd-")) {
        state.ui.draft.rounds = rounds(id.slice(8));
    } else if (id === "add-step-1") {
        state.ui.draft.step = 1;
        state.ui.optionPage = 0;
    } else if (id === "add-step-2" && (state.ui.draft.step === 3 || state.companies.length)) {
        state.ui.draft.step = 2;
        state.ui.optionPage = 0;
    } else if (id === "add-step-3" && state.roles.length) {
        state.ui.draft.step = 3;
        state.ui.draft.timeErr = null;
    } else if (id.startsWith("add-day-")) {
        const v = id.slice(8);
        state.ui.draft.timeErr = null;
        if (v === "none") {
            state.ui.draft.ivDayOffset = null;
            state.ui.draft.ivInput = "待约面";
        } else {
            const offset = Number(v);
            const { time } = extractScheduleParts(
                state.ui.draft.ivInput,
                state,
                interviewDateByOffset(state, offset),
                state.ui.draft.ivTime || "14:30"
            );
            state.ui.draft.ivDayOffset = offset;
            state.ui.draft.ivTime = time;
            state.ui.draft.ivInput = `${formatYMD(interviewDateByOffset(state, offset))} ${time}`;
        }
    } else if (id.startsWith("add-time-")) {
        const time = id.slice(9).replace("-", ":");
        const offset = state.ui.draft.ivDayOffset ?? 0;
        const { date } = extractScheduleParts(
            state.ui.draft.ivInput,
            state,
            interviewDateByOffset(state, offset),
            time
        );
        const nextDate = date !== null ? date : interviewDateByOffset(state, offset);
        if (date === null) state.ui.draft.ivDayOffset = offset;
        state.ui.draft.ivTime = time;
        state.ui.draft.ivInput = `${formatYMD(nextDate)} ${time}`;
        state.ui.draft.timeErr = null;
    } else if (id.startsWith("add-dur-")) {
        state.ui.draft.ivDur = Number(id.slice(8)) || 60;
        state.ui.draft.timeErr = null;
    } else if (id === "next-step" && state.ui.mode === "add" && state.ui.draft.step === 3) {
        const d = state.ui.draft;
        if (!d.company || !d.role) {
            d.step = d.company ? 2 : 1;
            state.ui.optionPage = 0;
            return render(state);
        }
        let startTime = "待约面";
        let endTime = "";
        let appliedAt = formatYMD(state.localNow);
        if (typeof d.ivInput === "string") {
            const parsed = parseScheduleInput(d.ivInput, state, d.ivTime || "14:30");
            if (!parsed) {
                d.timeErr = "时间格式有误，如 2026-08-15 14:30";
                return render(state);
            }
            if (!parsed.pending) {
                startTime = parsed.text;
                endTime = addMinutesToTime(parsed.time, d.ivDur || 60);
                if (parsed.localDate < interviewDateByOffset(state, 0)) appliedAt = parsed.ymd;
            }
        } else if (d.ivDayOffset !== null && d.ivDayOffset !== undefined) {
            startTime = `${formatYMD(state.localNow + d.ivDayOffset * DAY_MS)} ${d.ivTime || "14:30"}`;
            endTime = addMinutesToTime(d.ivTime || "14:30", d.ivDur || 60);
        }
        const newRec = {
            id: nextRecordId(state),
            company: d.company,
            role: d.role,
            totalTechRounds: d.rounds || 2,
            techPassed: 0,
            status: "流程中",
            group: "active",
            appliedAt,
            startTime,
            endTime,
            note: noteValue(d.note),
            updatedAt: state.now
        };
        state.records.unshift(newRec);
        state.ui.tab = "active";
        state.ui.selectedId = newRec.id;
        state.ui.mode = "browse";
    } else if (id === "cfg-tab-companies") {
        state.ui.cfgTab = "companies";
        state.ui.configText = "";
        state.ui.cfgMsg = null;
        state.ui.optionPage = 0;
    } else if (id === "cfg-tab-roles") {
        state.ui.cfgTab = "roles";
        state.ui.configText = "";
        state.ui.cfgMsg = null;
        state.ui.optionPage = 0;
    } else if (id === "previous-option-page" || id === "next-option-page") {
        state.ui.optionPage = Math.max(0, state.ui.optionPage + (id === "next-option-page" ? 1 : -1));
    } else if (id === "cfg-add-co" && state.ui.mode === "config") {
        const raw = state.ui.configText.trim();
        if (!raw || state.companies.includes(raw)) {
            state.ui.cfgMsg = { ok: false, text: raw ? `「${raw}」已存在` : "请输入公司名称" };
            return render(state);
        }
        state.removedCompanies = state.removedCompanies.filter(x => x !== raw);
        state.customCompanies = state.customCompanies.filter(c => companyName(c) !== raw);
        state.customCompanies.push(raw);
        state.ui.configText = "";
        state.ui.cfgMsg = { ok: true, text: `已添加公司「${raw}」` };
        const nextState = init({ ...input, storage: snapshot(state) });
        nextState.ui.optionPage = Math.floor(Math.max(0, nextState.companies.indexOf(raw)) / OPTIONS_PER_PAGE);
        return render(nextState);
    } else if (id === "cfg-add-ro" && state.ui.mode === "config") {
        const raw = state.ui.configText.trim();
        if (!raw || state.roles.includes(raw)) {
            state.ui.cfgMsg = { ok: false, text: raw ? `「${raw}」已存在` : "请输入岗位名称" };
            return render(state);
        }
        state.removedRoles = state.removedRoles.filter(x => x !== raw);
        if (!state.customRoles.includes(raw)) state.customRoles.push(raw);
        state.ui.configText = "";
        state.ui.cfgMsg = { ok: true, text: `已添加岗位「${raw}」` };
        const nextState = init({ ...input, storage: snapshot(state) });
        nextState.ui.optionPage = Math.floor(Math.max(0, nextState.roles.indexOf(raw)) / OPTIONS_PER_PAGE);
        return render(nextState);
    } else if (state.ui.mode === "config" && (id.startsWith("cfg-del-co-") || id.startsWith("cfg-del-ro-"))) {
        const index = Number(id.slice(11));
        const company = id.startsWith("cfg-del-co-");
        const key = company ? state.companies[index] : state.roles[index];
        if (key) state.ui.confirmDelete = { kind: company ? "company" : "role", key };
    } else if (id === "cfg-reset") {
        state.customCompanies = [];
        state.customRoles = [];
        state.removedCompanies = [];
        state.removedRoles = [];
        state.ui.cfgMsg = { ok: true, text: "已恢复默认选项" };
        state.ui.optionPage = 0;
        return render(init({ ...input, storage: snapshot(state) }));
    } else if (id.startsWith("set-round-") && current?.group === "active") {
        const target = id.slice(10);
        if (target === "hr") {
            current.techPassed = current.totalTechRounds || 2;
            current.status = "HR 面";
        } else {
            const n = Math.min(rounds(current.totalTechRounds), rounds(target, 1));
            if (current.techPassed === n && current.status !== "HR 面" && current.status !== "Offer") {
                current.techPassed = n - 1;
                current.status = current.techPassed === 0 ? "流程中" : `${ROUND_NAMES[current.techPassed - 1]}面过`;
            } else {
                current.techPassed = n;
                current.status = `${ROUND_NAMES[n - 1]}面过`;
            }
        }
        current.group = "active";
        current.updatedAt = state.now;
        state.ui.tab = "active";
    } else if (id === "rounds-inc" && current?.group === "active") {
        current.totalTechRounds = rounds(rounds(current.totalTechRounds) + 1);
        current.updatedAt = state.now;
    } else if (id === "rounds-dec" && current?.group === "active") {
        current.totalTechRounds = Math.max(1, current.techPassed || 0, rounds(current.totalTechRounds) - 1);
        current.updatedAt = state.now;
    } else if (id === "advance" && current?.group === "active") {
        if (current.status === "HR 面") {
            current.status = "Offer";
            current.group = "ended";
            state.ui.tab = "ended";
            state.ui.selectedId = current.id;
        } else if (current.status !== "Offer") {
            if ((current.techPassed || 0) < (current.totalTechRounds || 2)) {
                current.techPassed = (current.techPassed || 0) + 1;
                current.status = `${ROUND_NAMES[current.techPassed - 1]}面过`;
            } else {
                current.status = "HR 面";
            }
        }
        current.updatedAt = state.now;
    } else if (id === "jump-hr" && current?.group === "active") {
        current.status = "HR 面";
        current.updatedAt = state.now;
    } else if (id === "fail" && current?.group === "active") {
        if (current.status === "HR 面") {
            current.status = "HR 面挂";
        } else {
            const rIdx = Math.min(current.totalTechRounds || 2, (current.techPassed || 0) + 1);
            current.status = `${ROUND_NAMES[rIdx - 1]}面挂`;
        }
        current.group = "ended";
        current.updatedAt = state.now;
        state.ui.tab = "ended";
        state.ui.selectedId = current.id;
    } else if (id === "restore" && current?.group === "ended") {
        current.status = (current.status === "HR 面挂" || current.status === "Offer")
            ? "HR 面"
            : current.techPassed > 0 ? `${ROUND_NAMES[current.techPassed - 1]}面过` : "流程中";
        current.group = "active";
        current.updatedAt = state.now;
        state.ui.tab = "active";
        state.ui.selectedId = current.id;
    } else if (state.ui.mode === "browse" && (id === "ask-delete" || id.startsWith("del-"))) {
        const record = id === "ask-delete" ? current : list.find(row => row.id === id.slice(4));
        if (record) state.ui.confirmDelete = { kind: "record", key: record.id };
    } else if (id === "seed-demo" && state.ui.tab === "active" && !state.records.length) {
        state.records = [
            {
                id: "demo_1", company: "字节跳动", role: "前端开发",
                totalTechRounds: 3, techPassed: 1, status: "一面过", group: "active",
                appliedAt: formatYMD(state.localNow - 8 * DAY_MS),
                startTime: `${formatYMD(state.localNow + 2 * DAY_MS)} 14:30`, endTime: "15:30",
                note: "一面：\n1. React Fiber 调度\n2. 手写 Promise.allSettled\n二面重点看工程化优化。",
                updatedAt: state.now
            },
            {
                id: "demo_2", company: "小红书", role: "客户端",
                totalTechRounds: 2, techPassed: 2, status: "HR 面", group: "active",
                appliedAt: formatYMD(state.localNow - 12 * DAY_MS),
                startTime: `${formatYMD(state.localNow + 3 * DAY_MS)} 16:00`, endTime: "16:45",
                note: "两轮技术面已过，等 HR 面谈薪。",
                updatedAt: state.now
            }
        ];
        state.ui.selectedId = "demo_1";
    }

    return render(state);
}
