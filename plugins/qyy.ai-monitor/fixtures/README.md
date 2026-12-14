# DeepSeek Harness 任务监控 · 桥接 1.7.0

给「DeepSeek Harness 任务监控」岛仔插件提供数据的本机桥接器。

**不需要安装 Node.js** —— 运行时已经打包在 `runtime\node.exe` 里。

## 怎么用（三步）

1. **完整解压**这个压缩包到一个固定文件夹（不要直接在压缩包里双击）。
2. **双击 `setup-bridge.cmd`**。首次会问一句是否开机自启：`Y` 开启，`N` 或直接回车不开启。之后它会启动桥接，并复制要授权的文件路径到剪贴板。
3. **回到岛仔**：「设置 → 插件 → 已安装 → DeepSeek Harness 任务监控 → 授权数据源」，选中它给出的那个 `progress.json`。

授权后 60 秒内，状态页就会显示出任务。

## 日常操作

| 想做什么 | 双击 |
| --- | --- |
| 启动（首次已配置过） | `setup-bridge.cmd` 或 `start-bridge.cmd` |
| 停止 | `stop-bridge.cmd` |
| 开启登录自启 | `enable-startup.cmd` |
| 关闭登录自启 | `disable-startup.cmd` |

移动或删除这个文件夹之前，先运行 `disable-startup.cmd`，否则登录时会找不到程序。

## 桥接器做什么

读 `%USERPROFILE%\.dsh\sessions` 下的会话文件（zstd 压缩的 JSONL），解析出每个任务的开始/结束、阶段、token、速度，写成本目录的 `progress.json`。每 2 秒刷新一次。

- **不联网**：只读本机文件。
- **不监听端口**：插件直接读 `progress.json`（`source.read: "file"`），没有 HTTP 服务，也不存在「授权地址」。
- **不写本机路径**：`progress.json` 里不含完整项目路径、机器名或绝对路径；标题遇到路径时只保留末级目录名。快照路径只打印在 `bridge.log` 里。

## 文件清单

```
setup-bridge.cmd   首次配置入口（双击）
start-bridge.cmd   同 setup-bridge.cmd
stop-bridge.cmd    停止桥接
enable-startup.cmd 开启登录自启
disable-startup.cmd 关闭登录自启
setup.ps1          配置逻辑（被上面的 cmd 调用）
bridge.ps1         启停与自启逻辑
main.js            桥接本体
runtime/node.exe   Node.js 24.19.0 运行时（含 LICENSE.txt）
progress.json      桥接生成的数据（首次启动后出现）
bridge.log         运行日志
```

`SOURCES.json` 给出每个文件的 SHA-256 和对应的 Git 提交，可用 `SHA256SUMS.txt` 核对压缩包。

## 出问题怎么办

| 现象 | 做法 |
| --- | --- |
| 提示「请先把压缩包完整解压」 | 在压缩包里直接双击了，或者解压时漏了 `runtime` 文件夹 |
| 提示「桥接没有在 6 秒内启动」 | 看同目录 `bridge.log` 最后几行 |
| 岛仔显示「数据源暂不可用」 | 桥接被关了，双击 `setup-bridge.cmd` 重新启动 |
| 岛仔显示「等待接入」 | 还没授权，回到插件详情点「授权数据源」 |
| 移动文件夹后岛仔读不到 | 重新授权一次新的 `progress.json` 路径 |

## 许可

桥接脚本与插件本体同为 MIT（见 `LICENSE`）。`runtime/node.exe` 是 Node.js 官方构建，遵循 `runtime/LICENSE.txt` 里的条款。
