const DAY = 86400;
const MAX_MEDS = 24;
const MAX_TIMES = 8;
const KEEP_FIRED = 3 * DAY;
const ACCENT = "#7ED0A6";
// 保存是主操作，用暖橙和绿色的「加入」分开
const SAVE_ACCENT = "#FFB45C";
const SAVE_TEXT = "#22160A";

function pad2(value) {
    return String(value).padStart(2, "0");
}

function clampInt(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
}

function clean(value, max) {
    const text = String(value ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return [...text].slice(0, max).join("");
}

function parseTimes(value) {
    const parts = String(value ?? "").split(/[\s,，、;；]+/).filter(Boolean);
    const times = [];
    for (const part of parts) {
        const match = part.match(/^(\d{1,2})[:：](\d{1,2})$/);
        if (!match) continue;
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        if (hour > 23 || minute > 59) continue;
        const text = `${pad2(hour)}:${pad2(minute)}`;
        if (!times.includes(text)) times.push(text);
    }
    times.sort();
    return times.slice(0, MAX_TIMES);
}

function normalizeMed(raw) {
    if (!raw || typeof raw !== "object") return null;
    const id = typeof raw.id === "string" && raw.id ? raw.id : null;
    if (!id) return null;
    const name = clean(raw.name, 24);
    if (!name) return null;
    const times = Array.isArray(raw.times) ? parseTimes(raw.times.join(" ")) : [];
    if (!times.length) return null;
    return {
        id,
        name,
        dose: clean(raw.dose, 16),
        times,
        paused: Boolean(raw.paused),
        created_at: Number.isFinite(raw.created_at) ? raw.created_at : 0
    };
}

function dayStart(today, tzOffset) {
    return Date.parse(today + "T00:00:00Z") / 1000 - tzOffset;
}

function slotAt(today, tzOffset, time) {
    const [hour, minute] = time.split(":").map(Number);
    return dayStart(today, tzOffset) + hour * 3600 + minute * 60;
}

function shiftDay(today, days) {
    const stamp = Date.parse(today + "T00:00:00Z") + days * DAY * 1000;
    const date = new Date(stamp);
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function computeState(input) {
    const nowMs = Number(input.now);
    const now = Number.isFinite(nowMs) ? Math.floor(nowMs / 1000) : Math.floor(Date.now() / 1000);
    const tzOffset = Number((input.tz && input.tz.offset_minutes) || 0) * 60;
    const today = typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
        ? input.today : "";
    const tomorrow = today ? shiftDay(today, 1) : "";
    const settings = input.settings || {};
    const windowSec = clampInt(settings.window, 1, 120, 10) * 60;
    const saved = input.storage || {};

    const meds = (Array.isArray(saved.meds) ? saved.meds : [])
        .map(normalizeMed).filter(Boolean).slice(0, MAX_MEDS);
    let nextId = clampInt(saved.next_id, 1, 99999, meds.length + 1);

    const prune = (map) => {
        const out = {};
        if (!map || typeof map !== "object") return out;
        for (const [key, value] of Object.entries(map)) {
            const at = Number(value);
            if (Number.isFinite(at) && at + KEEP_FIRED > now) out[key] = at;
        }
        return out;
    };
    const fired = prune(saved.fired);
    const taken = prune(saved.taken);

    // 宿主每插件 60 秒只收一条通知：没到间隔就到期的项先押进待发队列，不提前记 fired
    const SEND_GAP = 60;
    const PENDING_TTL = 6 * 3600;
    let sentAt = Number(saved.sent_at);
    if (!Number.isFinite(sentAt) || sentAt <= 0) sentAt = 0;
    const pending = {};
    if (saved.pending && typeof saved.pending === "object") {
        for (const [key, value] of Object.entries(saved.pending)) {
            const at = Number(value);
            if (Number.isFinite(at) && at + PENDING_TTL > now) pending[key] = at;
        }
    }

    const savedPick = saved.pick && typeof saved.pick === "object" ? saved.pick : {};
    let pickH = clampInt(savedPick.h, 0, 23, 8);
    let pickM = Math.round(clampInt(savedPick.m, 0, 59, 0) / 5) * 5 % 60;
    let pickTimes = parseTimes((Array.isArray(savedPick.times) ? savedPick.times : []).join(" "));
    // 用户是否亲手拨过时分：没拨过就不许把默认 08:00 写进药单
    let pickTouched = savedPick.touched === true;
    let pickPage = clampInt(savedPick.page, 0, 2, 0);
    let editingId = typeof saved.editing === "string" && meds.some(med => med.id === saved.editing)
        ? saved.editing : null;
    const rowPage = {};
    if (saved.row_page && typeof saved.row_page === "object") {
        for (const [id, value] of Object.entries(saved.row_page)) {
            rowPage[id] = clampInt(value, 0, 2, 0);
        }
    }
    let pickEcho = false;
    const CONFIRM_TTL = 300;
    const savedConfirm = saved.confirm && typeof saved.confirm === 'object' ? saved.confirm : {};
    let confirmAt = Number(savedConfirm.at);
    if (!Number.isFinite(confirmAt) || confirmAt <= 0) confirmAt = 0;
    let confirmId = typeof savedConfirm.id === 'string' && confirmAt > 0 && now >= confirmAt
        && now - confirmAt <= CONFIRM_TTL
        && meds.some(med => med.id === savedConfirm.id) ? savedConfirm.id : null;
    let listTop = clampInt(saved.top, 0, 999, 0);

    const actionId = String((input.action && input.action.id) || "");
    const form = (input.action && input.action.form) || {};
    let alert;
    let notice;
    let echoEdit = false;
    // 保存/添加失败时把名称、数量留在输入框里，别清空
    let keepForm = false;
    // 定时刷新（actionId 为空）不动确认态，只有用户点了别的操作才收起
    if (actionId && !(actionId.startsWith('del-') || actionId.startsWith('dcf-') || actionId === 'dcn')) {
        confirmId = null;
        confirmAt = 0;
    }

    const readForm = () => ({
        name: clean(form.name, 24),
        dose: clean(form.dose, 16),
        times: parseTimes(form.times)
    });

    const reject = (draft) => {
        if (!draft.name) return "药名还没填：在名称框写上再保存";
        if (!draft.times.length) return "时间还没选：点◀▶调好再保存";
        return null;
    };

    const findByName = (name) => (name ? meds.find(med => med.name === name) || null : null);

    if (actionId === "hup" || actionId === "hdn" || actionId === "mup" || actionId === "mdn"
        || actionId === "tadd" || actionId.startsWith("tdel-")) {
        pickEcho = true;
        if (actionId === "hup") pickH = (pickH + 1) % 24;
        else if (actionId === "hdn") pickH = (pickH + 23) % 24;
        else if (actionId === "mup") pickM = (pickM + 5) % 60;
        else if (actionId === "mdn") pickM = (pickM + 55) % 60;
        if (actionId === "hup" || actionId === "hdn" || actionId === "mup" || actionId === "mdn") {
            pickTouched = true;
        }
        if (actionId === "tadd") {
            const text = `${pad2(pickH)}:${pad2(pickM)}`;
            if (pickTimes.includes(text)) alert = "「" + text + "」已经在列表里了";
            else if (pickTimes.length >= MAX_TIMES) alert = "最多 " + MAX_TIMES + " 个时间";
            else {
                pickTimes.push(text);
                pickTimes.sort();
                pickH = (pickH + 1) % 24;
                pickTouched = false;
                alert = "已加入 " + text;
            }
        } else if (actionId.startsWith("tdel-")) {
            const raw = actionId.slice(5);
            const text = raw.length === 4 ? raw.slice(0, 2) + ":" + raw.slice(2) : raw;
            const left = pickTimes.filter(item => item !== text);
            if (left.length !== pickTimes.length) {
                pickTimes = left;
                pickTouched = false;
                alert = "已移除 " + text;
            }
        }
    } else if (actionId.startsWith("dcf-")) {
        const id = actionId.slice(4);
        const index = meds.findIndex(med => med.id === id);
        if (confirmId !== id) {
            alert = "确认已过期，请重新点 ×";
            confirmId = null;
            confirmAt = 0;
        } else if (index >= 0) {
            alert = "已删除 " + meds[index].name;
            if (editingId === id) editingId = null;
            meds.splice(index, 1);
        } else {
            alert = "这味药已经不在了";
        }
        confirmId = null;
        confirmAt = 0;
    } else if (actionId === "dcn") {
        confirmId = null;
        confirmAt = 0;
        alert = "已取消，没有删除";
    } else if (actionId.startsWith("edit-")) {
        const id = actionId.slice(5);
        const med = meds.find(item => item.id === id) || null;
        if (med) {
            editingId = id;
            pickTimes = med.times.slice();
            pickPage = 0;
            pickEcho = true;
            confirmId = null;
            confirmAt = 0;
            alert = "正在改这味药，改完点保存";
        }
    } else if (actionId.startsWith("del-")) {
        const id = actionId.slice(4);
        const target = meds.find(med => med.id === id) || null;
        if (target) {
            editingId = null;
            confirmId = id;
            confirmAt = now;
            alert = "删「" + target.name + "」？点下面确认";
        } else {
            alert = "这味药已经不在了";
        }
    } else if (actionId === "lup" || actionId === "ldn") {
        const maxTop = Math.max(0, meds.length - 3);
        listTop = clampInt(listTop + (actionId === "lup" ? -1 : 1), 0, maxTop, 0);
    } else if (actionId.startsWith("sb-")) {
        const seg = Number(actionId.slice(3));
        const maxTop = Math.max(0, meds.length - 3);
        const ratio = Number.isFinite(seg) ? clampInt(seg, 0, 9, 0) / 9 : 0;
        listTop = clampInt(Math.round(ratio * maxTop), 0, maxTop, 0);
    } else if (actionId === "ppage") {
        const pages = Math.max(1, Math.ceil(pickTimes.length / 4));
        pickPage = (pickPage + 1) % pages;
    } else if (actionId.startsWith("mp-")) {
        const id = actionId.slice(3);
        const med = meds.find(item => item.id === id);
        if (med) {
            const pages = Math.max(1, Math.ceil(med.times.length / 3));
            rowPage[id] = ((rowPage[id] || 0) + 1) % pages;
        }
    } else if (actionId === "save" || actionId === "add") {
        const draft = readForm();
        const dialedNow = `${pad2(pickH)}:${pad2(pickM)}`;
        // 顺序：先把「加入」过的时段全存下来；没有的话，只认用户亲手拨过的那个时间；
        // 用户什么都没拨，就报错，绝不偷偷存默认 08:00
        if (!draft.times.length) {
            if (pickTimes.length) draft.times = pickTimes.slice();
            else if (pickTouched) draft.times = [dialedNow];
        }
        const editing = editingId ? meds.find(item => item.id === editingId) || null : null;
        if (editing) {
            if (!draft.name) draft.name = editing.name;
            if (!draft.dose) draft.dose = editing.dose;
            const error = reject(draft);
            const dup = meds.find(item => item.id !== editing.id && item.name === draft.name) || null;
            if (error) {
                alert = error;
                keepForm = true;
            } else if (dup) {
                alert = "同名已在列表，换个名称";
                keepForm = true;
            } else {
                editing.name = draft.name;
                editing.dose = draft.dose;
                editing.times = draft.times;
                alert = "已改好 " + editing.name + " · " + draft.times.join(" ");
                editingId = null;
                pickTimes = [];
                pickTouched = false;
            }
        } else {
            const error = reject(draft);
            if (error) {
                alert = error;
                keepForm = true;
            } else {
                const exist = findByName(draft.name);
                if (exist) {
                    // 同样的药不重复添加：转到「修改」，把新填的时间并进去
                    editingId = exist.id;
                    echoEdit = true;
                    keepForm = true;
                    const merged = exist.times.slice();
                    for (const time of draft.times) if (!merged.includes(time)) merged.push(time);
                    merged.sort();
                    pickTimes = merged.slice(0, MAX_TIMES);
                    pickPage = 0;
                    alert = "这味药已在列表，已切到修改";
                } else if (meds.length >= MAX_MEDS) {
                    alert = "最多只能添加 " + MAX_MEDS + " 种药品";
                    keepForm = true;
                } else {
                    meds.push({
                        id: "m-" + pad2(nextId), name: draft.name, dose: draft.dose,
                        times: draft.times, paused: false, created_at: now
                    });
                    nextId += 1;
                    alert = "已保存 " + draft.name + " · " + draft.times.join(" ");
                    pickTimes = [];
                    pickTouched = false;
                }
            }
        }
    } else if (actionId === "delete") {
        const name = clean(form.name, 24);
        if (!name) {
            alert = "先把药品名称填上再点删除";
        } else {
            const index = meds.findIndex(med => med.name === name);
            if (index < 0) {
                alert = "列表里没有「" + name + "」";
            } else {
                meds.splice(index, 1);
                alert = "已删除 " + name;
            }
        }
    } else if (actionId.startsWith("tk-")) {
        const raw = actionId.slice(3);
        const cut = raw.lastIndexOf("-");
        const medId = raw.slice(0, cut);
        const hhmm = raw.slice(cut + 1);
        const time = hhmm.slice(0, 2) + ":" + hhmm.slice(2);
        const key = medId + "|" + today + "|" + time;
        if (taken[key]) {
            delete taken[key];
            alert = "已取消 " + time + " 这次";
        } else if (meds.some(med => med.id === medId && med.times.includes(time))) {
            taken[key] = now;
            alert = "已吃 " + time;
        }
    } else if (actionId === "taken") {
        const name = clean(form.name, 24);
        const target = findByName(name) || (!name && meds.length === 1 ? meds[0] : null);
        if (!target) {
            alert = name ? "列表里没有「" + name + "」" : "先在名称框填上要标记的药品";
        } else {
            const own = buildSlots(today).filter(slot => slot.med.id === target.id);
            const pick = own.filter(slot => !taken[slot.key]).sort((a, b) => a.at - b.at)[0]
                || own.sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];
            if (pick) {
                taken[pick.key] = now;
                alert = "已记下 " + target.name + " " + pick.time + " 这次";
            } else {
                alert = "今天的 " + target.name + " 已经都记下了";
            }
        }
    }

    const yesterday = today ? shiftDay(today, -1) : "";

    function buildSlots(day) {
        const list = [];
        if (!day) return list;
        for (const med of meds) {
            if (med.paused) continue;
            for (const time of med.times) {
                list.push({ med, time, at: slotAt(day, tzOffset, time), key: `${med.id}|${day}|${time}` });
            }
        }
        list.sort((a, b) => a.at - b.at);
        return list;
    }


    const slots = buildSlots(today);
    const totalCount = slots.length;
    const doneCount = slots.filter(slot => taken[slot.key]).length;
    const medDone = {};
    for (const med of meds) {
        const own = slots.filter(slot => slot.med.id === med.id);
        medDone[med.id] = own.length > 0 && own.every(slot => taken[slot.key]);
    }

    // 到期项：当天的时段 + 前一天还没过容错窗口的时段（防止冬季/跨午夜漏提醒）
    const dueList = [];
    const collectDue = (list) => {
        for (const slot of list) {
            if (taken[slot.key] || fired[slot.key] || pending[slot.key]) continue;
            if (now >= slot.at && now < slot.at + windowSec) dueList.push(slot);
        }
    };
    collectDue(slots);
    if (yesterday) collectDue(buildSlots(yesterday));
    dueList.sort((a, b) => a.at - b.at);

    const slotFromKey = (key) => {
        const parts = String(key).split("|");
        if (parts.length !== 3) return null;
        const medId = parts[0];
        const day = parts[1];
        const time = parts[2];
        const med = meds.find(item => item.id === medId) || null;
        if (!med || !med.times.includes(time)) return null;
        if (taken[key]) return null;
        return { med, time, at: slotAt(day, tzOffset, time), key };
    };
    for (const key of Object.keys(pending)) {
        if (!slotFromKey(key)) delete pending[key];
    }

    const queued = Object.keys(pending).map(slotFromKey).filter(Boolean);
    const fresh = dueList.filter(slot => !pending[slot.key]);

    if (now - sentAt < SEND_GAP) {
        // 60 秒内只能发一条，先押着，别记 fired
        for (const slot of fresh) pending[slot.key] = slot.at;
    } else {
        const sending = queued.concat(fresh).sort((a, b) => a.at - b.at);
        if (sending.length) {
            for (const slot of sending) {
                fired[slot.key] = now;
                delete pending[slot.key];
            }
            sentAt = now;
            const sameTime = sending.every(slot => slot.time === sending[0].time);
            const names = sending.map(slot => slot.med.name
                + (slot.med.dose ? " " + slot.med.dose : sending.length === 1 ? " 按医嘱" : ""));
            const full = names.join("、") + (sameTime ? " · " + sending[0].time : "");
            notice = {
                id: sending[0].key.replace(/\|/g, "-"),
                title: "该吃药了",
                body: bytes(full) <= 72 ? full : `有 ${sending.length} 项到点，点「吃药提醒」查看`
            };
            if (!alert) {
                const tip = "现在该吃 " + names.join("、");
                alert = bytes(tip) <= 48 ? tip : `有 ${sending.length} 项到点，点开查看`;
            }
        }
    }

    let next = null;
    const consider = (at, day, med, time) => {
        if (!next || at < next.at) next = { at, day, med, time };
    };
    for (const med of meds) {
        if (med.paused) continue;
        for (const time of med.times) {
            const at = slotAt(today, tzOffset, time);
            const key = `${med.id}|${today}|${time}`;
            if (taken[key] || at <= now) continue;
            consider(at, "今天", med, time);
        }
    }
    if (tomorrow) {
        for (const med of meds) {
            if (med.paused) continue;
            for (const time of med.times) {
                consider(slotAt(tomorrow, tzOffset, time), "明天", med, time);
            }
        }
    }

    const nextLabel = next
        ? `${next.day === "明天" ? "明天 " : "下次 "}${next.time} · ${next.med.name}${next.med.dose ? " " + next.med.dose : ""}`
        : meds.length ? "今天已全部记下" : "还没有添加药品";

    pickPage = Math.min(pickPage, Math.max(0, Math.ceil(pickTimes.length / 4) - 1));
    const editForm = editingId && (echoEdit || actionId.startsWith("edit-"))
        ? meds.find(item => item.id === editingId) || null
        : null;
    // 只有保存/添加真的写进去了才清输入框；校验失败一律保留
    const formClear = (actionId === "save" || actionId === "add" || actionId === "delete") && !keepForm;

    return {
        now, today, tzOffset, windowSec, nextId,
        meds, fired, taken, pending, sentAt, slots, totalCount, doneCount, medDone,
        pickH, pickM, pickTimes, pickPage, pickEcho, pickTouched, rowPage,
        confirmTarget: confirmId ? meds.find(med => med.id === confirmId) || null : null,
        confirmAt,
        top: listTop,
        editingId,
        formEcho: editForm
            ? { name: editForm.name, dose: editForm.dose }
            : (actionId && (form.name || form.dose || formClear)
                ? { name: clean(form.name, 24), dose: clean(form.dose, 16) } : null),
        alert, notice, next, nextLabel, formMode: formClear ? "clear" : "keep"
    };
}

function statusField(key, label, value, max) {
    return value === undefined ? { key, label, max } : { key, label, value: value || "", max };
}

function toStatus(state) {
    const summary = state.meds.length
        ? `今天 ${state.doneCount}/${state.totalCount} 次 · ${state.nextLabel}`
        : "还没有药品：填名称、拨时间再保存";
    const mode = state.editingId && state.formEcho ? "keep" : state.formMode;
    const pick = (key) => (state.formEcho ? (mode === "clear" ? "" : state.formEcho[key]) : undefined);
    return {
        state: "idle",
        label: "吃药提醒",
        summary: clampText(summary, 64),
        progress_pct: state.totalCount ? Math.round(state.doneCount / state.totalCount * 100) : 0,
        alert: state.alert ? clampText(state.alert, 48) : undefined,
        fields: [
            statusField("name", "药品名称", pick("name"), 24),
            statusField("dose", "数量", pick("dose"), 16)
        ],
        actions: state.confirmTarget
            ? [{ id: "dcn", label: "取消" }, { id: "dcf-" + state.confirmTarget.id, label: "确认删除" }]
            : []
    };
}

function bytes(text) {
    let total = 0;
    for (const ch of String(text === undefined || text === null ? "" : text)) {
        total += ch.charCodeAt(0) > 255 ? 3 : 1;
    }
    return total;
}

function clampChars(text, limit) {
    const src = String(text === undefined || text === null ? "" : text);
    const chars = [...src];
    return chars.length <= limit ? src : chars.slice(0, limit).join("");
}

function clampText(text, limit) {
    const src = String(text === undefined || text === null ? "" : text);
    let out = "";
    let bytes = 0;
    for (const ch of src) {
        const weight = ch.charCodeAt(0) > 255 ? 3 : 1;
        if (bytes + weight > limit) break;
        bytes += weight;
        out += ch;
    }
    return out;
}

function hexToRgb(h) {
    const s = String(h).replace("#", "");
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function mixHex(a, b, t) {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    let out = "#";
    for (let i = 0; i < 3; i += 1) {
        const v = Math.round(A[i] + (B[i] - A[i]) * t);
        out += ("0" + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
    }
    return out;
}

function drawGradientBar(nodes, x0, y, w, h, colors, steps) {
    const segW = w / colors.length;
    for (let s = 0; s < colors.length; s += 1) {
        const sx = x0 + s * segW;
        for (let i = 0; i < steps; i += 1) {
            const a = Math.round(sx + segW * i / steps);
            const b = Math.round(sx + segW * (i + 1) / steps);
            nodes.push({ rect: [a, y, b - a + 1, h], r: 0, fill: mixHex(colors[s][0], colors[s][1], i / (steps - 1)) });
        }
    }
}

function drawGradientBar2(nodes, rect, colors, r) {
    const x0 = rect[0];
    const y0 = rect[1];
    const w = rect[2];
    const h = rect[3];
    const stops = colors.map(c => (Array.isArray(c) ? c[0] : c));
    const steps = 44;
    for (let i = 0; i < steps; i += 1) {
        const t = (i + 0.5) / steps;
        const scaled = t * (stops.length - 1);
        const seg = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
        const localT = scaled - seg;
        const a = Math.round(x0 + w * i / steps);
        const b = Math.round(x0 + w * (i + 1) / steps);
        nodes.push({ rect: [a, y0, b - a + 1, h], r: 0, fill: mixHex(stops[seg], stops[seg + 1], localT) });
    }
}

function label(text, x, y, size, fill, extra) {
    return { text, at: [x, y], size, fill, ...extra };
}

function nameWidth(text, size) {
    let w = 0;
    for (const ch of String(text === undefined || text === null ? "" : text)) {
        const c = ch.codePointAt(0);
        if (c >= 0x2E80) w += size;
        else if (c >= 0x41 && c <= 0x5A) w += size * 0.68;
        else if (c >= 0x61 && c <= 0x7A) w += size * 0.55;
        else if (c >= 0x30 && c <= 0x39) w += size * 0.58;
        else w += size * 0.45;
    }
    return w;
}

function drawList(state, y0, list) {
    if (!state.meds.length) {
        return [
            label("还没有药品", 12, y0 + 18, 11, "$muted"),
            label("选好时间、填上名称，点「保存」", 12, y0 + 34, 9, "$muted")
        ];
    }
    const nodes = [];
    let y = y0;
    for (const med of list) {
        nodes.push({ rect: [0, y, 344, 32], r: 0, fill: "#333941", stroke: "#3F4650", width: 1 });
        const done = state.medDone[med.id];
        if (done) nodes.push(label("√", 11, y + 21, 10, ACCENT, { weight: 700 }));
        const nameOpts = { max_width: 118, weight: 700 };
        if (nameWidth(med.name, 11) > 112) nameOpts.hover = { hint: med.name, lift: 1 };
        nodes.push(label(med.name, done ? 26 : 12, y + 21, 11, "$text", nameOpts));
        if (med.dose) nodes.push(label(med.dose, 136, y + 21, 8.5, "#A9F0CD", { max_width: 40, weight: 700 }));
        const perPage = 3;
        const pages = Math.max(1, Math.ceil(med.times.length / perPage));
        const page = Math.min(pages - 1, Math.max(0, state.rowPage[med.id] || 0));
        const shownTimes = med.times.slice(page * perPage, page * perPage + perPage);
        const timeW = 23;
        const timeGap = 4;
        let tx = 183;
        shownTimes.forEach((time) => {
            const slotKey = med.id + "|" + state.today + "|" + time;
            const eaten = !!state.taken[slotKey];
            nodes.push({
                rect: [Math.round(tx - 3), y + 5, timeW + 6, 20], r: 5, fill: "#00000000",
                hit: { action: "tk-" + med.id + "-" + time.replace(":", "") },
                hover: { fill: "#FFFFFF14", hint: eaten ? "取消 " + time : "已吃 " + time }
            });
            nodes.push(label(time, Math.round(tx), y + 21, 8.5, eaten ? "#FFFFFF" : "#A9F0CD", { weight: 700 }));
            tx += timeW + timeGap;
        });
        if (pages > 1) {
            nodes.push({
                rect: [262, y + 5, 16, 20], r: 5, fill: "#00000000",
                hit: { action: "mp-" + med.id },
                hover: { fill: "#FFFFFF1A", hint: `第 ${page + 1}/${pages} 组，点着翻` }
            });
            nodes.push(centerLabel("▶", 270, y + 21, 9, "#9FBFB0", { weight: 700 }));
        }
        const confirming = !!state.confirmTarget && state.confirmTarget.id === med.id;
        const editing = state.editingId === med.id;
        if (confirming) nodes.push({ rect: [296, y + 7, 22, 22], r: 0, fill: "#FF5A5233", stroke: "#FF5A52", width: 1 });
        if (editing) nodes.push({ rect: [1, y + 1, 342, 30], r: 0, fill: "#00000000", stroke: ACCENT, width: 1 });
        nodes.push({
            rect: [280, y + 8, 16, 18], r: 5, fill: "#00000000",
            hit: { action: "edit-" + med.id },
            hover: { fill: "#FFFFFF1A", hint: "修改这味药" }
        });
        nodes.push(centerLabel("改", 288, y + 20, 8.5, editing ? "#FFFFFF" : ACCENT, { weight: 700 }));
        nodes.push({
            rect: [300, y + 8, 16, 18], r: 5, fill: "#00000000",
            hit: { action: "del-" + med.id },
            hover: { fill: "#FF6B6B1F", hint: confirming ? "再点一次删除" : "删除" + med.name }
        });
        nodes.push(centerLabel("×", 308, y + 21, confirming ? 16 : 14, confirming ? "#FFFFFF" : "#FF5A52", { weight: 700 }));
        y += 34;
    }
    return nodes;
}

function centerLabel(text, cx, y, size, fill, extra) {
    const width = nameWidth(text, size);
    return label(text, Math.round(cx - width / 2), y, size, fill, extra);
}

function shiftX(node, dx) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
        node.forEach(item => shiftX(item, dx));
        return;
    }
    if (Array.isArray(node.rect) && node.rect.length === 4) node.rect[0] += dx;
    if (Array.isArray(node.clip) && node.clip.length === 4) node.clip[0] += dx;
    if (Array.isArray(node.at) && node.at.length === 2) node.at[0] += dx;
    if (Array.isArray(node.line)) node.line = node.line.map(point => [point[0] + dx, point[1]]);
    Object.keys(node).forEach(key => {
        if (key === "rect" || key === "clip" || key === "at" || key === "line") return;
        shiftX(node[key], dx);
    });
}

function drawPicker(state, py) {
    const nodes = [];
    const panelH = state.pickTimes.length ? 60 : 34;

    nodes.push({ rect: [0, py, 344, panelH], r: 9, fill: "#272C33", stroke: "#3A4048", width: 1 });
    nodes.push(label("吃药时间：", 6, py + 17, 9.5, "#A9F0CD", { weight: 700 }));

    const blocks = [
        { value: pad2(state.pickH), plus: "hup", minus: "hdn", x: 56 },
        { value: pad2(state.pickM), plus: "mup", minus: "mdn", x: 128 }
    ];
    for (const block of blocks) {
        nodes.push({
            rect: [block.x, py + 3, 16, 20], r: 5, fill: "#00000000",
            hit: { action: block.minus }, hover: { fill: "#FFFFFF16" }
        });
        nodes.push(centerLabel("◀", block.x + 8, py + 17, 7, "$muted"));
        nodes.push({ rect: [block.x + 17, py + 3, 32, 20], r: 6, fill: "#3A4048" });
        nodes.push(centerLabel(block.value, block.x + 33, py + 17, 11, "$text", { weight: 700 }));
        nodes.push({
            rect: [block.x + 50, py + 3, 16, 20], r: 5, fill: "#00000000",
            hit: { action: block.plus }, hover: { fill: "#FFFFFF16" }
        });
        nodes.push(centerLabel("▶", block.x + 58, py + 17, 7, "$muted"));
    }

    nodes.push(centerLabel("：", 124, py + 17, 9, "$muted"));

    nodes.push({
        rect: [198, py + 3, 46, 20], r: 6, fill: ACCENT,
        hit: { action: "tadd" }, hover: { fill: "#9BE0BE", hint: "加入这个时间" }
    });
    nodes.push(centerLabel("加入", 221, py + 17, 9, "#0B1F16", { weight: 700 }));

    if (state.pickTimes.length) {
        const perPage = 8;
        const pages = Math.max(1, Math.ceil(state.pickTimes.length / perPage));
        const page = Math.min(pages - 1, Math.max(0, state.pickPage || 0));
        const shown = state.pickTimes.slice(page * perPage, page * perPage + perPage);
        const y = py + 32;
        const gap = 3;
        const chipW = pages > 1 ? 32 : 37;
        const totalW = shown.length * chipW + Math.max(0, shown.length - 1) * gap;
        const startX = 12;
        shown.forEach((time, index) => {
            const x = startX + index * (chipW + gap);
            nodes.push({ rect: [x, y, chipW, 22], r: 7, fill: "#3A4048" });
            nodes.push(label(time, x + 3, y + 15.5, 9, "$text", { weight: 700 }));
            nodes.push({
                rect: [x + chipW - 13, y + 2, 13, 18], r: 5, fill: "#00000000",
                hit: { action: "tdel-" + time.replace(":", "") }, hover: { fill: "#FF6B6B1F", hint: "移除 " + time }
            });
            nodes.push(label("×", x + chipW - 8, y + 14.5, 8, "$muted"));
        });
        if (pages > 1) {
            const x = 238;
            nodes.push({
                rect: [x, y, 62, 22], r: 7, fill: "#FFFFFF10",
                hit: { action: "ppage" }, hover: { fill: "#FFFFFF1A", hint: "下一组时间" }
            });
            nodes.push(label(`${page + 1}/${pages} ▶`, 299, y + 15, 8.5, ACCENT, { weight: 700, align: "right", max_width: 56 }));
        }
    }
    return { nodes, panelH };
}

function toCanvas(state) {
    const nodes = [];

    const rows = state.meds.length;
    const HEADER_H = 28;
    const viewH = 130;
    const perPage = 3;
    const maxTop = Math.max(0, rows - perPage);
    const top = clampInt(state.top, 0, maxTop, 0);
    const ordered = state.meds
        .map((med, index) => ({ med, index }))
        .sort((a, b) => (a.med.created_at - b.med.created_at) || (a.index - b.index))
        .map(entry => entry.med);
    [
        [0, 133, "#63C69A"],
        [133, 180, "#82D1BE"],
        [180, 280, "#93CFE4"],
        [280, 344, "#AEBDEE"]
    ].forEach(seg => nodes.push({ rect: [seg[0], 0, seg[1] - seg[0], HEADER_H], r: 0, fill: seg[2] }));
    nodes.push(label("💊", 3, 21, 14, "#4C4FA8"));
    nodes.push(label("药品名称", 24, 19, 10, "#0B1F16", { weight: 700 }));
    nodes.push(label("数量", 136, 19, 10, "#0B1F16", { weight: 700 }));
    nodes.push(label("吃药时间", 183, 19, 10, "#0B1F16", { weight: 700 }));
    nodes.push(label("设置", 288, 19, 10, "#0B1F16", { weight: 700 }));
    const scene = { clip: [0, HEADER_H, 346, viewH - HEADER_H], group: drawList(state, HEADER_H, ordered.slice(top, top + perPage)) };
    nodes.push(scene);

    if (maxTop) {
        const barY = HEADER_H + 18;
        const barH = viewH - HEADER_H - 36;
        const thH = Math.max(12, Math.round(barH * perPage / rows));
        const thY = barY + Math.round((barH - thH) * top / maxTop);
        nodes.push({ rect: [337, barY, 6, barH], r: 3, fill: "#FFFFFF26" });
        nodes.push({ rect: [337, thY, 6, thH], r: 3, fill: "#FFFFFFA6" });
        const segH = barH / 10;
        for (let seg = 0; seg < 10; seg += 1) {
            nodes.push({
                rect: [330, Math.round(barY + segH * seg), 16, Math.round(segH) + 1], r: 4, fill: "#00000000",
                hit: { action: "sb-" + seg },
                hover: { fill: "#00000000" }
            });
        }
        if (top > 0) {
            nodes.push({
                rect: [331, HEADER_H, 13, 16], r: 5, fill: "#00000000",
                hit: { action: "lup" }, hover: { fill: "#FFFFFF1A", hint: "上一味" }
            });
            nodes.push(centerLabel("▲", 338, HEADER_H + 11, 7, "#FFFFFF", { weight: 700 }));
        }
        if (top < maxTop) {
            nodes.push({
                rect: [331, viewH - 16, 13, 16], r: 5, fill: "#00000000",
                hit: { action: "ldn" }, hover: { fill: "#FFFFFF1A", hint: "下一味" }
            });
            nodes.push(centerLabel("▼", 338, viewH - 5, 7, "#FFFFFF", { weight: 700 }));
        }
    }

    const headY = viewH + 6;
    nodes.push({ rect: [0, headY, 344, 22], r: 8, fill: ACCENT });
    nodes.push(label(state.editingId ? "修改药品" : "添加药品", 12, headY + 15, 10, "#0B1F16", { weight: 700 }));

    const fy = headY + 22 + 8;
    nodes.push({ rect: [0, fy, 344, 32], r: 8, fill: "#272C33", stroke: "#3A4048", width: 1 });
    nodes.push(label("药品名称：", 6, fy + 20, 9.5, "#A9F0CD", { weight: 700 }));
    nodes.push(label("数量：", 220, fy + 20, 9.5, "#A9F0CD", { weight: 700 }));

    const picker = drawPicker(state, fy + 40);
    nodes.push(...picker.nodes);

    let height = fy + 40 + picker.panelH + 8;
    if (!state.confirmTarget) {
        nodes.push({ rect: [250, fy + 43, 82, 20], r: 6, fill: SAVE_ACCENT, stroke: "#FFD9A8", width: 1, hit: { action: "save" }, hover: { fill: "#FFCB86", hint: state.editingId ? "保存这次的修改" : (state.pickTimes.length ? "保存 " + state.pickTimes.join(" ") : "调好时间点这里保存") } });
        nodes.push(centerLabel(state.editingId ? "保存修改" : "保存", 291, fy + 57, 9.5, SAVE_TEXT, { weight: 700 }));
    }
    const CENTER_DX = 20;
    // 整页浅底，和封面同一灰度；放在最前面当背景
    nodes.unshift({ rect: [0, 0, 344, height], r: 0, fill: "#22262D" });
    shiftX(nodes, CENTER_DX);
    return { height, nodes, binds: {} };
}

function toPinned(state) {
    const text = state.meds.length ? "下次吃药" : "吃药提醒";
    const value = state.next
        ? `${state.next.day === "明天" ? "明天 " : ""}${state.next.time} ${state.next.med.name}${state.next.med.dose ? " " + state.next.med.dose : ""}`
        : state.meds.length ? "今天已全部记下" : "还没有添加药品";
    return { text, value: clampChars(value, 24) };
}

function refresh(input) {
    try {
        return buildOutput(input);
    } catch (err) {
        return {
            status: {
                state: "idle",
                label: "吃药提醒",
                summary: "数据读取异常",
                progress_pct: 0,
                alert: "插件数据异常，请重启岛仔",
                fields: [],
                actions: []
            },
            canvas: { height: 1, nodes: [] },
            pinned: { text: "吃药提醒", value: "数据异常" }
        };
    }
}

function buildOutput(input) {
    const state = computeState(input);
    const result = {
        status: toStatus(state),
        canvas: toCanvas(state),
        pinned: toPinned(state),
        storage: {
            meds: state.meds, next_id: state.nextId,
            fired: state.fired, taken: state.taken,
            pending: state.pending, sent_at: state.sentAt,
            pick: { h: state.pickH, m: state.pickM, times: state.pickTimes, page: state.pickPage, touched: state.pickTouched },
            row_page: state.rowPage,
            editing: state.editingId,
            confirm: state.confirmTarget ? { id: state.confirmTarget.id, at: state.confirmAt } : null,
            top: state.top,
        }
    };
    if (state.notice) result.notice = state.notice;
    let nextAt = state.next && state.next.at > state.now ? state.next.at : Infinity;
    if (Number.isFinite(nextAt)) result.next_refresh_at = nextAt;
    return result;
}

function action(input) {
    return refresh(input);
}

function event(input) {
    return refresh(input);
}
