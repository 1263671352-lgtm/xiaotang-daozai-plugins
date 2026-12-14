# 桥接包与仓库源码的一致性

本插件的桥接以 Windows x64 压缩包分发，仓库里不宜放入 92 MB 的 `node.exe`，因此 `fixtures/` 只保存**脚本部分**；运行时取自 Node.js 官方构建。

## 仓库里的位置

```
fixtures/                      桥接包的完整内容（除 runtime/node.exe）
├── README.md                  压缩包内的说明文件
├── SOURCES.json               每个文件的 SHA-256 与来源
├── SHA256SUMS.txt             压缩包内文件的校验和
└── bridge/
    ├── main.js                桥接本体
    ├── setup.ps1              一键配置
    ├── bridge.ps1             启停与登录自启
    ├── setup-bridge.cmd       双击入口
    ├── start-bridge.cmd
    ├── stop-bridge.cmd
    ├── enable-startup.cmd
    ├── disable-startup.cmd
    ├── LICENSE                MIT
    └── runtime/LICENSE.txt    Node.js 官方许可
```

`fixtures/` 与 `TESTING.md` 由投稿校验识别为开发文件，不打进发布的 ZIP（见 `scripts/submission.py` 的 `is_dev_file`）。

## 怎么核对

下表用的就是本 PR 的提交，可直接替换 `$commit` 后把 `fixtures/` 下的文件与压缩包内同名文件逐字节比对：

```powershell
$commit = '<COMMIT>'
$base = "https://raw.githubusercontent.com/QIYU-PLUS/xiaotang-daozai-plugins/$commit/plugins/qyy.ai-monitor/fixtures"

# 逐个下载后算 SHA-256，与 SOURCES.json 里的值比对
Get-Content "$PWD\SOURCES.json" | ConvertFrom-Json | ForEach-Object {
    $_.files.PSObject.Properties | ForEach-Object {
        $name = $_.Name            # 例如 bridge/bridge.ps1
        $want = $_.Value
        $got  = (Get-FileHash -Algorithm SHA256 "$PWD\$name").Hash.ToLower()
        "{0}  {1}" -f $(if ($want -eq $got) { 'OK  ' } else { 'FAIL' }), $name
    }
}
```

## node.exe 的来源

压缩包内 `bridge/runtime/node.exe` 是 Node.js 官方 v24.19.0 Windows x64 构建的**原样副本**，未做任何修改：

| 项 | 值 |
| --- | --- |
| 版本 | v24.19.0 |
| 大小 | 92,825,416 字节 |
| SHA-256 | `3602f2bb1a10f2cbab4c36886218a33c1ab3db87290e73b033c46c77147d0237` |
| 官方下载 | https://nodejs.org/dist/v24.19.0/node-v24.19.0-win-x64.zip |
| 官方校验 | https://nodejs.org/dist/v24.19.0/SHASUMS256.txt |
| 许可 | `bridge/runtime/LICENSE.txt`（随包分发） |

对照方式：从上面的官方 zip 取出 `node.exe`，算 SHA-256，应与上表一致，也与 `fixtures/SOURCES.json` 里 `files["bridge/runtime/node.exe"]` 的值一致。

## 为什么需要这个运行时

DeepSeek Harness 的会话文件是 **zstd 压缩**的 JSONL，解压依赖 Node 内置的 `zlib.zstdDecompressSync`（Node 22.15 起才有）。没有这个接口时桥接会明确报错退出，不会静默读不到内容。带上运行时是为了让用户不必自己安装和升级 Node.js。

## 与 Release 的对应

| 项 | 值 |
| --- | --- |
| Release 标签 | `agent-progress-bridge-1.7.0` |
| 资产 | `AgentProgress-Bridge-1.7.0-Windows-x64.zip` |
| 资产大小 | 34,719,809 字节 |
| 资产 SHA-256 | `63fd8ce06e9c80df0473e2a2bbd0dabad6f86267d8dc3d5fe02dd112611bc61f` |

Release 标签指向的是**本次投稿 PR 的提交**，因此标签下的 `plugins/qyy.ai-monitor/fixtures/` 就是压缩包脚本内容的准确来源；资产本身由本 PR 合入后再打，脚本部分与 `fixtures/` 逐字节一致。

## 复现打包

```powershell
# 在解压后的目录里重建压缩包（内容应与 Release 资产一致）
Compress-Archive -Path 'bridge','README.md','SOURCES.json','SHA256SUMS.txt' `
                 -DestinationPath 'AgentProgress-Bridge-1.7.0-Windows-x64.zip' -Force
Get-FileHash -Algorithm SHA256 'AgentProgress-Bridge-1.7.0-Windows-x64.zip'
```

压缩用的是 Windows 自带的 `Compress-Archive`，没有额外工具依赖。
