// 键鼠电量 · 岛仔状态页插件（迈从 G98 V3 键盘 + 罗技 G304X 鼠标）
// 数据来自本机桥接服务（source.read: loopback）：键鼠电量托盘读取 HID 后返回 JSON。
// devices 列表现为两台设备：kind 'keyboard'（键盘，列表首位）与 'mouse'（鼠标，HID++）。
// pinned 为双层胶囊：上行鼠标、下行键盘；details 页两行卡片。
// refresh 每次从头执行，需要跨次保存的内容放 storage。

var BRIDGE_HINT = 'http://127.0.0.1:17359/status';
var START_HINT = 'python mchose_bridge.py';

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

function levelColor(pct) {
  if (pct === null || typeof pct !== 'number') return '$dim';
  if (pct >= 60) return '#4CC38A';
  if (pct >= 25) return '#F5A524';
  return '#E5484D';
}

// 充电状态只认四种，页面与常驻位共用同一套措辞
function chargeInfo(dev) {
  var s = dev && dev.chargeState;
  if (s === 'charging') return { key: 'charging', text: '充电中', metric: '充电中', bolt: true };
  if (s === 'full') return { key: 'full', text: '已充满', metric: '已充满', bolt: false };
  if (s === 'no-charge') return { key: 'idle', text: '未充电', metric: '电池', bolt: false };
  return { key: 'unknown', text: '充电状态未知', metric: '未知', bolt: false };
}

// 桥接给的原因码 → 用户看得懂的短句
function offlineLabel(code, fallback) {
  if (code === 'no-answer') return '设备休眠，暂无读数';
  if (code === 'not-connected') return '未检测到接收器';
  if (code === 'open-failed' || code === 'write-failed') return '接收器被占用';
  if (code === 'no-battery-feature') return '有线设备，无电池';
  return fallback;
}

function pickDevice(list, kind) {
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].kind === kind) return list[i];
  }
  return null;
}

// 解析 bridge JSON：{mouse, kb, at, offline, broken}
function parsePayload(source) {
  if (!source || source.status !== 'ready' || !source.text) return null;
  var data;
  try { data = JSON.parse(source.text); } catch (e) { return null; }
  if (!data || !Array.isArray(data.devices)) return null;
  var kb = pickDevice(data.devices, 'keyboard');
  var mouse = pickDevice(data.devices, 'mouse');
  if (!kb && !mouse && data.devices.length) kb = data.devices[0];
  var offline = data.offline && data.offline.length ? data.offline[0] : null;
  // 只认桥接给的"最近一次真正读到数据"的时刻
  var sampled = typeof data.sampled === 'number' && data.sampled > 0 ? data.sampled : 0;
  return {
    mouse: mouse,
    kb: kb,
    at: sampled * 1000,
    offline: offline,
    broken: !mouse && !kb && !offline
  };
}

// 罗技接收器读到的名字可能只是「罗技无线设备」，统一成型号名
var MOUSE_FALLBACK = '罗技无线设备';
var KB_FALLBACK = '2.4G 键盘';

function shortName(dev, kind) {
  var name = (dev && dev.name) || '';
  name = String(name).replace(/\s*2\.4G$/i, '').replace(/MCHOSE\s+/i, '迈从 ');
  if (!name || /receiver|罗技无线设备/i.test(name)) {
    return kind === 'mouse' ? MOUSE_FALLBACK : KB_FALLBACK;
  }
  return name;
}

function ageText(at) {
  if (!at) return '';
  var mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return mins + ' 分钟前';
  var hours = Math.floor(mins / 60);
  if (hours < 24) return hours + ' 小时前';
  return Math.floor(hours / 24) + ' 天前';
}

// 设备小图标：全部用 rect 拼（宿主必定支持），主体用档位色、细节用 $track，
// 在深色胶囊上读作「带细节的实心图标」，避免依赖未知的背景色做镂空。
function mouseGlyph(x, y, c, k) {
  k = k || 1;
  return [
    { rect: [x, y, 7 * k, 11 * k], r: 3.5 * k, fill: c },
    { rect: [x + 3 * k, y + 2 * k, 1.2 * k, 2.6 * k], r: 0.6 * k, fill: '$track' }
  ];
}

function kbGlyph(x, y, c, k) {
  k = k || 1;
  var nodes = [{ rect: [x, y + 1.5 * k, 12 * k, 7.5 * k], r: 1.6 * k, fill: c }];
  for (var i = 0; i < 3; i++) {
    nodes.push({ rect: [x + (2 + i * 3.1) * k, y + 3.6 * k, 1.8 * k, 1.5 * k], r: 0.6 * k, fill: '$track' });
  }
  return nodes;
}

// 单台设备在详情页里的一行（高 50）：图标 + 标签 + 型号 + 大号百分比 + 状态 + 余量条
function rowNodes(y, title, dev, pct, stale, offlineText) {
  var info = chargeInfo(dev);
  var col = stale ? '$dim' : levelColor(pct);
  var subtitle;
  if (pct === null) subtitle = offlineText || (dev ? '暂无读数' : '未连接');
  else if (stale) subtitle = '旧读数 · ' + info.text;
  else subtitle = '2.4G 无线 · ' + info.text;
  var isMouse = title === '鼠标';
  var nodes = isMouse ? mouseGlyph(22, y + 5, pct === null ? '$dim' : col, 1.2)
                      : kbGlyph(21, y + 6, pct === null ? '$dim' : col, 1.15);
  nodes.push({ text: title, at: [46, y + 16], size: 11, fill: '$muted', max_width: 40 });
  nodes.push({ text: shortName(dev, isMouse ? 'mouse' : 'keyboard'), at: [84, y + 16], size: 13, weight: 700, fill: '$text', max_width: 150 });
  nodes.push({ text: pct === null ? '—' : (stale ? '旧 ' + pct + '%' : pct + '%'), at: [365, y + 18], size: 18, weight: 800, align: 'right', fill: pct === null ? '$dim' : col });
  nodes.push({ text: subtitle, at: [46, y + 34], size: 10, fill: '$muted', max_width: 300 });
  nodes.push({ rect: [22, y + 40, 343, 8], r: 4, fill: '$track' });
  if (pct !== null && pct > 0) {
    nodes.push({ rect: [22, y + 40, 343 * pct / 100, 8], r: 4, fill: stale ? '$dim' : col });
  }
  return nodes;
}

function pageCanvas(mouse, kb, offlineMouse, offlineKb, store, mStale, kStale, hint) {
  var mPct = mouse && typeof mouse.battery === 'number' ? clamp(mouse.battery, 0, 100) : null;
  var kPct = kb && typeof kb.battery === 'number' ? clamp(kb.battery, 0, 100) : null;
  var h = hint ? 136 : 120;
  var nodes = [{ rect: [0, 0, 387, h], r: 14, fill: '$card' }];
  nodes = nodes.concat(rowNodes(14, '鼠标', mouse, mPct, mStale, offlineMouse));
  nodes = nodes.concat(rowNodes(64, '键盘', kb, kPct, kStale, offlineKb));
  if (hint) {
    // 低电量提示直接画在画布里（宿主不会替我们展示 status.alert 到展开页）
    nodes.push({ text: hint, at: [22, 128], size: 10, weight: 700, fill: '#E5484D', max_width: 343 });
  }
  return { height: h, nodes: nodes };
}

// 闪电只属于「正在充电」：坐标随行高计算，保证落在条与数字之间
function boltPath(x, y) {
  return 'M' + (x + 2.2) + ' ' + (y + 2.4) + ' L' + (x + 6) + ' ' + (y + 2.4) +
         ' L' + (x + 3.6) + ' ' + (y + 5.6) + ' L' + (x + 6.2) + ' ' + (y + 5.6) +
         ' L' + (x + 0.4) + ' ' + (y + 10) + ' L' + (x + 2.4) + ' ' + (y + 6.2) +
         ' L' + (x + 0.6) + ' ' + (y + 6.2) + ' Z';
}

// 常驻胶囊：双层，每层 11px —— 上行鼠标、下行键盘；图标 + 条 + 数字（充电加闪电）
function pinnedLayer(y, pct, kind, stale, charging) {
  var col = stale ? '$dim' : levelColor(pct);
  var nodes = kind === 'mouse' ? mouseGlyph(3.5, y + 0.2, col, 1) : kbGlyph(1, y + 1.0, col, 1);
  nodes.push({ rect: [16, y + 4, 54, 4], r: 2, fill: '$track' });
  if (pct !== null && pct > 0) {
    nodes.push({ rect: [16, y + 4, 54 * pct / 100, 4], r: 2, fill: stale ? '$dim' : col });
  }
  if (charging && !stale) {
    nodes.push({ path: boltPath(71.2, y + 1), fill: '$text' });
  }
  nodes.push({
    text: pct === null ? '—' : (stale ? '旧' + pct : pct + '%'),
    at: [102, y + 9.3], size: 9.5, weight: 700, align: 'right',
    fill: pct === null ? '$dim' : (stale ? '$dim' : col)
  });
  return nodes;
}

function pinnedCanvas(mPct, kPct, mStale, kStale, mCharging, kCharging) {
  return {
    width: 104, height: 22, fit_width: true,
    nodes: pinnedLayer(0, mPct, 'mouse', mStale, mCharging)
      .concat(pinnedLayer(11, kPct, 'keyboard', kStale, kCharging))
  };
}

function refresh(input) {
  var source = input.source || {};
  var store = input.storage || {};
  var parsed = parsePayload(source);

  if (source.status === 'unconfigured') {
    return {
      status: { state: 'idle', label: '请授权桥接地址', summary: '插件详情 → 授权数据源，填写 ' + BRIDGE_HINT },
      canvas: {
        height: 116,
        nodes: [
          { rect: [0, 0, 387, 116], r: 14, fill: '$card' },
          { text: '还没有授权数据源', at: [22, 44], size: 15, weight: 700, fill: '$text' },
          { text: '插件详情 → 授权数据源 → 填写', at: [22, 68], size: 12, fill: '$muted' },
          { text: BRIDGE_HINT, at: [22, 88], size: 12, fill: '$accent' }
        ]
      },
      pinned: { canvas: pinnedCanvas(null, null, true, true, false, false) },
      storage: store
    };
  }

  var mouse = parsed && parsed.mouse ? parsed.mouse : null;
  var kb = parsed && parsed.kb ? parsed.kb : null;

  if (!mouse && !kb) {
    var label, summary;
    if (source.status === 'offline') {
      label = '桥接服务未启动';
      summary = '运行 ' + START_HINT + '，再授权 ' + BRIDGE_HINT;
    } else if (!parsed || parsed.broken) {
      label = '桥接回包异常';
      summary = '检查 ' + BRIDGE_HINT + ' 是否返回 devices 数组';
    } else {
      label = offlineLabel(parsed.offline && parsed.offline.code, '暂无设备数据');
      summary = (parsed.offline && parsed.offline.reason) || '接收器没有回包';
    }
    var oldM = typeof store.mouse_level === 'number' ? store.mouse_level : null;
    var oldK = typeof store.level === 'number' ? store.level : null;
    // 曾经读到过数据：这次失败多半是采集繁忙/请求超时（瞬时的）。保留上次读数上屏，
    // 避免宿主因为一次失联把整条电量条撤下，出现"消失十几秒又回来"的闪烁。
    if (oldM !== null || oldK !== null) {
      return {
        status: {
          state: 'succeeded',
          label: '鼠标 ' + (oldM === null ? '—' : oldM + '%') +
                 ' · 键盘 ' + (oldK === null ? '—' : oldK + '%') + '（旧读数）',
          summary: '桥接暂不可达（' + label + '）· 上次读数 ' + ageText(store.at),
          metrics: [
            { label: '鼠标', value: oldM === null ? '未知' : oldM + '%' },
            { label: '键盘', value: oldK === null ? '未知' : oldK + '%' }
          ],
          observed_at: Math.floor((store.at || Date.now()) / 1000)
        },
        // 展开页也要保留这两台的旧读数（此前传 null，两行都退化成「—」）
        canvas: pageCanvas(
          oldM === null ? null : { battery: oldM, stale: true },
          oldK === null ? null : { battery: oldK, stale: true },
          label, label, store, true, true),
        pinned: { canvas: pinnedCanvas(oldM, oldK, true, true, false, false) },
        storage: store
      };
    }
    return {
      status: { state: 'offline', label: label, summary: summary },
      canvas: pageCanvas(null, null, label, label, store, true, true),
      pinned: { canvas: pinnedCanvas(null, null, true, true, false, false) },
      storage: store
    };
  }

  var mPct = mouse && typeof mouse.battery === 'number' ? clamp(mouse.battery, 0, 100) : null;
  var kPct = kb && typeof kb.battery === 'number' ? clamp(kb.battery, 0, 100) : null;
  var mInfo = chargeInfo(mouse);
  var kInfo = chargeInfo(kb);

  // 逐设备判断新旧：优先用该设备自己的 devices[].sampled，缺失时退回全局 sampled。
  // 不能把全局时间套给两台——键盘旧、鼠标刚读到新值时，新鲜的鼠标会被误标旧。
  function staleOf(dev, pct) {
    if (!dev || pct === null) return true;
    if (dev.stale === true) return true;
    // parsed.at 已是毫秒；devices[].sampled 是 Unix 秒
    var ms = (typeof dev.sampled === 'number' && dev.sampled > 0) ? dev.sampled * 1000 : parsed.at;
    if (!ms) return true;
    var age = Date.now() - ms;
    return age > 30000 || age < -5000;
  }
  var mStale = staleOf(mouse, mPct);
  var kStale = staleOf(kb, kPct);
  var stale = mStale && kStale;                // 页面级文案：两台都旧时才说"旧读数"

  var nextStorage = {
    level: kPct === null ? (typeof store.level === 'number' ? store.level : null) : kPct,
    mouse_level: mPct === null ? (typeof store.mouse_level === 'number' ? store.mouse_level : null) : mPct,
    at: parsed.at || Date.now()
  };
  // storage 只要有变化，宿主就会回写整个插件文件（约 126 KB，含封面）。数值没变时
  // 保持 storage 原样，把每 10 秒一次的磁盘写入降到「读数真正变化时」才发生。
  var changed = nextStorage.level !== (typeof store.level === 'number' ? store.level : null) ||
                nextStorage.mouse_level !== (typeof store.mouse_level === 'number' ? store.mouse_level : null);
  if (!changed && store.at) {
    nextStorage.at = store.at;
  }

  function part(title, pct, info, dev, isStale) {
    if (!dev || pct === null) return title + ' 无读数';
    var suffix = isStale ? '（旧）' : (info.key === 'charging' ? ' 充电中' : (info.key === 'full' ? ' 已充满' : ''));
    return title + ' ' + pct + '%' + suffix;
  }

  // 低电量提示：只针对新鲜读数，旧读数不提示
  var lowItems = [];
  if (mPct !== null && !mStale && mPct < 20) lowItems.push('鼠标 ' + mPct + '%');
  if (kPct !== null && !kStale && kPct < 20) lowItems.push('键盘 ' + kPct + '%');
  var lowHint = lowItems.length ? '电量偏低：' + lowItems.join('、') + '，记得补电' : null;

  var label = part('鼠标', mPct, mInfo, mouse, mStale) + ' · ' + part('键盘', kPct, kInfo, kb, kStale);
  var summary = shortName(mouse, 'mouse') + ' · ' + shortName(kb, 'keyboard') + ' · ' + (stale ? '旧读数 ' + ageText(parsed.at) : '实时');

  var lowPct = null;
  if (mPct !== null && !mStale) lowPct = mPct;
  if (kPct !== null && !kStale) lowPct = lowPct === null ? kPct : Math.min(lowPct, kPct);

  return {
    status: {
      state: lowPct !== null && lowPct < 20 ? 'error' : 'succeeded',
      label: label,
      summary: summary,
      metrics: [
        { label: '鼠标', value: mPct === null ? '未知' : mPct + '%' },
        { label: '键盘', value: kPct === null ? '未知' : kPct + '%' }
      ],
      alert: lowPct !== null && lowPct < 20 ? '有设备电量偏低，记得补电' : undefined,
      observed_at: parsed.at ? Math.floor(parsed.at / 1000) : Math.floor(Date.now() / 1000)
    },
    canvas: pageCanvas(mouse, kb, null, null, nextStorage, mStale, kStale, lowHint),
    pinned: { canvas: pinnedCanvas(mPct, kPct, mStale, kStale, mInfo.bolt && !mStale, kInfo.bolt && !kStale) },
    storage: nextStorage
  };
}
