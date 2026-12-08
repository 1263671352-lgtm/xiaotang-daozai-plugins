/* MIT，保留目录中的 LICENSE。
 * 岛仔 QuickJS 调用 refresh；Node 桥接需手动启动、Ctrl+C 停止：
 * node main.js --bridge
 * 可选 --home <Codex目录> --port <端口>，默认 CODEX_HOME 或 ~/.codex。
 * 仅只读 sessions 最近八个UTC日期目录最多32个会话，不读取 auth.json。
 * 只返回状态、计划计数、Token统计、项目目录末段和额度快照，不返回消息或工具参数。
 * 授权完整地址 http://127.0.0.1:17863/codex 。额度来自日志，不主动查询账户。
 */
function num(v) { return typeof v === "number" && isFinite(v); }
function clean(v, n) { return String(v || "").replace(/[\x00-\x1f]/g, " ").slice(0, n); }
function tokenNumber(v) { return num(v) && v >= 0 ? v : null; }
function normalizeTokenUsage(usage) {
    if (!usage || typeof usage !== 'object') return null;
    var u={};
    ['inputTokens','outputTokens','cachedInputTokens','totalTokens','contextUsedTokens','contextWindow'].forEach(function(key){u[key]=tokenNumber(usage[key]);});
    // input_tokens 已含 cached_input_tokens，output_tokens 已含 reasoning_output_tokens；均不能再加一次。
    if(u.totalTokens===null && u.inputTokens!==null && u.outputTokens!==null)u.totalTokens=u.inputTokens+u.outputTokens;
    return u;
}
function parseTokenInfo(info) {
    if(!info||typeof info!=='object')return null;
    var total=info.total_token_usage||{},last=info.last_token_usage||{};
    var used=tokenNumber(last.total_tokens);
    if(used===null&&tokenNumber(last.input_tokens)!==null&&tokenNumber(last.output_tokens)!==null)used=last.input_tokens+last.output_tokens;
    return normalizeTokenUsage({inputTokens:total.input_tokens,outputTokens:total.output_tokens,cachedInputTokens:total.cached_input_tokens,
        totalTokens:total.total_tokens,contextUsedTokens:used,contextWindow:info.model_context_window});
}
function turnTokenUsage(current,baseline) {
    if(!current||!baseline)return null;
    var u={contextUsedTokens:current.contextUsedTokens,contextWindow:current.contextWindow};
    ['inputTokens','outputTokens','cachedInputTokens','totalTokens'].forEach(function(key){
        u[key]=current[key]!==null&&baseline[key]!==null&&current[key]>=baseline[key]?current[key]-baseline[key]:null;
    });
    return normalizeTokenUsage(u);
}
function recordTokenEvent(record,p,at) {
    var start=p.type==='task_started'||p.type==='turn_started'||(p.type==='user_message'&&!record.turnOpen);
    if(start){
        record.turnOpen=true;record.turnStartedAt=at;
        record.turnBaseline=record.usage||(record.historyComplete===false?null:normalizeTokenUsage({inputTokens:0,outputTokens:0,cachedInputTokens:0,totalTokens:0}));
        record.turnUsage=null;
    }
    if(p.type==='task_complete'||p.type==='turn_complete'||p.type==='turn_aborted')record.turnOpen=false;
    if(p.type==='token_count'&&p.info){
        record.usage=parseTokenInfo(p.info);record.usageAt=at;
        record.turnUsage=turnTokenUsage(record.usage,record.turnBaseline);
    }
}
function formatTokens(v) {
    if(tokenNumber(v)===null)return '未知';
    function short(n){return Math.round(n*100)/100;}
    return v>=1000000000?short(v/1000000000)+'B':v>=1000000?short(v/1000000)+'M':v>=10000?short(v/1000)+'k':String(Math.round(v));
}
function usageSummary(raw,context) {
    var u=normalizeTokenUsage(raw),c=normalizeTokenUsage(context)||u,hit=null,remaining=null,remainingPct=null;
    if(u&&u.inputTokens>0&&u.cachedInputTokens!==null&&u.cachedInputTokens<=u.inputTokens)hit=Math.round(u.cachedInputTokens/u.inputTokens*1000)/10;
    if(c&&c.contextWindow>0&&c.contextUsedTokens!==null){remaining=Math.max(0,c.contextWindow-c.contextUsedTokens);remainingPct=Math.round(remaining/c.contextWindow*1000)/10;}
    function exact(v){return tokenNumber(v)===null?'未知':String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,',');}
    return {text:'本轮 '+formatTokens(u&&u.totalTokens)+' Token · 输入 '+formatTokens(u&&u.inputTokens)+' / 输出 '+formatTokens(u&&u.outputTokens),
        second:'缓存 '+formatTokens(u&&u.cachedInputTokens)+'（'+(hit===null?'未知':hit+'%')+'）· 上下文剩 '+(remainingPct===null?'未知':remainingPct+'%'),
        detail:'本轮 '+exact(u&&u.totalTokens)+' Token；缓存命中 '+(hit===null?'未知':hit+'%')+'；上下文剩余 '+exact(remaining)+' / '+exact(c&&c.contextWindow),
        tokenHint:'本轮 '+exact(u&&u.totalTokens)+'；输入 '+exact(u&&u.inputTokens)+'；输出 '+exact(u&&u.outputTokens),
        contextHint:'上下文剩余 '+exact(remaining)+' / '+exact(c&&c.contextWindow)+(remainingPct===null?'':'（'+remainingPct+'%）'),
        hit:hit,remaining:remaining,remainingPct:remainingPct};
}
function timeText(seconds, offset) {
    if (!num(seconds) || seconds <= 0) return "未知";
    var d = new Date(seconds * 1000 + offset * 60000);
    if (!isFinite(d.getTime())) return "未知";
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return pad(d.getUTCMonth() + 1) + "/" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}
function spinningNodes(x, y, id) {
    return [
        { circle: [x, y, 6], stroke: "$track", width: 2 },
        { id: id, group: [{ arc: { c: [0, 0], r: 6, start: -90, sweep: 250 }, stroke: "$accent", width: 2, cap: "round" }],
            translate: [x, y], loop: { kind: "spin", period_ms: 1000 } }
    ];
}
function isRunning(task, now) {
    return task.status === "running" && num(task.updatedAt) && now - task.updatedAt <= 600000;
}
// 同一会话可能有多份日志快照；只保留最新状态，避免绘图节点ID重复。
function uniqueTasks(tasks) {
    var latest=Object.create(null);
    tasks.forEach(function(t){
        if(!t||typeof t.id!=='string'||!t.id)return;
        var previous=latest[t.id],at=num(t.updatedAt)?t.updatedAt:0,before=previous&&num(previous.updatedAt)?previous.updatedAt:0;
        if(!previous||at>before||at===before&&(t.mtime||0)>=(previous.mtime||0))latest[t.id]=t;
    });
    return Object.keys(latest).map(function(id){return latest[id];});
}
function completionNotice(old, snapshot, tasks, settings, now, warning, supportsCodexNotice) {
    var seen = old.completionSeen || {}, nextSeen = {}, pending = Array.isArray(old.pendingNotices) ? old.pendingNotices.slice() : [];
    var enabled = String(settings["notify-complete"]) !== "false";
    // 首次读取只建立基线。离线缓存、无效响应不产生新的完成事件。
    snapshot.tasks.forEach(function (t) {
        var at = num(t.completedAt) ? t.completedAt : 0;
        var previous = num(seen[t.id]) ? seen[t.id] : 0;
        nextSeen[t.id] = Math.max(previous, at);
        if (!warning && old.snapshot && enabled && at > previous && at > old.snapshot.observedAt && at <= now + 60000
            && tasks.some(function (match) { return match.id === t.id; })) {
            pending.push({ id: t.id, at: at, project: t.project });
        }
    });
    if (warning) nextSeen = seen;
    if (!enabled) pending = [];
    // 合并同一轮完成事件，遵守宿主每60秒一条的限制。
    var notice = null, lastNoticeAt = old.lastNoticeAt || 0;
    pending = pending.filter(function (p) { return num(p.at) && now - p.at <= 3600000; }).slice(-32);
    if (!warning && pending.length && now - lastNoticeAt >= 60000) {
        var ids = pending.map(function (p) { return p.id + ":" + p.at; }).sort().join("|");
        var hash = 2166136261;
        for (var i = 0; i < ids.length; i++) hash = Math.imul(hash ^ ids.charCodeAt(i), 16777619) >>> 0;
        notice = { id: "codex-complete-" + hash.toString(16) + "-" + Math.max.apply(null, pending.map(function (p) { return p.at; })),
            title: pending.length === 1 ? "Codex 任务完成" : "Codex " + pending.length + " 项任务完成",
            body: clean(pending.slice(0, 3).map(function (p) { return p.project || "Codex"; }).join("、") + (pending.length > 3 ? "等" : "") + "：任务已完成", 120) };
        // 单项提醒打开该会话；合并提醒明确打开最近完成的那一项。
        var target=pending.slice().sort(function(a,b){return b.at-a.at;})[0];
        if((supportsCodexNotice===true||String(settings["legacy-codex-notice"])==="true")&&target&&(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.id)||/^thr_[a-z0-9_-]{3,60}$/i.test(target.id))){
            notice.codexThreadId=target.id;
            if(pending.length>1)notice.body=clean(notice.body+'；查看最近完成的会话',120);
        }
        pending = []; lastNoticeAt = now;
    }
    return { notice: notice, completionSeen: nextSeen, pendingNotices: pending, lastNoticeAt: lastNoticeAt };
}
function taskState(task, now, offline) {
    if (offline && task.status === 'running') return { text: '状态待确认', state: 'paused', color: '$muted' };
    if (task.status === 'running') return isRunning(task, now)
        ? { text: '进行中', state: 'running', color: '$accent' }
        : { text: '长时间无更新', state: 'paused', color: '$muted' };
    if (task.status === 'completed') return { text: '已完成', state: 'succeeded', color: '#78C99C' };
    if (task.status === 'interrupted') return { text: '已中断', state: 'error', color: '#EC927A' };
    if (task.status === 'waiting') return { text: '等待确认', state: 'paused', color: '#E8B66A' };
    return { text: '状态未知', state: 'idle', color: '$muted' };
}
function textNode(text, x, y, size, color, width) {
    return { text: clean(text, 120), at: [x, y], size: size, fill: color || '$text', max_width: width || 360 };
}
function statusIcon(task, x, y, now, offline) {
    var info = taskState(task, now, offline);
    if (info.state === 'running') return spinningNodes(x, y, 'running-' + task.id);
    if (info.state === 'succeeded') return [{ path: 'M' + (x-5) + ' ' + y + 'L' + (x-1) + ' ' + (y+4) + 'L' + (x+6) + ' ' + (y-5), stroke: info.color, width: 2, cap: 'round' }];
    if (info.state === 'error') return [{ path: 'M' + (x-4) + ' ' + (y-4) + 'L' + (x+4) + ' ' + (y+4) + 'M' + (x+4) + ' ' + (y-4) + 'L' + (x-4) + ' ' + (y+4), stroke: info.color, width: 2, cap: 'round' }];
    return [{ circle: [x,y,5], stroke: info.color, width: 2 }];
}
// OpenAI 标记轮廓来自宿主内置 codex.svg，转成 M/L/Z，兼容原版画布。
var CODEX_LOGO_PATH="M-2.795 -3.342L-2.795 -5.602L-2.770 -5.776L-2.692 -5.919L-2.557 -6.030L1.986 -8.646L2.471 -8.878L2.991 -9.041L3.538 -9.137L4.103 -9.169L4.855 -9.116L5.551 -8.962L6.189 -8.717L6.765 -8.391L7.275 -7.992L7.716 -7.531L8.084 -7.015L8.377 -6.455L8.590 -5.860L8.721 -5.240L8.765 -4.603L8.764 -4.429L8.758 -4.245L8.741 -4.056L4.031 -6.815L3.753 -6.925L3.453 -6.925L3.175 -6.815L-2.795 -3.342ZM7.814 5.458L7.814 0.060L7.766 -0.242L7.623 -0.486L7.385 -0.677L1.415 -4.150L3.365 -5.268L3.520 -5.331L3.686 -5.331L3.841 -5.268L8.384 -2.651L8.917 -2.275L9.390 -1.811L9.795 -1.272L10.124 -0.677L10.368 -0.039L10.520 0.624L10.573 1.297L10.524 1.967L10.379 2.613L10.145 3.227L9.827 3.798L9.429 4.316L8.957 4.773L8.417 5.157L7.813 5.460ZM-4.198 0.703L-6.148 -0.439L-6.284 -0.550L-6.362 -0.693L-6.387 -0.867L-6.387 -6.101L-6.340 -6.779L-6.201 -7.420L-5.977 -8.019L-5.674 -8.569L-5.297 -9.065L-4.851 -9.502L-4.342 -9.872L-3.777 -10.170L-3.160 -10.390L-2.498 -10.526L-1.796 -10.573L-1.205 -10.534L-0.635 -10.418L-0.090 -10.229L0.429 -9.970L0.916 -9.645L-3.770 -6.933L-4.008 -6.742L-4.150 -6.498L-4.198 -6.196L-4.198 0.702ZM0.000 3.128L-2.795 1.558L-2.795 -1.772L0.000 -3.342L2.795 -1.772L2.795 1.558L0.000 3.128ZM1.796 10.358L1.205 10.319L0.635 10.203L0.090 10.014L-0.429 9.756L-0.916 9.431L3.770 6.719L4.008 6.528L4.150 6.284L4.198 5.982L4.198 -0.916L6.172 0.226L6.308 0.337L6.385 0.480L6.410 0.654L6.410 5.887L6.362 6.565L6.222 7.206L5.996 7.805L5.690 8.355L5.309 8.851L4.860 9.288L4.349 9.658L3.781 9.956L3.162 10.176L2.499 10.312L1.796 10.359ZM-3.841 5.055L-8.385 2.438L-8.918 2.062L-9.391 1.597L-9.795 1.059L-10.124 0.463L-10.368 -0.174L-10.520 -0.837L-10.573 -1.510L-10.526 -2.172L-10.382 -2.820L-10.144 -3.439L-9.817 -4.016L-9.409 -4.539L-8.927 -4.996L-8.384 -5.377L-7.790 -5.673L-7.790 -0.250L-7.742 0.052L-7.600 0.296L-7.362 0.488L-1.415 3.937L-3.365 5.055L-3.520 5.118L-3.686 5.118L-3.841 5.055ZM-4.103 8.955L-4.817 8.906L-5.491 8.764L-6.117 8.535L-6.692 8.228L-7.208 7.847L-7.660 7.402L-8.043 6.898L-8.350 6.342L-8.577 5.742L-8.717 5.104L-8.765 4.436L-8.758 4.246L-8.740 4.056L-8.718 3.866L-4.032 6.576L-3.746 6.687L-3.461 6.687L-3.176 6.576L2.794 3.128L2.794 5.388L2.770 5.562L2.693 5.705L2.557 5.816L-1.986 8.432L-2.471 8.664L-2.991 8.827L-3.538 8.923L-4.103 8.955ZM1.796 11.785L2.473 11.746L3.141 11.631L3.792 11.440L4.417 11.176L5.008 10.843L5.557 10.445L6.057 9.987L6.502 9.475L6.885 8.916L7.202 8.316L7.450 7.685L7.623 7.029L8.269 6.820L8.872 6.541L9.431 6.200L9.942 5.801L10.403 5.352L10.810 4.858L11.163 4.325L11.457 3.760L11.691 3.168L11.861 2.556L11.965 1.930L12.000 1.296L11.967 0.675L11.869 0.063L11.707 -0.536L11.483 -1.115L11.199 -1.671L10.856 -2.199L10.457 -2.694L10.002 -3.152L10.104 -3.652L10.169 -4.151L10.192 -4.650L10.151 -5.365L10.030 -6.050L9.835 -6.702L9.571 -7.316L9.242 -7.890L8.855 -8.418L8.414 -8.899L7.924 -9.327L7.391 -9.700L6.819 -10.013L6.213 -10.263L5.579 -10.446L4.922 -10.559L4.246 -10.597L3.611 -10.564L2.986 -10.463L2.366 -10.287L1.872 -10.723L1.332 -11.101L0.754 -11.417L0.145 -11.668L-0.488 -11.850L-1.137 -11.961L-1.795 -12.000L-2.472 -11.961L-3.141 -11.846L-3.791 -11.655L-4.416 -11.391L-5.007 -11.058L-5.556 -10.660L-6.056 -10.202L-6.501 -9.689L-6.884 -9.130L-7.202 -8.530L-7.449 -7.899L-7.622 -7.243L-8.268 -7.034L-8.872 -6.755L-9.430 -6.414L-9.941 -6.016L-10.402 -5.566L-10.810 -5.072L-11.163 -4.539L-11.457 -3.974L-11.691 -3.382L-11.861 -2.770L-11.965 -2.144L-12.000 -1.510L-11.967 -0.888L-11.869 -0.276L-11.707 0.322L-11.483 0.902L-11.199 1.458L-10.856 1.986L-10.457 2.481L-10.002 2.938L-10.104 3.438L-10.169 3.938L-10.192 4.437L-10.151 5.152L-10.030 5.837L-9.835 6.489L-9.571 7.103L-9.242 7.676L-8.855 8.205L-8.414 8.685L-7.924 9.114L-7.391 9.486L-6.819 9.799L-6.213 10.049L-5.579 10.232L-4.922 10.345L-4.246 10.383L-3.611 10.350L-2.986 10.249L-2.366 10.074L-1.872 10.510L-1.332 10.888L-0.754 11.205L-0.145 11.455L0.489 11.637L1.138 11.748L1.796 11.787Z";
function pinOutput(running, pin, offline, title, now, appearance) {
    appearance=appearance||{};var pinWidth=appearance.pinWidth||132,pinSize=appearance.pinSize||11;
    if (!pin && !running) return null;
    var nodes=[{circle:[11,11,9],stroke:offline?'$muted':'$track',width:2}];
    var start=Math.floor((num(now)?now:Date.now())/1000),binds={};
    if(running){
        // 原版常驻区支持实时绑定，但禁止 loop.spin。三个角度叠加实现4秒一圈，单个绑定约30次/秒更新。
        binds.spin={progress:[start,start+8]};
        var ring={arc:{c:[0,0],r:9,start:-90,sweep:280},stroke:'$accent',width:2,cap:'round'};
        for(var i=0;i<3;i++)ring={group:[ring],rotate:{bind:'spin',map:[(start%4)*30,(start%4)*30+240]}};
        ring.id='pinned-codex-running';ring.translate=[11,11];nodes.push(ring);
    }
    nodes.push({group:[{path:CODEX_LOGO_PATH,fill:offline?'$muted':'$text'}],scale:0.54,translate:[11,11]});
    nodes.push(textNode(clean(title,10)+(offline?' 离线':running?' 运行中':' 空闲'),27,11+pinSize/3,pinSize,'$text',pinWidth-28));
    return {canvas:{width:pinWidth,binds:binds,nodes:nodes}};
}
var STYLE_FIELDS=[{"key":"text-size","label":"任务字号","group":"text","min":10,"max":22,"step":1,"default":"14","unit":"px"},{"key":"title-size","label":"标题字号","group":"text","min":12,"max":26,"step":1,"default":"18","unit":"px"},{"key":"detail-size","label":"说明字号","group":"text","min":8,"max":16,"step":1,"default":"10","unit":"px"},{"key":"quota-size","label":"额度字号","group":"text","min":16,"max":32,"step":1,"default":"22","unit":"px"},{"key":"padding","label":"左右留白","group":"layout","min":0,"max":24,"step":1,"default":"8","unit":"px"},{"key":"row-height","label":"任务行高","group":"layout","min":44,"max":120,"step":1,"default":"64","unit":"px"},{"key":"block-gap","label":"区块间距","group":"layout","min":0,"max":24,"step":1,"default":"8","unit":"px"},{"key":"corner-radius","label":"卡片圆角","group":"layout","min":0,"max":24,"step":1,"default":"14","unit":"px"},{"key":"panel-height","label":"面板高度","group":"shape","min":180,"max":360,"step":1,"default":"360","unit":"px"},{"key":"gauge-radius","label":"圆环半径","group":"shape","min":18,"max":40,"step":1,"default":"31","unit":"px"},{"key":"stroke-width","label":"图形线宽","group":"shape","min":1,"max":8,"step":1,"default":"4","unit":"px"},{"key":"font-weight","label":"文字字重","group":"text","default":"400","values":["400","600","700"],"labels":["常规","中等","粗体"]},{"key":"pinned-text-size","label":"常驻字号","group":"text","min":9,"max":14,"step":1,"default":"11","unit":"px"},{"key":"pinned-width","label":"常驻长度","group":"layout","min":96,"max":156,"step":1,"default":"132","unit":"px"}];
var COLOR_TARGETS=[['accent-color','强调','#8CB8FF'],['text-color','正文','#F1F3F8'],['secondary-color','说明','#9BA4B4'],['card-color','卡片','#242832'],['background-color','底色','#191C24'],['success-color','完成','#78C99C'],['warning-color','警告','#F0AC83']];
function styleField(key){return STYLE_FIELDS.filter(function(f){return f.key===key;})[0];}
function styleValue(field,value){
    if(field.values)return field.values.indexOf(String(value))>=0?String(value):field.default;
    var n=(typeof value==='number'||typeof value==='string'&&value.trim()!=='')?Number(value):NaN;
    if(!isFinite(n))n=Number(field.default);
    return String(Math.max(field.min,Math.min(field.max,field.min+Math.round((n-field.min)/field.step)*field.step)));
}
function copyStyles(values){var result={};STYLE_FIELDS.forEach(function(f){if(values&&Object.prototype.hasOwnProperty.call(values,f.key))result[f.key]=styleValue(f,values[f.key]);});return result;}
function styleActions(input,old,settings){
    var saved=copyStyles(old.customStyle),base={},editor=null,id=input.action&&input.action.id||'',toggle=String(settings['style-editor'])==='true';
    STYLE_FIELDS.forEach(function(f){base[f.key]=styleValue(f,settings[f.key]===undefined?f.default:settings[f.key]);});
    function open(){var values={};STYLE_FIELDS.forEach(function(f){values[f.key]=saved[f.key]===undefined?base[f.key]:saved[f.key];});return {selected:'text-size',values:values,dirty:{},full:false};}
    if(old.styleEditor&&styleField(old.styleEditor.selected)){
        editor=open();editor.selected=old.styleEditor.selected;editor.full=old.styleEditor.full===true;
        var draft=copyStyles(old.styleEditor.values);Object.keys(draft).forEach(function(key){editor.values[key]=draft[key];});
        STYLE_FIELDS.forEach(function(f){if(old.styleEditor.dirty&&old.styleEditor.dirty[f.key]===true)editor.dirty[f.key]=true;});
    }
    if(id==='edit-style'||toggle&&!old.styleEditorToggle)editor=open();
    if(editor){
        var selected=styleField(editor.selected),match=id.match(/^style-group-(text|layout|shape)$/);
        if(match)editor.selected=STYLE_FIELDS.filter(function(f){return f.group===match[1];})[0].key;
        match=id.match(/^style-field-([a-z-]+)$/);
        if(match&&styleField(match[1]))editor.selected=match[1];
        selected=styleField(editor.selected);
        var value=editor.values[selected.key],index=selected.values?selected.values.indexOf(value):Number(value),changed=false;
        match=id.match(/^style-set-(\d{1,2})$/);
        if(match&&Number(match[1])<=24){
            var ratio=Number(match[1])/24;
            value=selected.values?selected.values[Math.round(ratio*(selected.values.length-1))]:styleValue(selected,selected.min+ratio*(selected.max-selected.min));changed=true;
        }
        if(id==='style-minus'||id==='style-plus'){
            var direction=id==='style-plus'?1:-1;
            value=selected.values?selected.values[Math.max(0,Math.min(selected.values.length-1,index+direction))]:styleValue(selected,index+direction*selected.step);changed=true;
        }
        if(id==='style-reset'){value=selected.default;changed=true;}
        if(changed){editor.values[selected.key]=value;editor.dirty[selected.key]=true;}
        if(id==='style-reset-all')STYLE_FIELDS.forEach(function(f){editor.values[f.key]=f.default;editor.dirty[f.key]=true;});
        if(id==='style-preview')editor.full=true;
        if(id==='style-back')editor.full=false;
        if(id==='style-save'){
            STYLE_FIELDS.forEach(function(f){if(editor.dirty[f.key]){if(editor.values[f.key]===base[f.key])delete saved[f.key];else saved[f.key]=editor.values[f.key];}});
            editor=null;
        }
        if(id==='style-cancel')editor=null;
    }
    return {saved:saved,editor:editor,toggle:toggle};
}
function previewNodes(nodes){
    return (nodes||[]).map(function(node){var copy={};Object.keys(node).forEach(function(key){if(key!=='hit')copy[key]=node[key];});if(node.group)copy.group=previewNodes(node.group);return copy;});
}
function renderStyleEditor(editor,model){
    var selected=styleField(editor.selected),settings={},nodes=[],binds={},now=model.now;
    Object.keys(model.settings).forEach(function(k){settings[k]=model.settings[k];});
    Object.keys(editor.values).forEach(function(k){settings[k]=editor.values[k];});
    var a=readAppearance(settings),sample=!model.snapshot,previewModel={};
    Object.keys(model).forEach(function(k){previewModel[k]=model[k];});previewModel.settings=settings;
    if(sample){
        var task={id:'style-preview-task',project:'Codex 示例',status:'running',updatedAt:now,done:1,total:3,turnUsage:{inputTokens:12340,outputTokens:1640,cachedInputTokens:11000,totalTokens:13980},usage:{inputTokens:12340,outputTokens:1640,cachedInputTokens:11000,totalTokens:13980,contextWindow:272000,contextUsedTokens:48620}};
        previewModel.snapshot={observedAt:now,quotaAt:now,error:'',tasks:[task],windows:[{label:'7天',remainingPct:80,resetAt:Math.floor(now/1000)+604800}]};
        previewModel.tasks=[task];previewModel.allTasks=[task];previewModel.more=0;previewModel.warning='';previewModel.unconfigured=false;
    }
    var preview=renderModule(previewModel),previewCanvas=preview.canvas,previewWidth=387,label=sample?'示例预览':'效果预览';
    if(!editor.full&&selected.key.indexOf('pinned-')===0){
        var pin=pinOutput(1,true,false,model.title,now,a);previewCanvas={height:60,nodes:[{rect:[8,13,a.pinWidth+8,34],r:17,fill:'$card',stroke:'$accent',width:1},{group:pin.canvas.nodes,translate:[12,19]}]};binds=pin.canvas.binds;label='常驻预览（运行示例）';
    }else if(!editor.full&&(selected.key==='quota-size'||selected.key==='gauge-radius'||selected.key==='stroke-width')){
        var windows=previewModel.snapshot.windows.length?previewModel.snapshot.windows:[{label:'7天',remainingPct:80,resetAt:Math.floor(now/1000)+604800}];
        var geometry=quotaLayout(windows,a,387-2*a.padding,previewModel),quotaNodes=[],count=geometry.columns,tileWidth=(geometry.tileArea-a.gap*(count-1))/count;
        windows.forEach(function(w,i){quotaNodes=quotaNodes.concat(quotaTile(w,i,count,a.padding+i%count*(tileWidth+a.gap),Math.floor(i/count)*(geometry.tileHeight+a.gap),tileWidth,previewModel.snapshot,previewModel,a,geometry.tileHeight).nodes);});
        if(geometry.calendar)quotaNodes=quotaNodes.concat(calendarNodes(geometry.calendar,387-a.padding-geometry.calendarWidth,0,geometry.calendarWidth,a).nodes);
        previewCanvas={height:Math.max(40,geometry.height),nodes:styleOutput({canvas:{height:Math.max(40,geometry.height),nodes:quotaNodes}},a).canvas.nodes};label='额度预览（可滚动）';
    }
    function button(action,text,x,y,w,h,active){
        nodes.push({rect:[x,y,w,h],r:6,fill:active?'$track':'$card',stroke:active?'$accent':undefined,width:1,hit:{action:action}});
        var textNodeValue=textNode(text,x+w/2,y+h/2+4,11,active?'$accent':'$text',w-6);textNodeValue.align='center';textNodeValue.weight=400;nodes.push(textNodeValue);
    }
    nodes.push(textNode(editor.full?'效果预览 · 未保存':'样式调节',14,24,17,'$text',265));button('style-cancel','返回',326,5,47,26,false);
    if(!editor.full)nodes.push(textNode('点击取值 · 左右微调',110,23,9,'$muted',200));
    if(!editor.full){
        [['text','文字'],['layout','布局与长度'],['shape','面板与图形']].forEach(function(group,i){button('style-group-'+group[0],group[1],14+i*122,38,115,23,selected.group===group[0]);});
        STYLE_FIELDS.filter(function(f){return f.group===selected.group;}).forEach(function(f,i){button('style-field-'+f.key,f.label,14+i%3*122,69+Math.floor(i/3)*26,115,22,selected.key===f.key);});
        var raw=editor.values[selected.key],index=selected.values?selected.values.indexOf(raw):Number(raw),ratio=selected.values?index/(selected.values.length-1):(index-selected.min)/(selected.max-selected.min);
        nodes.push(textNode(selected.label,14,140,12,'$text',245));var current=textNode(selected.values?selected.labels[index]:raw+' '+selected.unit,373,140,12,'$accent',120);current.align='right';nodes.push(current);
        button('style-minus','−',14,151,28,26,false);button('style-plus','+',284,151,28,26,false);button('style-reset','默认',324,151,49,26,false);
        nodes.push({rect:[54,162,218,5],r:2.5,fill:'$track'});if(ratio>0)nodes.push({rect:[54,162,218*ratio,5],r:2.5,fill:'$accent'});
        nodes.push({circle:[54+218*ratio,164.5,8],fill:'$card',stroke:'$text',width:1.2});
        for(var i=0;i<25;i++)nodes.push({rect:[54+i*218/25,151,218/25,26],fill:'#00000000',hit:{action:'style-set-'+i}});
        nodes.push(textNode(selected.values?selected.labels[0]:String(selected.min),54,189,9,'$muted',80));var max=textNode(selected.values?selected.labels[selected.labels.length-1]:String(selected.max),272,189,9,'$muted',80);max.align='right';nodes.push(max);
        nodes.push(textNode(label,14,210,11,'$muted',248));button('style-preview','完整预览',270,195,103,23,false);
    }
    var top=editor.full?40:220,height=editor.full?278:96,scale=359/previewWidth;
    nodes.push({rect:[14,top,359,height],r:8,fill:'$bg',stroke:'$track',width:1});
    nodes.push({id:editor.full?'style-full-preview':'style-inline-preview-'+selected.key,group:[{group:previewNodes(previewCanvas.nodes),scale:scale}],translate:[14,top],clip:[0,0,359,height],scroll:{axis:'y',content:Math.max(height,previewCanvas.height*scale)}});
    button(editor.full?'style-back':'style-reset-all',editor.full?'返回调节':'恢复全部默认',14,326,114,27,false);button('style-cancel','取消',138,326,110,27,false);button('style-save','保存',258,326,115,27,true);
    return styleOutput({status:{state:'idle',label:'样式调节',summary:'点击滑动条取值，左右按钮微调',note:'预览不改变已保存设置；恢复默认仅重置本面板参数，保存后生效。'},canvas:{height:358,binds:binds,nodes:nodes},pinned:null},readAppearance(model.settings));
}
function copyColors(value){var result={};COLOR_TARGETS.forEach(function(t){if(value&&Object.prototype.hasOwnProperty.call(value,t[0])){var c=value[t[0]];if(c===null||typeof c==='string'&&/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(c))result[t[0]]=c;}});return result;}
function rgbaColor(value){var s=/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value||'')?value:'#8CB8FF';return [parseInt(s.slice(1,3),16),parseInt(s.slice(3,5),16),parseInt(s.slice(5,7),16),s.length===9?parseInt(s.slice(7,9),16):255];}
function colorHex(rgba){function hex(v){return ('0'+Math.max(0,Math.min(255,Math.round(v))).toString(16)).slice(-2);}return '#'+rgba.slice(0,3).map(hex).join('')+(rgba[3]===255?'':hex(rgba[3]));}
function rgbHsv(rgba,previous){var r=rgba[0]/255,g=rgba[1]/255,b=rgba[2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,h=previous||0;if(d){h=max===r?60*((g-b)/d%6):max===g?60*((b-r)/d+2):60*((r-g)/d+4);if(h<0)h+=360;}return [h,max===0?0:d/max,max];}
function hsvRgb(h,s,v,alpha){h=((h%360)+360)%360;var c=v*s,x=c*(1-Math.abs(h/60%2-1)),m=v-c,rgb=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return rgb.map(function(n){return Math.round((n+m)*255);}).concat([alpha===undefined?255:alpha]);}
function editorSeed(target,colors,settings){var item=COLOR_TARGETS.filter(function(t){return t[0]===target;})[0]||COLOR_TARGETS[0];var local={};Object.keys(settings).forEach(function(k){local[k]=settings[k];});local.__colors=colors;return rgbaColor(colorSetting(local,item[0],item[2]));}
function colorActions(input,old,settings){
    var colors=copyColors(old.customColors),editor=null,toggle=String(settings['color-editor'])==='true',id=input.action&&input.action.id||'';
    if(old.colorEditor&&COLOR_TARGETS.some(function(t){return t[0]===old.colorEditor.target;})){
        editor={target:old.colorEditor.target,colors:copyColors(old.colorEditor.colors),rgba:rgbaColor(colorHex(Array.isArray(old.colorEditor.rgba)&&old.colorEditor.rgba.length===4?old.colorEditor.rgba:[140,184,255,255])),hue:num(old.colorEditor.hue)?old.colorEditor.hue:0,step:old.colorEditor.step===16?16:1};
    }
    if(id==='edit-colors'||toggle&&!old.colorEditorToggle){var rgba=editorSeed('accent-color',colors,settings);editor={target:'accent-color',colors:copyColors(colors),rgba:rgba,hue:rgbHsv(rgba)[0],step:1};}
    if(editor){
        var match=id.match(/^pick-target-(\d)$/);
        if(match&&COLOR_TARGETS[Number(match[1])]){editor.target=COLOR_TARGETS[Number(match[1])][0];editor.rgba=editorSeed(editor.target,editor.colors,settings);editor.hue=rgbHsv(editor.rgba)[0];}
        var changed=false;
        match=id.match(/^pick-hue-(\d{1,2})$/);
        if(match&&Number(match[1])<12){var hsv=rgbHsv(editor.rgba,editor.hue);editor.hue=Number(match[1])*30;editor.rgba=hsvRgb(editor.hue,hsv[1],hsv[2],editor.rgba[3]);changed=true;}
        match=id.match(/^pick-sv-([0-5])-([0-4])$/);
        if(match){editor.rgba=hsvRgb(editor.hue,Number(match[1])/5,1-Number(match[2])/4,editor.rgba[3]);changed=true;}
        match=id.match(/^pick-([rgba])-(plus|minus)$/);
        if(match){var channel='rgba'.indexOf(match[1]),direction=match[2]==='plus'?1:-1;
            if(channel===3){var percent=Math.round(editor.rgba[3]/255*100);percent=Math.max(0,Math.min(100,percent+direction*(editor.step===16?10:1)));editor.rgba[3]=Math.round(percent/100*255);}
            else editor.rgba[channel]=Math.max(0,Math.min(255,editor.rgba[channel]+direction*editor.step));
            editor.hue=rgbHsv(editor.rgba,editor.hue)[0];changed=true;
        }
        if(changed)editor.colors[editor.target]=colorHex(editor.rgba);
        if(id==='pick-step')editor.step=editor.step===1?16:1;
        if(id==='pick-reset'){editor.colors[editor.target]=null;editor.rgba=editorSeed(editor.target,editor.colors,settings);editor.hue=rgbHsv(editor.rgba)[0];}
        if(id==='pick-save'){colors=copyColors(editor.colors);editor=null;}
        if(id==='pick-cancel')editor=null;
    }
    return {colors:colors,editor:editor,toggle:toggle};
}
function renderColorEditor(editor){
    var nodes=[],hsv=rgbHsv(editor.rgba,editor.hue),hex=colorHex(editor.rgba);
    function button(id,label,x,y,w,h,active){nodes.push({rect:[x,y,w,h],r:6,fill:active?'$track':'$card',stroke:active?'$accent':undefined,width:1,hit:{action:id}});var text=textNode(label,x+w/2,y+h/2+4,11,active?'$accent':'$text',w-8);text.align='center';nodes.push(text);}
    nodes.push(textNode('自定义颜色',14,23,17,'$text',180));button('pick-step',editor.step===1?'微调 ±1':'快速 ±16',208,4,104,26,false);button('pick-cancel','返回',326,4,47,26,false);
    COLOR_TARGETS.forEach(function(t,i){button('pick-target-'+i,t[1],14+i%4*90,36+Math.floor(i/4)*26,84,22,t[0]===editor.target);});
    // 宿主动作只提供动作ID；渐变区域划分为点击采样区，RGB按钮可继续精确微调。
    nodes.push({rect:[14,94,230,112],fill:{linear:[[14,94],[244,94]],stops:[[0,'#ffffff'],[1,colorHex(hsvRgb(editor.hue,1,1))]]}});
    nodes.push({rect:[14,94,230,112],fill:{linear:[[14,94],[14,206]],stops:[[0,'#00000000'],[1,'#000000']]}});
    for(var col=0;col<6;col++)for(var row=0;row<5;row++)nodes.push({rect:[14+col*230/6,94+row*112/5,230/6,112/5],fill:'#00000000',hit:{action:'pick-sv-'+col+'-'+row}});
    nodes.push({circle:[14+hsv[1]*230,94+(1-hsv[2])*112,4],stroke:'#000000',width:3});nodes.push({circle:[14+hsv[1]*230,94+(1-hsv[2])*112,4],stroke:'#ffffff',width:1.5});
    for(var cx=0;cx<6;cx++)for(var cy=0;cy<5;cy++)nodes.push({rect:[260+cx*113/6,94+cy*88/5,113/6,88/5],fill:(cx+cy)%2?'#8D939D':'#D8DCE2'});
    nodes.push({rect:[260,94,113,88],fill:hex});nodes.push(textNode(hex.toUpperCase(),260,201,10,'$muted',113));
    var stops=[];for(var i=0;i<=6;i++)stops.push([i/6,colorHex(hsvRgb(i*60,1,1))]);nodes.push({rect:[14,218,359,16],fill:{linear:[[14,218],[373,218]],stops:stops}});
    for(var i=0;i<12;i++)nodes.push({rect:[14+i*359/12,218,359/12,16],fill:'#00000000',hit:{action:'pick-hue-'+i}});
    nodes.push({rect:[13+editor.hue/360*359,216,2,20],fill:'#ffffff'});
    ['r','g','b','a'].forEach(function(key,index){var x=index%2?199:14,y=index<2?246:282,value=index===3?Math.round(editor.rgba[3]/255*100)+'%':editor.rgba[index];nodes.push({rect:[x,y,174,30],r:6,fill:'$card'});nodes.push(textNode(['红 R','绿 G','蓝 B','不透明度'][index]+' '+value,x+8,y+20,11,'$text',100));button('pick-'+key+'-minus','−',x+112,y+3,24,24,false);button('pick-'+key+'-plus','+',x+144,y+3,24,24,false);});
    button('pick-reset','当前项恢复默认',14,326,110,26,false);button('pick-cancel','取消',134,326,110,26,false);button('pick-save','保存配色',254,326,119,26,true);
    return {status:{state:'idle',label:'自定义颜色',summary:'点击渐变选色，RGB按钮微调；保存后生效',note:'快速模式每次调整16，微调模式每次调整1；透明度按百分比调整。'},canvas:{height:358,nodes:nodes},pinned:null};
}
function colorSetting(settings,key,fallback) {
    if(settings.__colors&&Object.prototype.hasOwnProperty.call(settings.__colors,key)){
        var saved=settings.__colors[key];
        return typeof saved==='string'&&/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(saved)?saved:fallback;
    }
    var legacy=String(settings[key]||'').trim();
    var inherited=/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(legacy)?legacy:fallback;
    var value=settings[key+'-picker'];
    if(value===undefined)return inherited;
    try{
        var rows=JSON.parse(value);
        // 删除这一项或选择默认配色，恢复随主题变化的默认值。
        if(!Array.isArray(rows)||!rows.length||rows[0].mode!=='custom')return fallback;
        var row=rows[0],colors={red:[226,102,99],orange:[239,154,79],yellow:[235,194,83],green:[121,173,103],teal:[77,173,165],blue:[99,152,229],purple:[160,124,212],pink:[216,128,166]};
        if(!Object.prototype.hasOwnProperty.call(colors,row.color))return fallback;
        var tone=Number(row.lightness),opacity=row.opacity===undefined||row.opacity===null||String(row.opacity).trim()===''?100:Number(row.opacity);
        tone=isFinite(tone)?Math.max(-100,Math.min(100,tone)):0;
        opacity=isFinite(opacity)?Math.max(0,Math.min(100,opacity)):100;
        function hex(n){return ('0'+Math.round(n).toString(16)).slice(-2);}
        var rgb=colors[row.color].map(function(v){return tone<0?v*(1+tone/100):v+(255-v)*tone/100;});
        return '#'+rgb.map(hex).join('')+(opacity<100?hex(opacity/100*255):'');
    }catch(_){return inherited;}
}
function readAppearance(settings) {
    settings=settings||{};
    function choice(key,values,fallback){return values.indexOf(settings[key])>=0?settings[key]:fallback;}
    function number(key,min,max,fallback){var value=settings[key];if(value===undefined||value===null||String(value).trim()==='')return fallback;var n=Number(value);return isFinite(n)?Math.max(min,Math.min(max,n)):fallback;}
    function color(key,fallback){return colorSetting(settings,key,fallback);}
    var a={quota:choice('quota-style',['ring','line','arc'],'arc'),task:choice('task-style',['ring','line','arc'],'ring'),accent:color('accent-color','#8CB8FF'),
        text:color('text-color','$text'),secondary:color('secondary-color','$muted'),cardColor:color('card-color','$card'),background:color('background-color',null),
        success:color('success-color','#78C99C'),warning:color('warning-color',null),font:clean(settings['font-name'],60).trim(),weight:Number(choice('font-weight',['400','600','700'],'400')),
        compact:settings.density==='compact',card:settings.surface!=='plain',size:number('text-size',10,22,14),titleSize:number('title-size',12,26,18),
        detail:number('detail-size',8,16,10),numberSize:number('quota-size',16,32,22),padding:number('padding',0,24,8),rowHeight:number('row-height',44,120,64),
        gap:number('block-gap',0,24,8),radius:number('corner-radius',0,24,14),columns:settings['quota-layout']!=='column',quotaFirst:settings['block-order']==='quota-first',
        panelHeight:number('panel-height',180,360,360),gaugeRadius:number('gauge-radius',18,40,31),stroke:number('stroke-width',1,8,4),update:String(settings['show-update'])==='true',calendar:String(settings['show-reset-calendar'])!=='false',pinWidth:number('pinned-width',96,156,132),pinSize:number('pinned-text-size',9,14,11)};
    if(a.font==='跟随岛仔')a.font='';
    a.tileHeight=Math.max(102,a.gaugeRadius*2+a.detail*2+16,a.numberSize+a.detail*3+24);
    return a;
}
function indicator(task,x,y,now,offline,a) {
    var info=taskState(task,now,offline);
    if(info.state!=='running')return statusIcon(task,x,y,now,offline);
    var id='running-'+task.id,width=Math.max(1,Math.min(4,a.stroke*0.65));
    if(a.task==='line')return [{id:id,line:[x-7,y,x+7,y],stroke:a.accent,width:width,cap:'round',loop:{kind:'pulse',period_ms:1200}}];
    var nodes=a.task==='ring'?[{circle:[x,y,8],stroke:'$track',width:width}]:[];
    nodes.push({id:id,group:[{arc:{c:[0,0],r:8,start:-90,sweep:a.task==='arc'?140:270},stroke:a.accent,width:width,cap:'round'}],translate:[x,y],loop:{kind:'spin',period_ms:1200}});
    return nodes;
}
function styleOutput(output,a) {
    var palette={'$text':a.text,'$muted':a.secondary,'$accent':a.accent,'$card':a.cardColor,'#78C99C':a.success,'#F0AC83':a.warning||'#F0AC83','#EC927A':a.warning||'#EC927A','#E8B66A':a.warning||'#E8B66A'};
    function walk(nodes){(nodes||[]).forEach(function(n){['fill','stroke'].forEach(function(key){if(typeof n[key]==='string'&&palette[n[key]])n[key]=palette[n[key]];});if(n.hover&&typeof n.hover.fill==='string'&&palette[n.hover.fill])n.hover.fill=palette[n.hover.fill];
        if(n.text){if(a.font)n.font=a.font;if(n.weight===undefined)n.weight=a.weight;}
        if(n.group)walk(n.group);
    });}
    walk(output.canvas&&output.canvas.nodes);if(output.pinned&&output.pinned.canvas)walk(output.pinned.canvas.nodes);
    if(output.canvas&&a.background)output.canvas.nodes.unshift({rect:[0,0,387,output.canvas.height],r:a.radius,fill:a.background});
    return output;
}
function resetCalendar(windows,now,offset) {
    var local=new Date(now+offset*60000),year=local.getUTCFullYear(),month=local.getUTCMonth(),today=local.getUTCDate();
    var first=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(year,month+1,0)).getUTCDate(),marks={};
    var end=Date.UTC(year,month+1,1)-offset*60000;
    windows.forEach(function(w){
        if(!num(w.resetAt)||w.resetAt*1000<=now||w.resetAt*1000>=end)return;
        var period=/^(\d+)天$/.exec(w.label||''),step=period?Number(period[1])*86400000:0;
        var at=w.resetAt*1000,index=0;
        // 仅按明确的整天周期推算；小时额度只标记已上报的下一次重置。
        while(at<end&&index<32){
            var date=new Date(at+offset*60000);
            if(date.getUTCFullYear()===year&&date.getUTCMonth()===month){
                var day=date.getUTCDate(),entry=marks[day]||(marks[day]={known:false,labels:[]});
                entry.known=entry.known||index===0;
                entry.labels.push(clean(w.label,20)+' · '+(index===0?'已上报 ':'推算 ')+timeText(at/1000,offset));
            }
            if(!step||step<86400000)break;
            at+=step;index++;
        }
    });
    return {year:year,month:month+1,today:today,first:first,days:days,weeks:Math.ceil((first+days)/7),marks:marks};
}
function calendarNodes(calendar,x,y,width,a) {
    var nodes=[],height=72+calendar.weeks*16,cell=width/7,size=Math.max(9,Math.min(11,a.detail));
    if(a.card)nodes.push({rect:[x,y,width,height],r:a.radius,fill:'$card'});
    var title=textNode('推算重置时间',x+width/2,y+17,size+1,'$text',width-8);title.align='center';title.weight=600;nodes.push(title);
    var month=textNode(calendar.year+'年'+calendar.month+'月',x+width/2,y+31,9,'$muted',width-8);month.align='center';nodes.push(month);
    ['一','二','三','四','五','六','日'].forEach(function(day,i){var n=textNode(day,x+(i+0.5)*cell,y+46,9,'$muted',cell);n.align='center';nodes.push(n);});
    for(var day=1;day<=calendar.days;day++){
        var index=calendar.first+day-1,cx=x+(index%7+0.5)*cell,top=y+52+Math.floor(index/7)*16,mark=calendar.marks[day];
        if(mark)nodes.push({rect:[cx-cell/2+2,top,cell-4,15],r:5,fill:'#00000000',stroke:a.accent,width:1});
        if(day===calendar.today)nodes.push({rect:[cx-cell/2+1,top-1,cell-2,17],r:6,stroke:'$text',width:1});
        var n=textNode(String(day),cx,top+11,size,mark?a.accent:'$muted',cell-2);n.align='center';
        if(day<calendar.today)n.opacity=0.35;
        if(mark){n.weight=600;n.hover={hint:clean(mark.labels.join('；'),40)};}
        else if(day===calendar.today)n.hover={hint:'今天'};
        nodes.push(n);
    }
    var legend=textNode('○ 重置日期',x+width/2,y+height-6,9,'$muted',width-4);legend.align='center';nodes.push(legend);
    return {nodes:nodes,height:height};
}
function quotaLayout(windows,a,width,model) {
    var calendar=a.calendar&&windows.length?resetCalendar(windows,model.now,model.offset):null;
    var calendarWidth=calendar?147:0,tileArea=calendar?width-calendarWidth-Math.max(8,a.gap):width;
    var columns=a.columns?Math.min(windows.length,calendar?2:3):1,rows=windows.length?Math.ceil(windows.length/columns):0;
    var calendarHeight=calendar?72+calendar.weeks*16:0,tileHeight=Math.max(a.tileHeight,calendar&&rows===1?calendarHeight:0);
    return {calendar:calendar,calendarWidth:calendarWidth,tileArea:tileArea,columns:columns,rows:rows,tileHeight:tileHeight,
        height:windows.length?Math.max(rows*tileHeight+Math.max(0,rows-1)*a.gap,calendarHeight):44};
}
function quotaTile(w,index,total,x,y,width,snapshot,model,a,tileHeight) {
    var nodes=[],h=tileHeight||a.tileHeight,now=model.now,valid=num(w.remainingPct)&&w.remainingPct>=0&&w.remainingPct<=100;
    var expired=num(w.resetAt)&&now>=w.resetAt*1000,fresh=num(snapshot.quotaAt)&&now-snapshot.quotaAt<3600000&&snapshot.quotaAt<=now+60000&&!model.warning;
    var pct=valid&&!expired?Math.round(w.remainingPct*10)/10:null,value=expired?'待更新':pct===null?'未知':pct+'%';
    var label=w.label+'剩余',color=pct!==null&&pct<=20?'#F0AC83':a.accent,reset='重置 '+timeText(w.resetAt,model.offset)+(expired?' · 已到，等待上报':''),stale=!fresh&&!expired?' · 旧快照':'';
    if(a.card)nodes.push({rect:[x,y,width,h],r:a.radius,fill:'$card'});
    if(a.quota==='line'){
        nodes.push(textNode(label+stale,x+14,y+a.detail+12,a.detail+2,'$muted',width-28));
        var val=textNode(value,x+width-14,y+h/2,a.numberSize,color,width-28);val.align='right';val.weight=700;nodes.push(val);
        nodes.push({rect:[x+14,y+h-35,width-28,a.stroke],r:a.stroke/2,fill:'$track'});
        if(pct!==null&&pct>0)nodes.push({rect:[x+14,y+h-35,(width-28)*pct/100,a.stroke],r:a.stroke/2,fill:color});
        nodes.push(textNode(reset,x+14,y+h-12,a.detail,'$muted',width-28));
    }else{
        var single=total===1,narrow=single&&width<270,cx=single?x+(narrow?49:59):x+width/2,cy=y+h/2,r=Math.min(a.gaugeRadius,single?40:(width-20)/2,single?(h-20)/2:(h-48)/2),arc=a.quota==='arc',start=arc?180:-90,sweep=arc?180:360;
        nodes.push({arc:{c:[cx,cy],r:r,start:start,sweep:sweep},stroke:'$track',width:a.stroke,cap:'round'});
        if(pct!==null&&pct>0)nodes.push({arc:{c:[cx,cy],r:r,start:start,sweep:sweep*pct/100},stroke:color,width:a.stroke,cap:'round'});
        var valueNode=textNode(value,cx,cy+Math.min(a.numberSize,r)/3,Math.min(a.numberSize,r*1.1),color,single?84:width-8);valueNode.align='center';valueNode.weight=700;nodes.push(valueNode);
        if(single){
            var textX=narrow?x+99:x+112,textWidth=width-(narrow?109:126);
            nodes.push(textNode(label,textX,y+a.size+14,a.size,'$text',textWidth));
            var resetNode=textNode(reset,narrow?x+10:textX,narrow?y+h-12:cy+a.detail/3,a.detail+1,'$muted',narrow?width-20:textWidth);resetNode.hover={hint:clean(reset,40)};nodes.push(resetNode);
            var hint=expired?'已到重置时间 · 等待新上报':!fresh?'旧快照 · 等待 Codex 新上报':!valid?'等待有效额度数据':pct<=20?'额度偏低 · 已用 '+Math.round((100-pct)*10)/10+'%':'已用 '+Math.round((100-pct)*10)/10+'% · 当前周期';
            var hintNode=textNode(hint,textX,narrow?cy+12:y+h-18,a.detail,'$muted',textWidth);hintNode.hover={hint:clean(hint,40)};nodes.push(hintNode);
        }else{
            var lab=textNode(label+(stale?' · 旧':''),cx,y+a.detail+6,a.detail,'$muted',width-10);lab.align='center';nodes.push(lab);
            var rst=textNode((expired?'已到 · ':'重置 ')+timeText(w.resetAt,model.offset),cx,y+h-8,a.detail,'$muted',width-10);rst.align='center';nodes.push(rst);
        }
    }
    return {nodes:nodes,label:label,value:value+(stale?'（旧快照）':''),reset:reset};
}
function renderModule(model) {
    var now=model.now,snapshot=model.snapshot,warning=model.warning,tasks=model.tasks||[],all=model.allTasks||tasks,pin=model.pin,a=readAppearance(model.settings),offline=Boolean(warning),nodes=[];
    var p=a.padding,width=387-2*p,right=387-p,header=Math.max(44,a.titleSize+18),running=offline?0:all.filter(function(t){return isRunning(t,now);}).length,completed=all.filter(function(t){return t.status==='completed';}).length;
    var top=offline?(snapshot?'来源离线 · 缓存数据':'等待连接'):running+' 运行中 · '+completed+' 已完成';
    var summaryWidth=Math.min(96,Math.max(64,width-265));
    var heading=textNode(model.title||'Codex',p+4,header-18,a.titleSize,'$text',Math.max(64,width-172-summaryWidth-12));heading.weight=700;nodes.push(heading);
    var summary=textNode(top,right-168,header-19,a.detail+1,offline?'#F0AC83':'$muted',summaryWidth);summary.align='right';nodes.push(summary);
    nodes.push({rect:[right-152,7,32,26],r:6,fill:'$card',hit:{action:'bridge-help'},hover:{hint:'一键配置步骤与授权地址',fill:'$track'}});
    nodes.push(textNode('桥接',right-146,header-20,10,a.accent,24));
    nodes.push({rect:[right-112,7,32,26],r:6,fill:'$card',hit:{action:'edit-style'},hover:{hint:'尺寸、字号、预览与恢复默认',fill:'$track'}});
    nodes.push(textNode('样式',right-106,header-20,10,a.accent,24));
    nodes.push({rect:[right-72,7,32,26],r:6,fill:'$card',hit:{action:'edit-colors'},hover:{hint:'自定义颜色',fill:'$track'}});
    nodes.push(textNode('调色',right-66,header-20,10,a.accent,24));
    var bx=right-32,by=Math.max(4,(header-32)/2);nodes.push({id:'pin-btn',rect:[bx,by,28,27],r:Math.min(a.radius,8),fill:pin?'$track':'$card',hit:{action:'pin'},hover:{hint:pin?'取消常驻（运行时自动显示）':'保持常驻到岛上',fill:'$track'}});
    nodes.push({path:'M'+(bx+9)+' '+(by+7)+'H'+(bx+19)+'V'+(by+11)+'L'+(bx+16)+' '+(by+14)+'V'+(by+21)+' M'+(bx+12)+' '+(by+11)+'V'+(by+14)+'H'+(bx+16),stroke:pin?a.accent:'$muted',width:1.5});
    if(!snapshot){
        nodes.push(textNode(model.unconfigured?'连接 Codex，开始查看任务':'暂时无法读取任务与额度',p+4,header+30,a.size,'$text',width-8));
        nodes.push(textNode('http://127.0.0.1:17863/codex',p+4,header+64,a.detail+2,a.accent,width-8));
        nodes.push(textNode(model.unconfigured?'启动本机采集，在插件详情授权此地址':warning,p+4,header+96,a.detail+1,'$muted',width-8));
        return styleOutput({status:{state:model.unconfigured?'idle':'offline',label:model.unconfigured?'待授权':'数据源离线',summary:top,note:'运行桥接包 setup-bridge.cmd，选择登录自启，再授权默认地址。'},canvas:{height:Math.min(a.panelHeight,Math.max(160,header+114)),nodes:nodes},pinned:pinOutput(0,pin,true,model.title,model.now,a)},a);
    }
    var content=[],windows=snapshot.windows||[],footerH=(warning||snapshot.error||a.update)?a.detail+15:10;
    var titleBase=Math.max(a.size+4,18),metric1=titleBase+a.detail+8,metric2=metric1+a.detail+5;
    var rowH=Math.max(a.rowHeight-(a.compact?6:0),metric2+7+a.gap);
    var quotaGeometry=quotaLayout(windows,a,width,model),quotaHeight=quotaGeometry.height;
    var moreH=model.more>0?a.detail+6:0,available=a.panelHeight-header-quotaHeight-a.gap-footerH-moreH;
    // 普通布局让额度保持可见；纵排额度过高时，内容区整体滚动。
    var wholeScroll=available<Math.min(rowH,64),taskViewport=tasks.length?(wholeScroll?rowH*tasks.length:Math.min(rowH*tasks.length,available)):44;
    var y=header,items=tasks.map(function(t){var info=taskState(t,now,offline);return {label:clean(t.project||'Codex 会话',28),detail:clean(info.text+' · '+usageSummary(t.turnUsage,t.usage).detail,80),state:info.state};});
    function taskBlock(){
        if(!tasks.length){content.push(textNode('暂无运行任务',p+6,y+26,a.size,'$muted',width-12));y+=44;return;}
        var start=y,list=[];
        tasks.forEach(function(t){
            var info=taskState(t,now,offline),usage=usageSummary(t.turnUsage,t.usage),planned=num(t.total)&&t.total>0&&num(t.done)&&t.done>=0&&t.done<=t.total;
            if(a.card)list.push({rect:[p,y,width,rowH-a.gap],r:a.radius,fill:'$card'});
            list=list.concat(indicator(t,p+19,y+titleBase-4,now,offline,a));
            list.push(textNode(t.project||'Codex 会话',p+39,y+titleBase,a.size,'$text',Math.max(100,width-164)));
            var stateNode=textNode(info.text+(planned?' · '+t.done+'/'+t.total:''),right-14,y+titleBase-1,a.detail+1,info.state==='running'?a.accent:info.color,110);stateNode.align='right';list.push(stateNode);
            var detailNode=textNode(usage.text,p+39,y+metric1,a.detail,'$muted',width-55);detailNode.hover={hint:clean(usage.tokenHint,40)};list.push(detailNode);
            var contextNode=textNode(usage.second,p+39,y+metric2,a.detail,'$muted',width-55);contextNode.hover={hint:clean(usage.contextHint,40)};list.push(contextNode);y+=rowH;
        });
        var group={id:'task-list',group:list,clip:[p,start,width,taskViewport]};if(rowH*tasks.length>taskViewport)group.scroll={axis:'y',content:rowH*tasks.length};content.push(group);y=start+taskViewport;
        if(model.more>0){content.push(textNode('另有 '+model.more+' 个会话',p+6,y+a.detail-3,a.detail,'$muted',width-12));y+=moreH;}
    }
    var metrics=[];
    function quotaBlock(){
        if(!windows.length){content.push(textNode('剩余额度未知 · 等待 Codex 上报',p+6,y+25,a.detail+2,'$muted',width-12));y+=44;return;}
        var count=quotaGeometry.columns,tileW=(quotaGeometry.tileArea-a.gap*(count-1))/count,start=y;
        windows.forEach(function(w,index){var tile=quotaTile(w,index,count,p+(index%count)*(tileW+a.gap),start+Math.floor(index/count)*(quotaGeometry.tileHeight+a.gap),tileW,snapshot,model,a,quotaGeometry.tileHeight);content=content.concat(tile.nodes);metrics.push({label:clean(tile.label,28),value:clean(tile.value,32)});});
        if(quotaGeometry.calendar){var cal=calendarNodes(quotaGeometry.calendar,right-quotaGeometry.calendarWidth,start,quotaGeometry.calendarWidth,a);content=content.concat(cal.nodes);}
        y+=quotaHeight;
    }
    if(a.quotaFirst){quotaBlock();y+=a.gap;taskBlock();}else{taskBlock();y+=a.gap;quotaBlock();}
    var footer=warning||snapshot.error||('额度采样 '+timeText(snapshot.quotaAt/1000,model.offset)+' · 可见时每5秒同步');
    if(warning||snapshot.error||a.update){content.push(textNode(footer,p+6,y+a.detail+8,a.detail,'$muted',width-12));y+=footerH;}else y+=10;
    var height=Math.max(150,Math.min(a.panelHeight,y));
    if(y>a.panelHeight){nodes.push({id:'page-content',group:content,clip:[0,header,387,a.panelHeight-header],scroll:{axis:'y',content:y-header}});}else nodes=nodes.concat(content);
    var output={status:{state:offline?'offline':running?'running':completed?'succeeded':'idle',label:offline?'数据源离线':running?'任务运行中':completed?'近期任务已完成':'暂无运行任务',summary:top,metrics:metrics,items:items,note:clean(footer,120),observed_at:Math.floor(snapshot.observedAt/1000)},canvas:{height:height,nodes:nodes},pinned:pinOutput(running,pin,offline,model.title,model.now,a)};
    if(warning||snapshot.error)output.status.alert=clean(warning||snapshot.error,120);
    return styleOutput(output,a);
}
function renderBridgeHelp(model,pinned) {
    var a=readAppearance(model.settings),nodes=[],ready=Boolean(model.snapshot)&&!model.warning;
    function line(text,y,size,color){nodes.push(textNode(text,16,y,size||12,color||'$text',355));}
    function button(text,x,y,width,hit){nodes.push({rect:[x,y,width,30],r:7,fill:'$card',hit:hit,hover:{fill:'$track'}});var t=textNode(text,x+width/2,y+20,11,a.accent,width-12);t.align='center';nodes.push(t);}
    line('桥接一键配置',26,18);button('返回',318,6,53,{action:'bridge-back'});
    line(ready?'已连接 · 桥接正在提供数据':model.unconfigured?'待连接 · 请启动桥接并授权':'来源离线 · 请检查桥接是否运行',58,12,ready?a.success:a.accent);
    line('首次请在解压后的桥接包运行一键配置。',83,11,'$muted');
    line('1. 首次使用：下载并完整解压桥接包',116,13);
    button('复制下载链接',16,128,165,{copy:'https://github.com/yexiaoiqu/xiaotang-daozai-plugins/releases/tag/codex-bridge-v1.10.0'});
    line('桥接未启动时无法更新；不开自启则需按次启动。',178,11,'$muted');
    line('2. 双击 bridge\\setup-bridge.cmd',207,13);
    line('首次选择登录自启：Y 开启，N 或回车不开启。',229,11,'$muted');
    line('3. 在插件设置的「授权数据源」粘贴以下地址',258,12);
    line('http://127.0.0.1:17863/codex',281,12,a.accent);
    button('复制授权地址',16,298,165,{copy:'http://127.0.0.1:17863/codex'});
    line('授权一次即可；选登录自启后无需每天手动启动。',346,11,'$muted');
    return styleOutput({status:{state:ready?'idle':model.unconfigured?'idle':'offline',label:'桥接指引',summary:ready?'桥接已连接':'按步骤启动并授权本机地址',note:'此页面提供启动指引及地址复制，不会自动运行程序或授予权限。'},canvas:{height:358,nodes:nodes},pinned:pinned},a);
}
function refresh(input) {
    input=input||{};
    var s=input.settings||{}, source=input.source||{}, now=num(input.now)?input.now:Date.now();
    var offset=input.tz&&num(input.tz.offset_minutes)?input.tz.offset_minutes:480;
    var title=clean(s.title||'Codex',24),old=input.storage&&input.storage.version===1?input.storage:{};
    var colorState=colorActions(input,old,s),styleState=styleActions(input,old,s),renderSettings={},actionId=input.action&&input.action.id||'';
    if(actionId==='edit-style'||styleState.toggle&&!old.styleEditorToggle)colorState.editor=null;
    else if(actionId==='edit-colors'||colorState.toggle&&!old.colorEditorToggle)styleState.editor=null;
    else if(styleState.editor)colorState.editor=null;
    Object.keys(s).forEach(function(key){renderSettings[key]=s[key];});renderSettings.__colors=colorState.colors;
    Object.keys(styleState.saved).forEach(function(key){renderSettings[key]=styleState.saved[key];});
    var pin=old.pin===true;
    if(input.action&&input.action.id==='pin') pin=!pin;
    var snapshot=null,warning='',unconfigured=source.status==='unconfigured'||!source.status;
    if(source.status==='ready') {
        try {
            var data=JSON.parse(source.text);
            if(data.schema!==1||!Array.isArray(data.tasks)||!Array.isArray(data.windows)||!num(data.observedAt)) throw new Error('格式');
            if(data.tasks.length>32||data.windows.length>3||Math.abs(now-data.observedAt)>300000) throw new Error('时效');
            snapshot={observedAt:data.observedAt,quotaAt:data.quotaAt,error:clean(data.error,80),
                tasks:uniqueTasks(data.tasks.map(function(t){return {id:clean(t.id,64),project:clean(t.project,32),status:clean(t.status,20),updatedAt:t.updatedAt,completedAt:t.completedAt,done:t.done,total:t.total,usage:normalizeTokenUsage(t.usage),turnUsage:normalizeTokenUsage(t.turnUsage),usageAt:tokenNumber(t.usageAt)};})),
                windows:data.windows.map(function(w){return {label:clean(w.label,20),remainingPct:w.remainingPct,resetAt:w.resetAt};})};
        } catch(_){warning='数据无效或已过期，请检查本机采集';}
    } else warning=unconfigured?'请授权数据源':'桥接离线，点右上角「桥接」查看一键配置';
    if(!unconfigured&&!snapshot&&old.snapshot&&Array.isArray(old.snapshot.tasks)&&Array.isArray(old.snapshot.windows)) snapshot=old.snapshot;
    if(snapshot)snapshot.tasks=uniqueTasks(snapshot.tasks);
    var filter=String(s.project||'').trim().toLowerCase();if(filter==='*')filter='';
    var all=snapshot?snapshot.tasks.filter(function(t){return !filter||t.project.toLowerCase().indexOf(filter)>=0;}):[];
    var keep=Number(s['keep-done']);if(!isFinite(keep)||s['keep-done']===undefined)keep=5;keep=Math.max(0,Math.min(60,keep))*60000;
    var visible=all.filter(function(t){return t.status!=='completed'||(keep>0&&now-(num(t.completedAt)?t.completedAt:t.updatedAt)<=keep);});
    visible.sort(function(a,b){function rank(t){return isRunning(t,now)?0:t.status==='waiting'?1:t.status==='interrupted'?2:t.status==='completed'?3:4;}return rank(a)-rank(b)||b.updatedAt-a.updatedAt;});
    var count=Math.max(1,Math.min(5,Number(s['max-tasks'])||3)),rows=visible.slice(0,count);
    var model={now:now,offset:offset,title:title,snapshot:snapshot,warning:warning,unconfigured:unconfigured,
        tasks:rows,allTasks:visible,more:Math.max(0,visible.length-rows.length),pin:pin,settings:renderSettings};
    var bridgeHelp=actionId==='bridge-help'||old.bridgeHelp===true;
    if(actionId==='bridge-back'||actionId==='edit-style'||actionId==='edit-colors'||styleState.toggle&&!old.styleEditorToggle||colorState.toggle&&!old.colorEditorToggle)bridgeHelp=false;
    if(actionId==='bridge-help'){styleState.editor=null;colorState.editor=null;bridgeHelp=true;}
    var output=renderModule(model);
    if(bridgeHelp)output=renderBridgeHelp(model,output.pinned);
    if(styleState.editor)output=renderStyleEditor(styleState.editor,model);
    if(colorState.editor){var colorView=renderColorEditor(colorState.editor);output.status=colorView.status;output.canvas=colorView.canvas;output.pinned=null;}
    output.storage={version:1,pin:pin,customColors:colorState.colors,colorEditor:colorState.editor,colorEditorToggle:colorState.toggle,
        customStyle:styleState.saved,styleEditor:styleState.editor,styleEditorToggle:styleState.toggle,bridgeHelp:bridgeHelp};
    if(snapshot){var completion=completionNotice(old,snapshot,all,s,now,warning,input.supports_codex_notice);output.storage.snapshot=snapshot;
        output.storage.completionSeen=completion.completionSeen;output.storage.pendingNotices=completion.pendingNotices;output.storage.lastNoticeAt=completion.lastNoticeAt;
        if(completion.notice)output.notice=completion.notice;}
    return output;
}
function action(input) { return refresh(input); }

// Node 分支与 QuickJS 隔离。只有带 --bridge 的 Node 进程会启动服务。
function startBridge() {
    var fs = require("node:fs"), path = require("node:path"), os = require("node:os"), http = require("node:http");
    var args = process.argv.slice(2);
    function option(name, fallback) { var i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; }
    var root = path.resolve(option("--home", process.env.CODEX_HOME || path.join(os.homedir(), ".codex")));
    var port = Number(option("--port", "17863"));
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("端口必须在1024至65535之间");
    var limits={fileBytes:2*1024*1024,scanBytes:8*1024*1024,lineBytes:64*1024,files:32,directoryEntries:4096};
    var cache = new Map(), result, lastScan;
    function invalidate(r) {
        r.historyComplete=false;r.turnBaseline=null;r.turnUsage=null;r.usage=null;
        r.turnOpen=true;r.status='unknown';r.done=0;r.total=0;delete r.completedAt;
    }
    function parseFile(file, stat, budget) {
        var prev = cache.get(file);
        var sameFile=prev&&prev.ino===stat.ino&&prev.dev===stat.dev;
        if (sameFile && prev.size === stat.size && prev.mtime === stat.mtimeMs) return prev;
        var incremental = sameFile && prev.size>=0 && stat.size > prev.size;
        var allowance=Math.min(limits.fileBytes,limits.scanBytes-budget.bytesRead);
        function fresh(){return {id:path.basename(file,'.jsonl').slice(-36),project:'Codex',status:'unknown',updatedAt:stat.mtimeMs,done:0,total:0,historyComplete:true};}
        var r=incremental?JSON.parse(JSON.stringify(prev)):fresh();
        if(allowance===0){
            invalidate(r);r.size=incremental?prev.size:-1;r.mtime=incremental?prev.mtime:0;
            r.ino=stat.ino;r.dev=stat.dev;cache.set(file,r);budget.deferredFiles++;return r;
        }
        var position=incremental?prev.size:0,skipLine=incremental&&prev.skipLine===true;
        var carry=incremental?Buffer.from(prev.pendingBytes||'','base64'):Buffer.alloc(0);
        if(stat.size-position>allowance){
            r=fresh();invalidate(r);position=stat.size-allowance;skipLine=true;carry=Buffer.alloc(0);budget.truncatedFiles++;
        }
        function consume(e) {
            var p = e.payload || {}, at = Date.parse(e.timestamp); if (!isFinite(at)) return;
            if(e.type==='session_meta'){r.id=clean(p.id||r.id,64);r.project=clean(path.basename(p.cwd||'Codex'),32);}
            if (e.type === "turn_context" && p.cwd) r.project = clean(path.basename(p.cwd), 32);
            if (e.type === "event_msg") {
                recordTokenEvent(r,p,at);
                if (p.type === "task_started" || p.type === "turn_started" || p.type === "user_message") { r.status = "running"; r.total = 0; r.done = 0; }
                if (p.type === "task_complete" || p.type === "turn_complete") { r.status = "completed"; r.completedAt = at; }
                if (p.type === "turn_aborted") r.status = "interrupted";
                if (p.type === "token_count" && p.rate_limits && (!p.rate_limits.limit_id || p.rate_limits.limit_id === "codex")) {
                    r.quotaAt = at;
                    r.windows = [p.rate_limits.primary, p.rate_limits.secondary].flatMap(function (w, i) {
                        if (!w || !num(w.used_percent) || w.used_percent < 0 || w.used_percent > 100) return [];
                        var m = w.window_minutes;
                        var label = num(m) && m > 0 ? (m % 1440 === 0 ? m / 1440 + "天" : m % 60 === 0 ? m / 60 + "小时" : m + "分钟") : (i ? "周期二" : "周期一");
                        return [{ label: label, remainingPct: 100 - w.used_percent, resetAt: w.resets_at }];
                    });
                }
                if (r.status === "unknown" && (p.type === "agent_message" || p.type === "token_count")) r.status = "running";
                r.updatedAt = Math.max(r.updatedAt || 0, at);
            }
            if (e.type === "response_item" && p.type === "function_call" && /(^|[._])update_plan$/.test(p.name || "")) {
                try { var plan = JSON.parse(p.arguments).plan; if (Array.isArray(plan)) { r.total = plan.length; r.done = plan.filter(function (s) { return s.status === "completed"; }).length; } } catch (_) {}
            }
        }
        var fd=fs.openSync(file,'r'),buffer=Buffer.alloc(65536),fileBytes=0;
        try {
            while(position<stat.size && fileBytes<allowance){
                var n=fs.readSync(fd,buffer,0,Math.min(buffer.length,stat.size-position,allowance-fileBytes),position);
                if(!n)break;
                position+=n;fileBytes+=n;budget.bytesRead+=n;
                var chunk=buffer.subarray(0,n),from=0;
                while(from<chunk.length){
                    var end=chunk.indexOf(10,from),stop=end<0?chunk.length:end;
                    if(skipLine){if(end>=0)skipLine=false;}
                    else if(carry.length+stop-from>limits.lineBytes){
                        invalidate(r);carry=Buffer.alloc(0);skipLine=end<0;
                    }else{
                        carry=Buffer.concat([carry,chunk.subarray(from,stop)]);
                        if(end>=0){
                            var line=carry.toString('utf8').trim();carry=Buffer.alloc(0);
                            if(line){try{consume(JSON.parse(line));}catch(_){invalidate(r);}}
                        }
                    }
                    if(end<0)break;
                    from=end+1;
                }
            }
        }finally{fs.closeSync(fd);}
        if(position<stat.size)invalidate(r);
        budget.filesRead++;budget.maxFileBytes=Math.max(budget.maxFileBytes,fileBytes);
        r.pendingBytes=carry.toString('base64');r.skipLine=skipLine;
        r.size=position;r.mtime=position===stat.size?stat.mtimeMs:0;r.ino=stat.ino;r.dev=stat.dev;
        cache.set(file,r);return r;
    }
    function scan() {
        var now = Date.now(), files = [], error = "";
        var budget={bytesRead:0,maxFileBytes:0,filesRead:0,truncatedFiles:0,deferredFiles:0,entriesExamined:0};
        for (var day = 0; day < 8 && budget.entriesExamined<limits.directoryEntries; day++) {
            var d = new Date(now - day * 86400000).toISOString().slice(0, 10).split("-");
            var folder = path.join(root, "sessions", d[0], d[1], d[2]),dir=null;
            try {
                dir=fs.opendirSync(folder);var e;
                while(budget.entriesExamined<limits.directoryEntries && (e=dir.readSync())){
                    budget.entriesExamined++;
                    if(!e.isFile()||!e.name.endsWith('.jsonl'))continue;
                    var file=path.join(folder,e.name);
                    try{var stat=fs.lstatSync(file);if(stat.isFile()&&!stat.isSymbolicLink())files.push({file:file,stat:stat});}catch(_){}
                }
            } catch (e) { if (e.code !== "ENOENT") error = "部分日志不可读，请检查目录权限"; }
            finally { if(dir)dir.closeSync(); }
        }
        if(budget.entriesExamined===limits.directoryEntries)error='目录枚举达到上限，部分会话未扫描';
        files.sort(function (a, b) { return b.stat.mtimeMs - a.stat.mtimeMs; });
        var selected = files.slice(0, limits.files), records = [];
        selected.forEach(function (f) { try { records.push(parseFile(f.file, f.stat, budget)); } catch (_) { error = "部分日志读取失败，将在下次重试"; } });
        if(records.some(function(r){return r.historyComplete===false;}))error='日志读取受限或起点缺失，部分本轮用量未知';
        lastScan=budget;
        var keep = new Set(selected.map(function (f) { return f.file; }));
        cache.forEach(function (_, key) { if (!keep.has(key)) cache.delete(key); });
        var quota = records.filter(function (r) { return r.windows && r.windows.length; }).sort(function (a, b) { return b.quotaAt - a.quotaAt; })[0];
        records=uniqueTasks(records);
        records.sort(function (a, b) { return ((b.status === "running") - (a.status === "running")) || b.updatedAt - a.updatedAt; });
        result = { schema: 1, observedAt: now, quotaAt: quota ? quota.quotaAt : null, windows: quota ? quota.windows : [], error: error,
            tasks: records.map(function (r) { return { id: r.id, project: r.project, status: r.status, updatedAt: r.updatedAt, completedAt: r.completedAt, done: r.done, total: r.total, usage: r.usage || null, turnUsage: r.turnUsage || null, usageAt: r.usageAt || null }; }) };
    }
    scan();
    // 文件变动触发采集；1秒轮询兜底。请求时再按需检查，避免双重轮询延迟。
    var scanPending=null,lastScanAt=Date.now(),watcher=null;
    function update(){scan();lastScanAt=Date.now();}
    function schedule(){if(!scanPending)scanPending=setTimeout(function(){scanPending=null;update();},100);}
    try{watcher=fs.watch(path.join(root,'sessions'),{recursive:true},function(event,file){if(!file||String(file).endsWith('.jsonl'))schedule();});watcher.on('error',function(){if(watcher){watcher.close();watcher=null;}});}catch(_){}
    var timer = setInterval(update, 1000);
    var server = http.createServer(function (req, res) {
        // 禁止网页跨域读取；固定Host防止DNS rebinding。不开放任何写接口。
        if (req.headers.origin || req.headers.host !== "127.0.0.1:" + port) { res.writeHead(403); res.end(); return; }
        if(req.method==='GET'&&req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({service:'daozai-codex-bridge',version:'1.10.0',limits:limits,scan:lastScan,endpoint:'http://127.0.0.1:'+port+'/codex',pid:process.pid,scanIntervalMs:1000}));return;}
        if (req.method !== "GET" || req.url !== "/codex") { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        if(Date.now()-lastScanAt>200)update();
        res.end(JSON.stringify(result));
    });
    server.on("error", function (e) { clearInterval(timer); if(scanPending)clearTimeout(scanPending);if(watcher)watcher.close(); console.error("桥接启动失败：" + e.message); process.exitCode = 1; });
    server.listen(port, "127.0.0.1", function () { console.log("岛仔 Codex 只读桥接：http://127.0.0.1:" + port + "/codex\n日志目录：" + root + "\nCtrl+C 停止；额度为日志采样快照。"); });
    function stop() { clearInterval(timer);if(scanPending)clearTimeout(scanPending);if(watcher)watcher.close();server.close(); }
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
if (typeof process !== "undefined" && typeof require === "function" && process.argv.indexOf("--bridge") >= 0) startBridge();
