// apple时钟 · 岛仔插件
// 苹果「时钟」App 的世界时钟页：城市名 + 模拟表盘 + 数字时间。
// 每次 refresh 都从头运行，跨次需要的内容（上次的时区偏移）放进返回的 storage。

var DAY_MINUTES = 1440;
var APPLE_ORANGE = "#FF9F0A";
var MAX_CITIES = 4;

var ZONE_NAMES = {
    "America/Los_Angeles": "洛杉矶",
    "America/New_York": "纽约",
    "America/Chicago": "芝加哥",
    "Asia/Hong_Kong": "香港",
    "Asia/Shanghai": "北京",
    "Asia/Tokyo": "东京",
    "Asia/Seoul": "首尔",
    "Asia/Singapore": "新加坡",
    "Asia/Dubai": "迪拜",
    "Asia/Kolkata": "新德里",
    "Europe/London": "伦敦",
    "Europe/Paris": "巴黎",
    "Europe/Berlin": "柏林",
    "Europe/Moscow": "莫斯科",
    "Australia/Sydney": "悉尼",
    "Pacific/Auckland": "奥克兰"
};

function clip(text, max) {
    var chars = String(text === undefined || text === null ? "" : text)
        .replace(/[\x00-\x1f\x7f-\x9f]/g, "")
        .trim();
    var out = "";
    for (var i = 0; i < chars.length && out.length < max; i++) out += chars[i];
    return out;
}

function zoneName(zone) {
    if (ZONE_NAMES[zone]) return ZONE_NAMES[zone];
    var tail = zone.split("/").pop() || zone;
    return tail.replace(/_/g, " ");
}

function minutesOfDay(total) {
    return ((total % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
}

function hhmm(total) {
    var minutes = minutesOfDay(total);
    var hour = Math.floor(minutes / 60);
    var minute = minutes % 60;
    return (hour < 10 ? "0" + hour : "" + hour) + ":" + (minute < 10 ? "0" + minute : "" + minute);
}

function readCities(settings) {
    var raw = [];
    try {
        raw = JSON.parse(settings.cities || "[]");
    } catch (error) {
        raw = [];
    }
    if (!raw || typeof raw.length !== "number") raw = [];
    var cities = [];
    for (var i = 0; i < raw.length && cities.length < MAX_CITIES; i++) {
        var row = raw[i] || {};
        var zone = String(row.zone || "").trim();
        if (!zone) continue;
        var named = clip(row.name, 16);
        if (!named || named === "时区默认名") named = zoneName(zone);
        cities.push({ name: named || zone, zone: zone });
    }
    return cities;
}

// rotate 吃的就是 clock_angle 绑定：指针由宿主按分钟推进，脚本不用每秒重算
function dial(key, cx, cy, radius, binds, zone) {
    binds[key + "Hour"] = { clock_angle: { zone: zone, hand: "hour" } };
    binds[key + "Minute"] = { clock_angle: { zone: zone, hand: "minute" } };
    binds[key + "Time"] = { now: "HH:mm", zone: zone };

    var nodes = [{ circle: [cx, cy, radius], fill: "#000000", stroke: "#2C2C2E", width: 1 }];
    for (var i = 0; i < 12; i++) {
        var angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
        var major = i % 3 === 0;
        var inner = radius * (major ? 0.78 : 0.85);
        var outer = radius * 0.93;
        nodes.push({
            line: [
                cx + Math.cos(angle) * inner,
                cy + Math.sin(angle) * inner,
                cx + Math.cos(angle) * outer,
                cy + Math.sin(angle) * outer
            ],
            stroke: "#FFFFFF",
            width: major ? 1.6 : 0.9,
            cap: "round",
            opacity: major ? 0.9 : 0.42
        });
    }
    nodes.push({
        group: [{ line: [0, 0, 0, -radius * 0.5], stroke: "#FFFFFF", width: Math.max(2.4, radius / 9), cap: "round" }],
        translate: [cx, cy],
        rotate: { bind: key + "Hour" }
    });
    nodes.push({
        group: [{ line: [0, 0, 0, -radius * 0.72], stroke: "#FFFFFF", width: Math.max(1.6, radius / 14), cap: "round" }],
        translate: [cx, cy],
        rotate: { bind: key + "Minute" }
    });
    nodes.push({ circle: [cx, cy, Math.max(1.8, radius / 13)], fill: APPLE_ORANGE });
    return nodes;
}

function emptyCanvas(height, missing) {
    return {
        height: height,
        nodes: [
            { rect: [0, 0, 387, height], r: 18, fill: "#000000" },
            {
                text: missing ? "有城市缺少时区" : "还没有添加城市",
                at: [193, height / 2 - 4],
                size: 16,
                weight: 600,
                align: "center",
                fill: "#FFFFFF"
            },
            {
                text: "在插件设置里添加城市和时区",
                at: [193, height / 2 + 18],
                size: 11,
                align: "center",
                fill: "#8E8E93",
                max_width: 340
            }
        ]
    };
}

function refresh(input) {
    input = input || {};
    var settings = input.settings || {};
    var nowMs = isFinite(input.now) ? input.now : Date.now();
    var nowSec = Math.floor(nowMs / 1000);

    // 宿主给的时区表优先；缺失时退回上一次缓存在 storage 里的偏移
    var zones = input.zones || {};
    var prev = input.storage || {};
    var cached = prev.zones && typeof prev.zones === "object" ? prev.zones : {};

    var cities = readCities(settings);
    var offsetOf = function (zone) {
        var live = zones[zone];
        if (live && isFinite(live.offset_minutes)) return live.offset_minutes;
        if (isFinite(cached[zone])) return cached[zone];
        return null;
    };

    var usable = [];
    for (var i = 0; i < cities.length; i++) {
        if (offsetOf(cities[i].zone) === null) continue;
        usable.push(cities[i]);
    }
    var missing = cities.length - usable.length;

    var layout = usable.length <= 1
        ? { columns: 1, radius: 44, rowHeight: 152 }
        : { columns: 2, radius: 34, rowHeight: 134 };

    var binds = {};
    var canvas;
    if (!usable.length) {
        canvas = emptyCanvas(missing ? 132 : 120, missing > 0);
    } else {
        var rows = Math.ceil(usable.length / layout.columns);
        var height = Math.max(120, rows * layout.rowHeight);
        var cell = 387 / layout.columns;
        var nodes = [{ rect: [0, 0, 387, height], r: 18, fill: "#000000" }];

        for (var index = 0; index < usable.length; index++) {
            var city = usable[index];
            var key = "c" + index;
            var column = index % layout.columns;
            var rowY = Math.floor(index / layout.columns) * layout.rowHeight;
            var cx = (column + 0.5) * cell;
            var nameY = rowY + 22;
            var centerY = nameY + 11 + layout.radius;

            nodes.push({
                text: clip(city.name, 12),
                at: [cx, nameY],
                max_width: cell - 14,
                size: layout.columns === 1 ? 13 : 12,
                weight: 600,
                align: "center",
                fill: "#FFFFFF"
            });

            var dialNodes = dial(key, cx, centerY, layout.radius, binds, city.zone);
            for (var d = 0; d < dialNodes.length; d++) nodes.push(dialNodes[d]);

            nodes.push({
                text: "{" + key + "Time}",
                at: [cx, centerY + layout.radius + 19],
                size: layout.columns === 1 ? 24 : 20,
                weight: 600,
                align: "center",
                fill: "#FFFFFF"
            });
        }
        canvas = { height: height, binds: binds, nodes: nodes };
    }

    // 常驻位：第一个城市的小表盘 + 时间
    var pinned = null;
    if (usable.length) {
        var pinBinds = {};
        var pinCity = usable[0];
        var pinNodes = [{ rect: [0, 0, 119, 22], r: 11, fill: "#131417" }];
        var small = dial("pin", 12, 11, 8.5, pinBinds, pinCity.zone);
        for (var p = 0; p < small.length; p++) pinNodes.push(small[p]);
        pinNodes.push({
            text: "{pinTime}  " + clip(pinCity.name, 6),
            at: [26, 15],
            size: 11,
            weight: 600,
            max_width: 88,
            fill: "#FFFFFF"
        });
        pinned = { canvas: { width: 119, fit_width: true, binds: pinBinds, nodes: pinNodes } };
    }

    // 记下这次用到的偏移，下次宿主没给 zones 也能画
    var zoneSnapshot = {};
    for (var z = 0; z < usable.length; z++) {
        var offset = offsetOf(usable[z].zone);
        if (offset !== null) zoneSnapshot[usable[z].zone] = offset;
    }

    var localOffset = input.tz && isFinite(input.tz.offset_minutes) ? input.tz.offset_minutes : 0;

    return {
        status: {
            state: usable.length ? "running" : "idle",
            label: usable.length ? "世界时钟 · " + usable[0].name : "还没有添加城市",
            summary: usable.length
                ? usable.length + " 个城市 · 本机 " + hhmm(Math.floor(nowSec / 60) + localOffset)
                : "在插件设置里添加城市和时区",
            observed_at: nowSec
        },
        canvas: canvas,
        pinned: pinned,
        storage: {
            zones: zoneSnapshot,
            seen_at: nowSec
        }
    };
}
