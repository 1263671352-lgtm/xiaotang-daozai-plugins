# 桥接一键配置：首次运行问一次「登录自启」，之后直接启动。
#
# 用户只需要双击 setup-bridge.cmd，不需要开命令行，也不需要自己装 Node.js
# （runtime\node.exe 已放在包里）。
#
# 本桥接器不监听端口，插件读的是它生成的 progress.json（source.read: "file"），
# 所以最后交给用户的是那个文件的完整路径，不是一个网址。
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$here = $PSScriptRoot
$bridgeScript = Join-Path $here 'bridge.ps1'
$runtime = Join-Path $here 'runtime\node.exe'
$entry = Join-Path $here 'main.js'
$outFile = Join-Path $here 'progress.json'
$stateDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'DaozaiAgentProgressBridge'
$shellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$choiceFile = Join-Path $stateDir 'setup.json'

function Invoke-BridgeMode([string]$Mode) {
    & $shellExe -NoProfile -ExecutionPolicy Bypass -File $bridgeScript -Mode $Mode
    if ($LASTEXITCODE -ne 0) { throw "桥接操作失败：$Mode。请查看上面的错误提示后重试。" }
}

function Invoke-BridgeSetup {
    # 先确认包是完整解压的。这几种缺失最常见（在压缩包里直接双击也算）
    if (-not (Test-Path -LiteralPath $bridgeScript -PathType Leaf) -or
        -not (Test-Path -LiteralPath $runtime -PathType Leaf) -or
        -not (Test-Path -LiteralPath $entry -PathType Leaf)) {
        throw '请先把压缩包完整解压到一个固定文件夹，再双击里面的 setup-bridge.cmd。'
    }

    # 记住上次选择，第二次运行不再问
    $configured = $false
    if (Test-Path -LiteralPath $choiceFile) {
        try {
            $saved = Get-Content -LiteralPath $choiceFile -Raw | ConvertFrom-Json
            $configured = ($saved.schema -eq 1) -and
                          ($saved.bridgeScript -eq $bridgeScript) -and
                          ($saved.loginStartup -is [bool])
        } catch {
            $configured = $false
        }
    }

    $loginStartup = $false
    if (-not $configured) {
        Write-Host ''
        Write-Host '════════════════════════════════════════'
        Write-Host ' DeepSeek Harness 任务监控 · 桥接配置'
        Write-Host '════════════════════════════════════════'
        Write-Host ' 桥接只在本机读取 DSH 会话文件，生成 progress.json。'
        Write-Host ' 不联网，无需管理员权限。'
        Write-Host ''
        do {
            $answer = (Read-Host '是否在登录 Windows 时自动启动桥接？Y=开启，N=不开启（回车 = 不开启）').Trim().ToUpperInvariant()
        } while ($answer -notin @('Y', 'N', ''))
        $loginStartup = ($answer -eq 'Y')
    }

    # 先启动，确认能起来，再决定是否设自启
    # （起不来就不要留下一个开机就跑的坏配置）
    Invoke-BridgeMode 'Start'

    if (-not $configured) {
        if ($loginStartup) { Invoke-BridgeMode 'EnableStartup' }
        else { Invoke-BridgeMode 'DisableStartup' }

        New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
        @{
            schema       = 1
            bridgeScript = $bridgeScript
            loginStartup = $loginStartup
        } | ConvertTo-Json | Set-Content -LiteralPath $choiceFile -Encoding UTF8

        if ($loginStartup) {
            Write-Host '配置完成：已开启登录自启。'
        } else {
            Write-Host '配置完成：未开启登录自启，下次需要时再双击本文件。'
        }
    } else {
        Write-Host '沿用上次的配置，未再询问登录自启。'
        Write-Host '要改登录自启，运行 enable-startup.cmd 或 disable-startup.cmd。'
    }

    Write-Host ''
    Write-Host '──────────────── 下一步 ────────────────'
    Write-Host '回到岛仔：「设置 → 插件 → 已安装 → DeepSeek Harness 任务监控」'
    Write-Host '→「授权数据源」→ 选择并授权读取文件 → 选这个文件：'
    Write-Host ''
    Write-Host "  $outFile"
    Write-Host ''
    Write-Host '（路径已复制到剪贴板，在选择文件的窗口里按 Ctrl+V 可直接粘贴）'
    Write-Host ''
    Write-Host '停止桥接：双击 stop-bridge.cmd'
    Write-Host '移动或删除这个文件夹前，请先运行 disable-startup.cmd 关掉登录自启。'
}

if ($MyInvocation.InvocationName -ne '.') {
    try {
        Invoke-BridgeSetup
    } catch {
        Write-Host ''
        Write-Host '出错了：' -ForegroundColor Red
        Write-Host $_.Exception.Message -ForegroundColor Red
        Write-Host ''
        Write-Host '常见原因：'
        Write-Host '  · 没有完整解压，直接在压缩包里双击了'
        Write-Host '  · 解压时漏掉了 runtime 文件夹'
        Write-Host "  · 桥接启动失败，详情见 $here\bridge.log"
        exit 1
    }
}
