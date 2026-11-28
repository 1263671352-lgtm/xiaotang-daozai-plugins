# 测试说明

插件 ID：`chentaoxing.privacy-indicator` · 版本 1.4.2

## 自动用例

在插件目录运行：

```powershell
node --test fixtures/test.cjs
```

共 31 条，覆盖以下行为：

| 用例 | 期望 |
|---|---|
| 清单字段 | `owner=status`，声明 `status.page`、`status.canvas`、`island.pinned`、独立设置项和 `source.read: file` |
| 无设备信息或来源不可用 | `state=offline`，不返回常驻位，不伪装成空闲 |
| 摄像头／麦克风占用 | 常驻位显示对应颜色圆点和滚动文字，状态页显示同色 `pulse` 亮块及程序名 |
| 双设备同时占用 | 胶囊左右两半各一个同色圆点和滚动文字；状态页上下两行同时 `pulse` |
| 分设备开关 | 双设备同时占用时，关闭一项只停止该项滚动，另一项静态圆点和文字仍保留；全部关闭也保留两项静态提示 |
| 有效空闲 | `state=idle`，不返回常驻位或画布 |
| 空对象 | `state=offline`，清除旧占用记忆，不返回常驻位或提醒 |
| 缺少时间戳 | 数据无效，返回未知态 |
| 非法设备数组 | `camera`／`microphone` 不是数组或元素格式无效时返回未知态 |
| 过期占用／过期空闲 | `updated_at` 距当前超过 300 秒时返回未知态，旧指示撤下，存储清空 |
| 未来时间戳 | 超前宿主 60 秒以上时返回未知态 |
| 桥接读取失败 | `status:"error"` 时显示未知态和读取失败说明，不显示空闲 |
| 桥接重启恢复 | 过期文件先清除记忆，新时间戳的同一占用读数再次进入 `running` 并恢复隐私提醒 |
| 可选 errors | `errors` 缺失时有效读数仍为 `running`，不把它当必填字段拒绝 |
| 数据损坏 | 退回未知态 |
| 宿主注入设备信息 | `input.devices` 路径同样可用 |
| 超长程序名 | 列表、摘要、跑马灯分别按上限截断 |
| 程序过多 | 每设备最多 3 条、总计不超过 8 条，摘要注明总数 |
| 新占用提醒 | 只在首次出现时提醒一次，持续占用不重复，释放后不提醒 |
| 存储损坏 | 按空存储处理，不影响当前读数 |
| 输出体积 | 展示输出不超过 16 KiB |

## 真机验收（Windows 10 / 11）

| 场景 | 期望 | 结果 |
|---|---|---|
| 打开相机或会议软件 | 常驻位出现摄像头颜色与程序名，状态页出现 `pulse` | 自动枚举设备自检通过 |
| 关闭相机或会议软件 | 有效读数中数组归零，常驻位与状态页闪烁撤下 | 自动枚举设备自检通过 |
| 会议软件占用麦克风 | 常驻位出现麦克风颜色与程序名 | 自动枚举设备自检通过 |
| 同时占用两者 | 胶囊左右两半同屏告警，状态页两行同时闪烁 | 2026-11-27 本机通过 |
| 停止桥接程序 | 数据超过 300 秒后显示未知态，不继续显示旧占用 | 过期分支单测覆盖 |
| 重启桥接程序 | 新时间戳读数生效后恢复空闲／占用状态，并重新识别新占用 | 重启恢复单测覆盖 |
| 设备根键读取失败 | 桥接写 `status:"error"`，插件显示未知态而非空闲 | 根键失败分支单测覆盖 |
| NonPackaged 不存在 | 桥接仍成功读取空列表，有效空闲不会被误判为未知 | NonPackaged 分支单测覆盖 |
| NonPackaged 存在但读取失败 | 桥接写 `status:"error"`，插件显示未知态而非空闲 | NonPackaged 分支单测覆盖 |
| 关闭插件或卸载 | 立即撤下常驻位与状态页 | 已在岛仔中验证 |
| 未授权／来源损坏 | 显示未知态，不显示「一切正常」 | 自动用例覆盖 |

## 宿主校验

```powershell
$island = Join-Path $env:LOCALAPPDATA 'Programs\Daozai\daozai.exe'
& $island --plugin-test (Resolve-Path './plugin.json').Path
$LASTEXITCODE
```

在岛仔 v0.6.70 上执行 `chentaoxing.privacy-indicator v1.4.2` 校验，结果见本次 PR 评论；应退出码 0，`status.page`、`status.canvas`、`island.pinned`、`notice`、`timer`、`storage`、`settings` 均被宿主识别，刷新耗时低于 30 ms 上限。

## 读数层与硬件无关自检

桥接源码位于 `fixtures/device-use/`，可用 Rust 直接编译并运行 12 条单元测试：

```powershell
Push-Location fixtures/device-use
rustc --edition 2021 --test main.rs -o device_use_tests.exe
.\device_use_tests.exe
rustc --edition 2021 main.rs -o device_use.exe
Pop-Location
```

另有自动枚举 DirectShow 设备的真机自检，不写死任何摄像头或麦克风名称：

```powershell
python fixtures/device-use/selftest.py --reader .\device_use.exe
```

需安装 `ffmpeg` 并至少有一个摄像头／麦克风。退出码 0 表示占用检测与释放归零全部通过，1 表示有未通过项，2 表示环境缺失。
