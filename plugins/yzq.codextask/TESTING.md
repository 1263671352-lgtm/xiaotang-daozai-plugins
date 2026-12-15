# 2.0.0 合成回归与来源核对

## 插件和桥接

在集市仓库根目录用 Node.js 运行以下测试，无需安装依赖。测试使用合成数据，请勿上传真实日志。

```powershell
$tests = '.\plugins\yzq.codextask\fixtures'
node --test "$tests\test-plugin.cjs" "$tests\test-taskui.cjs" "$tests\test-calendar.cjs" "$tests\test-stats.cjs"
node "$tests\test-bridge.cjs"
```

[插件测试](fixtures/test-plugin.cjs) 每次调用都创建独立的 JavaScript 环境，只在两次调用之间传递模拟输入和返回的 `storage`。覆盖预填地址、5 秒前台刷新、额度来源与回退、多账号切换和撤权、应用启动授权、常驻动画、完成事件去重、ChatGPT 图标提示合并和到期、原生任务状态与跳转权限、翻页与筛选。测试不会启动应用。

- [任务展示](fixtures/test-taskui.cjs) 检查计时、进度条、详情、原生会话跳转条件、缺失起点和极端字号。
- [月历和倒计时](fixtures/test-calendar.cjs) 检查跨年、闰年二月、负时区、月末边界、空心标记、逐秒倒计时绑定、过期后隐藏百分比和跨刷新保留选中月份。
- [统计](fixtures/test-stats.cjs) 核对重复及乱序样本、加权缓存命中率、按项目合计、计数回退、漏采、跨日跨年、周一边界、原生模式无用量和存储大小。统计以同一会话连续采样的增量为准，不把首次读到的累计量算进今天。

[桥接测试](fixtures/test-bridge.cjs) 用虚拟文件系统、时钟、定时器及 HTTP 请求运行 `main.js` 内的桥接代码。它不访问真实日志、不监听端口、不创建子进程。重点核对以下行为。

- 32 份虚拟 64 MiB 日志共模拟 2 GiB 数据。独立统计每次 `readSync` 的实际读取量，核对 `/health` 的 `scan` 计数。单文件上限为 2 MiB，单轮合计上限为 8 MiB，枚举最多 4096 项，未读文件留到后续扫描。
- 完整日志用累计值差计算本轮消耗。无起点、超预算跳读、损坏 JSON 或超过 64 KiB 的事件使本轮用量未知。重新观察到可靠起点后恢复计算并清除相应告警。分块 UTF-8 可正常续读。
- 复制旧文件不会让过时任务变为活跃。空白和过时额度上报不会覆盖有效样本。桥接 1.12.0 在 `/codex` 返回 `bridgeVersion`、`completionEpoch`、`completionCursor` 和最多 32 条 `completions`，任务包含可为空的 `startedAt`。验证延迟写入、多轮、重复副本、滚动队列和延期读取的旧历史。
- 在合成消息、完成正文、工具参数及计划说明中放入不同标记，检查 `/codex` 和 `/health` 均无这些标记或完整项目路径。完成事件只含 `id`、`project`、`at`。同机不带 Origin 的客户端仍可读取本机端口。
- 验证创建于 11 天前的会话。冷启动不遍历旧目录，收到新写入后只监控该文件，重复通知和越界路径不会额外产生任务，仍执行相同的读量限制。

## 官方宿主

在 Windows 原版岛仔 0.6.77 上，使用本机实际的 `daozai.exe` 路径。以下命令在仓库根目录试跑主插件。

```powershell
$dao = Read-Host '请输入本机 daozai.exe 的完整路径'
& $dao --plugin-test .\plugins\yzq.codextask\plugin.json
```

将配套包中的两个插件 ZIP 各自解压，在助手解压目录用同一 `$dao` 执行 `& $dao --plugin-test .\plugin.json`。如需模拟回环来源，可在主插件试跑命令后追加 `--input .\mock.json`，使用合成的 `sources.default`、`settings`、`storage` 和毫秒时间 `now`。跨次测试应将上一轮返回的 `storage` 传给下一轮。不要提供真实会话日志或账号配置。

集市包只含主插件的 `plugin.json`、`main.js` 和 `cover.png`。主插件请求回环数据源，保留旧版 `notice` 声明但不发宿主通知。桥接程序和原生助手均须另行安装。只有助手声明 `codex.tasks`，支持原生会话跳转和可选的 `notice` 弹窗。命令行模拟输入只验证脚本输出，授权状态需在宿主的安装记录中核对。

### 1.11.5 → 2.0.0 原位更新

使用 [1.11.5 源码](https://github.com/Renly1994/xiaotang-daozai-plugins/tree/913c7e14f4c818cc4785f474693901704ab2eb0b/plugins/yzq.codextask) 和本目录的 2.0.0，按[作者投稿指南](../../docs/author-submission.md)在隔离测试集市复验。两版分别执行 `--plugin-pack` 和 `--plugin-submit`，使用同一份临时 `catalog.json`。先安装旧版并保存下列测试数据，再发布新版、刷新目录、点「更新」，不卸载或清除数据。

| 检查项 | 旧版设置与更新后的预期 |
| --- | --- |
| 旧设置 | 设置标题「合成工作区」、项目 `mock-project`、额度圆环、半径 38、额度字号 28、每页 5 条、完成保留 47 分钟、关闭完成提醒、打开旧通知兼容。重新加载后逐项核对全部 29 个旧值，旧开关不发通知 |
| 状态和数据 | 分别测试启用且已授权 `http://127.0.0.1:17864/mock`、停用且未授权。启用状态、原地址或未授权状态、常驻、行高 78、强调色 `#CB93FF` 保持不变 |
| 新设置 | 仅新增额度来源 `auto`、额度预警 `20,10,5`、上下文预警 `10`。账号从页面选择 |
| 授权隔离 | 更新后共享账号和应用列表均为空。只共享一个合成账号，确认没有应用授权。撤销共享后只授权测试应用，确认无法读取账号，原回环授权未变。全程不执行应用 |

**实测结果**　Windows 官方 0.6.77 的命令行通过两版校验、打包和本地测试集市提交。另用同版宿主源码的 `test_market` 临时目录执行安装、更新、重新打开和权限检查。上表两组升级均通过，29 个旧设置逐项相等，新增权限可分别授予。账号使用合成数据，应用使用未执行的占位文件。

对照组使用修复前的 `3878469`，因缺少旧能力而更新失败。仅补回 `notice` 时，仍因删除旧设置失败。两次失败后旧安装记录均未改变。[0.6.77 的更新检查](https://github.com/Renly1994/xiaotang-daozai/blob/7df9a1db849df8ad086c5dd05014edc05b0cac18/spike/market_state.rs#L965-L1023)要求保留旧能力、设置键、类型和值，修正版同时保留 `notice` 和 `legacy-codex-notice`。

### 手工验收

1. 断开桥接，确认主插件显示宿主占位，助手仍能查看已共享账号的额度。只给助手授权唯一的 `CodexBridge.exe`，核对刷新不会自动启动程序。点击「开启桥接」后按需选择自启，再在主插件确认预填地址、查看连接状态。撤销授权后应停止显示相应原生快照或禁用启动按钮。
2. 只在助手授权读取原生任务。按 [README](README.md) 配置岛仔官方 Hooks，由用户在 Codex 核对并手动信任，插件不能替用户授权。启动本机任务，在助手查看状态和详情，点「回到 Codex」验证对应会话。撤销授权后不应保留原生任务或发起跳转。
3. 只在「Codex 助手」开启完成提醒和「在岛上常驻显示」。保留默认的弹窗关闭设置，完成任务后应出现带红点的 ChatGPT 图标，常驻区无完成文字，不弹通知。点击常驻区或助手首页「账号」旁的图标，应打开对应会话并消除红点，点击 × 只移除入口。再次完成应重新显示红点。旧点击不能清除新红点。
   无运行或待审批任务时，60 秒内连续未读的完成记录合并计数并指向最近完成的一项。超过 60 秒仍应能打开。撤销授权、移出会话后旧动作应失效。单独测试增强版时，其提示应在 60 秒后随刷新收起。
   保留旧提示并在同一会话启动下一轮。收起时应显示旋转的「Codex 运行中」，悬停助手页图标可查看上轮完成时间。若连续两次刷新之间已完成又续跑，不应补发旧弹窗。多会话并行时，单个会话完成不能覆盖其余任务的运行或待审批状态，点击展开页记录仍应打开对应的已完成会话。
4. 用合成样本依次降低剩余额度至 20%、10%、5%，再单独给运行任务上报剩余 10% 的上下文。每档应提示一次，相同档位持续刷新不重复触发。过期额度、旧用量和设置为 `0` 的对应阈值不触发新提示。用跨月时间验证倒计时、日历和统计页边界。
5. 主插件开启完成提醒。先读 22%，下一轮同时收到 19% 和一条完成事件。保持同一周期、读数新鲜、不追加完成事件。先显示完成提示，60 秒到期或点 × 时补一次「额度 ≤20%」，再过 60 秒同档不重发。等待期间降至 9% 时只补 10% 档，恢复至 22%、快照过期、周期结束或关闭预警则不补发。

## 原始发布包与本次修复

从 [v2.0.0 下载页](https://github.com/yexiaoiqu/xiaotang-daozai-plugins/releases/tag/codextask-v2.0.0) 获取需要的文件和 `SHA256SUMS.txt`，在下载目录核对摘要。可选的 `hooks-config.cjs` 单独下载，不在插件包内。两个桥接包根目录还分别包含 `CONTENTS.sha256`，可核对包内文件。

```powershell
$checked = 0
foreach ($line in (Get-Content -LiteralPath .\SHA256SUMS.txt)) {
    if ($line -notmatch '^([0-9a-f]{64})  ([a-z0-9][a-z0-9._-]+)$') { throw '摘要清单格式异常' }
    $expected = $Matches[1]
    $file = $Matches[2]
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { continue }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $expected) { throw "摘要不匹配 $file" }
    Write-Output "通过 $file"
    $checked++
}
if ($checked -eq 0) { throw '没有找到要验证的文件，请确认下载目录' }
```

确认输出列出了每个准备使用的文件。发布页的 `SOURCES.json` 对应[原始提交 3878469](https://github.com/yexiaoiqu/xiaotang-daozai-plugins/commit/3878469e8cc82cf088ccf8e715347030ca35b152)。四个原始 ZIP 内的脚本早于本次主插件的提醒和升级修复。以下检查分别核对原始脚本摘要和当前主插件使用的桥接代码。

需要精确比对同版源码时，在集市仓库根目录执行以下命令。使用 Python 3 读取四个 ZIP 的原始字节，无需解压或执行其中的程序。

```powershell
$bundle = Read-Host '请输入四个 ZIP 所在的目录'
@'
import hashlib, pathlib, sys, zipfile
base = pathlib.Path(sys.argv[1])
expected = 'b87e0dba95e7d973ecafd9947d8f65d14b499a01b7165248f07e65d3d0148482'
def bridge(script):
    s = script.replace(b'\r\n', b'\n')
    return (s[:s.index(b'function formatTokens(')],
            s[s.index(b'function uniqueTasks('):s.index(b'function completionNotice(')],
            s[s.index(b'function startBridge()'):])
current = pathlib.Path('plugins/yzq.codextask/main.js').read_bytes()
for name in ['yzq.codextask-2.0.0', 'yzq.codexstart-2.0.0',
             'Codex-Bridge-1.12.0-Windows-x64', 'Codex-Bridge-1.12.0-source']:
    entry = 'bridge/main.js' if name.startswith('Codex-Bridge-') else 'main.js'
    with zipfile.ZipFile(base / (name + '.zip')) as archive:
        source = archive.read(entry)
        if hashlib.sha256(source).hexdigest() != expected or bridge(source) != bridge(current):
            raise ValueError(name + ' mismatch')
print('Original packages and bridge code verified')
'@ | python - $bundle
```

桥接比对覆盖用量解析、会话去重和 `startBridge` 入口至文件末尾，统一换行符。摘要只用于核对文件一致性，不提供端口认证，也无法证明来源可信。

## 启动器

配套包的 `launcher-source` 包含 `CodexBridge.cs`、构建脚本和模拟测试。保持该目录与 `bridge` 同级，在配套包根目录执行测试。

```powershell
& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File .\launcher-source\test.ps1
```

测试检查 EXE 内嵌的 `setup.ps1`、`bridge.ps1`、`main.js` 和 `runtime\node.exe` 的 SHA-256，验证文件缺失或不匹配时拒绝启动。其他用例模拟首次配置、取消、失败重试、同名启动项保护、进程归属及版本核对，不启动真实桥接，不变更用户启动项。

如需重建，在安装 .NET SDK 8 的 Windows x64 上使用配套包副本执行 `& .\launcher-source\build.ps1`，再运行上述测试。重建会生成新的内嵌摘要和 EXE，详见配套包 `launcher-source\README.md`。
