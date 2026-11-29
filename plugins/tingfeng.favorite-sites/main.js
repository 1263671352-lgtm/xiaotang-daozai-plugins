const DIRECT_HOSTS = ["www.baidu.com", "www.bilibili.com", "github.com", "www.zhihu.com"];
const MAX_SITES = 28;
const PAGE_SIZE = 8;

function clean(value, max) {
    return [...String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("");
}

function parseLink(value) {
    let url = String(value ?? "").trim();
    if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !url.includes("://")) url = "https://" + url;
    if (url.length > 200 || /[\s\\\u0000-\u001f\u007f-\u009f]/.test(url)) return null;
    const match = /^https?:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(url);
    if (!match || !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(match[1])) return null;
    return { url, direct: /^https:\/\//i.test(url) && DIRECT_HOSTS.includes(match[1].toLowerCase()) };
}

function siteOf(row) {
    const name = clean(row?.name, 28);
    const link = parseLink(row?.url);
    return name && link ? { name, url: link.url } : null;
}

function siteCanvas(sites, page) {
    const visible = sites.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const nodes = [];
    if (!visible.length) nodes.push({ text: "暂无网站，点击下方添加", at: [193.5, 25], align: "center", size: 12, fill: "$muted" });
    visible.forEach((site, offset) => {
        const index = page * PAGE_SIZE + offset;
        const y = 3 + offset * 33;
        const target = parseLink(site.url);
        // 画布宽 387，记录宽 314，左右各留 36.5；三个命中区域互不重叠。
        nodes.push(
            { rect: [36.5, y, 314, 30], r: 7, fill: "$card" },
            { rect: [36.5, y, 248, 30], fill: "#00000000", hit: target.direct ? { open: site.url } : { copy: site.url }, hover: { hint: target.direct ? "打开网站" : "复制网址" } },
            { text: site.name, at: [49, y + 20], size: 12, weight: 600, fill: "$text", max_width: 62, lines: 1 },
            { text: site.url, at: [119, y + 20], size: 11, fill: "$muted", max_width: 156, lines: 1 },
            { rect: [287, y + 1, 28, 28], fill: "#00000000", hit: { action: "edit-" + index }, hover: { hint: "修改网站" } },
            { path: `M292 ${y + 20}L294 ${y + 15}L304 ${y + 5}L308 ${y + 9}L298 ${y + 19}Z M302 ${y + 8}L306 ${y + 12}`, stroke: "$muted", width: 1.4, cap: "round" },
            { rect: [321, y + 1, 28, 28], fill: "#00000000", hit: { action: "delete-" + index }, hover: { hint: "删除网站" } },
            { path: `M325 ${y + 9}H345 M330 ${y + 9}V${y + 7}H340V${y + 9} M327 ${y + 9}L328 ${y + 24}H342L343 ${y + 9} M333 ${y + 13}V${y + 20} M337 ${y + 13}V${y + 20}`, stroke: "$muted", width: 1.4, cap: "round" }
        );
    });
    const buttonY = Math.max(40, 6 + visible.length * 33) + 3;
    nodes.push(
        { rect: [144.5, buttonY, 98, 26], r: 13, fill: "$card", hit: { action: "add-view" }, hover: { hint: "添加网站" } },
        { text: "添加网站", at: [193.5, buttonY + 18], align: "center", size: 12, weight: 600, fill: "$text" }
    );
    return { height: buttonY + 31, nodes };
}

function messageCanvas(message) {
    return { height: 40, nodes: [{ text: message, at: [50, 25], size: 12, fill: "$text", max_width: 300, lines: 1 }] };
}

function result(input, isRefresh) {
    const old = input?.storage;
    const saved = (Array.isArray(old?.sites) ? old.sites : []).slice(0, MAX_SITES).map(siteOf).filter(Boolean);
    const storage = {
        sites: saved,
        page: Number.isInteger(old?.page) ? old.page : 0,
        view: !isRefresh && ["add", "edit", "delete"].includes(old?.view) ? old.view : "list",
        editIndex: Number.isInteger(old?.editIndex) ? old.editIndex : -1
    };
    let alert;
    if (["edit", "delete"].includes(storage.view) && !storage.sites[storage.editIndex]) storage.view = "list";
    const id = input?.action?.id || "";
    const form = input?.action?.form || {};
    if (/^delete-\d+$/.test(id) && storage.view === "list") {
        const index = Number(id.slice(7));
        if (storage.sites[index]) {
            storage.editIndex = index;
            storage.view = "delete";
        }
    } else if (id === "add-view") storage.view = "add";
    else if (id === "back") storage.view = "list";
    else if (id === "add-site") {
        const site = siteOf({ name: form.name, url: form.url });
        if (!site) alert = "请输入网站名称和有效网址";
        else if (storage.sites.length >= MAX_SITES) alert = "网站已达 28 个";
        else if (storage.sites.some(item => item.url === site.url)) alert = "这个网址已经保存";
        else {
            storage.sites.push(site);
            storage.view = "list";
            storage.page = Math.floor((storage.sites.length - 1) / PAGE_SIZE);
        }
    } else if (id === "page-prev") storage.page--;
    else if (id === "page-next") storage.page++;
    else if (/^edit-\d+$/.test(id) && storage.view === "list") {
        const index = Number(id.slice(5));
        if (storage.sites[index]) {
            storage.editIndex = index;
            storage.view = "edit";
        }
    } else if (id === "edit-save" && storage.sites[storage.editIndex]) {
        const site = siteOf({ name: form.name, url: form.url });
        if (!site) alert = "请输入网站名称和有效网址";
        else if (storage.sites.some((item, index) => index !== storage.editIndex && item.url === site.url)) alert = "这个网址已经保存";
        else {
            storage.sites[storage.editIndex] = site;
            storage.view = "list";
        }
    } else if (id === "delete-cancel" && storage.view === "delete") {
        storage.view = "list";
    } else if (id === "delete-confirm" && storage.view === "delete" && storage.sites[storage.editIndex]) {
        storage.sites.splice(storage.editIndex, 1);
        storage.editIndex = -1;
        storage.view = "list";
    }

    // 岛上列表只显示并管理同一份私有存储。
    const pages = Math.max(1, Math.ceil(storage.sites.length / PAGE_SIZE));
    storage.page = Math.min(Math.max(0, storage.page), pages - 1);
    const status = { state: "idle", label: "我的常用网站" };
    if (alert) status.alert = alert;
    let canvas;
    if (storage.view === "add") {
        canvas = messageCanvas("添加网站");
        status.fields = [
            { key: "name", label: "网站名称", max: 28 },
            { key: "url", label: "网址", max: 200 }
        ];
        status.actions = [{ id: "add-site", label: "保存" }, { id: "back", label: "返回" }];
    } else if (storage.view === "edit") {
        const site = storage.sites[storage.editIndex];
        canvas = messageCanvas("修改「" + site.name + "」");
        status.fields = [
            { key: "name", label: "网站名称", max: 28, value: site.name },
            { key: "url", label: "网址", max: 200, value: site.url }
        ];
        status.actions = [{ id: "edit-save", label: "保存" }, { id: "back", label: "返回" }];
    } else if (storage.view === "delete") {
        canvas = messageCanvas("确定删除「" + storage.sites[storage.editIndex].name + "」？");
        status.actions = [{ id: "delete-confirm", label: "确认删除" }, { id: "delete-cancel", label: "取消" }];
    } else {
        canvas = siteCanvas(storage.sites, storage.page);
        status.actions = [];
        if (storage.page > 0) status.actions.push({ id: "page-prev", label: "上一页" });
        if (storage.page + 1 < pages) status.actions.push({ id: "page-next", label: "下一页" });
    }
    return { status, storage, canvas };
}

function refresh(input) { return result(input, true); }
function action(input) { return result(input, false); }
