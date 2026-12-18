# Token 用量

**请先准备数据源。** Token Monitor v0.108.0 原版不自带岛仔快照导出。要自动更新，请按下文为本机版添加导出功能，或使用能生成相同 v2 文件的工具。插件不含采集器，不会扫描会话、安装程序或联网。只想试用可先生成模拟文件。

在岛上同时查看单日和累计 Token 用量，展开可看完整数字、最多三个工具的占比和快照时间。每 60 秒刷新一次。统计日、时区和截止时刻均取自本机采集记录。来源与岛仔日期不同时，用「日」和具体日期标示来源统计日。来源地过了午夜，下一次刷新会隐藏旧日读数和明细，保留累计量。

## 从干净的 v0.108.0 生成模拟快照

在 Windows 安装符合上游要求的 Node.js（22.22.0 或更高版本）和 Git，打开 PowerShell。以下命令只安装运行依赖，模拟数据不需要启动 Electron。

```powershell
git clone --depth 1 --branch v0.108.0 https://github.com/Javis603/token-monitor.git
Set-Location token-monitor
npm ci --omit=dev --ignore-scripts
```

**1. 新建 `src/electron/daozaiUsageSnapshot.js`。** 下面的导出函数同时供模拟测试和真实采集使用。它检查本机采集窗口与原记录是否一致，遇到缺失、错日或时区冲突时不覆盖已有文件。

```js
'use strict';
const { computePeriodWindows } = require('../shared/collector');
const { writePrivateJsonAtomic } = require('../shared/credentialStore');

function writeUsageSnapshot(file, stats, record) {
  const observedAt = Date.parse(record?.updatedAt);
  const w = record?.periodWindows;
  const day = w?.today?.key;
  const timeZone = w?.timeZone;
  const endsAt = Date.parse(w?.today?.endsAt);
  const today = stats?.periods?.today;
  const total = stats?.periods?.allTime?.totalTokens;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (!count(observedAt) || !timeZone || !day || !count(endsAt) ||
      !count(today?.totalTokens) || !count(total)) return false;

  // Only for the local collector. Never relabel an aggregate from another day.
  const stamp = new Date(observedAt);
  const local = computePeriodWindows(stamp);
  if (local.timeZone !== timeZone || local.today.key !== day ||
      Date.parse(local.today.endsAt) !== endsAt || observedAt >= endsAt) return false;

  const tools = Object.entries(today.clients || {})
    .filter(([id, tokens]) => /^[a-z0-9][a-z0-9.-]{0,39}$/i.test(id) && count(tokens) && tokens > 0)
    .map(([id, tokens]) => ({ id, tokens }))
    .sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id)).slice(0, 3);
  writePrivateJsonAtomic(file, {
    version: 2, day, timeZone, endsAt, observedAt,
    offsetMinutes: -stamp.getTimezoneOffset(),
    totalTokens: today.totalTokens, allTimeTokens: total, tools
  });
  return true;
}

module.exports = { writeUsageSnapshot };
```

**2. 在项目根目录新建 `daozai-demo.cjs`。** 这段代码使用上游的统计窗口与汇总函数，只提供虚构用量。

```js
'use strict';
const { computePeriodWindows } = require('./src/shared/collector');
const { composeLocalOnlySummary } = require('./src/electron/syncDisplayStats');
const { writeUsageSnapshot } = require('./src/electron/daozaiUsageSnapshot');
const { resolve } = require('node:path');
const stamp = process.argv[2] ? new Date(process.argv[2]) : new Date();
const record = {
  deviceId: 'demo', deviceName: 'demo', updatedAt: stamp.toISOString(),
  periodWindows: computePeriodWindows(stamp),
  today: { totalTokens: 12000, clients: { codex: 9000, claude: 3000 } },
  allTime: { totalTokens: 86500 }
};
const stats = composeLocalOnlySummary(record, s => s, { nowMs: stamp.getTime() });
const file = resolve('daozai-demo.json');
if (!writeUsageSnapshot(file, stats, record)) throw Error('未写入，请检查统计窗口');
console.log(file, record.periodWindows.timeZone, record.periodWindows.today);
```

**3. 运行 `node daozai-demo.cjs`。** 在岛仔的开发者工具中安装本插件的 `plugin.json` 并启用。进入「插件详情 → 授权数据源」，选择刚生成的 `daozai-demo.json`，开启常驻显示。预期单日 12,000，累计 86,500，Codex 9,000，Claude Code 3,000。该文件不会自动刷新，超过 15 分钟标记为上次快照。再次执行命令可更新模拟文件。

### 复现跨日

在项目根目录运行下列 PowerShell 命令，时区只作用于这次 Node 进程。该命令会覆盖当前目录的模拟文件。

```powershell
node -e "process.env.TZ='America/Los_Angeles';process.argv[2]='2026-12-15T00:30:00Z';require('./daozai-demo.cjs')"
```

此时上海为 12 月 15 日 08:30，洛杉矶为 12 月 14 日 16:30。文件应保留 `day=2026-12-14`，截止时刻为 `2026-12-15T08:00:00Z`。用岛仔 `--plugin-test` 的 `--input` 固定 `now` 至快照时刻可复现历史场景。截止时刻起单日应为「—」，累计仍为 86,500。直接在当前时间授权历史文件时，若已过期，只会显示累计量。

在上面的模拟文件所在目录，用 PowerShell 7 运行以下自检。将前两个路径改为本机的岛仔程序和插件清单。三次输出应依次显示 12/14 的用量、12/14 的过时快照、已跨日的空读数。这里的模拟输入仅用于固定时间，实际授权请按第 3 步操作。

```powershell
$island = 'D:\Daozai\daozai.exe'
$manifest = 'D:\plugins\keyywang1.token-monitor-usage\plugin.json'
$json = Get-Content -Raw -Encoding utf8 ./daozai-demo.json
$data = $json | ConvertFrom-Json
foreach ($t in @($data.observedAt, ($data.endsAt - 1), $data.endsAt)) {
  @{now=$t; sources=@{default=@{status='ready'; text=$json}}} |
    ConvertTo-Json -Depth 5 -Compress | Set-Content ./daozai-test-input.json -Encoding utf8NoBOM
  & $island --plugin-test $manifest --input (Resolve-Path ./daozai-test-input.json).Path | Out-Host
}
```

## 接入实际采集

先完成上面的第 1 步。在上游项目根目录按上游说明安装完整依赖（含开发依赖），并在 `src/electron/main.js` 的 `function startLocalCollector() {` 前插入以下代码。

```js
const { writeUsageSnapshot } = require('./daozaiUsageSnapshot');
let lastDaozaiWrite = 0;

function publishDaozaiUsage(stats, record) {
  if (!app.commandLine.hasSwitch('token-monitor-daozai') ||
      Date.now() - lastDaozaiWrite < 20000) return;
  try {
    const file = path.join(app.getPath('userData'), 'daozai-token-usage.json');
    if (writeUsageSnapshot(file, stats, record)) lastDaozaiWrite = Date.now();
  } catch (error) {
    console.warn('[daozai] 快照写入失败', error.code);
  }
}
```

在该函数中，找到 `localStats = composeLocalOnlySummary(...)` 完成后、`updateDiscordRpcDisplay(localStats);` 之前的位置，插入一行。

```js
publishDaozaiUsage(localStats, localDevice);
```

从托盘退出旧实例，在项目根目录执行 `npm start -- --token-monitor-daozai` 并使用本机采集模式。等首次采集完成，将岛仔授权文件改为 `%APPDATA%\Token Monitor\daozai-token-usage.json`。两次成功导出至少间隔 20 秒。通过托盘退出可停止写入，去掉启动参数可关闭导出。旧文件会保留，可在岛仔撤销授权。

## 文件格式与兼容性

插件只申请 `source.read: file`。请只授权单个普通 UTF-8 快照文件，勿选日志或凭据。未授权会显示引导，读取失败会在后续刷新重试。

| v2 字段 | 含义 |
| --- | --- |
| `version` | 数字 2，表示快照格式，与插件版本无关 |
| `day`、`timeZone` | 采集记录的 `periodWindows.today.key`（YYYY-MM-DD）与 `periodWindows.timeZone`（IANA 时区名） |
| `endsAt` | `periodWindows.today.endsAt` 转成 Unix 毫秒，达到此刻即过期，适用夏令时换日 |
| `observedAt`、`offsetMinutes` | 采集时间戳（Unix 毫秒）和该时刻来源地 UTC 偏移分钟数，东为正 |
| `totalTokens`、`allTimeTokens` | 对应真实统计日的单日量与累计量，均为非负安全整数 |
| `tools` | 可选的工具明细数组，每项含 `id` 与 `tokens`，按文件顺序展示前 3 个有效正用量条目 |

旧 v1 文件没有可靠的日界信息，只显示累计量。更新插件后请同步更新导出代码并生成 v2 文件，不能只更改版本号或日期。
