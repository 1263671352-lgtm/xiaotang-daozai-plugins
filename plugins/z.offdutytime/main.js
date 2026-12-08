// 下班倒计时插件 —— 状态页 / 岛顶 / 侧边 / 卡片共用同一套状态。
// 输入: { settings, now(毫秒), tz.offset_minutes, today(YYYY-MM-DD), storage }
// 输出: { status, canvas, pinned, card, notice, storage, next_refresh_at }

const DAY = 86400;
// 两段式提醒：到点前先弹「快下班」预告，到点后再弹「下班」正式通知。
// 宿主刷新间隔锁死 60 秒（next_delay 的最小 clamp=60、default_refresh()=60、
// Fixed(now + interval.max(60))），到点那一刻未必有 refresh，正式通知最多晚
// 60 秒；预告把这个延迟提前覆盖掉，用户在到点前后都能收到提醒。
// 宿主 NoticeHistory::accept 还有 60 秒节流（last_ms）：两条通知间隔 <60 秒
// 时后一条会被丢弃。故窗口放宽，且不在插件侧用 storage 提前阻断，让被节流
// 拒绝的那次能在后续 refresh 重试；由宿主 notice.id（带日期、持久化）去重
// 保证每条当天只显示一次。
const PRE_NOTIFY_WINDOW = 120;   // 到点前允许预告的秒数窗口（约 1~2 分钟）
const NOTIFY_WINDOW = 180;       // 到点后允许正式通知的秒数窗口（留重试余量）
const PINNED_FADE_SECONDS = 30;  // 到点后常驻项在岛上保留的秒数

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

    // ===== 常驻项生命周期 =====
    // 工作日：到达上班时间上岛 → 下班到点后 30 秒撤下 → 次日上班时间重新上岛。
    // 休息日保留「休」空环（沿用复审约定，不随工作日周期撤下）。
    // 撤下靠「不返回 pinned」：宿主 set_output(id, None) 会移除常驻内容，
    // 但常驻排列 order 仍保留该 id，次日重新返回 pinned 时按原位置自动恢复，
    // 不需要 storage 记录状态，纯由当前时间推导。
    // 注意 30 秒是逻辑阈值，实际生效受宿主 60 秒刷新粒度影响：到点后
    // 第一次 elapsed>=30 的刷新才撤下，通常落在到点后 30~90 秒。
    const showPinned = rest
        || (active && seconds >= startAt)
        || (done && elapsed < PINNED_FADE_SECONDS);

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
    // 侧边画布只有 36 × 22，上下布局只放一行文字：
    // 工作中显示最大单位（4时 / 30分），休息 / 到点收为单字「休」/「到」。
    const sideText = rest ? '休' : (done ? '到' : largestUnit(left));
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

    // 到点后倒计时已经结束：点击下班通知打开状态页时，展开页不再画
    // 圆环 / 进度条（否则看起来「圆环计时还在」），改为纯文字收尾。
    // 岛顶 / 侧边的常驻圆环保留，仍按上面那套状态渲染。
    const doneNodes = [
        { text: bigText, at: [193.5, 28], size: 24, weight: 700,
          align: 'center', max_width: 320, lines: 1, fill: '$accent' },
        { text: bigSub, at: [193.5, 50], size: 12,
          align: 'center', max_width: 320, lines: 1, fill: '$muted' },
        { text: workText, at: [193.5, 68], size: 11,
          align: 'center', max_width: 320, lines: 1, fill: '$accent' }
    ];
    const canvas = {
        height: 84,
        binds: binds,
        nodes: done ? doneNodes : ringNodes.concat(textNodes, barNodes)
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
        // 侧面停靠（左 / 右）：大圆环 + 环内文字，与岛顶共用同一套进度。
        // 宿主把侧边常驻画布硬锁为 36 × 22：parse_pinned 强制 height=22
        // （插件声明其它值会直接报错），draw_at 固定绘制区 36×22 并据此裁剪，
        // 缩放恒为 1（width=canvas_width=36）。常驻格子实际有 42px，但插件
        // 只能用中间这 22px；内置网速项走另一套无限制绘制，所以能画 20px 图标。
        // 22px 里「圆环在上 + 文字在下」的环最大只有 11.4px（环 + 间隙 + 8px 字行高），
        // 想让圆环和内置项一样大（20px），只能把文字移到环内：
        //   圆环 r=9 / 线宽 2 → 外缘 10，外径 20，圆心 (18,11)，
        //   占 x[8,28] / y[1,21]，完整落在 36 × 22 内；环内可用直径 = 2*(9-1) = 16。
        //   文字 size=8 / at.y=12.6 → 字框 [6.2,15.8]（中心 11，与环共中心），
        //   max_width=15 ≤ 环内径 16，单行居中显示最大单位（8时 / 30分 / 休 / 到）。
        // 画布文字 at.y 是基线：单行字框约 [at.y-0.8*size, at.y+0.4*size]。
        // 休息日 0 进度（空环）、到点后满环、工作中由 work 绑定实时推进。
        side_canvas: {
            width: 36,
            binds: binds,
            nodes: [
                { circle: [18, 11, 9], stroke: '$track', width: 2 },
                {
                    arc: { c: [18, 11], r: 9, start: -90, sweep: miniSweep },
                    stroke: '$accent', width: 2, cap: 'round'
                },
                { text: sideText, at: [18, 12.6], size: 8, weight: 700,
                  align: 'center', max_width: 15, lines: 1, fill: '$text' }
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

    // ===== 两段式提醒 =====
    // 预告：active 且距到点 0~120 秒（约提前 1~2 分钟）。刷新每 60 秒一次，
    //       120 秒窗口必然覆盖至少两次 refresh，不会因相位漏发。
    // 正式：done 且 elapsed ∈ [0, 180)。用 elapsed 而不是 left 判断，
    //       left 到点即归零且恒为 0，会让当天 22:00 首次打开也误触发。
    // 去重交给宿主：notice.id 带当天日期，NoticeHistory.ids 永久去重。
    // 这里**不**用 storage 提前阻断，否则一旦这次 refresh 的通知被宿主
    // 60 秒节流拒绝，插件以为发过了，后面就不再重试 → 整天漏发。
    // 窗口内每次 refresh 都返回同一 id，宿主因 id 重复只显示一次；
    // 被节流的那次 last_ms 不更新，后续 refresh 仍能补发。
    // 注意：宿主全局「显示通知正文」(notification_preview) 关闭时，
    // hide_content() 会把 title 与 body 一起清空，详情只显示「通知正文已隐藏」
    // ——插件侧无法绕过，需在 设置 → 通用 打开「显示通知正文」。
    let notice;
    let noticeKind;
    if (settings.notice === 'true' && !rest) {
        if (active && left > 0 && left <= PRE_NOTIFY_WINDOW) {
            notice = {
                id: 'offwork-pre-' + today,
                title: '快下班了',
                body: '距离 ' + settings.target + ' 还有约 '
                    + Math.max(1, Math.round(left / 60)) + ' 分钟，先收个尾吧'
            };
            noticeKind = 'pre';
        } else if (done && elapsed >= 0 && elapsed < NOTIFY_WINDOW) {
            notice = {
                id: 'offwork-' + today,
                title: settings.target + ' ' + title + '时间到',
                body: '辛苦了，收工吧\n已工作 ' + worked + '，明天见'
            };
            noticeKind = 'done';
        }
    }

    const out = {
        status: status,
        canvas: canvas,
        card: cardText,
        // active 时请求在下班时刻重算；到点后 30 秒内再请求一次撤下时机。
        // 宿主会把这些时间点 clamp 到「本次刷新 + 60 秒」下限，因此提醒
        // 延迟 0~60 秒、常驻撤下 30~90 秒，都是宿主刷新粒度所致；
        // 两段式提醒用「提前 1~2 分钟的预告」把正式通知的延迟覆盖掉。
        next_refresh_at: active ? targetAt
            : (done && elapsed < PINNED_FADE_SECONDS ? targetAt + PINNED_FADE_SECONDS : 0)
    };
    // 不上岛时整个 pinned 都不返回，宿主会撤下岛顶与侧边的常驻圆环。
    if (showPinned) out.pinned = pinned;
    if (notice) {
        out.notice = notice;
        // 合并写入，不能覆盖上一条通知留下的日期（宿主会用整个 output.storage
        // 替换 record.storage）。这两个日期只作诊断记录，不参与去重判断。
        out.storage = Object.assign({}, storage || {},
            noticeKind === 'pre' ? { pre_notified_day: today } : { notified_day: today });
    } else if (storage) {
        out.storage = storage;
    }
    return out;
}
