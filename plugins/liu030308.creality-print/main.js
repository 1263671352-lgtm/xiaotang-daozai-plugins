var machineModels = ["Ender-3 V3 KE","Ender-3 V3 Plus","Ender-3 V3","K1","K1C","K1 SE","K1 Max","K2","K2 SE","K2 Pro","K2 Plus","Hi","CR-10 SE"];
var stateColors = {
    running: "#62E9CD", paused: "#FFD084", succeeded: "#8FE6B4",
    idle: "#B6D0DD", error: "#FFACAD", offline: "#BAC6D3"
};

function shorten(value, limit) {
    var text = String(value || "");
    var width = 0;
    for (var i = 0; i < text.length; i++) {
        width += text.charCodeAt(i) > 255 ? 2 : 1;
        if (width > limit) return text.slice(0, i) + "…";
    }
    return text;
}

function textNode(value, x, y, size, color, weight) {
    return { text: value, at: [x, y], size: size, fill: color, weight: weight || 400 };
}

function temperature(value) {
    return typeof value === "number" ? value.toFixed(1) + "°" : "—";
}

function printerAction(printer, index) {
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(printer.ip)
        ? "printer-" + printer.ip.replace(/\./g, "-")
        : "row-" + index;
}

function refreshButton() {
    return [
        { rect: [271, 4, 94, 25], r: 6, fill: "#22404A",
            hit: { action: "refresh-now" }, hover: { fill: "#315761" } },
        { ...textNode("立即更新", 318, 20, 11, "#D7EFF2", 600), align: "center" }
    ];
}

function modelMismatch(printer) {
    var normalize = function (value) {
        return value.toLowerCase().replace(/^creality\s+/, "").replace(/[^a-z0-9]/g, "");
    };
    if (typeof printer.reportedModel !== "string") return "";
    var reported = normalize(printer.reportedModel.replace(/-[a-f0-9]{4}$/i, ""));
    var known = machineModels.find(function (model) { return normalize(model) === reported; });
    var configured = normalize(printer.name);
    return known && configured !== "creality" && reported !== configured ? known : "";
}

function readingTime(printer, now, offset) {
    if (!printer.seenAt) return "尚無讀數";
    var offline = printer.state === "offline";
    if (typeof offset === "number") {
        var time = new Date((printer.seenAt + offset * 60) * 1000).toISOString().slice(11, 19);
        return (offline ? "最後讀數 " : "收到 ") + time;
    }
    var age = Math.max(0, Math.floor(now / 1000) - printer.seenAt);
    return (offline ? "最後讀數 " : "") + age + " 秒前";
}

function countdownText(printer, binds, key) {
    if (!(printer.remaining > 0)) return "—";
    if (printer.state !== "running" || !printer.updated) return duration(printer.remaining);
    binds[key] = { countdown: { target_at: printer.updated + printer.remaining, format: "HH:mm:ss" } };
    return "{" + key + "}";
}

function drawPrinters(printers, now, offset) {
    var rows = refreshButton();
    var binds = {};
    var columns = printers.length > 4 ? 2 : 1;
    var rowCount = Math.ceil(printers.length / columns);
    var expanded = columns === 1;
    var stride = Math.min(expanded ? 88 : 68, Math.floor(320 / rowCount));
    var compact = stride < 48;
    var width = expanded ? 343 : 168;
    printers.forEach(function (printer, index) {
        var x = 22 + index % columns * 175;
        var y = 36 + Math.floor(index / columns) * stride;
        var color = stateColors[printer.state] || "#B6D0DD";
        var label = printer.label + (printer.percent == null ? "" : " · " + printer.percent + "%");
        var mismatch = modelMismatch(printer);
        rows.push({
            rect: [x, y, width, stride - 5], r: 8, fill: "#162731", stroke: "#355462",
            hit: { action: printerAction(printer, index) }, hover: { fill: "#21424C" }
        });
        rows.push(textNode("›", x + width - 13, y + (stride - 5) / 2, 15, "#B6D0DD"));
        rows.push(textNode(shorten(printer.name, expanded ? 26 : 17), x + 9, y + (expanded ? 17 : 9), expanded ? 16 : 10, "#F2F9FC", 700));
        var remaining = !compact && printer.state !== "offline" && printer.remaining > 0
            ? " · " + countdownText(printer, binds, "remaining" + index) : "";
        rows.push(textNode(label + (compact ? "" : remaining), x + 9, y + (expanded ? 38 : 21), expanded ? 12 : 9, color, 600));
        if (expanded && (printer.nozzle != null || printer.bed != null)) {
            rows.push(textNode("噴嘴 " + temperature(printer.nozzle) + " · 熱床 " + temperature(printer.bed),
                x + 9, y + 55, 11, "#C0D5DF"));
        }
        var receipt = readingTime(printer, now, offset);
        if (compact) receipt = receipt.replace(/^最後讀數 /, "最後 ");
        rows.push(textNode(mismatch ? "機型不符 · " + receipt : receipt, x + 9,
            y + (expanded ? stride - 17 : compact ? 28 : 35), compact ? 8 : 10,
            mismatch ? "#FFD084" : "#B6D0DD"));
        if (!compact && printer.percent != null) {
            var barWidth = width - 20;
            var barY = y + stride - (compact ? 7 : 9);
            rows.push({ rect: [x + 9, barY, barWidth, 2], r: 1, fill: "#345360" });
            var progress = Math.max(0, Math.min(100, printer.percent));
            if (progress > 0) rows.push({ rect: [x + 9, barY, barWidth * progress / 100, 2], r: 1, fill: color });
        }
    });
    return { height: rowCount * stride + 36, nodes: rows, binds: binds };
}

function duration(seconds) {
    if (typeof seconds !== "number" || seconds < 0) return "—";
    var minutes = Math.floor(seconds / 60);
    var hours = Math.floor(minutes / 60);
    return (hours ? hours + " 小時 " : "") + (minutes % 60) + " 分";
}

function detailTemperature(current, target) {
    var actual = typeof current === "number" ? current.toFixed(1) + " °C" : "—";
    var goal = typeof target === "number" ? Math.round(target) + " °C" : "—";
    return actual + " / " + goal;
}

function drawDetails(printer, now, offset) {
    var binds = {};
    var mismatch = modelMismatch(printer);
    var color = stateColors[printer.state] || "#B6D0DD";
    var layer = printer.layer > 0
        ? printer.layer + (printer.layers > 0 ? " / " + printer.layers : "") : "—";
    var status = printer.label + (printer.percent == null ? "" : " · " + printer.percent + "%");
    var metrics = [
        ["噴嘴 · 目前 / 目標", detailTemperature(printer.nozzle, printer.nozzleTarget)],
        ["熱床 · 目前 / 目標", detailTemperature(printer.bed, printer.bedTarget)],
        ["列印層數", layer], ["預估剩餘", countdownText(printer, binds, "remaining")],
        ["已列印", duration(printer.elapsed)], ["區網 IP", printer.ip || "—"]
    ];
    var nodes = [
        ...refreshButton(),
        { rect: [22, 4, 94, 25], r: 6, fill: "#22404A", hit: { action: "back" }, hover: { fill: "#315761" } },
        { ...textNode("‹  機器列表", 69, 20, 11, "#D7EFF2", 600), align: "center" },
        { rect: [22, 37, 343, 256 + (mismatch ? 18 : 0) + (printer.error ? 18 : 0)], r: 9, fill: "#162731", stroke: "#355462" },
        textNode(shorten(printer.name, 23), 36, 60, 18, "#F2F9FC", 700),
        textNode(status, 36, 83, 12, color, 600),
        { rect: [36, 104, 315, 1], fill: "#355462" },
        textNode("列印檔案", 36, 118, 10, "#B6D0DD"),
        textNode(shorten(printer.file, 43) || "—", 36, 135, 12, "#F2F9FC"),
        { rect: [36, 150, 315, 1], fill: "#355462" }
    ];
    metrics.forEach(function (metric, i) {
        var x = i % 2 ? 197 : 36;
        var y = 165 + Math.floor(i / 2) * 33;
        nodes.push(textNode(metric[0], x, y, 10, "#B6D0DD"));
        nodes.push(textNode(metric[1], x, y + 15, 12, "#F2F9FC", 600));
    });
    nodes.push(textNode(readingTime(printer, now, offset), 36, 277, 11, "#B6D0DD"));
    if (mismatch) nodes.push(textNode("機型不符 · 印表機回報 " + mismatch, 36, 295, 11, "#FFD084"));
    if (printer.error) nodes.push(textNode("印表機錯誤碼 " + printer.error, 36, mismatch ? 313 : 295, 11, "#FFACAD"));
    return { height: 298 + (mismatch ? 18 : 0) + (printer.error ? 18 : 0), nodes: nodes, binds: binds };
}

function message(state, label, detail) {
    return {
        status: { state: state, label: label, summary: detail },
        canvas: { height: 66, nodes: [
            textNode(label, 28, 20, 16, "$text", 700),
            textNode(detail, 28, 45, 12, "$muted")
        ] }
    };
}

function trackNotices(printers, storage, now) {
    var previous = storage.printStates || {};
    var states = {};
    var offlineNotified = {};
    var pending = Array.isArray(storage.completed) ? storage.completed.slice(-20) : [];
    printers.forEach(function (printer, index) {
        var key = printerAction(printer, index);
        var before = previous[key];
        if (printer.invalidAddress) return;
        if (printer.state === "offline") {
            if (before) states[key] = before;
            if (storage.offlineNotified && storage.offlineNotified[key]) {
                offlineNotified[key] = true;
            } else if (printer.offlineSince && now - printer.offlineSince * 1000 >= 90000) {
                pending.push("印表機離線 · " + shorten(printer.name, 24));
                offlineNotified[key] = true;
            }
            return;
        }
        if ((printer.state === "succeeded" && before && before !== "succeeded") ||
            (printer.state === "error" && before !== "error")) {
            var label = printer.state === "succeeded" ? "列印完成" : "列印失敗";
            pending.push(label + " · " + shorten(printer.name, 24) +
                (printer.file ? " · " + shorten(printer.file, 38) : ""));
        }
        states[key] = printer.state;
    });
    storage.printStates = states;
    storage.offlineNotified = offlineNotified;
    if (!pending.length || now - (storage.lastCompletionNotice || 0) < 60000) {
        storage.completed = pending.slice(-20);
        return null;
    }
    var shown = pending.shift();
    var separator = shown.indexOf(" · ");
    storage.completed = pending.slice(0, 20);
    storage.lastCompletionNotice = now;
    return {
        id: "printer-notice-" + now,
        title: separator < 0 || !/^(列印完成|列印失敗|印表機離線) · /.test(shown) ? "列印完成" : shown.slice(0, separator),
        body: shorten(shown.replace(/^(列印完成|列印失敗|印表機離線) · /, "")
            .replace(/[\x00-\x1f\x7f-\x9f]/g, " "), 115)
    };
}

function refresh(input) {
    var source = input && input.source;
    if (!source || source.status === "unconfigured") {
        return message("idle", "請授權本機狀態橋", "http://127.0.0.1:39779/status");
    }
    var storage = { ...(input.storage || {}) };
    if (source.status === "offline") {
        return { ...message("offline", "狀態橋未連線", "請啟動本機列印監控"), storage: storage };
    }
    var printers;
    try { printers = JSON.parse(source.text).printers; } catch (_) {}
    if (!Array.isArray(printers)) {
        return { ...message("error", "讀不到印表機狀態", "請檢查狀態橋網址"), storage: storage };
    }
    if (!printers.length) return message("idle", "尚未新增印表機", "在插件設定中新增機型與 IP，再儲存");
    printers = printers.slice(0, 20);
    var priority = { running: 0, paused: 1, error: 2, offline: 3, succeeded: 4, idle: 5 };
    printers.sort(function (a, b) { return (priority[a.state] ?? 6) - (priority[b.state] ?? 6); });
    var selected = storage.selected;
    var clicked = input.action && input.action.id;
    if (clicked && clicked !== "refresh-now") selected = clicked === "back" ? null : clicked;
    var detail = printers.find(function (printer, index) { return printerAction(printer, index) === selected; });
    var online = printers.filter(function (printer) { return printer.state !== "offline" && !printer.invalidAddress; }).length;
    storage.selected = detail ? selected : null;
    var now = input.now || Date.now();
    var offset = input.tz && input.tz.offset_minutes;
    var notice = trackNotices(printers, storage, now);
    var result = {
        status: { state: online ? "idle" : "offline", label: online + "/" + printers.length + " 台在線" },
        canvas: detail ? drawDetails(detail, now, offset) : drawPrinters(printers, now, offset),
        storage: storage
    };
    if (notice) result.notice = notice;
    return result;
}

function action(input) {
    return refresh(input);
}
