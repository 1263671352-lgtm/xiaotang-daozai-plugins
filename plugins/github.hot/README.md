# GitHub 热榜 · 岛仔插件

在岛仔的「状态详情」页里看 GitHub 上最热门的开源项目：总榜看全站 star 最高的仓库，新星榜看 2026 年新建、涨得最快的项目。点任意一行直接在浏览器打开仓库。

- 插件 ID：`github.hot`
- 版本：1.0.1（api: 1 / runtime: js / owner: status）
- 作者：sujian159

## 功能

- **总榜**：全站 star 前 12 的仓库（`stars:>30000`，按 star 降序）。
- **新星榜**：2026-06-01 之后创建、star>200 的仓库按 star 降序（`created:>2026-06-01`）。
- 每行显示排名、`owner/repo`、语言 + 一句简介、star 数；第一名用 GitHub 绿标出来。
- 岛上常驻位显示第一名仓库名（可在设置里关掉）。
- 每 30 分钟自动刷新；取数失败时回退到上一次的缓存，并在底注里写明缓存时间，不会突然变空。

## 数据来源与权限

插件本身不发请求，两路数据都由宿主的「授权数据源」机制读取，域名只用到 `api.github.com` 和跳转用的 `github.com`：

```
https://api.github.com/search/repositories?q=stars:%3E30000&sort=stars&order=desc&per_page=12
https://api.github.com/search/repositories?q=stars:%3E200+created:%3E2026-06-01&sort=stars&order=desc&per_page=12
```

- 不读任何私有数据，不需要令牌，也不读你的 GitHub 账号。
- 未登录的 GitHub Search API 限流约每分钟 10 次、每小时 60 次；插件按 30 分钟一轮取数，远低于上限。真被限流时底注会显示缓存时间，下一轮自动恢复。
- **新星榜的时间窗口固定在清单里**（2026-06-01）。窗口需要往后推时，改 `plugin.json` 里 `fresh` 来源的 `created:%3E...` 日期并把版本号往上提（例如 `1.0.1` → `1.0.2`）即可。

## 设置项

| 设置 | 说明 | 默认 |
| --- | --- | --- |
| 默认榜单 | 总榜 / 新星榜 | 总榜 |
| 列表显示条数 | 3 到 7 条（画布高度按条数自适应） | 7 |
| 在岛上常驻显示第一名 | 关闭后岛上不显示常驻位 | 开 |

详情页顶部的「总榜 / 新星」两个小标签也能直接切换，切换结果会记住。

## 安装与试装

1. 打开「设置 → 插件 → 已安装 → 开发者工具」。
2. 点「安装本地插件…」，选择本目录下的 `plugin.json`。
3. 回到「已安装」启用「GitHub 热榜」。
4. 插件详情里点「授权数据源」，选 HTTPS，域名 `api.github.com`（宿主会让你确认，这一步不做插件只会显示「请授权数据源」）。
5. 在「设置 → 页面管理 → 状态详情」里勾上「GitHub 热榜」，岛上翻页即可看到榜单。

同 ID 升级要先把旧版「卸载（保留数据）」再「安装本地插件…」选一次 `plugin.json`，否则宿主会沿用已装的那份源码；重装后设置与缓存都还在。

## 校验结果

命令行校验（`daozai.exe --plugin-test`），四个用例返回码均为 `0`：

| 用例 | 输入 | 结果 |
| --- | --- | --- |
| 未授权 | 默认空输入 | `idle`，提示去授权数据源 |
| 正常总榜 | `mock.json`（真实 Search API 返回，7 条） | `succeeded`，#1 `codecrafters-io/build-your-own-x ★56.8万` |
| 新星榜 | `mock_fresh.json` | `succeeded`，标签「GitHub 新星榜」 |
| 取数失败 + 有缓存 | `mock_stale.json` | `succeeded`，底注「显示 01:01 的缓存」，列表按 star 重排 |
| 返回不是 JSON | `mock_bad.json` | `offline`，底注「接口返回的内容不是 JSON…」 |

```
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json --input <本目录>\mock.json
```

## 文件

```
github.hot/
├── plugin.json      清单（两个 HTTPS 来源、设置项、状态页布局）
├── main.js          海报入口：refresh / action
├── cover.png        960×540，217 KiB
├── LICENSE          MIT
└── README.md
```

上面四个 mock 用例只留在作者本地，不随插件提交。

## 许可

MIT，见 `LICENSE`。数据来自 GitHub，界面上已标注来源。