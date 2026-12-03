// 下班倒计时插件 —— 状态页 / 岛顶 / 侧边 / 卡片共用同一套状态。
// 输入: { settings, now(毫秒), tz.offset_minutes, today(YYYY-MM-DD), storage }
// 输出: { status, canvas, pinned, card, notice, storage, next_refresh_at }

const DAY = 86400;
const NOTIFY_WINDOW = 60; // 到点后允许提醒的秒数窗口

function parseTime(text) {
    if (!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(text)) return null;
    const parts = text.split(':').map(Number);
    return (parts[0] * 60 + parts[1]) * 60;
}

function weekday(date) {
    return date.getUTCDay() || 7;
}

// 剩余秒数 -> "X时" / "X分"，仅在工作日未到点时使用
function largestUnit(left) {
    const hours = Math.floor(left / 3600);
    if (hours > 0) return hours + '时';
    return Math.ceil(left / 60) + '分';
}

function refresh({ settings, now, tz, today, storage }) {
    const seconds = Math.floor(now / 1000);
    const offset = tz.offset_minutes * 60;
    const local = new Date((seconds + offset) * 1000);
    const midnight = Math.floor((seconds + offset) / DAY) * DAY - offset;

    const start = parseTime(settings.start);
    const target = parseTime(settings.target);
    const title = settings.title || '下班';
    const days = settings.weekdays
        ? settings.weekdays.split(',').map(Number)
        : [1, 2, 3, 4, 5];
    const workday = days.indexOf(weekday(local)) >= 0;

    // 时间设置无效时给出可读提示，不让画布报错
    if (start === null || target === null || target <= start) {
        return {
            status: { state: 'idle', label: title, summary: '请检查上班/下班时间设置' },
            card: title + '：时间设置无效'
        };
    }

    const startAt = midnight + start;
    const targetAt = midnight + target;
    // 实际超过下班时间的秒数：负数表示还没到点，0 表示刚好到点
    const elapsed = seconds - targetAt;

    // ===== 统一状态：状态页 / 岛顶 / 侧边 / 卡片全部由这三个量派生 =====
    // rest   休息日       —— 不计工时、不显示下班倒计时、进度 0
    // done   工作日到点   —— 工时与进度停在设定的下班时间、不显示倒计时
    // active 工作日未到点 —— 正常倒计时，工时与进度随时间增长
    const rest = !workday;
    const done = workday && elapsed >= 0;
    const active = workday && !done;

    // 有效工时：休息日直接为 0；工作日把"当前时间"钳制到 [startAt, targetAt]，
    // 这样工作日 22:00 也不会算成 13 小时，而是停在 9 小时（09:00–18:00）。
    const effectiveNow = rest ? startAt : Math.min(seconds, targetAt);
    const workedSecs = Math.max(0, effectiveNow - startAt);
    const workedMin = Math.floor(workedSecs / 60) % 60;
    const worked = Math.floor(workedSecs / 3600) + '小时'
        + (workedMin < 10 ? '0' : '') + workedMin + '分';

    // 剩余秒数只在 active 状态有意义，其余状态置 0，避免任何倒计时残留
    const left = active ? Math.max(0, targetAt - seconds) : 0;

    // 所有文案统一由状态派生，杜绝"展开页说今天休息、侧边还在倒计时"
    // 注：宿主 StatusState 只支持 running/paused/succeeded/error/offline/idle，
    // 到点用 succeeded，不用非法的 done。
    const state = rest ? 'idle' : (done ? 'succeeded' : (seconds >= startAt ? 'running' : 'idle'));
    const label = rest ? '今天休息' : (done ? ('已' + title) : ('距' + title));
    const summary = rest ? '今天休息' : (title + '时间 ' + settings.target);
    const bigText = rest ? '今天休息' : (done ? ('已' + title) : '{left}');
    const bigSub = rest ? '好好休息' : (done ? '好好休息，明天见' : ('距离今天' + title));
    const shortText = rest ? '休息' : (done ? ('已' + title) : largestUnit(left));
    const workText = rest ? '休息日不计工时' : ('已工作 ' + worked);
    const cardText = rest ? (title + '：今天休息')
        : (done ? ('已' + title) : (label + ' ' + largestUnit(left)));

    // 进度节点：休息日 0、到点后满格、工作中交给宿主实时绑定。
    // 用静态数值而不是把休息日塞进一个"算不出 0"的进度区间，状态更明确。
    const ringSweep = active ? { bind: 'work', map: [0, 360] } : (done ? 360 : 0);
    const barWidth = active ? { bind: 'work', map: [0, 124] } : (done ? 124 : 0);
    const miniSweep = active ? { bind: 'work', map: [0, 360] } : (done ? 360 : 0);

    // 只有 active 才需要实时绑定；其余状态节点全用静态值，宿主不会再画倒计时/进度
    const binds = active ? {
        work: { progress: [startAt, targetAt] },
        left: { countdown: { target_at: targetAt, format: 'HH:mm:ss' } }
    } : {};

    // ===== 展开页：复刻原内置「下班倒计时」页面 =====
    // 宿主状态页从 CONTENT_TOP=42 起绘制画布，且画布按 height 裁剪；
    // 页面总高 = 42 + height + 16，内置页 PH=140，故 height 取 84。
    // 内置页坐标整体上移 39，环半径 32 / 线宽 4.5 / 进度条 126×10 均与原版一致。
    const ringNodes = [
        { circle: [79, 35, 32], stroke: '$track', width: 4.5 },
        {
            arc: { c: [79, 35], r: 32, start: -90, sweep: ringSweep },
            stroke: '$accent', width: 4.5, cap: 'round'
        },
        { text: settings.target, at: [79, 29], size: 16, weight: 700,
          align: 'center', max_width: 52, lines: 1, fill: '$text' },
        { text: title + '时间', at: [79, 48], size: 10,
          align: 'center', max_width: 52, lines: 1, fill: '$muted' }
    ];

    // 工作日未到点：右侧实时倒计时；休息日/到点后：静态状态文字
    const bigNode = {
        text: bigText,
        at: [268, active ? 19 : 24],
        size: active ? 26 : 21,
        weight: 700,
        align: 'center',
        max_width: 180,
        lines: 1,
        fill: active ? '$text' : '$accent'
    };
    if (active) bigNode.id = 'left';
    const textNodes = [
        bigNode,
        { text: bigSub, at: [268, active ? 38 : 43], size: 11.5,
          align: 'center', max_width: 180, lines: 1, fill: active ? '$accent' : '$muted' }
    ];

    const barNodes = [
        { text: workText, at: [268, 59], size: 11,
          align: 'center', max_width: 180, lines: 1, fill: '$accent' },
        { rect: [205, 72, 126, 10], r: 5, fill: '$track' },
        { rect: [206, 74.5, barWidth, 5], r: 2.5, fill: '$accent' }
    ];

    const canvas = {
        height: 84,
        binds: binds,
        nodes: ringNodes.concat(textNodes, barNodes)
    };

    // ===== 顶部收起态：迷你圆环 + 状态文字 =====
    const pinnedText = active
        ? { id: 'left', text: '{left}', at: [22, 15], size: 11, weight: 650,
            max_width: 72, lines: 1, fill: '$text' }
        : { text: shortText, at: [22, 15], size: 11, weight: 650,
            max_width: 72, lines: 1, fill: '$text' };

    const pinned = {
        canvas: [{
            width: 96,
            binds: binds,
            nodes: [
                { circle: [11, 11, 7], stroke: '$track', width: 2 },
                {
                    arc: { c: [11, 11], r: 7, start: -90, sweep: miniSweep },
                    stroke: '$accent', width: 2, cap: 'round'
                },
                pinnedText
            ]
        }],
        // 侧面停靠：与状态页共用状态文字（休息 / 已下班 / 最大单位），不显示圆环
        side_canvas: {
            width: 56,
            nodes: [
                { text: shortText, at: [28, 15], size: 11, weight: 650,
                  align: 'center', max_width: 54, lines: 1, fill: '$text' }
            ]
        }
    };

    // ===== 状态页：只在 active 时返回 countdown =====
    // 休息日/到点后不再返回倒计时，宿主也就不会用 done_label 显示「已下班」。
    const status = { state: state, label: label, summary: summary };
    if (active) {
        status.countdown = {
            label: label,
            target_at: targetAt,
            format: 'HH:mm:ss',
            done_label: '已' + title
        };
    }

    // ===== 到点提醒 =====
    // 用 elapsed（实际超过下班时间的秒数）而不是 left 判断窗口：
    // left 到点即归零且恒为 0，会让当天 22:00 首次打开也误触发。
    // 只在 [0, NOTIFY_WINDOW) 内、工作日、且当天未记过提醒时触发。
    const notifiedDay = storage && storage.notified_day;
    let notice;
    if (settings.notice === 'true'
        && !rest
        && elapsed >= 0 && elapsed < NOTIFY_WINDOW
        && notifiedDay !== today) {
        notice = { id: 'offwork-' + today, title: title + '时间到', body: '辛苦了，收工吧' };
    }

    const out = {
        status: status,
        canvas: canvas,
        pinned: pinned,
        card: cardText,
        // active 时让宿主在到点后尽量及时重算；其余状态按 refreshSeconds 常规刷新
        next_refresh_at: active ? targetAt + 1 : 0
    };
    if (notice) {
        out.notice = notice;
        out.storage = { notified_day: today };
    } else if (storage) {
        out.storage = storage;
    }
    return out;
}
