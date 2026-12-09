# 无线设备兼容包

补充岛仔的无线设备识别。安装并启用后，已适配的设备会显示在「无线设备」页。

## 当前兼容范围

- 罗技 M185 Nano 接收器（USB `046D:C542`）。[罗技 M185 技术规格](https://support.logi.com/hc/en-ca/articles/360023302074-M185-Technical-Specifications)

- ATK/VXE 2.4G 接收器（USB `373B:10C9`）。
- VGN V87 Pro 2.4G 接收器（USB `391D:2A06`）。

同系列其他版本可能使用不同接收器，请按 USB ID 核对。最早新增的两个 ID 的来源为[岛仔 #267 的用户反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7160973342)，待真机复测。

## 1.0.1 补充的其他接收器

以下是已核对的接收器硬件 ID，不是整款设备的电量兼容表。共用 ID 只显示接收器名称或类别，不会推断具体型号。

| USB VID:PID | 证据和范围 |
| --- | --- |
| `04F3:026F` | [X23 Pro 的一个接收器版本](https://github.com/wushuai0802/myfinder-device-battery/issues/397) |
| `1532:00A6` | [仅标准版接收器，不含 HyperPolling](https://github.com/OpenMouse-Project/mouse-protocol/blob/main/docs/razer-testing.md) |
| `24AE:1411` | [不含 VT3S MAX](https://github.com/wushuai0802/myfinder-device-battery/issues/1073) |
| `291D:385D` | [实物反馈 V9 PRO；同 ID 有其他产品](https://github.com/wushuai0802/myfinder-device-battery/issues/606) |
| `320F:5088` | [实物反馈 VGN S99；同 ID 有其他产品](https://github.com/wushuai0802/myfinder-device-battery/issues/351) |
| `3554:F58A` | [实物反馈 R1 Pro Max，和普通 R1 的星闪版不同](https://github.com/wushuai0802/myfinder-device-battery/issues/89) |
| `373B:11FE` | [实物确认接收器 ID；是否为当前 ATK A9 Ultra Max 2.0 反馈中的版本待核实](https://github.com/qu1ncky/BatteryTray/issues/30) |
| `41E4:2001` | [实物反馈 G87；同 ID 有不同版本](https://github.com/wushuai0802/myfinder-device-battery/issues/379) |
| `5253:1021` | [MCHOSE A7/A7 Pro 的已报告接收器版本](https://github.com/wushuai0802/myfinder-device-battery/issues/698) |
| `A8A5:2255` | [狼途 M8 Max 的 2.4G 接收器实测](https://github.com/WXH666-bit/DeskPerch/blob/main/docs/LANGTU-M8.md)；[亦见于前行者 X23SE](https://github.com/wushuai0802/myfinder-device-battery/issues/564) 等型号，显示为通用鼠标接收器。 |

## 1.0.2 补充的接收器

| USB VID:PID | 设备与范围 |
| --- | --- |
| `1532:009C` | 雷蛇 DeathAdder V2 X HyperSpeed（RZ01-0413），[接收器 ID](https://github.com/openrazer/openrazer/issues/2045) |
| `1532:00B7` | 雷蛇 DeathAdder V3 Pro，[标准 2.4G 接收器](https://github.com/OpenMouse-Project/mouse-protocol/blob/main/docs/razer-testing.md)，不含有线模式或 Viper V3 Pro |
| `1532:00C1` | 雷蛇 Viper V3 Pro，[标准 2.4G 接收器](https://github.com/OpenMouse-Project/mouse-protocol/blob/main/docs/razer-testing.md)，不含有线模式；反馈者的具体型号仍待复测 |
| `2717:50FC` | 小米鼠标 4 Pro，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7167730742) |
| `2717:507B` | 小米便携键盘，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7167730742) |
| `373B:12D6` | ATK N9 V2 Ultra 耳机，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7172067514) |
| `374A:A272` | VK 87 MAX V2 键盘，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7179736780) |
| `374A:A329` | VK M5 PRO 鼠标，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7179736780) |
| `3151:1020` | [YICHIP 2.4G 无线接收器](https://community.nxp.com/t5/i-MX-Processors/IMX95-Kernel-crash-after-connecting-USB3-0-device/m-p/2419771)，[宏碁 OMR218 有用户反馈](https://github.com/Renly1994/xiaotang-daozai/issues/324)，具体型号待真机复测 |
| `369B:0184` | IQUNIX Q101 星闪，[官方 Q101 驱动](https://q101.iqunix.com/)的接收器筛选项 |
| `369B:0044` | 机械师 L8 Max 星闪版，[2.4G 接收器，不含有线模式](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7179894023) |
| `3837:1018` | [迈从 A7 V3 系列接收器](https://github.com/wushuai0802/myfinder-device-battery/issues/535)，不区分同系列具体版本 |
| `3837:4245` | 迈从 G3 V2，[2.4G 接收器](https://github.com/Jstdi001/MCHOSE-Monitor/blob/main/docs/HID_PROTOCOL.md)，不含有线模式 |
| `391D:1A03` | VGN 蜻蜓 3 Pro 无线接收器，[2.4G 接收器反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7181199203) |
| `260D:0037` | 达尔优 EK87 PRO 无线接收器，[2.4G 接收器反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7181199203) |
| `03F0:0A93` | HyperX Cloud Stinger Core Wireless（PS）接收器，[2.4G 接收器反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7181199203) |
| `38A6:28E9` | 狼蛛 AULA SC800 Max 鼠标，[用户提交的 2.4G 接收器 ID](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7172067514) |

以上仅补充接收器识别，不增加电量或充电状态读取；Windows 真机待复测。

## 1.0.3 补充的接收器

本批仅匹配 Windows 枚举到的 USB 接收器，不读取电量，不区分共用接收器后的具体设备。外部项目资料只用于核对 VID/PID 和连接模式，未移植协议或程序。

### 反馈及交叉核实

| USB VID:PID | 接收器与证据 |
| --- | --- |
| `0C45:FEFE` | Sonix 2.4G 键盘接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7181336570) |
| `0B05:1AD3` | ROG Cetra True Wireless SpeedNova 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7181440744) |
| `320F:5112` | IQUNIX 2.4G 键盘接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7184892849) |
| `369B:0114` | 雷神 ML903mini 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7184892849) |
| `0E6A:0110` | iKF-V11 Pro 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7184892849) |
| `35D8:0133` | 水月雨 GM01 Pro 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7183795138) |
| `3554:FB4F` | IPI 奇 Pro 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai-plugins/issues/45) |
| `0B05:1ACE` | ROG Omni 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7186395578) |
| `0B05:1AD0` | ROG SpeedNova 8K 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7186395578) |
| `0B05:1AFA` | ROG Delta II 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7186395578) |
| `320F:7063` | HECATE G4M PRO 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7185793735) |
| `3151:4011` | 3151:4011 2.4G 键盘接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7185793735)， [交叉核实](https://github.com/dniminenn/sharkfin/blob/master/docs/PROTOCOL.md) |
| `35BB:A009` | HECATE G2 Wireless 7.1 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7185793735) |
| `1532:00CD` | 雷蛇 Basilisk V3 Pro 35K 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7188281354)， [交叉核实](https://github.com/openrazer/openrazer/issues/2335) |
| `3554:FA09` | 狼蛛 F87 系列 2.4G 键盘接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7189178633)， [交叉核实](https://github.com/leetrat/aula-f87-rgb)。该用户贴的是有线 ID；此处为独立证实的系列接收器 ID，用户所用接收器仍待核实。 |
| `3837:6011` | 迈从 V9 Pro 2 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7189643389) |
| `372E:1026` | 前行者 S9 Pro 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7189178633)， [交叉核实](https://github.com/wushuai0802/myfinder-device-battery/blob/main/docs/compatibility.md)。仅此接收器 ID，不涵盖其他 S9 版本。 |
| `248A:FF30` | 达摩鲨 M3 2.4G 接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7191797692)， [交叉核实](https://github.com/ferloom/Wireless-Device-Battery-Monitor)。按外部实测 ID 纳入，反馈者具体版本待核实；不含 M3S 或有线。 |
| `1A2C:7FFF` | Semico 2.4G 键盘接收器，[来源](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7185050673)， [交叉核实](https://github.com/ferloom/Wireless-Device-Battery-Monitor/issues/136)。共享 ID，不按 AULA S99 等具体型号显示。 |
| `248D:5B5F` | XC TECH 2.4G 无线接收器，[SC580SE 反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7185050673)，[独立 USB 枚举记录](https://gist.github.com/kissunyeason/ae225724b420451464f2522030e92c57#file-diagnostics-json-L98-L104)。仅按通用接收器显示，不推断具体鼠标型号。 |

### 外部项目收录

| USB VID:PID | 接收器与证据 |
| --- | --- |
| `3329:4B19` | Audeze Maxwell 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L15-L19) |
| `0ECB:2088` | JBL Quantum 910 Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L85-L89) |
| `046D:0AF7` | Logitech G PRO X 2 LIGHTSPEED 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L91-L95) |
| `1532:053A` | Razer Barracuda Pro 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L108-L112) |
| `373E:001E` | LAMZU Maya X 8K 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L260-L264) |
| `2023:F013` | MCHOSE A5 Pro Max 1K 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L266-L270) |
| `258A:2022` | Glorious Model O Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L332-L338) |
| `1532:0296` | Razer DeathStalker V2 Pro TKL 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L445-L449) |
| `3367:1961` | Endgame Gear XM2we 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/devices.md#L9) |
| `1B1C:0A6B` | Corsair HS80 RGB Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L27-L29) |
| `1B1C:0A3E` | Corsair Virtuoso SE 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L36-L41) |
| `1B1C:0A40` | Corsair Slipstream 通用接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L36-L41) |
| `1B1C:1B7F` | Corsair Dark Core RGB Pro SE 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L217-L221) |
| `03F0:08BE` | HyperX Cloud Alpha 2 无线基站，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L55-L59) |
| `03F0:0995` | HyperX Cloud II Core Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L61-L65) |
| `03F0:02CC` | HyperX Cloud III S Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L73-L77) |
| `03F0:06BE` | HyperX Cloud III S Wireless 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L73-L77) |
| `1532:0528` | 雷蛇 BlackShark V2 Pro 2020 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L114-L142) |
| `1532:0555` | 雷蛇 BlackShark V2 Pro 2023 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L114-L142) |
| `1038:22A1` | SteelSeries Arctis Nova 7 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L156-L166) |
| `1038:2244` | SteelSeries Arctis Nova Elite 无线基站，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L156-L166) |
| `5253:1020` | 迈从 M7 Ultra 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L284-L288) |
| `1532:00BF` | 雷蛇 DeathAdder V4 Pro 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L320-L324) |
| `3057:2001` | VAXEE 4K 通用接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L354-L358) |
| `3554:F505` | VGN Dragonfly 4K 通用接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L290-L297) |
| `36A7:A880` | WLmouse Beast X Max 8K 2.4G 接收器，[来源](https://github.com/HeyOkay/HaloBattery/blob/15a73ac4d88435a771b0060b28171733a43dab06/docs/protocols.md#L366-L370) |

## 1.1.0 电量协议

为支持接收器表接口版本 2 的岛仔提供两项 2.4G 电量协议映射。

| USB VID:PID | 协议与来源 |
| --- | --- |
| `3554:F58A` | Compx，[VXE R1 Pro Max 原配 1K 接收器实测](https://github.com/HeyOkay/HaloBattery/issues/87) |
| `3554:F505` | Compx，[VGN Dragonfly 4K 接收器实测](https://github.com/HeyOkay/HaloBattery/issues/323) |

## 1.2.0 电量协议

以下为新增映射，供提供对应电量协议的岛仔版本使用。

| USB VID:PID | 来源 |
| --- | --- |
| `3367:1961` | [Endgame Gear XM2we](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#endgame-gear-xm2we) |
| `03F0:0995` | [HyperX Cloud II Core Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#hyperx-cloud-ii-core-wireless) |
| `03F0:02CC`、`03F0:06BE` | [HyperX Cloud III S Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#hyperx-cloud-iii-s-wireless) |
| `03F0:08BE` | [HyperX Cloud Alpha 2](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#hyperx-cloud-alpha-2) |
| `1038:22A1` | [SteelSeries Arctis Nova 7](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#steelseries-arctis-nova-7) |
| `1038:2244` | [SteelSeries Arctis Nova Elite](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#steelseries-arctis-nova-elite) |
| `373E:001E`、`36A7:A880` | [LAMZU Maya X 8K](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#lamzu-maya-x)与 [WLmouse Beast X Max 8K](https://github.com/HeyOkay/HaloBattery/issues/387) 使用同一电量查询 |
| `5253:1020` | [迈从 M7 Ultra](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#mchose-m7-ultra)及[共用 ID 的 L7 Pro](https://github.com/alexfrih/mchose-linux/blob/main/PROTOCOL.md) |
| `2023:F013` | [迈从 A5 Pro Max 原配 1K 接收器](https://github.com/HeyOkay/HaloBattery/issues/149) |
| `3057:2001` | [VAXEE 4K 接收器](https://github.com/HeyOkay/HaloBattery/blob/v1.17.0/docs/protocols.md#vaxee-wireless-mice-3057) |
| `373B:10C9` | [ATK A9 SE 实测及 VXE R1 S 共用接收器反馈](https://github.com/HeyOkay/HaloBattery/pull/347) |

## 1.3.0 补充的接收器

以下 USB ID 来自 [HaloBattery 1.18.0 设备资料](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/devices.md)、协议资料和用户的接收器实测。包内继续提供 1.2.0 的 15 条电量协议映射。新增 ID 用于识别接收器，电量由岛仔的可选组件按实际设备读取。

| USB VID:PID | 已核对的设备 |
| --- | --- |
| `03F0:0F98` | [HyperX Pulsefire Haste 2 Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#hyperx-pulsefire-haste-2-wireless-ngenuity-protocol) |
| `03F0:0FCC` | [HyperX Cloud III Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/devices.md#L63) |
| `046A:00EA` | [CHERRY MX 3.0S Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#cherry-mx-30s-wireless) |
| `046D:0AC4` | [罗技 G535](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#logitech-more-hid-20-devices-and-g-series-headsets) |
| `046D:0ACB` | [罗技 G435](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#logitech-g435-lightspeed-046d0acb-realtek-receiver) |
| `046D:0B21` | [罗技 G325](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#logitech-more-hid-20-devices-and-g-series-headsets) |
| `046D:0B45` | [罗技 G PRO X 3 LIGHTSPEED 耳机接收器](https://github.com/HeyOkay/HaloBattery/issues/343)，已核对接收器；电量待实测 |
| `046D:C54F` | [罗技 G PRO X3 SUPERSTRIKE](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#logitech-g-pro-x3-superstrike) |
| `054C:0E53` | [索尼 INZONE H9](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#sony-inzone-h9) |
| `054C:0EBF` | [索尼 INZONE H5](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#sony-inzone-h5) |
| `054C:0FA8` | [索尼 INZONE H9 II](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#sony-inzone-h9-ii) |
| `093A:EB02` | [Ninjutso Sora V3](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#ninjutso-sora-v3-093aeb02) |
| `0951:1718` | [HyperX Cloud II Wireless 金士顿版](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#hyperx-cloud-ii-wireless) |
| `0951:173F` | [HyperX Cloud Core Wireless](https://github.com/LennardKittner/HyperHeadset/issues/59) |
| `0B05:1963` | [华硕 TUF Gaming H3 Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#asus-tuf-gaming-h3-wireless) |
| `0B05:1C92` | [ROG Raikiri II](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#asus-rog-raikiri-ii) |
| `0DB0:1620` | [微星 STRIKE PRO WIRELESS](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#msi-versa-pro-wireless-and-strike-pro-wireless) |
| `0DB0:1FC6` | [微星 VERSA PRO WIRELESS](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#msi-versa-pro-wireless-and-strike-pro-wireless) |
| `1038:1290` | [SteelSeries Arctis Pro Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#steelseries-arctis-pro-wireless) |
| `1038:1838` | [SteelSeries Aerox 3 Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#steelseries-aerox-3-wireless) |
| `1038:1858` | [SteelSeries Aerox 9 Wireless](https://github.com/HeyOkay/HaloBattery/issues/79) |
| `1038:2269` | [SteelSeries Arctis Nova 3P Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#steelseries-arctis-and-gamebuds-other-models) |
| `1038:2317` | [SteelSeries Arctis GameBuds X](https://github.com/HeyOkay/HaloBattery/issues/146) |
| `10F5:225E` | [Turtle Beach Atlas Air](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#1170-release-exclusions-and-confirmations) |
| `14A5:C009` | [iRocks M31R](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#irocks-m31r) |
| `1532:00C8` | [雷蛇 Pro Click V2 Vertical Edition](https://github.com/HeyOkay/HaloBattery/issues/58) |
| `1532:00E3` | [雷蛇 Basilisk V4 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#razer-wireless-mice-other-openrazer-models) |
| `1532:00E6` | [雷蛇 Viper V4 Pro](https://github.com/HeyOkay/HaloBattery/issues/333) |
| `1532:0552` | [雷蛇 Barracuda X 2022](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#razer-barracuda-x-2022-24-ghz) |
| `1532:0565` | [雷蛇 BlackShark V2 HyperSpeed](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#razer-blackshark-v2-hyperspeed-mediatek) |
| `1532:056C` | [雷蛇 Kraken V4](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#razer-kraken-v4) |
| `1532:0577` | [雷蛇 BlackShark V3 Pro](https://github.com/HeyOkay/HaloBattery/issues/519) |
| `1532:057D` | [雷蛇 BlackShark V3 X HyperSpeed](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#razer-blackshark-v3-x-hyperspeed) |
| `1915:0723` | [达摩鲨 N5 1K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#darmoshark-n5) |
| `1B1C:0A64` | [海盗船 Virtuoso RGB Wireless XT](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#corsair-virtuoso-rgb-wireless-se--xt) |
| `1B1C:1BA6` | [海盗船 M65 RGB Ultra Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#corsair-m65-rgb-ultra-wireless) |
| `1B1C:1BDC` | [海盗船 M75 Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#corsair-dark-core-rgb-pro-se) |
| `1B1C:2B2A` | [海盗船 Sabre V2 Pro Ultralight](https://github.com/HeyOkay/HaloBattery/issues/290)，已核对接收器；电量待实测 |
| `1B1C:2B42` | [海盗船 Sabre V3 Pro Ultralight](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#corsair-sabre-v3-pro-ultralight) |
| `1D57:FA60` | [Attack Shark X11、R1 和 X3 Max](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#inphic-and-attack-shark-mice-1d57-receivers) |
| `1D57:FA65` | [Inphic IN9 Pro 和 Delux M900 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#inphic-and-attack-shark-mice-1d57-receivers) |
| `20BC:515C` | [北通 KP40D](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#beitong-kp40d) |
| `249A:5C2F` | [AJAZZ AJ179 V2 MAX](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/providers/ajazz.py#L66-L73) |
| `24AE:185A` | [雷柏 VT9 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#passive-inphic--attack-shark-and-rapoo-readers) |
| `2516:01B7` | [酷冷至尊 MM712/MM731](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#cooler-master-mm712--mm731) |
| `258A:2024` | [Glorious Model O- Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#glorious-model-o-o--d-and-d--wireless) |
| `28DE:1304` | [Steam Controller 2025](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#steam-controller-2025-with-its-puck) |
| `2CA3:4011` | [DJI Mic Mini 2](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#dji-mic-mini-2)、[大疆无线频率规格](https://dl.djicdn.com/downloads/MIC_MINI_2/20260421/SG/SG.pdf) |
| `2DC8:310B` | [八位堂 Ultimate 2 Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#8bitdo-ultimate-2-wireless-xinput) |
| `3151:402D` | [AJAZZ AJ159 Pro 8K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#ajazz-aj159-pro) |
| `3151:5006` | [Attack Shark X820 Ultra](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#attack-shark-r5-ultra) |
| `3151:5026` | [MonsGeek FUN60 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#monsgeek-fun60-pro) |
| `3367:1970` | [Endgame Gear XM2w 4K、OP1w 4K 系列](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#endgame-gear-xm2w-4k-op1w-4k-4k-dongle)，已核对接收器；电量待实测 |
| `342D:E411` | [Red Square Alumix TKL](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#red-square-alumix-tkl-rsq-20055) |
| `3434:D028` | [Keychron Ultra-Link 8K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#keychron-ultra-link-8k-keychron-m5) |
| `34F0:3210` | [Skullcandy PLYR](https://github.com/HeyOkay/HaloBattery/issues/104) |
| `34F0:5310` | [Skullcandy Crusher PLYR 720](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#skullcandy-plyr--crusher-plyr-720) |
| `3537:100B` | [盖世小鸡 Cyclone 2](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#gamesir-g7-pro-8k) |
| `3537:10C6` | [盖世小鸡 G7 Pro 8K Aimlabs](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#gamesir-g7-pro-8k) |
| `3554:F50D` | [LAMZU Pro 1K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#lamzu-atlantis-v2) |
| `3554:F520` | [Teevolution Terra Pro 1K](https://github.com/HeyOkay/HaloBattery/issues/448) |
| `3554:F527` | [Zaopin Z2 4K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#zaopin-z2-4k) |
| `3554:FA0A` | [Lofree Flow Lite84](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#lofree-flow-lite84) |
| `3554:FB08` | [IO Aurora](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#io-aurora) |
| `3554:FB44` | [Attack Shark R11 Ultra 8K](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#attack-shark-r11-ultra) |
| `36B0:3002` | [URX Core75](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#urx-core75-24-ghz) |
| `36EB:1087` | [Akko Verge S9 Ultra](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#akko-verge-s9-ultra) |
| `3710:5406` | [Pulsar 8K Dongle Gen.2](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#pulsar-mice-on-the-8k-dongle-gen2-model-names) |
| `373B:101A` | [ATK X1 Pro 1K](https://github.com/HeyOkay/HaloBattery/issues/230#issuecomment-6631717770) |
| `373E:0047` | [Attack Shark R5 Ultra](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#attack-shark-r5-ultra) |
| `3770:0200` | [Hitscan Hyperlight](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#hitscan-hyperlight) |
| `37B0:000C` | [LAMZU Tachi](https://github.com/HeyOkay/HaloBattery/issues/262)，已核对接收器；电量待实测 |
| `3837:100A` | [迈从 A7 V2 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#mchose-a7-v2-pro) |
| `3837:100B` | [迈从 A7 V2 Ultra](https://github.com/HeyOkay/HaloBattery/issues/4)，已核对接收器；电量待实测 |
| `3837:3033` | [迈从 K99 V3 和 G75 V2](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#mchose-k99-v3-24-ghz) |
| `3837:6045` | [迈从 X9](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#mchose-x9) |
| `413C:211D` | [Alienware Pro Wireless Gaming Keyboard](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#alienware-pro-wireless-gaming-keyboard) |
| `41E4:2004` | [迈从 G98 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#mchose-k87--g98-pro) |

`3837:1018` 使用通用接收器名，[迈从 A7 V3 Ultra+](https://github.com/wushuai0802/myfinder-device-battery/issues/535#issuecomment-6813853849)和[迈从 K7 V2 Ultra+](https://github.com/HeyOkay/HaloBattery/pull/403)均有实测。`3554:FA09` 使用通用 Compx 键盘接收器名，[狼蛛 F75 与 LEOBOG Hi75C](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#pulsar-x2-v2-mini-pulsar-x2-crazylight-mini-atk-vxe-r1-se-vxe-r1-pro-max)也使用此 ID。

`05AC:024F` 同时用于有线 Apple 键盘，录入需要产品和接口条件。[AULA F108 Pro](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#aula-f108-pro) 使用产品 `F108Pro Dongle` 和接口 3 的 `FF60:0061`。[Lofree Flow Lite84](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#lofree-flow-lite84) 使用 `2.4G Wireless Receiver` 和 `FF02:0002`。

`03F0:0795` 为 [HyperX Cloud II Core Wireless](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/protocols.md#hyperx-cloud-ii-core-wireless) 接收器的第二身份。两者可同时出现，兼容包沿用 `03F0:0995` 识别这一接收器。

本地验证可用岛仔作者测试版执行 `--plugin-test <plugin.json 路径>`，参见[作者投稿说明](../../docs/author-submission.md)。

## 1.4.0 补充的接收器

新增 22 个接收器 ID。启用电量增强后，由现有采集组件读取电量。

| USB VID:PID | 设备与实测来源 |
| --- | --- |
| `0B05:18D6` | ROG Strix Go 2.4 无线接收器，[HaloBattery #190](https://github.com/HeyOkay/HaloBattery/issues/190) |
| `0ECB:206B` | JBL Quantum 350 Wireless 2.4G 接收器，[HaloBattery #511](https://github.com/HeyOkay/HaloBattery/pull/511) |
| `10F5:2251` | Turtle Beach Stealth 700X Gen 3 2.4G 接收器，[HaloBattery #211](https://github.com/HeyOkay/HaloBattery/pull/211) |
| `10F5:2285` | Turtle Beach Stealth Pro II Xbox 2.4G 接收器，[HaloBattery #401](https://github.com/HeyOkay/HaloBattery/issues/401) |
| `10F5:229B` | Turtle Beach Stealth Pro II 2.4G 接收器，[HaloBattery #173](https://github.com/HeyOkay/HaloBattery/issues/173) |
| `1532:0088` | 雷蛇 Basilisk Ultimate 2.4G 接收器，[上游设备表及雷蛇原装接收器 ID](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/devices.md) · [OpenRazer](https://github.com/openrazer/openrazer#supported-devices) |
| `1532:00AB` | 雷蛇 Basilisk V3 Pro 2.4G 接收器，[上游设备表及雷蛇原装接收器 ID](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/docs/devices.md) · [OpenRazer](https://github.com/openrazer/openrazer#supported-devices) |
| `1532:027B` | 雷蛇 Pro Type Ultra 2.4G 接收器，[HaloBattery #196](https://github.com/HeyOkay/HaloBattery/issues/196) |
| `1B1C:2B07` | 海盗船 K65 PLUS Wireless 2.4G 接收器，[HaloBattery #154](https://github.com/HeyOkay/HaloBattery/issues/154) |
| `1E71:2101` | NZXT Lift Elite Wireless 2.4G 接收器，[HaloBattery #148](https://github.com/HeyOkay/HaloBattery/issues/148) |
| `24AE:1413` | 雷柏 VT7 二代 2.4G 接收器，[HaloBattery #193](https://github.com/HeyOkay/HaloBattery/issues/193) |
| `24AE:1924` | 雷柏 V700DIY-98 2.4G 接收器，[HaloBattery #193](https://github.com/HeyOkay/HaloBattery/issues/193) |
| `260D:1074` | 达尔优 A950 2.4G 接收器，[HaloBattery 实机记录](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/providers/dareu.py#L1-L18) |
| `2DC8:6012` | 八位堂 Ultimate 2 Wireless 2.4G 接收器（DInput），[HaloBattery #520（仅确认电量）](https://github.com/HeyOkay/HaloBattery/issues/520) |
| `3434:D026` | Keychron Link-KM 2.4G 接收器，[HaloBattery #270（M6 实测）](https://github.com/HeyOkay/HaloBattery/issues/270) |
| `3554:F5D5` | Compx 2.4G 鼠标接收器，[HaloBattery #183（Redragon M991，共用 ID）](https://github.com/HeyOkay/HaloBattery/issues/183) |
| `3554:F5DC` | 骨伽 Revenger Pro 2.4G 接收器，[HaloBattery #354（原配接收器）](https://github.com/HeyOkay/HaloBattery/pull/354) |
| `3554:F5DF` | 骨伽 Revenger Pro 4K 2.4G 接收器，[HaloBattery #354（4K 接收器）](https://github.com/HeyOkay/HaloBattery/pull/354) |
| `3554:F5F7` | Scyrox 8K 2.4G 接收器，[HaloBattery #182](https://github.com/HeyOkay/HaloBattery/pull/182) |
| `373B:108C` | ATK X1 系列 8K NearLink 接收器，[HaloBattery #279（X1 Ultimate 实测，共用 ID）](https://github.com/HeyOkay/HaloBattery/pull/279) |
| `373B:1216` | ATK/VXE NearLink 鼠标接收器，[HaloBattery #350（NK NANO，共用 ID）](https://github.com/HeyOkay/HaloBattery/pull/350) |
| `3770:0300` | Hitscan Hyperlight 8K 2.4G 接收器，[HaloBattery #158（8K 接收器）](https://github.com/HeyOkay/HaloBattery/pull/158) |

## 1.4.1 补充的接收器

新增迈从 V9 Turbo+ 的 USB 音频设备身份 `3837:600A`。上游在 2.4G 连接下从接口 0 的 `FF90:0001` 读到电量。更新电量增强组件后可从该接口采集，充电状态保持未知。同一套设备的 `3837:6008` 作为伴生接口保留在识别表外，避免显示两条设备记录。[HaloBattery 实测反馈](https://github.com/HeyOkay/HaloBattery/issues/193) · [接口探针结果](https://github.com/user-attachments/files/33004819/probe-output-20261003-225111.txt)

## 1.5.0 补充的接收器

| USB VID:PID | 设备与范围 |
| --- | --- |
| `24AE:1200` | 雷柏 VT9 Air，原机实测无线电量 94%。[实测反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7209848666) |
| `3554:F503` | VGN 蜻蜓 F1 MOBA，原机实测无线电量 95%。[实测反馈](https://github.com/wushuai0802/myfinder-device-battery/issues/592) |
| `373B:101B` | ATK/VXE 8K 接收器，共用名称。岛仔机主确认 2.4G 身份，配对型号和电量待复测。[设备反馈](https://github.com/Renly1994/xiaotang-daozai/issues/214) |
| `391D:1A01` | VGN 蜻蜓 3 SE，原机确认 2.4G 身份，电量待实测。[设备反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7196713866) |

## 1.5.1 补充的接收器

新增 9 个 2.4G 接收器 ID，合计 190 个。两款雷蛇接收器已有电量增强 1.19.2 的读取支持，启用电量增强后可用原机复测。其余新增条目用于接收器识别。

| USB VID:PID | 设备与反馈 |
| --- | --- |
| `1532:007B` | [雷蛇毒蝰终极版](https://github.com/Renly1994/xiaotang-daozai/issues/392) |
| `1532:0083` | [雷蛇 Basilisk X HyperSpeed](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7242337437) |
| `320F:706E` | [HECATE G3M Pro](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7237966539) |
| `3554:FB3E` | [VGN 蜻蜓 F2 Pro Max](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7239415057) |
| `362D:D107` | [京东京造 M5](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7237284445) |
| `3837:1014` | [迈从 K7 V2 Ultra+](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7238521196) |
| `3837:1015`、`3837:6013` | [迈从 K87 V3、迈从 R9](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7251705423) |
| `391D:2A0A` | [VGN V98 Pro V4 8K](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7242377478) |

## 1.5.2 补充的接收器

新增怒喵 Infinity.100 和 AJAZZ AJ159 APEX 共用的 `3151:5007` 2.4G 接收器，合计 191 个 ID。怒喵的电量读法需要电量增强 1.19.3，充电状态保持未知。[岛仔反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7253304543) · [接收器记录](https://github.com/HeyOkay/HaloBattery/issues/72) · [Infinity.100 实机回包](https://github.com/TheMasterDingo/aminf-cli/blob/main/tests/fixtures/100-dongle.json)

## 1.5.3 补充的接收器

- `0C45:FEFC` 为狼蛛 F87 Pro V2 超神版 8K 接收器。`093A:522C` 已由因科特 G24 用户确认，也用于 Wraith W1 系列，使用通用名称。两项新增后共 193 个 ID。 [岛仔反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7256459304) · [Wraith W1 接收器记录](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/providers/wraith.py)
- `41E4:2004` 显示为迈从 G98 Pro / G98 V2 共用接收器。G98 V2 的 2.4G 电量读取由电量增强组件提供。 [G98 V2 实机回包](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7254413886)

## 1.5.4 补充的接收器

新增 5 个 ID，共 198 个 ID。

| USB VID:PID | 设备及来源 |
| --- | --- |
| `19F5:8F01` | NuPhy WH80，[岛仔 #406](https://github.com/Renly1994/xiaotang-daozai/issues/406) · [FerrisPulse 设备实现](https://github.com/Ferris-echo/FerrisPulse/blob/main/src/Hardware/NuphyDeviceHelper.cs) |
| `391D:1A21`、`391D:1A23`、`391D:1A31` | VGN 蜻蜓 3 Turbo+、F1 V5 Turbo+、F2 Turbo+，[VGN V HUB 设备表](https://drive.vgnlab.com.cn/assets/index-zyg6Py1A.js) |
| `04A5:800A` | 卓威 DW 系列共用接收器，[设备协议记录](https://github.com/HeyOkay/HaloBattery/blob/v1.18.0/providers/zowie.py) |

## 1.5.5 补充的接收器

新增共用键盘接收器 `25A7:2420`，合计 199 个 ID。腹灵三模驱动将此 ID 映射到 K220，公开实测显示 Akko 3084B Plus 的 2.4G 接收器也使用此 ID，因此列表采用通用名称。岛仔 #267 中的 FL980 仍需核对具体版本和接收器 ID。 [腹灵三模驱动](https://www.flesports.cn/index.php/home/support/) · [Akko 接收器实测](https://www.abclinuxu.cz/hardware/vstupni-zarizeni/klavesnice/akko-3084b-plus) · [岛仔用户反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7253890867)

## 1.5.7 收录的前批接收器

新增 19 个 ID，共 218 个。包括 ROG 斯巴达 X、雷蛇 Basilisk V3 X HyperSpeed、飞智黑武士 5 Pro、VGN V98 Pro V3、黑爵 AK820 MAX PLUS、机械师 G7、华为星跃鼠标 GT、小米电竞鼠标 2、雷柏 VT9 Pro Mini、雷柏 V500 Pro，以及 ATK A9 Ultimate 大师版使用的 8K Dongle-L。Xbox 无线适配器仅登记适配器。LAMZU、ATK/VXE 和多家设备使用的 `1EA7:0066` 采用通用名称。

英菲克 IN9 升级版系列原厂驱动 V1.0.2.8 将 `248A:5C2F` 和 `249A:5C2F` 都列为 2.4G 模式，两款接收器均以通用名称显示。[英菲克驱动下载](https://inphic.cn/download)

将有不同型号实测反馈的 `04F3:026F`、`3554:FB3E`、`3837:1014` 和 `3837:1015` 改为通用名称。 [岛仔反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267) · [VXE 接收器记录](https://github.com/OpenMouse-Project/openmouse/discussions/926) · [VGN V98 Pro V3 实测](https://github.com/RIVERCROFT111/wdbattery)

## 1.5.7 本批接收器

识别表共 235 个 ID。新增雷柏 VT3、VT3S Max、VT6 Max、MT760mini，前行者 S9 Pro、VGN 猎鹰 3、达尔优 EM905、HyperX Cloud Flight / Cloud Alpha Wireless、寸渊影弑、漫步者 G5 Max 等接收器。

小米两款舒适版鼠标、ThinkPad 蓝光鼠标、竹林鸟 ZG2 2.0、漫步者 G3M Pro 升级版和共用的 `25A7:FA70` 键盘接收器可先识别。电量取决于设备和电量增强组件，蓝牙仍由 Windows 提供读数。[设备反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267) · [雷柏与 HyperX 的接口记录](https://github.com/Renly1994/xiaotang-daozai/issues/479)

## 1.5.8 新增接收器识别

共 242 个接收器 ID，本次只增加 2.4G 接收器识别，不新增电量或充电协议。

| USB VID:PID | 设备与证据 |
| --- | --- |
| `046A:01DB` | CHERRY XTRFY MX 8.3 TKL，[反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7476879945) |
| `260D:1092` | 达尔优小方糖 Z82，[反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7474022427) |
| `0E8D:0703` | 怒喵 AM Infinity .97，[反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7475101569) |
| `373B:1204` | 初代 ATK N9 Ultra，[反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7475189913) |
| `373B:1155` | ATK GEM 8K 共用接收器，含烈空 ZERO 报告；不按 ID 强认鼠标型号，[反馈](https://github.com/Renly1994/xiaotang-daozai-plugins/issues/318) |
| `03F0:05B7` | HyperX Cloud III Wireless 飓风三，[反馈](https://github.com/Renly1994/xiaotang-daozai/issues/518) |
| `0B05:1B84` | ROG Pelta 破风，[兼容反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267) |

## 1.5.9 新增接收器识别

- `3837:101D`：迈从 2.4G 鼠标接收器，[迈从 V7 Pro 反馈](https://github.com/Renly1994/xiaotang-daozai/issues/267#issuecomment-7503088110)。按共用接收器命名，不判定鼠标型号；本次不增加电量或充电支持。

## 1.5.10 新增电量协议支持

- `391D:1A05`：VGN 蜻蜓 3 大师版+ 2.4G 接收器（产品字符串 `Dragonfly 3 Master+`），启用 `compx` 电量协议。实机 HID 描述符暴露 `UsagePage=0xFF02 / Usage=0x0002 / Input=17 / Output=17`，发送 CompX 17 字节只读查询帧 `08 04 ... 49` 返回校验通过的回包 `08 04 00 00 00 02 64 00 10 2c 00 00 00 00 00 00 a7`（电量 100%、未充电、电压 4140 mV）。

## 1.5.11 新增接收器识别

- `36A7:A860`：万灵花兽 G 原配 8K 2.4G 接收器，[公开接收器记录](https://github.com/maoleng/Wireless-Device-Battery-Monitor)。只补识别，不新增电量或充电支持；不包含有线 `36A7:A861`。

## 真机复测与反馈

兼容包上线后，在岛仔中更新并启用，拔插一次接收器，再看「无线设备」页。重点复测狼途 M8 Max 的 `A8A5:2255`，以及 ATK A9 Ultra Max 2.0 所配接收器是否为 `373B:11FE`。

如果仍未识别，欢迎在[岛仔 #267](https://github.com/Renly1994/xiaotang-daozai/issues/267) 留下完整型号、连接方式、岛仔/兼容包版本和接收器的 `VID_xxxx&PID_xxxx`，不需要设备实例路径、序列号或 MAC。若已识别但没电量，请单独注明。
