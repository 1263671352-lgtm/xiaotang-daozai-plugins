# 快捷网址 · 校验记录

## 环境

- 岛仔 v0.6.70（Windows x64）
- 校验时间：2026-11-27（2026-11-30 复跑复核），脚本刷新用时 15–23 ms（多次采样；宿主限时 30 ms）
- 模拟输入固定在北京时间（UTC+08:00），与宿主的 `today` 一致

## 静态校验

```powershell
$island = '<你的目录>\daozai.exe'
$manifest = (Resolve-Path .\plugin.json).Path
& $island --plugin-test $manifest | Out-Host
& $island --plugin-test $manifest --input (Resolve-Path .\fixtures\selected.json).Path | Out-Host
node .\fixtures\test.mjs $island
$LASTEXITCODE
```

`--plugin-test` 默认以清单里的演示站点试跑，返回码 `0`，能力自检 `status.page`、`status.canvas`、`action` 标「实验」，`settings`、`timer`、`storage` 标「可用」。

`fixtures/test.mjs` 逐份比对八种模拟输入，并把脚本结果与 `--plugin-test` 的宿主输出做一致性检查。只传 `node .\fixtures\test.mjs` 时运行 JavaScript 验证，不调用宿主。

## 模拟输入

| 模拟输入 | 预期结果 |
| --- | --- |
| `default` | 两个演示站点，未选中，页脚「2 / 2 个可用」 |
| `selected` | B 站为选中态，卡片热区为 `open: https://www.bilibili.com` |
| `switches-partial` | 关掉知乎和百度后，知乎卡片退回复制，页脚「2 / 4 个能直接打开」 |
| `switches-off` | 四个开关全关，卡片全部复制，页脚「0 / 2 个能直接打开」 |
| `outside` | 名单外的少数派选中后卡片为复制 |
| `mixed` | 一个坏网址标红且没有复制，摘要提示「1 个网址待修」 |
| `empty` | 站点为空时提示去设置里添加，画布显示「还没有站点」 |
| `full` | 八个站点全部列出，各字段不超上限 |

## 手动试装

安装并启用后打开状态页：点站点行检查卡片是否切换为该站点，再点一次检查是否取消。到设置里关掉「知乎可一键打开」，回到状态页确认知乎卡片变成复制、页脚计数下降。修改源码后用「保留数据」卸载并从同一路径重装，核对站点列表和选中状态仍在。
