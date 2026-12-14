// Agent进度 · 岛仔插件（owner: status）
// 数据来自用户授权的一个本机回环地址（source.read: "loopback"），由桥接器提供快照。
// refresh 每次从头运行：要跨次记住的内容一律写进返回的 storage。

const HISTORY = 36;             // 速度采样点
const DAYS = 90;                // 每日完成数保留天数
const STALE_MS = 180000;        // 快照超过 3 分钟视为过期
const W = 387;                  // 画布内容宽度
const MAX_ROWS = 10;             // 画布正文最多 10 行
const MAX_ITEMS = 8;            // 宿主 status.items 上限
// 桥接包的固定下载地址。引导页的「复制下载链接」按钮复制这一条；
// 用户拿不到压缩包时也用得上它。版本号与 Release 标签保持一致。
const BRIDGE_URL = "https://github.com/QIYU-PLUS/xiaotang-daozai-plugins/releases/tag/agent-progress-bridge-1.7.0";

const PROVIDERS = {
    deepseek: { name: "DeepSeek", tag: "DSH", color: "#4D6BFE" },
    other: { name: "其他", tag: "其他", color: "#8A94A6" }
};

const STAGES = {
    thinking: "思考中",
    generating: "生成中",
    tool: "执行工具",
    review: "验证中",
    waiting: "等待操作",
    background: "等待后台",
    done: "已完成",
    error: "出错",
    idle: "空闲"
};

const STAGE_ALIAS = {
    thinking: "thinking", reasoning: "thinking", planning: "thinking", analyzing: "thinking",
    generating: "generating", streaming: "generating", writing: "generating", responding: "generating",
    output: "generating", editing: "generating",
    tool: "tool", tools: "tool", executing: "tool", command: "tool", bash: "tool", running_tool: "tool",
    review: "review", verifying: "review", testing: "review", checking: "review",
    waiting: "waiting", attention: "waiting", approval: "waiting", permission: "waiting",
    needs_input: "waiting", asking: "waiting", blocked: "waiting",
    background: "background", delegated: "background", subagent: "background", waiting_background: "background",
    done: "done", completed: "done", succeeded: "done", success: "done", finished: "done",
    error: "error", failed: "error", failure: "error", aborted: "error",
    idle: "idle", stopped: "idle", paused: "waiting", unknown: "idle"
};

const ORDER = { attention: 0, running: 1, error: 2, succeeded: 3, idle: 4 };
const ACCENT = "#5B78F6";
const WARN = "#F0A020";
const OK = "#39A86B";
const BAD = "#DE5B5B";

// ---------- 基础 ----------

function num(value) {
    if (typeof value === "number" && isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        if (isFinite(parsed)) return parsed;
    }
    return null;
}

// 可空百分比：缺值保持 null，不要贪成 0
function pct(value, low, high) {
    const parsed = num(value);
    if (parsed === null) return null;
    return parsed < low ? low : parsed > high ? high : parsed;
}

function clamp(value, low, high) {
    if (value === null || value === undefined || !isFinite(value)) return low;
    return value < low ? low : value > high ? high : value;
}

function flag(value, fallback) {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
        const text = value.trim().toLowerCase();
        if (text === "true" || text === "1" || text === "on" || text === "yes") return true;
        if (text === "false" || text === "0" || text === "off" || text === "no") return false;
    }
    return fallback;
}

function isWide(ch) {
    const code = ch.codePointAt(0);
    return code >= 0x1100 && (
        code <= 0x115f || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) ||
        (code >= 0xff00 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6) ||
        (code >= 0x1f300 && code <= 0x1faff)
    );
}

// 按估算宽度裁到 maxWidth，超出用省略号
function fit(text, maxWidth, size) {
    const chars = Array.from(String(text === undefined || text === null ? "" : text));
    let width = 0;
    let out = "";
    for (let i = 0; i < chars.length; i += 1) {
        const step = isWide(chars[i]) ? size : size * 0.56;
        if (width + step > maxWidth && out.length > 0) {
            return (out.length > 2 ? out.slice(0, -1) : out) + "…";
        }
        width += step;
        out += chars[i];
    }
    return out;
}

// 按实际字宽测量一段文字的像素宽度。
// fit() 会截断，但 speed / 用时这类数字不能截 —— 截了就变成"123…"读不出数。
// 拿它去算右侧留多宽，比拍一个固定值可靠。
function textWidth(text, size) {
    const chars = Array.from(String(text === undefined || text === null ? "" : text));
    let width = 0;
    for (let i = 0; i < chars.length; i += 1) {
        width += isWide(chars[i]) ? size : size * 0.56;
    }
    return width;
}

function short(value, max) {
    const chars = Array.from(String(value === undefined || value === null ? "" : value)
        .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim());
    if (chars.length <= max) return chars.join("");
    return chars.slice(0, Math.max(1, max - 1)).join("") + "…";
}

// 说明文字要保留换行，其余控制字符清掉
function noteText(value, max) {
    const text = String(value === undefined || value === null ? "" : value)
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    return text.length <= max ? text : text.slice(0, max - 1) + "…";
}

function clean(value, max) {
    return String(value === undefined || value === null ? "" : value)
        .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

// 岛仔的 JS 沙箱里 new Date(ms).getHours() 返回的是 UTC 小时，不是本地小时
// （实测：本地 01:13 时沙箱返回 17）。所以不能直接用 Date 的本地方法。
// 宿主会在 input.tz 里给 { name: "Asia/Shanghai", offset_minutes: 480 }，
// 优先用它换算；拿不到时退回 Date，至少不会更差。
var TZ_OFFSET_MIN = null;

function setTimeZone(tz) {
    if (tz && typeof tz === "object" && typeof tz.offset_minutes === "number" && isFinite(tz.offset_minutes)) {
        TZ_OFFSET_MIN = tz.offset_minutes;
    }
}

// 把毫秒时间戳换算成"本地时间的各字段"
function localParts(ms) {
    var base = new Date(ms);
    var shifted = ms;
    if (TZ_OFFSET_MIN !== null) {
        // 用 UTC 时刻 + 时区偏移，得到本地墙上时间
        shifted = ms + TZ_OFFSET_MIN * 60000;
    }
    var d = new Date(shifted);
    if (TZ_OFFSET_MIN !== null) {
        return {
            year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
            hours: d.getUTCHours(), minutes: d.getUTCMinutes()
        };
    }
    return {
        year: base.getFullYear(), month: base.getMonth() + 1, day: base.getDate(),
        hours: base.getHours(), minutes: base.getMinutes()
    };
}

function dateKey(ms) {
    var p = localParts(ms);
    return p.year + "-" + pad2(p.month) + "-" + pad2(p.day);
}

function clock(ms) {
    var p = localParts(ms);
    return pad2(p.hours) + ":" + pad2(p.minutes);
}

function fmtSpeed(value) {
    if (value === null) return "—";
    if (value <= 0) return "0 t/s";
    return (Math.round(value * 10) / 10).toFixed(1) + " t/s";
}

// 速度换算成人读得快的写法：千位以上换成 k，省出横向空间。
// 9999.9 → 10k，1234.5 → 1.2k。胶囊只有 156px，四位数带小数直接顶满。
function fmtSpeedShort(value) {
    if (value === null) return "—";
    if (value <= 0) return "0 t/s";
    if (value >= 1000) {
        const k = Math.round(value / 100) / 10;
        return (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)) + "k t/s";
    }
    return (Math.round(value * 10) / 10).toFixed(1) + " t/s";
}

// 用时：pacer 写成「2分 / 33分 / 1时5分」
function fmtElapsed(seconds) {
    if (seconds === null || seconds === undefined) return "";
    const total = Math.max(0, Math.round(seconds));
    if (total < 60) return total + "秒";
    if (total < 3600) return Math.floor(total / 60) + "分";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return minutes > 0 ? hours + "时" + minutes + "分" : hours + "时";
}

const EFFORT_LABEL = {
    minimal: "极低", low: "低", medium: "中", high: "高", xhigh: "超高", max: "最高"
};

function effortLabel(raw) {
    const key = String(raw || "").trim().toLowerCase();
    return EFFORT_LABEL[key] || "";
}

// 模型名压短：claude-sonnet-4.5 → Sonnet 4.5，deepseek-v4.1-flash → V4.1 Flash
// 模型名只留型号：deepseek-v4.1-flash → V4.1F，claude-sonnet-4.5 → S4.5
function modelLabel(model) {
    const text = String(model || "").trim();
    if (!text) return "";
    const lower = text.toLowerCase();
    const m = lower.match(/deepseek-?v?([\d.]+)[- ]?(flash|pro)?/);
    if (m) return "V" + m[1] + (m[2] === "flash" ? "F" : m[2] === "pro" ? "P" : "");
    return clean(text.length > 8 ? text.slice(0, 7) + "\u2026" : text, 10);
}

function fmtPct(value) {
    return value === null ? "—" : Math.round(clamp(value, 0, 100)) + "%";
}

// ---------- 快照 ----------

function stageOf(raw) {
    const key = String(raw || "").trim().toLowerCase();
    return STAGE_ALIAS[key] || "idle";
}

function providerOf(raw) {
    return "deepseek";
}

function normalizeTask(raw, index, nowMs) {
    if (!raw || typeof raw !== "object") return null;
    const id = clean(raw.id || raw.taskId || raw.threadId || raw.sessionId || "t" + index, 96) || "t" + index;
    // 标题兜底用项目名（桥接器只给目录名，不给完整路径）
    const title = clean(raw.title || raw.name || raw.label || raw.prompt || raw.project || raw.cwd || "任务", 120);
    if (!title) return null;
    const stage = stageOf(raw.stage || raw.phase || raw.activity);
    let state = String(raw.state || "").trim().toLowerCase();
    if (state !== "running" && state !== "attention" && state !== "succeeded" && state !== "error" && state !== "idle") {
        state = stage === "waiting" ? "attention"
            : stage === "done" ? "succeeded"
                : stage === "error" ? "error"
                    : stage === "idle" ? "idle" : "running";
    }
    if (stage === "waiting" && state === "running") state = "attention";
    const tokensRaw = raw.tokens;
    let tokens = null;
    let tokensOut = null;
    if (typeof tokensRaw === "number") tokens = Math.max(0, tokensRaw);
    else if (tokensRaw && typeof tokensRaw === "object") {
        const total = num(tokensRaw.total);
        const output = num(tokensRaw.output);
        const input = num(tokensRaw.input);
        if (total !== null) tokens = Math.max(0, total);
        else if (output !== null || input !== null) tokens = Math.max(0, (output || 0) + (input || 0));
        if (output !== null) tokensOut = Math.max(0, output);
    }
    const subs = [];
    if (Array.isArray(raw.subagents)) {
        for (let i = 0; i < raw.subagents.length && subs.length < 8; i += 1) {
            const sub = raw.subagents[i];
            if (!sub || typeof sub !== "object") continue;
            const subTitle = clean(sub.title || sub.label || sub.name || "子任务", 60);
            if (!subTitle) continue;
            subs.push({
                title: subTitle,
                state: clean(sub.state || "running", 16).toLowerCase(),
                stage: stageOf(sub.stage || sub.phase),
                speed: num(sub.speed),
                elapsed: num(sub.elapsed),
                effort: clean(sub.effort || "", 12)
            });
        }
    }
    return {
        id: id,
        provider: providerOf(raw.provider || raw.agent || raw.tool),
        title: title,
        model: clean(raw.model || "", 40),
        // 只要项目目录名，不保留完整路径
        project: clean(raw.project || "", 40),
        stage: stage,
        stageText: clean(raw.stageText || raw.detail || "", 60),
        state: state,
        progress: pct(raw.progress, 0, 100),
        context: pct(raw.context, 0, 100),
        tokens: tokens,
        tokensOut: tokensOut,
        speed: num(raw.speed),
        elapsed: num(raw.elapsed),
        effort: clean(raw.effort || "", 12),
        startedAt: num(raw.turnStartedAt) || num(raw.startedAt),
        lastAt: num(raw.lastAt) || num(raw.updatedAt) || nowMs,
        note: clean(raw.note || raw.reason || "", 120),
        subs: subs
    };
}

function aggregate(tasks) {
    const view = { tasks: tasks, overall: null, speed: null, context: null, done: 0, running: 0, attention: 0, errors: 0, subRunning: 0 };
    let sumProgress = 0;
    let countProgress = 0;
    let sumSpeed = 0;
    let countSpeed = 0;
    let subRunning = 0;
    for (let i = 0; i < tasks.length; i += 1) {
        const task = tasks[i];
        // 子代理有在跑的，父任务视为 running
        let effectiveState = task.state;
        let liveSubs = 0;
        if (task.subs && task.subs.length > 0) {
            for (let si = 0; si < task.subs.length; si += 1) {
                const st = task.subs[si].state;
                if (st === "running" || st === "attention") liveSubs += 1;
            }
        }
        if (liveSubs > 0 && (effectiveState === "succeeded" || effectiveState === "idle")) {
            effectiveState = "running";
        }
        // 计数只数"真正在动的东西"，避免重复：
        //   父会话自己的 turn 还开着 → 算 1 个主任务
        //   父会话已收工、只剩子代理在跑 → 父任务不算，只算子代理
        // 之前把这种父任务也抬成 running，于是「1 主 + 1 子」显示成 3。
        const ownActive = task.state === "running" || task.state === "attention";
        subRunning += liveSubs;
        // 记一份派生状态：父会话自己的 turn 可能已经结束，但子代理还在写文件，
        // 直接显示"完成"会误导（用户看到勾号却还在动）。
        task.derivedState = effectiveState;
        task.liveSubs = liveSubs;
        task.ownActive = ownActive;
        if (ownActive) {
            if (task.state === "attention") view.attention += 1;
            else view.running += 1;
        } else if (effectiveState === "error") view.errors += 1;
        else if (task.state === "succeeded" && liveSubs === 0) view.done += 1;
        // 速度和上下文只取"自己还在跑"的任务，别把已经收工、只剩子代理的也算进来
        const active = ownActive;
        if (active && task.progress !== null) {
            sumProgress += task.progress;
            countProgress += 1;
        }
        if (active && task.speed !== null && task.speed >= 0) {
            sumSpeed += task.speed;
            countSpeed += 1;
        }
        if (active && task.context !== null) {
            view.context = view.context === null ? task.context : Math.max(view.context, task.context);
        }
    }
    view.overall = countProgress > 0 ? clamp(sumProgress / countProgress, 0, 100) : null;
    view.speed = countSpeed > 0 ? sumSpeed : null;
    view.subRunning = subRunning;
    // 常驻胶囊里显示的"在跑数量"：主会话 + 子代理，跟一个主会话开 3 个子代理就是 4
    view.activeTotal = view.running + view.attention + subRunning;
    return view;
}

function sortTasks(tasks) {
    const list = tasks.slice(0);
    list.sort(function (a, b) {
        // 排序也用派生状态：子代理还在跑的父任务要排在"已完成"前面
        const ai = a.derivedState || a.state;
        const bi = b.derivedState || b.state;
        const sa = ORDER[ai] === undefined ? 5 : ORDER[ai];
        const sb = ORDER[bi] === undefined ? 5 : ORDER[bi];
        if (sa !== sb) return sa - sb;
        return (b.lastAt || 0) - (a.lastAt || 0);
    });
    return list;
}

function readSnapshot(source, nowMs, settings) {
    if (!source || typeof source !== "object") {
        return { status: "unconfigured", updatedAt: null, stale: 0, machine: "" };
    }
    const state = String(source.status || "").toLowerCase();
    if (state === "unconfigured") return { status: "unconfigured", updatedAt: null, stale: 0, machine: "" };
    if (state !== "ready") return { status: "offline", updatedAt: null, stale: 0, machine: "" };
    if (typeof source.text !== "string" || source.text.trim() === "") {
        return { status: "empty", updatedAt: null, stale: 0, machine: "" };
    }
    let raw;
    try {
        raw = JSON.parse(source.text);
    } catch (error) {
        return { status: "invalid", updatedAt: null, stale: 0, machine: "" };
    }
    if (!raw || typeof raw !== "object") return { status: "invalid", updatedAt: null, stale: 0, machine: "" };
    const listRaw = Array.isArray(raw) ? raw : (Array.isArray(raw.tasks) ? raw.tasks : (Array.isArray(raw.items) ? raw.items : null));
    if (!listRaw) return { status: "invalid", updatedAt: null, stale: 0, machine: "" };
    const tasks = [];
    for (let i = 0; i < listRaw.length && tasks.length < 40; i += 1) {
        const task = normalizeTask(listRaw[i], i, nowMs);
        if (task) tasks.push(task);
    }
    const keepDone = clamp(num(settings.keep_done), 0, 120) * 60000;
    const kept = [];
    for (let i = 0; i < tasks.length; i += 1) {
        const task = tasks[i];
        // 完成的任务过了保留时长就让位给在跑的任务。
        // 但如果它的子代理还在跑，就不能清 —— 父会话先收工很常见，
        // 清掉父任务会连带把"在跑的子代理"一起藏起来，计数就跟实际对不上了。
        let liveSub = false;
        if (task.subs && task.subs.length > 0) {
            for (let si = 0; si < task.subs.length; si += 1) {
                const st = task.subs[si].state;
                if (st === "running" || st === "attention") { liveSub = true; break; }
            }
        }
        if (task.state === "succeeded" && !liveSub && num(settings.keep_done) !== null &&
            nowMs - (task.lastAt || nowMs) > keepDone) continue;
        kept.push(task);
    }
    const updatedRaw = num(raw.updatedAt);
    const updatedAt = updatedRaw !== null ? updatedRaw
        : (num(raw.updated_at) !== null ? num(raw.updated_at) * 1000 : nowMs);
    return {
        status: "ready",
        updatedAt: updatedAt,
        stale: Math.max(0, nowMs - updatedAt),
        machine: clean(raw.machine || raw.host || "", 40),
        // tasks 是给显示用的（已按「保留已完成」过滤），
        // allTasks 是统计用的原始记录。
        // 「保留已完成 = 0」时刚完成的任务会立刻从 tasks 里消失，
        // 如果统计也看 tasks，那一刻就永远看不到它完成，完成数不会增加。
        tasks: kept,
        allTasks: tasks
    };
}

// ---------- 速度采样（桥接器没给速度时的兜底） ----------

function trackSpeeds(tasks, storage, nowMs) {
    const base = storage && storage.samples && typeof storage.samples === "object" ? storage.samples : {};
    const next = {};
    const live = {};
    for (let i = 0; i < tasks.length; i += 1) live[tasks[i].id] = true;
    for (let i = 0; i < tasks.length; i += 1) {
        const task = tasks[i];
        const tok = task.tokensOut !== null && task.tokensOut !== undefined ? task.tokensOut : task.tokens;
        if (tok === null) continue;
        if (task.speed === null) {
            const previous = base[task.id];
            if (previous && typeof previous === "object") {
                const prevTokens = num(previous.tok);
                const prevAt = num(previous.at);
                if (prevTokens !== null && prevAt !== null && tok >= prevTokens) {
                    const seconds = (nowMs - prevAt) / 1000;
                    if (seconds >= 8) task.speed = clamp((tok - prevTokens) / seconds, 0, 5000);
                }
            }
        }
        next[task.id] = { tok: tok, at: nowMs };
    }
    // 已消失任务的采样先留一会儿，避免短暂掉线后速度归零
    let spare = 0;
    for (const key in base) {
        if (!Object.prototype.hasOwnProperty.call(base, key) || live[key] || spare >= 12) continue;
        next[key] = base[key];
        spare += 1;
    }
    return next;
}

function pushHistory(storage, value, nowMs) {
    const list = storage && Array.isArray(storage.history) ? storage.history : [];
    const next = [];
    for (let i = 0; i < list.length; i += 1) {
        const point = list[i];
        if (Array.isArray(point) && point.length === 2 && num(point[0]) !== null && num(point[1]) !== null) {
            next.push([num(point[0]), num(point[1])]);
        }
    }
    if (value !== null) {
        const last = next.length > 0 ? next[next.length - 1] : null;
        if (last && nowMs - last[0] < 8000) next[next.length - 1] = [nowMs, value];
        else next.push([nowMs, value]);
    }
    if (next.length > HISTORY) next.splice(0, next.length - HISTORY);
    return next;
}

// ---------- 统计与提醒 ----------

function readStats(storage) {
    const source = storage && storage.stats && typeof storage.stats === "object" ? storage.stats : {};
    const days = {};
    if (source.days && typeof source.days === "object") {
        for (const key in source.days) {
            if (!Object.prototype.hasOwnProperty.call(source.days, key)) continue;
            const count = num(source.days[key]);
            if (count !== null && count > 0) days[key] = count;
        }
    }
    // has_total 用来区分「新格式的 0」和「老格式没有这个字段」。
    // 老版本的 storage 只有 days，没有 total，直接读成 0 会把已攒的
    // 累计数清零（升级后累计突然归零）。首次见到老格式时用 days 求和迁移。
    const hasTotal = source.total !== undefined && source.total !== null;
    return {
        days: days,
        total: num(source.total) || 0,       // 单调累计，只增不减
        hasTotal: hasTotal
    };
}

function mergeStats(storage, tasks, nowMs) {
    const prev = readStats(storage);
    // tasks 为 null 表示这一轮没有拿到真实快照（离线回退）：
    // 既不新增完成，也不改基线 —— 只有确认有效的新数据才算一次完成。
    if (tasks === null || tasks === undefined) {
        return { days: prev.days, today: prev.days[dateKey(nowMs)] || 0, total: prev.total };
    }
    const days = prev.days;
    // 老格式迁移要用的原始明细：必须在往 days 里加今天的新完成之前取快照，
    // 否则今天的 finished 会被算两次（一次在迁移求和里、一次在后面 += finished）。
    const legacyBase = prev.hasTotal ? null : Object.assign({}, prev.days);
    const seen = storage && storage.seen && typeof storage.seen === "object" ? storage.seen : {};
    const baseline = Object.keys(seen).length > 0;
    const today = dateKey(nowMs);
    let finished = 0;
    for (let i = 0; i < tasks.length; i += 1) {
        const task = tasks[i];
        if (task.state !== "succeeded") continue;
        if (!baseline) continue;                 // 首次运行没有基线，历史完成不计入今天
        const before = seen[task.id];
        if (!before || before.state !== "succeeded") finished += 1;
    }
    if (finished > 0) days[today] = (num(days[today]) || 0) + finished;

    // 累计用单调计数器，只增不减。
    // 不能拿 days 求和：days 只保留最近 DAYS 天，超出的会在这里被裁掉，
    // 求和会让「累计」随着时间推移越算越少（攒了 180 天、只剩 90 天明细时腰斩）。
    let total = prev.total;
    if (legacyBase) {
        // 从没有 total 字段的老 storage 迁过来：这是唯一一次可以用 days
        // 求和的时机（此时 days 还是完整的历史）。注意用 legacyBase 而不是
        // days —— days 里已经加过今天的新完成了。
        for (const key in legacyBase) {
            if (Object.prototype.hasOwnProperty.call(legacyBase, key)) total += num(legacyBase[key]) || 0;
        }
        total += finished;
    }
    if (!baseline && Object.keys(days).length === 0 && total === 0) {
        // 首次安装/重装：把当前已完成的当作起点，别一直显示 0
        let seed = 0;
        for (let i = 0; i < tasks.length; i += 1) {
            if (tasks[i].state === "succeeded") seed += 1;
        }
        if (seed > 0) { days[today] = seed; total = seed; }
    } else if (finished > 0 && !legacyBase) {
        total += finished;
    }

    const keys = Object.keys(days).sort();
    if (keys.length > DAYS) {
        for (let i = 0; i < keys.length - DAYS; i += 1) delete days[keys[i]];
    }

    // 兜底不变量：累计不可能小于明细之和。
    // 明文日历是实际发生过的完成，total 只是一个计数器；两者冲突时以明细为准。
    // 旧版本（1.5.15/1.5.16）用「日期起点」从累计里减法，会把计数器改坏，
    // 于是出现「今日完成 4 / 累计完成 3」这种矛盾显示。这里把它纠正回来。
    let detail = 0;
    for (const key in days) {
        if (Object.prototype.hasOwnProperty.call(days, key)) detail += num(days[key]) || 0;
    }
    if (detail > total) total = detail;

    return {
        days: days,
        today: days[today] || 0,
        total: total                 // 单调累计，只增不减
    };
}

// 「见过哪些任务」的计数基线。和展示缓存（storage.cache）彻底分开：
//
//   · 展示缓存只留 12 条，是为了离线时还能画出一屏；
//   · 计数基线必须记得住所有还在快照里的任务，否则被挤出去的那条
//     下一轮会被当成"新完成"，今日/累计凭空 +1 甚至 +N。
//     曾经的上限是 24，而快照最多 40 条，这个 bug 就出在这里。
//   · 离线/缓存回退时不更新这个基线：那时看到的是一份裁剪过的旧数据，
//     拿它覆盖基线就等于把没看见的任务全忘掉，恢复后又要重新计一次。
//
// 容量上限放到 200（远大于单次快照的任务数上限 40），按最后活动时间淘汰。
const SEEN_LIMIT = 200;

function nextSeen(storage, tasks, nowMs, isRealSnapshot) {
    const prev = storage && storage.seen && typeof storage.seen === "object" ? storage.seen : {};
    // 不是真实快照（离线回退）就原样保留基线，不新增也不淘汰
    if (isRealSnapshot === false) return prev;

    const next = {};
    // 先继承：已经记过的任务不能因为这一轮没出现在快照里就被忘掉
    for (const id in prev) {
        if (Object.prototype.hasOwnProperty.call(prev, id)) next[id] = prev[id];
    }
    for (let i = 0; i < tasks.length; i += 1) {
        const task = tasks[i];
        next[task.id] = { state: task.state, at: task.lastAt || nowMs };
    }

    const keys = Object.keys(next);
    if (keys.length > SEEN_LIMIT) {
        keys.sort(function (a, b) { return (next[a].at || 0) - (next[b].at || 0); });
        for (let i = 0; i < keys.length - SEEN_LIMIT; i += 1) delete next[keys[i]];
    }
    return next;
}

function stageLabel(task, overrideState) {
    const state = overrideState || task.state;
    if (state === "attention") return STAGES.waiting;
    if (state === "error") return STAGES.error;
    if (state === "idle") return STAGES.idle;
    // 父会话这一轮已经结束，但子代理还在跑：说"子任务在跑"，别说"已完成"，
    // 否则同一行会出现"已完成 · 4 个子任务在跑"这种自相矛盾的话。
    if (state === "running" && task.state !== "running" && task.state !== "attention") {
        return task.liveSubs > 0 ? STAGES.background : STAGES.done;
    }
    if (state === "succeeded") return STAGES.done;
    const label = STAGES[task.stage];
    // 在跑但拿不到阶段时给个中性说法，别显示成"空闲"（自相矛盾）
    return label && label !== STAGES.idle ? label : STAGES.thinking;
}

function headline(view, ctx) {
    // 数据源有问题时别显示"没有任务"，那会误导用户
    if (ctx && ctx.snapshot && ctx.snapshot.status && ctx.snapshot.status !== "ready") {
        if (ctx.snapshot.status === "unconfigured") return "尚未接入数据源";
        if (ctx.snapshot.status === "invalid") return "数据格式无法识别";
        if (ctx.snapshot.status === "empty") return "等待第一份数据";
        return "数据源暂不可用";
    }
    // 口径必须和画布顶栏一致：子代理在跑也算"在跑"，
    // 否则会出现 label 说"没有正在运行的任务"、顶栏写"1 在跑"自相矛盾。
    const activeAll = view.activeTotal === undefined ? view.running + view.attention : view.activeTotal;
    if (view.attention > 0) return short(view.attention + " 个任务等待你", 40);
    if (view.errors > 0 && activeAll === 0) return short(view.errors + " 个任务出错", 40);
    if (activeAll > 0) return short(activeAll + " 个任务在跑", 40);
    if (view.done > 0) return short("全部完成 · " + view.done + " 个", 40);
    return "没有正在运行的任务";
}

function summaryLine(view) {
    const parts = [];
    if (view.running > 0) parts.push(view.running + " 个在跑");
    if (view.attention > 0) parts.push(view.attention + " 个等待");
    if (view.errors > 0) parts.push(view.errors + " 个出错");
    if (view.done > 0) parts.push(view.done + " 个完成");
    const head = parts.length > 0 ? parts.join(" · ") : "暂无任务";
    const tail = view.speed !== null ? "合计 " + fmtSpeed(view.speed)
        : (view.running > 0 ? "速度待采样" : "无速度数据");
    return head + " · " + tail;
}

function statusNote(snapshot, tasks, recovered) {
    if (snapshot.status === "unconfigured") {
        // note 是详情页顶部那行说明。新用户最需要的是"先有文件"这一步，
        // 不能一上来就让他去授权一个还不存在的东西。
        return recovered
            ? "尚未授权数据文件，以下为最后一次读数。"
            : "首次使用需先运行桥接器生成 progress.json（下载地址与步骤见插件安装页）。生成后到「设置 → 插件 → 已安装 → 授权数据源」选中该文件。";
    }
    if (recovered) {
        return "桥接器 " + clock(snapshot.updatedAt || Date.now()) + " 的数据，可能已停止运行。";
    }
    if (snapshot.status === "invalid") {
        return "返回内容不是可识别的进度快照，需要包含 tasks 数组的 JSON。";
    }
    if (snapshot.status === "empty") {
        return "返回内容为空，等待桥接器写入第一份快照。";
    }
    if (snapshot.status === "offline") {
        return "数据源暂不可用，检查桥接器是否在运行（路径见桥接器目录下的 bridge.log）。";
    }
    if (snapshot.stale > STALE_MS) {
        return "快照更新于 " + clock(snapshot.updatedAt) + "，桥接器可能没有在运行。";
    }
    if (tasks.length === 0) {
        return "快照里没有任务。新开一个对话后这里会出现第一条。";
    }
    // 一切正常时不写 note（详情页顶部那行留给异常），
    // 但「授权的是哪个文件」这个信息对排查很有用，放到 offline 分支去说。
    return "";
}

// ---------- status ----------

function buildStatus(view, ctx) {
    const tasks = sortTasks(view.tasks);
    let state = "idle";
    if (view.attention > 0) state = "paused";
    else if (view.running > 0) state = "running";
    else if (view.errors > 0) state = "error";
    else if (view.done > 0) state = "succeeded";
    // 注意：不要报 "offline"——宿主会用自己的占位文案（"数据源失联"）盖掉我们的画布。
    // 改成用缓存数据继续显示，把"读的是旧数"写进 note 就够了。
    if (ctx.recovered && state === "idle") state = "idle";

    const status = {
        state: state,
        label: headline(view, ctx),
        summary: short(summaryLine(view), 120),
        observed_at: Math.floor((ctx.snapshot.updatedAt || ctx.nowMs) / 1000)
    };
    // 不再报「本轮进度」：会话进度测不准，满屏 90+/100+ 是假读数
    const metrics = [{ label: "速度", value: fmtSpeed(view.speed) }];
    if (view.context !== null) metrics.push({ label: "上下文", value: fmtPct(view.context) });
    metrics.push({ label: "今日完成", value: String(ctx.stats.today) });
    metrics.push({ label: "累计完成", value: String(ctx.stats.total) });
    status.metrics = metrics.slice(0, 6);
    // 数据有效到下次刷新（refreshSeconds=60），不再用数据时间+固定值
    // 桥接器短暂停止时不至于立刻显示"已过期"
    status.expires_at = Math.floor(ctx.nowMs / 1000) + 120;

    const items = [];
    for (let i = 0; i < tasks.length && items.length < MAX_ITEMS; i += 1) {
        const task = tasks[i];
        const shownState = task.derivedState || task.state;
        const detail = [stageLabel(task, shownState)];
        if (shownState === "running" || shownState === "attention") {
            if (task.speed !== null) detail.push(fmtSpeed(task.speed));
            if (task.elapsed !== null && task.elapsed !== undefined) detail.push(fmtElapsed(task.elapsed));
        }
        items.push({
            label: short(task.title, 28),
            detail: short(detail.join(" · "), 80),
            state: shownState === "attention" ? "paused" : shownState === "error" ? "failed" : shownState
        });
    }
    if (items.length > 0) status.items = items;

    const series = [];
    for (let i = 0; i < ctx.history.length; i += 1) {
        const point = ctx.history[i];
        if (Array.isArray(point) && num(point[1]) !== null) series.push(Math.round(num(point[1]) * 10) / 10);
    }
    if (series.length >= 2) {
        status.series = series.slice(-48);
        status.series_label = "速度";
    }

    const tags = [];
    const used = {};
    for (let i = 0; i < tasks.length && tags.length < 4; i += 1) {
        const provider = PROVIDERS[tasks[i].provider] || PROVIDERS.other;
        if (used[tasks[i].provider]) continue;
        used[tasks[i].provider] = true;
        tags.push(short(provider.tag, 8));
    }
    if (tags.length > 0) status.tags = tags;

    // 多个任务在等确认时，说明里补齐是哪些
    const waiting = [];
    for (let i = 0; i < tasks.length && waiting.length < 3; i += 1) {
        if (tasks[i].state === "attention") waiting.push(short(tasks[i].title, 18));
    }
    const note = statusNote(ctx.snapshot, tasks, ctx.recovered);
    const lines = [];
    if (waiting.length > 0) lines.push("等待确认：" + waiting.join("、"));
    if (note) lines.push(note);
    if (lines.length > 0) status.note = noteText(lines.join("\n"), 300);
    return status;
}

// ---------- canvas ----------

function buildCanvas(view, ctx) {
    const settings = ctx.settings;
    const limit = clamp(num(settings.focus_limit) === null ? 4 : num(settings.focus_limit), 1, MAX_ROWS);
    const rows = sortTasks(view.tasks).slice(0, limit);
    const compact = rows.length > 4;
    const tiny = rows.length > 6;
    const rowH = tiny ? 28 : compact ? 36 : 44;
    const headH = 22;
    const hasChart = (ctx.history || []).length >= 2;
    const bottomH = tiny ? 24 : (hasChart && settings.show_chart !== false) ? 64 : 44;
    const goal = num(settings.pace_goal);
    const showModel = flag(settings.show_model, true);
    const showSubs = flag(settings.show_subagents, true);
    const nodes = [];

    let y = headH + 4;
    const SUB_H = compact ? 26 : 28;
    const MAX_SUB_ROWS = 3;
    // 先算总高度：每个任务的行高 + 子代理行高
    let rowsHeight = 0;
    if (rows.length > 0) {
        for (let i = 0; i < rows.length; i += 1) {
            rowsHeight += rowH;
            if (showSubs && rows[i].subs.length > 0) {
                const n = Math.min(rows[i].subs.length, MAX_SUB_ROWS);
                rowsHeight += n * SUB_H;
                if (rows[i].subs.length > MAX_SUB_ROWS) rowsHeight += 16;
            }
        }
        rowsHeight += 6;
    } else {
        // 首次安装的引导比普通空态高：三行步骤 + 一行版本要求
        rowsHeight = ctx.snapshot.status === "unconfigured" ? 158 : 48;
    }
    const height = clamp(Math.round(headH + 4 + rowsHeight + bottomH), 40, 360);
    nodes.push({ rect: [0, 0, W, height], r: 12, fill: "$card" });

    // 顶栏：左侧计数，右侧合计速度（不写插件名/标题字样）
    // 顶栏数字和胶囊里的保持一致：主会话 + 子代理，一共几个在动
    const counts = [];
    const activeAll = view.activeTotal === undefined ? view.running + view.attention : view.activeTotal;
    if (activeAll > 0) {
        counts.push(view.subRunning > 0
            ? activeAll + " 在跑（" + (view.running + view.attention) + " 主 + " + view.subRunning + " 子）"
            : activeAll + " 在跑");
    }
    if (view.done > 0) counts.push(view.done + " 完成");
    const countRoom = Math.max(60, W - 14 - 14 - 150);
    // 顶栏左侧：没有任务时的说法要跟下面的内容对上。
    // 首次安装下面写的是"需要先运行桥接器"，顶栏就不能写"暂无任务"——
    // 那会让人以为已经连上了、只是眼下没任务。
    const emptyHead = ctx.snapshot.status === "unconfigured" ? "等待接入"
        : ctx.snapshot.status === "ready" ? "暂无任务"
            : "数据源未就绪";
    nodes.push({
        text: fit(counts.length > 0 ? counts.join(" · ") : emptyHead, countRoom, 10),
        at: [14, 15], size: 10, weight: 600, fill: "$text", max_width: countRoom
    });
    const pace = [];
    if (view.speed !== null) {
        pace.push(fmtSpeed(view.speed));
        if (goal !== null && goal > 0) pace.push(view.speed >= goal ? "达标" : "偏慢");
    } else if (view.attention > 0) {
        pace.push("等待确认");
    }
    if (pace.length > 0) {
        const slow = goal !== null && goal > 0 && view.speed !== null && view.speed < goal;
        nodes.push({
            text: fit(pace.join(" · "), 140, 10), at: [W - 34, 15], size: 10, align: "right",
            weight: 600, fill: slow ? WARN : "$muted", max_width: 140
        });
    }

    // 置顶按钮：照便签、剪切板的做法，点亮后常驻在岛上
    const pinnedNow = ctx.island === true;
    const btnX = W - 28;
    nodes.push({
        id: "pin-btn",
        rect: [btnX, 3, 22, 18], r: 5,
        fill: pinnedNow ? ACCENT + "2E" : "#00000000",
        hit: { action: "pin" },
        hover: { fill: pinnedNow ? ACCENT + "45" : "$track", hint: pinnedNow ? "取消置顶" : "置顶到岛上" }
    });
    // 图钉：方形钉帽 + 收窄的钉身 + 针（三段式，避免看成"人"）
    const px = btnX + 11;
    const pinColor = pinnedNow ? ACCENT : "$muted";
    nodes.push({
        rect: [px - 3.6, 6.2, 7.2, 4.2], r: 1.4,
        fill: pinnedNow ? ACCENT : "#00000000",
        stroke: pinColor, width: 1.15
    });
    nodes.push({
        path: "M" + (px - 1.9) + " 10.4L" + px + " 13.2L" + (px + 1.9) + " 10.4",
        stroke: pinColor, width: 1.15, cap: "round"
    });
    nodes.push({ line: [px, 13.2, px, 16.8], stroke: pinColor, width: 1.15, cap: "round" });

    nodes.push({ line: [14, headH - 4, W - 14, headH - 4], stroke: "$track", width: 1, dash: [3, 3] });

    const safeY2 = height - bottomH - 6;
    for (let i = 0; i < rows.length; i += 1) {
        if (y + rowH > safeY2) break;   // 空间不够就截断，别渲染到画布外面
        const task = rows[i];
        const provider = PROVIDERS[task.provider] || PROVIDERS.other;
        // 父会话自己结束了但子代理还在跑：画成"在跑"，别给勾号
        const shownState = task.derivedState || task.state;
        const attention = shownState === "attention";
        const ringColor = attention ? WARN : shownState === "succeeded" ? OK
            : shownState === "error" ? BAD : provider.color;
        const radius = tiny ? 7 : compact ? 9 : 13;
        const cy = y + (tiny ? 10 : compact ? 13 : 16);
        const cx = 14 + radius;
        // 不显示百分比：会话进度本来就测不准，满屏 90+ / 100+ 是假读数。
        // 在跑就转圈，等确认就停住变琥珀，完成打勾，出错打叉。
        nodes.push({ circle: [cx, cy, radius], fill: attention ? "#F0A02018" : "$card", stroke: "$track", width: 2.5 });
        if (shownState === "running") {
            // spin 是绕"节点自己所在坐标系的原点"转的。直接把弧画在全局坐标上，
            // 它会绕着画布左上角甩出去（就是之前看着很搞笑的原因）。
            // 放进 translate 到圆心的 group 里，局部原点就成了圆心，转起来才是原地转圈。
            // 呼吸圆环：空心圆忽大忽小，像心跳一样表示"在运行"
            nodes.push({
                id: "spin-" + task.id,
                circle: [cx, cy, radius - 1],
                stroke: ringColor, width: 2,
                loop: { kind: "pulse", period_ms: 1400 }
            });
        } else if (shownState === "succeeded") {
            nodes.push({
                path: "M" + (cx - 4) + " " + cy + "L" + (cx - 1) + " " + (cy + 3.4) + "L" + (cx + 4.4) + " " + (cy - 3),
                stroke: OK, width: 2, cap: "round"
            });
        } else if (shownState === "error") {
            nodes.push({
                path: "M" + (cx - 3.6) + " " + (cy - 3.6) + "L" + (cx + 3.6) + " " + (cy + 3.6) +
                    "M" + (cx + 3.6) + " " + (cy - 3.6) + "L" + (cx - 3.6) + " " + (cy + 3.6),
                stroke: BAD, width: 2, cap: "round"
            });
        } else if (attention) {
            // 等确认：静止的琥珀环，和"还在动"形成对比
            nodes.push({
                arc: { c: [cx, cy], r: radius, start: -90, sweep: 300 },
                stroke: WARN, width: 2.5, cap: "round"
            });
            nodes.push({ circle: [cx, cy, 1.8], fill: WARN });
        } else {
            nodes.push({ circle: [cx, cy, 2.4], fill: "$dim" });
        }

        // 右侧两行：速度+用时 / 模型+推理等级（对齐原版的信息密度）
        const textX = cx + radius + 10;
        // 先算出右侧那一行要多宽，再把左边标题的可用宽度让出来。
        // 写死 rightW 会在速度到三位数（123.4 t/s）+ 长用时（1时1分）时溢出被裁掉。
        const rightSize = compact ? 9.5 : 10.5;
        const speedStr = (settings.task_speed !== false && task.speed !== null &&
            (shownState === "running" || shownState === "attention")) ? fmtSpeed(task.speed) : "";
        const usedVal = task.elapsed !== null && task.elapsed !== undefined ? task.elapsed : null;
        const timeStr = (settings.task_time !== false && usedVal !== null) ? fmtElapsed(usedVal) : "";
        const rightText = [speedStr, timeStr].filter(function (s) { return s !== ""; }).join("  ");
        const measured = rightText ? Math.ceil(textWidth(rightText, rightSize)) : 0;
        const rightW = clamp(Math.max(compact ? 74 : 104, measured + 2), 40, 150);
        const textW = W - textX - rightW - 12;
        nodes.push({
            id: "title-" + task.id,
            text: fit(task.title, textW, compact ? 11 : 12),
            at: [textX, tiny ? y + 9 : compact ? y + 12 : y + 13],
            size: tiny ? 10 : compact ? 11 : 12, weight: 600, fill: "$text", max_width: textW
        });
        {
            // 父会话收工、子代理还在跑的时候，"等待后台 · 4 个子任务在跑"是废话重复，
            // 直接把子任务数当成这一行的阶段说明。
            const base = task.stageText || stageLabel(task, task.derivedState);
            const bits = [];
            if (task.liveSubs > 0 && !task.stageText) bits.push(task.liveSubs + " 个子任务在跑");
            else if (base) bits.push(base);
            if (settings.task_context !== false && task.context !== null && task.context >= 1) bits.push("上下文 " + fmtPct(task.context));
            nodes.push({
                id: "sub-" + task.id,
                text: fit(bits.join(" · "), W - textX - 12, compact ? 8.5 : 9.5),
                at: [textX, compact ? y + 24 : y + 28], size: compact ? 8.5 : 9.5,
                fill: attention ? WARN : "$muted", max_width: W - textX - 12
            });
        }

        const rightX = W - 14;
        if (rightText) {
            nodes.push({
                id: "right-" + task.id,
                text: rightText, at: [rightX, compact ? y + 12 : y + 13],
                size: rightSize, align: "right", weight: 600,
                fill: attention ? WARN : "$text", max_width: rightW
            });
        }
        const bottom = [];
        const model2 = showModel ? modelLabel(task.model) : "";
        if (model2) bottom.push(model2);
        const effort2 = settings.task_effort !== false ? effortLabel(task.effort) : "";
        if (effort2) bottom.push(effort2);
        if (bottom.length > 0) {
            nodes.push({
                id: "meta-" + task.id,
                text: bottom.join(" "), at: [rightX, compact ? y + 25 : y + 28],
                size: compact ? 8 : 9, align: "right", fill: provider.color, max_width: rightW
            });
        }
        y += rowH;

        // 子代理行：缩进 + 树线 + 各自的速度/用时/模型（对齐 Pacer 原版）
        // 但内容不能超出画布底部（下方要留出曲线+页脚空间）
        const safeY = height - bottomH - 6;
        if (showSubs && task.subs.length > 0 && y + SUB_H <= safeY) {
            const treeX = cx;
            const subIndent = 38;
            const subRoom = Math.floor((safeY - y) / SUB_H);
            const visible = Math.min(task.subs.length, MAX_SUB_ROWS, Math.max(1, subRoom));
            const subTop = y;
            for (let j = 0; j < visible; j += 1) {
                const sub = task.subs[j];
                const subCy = y + SUB_H / 2;
                // 树线：竖线从父环底部连到最后一个子行
                if (j === 0) {
                    nodes.push({ line: [treeX, subTop, treeX, subTop + visible * SUB_H - 4], stroke: "$track", width: 1 });
                }
                // 短横线连到子行
                nodes.push({ line: [treeX, subCy, treeX + 6, subCy], stroke: "$track", width: 1 });
                // 子行小圆点
                const subColor = sub.state === "succeeded" ? OK : sub.state === "attention" ? WARN : provider.color;
                nodes.push({ circle: [treeX + 8, subCy, 2.2], fill: subColor });
                // 子行标题
                // 子行右侧：速度 + 用时（同样按实测宽度，四位数速度不截断）
                const subRight = [];
                if (sub.speed !== null && sub.speed !== undefined) subRight.push(fmtSpeedShort(sub.speed));
                if (sub.elapsed !== null && sub.elapsed !== undefined) subRight.push(fmtElapsed(sub.elapsed));
                const subRightText = subRight.join(" ");
                const subRightW = subRightText ? clamp(Math.ceil(textWidth(subRightText, 8.5)) + 2, 40, 96) : 80;
                const subTextW = W - 14 - subRightW - 12 - (subIndent + 4);
                nodes.push({
                    text: fit(sub.title, subTextW, 8.5),
                    at: [subIndent + 4, subCy + 2], size: 8.5,
                    fill: sub.state === "attention" ? WARN : "$text", max_width: subTextW
                });
                if (subRightText) {
                    nodes.push({
                        text: subRightText, at: [W - 14, subCy + 2], size: 8.5,
                        align: "right", fill: "$muted", max_width: subRightW
                    });
                }
                y += SUB_H;
            }
            // 超出数量（有空间才显示）
            if (task.subs.length > visible && y + 16 < safeY) {
                nodes.push({
                    text: "另外 " + (task.subs.length - visible) + " 个子代理",
                    at: [subIndent + 4, y + 10], size: 8, fill: "$dim", max_width: 120
                });
                y += 16;
            }
        }
    }

    if (rows.length === 0 && ctx.snapshot.status === "unconfigured") {
        // 首次安装的引导。
        // 这里不能只说"去授权 progress.json"——那个文件要跑过桥接器才存在，
        // 新用户看到一句"授权"会去插件目录里找一个还不存在的东西。
        // 所以把「先有文件」这一步写在最前面，并指明在哪看下载地址。
        nodes.push({
            text: "首次使用：需要先运行桥接器",
            at: [W / 2, y + 16], size: 12, align: "center", weight: 600, fill: "$text", max_width: W - 28
        });
        nodes.push({
            text: "桥接器读会话文件，生成 progress.json",
            at: [W / 2, y + 34], size: 9, align: "center", fill: "$muted", max_width: W - 28
        });

        // 第①步：下载。放一个可点的「复制下载链接」按钮——用户不必回插件页找网址。
        // 这是画布记录里的 copy 动作，不打开浏览器，也不申请任何网络权限。
        nodes.push({ text: "① 下载桥接包并完整解压", at: [24, y + 56], size: 9.5, fill: "$text", max_width: W - 48 });
        nodes.push({
            rect: [24, y + 64, 132, 24], r: 6, fill: "$card",
            hit: { copy: BRIDGE_URL },
            hover: { fill: "$track" }
        });
        nodes.push({
            text: "复制下载链接", at: [90, y + 80], size: 9.5, align: "center", fill: ACCENT, max_width: 124
        });
        nodes.push({
            text: "约 34 MB，包内已带 Node 运行时", at: [162, y + 80], size: 8.5, fill: "$dim", max_width: W - 162 - 14
        });

        const steps = [
            "② 双击 bridge\\setup-bridge.cmd",
            "③ 在岛仔授权它给出的 progress.json"
        ];
        for (let i = 0; i < steps.length; i += 1) {
            nodes.push({
                text: steps[i],
                at: [24, y + 106 + i * 16], size: 9.5, fill: "$text", max_width: W - 48
            });
        }
        y += 146;
    } else if (rows.length === 0) {
        // 快照过期时要说清是"桥接器停了"，不能让人以为只是没任务
        const staleSnap = ctx.snapshot.status === "ready" && ctx.snapshot.stale > STALE_MS;
        const message = ctx.snapshot.status === "invalid" ? "快照格式无法识别"
            : ctx.snapshot.status === "empty" ? "等待第一份快照"
                : ctx.snapshot.status === "offline" ? "数据源暂不可用"
                    : staleSnap ? "桥接器已停止刷新"
                        : "没有正在运行的任务";
        nodes.push({ text: message, at: [W / 2, y + 14], size: 13, align: "center", weight: 600, fill: "$text" });
        const hint = ctx.snapshot.status === "ready"
            ? (staleSnap
                ? "最后一份快照 " + (ctx.snapshot.updatedAt ? clock(ctx.snapshot.updatedAt) : "—") + "，启动桥接器后恢复"
                : "新开一个对话后这里会出现第一条")
            : ctx.snapshot.status === "offline" ? "双击桥接包里的 setup-bridge.cmd 重新启动"
                : ctx.snapshot.status === "invalid" ? "文件内容不是进度快照，可能被其它程序改写了"
                    : "进度文件还没有内容，等桥接器写入";
        nodes.push({
            text: hint,
            at: [W / 2, y + 32], size: 9.5, align: "center", fill: "$dim", max_width: W - 28
        });
        y += 48;
    }

    // 底部：速度曲线 + 页脚（留出固定高度，避免曲线与页脚重叠）
    const blockTop = y;
    const showChart = settings.show_chart !== false;
    const values = [];
    for (let i = 0; i < ctx.history.length; i += 1) {
        const point = ctx.history[i];
        if (Array.isArray(point) && num(point[1]) !== null) values.push(num(point[1]));
    }
    const chartTop = blockTop + 14;
    const chartBottom = blockTop + 40;
    const goalText = goal !== null && goal > 0 ? "目标 " + goal + " t/s" : "";
    if (showChart && values.length >= 2) {
        let low = values[0];
        let high = values[0];
        for (let i = 1; i < values.length; i += 1) {
            if (values[i] < low) low = values[i];
            if (values[i] > high) high = values[i];
        }
        if (goal !== null && goal > 0) low = Math.min(low, goal);
        if (high - low < 1) {
            high += 1;
            low = Math.max(0, low - 1);
        }
        const points = [];
        for (let i = 0; i < values.length; i += 1) {
            const x = 14 + (W - 28) * i / (values.length - 1);
            const value = clamp(values[i], low, high);
            const py = chartBottom - (value - low) / (high - low) * (chartBottom - chartTop);
            points.push([Math.round(x * 10) / 10, Math.round(py * 10) / 10]);
        }
        const slow = goal !== null && goal > 0 && view.speed !== null && view.speed < goal;
        const lineColor = slow ? WARN : ACCENT;
        if (goal !== null && goal > 0 && goal >= low && goal <= high) {
            const gy = chartBottom - (goal - low) / (high - low) * (chartBottom - chartTop);
            nodes.push({ line: [14, Math.round(gy * 10) / 10, W - 14, Math.round(gy * 10) / 10], stroke: "$track", width: 1, dash: [2, 3] });
        }
        nodes.push({
            points: points, area: chartBottom, stroke: lineColor, width: 1.6, cap: "round",
            fill: { linear: [[14, chartTop], [14, chartBottom]], stops: [[0, lineColor + "3D"], [1, lineColor + "00"]] }
        });
        const last = points[points.length - 1];
        nodes.push({ circle: [last[0], last[1], 2.4], fill: lineColor });
        nodes.push({ text: "速度曲线 · " + values.length + " 次采样", at: [14, blockTop + 9], size: 8.5, fill: "$dim" });
        if (goalText) {
            nodes.push({ text: goalText, at: [W - 14, blockTop + 9], size: 8.5, align: "right", fill: "$dim" });
        }
    } else if (showChart && rows.length > 0) {
        nodes.push({ text: "速度曲线：再刷新一次后开始绘制", at: [14, blockTop + 9], size: 9, fill: "$dim" });
        if (goalText) {
            nodes.push({ text: goalText, at: [W - 14, blockTop + 9], size: 8.5, align: "right", fill: "$dim" });
        }
    }

    // 页脚
    const stamp = ctx.snapshot.updatedAt ? clock(ctx.snapshot.updatedAt) : "—";
    nodes.push({
        text: "更新 " + stamp + " · 今日完成 " + ctx.stats.today + " 个",
        at: [14, height - 8], size: 8.5, fill: "$dim"
    });
    nodes.push({
        text: "累计完成 " + ctx.stats.total + " 个",
        at: [W - 14, height - 8], size: 8.5, align: "right", fill: "$dim"
    });
    return { height: Math.round(height), nodes: nodes };
}

// ---------- 常驻位 ----------

// 常驻胶囊：三种布局（横排完整 / 横排精简 / 竖排精简）
function buildPinned(view, settings, nowMs, pinned) {
    const goal = num(settings.pace_goal);
    // 只有子代理在跑时也要显示：父会话先收工是常态，但那几摊活还在动。
    // 原来这里只判 view.running + view.attention（主会话），于是「0 主 + 1 子」被判成没在跑。
    if (!pinned && view.activeTotal === 0 && view.errors === 0) return null;

    // 胶囊里那个数字是"在跑的东西有多少个"：主会话 + 子代理。
    // 一个主会话开 3 个子代理时显示 4，而不是 1 —— 那才反映实际在动几摊活。
    const active = view.activeTotal === undefined ? view.running + view.attention : view.activeTotal;
    const topActive = view.running + view.attention;
    if (!pinned && active === 0 && view.errors === 0) return null;
    let elapsed = null;
    let maxCtx = null;
    let stageText = "";
    // 用时/阶段/上下文也要连子代理一起看：父会话收工但子代理还在跑时，
    // 只看父任务会得到空阶段、空用时。
    const liveTasks = [];
    for (let i = 0; i < view.tasks.length; i += 1) {
        const task = view.tasks[i];
        if (task.state === "running" || task.state === "attention") liveTasks.push(task);
        if (task.subs && task.subs.length > 0) {
            for (let si = 0; si < task.subs.length; si += 1) {
                const sub = task.subs[si];
                if (sub.state === "running" || sub.state === "attention") liveTasks.push(sub);
            }
        }
    }
    for (let i = 0; i < liveTasks.length; i += 1) {
        const task = liveTasks[i];
        if (!stageText) stageText = task.stageText || stageLabel(task);
        if (task.context !== null && task.context !== undefined && (maxCtx === null || task.context > maxCtx)) maxCtx = task.context;
        let used = null;
        if (task.elapsed !== null && task.elapsed !== undefined) used = task.elapsed;
        else if (task.startedAt) used = Math.max(0, nowMs / 1000 - task.startedAt);
        if (used !== null && (elapsed === null || used > elapsed)) elapsed = used;
    }

    // 速度
    // 速度要连子代理一起算：父会话收工、子代理还在写代码时，
    // 只看主会话会得到"—"，但确实有活正在跑。
    const speedPool = [];
    for (let i = 0; i < view.tasks.length; i += 1) {
        const t = view.tasks[i];
        if (t.speed !== null && (t.state === "running" || t.state === "attention")) speedPool.push(t.speed);
        if (t.subs && t.subs.length > 0) {
            for (let si = 0; si < t.subs.length; si += 1) {
                const sub = t.subs[si];
                if (sub.speed !== null && sub.speed !== undefined &&
                    (sub.state === "running" || sub.state === "attention")) {
                    speedPool.push(sub.speed);
                }
            }
        }
    }
    // 口径要和顶栏一致：顶栏用的是 view.speed（主会话合计）。
    // 只有主会话都没速度时（父会话收工、只剩子代理在跑）才回退到子代理，
    // 否则同一屏两个数字会打架。
    let speedVal = view.speed;
    const speedMode = settings.pin_speed || "total";
    if (speedVal === null && speedPool.length > 0) {
        speedVal = speedPool.reduce(function (a, b) { return a + b; }, 0);
    }
    // max / avg 是用户主动选的另一种口径，就该老实给出"最快那一个"和"平均"，
    // 不能和 total 混着算（否则三档会显示同一个数）。
    if (speedMode === "max") {
        speedVal = speedPool.length > 0 ? Math.max.apply(null, speedPool) : null;
    } else if (speedMode === "avg") {
        speedVal = speedPool.length > 0
            ? speedPool.reduce(function (a, b) { return a + b; }, 0) / speedPool.length
            : null;
    }
    const speedText = speedVal !== null ? fmtSpeedShort(speedVal) : "—";

    let timeText = "";
    if (settings.pin_time !== false && elapsed !== null) {
        if (elapsed < 60) timeText = Math.round(elapsed) + "s";
        else if (elapsed < 3600) timeText = Math.round(elapsed / 60) + "m";
        else timeText = (Math.round(elapsed / 360) / 10).toFixed(1) + "h";
    }

    const layout = settings.pin_layout || "h";
    const nodes = [];

    if (layout === "v") {
        // 竖排：纯圆环，里面是运行中会话数；全部完成打勾
        const cx = 14;
        const cy = 11;
        const r = 9;
        const done = active === 0;
        const ringMode = settings.pin_ring || "context";
        // 底环
        nodes.push({ arc: { c: [cx, cy], r: r, start: 0, sweep: 360 }, stroke: done ? "$accent" : "$track", width: 2, cap: "round" });
        if (!done) {
            if (ringMode === "context" && maxCtx !== null && maxCtx > 0) {
                const pct = Math.round(clamp(maxCtx, 0, 100));
                const half = pct * 1.8;
                nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: Math.max(0.5, half) }, stroke: "#5B78F6", width: 2, cap: "round" });
                nodes.push({ arc: { c: [cx, cy], r: r, start: -90 + half, sweep: Math.max(0.5, pct * 3.6 - half) }, stroke: "#8C64F0", width: 2, cap: "round" });
            } else if (ringMode === "speed" && speedVal !== null && goal !== null && goal > 0) {
                const pct = Math.round(clamp(speedVal / goal * 100, 0, 100));
                nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: Math.max(0.5, pct * 3.6) }, stroke: speedVal >= goal ? "$accent" : "#F0A020", width: 2, cap: "round" });
            }
        }
        if (done) {
            // 绿色勾
            nodes.push({ path: "M" + (cx - 3.5) + " " + cy + "L" + (cx - 1) + " " + (cy + 3) + "L" + (cx + 4) + " " + (cy - 3), stroke: "$accent", width: 2.2, cap: "round", join: "round" });
        } else {
            nodes.push({ text: String(active), at: [cx, cy + 3], size: 10, align: "center", weight: 800, fill: "$accent" });
        }
        return { canvas: { width: 28, nodes: nodes } };
    }

    if (layout === "h_lite") {
        // 横排精简：环 + 速度（不带用时）
        const cx = 11;
        const cy = 11;
        const r = 8.5;
        const ringMode = settings.pin_ring || "context";
        nodes.push({ arc: { c: [cx, cy], r: r, start: 0, sweep: 360 }, stroke: "$track", width: 2, cap: "round" });
        if (ringMode === "context" && maxCtx !== null && maxCtx > 0) {
            const pct = Math.round(clamp(maxCtx, 0, 100));
            const half = pct * 1.8;
            nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: Math.max(0.5, half) }, stroke: "#5B78F6", width: 2, cap: "round" });
            nodes.push({ arc: { c: [cx, cy], r: r, start: -90 + half, sweep: Math.max(0.5, pct * 3.6 - half) }, stroke: "#8C64F0", width: 2, cap: "round" });
        } else if (ringMode === "speed" && speedVal !== null && goal !== null && goal > 0) {
            const pct = Math.round(clamp(speedVal / goal * 100, 0, 100));
            nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: Math.max(0.5, pct * 3.6) }, stroke: speedVal >= goal ? "$accent" : "#F0A020", width: 2, cap: "round" });
        }
        nodes.push({ text: String(active), at: [cx, cy + 3], size: 10, align: "center", weight: 800, fill: "$accent" });
        // 速度按实测宽度占位：三位数以上（如 123.4 t/s）比固定 48 宽，写死会挤掉后面的阶段
        const speedW = Math.max(44, Math.ceil(textWidth(speedText, 13)));
        nodes.push({ text: speedText, at: [20, 15], size: 13, weight: 700, fill: "$text", max_width: speedW });
        let liteX = 20 + speedW + 4;
        if (settings.pin_stage !== false && stageText) {
            const stageW = Math.max(28, Math.ceil(textWidth(stageText, 10)));
            if (liteX + stageW + 6 <= 156) {
                nodes.push({ text: stageText, at: [liteX, 15], size: 10, fill: "$dim", max_width: stageW });
                liteX += stageW + 2;
            }
        }
        return { canvas: { width: clamp(Math.round(liteX + 6), 30, 156), nodes: nodes } };
    }

    // 默认横排完整：环 + 速度 + 用时
    const cx2 = 11;
    const cy2 = 11;
    const r2 = 8.5;
    const ringMode2 = settings.pin_ring || "context";
    nodes.push({ arc: { c: [cx2, cy2], r: r2, start: 0, sweep: 360 }, stroke: "$track", width: 2, cap: "round" });
    if (ringMode2 === "context" && maxCtx !== null && maxCtx > 0) {
        const pct = Math.round(clamp(maxCtx, 0, 100));
        const half = pct * 1.8;
        nodes.push({ arc: { c: [cx2, cy2], r: r2, start: -90, sweep: Math.max(0.5, half) }, stroke: "#5B78F6", width: 2.5, cap: "round" });
        nodes.push({ arc: { c: [cx2, cy2], r: r2, start: -90 + half, sweep: Math.max(0.5, pct * 3.6 - half) }, stroke: "#8C64F0", width: 2.5, cap: "round" });
    } else if (ringMode2 === "speed" && speedVal !== null && goal !== null && goal > 0) {
        const pct = Math.round(clamp(speedVal / goal * 100, 0, 100));
        nodes.push({ arc: { c: [cx2, cy2], r: r2, start: -90, sweep: Math.max(0.5, pct * 3.6) }, stroke: speedVal >= goal ? "$accent" : "#F0A020", width: 2.5, cap: "round" });
    }
    nodes.push({ text: String(active), at: [cx2, cy2 + 3], size: 10, align: "center", weight: 800, fill: "$accent" });

    let x = 22;
    // 同样按实测宽度，三位数速度不再被切掉尾巴
    const speedBoxW = Math.max(44, Math.ceil(textWidth(speedText, 13)));
    nodes.push({ text: speedText, at: [x, 15], size: 13, weight: 700, fill: "$text", max_width: speedBoxW });
    x += speedBoxW + 4;
    if (timeText) {
        const timeW = Math.max(22, Math.ceil(textWidth(timeText, 10)));
        nodes.push({ text: timeText, at: [x, 15], size: 10, fill: "$dim", max_width: timeW });
        x += timeW + 2;
    }
    // 阶段文字是"锦上添花"，胶囊只有 156px，挤不下时先丢它，别把速度挤出去
    if (settings.pin_stage !== false && stageText) {
        const stageW = Math.max(28, Math.ceil(textWidth(stageText, 10)));
        if (x + stageW + 6 <= 156) {
            nodes.push({ text: stageText, at: [x, 15], size: 10, fill: "$dim", max_width: stageW });
            x += stageW + 2;
        }
    }
    return { canvas: { width: clamp(Math.round(x + 6), 30, 156), nodes: nodes } };
}

// ---------- 入口 ----------

function readSettings(input) {
    const raw = input && input.settings && typeof input.settings === "object" ? input.settings : {};
    return {
        focus_limit: num(raw.focus_limit),
        pace_goal: num(raw.pace_goal),
        show_model: raw.show_model,
        show_subagents: raw.show_subagents,
        keep_done: num(raw.keep_done),
        pin_layout: clean(raw.pin_layout || "h", 8),
        pin_ring: clean(raw.pin_ring || "context", 16),
        pin_speed: clean(raw.pin_speed || "total", 16),
        pin_time: flag(raw.pin_time, true),
        pin_stage: flag(raw.pin_stage, true),
        task_speed: flag(raw.task_speed, true),
        task_time: flag(raw.task_time, true),
        task_context: flag(raw.task_context, true),
        task_effort: flag(raw.task_effort, true),
        show_chart: flag(raw.show_chart, true),
    };
}

function refresh(input) {
    const data = input || {};
    const settings = readSettings(data);
    const storage = data.storage && typeof data.storage === "object" ? data.storage : {};
    const nowMs = num(data.now) || Date.now();
    // 先确定时区偏移，后面所有时间显示都靠它
    setTimeZone(data.tz);
    const snapshot = readSnapshot(data.source, nowMs, settings);

    // 置顶开关：和便签一样点一下就切换，state 存在 storage.pin 里
    const actionId = data.action && typeof data.action === "object" ? String(data.action.id || "") : "";
    let pinAt = num(storage.pin);
    if (actionId === "pin") pinAt = pinAt ? null : nowMs;

    let view;
    let recovered = false;
    let effective = snapshot;
    let samples = storage.samples && typeof storage.samples === "object" ? storage.samples : {};
    if (snapshot.status === "ready") {
        view = aggregate(snapshot.tasks);
        // 桥接器没给速度时，用两次刷新之间的 token 增量兜底
        samples = trackSpeeds(view.tasks, storage, nowMs);
        view = aggregate(view.tasks);
        // 快照过期（桥接器停了）时不能继续显示"在跑"：
        // progress.json 里那份 running 是它停之前的状态，再拿出来当真就是假读数。
        // 之前只在小字里提示一句，主数字仍是"1 在跑 80 t/s"，看起来像真的。
        if (snapshot.stale > STALE_MS) {
            const stale = [];
            for (let i = 0; i < view.tasks.length && stale.length < 40; i += 1) {
                const task = view.tasks[i];
                if (task.state === "running" || task.state === "attention") {
                    task.state = "idle";
                    task.derivedState = "idle";
                }
                task.speed = null;
                if (task.subs && task.subs.length > 0) {
                    for (let si = 0; si < task.subs.length; si += 1) {
                        if (task.subs[si].state === "running" || task.subs[si].state === "attention") task.subs[si].state = "idle";
                        task.subs[si].speed = null;
                    }
                }
                stale.push(task);
            }
            view = aggregate(stale);
            recovered = true;
        }
    } else {
        // 数据源不可用：沿用上一次的快照，标成离线并保留读数
        const cached = storage.cache && typeof storage.cache === "object" && Array.isArray(storage.cache.tasks)
            ? storage.cache.tasks : null;
        const cachedAt = cached ? (num(storage.cache.at) || nowMs) : nowMs;
        if (cached && cached.length > 0) {
            const fallback = [];
            for (let i = 0; i < cached.length && fallback.length < 40; i += 1) {
                const task = normalizeTask(cached[i], i, nowMs);
                if (!task) continue;
                if (task.state === "running" || task.state === "attention") task.state = "idle";
                task.speed = null;
                // 子代理也要一起降级，否则父任务会被"子代理在跑"重新抬成 running
                if (task.subs && task.subs.length > 0) {
                    for (let si = 0; si < task.subs.length; si += 1) {
                        if (task.subs[si].state === "running" || task.subs[si].state === "attention") task.subs[si].state = "idle";
                        task.subs[si].speed = null;
                    }
                }
                fallback.push(task);
            }
            view = aggregate(fallback);
            recovered = true;
            effective = {
                status: snapshot.status, updatedAt: cachedAt,
                stale: Math.max(0, nowMs - cachedAt), machine: snapshot.machine
            };
        } else {
            view = aggregate([]);
        }
    }

    // 统计看原始记录，显示看过滤后的视图。两者必须分开：
    //   · view.tasks 已被「保留已完成」裁掉刚完成的任务，用它统计会漏计；
    //   · 离线回退时 view.tasks 来自裁剪过的缓存，用它统计会重复计。
    // 所以统计只认「本轮真实读到、未经保留期过滤」的快照记录。
    const isRealSnapshot = snapshot.status === "ready" && !recovered;
    const rawTasks = isRealSnapshot ? (snapshot.allTasks || view.tasks) : view.tasks;
    // 计数基线必须和统计看同一份数据，否则基线永远停在"运行中"：
    // 「保留已完成 = 0」时 view.tasks 里没有已完成任务，基线记不到它完成，
    // 每一轮都会再判一次"新完成"。所以这里也用未过滤的 rawTasks。
    const stats = mergeStats(storage, isRealSnapshot ? rawTasks : (recovered ? null : view.tasks), nowMs);
    const history = snapshot.status === "ready" ? pushHistory(storage, view.speed, nowMs) : (storage.history || []);

    const ctx = {
        settings: settings, snapshot: effective, nowMs: nowMs,
        stats: stats, history: history, recovered: recovered,
        island: pinAt !== null
    };

    const cacheTasks = [];
    const ordered = sortTasks(view.tasks);
    for (let i = 0; i < ordered.length && cacheTasks.length < 12; i += 1) {
        const task = ordered[i];
        cacheTasks.push({
            id: task.id, provider: task.provider, title: task.title, model: task.model, project: task.project,
            stage: task.stage, stageText: task.stageText, state: task.state, progress: task.progress,
            context: task.context, tokens: task.tokens, tokensOut: task.tokensOut, speed: task.speed,
            elapsed: task.elapsed, effort: task.effort,
            startedAt: task.startedAt, lastAt: task.lastAt, note: task.note,
            subagents: task.subs
        });
    }

    const result = {
        status: buildStatus(view, ctx),
        canvas: buildCanvas(view, ctx),
        pinned: buildPinned(view, settings, nowMs, pinAt !== null),
        storage: {
            v: 1,
            // 只有真正读到快照时才更新计数基线；离线回退用的是裁剪过的缓存
            seen: nextSeen(storage, rawTasks, nowMs, isRealSnapshot),
            samples: samples,
            history: history,
            stats: { days: stats.days, total: stats.total },
            cache: {
                at: snapshot.status === "ready" ? (snapshot.updatedAt || nowMs) : (effective.updatedAt || nowMs),
                tasks: cacheTasks
            },
            source: snapshot.status,
            pin: pinAt,
            at: nowMs
        }
    };
    return result;
}

// 点置顶按钮时宿主走 action 入口；直接复用 refresh 的整套计算
function action(input) {
    return refresh(input);
}
