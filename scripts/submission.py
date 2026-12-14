"""从 Git 对象读取投稿并做静态检查。"""
import json
from pathlib import Path
import re
import struct
import subprocess
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_ID = re.compile(r"[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+")
VERSION = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")
USB_ID = re.compile(r"[0-9a-fA-F]{4}")
WIRELESS_ID = "daozai.wireless-receivers"
WIRELESS_ENTRY = "wireless-receivers.json"
WIRELESS_BATTERY_PROTOCOLS = (
    "compx", "logitech-hidpp-2", "endgame-xm2we", "hyperx-cloud-ii-core",
    "hyperx-cloud-iii-s", "hyperx-cloud-alpha-2", "steelseries-nova-7",
    "steelseries-nova-elite", "mouse-feature-83", "vaxee-4k",
    "mchose-m7-ultra", "mchose-a5-pro-max",
)
MAIL_VIEW_ENTRY = "mail-view.json"
MATERIAL_ENTRY = re.compile(r"[a-zA-Z0-9_-]+\.wgsl")
MATERIAL_LIMIT = 64 * 1024
PACKAGE_FILES = {
    "plugin.json": 32 * 1024,
    "main.js": 256 * 1024,
    "shortcuts.json": 4 * 1024,
    WIRELESS_ENTRY: 256 * 1024,
    "cover.png": 256 * 1024,
}
SHORTCUT_PAGES = {
    "music", "focus", "health", "shelf", "tasks", "mail", "quota", "calendar",
    "weather", "performance", "wireless",
}
SHORTCUT_COLOR = re.compile(r"#[0-9A-Fa-f]{6}")
NAVIGATION_AXES = {"M": (0, 1), "L": (0, 1), "H": (0,), "V": (1,),
                   "Q": (0, 1, 0, 1), "C": (0, 1, 0, 1, 0, 1), "Z": ()}
NAVIGATION_NUMBER = re.compile(
    r"[ \t\r\n]*([+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?)[ \t\r\n]*,?"
)
OPTIONAL_FILES = {"README.md", "LICENSE", "LICENSE.txt"}
SCRIPT_OWNERS = {"tasks": {"card"}, "status": {"status.page"}, "quota": {"quota.source"}, "pages": {"island.pinned"}}
SCRIPT_CAPABILITIES = {
    "status.page", "status.canvas", "appearance.christmas", "island.pinned", "action", "event", "notice",
    "timer", "storage", "settings", "card", "calendar.marker", "quota.source", "input.state",
    "navigation.goto", "quota.read", "apps.launch", "selection.read", "browser.open",
}
DOMAIN = re.compile(r"(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")
CONTROL_ID = re.compile(r"[a-z][a-z0-9_-]{0,39}")
WINDOWS_DEVICE = re.compile(r"CON|PRN|AUX|NUL|(?:COM|LPT)[1-9]", re.IGNORECASE)
DATA_LIMIT = 64 * 1024
IMAGE_TOTAL_LIMIT = 512 * 1024


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, stdout=subprocess.PIPE,
    ).stdout


def version(value):
    if not isinstance(value, str) or len(value) > 32 or not VERSION.fullmatch(value):
        raise ValueError("版本号必须为 major.minor.patch")
    numbers = tuple(map(int, value.split(".")))
    if max(numbers) > 2**32 - 1:
        raise ValueError("版本号超出支持范围")
    return numbers


def check_cover(cover):
    if (len(cover) < 45 or not cover.startswith(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR")
            or not cover.endswith(b"\0\0\0\0IEND\xaeB`\x82")):
        raise ValueError("封面必须为完整的 PNG 图片")
    width, height = struct.unpack(">II", cover[16:24])
    if not (0 < width <= 1920 and 0 < height <= 1080):
        raise ValueError("封面尺寸必须小于或等于 1920 × 1080")


def check_shortcuts(raw):
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, dict) or data.keys() != {"colors"}:
        raise ValueError("shortcuts.json 必须只包含 colors")
    colors = data["colors"]
    if not isinstance(colors, dict) or not colors or colors.keys() - SHORTCUT_PAGES:
        raise ValueError("请至少为一个已知功能页设置配色")
    if any(not isinstance(color, str) or not SHORTCUT_COLOR.fullmatch(color) for color in colors.values()):
        raise ValueError("快捷切换配色必须使用 #RRGGBB 格式")


def check_wireless(payload, manifest):
    data = json.loads(payload.decode("utf-8"))
    if (not isinstance(data, dict) or data.keys() != {"id", "api_version", "version", "receivers"}
            or data["id"] != manifest["id"] or type(data["api_version"]) is not int
            or data["api_version"] not in (1, 2) or data["version"] != manifest["version"]
            or not isinstance(data["receivers"], list)):
        raise ValueError("接收器识别表的 ID、接口版本、包版本或格式不符")
    required = {"vid", "pid", "name"}
    allowed = required | {"battery_protocol"} if data["api_version"] == 2 else required
    seen = set()
    for row in data["receivers"]:
        if not isinstance(row, dict) or not required <= row.keys() <= allowed:
            raise ValueError("接收器条目字段与接口版本不符")
        if "battery_protocol" in row and row["battery_protocol"] not in WIRELESS_BATTERY_PROTOCOLS:
            raise ValueError("接收器电量协议无效")
        vid, pid, name = row["vid"], row["pid"], row["name"]
        if not all(isinstance(value, str) and USB_ID.fullmatch(value) for value in (vid, pid)) or vid == "0000":
            raise ValueError("接收器 VID/PID 无效")
        if (not isinstance(name, str) or not 0 < len(name) <= 64 or name.strip() != name
                or any(unicodedata.category(char) in {"Cc", "Cs"} for char in name)):
            raise ValueError("接收器名称无效")
        pair = (vid.upper(), pid.upper())
        if pair in seen:
            raise ValueError("接收器识别表有重复的 VID/PID")
        seen.add(pair)


def check_mail_view(raw, manifest):
    def valid_text(value):
        return isinstance(value, str) and bool(value.strip()) and len(value) <= 80

    if manifest.keys() - {
        "id", "name", "author", "version", "api", "runtime", "entry", "cover", "owner",
        "capabilities", "dataVersion", "permissions", "settings", "refreshSeconds",
    }:
        raise ValueError("邮箱视图包含不支持的清单字段")
    refresh = manifest.get("refreshSeconds", 60)
    if type(refresh) is not int or refresh != 60:
        raise ValueError("邮箱视图 refreshSeconds 必须为默认的 60 秒")
    capabilities = manifest.get("capabilities")
    if capabilities not in (["mail.view"], ["mail.view", "settings"], ["settings", "mail.view"]):
        raise ValueError("邮箱视图须声明 mail.view 能力，可选 settings 能力")
    settings = manifest.get("settings")
    if not isinstance(settings, list) or len(settings) > 32:
        raise ValueError("邮箱视图 settings 必须是最多 32 项的列表")
    if settings and "settings" not in capabilities:
        raise ValueError("邮箱视图有设置时须声明 settings 能力")

    layout = load_json(raw, MAIL_VIEW_ENTRY, reject_duplicate_keys=True)
    if not isinstance(layout, dict) or layout.keys() - {"version", "showUnread", "startDateSetting", "aliasesSetting"}:
        raise ValueError("邮箱视图入口包含不支持的字段")
    if type(layout.get("version")) is not int or layout["version"] != 1:
        raise ValueError("邮箱视图入口版本必须为 1")
    if type(layout.get("showUnread")) is not bool:
        raise ValueError("邮箱视图入口 showUnread 必须为布尔值")

    fields = {}
    for field in settings:
        if (not isinstance(field, dict) or not isinstance(key := field.get("key"), str)
                or not CONTROL_ID.fullmatch(key) or key in fields or not valid_text(field.get("label"))):
            raise ValueError("邮箱视图设置的键和标签必须有效，且不能重复")
        fields[key] = field

    field_keys = {"key", "label", "type", "default"}
    for name, kind in (("startDateSetting", "date"), ("aliasesSetting", "list")):
        key = layout.get(name)
        if key is None:
            continue
        field = fields.get(key) if isinstance(key, str) else None
        if field is None or field.get("type") != kind:
            raise ValueError(f"邮箱视图入口 {name} 须引用已声明的 {kind} 设置")
        if kind == "date":
            if field.keys() != field_keys or field["default"] != "0001-01-01":
                raise ValueError("邮箱视图起始日期默认必须为 0001-01-01（不限日期）")
        else:
            if field.keys() != field_keys | {"maxItems", "item"} or field["default"] != "[]":
                raise ValueError("邮箱别名须使用默认空列表")
            if type(field["maxItems"]) is not int or not 1 <= field["maxItems"] <= 20:
                raise ValueError("邮箱别名 maxItems 必须为 1 至 20 的整数")
            items = field["item"]
            if (not isinstance(items, list) or len(items) != 2 or not all(
                isinstance(item, dict) and field_keys <= item.keys() <= field_keys | {"multiline"}
                and item["key"] in ("address", "alias") and item["type"] == "text"
                and type(item.get("multiline", False)) is bool
                and valid_text(item["label"]) and valid_text(item["default"])
                and (not item.get("multiline") or all(
                    char == "\n" or unicodedata.category(char) != "Cc" for char in item["default"]
                ))
                for item in items
            ) or {item["key"] for item in items} != {"address", "alias"}):
                raise ValueError("邮箱别名须包含 address 和 alias 两个文本字段")


def valid_package_path(name):
    return (isinstance(name, str) and bool(name) and ".." not in name
            and not any(unicodedata.category(char) in {"Cc", "Cs"} or char in '\\:*?"<>|' for char in name)
            and all(part and not part.startswith((".", " ")) and not part.endswith((".", " "))
                    and not WINDOWS_DEVICE.fullmatch(part.split(".")[0]) for part in name.split("/")))


def check_file_names(names, field, extensions):
    if not isinstance(names, list) or any(
        not valid_package_path(name) or "/" in name or not name.endswith(extensions)
        or name.lower() == "plugin.json"
        for name in names
    ) or len({name.casefold() for name in names}) != len(names):
        raise ValueError(f"{field} 必须列出互不重复的包内文件名")


def check_refresh(value, field, minimum=60):
    if type(value) is not int or not minimum <= value <= 86400:
        raise ValueError(f"{field} 必须为 {minimum} 至 86400 秒的整数")


def valid_host(host):
    return (isinstance(host, str) and len(host) <= 253 and DOMAIN.fullmatch(host)
            and not host.lower().endswith(".localhost")
            and not re.fullmatch(r"[0-9]+|0x[0-9a-f]*", host.lower().rsplit(".", 1)[-1]))


def check_url(value, hosts, field):
    if (not isinstance(value, str) or len(value) > 2048 or not value.lower().startswith("https://")
            or "#" in value or "\\" in value or any(unicodedata.category(char) == "Cc" for char in value)):
        raise ValueError(f"{field} 必须为使用已声明域名的 HTTPS 地址")
    authority = re.split(r"[/?]", value[8:], maxsplit=1)[0].lower()
    if authority.removesuffix(":443") not in hosts:
        raise ValueError(f"{field} 必须为使用已声明域名的 HTTPS 地址")


def check_loopback_default(value):
    if isinstance(value, str):
        value = value.strip()
        if (len(value.encode("utf-8")) <= 2048 and not any(
            char in "#\\" or unicodedata.category(char) == "Cc" for char in value
        )):
            address = re.fullmatch(r"http://(?:localhost|127\.0\.0\.1|\[::1\])(?::([0-9]{1,5}))?(?:[/?].*)?",
                                   value, flags=re.IGNORECASE | re.ASCII)
            if address and (address[1] is None or 1 <= int(address[1]) <= 65535):
                return
    raise ValueError("loopbackDefaultUrl 必须为有效的 HTTP 回环地址")


def check_loopback_write(manifest, capabilities):
    if manifest["owner"] != "status" or not {"status.page", "action"} <= capabilities:
        raise ValueError("source.write 只适用于声明 action 的独立状态页")
    if type(manifest.get("loopbackBearer", False)) is not bool:
        raise ValueError("loopbackBearer 必须为布尔值")
    sources = manifest.get("writeSources")
    if not isinstance(sources, list) or not 1 <= len(sources) <= 4:
        raise ValueError("writeSources 必须声明 1 至 4 个回环动作")
    keys = set()
    for source in sources:
        if not isinstance(source, dict) or source.keys() != {"key", "path"}:
            raise ValueError("writeSources 必须提供 key 和 path")
        key, path = source["key"], source["path"]
        if (not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", key) or key in keys
                or not isinstance(path, str) or len(path) > 128
                or not re.fullmatch(r"(?:/[A-Za-z0-9_-]+)+", path)):
            raise ValueError("writeSources 的 key 或 path 无效，key 不可重复")
        keys.add(key)


def check_network(manifest, capabilities):
    permissions = manifest.get("permissions")
    write = permissions == {"source.read": "loopback", "source.write": "loopback"}
    https_post = permissions == {"source.write": "https"}
    loopback = write or permissions == {"source.read": "loopback"}
    if "refreshSeconds" in manifest:
        minimum = 5 if loopback and manifest["owner"] == "status" and "timer" in capabilities else 60
        check_refresh(manifest["refreshSeconds"], "refreshSeconds", minimum)
    if write:
        check_loopback_write(manifest, capabilities)
    elif not https_post and isinstance(permissions, dict) and "source.write" in permissions:
        raise ValueError("permissions 中的 source.write 需要同时声明回环读取权限")
    elif {"writeSources", "loopbackBearer"} & manifest.keys():
        raise ValueError("writeSources 或 loopbackBearer 需要 source.write 权限")
    if "loopbackDefaultUrl" in manifest:
        if not loopback:
            raise ValueError("loopbackDefaultUrl 需要回环读取权限")
        check_loopback_default(manifest["loopbackDefaultUrl"])
    if loopback or permissions == {"source.read": "file"}:
        owner = manifest["owner"]
        if not (owner == "status" or (owner == "quota" and loopback)):
            raise ValueError("permissions 中的本机文件只读权限仅适用于独立状态页，回环只读权限适用于独立状态页和额度来源")
        if "network" in manifest or "attribution" in manifest:
            raise ValueError("本机文件或回环只读权限不能声明 network 或 attribution")
        return
    https = permissions == {"source.read": "https"}
    if permissions != {} and not (https or https_post):
        raise ValueError("permissions 须为无权限，或一种明确的数据源、网络操作权限")
    if "network" not in manifest:
        if https or https_post or "attribution" in manifest:
            raise ValueError("HTTPS 数据源或 attribution 需要 network")
        return

    network = manifest["network"]
    flags = {"userUrl", "userPost", "allowPrivate"}
    if not isinstance(network, dict) or network.keys() - {"hosts", "url", "sources", "minRefreshSeconds", "credential"} - flags:
        raise ValueError("network 必须是网络配置对象")
    user_url = network.get("userUrl", False)
    if any(type(network.get(flag, False)) is not bool for flag in flags):
        raise ValueError("network.userUrl、userPost、allowPrivate 必须为布尔值")
    if https_post != network.get("userPost", False) or https_post and (
            not user_url or manifest["owner"] != "status" or "action" not in capabilities or "minRefreshSeconds" in network):
        raise ValueError("network.userPost 需要独立状态页、点击动作和单一用户授权的 HTTPS 提交权限")
    if network.get("allowPrivate", False) and (not https or user_url or "sources" in network):
        raise ValueError("network.allowPrivate 仅用于单个白名单 HTTPS 读取来源")
    if user_url and (not (https or https_post) or network.get("hosts", []) != [] or {"url", "sources"} & network.keys()):
        raise ValueError("network.userUrl 仅支持用户填写单个 HTTPS 数据源地址")
    if not (https or https_post) and ("action" not in capabilities or network.keys() - flags != {"hosts"}):
        raise ValueError("network 数据源需要 HTTPS 只读权限，打开链接需要 action")
    hosts = network.get("hosts", [])
    if not user_url and (not isinstance(hosts, list) or not 1 <= len(hosts) <= 4 or not all(map(valid_host, hosts))):
        raise ValueError("network.hosts 必须列出 1 至 4 个完整域名")
    hosts = [host.lower() for host in hosts]
    if len(set(hosts)) != len(hosts):
        raise ValueError("network.hosts 存在重复域名")
    if "url" in network:
        check_url(network["url"], hosts, "network.url")
    if "sources" in network:
        sources = network["sources"]
        if "url" in network or not isinstance(sources, list) or not 1 <= len(sources) <= 3:
            raise ValueError("network.sources 必须列出 1 至 3 个独立数据源")
        keys = set()
        for source in sources:
            if not isinstance(source, dict) or source.keys() != {"key", "url"}:
                raise ValueError("network.sources 必须提供 key 和 url")
            key = source["key"]
            if not isinstance(key, str) or not CONTROL_ID.fullmatch(key) or key in keys:
                raise ValueError("network.sources 的 key 无效或重复")
            keys.add(key)
            check_url(source["url"], hosts, "network.sources.url")
    if "minRefreshSeconds" in network:
        check_refresh(network["minRefreshSeconds"], "network.minRefreshSeconds")
    if "credential" in network:
        credential = network["credential"]
        if (not isinstance(credential, dict) or not {"label", "header"} <= credential.keys()
                or credential.keys() - {"label", "header", "prefix"}
                or not all(isinstance(value, str) for value in credential.values())):
            raise ValueError("network.credential 必须声明凭据名称和请求头")
        if user_url:
            label, header, prefix = credential["label"], credential["header"], credential.get("prefix", "")
            if (not label.strip() or len(label) > 80 or any(unicodedata.category(c) == "Cc" for c in label)
                    or not re.fullmatch(r"[A-Za-z0-9!#$%&'*+.^_\x60|~-]{1,64}", header)
                    or header.lower() in {"host", "connection", "content-length", "transfer-encoding", "te",
                                          "upgrade", "trailer", "expect", "accept-encoding",
                                          "proxy-authorization", "proxy-connection"}
                    or not re.fullmatch(r"[ -~]{0,80}", prefix)):
                raise ValueError("network.credential 的名称、请求头或前缀无效")
    if "attribution" in manifest:
        attribution = manifest["attribution"]
        if (not https or not isinstance(attribution, dict) or attribution.keys() - {"label", "url"}
                or not isinstance(label := attribution.get("label"), str) or not label.strip()
                or len(label) > 80 or any(unicodedata.category(char) == "Cc" for char in label)):
            raise ValueError("attribution 必须为 HTTPS 数据源声明来源名称")
        if "url" in attribution:
            check_url(attribution["url"], hosts, "attribution.url")


def valid_status_text(value):
    return (isinstance(value, str) and bool(value.strip()) and len(value) <= 80
            and not any(unicodedata.category(char) in {"Cc", "Cs"} for char in value))


def check_settings_info(manifest, files):
    if "settingsInfo" not in manifest:
        return
    sections = manifest["settingsInfo"]
    if manifest["api"] != 2 or not isinstance(sections, list) or not 1 <= len(sections) <= 4:
        raise ValueError("settingsInfo 需要 API 2，须声明 1 至 4 个只读区")

    def valid_text(value, limit):
        return (isinstance(value, str) and 0 < len(value) <= limit and value == value.strip()
                and not any(unicodedata.category(char) in {"Cc", "Cs"} for char in value))

    allowed_files = {WIRELESS_ENTRY} if manifest["id"] == WIRELESS_ID else set(manifest.get("data", []))
    titles = set()
    for section in sections:
        required = {"title", "source", "labelField"}
        if (not isinstance(section, dict) or not required <= section.keys()
                or section.keys() - required - {"description", "collapsed", "valueFields", "separator"}):
            raise ValueError("settingsInfo 含有无效区块")
        title, source, label = section["title"], section["source"], section["labelField"]
        fields, separator = section.get("valueFields", []), section.get("separator", " ")
        if (not valid_text(title, 80) or title in titles or not valid_text(label, 64)
                or "description" in section and not valid_text(section["description"], 240)
                or type(section.get("collapsed", True)) is not bool
                or not isinstance(fields, list) or len(fields) > 3
                or any(not valid_text(field, 64) for field in fields) or len(fields) != len(set(fields))
                or not isinstance(separator, str) or len(separator) > 8
                or any(unicodedata.category(char) in {"Cc", "Cs"} for char in separator)):
            raise ValueError("settingsInfo 的标题、说明、字段或分隔符无效")
        titles.add(title)
        if (not isinstance(source, dict) or source.keys() - {"file", "rows"}
                or not isinstance(name := source.get("file"), str) or name not in allowed_files
                or "rows" in source and not valid_text(source["rows"], 64)):
            raise ValueError("settingsInfo 须引用已声明的包内数据文件和可选数组字段")
        data = load_json(files[name], name)
        if "rows" in source:
            data = data.get(source["rows"]) if isinstance(data, dict) else None
        if not isinstance(data, list) or len(data) > 256:
            raise ValueError("settingsInfo 数据须为至多 256 行的数组")
        for row in data:
            if (not isinstance(row, dict) or not valid_text(row.get(label), 120)
                    or any(not (valid_text(value := row.get(field), 120) or type(value) in (bool, int, float))
                           for field in fields)):
                raise ValueError("settingsInfo 的行数据字段无效")


def check_navigation_icon(icon):
    if not isinstance(icon, dict) or icon.keys() != {"path", "background"}:
        raise ValueError("navigationIcon 必须包含 path 和 background")
    background, path = icon["background"], icon["path"]
    if not isinstance(background, str) or not SHORTCUT_COLOR.fullmatch(background):
        raise ValueError("navigationIcon.background 须为 #RRGGBB")
    if not isinstance(path, str) or not path.isascii() or len(path) > 1024:
        raise ValueError("navigationIcon.path 最多 1024 个 ASCII 字节")
    whitespace = " \t\r\n"
    path = path.lstrip(whitespace)
    invalid_path = "navigationIcon.path 须以 M 或 m 开始，只支持 M、L、H、V、Q、C、Z"
    if not path.startswith(("M", "m")):
        raise ValueError(invalid_path)
    command = ""
    current = origin = (0.0, 0.0)
    draws = False
    count = 0
    while path:
        if path[0].upper() in NAVIGATION_AXES:
            command, path = path[0], path[1:]
        elif command.upper() == "Z":
            raise ValueError(invalid_path)
        count += 1
        if count > 64:
            raise ValueError("navigationIcon.path 最多 64 条命令")
        kind = command.upper()
        if kind == "Z":
            current = origin
        else:
            coordinates = []
            for axis in NAVIGATION_AXES[kind]:
                match = NAVIGATION_NUMBER.match(path)
                if match is None:
                    raise ValueError(invalid_path)
                path = path[match.end():]
                value = float(match[1])
                if not -2000 <= value <= 2000:
                    raise ValueError("navigationIcon.path 坐标须在 0 到 24 之间")
                resolved = value + current[axis] if command.islower() else value
                # 与宿主一样，将相对坐标转换为 f32 后检查最终位置。
                coordinate, = struct.unpack("<f", struct.pack("<f", resolved))
                if not 0 <= coordinate <= 24:
                    raise ValueError("navigationIcon.path 坐标须在 0 到 24 之间")
                coordinates.append(coordinate)
            if kind == "H":
                current = coordinates[0], current[1]
            elif kind == "V":
                current = current[0], coordinates[0]
            else:
                current = tuple(coordinates[-2:])
            if kind == "M":
                origin = current
                command = "l" if command.islower() else "L"
            else:
                draws = True
        path = path.lstrip(whitespace)
    if not draws:
        raise ValueError("navigationIcon.path 至少需要一条直线或曲线")


def check_canvas_fields(layout, capabilities):
    fields = layout["canvasFields"]
    if not isinstance(fields, list) or len(fields) > 3:
        raise ValueError("canvasFields 必须为最多 3 项的数组")
    if fields and (not {"status.canvas", "action"} <= capabilities
                   or not any(component["type"] == "canvas" for component in layout["components"])):
        raise ValueError("canvasFields 需要 canvas 组件以及 status.canvas 和 action 能力")

    keys = set()
    for field in fields:
        if (not isinstance(field, dict) or not {"key", "rect"} <= field.keys()
                or field.keys() - {"key", "rect", "placeholder", "action"}):
            raise ValueError("canvasFields 每项必须提供 key 和 rect")
        key, rect = field["key"], field["rect"]
        if (not isinstance(key, str) or not CONTROL_ID.fullmatch(key) or key in keys
                or not isinstance(rect, list) or len(rect) != 4 or not all(type(value) is int for value in rect)):
            raise ValueError("canvasFields 的键与位置无效，键不能重复")
        x, y, width, height = rect
        if x < 0 or y < 0 or width <= 0 or height <= 0 or x + width > 387 or y + height > 360:
            raise ValueError("canvasFields 输入框必须位于 387 × 360 的画布内容范围内")
        if "placeholder" in field and not valid_status_text(field["placeholder"]):
            raise ValueError("canvasFields 的 placeholder 必须为 1 至 80 字的提示")
        if "action" in field and (not isinstance(field["action"], str) or not CONTROL_ID.fullmatch(field["action"])):
            raise ValueError("canvasFields 的 action 必须为有效动作 ID")
        keys.add(key)


def check_status_layout(layout, capabilities):
    if "status.page" not in capabilities:
        raise ValueError("statusLayout 需要同时声明 status.page")
    if (not isinstance(layout, dict) or layout.keys() - {"components", "style", "canvasFields"}
            or not isinstance(layout.get("components"), list) or not 1 <= len(layout["components"]) <= 10
            or ("style" in layout and not isinstance(layout["style"], dict))):
        raise ValueError("statusLayout 必须包含 1 至 10 个组件")
    component_types = {
        "state", "summary", "alert", "updated_at", "actions", "fields", "list", "chart", "text",
        "badge", "counter", "clock", "countdown", "progress", "metrics", "canvas",
    }
    for component in layout["components"]:
        if (not isinstance(component, dict) or not isinstance(kind := component.get("type"), str)
                or kind not in component_types):
            raise ValueError("statusLayout 包含无效的组件")
        if kind == "canvas" and "status.canvas" not in capabilities:
            raise ValueError("画布组件需要声明 status.canvas")
        if kind in {"actions", "fields"} and "action" not in capabilities:
            raise ValueError("按钮和表单组件需要声明 action")
    if "canvasFields" in layout:
        check_canvas_fields(layout, capabilities)


def check_script(manifest):
    owner = manifest.get("owner")
    if not isinstance(owner, str) or owner not in SCRIPT_OWNERS:
        raise ValueError("集市支持待办、状态页、AI 额度和岛上显示归属")
    capabilities = manifest.get("capabilities")
    if not isinstance(capabilities, list) or any(
        not isinstance(name, str) or name not in SCRIPT_CAPABILITIES for name in capabilities
    ):
        raise ValueError("清单含有不支持的脚本能力")
    names = set(capabilities)
    if len(names) != len(capabilities):
        raise ValueError("清单能力重复声明")
    if "quota.source" in names and owner != "quota":
        raise ValueError("quota.source 只适用于 AI 额度归属")
    independent_page = owner == "status" and "status.page" in names
    christmas = "appearance.christmas" in names
    if (christmas != (manifest.get("id") == "daozai.christmas-desktop")
            or christmas and (not independent_page or manifest.get("permissions") != {})):
        raise ValueError("圣诞桌面能力仅适用于官方圣诞桌面插件")
    if owner == "pages" and names - {"island.pinned", "input.state", "settings", "timer", "storage"}:
        raise ValueError("岛上显示插件只能声明常驻内容和对应的辅助能力")
    if "input.state" in names and not (independent_page or owner == "pages" and "island.pinned" in names):
        raise ValueError("input.state 需要岛上显示或独立状态页")
    if "calendar.marker" in names and not independent_page:
        raise ValueError("calendar.marker 只适用于声明了 status.page 的独立状态页插件")
    if "navigationIcon" in manifest:
        if not independent_page:
            raise ValueError("navigationIcon 只适用于声明了 status.page 的独立状态页插件")
        check_navigation_icon(manifest["navigationIcon"])
    for name in ("status.canvas", "action"):
        if name in names and "status.page" not in names:
            raise ValueError(f"{name} 需要同时声明 status.page")
    if not names & SCRIPT_OWNERS[owner]:
        raise ValueError(f"{owner} 归属需要声明 {' 或 '.join(sorted(SCRIPT_OWNERS[owner]))}")
    if "titleAccent" in manifest:
        suffix, title = manifest["titleAccent"], manifest.get("name")
        if ("status.page" not in names or not valid_status_text(suffix)
                or not isinstance(title, str) or not title.endswith(suffix) or not title.removesuffix(suffix).strip()):
            raise ValueError("titleAccent 必须是状态页插件名称的一段非空末尾文字")
    events = manifest.get("events", [])
    if (("events" in manifest) != ("event" in names) or "event" in names and (
            not isinstance(events, list) or not events
            or any(event not in ("focus.finished", "keyboard.key", "selection.triggered") for event in events)
            or len(set(events)) != len(events))):
        raise ValueError("声明 event 时须在 events 中订阅支持的事件，每种事件只能声明一次")
    selection = "selection.triggered" in events
    if selection != ("selection.read" in names) or selection and not independent_page:
        raise ValueError("selection.read 须由独立状态页订阅 selection.triggered")
    if "quota.read" in names and not independent_page:
        raise ValueError("quota.read 仅适用于独立状态页")
    if "apps.launch" in names and (not independent_page or "action" not in names):
        raise ValueError("apps.launch 需要独立状态页和 action")
    if "browser.open" in names and "action" not in names:
        raise ValueError("browser.open 需要 action")
    keyboard = "keyboard.key" in events
    if keyboard != ("navigation.goto" in names) or keyboard != ("keyboardKeys" in manifest):
        raise ValueError("键盘切页须同时声明 keyboard.key、navigation.goto 和 keyboardKeys")
    if keyboard:
        keys = manifest["keyboardKeys"]
        if (not independent_page or not isinstance(keys, list) or not 1 <= len(keys) <= 10
                or any(not isinstance(key, str) or not re.fullmatch(r"[0-9]", key) for key in keys)
                or len(set(keys)) != len(keys)):
            raise ValueError("navigation.goto 仅适用于独立状态页，keyboardKeys 必须列出不重复的数字键")
    if "timezones" in manifest and type(manifest["timezones"]) is not bool:
        raise ValueError("timezones 必须为布尔值")
    if "minRefreshSeconds" in manifest:
        check_refresh(manifest["minRefreshSeconds"], "minRefreshSeconds")
    if "statusLayout" in manifest:
        check_status_layout(manifest["statusLayout"], names)
    check_network(manifest, names)


def check_material(manifest, source):
    permissions = manifest.get("permissions")
    if (not isinstance(permissions, dict) or permissions.keys() != {"screen.backdrop"}
            or permissions["screen.backdrop"] is not True):
        raise ValueError("材质只允许 screen.backdrop 权限")
    capabilities = manifest.get("capabilities")
    if capabilities not in (["appearance.material"], ["appearance.material", "settings"],
                            ["settings", "appearance.material"]):
        raise ValueError("材质须声明 appearance.material，可选 settings 能力")
    settings = manifest.get("settings")
    if (not isinstance(settings, list) or len(settings) > 32
            or (settings and "settings" not in capabilities)
            or any(not isinstance(field, dict) or field.get("type") != "number" for field in settings)):
        raise ValueError("材质只支持最多 32 个数字设置")
    material = manifest.get("material")
    if (not isinstance(material, dict) or material.keys() - {"controls", "spring", "shadow", "foreground"}
            or type(material.get("controls")) is not bool
            or material.get("foreground", "skin") not in ("skin", "glass")):
        raise ValueError("材质的 controls 和 foreground 参数无效")
    spring = material.get("spring")
    if not isinstance(spring, dict) or spring.keys() != {"stiffness", "damping"}:
        raise ValueError("材质须声明 spring.stiffness 和 spring.damping")
    for value, minimum, maximum in (
        (spring["stiffness"], 0.2, 3), (spring["damping"], 0.1, 1),
        (material.get("shadow", 0), 0, 1.5),
    ):
        if type(value) not in (int, float) or not minimum <= value <= maximum:
            raise ValueError("材质的 spring 或 shadow 参数超出范围")
    try:
        text = source.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("WGSL 入口必须使用 UTF-8") from error
    if not text.strip():
        raise ValueError("WGSL 入口不能为空")


def load_json(raw, name, *, reject_duplicate_keys=False):
    def invalid_constant(value):
        raise ValueError(f"JSON 不支持 {value}")

    def unique_fields(pairs):
        fields = dict(pairs)
        if len(fields) != len(pairs):
            raise ValueError("JSON 字段重复")
        return fields

    try:
        return json.loads(raw.decode("utf-8"), parse_constant=invalid_constant,
                          object_pairs_hook=unique_fields if reject_duplicate_keys else None)
    except (ValueError, RecursionError) as error:
        raise ValueError(f"{name} 必须是有效的 UTF-8 JSON") from error


def is_dev_file(name):
    return name == "TESTING.md" or name.startswith("fixtures/")


def read_plugin(repo, commit, plugin_id):
    if len(plugin_id) > 64 or not PLUGIN_ID.fullmatch(plugin_id):
        raise ValueError(f"插件 ID 无效：{plugin_id}")
    prefix = f"plugins/{plugin_id}/"
    records = git(repo, "ls-tree", "-rlz", commit, "--", prefix).split(b"\0")
    entries, seen = {}, set()
    for record in filter(None, records):
        header, path = record.split(b"\t", 1)
        mode, _, oid, size = header.decode().split()
        name = path.decode().removeprefix(prefix)
        if mode != "100644" or name.casefold() in seen:
            raise ValueError(f"插件目录出现未支持的文件：{prefix}{name}")
        seen.add(name.casefold())
        entries[name] = (oid, int(size))

    def read(name, limit):
        if name not in entries:
            raise ValueError(f"{plugin_id} 缺少文件：{name}")
        oid, size = entries[name]
        if size > limit:
            raise ValueError(f"{prefix}{name} 超出大小限制")
        return git(repo, "cat-file", "blob", oid)

    files = {name: read(name, PACKAGE_FILES[name]) for name in ("plugin.json", "cover.png")}
    manifest = load_json(files["plugin.json"], "plugin.json")
    if not isinstance(manifest, dict) or manifest.get("id") != plugin_id:
        raise ValueError(f"清单 ID 必须与目录 {plugin_id} 一致")
    version(manifest.get("version"))
    for field in ("name", "author"):
        value = manifest.get(field)
        if not isinstance(value, str) or not value.strip() or len(value) > 80:
            raise ValueError(f"清单 {field} 必须为 1 至 80 字符的非空名称")
    required = {"cover": "cover.png"}
    is_material = manifest.get("runtime") == "material"
    if plugin_id == WIRELESS_ID:
        entry = WIRELESS_ENTRY
        required.update(runtime="assets", owner="wireless", entry=entry, dataVersion=1,
                        settings=[], capabilities=["wireless.receivers"])
    elif manifest.get("runtime") == "assets" and manifest.get("owner") == "mail":
        entry = MAIL_VIEW_ENTRY
        required.update(runtime="assets", owner="mail", entry=entry, dataVersion=1)
    elif manifest.get("runtime") == "assets":
        entry = "shortcuts.json"
        required.update(runtime="assets", owner="pages", entry=entry, dataVersion=1,
                        settings=[], capabilities=["navigation.shortcuts"])
    elif is_material:
        entry = manifest.get("entry")
        if not (valid_package_path(entry) and MATERIAL_ENTRY.fullmatch(entry)):
            raise ValueError("材质入口必须是包根目录的 WGSL 文件")
        required.update(owner="appearance", dataVersion=1)
    else:
        entry = "main.js"
        required.update(runtime="js", entry=entry)
    settings_info_supported = entry in {"main.js", WIRELESS_ENTRY}
    api = manifest.get("api")
    if type(api) is not int or api not in ((1, 2) if settings_info_supported else (1,)):
        raise ValueError(f"清单 api 与 {entry} 对应的插件格式不符")
    if "settingsInfo" in manifest and not settings_info_supported:
        raise ValueError("settingsInfo 只适用于脚本插件和无线设备兼容包")
    if entry != "main.js":
        if "navigationIcon" in manifest:
            raise ValueError("navigationIcon 只适用于声明了 status.page 的独立状态页插件")
        if not is_material:
            required["permissions"] = {}
        if {"statusLayout", "titleAccent", "network", "data", "timezones", "minRefreshSeconds", "attribution",
            "events", "keyboardKeys", "loopbackDefaultUrl", "writeSources", "loopbackBearer"} & manifest.keys():
            raise ValueError("资源包不能声明脚本清单字段")
    for key, value in required.items():
        if type(manifest.get(key)) is not type(value) or manifest[key] != value:
            raise ValueError(f"清单 {key} 与 {entry} 对应的插件格式不符")
    if entry == MAIL_VIEW_ENTRY:
        files[entry] = read(entry, 4 * 1024)
    else:
        files[entry] = read(entry, MATERIAL_LIMIT if is_material else PACKAGE_FILES[entry])
    allowed = set(files) | OPTIONAL_FILES
    if entry == "shortcuts.json":
        check_shortcuts(files[entry])
    elif entry == WIRELESS_ENTRY:
        check_wireless(files[entry], manifest)
    elif entry == MAIL_VIEW_ENTRY:
        check_mail_view(files[entry], manifest)
    elif is_material:
        check_material(manifest, files[entry])
    else:
        check_script(manifest)
        if not files[entry].decode("utf-8").strip():
            raise ValueError("main.js 不能为空")
        data = manifest.get("data", [])
        check_file_names(data, "data", (".json",))
        if any(name.casefold() in PACKAGE_FILES for name in data):
            raise ValueError("data 不可引用插件入口文件")
        if sum(entries[name][1] for name in data if name in entries) > 256 * 1024:
            raise ValueError("JSON 数据文件合计超过 256 KiB")
        for name in data:
            contents = read(name, DATA_LIMIT)
            load_json(contents, name)
            files[name] = contents
        allowed.update(data)
        if "status.canvas" in manifest["capabilities"] or manifest["owner"] == "pages":
            images = [name for name in entries if name != "cover.png" and not is_dev_file(name)
                      and name.lower().endswith((".png", ".svg"))]
            if any(not valid_package_path(name) for name in images):
                raise ValueError("画布图片须使用安全的包内路径")
            if sum(entries[name][1] for name in images) > IMAGE_TOTAL_LIMIT:
                raise ValueError("画布图片合计超过 512 KiB")
            for name in images:
                files[name] = read(name, IMAGE_TOTAL_LIMIT)
            allowed.update(images)
    check_settings_info(manifest, files)
    for name, (_, size) in entries.items():
        if is_dev_file(name):
            continue
        if name not in allowed:
            raise ValueError(f"插件目录出现未支持的文件：{prefix}{name}")
        if name in OPTIONAL_FILES and size > DATA_LIMIT:
            raise ValueError(f"{prefix}{name} 超出大小限制")
    check_cover(files["cover.png"])
    return manifest, files


def changed_paths(base, head):
    fork = git(ROOT, "merge-base", base, head).decode().strip()
    changed = git(ROOT, "diff", "--name-only", "-z", "--no-renames", fork, head)
    return list(filter(None, changed.decode().split("\0")))


def check_pull_request(base, head, paths=None):
    ids = set()
    if paths is None:
        paths = changed_paths(base, head)
    for path in paths:
        parts = path.split("/")
        if len(parts) < 3 or parts[0] != "plugins":
            raise ValueError(f"投稿 PR 只能修改插件目录：{path}")
        ids.add(parts[1])
    if not ids:
        raise ValueError("投稿 PR 未包含插件变更")
    for plugin_id in sorted(ids):
        manifest, _ = read_plugin(ROOT, head, plugin_id)
        if git(ROOT, "ls-tree", base, "--", f"plugins/{plugin_id}"):
            previous, _ = read_plugin(ROOT, base, plugin_id)
            if version(manifest["version"]) <= version(previous["version"]):
                raise ValueError(f"{plugin_id} 必须提交高于主分支的版本")
        print(f"{plugin_id} {manifest['version']} 静态检查通过")
    return ids


if __name__ == "__main__":
    try:
        check_pull_request(*sys.argv[1:])
    except (ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
