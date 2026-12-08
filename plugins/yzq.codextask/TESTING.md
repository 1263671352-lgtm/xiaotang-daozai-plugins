# 合成回归与来源核对

从仓库根目录运行（需 Node.js）：

```text
node plugins/yzq.codextask/fixtures/test-bridge.cjs
```

此测试以虚拟文件系统执行真正的桥接实现：不读取 CODEX_HOME、不打开真实日志、不监听端口、不创建子进程。32 份虚拟 64 MiB 日志模拟 2 GiB 总量，但仅生成各轮预算内的数据块。拦截 readSync，独立累计实际读取请求，与健康接口公布的统计交叉核对。首次读取、增量及连续多轮都验证单文件 ≤ 2 MiB、整轮 ≤ 8 MiB，后续轮次会处理此前延后的文件。

其他覆盖：正常完整日志的本轮差值、超过预算后的未知值、无起点、可靠新起点恢复、64 KiB 超长行、损坏 JSON、分段 UTF-8、4096 项目录枚举上限。隐私场景在合成 user_message、response_item、工具参数及计划说明中放入不同标记，检查 /codex 和 /health 均不包含这些标记或完整项目路径，并核对任务输出键集合。

测试也明确验证：无 Origin 的本机客户端仍可以读取 /codex，Origin 检查不是本机程序隔离。

## 发布包一致性

从配套 1.10.0 发布页取得两份 ZIP、SHA256SUMS.txt 和 SOURCES.json，先核对下载文件 SHA-256。将两份 ZIP 解压到不同的空目录，确认各自 bridge/main.js 的 SHA-256 等于 README 及 SOURCES.json 中的源文件摘要。用 Git 对象核对时可执行：

```python
import hashlib, json, subprocess
source = json.load(open('SOURCES.json', encoding='utf-8'))
raw = subprocess.check_output(['git', 'show', source['commit'] + ':' + source['path']])
assert hashlib.sha256(raw).hexdigest() == source['sha256']
```

注意直接对 Git 对象取字节，避免 Windows 工作区自动转换行尾。发布时也按此方式检查，再比较两个 ZIP 内的原始字节。桥接运行时只读来源另经 README 列举；测试文件和本说明是开发文件，不进入岛仔插件安装 ZIP。

## 原版宿主

对 plugins/yzq.codextask/plugin.json 运行官方原版岛仔 --plugin-test，并使用合成来源验证未授权、运行中、完成、离线/恢复和桥接指引。默认不输出旧测试宿主专用通知字段。通知增强不作为本次修复或合并条件。
