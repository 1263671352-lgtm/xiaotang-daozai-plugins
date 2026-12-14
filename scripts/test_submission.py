import json

import pytest

import publish
import submission
from test_plugin_approval import COVER


ID = "example.canvas"
KIB = 1024
SVG = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'
WGSL = b"fn material(i: MaterialIn) -> vec4<f32> { return vec4<f32>(1.0); }"


def status_manifest(**fields):
    return {
        "id": ID, "name": "画布", "author": "测试", "version": "1.0.0",
        "api": 1, "runtime": "js", "owner": "status", "entry": "main.js",
        "cover": "cover.png", "permissions": {}, "capabilities": ["status.page"],
        **fields,
    }


@pytest.fixture
def plugin(tmp_path):
    def git(*args):
        return submission.git(tmp_path, *args)

    git("init", "--quiet")
    git("config", "user.name", "测试")
    git("config", "user.email", "author@example.test")
    git("config", "commit.gpgsign", "false")
    git("commit", "--quiet", "--allow-empty", "-m", "初始化")
    base = git("rev-parse", "HEAD").decode().strip()

    def submit(*, fields=None, extras=None, check_pr=False):
        manifest = status_manifest(**(fields or {}))
        files = {"plugin.json": json.dumps(manifest).encode(), "cover.png": COVER}
        if manifest["runtime"] == "js":
            files["main.js"] = b"function refresh() { return {}; }"
        files.update(extras or {})
        directory = tmp_path / "plugins" / ID
        for name, contents in files.items():
            path = directory / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(contents)
        git("add", "--all")
        git("commit", "--quiet", "-m", "插件投稿")
        if check_pr:
            assert submission.check_pull_request(base, "HEAD") == {ID}
        return submission.read_plugin(tmp_path, "HEAD", ID)

    return submit


def test_status_plugin_accepts_current_capabilities_and_nested_assets(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    _, files = plugin(
        fields={
            "capabilities": ["status.page", "status.canvas", "island.pinned", "action", "event",
                             "notice", "timer", "storage", "settings", "card"],
            "statusLayout": {"components": [{"type": "canvas"}, {"type": "fields"}]},
            "network": {"hosts": ["www.example.test"]},
            "data": ["日历.json"], "timezones": True, "events": ["focus.finished"],
        },
        extras={"日历.json": b'{"days": []}', "icons/reference.svg": SVG, "picture.png": COVER,
                "fixtures/states/empty.json": b"{}", "fixtures/sample.png": COVER,
                "TESTING.md": b"tests", "LICENSE": b"MIT",
                "README.md": b"readme"},
        check_pr=True,
    )
    assert set(files) == {"plugin.json", "main.js", "cover.png", "日历.json", "icons/reference.svg", "picture.png"}


def mail_manifest(**fields):
    return {
        "name": "邮箱（增强）", "version": "1.0.7", "runtime": "assets",
        "owner": "mail", "entry": "mail-view.json", "dataVersion": 1,
        "capabilities": ["mail.view", "settings"],
        "settings": [
            {"key": "start_date", "label": "起始日期", "type": "date", "default": "0001-01-01"},
            {"key": "nicknames", "label": "邮箱别名", "type": "list", "default": "[]",
             "maxItems": 20, "item": [
                {"key": "address", "label": "邮箱地址", "type": "text", "default": "请输入邮箱"},
                {"key": "alias", "label": "别名", "type": "text", "default": "请输入别名"},
             ]},
        ],
        **fields,
    }


MAIL_VIEW = {"version": 1, "showUnread": True,
             "startDateSetting": "start_date", "aliasesSetting": "nicknames"}


@pytest.mark.parametrize("fields,layout", [
    (mail_manifest(), MAIL_VIEW),
    (mail_manifest(capabilities=["mail.view"], settings=[]), {"version": 1, "showUnread": False}),
])
def test_mail_view_admits_code_free_package(plugin, monkeypatch, tmp_path, fields, layout):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    source = json.dumps(layout).encode()
    manifest, files = plugin(fields=fields, extras={"mail-view.json": source}, check_pr=True)
    assert manifest["owner"] == "mail"
    assert set(files) == {"plugin.json", "cover.png", "mail-view.json"}
    assert files["mail-view.json"] == source


def test_mail_view_accepts_unreferenced_settings_and_multiline_text(plugin):
    fields = mail_manifest()
    fields["settings"].append({"key": "extra", "label": "附加选项", "type": "switch", "default": "false"})
    fields["settings"][1]["item"][1].update(multiline=True, default="工作\n邮箱")
    plugin(fields=fields, extras={"mail-view.json": json.dumps(MAIL_VIEW).encode()})


@pytest.mark.parametrize("source,error", [
    (b'{"version":2,"version":1,"showUnread":true}', "mail-view.json.*JSON"),
    (b'{"version":1,"showUnread":true}'.ljust(4 * KIB + 1), "超出大小限制"),
])
def test_mail_view_rejects_duplicate_fields_and_oversized_source(plugin, source, error):
    with pytest.raises(ValueError, match=error):
        plugin(fields=mail_manifest(capabilities=["mail.view"], settings=[]),
               extras={"mail-view.json": source})


@pytest.mark.parametrize("fields,layout,extras,error", [
    ({"owner": "pages"}, MAIL_VIEW, {}, "清单 entry"),
    ({"permissions": {"source.read": "https"}}, MAIL_VIEW, {}, "清单 permissions"),
    ({"capabilities": ["mail.view", "settings", "action"]}, MAIL_VIEW, {}, "能力"),
    ({"capabilities": ["mail.view"]}, MAIL_VIEW, {}, "settings"),
    ({"refreshSeconds": 120}, MAIL_VIEW, {}, "refreshSeconds"),
    ({"material": {}}, MAIL_VIEW, {}, "清单字段"),
    ({}, {**MAIL_VIEW, "version": True}, {}, "版本"),
    ({}, {**MAIL_VIEW, "showUnread": "true"}, {}, "showUnread"),
    ({}, {**MAIL_VIEW, "command": "readAll"}, {}, "入口"),
    ({}, {**MAIL_VIEW, "startDateSetting": "missing"}, {}, "startDateSetting"),
    ({}, {**MAIL_VIEW, "aliasesSetting": "start_date"}, {}, "aliasesSetting"),
    ({}, MAIL_VIEW, {"main.js": b"function refresh() {}"}, "未支持的文件"),
])
def test_mail_view_rejects_permissions_mismatches_and_extra_files(plugin, fields, layout, extras, error):
    with pytest.raises(ValueError, match=error):
        plugin(fields=mail_manifest(**fields), extras={"mail-view.json": json.dumps(layout).encode(), **extras})


@pytest.mark.parametrize("index,field,value,error", [
    (0, "default", "2026-11-28", "0001-01-01"),
    (1, "default", '[{"address":"alice@example.test","alias":"Alice"}]', "默认空列表"),
    (1, "maxItems", 21, "maxItems"),
    (1, "item", [{"key": "address", "label": "账号", "type": "text", "default": "请输入邮箱"}], "address.*alias"),
])
def test_mail_view_rejects_invalid_setting_definitions(plugin, index, field, value, error):
    fields = mail_manifest()
    fields["settings"][index][field] = value
    with pytest.raises(ValueError, match=error):
        plugin(fields=fields, extras={"mail-view.json": json.dumps(MAIL_VIEW).encode()})


def material_manifest(**fields):
    return {
        "name": "材质", "runtime": "material", "owner": "appearance", "entry": "sample.wgsl",
        "permissions": {"screen.backdrop": True}, "dataVersion": 1,
        "capabilities": ["appearance.material"], "settings": [],
        "material": {"controls": True, "spring": {"stiffness": 1, "damping": 0.5}},
        **fields,
    }


def test_accepts_material_source_submission(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    manifest, files = plugin(fields=material_manifest(
        capabilities=["settings", "appearance.material"],
        settings=[{"key": "blur", "label": "模糊", "type": "number",
                   "default": "1", "min": 0, "max": 2, "step": 1}],
    ), extras={"sample.wgsl": WGSL, "README.md": b"readme"}, check_pr=True)
    assert manifest["runtime"] == "material"
    assert set(files) == {"plugin.json", "cover.png", "sample.wgsl"}
    assert files["sample.wgsl"] == WGSL


@pytest.mark.parametrize("api_version,protocols", [
    (1, {}),
    (2, {}),
    (2, {"battery_protocol": "compx"}),
    (2, {"battery_protocol": "logitech-hidpp-2"}),
    (2, {"battery_protocol": "endgame-xm2we"}),
    (2, {"battery_protocol": "hyperx-cloud-ii-core"}),
    (2, {"battery_protocol": "hyperx-cloud-iii-s"}),
    (2, {"battery_protocol": "hyperx-cloud-alpha-2"}),
    (2, {"battery_protocol": "steelseries-nova-7"}),
    (2, {"battery_protocol": "steelseries-nova-elite"}),
    (2, {"battery_protocol": "mouse-feature-83"}),
    (2, {"battery_protocol": "vaxee-4k"}),
    (2, {"battery_protocol": "mchose-m7-ultra"}),
    (2, {"battery_protocol": "mchose-a5-pro-max"}),
])
def test_accepts_wireless_receiver_protocol_data(api_version, protocols):
    manifest = {"id": submission.WIRELESS_ID, "api": 1, "version": "1.1.0"}
    data = {"id": manifest["id"], "api_version": api_version, "version": manifest["version"],
            "receivers": [{"vid": "3554", "pid": "F58A", "name": "接收器", **protocols}]}
    submission.check_wireless(json.dumps(data).encode(), manifest)


@pytest.mark.parametrize("api_version,protocols,error", [
    (1, {"battery_protocol": "compx"}, "接收器条目"),
    (2, {"battery_protocol": "unknown"}, "电量协议"),
    (2, {"battery_protocol": None}, "电量协议"),
    (2, {"other": "compx"}, "接收器条目"),
    (3, {}, "接口版本"),
])
def test_rejects_wireless_receiver_protocol_data(api_version, protocols, error):
    manifest = {"id": submission.WIRELESS_ID, "api": 1, "version": "1.1.0"}
    data = {"id": manifest["id"], "api_version": api_version, "version": manifest["version"],
            "receivers": [{"vid": "3554", "pid": "F58A", "name": "接收器", **protocols}]}
    with pytest.raises(ValueError, match=error):
        submission.check_wireless(json.dumps(data).encode(), manifest)


def test_rejects_duplicate_wireless_receivers_with_different_protocols():
    manifest = {"id": submission.WIRELESS_ID, "api": 1, "version": "1.1.0"}
    data = {"id": manifest["id"], "api_version": 2, "version": manifest["version"],
            "receivers": [{"vid": "3554", "pid": "F58A", "name": "接收器"},
                          {"vid": "3554", "pid": "f58a", "name": "重复接收器",
                           "battery_protocol": "compx"}]}
    with pytest.raises(ValueError, match="重复的 VID/PID"):
        submission.check_wireless(json.dumps(data).encode(), manifest)


@pytest.mark.parametrize("fields,source,extras,error", [
    ({"entry": "nested/sample.wgsl"}, WGSL, {}, "包根目录"),
    ({"owner": "status"}, WGSL, {}, "清单 owner"),
    ({"permissions": {"screen.backdrop": 1}}, WGSL, {}, "screen.backdrop"),
    ({"permissions": {"screen.backdrop": True, "source.read": "https"}}, WGSL, {}, "screen.backdrop"),
    ({"settings": [{"type": "text"}]}, WGSL, {}, "数字设置"),
    ({"data": ["input.json"]}, WGSL, {}, "脚本清单字段"),
    ({}, b" ", {}, "WGSL.*不能为空"),
    ({}, b"\xff", {}, "UTF-8"),
    ({}, b"x" * (64 * KIB + 1), {}, "超出大小限制"),
    ({}, WGSL, {"another.wgsl": WGSL}, "未支持的文件"),
], ids=["nested-entry", "owner", "permission-type", "extra-permission", "settings",
        "script-data", "empty", "encoding", "size", "extra-shader"])
def test_rejects_invalid_material_submission(plugin, fields, source, extras, error):
    with pytest.raises(ValueError, match=error):
        plugin(fields=material_manifest(**fields), extras={"sample.wgsl": source, **extras})


def test_stable_publish_rejects_material_before_packaging(monkeypatch, tmp_path):
    def read_main(_repo, *args):
        if args == ("fetch", "origin", "refs/heads/main"):
            return b""
        if args == ("rev-parse", "FETCH_HEAD"):
            return b"main"
        pytest.fail(f"材质拒绝发布后不应继续读取 {args}")

    monkeypatch.setattr(publish, "git", read_main)
    monkeypatch.setattr(publish, "read_plugin", lambda *_: (material_manifest(), {}))
    with pytest.raises(ValueError, match="仅可发布到 preview"):
        publish.pack_reviewed(tmp_path, "daozai", ID, "stable")
    assert not (tmp_path / "package").exists()


@pytest.mark.parametrize("description", [None, "经审核的社区材质简介"])
def test_preview_publish_packs_reviewed_material_as_community_plugin(monkeypatch, tmp_path, description):
    plugin_id = "cayww.liquid-glass"
    manifest = status_manifest(**material_manifest(id=plugin_id, author="轻九九九（@cayww）", version="1.0.2"))
    files = {"plugin.json": json.dumps(manifest, ensure_ascii=False).encode(),
             "sample.wgsl": WGSL, "cover.png": COVER}
    descriptions = {"daozai.page-shortcuts": "官方插件简介"}
    if description is not None:
        descriptions[plugin_id] = description

    def read_main(_repo, *args):
        if args == ("fetch", "origin", "refs/heads/main"):
            return b""
        if args == ("rev-parse", "FETCH_HEAD"):
            return b"reviewed-commit"
        if args == ("show", "reviewed-commit:.github/plugin-maintainers.json"):
            return json.dumps({plugin_id: "cayww"}).encode()
        if args == ("ls-tree", "reviewed-commit", "--", ".github/official-plugins.json"):
            return b"official-plugins.json"
        if args == ("show", "reviewed-commit:.github/official-plugins.json"):
            return json.dumps(["daozai.page-shortcuts"]).encode()
        if args == ("ls-tree", "reviewed-commit", "--", ".github/plugin-descriptions.json"):
            return b"plugin-descriptions.json"
        if args == ("show", "reviewed-commit:.github/plugin-descriptions.json"):
            return json.dumps(descriptions).encode()
        pytest.fail(f"材质打包不应继续读取 {args}")

    def read_reviewed(_repo, commit, identifier):
        assert (commit, identifier) == ("reviewed-commit", plugin_id)
        return manifest, files

    def pack(island, command, manifest_path, bundle_path):
        assert (island, command) == ("daozai", "--plugin-pack")
        assert {path.name: path.read_bytes() for path in manifest_path.parent.iterdir()} == files
        bundle_path.write_bytes(b"bundle")

    monkeypatch.setattr(publish, "git", read_main)
    monkeypatch.setattr(publish, "read_plugin", read_reviewed)
    monkeypatch.setattr(publish, "daozai", pack)
    commit, version, bundle, official, packed_description = publish.pack_reviewed(
        tmp_path, "daozai", plugin_id, "preview",
    )
    assert (commit, version, official, packed_description) == ("reviewed-commit", "1.0.2", False, description)
    assert bundle.read_bytes() == b"bundle"


@pytest.mark.parametrize("owner,capabilities", [
    ("tasks", ["card"]), ("status", ["status.page"]),
    ("quota", ["quota.source"]),
])
def test_owner_output_is_accepted(owner, capabilities):
    submission.check_script(status_manifest(owner=owner, capabilities=capabilities))


def test_christmas_capability_is_reserved_for_the_builtin_plugin():
    manifest = {"id": "daozai.christmas-desktop", "owner": "status",
                "capabilities": ["status.page", "settings", "appearance.christmas"], "permissions": {}}
    submission.check_script(manifest)
    with pytest.raises(ValueError, match="官方圣诞桌面"):
        submission.check_script({**manifest, "id": "example.christmas"})
    with pytest.raises(ValueError, match="官方圣诞桌面"):
        submission.check_script({**manifest, "permissions": {"source.read": "loopback"}})


def test_input_state_accepts_resident_and_status_plugins():
    submission.check_script(status_manifest(capabilities=["status.page", "input.state"]))
    submission.check_script(status_manifest(owner="pages", capabilities=["island.pinned", "settings", "input.state"]))
    with pytest.raises(ValueError, match="常驻"):
        submission.check_script(status_manifest(owner="pages", capabilities=["island.pinned", "status.page"]))
    with pytest.raises(ValueError, match="input.state"):
        submission.check_script(status_manifest(owner="tasks", capabilities=["card", "input.state"]))


@pytest.mark.parametrize("owner,capability,source", [
    ("quota", "quota.source", "loopback"),
    ("status", "status.page", "loopback"),
    ("status", "status.page", "file"),
])
def test_local_source_submission(plugin, monkeypatch, tmp_path, owner, capability, source):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    manifest, _ = plugin(fields={
        "owner": owner, "capabilities": [capability, "timer", "storage", "settings"],
        "permissions": {"source.read": source},
        "refreshSeconds": 60,
    }, check_pr=True)
    assert manifest["permissions"] == {"source.read": source}


def loopback_action_fields(**fields):
    return {
        "permissions": {"source.read": "loopback", "source.write": "loopback"},
        "capabilities": ["status.page", "action"],
        "loopbackDefaultUrl": "http://[::1]:35782/status",
        "writeSources": [{"key": "change_device", "path": "/device/change"}],
        "loopbackBearer": True,
        **fields,
    }


@pytest.mark.parametrize("writes", [False, True])
def test_timed_loopback_status_accepts_five_second_refresh(writes):
    fields = loopback_action_fields() if writes else {"permissions": {"source.read": "loopback"}}
    fields.update(capabilities=["status.page", "timer", "action"], refreshSeconds=5)
    submission.check_script(status_manifest(**fields))
    fields["refreshSeconds"] = 4
    with pytest.raises(ValueError, match="refreshSeconds"):
        submission.check_script(status_manifest(**fields))


def test_quota_loopback_keeps_sixty_second_minimum():
    with pytest.raises(ValueError, match="refreshSeconds"):
        submission.check_script(status_manifest(owner="quota", capabilities=["quota.source", "timer"],
                                                permissions={"source.read": "loopback"}, refreshSeconds=5))


def test_accepts_loopback_action_submission(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    fields = loopback_action_fields()
    manifest, _ = plugin(fields=fields, check_pr=True)
    assert manifest["writeSources"] == fields["writeSources"]


@pytest.mark.parametrize("fields,error", [
    ({"permissions": {"source.write": "loopback"}}, "permissions"),
    ({"permissions": {"source.read": "loopback"}}, "source.write"),
    ({"owner": "quota", "capabilities": ["quota.source", "status.page", "action"]}, "source.write"),
    ({"capabilities": ["status.page"]}, "source.write"),
    ({"loopbackDefaultUrl": "http://localhost:0/status"}, "loopbackDefaultUrl"),
    ({"loopbackDefaultUrl": "http://localhost@other.test/status"}, "loopbackDefaultUrl"),
    ({"loopbackDefaultUrl": "http://127.0.0.1/status#fragment"}, "loopbackDefaultUrl"),
    ({"loopbackDefaultUrl": "https://localhost/status"}, "loopbackDefaultUrl"),
    ({"loopbackBearer": "true"}, "loopbackBearer"),
    ({"writeSources": [{"key": "x", "path": "/%2e%2e/status"}]}, "writeSources"),
    ({"writeSources": [{"key": "x", "path": "//other.test"}]}, "writeSources"),
    ({"writeSources": [{"key": "x", "path": "/valid"}] * 2}, "writeSources"),
])
def test_loopback_action_submission_rejects_invalid_grants(fields, error):
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**loopback_action_fields(**fields)))


@pytest.mark.parametrize("source", ["loopback", "file"])
@pytest.mark.parametrize("fields,error", [
    ({"owner": "tasks", "capabilities": ["card", "status.page"]}, "权限"),
    ({"network": {"hosts": ["status.example.test"]}}, "network"),
    ({"attribution": {"label": "本机数据"}}, "attribution"),
    ({"refreshSeconds": 59}, "refreshSeconds"),
])
def test_local_status_source_keeps_permission_boundaries(source, fields, error):
    manifest = {"permissions": {"source.read": source}, **fields}
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**manifest))


def test_quota_source_accepts_reviewed_https_shape():
    submission.check_script(status_manifest(
        owner="quota", capabilities=["quota.source", "status.page"],
        permissions={"source.read": "https"},
        network={"hosts": ["quota.example.test"], "url": "https://quota.example.test/usage",
                 "credential": {"label": "访问密钥", "header": "Authorization", "prefix": "Bearer "}},
    ))


@pytest.mark.parametrize("fields,error", [
    ({"capabilities": ["status.page"]}, "quota.source"),
    ({"permissions": {"source.read": "file"}}, "permissions"),
    ({"permissions": {"source.read": "loopback", "other": True}}, "permissions"),
    ({"permissions": {"source.read": "loopback"}, "capabilities": ["quota.source", "status.page", "action"],
      "network": {"hosts": ["quota.example.test"]}}, "回环"),
    ({"permissions": {"source.read": "loopback"}, "attribution": {"label": "本机服务"}}, "回环"),
    ({"owner": "status", "capabilities": ["status.page", "quota.source"]}, "quota.source"),
])
def test_rejects_incorrect_quota_source_permissions(fields, error):
    manifest = {"owner": "quota", "capabilities": ["quota.source"], **fields}
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**manifest))


@pytest.mark.parametrize("fields, error", [
    ({"capabilities": []}, "status.page"),
    ({"owner": "tasks", "capabilities": ["status.page"]}, "card"),
    ({"owner": "tasks", "capabilities": ["card", "status.canvas"]}, "status.canvas.*status.page"),
    ({"owner": "tasks", "capabilities": ["card", "action"]}, "action.*status.page"),
    ({"capabilities": ["status.page", "status.page"]}, "重复"),
    ({"capabilities": ["status.page", "unknown"]}, "能力"),
    ({"capabilities": ["status.page", []]}, "能力"),
    ({"statusLayout": []}, "statusLayout"),
    ({"statusLayout": {"components": [1]}}, "statusLayout"),
    ({"statusLayout": {"components": [{"type": "canvas"}]}}, "status.canvas"),
    ({"statusLayout": {"components": [{"type": "fields"}]}}, "action"),
    ({"owner": "tasks", "capabilities": ["card"], "statusLayout": {"components": [{"type": "state"}]}}, "status.page"),
    ({"timezones": 1}, "timezones"),
    ({"events": ["focus.finished"]}, "event"),
    ({"capabilities": ["status.page", "event"]}, "events"),
    ({"capabilities": ["status.page", "event"], "events": "focus.finished"}, "events"),
    ({"minRefreshSeconds": True}, "minRefreshSeconds"),
    ({"network": []}, "network"),
    ({"attribution": "数据来源"}, "attribution"),
    ({"permissions": {"source.read": "file", "other": True}}, "permissions"),
])
def test_rejects_manifest_rules(fields, error):
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**fields))


def test_status_plugin_keeps_calendar_marker_and_navigation_icon(plugin):
    icon = {"background": "#D1584c", "path": "M6 7H18V15.5L14.5 19H6Z M9 5V8.5 M15 5V8.5"}
    manifest, files = plugin(fields={
        "capabilities": ["status.page", "status.canvas", "calendar.marker", "settings"],
        "titleAccent": "布", "statusLayout": {"components": [{"type": "canvas"}]},
        "navigationIcon": icon, "data": ["holidays.json"],
    }, extras={"holidays.json": b"[]"})
    assert manifest["navigationIcon"] == icon
    assert "holidays.json" in files


@pytest.mark.parametrize("field,fields", [
    ("calendar.marker", {"owner": "tasks", "capabilities": ["card", "calendar.marker"]}),
    ("calendar.marker", {"capabilities": ["calendar.marker"]}),
    ("navigationIcon", {"owner": "tasks", "capabilities": ["card", "status.page"], "navigationIcon": {}}),
    ("navigationIcon", {"capabilities": ["card"], "navigationIcon": {}}),
])
def test_only_independent_status_pages_accept_calendar_marker_and_navigation_icon(field, fields):
    with pytest.raises(ValueError, match=field):
        submission.check_script(status_manifest(**fields))


@pytest.mark.parametrize("fields", [
    {"runtime": "assets", "owner": "pages", "entry": "shortcuts.json", "dataVersion": 1,
     "settings": [], "capabilities": ["navigation.shortcuts"]},
    material_manifest(),
])
def test_non_script_package_rejects_navigation_icon(plugin, fields):
    with pytest.raises(ValueError, match="navigationIcon"):
        plugin(fields={**fields, "navigationIcon": {"path": "M0 0 H1", "background": "#112233"}})


@pytest.mark.parametrize("path", [
    "  M0,0 H24 V24 Z   M8 8 Q12 4 16 8",
    "m2 2, 2 2 h3v.5c1 1 2 2 3 3q-1-1-2-2z h1",
    "M0\t0\r\nL.5,+1e0 2 3 H24,",
    "M0 0 H24.00000001",
    "M0 0" + " L1 1" * 63,
], ids=["absolute", "relative", "separators", "f32", "segment-limit"])
def test_navigation_icon_accepts_host_path_syntax(path):
    submission.check_navigation_icon({"path": path, "background": "#1234aF"})


@pytest.mark.parametrize("icon,error", [
    (None, "path 和 background"),
    ({"path": "M0 0 H1"}, "path 和 background"),
    ({"path": "M0 0 H1", "background": "#112233", "extra": True}, "path 和 background"),
    ({"path": "M0 0 H1", "background": "#fff"}, "#RRGGBB"),
    ({"path": "", "background": "#112233"}, "须以 M"),
    ({"path": "M0 0 Z", "background": "#112233"}, "至少需要一条"),
    ({"path": "M0 0 A1 1 0 0 0 8 8", "background": "#112233"}, "只支持"),
    ({"path": "M0,,0 H1", "background": "#112233"}, "只支持"),
    ({"path": "M0 0 Z 1 1", "background": "#112233"}, "只支持"),
    ({"path": "M0 0 H1　", "background": "#112233"}, "ASCII"),
    ({"path": "M0 0 H25", "background": "#112233"}, "0 到 24"),
    ({"path": "M0 0 h-1", "background": "#112233"}, "0 到 24"),
    ({"path": "M0 0 Q25 3 8 8", "background": "#112233"}, "0 到 24"),
    ({"path": "M0 0 C1 1 2 -1 8 8", "background": "#112233"}, "0 到 24"),
    ({"path": "M0 0 H1e999", "background": "#112233"}, "0 到 24"),
    ({"path": "M0 0 " + "1 1 " * 64, "background": "#112233"}, "最多 64 条"),
    ({"path": "M0 0 H24" + " " * 1024, "background": "#112233"}, "最多 1024"),
], ids=["null", "missing", "extra", "color", "empty", "move-only", "arc", "double-comma",
        "after-close", "non-ascii", "outside", "relative-outside", "quad-control", "cubic-control",
        "non-finite", "implicit-segment-limit", "length"])
def test_navigation_icon_rejects_invalid_host_paths(icon, error):
    with pytest.raises(ValueError, match=error):
        submission.check_navigation_icon(icon)


def test_accepts_title_accent_and_canvas_fields():
    submission.check_script(status_manifest(
        name="便签本", titleAccent="本", capabilities=["status.page", "status.canvas", "action"],
        statusLayout={"components": [{"type": "canvas"}], "canvasFields": [
            {"key": "note", "rect": [4, 207, 130, 22], "placeholder": "记一笔…", "action": "add"},
            {"key": "search", "rect": [202, 7, 182, 24]},
            {"key": "edge", "rect": [386, 359, 1, 1]},
        ]},
    ))


@pytest.mark.parametrize("name, suffix, capabilities", [
    ("便签本", "便签", ["status.page"]), ("便签本", "", ["status.page"]),
    ("便签本", "便签本", ["status.page"]), (" 本", "本", ["status.page"]),
    ("便签本", None, ["status.page"]), ("便签本\n", "本\n", ["status.page"]),
    ("便签本", "本", ["card"]),
])
def test_rejects_invalid_title_accent(name, suffix, capabilities):
    fields = {"owner": "status" if "status.page" in capabilities else "tasks",
              "name": name, "titleAccent": suffix, "capabilities": capabilities}
    with pytest.raises(ValueError, match="titleAccent"):
        submission.check_script(status_manifest(**fields))


@pytest.mark.parametrize("fields", [
    {}, [1], [{"key": "note", "rect": [0, 0, 1]}],
    [{"key": "note", "rect": [-1, 0, 1, 1]}], [{"key": "note", "rect": [0, 0, 0, 1]}],
    [{"key": "note", "rect": [0, 359, 1, 2]}], [{"key": "note", "rect": [386, 0, 2, 1]}],
    [{"key": "note", "rect": [0, 0, True, 1]}], [{"key": "note", "rect": [0, 0, 1.5, 1]}],
    [{"key": "NOTE", "rect": [0, 0, 1, 1]}],
    [{"key": "note", "rect": [0, 0, 1, 1], "action": "1-no"}],
    [{"key": "note", "rect": [0, 0, 1, 1], "placeholder": "  "}],
    [{"key": "note", "rect": [0, 0, 1, 1], "placeholder": "字" * 81}],
    [{"key": "note", "rect": [0, 0, 1, 1], "placeholder": "写\n字"}],
    [{"key": "note", "rect": [0, 0, 1, 1]}] * 2,
    [{"key": f"note{i}", "rect": [0, 0, 1, 1]} for i in range(4)],
])
def test_rejects_invalid_canvas_fields(fields):
    with pytest.raises(ValueError, match="canvasFields"):
        submission.check_script(status_manifest(
            capabilities=["status.page", "status.canvas", "action"],
            statusLayout={"components": [{"type": "canvas"}], "canvasFields": fields},
        ))


@pytest.mark.parametrize("capabilities, component", [
    (["status.page", "status.canvas", "action"], "state"),
    (["status.page", "status.canvas"], "canvas"),
    (["status.page", "action"], "canvas"),
])
def test_canvas_fields_require_canvas_and_actions(capabilities, component):
    with pytest.raises(ValueError, match="canvasFields|status.canvas"):
        submission.check_script(status_manifest(capabilities=capabilities, statusLayout={
            "components": [{"type": component}], "canvasFields": [{"key": "note", "rect": [0, 0, 1, 1]}],
        }))


@pytest.mark.parametrize("names", ["file.json", ["../hidden.json"], ["CON.json"], ["data.json", "DATA.json"]])
def test_rejects_invalid_data_names(names):
    with pytest.raises(ValueError, match="data"):
        submission.check_file_names(names, "data", (".json",))


def https_fields(**network):
    return {
        "permissions": {"source.read": "https"},
        "network": {"hosts": ["example.test"], **network},
    }


def test_accepts_https_sources_and_attribution():
    submission.check_script(status_manifest(**{
        **https_fields(sources=[{"key": "spot", "url": "https://EXAMPLE.test/a?unit={unit}"},
                                {"key": "history", "url": "https://example.test:443/history"}],
                       minRefreshSeconds=60),
        "minRefreshSeconds": 300,
        "attribution": {"label": "来源", "url": "https://example.test/info"},
    }))


@pytest.mark.parametrize("network", [
    {"hosts": "example.test"}, {"hosts": ["localhost"]}, {"hosts": ["x.localhost"]},
    {"hosts": ["*.example.test"]}, {"hosts": ["127.0.0.1"]}, {"hosts": ["example.test:443"]},
    {"hosts": ["example.test", "EXAMPLE.TEST"]}, {"sources": {}},
    {"sources": [{"key": "x", "url": "http://example.test/a"}]},
    {"sources": [{"key": "x", "url": "https://a.example.test/a"}]},
    {"sources": [{"key": "x", "url": "https://example.test@other.test/a"}]},
    {"sources": [{"key": "x", "url": "https://@example.test/a"}]},
    {"sources": [{"key": "x", "url": "https://example.test:80/a"}]},
    {"sources": [{"key": "x", "url": "https://example.test/a#fragment"}]},
    {"sources": [{"key": "x", "url": "https://example.test/\\bad"}]},
    {"sources": [{"key": "x", "url": "https://example.test/a"}] * 2},
    {"sources": [{"url": "https://example.test/a"}]}, {"minRefreshSeconds": 59},
])
def test_rejects_invalid_network(network):
    with pytest.raises(ValueError, match="network"):
        submission.check_script(status_manifest(**https_fields(**network)))


def test_rejects_attribution_from_another_host():
    with pytest.raises(ValueError, match="attribution"):
        submission.check_script(status_manifest(**https_fields(), attribution={"label": "来源", "url": "https://other.test"}))


def test_accepts_user_https_address_submission(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    network = {"userUrl": True, "credential": {"label": "访问密钥", "header": "X-Api-Key"}}
    manifest, _ = plugin(fields={"permissions": {"source.read": "https"}, "network": network},
                         check_pr=True)
    assert manifest["network"] == network


@pytest.mark.parametrize("network,error", [
    ({"userUrl": "true"}, "userUrl"),
    ({"hosts": ["example.test"]}, "userUrl"),
    ({"url": "https://example.test"}, "userUrl"),
    ({"sources": []}, "userUrl"),
    ({"credentials": []}, "network"),
    ({"credential": {"label": "令牌", "header": "Host"}}, "credential"),
    ({"credential": {"label": "令牌", "header": "X-Token", "exchange": {}}}, "credential"),
])
def test_rejects_user_https_address_with_unapproved_options(network, error):
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(
            permissions={"source.read": "https"}, network={"userUrl": True, **network},
        ))


def test_accepts_keyboard_navigation_submission(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    fields = {"capabilities": ["status.page", "event", "navigation.goto"],
              "events": ["focus.finished", "keyboard.key"], "keyboardKeys": ["0", "9"]}
    manifest, _ = plugin(fields=fields, check_pr=True)
    assert manifest["events"] == fields["events"]


def test_accepts_explicit_host_permissions_submission(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    manifest, _ = plugin(fields={
        "capabilities": ["status.page", "action", "event", "selection.read", "quota.read", "apps.launch", "browser.open"],
        "events": ["selection.triggered"], "permissions": {"source.write": "https"},
        "network": {"userUrl": True, "userPost": True, "credential": {"label": "密钥", "header": "Authorization"}},
    }, check_pr=True)
    assert manifest["network"]["userPost"] is True


@pytest.mark.parametrize("permissions,network", [
    ({"source.read": "https"}, {"userUrl": True, "userPost": True}),
    ({"source.write": "https"}, {"userUrl": True}),
    ({"source.write": "https"}, {"userUrl": True, "userPost": True, "minRefreshSeconds": 60}),
    ({"source.write": "https"}, {"userUrl": True, "userPost": True, "allowPrivate": True}),
    ({"source.read": "https"}, {"userUrl": True, "allowPrivate": True}),
    ({"source.read": "https"}, {"hosts": ["gateway.example.test"], "allowPrivate": "true"}),
    ({"source.read": "https"}, {"hosts": ["gateway.example.test"], "allowPrivate": True,
                                "sources": [{"key": "gateway", "url": "https://gateway.example.test/data"}]}),
])
def test_rejects_mixed_https_grant_modes(permissions, network):
    with pytest.raises(ValueError, match="network"):
        submission.check_script(status_manifest(capabilities=["status.page", "action"],
                                                permissions=permissions, network=network))


def test_accepts_private_https_pin_declaration():
    submission.check_script(status_manifest(
        permissions={"source.read": "https"},
        network={"hosts": ["gateway.example.test"], "allowPrivate": True, "url": "https://gateway.example.test/data"},
    ))


@pytest.mark.parametrize("fields,error", [
    ({"capabilities": ["status.page", "apps.launch"]}, "apps.launch"),
    ({"capabilities": ["status.page", "event", "selection.read"], "events": ["focus.finished"]}, "selection"),
    ({"capabilities": ["status.page", "event"], "events": ["selection.triggered"]}, "selection"),
    ({"owner": "quota", "capabilities": ["quota.source", "quota.read"]}, "quota.read"),
])
def test_rejects_wrong_host_capability_combinations(fields, error):
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**fields))


@pytest.mark.parametrize("fields,error", [
    ({"events": ["focus.finished"]}, "keyboard"),
    ({"keyboardKeys": ["1", "1"]}, "keyboard"),
    ({"keyboardKeys": ["F1"]}, "keyboard"),
    ({"capabilities": ["status.page", "event"]}, "navigation.goto"),
    ({"owner": "quota", "capabilities": ["quota.source", "event", "navigation.goto"]}, "navigation.goto"),
])
def test_rejects_keyboard_navigation_without_scoped_subscription(fields, error):
    manifest = {"capabilities": ["status.page", "event", "navigation.goto"],
                "events": ["keyboard.key"], "keyboardKeys": ["1"], **fields}
    with pytest.raises(ValueError, match=error):
        submission.check_script(status_manifest(**manifest))


def read_only_settings(**fields):
    return {
        "api": 2, "data": ["models.json"],
        "settingsInfo": [{"title": "模型", "source": {"file": "models.json", "rows": "models"},
                          "labelField": "name", "valueFields": ["slots", "online"]}],
        **fields,
    }


def test_accepts_current_sdk_read_only_settings(plugin, monkeypatch, tmp_path):
    monkeypatch.setattr(submission, "ROOT", tmp_path)
    data = {"models": [{"name": "Example", "slots": 3, "online": True}]}
    manifest, _ = plugin(fields=read_only_settings(), extras={"models.json": json.dumps(data).encode()},
                         check_pr=True)
    assert manifest["api"] == 2


@pytest.mark.parametrize("fields,data,error", [
    ({"api": 1}, {"models": []}, "settingsInfo"),
    ({"api": 3}, {"models": []}, "api"),
    ({"data": []}, {}, "settingsInfo"),
    ({}, {"other": []}, "settingsInfo"),
    ({}, {"models": [{}]}, "settingsInfo"),
])
def test_rejects_invalid_read_only_settings(plugin, fields, data, error):
    with pytest.raises(ValueError, match=error):
        plugin(fields=read_only_settings(**fields), extras={"models.json": json.dumps(data).encode()})


def test_accepts_package_data_at_limits(plugin):
    names = [f"data{i}.json" for i in range(4)]
    _, files = plugin(fields={"data": names}, extras={name: b"0" + b" " * (64 * KIB - 1) for name in names})
    assert sum(len(files[name]) for name in names) == 256 * KIB


def test_script_accepts_custom_data_named_mail_view(plugin):
    source = b'{"version":2,"version":1}'.ljust(4 * KIB + 1)
    _, files = plugin(fields={"data": ["mail-view.json"]}, extras={"mail-view.json": source})
    assert files["mail-view.json"] == source


@pytest.mark.parametrize("kind, count, byte_limit, expected", [
    ("data", 1, 64 * KIB + 1, "大小限制"),
    ("data", 5, 64 * KIB, "256 KiB"),
    ("assets", 2, 256 * KIB + 1, "512 KiB"),
])
def test_rejects_attachment_size(plugin, kind, count, byte_limit, expected):
    suffix, seed = ("json", b"0") if kind == "data" else ("svg", SVG)
    names = [f"file{i}.{suffix}" for i in range(count)]
    fields = {"capabilities": ["status.page", "status.canvas"]}
    if kind == "data":
        fields["data"] = names
    with pytest.raises(ValueError, match=expected):
        plugin(fields=fields, extras={name: seed.ljust(byte_limit) for name in names})


@pytest.mark.parametrize("fields, extras, expected", [
    ({"data": ["lost.json"]}, {}, "lost.json"),
    ({"data": ["data.json"]}, {"data.json": b"NaN"}, "JSON"),
    ({}, {"stray.json": b"{}"}, "未支持"),
    ({"capabilities": ["status.page", "status.canvas"]}, {"picture..png": COVER}, "图片.*路径"),
    ({"capabilities": ["status.page", "status.canvas"]}, {"picture.jpg": b"image"}, "未支持"),
    ({}, {"other/file.png": COVER}, "未支持"),
    ({}, {"nested/TESTING.md": b"tests"}, "未支持"),
])
def test_rejects_invalid_attachments(plugin, fields, extras, expected):
    with pytest.raises(ValueError, match=expected):
        plugin(fields=fields, extras=extras)
