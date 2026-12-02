// 时区速览 · MIT License，许可见同目录 LICENSE。
// 所有时间均由输入时刻和宿主时区数据计算；两次调用之间只依赖 storage。
const WC_MINUTE = 60000;
const WC_DAY = 86400000;
const WC_NAMES = {
    "Asia/Shanghai": "北京", "Asia/Hong_Kong": "香港", "Asia/Taipei": "台北",
    "Asia/Kolkata": "新德里", "Asia/Calcutta": "新德里",
    "Asia/Kathmandu": "加德满都", "Asia/Katmandu": "加德满都",
    "Asia/Tokyo": "东京", "Asia/Seoul": "首尔", "Asia/Singapore": "新加坡",
    "Asia/Dubai": "迪拜", "Asia/Bangkok": "曼谷", "Asia/Jakarta": "雅加达",
    "Europe/London": "伦敦", "Europe/Paris": "巴黎", "Europe/Berlin": "柏林",
    "Europe/Moscow": "莫斯科", "America/New_York": "纽约",
    "America/Los_Angeles": "洛杉矶", "America/Chicago": "芝加哥",
    "America/Toronto": "多伦多", "America/Vancouver": "温哥华",
    "Australia/Sydney": "悉尼", "Australia/Adelaide": "阿德莱德",
    "Pacific/Auckland": "奥克兰", "UTC": "协调世界时", "Etc/UTC": "协调世界时"
};
const WC_DEFAULTS = [
    { name: "北京", zone: "Asia/Shanghai" },
    { name: "伦敦", zone: "Europe/London" },
    { name: "纽约", zone: "America/New_York" },
    { name: "东京", zone: "Asia/Tokyo" }
];

function wcText(value, max) {
    return Array.from(String(value == null ? "" : value)
        .replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "").trim())
        .slice(0, max).join("");
}

function wcPad(value) { return String(value).padStart(2, "0"); }
function wcSwitch(value, fallback) { return value == null ? fallback : String(value) === "true"; }

function wcZone(zones, name) {
    const aliases = { "Asia/Kolkata": "Asia/Calcutta", "Asia/Calcutta": "Asia/Kolkata",
        "Asia/Kathmandu": "Asia/Katmandu", "Asia/Katmandu": "Asia/Kathmandu" };
    const info = zones[name] || zones[aliases[name]];
    return info && Number.isInteger(info.offset_minutes) && Math.abs(info.offset_minutes) <= 840
        ? { offset: info.offset_minutes, dst: info.dst === true } : null;
}

function wcUtc(offset) {
    return "UTC" + (offset < 0 ? "−" : "+") + wcPad(Math.floor(Math.abs(offset) / 60))
        + ":" + wcPad(Math.abs(offset) % 60);
}

function wcDifference(delta) {
    if (delta === 0) return "同一时间";
    const hours = Math.floor(Math.abs(delta) / 60);
    const minutes = Math.abs(delta) % 60;
    return (delta > 0 ? "快" : "慢") + (hours ? hours + "小时" : "")
        + (minutes ? minutes + "分" : "");
}

function wcParts(now, offset, format) {
    const date = new Date(now + offset * WC_MINUTE);
    const hour = date.getUTCHours();
    const minute = date.getUTCMinutes();
    return {
        date: date.getUTCFullYear() + "-" + wcPad(date.getUTCMonth() + 1) + "-" + wcPad(date.getUTCDate()),
        weekday: date.getUTCDay(),
        week: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getUTCDay()],
        minutes: hour * 60 + minute,
        day: Math.floor((now + offset * WC_MINUTE) / WC_DAY),
        time: format === "12" ? wcPad(hour % 12 || 12) + ":" + wcPad(minute)
            + (hour < 12 ? " AM" : " PM") : wcPad(hour) + ":" + wcPad(minute)
    };
}

function wcDayLabel(delta) {
    return ({ "-2": "前天", "-1": "昨天", "0": "今天", "1": "明天", "2": "后天" })[String(delta)]
        || (delta > 0 ? "+" : "") + delta + "天";
}

function wcTimeSetting(value, fallback) {
    const text = String(value == null ? fallback : value).trim()
        .replace(/[０-９]/g, function (digit) { return String(digit.charCodeAt(0) - 0xff10); })
        .replace(/：/g, ":");
    const match = /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(text);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function wcWork(parts, settings) {
    const start = wcTimeSetting(settings.work_start, "09:00");
    const end = wcTimeSetting(settings.work_end, "18:00");
    if (start === null || end === null || start === end) return { label: "检查工作时段", color: "$muted" };
    const overnight = start > end;
    const active = overnight ? parts.minutes >= start || parts.minutes < end
        : parts.minutes >= start && parts.minutes < end;
    // 跨午夜的班次按开班日判断工作日，例如周五夜班延续至周六清晨。
    const workday = overnight && parts.minutes < end ? (parts.weekday + 6) % 7 : parts.weekday;
    const days = String(settings.workdays == null ? "1,2,3,4,5" : settings.workdays)
        .split(",").map(Number);
    const dayNumber = workday === 0 ? 7 : workday;
    if (!days.includes(dayNumber)) return { label: "休息日", color: "$muted" };
    return active ? { label: "工作时段", color: "#56B998" }
        : { label: "非工作时段", color: "$muted" };
}

function wcState(input) {
    const settings = input.settings || {};
    const zones = input.zones || {};
    const storage = input.storage && typeof input.storage === "object" && !Array.isArray(input.storage)
        ? input.storage : {};
    const now = Number(input.now);
    const format = settings.time_format === "12" ? "12" : "24";
    const notices = [];
    const tz = input.tz || {};
    const localOffset = Number.isInteger(tz.offset_minutes) && Math.abs(tz.offset_minutes) <= 840
        ? tz.offset_minutes : null;
    // 预设值本身使用 IANA 名称，宿主才能为所选基准提供夏令时数据。
    // 保留 custom / local 及 reference_zone，兼容旧版本保存的设置。
    const referenceMode = settings.reference_mode || "Asia/Shanghai";
    const referenceZone = wcText(referenceMode === "custom"
        ? settings.reference_zone || "Asia/Shanghai" : referenceMode, 80);
    const referenceInfo = wcZone(zones, referenceZone);
    let reference;
    if (referenceMode === "local") {
        reference = localOffset === null ? null : { offset: localOffset, name: "本机时间" };
    } else {
        reference = referenceInfo ? { offset: referenceInfo.offset, name: WC_NAMES[referenceZone] || referenceZone } : null;
    }
    if (!reference && localOffset !== null) {
        reference = { offset: localOffset, name: "本机时间" };
        notices.push("基准时区不可用，已用本机时间");
    }
    if (wcSwitch(settings.show_work, true)) {
        const start = wcTimeSetting(settings.work_start, "09:00");
        const end = wcTimeSetting(settings.work_end, "18:00");
        if (start === null || end === null) notices.push("工作时间格式有误，请输入24小时制时间，例如09:00、18:00");
        else if (start === end) notices.push("工作开始与结束时间不能相同，请修改工作时段");
    }
    let configured;
    try {
        configured = settings.cities == null ? WC_DEFAULTS : JSON.parse(settings.cities);
        if (!Array.isArray(configured)) throw new Error("需要地区列表");
    } catch (_) {
        configured = [];
        notices.push("地区列表格式有误，请在设置中重新添加");
    }
    if (configured.length > 10) notices.push("仅显示前十个地区");
    const cities = [];
    let invalid = 0;
    if (Number.isFinite(now) && Math.abs(now) < 8e15 && reference) {
        const referenceDay = wcParts(now, reference.offset, format).day;
        configured.slice(0, 10).forEach(function (row) {
            if (!row || typeof row !== "object") { invalid++; return; }
            const zone = wcText(row.zone, 80);
            const info = wcZone(zones, zone);
            if (!zone || !info) { invalid++; return; }
            const supplied = wcText(row.name, 24);
            const name = supplied && supplied !== "时区默认名" ? supplied
                : WC_NAMES[zone] || zone.split("/").pop().replace(/_/g, " ");
            const parts = wcParts(now, info.offset, format);
            const city = {
                index: cities.length, name: name, zone: zone, offset: info.offset, dst: info.dst,
                parts: parts, dayLabel: wcDayLabel(parts.day - referenceDay),
                difference: wcDifference(info.offset - reference.offset)
            };
            city.work = wcWork(parts, settings);
            city.copy = name + "：" + parts.date + " " + parts.week + " " + parts.time
                + "（" + wcUtc(info.offset) + "，" + zone + (info.dst ? "，夏令时" : "") + "）";
            cities.push(city);
        });
    } else {
        notices.push("时间或基准时区不可用");
    }
    if (invalid) notices.push(invalid + "个无效地区已跳过，请检查时区");
    const saved = cities.find(function (city) {
        return city.zone === storage.selected_zone && city.name === storage.selected_name;
    });
    const selected = saved || cities[0];
    const pinned = settings.pinned_mode === "first" ? cities[0] : selected;
    return {
        settings: settings, now: now, format: format, cities: cities, pinned: pinned,
        reference: reference, notices: notices,
        storage: selected ? { selected_zone: selected.zone, selected_name: selected.name }
            : { selected_zone: wcText(storage.selected_zone, 80), selected_name: wcText(storage.selected_name, 24) }
    };
}

function wcTextNode(id, text, x, y, size, color, extra) {
    return Object.assign({ id: id, text: text, at: [x, y], size: size, fill: color || "$text" }, extra || {});
}

function wcClockIcon(x, y, color) {
    return [
        { circle: [x, y, 7], stroke: color, width: 1.3 },
        { line: [x, y - 4, x, y], stroke: color, width: 1.3, cap: "round" },
        { line: [x, y, x + 3, y + 1.8], stroke: color, width: 1.3, cap: "round" }
    ];
}

function wcTimeLabel(city, key, state, binds) {
    if (state.format === "12") return city.parts.time;
    binds[key] = { now: "HH:mm", zone: city.zone };
    return "{" + key + "}";
}

function wcPinned(state) {
    const city = state.pinned;
    if (!city) return null;
    const showName = wcSwitch(state.settings.pinned_name, true);
    const name = wcText(city.name, state.format === "12" ? 4 : 6);
    const binds = {};
    const value = wcTimeLabel(city, "pinTime", state, binds);
    return { canvas: {
        width: showName ? 152 : (state.format === "12" ? 98 : 77), fit_width: true,
        binds: binds,
        nodes: wcClockIcon(9, 11, "$accent").concat([
            wcTextNode("pinned-time", (showName ? name + " " : "") + value, 22, 15, 12, "$text",
                { max_width: showName ? 128 : 74, weight: 700, roll: true })
        ])
    } };
}

function wcCanvas(state) {
    const settings = state.settings;
    const city = state.pinned;
    const binds = {};
    if (!city) {
        return { height: 124, nodes: [
            { rect: [4, 4, 379, 112], r: 14, fill: "$card" },
            wcTextNode("empty-title", "还没有可显示的地区", 20, 38, 16, "$text", { weight: 700 }),
            wcTextNode("empty-help", state.notices[0] || "在插件设置中添加名称和时区", 20, 68, 12, "$muted", { max_width: 342 }),
            wcTextNode("empty-tip", "例如：北京 · Asia/Shanghai", 20, 94, 11, "$muted")
        ] };
    }
    const showDate = wcSwitch(settings.show_date, true);
    const showUtc = wcSwitch(settings.show_utc, true);
    const showDifference = wcSwitch(settings.show_difference, true);
    const showWork = wcSwitch(settings.show_work, true);
    const selectable = settings.pinned_mode !== "first";
    // 保留原地区索引供点击动作使用，顶部地区不再在列表中重复展示。
    const remaining = state.cities.filter(function (row) {
        return row.zone !== city.zone || row.name !== city.name;
    });
    const height = remaining.length ? Math.min(360, 174 + remaining.length * 70)
        : state.notices.length ? 162 : 147;
    const viewport = remaining.length ? height - 174 : 0;
    const nodes = [
        wcTextNode("heading", "常驻地区", 12, 21, 11, "$muted"),
        { rect: [78, 6, 36, 21], r: 6, fill: "$track", hit: { copy: city.copy },
            hover: { hint: "复制当地日期和时间", opacity: 0.8 } },
        wcTextNode("hero-copy", "复制", 96, 20, 9, "$muted", { align: "center" }),
        wcTextNode("reference", "基准：" + wcText(state.reference.name, 18), 375, 21, 10, "$muted",
            { align: "right", max_width: 240 }),
        { rect: [4, 32, 379, 103], r: 14, fill: "$card" },
        { rect: [4, 49, 3, 64], r: 1.5, fill: "$accent" },
        wcTextNode("hero-name", city.name, 19, 60, 17, "$text", { weight: 700, max_width: 156 }),
        wcTextNode("hero-zone", city.zone, 19, 81, 10, "$muted", { max_width: 172 }),
        wcTextNode("hero-time", wcTimeLabel(city, "heroTime", state, binds), 368, 78,
            state.format === "12" ? 28 : 37, "$text", { weight: 700, align: "right", max_width: 168, roll: true })
    ];
    const info = [];
    if (showUtc) info.push(wcUtc(city.offset));
    if (showDifference) info.push(city.difference);
    if (city.dst) info.push("夏令时");
    nodes.push(wcTextNode("hero-info", info.join(" · "), 19, 108, 10, "$muted", { max_width: 345 }));
    if (showWork) nodes.push(wcTextNode("hero-work", city.work.label, 19, 125, 10,
        city.work.color, { max_width: 90 }));
    if (showDate) nodes.push(wcTextNode("hero-date", city.parts.date + " " + city.parts.week
        + " · " + city.dayLabel, 368, 125, 10, "$muted", { align: "right", max_width: 250 }));
    const rows = [];
    remaining.forEach(function (row, listIndex) {
        const index = row.index;
        const top = listIndex * 70;
        const group = [
            { rect: [0, 0, 379, 66], r: 10, fill: "$bg" },
            wcTextNode("name-" + index, row.name, 12, 21, 14, "$text", { weight: 650, max_width: 150 }),
            wcTextNode("time-" + index, wcTimeLabel(row, "time" + index, state, binds), 367, 24,
                state.format === "12" ? 18 : 23, "$text", { weight: 700, align: "right", max_width: 120, roll: true })
        ];
        if (showWork) group.push(wcTextNode("work-" + index, row.work.label, 169, 20, 10, row.work.color, { max_width: 72 }));
        const date = showDate ? row.parts.date.slice(5) + " " + row.parts.week + " · " + row.dayLabel : row.zone;
        group.push(wcTextNode("date-" + index, date, 12, 40, 10, "$muted", { max_width: 310 }));
        const metadata = [];
        if (showUtc) metadata.push(wcUtc(row.offset));
        if (showDifference) metadata.push(row.difference);
        if (row.dst) metadata.push("夏令时");
        group.push(wcTextNode("offset-" + index, metadata.join(" · ") || row.zone, 12, 57, 10,
            "$muted", { max_width: 306 }));
        if (selectable) group.push({ rect: [0, 0, 327, 66], fill: "#00000000",
            hit: { action: "pin_" + index }, hover: { hint: "将“" + wcText(row.name, 14) + "”设为常驻" } });
        group.push({ rect: [334, 36, 35, 25], r: 6, fill: "$track", hit: { copy: row.copy },
            hover: { hint: "复制当地日期和时间", opacity: 0.8 } });
        group.push(wcTextNode("copy-" + index, "复制", 351.5, 52, 10, "$muted", { align: "center" }));
        rows.push({ id: "row-" + index, group: group, translate: [4, top] });
    });
    if (remaining.length) nodes.push({ group: rows, translate: [0, 147], clip: [0, 0, 387, viewport],
        scroll: { axis: "y", content: remaining.length * 70 } });
    if (remaining.length || state.notices.length) {
        let hint = state.notices.length ? state.notices.join("；")
            : selectable ? "点地区切换常驻" : "常驻固定为列表第一项";
        if (!state.notices.length && remaining.length * 70 > viewport) hint += " · 列表可滚动";
        nodes.push(wcTextNode("footer", hint, 12, height - 6, 9, "$muted", { max_width: 364 }));
    }
    return { height: height, binds: binds, nodes: nodes };
}

function wcOutput(state) {
    const status = {
        state: state.cities.length ? "running" : "idle",
        label: "时区速览",
        summary: state.pinned ? state.pinned.name + " " + state.pinned.parts.time : "请添加有效地区",
        note: state.cities.length ? "各地区时间由本机时区数据换算；工作时段按自定星期和时间判断，不包含公共假期。"
            : "请在插件设置里添加地区。"
    };
    if (state.notices.length) status.alert = state.notices.join("；").slice(0, 120);
    const result = { status: status, canvas: wcCanvas(state), pinned: wcPinned(state), storage: state.storage };
    if (Number.isFinite(state.now) && Math.abs(state.now) < 8e15) {
        result.next_refresh_at = (Math.floor(state.now / WC_MINUTE) + 1) * 60;
    }
    return result;
}

function refresh(input) { return wcOutput(wcState(input || {})); }

function action(input) {
    const state = wcState(input || {});
    const match = /^pin_([0-9])$/.exec(String(input && input.action && input.action.id || ""));
    if (match && state.settings.pinned_mode !== "first") {
        const chosen = state.cities[Number(match[1])];
        if (chosen) {
            state.pinned = chosen;
            state.storage = { selected_zone: chosen.zone, selected_name: chosen.name };
        }
    }
    return wcOutput(state);
}
