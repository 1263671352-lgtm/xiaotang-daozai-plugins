# 积分到期看板 · 数据文件获取指南

「积分到期看板」是一个只读独立状态页：它只读取你手动授权的 `dashboard.json`，不采集账号数据、不领取积分、不创建定时任务，也不访问登录凭据。

打开路径：**设置 → 页面管理 → 插件页面 → 积分到期看板 → 打开**。详情页列出所有已知 Harness，每行依次显示「即将到期 / 当前剩余 / 近7日 / 最近到期」；余额统计不到时显示「无法获取」，没有即将到期时显示 0，不把不同平台的积分加总。点平台行会把对应官方地址复制到剪贴板。

该能力需要岛仔 **0.6.72 或更高版本**，仅 Windows 可用。

## 最快的上手方式

1. 在岛仔打开「设置 → 页面管理 → 插件页面 → 积分到期看板 → 打开」。
2. 用记事本新建一个 UTF-8 文本文件，复制下面的模板，把数字和日期改成你刚查到的内容。
3. 保存为 `%APPDATA%\credit-scope\dashboard.json`。如果 `credit-scope` 文件夹不存在，先新建它。
4. 回到插件状态页，点「授权数据源」→「选择并授权读取文件」，选中这个文件。

不会用 AI 也能完成：平台页能直接看到多少就填多少；没有逐批到期信息时，把 `expires` 填 `null`，不要把登录有效期当成积分到期日。

## JSON 模板

```json
{
  "discovered": [
    { "platform": "Trae" },
    { "platform": "Qoder CN" },
    { "platform": "WorkBuddy" },
    { "platform": "豆包" },
    { "platform": "MiniMax" }
  ],
  "report": {
    "today": "2026-11-29",
    "generated_at": "2026-11-29T08:00:00+08:00",
    "total_remaining": 16187,
    "platforms": [
      { "platform": "trae", "remaining": 3300, "nearest_expiry": "2026-11-30" },
      { "platform": "qoder", "remaining": 4200, "nearest_expiry": "2026-12-01" },
      { "platform": "workbuddy", "remaining": 3200, "nearest_expiry": null },
      { "platform": "doubao", "remaining": 5487, "nearest_expiry": "2026-11-29" },
      { "platform": "minimax", "remaining": 1000, "nearest_expiry": "2026-11-29" }
    ],
    "batches": [
      { "platform": "trae", "amount": 100, "expires": "2026-11-30" },
      { "platform": "doubao", "amount": 500, "expires": "2026-11-29" },
      { "platform": "minimax", "amount": 1000, "expires": "2026-11-29" }
    ]
  }
}
```

字段规则：

- `platforms` 只放这次成功查到数字余额的平台；`remaining` 填剩余积分。
- `batches` 填逐批积分；`expires` 用 `YYYY-MM-DD`。平台没有逐批到期概念时填 `null`。
- `nearest_expiry` 是最近到期日；不知道就填 `null`。
- `discovered` 列出你尝试过的平台名，用于区分「本次未取到」和「无数字额度体系」。
- 日期格式固定为 `YYYY-MM-DD`，文件必须是 UTF-8，总大小不超过 128KB。

## 需要 AI 帮忙整理时，复制这段话

> 请只根据我提供的手动记录或平台官方导出文件，把数据整理成下面这个 JSON 格式，保存为 UTF-8 文件。不要扫描本机客户端，不要查找或读取任何登录凭据，不要调用私有接口，也不要创建定时任务。缺少的数字或日期请留空并告诉我，不要猜。

然后把上面的 JSON 模板和手动填写的数据一起发给它。AI 只做格式整理，不需要账号或令牌。

## 官方页面地址

点详情页中对应平台行即可复制：

| 平台 | 复制内容 |
|---|---|
| Trae | https://www.trae.cn/ |
| Qoder CN | https://qoder.cn/account/usage |
| WorkBuddy | https://www.workbuddy.ai/ |
| 豆包 | https://www.doubao.com/chat/ |
| MiniMax | https://agent.minimax.cn/ |

## 常见问题

- **状态页显示「待授权文件」**：还没有授权 `dashboard.json`，按上面第 4 步操作。
- **某平台显示「当前剩余 无法获取」**：这次没有拿到该平台的数字余额；去官方页面查看后补进 JSON。
- **某平台显示「无数字额度体系」**：该平台不按积分计数，属正常；当前剩余同样显示「无法获取」。
- **状态页显示「看板已过期」**：文件超过一天没更新，或日期已经跨天；重新填写 `today`、`generated_at` 和读数即可。
- **点平台行没有复制**：请升级到岛仔 0.6.72 或更高版本；该能力目前仅 Windows 可用。
