const TOOL_LABELS = {
  codex: "Codex", workbuddy: "WorkBuddy", dsh: "DeepSeek Harness", zcode: "ZCode",
  claude: "Claude Code", gemini: "Gemini CLI", copilot: "Copilot CLI", opencode: "OpenCode"
};
const TODAY = "#69ABFF";
const TOTAL = "#B4A4FF";

function exact(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function compact(n, spaced = true) {
  const gap = spaced ? " " : "";
  if (n >= 1000000000000) return (n / 1000000000000).toFixed(1) + gap + "万亿";
  if (n >= 100000000) return (n / 100000000).toFixed(2) + gap + "亿";
  if (n >= 10000) return (n / 10000).toFixed(1) + gap + "万";
  return exact(n);
}

function text(value, x, y, size, fill, extras = {}) {
  return { text: value, at: [x, y], size, fill, ...extras };
}

function tile(x, width, label, amount, accent) {
  return [
    { rect: [x, 0, width, 72], r: 12, fill: "$card" },
    { rect: [x + 12, 14, 3, 8], r: 1.5, fill: accent },
    text(label, x + 21, 22, 12, "$muted", { weight: 600 }),
    text(amount === null ? "—" : compact(amount), x + 12, 48, 27, "$text",
      { weight: 700, max_width: width - 24 }),
    text(amount === null ? "等待刷新" : exact(amount) + " Token", x + 13, 65, 10, "$muted",
      { max_width: width - 25 })
  ];
}

function pinnedCanvas(today, total, stale, supportsPrimary, dayMark) {
  const pinned = {
    canvas: {
      width: 149,
      nodes: [
        text(dayMark, 1, 15, 10, "$muted"),
        text(today === null ? "—" : compact(today, false), 15, 15, 12, stale ? "$muted" : TODAY, {weight: 650, max_width: 54}),
        { line: [71, 6, 71, 16], stroke: "$track", width: 1 },
        text("总", 79, 15, 10, "$muted"),
        text(compact(total, false), 94, 15, 12, "$text", {weight: 650, max_width: 54})
      ]
    }
  };
  if (supportsPrimary) pinned.primary = { view: "today", item: "today" };
  return pinned;
}

function waiting(label, note, state) {
  return {
    pinned: { text: "Token", value: "今— · 总—", icon: "chart" },
    status: { state, label, note },
    canvas: { height: 74, nodes: [
      text(label, 12, 29, 17, "$text", { weight: 650 }),
      text(note, 12, 52, 11, "$muted", { max_width: 360 })
    ] }
  };
}

function validTokens(n) {
  return Number.isSafeInteger(n) && n >= 0;
}

// QuickJS need not provide Intl. The exporter verifies the source calendar.
// The offset only formats the observation. DST can change it before midnight.
function sourceWindow(u) {
  if (u.version !== 2 || typeof u.timeZone !== "string" ||
      !/^[A-Za-z0-9_+./-]{1,64}$/.test(u.timeZone) ||
      !Number.isInteger(u.offsetMinutes) || Math.abs(u.offsetMinutes) > 840 ||
      !Number.isSafeInteger(u.endsAt) || u.endsAt <= u.observedAt ||
      u.endsAt - u.observedAt > 26 * 3600000) return null;
  const local = new Date(u.observedAt + u.offsetMinutes * 60000).toISOString();
  if (local.slice(0, 10) !== u.day) return null;
  return { day: u.day.slice(5).replace("-", "/"), time: local.slice(11, 16) };
}

function refresh(input) {
  if (!input.source || input.source.status === "unconfigured") {
    return waiting("等待授权", "在插件详情选择 Token Monitor 的本机用量文件。", "idle");
  }
  if (input.source.status !== "ready") {
    return waiting("等待读取用量", "打开 Token Monitor，等待它刷新用量。", "offline");
  }
  let usage;
  try {
    usage = JSON.parse(input.source.text);
  } catch {
    return waiting("暂时无法读取", "等待下一次用量更新。", "offline");
  }
  const now = Number.isSafeInteger(input.now) ? input.now : Date.now();
  if (![1, 2].includes(usage?.version) || !validTokens(usage.totalTokens) || !validTokens(usage.allTimeTokens)
    || !Number.isSafeInteger(usage.observedAt) || usage.observedAt < 0
    || usage.observedAt > now + 60000 || usage.observedAt >= 253402214400000) {
    return waiting("等待读取用量", "等待 Token Monitor 刷新本机快照。", "idle");
  }

  const windowInfo = sourceWindow(usage);
  const isToday = !!windowInfo && now >= usage.observedAt && now < usage.endsAt;
  const today = isToday ? usage.totalTokens : null;
  const total = usage.allTimeTokens;
  const stale = !isToday || now - usage.observedAt > 15 * 60000;
  const localDay = isToday && input.today === usage.day;
  const dayLabel = isToday ? (localDay ? "今日" : "统计日") + " · " + windowInfo.day : "当日用量";
  const nodes = [...tile(0, 188, dayLabel, today, TODAY), ...tile(199, 188, "总计", total, TOTAL)];

  const tools = isToday && Array.isArray(usage.tools) ? usage.tools
    .filter(tool => typeof tool?.id === "string" && validTokens(tool.tokens) && tool.tokens > 0)
    .slice(0, 3) : [];
  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    const y = 90 + i * 16;
    const amount = compact(tool.tokens);
    const label = Object.hasOwn(TOOL_LABELS, tool.id) ? TOOL_LABELS[tool.id] : tool.id;
    nodes.push(text(label, 3, y, 11, "$muted", { max_width: 126 }));
    nodes.push({ rect: [135, y - 6, 158, 4], r: 2, fill: "$track" });
    if (today > 0) {
      nodes.push({ rect: [135, y - 6, Math.max(2, Math.min(158, 158 * tool.tokens / today)), 4],
        r: 2, fill: TODAY, opacity: i === 0 ? .9 : .58 });
    }
    nodes.push(text(amount, 384, y, 11, "$text", { align: "right", max_width: 82 }));
  }
  const footerY = tools.length ? 90 + tools.length * 16 : 91;
  const note = !windowInfo ? "缺少有效统计日，请更新导出工具至快照 v2" :
    (isToday ? (stale ? "上次快照" : "更新") : (now < usage.observedAt ? "请核对时间" : "已跨日，等待刷新")) +
    " · " + windowInfo.day + " " + windowInfo.time + " · " + usage.timeZone;
  nodes.push(text(note, 384, footerY, 10, "$muted", { align: "right", max_width: 380 }));

  return {
    pinned: pinnedCanvas(today, total, stale, input.supports_pinned_primary, localDay ? "今" : "日"),
    status: { state: stale ? "paused" : "succeeded", label: "Token 用量" },
    canvas: { height: footerY + 4, nodes }
  };
}

