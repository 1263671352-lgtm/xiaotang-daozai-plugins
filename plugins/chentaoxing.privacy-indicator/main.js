// 岛仔「隐私指示」插件：在岛上显示摄像头／麦克风正在被哪个程序使用。
//
// 数据来源按优先级：
//   1) input.devices —— 宿主代读系统占用账本后注入（SDK 提案 1 落地后的正式路径）
//   2) input.source  —— 用户授权的本地数据文件（由桥接程序写入）
//   3) 两者都没有     —— 未知态。读不到不等于没占用，绝不显示成"一切正常"。
//
// 文件来源必须带 status、camera、microphone 和 updated_at。桥接停止、文件过期、
// 空对象或注册表读取失败都返回未知态，并清除上一次占用记忆，避免旧读数继续告警。

const MAX_PER_DEVICE = 3;
const MAX_ITEMS = 8;
const MAX_TAGS = 4;
const MAX_SOURCE_AGE_SECONDS = 300;
const MAX_SOURCE_FUTURE_SECONDS = 60;

const LIMITS = {
    label: 28,
    detail: 80,
    summary: 120,
    tag: 8,
    pinnedText: 12,
    pinnedValue: 24,
    noticeId: 128,
    noticeTitle: 40,
    noticeBody: 120,
    note: 240
};

const DEVICE_TEXT = { camera: "摄像头", microphone: "麦克风" };
const DEVICE_ORDER = ["camera", "microphone"];
const UNKNOWN_SUMMARY = "未获得系统占用状态";
const DEFAULT_UNKNOWN_NOTE = "未读到有效的系统占用数据。需要宿主注入设备占用信息，或在「设置 → 插件 → 已安装」授权仍在更新的桥接数据文件。";
const INVALID_SOURCE_NOTE = "系统占用数据格式无效或缺少读数时间，不能据此判断设备空闲。";
const STALE_SOURCE_NOTE = "读数已过期：系统占用数据超过 300 秒未更新，桥接程序可能已停止；旧占用读数不会继续显示。";
const READ_ERROR_NOTE = "桥接程序读取失败：无法访问系统占用账本。请确认当前用户有权读取 CapabilityAccessManager 账本，并重新启动 device_use。";

// 强提醒亮光：摄像头用红、麦克风用绿，都是高反差的饱和色。
const ALERT_COLOR = { camera: "#FF3B30", microphone: "#30C853" };
const ALERT_PERIOD_MS = 800;   // 画布脉动周期，最快 800 ms

// 去掉控制字符与多余空白，保证单行可显示。
function clean(text) {
    return String(text ?? "")
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// 按字符截断（中文算一个字）。
function clip(text, max) {
    const chars = [...String(text ?? "")];
    return chars.length <= max ? chars.join("") : chars.slice(0, max).join("");
}

// 同名程序只保留一条，大小写不同视为同一个。
function uniqueNames(names) {
    const seen = new Set();
    const out = [];
    for (const name of names) {
        const value = clean(name);
        if (!value) continue;
        const key = value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(value);
    }
    return out;
}

// 严格校验设备列表：元素可以是字符串或 {name}，任意无效元素都不能静默忽略。
function normalizeNames(list) {
    if (!Array.isArray(list)) return null;
    const names = [];
    for (const item of list) {
        let raw = "";
        if (typeof item === "string") {
            raw = item;
        } else if (item && typeof item === "object" && typeof item.name === "string") {
            raw = item.name;
        } else {
            return null;
        }
        const name = clean(raw);
        if (!name) return null;
        names.push(name);
    }
    return uniqueNames(names);
}

// 宿主注入的设备信息。没有设备键时返回 null，交给文件来源继续判断。
function fromDevices(devices) {
    if (!devices || typeof devices !== "object") return null;
    if (!Object.prototype.hasOwnProperty.call(devices, "camera")
        && !Object.prototype.hasOwnProperty.call(devices, "microphone")) return null;
    const camera = Object.prototype.hasOwnProperty.call(devices, "camera")
        ? normalizeNames(devices.camera) : [];
    const microphone = Object.prototype.hasOwnProperty.call(devices, "microphone")
        ? normalizeNames(devices.microphone) : [];
    if (!camera || !microphone) return { note: INVALID_SOURCE_NOTE };
    return { devices: { camera, microphone } };
}

// 读数时间必须是有限的过去 Unix 秒，且不能明显超前宿主时钟。
function hasFreshTimestamp(value, now) {
    return Number.isInteger(value)
        && value > 0
        && value <= now + MAX_SOURCE_FUTURE_SECONDS
        && now - value <= MAX_SOURCE_AGE_SECONDS;
}

// 用户授权的本地数据文件。status=error 表示桥接确实读取失败，不能当成设备空闲。
function fromFileSource(source, now) {
    if (!source || typeof source !== "object"
        || source.status !== "ready" || typeof source.text !== "string") {
        return { note: DEFAULT_UNKNOWN_NOTE };
    }
    let parsed;
    try {
        parsed = JSON.parse(source.text);
    } catch (error) {
        return { note: DEFAULT_UNKNOWN_NOTE };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { note: INVALID_SOURCE_NOTE };
    }
    if (!hasFreshTimestamp(parsed.updated_at, now)) {
        const timestamp = parsed.updated_at;
        if (typeof timestamp === "number" && Number.isFinite(timestamp)
            && timestamp > 0 && now - timestamp > MAX_SOURCE_AGE_SECONDS) {
            return { note: STALE_SOURCE_NOTE };
        }
        return { note: INVALID_SOURCE_NOTE };
    }
    if (parsed.status !== "ok" && parsed.status !== "error") {
        return { note: INVALID_SOURCE_NOTE };
    }
    if (parsed.status === "error") {
        return { note: READ_ERROR_NOTE };
    }
    const camera = normalizeNames(parsed.camera);
    const microphone = normalizeNames(parsed.microphone);
    if (!camera || !microphone) return { note: INVALID_SOURCE_NOTE };
    return { devices: { camera, microphone } };
}

function readPayload(input, now) {
    if (input && input.devices) return fromDevices(input.devices);
    if (input && input.source) return fromFileSource(input.source, now);
    return { note: DEFAULT_UNKNOWN_NOTE };
}

function summarize(devices) {
    const parts = [];
    for (const device of DEVICE_ORDER) {
        const names = devices[device];
        if (!names.length) continue;
        const text = DEVICE_TEXT[device];
        parts.push(names.length === 1
            ? `${text}正在被 ${names[0]} 使用`
            : `${text}正在被 ${names[0]} 等 ${names.length} 个程序使用`);
    }
    if (!parts.length) return "摄像头与麦克风均未被占用";
    return parts.join("；");
}

function buildItems(devices) {
    const items = [];
    for (const device of DEVICE_ORDER) {
        for (const name of devices[device].slice(0, MAX_PER_DEVICE)) {
            items.push({
                label: clip(`${DEVICE_TEXT[device]} · ${name}`, LIMITS.label),
                detail: "正在使用",
                state: "running"
            });
        }
    }
    return items.slice(0, MAX_ITEMS);
}

function buildTags(devices) {
    const tags = [];
    const total = devices.camera.length + devices.microphone.length;
    for (const device of DEVICE_ORDER) {
        if (devices[device].length) tags.push(DEVICE_TEXT[device]);
    }
    if (total) tags.push(clip(`${total} 个程序`, LIMITS.tag));
    return tags.slice(0, MAX_TAGS);
}

// 摄像头／麦克风爆闪各一个开关（settings.camera_alert / mic_alert，默认都开）。
// 返回"被占用且对应爆闪开关开着"的设备列表（摄像头在前），用于同时告警两个设备。
function activeFlashDevices(devices, cameraAlert, micAlert) {
    const out = [];
    if (devices.camera.length && cameraAlert) out.push("camera");
    if (devices.microphone.length && micAlert) out.push("microphone");
    return out;
}

// 不论开关，列出所有被占用设备；开关只决定该设备是否滚动／闪烁。
function occupiedDevices(devices) {
    const out = [];
    if (devices.camera.length) out.push("camera");
    if (devices.microphone.length) out.push("microphone");
    return out;
}

// 强提醒（岛体展开后的状态页画布）：每个告警设备画一个 pulse 真闪烁块 + 设备名，
// 摄像头和麦克风同时占用时上下两行同时闪烁。实测状态页顶层画布支持 pulse（见验证记录 §11.1）。
function buildStatusCanvas(devices, cameraAlert, micAlert) {
    const active = activeFlashDevices(devices, cameraAlert, micAlert);
    if (!active.length) return undefined;
    const rowH = 48;
    const nodes = [];
    active.forEach((device, i) => {
        const color = ALERT_COLOR[device];
        const name = devices[device][0];
        const y = 8 + i * rowH;
        nodes.push({ rect: [8, y, 40, 40], r: 20, fill: color, glow: color,
                     loop: { kind: "pulse", period_ms: ALERT_PERIOD_MS } });
        nodes.push({ text: DEVICE_TEXT[device], at: [60, y + 18], size: 15, fill: color, weight: 800 });
        nodes.push({ text: clip(name, LIMITS.pinnedValue), at: [60, y + 36], size: 12, fill: "$muted" });
    });
    return { height: 8 + active.length * rowH, nodes };
}

// 收起态常驻位（灵动岛胶囊）：左侧彩色圆点 + 右侧文字。
// 实测 pinned.canvas 只接受 flow（横向滚动），pulse/bob/spin 被拒（见 §11.1）。
// 打开爆闪的设备使用滚动文字；关闭爆闪的设备仍保留同色静态提示，不会被一起隐藏。
function buildPinnedCanvas(items) {
    const NAME_CLIP = 16;       // 程序名放宽截断
    const nodes = [];
    if (items.length === 1) {
        const it = items[0];
        const color = ALERT_COLOR[it.device];
        nodes.push({ rect: [2, 4, 14, 14], r: 7, fill: color });
        if (!it.active) return undefined;
        const text = `${DEVICE_TEXT[it.device]}正在使用 · ${clip(it.name, NAME_CLIP)}`.repeat(2);
        nodes.push({ clip: [20, 0, 136, 22], group: [
            { text, at: [20, 15], size: 11, max_width: 136, fill: color, weight: 700,
              loop: { kind: "flow", period_ms: ALERT_PERIOD_MS } }
        ] });
    } else {
        // 双设备：左右两半各"圆点 + 同色文字"；只有开着的爆闪项使用 flow。
        const segW = 78;
        items.slice(0, 2).forEach((it, i) => {
            const x0 = i * segW;
            const color = ALERT_COLOR[it.device];
            const tx = x0 + 16;
            const width = segW - 16;
            nodes.push({ rect: [tx - 14, 5, 12, 12], r: 6, fill: color });
            const label = `${DEVICE_TEXT[it.device]} ${clip(it.name, NAME_CLIP)}`;
            if (it.active) {
                nodes.push({ clip: [tx, 0, width, 22], group: [
                    { text: label.repeat(2), at: [tx, 15], size: 11, max_width: width,
                      fill: color, weight: 700, loop: { kind: "flow", period_ms: ALERT_PERIOD_MS } }
                ] });
            } else {
                nodes.push({ text: clip(label, 18), at: [tx, 15], size: 11,
                             max_width: width, fill: color, weight: 700 });
            }
        });
    }
    return { canvas: { width: 156, fit_width: true, nodes } };
}

// 常驻位：有告警设备就跑马灯；关闭爆闪的设备仍保留静态提示。
// 只有一个设备且关闭爆闪时，退回宿主普通文字常驻位。
function buildPinned(devices, cameraAlert, micAlert) {
    const active = new Set(activeFlashDevices(devices, cameraAlert, micAlert));
    const occupied = occupiedDevices(devices);
    if (occupied.length > 1) {
        return buildPinnedCanvas(occupied.map(device => ({
            device, name: devices[device][0], active: active.has(device)
        })));
    }
    const only = occupied[0];
    if (!only) return null;
    if (active.has(only)) {
        return buildPinnedCanvas([{ device: only, name: devices[only][0], active: true }]);
    }
    return {
        text: clip(DEVICE_TEXT[only], LIMITS.pinnedText),
        value: clip(devices[only][0], LIMITS.pinnedValue)
    };
}

// 只在"新出现占用"时提醒：上一次已经占用过的程序不重复提醒。
function buildNotice(devices, previous) {
    for (const device of DEVICE_ORDER) {
        const before = new Set(previous[device].map(name => name.toLowerCase()));
        for (const name of devices[device]) {
            if (before.has(name.toLowerCase())) continue;
            return {
                id: clip(`device-use:${device}:${name}`, LIMITS.noticeId),
                title: clip(`${DEVICE_TEXT[device]}正在使用`, LIMITS.noticeTitle),
                body: clip(name, LIMITS.noticeBody)
            };
        }
    }
    return undefined;
}

function previousNames(previous, device) {
    const list = previous && Array.isArray(previous[device]) ? previous[device] : [];
    return list.filter(item => typeof item === "string").map(clean).filter(Boolean);
}

// 未知态不保留旧的占用名单；桥接恢复后若同一程序仍在占用，会重新形成一次隐私提醒。
function unknownOutput(now, note) {
    return {
        status: {
            state: "offline",
            label: "隐私指示",
            summary: UNKNOWN_SUMMARY,
            items: [],
            tags: [],
            observed_at: now,
            note: clip(note || DEFAULT_UNKNOWN_NOTE, LIMITS.note)
        },
        pinned: null,
        storage: { last: { camera: [], microphone: [] } }
    };
}

function refresh(input) {
    const source = input || {};
    const settings = source.settings && typeof source.settings === "object" ? source.settings : {};
    // 摄像头／麦克风爆闪各一个开关，默认都开；关掉某设备就只在该设备被占用时退回普通文字。
    const cameraAlert = settings.camera_alert !== "false";
    const micAlert = settings.mic_alert !== "false";
    const now = typeof source.now === "number" ? Math.floor(source.now / 1000) : Math.floor(Date.now() / 1000);
    const payload = readPayload(source, now);
    if (!payload.devices) return unknownOutput(now, payload.note);

    const devices = payload.devices;
    const occupied = devices.camera.length + devices.microphone.length;
    const saved = source.storage && typeof source.storage === "object" && !Array.isArray(source.storage)
        ? source.storage : {};
    const previous = saved.last && typeof saved.last === "object" && !Array.isArray(saved.last)
        ? saved.last : {};
    const last = {
        camera: previousNames(previous, "camera"),
        microphone: previousNames(previous, "microphone")
    };
    const output = {
        status: {
            state: occupied ? "running" : "idle",
            label: "隐私指示",
            summary: clip(summarize(devices), LIMITS.summary),
            items: buildItems(devices),
            tags: buildTags(devices),
            observed_at: now
        },
        pinned: buildPinned(devices, cameraAlert, micAlert),
        storage: { last: { camera: devices.camera, microphone: devices.microphone } }
    };
    if (occupied) {
        const pageCanvas = buildStatusCanvas(devices, cameraAlert, micAlert);
        if (pageCanvas) output.canvas = pageCanvas;
        const notice = buildNotice(devices, last);
        if (notice) output.notice = notice;
    }
    return output;
}
