/*
MIT LICENSE

Copyright (c) 2026 Resin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/

const HOT_PAGE_SIZE = 6;
const CUSTOM_PAGE_SIZE = 6;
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
const BODY_BOTTOM = FOOTER_Y - 8;
const NOTE_FONT_SIZE = 12;
const SCROLL_TEXT_BAND = 48;
const SCROLL_TEXT_MARGIN = 18;
const PROBLEM_URL = /^https:\/\/(leetcode\.cn|leetcode\.com)\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/description)?\/?(?:[?#].*)?$/i;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;
const THEME = {
    hot: {accent: "#5B9BFF", hover: "#74ABFF", tint: "#5B9BFF22", border: "#5B9BFF45"},
    custom: {accent: "#A47CF3", hover: "#B997F8", tint: "#A47CF322", border: "#A47CF345"},
    freq: {accent: "#E87B35", hover: "#F29050", tint: "#E87B3522", border: "#E87B3555"}
};

function themeFor(tab) {
    return tab === "custom" ? THEME.custom : tab === "freq" ? THEME.freq : THEME.hot;
}
const FIELD_STYLES = {
    "输入": {color: "#5B9BFF", bg: "#5B9BFF14", border: "#5B9BFF38"},
    "输出": {color: "#34C78A", bg: "#34C78A14", border: "#34C78A38"},
    "约束": {color: "#F59E0B", bg: "#F59E0B14", border: "#F59E0B38"},
    "样例": {color: "#A47CF3", bg: "#A47CF314", border: "#A47CF338"}
};
const SAMPLE_JSON = JSON.stringify({
    questions: [
        {
            category: "动态规划",
            number: 198,
            slug: "house-robber",
            title: "打家劫舍",
            description: "给定非负整数数组表示每间房的金额，不能连续偷相邻房屋，求最高总金额。",
            input: "整数数组 nums",
            output: "最高总金额（整数）",
            constraints: "1 <= nums.length <= 100，0 <= nums[i] <= 400",
            example: "1. [1,2,3,1] -> 4\n2. [2,7,9,3,1] -> 12",
            url: "https://leetcode.cn/problems/house-robber/"
        }
    ]
}, null, 2);
const COMPACT_SAMPLE_JSON = "{\"category\":\"二分查找\",\"number\":69,\"slug\":\"sqrtx\",\"title\":\"x 的平方根\",\"description\":\"非负整数 x，求算术平方根的整数部分\",\"input\":\"非负整数 x\",\"output\":\"平方根整数部分\",\"constraints\":\"0<=x<=2^31-1\",\"example\":\"x=8 -> 2\"}";

function sanitizeMultiline(raw, max = 200) {
    if (typeof raw !== "string" || !raw) return "";
    const normalized = raw.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
    return [...normalized]
        .filter(ch => ch === "\n" || (ch >= " " && ch !== "\x7f" && !(ch >= "\x80" && ch <= "\x9f")))
        .slice(0, max)
        .join("");
}
// 全面适配岛仔宿主的主题语义色（$card / $track / $text / $muted / $dim / $accent）。
const COLOR = {
    panel: "$card",
    button: "$track",
    hover: "$track",
    line: "$track",
    accent: "$accent",
    accentHover: "#74ABFF",
    accentInk: "#FFFFFF",
    text: "$text",
    muted: "$muted",
    dim: "$dim",
    inverse: "$bg",
    success: "#34C78A",
    error: "#FF8787",
    editor: "#1B1D24",
    code: "#EDEDF2"
};
const LANGUAGES = {
    text: "纯文本", python: "Python", javascript: "JavaScript", typescript: "TypeScript",
    java: "Java", c: "C", cpp: "C++", csharp: "C#", go: "Go", rust: "Rust",
    kotlin: "Kotlin", swift: "Swift", ruby: "Ruby", sql: "SQL"
};
const SYNTAX_COLORS = {
    comment: "#A0AAA0", keyword: "#E8B4F8", string: "#BBDDA3", char: "#BBDDA3",
    number: "#A7CEF1", boolean: "#A7CEF1", function: "#FFD9A0",
    "class-name": "#F2CF97", builtin: "#AEDDE0", operator: "#F5BC9F", punctuation: "#C9C9D3"
};

function languageId(value) {
    return Object.hasOwn(LANGUAGES, value) ? value : "text";
}

function label(text, x, y, options = {}) {
    return {text, at: [x, y], size: 11, fill: COLOR.text, ...options};
}

function panel(rect, fill, options = {}) {
    return {rect, r: 7, fill, ...options};
}

function lineIcon(path, stroke, width = 1.35) {
    return {path, stroke, width, cap: "round"};
}

function button(text, x, y, width, hit, kind = "neutral", options = {}) {
    const h = options.height ?? 24;
    const active = kind === "active";
    const primary = kind === "primary";
    const card = kind === "card";
    const fill = primary ? COLOR.accent : active ? COLOR.text : card ? COLOR.panel : COLOR.button;
    const color = primary ? COLOR.accentInk : active ? COLOR.inverse : COLOR.text;
    const hoverFill = primary ? COLOR.accentHover : COLOR.hover;
    const box = panel([x, y, width, h], fill, {r: options.r ?? 6});
    if (hit) {
        box.hit = typeof hit === "string" ? {action: hit} : hit;
        if (!active) box.hover = {fill: hoverFill};
    }
    const textX = options.icon ? x + width / 2 + 6 : x + width / 2;
    const nodes = [box];
    if (options.icon) nodes.push(lineIcon(options.icon, color, options.iconWidth ?? 1.35));
    nodes.push(label(text, textX, y + h / 2 + 3.5, {
        align: "center",
        size: options.size ?? 10.5,
        fill: color,
        weight: options.weight ?? 600
    }));
    return nodes;
}

function iconButton(x, y, width, height, hit, path, stroke = COLOR.text, fill = COLOR.button) {
    const box = panel([x, y, width, height], fill, {r: 6});
    if (hit) {
        box.hit = typeof hit === "string" ? {action: hit} : hit;
        box.hover = {fill: COLOR.hover};
    }
    return [box, lineIcon(path, stroke, 1.4)];
}

function titleFor(question) {
    return question.number ? question.number + ". " + question.title : question.title;
}

function textAdvance(char, size) {
    // 按常见比例字体估算字符宽，避免把英文/标点高估太多导致右侧大面积留白。
    if (char.codePointAt(0) >= 128) return size * 1.02;
    if (/[MWmw@%&]/.test(char)) return size * 0.88;
    if (/[A-Z]/.test(char)) return size * 0.68;
    if (/[ iltrfj1.,:;'\"!()[\]{}|/\\-]/.test(char)) return size * 0.38;
    return size * 0.58;
}

function wrap(text, maxWidth, size, options = {}) {
    const firstWidth = maxWidth;
    const nextWidth = options.nextWidth ?? maxWidth;
    const scale = (options.weight ?? 400) >= 600 ? 1.06 : 1;
    return text.split("\n").flatMap((line, lineIdx) => {
        const lines = [];
        let current = "";
        let width = 0;
        let limit = lineIdx === 0 ? firstWidth : nextWidth;
        for (const char of line) {
            const charWidth = textAdvance(char, size) * scale;
            if (current && width + charWidth > limit) {
                // 尽量在空格处断行，避免把英文单词（如 target）拦腰截断。
                if (/[A-Za-z0-9_]/.test(char)) {
                    const spaceIdx = current.lastIndexOf(" ");
                    if (spaceIdx > 0 && spaceIdx >= Math.floor(current.length * 0.4)) {
                        const head = current.slice(0, spaceIdx);
                        const tail = current.slice(spaceIdx + 1) + char;
                        lines.push(head);
                        limit = nextWidth;
                        current = tail;
                        width = 0;
                        for (const c of current) width += textAdvance(c, size) * scale;
                        continue;
                    }
                }
                lines.push(current);
                limit = nextWidth;
                current = char === " " ? "" : char;
                width = current ? charWidth : 0;
                continue;
            }
            current += char;
            width += charWidth;
        }
        lines.push(current);
        return lines;
    });
}

function paragraph(nodes, text, x, y, width, options = {}) {
    const size = options.size ?? 11;
    const lineHeight = options.lineHeight ?? 16;
    const lines = wrap(text, width, size);
    for (const [index, line] of lines.entries()) {
        if (line) nodes.push(label(line, x, y + index * lineHeight, {size, weight: options.weight ?? 400, fill: options.fill ?? COLOR.text, max_width: width}));
    }
    return y + lines.length * lineHeight;
}

function normalizeImportedQuestion(raw) {
    if (!raw || typeof raw !== "object") return null;
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title) return null;
    const description = typeof raw.description === "string" && raw.description.trim()
        ? raw.description.trim()
        : (typeof raw.prompt === "string" ? raw.prompt.trim() : "");
    if (!description) return null;
    const rawUrl = typeof raw.url === "string" ? raw.url.trim() : "";
    const urlMatch = rawUrl ? PROBLEM_URL.exec(rawUrl) : null;
    if (rawUrl && !urlMatch) return null;
    const rawSlug = typeof raw.slug === "string" ? raw.slug.trim().toLowerCase() : "";
    const slug = urlMatch
        ? urlMatch[2].toLowerCase()
        : (SLUG_RE.test(rawSlug) ? rawSlug : "custom-" + textHash(title + "|" + description));
    const url = urlMatch
        ? "https://" + urlMatch[1].toLowerCase() + "/problems/" + slug + "/"
        : (SLUG_RE.test(rawSlug) ? "https://leetcode.cn/problems/" + slug + "/" : "");
    const category = typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : "默认";
    const number = Number.isInteger(raw.number) && raw.number > 0 ? raw.number : undefined;
    const item = {slug, title, category, description, url};
    if (number) item.number = number;
    for (const key of ["input", "output", "constraints", "example"]) {
        if (typeof raw[key] === "string" && raw[key].trim()) item[key] = raw[key].trim();
    }
    return item;
}

function parseImportSource(source, existingQuestions) {
    if (!source || source.status === "unconfigured") {
        return {status: "unconfigured", ready: [], duplicates: 0, invalid: 0};
    }
    if (source.status !== "ready" || typeof source.text !== "string") {
        return {status: "unavailable", sourceStatus: source.status ?? "unknown", ready: [], duplicates: 0, invalid: 0};
    }
    let parsed;
    try {
        parsed = JSON.parse(source.text);
    } catch {
        return {status: "invalid_json", ready: [], duplicates: 0, invalid: 0};
    }
    const items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.questions) ? parsed.questions : null);
    if (!items) {
        return {status: "invalid_shape", ready: [], duplicates: 0, invalid: 0};
    }
    const seen = new Set(existingQuestions.map(q => q.slug));
    const ready = [];
    let duplicates = 0;
    let invalid = 0;
    for (const item of items) {
        const normalized = normalizeImportedQuestion(item);
        if (!normalized) {
            invalid++;
            continue;
        }
        if (seen.has(normalized.slug)) {
            duplicates++;
            continue;
        }
        seen.add(normalized.slug);
        ready.push(normalized);
    }
    return {status: "ready", ready, duplicates, invalid, total: items.length};
}

function customTopicsFor(custom) {
    const folders = [...new Set(custom.map(q => (typeof q.category === "string" && q.category.trim()) ? q.category.trim() : "默认"))];
    return ["全部", ...folders];
}

function freqQuestionsFor(bundled, custom, starredSlugs) {
    const bySlug = new Map();
    for (const q of [...bundled, ...custom]) bySlug.set(q.slug, q);
    const out = [];
    const seen = new Set();
    for (const slug of starredSlugs) {
        if (seen.has(slug)) continue;
        const q = bySlug.get(slug);
        if (q) {
            seen.add(slug);
            out.push(q);
        }
    }
    return out;
}

function freqTopicsFor(freqQuestions) {
    const cats = [...new Set(freqQuestions.map(q => (typeof q.category === "string" && q.category.trim()) ? q.category.trim() : "默认"))];
    return ["全部高频", ...cats];
}

function syncFreq(state) {
    state.freqQuestions = freqQuestionsFor(state.bundled, state.custom, state.starredSlugs);
    state.freqTopics = freqTopicsFor(state.freqQuestions);
    if (!state.freqTopics.includes(state.ui.freqTopic)) state.ui.freqTopic = "全部高频";
}

function validateNumberAndUrl(draft) {
    if (draft.number && !/^\d+$/.test(draft.number)) return "题号请填写纯数字（如：79），或留空。";
    if (draft.url && !PROBLEM_URL.exec(draft.url)) return "力扣链接格式无效（可留空，或填 https://leetcode.cn/problems/...）。";
    return null;
}

function textHash(str) {
    let h = 2166136261;
    const s = String(str ?? "");
    for (let i = 0; i < s.length; i++) {
        h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    }
    return h.toString(16);
}

function init(input) {
    const saved = input.storage ?? {};
    const settings = input.settings ?? {};
    const bundled = Object.values(input.data ?? {}).flatMap(file => file.questions ?? []);
    let custom = saved.customQuestions ?? [];
    let lastSourceHash = saved.lastSourceHash ?? null;
    const source = input.source ?? null;
    if (source?.status === "ready" && typeof source.text === "string") {
        const hash = textHash(source.text);
        if (hash !== lastSourceHash) {
            const info = parseImportSource(source, [...bundled, ...custom]);
            if (info.status === "ready") {
                if (info.ready.length > 0) custom = [...custom, ...info.ready];
                lastSourceHash = hash;
            }
        }
    }
    const topics = [...new Set(bundled.map(question => question.category))];
    const customTopics = customTopicsFor(custom);
    const starredSlugs = Array.isArray(saved.starredSlugs) ? [...new Set(saved.starredSlugs.filter(s => typeof s === "string" && s))] : [];
    const freqQuestions = freqQuestionsFor(bundled, custom, starredSlugs);
    const freqTopics = freqTopicsFor(freqQuestions);
    const ui = saved.ui ?? {};
    const defaultTab = ["hot", "custom", "freq"].includes(settings.default_tab) ? settings.default_tab : "hot";
    const defaultLanguage = languageId(settings.default_language || "python") === "text" ? "python" : languageId(settings.default_language);
    const openNoteFirst = settings.open_note_first === true || settings.open_note_first === "true";
    const pinnedMode = ["current", "idea", "progress", "rotate", "off"].includes(settings.pinned_mode)
        ? settings.pinned_mode : "current";
    const pinnedShowStatus = settings.pinned_show_status !== "false" && settings.pinned_show_status !== false;
    const focusPush = settings.focus_push !== "false" && settings.focus_push !== false;
    const settingChanged = saved.lastDefaultTab && saved.lastDefaultTab !== defaultTab;
    const initialTab = settingChanged ? defaultTab : (["hot", "custom", "freq"].includes(ui.tab) ? ui.tab : defaultTab);
    return {
        saved, bundled, custom, lastSourceHash, topics, customTopics,
        starredSlugs, freqQuestions, freqTopics,
        defaultTab,
        defaultLanguage,
        openNoteFirst,
        pinnedMode,
        pinnedShowStatus,
        focusPush,
        lastFocusId: saved.lastFocusId ?? null,
        notice: undefined,
        settings,
        source,
        notes: saved.notesBySlug ?? {},
        ui: {
            tab: initialTab,
            topic: topics.includes(ui.topic) ? ui.topic : topics[0],
            customTopic: customTopics.includes(ui.customTopic) ? ui.customTopic : "全部",
            freqTopic: freqTopics.includes(ui.freqTopic) ? ui.freqTopic : "全部高频",
            page: settingChanged ? 0 : (ui.page ?? 0),
            slug: settingChanged ? null : ((saved.ui ? ui.slug : saved.selectedSlug) ?? null),
            mode: settingChanged ? "browse" : (ui.mode ?? "browse"),
            returnTab: ui.returnTab,
            returnSlug: ui.returnSlug,
            returnMode: ui.returnMode,
            addStep: Number.isInteger(ui.addStep) ? ui.addStep : 0,
            addDraft: ui.addDraft ?? {},
            importDraft: typeof ui.importDraft === "string" ? sanitizeMultiline(ui.importDraft) : "",
            editingSlug: ui.editingSlug ?? null,
            confirmDelete: ui.confirmDelete ?? null,
            draft: ui.draft
        }
    };
}

function noteFor(state, question) {
    return Object.prototype.hasOwnProperty.call(state.notes, question.slug) ? state.notes[question.slug] : null;
}

function pageSizeFor(state) {
    return state.ui.tab === "custom" ? CUSTOM_PAGE_SIZE : HOT_PAGE_SIZE;
}

function visibleQuestions(state) {
    if (state.ui.tab === "custom") {
        if (state.ui.customTopic === "全部") return state.custom;
        return state.custom.filter(q => ((q.category && q.category.trim()) || "默认") === state.ui.customTopic);
    }
    if (state.ui.tab === "freq") {
        if (state.ui.freqTopic === "全部高频") return state.freqQuestions;
        return state.freqQuestions.filter(q => ((q.category && q.category.trim()) || "默认") === state.ui.freqTopic);
    }
    return state.bundled.filter(question => question.category === state.ui.topic);
}

function selection(state) {
    const pageSize = pageSizeFor(state);
    const questions = visibleQuestions(state);
    const count = Math.max(1, Math.ceil(questions.length / pageSize));
    const index = questions.findIndex(question => question.slug === state.ui.slug);
    const page = Number.isInteger(state.ui.page) ? Math.max(0, Math.min(state.ui.page, count - 1)) : 0;
    state.ui.page = index >= 0 ? Math.floor(index / pageSize) : page;
    const list = questions.slice(state.ui.page * pageSize, (state.ui.page + 1) * pageSize);
    const question = list.find(item => item.slug === state.ui.slug) ?? list[0] ?? null;
    state.ui.slug = question?.slug ?? null;
    return {list, question, count, pageSize};
}

function sidebar(nodes, state, context) {
    const {ui} = state;
    const theme = themeFor(ui.tab);
    const activeTopic = ui.tab === "hot" ? ui.topic : ui.tab === "custom" ? ui.customTopic : ui.freqTopic;
    const starredSet = new Set(state.starredSlugs);
    const ty = PANEL_TOP + PAD;
    if (activeTopic) {
        nodes.push({
            rect: [LEFT_X, ty, LEFT_INNER_W, 22], r: 6, fill: theme.tint, stroke: theme.border, width: 1,
            hit: {action: "topics"}, hover: {fill: COLOR.button}
        });
        nodes.push(label(activeTopic, LEFT_X + 8, ty + 14.5, {size: 10, weight: 650, fill: theme.accent, max_width: LEFT_INNER_W - 22}));
        nodes.push(lineIcon(`M${LEFT_X + LEFT_INNER_W - 13} ${ty + 9.5} L${LEFT_X + LEFT_INNER_W - 9.5} ${ty + 13} L${LEFT_X + LEFT_INNER_W - 6} ${ty + 9.5}`, theme.accent, 1.3));
    }
    const firstRowY = ty + 27;
    const listBottom = context.count > 1 ? BODY_BOTTOM : HEIGHT - PAD;
    const listNodes = [];
    let y = firstRowY;
    for (const [index, question] of context.list.entries()) {
        const selected = question.slug === ui.slug;
        const showStar = ui.tab !== "freq" && starredSet.has(question.slug);
        const textX = LEFT_X + (selected ? 11 : 7);
        const weight = selected ? 650 : 500;
        const lineHeight = 13.5;
        const nextLineW = LEFT_INNER_W - (selected ? 15 : 11);
        const firstLineW = nextLineW - (showStar ? 12 : 0);
        const lines = wrap(titleFor(question), firstLineW, 10, {nextWidth: nextLineW, weight});
        const rowH = lines.length === 1 ? 25 : 10 + lines.length * lineHeight;
        listNodes.push(panel([LEFT_X, y, LEFT_INNER_W, rowH], selected ? theme.tint : "#00000000", {
            r: 6,
            hit: {action: "row-" + index},
            hover: selected ? undefined : {fill: COLOR.hover}
        }));
        if (selected) {
            listNodes.push(panel([LEFT_X + 4, y + 5, 3, rowH - 10], theme.accent, {r: 1.5}));
        }
        const baseY = lines.length === 1 ? y + 16 : y + 14.5;
        for (const [li, line] of lines.entries()) {
            if (line) {
                listNodes.push(label(line, textX, baseY + li * lineHeight, {
                    size: 10,
                    weight,
                    fill: selected ? theme.accent : COLOR.text
                }));
            }
        }
        if (showStar) {
            listNodes.push(label("★", LEFT_X + LEFT_INNER_W - 7, baseY, {
                align: "center", size: 9.5, fill: THEME.freq.accent
            }));
        }
        y += rowH + 3;
    }
    const listEnd = y > firstRowY ? y - 3 : firstRowY;
    if (listEnd > listBottom) {
        nodes.push({
            id: "sidebar-" + ui.tab + "-" + ui.page,
            clip: [LEFT_X, firstRowY, LEFT_INNER_W, listBottom - firstRowY],
            scroll: {axis: "y", content: listEnd - firstRowY + 4},
            group: scrollContent(listNodes, LEFT_X, LEFT_INNER_W)
        });
    } else {
        nodes.push(...listNodes);
    }
    if (context.count > 1) {
        if (ui.page > 0) {
            nodes.push(...iconButton(
                LEFT_X, FOOTER_Y, 26, FOOTER_H, "previous",
                `M${LEFT_X + 15} ${FOOTER_Y + 8} L${LEFT_X + 11} ${FOOTER_Y + 12} L${LEFT_X + 15} ${FOOTER_Y + 16}`
            ));
        }
        nodes.push(label((ui.page + 1) + "/" + context.count, LEFT_W / 2, FOOTER_Y + 15.5, {
            align: "center", size: 10, fill: COLOR.muted
        }));
        if (ui.page + 1 < context.count) {
            const nx = LEFT_W - PAD - 26;
            nodes.push(...iconButton(
                nx, FOOTER_Y, 26, FOOTER_H, "next",
                `M${nx + 11} ${FOOTER_Y + 8} L${nx + 15} ${FOOTER_Y + 12} L${nx + 11} ${FOOTER_Y + 16}`
            ));
        }
    }
}

function boundedNode(node) {
    const key = node.at ? "at" : node.rect ? "rect" : node.circle ? "circle" : node.translate ? "translate" : null;
    if (!key) return node;
    const y = node[key][1];
    if (y <= 1500) return node;
    const segments = Math.floor(y / 1500);
    const coords = [...node[key]];
    coords[1] = y - segments * 1500;
    let group = {...node, [key]: coords};
    for (let index = 0; index < segments; index++) {
        group = {translate: [0, 1500], group: [group]};
    }
    return group;
}

function scrollContent(content, x, width) {
    const nodes = [];
    let band = null;
    for (const node of content) {
        if (!node.at) {
            band = null;
            nodes.push(boundedNode(node));
            continue;
        }
        const [textX, textY] = node.at;
        const top = Math.floor(textY / SCROLL_TEXT_BAND) * SCROLL_TEXT_BAND;
        if (band?.top !== top) {
            const group = [];
            band = {top, group};
            // 让宿主在排版之前跳过离屏文字，留出字形高度防止裁掉字的边缘。
            nodes.push(boundedNode({
                translate: [0, top],
                clip: [x, -SCROLL_TEXT_MARGIN, width, SCROLL_TEXT_BAND + SCROLL_TEXT_MARGIN * 2],
                group
            }));
        }
        band.group.push({...node, at: [textX, textY - top]});
    }
    return nodes;
}

function body(nodes, content, end, scrollId, x = CONTENT_X, width = CONTENT_W, top = BODY_TOP) {
    const height = BODY_BOTTOM - top;
    if (end > top + height) {
        nodes.push({
            id: scrollId,
            clip: [x, top, width, height],
            scroll: {axis: "y", content: end - top + 4},
            group: scrollContent(content, x, width)
        });
    } else {
        nodes.push(...content);
    }
}

function questionBody(nodes, question, index, mode, hasNote, tab, confirmDelete = false, isStarred = false) {
    const content = [];
    const isCustom = tab === "custom";
    const theme = themeFor(tab);
    const rightBadgeW = isCustom
        ? (confirmDelete ? 96 : (hasNote ? 134 : 100))
        : (hasNote ? 78 : 26);
    const titleSize = 14;
    const titleLineHeight = 19;
    const titleLines = wrap(titleFor(question), CONTENT_W - rightBadgeW - 6, titleSize, {
        nextWidth: CONTENT_W,
        weight: 700
    });
    for (const [li, line] of titleLines.entries()) {
        if (line) {
            content.push(label(line, CONTENT_X, BODY_TOP + 13 + li * titleLineHeight, {
                size: titleSize, weight: 700
            }));
        }
    }
    if (isCustom && confirmDelete) {
        const cancelX = CONTENT_X + CONTENT_W - 36;
        const confirmX = CONTENT_X + CONTENT_W - 94;
        content.push(
            panel([confirmX, BODY_TOP - 1, 54, 19], "#E05252", {r: 4, hit: {action: "confirm-delete-custom"}, hover: {fill: "#F06565"}}),
            label("确认删除", confirmX + 27, BODY_TOP + 12, {align: "center", size: 9.5, weight: 650, fill: "#FFFFFF"}),
            panel([cancelX, BODY_TOP - 1, 36, 19], COLOR.line, {r: 4, hit: {action: "cancel-delete-custom"}, hover: {fill: COLOR.hover}}),
            label("取消", cancelX + 18, BODY_TOP + 12, {align: "center", size: 9.5, weight: 600, fill: COLOR.muted})
        );
    } else {
        if (isCustom) {
            const delX = CONTENT_X + CONTENT_W - 34;
            const editX = CONTENT_X + CONTENT_W - 72;
            content.push(
                panel([editX, BODY_TOP - 1, 34, 19], theme.tint, {r: 4, hit: {action: "edit-custom"}, hover: {fill: theme.border}}),
                label("编辑", editX + 17, BODY_TOP + 12, {align: "center", size: 9.5, weight: 600, fill: theme.accent}),
                panel([delX, BODY_TOP - 1, 34, 19], "#FF6B6B22", {r: 4, hit: {action: "delete-custom"}, hover: {fill: "#FF6B6B40"}}),
                label("删除", delX + 17, BODY_TOP + 12, {align: "center", size: 9.5, weight: 600, fill: "#FF8787"})
            );
        }
        if (hasNote) {
            const bw = isCustom ? 32 : 50;
            const bx = CONTENT_X + CONTENT_W - (isCustom ? 108 : 50);
            content.push(
                panel([bx, BODY_TOP - 1, bw, 19], "#34C78A28", {r: 4}),
                label(isCustom ? "已写" : "已写思路", bx + bw / 2, BODY_TOP + 12, {align: "center", size: 9.5, weight: 650, fill: COLOR.success})
            );
        }
        const starX = CONTENT_X + CONTENT_W - (isCustom ? (hasNote ? 134 : 98) : (hasNote ? 76 : 22));
        content.push(
            panel([starX, BODY_TOP - 1, 22, 19], isStarred ? THEME.freq.tint : COLOR.line, {
                r: 4,
                hit: {action: "toggle-freq"},
                hover: {fill: isStarred ? THEME.freq.border : COLOR.hover},
                ...(isStarred ? {stroke: THEME.freq.border, width: 1} : {})
            }),
            label(isStarred ? "★" : "☆", starX + 11, BODY_TOP + 12.5, {
                align: "center", size: 11, weight: 700, fill: isStarred ? THEME.freq.accent : COLOR.muted
            })
        );
    }
    let y = BODY_TOP + 32 + (titleLines.length - 1) * titleLineHeight;
    if (isCustom && confirmDelete) {
        const tipText = hasNote
            ? "删除后将保留已有思路，再次导入同题可自动恢复"
            : "确认移除该自选题？（若已写思路将保留）";
        content.push(
            {rect: [CONTENT_X, y - 8, CONTENT_W, 21], r: 5, fill: "#F59E0B18", stroke: "#F59E0B45", width: 1},
            label(tipText, CONTENT_X + 7, y + 6, {size: 9.5, weight: 600, fill: "#F59E0B", max_width: CONTENT_W - 14, lines: 1})
        );
        y += 24;
    }
    const reqText = question.description ?? question.prompt ?? "";
    if (reqText) {
        content.push(label("要求：", CONTENT_X, y, {size: 11.5, weight: 700, fill: COLOR.text}));
        y = paragraph(content, reqText, CONTENT_X + 36, y, CONTENT_W - 36 - 4, {size: 11.5, lineHeight: 16.5, fill: COLOR.muted}) + 5;
    }
    const fieldSize = 11.5;
    const fieldLineHeight = 16.5;
    for (const [key, value] of [
        ["输入", question.input], ["输出", question.output],
        ["约束", question.constraints], ["样例", question.example]
    ]) {
        if (!value) continue;
        const st = FIELD_STYLES[key];
        const lines = wrap(value, CONTENT_W - 41, fieldSize);
        const boxH = Math.max(25, lines.length * fieldLineHeight + 8.5);
        content.push({rect: [CONTENT_X, y, CONTENT_W, boxH], r: 5, fill: st.bg, stroke: st.border, width: 1});
        content.push(label(key, CONTENT_X + 6, y + 16, {size: fieldSize, weight: 700, fill: st.color}));
        for (const [li, line] of lines.entries()) {
            if (line) content.push(label(line, CONTENT_X + 36, y + 16 + li * fieldLineHeight, {size: fieldSize, fill: COLOR.text, max_width: CONTENT_W - 41}));
        }
        y += boxH + 5;
    }
    body(nodes, content, y, "question-" + index);
    const showingRequirements = mode === "requirements";
    const title = showingRequirements ? "返回思路" : hasNote ? "翻开我的思路" : "写下我的思路";
    const action = showingRequirements || hasNote ? "show-note" : "edit";
    if (question.url) {
        const linkX = CONTENT_X + 118;
        nodes.push(
            {rect: [CONTENT_X, FOOTER_Y, 112, FOOTER_H], r: 6, fill: theme.accent, hit: {action}, hover: {fill: theme.hover}},
            label(title, CONTENT_X + 56, FOOTER_Y + 16, {align: "center", size: 11, weight: 650, fill: COLOR.accentInk}),
            ...button("进入原题", linkX, FOOTER_Y, CONTENT_W - 118, {open: question.url}, "neutral", {
                size: 11,
                icon: `M${linkX + 18} ${FOOTER_Y + 10} V${FOOTER_Y + 16} H${linkX + 25} M${linkX + 21} ${FOOTER_Y + 8} H${linkX + 26} V${FOOTER_Y + 13} M${linkX + 21} ${FOOTER_Y + 13} L${linkX + 26} ${FOOTER_Y + 8}`
            })
        );
    } else {
        nodes.push(
            {rect: [CONTENT_X, FOOTER_Y, CONTENT_W, FOOTER_H], r: 6, fill: theme.accent, hit: {action}, hover: {fill: theme.hover}},
            label(title, CONTENT_X + CONTENT_W / 2, FOOTER_Y + 16, {align: "center", size: 11, weight: 650, fill: COLOR.accentInk})
        );
    }
}

const CODE_KEYWORDS = {
    common: new Set(["if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "try", "catch", "finally", "throw", "new", "class", "struct", "enum", "interface", "import", "from", "export", "const", "let", "var", "function", "def", "fn", "func", "pub", "public", "private", "protected", "static", "void", "int", "long", "float", "double", "char", "bool", "boolean", "string", "str", "auto", "in", "as", "is", "not", "and", "or", "yield", "async", "await", "pass", "lambda", "with", "elif", "except", "raise", "global", "match", "impl", "trait", "mut", "self", "this", "super", "extends", "implements", "package", "using", "namespace", "template", "typename", "virtual", "override", "final", "const_cast", "typedef", "type", "val", "fun", "when", "defer", "go", "select", "chan", "range", "end", "then", "elsif", "unless", "SELECT", "FROM", "WHERE", "INSERT", "UPDATE", "DELETE", "JOIN", "ON", "GROUP", "BY", "ORDER", "LIMIT", "AS", "AND", "OR", "NOT", "IN", "NULL"]),
    builtins: new Set(["len", "range", "print", "println", "min", "max", "sum", "abs", "sorted", "enumerate", "zip", "map", "filter", "list", "dict", "set", "tuple", "int", "str", "float", "bool", "Math", "Array", "Object", "Set", "Map", "String", "Number", "console", "vector", "unordered_map", "unordered_set", "deque", "priority_queue", "sort", "push_back", "pop_back", "size", "empty", "begin", "end", "Vec", "HashMap", "HashSet", "Option", "Result", "Some", "None", "Ok", "Err", "fmt", "append", "make", "copy", "System", "Collections", "Arrays", "List", "Integer"]),
    booleans: new Set(["true", "false", "True", "False", "null", "None", "nil", "undefined", "NULL", "TRUE", "FALSE"])
};

function codeTokens(code, language) {
    if (language === "text") return [code];
    const tokens = [];
    const hashComment = language === "python" || language === "ruby";
    const dashComment = language === "sql";
    let i = 0;
    const n = code.length;
    while (i < n) {
        const ch = code[i];
        const next = code[i + 1] || "";
        if ((hashComment && ch === "#") || (dashComment && ch === "-" && next === "-") || (!hashComment && ch === "/" && next === "/")) {
            let j = code.indexOf("\n", i);
            if (j === -1) j = n;
            tokens.push({type: "comment", content: code.slice(i, j)});
            i = j;
            continue;
        }
        if (!hashComment && ch === "/" && next === "*") {
            let j = code.indexOf("*/", i + 2);
            j = j === -1 ? n : j + 2;
            tokens.push({type: "comment", content: code.slice(i, j)});
            i = j;
            continue;
        }
        if (ch === '"' || ch === "'" || ch === "`") {
            const triple = code.slice(i, i + 3) === ch.repeat(3);
            const delim = triple ? ch.repeat(3) : ch;
            let j = i + delim.length;
            while (j < n) {
                if (code[j] === "\\") { j += 2; continue; }
                if (triple ? code.slice(j, j + 3) === delim : code[j] === ch || code[j] === "\n") {
                    if (triple) j += 3;
                    else if (code[j] === ch) j += 1;
                    break;
                }
                j++;
            }
            const isJsonKey = ch === '"' && !triple && /^\s*:/.test(code.slice(j, j + 16));
            tokens.push({type: isJsonKey ? "builtin" : (ch === "'" && !triple && j - i <= 4 ? "char" : "string"), content: code.slice(i, j)});
            i = j;
            continue;
        }
        if (/[0-9]/.test(ch)) {
            const m = /^(?:0[xXbBoO][0-9a-fA-F_]+|[0-9][0-9_]*(?:\.[0-9_]+)?(?:[eE][+-]?[0-9_]+)?)[uUlLfFdD]*/.exec(code.slice(i));
            tokens.push({type: "number", content: m[0]});
            i += m[0].length;
            continue;
        }
        if (/[A-Za-z_$]/.test(ch)) {
            const m = /^[A-Za-z0-9_$]+/.exec(code.slice(i));
            const word = m[0];
            i += word.length;
            if (CODE_KEYWORDS.booleans.has(word)) tokens.push({type: "boolean", content: word});
            else if (CODE_KEYWORDS.common.has(word) || (language === "sql" && CODE_KEYWORDS.common.has(word.toUpperCase()))) tokens.push({type: "keyword", content: word});
            else if (CODE_KEYWORDS.builtins.has(word)) tokens.push({type: "builtin", content: word});
            else if (code[i] === "(") tokens.push({type: "function", content: word});
            else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) tokens.push({type: "class-name", content: word});
            else tokens.push(word);
            continue;
        }
        if ("+-*/%=!<>&|^~?:".includes(ch)) {
            const m = /^[+\-*/%=!<>&|^~?:]+/.exec(code.slice(i));
            tokens.push({type: "operator", content: m[0]});
            i += m[0].length;
            continue;
        }
        if ("{}[]();,.".includes(ch)) {
            tokens.push({type: "punctuation", content: ch});
            i++;
            continue;
        }
        let j = i + 1;
        while (j < n && !/[A-Za-z0-9_$"'`#/\-+*%!=<>|&^~?:{}[\]();,.]/.test(code[j])) j++;
        tokens.push(code.slice(i, j));
        i = j;
    }
    return tokens;
}

function codeBlock(nodes, code, language, x, top, width) {
    const glyphs = [];
    const lineHeight = 15.5;
    const inset = 10;
    let y = top + 15;
    let column = x + inset;

    function draw(token, fill) {
        if (Array.isArray(token)) {
            for (const item of token) draw(item, fill);
        } else if (typeof token === "string") {
            for (const ch of token.replace(/\t/g, "    ")) {
                if (ch === "\n") {
                    column = x + inset;
                    y += lineHeight;
                    continue;
                }
                const advance = ch.codePointAt(0) < 128 ? 6.6 : 11.5;
                if (column + advance > x + width - inset) {
                    column = x + inset;
                    y += lineHeight;
                }
                if (ch.trim()) glyphs.push(label(ch, column + advance / 2, y, {size: 10.5, align: "center", fill}));
                column += advance;
            }
        } else {
            draw(token.content, SYNTAX_COLORS[token.type] ?? fill);
        }
    }
    draw(codeTokens(code, language), COLOR.code);
    const height = y - top + 9;
    for (let offset = 0; offset < height; offset += 1200) {
        nodes.push(panel([x, top + offset, width, Math.min(1200, height - offset)], COLOR.editor, {
            r: 6, stroke: "#FFFFFF1A", width: 1
        }));
    }
    nodes.push(...glyphs);
    return top + height;
}

function noteToMarkdown(note) {
    if (!note) return "";
    if (typeof note.markdown === "string") return note.markdown;
    const parts = [];
    if (note.idea) parts.push(note.idea);
    if (note.code && note.code.trim()) {
        const lang = languageId(note.language);
        parts.push("```" + (lang === "text" ? "" : lang) + "\n" + note.code + "\n```");
    }
    return parts.join("\n\n");
}

const MARKDOWN_INLINE = new RegExp([
    /\\(?<escaped>[\\`*_[\]{}()#+.!>~-])/.source,
    /(?<!`)(?<ticks>`+)(?!`)(?<code>.+?)(?<!`)\k<ticks>(?!`)/.source,
    /(?<!\*)(?<stars>\*{1,3})(?![\s*])(?<starText>.+?)(?<![\s\\])\k<stars>(?!\*)/.source,
    /(?<!\w)(?<underscores>_{1,3})(?![\s_])(?<underscoreText>.+?)(?<![\s\\])\k<underscores>(?!\w)/.source
].join("|"), "g");

function markdownSpans(text, weight) {
    const spans = [];
    let end = 0;
    for (const match of text.matchAll(MARKDOWN_INLINE)) {
        if (match.index > end) spans.push({text: text.slice(end, match.index), weight});
        const {escaped, code, stars, underscores, starText, underscoreText} = match.groups;
        const emphasis = stars ?? underscores;
        if (emphasis) {
            const emphasisWeight = emphasis.length > 1 ? 700 : 600;
            spans.push(...markdownSpans(starText ?? underscoreText, Math.max(weight, emphasisWeight)));
        } else {
            spans.push({text: escaped ?? code, weight, code: code !== undefined});
        }
        end = match.index + match[0].length;
    }
    if (end < text.length) spans.push({text: text.slice(end), weight});
    return spans;
}

function markdownLine(content, text, x, y, width, size = NOTE_FONT_SIZE, weight = 400) {
    const lineHeight = size + 5;
    let offset = 0;
    for (const span of markdownSpans(text, weight)) {
        const padding = span.code ? 2 : 0;
        let segment = "";
        let segmentWidth = 0;
        function drawSegment() {
            if (!segment) return;
            const segmentX = x + offset;
            const hasText = Boolean(segment.trim());
            const boxPad = hasText ? padding : 0;
            if (hasText) {
                if (span.code) {
                    content.push(panel([segmentX, y - size + 1, segmentWidth + 2 * boxPad, size + 2], COLOR.editor, {r: 2}));
                }
                content.push(label(segment, segmentX + boxPad, y, {
                    size, weight: span.weight, fill: span.code ? COLOR.code : COLOR.text
                }));
            }
            offset += segmentWidth + 2 * boxPad;
            segment = "";
            segmentWidth = 0;
        }
        for (const char of span.text) {
            const advance = char === " " ? size * 0.4 : textAdvance(char, size);
            if (offset + segmentWidth > 0 && offset + segmentWidth + advance + 2 * padding > width) {
                drawSegment();
                offset = 0;
                y += lineHeight;
                if (char === " ") continue;
            }
            segment += char;
            segmentWidth += advance;
        }
        drawSegment();
    }
    return y + lineHeight;
}

function renderMarkdown(content, markdown, x, startY, width, options = {}) {
    const allowCopy = options.allowCopy !== false;
    const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
    let y = startY;
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*([a-zA-Z0-9_+-]*)[ \t]*$/.exec(line);
        if (fence) {
            const marker = fence[1];
            const closingFence = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}[ \\t]*$`);
            const rawLang = fence[2].toLowerCase();
            const alias = rawLang === "py" ? "python" : rawLang === "js" ? "javascript" : rawLang === "ts" ? "typescript" : rawLang === "c++" ? "cpp" : rawLang === "cs" ? "csharp" : rawLang;
            const lang = languageId(alias);
            const codeLines = [];
            i++;
            while (i < lines.length && !closingFence.test(lines[i])) {
                codeLines.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++;
            const code = codeLines.join("\n");
            if (allowCopy) {
                const copyX = x + width - 48;
                content.push(label(LANGUAGES[lang], x, y + 10, {size: 9, fill: COLOR.muted}));
                content.push(...button("复制", copyX, y - 3, 48, {copy: code}, "neutral", {
                    height: 18, size: 9,
                    icon: `M${copyX + 9} ${y + 3} H${copyX + 14} V${y + 8} H${copyX + 9} Z M${copyX + 11} ${y + 1} H${copyX + 16} V${y + 6}`,
                    iconWidth: 1.1
                }));
                y += 18;
            } else {
                content.push(label(LANGUAGES[lang], x, y + 8, {size: 8.5, fill: COLOR.muted}));
                y += 12;
            }
            y = codeBlock(content, code || " ", lang, x, y, width) + 6;
            continue;
        }
        if (!line.trim()) {
            y += 5;
            i++;
            continue;
        }
        const heading = /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line);
        if (heading) {
            const level = heading[1].length;
            const size = Math.max(NOTE_FONT_SIZE, 17 - level);
            const text = heading[2].replace(/[ \t]+#+[ \t]*$/, "").trim();
            y = markdownLine(content, text, x, y, width, size, 700) + 2;
            i++;
            continue;
        }
        // 中文输入法下键入的全角大于号或书名号，带空格时也用作引用开头。
        const quote = /^ {0,3}(?:>[ \t]?|[＞》][ \t]+)(.*)$/.exec(line);
        if (quote) {
            const end = markdownLine(content, quote[1], x + 9, y, width - 9);
            content.push(panel([x, y - NOTE_FONT_SIZE + 1, 2, end - y - 3], COLOR.accent, {r: 1}));
            y = end + 2;
            i++;
            continue;
        }
        const item = /^[ \t]*([-+*]|\d{1,9}[.)])[ \t]+(.+)$/.exec(line);
        if (item) {
            const marker = item[1];
            const ordered = marker.length > 1;
            const indent = ordered ? marker.length * textAdvance("0", NOTE_FONT_SIZE) + 4 : 11;
            if (ordered) {
                content.push(label(marker, x, y, {size: NOTE_FONT_SIZE, fill: COLOR.muted}));
            } else {
                content.push({circle: [x + 3, y - 4, 1.7], fill: COLOR.accent});
            }
            y = markdownLine(content, item[2], x + indent, y, width - indent) + 1;
            i++;
            continue;
        }
        y = markdownLine(content, line, x, y, width) + 2;
        i++;
    }
    return y;
}

function noteBody(nodes, question, note, index) {
    const content = [];
    const titleSize = 13.5;
    const titleLineHeight = 18;
    const titleLines = wrap(titleFor(question), CONTENT_W - 70, titleSize, {
        nextWidth: CONTENT_W,
        weight: 700
    });
    for (const [li, line] of titleLines.entries()) {
        if (line) {
            content.push(label(line, CONTENT_X, BODY_TOP + 12 + li * titleLineHeight, {
                size: titleSize, weight: 700
            }));
        }
    }
    content.push(...button("题目要求", CONTENT_X + CONTENT_W - 64, BODY_TOP - 2, 64, "requirements", "neutral", {height: 20, size: 9.5}));
    const md = noteToMarkdown(note);
    const y = renderMarkdown(content, md, CONTENT_X, BODY_TOP + 34 + (titleLines.length - 1) * titleLineHeight, CONTENT_W);
    body(nodes, content, y, "note-" + index);
    nodes.push(
        ...button("编辑思路", CONTENT_X, FOOTER_Y, 108, "edit", "primary"),
        ...button("收起思路", CONTENT_X + 115, FOOTER_Y, CONTENT_W - 115, "hide-note")
    );
}

function formHeader(nodes, caption, subtitle) {
    nodes.push(panel([0, 0, WIDTH, HEIGHT], COLOR.panel, {r: 10}));
    nodes.push(label(caption, 24, 21, {size: 14, weight: 700, max_width: 190, lines: 1}));
    if (subtitle) {
        nodes.push(label(subtitle, 24, 37, {size: 9.5, fill: COLOR.muted, max_width: 339, lines: 1}));
    }
}

function editBody(nodes, question, form, alert) {
    formHeader(nodes, "编辑思路", titleFor(question));
    const rawValue = form.note ?? form.markdown ?? "";
    // 多行字段接受换行符和可打印字符，旧笔记的换行和缩进在回填时转换。
    const editable = rawValue.replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
    const value = [...editable].slice(0, 200).join("");

    nodes.push(...button("刷新预览", 295, 7, 68, "refresh-preview", "neutral", {height: 21, size: 9.5}));
    nodes.push(panel([24, 48, 168, 184], COLOR.line, {r: 6}));

    const previewX = 200;
    const previewW = 163;
    nodes.push({rect: [previewX, 48, previewW, 184], r: 6, fill: "#00000000", stroke: COLOR.line, width: 1});
    if (value.trim()) {
        const previewContent = [];
        const endY = renderMarkdown(previewContent, value, previewX + 6, 68, previewW - 12, {allowCopy: false});
        nodes.push({
            id: "edit-preview",
            clip: [previewX + 2, 50, previewW - 4, 180],
            ...(endY > 230 ? {scroll: {axis: "y", content: endY - 50 + 6}} : {}),
            group: scrollContent(previewContent, previewX + 2, previewW - 4)
        });
    } else {
        paragraph(nodes, "试试 # 标题、**重点** 或 > 引用", previewX + 8, 68, previewW - 16, {
            size: 9.5, lineHeight: 14, fill: COLOR.dim
        });
    }

    if (alert) nodes.push(label(alert, 24, 242, {size: 9.5, fill: COLOR.error, max_width: 339}));
    nodes.push(
        ...button("保存思路", 24, FOOTER_Y, 96, "commit", "primary"),
        ...button("取消", 127, FOOTER_Y, 56, "cancel"),
        ...button("清空", 190, FOOTER_Y, 48, "clear-note"),
        label(`${[...value].length}/200 字 · 点刷新预览`, 363, FOOTER_Y + 15.5, {align: "right", size: 9, fill: COLOR.dim})
    );
    return {
        fields: [{key: "note", label: "思路（Markdown）", max: 200, multiline: true, value}],
        actions: [{id: "commit", label: "保存思路"}]
    };
}

const ADD_STEPS = [
    {
        title: "1/5 题名与要求",
        hint: "参考：题名填「单词搜索」（不带题号）；要求填核心题意，支持回车换行",
        f1: {key: "title", fieldLabel: "如：单词搜索（必填）", label: "题名", max: 200, color: "#5B9BFF"},
        f2: {key: "description", fieldLabel: "核心题意描述（必填）", label: "题目要求", max: 200, color: "#5B9BFF", multiline: true}
    },
    {
        title: "2/5 分类与约束",
        hint: "参考：分类如「回溯」；约束如「1 ≤ m,n ≤ 6，word 长 1～15」",
        f1: {key: "category", fieldLabel: "如：回溯（默认）", label: "专题分类", max: 200, color: "#A47CF3"},
        f2: {key: "constraints", fieldLabel: "数据范围与进阶（选填）", label: "约束条件", max: 200, color: "#F59E0B", multiline: true}
    },
    {
        title: "3/5 题号与链接",
        hint: "参考：题号填纯数字如「79」；链接如 https://leetcode.cn/problems/word-search/",
        f1: {key: "number", fieldLabel: "纯数字如 79（选填）", label: "题号", max: 200, color: "#A47CF3"},
        f2: {key: "url", fieldLabel: "力扣原题链接（选填）", label: "原题链接", max: 200, color: "#34C78A", multiline: true, singleLineValue: true}
    },
    {
        title: "4/5 输入与输出",
        hint: "参考：输入如「m×n 网格 board，字符串 word」；输出如「返回 true/false」",
        f1: {key: "input", fieldLabel: "输入参数说明（选填）", label: "输入说明", max: 200, color: "#5B9BFF"},
        f2: {key: "output", fieldLabel: "返回值说明（选填）", label: "输出说明", max: 200, color: "#34C78A", multiline: true}
    },
    {
        title: "5/5 样例",
        hint: "参考：1. n = 3 → [\"((()))\",...]（按回车换行写多组样例）",
        f1: null,
        f2: {key: "example", fieldLabel: "多行样例（选填）", label: "样例", max: 200, color: "#A47CF3", multiline: true}
    }
];

function addImportTabs(nodes, activeMode) {
    const x = 235;
    nodes.push(panel([x, 6, 128, 22], COLOR.line, {r: 6}));
    const tabs = [["add", "手动填写"], ["import", "JSON 导入"]];
    tabs.forEach(([key, title], idx) => {
        const left = x + idx * 64;
        const active = activeMode === key;
        nodes.push({
            rect: [left + 1.5, 7.5, 61, 19], r: 5,
            fill: active ? THEME.custom.accent : "#00000000",
            hover: active ? undefined : {fill: COLOR.panel},
            hit: {action: key}
        });
        nodes.push(label(title, left + 32, 20, {
            align: "center", size: 9.5,
            fill: active ? COLOR.accentInk : COLOR.muted,
            weight: active ? 650 : 500
        }));
    });
}

function addBody(nodes, state, form, alert) {
    const stepIdx = Math.max(0, Math.min(state.ui.addStep, ADD_STEPS.length - 1));
    const step = ADD_STEPS[stepIdx];
    const draft = state.ui.addDraft ?? {};
    const isEditing = Boolean(state.ui.editingSlug);
    const displayTitle = draft.number && draft.title ? `${draft.number}. ${draft.title}` : draft.title;
    const summary = [draft.category && `#${draft.category}`, displayTitle].filter(Boolean).join(" · ");
    const subtitle = summary ? `${step.title} · ${summary}` : step.title;
    formHeader(nodes, isEditing ? "编辑自选题" : "手动添加", subtitle);
    if (!isEditing) addImportTabs(nodes, "add");

    const fields = [];
    if (step.f1) {
        const fallback = step.f1.key === "category" ? "默认" : "";
        const v1 = form.f1 ?? draft[step.f1.key] ?? fallback;
        nodes.push(label(step.f1.label, 24, 74, {size: 10.5, weight: 650, fill: step.f1.color}));
        nodes.push({rect: [88, 56, 275, 28], r: 6, fill: COLOR.line, stroke: step.f1.color + "45", width: 1});
        fields.push({key: "f1", label: step.f1.fieldLabel, max: step.f1.max, multiline: false, value: v1});
    }
    if (step.f2) {
        const v2 = form.f2 ?? draft[step.f2.key] ?? "";
        nodes.push(label(step.f2.label, 24, 114, {size: 10.5, weight: 650, fill: step.f2.color}));
        nodes.push({rect: [88, 96, 275, 84], r: 6, fill: COLOR.line, stroke: step.f2.color + "45", width: 1});
        fields.push({key: "f2", label: step.f2.fieldLabel, max: step.f2.max, multiline: Boolean(step.f2.multiline), value: v2});
    }

    if (step.hint) {
        paragraph(nodes, step.hint, 24, 198, 339, {size: 9.5, lineHeight: 13.5, fill: COLOR.muted});
    }
    if (alert) nodes.push(label(alert, 24, 235, {size: 9.5, fill: COLOR.error, max_width: 339}));

    const doneLabel = isEditing ? "保存修改" : "确认添加";
    let fx = 24;
    if (stepIdx > 0) {
        nodes.push(...button("上一步", fx, FOOTER_Y, 64, "prev-step"));
        fx += 70;
    }
    if (stepIdx < ADD_STEPS.length - 1) {
        nodes.push(
            {rect: [fx, FOOTER_Y, 82, FOOTER_H], r: 6, fill: THEME.custom.accent, hit: {action: "next-step"}, hover: {fill: THEME.custom.hover}},
            label("下一步", fx + 41, FOOTER_Y + 15.5, {align: "center", size: 10.5, weight: 650, fill: COLOR.accentInk})
        );
        fx += 88;
        nodes.push(...button(isEditing ? "直接保存" : "直接添加", fx, FOOTER_Y, 72, "commit-add"));
        fx += 78;
    } else {
        nodes.push(
            {rect: [fx, FOOTER_Y, 88, FOOTER_H], r: 6, fill: THEME.custom.accent, hit: {action: "commit-add"}, hover: {fill: THEME.custom.hover}},
            label(doneLabel, fx + 44, FOOTER_Y + 15.5, {align: "center", size: 10.5, weight: 650, fill: COLOR.accentInk})
        );
        fx += 94;
    }
    nodes.push(...button("取消", fx, FOOTER_Y, 54, "cancel"));

    return {
        fields,
        actions: stepIdx < ADD_STEPS.length - 1
            ? [{id: "next-step", label: "下一步"}, {id: "commit-add", label: doneLabel}]
            : [{id: "next-step", label: doneLabel}, {id: "commit-add", label: doneLabel}]
    };
}

function importBody(nodes, state, form = {}, alert = "") {
    formHeader(nodes, "JSON 导入", "粘贴 JSON（≤200 字符），解析后加入自选题");
    addImportTabs(nodes, "import");
    const val = sanitizeMultiline(form.f2 ?? state.ui.importDraft ?? "");
    nodes.push(label("JSON", 24, 114, {size: 10.5, weight: 650, fill: THEME.custom.accent}));
    nodes.push({rect: [88, 96, 275, 84], r: 6, fill: COLOR.line, stroke: THEME.custom.border, width: 1});
    if (alert) nodes.push(label(alert, 24, 198, {size: 9.5, fill: COLOR.error, max_width: 339}));
    nodes.push(
        {rect: [24, FOOTER_Y, 94, FOOTER_H], r: 6, fill: THEME.custom.accent, hit: {action: "confirm-import"}, hover: {fill: THEME.custom.hover}},
        label("解析并导入", 71, FOOTER_Y + 15.5, {align: "center", size: 10.5, weight: 650, fill: COLOR.accentInk}),
        ...button("JSON 示例", 125, FOOTER_Y, 76, "import-example"),
        ...button("返回", 208, FOOTER_Y, 54, "cancel"),
        label(`${[...val].length}/200 字`, 363, FOOTER_Y + 15.5, {align: "right", size: 9, fill: COLOR.dim})
    );
    return {
        fields: [{key: "f2", label: "JSON 内容", max: 200, multiline: true, value: val}],
        actions: [{id: "next-step", label: "解析并导入"}, {id: "confirm-import", label: "解析并导入"}]
    };
}

function importExampleBody(nodes) {
    formHeader(nodes, "JSON 示例", "完整字段参考（含分类、题号、题意、约束、样例、链接）");
    nodes.push(...button("返回导入", 295, 7, 68, "import", "neutral", {height: 21, size: 9.5}));
    const exampleContent = [];
    const endY = codeBlock(exampleContent, SAMPLE_JSON, "javascript", 24, 48, 339);
    nodes.push({
        id: "import-example-scroll",
        clip: [24, 48, 339, 184],
        ...(endY > 232 ? {scroll: {axis: "y", content: endY - 48 + 6}} : {}),
        group: scrollContent(exampleContent, 24, 339)
    });
    nodes.push(
        {rect: [24, FOOTER_Y, 78, FOOTER_H], r: 6, fill: THEME.custom.accent, hit: {action: "import"}, hover: {fill: THEME.custom.hover}},
        label("返回导入", 63, FOOTER_Y + 15.5, {align: "center", size: 10.5, weight: 650, fill: COLOR.accentInk}),
        ...button("复制完整示例", 109, FOOTER_Y, 94, {copy: SAMPLE_JSON}),
        ...button("复制精简示例", 210, FOOTER_Y, 94, {copy: COMPACT_SAMPLE_JSON}),
        label("共 10 字段", 363, FOOTER_Y + 15.5, {align: "right", size: 9, fill: COLOR.dim})
    );
    return {};
}

function topicMenu(nodes, state) {
    const tab = state.ui.tab;
    const theme = themeFor(tab);
    const list = tab === "hot" ? state.topics : tab === "custom" ? state.customTopics : state.freqTopics;
    const current = tab === "hot" ? state.ui.topic : tab === "custom" ? state.ui.customTopic : state.ui.freqTopic;
    const heading = tab === "hot" ? "选择专题" : tab === "custom" ? "选择文件夹" : "筛选高频分类";
    nodes.push(label(heading, CONTENT_X, BODY_TOP + 12, {size: 13.5, weight: 700}));
    const content = [];
    let y = BODY_TOP + 22;
    for (const [index, topic] of list.entries()) {
        const x = CONTENT_X + index % 2 * 117;
        const rowY = y + Math.floor(index / 2) * 24;
        const active = topic === current;
        const item = panel([x, rowY, 112, 20], active ? theme.accent : COLOR.line, {
            r: 5, hit: {action: "topic-" + index}, hover: {fill: active ? theme.hover : COLOR.hover}
        });
        content.push(item, label(topic, x + 8, rowY + 13.5, {
            size: 9.5, fill: active ? COLOR.accentInk : COLOR.text, weight: active ? 650 : 400, max_width: 96, lines: 1
        }));
    }
    const endY = y + Math.ceil(list.length / 2) * 24;
    body(nodes, content, endY, "topics-" + state.ui.tab, CONTENT_X, CONTENT_W, BODY_TOP + 22);
    nodes.push(...button("返回", CONTENT_X, FOOTER_Y, 64, "cancel"));
}

function topBar(nodes, state) {
    const tabX = 8;
    const tabW = 174;
    const tabs = [["hot", "Hot 100"], ["custom", "自选题"], ["freq", "高频"]];
    const segW = tabW / tabs.length;
    nodes.push(panel([tabX, 0, tabW, 23], COLOR.panel, {r: 7}));
    tabs.forEach(([key, title], idx) => {
        const left = tabX + idx * segW;
        const active = state.ui.tab === key;
        const t = themeFor(key);
        nodes.push({
            id: "tab-" + key,
            rect: [left + 1.5, 1.5, segW - 3, 20],
            r: 6,
            fill: active ? t.accent : "#00000000",
            hover: active ? undefined : {fill: COLOR.hover},
            animate: {ms: 160},
            hit: {action: key}
        });
        nodes.push(label(title, left + segW / 2, 15, {
            align: "center", size: 10,
            fill: active ? COLOR.accentInk : COLOR.muted,
            weight: active ? 700 : 500
        }));
    });

    if (state.ui.tab === "hot") {
        let written = 0;
        for (const q of state.bundled) {
            if (noteFor(state, q)) written++;
        }
        nodes.push(label(`已写 ${written} / ${state.bundled.length}`, 379, 15, {
            align: "right", size: 10, weight: 600, fill: COLOR.success
        }));
    } else if (state.ui.tab === "freq") {
        let written = 0;
        for (const q of state.freqQuestions) {
            if (noteFor(state, q)) written++;
        }
        nodes.push(label(state.freqQuestions.length ? `已写 ${written} / ${state.freqQuestions.length}` : "共 0 题", 379, 15, {
            align: "right", size: 10, weight: 600, fill: THEME.freq.accent
        }));
    } else {
        nodes.push(
            {rect: [248, 1, 78, 21], r: 6, fill: THEME.custom.accent, hit: {action: "add"}, hover: {fill: THEME.custom.hover}},
            label("+ 添加 / 导入", 287, 15, {align: "center", size: 9.5, weight: 650, fill: COLOR.accentInk}),
            label(`共 ${state.custom.length} 题`, 379, 15, {
                align: "right", size: 10, weight: 600, fill: THEME.custom.accent
            })
        );
    }
}

function noteSummary(note) {
    if (!note) return "";
    const lines = noteToMarkdown(note).split(/\r?\n/);
    let inFence = false;
    for (const raw of lines) {
        const line = raw.trim();
        if (line.startsWith("```")) {
            inFence = !inFence;
            continue;
        }
        if (inFence || !line) continue;
        const cleaned = line.replace(/^#{1,6}\s+/, "").replace(/^[-*]\s+/, "").replace(/`/g, "").trim();
        if (cleaned) {
            const chars = [...cleaned];
            return chars.length > 28 ? chars.slice(0, 28).join("") + "…" : cleaned;
        }
    }
    return "";
}

function pinnedSlide(id, question, tab, hasNote, showStatus, showIdea, note) {
    const badgeFill = themeFor(tab).accent;
    const badgeText = tab === "custom" ? "自" : tab === "freq" ? "频" : "热";
    const nodes = [
        {rect: [1, 3.5, 15, 15], r: 4, fill: badgeFill},
        label(badgeText, 8.5, 14.5, {align: "center", size: 9, weight: 700, fill: COLOR.accentInk})
    ];
    if (showStatus && hasNote) {
        nodes.push({circle: [15.5, 16.5, 2.6], fill: COLOR.success});
    }
    const summary = showIdea ? noteSummary(note) : "";
    const text = showIdea
        ? `${titleFor(question)} · ${summary || "待记录思路"}`
        : titleFor(question);
    const textX = 21;
    const textW = 156 - textX;
    nodes.push({
        clip: [textX, 0, textW, 22],
        group: [
            label(text, textX, 15, {
                id,
                size: 11,
                weight: 650,
                fill: COLOR.text,
                max_width: textW,
                loop: {kind: "flow", period_ms: 4900}
            })
        ]
    });
    return {width: 156, fit_width: true, nodes};
}

function toPinned(state, question, note) {
    if (state.pinnedMode === "off") return null;

    if (state.pinnedMode === "progress") {
        const hotNoted = state.bundled.filter(q => Boolean(noteFor(state, q))).length;
        const hotTotal = state.bundled.length;
        const customCount = state.custom.length;
        const text = customCount > 0
            ? `已记思路 ${hotNoted}/${hotTotal} · 自选 ${customCount}`
            : `已记思路 ${hotNoted}/${hotTotal}`;
        return {
            canvas: {
                width: 152,
                fit_width: true,
                nodes: [
                    {circle: [7, 11, 3.5], fill: hotNoted > 0 ? COLOR.success : THEME.hot.accent},
                    label(text, 16, 15, {size: 10.5, weight: 650, fill: COLOR.text, max_width: 134})
                ]
            }
        };
    }

    if (state.pinnedMode === "rotate") {
        const customSet = new Set(state.custom.map(q => q.slug));
        const noted = [...state.bundled, ...state.custom]
            .filter(q => Boolean(noteFor(state, q)))
            .slice(0, 16);
        if (noted.length > 0) {
            const slides = noted.map(q => pinnedSlide(
                "pin-" + q.slug,
                q,
                customSet.has(q.slug) ? "custom" : "hot",
                true,
                state.pinnedShowStatus,
                true,
                noteFor(state, q)
            ));
            return {canvas: slides.length === 1 ? slides[0] : slides};
        }
    }

    if (!question) {
        return {
            canvas: {
                width: 140,
                fit_width: true,
                nodes: [
                    {circle: [7, 11, 3], fill: COLOR.accent},
                    label("力扣速记卡", 15, 15, {size: 11, weight: 650, fill: COLOR.text})
                ]
            }
        };
    }

    return {
        canvas: pinnedSlide(
            "pin-q",
            question,
            state.ui.tab,
            Boolean(note),
            state.pinnedShowStatus,
            state.pinnedMode === "idea",
            note
        )
    };
}

function render(state, form = state.ui.draft ?? {}, alert) {
    const context = selection(state);
    const {ui} = state;
    const question = context.question;
    const note = question && noteFor(state, question);
    const focused = ["edit", "add", "import", "import-example"].includes(ui.mode);
    if (!question && !focused) ui.mode = "browse";
    const nodes = [];
    const status = {state: "idle", label: "力扣速记卡"};
    const questionIndex = question?.number ?? "custom-" + (ui.page * context.pageSize + context.list.indexOf(question));
    if (ui.mode === "edit" && question) {
        Object.assign(status, editBody(nodes, question, form, alert));
    } else if (ui.mode === "add") {
        Object.assign(status, addBody(nodes, state, form, alert));
    } else if (ui.mode === "import") {
        Object.assign(status, importBody(nodes, state, form, alert));
    } else if (ui.mode === "import-example") {
        Object.assign(status, importExampleBody(nodes));
    }

    if (!focused) {
        topBar(nodes, state);
        nodes.push(
            panel([0, PANEL_TOP, LEFT_W, PANEL_H], COLOR.panel, {r: 10}),
            panel([RIGHT, PANEL_TOP, RIGHT_W, PANEL_H], COLOR.panel, {r: 10})
        );
        sidebar(nodes, state, context);
        if (ui.mode === "topics") {
            topicMenu(nodes, state);
        } else if (ui.mode === "note" && note) {
            noteBody(nodes, question, note, questionIndex);
        } else if (question) {
            questionBody(nodes, question, questionIndex, ui.mode, Boolean(note), ui.tab, ui.confirmDelete === question.slug, state.starredSlugs.includes(question.slug));
        } else {
            const emptyTitle = ui.tab === "custom" ? "还没有自选题" : ui.tab === "freq" ? "还没有高频标记" : "题库暂为空";
            nodes.push(label(emptyTitle, CONTENT_X, BODY_TOP + 13, {size: 14, weight: 700}));
            if (ui.tab === "custom") {
                paragraph(nodes, "点击右上角「+ 添加 / 导入」可分步手动添加新题，或粘贴 JSON 导入。", CONTENT_X, BODY_TOP + 34, CONTENT_W, {size: 10.5, lineHeight: 16, fill: COLOR.muted});
            } else if (ui.tab === "freq") {
                paragraph(nodes, "在 Hot 100 或自选题的题面右上角点击 ☆，即可将题目标记加入高频清单，思路笔记自动同步。", CONTENT_X, BODY_TOP + 34, CONTENT_W, {size: 10.5, lineHeight: 16, fill: COLOR.muted});
            }
        }
    }
    return {
        status,
        canvas: {height: HEIGHT, nodes},
        pinned: toPinned(state, question, note),
        ...(state.notice ? {notice: state.notice} : {}),
        storage: {
            ...state.saved,
            customQuestions: state.custom,
            starredSlugs: state.starredSlugs,
            lastSourceHash: state.lastSourceHash,
            lastDefaultTab: state.defaultTab,
            lastFocusId: state.lastFocusId,
            notesBySlug: state.notes,
            ui
        }
    };
}

function refresh(input) {
    const state = init(input);
    delete state.ui.draft;
    state.ui.confirmDelete = null;
    state.ui.mode = "browse";
    return render(state);
}

function captureStepForm(state, form) {
    const step = ADD_STEPS[Math.max(0, Math.min(state.ui.addStep, ADD_STEPS.length - 1))];
    const nextDraft = {...state.ui.addDraft};
    for (const slot of ["f1", "f2"]) {
        const cfg = step[slot];
        if (!cfg) continue;
        let val = String(form[slot] ?? state.ui.addDraft?.[cfg.key] ?? "");
        if (!cfg.multiline || cfg.singleLineValue) val = val.replace(/[\r\n]+/g, "");
        nextDraft[cfg.key] = val.trim();
    }
    state.ui.addDraft = nextDraft;
}

function saveAdd(state, form) {
    captureStepForm(state, form);
    const d = state.ui.addDraft;
    const err = validateNumberAndUrl(d);
    if (err) return render(state, {}, err);
    const rawNum = Number.parseInt(d.number, 10);
    const candidate = normalizeImportedQuestion({
        category: d.category || "默认",
        number: Number.isInteger(rawNum) && rawNum > 0 ? rawNum : undefined,
        title: d.title,
        url: d.url,
        description: d.description,
        constraints: d.constraints,
        input: d.input,
        output: d.output,
        example: d.example
    });
    if (!candidate) {
        return render(state, {}, "请确保已填写有效的「题名」和「题目要求」（力扣链接可留空）。");
    }
    const editingSlug = state.ui.editingSlug;
    const duplicate = [...state.bundled, ...state.custom].some(q => q.slug === candidate.slug && q.slug !== editingSlug);
    if (duplicate) {
        return render(state, {}, "该题目（" + candidate.slug + "）已在题库中。");
    }
    if (editingSlug) {
        state.custom = state.custom.map(q => q.slug === editingSlug ? candidate : q);
        if (candidate.slug !== editingSlug) {
            if (Object.prototype.hasOwnProperty.call(state.notes, editingSlug)) {
                state.notes = {...state.notes, [candidate.slug]: state.notes[editingSlug]};
                delete state.notes[editingSlug];
            }
            if (state.starredSlugs.includes(editingSlug)) {
                state.starredSlugs = state.starredSlugs.map(s => s === editingSlug ? candidate.slug : s);
            }
        }
    } else {
        state.custom = [...state.custom, candidate];
    }
    state.customTopics = customTopicsFor(state.custom);
    syncFreq(state);
    Object.assign(state.ui, {
        tab: "custom",
        customTopic: "全部",
        slug: candidate.slug,
        page: 0,
        mode: "browse",
        addStep: 0,
        addDraft: {},
        editingSlug: null,
        returnTab: null,
        returnSlug: null
    });
    return render(state);
}

function save(state, form, question) {
    if (state.ui.mode === "edit" && question) {
        const markdown = form.note ?? state.ui.draft?.markdown ?? "";
        if (!markdown.trim()) {
            return render(state, {markdown: ""}, "请写下思路（支持 Markdown 与代码块）。");
        }
        state.notes = {...state.notes, [question.slug]: {markdown}};
        delete state.ui.draft;
        state.ui.mode = "note";
    }
    return render(state);
}

function syncBrowseMode(state) {
    if (!state.openNoteFirst) {
        state.ui.mode = "browse";
        return;
    }
    const q = selection(state).question;
    state.ui.mode = q && noteFor(state, q) ? "note" : "browse";
}

function action(input) {
    const state = init(input);
    const {ui} = state;
    const context = selection(state);
    const question = context.question;
    const {id, form = {}} = input.action;
    if (id !== "delete-custom") ui.confirmDelete = null;
    if (id === "commit") return save(state, form, question);
    if (id === "commit-add" && ui.mode === "add") return saveAdd(state, form);
    if (id === "hot" || id === "custom" || id === "freq") {
        if (ui.tab !== id) {
            Object.assign(ui, {tab: id, page: 0, slug: null});
            syncBrowseMode(state);
        }
    } else if (id === "toggle-freq" && question) {
        const exists = state.starredSlugs.includes(question.slug);
        state.starredSlugs = exists
            ? state.starredSlugs.filter(s => s !== question.slug)
            : [...state.starredSlugs, question.slug];
        syncFreq(state);
        if (exists && ui.tab === "freq") {
            ui.slug = null;
            syncBrowseMode(state);
        }
    } else if (id === "add" || id === "import") {
        if (!["add", "import", "import-example"].includes(ui.mode)) {
            Object.assign(ui, {returnTab: ui.tab, returnSlug: ui.slug, addStep: 0, addDraft: {}, importDraft: "", editingSlug: null});
        } else if (ui.mode === "import") {
            ui.importDraft = sanitizeMultiline(form.f2 ?? ui.importDraft ?? "");
        } else if (ui.mode === "add") {
            captureStepForm(state, form);
        }
        ui.mode = id;
        return render(state, {});
    } else if (id === "import-example" && ui.mode === "import") {
        ui.importDraft = sanitizeMultiline(form.f2 ?? ui.importDraft ?? "");
        ui.mode = "import-example";
    } else if (id === "edit-custom" && ui.tab === "custom" && question) {
        Object.assign(ui, {
            returnTab: ui.tab,
            returnSlug: question.slug,
            editingSlug: question.slug,
            addStep: 0,
            addDraft: {
                category: question.category ?? "默认",
                title: question.title ?? "",
                url: question.url ?? "",
                number: question.number ? String(question.number) : "",
                constraints: question.constraints ?? "",
                description: question.description ?? "",
                input: question.input ?? "",
                output: question.output ?? "",
                example: question.example ?? ""
            },
            mode: "add"
        });
    } else if (id === "next-step" && ui.mode === "add") {
        captureStepForm(state, form);
        if (ui.addStep === 0) {
            if (!ui.addDraft.title) return render(state, {}, "请填写题名（如：单词搜索）。");
            if (!ui.addDraft.description) return render(state, {}, "请填写题目要求。");
        }
        if (ui.addStep === 2) {
            const err = validateNumberAndUrl(ui.addDraft);
            if (err) return render(state, {}, err);
        }
        if (ui.addStep >= ADD_STEPS.length - 1) return saveAdd(state, form);
        ui.addStep = ui.addStep + 1;
        return render(state, {});
    } else if (id === "prev-step" && ui.mode === "add") {
        captureStepForm(state, form);
        ui.addStep = Math.max(0, ui.addStep - 1);
        return render(state, {});
    } else if ((id === "confirm-import" || id === "next-step") && ui.mode === "import") {
        const rawDraft = sanitizeMultiline(form.f2 ?? ui.importDraft ?? "");
        ui.importDraft = rawDraft;
        const rawText = rawDraft.trim();
        const info = parseImportSource({status: "ready", text: rawText.startsWith("[") || rawText.includes("\"questions\"") ? rawText : "[" + rawText + "]"}, [...state.bundled, ...state.custom]);
        if (info.status !== "ready" || info.ready.length === 0) {
            const msg = info.status === "invalid_json"
                ? "JSON 格式有误，请检查引号和逗号。"
                : info.duplicates > 0
                    ? "这道题已在题库中（Hot 100 或自选题已存在）。"
                    : "未解析到有效新题目（需含 title 和 description）。";
            return render(state, {f2: rawDraft}, msg);
        }
        state.custom = [...state.custom, ...info.ready];
        state.customTopics = customTopicsFor(state.custom);
        syncFreq(state);
        Object.assign(ui, {
            tab: "custom",
            customTopic: "全部",
            slug: info.ready[0].slug,
            page: 0,
            mode: "browse",
            importDraft: "",
            returnTab: null,
            returnSlug: null
        });
    } else if (id === "delete-custom" && ui.tab === "custom" && question) {
        ui.confirmDelete = question.slug;
    } else if (id === "cancel-delete-custom") {
        ui.confirmDelete = null;
    } else if (id === "confirm-delete-custom" && ui.tab === "custom" && question) {
        state.custom = state.custom.filter(q => q.slug !== question.slug);
        state.starredSlugs = state.starredSlugs.filter(s => s !== question.slug);
        state.customTopics = customTopicsFor(state.custom);
        syncFreq(state);
        if (!state.customTopics.includes(ui.customTopic)) ui.customTopic = "全部";
        ui.confirmDelete = null;
        ui.slug = null;
        ui.page = 0;
        ui.mode = "browse";
    } else if (id === "topics") {
        ui.mode = ui.mode === "topics" ? "browse" : "topics";
    } else if (id.startsWith("topic-") && ui.mode === "topics") {
        const list = ui.tab === "hot" ? state.topics : ui.tab === "custom" ? state.customTopics : state.freqTopics;
        const topic = list[Number(id.slice(6))];
        if (topic) {
            if (ui.tab === "hot") ui.topic = topic;
            else if (ui.tab === "custom") ui.customTopic = topic;
            else ui.freqTopic = topic;
            Object.assign(ui, {slug: null, page: 0});
            syncBrowseMode(state);
        }
    } else if (id === "previous" || id === "next") {
        Object.assign(ui, {slug: null, page: ui.page + (id === "previous" ? -1 : 1)});
        syncBrowseMode(state);
    } else if (id.startsWith("row-")) {
        const item = context.list[Number(id.slice(4))];
        if (item) {
            ui.slug = item.slug;
            syncBrowseMode(state);
        }
    } else if (id === "edit" && question) {
        const existingNote = noteFor(state, question);
        const markdown = existingNote
            ? noteToMarkdown(existingNote)
            : "```" + (state.defaultLanguage || "python") + "\n\n```";
        ui.mode = "edit";
        ui.draft = {markdown};
        return render(state, {markdown});
    } else if (id === "refresh-preview" && ui.mode === "edit") {
        const markdown = (form.note ?? state.ui.draft?.markdown ?? "");
        ui.draft = {markdown};
        return render(state, {markdown});
    } else if (id === "clear-note" && ui.mode === "edit") {
        ui.draft = {markdown: ""};
        return render(state, {markdown: ""});
    } else if (id === "show-note" && question && noteFor(state, question)) {
        ui.mode = "note";
    } else if (id === "requirements" && ui.mode === "note") {
        ui.mode = "requirements";
    } else if (id === "hide-note") {
        ui.mode = "browse";
    } else if (id === "cancel") {
        if (["add", "import", "import-example"].includes(ui.mode)) {
            Object.assign(ui, {tab: ui.returnTab ?? "custom", slug: ui.returnSlug, mode: "browse", addStep: 0, addDraft: {}, importDraft: "", editingSlug: null, returnTab: null, returnSlug: null});
        } else {
            ui.mode = ui.mode === "edit" && question && noteFor(state, question) ? "note" : "browse";
            delete ui.draft;
        }
    }
    return render(state);
}

function event(input) {
    const state = init(input);
    const ev = input.event;
    if (ev?.name === "focus.finished") {
        const rawId = ev.id !== undefined && ev.id !== null ? String(ev.id).trim() : "";
        const focusKey = rawId || (Number.isFinite(ev.at) ? "at:" + ev.at : "ts:" + Math.floor((input.now ?? Date.now()) / 1000));
        if (focusKey !== state.lastFocusId) {
            state.lastFocusId = focusKey;
            if (state.focusPush) {
                const pool = state.ui.tab === "freq" && state.freqQuestions.length
                    ? state.freqQuestions
                    : state.ui.tab === "custom" && state.custom.length
                        ? state.custom
                        : state.bundled;
                const unnoted = pool.filter(q => !noteFor(state, q));
                const candidates = unnoted.length ? unnoted : pool;
                if (candidates.length) {
                    const seed = parseInt(textHash(focusKey), 16) || 0;
                    const picked = candidates[seed % candidates.length];
                    const hasNote = Boolean(noteFor(state, picked));
                    state.notice = {
                        id: "lc-focus-" + textHash(focusKey),
                        title: "专注结束 · 顺手刷一题",
                        body: `${titleFor(picked)}（${picked.category || "默认"}）· ${hasNote ? "复习思路" : "待记录思路"}`
                    };
                }
            }
        }
    }
    return render(state);
}
