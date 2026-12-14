#!/usr/bin/env node
/**
 * Agent进度桥接器
 *
 * 岛仔插件只能读一个用户授权的本机回环地址（source.read: "loopback"），
 * 不能自己扫描磁盘。这个小服务负责读取本机各 agent 的会话文件，
 * 归一成一份进度快照，供「Agent进度」插件轮询。
 *
 * 只读本机文件，不联网，不写除 progress.json / 状态文件以外的内容。
 * 用法：node server.js [--interval 2000]
 */

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const HOME = os.homedir();
const INTERVAL = argNumber("--interval", 2000);
const ACTIVE_WINDOW = 30 * 60 * 1000;      // 30 分钟内活跃过的会话才展示
const STALE_TURN = 15 * 60 * 1000;         // 15 分钟没有任何事件视为卡住
const OUT_FILE = path.join(__dirname, "progress.json");
const LOG_FILE = path.join(__dirname, "bridge.log");

const SOURCES = [
    { key: "deepseek", dir: path.join(HOME, ".dsh", "sessions"), kind: "deepseek" }
];

function argNumber(name, fallback) {
    const index = process.argv.indexOf(name);
    if (index < 0) return fallback;
    const value = Number(process.argv[index + 1]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function log(message) {
    const line = new Date().toISOString() + " " + message + "\n";
    try {
        fs.appendFileSync(LOG_FILE, line);
    } catch (error) { /* 忽略日志失败 */ }
    // 后台启动（Start-Process -WindowStyle Hidden）时控制台可能已被关闭，
    // 此时往 stdout 写会抛 EPIPE。以前这里没保护，一次写日志就能把进程带走。
    try {
        process.stdout.write(line);
    } catch (error) { /* 没有控制台，忽略 */ }
}

// ---------- 文件读取 ----------

function listFiles(root, extensions, limit) {
    const found = [];
    const stack = [root];
    let visited = 0;
    while (stack.length > 0 && visited < 4000) {
        const dir = stack.pop();
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (error) {
            continue;
        }
        for (const entry of entries) {
            visited += 1;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                stack.push(full);
            } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
                try {
                    const stat = fs.statSync(full);
                    found.push({ path: full, mtime: stat.mtimeMs, size: stat.size });
                } catch (error) { /* 跳过不可读文件 */ }
            }
        }
    }
    found.sort((a, b) => b.mtime - a.mtime);
    return found.slice(0, limit);
}

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

// DSH 的会话是 zstd 压缩的，解压依赖 Node 内置的 zstd 接口（22.15+ 才有）。
// 没有这个接口时不能静默跳过——那会变成"一条会话都读不到"却看不出原因。
const ZSTD_OK = typeof zlib.zstdDecompressSync === "function";

function requireZstd() {
    if (ZSTD_OK) return;
    log("错误：当前 Node " + process.versions.node + " 缺少 zlib.zstdDecompressSync，无法读取压缩会话。");
    log("      DeepSeek Harness 的会话文件是 .zstd 压缩的，需要 Node 22.15 或更高版本。");
    log("      请升级 Node 后重试：https://nodejs.org/");
    process.exit(2);
}

function decompressZstd(buffer) {
    // DSH 与 Codex 都是多帧拼接的 zstd，逐帧解压再拼起来
    const frames = [];
    for (let i = 0; i <= buffer.length - 4; i += 1) {
        if (buffer[i] === ZSTD_MAGIC[0] && buffer[i + 1] === ZSTD_MAGIC[1] &&
            buffer[i + 2] === ZSTD_MAGIC[2] && buffer[i + 3] === ZSTD_MAGIC[3]) {
            frames.push(i);
        }
    }
    if (frames.length === 0) return buffer.toString("utf8");
    const parts = [];
    for (let i = 0; i < frames.length; i += 1) {
        const start = frames[i];
        const end = i + 1 < frames.length ? frames[i + 1] : buffer.length;
        try {
            parts.push(zlib.zstdDecompressSync(buffer.subarray(start, end)).toString("utf8"));
        } catch (error) {
            // 单帧损坏不影响其余内容
        }
    }
    return parts.join("");
}

function readText(file, maxBytes) {
    const stat = fs.statSync(file);
    // 多读 64KB 确保尾部窗口前面能找到完整的 zstd 帧头
    const extra = 64 * 1024;
    const start = Math.max(0, stat.size - maxBytes - extra);
    const fd = fs.openSync(file, "r");
    const buffer = Buffer.alloc(stat.size - start);
    try {
        fs.readSync(fd, buffer, 0, buffer.length, start);
    } finally {
        fs.closeSync(fd);
    }
    if (file.endsWith(".zst") || file.endsWith(".zstd")) {
        // 从第一个完整 zstd 帧头开始，跳过可能截断的半帧
        let skip = 0;
        if (start > 0) {
            for (let i = 0; i < buffer.length - 4; i += 1) {
                if (buffer[i] === ZSTD_MAGIC[0] && buffer[i + 1] === ZSTD_MAGIC[1] &&
                    buffer[i + 2] === ZSTD_MAGIC[2] && buffer[i + 3] === ZSTD_MAGIC[3]) {
                    skip = i;
                    break;
                }
            }
        }
        return decompressZstd(buffer.subarray(skip));
    }
    return buffer.toString("utf8");
}

// 读文件开头一段：会话头（cwd、模型、上下文窗口、标题）往往在最早的行里
function readHead(file, maxBytes) {
    const stat = fs.statSync(file);
    const size = Math.min(stat.size, maxBytes);
    const fd = fs.openSync(file, "r");
    const buffer = Buffer.alloc(size);
    try {
        fs.readSync(fd, buffer, 0, size, 0);
    } finally {
        fs.closeSync(fd);
    }
    if (file.endsWith(".zst") || file.endsWith(".zstd")) return decompressZstd(buffer);
    return buffer.toString("utf8");
}

function parseJsonLines(text) {
    const rows = [];
    const lines = text.split("\n");
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed[0] !== "{") continue;
        try {
            rows.push(JSON.parse(trimmed));
        } catch (error) { /* 截断的末行跳过 */ }
    }
    return rows;
}

// ---------- 共用 ----------

function short(value, max) {
    const text = sanitize(value).replace(/\s+/g, " ").trim();
    return text.length <= max ? text : text.slice(0, max - 1) + "…";
}

// 会话标题里常把本机绝对路径带进来（如 "D:\客户资料\内部项目\src"）。
// 快照会把标题写给插件，路径属于本机隐私。
//
// 这里的取舍：不再试图精确切出"路径在哪结束"。
// 路径段可以是中文、可以含连续空格（"Client  Project"）、可以长得像一句话，
// 靠前缀白名单或空格边界都会漏（/workspace/... 不在任何白名单里，
// "D:\Client  Project\private\src" 会在双空格处断成半截）。
//
// 规则反而更简单：只要文本里出现绝对路径，就整段只保留末级名字；
// 末级名字取不干净时返回空，由调用方用兜底标题。
// 宁可使标题变短，也不把多级路径写进 progress.json。

// 绝对路径特征：盘符、UNC、或以 / 开头的多段 POSIX 路径
function hasAbsPath(text) {
    // 盘符：X:\ 或 X:/（前面紧挨字母时不算，避开 "https://" 里的 "s:/"）
    if (/(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/.test(text)) return true;
    // UNC：\\\\server\\share（前面是冒号说明是 URL 的 "://"，跳过）
    if (/(^|[^:\\])\\\\[^\\/\s]/.test(text)) return true;
    // POSIX：/xxx/yyy —— 至少两段，且不在 URL 里
    if (/(^|[\s\uff08(\u300c\[\uff0c,])\/[^\/\s]+\//.test(text)) return true;
    return false;
}

// 取末级名：从最后一个分隔符之后开始，遇到句子边界就停
function lastSegment(text) {
    const cut = Math.max(text.lastIndexOf("\\"), text.lastIndexOf("/"));
    let tail = cut >= 0 ? text.slice(cut + 1) : text;

    // 遇到标点、括号、引号就截断：路径段不会含这些（"src）做「服务」" → "src"）
    const punct = tail.search(/[\uff08\uff09()\u300c\u300d\u300e\u300f\u3010\u3011\uff1a\uff1b\uff0c\u3002\u3001\uff01\uff1f\u300a\u300b\u2018\u2019\u201c\u201d"'\[\]{}<>|!?;:,]/);
    if (punct >= 0) tail = tail.slice(0, punct);

    // 文件名后面跟中文句子时（"main.js 这个文件"），取空格前的部分
    const spaceHit = tail.search(/\s[\u4e00-\u9fa5]/);
    if (spaceHit > 0) tail = tail.slice(0, spaceHit);

    const cleaned = tail.replace(/[^A-Za-z0-9_\-. \u4e00-\u9fa5]/g, "").trim();
    // 太短的多半是"标题在路径中间被截断"留下的碎片（"…\br"），没有信息量，
    // 直接交给调用方用项目名兜底。
    // 纯 ASCII 少于 3 个字符（如 "br"）是路径截断留下的碎片；
    // 中文两字（"项目"）是正常目录名，别误杀。
    const minLen = /^[\x00-\x7f]+$/.test(cleaned) ? 3 : 2;
    if (cleaned.length < minLen) return "";
    if (cleaned.length > 32) return "";          // 长得像吞了整句，不可信
    if (/[\\/]/.test(cleaned)) return "";       // 还带分隔符，说明没切干净
    return cleaned;
}

function scrubPath(text) {
    const out = String(text === undefined || text === null ? "" : text);
    if (!hasAbsPath(out)) return out.trim();
    // 括号里是路径时，"（路径）"整组没有信息量，直接按纯路径处理
    return lastSegment(out);
}

// 会话里可能写入孤立代理项，先清掉，否则下游 JSON 往返会失败
function sanitize(value) {
    return String(value === undefined || value === null ? "" : value)
        .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
        .replace(/(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "$1")
        .replace(/[\u0000-\u001f\u007f]/g, " ");
}

function firstUserText(text) {
    if (typeof text !== "string") return "";
    // 去掉 harness 塞进去的标签块，只留人写的话
    const cleaned = text
        .replace(/<environment_context>[\s\S]*?<\/environment_context>/g, " ")
        .replace(/<app-context>[\s\S]*?<\/app-context>/g, " ")
        .replace(/<acp[^>]*>[\s\S]*?<\/acp>/g, " ")
        .replace(/<[^>]{1,40}>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return cleaned;
}

// ---------- DSH ----------

function readDeepseek(entry, now) {
    // 头部拿 cwd / 模型 / 上下文窗口，尾部拿最近的步骤与 token
    const fileSize = fs.statSync(entry.path).size;
    const HEAD_BYTES = 256 * 1024;
    const TAIL_BYTES = 6 * 1024 * 1024;
    const TAIL_EXTRA = 64 * 1024;      // readText 为对齐 zstd 帧多读的一段
    // tail 实际从 fileSize - TAIL_BYTES - TAIL_EXTRA 开始读。
    // 只有这个起点在 head 覆盖范围之后，head 才是额外信息；否则两段重叠，
    // 同一批 assistant/message 会被算两次，tokensOut 和速度都会翻倍。
    const tailStart = Math.max(0, fileSize - TAIL_BYTES - TAIL_EXTRA);
    const useHead = tailStart > HEAD_BYTES;
    const head = useHead ? parseJsonLines(readHead(entry.path, HEAD_BYTES)) : [];
    const tail = parseJsonLines(readText(entry.path, TAIL_BYTES));
    const rows = useHead ? head.concat(tail) : tail;
    if (rows.length === 0) return null;
    let sessionId = path.basename(path.dirname(entry.path));
    let cwd = "";
    let model = "";
    let provider = "";
    let contextWindow = 0;
    let title = "";
    let delegation = 0;
    let parentId = "";
    let messages = 0;
    let lastEvent = 0;
    let stepOpen = false;
    let stepStartAt = 0;
    let turnStart = 0;
    let tokensOut = 0;
    let tokensIn = 0;
    let percent = null;
    let percentTurn = -1;
    let turnNo = 0;
    let turnEndedAt = 0;
    // 单独记录"本轮有没有收到 turn/end"。
    // 不能用 stepOpen 代替：step/end 只结束一步，一轮里会跑很多步，
    // 「turn/start → step/start → step/end」而缺 turn/end 时，
    // stepOpen 是 false，但这一轮其实还没结束。
    let turnOpen = false;
    let stage = "";
    let effort = "";
    const speedPoints = [];

    for (const row of rows) {
        const at = Number(row.time) || 0;
        if (at > lastEvent) lastEvent = at;
        const data = row.data || {};
        switch (row.type) {
            case "session":
                // 会话头没有 data 包裹，字段直接挂在行上
                sessionId = row.id || sessionId;
                cwd = row.cwd || cwd;
                delegation = Number(row.delegationDepth) || 0;
                parentId = row.parentSession || parentId;
                if (row.createdAt && !turnStart) turnStart = Number(row.createdAt);
                break;
            case "session/title":
                if (data.title) title = short(scrubPath(data.title), 60);
                break;
            case "turn/start":
                turnStart = at;
                stepOpen = true;
                turnOpen = true;
                stage = "thinking";
                turnEndedAt = 0;
                if (Number.isFinite(Number(data.turn))) turnNo = Number(data.turn);
                break;
            case "turn/end":
                stepOpen = false;
                turnOpen = false;
                turnEndedAt = at;
                break;
            case "step/start":
                stepOpen = true;
                stage = "thinking";
                stepStartAt = at;
                break;
            case "step/end":
                stepOpen = false;
                // 只结束了一步，整轮还在。把阶段清成 background，
                // 免得下一步开始前一直显示上一步的"执行工具"。
                stage = turnOpen ? "background" : stage;
                break;
            case "request/context":
                provider = data.provider || provider;
                model = data.model || model;
                contextWindow = Number(data.contextWindow) || contextWindow;
                break;
            case "request/header": {
                // 推理等级在 header.config.reasoningEffort
                const header = data.header || {};
                const config = header.config || {};
                if (config.reasoningEffort) effort = String(config.reasoningEffort);
                if (config.model) model = String(config.model);
                if (config.provider) provider = String(config.provider);
                // 上下文窗口（合并原来第二个 request/header 分支）
                const ctx2 = data.contextWindow || (data.usage && data.usage.contextWindow);
                if (Number.isFinite(ctx2)) contextWindow = Number(ctx2);
                break;
            }
            case "user/message": {
                messages += 1;
                if (!title) {                    const content = data.message && data.message.content;
                    if (typeof content === "string") title = short(scrubPath(firstUserText(content)), 60);
                    else if (Array.isArray(content)) {
                        for (const piece of content) {
                            const value = firstUserText(piece.text || "");
                            if (value.length > 3) { title = short(scrubPath(value), 60); break; }
                        }
                    }
                }
                break;
            }
            case "assistant/message": {
                messages += 1;
                const usage = data.usage || {};
                if (Number.isFinite(usage.outputTokens)) {
                    tokensOut += Number(usage.outputTokens);
                    // DSH 一个 step 只落一条 usage：它代表"这次生成总共吐了多少 token"，
                    // 而生成时长是从上一个 step/start 到这条消息。所以采样点要带上
                    // 这段生成的起止，不能只用消息之间的间隔（那里面混着工具执行时间）。
                    speedPoints.push({ at: at, out: tokensOut, from: stepStartAt || at });
                }
                // totalTokens 是当前上下文占用（含缓存命中），取最新值
                // 注意：不能取 Math.max，compaction 后上下文会下降
                const used = Number(usage.totalTokens) || (Number(usage.inputTokens) || 0) + (Number(usage.cacheReadTokens) || 0);
                if (used > 0) tokensIn = used;
                stage = "generating";
                break;
            }
            case "tool/call": {
                const name = String(data.name || "");
                if (name.indexOf("report_progress") >= 0) {
                    const args = safeJson(data.arguments);
                    if (args && Number.isFinite(Number(args.percent))) {
                        percent = Math.max(0, Math.min(100, Number(args.percent)));
                        // 记下这是在第几轮上报的：换轮之后旧百分比就作废了
                        percentTurn = Number.isFinite(Number(data.turn)) ? Number(data.turn) : turnNo;
                    }
                } else {
                    stage = "tool";
                }
                break;
            }
            default:
                break;
        }
    }

    // 「在跑」的判定要点（作者两轮都提过这个边界）：
    //   · 整轮还开着（turnOpen）且最近仍有事件 —— 在跑，用步骤状态说事
    //   · 整轮还开着但超过 STALE_TURN 没动静 —— 卡住，算闲置
    //   · 整轮已收到 turn/end —— 结束
    // 不能只看 stepOpen：一轮里 step/end 之后还会继续下一步，
    // 那一下 stepOpen 变 false 就把整轮从在跑列表里摘掉了（提前显示闲置）。
    const live = turnOpen && now - lastEvent < STALE_TURN;
    const active = live;
    // 结束的那一轮要给出它真实的用时（turn/start → turn/end），
    // 不能因为是"已结束"就丢掉；也不能拿 now 去算，否则会一直往上涨。
    const endAt = active ? now : (turnEndedAt || 0);
    // 标题兜底用目录名，不把完整路径写进快照（那是本机隐私）
    const projectName = cwd ? path.basename(cwd) || "" : "";
    const _result = {
        id: "deepseek:" + sessionId,
        provider: "deepseek",
        title: short(scrubPath(title), 60) || short(projectName || "DeepSeek 任务", 60),
        model: model || "",
        project: short(projectName, 40),
        // 只有本轮收到 turn/end 才算完成；缺 turn/end 是"卡住/中断"
        // 整轮还开着时一律算在跑：步骤间的那一下是"这一步做完了、下一步马上来"，
        // 不是任务闲置。
        stage: active ? (stage || (stepOpen ? "thinking" : "background")) : (turnOpen ? "background" : "done"),
        state: active ? "running" : (turnOpen ? "idle" : "succeeded"),
        // report_progress 是按轮上报的：换了一轮，上一轮的数字就作废
        progress: percentTurn < 0 || percentTurn === turnNo ? percent : null,
        context: contextWindow > 0 && tokensIn > 0 ? Math.min(100, Math.round(tokensIn / contextWindow * 100)) : null,
        tokens: tokensOut > 0 ? { output: tokensOut, input: tokensIn } : null,
        speed: active ? speedOf(speedPoints, now, true) : null,
        startedAt: turnStart ? Math.round(turnStart / 1000) : null,
        elapsed: turnStart && endAt ? elapsedOf(turnStart, endAt) : null,
        _points: speedPoints,
        _turnStart: turnStart,
        _active: active,
        _stepOpen: stepOpen,
        _turnOpen: turnOpen,
        _lastEvent: lastEvent,
        effort: effort,
        lastAt: lastEvent,
        depth: delegation,
        parentId: parentId,
        rawId: sessionId,
        messages: messages
    };
    return _result;
}

// ---------- Claude ----------

function safeJson(text) {
    if (!text) return null;
    if (typeof text === "object") return text;
    try {
        return JSON.parse(String(text));
    } catch (error) {
        return null;
    }
}

// 速度：一个 step 的 usage 是"这次生成一共吐了多少 token"，生成时长就是
// step/start → 这条消息。用它当分母才是真正的生成速度。
//
// 旧算法用"两条消息之间的间隔"当分母，而 DSH 每条消息之后紧接着就是工具执行，
// 于是间隔 20~45 秒里大半是工具在跑，速度被摊薄；
// 而 SPEED_GAP=12s 又把长生成整段跳过，导致真在出字的时候反而显示"—"。
const SPEED_WINDOW = 180000;   // 只看最近 3 分钟内的生成
const SPEED_MIN_TOKENS = 20;   // 一次生成少于 20 token 多半是收尾短句，噪声大
const SPEED_MAX_SPAN = 600;    // 单次生成超过 10 分钟才视为时间戳异常（长思考很常见，3 分钟太紧）
const SPEED_IDLE = 120000;     // 最近 2 分钟没有任何 token 产出，视为已停止

function speedOf(points, now, generating) {
    if (!points || points.length < 1) return null;
    const last = points[points.length - 1];
    // 正在生成时不能按"空闲"判死：一次长生成可以连着好几分钟不落盘，
    // 那段时间里速度应该是上一次生成的速率，而不是"—"。
    const idleLimit = generating ? SPEED_MAX_SPAN * 1000 : SPEED_IDLE;
    if (now - last.at > idleLimit) return null;

    let tokens = 0;
    let seconds = 0;
    for (let i = points.length - 1; i >= 0; i -= 1) {
        const cur = points[i];
        if (last.at - cur.at > SPEED_WINDOW) break;    // 超出窗口，不再往前
        // 这次生成用了多久：step 开始 → 消息落盘
        const from = Number(cur.from) > 0 ? Number(cur.from) : cur.at;
        const span = (cur.at - from) / 1000;
        if (span <= 0 || span > SPEED_MAX_SPAN) continue;   // 时间戳异常，跳过这一条
        // 这一条贡献的 token 数：与上一条的累计差
        const prevOut = i > 0 ? points[i - 1].out : 0;
        const delta = Math.max(0, cur.out - prevOut);
        if (delta < SPEED_MIN_TOKENS) continue;        // 收尾短句，噪声大
        tokens += delta;
        seconds += span;
    }
    if (seconds <= 0) return null;
    if (tokens <= 0) return null;
    return Math.round(Math.min(400, tokens / seconds) * 10) / 10;
}

// 本轮用时：从最近一个 turn/step 开始到现在（秒）
function elapsedOf(startAt, now) {
    if (!startAt) return null;
    const seconds = Math.round((now - startAt) / 1000);
    return seconds >= 0 && seconds < 86400 ? seconds : null;
}

const cache = new Map();     // path -> { mtime, task }

// DSH 子代理是同目录下的另一个会话，靠 session.parentSession 判定
function collect() {
    const now = Date.now();
    const tasks = [];
    const subs = new Map();          // 父 id -> 子任务数组
    const seen = new Set();
    for (const source of SOURCES) {
        let files;
        try {
            files = listFiles(source.dir, [".zstd", ".jsonl"], 60);
        } catch (error) {
            continue;
        }
        for (const entry of files) {
            const pathParent = null;
            if (!pathParent && now - entry.mtime > ACTIVE_WINDOW) continue;  // 先按文件新鲜度筛
            let task;
            const hit = cache.get(entry.path);
            if (hit && hit.mtime === entry.mtime) {
                // 文件没变时用缓存，但用时/速度/状态是随时间变的，要重算
                task = hit.task;
                if (task) {
                    task = Object.assign({}, task);
                    // _active 是读文件那一刻算的。文件停止更新后它还是 true，
                    // 于是卡死的会话会一直显示 running、用时无限增长。
                    // 用"最后事件距今是否超过 STALE_TURN"重新判定。
                    // 和 fresh 解析保持同一判据：整轮还开着(_turnOpen)
                    // 且最近 STALE_TURN 内还有事件，才算还在跑。
                    const stillLive = task._turnOpen && task._lastEvent
                        ? now - task._lastEvent < STALE_TURN
                        : task._active;
                    task._active = Boolean(stillLive);
                    // 超时未结束的会话是"卡住"不是"成功"：只有文件里真有 turn/end
                    // 才能标 succeeded。用 _turnOpen 而不是 _stepOpen —— 一轮里
                    // 会有很多 step，step/end 之后 turn 可能还开着。
                    if (!task._active && task.state === "running") {
                        task.state = task._turnOpen ? "idle" : "succeeded";
                        task.stage = task._turnOpen ? "background" : "done";
                    } else if (task._active && task._turnOpen && !task._stepOpen) {
                        // 整轮还开着但不在某一步上：这一步刚做完，下一步马上来
                        task.stage = "background";
                    }
                    if (task._active && task._turnStart) task.elapsed = elapsedOf(task._turnStart, now);
                    if (task._active && task._points) task.speed = speedOf(task._points, now, true);
                    task.lastAt = Math.max(task.lastAt, entry.mtime);
                }
            } else {
                try {
                    task = readDeepseek(entry, now);
                } catch (error) {
                    task = null;
                }
                cache.set(entry.path, { mtime: entry.mtime, task: task ? Object.assign({}, task) : task });
            }
            if (!task) continue;
            // DSH 的子代理是同目录下的另一个会话，只能靠 session.parentSession 判定
            const parentKey = pathParent || (task.parentId ? task.parentId : null);
            const isSub = Boolean(parentKey) || Number(task.depth) > 0;
            if (isSub) {
                const key = source.key + ":" + parentKey;
                const list = subs.get(key) || [];
                if (list.length < 8) {
                    list.push({
                        title: short(task.title, 60),
                        state: task.state,
                        stage: task.stage,
                        model: task.model,
                        speed: task.speed,
                        elapsed: task.elapsed,
                        effort: task.effort,
                        context: task.context,
                        tokens: task.tokens
                    });
                    subs.set(key, list);
                }
                continue;
            }
            if (task.messages < 2) continue;      // 只有问候/系统消息的空会话不展示
            if (seen.has(task.id)) continue;
            seen.add(task.id);
            tasks.push(task);
        }
    }
    for (const task of tasks) {
        const key = "deepseek:" + task.rawId;
        const list = key ? subs.get(key) : null;
        if (list && list.length > 0) {
            task.subagents = list;
            subs.delete(key);  // 标记已挂载
        }
    }
    // 父任务被 ACTIVE_WINDOW 过滤掉的孤儿子代理，提升为顶层任务
    for (const [key, list] of subs) {
        for (const orphan of list) {
            tasks.push({
                id: key + ":orphan:" + tasks.length,
                provider: "deepseek",
                title: orphan.title,
                model: orphan.model,
                project: orphan.project || "",
                stage: orphan.stage,
                state: orphan.state,
                progress: null,
                context: orphan.context,
                tokens: orphan.tokens,
                speed: orphan.speed,
                elapsed: orphan.elapsed,
                effort: orphan.effort,
                lastAt: 0
            });
        }
    }
    tasks.sort((a, b) => b.lastAt - a.lastAt);
    for (const task of tasks) {
        delete task.rawId;
        delete task.messages;
        delete task.depth;
        delete task.parentId;
        delete task._points;
        delete task._turnStart;
        delete task._active;
        delete task._lastEvent;
        delete task._stepOpen;
        delete task._turnOpen;
    }
    return {
        schema: "daozai.agent-progress/1",
        updatedAt: now,
        // 不把本机绝对路径写进快照：作者在审核里明确要求 progress.json 不得含
        // 完整项目路径（那是本机隐私）。路径改为只在 bridge.log 里打印。
        bridge: { version: "1.0.0", interval: INTERVAL, sources: SOURCES.length },
        tasks: tasks.slice(0, 24)
    };
}

let current = { schema: "daozai.agent-progress/1", updatedAt: Date.now(), tasks: [] };

function tick() {
    try {
        current = collect();
        fs.writeFileSync(OUT_FILE, JSON.stringify(current, null, 1));
    } catch (error) {
        log("collect failed: " + error.message);
    }
}

process.on("SIGINT", () => {
    log("收到停止信号，退出。");
    process.exit(0);
});

// 兜底：任何未捕获异常都要先记下来再退出，否则进程悄悄消失、只看得到"启动"那一行。
// 之前桥接器在 11:46 启动后无声退出，日志里什么都没有，就是缺这一层。
process.on("uncaughtException", (error) => {
    log("未捕获异常：" + (error && error.stack ? error.stack.split("\n")[0] : String(error)));
    process.exit(1);
});
process.on("unhandledRejection", (reason) => {
    log("未处理的 Promise 拒绝：" + String(reason));
});

// 启动 / --once 单次 / --stop 停止守护进程
const argv = process.argv;
const PID_FILE = path.join(__dirname, "bridge.pid");
const STOP_FILE = path.join(__dirname, "stop.request");

// 停止不靠"杀进程"，而是给守护进程留一个请求文件，让它自己收尾退出。
// 这样无论 PID 是否被系统回收复用，都不可能误停别的程序。
if (argv.indexOf("--stop") >= 0) {
    let record = null;
    try {
        record = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
    } catch (error) {
        log("未找到 bridge.pid，无守护进程在运行");
        process.exit(0);
    }
    const pid = Number(record && record.pid);
    if (!Number.isFinite(pid) || pid <= 0) {
        log("bridge.pid 内容无效，清理后退出");
        try { fs.unlinkSync(PID_FILE); } catch (error) { /* 已不在 */ }
        process.exit(0);
    }
    // 先确认这个 PID 还活着，避免对着一个空号等 5 秒
    let alive = true;
    try {
        process.kill(pid, 0);
    } catch (error) {
        alive = false;
    }
    if (!alive) {
        log("PID " + pid + " 已不存在，清理 PID 文件");
        try { fs.unlinkSync(PID_FILE); } catch (error) { /* 已不在 */ }
        process.exit(0);
    }
    // 再确认这个 PID 跑的是本目录的桥接，避免 PID 复用后对着别的程序干等
    const script = record && record.script ? path.resolve(String(record.script)) : "";
    if (script && script !== path.resolve(__filename)) {
        log("bridge.pid 里的 PID " + pid + " 不属于本目录的桥接器（记录脚本：" + script + "），清理后退出。");
        try { fs.unlinkSync(PID_FILE); } catch (error) { /* 已不在 */ }
        process.exit(0);
    }
    // 写停止请求，守护进程在下一轮 tick 自己退出
    fs.writeFileSync(STOP_FILE, JSON.stringify({ requestedAt: Date.now(), by: process.pid }));
    log("已发送停止请求，等待 PID " + pid + " 自行退出…");
    for (let i = 0; i < 25; i += 1) {
        const wait = Date.now() + 200;
        while (Date.now() < wait) { /* 短暂等待 */ }
        let stillAlive = true;
        try { process.kill(pid, 0); } catch (error) { stillAlive = false; }
        if (!stillAlive) {
            log("桥接器已退出（PID " + pid + "）");
            process.exit(0);
        }
    }
    log("桥接器在 5 秒内没有退出。请检查 " + LOG_FILE + "，或手动关闭该进程。");
    process.exit(1);
}
// 同目录只允许一个常驻实例。
// 之前这里无条件覆盖 bridge.pid：开机自启 + 手动再启动一次后，
// 两份进程都在刷新 progress.json，而 --stop 只认得后来登记的 PID，
// 旧实例永远停不掉。启动前先看登记的那个 PID 是不是还活着、是不是本目录的桥接。
function findLiveInstance() {
    let record = null;
    try {
        record = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
    } catch (error) {
        return null;
    }
    const pid = Number(record && record.pid);
    if (!Number.isFinite(pid) || pid <= 0) return null;
    try {
        process.kill(pid, 0);
    } catch (error) {
        return null;                       // 登记的是空号，可以接管
    }
    // 还活着，再确认它确实跑的是本目录这份脚本，防止 PID 复用撞上别的程序
    const script = record && record.script ? path.resolve(String(record.script)) : "";
    if (script && script !== path.resolve(__filename)) return null;
    return { pid: pid, startedAt: Number(record.startedAt) || 0 };
}

const onceMode = argv.indexOf("--once") >= 0;
// --once 只是跑一遍取数，不能碰 bridge.pid：
// 否则一次手动校验就会把守护进程的 PID 文件覆盖/删掉，之后 --stop 再也停不掉它。
if (onceMode) {
    requireZstd();
    tick();
} else {
    const live = findLiveInstance();
    if (live) {
        log("桥接器已在运行（PID " + live.pid + "），本次不再启动第二个实例。");
        log("如需重启，请先执行：node server.js --stop");
        process.exit(0);
    }
    requireZstd();
    fs.writeFileSync(PID_FILE, JSON.stringify({
        pid: process.pid,
        startedAt: Date.now(),
        script: path.resolve(__filename)
    }));
    tick();
    setInterval(tick, INTERVAL);
    log("桥接器已启动（PID " + process.pid + "），每 " + (INTERVAL / 1000) + " 秒刷新");
    log("快照文件：" + OUT_FILE + "  ← 在岛仔里授权这个文件");
    // 每轮 tick 检查停止请求；也监听 SIGTERM 以支持系统级关闭
    const watchdog = setInterval(function () {
        if (!fs.existsSync(STOP_FILE)) return;
        try { fs.unlinkSync(STOP_FILE); } catch (error) { /* 已不在 */ }
        log("收到停止请求，退出。");
        try { fs.unlinkSync(PID_FILE); } catch (error) { /* 已不在 */ }
        process.exit(0);
    }, 500);
    process.on("SIGTERM", function () {
        log("收到停止信号，退出。");
        try { fs.unlinkSync(PID_FILE); } catch (error) { /* 已不在 */ }
        process.exit(0);
    });
    process.on("exit", function () {
        // 只有自己还是登记在册的那个进程时才删，避免误删后继进程的 PID 文件
        try {
            const cur = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
            if (Number(cur && cur.pid) === process.pid) fs.unlinkSync(PID_FILE);
        } catch (error) { /* 文件已不在 */ }
    });
}
