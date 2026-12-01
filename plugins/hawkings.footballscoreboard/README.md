# 足球比分牌

## 用途

在「状态」页查看关注球队的实时比分和下一场比赛。没有进行中的比赛时，显示下一场时间、对手、联赛/杯赛阶段与轮次；有直播时显示比分和比赛进程。联赛名与阶段文字固定在「VS」上方，开赛时间或比赛状态紧贴「VS」/比分下方，首页不再显示顶部绿色竖线和比赛日期。

设置页的日期项用来定一个比赛提醒日。到当天 8:00 之后的第一次刷新（状态页或常驻条触发）会推送一条通知，列出关注球队当天还没开赛的比赛与开球时间，最多 3 场，多出的写「另有 N 场」；同一天只推一次，日期不是当天、或当天没有关注球队的比赛时都不推送，深夜到 8:00 前也不推。这个字段沿用 1.2.5 的日期项，保持升级兼容，不做赛程翻页。日期旁边有两个开关：「每天提醒」打开后不用设日期，每天 8:00 后的第一次刷新都会提醒当天的关注球队赛程，日期只设成某一天时就是一次性的当天提醒；两者都关、或日期不是当天时不会推送。「比分通知」控制关注球队的进球和完场两条比分提醒，默认打开，老用户升级后沿用原来的推送；关掉后进球和完场都不再推送，队列里还没弹出去的进球、完场提醒也会一并清掉，只保留独立的赛程提醒。

当天提醒的覆盖范围：三路 ESPN 记分板（综合、中超、法甲）中关注球队当天的比赛，以及插件内置赛程里当天的比赛；两处去重合并后按开球时间排序。所以即使是内置赛程里没有的当天比赛（例如杯赛对上不在内置名单的对手），只要 ESPN 当天的记分板返回了这场，也会出现在提醒里。状态页的「下一场」仍按内置赛程取，避免每次刷新都多解析一批未开赛赛事、拖慢刷新。

首次打开点「点岛选球队」，按联赛点选队徽，可跨联赛多选，最多 6 支。岛上常驻条只显示两队队徽和比分。选球队页中，当前联赛和已选球队使用浅绿底色高亮，方便快速看出已点了哪些球队。

## 启用

安装后在「设置 → 插件 → 已安装」启用。停用或卸载后，状态页和常驻条不再显示比分；重新启用会沿用之前保存的关注球队。

需要联网获取比分。支持英超、西甲、意甲、德甲、法甲、中超，并额外读取欧冠；中超暂时没有未来赛程时，页面显示「下一场待公布」。

## 来源与范围

比分与赛程来自 ESPN 公开接口 `site.api.espn.com`，每 60 秒刷新一次。比分接口按小分片请求：主记分板（ESPN 按联赛优先级排序）最多 17 场，中超 8 场、法甲 10 场；刷新时只解析关注球队所在的直播事件，关注多支球队时最多同屏 3 场直播，没有关注球队的响应直接跳过，避免单次响应过大导致刷新超时。主记分板覆盖排在前面的联赛（英超、西甲、德甲、意甲），欧冠比赛日会由欧冠占满；法甲、中超各用一路独立分片补齐。插件只读取公开比赛数据，不收集账号或其他个人数据。只有在接口异常时才短时使用最近一次成功取到的比分，并在页面上标明「比分缓存」；超过 20 分钟或无法确认来源的数据会直接撤下，不会继续标成直播。

赛程显示某支关注球队的比赛已经开球、但实时分片里没有这场时（例如法甲比赛不在主记分板的前 17 场里），首页不会退回显示「下一场」：这场会按「进行中」列出，比分留空并提示「比分暂未取到，稍后自动重试」，刷新间隔同时从 5 分钟缩短到 1 分钟，等数据能用时自动补上比分。

首页主卡规则：比赛进行中时，比分下方的位置不再显示球场名，改为一列纵向排列的本场进球（进球队员英文名 + 分钟，一行一个，进球多时自动压缩行距与字号（最多列出 10 个），保证整场进球全部可见、不用滚动）；完场的比赛同样列出本场进球，不再显示「本场已结束 · 稍后自动切到下一场」；有直播时主卡显示正在进行的比赛，下面最多再列 3 行（优先其它正在进行的比赛，其次关注球队的下一场）；正在踢的球队，以及刚结束还在保留期内的球队，不会再被列进「下一场」。比赛结束后主卡继续显示最终比分和「完场」，保留 1 小时后自动切到下一场，这段时间里也不会把该队的下一场放进列表；如果主卡显示的是另一场直播，这场的「完场」比分同样会留在下面的列表里，保留一小时。完场事件只在没有直播时才解析，避免多解析一条事件拖慢刷新。

「下一场」只从当前时间起未来 7 天内选择；没有符合条件的场次时显示「下一场待公布」。进行中的比赛不按开球日期筛选，跨午夜的比赛仍会保留。状态页刷新受宿主 30 毫秒计算预算限制，插件把内置赛程按球队分块、按需解析，并只处理关注球队，避免刷新超时后出现「状态数据格式无效」。

## 素材与许可

`crests/` 下的 172 张队徽（112 张六大联赛俱乐部队徽 + 60 张杯赛对手队徽）和 `cover.png` 中的队徽，均来自 GitHub 仓库 [`JoseArroyave/football-logos`](https://github.com/JoseArroyave/football-logos)；第 173 张图片 `crests/_missing.png` 是插件自制的灰色盾牌占位图（44×44 PNG），随包一起提交，用于没有真实队徽的杯赛对手。该仓库以 MIT License 发布，版权声明为 `Copyright (c) 2026 Jose Arroyave`。原始素材为 SVG，本插件将其等比缩放、透明裁边并居中为 44×44 PNG，用于状态页和常驻条；封面使用同一来源。完整 MIT 许可文本见下方。

杯赛里可能出现六大联赛之外的对手。插件按 ESPN 公开球队数据补齐了 72 支球队的中文名，其中 60 支有真实队徽，仍使用 44×44 PNG。没有可用队徽的低级别球队不会被跳过：页面会显示其中文队名，并用包内的灰色盾牌占位图 `crests/_missing.png` 占位，避免数字 ID 或空队徽，也不会引用包里不存在的图片。

俱乐部名称与徽标是各自俱乐部的商标；上述素材仅用于识别参赛球队，不授予商标权，也不代表与任何俱乐部存在合作、赞助或背书关系。

插件代码与封面排版按 MIT License 随插件分发，见 `LICENSE`。ESPN 名称及相关数据版权归其权利人，本插件仅展示当前比赛所需的队名、比分、时间等公开比赛事实。

## 赛季名单维护

当前内置 2026-27 赛季六大联赛名单（112 队）。新赛季名单公布后，在开赛前一个月用同一 `football-logos` 映射替换 `LEAGUE_TEAMS` 和对应的 `crests/` 队徽，再随新版本发布；插件不在运行时抓取尚未公布的名单。

适用于 Windows 版岛仔。赛程覆盖 2026-27 赛季，包含六大联赛及主要杯赛。

### 队徽素材 MIT License 原文

```text
MIT License

Copyright (c) 2026 Jose Arroyave

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```





