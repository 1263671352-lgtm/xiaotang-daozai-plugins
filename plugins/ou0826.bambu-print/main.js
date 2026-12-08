// 拓竹打印进度 · 岛仔状态页插件
//
// 数据来自本机「拓竹打印监控」的只读状态桥（source.read: loopback）。
// 插件不连接打印机、不读取凭据，只解析宿主取回的 JSON 文本。
// 每次 refresh 都从头执行：需要跨次保留的内容（上次读数）放在 storage。
//
// 版式（紧凑，页面高度约 280）：状态行 → 横向进度条 → 机型缩略图 → 倒计时 → 两列读数 → 告警 → 说明。
//
// 桥的响应格式（bambu_monitor/bridge.py）：
// { api, source, updated, age, printer:{name,model},
//   status:{online, gcode_state, state_text, stage_text, percent, remaining,
//           layer, total_layer, file, nozzle, nozzle_target, bed, bed_target,
//           hms:[], print_error, ams_text} }

var STALE_SECONDS = 20;   // 桥超过这么久没有新数据，按“监控没在刷新”处理

function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
function text(v) { return typeof v === 'string' ? v : ''; }
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function cut(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function trim(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

var NOW_MS = Date.now();

// 宿主在模拟输入里可以给 now（毫秒或秒），让结果可复现；正常运行取本机时间。
function pickNow(input) {
    var n = input && input.now;
    if (typeof n === 'number' && isFinite(n)) { return n > 1e12 ? n : n * 1000; }
    return Date.now();
}
function nowSec() { return Math.floor(NOW_MS / 1000); }

// 沙箱里的 Date 走 UTC，直接格式化会差时区；统一用相对时间描述新鲜度。
function agoText(seconds) {
    if (seconds == null || !(seconds >= 0)) { return '刚刚'; }
    if (seconds < 60) { return Math.round(seconds) + ' 秒前'; }
    if (seconds < 3600) { return Math.round(seconds / 60) + ' 分钟前'; }
    if (seconds < 86400) { return Math.round(seconds / 3600) + ' 小时前'; }
    return Math.round(seconds / 86400) + ' 天前';
}

// 机型 → 包内取模图。两台机器都有「显示名」和「官方代号」两种写法，两种都认。
// 顺序敏感：更长的名字要排在前面（A1 MINI 在 A1 之前、H2D PRO 在 H2D 之前、X1E 在 X1 之前）。
var PRINTER_IMAGES = [
    ['A1 MINI', 'images/printer-a1-mini.png'],
    ['A1', 'images/printer-a1.png'],
    ['P1P', 'images/printer-p1p.png'],
    ['P1S', 'images/printer-p1s.png'],
    ['P2S', 'images/printer-p2s.png'],
    ['X1 CARBON', 'images/printer-x1c.png'],
    ['X1E', 'images/printer-x1e.png'],
    ['X1', 'images/printer-x1c.png'],
    ['X2D', 'images/printer-x2d.png'],
    ['A2L', 'images/printer-a2l.png'],
    ['H2D PRO', 'images/printer-h2d-pro.png'],
    ['H2D', 'images/printer-h2d.png'],
    ['H2C', 'images/printer-h2c.png'],
    ['H2S', 'images/printer-h2s.png'],
    // 官方机型代号（手动填机型或原始上报时可能直接是它）
    ['BL-P001', 'images/printer-x1c.png'],
    ['BL-P002', 'images/printer-x1c.png'],
    ['C11', 'images/printer-p1p.png'],
    ['C12', 'images/printer-p1s.png'],
    ['C13', 'images/printer-x1e.png'],
    ['N1', 'images/printer-a1-mini.png'],
    ['N2S', 'images/printer-a1.png'],
    ['N7', 'images/printer-p2s.png'],
    ['O1C', 'images/printer-h2c.png'],
    ['O1D', 'images/printer-h2d.png'],
    ['O1E', 'images/printer-h2d-pro.png'],
    ['O1S', 'images/printer-h2s.png']
];

function printerImage(model) {
    var name = String(model == null ? '' : model).toUpperCase();
    for (var i = 0; i < PRINTER_IMAGES.length; i++) {
        if (name.indexOf(PRINTER_IMAGES[i][0]) >= 0) { return PRINTER_IMAGES[i][1]; }
    }
    return '';
}

// 机型缩略图 + 机型名，一行高度；识别不到机型时不画。
function printerCanvas(model, dim) {
    var image = printerImage(model);
    if (!image) { return null; }
    return {
        height: 56,
        nodes: [
            // 画布原点在页面 x=38、缩放约 0.886；x=20 让图左缘落在正文列（页面 56），
            // 与卡片（42 起）留出内边距，不会探出灰块左侧。
            { image: image, rect: [30, 2, 52, 52], fit: 'contain', opacity: dim ? 0.42 : 1 },
            { text: cut(model, 16), at: [90, 38], size: 14, weight: 700, fill: dim ? '$muted' : '$text' }
        ]
    };
}

function parseDoc(raw) {
    if (!raw) { return null; }
    try {
        var doc = JSON.parse(raw);
        if (doc && doc.api === 1 && doc.status && typeof doc.status === 'object') { return doc; }
    } catch (e) {}
    return null;
}

function stateOf(gcode) {
    switch (gcode) {
        case 'RUNNING':
        case 'PREPARE':
        case 'SLICING': return 'running';
        case 'PAUSE': return 'paused';
        case 'FINISH': return 'succeeded';
        case 'FAILED': return 'error';
        case 'OFFLINE': return 'offline';
        default: return 'idle';
    }
}

function remainText(minutes) {
    var m = Math.round(minutes);
    if (!(m > 0)) { return ''; }
    var h = Math.floor(m / 60), mm = m % 60;
    if (h > 0 && mm > 0) { return h + ' 小时 ' + mm + ' 分'; }
    if (h > 0) { return h + ' 小时'; }
    return mm + ' 分钟';
}

function tempText(cur, target) {
    if (cur == null) { return ''; }
    var v = Math.round(cur);
    // 到温后当前值和目标值几乎一样，只显示一个数；升温途中才并列。
    if (target == null || Math.abs(cur - target) < 1) { return v + ' °C'; }
    return v + ' / ' + Math.round(target) + ' °C';
}

// 1.0.0 把层数与温度放在 last.metrics（[{label,value}]）里，1.0.1 改存 last.layer / last.temps。
// 原位升级时回读旧结构，保证升级后第一次离线仍能看到上次的层数和温度。
function historyFromLegacy(last) {
    var layer = '', temps = [];
    var metrics = Array.isArray(last.metrics) ? last.metrics : [];
    for (var i = 0; i < metrics.length; i++) {
        var m = metrics[i] || {};
        var label = trim(m.label), value = trim(m.value);
        if (!value) { continue; }
        if (label === '层数') { layer = value; }
        else if (label === '喷嘴' || label === '热床') { temps.push(label + ' ' + value); }
    }
    return { layer: layer, temps: temps.join(' · ') };
}

function lastHistory(last) {
    // 注意：1.0.0 的 last.temps 是数字数组（温度采样），不能当字符串用。
    var layer = (typeof last.layer === 'string' && last.layer) ? last.layer : '';
    var temps = (typeof last.temps === 'string' && last.temps) ? last.temps : '';
    if (!layer || !temps) {
        var legacy = historyFromLegacy(last);
        if (!layer) { layer = legacy.layer; }
        if (!temps) { temps = legacy.temps; }
    }
    return { layer: layer, temps: temps };
}

// 统一的“没有实时数据”出口。
// 当前区（进度、读数）一律留空，只写真实原因；历史读数单独放进标了「上次读数」的列表项，
// 避免旧值被当成当前状态。
function noLive(state, label, reason, last, model) {
    var status = {
        state: state,
        label: cut(label, 36),
        note: cut(reason, 300),
        observed_at: nowSec()
    };
    if (last) {
        var items = [];
        var bits = [];
        var history = lastHistory(last);
        if (last.percent != null) { bits.push(Math.round(last.percent) + '%'); }
        if (history.layer) { bits.push(history.layer); }
        var when = last.at ? agoText(nowSec() - last.at) : '';
        if (when) { bits.push(when); }
        // 再退化一层：旧记录连 metrics 都没有时，用原来的摘要文字
        var readout = bits.length ? bits.join(' · ') : (last.detail || last.label || '');
        if (readout) { items.push({ label: '上次读数', detail: cut(readout, 80), state: 'idle' }); }
        if (history.temps) { items.push({ label: '上次温度', detail: cut(history.temps, 80), state: 'idle' }); }
        if (items.length) { status.items = items; }
    }
    return { status: status, canvas: printerCanvas(model, true), storage: { last: last || null } };
}

function refresh(input) {
    NOW_MS = pickNow(input);
    var source = (input && input.source) || { status: 'unconfigured' };
    var storage = (input && input.storage) || {};
    var last = storage.last || null;

    // 1) 还没授权本机地址
    if (source.status === 'unconfigured') {
        return noLive('idle', '请授权本机状态桥',
            '在插件详情「授权数据源」填 http://127.0.0.1:39778/status，并先启动 BambuMonitor。',
            last, last && last.model);
    }

    // 2) 桥连不上：监控没在运行（与“打印机离线”分开）
    if (source.status === 'offline') {
        return noLive('offline', '监控没在运行',
            '启动 BambuMonitor 后自动接入；状态桥只在本机回环地址上监听。',
            last, last && last.model);
    }

    // 3) 有响应但内容不是 1.0 版快照
    var doc = parseDoc(source.text);
    if (!doc) {
        return noLive('error', '状态格式不符',
            '桥返回的不是 1.0 版快照，请更新拓竹打印监控。',
            last, last && last.model);
    }

    var st = doc.status || {};
    var printer = doc.printer || {};
    var model = trim(printer.model) || trim(printer.name) || '拓竹打印机';
    var age = num(doc.age);
    var online = st.online === true;
    var gcode = text(st.gcode_state).toUpperCase();
    var stateWord = trim(st.state_text) || ({
        RUNNING: '打印中', PREPARE: '准备中', SLICING: '切片中', PAUSE: '已暂停',
        FINISH: '已完成', FAILED: '失败', IDLE: '空闲', OFFLINE: '离线'
    }[gcode] || '未知');
    var file = trim(st.file);
    var stage = trim(st.stage_text);
    var percent = num(st.percent);
    var remaining = num(st.remaining);
    var layer = num(st.layer);
    var totalLayer = num(st.total_layer);

    // 4) 桥活着，但打印机没连上
    if (!online) {
        // 只说实际原因：桥在线、打印机没连上。不引用旧快照里的任务状态。
        return noLive('offline', '打印机离线',
            '打印机与云端或局域网未连接，恢复后自动继续。', last, model);
    }

    // 5) 桥活着、打印机在线，但快照停更（监控界面线程没再刷新）
    if (age != null && age > STALE_SECONDS) {
        return noLive('offline', '监控没有新数据',
            '已经 ' + Math.round(age) + ' 秒没有收到打印状态；检查监控或打印机。', last, model);
    }

    var state = stateOf(gcode);
    var jobIsCurrent = state !== 'idle' && state !== 'offline' && state !== 'succeeded';
    var observed = nowSec() - (age == null ? 0 : Math.round(age));

    // 两列读数：层数 / 喷嘴 / 热床；暂停时补一条静态剩余时间（运行时的剩余交给宿主倒计时）
    var metrics = [];
    if (layer != null && totalLayer != null) {
        metrics.push({ label: '层数', value: Math.round(layer) + ' / ' + Math.round(totalLayer) });
    } else if (layer != null) {
        metrics.push({ label: '层数', value: String(Math.round(layer)) });
    }
    var nozzleText = tempText(num(st.nozzle), num(st.nozzle_target));
    if (nozzleText) { metrics.push({ label: '喷嘴', value: nozzleText }); }
    var bedText = tempText(num(st.bed), num(st.bed_target));
    if (bedText) { metrics.push({ label: '热床', value: bedText }); }
    var remain = remaining == null ? '' : remainText(remaining);
    if (remain && state === 'paused') { metrics.push({ label: '剩余', value: remain }); }

    // 机型、阶段、耗材状态合到一行说明里，避免和状态标题重复
    var details = [];
    if (stage && stage !== stateWord && jobIsCurrent) { details.push(cut(stage, 14)); }
    var ams = trim(st.ams_text);
    if (ams && ams !== '空闲') { details.push('AMS ' + cut(ams, 10)); }
    if (!details.length) { details.push(model); }
    details.push('桥 ' + agoText(age) + '更新');

    var hmsCount = Array.isArray(st.hms) ? st.hms.length : 0;
    var printError = num(st.print_error) || 0;
    var alert = '';
    if (printError > 0) {
        alert = '打印机上报错误码 ' + Math.round(printError);
    } else if (hmsCount > 0) {
        alert = '打印机告警 ' + hmsCount + ' 项，请在屏幕上确认';
    }

    var label = stateWord + (file && jobIsCurrent ? ' · ' + cut(file, 30) : '');

    // 历史区数据：分开存「读数」和「温度」，离线时各占一行短文本
    var historyLayer = '';
    if (layer != null && totalLayer != null) {
        historyLayer = Math.round(layer) + '/' + Math.round(totalLayer) + ' 层';
    } else if (layer != null) {
        historyLayer = Math.round(layer) + ' 层';
    }
    var historyTemps = [];
    if (nozzleText) { historyTemps.push('喷嘴 ' + nozzleText); }
    if (bedText) { historyTemps.push('热床 ' + bedText); }
    var historyTempsText = cut(historyTemps.join(' · '), 80);
    var historyDetail = cut(historyLayer, 80);

    var status = {
        state: state,
        label: cut(label, 36),
        note: cut(details.join(' · '), 300),
        observed_at: observed,
        expires_at: observed + 300
    };
    if (percent != null && jobIsCurrent) { status.progress_pct = clamp(percent, 0, 100); }
    if (metrics.length) { status.metrics = metrics; }
    if (alert) { status.alert = cut(alert, 120); }
    // 运行中把剩余时间交给宿主按秒跳动；暂停时上面已给出静态读数。
    if (remaining != null && remaining > 0 && state === 'running') {
        status.countdown = {
            label: '剩余',
            target_at: observed + Math.round(remaining * 60),
            format: 'HH:mm:ss'
        };
    }

    return {
        status: status,
        canvas: printerCanvas(model, false),
        storage: {
            last: {
                label: cut(label, 60),
                detail: historyDetail,
                layer: historyLayer,
                temps: historyTempsText,
                percent: percent == null ? null : clamp(percent, 0, 100),
                model: model,
                at: observed
            }
        }
    };
}
