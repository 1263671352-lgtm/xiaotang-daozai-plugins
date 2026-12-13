# 键鼠电量

> **免责声明**：本插件为社区非官方作品，与罗技（Logitech）、迈从（MCHOSE）及其关联公司均无隶属、合作或授权关系。
> 文中出现的产品型号仅用于说明兼容范围，相关名称与商标归各自权利人所有。本插件不包含上述厂商的任何代码、图标、图片或其他素材。

在岛仔「状态」页和岛上常驻位同时显示两台无线外设的电量：

- **鼠标**（罗技 HID++ 协议设备，例如 G304X）
- **键盘**（迈从 G98 V3 等 2.4G 设备）

常驻位是**双层胶囊**：上行鼠标、下行键盘，每层 = 设备图标 + 电量条 + 百分比，充电时显示闪电。
状态页为两行卡片。刷新间隔 10 秒。

## 安装与授权

1. **准备本机数据源**：插件自身不访问 HID，只从本机回环地址取 JSON。
   需要一个在本机提供 `http://127.0.0.1:17359/status` 的读取服务（见下方「数据源契约」）。
   该服务需自行准备，**本插件不随包分发任何程序、脚本或驱动**。
2. 「设置 → 插件 → 已安装」启用本插件。
3. 插件详情「授权数据源」填入 `http://127.0.0.1:17359/status` 并保存。

插件只读回环地址，不联网、不上传数据。服务未启动时显示离线提示；此前读到过数据时会保留「旧读数」，不会整条消失。

## 数据源契约

`GET /status` 返回 JSON：

```json
{
  "ok": true,
  "sampled": 1797063136,
  "devices": [
    {"id": "dev-1", "name": "MCHOSE G98 V3 2.4G", "kind": "keyboard",
     "online": true, "battery": 96, "chargeState": "no-charge", "charging": false, "stale": false},
    {"id": "dev-2", "name": "G304X", "kind": "mouse",
     "online": true, "battery": 61, "chargeState": "charging", "charging": true, "stale": false}
  ],
  "offline": []
}
```

| 字段 | 说明 |
|---|---|
| `devices[].kind` | `"mouse"` 或 `"keyboard"`，插件据此分到上下两行 |
| `devices[].battery` | 0–100 整数百分比；无读数时省略或为 `null` |
| `devices[].chargeState` | `charging` / `full` / `no-charge` / `unknown` |
| `devices[].stale` | `true` 表示缓存的上次读数（设备休眠等），插件标「旧读数」并转灰 |
| `sampled` | 最近一次真正读到数据的 Unix 秒；缺失或超过 30 秒未更新按历史读数展示 |
| `offline[].code` | `not-connected` / `no-answer` / `open-failed` / `write-failed`，用于区分「没插接收器」「设备休眠」「被占用」 |

只要求本机回环、只读、不上传。实现语言不限。

## 验证记录

| 项 | 结果 |
|---|---|
| 双设备真机 | 罗技 HID++ 电量 54%→91%→96%（充电状态正确）；2.4G 键盘稳定 96% |
| 单设备缺失 | 只连一台时另一行显示 `—` / `无读数`，不报错 |
| 休眠 | 数据源标 `stale` 或 `sampled` 超 30 秒 → 该行标「旧读数」并转灰 |
| 逐设备旧读数 | 四组用例：鼠标旧+键盘新、键盘旧+鼠标新、键盘 sampled 很旧+鼠标新鲜；只有旧的那台转灰/不画闪电/不告警 |
| 枚举诱饵测试 | 假 HID 列表（4 个诱饵）→ 可打开 1 个、实际打开 1 个、非目标打开 0 |
| 充电/充满/未知 | 三种 `chargeState` 与 `unknown` 均有对应用例 |
| 数据源延迟 | 后台采集 + 只读缓存：p50 2ms / p95 3ms（修复前最坏 2124ms） |

## 状态口径

| 场景 | 状态页 | 常驻位 |
|---|---|---|
| 两台都在线 | `鼠标 61% 充电中 · 键盘 96%` | 双层：上行鼠标（带闪电）、下行键盘 |
| 只连了一台 | 另一台显示 `无读数` | 该层显示 `—` |
| 设备休眠 / 读数过期 | 该行标「旧读数」，数值转灰 | 该层 `旧96` + 灰条 |
| 数据源瞬时失败 | 展开页与常驻位**都保留**上次读数并标「旧读数」 | 保持双层，不清空 |
| 任一设备 <20%（新鲜读数） | 画布底部红字「电量偏低：…，记得补电」 | 该层数字与条转红 |
| 从未读到过 | 显示原因（未检测到设备 / 服务未启动…） | `—` |

## 范围与依据

- 只消费上述本机回环 JSON；不访问 HID、不发设备指令、不读取按键/宏。
- 兼容范围取决于本机数据源支持的设备；插件侧对未知 `kind` 自动归到键盘行。
- 插件自身不访问 HID；README 附的参考实现只对**接收器 PID 白名单（默认仅真机验证过的 0xC547）**、且仅对**配置集合（usage 0x02）**打开并发只读查询；
  其余集合、其他接收器 PID、直连设备一律跳过（`/diag` 的 `logitech_scope` 可核对，`test_scope.py` 用假 HID 复跑验证非目标打开为 0）。
- 协议与字段依据公开资料与社区通用实践整理，未复制第三方代码。
- 许可：MIT，见 `LICENSE`。


## 附：数据源参考实现（可选）

不想自己实现上面的契约时，可直接用下面两份 Python 参考实现：

1. 把两个文件保存到**同一目录**；
2. `pip install hidapi`；
3. `python mchose_bridge.py`（后台常驻，接口 `http://127.0.0.1:17359/status`）。

只做只读查询，不写设备配置、不联网。本插件不包含也不调用任何可执行文件，是否使用该实现由用户自行决定。

### mchose_bridge.py

```python
"""迈从 G98 V3 2.4G 接收器电量桥接服务。

岛仔插件只能读本机回环 HTTP，所以这里把接收器的 HID 查询包成 GET /status。

协议来源：M HUB 网页驱动（瓷轴 cz SDK）HidSession 层，
  报告 ID 0x4D，帧 = [ver=1, flags=3, len, cmdLo, cmdHi, biz=0, seq, data..., xor]
  getBattery 命令 = 2308 (0x0904)，响应 data[0]=充电状态(0未充/1充电/2满)，
  data[1]=电量百分比。已在 3837:1015 接收器上实测通过。

只做只读查询，不发送任何写配置指令。
"""
from __future__ import annotations

import json
import os
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import hid

import os as _os
import sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import logitech_hidpp  # noqa: E402  罗技 HID++ 读取（G304X），合并进 /status 的 devices 列表

HOST, PORT = "127.0.0.1", 17359
LOG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bridge.log")
# 唯一放行的设备：迈从 G98 V3 的 2.4G 接收器及其厂商集合。
# 任何不匹配 VID/PID/接口/厂商集合的设备都不会被打开，更不会收到报文。
TARGET_VID, TARGET_PID = 0x3837, 0x1015
TARGET_USAGE_PAGE, TARGET_USAGE, TARGET_INTERFACE = 0xFF80, 0x01, 2
REPORT_ID = 0x4D
CMD_BATTERY = 0x0904
REPORT_SIZE = 64
ATTEMPTS = 3
READ_TIMEOUT_MS = 120
CHARGING = {0: "no-charge", 1: "charging", 2: "full"}

_lock = threading.Lock()
# 后台采集线程：HTTP 请求只读缓存，永不等待 HID（否则键盘休眠时一次采集要 2 秒，
# 插件端请求超时 → 判桥接离线 → 任务栏电量条消失十几秒）。HID 只在采集线程里做。
_hid = threading.Lock()
_wake = threading.Event()
WORKER_INTERVAL = 5.0
IDLE_INTERVAL = 12.0   # 全部设备休眠/离线时的采集间隔
_worker = {"thread": None}
# 缓存寿命用单调时钟计算：系统时间被往回调整时，缓存不会被当成永远新鲜
_cache = {"mono": float("-inf"), "at": 0.0, "payload": None}
_last_sample = {"at": 0}  # 最近一次真正读到数据的时刻（墙钟，用于展示）
_last_device: dict = {}   # 最近一次成功读到的设备快照，用于键盘休眠时继续展示


def build_frame(command: int, data: bytes = b"", seq: int = 0) -> bytes:
    body = [0x01, 0x03, len(data), command & 0xFF, (command >> 8) & 0xFF, 0x00, seq & 0xFF]
    body += list(data)
    xor = 0
    for b in body[1:]:
        xor ^= b
    frame = bytes([REPORT_ID] + body + [xor & 0xFF])
    return frame + bytes(REPORT_SIZE - len(frame))


def parse_reply(buf) -> dict | None:
    """按 报告ID / 版本 / 命令 / 长度 / 电量范围 判定，不校验校验和。

    实测回包的校验和是「版本..数据」的异或（含 version），与驱动侧
    「flags..数据」的算法差一个 version 字节；两种口径都出现过，
    为避免版本差异导致误拒，这里只做结构校验。
    """
    b = bytes(buf)
    if len(b) < 10 or b[0] != REPORT_ID or b[1] != 0x01:
        return None
    length = b[3]
    command = b[4] | (b[5] << 8)
    if command != CMD_BATTERY or length < 2 or 8 + length > len(b):
        return None
    level = b[9]
    if level > 100:
        return None
    state = b[8]
    return {"battery": level, "chargeState": CHARGING.get(state, "unknown"),
            "charging": state == 1}


def is_target(entry: dict) -> bool:
    """只有这台接收器的这个集合会被打开。其余设备一律跳过，不发任何报文。"""
    return (
        entry.get("vendor_id") == TARGET_VID
        and entry.get("product_id") == TARGET_PID
        and entry.get("usage_page") == TARGET_USAGE_PAGE
        and entry.get("usage") == TARGET_USAGE
        and entry.get("interface_number") == TARGET_INTERFACE
    )


_enum_cache = {"mono": float("-inf"), "entries": None}
ENUM_TTL = 30.0          # 枚举结果缓存 30 秒：hid.enumerate 一次约 10ms，不必每 5 秒都跑
_kb_backoff = {"until": 0.0}
KB_SLEEP_BACKOFF = 15.0  # 键盘整轮无应答后，这段时间内直接复用上次结论（不打开、不发帧）


def target_collections(force: bool = False):
    """本机型的接收器集合（缓存 ENUM_TTL 秒）。设备插拔后最多等 30 秒或 force 刷新。"""
    now = time.monotonic()
    if not force and _enum_cache["entries"] is not None and now - _enum_cache["mono"] < ENUM_TTL:
        return _enum_cache["entries"]
    # 枚举时就带上 VID/PID，缩小到本机型；再用 is_target 复核接口与厂商集合。
    entries = [d for d in hid.enumerate(TARGET_VID, TARGET_PID) if is_target(d)]
    _enum_cache["mono"], _enum_cache["entries"] = now, entries
    return entries


def describe_targets():
    """只做枚举，不打开设备、不发报文，供 /diag 使用。"""
    return [{
        "path": d.get("path", b"").decode(errors="replace") if isinstance(d.get("path"), bytes) else d.get("path"),
        "vid": f"{d['vendor_id']:04x}",
        "pid": f"{d['product_id']:04x}",
        "usage_page": f"{d['usage_page']:04x}",
        "usage": f"{d['usage']:02x}",
        "interface": d.get("interface_number"),
    } for d in target_collections()]


def read_device(entry: dict) -> dict:
    if not is_target(entry):
        return {"online": False, "code": "skipped", "reason": "非目标设备，已跳过"}
    dev = hid.device()
    try:
        dev.open_path(entry["path"])
    except (OSError, IOError) as exc:
        return {"online": False, "code": "open-failed", "reason": f"打开失败：{exc}"}
    try:
        dev.set_nonblocking(1)
        frame = build_frame(CMD_BATTERY)
        for _ in range(ATTEMPTS):
            try:
                sent = dev.write(frame)
            except (OSError, ValueError) as exc:
                return {"online": False, "code": "write-failed", "reason": f"发送失败：{exc}"}
            if sent != REPORT_SIZE:
                return {"online": False, "code": "write-failed", "reason": f"报文被截断：{sent}/{REPORT_SIZE}"}
            deadline = time.time() + 0.3
            while time.time() < deadline:
                try:
                    resp = dev.read(REPORT_SIZE, timeout_ms=READ_TIMEOUT_MS)
                except (OSError, ValueError):
                    break
                got = parse_reply(resp) if resp else None
                if got:
                    return {"online": True, **got}
        return {"online": False, "code": "no-answer", "reason": "设备没有回应（键盘可能休眠）"}
    finally:
        try:
            dev.close()
        except Exception:
            pass


def _collect_hid() -> dict:
    """真正的 HID 采集（键盘私有协议 + 罗技 HID++），只在采集线程/显式调用时执行。"""
    devices, errors = [], []
    targets = target_collections()
    if not targets:
        errors.append({"id": f"{TARGET_VID:04x}:{TARGET_PID:04x}", "name": "迈从 G98 V3 接收器",
                       "code": "not-connected", "reason": "没有枚举到接收器"})
    kb_asleep = _kb_backoff["until"] > time.monotonic()
    for entry in targets:
        name = (entry.get("product_string") or "").strip() or "迈从 G98 V3 2.4G"
        if kb_asleep:
            # 刚确认读不到：这轮不打开设备，直接复用上次读数并标旧
            if _last_device:
                devices.append({**_last_device, "stale": True})
            else:
                errors.append({"id": f"{TARGET_VID:04x}:{TARGET_PID:04x}", "name": name,
                               "code": "no-answer", "reason": "接收器在，键盘可能休眠（按键唤醒即可）"})
            continue
        reading = read_device(entry)
        if reading.get("online"):
            snapshot = {
                "id": f"{TARGET_VID:04x}:{TARGET_PID:04x}",
                "name": name,
                "kind": "keyboard",
                "link": "2.4G",
                **reading,
                "stale": False,
                "sampled": int(time.time()),      # 这台设备自己的采样时刻
            }
            devices.append(snapshot)
            _last_device.clear()
            _last_device.update(snapshot)
            _kb_backoff["until"] = 0.0
        else:
            if reading.get("code") in ("no-answer", "open-failed", "write-failed"):
                _kb_backoff["until"] = time.monotonic() + KB_SLEEP_BACKOFF
            errors.append({"id": f"{TARGET_VID:04x}:{TARGET_PID:04x}", "name": name,
                           "code": reading.get("code"), "reason": reading.get("reason")})
            # 接收器还在，只是这一轮没回应（键盘休眠等）：继续给出上次读数并标 stale，
            # 避免宿主把常驻位当"离线"撤下，导致电量条忽隐忽现
            if _last_device:
                devices.append({**_last_device, "stale": True})
    now = int(time.time())
    # —— 鼠标（罗技 G304X，HID++）：合并进同一份 payload，岛仔插件取列表即可看到两台设备
    # 键盘排在前面（devices[0]），保持旧插件「只看第一台」时的兼容行为。
    # 有线设备无电池（no-battery-feature）属于正常情况而非错误，不上报 offline，
    # 保证鼠标无信息时 payload 与旧版键盘托盘逐字节一致，避免插件误判。
    try:
        _lg = logitech_hidpp.collect()
        # 罗技设备同样带自己的采样时刻（本轮读到的就是现在）
        for _d in (_lg.get("devices") or []):
            if not _d.get("stale"):
                _d.setdefault("sampled", int(time.time()))
        devices.extend(_lg.get("devices") or [])
        errors.extend(e for e in (_lg.get("offline") or [])
                      if e.get("code") not in ("no-battery-feature",))
    except Exception:
        errors.append({"id": "logitech", "name": "罗技无线鼠标", "code": "reader-error",
                       "reason": "罗技读取模块异常"})
    # 任一设备本轮新鲜，就刷新全局 sampled（供只看 sampled 的旧客户端用）
    _fresh_devs = [d for d in devices if not d.get("stale") and isinstance(d.get("sampled"), int)]
    if _fresh_devs:
        _last_sample["at"] = max(d["sampled"] for d in _fresh_devs)
    return {
        "ok": bool(devices),
        "fresh": bool(_fresh_devs),
        "updated": now,                          # 本次采集时刻
        "sampled": _last_sample["at"] or None,   # 最近一次真正读到数据的时刻，供插件判断新旧
        "devices": devices,
        "offline": errors,
        "bridge": "mchose-g98v3-battery 1.1.0",
    }


def collect(force: bool = False) -> dict:
    """同步采集一次并更新缓存。HID 访问串行化（_hid），与 HTTP 读缓存互不阻塞。"""
    t0 = time.time()
    with _hid:
        payload = _collect_hid()
    with _lock:
        _cache["mono"], _cache["at"], _cache["payload"] = time.monotonic(), time.time(), payload
    took_ms = (time.time() - t0) * 1000
    if took_ms > 800:                      # 只在明显变慢时落日志（设备休眠/被占用）
        log("采集耗时 %.0fms（设备可能休眠）" % took_ms)
    return payload


def _worker_loop():
    while True:
        interval = WORKER_INTERVAL
        try:
            payload = collect()
            # 有设备休眠/离线时拉长间隔：HID 空转没有意义，也减少 USB 打扰
            if not payload.get("fresh"):
                interval = IDLE_INTERVAL
        except Exception:
            log("后台采集异常：\n" + traceback.format_exc())
        _wake.wait(interval)
        _wake.clear()


def start_worker() -> None:
    """启动后台采集线程（幂等）。HTTP 只读缓存，采集慢也不会拖慢请求。"""
    th = _worker["thread"]
    if th is not None and th.is_alive():
        return
    _worker["thread"] = threading.Thread(target=_worker_loop, daemon=True, name="battery-collect")
    _worker["thread"].start()


def peek_cache() -> dict | None:
    """只读缓存，绝不触发采集；缓存为空时返回 None。供 /diag 使用。"""
    with _lock:
        return _cache["payload"]


def cached_collect(force: bool = False) -> dict:
    """返回缓存快照，永不阻塞在 HID 上；force=True 只唤醒后台线程立即采集。

    之前 HTTP 请求在锁内同步采集：键盘休眠时一次采集要 ~2 秒，插件端请求超时 →
    判桥接离线 → 任务栏电量条消失十几秒。现在采集全部交给后台线程，
    接口响应稳定在毫秒级；首次请求（缓存仍为空）才同步采集一次。
    """
    start_worker()
    if force:
        _wake.set()
    with _lock:
        payload = _cache["payload"]
    if payload is None:
        payload = collect()
    return payload


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):  # 保持安静
        pass

    def _send(self, code: int, body: bytes, ctype: str):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        try:
            if path in ("/", "/status"):
                body = json.dumps(cached_collect(), ensure_ascii=False).encode("utf-8")
                self._send(200, body, "application/json; charset=utf-8")
            elif path == "/diag":
                # 只回放缓存 + 枚举结果：不打开设备、不发报文，也不触发采集
                payload = {
                    "target": {
                        "vid": f"{TARGET_VID:04x}", "pid": f"{TARGET_PID:04x}",
                        "usage_page": f"{TARGET_USAGE_PAGE:04x}", "usage": f"{TARGET_USAGE:02x}",
                        "interface": TARGET_INTERFACE,
                    },
                    "matched": describe_targets(),
                    # 罗技侧范围报告：会被打开的集合 / 被跳过的集合与原因（只枚举，不打开）
                    "logitech_scope": logitech_hidpp.scope_report(),
                    "status": peek_cache(),          # 无缓存时为 null，绝不现场查询
                    "cachedAt": int(_cache["at"]) or None,
                    "log": LOG_PATH,
                }
                self._send(200, json.dumps(payload, ensure_ascii=False, indent=1).encode("utf-8"),
                           "application/json; charset=utf-8")
            else:
                self._send(404, b'{"error":"not found"}', "application/json; charset=utf-8")
        except Exception:
            log("request failed:\n" + traceback.format_exc())
            try:
                self._send(500, b'{"ok":false,"error":"bridge error"}', "application/json; charset=utf-8")
            except Exception:
                pass


def log(msg: str):
    """pythonw 没有控制台，异常只能落到文件里。超过 256 KiB 就轮换一次。"""
    try:
        if os.path.exists(LOG_PATH) and os.path.getsize(LOG_PATH) > 256 * 1024:
            os.replace(LOG_PATH, LOG_PATH + ".1")
        with open(LOG_PATH, "a", encoding="utf-8") as fh:
            fh.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")
    except Exception:
        pass


class ExclusiveServer(ThreadingHTTPServer):
    # 同一端口只允许一个实例绑定：避免第二个进程"假成功"后请求被旧进程接走
    allow_reuse_address = False


def main():
    try:
        server = ExclusiveServer((HOST, PORT), Handler)
    except OSError as exc:
        log(f"start failed on {HOST}:{PORT}: {exc}")
        raise
    log(f"listening on http://{HOST}:{PORT}/status")
    try:
        server.serve_forever()
    except Exception:
        log("crashed:\n" + traceback.format_exc())
        raise


if __name__ == "__main__":
    main()

```

### logitech_hidpp.py

```python
"""罗技无线设备（G304X 等）HID++ 电量读取。

协议来源：Logitech HID++ 2.0 公开文档 + openlogi.org（经 Logi Options+ 2.8
静态分析交叉核对）+ Solaar。G HUB 后台 (lghub_agent) 读电量走的就是同一套
HID++ 协议，本模块直接对接收器发只读查询，不依赖 G HUB。

线格式（与实测帧核对过，见 C# 项目 mchose-battery-tray 的 --probe --trace 输出）：
  长报文 0x11：[0x11, 设备槽位, 特性索引, (fn<<4)|软件标识, 参数..., 补零到 20]
  应答 echo 同样的槽位/特性/字节 3；错误帧报告 ID 0x8F（槽位为空约 10ms 即回）。

电量来源优先级（与 openlogi/Logi Options+ 一致）：
  0x1004 Unified Battery（有百分比表时直接给 %）
  → 0x1000 Battery Status（旧设备，粗档位）
  → 0x1001 Battery Voltage（只有毫伏值，G304 这类 AA 干电池设备走这条：
     ≥2000mV 按锂电 3500-4186mV 曲线，否则按干电池 1600-900mV 曲线换算）

只发只读查询（ping / 特性查询 / 电量状态），不写任何配置。
"""
from __future__ import annotations

import os
import threading
import time

import hid

VID = 0x046D                    # Logitech
USAGE_PAGE = 0xFF00             # HID++ 厂商页

# 只对下列接收器 PID 打开设备并发送查询（不按 VID 全量扫描）。
# 目前只有 C547 在本项目真机验证过（G304X / LIGHTSPEED）。
# 需要支持其他接收器时，显式设置 LOGITECH_EXTRA_PIDS（逗号分隔十六进制，如 "c539,c52b"），
# 默认不启用未验证设备，避免向未确认的目标发送厂商私有帧。
RECEIVER_PIDS = {
    0xC547: "LIGHTSPEED 接收器（本项目真机验证）",
}
for _extra in os.environ.get("LOGITECH_EXTRA_PIDS", "").replace(" ", "").split(","):
    if _extra:
        try:
            RECEIVER_PIDS[int(_extra, 16)] = "用户显式启用的接收器 PID"
        except ValueError:
            pass
SWID = 0x05                     # 软件标识（字节 3 低半字节，非 0 可过滤设备主动推送）
LONG, SHORT = 20, 7

F_ROOT = 0x0000                 # Root：fn0 查特性索引，fn1 ping
F_NAME = 0x0003                 # Device Name
F_STATUS = 0x1000               # Battery Status（旧）
F_VOLTAGE = 0x1001             # Battery Voltage（毫伏）
F_UNIFIED = 0x1004              # Unified Battery（优先）

CACHE_SECONDS = 15
EXCHANGE_TIMEOUT_MS = 200
SLOTS = range(1, 6)             # 接收器槽位 1..5（空槽位回错误帧，很快）

_lock = threading.Lock()
_cache = {"mono": float("-inf"), "payload": None}
_last: dict = {}                # 最近一次成功读到的设备快照，鼠标休眠时标 stale 续用

STATE_TEXT = {"no-charge": "未充电", "charging": "充电中", "full": "已充满", "unknown": "充电状态未知"}


# ---------- 报文 ----------

def _byte3(fn: int) -> int:
    return ((fn & 0x0F) << 4) | SWID


def _long_request(dev: int, feature: int, fn: int, params: bytes = b"") -> list:
    body = [0x11, dev & 0xFF, feature & 0xFF, _byte3(fn)] + list(params[:11])
    return body + [0] * (LONG - len(body))


def _short_request(dev: int, feature: int, fn: int, params: bytes = b"") -> list:
    body = [0x10, dev & 0xFF, feature & 0xFF, _byte3(fn)] + list(params[:3])
    return body + [0] * (SHORT - len(body))


class _Port:
    """单个 HID 集合上的应答式读写。long 发不出去时自动降级 short。"""

    def __init__(self, entry: dict):
        self.dev = hid.device()
        self.dev.open_path(entry["path"])

    def close(self):
        try:
            self.dev.close()
        except Exception:
            pass

    def exchange(self, request: list, timeout_ms: int = EXCHANGE_TIMEOUT_MS):
        """返回 (report_id, payload)。超时/失败返回 (0, None)；错误帧返回 (0x8F, bytes)。"""
        long_mode = request[0] == 0x11
        try:
            sent = self.dev.write(bytes(request))
        except (OSError, ValueError):
            sent = 0
        if not sent and long_mode:
            return self.exchange(_short_request(request[1], request[2],
                                                (request[3] >> 4) & 0x0F,
                                                bytes(request[4:7])), timeout_ms)
        if not sent:
            return 0, None
        deadline = time.time() + timeout_ms / 1000
        while time.time() < deadline:
            try:
                buf = self.dev.read(32, timeout_ms=30)
            except (OSError, ValueError):
                return 0, None
            if not buf:
                continue
            rid = buf[0]
            if rid in (0x8F, 0x1F):                       # 错误帧：槽位空 / 特性不支持
                return rid, bytes(buf[:8])
            if rid == (0x11 if long_mode else 0x10) and \
                    buf[1] == request[1] and buf[2] == request[2] and buf[3] == request[3]:
                return rid, bytes(buf[:LONG if long_mode else SHORT])
        return 0, None


# ---------- 基础查询 ----------

def _ping(port: _Port, dev: int, timeout_ms: int = EXCHANGE_TIMEOUT_MS) -> int | None:
    """Root fn1 ping。返回 HID++ 主版本号，无应答返回 None。"""
    rid, payload = port.exchange(_long_request(dev, F_ROOT, 1, b"\x00\x00"), timeout_ms=timeout_ms)
    if rid == 0x11 and payload and payload[4] > 0:
        return payload[4]
    return None


def _get_feature(port: _Port, dev: int, fid: int) -> int | None:
    """Root fn0：查特性 ID 对应的运行时索引。0 表示设备不支持。"""
    rid, payload = port.exchange(_long_request(dev, F_ROOT, 0, bytes([(fid >> 8) & 0xFF, fid & 0xFF])))
    if rid == 0x11 and payload:
        return payload[4] or None
    return None


def _device_name(port: _Port, dev: int, idx: int | None) -> str | None:
    if not idx:
        return None
    rid, payload = port.exchange(_long_request(dev, idx, 0))
    if rid != 0x11 or not payload:
        return None
    length = payload[4]
    rid, payload = port.exchange(_long_request(dev, idx, 1, b"\x00"))
    if rid != 0x11 or not payload:
        return None
    chars = bytes(payload[4:4 + min(length or 11, 11)])
    name = chars.decode("ascii", "replace").strip("\x00 ").strip()
    # 只接受可打印的产品名（部分固件返回的是寄存器垃圾数据）
    if name and all(c.isalnum() or c in " +-_.()" for c in name):
        return name
    return None


# ---------- 电量 ----------

def _map_status(v: int) -> str:
    """0x1000/0x1004 状态字节 → 桥接口径。0 放电 1 充电 2 接近充满 3 已充满 4 慢充 5-7 异常。"""
    if v in (1, 2, 4):
        return "charging"
    if v == 3:
        return "full"
    if v == 0:
        return "no-charge"
    return "unknown"


def _pct_from_mv(mv: int) -> int:
    """电压 → 百分比。≥2000mV 视为锂电单节（3500→0%，4186→100%），
    否视为 AA/AAA 干电池（1600→100%，1500→88%，900→0%，干电池平台很平仅作趋势）。"""
    if mv >= 2000:
        if mv >= 4186:
            return 100
        if mv <= 3500:
            return 0
        return int((mv - 3500) * 100 / (4186 - 3500))
    if mv >= 1600:
        return 100
    if mv >= 1500:
        return 88 + int((mv - 1500) * 12 / 100)
    if mv <= 900:
        return 0
    return int((mv - 900) * 88 / 600)


def _battery(port: _Port, dev: int, feats: dict) -> dict | None:
    idx = feats.get(F_UNIFIED)
    if idx:
        _, caps = port.exchange(_long_request(dev, idx, 0))
        has_pct = bool(caps and len(caps) > 5 and (caps[5] & 0x02))   # byte1 bit1 = 有百分比表
        rid, payload = port.exchange(_long_request(dev, idx, 1))
        if rid == 0x11 and payload:
            level, bucket, status = payload[4], payload[5], payload[6]
            pct = level if (has_pct and 0 <= level <= 100) else {8: 100, 4: 70, 2: 35, 1: 10}.get(bucket)
            if pct is not None or has_pct:
                return {"battery": pct, "chargeState": _map_status(status),
                        "charging": status in (1, 2, 4)}
    idx = feats.get(F_STATUS)
    if idx:
        rid, payload = port.exchange(_long_request(dev, idx, 0))
        if rid == 0x11 and payload:
            level, status = payload[4], payload[6]
            if 0 <= level <= 100:
                return {"battery": level, "chargeState": _map_status(status),
                        "charging": status in (1, 2, 4)}
    idx = feats.get(F_VOLTAGE)
    if idx:
        rid, payload = port.exchange(_long_request(dev, idx, 0))
        if rid == 0x11 and payload:
            mv = (payload[4] << 8) | payload[5]
            flags = payload[6]
            ext, cs = flags & 0x80, flags & 0x07
            if not ext:
                state, charging = "no-charge", False
            elif cs == 0:
                state, charging = "charging", True
            elif cs == 1:
                state, charging = "full", False
            elif cs == 2:
                state, charging = "no-charge", False
            else:
                state, charging = "unknown", False
            return {"battery": _pct_from_mv(mv), "chargeState": state,
                    "charging": charging, "voltage_mv": mv}
    return None


# ---------- 设备发现与采集 ----------

def _scan(entries=None) -> tuple[list, list]:
    """枚举并分类：返回 (会被打开的集合, 被跳过的集合及原因)。只枚举，不打开、不发帧。

    entries 可注入（测试用假 HID 列表），默认读真实枚举结果。
    """
    targets, skipped = [], []
    for d in (entries if entries is not None else hid.enumerate(VID, 0)):
        pid = d.get("product_id")
        prod = (d.get("product_string") or "").strip()
        up, usage = d.get("usage_page"), d.get("usage")
        if up != USAGE_PAGE or usage not in (0x01, 0x02):
            continue
        is_receiver = "receiver" in prod.lower()
        if not is_receiver:
            skipped.append({"pid": f"{pid:04x}", "product": prod, "usage": usage,
                            "reason": "非接收器（直连设备一律不打开）"})
            continue
        if pid not in RECEIVER_PIDS:
            skipped.append({"pid": f"{pid:04x}", "product": prod, "usage": usage,
                            "reason": "接收器 PID 不在白名单"})
            continue
        if usage != 0x02:                       # 接收器的 HID++ 配置接口，只开这一个
            skipped.append({"pid": f"{pid:04x}", "product": prod, "usage": usage,
                            "reason": "只打开接收器的配置集合（usage 0x02）"})
            continue
        targets.append(d)
    return targets, skipped


def _collections() -> list:
    return _scan()[0]


def scope_report() -> dict:
    """供 /diag 与代码审查使用：不打开设备，说明哪些集合会被打开、哪些被跳过。"""
    targets, skipped = _scan()
    return {
        "allowed_receiver_pids": {f"{k:04x}": v for k, v in RECEIVER_PIDS.items()},
        "would_open": [{"pid": f"{d['product_id']:04x}",
                        "product": (d.get("product_string") or "").strip(),
                        "usage": d.get("usage"), "path": str(d.get("path"))[:24] + "…"}
                       for d in targets],
        "skipped": skipped,
    }


_slot_hint: dict = {}      # path -> 上次应答的槽位，命中时只探这一个
_sleep_until: dict = {}    # path -> 休眠退避到期时刻（monotonic），期间不再打开
SLEEP_BACKOFF = 25.0       # 秒：整轮无人应答后，这段时间内直接复用上次结论
SWEEP_TIMEOUT_MS = 120     # 扫描空槽位用的短超时（设备醒着时约 10ms 就回）


def _read_device(port: _Port, dev: int, fallback: str, timeout_ms: int = EXCHANGE_TIMEOUT_MS) -> dict | None:
    if _ping(port, dev, timeout_ms) is None:
        return None
    feats = {fid: _get_feature(port, dev, fid)
             for fid in (F_UNIFIED, F_STATUS, F_VOLTAGE, F_NAME)}
    name = _device_name(port, dev, feats.get(F_NAME)) or fallback
    bat = _battery(port, dev, feats)
    if bat is None:
        return {"online": False, "code": "no-battery-feature",
                "reason": "在线但无电量特性（有线设备或无电池）", "name": name}
    kind = "keyboard" if ("key" in name.lower() or "board" in name.lower()) else "mouse"
    snap = {"online": True, "name": name, "kind": kind}
    snap.update(bat)
    return snap


def collect(force: bool = False) -> dict:
    """枚举所有罗技 HID++ 设备并读电量。带 15 秒缓存（mono 时钟）。"""
    with _lock:
        if not force and _cache["payload"] is not None and \
                time.monotonic() - _cache["mono"] < CACHE_SECONDS:
            return _cache["payload"]
        devices, errors = [], []
        receivers_seen = 0
        direct_seen = 0
        now_mono = time.monotonic()
        for entry in _collections():
            product = (entry.get("product_string") or "").strip()
            is_receiver = "receiver" in product.lower()
            receivers_seen += 1 if is_receiver else 0
            direct_seen += 0 if is_receiver else 1
            fallback = product if product and not is_receiver else "罗技无线设备"
            try:
                port = _Port(entry)
            except (OSError, IOError):
                errors.append({"id": "logitech", "name": fallback, "code": "open-failed",
                               "reason": "接收器被其他程序独占"})
                continue
            key = entry.get("path")
            if _sleep_until.get(key, 0) > now_mono:
                port.close()                          # 退避期内不打开、不发帧
                if _last:
                    devices.append({**_last, "stale": True, "reason": "设备休眠，暂无读数"})
                else:
                    errors.append({"id": "logitech", "name": fallback, "code": "no-answer",
                                   "reason": "接收器在，设备可能休眠（动一下鼠标即可恢复）"})
                continue
            try:
                if is_receiver:
                    hint = _slot_hint.get(key)
                    order = ([hint] if hint else []) + [s for s in SLOTS if s != hint]
                else:
                    order = [0xFF]
                hit = False
                for di in order:
                    # 已知槽位用标准超时；盲扫空槽位用短超时，省掉无谓等待
                    info = _read_device(port, di, fallback,
                                        EXCHANGE_TIMEOUT_MS if di == _slot_hint.get(key) else SWEEP_TIMEOUT_MS)
                    if info is None:
                        continue                      # 空槽位：错误帧/无应答，正常
                    if info.get("online"):
                        snap = {"id": f"logitech:{di}:{product}", "link": "LIGHTSPEED" if is_receiver else "USB"}
                        snap.update(info)
                        devices.append(snap)
                        _last.clear()
                        _last.update(snap)
                        _slot_hint[key] = di
                        _sleep_until.pop(key, None)
                        hit = True
                        break                         # 命中即停：这台接收器已拿到电量
                    else:
                        errors.append({"id": "logitech", "name": info["name"],
                                       "code": info.get("code"), "reason": info.get("reason")})
                        if _last:
                            devices.append({**_last, "stale": True})
                if not hit and is_receiver:
                    _sleep_until[key] = now_mono + SLEEP_BACKOFF   # 整轮无人应答 → 退避
            finally:
                port.close()
        # 同一物理设备可能同时暴露 usage1/usage2 两个集合且都能应答：按名字去重
        seen, uniq = set(), []
        for d in devices:
            key = (d.get("name"), d.get("kind"))
            if key not in seen:
                seen.add(key)
                uniq.append(d)
        devices = uniq
        if not devices and not errors and _last:
            devices.append({**_last, "stale": True, "reason": "设备休眠，暂无读数"})
        if not devices and not errors:
            # 接收器在、但槽位全不应答：设备休眠（按键/移动即可唤醒），不是没插接收器
            if receivers_seen or direct_seen:
                errors.append({"id": "logitech", "name": "罗技无线鼠标（G304X）",
                               "code": "no-answer",
                               "reason": "接收器在，设备可能休眠（动一下鼠标即可恢复）"})
            else:
                errors.append({"id": "logitech", "name": "罗技无线鼠标（G304X）",
                               "code": "not-connected", "reason": "没有枚举到罗技 HID 接收器/设备"})
        payload = {"devices": devices, "offline": errors}
        if devices and not any(d.get("stale") for d in devices):
            _cache["mono"], _cache["payload"] = time.monotonic(), payload
            return payload
        _cache["payload"] = payload                  # 失败也缓存，避免每个请求都打设备
        _cache["mono"] = time.monotonic()
        return payload


def probe() -> str:
    """--probe 用的文本输出。"""
    payload = collect(force=True)
    lines = ["[罗技]"]
    for d in payload["devices"]:
        stale = "（旧读数）" if d.get("stale") else ""
        lines.append(f" {d.get('name')}  协议 HID++  电量 {d.get('battery')}%  "
                     f"{STATE_TEXT.get(d.get('chargeState'), '?')}  链路 {d.get('link')}{stale}")
    for e in payload["offline"]:
        lines.append(f" {e.get('name')}  未读到：{e.get('reason')}")
    return "\n".join(lines)


if __name__ == "__main__":
    print(probe())

```
