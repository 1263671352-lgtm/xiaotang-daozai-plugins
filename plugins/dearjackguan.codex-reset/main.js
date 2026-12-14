// Codex 额度重置监控 —— 数据源：https://aihot.news/codex-reset
// 岛仔通过授权的 HTTPS 数据源每 5 分钟拉取一次页面，这里解析出关键状态。

const SOURCE_CHECK_MAX_AGE_MS = 30 * 60 * 1000; // 源站通常约每 10 分钟检查一次。
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const FETCH_TTL_SECONDS = 600;

function parseSourceCheck(check, now) {
  // 源站使用北京时间，通常省略年份。取离当前时间最近的有效年份，
  // 然后单独拒绝未来时间，不能把未来几分钟误当成去年的检查。
  const match = /^(?:(\d{4})[/-])?(\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})$/.exec(check || "");
  if (!match) return null;
  const [, explicitYear, m, d, h, minute] = match;
  const year = new Date(now + BEIJING_OFFSET_MS).getUTCFullYear();
  let closest = null;
  for (const y of explicitYear ? [Number(explicitYear)] : [year, year - 1, year + 1]) {
    const civil = new Date(Date.UTC(y, Number(m) - 1, Number(d), Number(h), Number(minute)));
    if (civil.getUTCFullYear() !== y || civil.getUTCMonth() + 1 !== Number(m) ||
        civil.getUTCDate() !== Number(d) || civil.getUTCHours() !== Number(h) ||
        civil.getUTCMinutes() !== Number(minute)) continue;
    const time = civil.getTime() - BEIJING_OFFSET_MS;
    if (closest === null || Math.abs(now - time) < Math.abs(now - closest)) closest = time;
  }
  return closest;
}

function refresh({ sources, now = Date.now() }) {
  const codex = sources && sources.codex;
  if (!codex || codex.status !== "ready" || typeof codex.text !== "string") {
    return { status: null };
  }
  const html = codex.text;

  // meta description 里是一句话摘要：「12月8日：暂无新的待生效预告，上一次额度重置：12月3日确认。」
  let desc = "";
  const dm = html.match(/<meta name="description" content="([^"]*)"/);
  if (dm) desc = dm[1].replace(/\s+/g, " ").trim();

  function find(re) {
    const m = html.match(re);
    return m ? m[1].replace(/\s+/g, " ").trim() : null;
  }

  const warning = find(/>\s*([^<>]*(?:监控异常|更新稍有延迟)[^<>]*)</);
  const healthy = find(/>\s*(监控正常)\s*</) !== null;
  const status = warning || (healthy ? "监控正常" : null);
  const check = find(/最近检查(?:\s|<!--(?:(?!-->)[^])*-->)*<span[^>]*>([^<]+)<\/span>/);
  const resets90 = find(/近 90 天额度重置<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const cards90 = find(/近 90 天发重置卡<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const interval = find(/通常间隔<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const lastReset = find(/上次额度重置<\/dt><dd[^>]*>([^<]+)<\/dd>/);

  // 从摘要里拆出「预计/预告」和「上一次重置」
  let pending = null;
  let lastLine = null;
  if (desc) {
    const pm = desc.match(/^(.*?)：(.*?)，上一次额度重置：(.*?)。/);
    if (pm) {
      pending = pm[2].trim();
      lastLine = pm[3].trim();
    } else {
      const alt = desc.match(/(暂无新的待生效预告|[^，。]*待生效[^，。]*)/);
      if (alt) pending = alt[1].trim();
    }
  }

  if (!desc && !status && !resets90 && !check) return { status: null };

  const metrics = [];
  if (pending) metrics.push({ label: "预告", value: pending });
  if (lastReset || lastLine) metrics.push({ label: "上次重置", value: lastReset || lastLine });
  if (interval) metrics.push({ label: "通常间隔", value: interval });
  if (resets90) metrics.push({ label: "90 天重置", value: resets90 });
  if (cards90) metrics.push({ label: "90 天重置卡", value: cards90 });
  if (check) metrics.push({ label: "站点最近检查", value: check });

  const checkedAt = parseSourceCheck(check, now);
  const known = checkedAt !== null && checkedAt <= now;
  const fresh = known && now - checkedAt < SOURCE_CHECK_MAX_AGE_MS;
  const ok = fresh && healthy && !warning;
  const alert = !known ? "状态未知" : !fresh ? "数据较旧" : (status || "状态未知");
  const fetchedAt = Math.floor(now / 1000);
  // 缓存仍按抓取计时，但绿色状态不能活过源站检查的新鲜期。
  const expiresAt = ok
    ? Math.min(fetchedAt + FETCH_TTL_SECONDS, Math.floor((checkedAt + SOURCE_CHECK_MAX_AGE_MS) / 1000))
    : fetchedAt + FETCH_TTL_SECONDS;

  return {
    status: {
      state: ok ? "succeeded" : "running",
      label: "Codex 额度重置",
      summary: desc ? desc.split("。")[0] + "。" : alert,
      metrics: metrics,
      alert: alert,
      note: "来源：AIHOT · 非 OpenAI 官方页面",
      observed_at: fetchedAt,
      expires_at: expiresAt
    }
  };
}
