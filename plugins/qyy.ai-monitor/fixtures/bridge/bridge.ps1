# 桥接启停与开机自启。
#
# setup.ps1 负责「首次配置 + 启动一次」；本脚本负责后续动作
# （Start / Stop / EnableStartup / DisableStartup）。
#
# 注意：本桥接器【不监听任何端口】。插件读的是它生成的
# progress.json（source.read: "file"），所以不存在「授权地址」，
# 要交给用户的是那个文件的完整路径。
param(
    [ValidateSet('Start', 'Stop', 'EnableStartup', 'DisableStartup')]
    [string]$Mode = 'Start'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$here = $PSScriptRoot
$runtime = Join-Path $here 'runtime\node.exe'
$entry = Join-Path $here 'main.js'
$outFile = Join-Path $here 'progress.json'

# 开机自启用【启动文件夹里的快捷方式】，不用计划任务：
# 计划任务要管理员权限，用户也很难自己关掉。快捷方式在 shell:startup 里
# 看得见、删掉也一目了然。
$startupDir = [Environment]::GetFolderPath('Startup')
$linkFile = Join-Path $startupDir 'Daozai Agent Progress Bridge.lnk'

function Get-BridgePid {
    $pidFile = Join-Path $here 'bridge.pid'
    if (-not (Test-Path -LiteralPath $pidFile)) { return $null }
    try {
        $record = Get-Content -LiteralPath $pidFile -Raw | ConvertFrom-Json
        $value = [int]$record.pid
        if ($value -le 0) { return $null }
        # 确认这个 PID 还活着
        $null = Get-Process -Id $value -ErrorAction Stop
        return $value
    } catch {
        return $null
    }
}

function Show-AuthPath {
    Write-Host ''
    Write-Host '要授权的文件：'
    Write-Host "  $outFile"
    try {
        Set-Clipboard -Value $outFile -ErrorAction Stop
        Write-Host '（已复制到剪贴板。在岛仔的选择文件窗口里按 Ctrl+V 可直接粘贴。）'
    } catch {
        Write-Host '（剪贴板不可用，请手动记下上面的路径）'
    }
}

function Invoke-Start {
    if (-not (Test-Path -LiteralPath $runtime -PathType Leaf)) {
        throw '缺少 runtime\node.exe，请重新完整解压桥接包。'
    }
    if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
        throw '缺少 main.js，请重新完整解压桥接包。'
    }

    $running = Get-BridgePid
    if ($running) {
        Write-Host "桥接已在运行（PID $running）。"
        Show-AuthPath
        return
    }

    # 用 wscript 中转隐藏启动（Run 第二个参数 0）。
    # 若用 Start-Process 直接起 node，node 会挂在调用者进程树下，
    # 调用者一退出可能把它带走。
    $vbs = Join-Path $here 'launch.vbs'
    if (-not (Test-Path -LiteralPath $vbs)) {
        $lines = @(
            'Option Explicit',
            'Dim fso, sh, here',
            'Set fso = CreateObject("Scripting.FileSystemObject")',
            'Set sh  = CreateObject("WScript.Shell")',
            'here = fso.GetParentFolderName(WScript.ScriptFullName)',
            'sh.CurrentDirectory = here',
            'sh.Run """" & here & "\runtime\node.exe"" ""main.js""", 0, False'
        )
        Set-Content -LiteralPath $vbs -Value $lines -Encoding ASCII
    }

    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\wscript.exe') `
        -ArgumentList @('"' + $vbs + '"') -WindowStyle Hidden

    # 等它写出 bridge.pid，确认真的起来了
    $started = $false
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        if (Get-BridgePid) { $started = $true; break }
    }
    if (-not $started) {
        throw '桥接没有在 6 秒内启动。请查看同目录的 bridge.log。'
    }

    # 再等 progress.json 真的出现，否则用户去授权会找不到文件
    for ($i = 0; $i -lt 20; $i++) {
        if (Test-Path -LiteralPath $outFile) { break }
        Start-Sleep -Milliseconds 300
    }

    Write-Host "桥接已启动（PID $(Get-BridgePid)）。"
    Show-AuthPath
}

function Invoke-Stop {
    $running = Get-BridgePid
    if (-not $running) {
        Write-Host '桥接当前没有在运行。'
        return
    }
    # 停止不杀进程：写一个 stop.request，桥接在下一轮自查时自行收尾退出。
    # 这样 PID 被系统回收复用时也不可能误停别的程序。
    $stopFile = Join-Path $here 'stop.request'
    $stamp = [int64]([DateTimeOffset]::Now.ToUnixTimeMilliseconds())
    '{"requestedAt":' + $stamp + '}' | Set-Content -LiteralPath $stopFile -Encoding UTF8

    Write-Host "已发送停止请求，等待 PID $running 自行退出…"
    for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Milliseconds 200
        try {
            $null = Get-Process -Id $running -ErrorAction Stop
        } catch {
            Write-Host '桥接已停止。'
            return
        }
    }
    Write-Host '桥接在 5 秒内没有退出。请看同目录 bridge.log，或手动关闭该进程。'
}

function Enable-Startup {
    if (-not (Test-Path -LiteralPath $runtime -PathType Leaf)) {
        throw '缺少 runtime\node.exe，请重新完整解压桥接包。'
    }
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($linkFile)
    $link.TargetPath = $runtime
    $link.Arguments = '"' + $entry + '"'
    $link.WorkingDirectory = $here
    $link.WindowStyle = 7          # 最小化启动，不打扰
    $link.Description = 'DeepSeek Harness 任务监控桥接器'
    $link.Save()
    Write-Host '已开启：登录 Windows 时自动启动桥接。'
    Write-Host "启动项位置：$linkFile"
}

function Disable-Startup {
    if (Test-Path -LiteralPath $linkFile) {
        Remove-Item -LiteralPath $linkFile -Force
        Write-Host '已关闭登录自启。'
    } else {
        Write-Host '登录自启原本就没开启。'
    }
}

switch ($Mode) {
    'Start' { Invoke-Start }
    'Stop' { Invoke-Stop }
    'EnableStartup' { Enable-Startup }
    'DisableStartup' { Disable-Startup }
}
