// 聚合搜索（画布版）：输入框 + 搜索按钮都在画布里。
//
// 为什么用画布：宿主的标准状态字段只有「多行 + Ctrl+Enter」才算提交，
// 单行字段的回车不会触发 action；只有画布字段专门处理了单行回车。
// 所以这里两个入口都留着：输入框回车触发 search，右侧「搜索」按钮也触发 search，
// 哪条路顺手用哪条。

const WIDTH = 387;
const PAD = 14;              // 画布左右留白
const TOP_BAR = { y: 4, h: 32 };
const ROW_TOP = 54;
const ROW_STEP = 36;
const ROW_HEIGHT = 30;
const CANVAS_HEIGHT = 204;

const FIELD = { x: PAD + 6, y: 8, h: 24 };
const BUTTON = { w: 66, h: 26, y: 7, gap: 10 };

const ENGINES = [
    {
        key: "bing",
        name: "必应",
        home: "https://cn.bing.com/",
        search: function (q) { return "https://cn.bing.com/search?q=" + encodeURIComponent(q); }
    },
    {
        key: "google",
        name: "谷歌",
        home: "https://www.google.com/",
        search: function (q) { return "https://www.google.com/search?q=" + encodeURIComponent(q); }
    },
    {
        key: "baidu",
        name: "百度",
        home: "https://www.baidu.com/",
        search: function (q) { return "https://www.baidu.com/s?wd=" + encodeURIComponent(q); }
    },
    {
        key: "bilibili",
        name: "哔哩哔哩",
        home: "https://search.bilibili.com/",
        search: function (q) { return "https://search.bilibili.com/all?keyword=" + encodeURIComponent(q); }
    }
];

function clip(text, limit) {
    const chars = Array.from(String(text));
    if (chars.length <= limit) return chars.join("");
    return chars.slice(0, limit - 1).join("") + "…";
}

// switch 设置没设置过时按默认 true 处理。
function enabled(settings) {
    return ENGINES.filter(function (engine) {
        const raw = settings[engine.key];
        return String(raw == null ? "true" : raw) !== "false";
    });
}

function canvasNodes(on, query) {
    const buttonX = WIDTH - PAD - BUTTON.w;
    const nodes = [
        { rect: [PAD, TOP_BAR.y, WIDTH - PAD * 2, TOP_BAR.h], r: 9, fill: "$card" },
        {
            rect: [buttonX, BUTTON.y, BUTTON.w, BUTTON.h],
            r: 8,
            fill: "$accent",
            hit: { action: "search" },
            hover: { fill: "#3F6BC4" }
        },
        {
            text: "提交",
            at: [buttonX + BUTTON.w / 2, BUTTON.y + 18],
            size: 13,
            align: "center",
            max_width: BUTTON.w,
            fill: "#FFFFFF"
        }
    ];
    on.forEach(function (engine, index) {
        const top = ROW_TOP + index * ROW_STEP;
        const url = query ? engine.search(query) : engine.home;
        const label = query ? engine.name + " 搜索 " + query : engine.name;
        nodes.push(
            {
                rect: [PAD, top, WIDTH - PAD * 2, ROW_HEIGHT],
                r: 8,
                fill: "#00000000",
                hit: { open: url },
                hover: { fill: "$track" }
            },
            { text: clip(label, 26), at: [PAD + 12, top + 20], size: 14, fill: "$text" },
            { text: "↗", at: [WIDTH - PAD - 20, top + 20], size: 14, fill: "$accent" }
        );
    });
    return nodes;
}

function build(input) {
    const settings = input.settings || {};
    const storage = input.storage || {};
    const title = String(settings.title || "聚合搜索").trim() || "聚合搜索";
    const query = String(storage.last || "").trim();
    const on = enabled(settings);

    if (on.length === 0) {
        return {
            status: {
                state: "idle",
                label: clip(title + " · 站点全关", 40),
                fields: [{ key: "q", label: "关键词", value: "", max: 60 }],
                actions: [{ id: "search", label: "搜索" }]
            },
            canvas: {
                height: 118,
                nodes: [
                    { rect: [PAD, TOP_BAR.y, WIDTH - PAD * 2, TOP_BAR.h], r: 9, fill: "$card" },
                    { text: "四个站点都被关掉了", at: [PAD + 12, 72], size: 13, fill: "$muted" },
                    { text: "到设置里至少打开一个", at: [PAD + 12, 96], size: 13, fill: "$muted" }
                ]
            },
            storage: { last: "" }
        };
    }

    return {
        status: {
            state: "running",
            label: clip(title + (query ? " · " + clip(query, 14) : ""), 40),
            fields: [{ key: "q", label: "关键词", value: query, max: 60 }],
            actions: [{ id: "search", label: "搜索" }]
        },
        canvas: {
            height: CANVAS_HEIGHT,
            nodes: canvasNodes(on, query)
        },
        storage: { last: query }
    };
}

function refresh(input) {
    return build(input);
}

function action(input) {
    const form = (input.action && input.action.form) || {};
    return build({ settings: input.settings, storage: { last: String(form.q || "") } });
}
