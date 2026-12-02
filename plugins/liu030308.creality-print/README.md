# 創想三維列印進度

在島仔的狀態頁查看多台創想三維印表機的列印進度。點卡片可查看檔案、溫度、層數、時間與區網 IP。

## 啟用

1. 安裝插件後，在「設置 → 插件 → 已安裝」啟用。
2. 於插件設定新增機型和 IPv4，然後保存。也可以選「其他機型」並輸入名稱。
3. 安裝 Node.js 24，把下方的橋接程式存為 `bridge.mjs`，在終端執行 `node bridge.mjs`。關閉終端或按 Ctrl+C 即可停止。
4. 在「授權數據源」授權讀取 `http://127.0.0.1:39779/status`。狀態頁每 60 秒更新。

## 資料與範圍

插件只申請 `source.read: loopback`。橋接程式只在本機回環位址提供 `GET /status`，讀取此插件儲存的機型與 IP，向對應印表機的區網 WebSocket（TCP 9999）讀取狀態、檔名、進度、層數、列印時間、目前與目標溫度及錯誤碼。無須雲端帳號。Ender-3 V3 KE 與 V3 Plus 已在開發版本接上實機，其他機型依其韌體而定。

橋接程式預設讀取 `%APPDATA%/Daozai`。鬼島使用者可先在同一個 PowerShell 視窗執行 `$env:DAOZAI_DATA_DIR = Join-Path $env:APPDATA 'Kuidao'`，再啟動橋接程式。

完成、失敗或持續離線會在島仔刷新時提示。卡片顯示讀數時間，離線時保留最後讀數。列印中可逐秒倒數，暫停會停止。可用「立即更新」主動讀取狀態橋。

## 投稿版驗證

- 使用 Node.js 24，將本頁的橋接原始碼存為 `bridge.mjs`。在隔離的 `%APPDATA%\Daozai\local-plugins` 中提供測試設定，保留預設資料路徑和 39779 連接埠。
- 啟動後，`GET /status` 成功取得 Ender-3 V3 KE 的列印狀態和噴嘴溫度。停止程式後，該端點無法連線。重啟後恢復實機讀數。
- 用同一提交的插件腳本驗證正常讀數、失聯顯示「狀態橋未連線」、來源恢復後再次顯示讀數。這項失聯顯示是模擬測試。

## 授權

插件原始碼、下方橋接程式及原創封面均依 [MIT License](LICENSE) 授權。

## 橋接程式原始碼

```js
import { readFileSync, watchFile } from "node:fs";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { join } from "node:path";

const dataDir = process.env.DAOZAI_DATA_DIR || join(process.env.APPDATA, "Daozai");
const hostSettingsPath = join(dataDir, "local-plugins", "local-liu030308.creality-print.json");
let printers = [];
let hostValues = {};

function readHostSettings() {
    if (!hostSettingsPath) return;
    try {
        const record = JSON.parse(readFileSync(hostSettingsPath, "utf8"));
        hostValues = record.values ?? {};
    } catch (error) {
        if (error.code === "ENOENT") {
            hostValues = {};
        }
    }
}

function reloadConnections() {
    readHostSettings();
    let config = [];
    try {
        if (typeof hostValues.printers === "string") {
            const rows = JSON.parse(hostValues.printers);
            if (!Array.isArray(rows)) return;
            config = rows.slice(0, 20).map(row => {
                // 鬼島的文字欄需要非空預設值。移除空欄用的零寬字元。
                const model = typeof row?.model === "string" ? row.model.trim() : "";
                const customModel = typeof row?.custom_model === "string"
                    ? row.custom_model.replace(/\u200b/g, "").trim() : "";
                const name = model === "other" ? customModel || "Creality" : model;
                const ip = typeof row?.ip === "string" ? row.ip.replace(/\u200b/g, "").trim() : "";
                return { name, ip, invalidAddress: isIP(ip) !== 4 };
            }).filter(p => p.name && p.ip);
        }
    } catch (error) {
        console.error("無法讀取鬼島印表機清單：" + error.message);
        return;
    }
    const distinct = new Map(config.map((entry, index) => [entry.invalidAddress ? index : entry.ip, entry]));
    const next = Array.from(distinct.values(), entry => {
        const existing = printers.find(p => p.name === entry.name && p.ip === entry.ip);
        if (existing) return existing;
        if (!entry.invalidAddress) connect(entry);
        return entry;
    });
    for (const printer of printers) {
        if (!next.includes(printer)) {
            printer.stopped = true;
            clearTimeout(printer.retry);
            printer.socket?.close();
        }
    }
    printers = next;
}

const states = [
    ["idle", "待機"], ["running", "列印中"], ["succeeded", "已完成"],
    ["error", "列印失敗"], ["idle", "已取消"], ["paused", "已暫停"],
    ["paused", "暫停中"], ["idle", "處理中"], ["running", "列印中"]
];
function numeric(value) {
    const number = typeof value === "string" && value.trim() ? Number(value) : value;
    return Number.isFinite(number) ? number : null;
}
const now = () => Math.floor(Date.now() / 1000);

function snapshot(printer) {
    const { name, ip, telemetry = {}, seenAt = 0, connected } = printer;
    if (printer.invalidAddress) return { name, state: "error", label: "請檢查 IP", invalidAddress: true };
    const offline = !connected || now() - seenAt > 30;
    const [printState, printLabel] = states[telemetry.state] ?? ["idle", "狀態未知"];
    const reportedModel = ({ F005: "Ender-3 V3 KE", F002: "Ender-3 V3 Plus" })[telemetry.model]
        ?? (typeof telemetry.hostname === "string" ? telemetry.hostname.slice(0, 80) : null);
    const progress = numeric(telemetry.printProgress ?? telemetry.dProgress);
    const active = ["running", "paused", "succeeded", "error"].includes(printState);
    const remaining = numeric(telemetry.printLeftTime);
    return {
        name, ip, reportedModel,
        state: offline ? "offline" : printState,
        label: offline ? "離線或沒有新資料" : printLabel,
        seenAt: seenAt || null,
        offlineSince: offline ? printer.disconnectedAt ?? (seenAt ? seenAt + 30 : null) : null,
        updated: printer.remainingAt ?? seenAt,
        percent: active && progress !== null ? Math.round(Math.min(100, Math.max(0, progress))) : null,
        remaining: active && remaining !== null && remaining >= 0 ? remaining : null,
        file: active && typeof telemetry.printFileName === "string"
            ? telemetry.printFileName.split(/[\\/]/).pop().slice(0, 100) : "",
        layer: active ? numeric(telemetry.layer) : null,
        layers: active ? numeric(telemetry.TotalLayer) || null : null,
        nozzle: numeric(telemetry.nozzleTemp ?? telemetry.temperature?.nozzle?.value),
        nozzleTarget: numeric(telemetry.targetNozzleTemp ?? telemetry.nozzleTemp2 ?? telemetry.temperature?.nozzle?.target),
        bed: numeric(telemetry.bedTemp ?? telemetry.bedTemp0 ?? telemetry.temperature?.bed?.value),
        bedTarget: numeric(telemetry.targetBedTemp0 ?? telemetry.targetBedTemp ?? telemetry.temperature?.bed?.target),
        elapsed: active ? numeric(telemetry.printJobTime) : null,
        error: numeric(telemetry.err?.errcode)
    };
}

function connect(printer) {
    const socket = new WebSocket("ws://" + printer.ip + ":9999");
    printer.socket = socket;
    const request = JSON.stringify({ method: "get", params: { reqStatus: 1 } });
    const watchdog = setInterval(() => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (now() - Math.max(printer.seenAt ?? 0, printer.openedAt) > 30) socket.close();
        else socket.send(request);
    }, 5000);
    socket.addEventListener("open", () => {
        printer.telemetry ??= {};
        printer.openedAt = now();
        socket.send(request);
    });
    socket.addEventListener("message", ({ data }) => {
        if (typeof data !== "string" || data.length > 1048576) return;
        let payload;
        try { payload = JSON.parse(data); } catch { return; }
        if (payload?.ModeCode === "heart_beat") { socket.send("ok"); return; }
        const fields = payload?.params ?? payload;
        if (!fields || typeof fields !== "object" || Array.isArray(fields)) return;
        if (![
            "state", "printProgress", "dProgress", "printLeftTime", "printJobTime",
            "nozzleTemp", "targetNozzleTemp", "nozzleTemp2",
            "bedTemp", "bedTemp0", "targetBedTemp0", "targetBedTemp", "temperature",
            "printFileName", "layer", "TotalLayer", "err", "model", "hostname"
        ].some(key => Object.hasOwn(fields, key))) return;
        if (typeof fields.printFileName === "string" && fields.printFileName !== printer.telemetry.printFileName) {
            for (const key of ["printProgress", "dProgress", "printLeftTime", "printJobTime", "layer", "TotalLayer"]) {
                delete printer.telemetry[key];
            }
            printer.remainingAt = undefined;
        }
        Object.assign(printer.telemetry, fields);
        const nozzleTarget = numeric(fields.targetNozzleTemp ?? fields.nozzleTemp2 ?? fields.temperature?.nozzle?.target);
        const bedTarget = numeric(fields.targetBedTemp0 ?? fields.targetBedTemp ?? fields.temperature?.bed?.target);
        if (nozzleTarget !== null) printer.telemetry.targetNozzleTemp = nozzleTarget;
        if (bedTarget !== null) printer.telemetry.targetBedTemp0 = bedTarget;
        printer.connected = true;
        printer.disconnectedAt = undefined;
        printer.seenAt = now();
        if (Object.hasOwn(fields, "printLeftTime")) printer.remainingAt = printer.seenAt;
    });
    socket.addEventListener("close", () => {
        clearInterval(watchdog);
        clearTimeout(connectTimeout);
        printer.connected = false;
        if (printer.seenAt) printer.disconnectedAt ??= now();
        if (!printer.stopped) printer.retry = setTimeout(() => connect(printer), 5000);
    });
    const connectTimeout = setTimeout(() => {
        if (socket.readyState === WebSocket.CONNECTING) socket.close();
    }, 10000);
}

createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/status") {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify({ api: 1, printers: printers.map(snapshot) }));
}).listen(39779, "127.0.0.1", () => {
    console.log("Creality → http://127.0.0.1:39779/status");
    reloadConnections();
    if (hostSettingsPath) watchFile(hostSettingsPath, { interval: 750 }, reloadConnections);
});
```
