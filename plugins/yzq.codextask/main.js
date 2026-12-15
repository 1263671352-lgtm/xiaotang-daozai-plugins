/* MIT，保留目录中的 LICENSE。
 * 岛仔 QuickJS 调用 refresh；Node 桥接需手动启动、Ctrl+C 停止：
 * node main.js --bridge
 * 可选 --home <Codex目录> --port <端口>，默认 CODEX_HOME 或 ~/.codex。
 * 只读 sessions 最近八天和收到新写入的历史会话，合计最多 32 个文件，不读取 auth.json。
 * 只返回状态、计划计数、Token统计、项目目录末段和额度快照，不返回消息或工具参数。
 * 预填 http://127.0.0.1:17863/codex 。额度优先用岛仔已授权快照，插件不访问账户凭据。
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
    return task.status === "running" && num(task.updatedAt) && task.updatedAt <= now + 60000 && now - task.updatedAt <= (task.native ? 7200000 : 600000);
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
function completionNotice(old, snapshot, tasks, settings, now, warning, feed) {
    var seen = old.completionSeen || {}, nextSeen = Object.create(null), pending = [];
    var enabled = String(settings["notify-complete"]) !== "false";
    // 游标以桥接读到事件的顺序前进。日志事件时间可能比上一次刷新时间早。
    var before=old.snapshot,filter=String(settings.project||'').trim().toLowerCase();
    function matches(p){return !filter||filter==='*'||String(p.project||'').toLowerCase().indexOf(filter)>=0;}
    if(!warning&&before&&enabled&&feed){
        var contiguous=before.completionEpoch===feed.epoch&&num(before.completionCursor)&&feed.cursor>=before.completionCursor;
        var count=contiguous?feed.cursor-before.completionCursor:feed.events.length;
        feed.events.slice(Math.max(0,feed.events.length-count)).forEach(function(e){
            if(!e||!e.id||!num(e.at)||e.at>now+60000||!matches(e))return;
            if(!contiguous&&(e.at<=before.observedAt||e.at<=(seen[e.id]||0)))return;
            if(!pending.some(function(p){return p.id===e.id&&p.at===e.at;}))
                pending.push({id:clean(e.id,64),at:e.at,project:clean(e.project,32)});
        });
    }
    // 首次读取只建立基线。旧桥接没有事件队列，按会话的完成时间兼容。
    snapshot.tasks.forEach(function (t) {
        var at = num(t.completedAt) ? t.completedAt : 0;
        var previous = num(seen[t.id]) ? seen[t.id] : 0;
        nextSeen[t.id] = Math.max(previous, at);
        // Hooks 在下一轮仍携带上轮 completedAt。已恢复运行时只推进游标，不再补弹上轮通知。
        if (snapshot.native && t.status !== 'completed') return;
        if (!feed && !warning && before && enabled && at > previous && at <= now + 60000
            && (at > before.observedAt || (at >= before.observedAt-60000 && Array.isArray(before.tasks) && before.tasks.some(function(b){return b.id===t.id&&(b.status==='running'||b.status==='waiting');})))
            && tasks.some(function (match) { return match.id === t.id; })) {
            pending.push({ id: t.id, at: at, project: t.project });
        }
    });
    if (warning) nextSeen = seen;
    // 常驻提示与弹窗共用本轮新读到的完成事件。
    var fresh=enabled&&!warning?pending.filter(function(p){return num(p.at)&&now-p.at<=3600000;}):[];
    var latest=fresh.reduce(function(last,p){return !last||p.at>last.at?p:last;},null);
    return {completionSeen:nextSeen,count:fresh.length,latest:latest};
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
    if (info.state === 'running') return spinningNodes(x, y, 'running-' + shortKey(task.id));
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
        // 跨越后台 60 秒刷新间隔。三层角度叠加，4 秒一圈，刷新时保持相位。
        binds.spin={progress:[start,start+66]};
        var ring={arc:{c:[0,0],r:9,start:-90,sweep:280},stroke:'$accent',width:2,cap:'round'};
        var angle=(start%4)*30-360;
        for(var i=0;i<3;i++)ring={group:[ring],rotate:{bind:'spin',map:[angle,angle+1980]}};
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
    previewModel.binds=binds;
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
    var id='running-'+shortKey(task.id),width=Math.max(1,Math.min(4,a.stroke*0.65));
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
function resetCalendar(windows,now,offset,monthDelta) {
    var delta=num(monthDelta)?Math.max(0,Math.min(12,Math.floor(monthDelta))):0;
    var shift=offset*60000,local=new Date(now+shift);
    var target=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+delta,1));
    var year=target.getUTCFullYear(),month=target.getUTCMonth(),today=delta===0?local.getUTCDate():null;
    var first=(target.getUTCDay()+6)%7,days=new Date(Date.UTC(year,month+1,0)).getUTCDate(),marks={};
    var begin=target.getTime()-shift,end=Date.UTC(year,month+1,1)-shift;
    windows.forEach(function(w){
        if(!num(w.resetAt)||w.resetAt*1000<=now||w.resetAt*1000>=end)return;
        var period=/^(\d+)天$/.exec(w.label||''),step=period?Number(period[1])*86400000:0;
        var anchor=w.resetAt*1000;
        // 每个月都从同一个上报时间推算，直接跳到选中月的第一项。小时周期不推算。
        if(anchor<begin&&!step)return;
        var index=step?Math.max(0,Math.ceil((begin-anchor)/step)):0;
        for(var at=anchor+index*step;at<end;at+=step,index++){
            var day=new Date(at+shift).getUTCDate(),entry=marks[day]||(marks[day]={known:false,labels:[]});
            entry.known=entry.known||index===0;
            entry.labels.push(clean(w.label,20)+' · '+(index===0?'已上报 ':'推算 ')+timeText(at/1000,offset));
            if(!step)break;
        }
    });
    return {year:year,month:month+1,delta:delta,today:today,first:first,days:days,weeks:Math.ceil((first+days)/7),marks:marks};
}
function calendarNodes(calendar,x,y,width,a) {
    var nodes=[],height=72+calendar.weeks*16,cell=width/7,size=Math.max(9,Math.min(11,a.detail));
    if(a.card)nodes.push({rect:[x,y,width,height],r:a.radius,fill:'$card'});
    var title=textNode('推算重置时间',x+width/2,y+15,size+1,'$text',width-8);title.align='center';title.weight=600;nodes.push(title);
    function control(text,left,w,action,hint,enabled){
        if(enabled)nodes.push({rect:[left,y+18,w,20],r:6,fill:'#00000000',hit:{action:action},hover:{hint:hint,fill:'$track'}});
        var n=textNode(text,left+w/2,y+32,action==='month-now'?10:15,enabled?a.accent:'$muted',w);
        n.align='center';if(!enabled&&action!=='month-now')n.opacity=0.35;nodes.push(n);
    }
    control('‹',x+3,24,'month-prev','上个月',calendar.delta>0);
    control(calendar.year+'年'+calendar.month+'月',x+28,width-56,'month-now','回到本月',calendar.delta>0);
    control('›',x+width-27,24,'month-next','下个月',calendar.delta<12);
    ['一','二','三','四','五','六','日'].forEach(function(day,i){var n=textNode(day,x+(i+0.5)*cell,y+47,9,'$muted',cell);n.align='center';nodes.push(n);});
    for(var day=1;day<=calendar.days;day++){
        var index=calendar.first+day-1,cx=x+(index%7+0.5)*cell,top=y+52+Math.floor(index/7)*16,mark=calendar.marks[day];
        if(mark)nodes.push({rect:[cx-cell/2+2,top,cell-4,15],r:5,fill:'#00000000',stroke:a.accent,width:1});
        if(day===calendar.today)nodes.push({rect:[cx-cell/2+1,top-1,cell-2,17],r:6,stroke:'$text',width:1});
        var n=textNode(String(day),cx,top+11,size,mark?a.accent:'$muted',cell-2);n.align='center';
        if(calendar.today&&day<calendar.today)n.opacity=0.35;
        if(mark){n.weight=600;n.hover={hint:clean(mark.labels.join('；'),40)};}
        else if(day===calendar.today)n.hover={hint:'今天'};
        nodes.push(n);
    }
    var legend=textNode(Object.keys(calendar.marks).length?'○ 重置日期':'暂无可推算日期',x+width/2,y+height-6,9,'$muted',width-4);
    legend.align='center';nodes.push(legend);
    return {nodes:nodes,height:height};
}
function quotaLayout(windows,a,width,model) {
    var calendar=a.calendar&&windows.length?resetCalendar(windows,model.now,model.offset,model.monthDelta):null;
    var calendarWidth=calendar?147:0,tileArea=calendar?width-calendarWidth-Math.max(8,a.gap):width;
    var columns=a.columns?Math.min(windows.length,calendar?2:3):1;
    // 大间距和大留白组合时，双列不足以展示日期，退回纵排。
    if(columns>1&&(tileArea-a.gap*(columns-1))/columns<90)columns=1;
    var rows=windows.length?Math.ceil(windows.length/columns):0;
    var calendarHeight=calendar?72+calendar.weeks*16:0;
    var tileHeight=Math.max(a.tileHeight,columns>1?132:110,calendar&&rows===1?calendarHeight:0);
    return {calendar:calendar,calendarWidth:calendarWidth,tileArea:tileArea,columns:columns,rows:rows,tileHeight:tileHeight,
        height:windows.length?Math.max(rows*tileHeight+Math.max(0,rows-1)*a.gap,calendarHeight):44};
}
function quotaTile(w,index,total,x,y,width,snapshot,model,a,tileHeight) {
    var nodes=[],h=tileHeight||a.tileHeight,now=model.now,valid=num(w.remainingPct)&&w.remainingPct>=0&&w.remainingPct<=100;
    var target=num(w.resetAt)&&w.resetAt>0&&w.resetAt<=253402300799?Math.floor(w.resetAt):null;
    var expired=target!==null&&now>=target*1000,fresh=num(snapshot.quotaAt)&&now-snapshot.quotaAt<3600000&&now-snapshot.quotaAt>=-60000&&!snapshot.quotaStale&&(!model.warning||snapshot.nativeQuota);
    var pct=valid&&!expired?Math.round(w.remainingPct*10)/10:null,value=expired?'待更新':pct===null?'未知':pct+'%';
    var label=w.label+'剩余',color=pct!==null&&pct<=20?'#F0AC83':a.accent,stale=!fresh&&!expired?' · 旧快照':'';
    var date=timeText(target,model.offset),reset='重置 '+date,remaining=expired?'等待上报':'时间未知';
    if(target&&!expired){
        // 由宿主按秒重绘，超过 24 小时按累计小时显示。到点后等下一份有效快照。
        var key='quotaReset'+index;
        if(!model.binds)model.binds={};
        model.binds[key]={countdown:{target_at:target,format:'HH:mm:ss'}};
        remaining='{'+key+'}';
    }
    if(a.card)nodes.push({rect:[x,y,width,h],r:a.radius,fill:'$card'});
    function write(text,tx,ty,size,fill,limit,align,weight,hint){
        var n=textNode(text,tx,ty,size,fill,limit);
        if(align)n.align=align;if(weight)n.weight=weight;if(hint)n.hover={hint:clean(hint,40)};
        nodes.push(n);
    }
    function timeLines(tx,ty,available,align){
        var small=Math.min(Math.max(9,a.detail),12,available/9);
        write(reset,tx,ty,small,'$muted',available,align,400,reset);
        var clock=target&&!expired;
        write((clock&&available>=125?'还剩 ':'')+remaining,tx,ty+18,Math.min(14,small+2),clock?a.accent:'$muted',
            available,align,600,clock?'距离下一次重置 · '+reset:expired?'已到重置时间，等待新上报':'等待有效的重置时间');
    }
    var center=x+width/2,compact=width<150,topSize=Math.min(a.detail+2,compact?11:14);
    var title=label+(compact&&stale?' · 旧':stale);
    if(a.quota==='line'){
        var inset=compact?7:13,space=width-inset*2,lineY=y+h-51;
        write(title,center,y+18,topSize,'$muted',width-8,'center',400,label+stale);
        var font=Math.min(a.numberSize,(h-78)*0.8,space/3.5);
        write(value,center,(lineY+y+18)/2+font/3,font,color,space,'center',700);
        nodes.push({rect:[x+inset,lineY,space,a.stroke],r:a.stroke/2,fill:'$track'});
        if(pct!==null&&pct>0)nodes.push({rect:[x+inset,lineY,space*pct/100,a.stroke],r:a.stroke/2,fill:color});
        timeLines(center,y+h-28,width-8,'center');
    }else{
        var side=total===1&&width>=164;
        var r=Math.min(a.gaugeRadius,side?(width-108)/2:(width-20)/2,(h-(side?22:68)-a.stroke)/2);
        var cx=side?x+r+13:center,cy=side?y+h/2:y+(h-18)/2;
        var arc=a.quota==='arc',start=arc?180:-90,sweep=arc?180:360;
        nodes.push({arc:{c:[cx,cy],r:r,start:start,sweep:sweep},stroke:'$track',width:a.stroke,cap:'round'});
        if(pct!==null&&pct>0)nodes.push({arc:{c:[cx,cy],r:r,start:start,sweep:sweep*pct/100},stroke:color,width:a.stroke,cap:'round'});
        var valueSize=Math.min(a.numberSize,(2*r-a.stroke)/(pct===null?value.length:Math.max(2.4,value.length*0.61)));
        write(value,cx,cy+valueSize/3,Math.max(7,valueSize),color,2*r,'center',700,value);
        if(side){
            var tx=cx+r+12,available=x+width-tx-6,showUsed=h>=125&&pct!==null&&fresh;
            var startY=cy-(showUsed?26:16);
            write(label+stale,tx,startY,Math.min(a.size,16,available/(stale?9:5)),'$text',available,null,600,label+stale);
            timeLines(tx,startY+21,available);
            if(showUsed)write('已用 '+Math.round((100-pct)*10)/10+'%',tx,startY+58,Math.min(a.detail,12),'$muted',available);
        }else{
            write(title,center,y+17,topSize,'$muted',width-8,'center',400,label+stale);
            timeLines(center,y+h-27,width-8,'center');
        }
    }
    return {nodes:nodes,label:label,value:value+(stale?'（旧快照）':''),reset:reset};
}
// 岛仔只分享经过用户授权的快照。账号名不唯一时要求明确选择，绝不拼接两个账号的周期。
function nativeQuota(input,settings,now) {
    if(settings['quota-account']===null)return {hint:'已选账号不可用，请在账号页重新选择'};
    var wanted=String(settings['quota-account']||'*').trim()||'*';
    var matches=(Array.isArray(input.quotaAccounts)?input.quotaAccounts:[]).filter(function(a){
        return a&&a.provider==='Codex'&&(wanted==='*'||a.name===wanted);
    });
    if(!matches.length)return {hint:wanted==='*'?'请在「AI 额度读取权限」授权 Codex 账号':'未找到指定账号，请检查别名与授权'};
    if(matches.length>1)return {ambiguous:true,hint:'已授权多个账号，请点「账号」选择'};
    var account=matches[0],s=account.snapshot;
    var reason={paused:'已暂停',pending:'等待更新',unavailable:'暂不可用',stale:'旧快照'}[account.reason];
    if(!s||!Array.isArray(s.windows)||!num(s.at)||s.at<=0||s.at*1000>now+60000)
        return {hint:'岛仔额度'+(reason||'等待上报')};
    var windows=s.windows.filter(function(w){
        return w&&num(w.remaining)&&w.remaining>=0&&w.remaining<=100;
    }).slice(0,2).map(function(w){
        var n=w.seconds,label=clean(w.label,16)||'周期';
        if(num(n)&&n>0&&n%60===0)label=n%86400===0?n/86400+'天':n%3600===0?n/3600+'小时':n/60+'分钟';
        return {label:label,remainingPct:w.remaining,resetAt:num(w.reset)&&w.reset>0?w.reset:null};
    });
    if(!windows.length)return {hint:'岛仔尚无有效额度周期'};
    var stale=!!(account.stale||account.reason||now-s.at*1000>=3600000);
    return {windows:windows,at:s.at*1000,stale:stale,hint:'岛仔额度 · '+clean(account.name,24)+(stale?' · '+(reason||'旧快照'):'')};
}
function quotaView(snapshot,input,settings,now) {
    var mode=settings['quota-source']||'auto',native=mode==='bridge'?null:nativeQuota(input,settings,now);
    // 指定账号时不回退到身份未知的日志。原生快照只用于当前帧，不写入 storage。
    var specific=String(settings['quota-account']||'*').trim();
    var useNative=native&&(mode==='native'||native.ambiguous||(specific&&specific!=='*')||
        (native.windows&&(!native.stale||!snapshot.windows.length||!num(snapshot.quotaAt)||native.at>=snapshot.quotaAt)));
    var view={};
    Object.keys(snapshot).forEach(function(k){view[k]=snapshot[k];});
    if(useNative){
        view.windows=native.windows||[];view.quotaAt=native.at||null;
        view.quotaLabel=native.hint;view.nativeQuota=true;view.quotaStale=native.stale;
    }else{
        view.quotaLabel='桥接额度';
        if(!view.windows.length)view.quotaLabel=native?native.hint:'剩余额度未知 · 等待 Codex 上报';
    }
    return view;
}
function bridgeApp(input) {
    var matches=(Array.isArray(input.localApps)?input.localApps:[]).filter(function(app){
        return app&&/^CodexBridge$/i.test(app.name)&&/^[a-f0-9]{32}$/.test(app.id);
    });
    return matches.length===1?matches[0].id:null;
}
// 一个会话只对应本轮的时间和进度。首次观察的时间不能当作精确开始时间。
function taskElapsed(t, now, offline) {
    var start=t.startedAt, end;
    if(!num(start)||start<=0||start>now)return '未知';
    if(t.status==='completed')end=t.completedAt;
    else if(t.status==='interrupted'||(t.status==='running'&&(offline||!isRunning(t,now))))end=t.updatedAt;
    else if(t.status==='running'||t.status==='waiting')end=offline?t.updatedAt:now;
    if(!num(end)||end<start||end>now)return '未知';
    var seconds=Math.floor((end-start)/1000),hours=Math.floor(seconds/3600);
    function pair(n){return n<10?'0'+n:String(n);}
    return (t.estimatedStart===true?'约 ':'')+(hours?pair(hours)+':':'')+pair(Math.floor(seconds/60)%60)+':'+pair(seconds%60);
}
function taskDisplayName(t) {
    var name=clean(t.project,32).trim();
    return !name||(t.id&&name.indexOf(t.id)>=0)||/^Codex 会话 [a-f0-9]{5}$/i.test(name)?'Codex 会话':name;
}
function taskPlan(t) {
    if(!num(t.total)||!num(t.done)||t.total<=0||t.done<0||t.done>t.total||
        Math.floor(t.total)!==t.total||Math.floor(t.done)!==t.done)return null;
    return {text:t.done+'/'+t.total,ratio:t.done/t.total};
}
function taskMeter(nodes,x,y,width,ratio,color) {
    nodes.push({rect:[x,y,width,4],r:2,fill:'$track'});
    if(ratio>0)nodes.push({rect:[x,y,width*ratio,4],r:2,fill:color});
}
function taskRowHeight(a) {
    var title=Math.max(15,a.size,a.detail+1);
    return Math.max(a.rowHeight-(a.compact?6:0),title+2*a.detail+(a.compact?28:34)+a.gap);
}
function taskRowNodes(t,x,y,width,rowH,model,a) {
    var now=model.now,offline=!!model.warning,info=taskState(t,now,offline),plan=taskPlan(t);
    var elapsed=taskElapsed(t,now,offline),usage=usageSummary(t.turnUsage,t.usage),nodes=[];
    var h=rowH-a.gap,right=x+width-14,left=x+36,base=Math.max(15,a.size,a.detail+1);
    var top=y+(h-base-2*a.detail-(a.compact?28:34))/2+(plan?0:6);
    var first=top+base+4,gap=a.compact?3:5,second=first+a.detail+gap,third=second+a.detail+gap;
    var status=info.text+(elapsed==='未知'?'':' · '+elapsed),size=Math.min(a.detail+1,13);
    var statusW=Math.min(width-138,Math.ceil(size*(info.text.length+(elapsed==='未知'?1:elapsed.length*0.65+2))));
    if(t.key)nodes.push({rect:[x,y,width,h],r:a.radius,fill:'#00000000',hit:{action:'detail-'+t.key},hover:{hint:'查看任务详情',fill:'#88888816'}});
    nodes=nodes.concat(indicator(t,x+18,first-base/3,now,offline,a));
    var title=textNode(taskDisplayName(t),left,first,a.size,'$text',right-left-statusW-20);
    title.weight=600;nodes.push(title);
    var label=textNode(status,right-12,first-1,size,info.state==='running'?a.accent:info.color,statusW);
    label.align='right';nodes.push(label);
    if(t.key)nodes.push({points:[[right-4,first-9],[right,first-5],[right-4,first-1]],width:1.4,stroke:'$muted'});
    if(t.native){
        nodes.push(textNode(t.status==='waiting'?'请回 Codex 处理审批':'上次活动 '+timeText(t.updatedAt/1000,model.offset),left,second+3,a.detail,'$muted',right-left));
        return nodes;
    }
    var tokens=textNode(usage.text,left,second,a.detail,'$muted',right-left);
    tokens.hover={hint:clean(usage.tokenHint,40)};nodes.push(tokens);
    var context=textNode(usage.second,left,third,a.detail,'$muted',right-left);
    context.hover={hint:clean(usage.contextHint,40)};nodes.push(context);
    if(plan){
        var q=third+(a.compact?6:8),labelW=Math.max(37,Math.min(86,7*plan.text.length));
        taskMeter(nodes,left,q,right-left-labelW-7,plan.ratio,plan.ratio===1?a.success:a.accent);
        var step=textNode(plan.text,right,q+5,10,'$muted',labelW);step.align='right';
        step.hover={hint:clean('已完成计划步骤 '+plan.text,40)};nodes.push(step);
    }
    return nodes;
}
function renderTaskDetail(model,t,pinned) {
    var a=readAppearance(model.settings),nodes=[],p=Math.max(6,a.padding),w=387-2*p,left=p+14,right=387-p-14;
    var info=taskState(t,model.now,!!model.warning),elapsed=taskElapsed(t,model.now,!!model.warning);
    var plan=taskPlan(t),u=normalizeTokenUsage(t.turnUsage),summary=usageSummary(t.turnUsage,t.usage);
    var small=Math.min(13,Math.max(10,a.detail+1)),normal=Math.min(16,Math.max(12,a.size));
    function text(s,x,y,size,color,width,align,weight){
        var n=textNode(s,x,y,size,color,width);
        if(align)n.align=align;
        if(weight)n.weight=weight;
        nodes.push(n);return n;
    }
    function button(label,id,x,y,width){
        nodes.push({rect:[x,y,width,29],r:8,fill:'$card',hit:{action:id},hover:{fill:'$track'}});
        text(label,x+width/2,y+19,12,a.accent,width-8,'center',600);
    }
    function exact(n){return tokenNumber(n)===null?'未知':String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,',');}
    function pct(n){return n===null?'未知':n+'%';}
    function date(ms){return num(ms)?timeText(ms/1000,model.offset):'未知';}
    text('任务详情',p+4,27,Math.min(a.titleSize,21),'$text',w-78,null,700);
    button('返回','home',387-p-56,5,56);
    if(a.card)nodes.push({rect:[p,42,w,99],r:a.radius,fill:'$card'});
    nodes=nodes.concat(indicator(t,left+7,63,model.now,!!model.warning,a));
    text(taskDisplayName(t),left+26,69,normal,'$text',w-163,null,600);
    text(info.text,right,68,small,info.state==='running'?a.accent:info.color,97,'right');
    text('耗时 '+elapsed,left,95,small,'$text',w-202);
    text('上次活动 '+date(t.updatedAt),right,95,small,'$muted',170,'right');
    if(plan){
        text('计划进度',left,123,small,'$muted',58);
        taskMeter(nodes,left+62,117,right-left-145,plan.ratio,plan.ratio===1?a.success:a.accent);
        text(plan.text,right,123,small,'$text',78,'right',600);
    }else text('暂无计划步骤',left,123,small,'$muted',w-28);
    if(t.native){
        text('通过岛仔 Hooks 读取状态',left,178,14,'$text',w-28,null,600);
        text('原生模式不提供 Token 用量、上下文或项目名。',left,204,12,'$muted',w-28);
        if(t.canOpen)button('回到 Codex','open-'+t.key,p,227,w);
        return styleOutput({status:{state:info.state,label:'任务详情',summary:info.text+' · 耗时 '+elapsed},canvas:{height:268,nodes:nodes},pinned:pinned},a);
    }
    if(a.card)nodes.push({rect:[p,149,w,159],r:a.radius,fill:'$card'});
    text('本轮 Token',left,177,normal,'$text',112,null,600);
    text(exact(u&&u.totalTokens),right,178,Math.min(22,a.numberSize),a.accent,w-152,'right',700);
    text('输入 '+exact(u&&u.inputTokens),left,204,small,'$muted',w/2-18);
    text('输出 '+exact(u&&u.outputTokens),right,204,small,'$muted',w/2-18,'right');
    text('缓存读取 '+exact(u&&u.cachedInputTokens),left,229,small,'$muted',w-167);
    text('命中率 '+pct(summary.hit),right,229,small,'$text',130,'right');
    var ctx=normalizeTokenUsage(t.usage)||u;
    text('上下文剩余 '+exact(summary.remaining)+' / '+exact(ctx&&ctx.contextWindow),left,264,small,'$text',w-111);
    text(pct(summary.remainingPct),right,264,normal,a.accent,76,'right',600);
    if(summary.remainingPct!==null)taskMeter(nodes,left,280,right-left,summary.remainingPct/100,a.accent);
    var open=t.canOpen===true&&t.key;
    var when=t.status==='completed'?'完成 '+date(t.completedAt):(t.estimatedStart===true?'首次观察 ':'开始 ')+date(t.startedAt);
    text(model.warning?'离线 · 仅展示缓存数据':when,p+6,337,small,'$muted',w-(open?139:12));
    if(open)button('回到 Codex','open-'+t.key,387-p-115,318,115);
    return styleOutput({status:{state:info.state,label:'任务详情',summary:info.text+' · 耗时 '+elapsed,note:clean(summary.detail,120)},
        canvas:{height:354,nodes:nodes},pinned:pinned},a);
}
// 日界按岛仔提供的时区偏移，周一开周。每次增量归入后一个 usageAt，不把会话累计值当作新增量。
function statsCalendar(at,offset) {
    var ms=at+offset*60000,d=new Date(ms),day=Math.floor(ms/86400000);
    var weekday=(d.getUTCDay()+6)%7,index=d.getUTCDate()-1;
    return {day:{key:day,index:d.getUTCHours(),count:24},week:{key:day-weekday,index:weekday,count:7},
        month:{key:day-index,index:index,count:new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()}};
}
function collectStats(oldStats,snapshot,now,offset) {
    var periods=['day','week','month'],current=statsCalendar(now,offset),gap=300000;
    var old=oldStats&&oldStats.version===1?oldStats:{},out={version:1,sampledAt:old.sampledAt||0,bases:old.bases||[]};
    periods.forEach(function(period){
        var cal=current[period],prev=old[period];
        out[period]=prev&&prev.key===cal.key?prev:{key:cal.key,total:0,bars:Array(cal.count).fill(null),projects:[],other:0};
    });
    if(!snapshot||!Array.isArray(snapshot.tasks))return out;
    var at=snapshot.observedAt;
    if(!num(at)||at<=out.sampledAt||at>now+1000||now-at>gap)return out;
    var previous=Object.create(null),fresh=[];
    if(at-out.sampledAt<=gap)out.bases.forEach(function(base){previous[base.id]=base;});
    out.sampledAt=at;
    // 每个周期最多单列 48 个项目。超出的用量仍计入合计与趋势，不冒充单个项目参与排行。
    function add(period,slot,project,total,input,cached) {
        var bucket=out[period];
        if(slot.key!==bucket.key||!Number.isSafeInteger(bucket.total+total))return;
        if(bucket===old[period]){
            bucket=out[period]={key:bucket.key,total:bucket.total,bars:bucket.bars.slice(),
                projects:bucket.projects.slice(),other:bucket.other};
        }
        var last=bucket.bars[slot.index]||{total:0,input:0,cached:0};
        bucket.bars[slot.index]={total:last.total+total,input:last.input+input,cached:last.cached+cached,
            partial:last.partial===true||input===null};
        bucket.total+=total;
        var i=bucket.projects.findIndex(function(p){return p.name===project;});
        if(i>=0)bucket.projects[i]={name:project,total:bucket.projects[i].total+total};
        else if(bucket.projects.length<48)bucket.projects.push({name:project,total:total});
        else bucket.other+=total;
    }
    uniqueTasks(snapshot.tasks).slice(0,32).forEach(function(task){
        var t=task.usageAt,u=normalizeTokenUsage(task.usage),prev=previous[task.id];
        if(task.id.length>64||!num(t)||t<=0||t>at+1000||at-t>gap||!u||!Number.isSafeInteger(u.totalTokens))return;
        if(prev&&prev.at>=t){fresh.push(prev);return;}
        fresh.push({id:task.id,at:t,total:u.totalTokens,input:u.inputTokens,cached:u.cachedInputTokens});
        // 首次、计数回退及断采后只记录基线。缺采会话不沿用旧基线。
        if(!prev||t-prev.at>gap||u.totalTokens<=prev.total)return;
        var total=u.totalTokens-prev.total,input=null,cached=null;
        if([u.inputTokens,u.cachedInputTokens,prev.input,prev.cached].every(Number.isSafeInteger)){
            var di=u.inputTokens-prev.input,dc=u.cachedInputTokens-prev.cached;
            if(di>=0&&di<=total&&dc>=0&&dc<=di&&u.cachedInputTokens<=u.inputTokens){input=di;cached=dc;}
        }
        var project=clean(task.project,32).trim()||'Codex',slots=statsCalendar(t,offset);
        periods.forEach(function(period){add(period,slots[period],project,total,input,cached);});
    });
    out.bases=fresh;
    return out;
}
function statsHitRate(bucket) {
    return bucket&&!bucket.partial&&bucket.input>0?Math.round(bucket.cached*1000/bucket.input)/10+'%':'—';
}
function renderStats(model,stats,period,pinned) {
    var a=readAppearance(model.settings),nodes=[],tabs=['day','week','month'],names=['今日','本周','本月'];
    if(tabs.indexOf(period)<0)period='day';
    var data=stats[period],bars=data.bars,totals={input:0,cached:0,partial:false},peak=0;
    bars.forEach(function(bar){
        if(!bar)return;
        peak=Math.max(peak,bar.total);totals.input+=bar.input;totals.cached+=bar.cached;totals.partial=totals.partial||bar.partial;
    });
    var number=data.total?formatTokens(data.total):'—',rate=statsHitRate(totals);
    function label(value,x,y,size,color,width,align,weight){
        var n=textNode(value,x,y,size,color,width);
        if(align)n.align=align;
        if(weight)n.weight=weight;
        nodes.push(n);
        return n;
    }
    function button(action,value,x,w,selected){
        nodes.push({rect:[x,6,w,26],r:8,fill:selected?'$track':'$card',hit:{action:action},hover:{fill:'$track'}});
        label(value,x+w/2,23,11,selected?'$accent':'$text',w-4,'center',selected?600:400);
    }
    label('用量统计',14,25,17,'$text',100,null,700);
    tabs.forEach(function(p,i){button('stats-'+p,names[i],143+i*57,52,period===p);});
    button('home','返回',326,47,false);
    nodes.push({rect:[12,42,363,143],r:12,fill:'$card'});
    label('Token 消耗',26,63,11,'$muted',130);
    label(number,26,89,22,'$text',178,null,700);
    label('缓存命中率',361,63,11,'$muted',134,'right');
    label(rate,361,89,22,'$accent',134,'right',700);
    function tick(i){return period==='day'?(i<10?'0':'')+i+':00':period==='week'?'周'+('一二三四五六日'[i]):(i+1)+'日';}
    var step=337/bars.length,barWidth=Math.min(25,step*0.68);
    if(peak){
        bars.forEach(function(bar,i){
            var x=25+(i+0.5)*step,h=bar?Math.max(3,bar.total/peak*51):2;
            var hint=tick(i)+(bar?' · '+formatTokens(bar.total)+' · 命中 '+statsHitRate(bar):' · 暂无增量');
            nodes.push({rect:[x-barWidth/2,153-h,barWidth,h],r:Math.min(3,h/2),fill:bar?'$accent':'$track',hover:{hint:clean(hint,40)}});
            var named=period==='week'||(period==='day'?i%6===0||i===23:i===0||i===bars.length-1||i%7===6&&i<bars.length-3);
            if(named)label(tick(i),Math.max(41,Math.min(x,346)),173,9,'$muted',40,'center');
        });
    }else{
        label('等待桥接上报连续的用量数据',193,137,12,'$muted',325,'center');
    }
    var ranked=data.projects.slice().sort(function(l,r){return r.total-l.total;}).slice(0,10);
    label('项目消耗排行',16,208,13,'$text',178,null,600);
    label(data.other?'已单列 48 个项目 · 其余仅计入合计':ranked.length>4?'滚动查看前 '+ranked.length+' 个项目':'按 Token 排序',371,208,10,'$muted',190,'right');
    var rows=[];
    ranked.forEach(function(row,i){
        var y=232+i*27,share=row.total/ranked[0].total;
        rows.push(textNode(String(i+1),17,y,11,i===0?'$accent':'$muted',17));
        rows.push(textNode(row.name,39,y,12,'$text',129));
        rows.push({rect:[174,y-8,115,5],r:2.5,fill:'$track'});
        rows.push({rect:[174,y-8,Math.max(2,115*share),5],r:2.5,fill:'$accent',opacity:i===0?1:0.72});
        var v=textNode(formatTokens(row.total),370,y,11,'$text',77);v.align='right';rows.push(v);
    });
    if(rows.length){
        var list={id:'stats-rank-'+period,group:rows,clip:[12,215,363,108]};
        if(ranked.length>4)list.scroll={axis:'y',content:ranked.length*27};
        nodes.push(list);
    }else label('有新增用量后显示项目排行',193,263,12,'$muted',320,'center');
    var note='仅统计桥接实测增量 · 首次采样及断采超过 5 分钟后重新计量';
    label(note,16,346,10,'$muted',355);
    return styleOutput({status:{state:'idle',label:'用量统计',summary:names[tabs.indexOf(period)]+' · '+number+' Token',
        metrics:[{label:'Token 消耗',value:number},{label:'缓存命中率',value:rate}],note:note},
        canvas:{height:358,nodes:nodes},pinned:pinned},a);
}
// 动作使用稳定的短键，在本次快照中反查。会话与账号的实际标识不从点击参数中提取。
function shortKey(value) {
    var a=2166136261,b=5381,s=String(value);
    for(var i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=(Math.imul(b,33)^s.charCodeAt(i))>>>0;}
    return (a>>>0).toString(36)+'-'+b.toString(36);
}
function pickAccount(input,settings,old,action) {
    var names=(input.quotaAccounts||[]).filter(function(a){return a&&a.provider==='Codex'&&typeof a.name==='string'&&a.name.trim();})
        .map(function(a){return a.name;});
    var list=names.filter(function(n,i){return names.indexOf(n)===i;}).map(function(n){
        return {name:n,key:shortKey(n),duplicate:n==='*'||names.lastIndexOf(n)!==names.indexOf(n)};
    });
    var base=shortKey(settings['quota-account']||'*'),saved=old.account;
    var selected=saved&&saved.base===base?saved.key:'';
    if(action==='account-default')selected='';
    if(action.indexOf('account-use-')===0)selected=action.slice(12);
    var matches=list.filter(function(a){return a.key===selected&&!a.duplicate;});
    // 失去手选账号授权时保留“失效”状态，不能切到别的账号或日志。
    var alias=selected?(matches.length===1?matches[0].name:null):settings['quota-account']||'*';
    return {list:list,alias:alias,key:selected||base,stored:selected?{key:selected,base:base}:null};
}
function uiButton(nodes,label,action,x,y,w,h,active,hint) {
    var box={rect:[x,y,w,h],r:7,fill:active?'$track':'$card'};
    if(action){box.hit={action:action};box.hover={fill:'$track',hint:hint||label};}
    var n=textNode(label,x+w/2,y+h/2+4,11,action?'$accent':'$muted',w-5);
    n.align='center';n.weight=active?600:400;nodes.push(box,n);
}
function accountPage(model,accounts,pinned) {
    var a=readAppearance(model.settings),nodes=[],rows=[];
    nodes.push(textNode('额度账号',16,26,17,'$text',165));
    uiButton(nodes,'跟随设置','account-default',221,6,86,26,!accounts.stored);
    uiButton(nodes,'返回','home',315,6,56,26);
    nodes.push(textNode('仅列出在岛仔中授权给此插件的 Codex 账号',16,56,11,'$muted',355));
    accounts.list.forEach(function(entry,i){
        var y=69+i*45,active=accounts.alias===entry.name&&!entry.duplicate;
        var card={rect:[16,y,355,39],fill:active?'$track':'$card',r:9};
        if(!entry.duplicate){card.hit={action:'account-use-'+entry.key};card.hover={fill:'$track'};}
        rows.push(card,textNode(clean(entry.name,48),30,y+25,13,'$text',241));
        var n=textNode(entry.duplicate?'请修改别名':active?'当前账号':'切换',356,y+24,11,entry.duplicate?'#F0AC83':'$accent',81);
        n.align='right';rows.push(n);
    });
    if(!rows.length)nodes.push(textNode('请到插件设置 → AI 额度读取权限，选择共享账号',18,147,12,'$muted',351));
    else{
        var group={id:'quota-accounts',group:rows,clip:[12,68,363,227]};
        if(rows.length>15)group.scroll={axis:'y',content:accounts.list.length*45+2};
        nodes.push(group);
    }
    nodes.push(textNode('切换只影响额度显示，不会更改 Codex 的登录账号。',16,316,11,'$muted',355));
    nodes.push(textNode('同名账号需要先在岛仔里设置不同别名。',16,337,11,'$muted',355));
    return styleOutput({status:{state:'idle',label:'额度账号',summary:'已共享 '+accounts.list.length+' 个账号'},canvas:{height:352,nodes:nodes},pinned:pinned},a);
}
function nativeSnapshot(hook,old,now) {
    var tasks=[],names=Object.create(null),used={};
    var prior=old&&old.native&&Array.isArray(old.tasks)?old.tasks:[];
    var live=uniqueTasks(hook.tasks||[]).filter(function(t){return /^[a-f0-9]{32}$/.test(t.id)&&num(t.updatedAt);}).slice(0,8);
    prior.forEach(function(t){
        if(live.some(function(n){return n.id===t.id;})&&/^会话 [1-8]$/.test(t.project)){
            names[t.id]=t.project;used[t.project]=true;
        }
    });
    live.forEach(function(t){
        var name=names[t.id];
        if(!name)for(var j=1;j<=8;j++)if(!used['会话 '+j]){name='会话 '+j;used[name]=true;break;}
        var state=t.status==='waitingApproval'?'waiting':/^(completed|running)$/.test(t.status)?t.status:'unknown';
        tasks.push({id:t.id,project:name,status:state,native:true,canOpen:true,updatedAt:t.updatedAt,completedAt:tokenNumber(t.completedAt)});
    });
    return {native:true,observedAt:now,tasks:tasks,windows:[],error:'',quotaAt:null};
}
function stampTasks(snapshot,before,now) {
    var previous=Object.create(null);
    if(before&&Array.isArray(before.tasks))before.tasks.forEach(function(t){previous[t.id]=t;});
    snapshot.tasks.forEach(function(t){
        t.key=shortKey(t.id);
        var p=previous[t.id];
        if(num(t.startedAt)&&t.startedAt>0&&t.startedAt<=now&&t.startedAt<=t.updatedAt)return;
        var active=t.status==='running'||t.status==='waiting';
        var same=p&&num(p.startedAt)&&p.updatedAt<=t.updatedAt&&(
            (p.status==='running'||p.status==='waiting')&&(!active||p.completedAt===t.completedAt)||
            !active&&p.status===t.status&&p.completedAt===t.completedAt);
        t.startedAt=same?p.startedAt:active?Math.min(now,t.updatedAt):null;
        t.estimatedStart=same?!!p.estimatedStart:active;
    });
}
// 仅接受本次获授权快照里同一会话的完成记录。动作中不携带会话 ID。
function completionTarget(alert,snapshot) {
    if(!alert||alert.kind!=='done'||!snapshot||!snapshot.native||!alert.target||!num(alert.completedAt))return null;
    return snapshot.tasks.find(function(t){return t.canOpen&&t.id===alert.target&&t.completedAt===alert.completedAt;});
}
function completionAction(alert,snapshot) {
    var target=completionTarget(alert,snapshot);
    return target?'done-'+shortKey(target.id+'@'+alert.completedAt):null;
}
// 画布保留可点击的完成记录。阈值状态不记录原生账号名或额度快照。
function alertsFor(model,old,accountKey,completion,dismiss) {
    var s=model.settings,now=model.now,view=model.snapshot,prior=old.alerts||{},levels={},warnings=[];
    var thresholds=String(s['quota-alerts']===undefined?'20,10,5':s['quota-alerts']).split(/[,，\s]+/).map(Number)
        .filter(function(v){return v>0&&v<=100;}).sort(function(l,r){return l-r;});
    var context=Number(s['context-alert']===undefined?10:s['context-alert']);
    function check(id,level,description,quota){
        if(!level)return;
        levels[id]=level;
        if(!prior.levels||!prior.levels[id]||prior.levels[id]>level)warnings.push({key:id,text:description,quota:quota});
    }
    if(view&&!view.quotaStale&&num(view.quotaAt)&&now-view.quotaAt<3600000&&now>=view.quotaAt-60000&&(!model.warning||view.nativeQuota)){
        view.windows.forEach(function(w,i){
            if(!num(w.remainingPct)||w.remainingPct<0||w.remainingPct>100||num(w.resetAt)&&w.resetAt*1000<=now)return;
            var mark=thresholds.find(function(v){return w.remainingPct<=v;});
            var source=view.nativeQuota?'native-'+accountKey:'bridge';
            check(shortKey([source,w.label,i,w.resetAt].join('/')),mark,'额度 ≤'+mark+'%',true);
        });
    }
    if(!model.warning&&context>0)model.allTasks.forEach(function(t){
        if(!isRunning(t,now)||!num(t.usageAt)||now-t.usageAt>300000)return;
        var pct=usageSummary(t.turnUsage,t.usage).remainingPct;
        if(pct!==null&&pct<=context)check('ctx-'+t.key,context,'上下文 ≤'+context+'%');
    });
    var active=prior.active;
    var merging=active&&active.until>now&&active.until<=now+60000;
    // 原生完成提示保持至点击 ×。60 秒只控制合并计数，撤权或会话被移出快照时清除。
    var alert=model.native&&active&&active.kind==='done'?
        (completionAction(active,view)?active:null):(merging?active:null);
    var scope=shortKey(String(s.project||'*').trim().toLowerCase());
    if(alert&&(alert.kind==='done'?(s['notify-complete']==='false'||!completion||alert.scope!==scope):
        !levels[alert.key]||levels[alert.key]!==prior.levels[alert.key]))alert=null;
    if(completion&&completion.count){
        var previous=merging&&active.kind==='done'&&!active.read&&active.scope===scope?active:null;
        var n=completion.count+(previous?previous.count:0);
        var target=completion.latest;
        if(alert&&alert.kind==='done'&&alert.completedAt>target.at)target={id:alert.target,at:alert.completedAt};
        alert={kind:'done',scope:scope,count:n,text:n>1?n+' 项已完成':'任务已完成',until:now+60000};
        if(model.native){alert.target=target.id;alert.completedAt=target.at;}
    }else if(dismiss)alert=null;
    if(alert&&alert.kind==='done'){
        // 保留上次已展示的档位，下次按当时的有效读数重新判断，避免补发过期预警。
        warnings.forEach(function(w){
            if(!w.quota)return;
            if(prior.levels&&prior.levels[w.key])levels[w.key]=prior.levels[w.key];
            else delete levels[w.key];
        });
    }else if(warnings.length){
        alert={kind:'warning',key:warnings[0].key,text:warnings[0].text,until:now+60000};
    }
    return {levels:levels,active:alert};
}
// 常驻区和助手页共用同一枚图标。红点下的深色圈将它与白色轮廓分开。
function completionIcon(x,y,unread) {
    var nodes=[{circle:[x,y,11.5],fill:'#17191D'},
        {group:[{path:CODEX_LOGO_PATH,fill:'#FFFFFF'}],scale:0.82,translate:[x,y]}];
    if(unread)nodes.push({circle:[x+8.5,y-8,4.2],fill:'#17191D'},
        {id:'codex-unread',circle:[x+8.5,y-8,3.1],fill:'#FF3B30'});
    return nodes;
}
function brandedPin(alert,model) {
    if(model.native&&alert.kind==='done')return {canvas:{width:28,height:26,nodes:completionIcon(13,13,true)}};
    var a=readAppearance(model.settings),warning=alert.kind==='warning',color=warning?a.warning||'#F0AC83':a.success;
    var width=warning?150:Math.max(124,a.pinWidth);
    var nodes=[{circle:[11,11,10],fill:color,opacity:0.19},{group:[{path:CODEX_LOGO_PATH,fill:color}],scale:0.65,translate:[11,11]}];
    var label=textNode((warning?'':'Codex ')+alert.text,27,15,Math.min(11,a.pinSize),color,width-28);
    label.weight=600;nodes.push(label);
    return {canvas:{width:width,nodes:nodes}};
}
function renderModule(model) {
    var now=model.now,snapshot=model.snapshot,warning=model.warning,tasks=model.tasks||[],all=model.allTasks||tasks,pin=model.pin,a=readAppearance(model.settings),offline=Boolean(warning),nodes=[];
    var p=a.padding,width=387-2*p,right=387-p,header=Math.max(44,a.titleSize+18),running=offline?0:all.filter(function(t){return isRunning(t,now);}).length,completed=all.filter(function(t){return t.status==='completed';}).length;
    var waiting=all.filter(function(t){return t.status==='waiting';}).length;
    var top=offline?(snapshot?'来源离线 · 缓存数据':'等待连接'):waiting?waiting+' 待审批 · '+running+' 运行中':running+' 运行中 · '+completed+' 已完成';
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
        return styleOutput({status:{state:model.unconfigured?'idle':'offline',label:model.unconfigured?'待授权':'数据源离线',summary:top,note:'双击 CodexBridge.exe，选择登录自启，再授权预填地址。'},canvas:{height:Math.min(a.panelHeight,Math.max(160,header+114)),nodes:nodes},pinned:pinOutput(0,pin,true,model.title,model.now,a)},a);
    }
var y0=header-3,pages=model.pages||1,index=model.taskPage||0;
    var jump=completionAction(model.alert,snapshot);
    uiButton(nodes,'账号','accounts',p,y0,44,23,false,'切换岛仔共享的 Codex 额度账号');
    if(!model.native){
        var sum=model.stats&&model.stats.day.total;
        uiButton(nodes,sum?'今日 '+formatTokens(sum)+' ›':'用量统计 ›','stats-day',p+50,y0,104,23,false,'查看日、周、月趋势和项目排行');
    }else if(jump){
        var hint=(model.alertCaption||model.alert.text)+' · '+(model.alert.count>1?'打开最近完成的会话':'打开对应的会话');
        nodes.push({rect:[p+50,y0-2,32,28],r:12,fill:'#00000000',hit:{action:jump},hover:{hint:hint,fill:'#88888822'}});
        nodes=nodes.concat(completionIcon(p+65,y0+12,!model.alert.read));
        nodes.push({rect:[p+84,y0-2,26,28],r:7,fill:'#00000000',hit:{action:'dismiss-alert'},hover:{hint:'关闭完成提醒',fill:'#88888826'}});
        var dismiss=textNode('×',p+97,y0+17,16,'$muted',20);dismiss.align='center';nodes.push(dismiss);
    }else{
        nodes.push(textNode('原生任务',p+54,y0+16,11,'$muted',78));
    }
    if(pages>1){
        uiButton(nodes,'‹',index>0?'tasks-prev':null,right-109,y0,29,23,false,'上一页');
        var pageNumber=textNode((index+1)+' / '+pages,right-54,y0+16,11,'$muted',46);pageNumber.align='center';nodes.push(pageNumber);
        uiButton(nodes,'›',index+1<pages?'tasks-next':null,right-29,y0,29,23,false,'下一页');
    }else{
        var accountLabel=textNode(snapshot.quotaLabel||'桥接额度',right-3,y0+16,10,'$muted',width-163);accountLabel.align='right';nodes.push(accountLabel);
    }
    header+=27;
    if(model.alert&&!jump){
        var color=model.alert.kind==='done'?a.success:'#F0AC83';
        nodes.push({rect:[p,header,width,28],r:8,fill:color,opacity:0.11});
        nodes.push({group:[{path:CODEX_LOGO_PATH,fill:color}],scale:0.73,translate:[p+16,header+14]});
        nodes.push(textNode(model.alertCaption||'Codex · '+model.alert.text,p+33,header+18,12,color,width-68));
        nodes.push({rect:[right-30,header,30,28],r:7,fill:'#00000000',hit:{action:'dismiss-alert'},hover:{hint:'关闭提示',fill:'#88888826'}});
        var close=textNode('×',right-15,header+19,16,'$muted',20);close.align='center';nodes.push(close);
        header+=34;
    }
    var content=[],windows=snapshot.windows||[],showFooter=warning||snapshot.error||a.update||snapshot.nativeQuota;
    var footerH=showFooter?a.detail+15:10;
    var rowH=taskRowHeight(a);
    var quotaGeometry=quotaLayout(windows,a,width,model),quotaHeight=quotaGeometry.height;
    var available=a.panelHeight-header-quotaHeight-a.gap-footerH;
    // 普通布局让额度保持可见；纵排额度过高时，内容区整体滚动。
    var wholeScroll=available<Math.min(rowH,64),taskViewport=tasks.length?(wholeScroll?rowH*tasks.length:Math.min(rowH*tasks.length,available)):44;
    var y=header,items=tasks.map(function(t){var info=taskState(t,now,offline);return {label:taskDisplayName(t),detail:clean(info.text+' · '+taskElapsed(t,now,offline)+(t.native?'':' · '+usageSummary(t.turnUsage,t.usage).detail),80),state:info.state};});
    function taskBlock(){
        if(!tasks.length){content.push(textNode('暂无运行任务',p+6,y+26,a.size,'$muted',width-12));y+=44;return;}
        var start=y,list=[];
        tasks.forEach(function(t){
            if(a.card)list.push({rect:[p,y,width,rowH-a.gap],r:a.radius,fill:'$card'});
            list=list.concat(taskRowNodes(t,p,y,width,rowH,model,a));y+=rowH;
        });
        var group={id:'task-list',group:list,clip:[p,start,width,taskViewport]};if(rowH*tasks.length>taskViewport)group.scroll={axis:'y',content:rowH*tasks.length};content.push(group);y=start+taskViewport;
    }
    var metrics=[];
    function quotaBlock(){
        if(!windows.length){content.push(textNode(snapshot.quotaLabel||'剩余额度未知 · 等待 Codex 上报',p+6,y+25,a.detail+2,'$muted',width-12));y+=44;return;}
        var count=quotaGeometry.columns,tileW=(quotaGeometry.tileArea-a.gap*(count-1))/count,start=y;
        windows.forEach(function(w,index){var tile=quotaTile(w,index,count,p+(index%count)*(tileW+a.gap),start+Math.floor(index/count)*(quotaGeometry.tileHeight+a.gap),tileW,snapshot,model,a,quotaGeometry.tileHeight);content=content.concat(tile.nodes);metrics.push({label:clean(tile.label,28),value:clean(tile.value,32)});});
        if(quotaGeometry.calendar){var cal=calendarNodes(quotaGeometry.calendar,right-quotaGeometry.calendarWidth,start,quotaGeometry.calendarWidth,a);content=content.concat(cal.nodes);}
        y+=quotaHeight;
    }
    if(a.quotaFirst){quotaBlock();y+=a.gap;taskBlock();}else{taskBlock();y+=a.gap;quotaBlock();}
    var sourceLabel=windows.length?(snapshot.quotaLabel||'额度')+' · '+timeText(snapshot.quotaAt/1000,model.offset)+' 采样 · ':'';
    var footer=warning||snapshot.error||(sourceLabel+(model.native?'任务随 Hooks 更新':'任务可见时每 5 秒刷新'));
    if(showFooter){content.push(textNode(footer,p+6,y+a.detail+8,a.detail,'$muted',width-12));y+=footerH;}else y+=10;
    var height=Math.max(150,Math.min(a.panelHeight,y));
    if(y>a.panelHeight){nodes.push({id:'page-content',group:content,clip:[0,header,387,a.panelHeight-header],scroll:{axis:'y',content:y-header}});}else nodes=nodes.concat(content);
    var output={status:{state:offline?'offline':waiting?'paused':running?'running':completed?'succeeded':'idle',
        label:offline?'数据源离线':waiting?'等待审批':running?'任务运行中':completed?'近期任务已完成':'暂无运行任务',
        summary:top,metrics:metrics,items:items,note:clean(footer,120),observed_at:Math.floor(snapshot.observedAt/1000)},
        canvas:{height:height,nodes:nodes,binds:model.binds||{}},pinned:pinOutput(running,pin,offline,model.title,model.now,a)};
    if(waiting&&!offline)output.pinned=brandedPin({kind:'warning',text:'Codex '+waiting+' 项待审批'},model);
    if(warning||snapshot.error)output.status.alert=clean(warning||snapshot.error,120);
    return styleOutput(output,a);
}
function launchControl(nodes,app,y,a) {
    var button={rect:[16,y,355,36],r:10,fill:app?a.accent:'$card'};
    if(app)button.hit={action:'start-bridge'};
    nodes.push(button);
    var label=textNode(app?'开启桥接':'请先授权 CodexBridge.exe',193,y+23,13,app?'#121822':'$muted',330);
    label.align='center';label.weight=600;nodes.push(label);
}
// 同一份脚本的无来源清单用于离线入口。官方主模块在回环来源失联时不能绘制画布。
function renderStarter(input,settings,now,offset) {
    var a=readAppearance(settings),native=nativeQuota(input,settings,now),app=bridgeApp(input);
    var nodes=[],metrics=[],binds={},windows=native.windows||[],y=51;
    nodes.push(textNode('Codex 助手',16,29,18,'$text',150));
    uiButton(nodes,'账号','accounts',301,7,69,27);
    nodes.push(textNode(input.codexTasks?'等待 Codex Hooks 上报，请在 Codex 确认信任后开始任务':'原生模式 · 在插件设置授权读取 Codex 任务状态',16,47,11,'$muted',355));
    y=58;
    if(windows.length){
        var width=(355-(windows.length-1)*10)/windows.length;
        windows.forEach(function(w,i){
            var tile=quotaTile(w,i,windows.length,16+i*(width+10),y,width,
                {quotaAt:native.at,nativeQuota:true,quotaStale:native.stale},{now:now,offset:offset,binds:binds},a,124);
            nodes=nodes.concat(tile.nodes);metrics.push({label:tile.label,value:tile.value});
        });
        y+=143;
    }
    nodes.push(textNode(native.hint,16,y,12,'$muted',355));y+=15;
    launchControl(nodes,app,y,a);y+=58;
    nodes.push(textNode(app?'启动后回到「Codex 任务监控」查看任务':'插件设置 → 本机应用授权 → 添加应用',16,y,12,'$text',355));
    nodes.push(textNode(app?'首次启动可选择登录自启':'选择 bridge 文件夹里的 CodexBridge.exe',16,y+22,11,'$muted',355));
    return styleOutput({status:{state:'idle',label:'Codex 助手',summary:native.hint,metrics:metrics},
        canvas:{height:y+40,nodes:nodes,binds:binds}},a);
}
function renderBridgeHelp(model,pinned) {
    var a=readAppearance(model.settings),nodes=[],ready=Boolean(model.snapshot)&&!model.warning;
    function line(text,y,size,color){nodes.push(textNode(text,16,y,size||12,color||'$text',355));}
    function button(text,x,y,width,hit){nodes.push({rect:[x,y,width,30],r:7,fill:'$card',hit:hit,hover:{fill:'$track'}});var t=textNode(text,x+width/2,y+20,11,a.accent,width-12);t.align='center';nodes.push(t);}
    line('连接与授权',26,18);button('返回',318,6,53,{action:'bridge-back'});
    var state=model.native?'原生任务 · 桥接仅供增强版使用':ready?'已连接 · '+(model.snapshot.bridgeVersion?'桥接 '+model.snapshot.bridgeVersion:'旧版桥接，建议更新'):'等待连接';
    line(state,59,13,ready?a.success:a.accent);
    line('插件设置 → 本机应用授权 → 添加应用',86,12);
    line('选择配套的 bridge 文件夹中的 CodexBridge.exe',106,11,'$muted');
    launchControl(nodes,model.app,120,a);
    line('失联时从「Codex 助手」或双击 EXE 启动。',178,11,'$muted');
    line('授权数据源 · 默认地址已预填',209,13);
    line('http://127.0.0.1:17863/codex',235,12,a.accent);
    button('复制地址',282,213,88,{copy:'http://127.0.0.1:17863/codex'});
    line('额度来源',270,13);
    line(model.snapshot&&model.snapshot.quotaLabel||'等待上报',292,12,a.accent);
    line('在「AI 额度读取权限」共享 Codex 快照。',315,11,'$muted');
    line('桥接仅监听本机，同机程序也能读取会话标识和用量。',338,11,'$muted');
    return styleOutput({status:{state:'idle',label:'连接与授权',summary:state,note:'仅在点击后请求岛仔启动已授权的应用。'},canvas:{height:356,nodes:nodes},pinned:pinned},a);
}
function refresh(input) {
    return renderPlugin(input,false);
}
function renderPlugin(input,isAction) {
    input=input||{};
    var source=input.source||{},now=num(input.now)?input.now:Date.now();
    var offset=input.tz&&num(input.tz.offset_minutes)?input.tz.offset_minutes:480;
    var native=!input.source&&(input.codexTasks||Array.isArray(input.localApps)&&Array.isArray(input.quotaAccounts))?true:false;
    var old=input.storage&&input.storage.version===1?input.storage:{};
    var s=Object.assign({},input.settings||{}),id=input.action&&input.action.id||'';
    var accounts=pickAccount(input,s,old,id);
    if(accounts.stored){
        s['quota-account']=accounts.alias;
        s['quota-source']='native';
    }
    if(native)s['quota-source']='native';
    var title=clean(s.title||'Codex',24),snapshot=null,feed=null,warning='',unconfigured=false;
    if(native){
        if(input.codexTasks&&input.codexTasks.connected)snapshot=nativeSnapshot(input.codexTasks,old.snapshot,now);
    }else if(source.status==='ready') {
        try {
            var data=JSON.parse(source.text);
            if(data.schema!==1||!Array.isArray(data.tasks)||!Array.isArray(data.windows)||!num(data.observedAt)) throw new Error('格式');
            if(data.tasks.length>32||data.windows.length>3||Math.abs(now-data.observedAt)>300000) throw new Error('时效');
            snapshot={observedAt:data.observedAt,quotaAt:data.quotaAt,error:clean(data.error,80),
                tasks:uniqueTasks(data.tasks.map(function(t){return {id:clean(t.id,64),project:clean(t.project,32),status:clean(t.status,20),updatedAt:t.updatedAt,completedAt:t.completedAt,startedAt:tokenNumber(t.startedAt),done:t.done,total:t.total,usage:normalizeTokenUsage(t.usage),turnUsage:normalizeTokenUsage(t.turnUsage),usageAt:tokenNumber(t.usageAt)};})),
                windows:data.windows.map(function(w){return {label:clean(w.label,20),remainingPct:w.remainingPct,resetAt:w.resetAt};})};
            snapshot.bridgeVersion=clean(data.bridgeVersion,16);
            if(typeof data.completionEpoch==='string'&&data.completionEpoch&&num(data.completionCursor)&&
                data.completionCursor>=0&&Math.floor(data.completionCursor)===data.completionCursor&&Array.isArray(data.completions)){
                snapshot.completionEpoch=clean(data.completionEpoch,64);
                snapshot.completionCursor=data.completionCursor;
                feed={epoch:snapshot.completionEpoch,cursor:snapshot.completionCursor,events:data.completions.slice(-32)};
            }
        } catch(_){snapshot=null;warning='数据无效或已过期，请检查本机采集';}
    }else{
        unconfigured=source.status==='unconfigured'||!source.status;
        warning=unconfigured?'请授权数据源':'桥接离线，点右上角「桥接」查看一键配置';
    }
    if(!native&&!unconfigured&&!snapshot&&old.snapshot&&Array.isArray(old.snapshot.tasks)&&Array.isArray(old.snapshot.windows))snapshot=old.snapshot;
    if(snapshot)stampTasks(snapshot,old.snapshot,now);

    var colorState=colorActions(input,old,s),styleState=styleActions(input,old,s);
    var settings=Object.assign({},s,styleState.saved,{__colors:colorState.colors});
    var page=old.page||'home',pin=old.pin===true;
    if(id==='pin')pin=!pin;
    if(id==='edit-style'||styleState.toggle&&!old.styleEditorToggle)colorState.editor=null;
    else if(id==='edit-colors'||colorState.toggle&&!old.colorEditorToggle)styleState.editor=null;
    else if(styleState.editor)colorState.editor=null;
    if(styleState.editor||colorState.editor||id==='bridge-back'||id.indexOf('account-')===0)page='home';
    if(/^(home|bridge-help|accounts|stats-(day|week|month)|detail-[a-z0-9-]+)$/.test(id))page=id;
    if(native&&page.indexOf('stats-')===0||!snapshot&&page.indexOf('detail-')===0)page='home';
    var delta=Math.min(12,Math.max(0,(old.monthDelta||0)+(id==='month-next'?1:id==='month-prev'?-1:0)));
    if(id==='month-now')delta=0;
    var filter=String(s.project||'').trim().toLowerCase();if(filter==='*'||native)filter='';
    var all=snapshot?snapshot.tasks.filter(function(t){return !filter||t.project.toLowerCase().indexOf(filter)>=0;}):[];
    var keep=Number(s['keep-done']);if(!isFinite(keep)||s['keep-done']===undefined)keep=5;keep=Math.max(0,Math.min(60,keep))*60000;
    var visible=all.filter(function(t){return t.status!=='completed'||(keep>0&&now-(num(t.completedAt)?t.completedAt:t.updatedAt)<=keep);});
    function rank(t){return t.status==='waiting'?0:isRunning(t,now)?1:t.status==='interrupted'?2:t.status==='completed'?3:4;}
    visible.sort(function(a,b){return rank(a)-rank(b)||b.updatedAt-a.updatedAt;});
    var count=Math.max(1,Math.min(5,Math.floor(Number(s['max-tasks']))||3)),pages=Math.max(1,Math.ceil(visible.length/count));
    var index=Math.max(0,Math.min(pages-1,(old.taskPage||0)+(id==='tasks-next'?1:id==='tasks-prev'?-1:0)));
    var rows=visible.slice(index*count,(index+1)*count);
    var view=snapshot?quotaView(snapshot,input,s,now):null;
    if(view&&/^日志读取受限或起点缺失/.test(view.error)&&!rows.some(function(t){return !t.turnUsage||!num(t.turnUsage.totalTokens);}))view.error='';
    var stats=native?null:collectStats(old.stats,warning?null:snapshot,now,offset);
    var model={now:now,offset:offset,title:title,snapshot:view,warning:warning,unconfigured:unconfigured,app:bridgeApp(input),
        tasks:rows,allTasks:visible,pin:pin,settings:settings,monthDelta:delta,taskPage:index,pages:pages,native:native,stats:stats,binds:{}};
    var completion=snapshot?completionNotice(old,snapshot,all,s,now,warning,feed):null;
    if(native&&!snapshot)model.snapshot=quotaView({windows:[]},input,s,now);
    var alerts=alertsFor(model,old,accounts.key,completion,id==='dismiss-alert');
    // 只标记用户实际点到的那一次完成。点击与后一轮完成交错时保留新红点。
    var jump=completionAction(alerts.active,snapshot),prior=old.alerts&&old.alerts.active;
    var openDone=isAction&&jump&&id===jump&&prior&&!completion.count&&prior.target===alerts.active.target&&
        prior.completedAt===alerts.active.completedAt&&id===completionAction(prior,old.snapshot);
    if(openDone)alerts.active=Object.assign({},alerts.active,{read:true});
    model.alert=alerts.active;
    // 胶囊只显示当前状态。上轮记录在展开页单独保留，不能把跳转动作绑到正在运行的胶囊上。
    var target=completionTarget(model.alert,snapshot);
    var busy=visible.some(function(t){return t.status==='waiting'||isRunning(t,now);});
    var showDonePin=model.alert&&model.alert.kind==='done'&&!model.alert.read&&!busy&&!warning&&(!native||target&&target.status==='completed');
    if(model.alert&&model.alert.kind==='done'&&!showDonePin){
        if(target&&target.status!=='completed')model.alertCaption='上轮完成于 '+timeText(target.completedAt/1000,offset).slice(-5);
        else if(target&&model.alert.count===1)model.alertCaption=target.project+' 已完成';
        else model.alertCaption='最近完成 '+model.alert.count+' 项';
    }
    var output=native&&!snapshot?renderStarter(input,s,now,offset):renderModule(model);
    var pinned=output.pinned;
    if(page==='bridge-help')output=renderBridgeHelp(model,pinned);
    if(page==='accounts')output=accountPage(model,accounts,pinned);
    if(page.indexOf('stats-')===0&&stats)output=renderStats(model,stats,page.slice(6),pinned);
    if(page.indexOf('detail-')===0){
        var matches=all.filter(function(t){return t.key===page.slice(7);});
        if(matches.length===1)output=renderTaskDetail(model,matches[0],pinned);
        else page='home';
    }
    if(styleState.editor&&snapshot)output=renderStyleEditor(styleState.editor,model);
    if(colorState.editor&&snapshot){var colorView=renderColorEditor(colorState.editor);output.status=colorView.status;output.canvas=colorView.canvas;}
    if(showDonePin||alerts.active&&alerts.active.kind==='warning')output.pinned=brandedPin(alerts.active,model);
    else if(!output.pinned&&pinned)output.pinned=pinned;
    if(openDone)output.openCodexTask={id:alerts.active.target};
    // 主插件保留旧版 notice 声明以兼容原位升级。仅助手可在开启额外弹窗后提交通知。
    // 原版负责 60 秒限频，弹窗关闭后仍可通过下方的常驻入口打开会话。
    if(jump&&completion&&completion.count&&s['completion-popup']==='true'){
        var finished=completion.latest;
        var caption=completion.count===1?'任务已完成':completion.count+' 项任务已完成';
        var tip=showDonePin&&input.supports_pinned_primary===true?'收起通知后，点击岛上的 ChatGPT 图标，回到最近完成的会话。':
            '打开「Codex 助手」，点击账号旁的 ChatGPT 图标，回到最近完成的会话。';
        output.notice={id:'done-'+finished.at+'-'+shortKey(finished.id),icon:'flag',title:caption,
            body:timeText(finished.at/1000,offset)+' · '+caption+'\n\n'+tip};
    }
    if(showDonePin&&jump&&input.supports_pinned_primary===true){
        // 原版胶囊只支持整块主点击，且必须与本次状态页动作同名。
        var label='回到会话';
        output.status.actions=(output.status.actions||[]).concat([{id:jump,label:label}]);
        output.pinned.primary={action:jump,label:label};
    }
    output.storage={version:1,pin:pin,customColors:colorState.colors,colorEditor:colorState.editor,colorEditorToggle:colorState.toggle,
        customStyle:styleState.saved,styleEditor:styleState.editor,styleEditorToggle:styleState.toggle,page:page,monthDelta:delta,taskPage:index,alerts:alerts};
    if(accounts.stored)output.storage.account=accounts.stored;
    if(stats)output.storage.stats=stats;
    if(snapshot){
        output.storage.snapshot=snapshot;
        output.storage.completionSeen=completion.completionSeen;
    }
    return output;
}
function action(input) {
    var output=renderPlugin(input,true),id=input.action&&input.action.id||'';
    if(id==='start-bridge'){
        var app=bridgeApp(input);
        if(app)output.launchApp=app;
    }
    // 宿主会再次核对当前授权和快照。撤权、过期、键冲突时不发起跳转。
    var snapshot=output.storage.snapshot;
    if(id.indexOf('open-')===0&&snapshot&&snapshot.native&&input.storage&&input.storage.page==='detail-'+id.slice(5)){
        var matches=snapshot.tasks.filter(function(t){return t.key===id.slice(5)&&t.canOpen;});
        if(matches.length===1)output.openCodexTask={id:matches[0].id};
    }
    return output;
}

// Node 分支与 QuickJS 隔离。只有带 --bridge 的 Node 进程会启动服务。
function startBridge() {
    var fs = require("node:fs"), path = require("node:path"), os = require("node:os"), http = require("node:http");
    var args = process.argv.slice(2);
    function option(name, fallback) { var i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; }
    var root = path.resolve(option("--home", process.env.CODEX_HOME || path.join(os.homedir(), ".codex")));
    var port = Number(option("--port", "17863"));
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("端口必须在1024至65535之间");
    var limits={fileBytes:2*1024*1024,scanBytes:8*1024*1024,lineBytes:64*1024,files:32,directoryEntries:4096};
    var cache = new Map(), result, lastScan, bridgeVersion = '1.12.0';
    var sessionRoot=path.join(root,'sessions'),resumed=new Map();
    // 日志目录按会话创建日分组。旧会话只追踪文件监听器报告的新活动，不遍历历史目录。
    function trackResumed(file) {
        var m=/^(\d{4})[\\/](\d{2})[\\/](\d{2})[\\/](rollout-[a-zA-Z0-9_-]+\.jsonl)$/.exec(String(file));
        if(!m)return;
        var now=Date.now(),date=m[1]+'-'+m[2]+'-'+m[3];
        if(date>=new Date(now-7*86400000).toISOString().slice(0,10))return;
        var full=path.join(sessionRoot,m[1],m[2],m[3],m[4]);
        resumed.delete(full);
        resumed.set(full,now);
        if(resumed.size>limits.files)resumed.delete(resumed.keys().next().value);
    }
    var boot = Date.now(), completionEpoch = boot + '-' + process.pid, completionCursor = 0;
    var completions = [], recentCompletions = new Set(), latestCompletion = new Map();
    function rememberCompletion(r, at, incremental) {
        var key = r.id + ':' + at, latest = latestCompletion.get(r.id) || 0;
        // 重读文件时忽略旧历史。连续增量以实际读到的顺序为准，允许日志延迟落盘。
        if (recentCompletions.has(key) || (!incremental && (at <= latest || (result && at <= boot)))) return;
        recentCompletions.add(key);
        if (recentCompletions.size > 512) recentCompletions.delete(recentCompletions.values().next().value);
        latestCompletion.delete(r.id);
        latestCompletion.set(r.id, Math.max(at, latest));
        if (latestCompletion.size > 128) latestCompletion.delete(latestCompletion.keys().next().value);
        completions.push({id:r.id, project:r.project, at:at});
        if (completions.length > 32) completions.shift();
        completionCursor++;
    }
    function invalidate(r) {
        r.historyComplete=false;r.turnBaseline=null;r.turnUsage=null;r.usage=null;r.turnStartedAt=null;
        r.turnOpen=true;r.status='unknown';r.done=0;r.total=0;delete r.completedAt;
    }
    function parseFile(file, stat, budget) {
        var prev = cache.get(file);
        var sameFile=prev&&prev.ino===stat.ino&&prev.dev===stat.dev;
        if (sameFile && prev.size === stat.size && prev.mtime === stat.mtimeMs) return prev;
        var incremental = sameFile && prev.size>=0 && stat.size > prev.size;
        var allowance=Math.min(limits.fileBytes,limits.scanBytes-budget.bytesRead);
        // 文件修改时间用于挑选日志和识别变动，复制旧日志不能让已停滞的任务变为活跃。
        function fresh(){return {id:path.basename(file,'.jsonl').slice(-36),project:'Codex',status:'unknown',updatedAt:0,done:0,total:0,historyComplete:true};}
        var r=incremental?JSON.parse(JSON.stringify(prev)):fresh();
        if(allowance===0){
            invalidate(r);r.size=incremental?prev.size:-1;r.mtime=incremental?prev.mtime:0;
            r.ino=stat.ino;r.dev=stat.dev;cache.set(file,r);budget.deferredFiles++;return r;
        }
        var position=incremental?prev.size:0,skipLine=incremental&&prev.skipLine===true;
        var carry=incremental?Buffer.from(prev.pendingBytes||'','base64'):Buffer.alloc(0);
        if(stat.size-position>allowance){
            invalidate(r);position=stat.size-allowance;skipLine=true;carry=Buffer.alloc(0);budget.truncatedFiles++;
        }
        function consume(e) {
            var p = e.payload || {}, at = Date.parse(e.timestamp); if (!isFinite(at)) return;
            if(e.type==='session_meta'){r.id=clean(p.id||r.id,64);r.project=clean(path.basename(p.cwd||'Codex'),32);}
            if (e.type === "turn_context" && p.cwd) r.project = clean(path.basename(p.cwd), 32);
            if (e.type === "event_msg") {
                recordTokenEvent(r,p,at);
                if (p.type === "task_started" || p.type === "turn_started" || p.type === "user_message") { r.status = "running"; r.total = 0; r.done = 0; }
                if (p.type === "task_complete" || p.type === "turn_complete") {
                    r.status = "completed"; r.completedAt = at;
                    rememberCompletion(r, at, incremental);
                }
                if (p.type === "turn_aborted") r.status = "interrupted";
                if (p.type === "token_count" && p.rate_limits && (!p.rate_limits.limit_id || p.rate_limits.limit_id === "codex")) {
                    var windows = [p.rate_limits.primary, p.rate_limits.secondary].flatMap(function (w, i) {
                        if (!w || !num(w.used_percent) || w.used_percent < 0 || w.used_percent > 100) return [];
                        var m = w.window_minutes;
                        var label = num(m) && m > 0 ? (m % 1440 === 0 ? m / 1440 + "天" : m % 60 === 0 ? m / 60 + "小时" : m + "分钟") : (i ? "周期二" : "周期一");
                        return [{ label: label, remainingPct: 100 - w.used_percent, resetAt: num(w.resets_at) ? w.resets_at : null }];
                    });
                    if (windows.length && (!num(r.quotaAt) || at >= r.quotaAt)) {
                        r.windows = windows; r.quotaAt = at;
                    }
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
        var budget={bytesRead:0,maxFileBytes:0,filesRead:0,truncatedFiles:0,deferredFiles:0,entriesExamined:0,resumedFiles:0};
        resumed.forEach(function(changed,file){
            if(now-changed>3600000){resumed.delete(file);return;}
            budget.entriesExamined++;
            try{
                var dir=sessionRoot,parts=path.relative(sessionRoot,file).split(path.sep);
                for(var j=0;j<3;j++){
                    dir=path.join(dir,parts[j]);
                    var folderStat=fs.lstatSync(dir);
                    if(!folderStat.isDirectory()||folderStat.isSymbolicLink()){resumed.delete(file);return;}
                }
                var stat=fs.lstatSync(file);
                if(!stat.isFile()||stat.isSymbolicLink()||stat.mtimeMs<changed-60000){resumed.delete(file);return;}
                files.push({file:file,stat:stat});budget.resumedFiles++;
            }catch(_){resumed.delete(file);}
        });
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
        lastScan=budget;
        var keep = new Set(selected.map(function (f) { return f.file; }));
        cache.forEach(function (_, key) { if (!keep.has(key)) cache.delete(key); });
        var quota = records.filter(function (r) { return r.windows && r.windows.length; }).sort(function (a, b) { return b.quotaAt - a.quotaAt; })[0];
        records=uniqueTasks(records);
        if(!error && records.some(function(r){return r.historyComplete===false && (!r.turnBaseline || !num(r.turnBaseline.totalTokens));}))
            error='日志读取受限或起点缺失，部分本轮用量未知';
        records.sort(function (a, b) { return ((b.status === "running") - (a.status === "running")) || b.updatedAt - a.updatedAt; });
        result = { schema: 1, bridgeVersion: bridgeVersion, observedAt: now, quotaAt: quota ? quota.quotaAt : null, windows: quota ? quota.windows : [], error: error,
            completionEpoch: completionEpoch, completionCursor: completionCursor, completions: completions,
            tasks: records.map(function (r) { return { id: r.id, project: r.project, status: r.status, updatedAt: r.updatedAt, startedAt: r.turnStartedAt || null, completedAt: r.completedAt, done: r.done, total: r.total, usage: r.usage || null, turnUsage: r.turnUsage || null, usageAt: r.usageAt || null }; }) };
    }
    scan();
    // 文件变动触发采集；1秒轮询兜底。请求时再按需检查，避免双重轮询延迟。
    var scanPending=null,lastScanAt=Date.now(),watcher=null;
    function update(){scan();lastScanAt=Date.now();}
    function schedule(){if(!scanPending)scanPending=setTimeout(function(){scanPending=null;update();},100);}
    try{
        watcher=fs.watch(sessionRoot,{recursive:true},function(event,file){
            if(file&&!String(file).endsWith('.jsonl'))return;
            if(file)trackResumed(file);
            schedule();
        });
        watcher.on('error',function(){if(watcher){watcher.close();watcher=null;}});
    }catch(_){}
    var timer = setInterval(update, 1000);
    var server = http.createServer(function (req, res) {
        // 禁止网页跨域读取；固定Host防止DNS rebinding。不开放任何写接口。
        if (req.headers.origin || req.headers.host !== "127.0.0.1:" + port) { res.writeHead(403); res.end(); return; }
        if(req.method==='GET'&&req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({service:'daozai-codex-bridge',version:bridgeVersion,limits:limits,scan:lastScan,endpoint:'http://127.0.0.1:'+port+'/codex',pid:process.pid,scanIntervalMs:1000}));return;}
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
