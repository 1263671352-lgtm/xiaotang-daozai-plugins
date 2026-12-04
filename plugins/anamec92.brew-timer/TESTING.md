# 冲泡计时验收

在本插件目录运行下列命令。把 `$exe` 换成支持独立状态页、画布和岛上常驻的作者测试版岛仔路径（本插件按 0.6.74 作者测试版验收）。岛仔 0.6.74 对裸相对清单路径有限制，先解析成绝对路径再传给 `--plugin-test`。

```powershell
$exe = 'D:/你的目录/daozai.exe'
$manifest = (Resolve-Path .\plugin.json).Path
& $exe --plugin-test $manifest | Out-Host
$LASTEXITCODE

& $exe --plugin-test $manifest --input (Resolve-Path .\fixtures\running.json).Path | Out-Host
& $exe --plugin-test $manifest --input (Resolve-Path .\fixtures\expired.json).Path | Out-Host
```

默认设置下 `--plugin-test` 应输出「anamec92.brew-timer v1.0.0 校验通过」，并显示 `refresh` 返回值。部分能力在 0.6.74 中标为实验：`status.page`、`status.canvas`、`action`、`island.pinned`。

| 模拟输入 | 预期结果 |
| --- | --- |
| `fixtures/idle.json` | 空闲：`龙井 · 待开始`，只有一个「开始」动作，没有计时绑定 |
| `fixtures/running.json` | 计时中：`龙井 · 第3泡 计时中`，已泡约 01:35，画布绑定 `start_at=1796281105`，历史第2泡 00:51、第1泡 00:42 |
| `fixtures/expired.json` | 上次计时超过 6 小时：自动结束、提示「上次计时超过 6 小时，已自动结束。」，保留已记录的 1 泡 |
| `fixtures/new-date.json` | 设置日期改为 2026-12-03，旧数据日期为 2026-12-02：重新开始，不保留旧记录 |
| `fixtures/many.json` | 已记 12 泡、当前第 13 泡计时中：右侧列出最近 4 泡用时 |

## 手动试装

1. 打开岛仔作者测试版，进入「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」，选择本目录的 `plugin.json`。
2. 回到「已安装」打开「冲泡计时」开关。进入「设置 → 页面管理 → 状态详情」，打开「冲泡计时」页。
3. 点插件下方的设置入口，填写「饮品名称」和「冲泡日期」；需要收起态显示时打开「在岛上常驻显示」。
4. 展开岛仔翻到「冲泡计时」：点计时卡或「开始」，读数每秒递增；点「下一泡」记录本泡并开始下一泡；点「结束」只收本泡；空闲时点「重置」清空当前日期记录。
5. 修改 `main.js` 后保存，在开发者工具勾选「监视文件变化」可自动重载；脚本日志在「脚本日志」查看。选择「保留数据」卸载后从同一 `plugin.json` 重装，核对设置和记录仍在。
