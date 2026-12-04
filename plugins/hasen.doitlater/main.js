// 先记后办 · Daozai SDK v1 (verified on v0.6.74).
// Runtime: main.js/plugin.json/cover.png and the supplied settings.svg. Host owns the top clock,
// native input, live countdown, wheel scrolling, storage and notice dismissal.
// Native Pomodoro exposes focus.finished only, no start/pause/reset control API.
var APP='hasen.doitlater',TYPES=['task','reminder','idea'];
var LABELS={task:'小事',reminder:'提醒',idea:'灵感'};
var DESCRIPTION='做事情经常有杂念出来？记下来留到后面集中处理，既不会错过当前正事，也不会忘了临时的想法。';
var C={bg:'#000000',ink:'#FFFFFF',muted:'#B2B2BA',dim:'#8E8E99',line:'#303034',card:'#161618',button:'#28282B',accent:'#F23046',primary:'#B92437',note:'#30D158',noteButton:'#185E2E',soft:'#102818',mainSoft:'#2D1016',blue:'#3EACF8',blueButton:'#155A85',amber:'#FFC43D'};
function number(v,d,min,max){return typeof v==='number'&&isFinite(v)?Math.max(min,Math.min(max,v)):d;}
// Most stored records are already normalized BMP text. Avoid allocating a
// character array for every record on every refresh; only scan surrogate pairs
// when UTF-16 length cannot prove the code-point bound.
var ENTRY_ID=/^n[1-9][0-9]{0,11}$/;
var TEXT_CONTROL=/[\x00-\x1F\x7F]/,TEXT_SINGLE=/[\x00-\x1F\x7F]/g,TEXT_MULTI=/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,TEXT_CR=/\r\n?/g,TEXT_HIGH=/[\uD800-\uDBFF]/;
function prefix(s,max){if(s.length<=max)return s;if(!TEXT_HIGH.test(s))return s.slice(0,max);var end=0,count=0;while(end<s.length&&count<max){var c=s.charCodeAt(end++);if(c>=55296&&c<=56319&&end<s.length){var next=s.charCodeAt(end);if(next>=56320&&next<=57343)end++;}count++;}return s.slice(0,end);}
function text(v,max,multi){var s=String(v==null?'':v);if(TEXT_CONTROL.test(s))s=s.replace(TEXT_CR,'\n').replace(multi?TEXT_MULTI:TEXT_SINGLE,' ');return prefix(s.trim(),max||80);}
function block(v,max){var s=String(v==null?'':v);if(TEXT_CONTROL.test(s))s=s.replace(TEXT_CR,'\n').replace(TEXT_MULTI,' ');return prefix(s,max||200);}
function nowAt(i){return number(i.now,Date.now(),1000,253402200000000);}
function secs(i,key,fallback,max){var n=Number(i.settings&&i.settings[key]);return isFinite(n)&&n>=1?Math.min(max,Math.floor(n))*60:fallback*60;}
function hostDurations(i){return {focus:secs(i,'focus_minutes',25,180),side:secs(i,'side_minutes',10,60),rest:secs(i,'rest_minutes',5,60)};}
function durations(i,s){var d=hostDurations(i),prefs=s&&s.durationPrefs;Object.keys(d).forEach(function(k){var p=prefs&&prefs[k];if(p&&p.host===d[k]/60)d[k]=p.minutes*60;});return d;}
function durationLimit(kind){return kind==='focus'?180:60;}
function setDuration(s,i,kind,value){if(['focus','side','rest'].indexOf(kind)<0||!/^\d+$/.test(String(value))||Number(value)<1||Number(value)>durationLimit(kind)){s.toast='请输入1至'+durationLimit(kind)+'的整数分钟';return false;}
 s.durationPrefs=s.durationPrefs||{};s.durationPrefs[kind]={minutes:Number(value),host:hostDurations(i)[kind]/60};s.toast='已保存，从下一轮开始生效';return true;
}
function blankTimer(){return {kind:'focus',status:'idle',taskId:null,duration:0,remaining:0,remainingMs:0,endAtMs:0,deadline:0,sessionId:0,holdSeconds:0,holdUntil:0};}
function initial(){return {app:APP,saveVersion:2,nextId:1,mainTasks:[],notes:[],selectedMain:null,type:'task',pickedId:null,pins:{main:null,task:null,reminder:null,idea:null},ui:{left:'focus',right:'list',leftEditId:null,rightEditId:null,mainStart:0,noteStart:0,mainTrail:[],noteTrail:[],ideaPage:0,paragraph:0,append:false},drafts:{main:'',mainEdit:'',capture:'',edit:'',when:'今天20:00',lead:5},timer:blankTimer(),resumeFocus:null,nextSession:1,notifiedId:0,lastNoticeAt:0,noticeSeq:1,completedRounds:0,undo:null,toast:'',durationPrefs:{}};}
function find(list,id){for(var j=0;j<list.length;j++)if(list[j].id===id)return list[j];return null;}
function present(e){return e&&!e.deletedAt;}
function active(e){return present(e)&&!e.done;}
function pendingMain(s){return orderedMain(s).filter(active);}
function getAny(s,id){return find(s.mainTasks,id)||find(s.notes,id);}
function orderedMain(s){return s.mainTasks.filter(present).sort(function(a,b){return a.id===s.pins.main?-1:b.id===s.pins.main?1:Number(a.done)-Number(b.done)||b.createdAt-a.createdAt;});}
function orderedNotes(s){return s.notes.filter(function(e){return present(e)&&e.type===s.type;}).sort(function(a,b){if(a.id===s.pins[s.type])return -1;if(b.id===s.pins[s.type])return 1;if(a.done!==b.done)return Number(a.done)-Number(b.done);if(s.type==='reminder'&&a.atMs&&b.atMs)return a.atMs-b.atMs;return b.createdAt-a.createdAt;});}
function restoreTimer(raw,now){
 var t=blankTimer();if(!raw||['focus','side','rest'].indexOf(raw.kind)<0||['idle','running','paused','finished'].indexOf(raw.status)<0)return t;
 t.kind=raw.kind;t.status=raw.status;t.taskId=typeof raw.taskId==='string'?raw.taskId:null;t.duration=number(raw.duration,0,0,10800);
 t.remainingMs=number(raw.remainingMs,number(raw.remaining,0,0,10800)*1000,0,10800000);t.remaining=t.remainingMs/1000;
 t.endAtMs=number(raw.endAtMs,number(raw.deadline,0,0,253402299999)*1000,0,253402299999000);t.deadline=t.endAtMs/1000;
 t.sessionId=Math.floor(number(raw.sessionId,0,0,1e12));t.holdSeconds=number(raw.holdSeconds,0,0,10800);t.holdUntil=Math.floor(number(raw.holdUntil,0,0,253402299999));return t;
}
function load(i,now){
 var s=initial(),r=i.storage;if(!r||typeof r!=='object')return s;
 // Keep the former local storage marker readable after importing an old backup.
 if(r.app!==APP&&r.app!=='focus-pocket'){s.legacyDino={highScore:number(r.highScore,number(r.best,0,0,1e12),0,1e12),totalRuns:number(r.totalRuns,number(r.runs,0,0,1e12),0,1e12)};return s;}
 var seen={},nextSeen=1;function entries(items,notes){var out=[];if(Array.isArray(items))items.slice(0,501).forEach(function(e){
  if(!e||!ENTRY_ID.test(String(e.id))||seen[e.id])return;
  var type=notes&&TYPES.indexOf(e.type)>=0?e.type:'task',body=text(e.text,type==='idea'?8000:80,type==='idea');if(!body)return;
  var o={id:e.id,text:body,type:type,done:e.done===true,deletedAt:number(e.deletedAt,0,0,253402299999000),createdAt:number(e.createdAt,0,0,253402299999000)};
  if(notes){o.atMs=number(e.atMs,0,0,253402299999000);o.leadMinutes=number(e.leadMinutes,0,0,10080);o.earlySentAt=number(e.earlySentAt,0,0,253402299999000);o.dueSentAt=number(e.dueSentAt,0,0,253402299999000);if(type==='task'&&(e.savedMs>0||e.savedDuration>0)){o.savedMs=number(e.savedMs,0,0,3600000);o.savedDuration=number(e.savedDuration,0,0,3600);}}
  else{o.savedMs=number(e.savedMs,0,0,10800000);o.savedDuration=number(e.savedDuration,0,0,10800);}
  seen[o.id]=true;nextSeen=Math.max(nextSeen,Number(String(o.id).slice(1))+1);out.push(o);
 });return out;}
 s.mainTasks=entries(r.mainTasks,false);s.notes=entries(r.notes,true);s.nextId=Math.max(Math.floor(number(r.nextId,1,1,999999999999)),nextSeen);
 s.selectedMain=typeof r.selectedMain==='string'?r.selectedMain:null;s.type=TYPES.indexOf(r.type)>=0?r.type:'task';s.pickedId=typeof r.pickedId==='string'?r.pickedId:null;
 if(r.pins)Object.keys(s.pins).forEach(function(k){var e=find(k==='main'?s.mainTasks:s.notes,r.pins[k]);if(present(e)&&(k==='main'||e.type===k))s.pins[k]=e.id;});
 if(r.ui){var u=r.ui;if(['focus','list','new','edit'].indexOf(u.left)>=0)s.ui.left=u.left;if(['list','reminder-time','task-edit','idea-read','idea-edit'].indexOf(u.right)>=0)s.ui.right=u.right;
  s.ui.leftEditId=typeof u.leftEditId==='string'?u.leftEditId:null;s.ui.rightEditId=typeof u.rightEditId==='string'?u.rightEditId:null;
  s.ui.leadCustom=u.leadCustom===true;s.ui.menuId=typeof u.menuId==='string'?u.menuId:null;s.ui.timeMode=u.timeMode==='text'?'text':'wheel';s.ui.listExpanded=u.listExpanded===true;s.ui.dayOffset=Math.floor(number(u.dayOffset,0,0,36500));s.ui.hourHalf=u.hourHalf===0?0:u.hourHalf===1?1:null;
  ['mainStart','noteStart','mainBatch','noteBatch','revealSerial','ideaPage','paragraph'].forEach(function(k){s.ui[k]=Math.floor(number(u[k],0,0,1000));});['mainTrail','noteTrail'].forEach(function(k){s.ui[k]=Array.isArray(u[k])?u[k].slice(-501).map(function(v){return Math.floor(number(v,0,0,1000));}):[];});s.ui.revealId=typeof u.revealId==='string'?u.revealId:null;s.ui.append=u.append===true;s.ui.settingsOpen=u.settingsOpen===true;s.ui.settingsEdit=['focus','side','rest'].indexOf(u.settingsEdit)>=0?u.settingsEdit:null;
 }
 if(r.drafts){['main','mainEdit','capture'].forEach(function(k){s.drafts[k]=text(r.drafts[k],k==='capture'?200:80,k==='capture');});s.drafts.edit=block(r.drafts.edit,200);s.drafts.when=text(r.drafts.when||'今天20:00',80);s.drafts.lead=number(r.drafts.lead,5,0,10080);s.drafts.minutes=text(r.drafts.minutes,3);}
 s.drafts.inbox={task:'',reminder:'',idea:''};TYPES.forEach(function(k){s.drafts.inbox[k]=text(r.drafts&&r.drafts.inbox&&r.drafts.inbox[k],200,true);});if(s.ui.right==='list')s.drafts.inbox[s.type]=s.drafts.capture;
 var host=hostDurations(i);['focus','side','rest'].forEach(function(k){var p=r.durationPrefs&&r.durationPrefs[k];if(p&&p.host===host[k]/60&&Number.isInteger(p.minutes)&&p.minutes>=1&&p.minutes<=durationLimit(k))s.durationPrefs[k]={minutes:p.minutes,host:p.host};});
 s.timer=restoreTimer(r.timer,now);s.nextSession=Math.floor(number(r.nextSession,1,1,1e12));s.notifiedId=Math.floor(number(r.notifiedId,0,0,1e12));s.lastNoticeAt=number(r.lastNoticeAt,0,0,253402299999000);s.noticeSeq=Math.floor(number(r.noticeSeq,1,1,1e12));s.completedRounds=Math.floor(number(r.completedRounds,0,0,1e12));
 if(r.resumeFocus&&active(find(s.mainTasks,r.resumeFocus.taskId))){s.resumeFocus={taskId:r.resumeFocus.taskId,remainingMs:number(r.resumeFocus.remainingMs,number(r.resumeFocus.remaining,0,0,10800)*1000,0,10800000),duration:number(r.resumeFocus.duration,0,0,10800)};s.resumeFocus.remaining=s.resumeFocus.remainingMs/1000;}
 if(r.undo&&getAny(s,r.undo.id))s.undo={id:r.undo.id,group:r.undo.group,pinned:r.undo.pinned===true};
 if(r.legacyDino)s.legacyDino={highScore:number(r.legacyDino.highScore,0,0,1e12),totalRuns:number(r.legacyDino.totalRuns,0,0,1e12)};
 compactDeleted(s);
 if(!active(find(s.mainTasks,s.selectedMain)))s.selectedMain=(pendingMain(s)[0]||{}).id||null;
 var picked=find(s.notes,s.pickedId);if(!active(picked)||picked.type!=='task')s.pickedId=null;
 if(s.timer.status!=='idle'&&s.timer.kind!=='rest'&&!active(find(s.timer.kind==='focus'?s.mainTasks:s.notes,s.timer.taskId)))s.timer=blankTimer();
 if(s.ui.left==='edit'&&!present(find(s.mainTasks,s.ui.leftEditId)))s.ui.left='focus';
 if(s.ui.right!=='list'&&s.ui.right!=='reminder-time'&&!getAny(s,s.ui.rightEditId)&&!((s.ui.right==='idea-edit'||s.ui.right==='task-edit'&&s.type==='reminder')&&!s.ui.rightEditId))rightListView(s);
 return s;
}
function setCompleted(s,e,done,now){e.done=done;var main=!!find(s.mainTasks,e.id);
 if(!done){if(main&&!s.selectedMain)s.selectedMain=e.id;if(e.type==='reminder'){e.earlySentAt=0;e.dueSentAt=0;}return;}
 if(main||e.type==='task')e.savedMs=0;
 if(s.timer.taskId===e.id){if(s.timer.kind==='side')returnMain(s,now);else s.timer=blankTimer();}
 if(s.resumeFocus&&s.resumeFocus.taskId===e.id)s.resumeFocus=null;
 if(s.selectedMain===e.id)s.selectedMain=(pendingMain(s)[0]||{}).id||null;
 if(s.pickedId===e.id)s.pickedId=null;
}
function remainingMs(t,now){return t.status==='running'?Math.max(0,t.endAtMs-now):t.remainingMs;}
function remaining(t,now){return remainingMs(t,now)/1000;}
function syncTimer(t,ms){t.remainingMs=Math.max(0,ms);t.remaining=t.remainingMs/1000;}
function checkpoint(s,now){var t=s.timer,ms=remainingMs(t,now),e=t.taskId&&find(t.kind==='focus'?s.mainTasks:s.notes,t.taskId);if((t.kind==='focus'||t.kind==='side')&&active(e)){e.savedMs=ms;e.savedDuration=t.duration;if(t.kind==='focus')s.resumeFocus={taskId:t.taskId,remainingMs:ms,remaining:ms/1000,duration:t.duration};}}
function begin(s,kind,id,seconds,now,ms){var left=ms==null?seconds*1000:ms;s.timer={kind:kind,status:'running',taskId:id||null,duration:seconds,remainingMs:left,remaining:left/1000,endAtMs:now+left,deadline:(now+left)/1000,sessionId:s.nextSession++,holdSeconds:Math.ceil(left/1000),holdUntil:Math.floor(now/1000)+1};s.ui.left='focus';}
function pause(s,now){if(s.timer.status==='running'){syncTimer(s.timer,remainingMs(s.timer,now));checkpoint(s,now);s.timer.status='paused';s.timer.endAtMs=0;s.timer.deadline=0;}}
function resume(s,now){var t=s.timer;if(t.status!=='paused')return;t.endAtMs=now+t.remainingMs;t.deadline=t.endAtMs/1000;t.status='running';t.holdSeconds=Math.ceil(t.remainingMs/1000);t.holdUntil=Math.floor(now/1000)+1;}
function returnMain(s,now){if(s.timer.kind==='side')checkpoint(s,now);var saved=s.resumeFocus,entry=saved&&find(s.mainTasks,saved.taskId);s.timer=blankTimer();if(active(entry)){s.selectedMain=entry.id;if(saved.remainingMs>0){s.timer.kind='focus';s.timer.status='paused';s.timer.taskId=entry.id;s.timer.duration=saved.duration;syncTimer(s.timer,saved.remainingMs);s.timer.sessionId=s.nextSession++;}}s.resumeFocus=null;s.ui.left='focus';}
// Count UTF-8 from native string lengths: +1 for each non-ASCII UTF-16
// unit, +1 for three-byte units, then subtract two per surrogate pair.
var BYTES_ASCII=/[\x00-\x7F]+/g,BYTES_TWO=/[\u0080-\u07FF]+/g,BYTES_PAIR=/(?:[\uD800-\uDBFF][\uDC00-\uDFFF])+/g;
function bytes(value){var str=JSON.stringify(value),nonAscii=str.replace(BYTES_ASCII,'');if(!nonAscii.length)return str.length;var three=nonAscii.replace(BYTES_TWO,'').length,pairUnits=nonAscii.length-nonAscii.replace(BYTES_PAIR,'').length;return str.length+nonAscii.length+three-pairUnits;}
// Deleted records are not history: keep only the one referenced by undo.
// An undo at the normal 500-record limit can restore a 501st record. Load must
// retain that recovery slot; further additions still respect the normal limit.
function compactDeleted(s){var held=s.undo&&getAny(s,s.undo.id),keep=held&&held.deletedAt?held.id:null;if(!keep)s.undo=null;
 s.mainTasks=s.mainTasks.filter(function(e){return !e.deletedAt||e.id===keep;});s.notes=s.notes.filter(function(e){return !e.deletedAt||e.id===keep;});
}
function hasRoom(s,extra,cached){var size=cached==null?bytes(s):cached,held=s.undo&&getAny(s,s.undo.id),reserved=held&&held.deletedAt?bytes(held):0;
 // Reserve the undo payload outside the soft budget, but always obey the SDK's
 // absolute 256 KiB limit, with 8 KiB left for draft/UI changes. Restoring
 // it only flips a flag, never duplicates the payload.
 return size-reserved+extra<=220*1024&&size+extra<=248*1024;
}
function updateText(s,e,value){var previous=e.text,delta=bytes(value)-bytes(previous);e.text=value;var size=bytes(s);
 if((delta<=0&&size<=256*1024)||hasRoom(s,0,size))return true;
 e.text=previous;s.toast='记录空间不足，请先整理已有记录';return false;
}
function pushEntry(s,isNote,body,type,now){if(!body){s.toast='先写下一句话';return null;}compactDeleted(s);var list=isNote?s.notes:s.mainTasks;
 var e={id:'n'+s.nextId,text:body,type:isNote?type:'task',done:false,deletedAt:0,createdAt:now};if(isNote){e.atMs=0;e.leadMinutes=0;e.earlySentAt=0;e.dueSentAt=0;}else{e.savedMs=0;e.savedDuration=0;}
 if(list.filter(function(item){return !item.deletedAt;}).length>=500||!hasRoom(s,bytes(e)+32)){s.toast='记录空间不足，请先整理已有记录';return null;}
 s.nextId++;list.unshift(e);return e;
}
// SDK v1 supplies the host's current local offset in input.tz.offset_minutes.
// Keep saved reminders as absolute instants; only local parsing/display uses tz.
function hasHostOffset(tz){var v=tz&&tz.offset_minutes;return typeof v==='number'&&isFinite(v)&&Math.abs(v)<=840;}
function offsetMinutes(tz,at){return hasHostOffset(tz)?tz.offset_minutes:-new Date(at).getTimezoneOffset();}
function localDay(ms,tz){return new Date(ms+offsetMinutes(tz,ms)*60000).toISOString().slice(0,10);}
function calendarIndex(day){return Date.parse(day+'T00:00:00Z')/86400000;}
function dayAfter(day,n){return new Date((calendarIndex(day)+n)*86400000).toISOString().slice(0,10);}
function parseWhen(value,now,tz){var v=text(value,80).replace(/\s+/g,' ').trim(),rel=/^(\d+)\s*(分钟|分|小时)后$/.exec(v);if(rel){var relative=now+Number(rel[1])*(rel[2]==='小时'?3600000:60000);return isFinite(relative)&&relative<=253402200000000?relative:null;}
 var m=/^(?:(\d{4}-\d{2}-\d{2}|今天|明天)\s*)?(\d{1,2}):(\d{2})$/.exec(v);if(!m||Number(m[2])>23||Number(m[3])>59)return null;
 var day=!m[1]||m[1]==='今天'?localDay(now,tz):m[1]==='明天'?dayAfter(localDay(now,tz),1):m[1];
 var clock=String(m[2]).padStart(2,'0')+':'+m[3],iso=day+'T'+clock+':00';
 // When no host offset is supplied, parse the target local date so OS daylight
 // saving rules apply there. Reject nonexistent local times instead of rolling.
 var at=hasHostOffset(tz)?Date.parse(iso+'Z')-tz.offset_minutes*60000:Date.parse(iso);
 return isFinite(at)&&whenLabel(at,tz)===day+' '+clock?at:null;
}
function localLabel(at,now,tz){var day=localDay(at,tz),today=localDay(now,tz),prefix=day===today?'今天':day===dayAfter(today,1)?'明天':day.slice(5);return prefix+' '+whenLabel(at,tz).slice(11,16);}
function settleTimer(s,now){var t=s.timer;if(t.status==='running'&&remainingMs(t,now)<=0){t.status='finished';syncTimer(t,0);if(t.kind==='focus')s.completedRounds++;if(t.kind==='focus'||t.kind==='side'){var e=find(t.kind==='focus'?s.mainTasks:s.notes,t.taskId);if(e)e.savedMs=0;}}}
function reconcile(s,now){
 settleTimer(s,now);var t=s.timer;
 if(s.lastNoticeAt&&now-s.lastNoticeAt<60000)return null;
 var due=[];s.notes.forEach(function(e){if(!active(e)||e.type!=='reminder'||!e.atMs)return;if(now>=e.atMs&&!e.dueSentAt)due.push({e:e,early:false});else if(e.leadMinutes>0&&now>=e.atMs-e.leadMinutes*60000&&now<e.atMs&&!e.earlySentAt)due.push({e:e,early:true});});
 if(due.length){
  // Send exactly one represented record per cooldown. A pin does not alter this
  // queue, and an overdue due-event supersedes its stale advance-event.
  due.sort(function(a,b){var at=a.e.atMs-(a.early?a.e.leadMinutes*60000:0),bt=b.e.atMs-(b.early?b.e.leadMinutes*60000:0);
   return Number(a.early)-Number(b.early)||at-bt||a.e.createdAt-b.e.createdAt||Number(a.e.id.slice(1))-Number(b.e.id.slice(1));});
  var one=due[0];if(one.early)one.e.earlySentAt=now;else{one.e.dueSentAt=now;if(one.e.leadMinutes)one.e.earlySentAt=one.e.earlySentAt||now;}s.lastNoticeAt=now;
  var prefix=one.early?'提前提醒：':'提醒到点：',limit=40-Array.from(prefix).length,body=Array.from(one.e.text);
  // Preserve a distinguishing suffix when a long title shares a common prefix.
  var caption=body.length>limit?body.slice(0,limit-11).join('')+'...'+body.slice(-8).join(''):body.join('');
  // No body: omit the banner detail button. Unread-icon clicks remain a host
  // behavior; SDK v1 does not expose a dismiss-on-click callback.
  return {id:'reminder-'+s.noticeSeq++,title:prefix+caption};
 }
 if(t.status==='finished'&&t.sessionId>s.notifiedId){
  // Only acknowledge a session when its banner is actually emitted. Respect
  // the shared host cooldown and let due manual reminders go first.
  s.notifiedId=t.sessionId;s.lastNoticeAt=now;
  return {id:'session-'+t.sessionId,title:t.kind==='focus'?'本轮专注结束，休息一下':t.kind==='side'?'小事计时结束，回到正事吧':'休息结束，可以继续正事了'};
 }
 return null;
}
function preserve(s,form){if(s.ui.settingsOpen){if(s.ui.settingsEdit&&Object.prototype.hasOwnProperty.call(form,'capture'))s.drafts.minutes=text(form.capture,3);return;}if(!s.drafts.inbox)s.drafts.inbox={task:'',reminder:'',idea:''};if(Object.prototype.hasOwnProperty.call(form,'main')){var key=s.ui.left==='edit'?'mainEdit':'main';s.drafts[key]=text(form.main,80);}if(Object.prototype.hasOwnProperty.call(form,'capture')){if(s.ui.right==='reminder-time'&&s.ui.timeMode==='text')s.drafts.when=text(form.capture,80);else{s.drafts.capture=text(form.capture,200,true);if(s.ui.right==='list')s.drafts.inbox[s.type]=s.drafts.capture;}}if(Object.prototype.hasOwnProperty.call(form,'edit'))s.drafts.edit=block(form.edit,200);}
function rightListView(s){s.ui.right='list';s.ui.rightEditId=null;s.ui.menuId=null;s.drafts.capture=s.drafts.inbox&&s.drafts.inbox[s.type]||'';}
function showNote(s,e,now,tz){s.ui.rightEditId=e.id;s.drafts.lead=e.leadMinutes||0;s.ui.ideaPage=0;s.ui.paragraph=0;s.ui.append=false;
 if(e.type==='reminder'){s.drafts.capture=e.text;s.drafts.when=e.atMs?whenLabel(e.atMs,tz):'10分钟后';s.ui.right='reminder-time';s.ui.timeMode='wheel';s.ui.hourHalf=null;s.ui.dayOffset=e.atMs?Math.max(0,Math.floor((calendarIndex(localDay(e.atMs,tz))-calendarIndex(localDay(now,tz)))/7)*7):0;}
 else if(e.type==='idea')s.ui.right='idea-read';else{s.drafts.capture=e.text;s.ui.right='task-edit';}}
function handle(s,i,now){
 var id=i.action&&i.action.id||'',form=i.action&&i.action.form||{},d=durations(i,s),tz=i.tz;preserve(s,form);s.toast='';
 if(id==='submit-main')id=s.ui.left==='edit'?'save-main-edit':'add-main';
 if(id==='submit-capture'&&s.ui.settingsOpen)id='duration-save';
 if(id==='submit-capture')id=s.ui.right==='reminder-time'?'save-reminder':s.ui.right==='task-edit'?'save-edit':'add-note';
 if(id==='settings-open'){s.ui.settingsOpen=true;s.ui.settingsEdit=null;}
 else if(id==='settings-close'){s.ui.settingsOpen=false;s.ui.settingsEdit=null;}
 else if(/^duration-(focus|side|rest)-(plus|minus)$/.test(id)){var bits=id.split('-'),k=bits[1],v=Math.max(1,Math.min(durationLimit(k),d[k]/60+(bits[2]==='plus'?1:-1)));setDuration(s,i,k,v);}
 else if(id.indexOf('duration-edit-')===0){var k=id.slice(14);if(['focus','side','rest'].indexOf(k)>=0){s.ui.settingsEdit=k;s.drafts.minutes=String(d[k]/60);}}
 else if(id==='duration-save'){var k=s.ui.settingsEdit;if(k&&setDuration(s,i,k,s.drafts.minutes))s.ui.settingsEdit=null;}
 else if(id==='duration-cancel')s.ui.settingsEdit=null;
 else if(id.indexOf('toggle-done-')===0){var e=getAny(s,id.slice(12));if(present(e)){setCompleted(s,e,!e.done,now);s.toast=e.done?'已完成，再点圆圈可恢复':'已恢复为未完成';}}
 else if(id==='new-main'){s.ui.left='new';s.ui.leftEditId=null;}
 else if(id==='list-main'){s.ui.left='list';s.ui.mainStart=0;s.ui.mainTrail=[];}
 else if(id==='left-back'){s.ui.left='focus';s.ui.leftEditId=null;}
 else if(id==='home'){s.ui.left='focus';rightListView(s);}
 else if(id==='add-main'){var e=pushEntry(s,false,s.drafts.main,'task',now);if(e){if(!s.selectedMain||s.timer.status==='idle'){s.selectedMain=e.id;if(s.timer.kind==='focus')s.timer=blankTimer();}s.drafts.main='';s.ui.left='focus';s.toast='正事已记下';}}
 else if(id==='add-note'){
  if(s.type==='reminder'){if(!s.drafts.capture)s.toast='先写提醒事项';else{s.ui.right='reminder-time';s.ui.rightEditId=null;s.ui.timeMode='wheel';s.ui.hourHalf=null;s.ui.dayOffset=0;s.drafts.when=whenLabel(now+600000,tz);}}
  else{var body=text(s.drafts.capture,s.type==='idea'?200:80,s.type==='idea'),e=pushEntry(s,true,body,s.type,now);if(e){s.drafts.capture='';s.drafts.inbox[s.type]='';s.toast='已存好，继续眼前这件事';}}
 }else if(id.indexOf('tab-')===0&&TYPES.indexOf(id.slice(4))>=0){s.type=id.slice(4);rightListView(s);s.ui.noteStart=0;s.ui.noteTrail=[];}
 else if(id==='right-back'){rightListView(s);}
 else if(id.indexOf('pick-')===0){var e=find(s.notes,id.slice(5));if(active(e)&&e.type==='task'){s.pickedId=s.pickedId===e.id?null:e.id;s.ui.menuId=null;s.ui.revealId=null;}}
 else if(id.indexOf('menu-')===0){var e=find(s.notes,id.slice(5));if(active(e)){s.ui.menuId=s.ui.menuId===e.id?null:e.id;}}
 else if(id==='toggle-list')s.ui.listExpanded=!s.ui.listExpanded;
 else if(id==='when-manual')s.ui.timeMode='text';
 else if(id==='when-wheel'){if(parseWhen(s.drafts.when,now,tz)==null)s.drafts.when=whenLabel(now+600000,tz);s.ui.timeMode='wheel';s.ui.hourHalf=null;}
 else if(id==='wheel-week-prev')s.ui.dayOffset=Math.max(0,(s.ui.dayOffset||0)-7);
 else if(id==='wheel-week-next')s.ui.dayOffset=Math.min(36500,(s.ui.dayOffset||0)+7);
 else if(id==='wheel-hour-page'){var at=wheelValue(s,now,tz),half=s.ui.hourHalf==null?(Number(whenLabel(at,tz).slice(11,13))>=12?1:0):s.ui.hourHalf;s.ui.hourHalf=1-half;}
 else if(/^wheel-(day|hour|minute)-/.test(id)){changeWheel(s,id,now,tz);}
 else if(id==='start-focus'){var e=find(s.mainTasks,s.selectedMain);if(!active(e))s.toast='先添加或选择一件正事';else if(s.timer.status==='running')s.toast='先暂停当前计时';else if(s.timer.kind==='focus'&&s.timer.taskId===e.id&&s.timer.status==='paused')resume(s,now);else{var ms=e.savedMs>0?e.savedMs:d.focus*1000;begin(s,'focus',e.id,e.savedMs>0?e.savedDuration||d.focus:d.focus,now,ms);s.resumeFocus=null;}}
 else if(id==='pause')pause(s,now);
 else if(id==='resume')resume(s,now);
 else if(id==='reset-timer'){var t=s.timer,kind=t.kind;if(t.status==='idle'){if(!s.selectedMain){s.toast='先添加一件正事';return;}t.taskId=s.selectedMain;kind='focus';}t.kind=kind;t.duration=d[kind];syncTimer(t,t.duration*1000);t.status='paused';t.endAtMs=0;t.deadline=0;t.holdUntil=0;t.sessionId=s.nextSession++;if(kind==='focus'){var e=find(s.mainTasks,t.taskId);if(e){e.savedMs=t.remainingMs;e.savedDuration=t.duration;}}s.toast='已重置，等待重新开始';}
 else if(id==='draw'){if(s.timer.status==='running')s.toast='先暂停，再处理一件小事';else{var pool=s.notes.filter(function(e){return active(e)&&e.type==='task';});if(pool.length>1)pool=pool.filter(function(e){return e.id!==s.pickedId;});if(pool.length){s.pickedId=pool[Math.floor(Math.random()*pool.length)].id;s.type='task';rightListView(s);s.ui.noteStart=0;s.ui.noteTrail=[];s.ui.revealId=s.pickedId;s.ui.revealSerial=(s.ui.revealSerial||0)+1;s.toast='抽好了，已显示在顶部，点“做这件”';}else s.toast='先记下一件小事吧';}}
 else if(id==='start-side'){var e=find(s.notes,s.pickedId);if(s.timer.status==='running')s.toast='先暂停当前计时';else if(!active(e)||e.type!=='task')s.toast='先抽取或选择一件小事';else if(s.timer.kind==='side'&&s.timer.taskId===e.id&&s.timer.status==='paused')resume(s,now);else{checkpoint(s,now);var ms=e.savedMs>0?e.savedMs:d.side*1000;begin(s,'side',e.id,e.savedMs>0?e.savedDuration||d.side:d.side,now,ms);}}
 else if(id==='start-rest'){if(s.timer.kind==='side'&&s.timer.status==='running')s.toast='先暂停或完成这件小事';else{checkpoint(s,now);begin(s,'rest',null,d.rest,now);}}
 else if(id==='return-main')returnMain(s,now);
 else if(id==='switch-main'){returnMain(s,now);var e=find(s.mainTasks,s.selectedMain);if(active(e)){if(s.timer.status==='paused')resume(s,now);else{var ms=e.savedMs>0?e.savedMs:d.focus*1000;begin(s,'focus',e.id,e.savedMs>0?e.savedDuration||d.focus:d.focus,now,ms);}s.toast='小事已暂停，继续正事';}else s.toast='小事已暂停，请先选择一件正事';}
 else if(id==='finish-side'){if(s.timer.kind==='side'){var e=find(s.notes,s.timer.taskId);if(e)setCompleted(s,e,true,now);s.toast='小事完成，回到原任务';}}
 else if(id==='finish-main'){var e=find(s.mainTasks,s.timer.kind==='focus'&&s.timer.taskId?s.timer.taskId:s.selectedMain);if(active(e)){setCompleted(s,e,true,now);s.toast='完成一件，已经很好了';}}
 else if(id.indexOf('pin-')===0){var e=getAny(s,id.slice(4));if(present(e)){var group=find(s.mainTasks,e.id)?'main':e.type;s.pins[group]=s.pins[group]===e.id?null:e.id;}}
 else if(id.indexOf('delete-')===0){var e=getAny(s,id.slice(7));if(present(e)){var group=find(s.mainTasks,e.id)?'main':e.type;s.undo={id:e.id,group:group,pinned:s.pins[group]===e.id};e.deletedAt=now;if(s.pins[group]===e.id)s.pins[group]=null;if(s.timer.taskId===e.id){if(s.timer.kind==='side')returnMain(s,now);else s.timer=blankTimer();}if(s.selectedMain===e.id)s.selectedMain=(pendingMain(s)[0]||{}).id||null;if(s.pickedId===e.id)s.pickedId=null;if(s.ui.rightEditId===e.id)rightListView(s);if(s.ui.leftEditId===e.id){s.ui.left='focus';s.ui.leftEditId=null;}compactDeleted(s);s.toast='已删除，可撤销';}}
 else if(id==='undo-delete'){if(s.undo){var u=s.undo,e=getAny(s,u.id);if(e){e.deletedAt=0;if(u.pinned&&!s.pins[u.group])s.pins[u.group]=e.id;if(u.group==='main'&&!s.selectedMain&&!e.done)s.selectedMain=e.id;}s.undo=null;s.toast=(u.group==='main'?s.mainTasks:s.notes).filter(function(item){return !item.deletedAt;}).length>500?'已恢复；超过500条，新增前请整理':'已恢复';}}
 else if(id.indexOf('open-')===0){var e=getAny(s,id.slice(5));if(present(e)){if(find(s.mainTasks,e.id)){s.ui.leftEditId=e.id;s.drafts.mainEdit=e.text;s.ui.left='edit';}else showNote(s,e,now,tz);}}
 else if(id==='select-main'){var e=find(s.mainTasks,s.ui.leftEditId);if(active(e)){if(e.id===s.selectedMain)s.ui.left='focus';else if(s.timer.status==='running')s.toast='先暂停，再切换正事';else{checkpoint(s,now);s.selectedMain=e.id;s.timer=blankTimer();if(e.savedMs>0){s.timer.kind='focus';s.timer.status='paused';s.timer.taskId=e.id;s.timer.duration=e.savedDuration;syncTimer(s.timer,e.savedMs);s.timer.sessionId=s.nextSession++;}s.resumeFocus=null;s.ui.left='focus';}}}
 else if(id==='select-side'){var e=find(s.notes,s.ui.rightEditId);if(active(e)&&e.type==='task'){s.pickedId=e.id;s.type='task';rightListView(s);}}
 else if(id==='expand-idea'){s.ui.rightEditId=null;s.drafts.edit=text(s.drafts.capture,200,true);s.ui.append=false;s.ui.paragraph=0;s.ui.right='idea-edit';}
 else if(id==='edit-idea'){var e=find(s.notes,s.ui.rightEditId);if(e){var parts=ideaSegments(e.text);s.ui.paragraph=Math.min(s.ui.paragraph,parts.length-1);s.drafts.edit=parts[s.ui.paragraph];s.ui.append=false;s.ui.right='idea-edit';}}
 else if(id==='append-idea'){s.drafts.edit='';s.ui.append=true;s.ui.right='idea-edit';}
 else if(id==='save-main-edit'){var e=find(s.mainTasks,s.ui.leftEditId),v=text(s.drafts.mainEdit,80);if(e&&v){if(updateText(s,e,v))s.toast='正事名称已保存';}else s.toast='内容不能为空';}
 else if(id==='edit-reminder-title'){s.ui.right='task-edit';}
 else if(id==='reminder-time'){var e=find(s.notes,s.ui.rightEditId);if(!s.drafts.capture)s.toast='先写提醒事项';else{if(e&&!updateText(s,e,text(s.drafts.capture,80)))return;s.ui.right='reminder-time';}}
 else if(id==='save-idea-draft'){if(s.ui.right==='idea-edit')s.toast='草稿已暂存，继续写';}
 else if(id==='save-edit'){
  if(s.ui.left==='edit'&&s.ui.right!=='idea-edit'&&s.ui.right!=='task-edit'){var e=find(s.mainTasks,s.ui.leftEditId),v=text(Object.prototype.hasOwnProperty.call(form,'edit')?form.edit:s.drafts.mainEdit,80);if(e&&v){if(updateText(s,e,v))s.toast='修改已保存';}else s.toast='内容不能为空';}
  else if(s.ui.right==='idea-edit'){var body=block(s.drafts.edit,200),e=find(s.notes,s.ui.rightEditId);if(!body.trim())s.toast='先写下一段想法';else if(e){var parts=ideaSegments(e.text);if(!s.ui.append)parts[Math.min(s.ui.paragraph,parts.length-1)]=body;var all=s.ui.append?e.text+'\n-----\n'+body:parts.join('');if(Array.from(all).length>8000)s.toast='这条灵感太长，请另存一条';else if(updateText(s,e,all)){s.ui.right='idea-read';s.ui.append=false;s.toast='灵感已保存';}}
   else{var e=pushEntry(s,true,body,'idea',now);if(e){s.drafts.capture='';s.drafts.inbox.idea='';s.drafts.edit='';s.ui.rightEditId=e.id;s.ui.right='idea-read';s.toast='灵感已保存';}}
  }else if(s.ui.right==='task-edit'){var e=find(s.notes,s.ui.rightEditId),v=text(s.drafts.capture,80);if(v&&(e||s.type==='reminder')){if(e&&!updateText(s,e,v))return;s.ui.right=(e?e.type:s.type)==='reminder'?'reminder-time':'task-edit';s.toast='修改已保存';}else s.toast='内容不能为空';}
 }else if(id==='save-reminder'){
  var at=parseWhen(s.drafts.when,now,tz),title=text(s.drafts.capture,80);if(!title)s.toast='先写提醒事项';else if(at===null)s.toast='时间格式如：今天20:00 或10分钟后';else if(at<=now)s.toast='时间已过，请设定未来时间';else{var e=find(s.notes,s.ui.rightEditId),creating=!e;if(!e)e=pushEntry(s,true,title,'reminder',now);if(e){if(!creating&&!updateText(s,e,title))return;setCompleted(s,e,false,now);e.type='reminder';e.atMs=at;e.leadMinutes=s.drafts.lead;e.earlySentAt=0;e.dueSentAt=0;if(creating)s.drafts.inbox.reminder='';rightListView(s);s.toast='提醒已保存，横幅点关闭收起';}}
 }else if(/^lead-\d+$/.test(id)){s.drafts.lead=number(Number(id.slice(5)),0,0,10080);s.ui.leadCustom=false;}else if(id==='lead-custom')s.ui.leadCustom=true;else if(id==='lead-presets')s.ui.leadCustom=false;
 else if(id==='when-10')s.drafts.when='10分钟后';
 else if(id==='when-hour')s.drafts.when='1小时后';
 else if(id==='when-tomorrow')s.drafts.when='明天09:00';
 else if(id==='lead-plus')s.drafts.lead=Math.min(10080,s.drafts.lead+1);
 else if(id==='lead-minus')s.drafts.lead=Math.max(0,s.drafts.lead-1);
 else if(id==='lead-hour')s.drafts.lead=Math.min(10080,s.drafts.lead+60);
 else if(id==='ack-reminder'){var e=find(s.notes,s.ui.rightEditId);if(e){setCompleted(s,e,true,now);rightListView(s);s.toast='已标记为处理完成';}}
 else if(id==='snooze-reminder'){var e=find(s.notes,s.ui.rightEditId);if(e){setCompleted(s,e,false,now);e.atMs=now+600000;e.leadMinutes=0;e.earlySentAt=0;e.dueSentAt=0;rightListView(s);s.toast='已改为10分钟后提醒';}}
 else if(id.indexOf('type-')===0&&TYPES.indexOf(id.slice(5))>=0){var e=find(s.notes,s.ui.rightEditId),type=id.slice(5);if(e){if(type===e.type)return;if(s.timer.kind==='side'&&s.timer.taskId===e.id&&s.timer.status!=='idle')s.toast='先回到正事，再修改类型';else{if(s.ui.right==='task-edit'&&!updateText(s,e,text(s.drafts.capture,80)||e.text))return;if(e.type==='idea'&&type!=='idea'&&Array.from(e.text).length>80){s.toast='长灵感请保留全文，另建小事或提醒';return;}if(s.pins[e.type]===e.id)s.pins[e.type]=null;e.type=type;e.atMs=0;e.earlySentAt=0;e.dueSentAt=0;if(s.pickedId===e.id&&type!=='task')s.pickedId=null;s.type=type;showNote(s,e,now,tz);s.toast=type==='reminder'?'请为提醒设定时间':'类型已修改';}}}
 else if(id==='to-main'){var e=find(s.notes,s.ui.rightEditId);if(e){if(s.timer.kind==='side'&&s.timer.taskId===e.id&&s.timer.status!=='idle')s.toast='先回到正事，再转移这条记录';else{if(s.ui.right==='task-edit'&&!updateText(s,e,text(s.drafts.capture,80)||e.text))return;var moved=pushEntry(s,false,text(e.text,80),'task',now);if(moved){e.done=true;rightListView(s);if(s.pickedId===e.id)s.pickedId=null;if(!s.selectedMain)s.selectedMain=moved.id;s.toast='已转为正事';}}}}
 else if(id==='archive'){var e=getAny(s,s.ui.rightEditId||s.ui.leftEditId);if(e&&s.timer.taskId===e.id&&s.timer.status!=='idle')s.toast='请先结束当前计时';else if(e){setCompleted(s,e,true,now);rightListView(s);s.ui.left='focus';}}
 else if(id==='list-notes'){rightListView(s);s.ui.noteStart=0;s.ui.noteTrail=[];}
 else if(id==='main-more'||id==='notes-more'){var key=id==='main-more'?'main':'note';s.ui[key+'Trail'].push(s.ui[key+'Start']);s.ui[key+'Start']+=Math.max(1,s.ui[key+'Batch']||1);s.ui.menuId=null;}
 else if(id==='main-back'||id==='notes-back'){var key=id==='main-back'?'main':'note';s.ui[key+'Start']=s.ui[key+'Trail'].pop()||0;s.ui.menuId=null;}
 else if(id==='idea-next')s.ui.ideaPage++;
 else if(id==='idea-prev')s.ui.ideaPage=Math.max(0,s.ui.ideaPage-1);
 else if(id==='paragraph-next'){var e=find(s.notes,s.ui.rightEditId);if(e){var ps=ideaSegments(e.text);s.ui.paragraph=Math.min(ps.length-1,s.ui.paragraph+1);s.drafts.edit=ps[s.ui.paragraph];}}
 else if(id==='paragraph-prev'){var e=find(s.notes,s.ui.rightEditId);if(e){var ps=ideaSegments(e.text);s.ui.paragraph=Math.max(0,s.ui.paragraph-1);s.drafts.edit=ps[s.ui.paragraph];}}
}

// Canvas coordinates are relative to the host content area, below its clock.
// Native fields are dark-backed, with fixed anchors in plugin.json. No tooltips
// are painted near them: native text controls sit above the Canvas layer.
function txt(v,x,y,size,color,max,lines){var n={text:String(v),at:[x,y],size:size||11,fill:color||C.ink,lines:lines||1};if(max)n.max_width=max;return n;}
function bold(n){n.weight=700;return n;}
function box(x,y,w,h,fill,stroke,r){var n={rect:[x,y,w,h],fill:fill||C.card,r:r||0};if(stroke){n.stroke=stroke;n.width=1;}return n;}
function tap(x,y,w,h,id){return {rect:[x,y,w,h],fill:'#00000000',hit:{action:id}};}
function buttonGlyph(label,cx,cy){
 if(label==='⋯')return [-4,0,4].map(function(dx){return {circle:[cx+dx,cy,1],fill:C.ink};});
 if(label==='‹')return [line(cx+2,cy-4,cx-2,cy,C.ink,1.5),line(cx-2,cy,cx+2,cy+4,C.ink,1.5)];
 if(label==='›')return [line(cx-2,cy-4,cx+2,cy,C.ink,1.5),line(cx+2,cy,cx-2,cy+4,C.ink,1.5)];
 if(label==='−')return [line(cx-3,cy,cx+3,cy,C.ink,1.5)];
 if(label==='↻')return [{arc:{c:[cx,cy],r:4,start:-60,sweep:290},stroke:C.ink,width:1.3},line(cx-3,cy-3,cx-3,cy,C.ink,1.3),line(cx-3,cy-3,cx-6,cy-3,C.ink,1.3)];
 return null;
}
function button(label,id,x,y,w,color,h){h=h||22;var fill=color==='green'?C.noteButton:color==='blue'?C.blueButton:color==='red'?C.primary:C.button,glyph=buttonGlyph(label,x+w/2,y+h/2),content=[box(x,y,w,h,fill,null,h/2)];
 if(glyph)content=content.concat(glyph);else content.push(Object.assign(txt(label,x+w/2,y+h/2+3.5,10.5,C.ink,w-6),{align:'center',weight:600}));
 return {group:content,hit:{action:id},hover:{opacity:0.82}};
}
function line(x1,y1,x2,y2,color,w){return {line:[x1,y1,x2,y2],stroke:color||C.dim,width:w||1.2,cap:'round'};}
function pinIcon(x,y,on,color){var c=on?(color||C.note):C.dim;return [line(x-3,y-5,x+3,y-5,c),line(x-2,y-5,x-2,y,c),line(x+2,y-5,x+2,y,c),line(x-2,y,x-4,y+2,c),line(x+2,y,x+4,y+2,c),line(x-4,y+2,x+4,y+2,c),line(x,y+2,x,y+6,c)];}
function row(e,x,y,w,h,pinned,selected,sub,isMain){var small=!isMain&&e.type==='task',accent=isMain?C.accent:C.note,color=e.done?C.dim:selected?accent:C.ink,bodyWidth=w-(small?99:75),n=[box(x,y,w,h,selected&&!e.done?(isMain?C.mainSoft:C.soft):C.card,null,7)];
 var preview=text(e.text,e.type==='idea'?34:80),tx=x+28,ty=y+(sub?14:15);
 n.push({circle:[x+12,y+13,6],stroke:e.done?accent:C.muted,width:1.5});
 if(e.done)n.push(line(x+9,y+13,x+11,y+15,accent,1.5),line(x+11,y+15,x+16,y+10,accent,1.5));
 n.push(tap(x,y,25,h,'toggle-done-'+e.id),txt(preview,tx,ty,11,color,bodyWidth,sub&&e.type==='idea'?2:1));
 if(e.done){var span=0;Array.from(preview).forEach(function(c){span+=c.charCodeAt(0)>255?11:6;});var strike=line(tx,ty-3,tx+Math.min(bodyWidth,span),ty-3,C.dim,1);strike.id='strike-'+e.id;n.push(strike);if(sub&&e.type==='idea'&&span>bodyWidth){var second=line(tx,ty+11,tx+Math.min(bodyWidth,span-bodyWidth),ty+11,C.dim,1);second.id='strike-'+e.id+'-2';n.push(second);}}
 if(sub)n.push(txt(e.done?'已完成 · 点圆圈恢复':sub,tx,y+h-5,9,C.dim,w-75));
 n.push(tap(x+25,y,Math.max(1,w-(small?96:72)),h,(small?'pick-':'open-')+e.id));
 if(small)n.push(button('⋯','menu-'+e.id,x+w-71,y,24,false,h));
 n.push({group:[box(x+w-47,y,24,h,'#00000000')].concat(pinIcon(x+w-35,y+h/2,pinned,accent)),hit:{action:'pin-'+e.id},hover:{opacity:0.75}});
 n.push({group:[box(x+w-23,y,23,h,'#00000000'),line(x+w-15,y+h/2-3,x+w-9,y+h/2+3),line(x+w-9,y+h/2-3,x+w-15,y+h/2+3)],hit:{action:'delete-'+e.id},hover:{opacity:0.7}});return n;
}
function fullTime(seconds){seconds=Math.ceil(Math.max(0,seconds));return String(Math.floor(seconds/3600)).padStart(2,'0')+':'+String(Math.floor(seconds/60)%60).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
function stopwatch(color){return [{circle:[19,91,10],stroke:color,width:1.8},box(16,77,6,2,color,null,1),line(19,91,19,84,C.ink,1.4),line(19,91,24,94,C.ink,1.4)];}
function coffee(){return [line(9,84,26,84,C.blue,1.7),line(9,84,11,97,C.blue,1.7),line(11,97,23,97,C.blue,1.7),line(23,97,26,84,C.blue,1.7),line(26,86,30,86,C.blue,1.6),line(30,86,30,92,C.blue,1.6),line(30,92,25,92,C.blue,1.6),line(9,101,28,101,C.blue,1.6),line(13,75,14,79,C.blue),line(19,74,20,78,C.blue),line(25,75,26,79,C.blue)];}
function timerButtons(s,i,done){var t=s.timer,d=durations(i,s),n=[],color=t.kind==='rest'?'blue':t.kind==='side'?'green':'red',run=t.status==='running'&&!done;
 if(t.kind==='rest'&&t.status!=='idle'){n.push(button(done?'再休息':run?'暂停':'继续',done?'start-rest':run?'pause':'resume',8,132,48,'blue'),button('回到正事','return-main',61,132,74));}
 else if(t.kind==='side'&&t.status!=='idle'){n.push(button(done?'再计时':run?'暂停':'继续',done?'start-side':run?'pause':'resume',8,132,44,'green'),button('回正事','switch-main',55,132,44),button('完成','finish-side',102,132,34));}
 else n.push(button(run?'暂停':t.status==='paused'?'继续':done?'再专注':'开始',run?'pause':t.status==='paused'?'resume':'start-focus',8,132,46,'red'),button('完成','finish-main',59,132,36),button('休息','start-rest',100,132,36));return n;
}
function settingsButton(){return {group:[box(49,0,22,22,'#00000000'),{image:'settings.svg',rect:[51,2,18,18],fit:'contain'}],hit:{action:'settings-open'},hover:{opacity:0.75,hint:'计时设置'}};}
function settingsPanel(s,i,fields){var d=durations(i,s),n=[button('返回','settings-close',8,0,40),bold(txt('计时设置',60,16,13,C.ink,200)),txt(s.toast||'点分钟数直接输入，也可用加减调整',18,39,10,C.muted,350)];
 if(s.ui.settingsEdit){var k=s.ui.settingsEdit,label=k==='focus'?'正事':k==='side'?'小事':'休息';n.push(txt(label+'时长',18,70,12,C.ink,100),box(153,50,177,30,C.card,C.line,8));fields.push({key:'capture',label:label+'时长（分钟）',max:3,value:s.drafts.minutes});n.push(button('保存','duration-save',334,51,47,'green',28),txt('范围：1–'+durationLimit(k)+'分钟；当前计时保持不变',18,106,10,C.muted,350),button('取消编辑','duration-cancel',154,126,91));return n;}
 ['focus','side','rest'].forEach(function(k,j){var y=52+j*35,label=k==='focus'?'正事':k==='side'?'小事':'休息';n.push(txt(label,28,y+17,12,k==='focus'?C.accent:k==='side'?C.note:C.blue,74),button('−','duration-'+k+'-minus',116,y,30),button(d[k]/60+' 分钟','duration-edit-'+k,154,y,109),button('+','duration-'+k+'-plus',271,y,30));});
 n.push(txt('调整后从下一轮开始生效',28,171,9,C.dim,330));return n;
}
function leftFocus(s,i,now,binds){var t=s.timer,d=durations(i,s),rest=t.kind==='rest'&&t.status!=='idle',side=t.kind==='side'&&t.status!=='idle',e=side?find(s.notes,t.taskId):find(s.mainTasks,s.selectedMain),color=rest?C.blue:side?C.note:C.accent;
 var n=[bold(txt('做',8,16,13,C.ink)),bold(txt('正事',22,16,13,C.accent)),settingsButton(),button(s.mainTasks.filter(active).length+'项','list-main',72,0,35),button('+','new-main',112,0,24)];
 n.push(bold(txt(rest?'休息一下':side?'处理小事':'此刻专注',8,39,11,rest?C.blue:C.ink,127)));
 if(rest)n.push(txt('回来时，正事还在',8,59,11,C.muted,127));
 else if(e)n.push(bold(txt(e.text,8,59,12,color,127,2)),tap(8,44,127,29,'open-'+e.id));
 else n.push(button('+ 添加正事','new-main',8,48,127,'red',24));
 n=n.concat(rest?coffee():stopwatch(color));
 var total=t.duration||d.focus,left=t.status==='idle'?total:remaining(t,now),end=Math.ceil(t.endAtMs/1000);
 n.push(box(8,107,127,2,C.button,null,1));
 if(t.status==='running'){
  binds.clock={countdown:{target_at:end,format:'HH:mm:ss'}};
  binds.progress={progress:[Math.max(0,end-Math.max(1,Math.ceil(total))),end]};
  // Host bindings sample integer seconds. Preserve the paused display until the
  // next whole-second tick so ceil(target) can never flash an extra second.
  binds.live={counter:{start_value:0,per_second:1,start_at:Math.max(0,t.holdUntil-1),until:t.holdUntil,decimals:0}};
  binds.finished={counter:{start_value:0,per_second:1,start_at:Math.max(0,end-1),until:end,decimals:0}};
  n.push({group:[bold(txt(fullTime(t.holdSeconds),36,99,17.5,C.ink,100))],opacity:{bind:'live',map:[1,0]}});
  n.push({group:[bold(txt('{clock}',36,99,17.5,C.ink,100))],opacity:{bind:'live'}});
  n.push({rect:[8,107,{bind:'progress',map:[127,0]},2],fill:color,r:1});
  if(s.ui.right==='reminder-time')n=n.concat(timerButtons(s,i,false));
  else{n.push({group:timerButtons(s,i,false),opacity:{bind:'finished',map:[1,0]}});n.push({group:timerButtons(s,i,true),opacity:{bind:'finished'}});}
 }else{n.push(bold(txt(t.status==='finished'?'本轮结束':fullTime(left),36,99,t.status==='finished'?17:17.5,C.ink,100)));if(left>0)n.push(box(8,107,127*Math.min(1,left/Math.max(1,total)),2,color,null,1));n=n.concat(timerButtons(s,i,t.status==='finished'));}
 n.push(txt(t.status==='running'?'进行中':t.status==='paused'?'已暂停':t.status==='finished'?'选择下一步':'一次只做一件',8,124,9.5,C.muted,79));
 n.push(button('重置','reset-timer',98,113,38,false,16));return n;
}
// The SDK counts offscreen hit targets too (64 per canvas). A batch contains
// as many complete rows as the current screen permits; scrolling is native.
// Only overflow exposes batch navigation. The pinned row stays fixed above it.
function scrollRows(s,items,x,y,w,h,main,now,tz,caps){
 if(caps.measure)return {nodes:[],count:items.length,batches:items.length>0,more:items.length>0,back:items.length>0,range:''};
 var n=[],key=main?'main':'note',pin=main?s.pins.main:s.pins[s.type],fixed=items.filter(function(e){return e.id===pin;})[0],others=items.filter(function(e){return e.id!==pin;}),limit=caps[main?'main':'notes'],rh=main?27:s.type==='reminder'?32:s.type==='idea'?48:27;
 if(!main&&s.type==='task'&&s.ui.revealId===s.pickedId){var target=others.filter(function(e){return e.id===s.pickedId;})[0];if(target)others=[target].concat(others.filter(function(e){return e.id!==target.id;}));}
 var capacity=Math.max(1,limit-(fixed?1:0)),start=Math.min(s.ui[key+'Start']||0,Math.max(0,others.length-1));
 // Opening a row menu can consume the last two available hits. Keep its target
 // visible even when the row budget shrinks, without losing intervening records.
 if(!main&&s.ui.menuId){var menuAt=-1;others.forEach(function(e,j){if(e.id===s.ui.menuId)menuAt=j;});if(menuAt>=0&&(menuAt<start||menuAt>=start+capacity)){s.ui.noteTrail.push(start);start=menuAt;}}
 var list=others.slice(start,start+capacity),more=start+list.length<others.length,back=start>0,batches=more||back;
 s.ui[key+'Start']=start;s.ui[key+'Batch']=list.length;
 if(batches)h-=16;
 function sub(e){if(main||e.type==='task')return null;if(e.type==='idea')return Array.from(e.text).length+'字 · 点开阅读全文';return e.atMs?localLabel(e.atMs,now,tz)+' · '+(e.dueSentAt?'已提醒':e.leadMinutes?'提前'+e.leadMinutes+'分':'到点提醒'):'待设时间 · 点开补充';}
 function item(e,top,on){var part=row(e,x,top,w,rh-1,on,e.id===(main?s.selectedMain:s.pickedId),sub(e),main);if(!main&&e.type==='task'&&s.ui.menuId===e.id)part.push(button('编辑','open-'+e.id,x+5,top+rh,67),button('收起菜单','menu-'+e.id,x+78,top+rh,83));return part;}
 if(fixed){var fh=rh+(!main&&fixed.type==='task'&&s.ui.menuId===fixed.id?25:0);n=n.concat(item(fixed,y,true));y+=fh;h-=fh;}
 var contents=[],offset=0;list.forEach(function(e){contents=contents.concat(item(e,y+offset,false));offset+=rh+(!main&&e.type==='task'&&s.ui.menuId===e.id?25:0);});
 if(h>8&&contents.length)n.push({id:(main?'main':'notes-'+s.type)+'-batch-'+start+(!main?'-reveal-'+(s.ui.revealId===s.pickedId?s.pickedId+'-'+(s.ui.revealSerial||0):'none'):''),group:contents,clip:[x,y,w,h],scroll:{axis:'y',content:Math.max(h,offset)}});
 if(!items.length)n.push(txt(main?'先添加一件正事':'先记下来，继续眼前这件事',x+5,y+21,10,C.muted,w-10),txt(main?'想推进的事情放这里':s.type==='task'?'有空再抽一件，处理10分钟':s.type==='reminder'?'设置时间，到点由岛提醒':'有突来的灵感怕丢失？先记下来。',x+5,y+40,9,C.dim,w-10));
 return {nodes:n,count:items.length,batches:batches,more:more,back:back,range:(start+1)+'–'+(start+list.length)+' / '+others.length+(fixed?' · 另有置顶':'')};
}
function leftPanel(s,i,now,binds,fields,caps){if(s.ui.left==='focus')return leftFocus(s,i,now,binds);
 var mode=s.ui.left,n=[bold(txt(mode==='new'?'添加正事':mode==='edit'?'编辑正事':'正事清单',8,16,12,C.ink,65)),button('返回','left-back',76,0,32),button('+','new-main',112,0,24)];
 if(mode==='new'||mode==='edit'){
  n.push(txt('眼前最想推进的事',8,39,10,C.muted,127),box(7,50,130,30,C.card,C.line,8));
  fields.push({key:'main',label:'正事名称',max:80,value:mode==='edit'?s.drafts.mainEdit:s.drafts.main});
  n.push(button(mode==='edit'?'保存名称':'添加正事',mode==='edit'?'save-main-edit':'add-main',8,88,127,'red',24));
  if(mode==='edit'){var e=find(s.mainTasks,s.ui.leftEditId);n.push(button(e&&e.done?'恢复未完成':'选为当前',e&&e.done?'toggle-done-'+e.id:'select-main',8,119,127,false,23));if(e)n.push(button(s.pins.main===e.id?'取消置顶':'置顶','pin-'+e.id,8,151,62),button('删除','delete-'+e.id,75,151,60));}
  else n.push(txt('添加不会打断当前计时',8,132,9,C.dim,127,2));
 }else{var result=scrollRows(s,caps.mainItems,8,30,127,119,true,now,i.tz,caps);n=n.concat(result.nodes);if(result.batches){n.push(txt(result.range,8,145,8.5,C.dim,127));if(result.back)n.push(button('上一批','main-back',8,151,59));if(result.more)n.push(button('加载更多','main-more',72,151,63));}else n.push(txt('待办'+s.mainTasks.filter(active).length+'项 · 滚轮查看',8,164,9,C.dim,127));}
 var controlY=mode==='new'?147:183;
 if(s.timer.status==='running')n.push(button('暂停计时','pause',8,controlY,62),button('重置','reset-timer',76,controlY,60));
 else if(s.timer.status==='paused')n.push(button('继续计时','resume',8,controlY,62),button('重置','reset-timer',76,controlY,60));
 return n;
}
function rightHeader(s){var n=[bold(txt('随手',154,16,13,C.ink)),bold(txt('记',180,16,13,C.note))];
 if(s.ui.right==='list'||s.ui.right==='reminder-time'){n.push(box(203,0,178,23,C.card,null,12));TYPES.forEach(function(type,j){var x=204+j*59;if(type===s.type)n.push(box(x,2,57,19,C.button,null,10));n.push(Object.assign(txt(LABELS[type],x+28,16,11,type===s.type?C.note:C.muted),{align:'center',weight:type===s.type?700:400}),tap(x,0,57,23,'tab-'+type));});}
 else n.push(txt(s.ui.right==='reminder-time'?'提醒时间':s.ui.right==='idea-read'?'灵感全文':s.ui.right==='idea-edit'?(s.ui.append?'追加灵感':'记完整'):'编辑记录',211,16,11,C.muted,113),button('返回','right-back',342,0,39));return n;
}
function typeActions(s,y){return TYPES.map(function(type,j){return button(LABELS[type],'type-'+type,154+j*58,y,53,type===s.type?'green':false,20);});}
function rightList(s,i,now,h,fields,caps){var n=[],type=s.type,example=type==='task'?'比如：待会点个外卖':type==='reminder'?'比如：今晚20:00抢票，提前5分钟':'比如：突然想到某个功能可以这样改';
 n.push(txt(s.toast||example,154,39,10,C.muted,227),box(153,50,177,30,C.card,C.line,8));
 fields.push({key:'capture',label:type==='reminder'?'先写提醒内容':type==='idea'?'记录突然想到的灵感':'写下来，稍后再做',max:type==='idea'?200:80,value:s.drafts.capture});
 n.push(button(type==='reminder'?'设时间':'记下','add-note',334,51,47,'green',28));
 var result=scrollRows(s,caps.noteItems,154,86,227,h-119,false,now,i.tz,caps);n=n.concat(result.nodes);var fy=h-25;
 if(type==='task')n.push(button(s.pickedId?'做这件':'抽一件',s.pickedId?'start-side':'draw',154,fy,64,s.pickedId?'green':false));
 else if(type==='idea')n.push(button('展开写','expand-idea',154,fy,64));
 else n.push(txt('通知点关闭',154,fy+15,9,C.dim,79));
 if(type==='task'&&s.pickedId)n.push(button('↻','draw',223,fy,19));
 n.push(button(s.ui.listExpanded?'收起':'展开','toggle-list',246,fy,32));
 if(result.batches){n.push(txt('滚轮查看本批 '+result.range,154,fy-4,8.5,C.dim,227));if(result.back)n.push(button('上批','notes-back',316,fy,29));if(result.more)n.push(button('更多','notes-more',349,fy,32));}
 else if(!s.undo)n.push(Object.assign(txt('共'+result.count+'项',381,fy+15,9,C.dim,61),{align:'right'}));
 if(s.undo)n.push(button('撤销','undo-delete',282,fy,31));
 return n;
}
function whenLabel(at,tz){return new Date(at+offsetMinutes(tz,at)*60000).toISOString().slice(0,16).replace('T',' ');}
function wheelValue(s,now,tz){var at=parseWhen(s.drafts.when,now,tz);return at==null?now+600000:at;}
function changeWheel(s,id,now,tz){var at=wheelValue(s,now,tz),date=whenLabel(at,tz),day=date.slice(0,10),hour=Number(date.slice(11,13)),minute=Number(date.slice(14,16));
 if(/^wheel-day-\d{4}-\d{2}-\d{2}$/.test(id))day=id.slice(10);
 else if(/^wheel-hour-\d+$/.test(id)){hour=number(Number(id.slice(11)),hour,0,23);s.ui.hourHalf=hour>=12?1:0;}
 else if(/^wheel-minute-\d+$/.test(id))minute=number(Number(id.slice(13)),minute,0,59);
 else if(id==='wheel-minute-plus'){s.drafts.when=whenLabel(at+60000,tz);return;}
 else if(id==='wheel-minute-minus'){s.drafts.when=whenLabel(at-60000,tz);return;}
 s.drafts.when=day+' '+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
}
function wheelColumn(id,options,value,x,w,y){var rh=23,h=69,n=[box(x,y,w,h,C.card,null,8)],content=[];
 // Native scroll changes the viewport; a click commits the visible value.
 // Five-minute stops plus +/-1 give exact minute selection within SDK hit limits.
 options.forEach(function(o,j){var on=o.value===value,top=y+j*rh;content.push(box(x+2,top,w-4,rh-1,on?C.button:C.card,null,6),Object.assign(txt(o.label,x+w/2,top+16,12,on?C.note:C.muted,w-6),{align:'center',weight:on?700:400}),tap(x,top,w,rh,o.action));});
 n.push({id:'wheel-'+id+'-'+value,group:content,clip:[x,y,w,h],scroll:{axis:'y',content:Math.max(h,options.length*rh)}});return n;
}
function nearFirst(items,value){var index=items.map(function(o){return o.value;}).indexOf(value);if(index>1)return items.slice(index-1).concat(items.slice(0,index-1));return items;}
function reminderPanel(s,now,fields,tz){var e=find(s.notes,s.ui.rightEditId),manual=s.ui.timeMode==='text',n=[txt(s.toast||(manual?'本地时间：明天09:00 / 10分钟后':'本地时间 · 滚轮浏览，点击选中'),154,39,9.5,C.muted,227),box(153,50,177,30,C.card,C.line,8)];
 fields.push({key:'capture',label:manual?'提醒时间':'提醒事项',max:80,value:manual?s.drafts.when:s.drafts.capture});
 n.push(button(manual?'滚轮':'收起',manual?'when-wheel':'right-back',334,51,47,'green',28));
 if(manual){n.push(txt('事项：'+s.drafts.capture,154,101,11,C.ink,227,2),button('10分钟后','when-10',154,129,71),button('1小时后','when-hour',232,129,71),button('明天09:00','when-tomorrow',310,129,71));}
 else{var at=wheelValue(s,now,tz),date=whenLabel(at,tz),day=date.slice(0,10),hour=Number(date.slice(11,13)),minute=Number(date.slice(14,16)),days=[],hours=[],minutes=[],half=s.ui.hourHalf==null?(hour>=12?1:0):s.ui.hourHalf;
  var offset=s.ui.dayOffset||0;
  for(var j=0;j<7;j++){var d=dayAfter(localDay(now,tz),offset+j);days.push({value:d,label:offset+j===0?'今天':offset+j===1?'明天':d.slice(5),action:'wheel-day-'+d});}
  for(var j=0;j<12;j++){var v=half*12+j;hours.push({value:v,label:String(v).padStart(2,'0'),action:'wheel-hour-'+v});}
  for(var j=0;j<60;j+=5)minutes.push({value:j,label:String(j).padStart(2,'0'),action:'wheel-minute-'+j});
  if(minute%5)minutes.push({value:minute,label:String(minute).padStart(2,'0'),action:'wheel-minute-'+minute});minutes.sort(function(a,b){return a.value-b.value;});
  n.push(txt('日期',160,97,9,C.dim),txt('小时',246,97,9,C.dim),txt('分钟',319,97,9,C.dim));
  n=n.concat(wheelColumn('day',nearFirst(days,day),day,154,81,103),wheelColumn('hour',nearFirst(hours,hour),hour,243,62,103),wheelColumn('minute',nearFirst(minutes,minute),minute,313,68,103));
  n.push(button('‹','wheel-week-prev',154,178,24,false,18),button('›','wheel-week-next',183,178,24,false,18),button(half?'换上午':'换下午','wheel-hour-page',243,178,62,false,18),button('-1','wheel-minute-minus',313,178,31,false,18),button('+1','wheel-minute-plus',350,178,31,false,18));
  n.push(txt(localLabel(at,now,tz)+' 提醒',154,214,10,C.ink,166),button('输入时间','when-manual',321,201,60,false,18));
 }
 n.push(txt('提前提醒',154,manual?177:235,10,C.muted,100));var leadY=manual?186:243;
 if(s.ui.leadCustom)n.push(button('-1分','lead-minus',154,leadY,53),button('+1分','lead-plus',212,leadY,53),button('+1小时','lead-hour',270,leadY,57),button('预设','lead-presets',333,leadY,48));
 else{[0,5,15,60].forEach(function(v,j){n.push(button(v===0?'到点':v===60?'1小时':v+'分','lead-'+v,154+j*58,leadY,53,s.drafts.lead===v?'green':false,20));});n.push(button('自定义','lead-custom',324,leadY+25,57,false,18));}
 n.push(txt('提前 '+s.drafts.lead+' 分钟',154,leadY+39,9,C.muted,161));
 n.push(button('保存提醒','save-reminder',154,leadY+50,227,'green',25));
 if(e&&e.atMs&&e.atMs<=now)n.push(button('知道了','ack-reminder',154,leadY+82,107,false,20),button('10分钟后','snooze-reminder',269,leadY+82,112,false,20));
 return n;
}
function ideaSegments(value){var out=[],arr=Array.from(value);while(arr.length){out.push(arr.splice(0,200).join(''));}return out.length?out:[''];}
// Separate visual line layout from 200-character editing chunks. Paragraphs
// get a single dashed divider and a fixed 14px baseline gap, never guessed boxes.
function ideaReadPages(value){var rows=[],pages=[],page=[],count=0;
 String(value).replace(/\r\n?/g,'\n').split('\n').forEach(function(raw){
  if(!raw.trim()||raw.trim()==='-----'){if(rows.length&&rows[rows.length-1]!=='-----')rows.push('-----');return;}
  var row='',width=0;Array.from(raw).forEach(function(ch){var unit=/[\u0000-\u007F]/.test(ch)?0.6:1;if(width+unit>18&&row){rows.push(row);row='';width=0;}row+=ch;width+=unit;});if(row)rows.push(row);
 });
 rows.forEach(function(row){var n=Array.from(row).length;if(page.length&&(page.length>=45||count+n>1000)){pages.push(page);page=[];count=0;}page.push(row);count+=n;});
 if(page.length)pages.push(page);return pages.length?pages:[[]];
}
function ideaPanel(s,fields){var e=find(s.notes,s.ui.rightEditId),n=[];
 if(s.ui.right==='idea-edit'){
  var context=s.ui.append&&e?'接着：'+Array.from(e.text.trim()).slice(-18).join('').replace(/\s+/g,' '):'展开记录 · 每次编辑200字';
  n.push(txt(s.toast||context,154,39,10,C.muted,227),box(153,50,229,108,C.card,C.line,8));if(s.ui.append&&e)n.push(txt('-----',154,49,8,C.dim,227));
  fields.push({key:'edit',label:'灵感正文',max:200,multiline:true,value:s.drafts.edit});
  n.push(button('暂存草稿','save-idea-draft',154,166,86,false,26),button('保存灵感','save-edit',247,166,134,'green',26));
  if(e&&!s.ui.append)n.push(button('上一段','paragraph-prev',154,201,66),button('下一段','paragraph-next',226,201,66),txt((s.ui.paragraph+1)+' / '+ideaSegments(e.text).length,303,216,10,C.dim,78));
  n.push(txt('Ctrl+Enter暂存 · 保存后收起',154,239,9,C.dim,227));
 }else if(e){var pages=ideaReadPages(e.text),pageCount=pages.length;s.ui.ideaPage=Math.min(s.ui.ideaPage,pageCount-1);var contents=[];
  pages[s.ui.ideaPage].forEach(function(row,j){contents.push(txt(row,162,62+j*14,11,row==='-----'?C.dim:C.ink,208,1));});
  n.push(txt('灵感先留下，之后再完善',154,39,10,C.muted,227),box(154,48,227,143,C.card,null,8),{id:'idea-'+e.id+'-'+s.ui.ideaPage,group:contents,clip:[154,48,227,143],scroll:{axis:'y',content:Math.max(143,pages[s.ui.ideaPage].length*14+6)}});
  n.push(button('编辑','edit-idea',154,201,51),button('追加一段','append-idea',210,201,74,'green'));
  if(pageCount>1)n.push(button('‹','idea-prev',318,201,27),button('›','idea-next',350,201,31));
  n=n.concat(typeActions(s,235));
 }return n;
}
function taskEditor(s,fields){var e=find(s.notes,s.ui.rightEditId),n=[txt('改内容、换类型，或选为下一件',154,39,10,C.muted,227),box(153,50,177,30,C.card,C.line,8)];
 fields.push({key:'capture',label:'记录内容',max:80,value:s.drafts.capture});n.push(button('保存','save-edit',334,51,47,'green',28));if(e)n=n.concat(typeActions(s,95));
 if((e?e.type:s.type)==='reminder')n.push(button('设定提醒时间','reminder-time',154,130,227,'green',25));
 else n.push(button(e&&e.done?'恢复未完成':'选这件小事',e&&e.done?'toggle-done-'+e.id:'select-side',154,130,109,'green',25),button('转为正事','to-main',271,130,110,false,25));
 n.push(txt((e?e.type:s.type)==='reminder'?'确认内容后，再设定提醒时间':'小事有独立计时，做完再回到正事',154,177,9,C.dim,227));return n;
}
function pinnedTimer(s,i,now){var t=s.timer;if(t.status==='idle'||t.status==='finished'||t.status==='running'&&remainingMs(t,now)<=0)return null;var rest=t.kind==='rest',side=t.kind==='side',e=find(side?s.notes:s.mainTasks,t.taskId),color=rest?C.blue:side?C.note:C.accent,title=rest?'休息一下':e?text(e.text,5):'先记后办',nodes=[{circle:[9,11,6],stroke:color,width:1.5},line(9,11,9,7,color),line(9,11,12,12,color),txt(title,21,15,10,C.ink,53)],binds={};
 if(t.status==='running'){var end=Math.ceil(t.endAtMs/1000);binds.clock={countdown:{target_at:end,format:'HH:mm:ss'}};binds.live={counter:{start_value:0,per_second:1,start_at:Math.max(0,t.holdUntil-1),until:t.holdUntil,decimals:0}};nodes.push({group:[txt(fullTime(t.holdSeconds),80,15,11,color,75)],opacity:{bind:'live',map:[1,0]}},{group:[txt('{clock}',80,15,11,color,75)],opacity:{bind:'live'}});}
 else nodes.push(txt(t.status==='finished'?'本轮结束':'暂停 '+fullTime(t.remainingMs/1000),77,15,t.status==='paused'?9:11,color,78));
 return {canvas:{width:156,nodes:nodes,binds:binds}};
}
function renderPage(s,i,now,notice,caps){var timed=s.timer.status==='running'||s.timer.status==='paused',re=find(s.notes,s.ui.rightEditId),due=re&&re.atMs&&re.atMs<=now,height=s.ui.right==='reminder-time'?(s.ui.timeMode==='text'?(due?296:268):(due?352:324)):s.ui.right==='idea-read'||s.ui.right==='idea-edit'?264:s.ui.right==='task-edit'?184:s.ui.listExpanded?244:176;
 if(s.ui.right==='list'){var items=caps.noteItems,rh=s.type==='idea'?48:s.type==='reminder'?32:27,pin=items.some(function(e){return e.id===s.pins[s.type];}),batches=items.length>caps.notes||(s.ui.noteStart||0)>0;
  if(items.length)height=Math.max(height,119+rh*(pin&&items.length>1?2:1)+(batches?16:0)+(s.ui.menuId?25:0));}
 if((s.ui.left==='edit'||s.ui.left==='list')&&timed)height=Math.max(height,216);
 if(s.ui.settingsOpen){var fields=[],nodes=[box(0,0,387,184,C.bg)].concat(settingsPanel(s,i,fields)),actions=fields.length?[{id:'submit-capture',label:'保存时长'}]:[];var out={storage:s,canvas:{height:184,nodes:nodes},status:{state:'idle',label:'先记后办',summary:DESCRIPTION,fields:fields,actions:actions}},pinned=pinnedTimer(s,i,now);if(pinned)out.pinned=pinned;if(notice)out.notice=notice;return out;}
 var fields=[],binds={},nodes=[box(0,0,387,height,C.bg),line(144,2,144,height-6,'#242427',1)];
 nodes=nodes.concat(leftPanel(s,i,now,binds,fields,caps),rightHeader(s));
 if(s.ui.right==='list')nodes=nodes.concat(rightList(s,i,now,height,fields,caps));else if(s.ui.right==='reminder-time')nodes=nodes.concat(reminderPanel(s,now,fields,i.tz));else if(s.ui.right==='task-edit')nodes=nodes.concat(taskEditor(s,fields));else nodes=nodes.concat(ideaPanel(s,fields));
 // A footer below the controls keeps feedback and undo away from native inputs.
 // Feedback uses the existing subtitle/footer instead of extending the card.
 var actions=[];fields.forEach(function(f){actions.push({id:f.key==='main'?'submit-main':f.key==='capture'?'submit-capture':'save-idea-draft',label:f.key==='main'?'保存正事':f.key==='capture'?'保存记录':'暂存草稿'});});
 var out={storage:s,canvas:{height:height,nodes:nodes,binds:binds},status:{state:'idle',label:'先记后办',summary:DESCRIPTION,fields:fields,actions:actions}};var pinned=pinnedTimer(s,i,now);if(pinned)out.pinned=pinned;if(notice)out.notice=notice;return out;
}
function canvasCost(out){var hits=0,count=0;function walk(ns){ns.forEach(function(n){count++;if(n.hit)hits++;if(n.group)walk(n.group);});}walk(out.canvas.nodes);return {hits:hits,nodes:count};}
function render(s,i,now,notice){
 // Try the whole eligible list first (16 rows already exhaust 64 hits).
 // Only oversized screens need the cheap control-only measurement below.
 var mainItems=orderedMain(s),noteItems=orderedNotes(s),full={main:16,notes:16,mainItems:mainItems,noteItems:noteItems},minimumRowHits=(s.ui.left==='list'?mainItems.length*4:0)+(s.ui.right==='list'?noteItems.length*(s.type==='task'?5:4):0);
 // When rows alone exceed the budget, skip constructing a known-invalid trial.
 if(minimumRowHits<=64){var out=renderPage(s,i,now,notice,full),cost=canvasCost(out);if(cost.hits<=64&&cost.nodes<=1500)return out;}
 var base=renderPage(s,i,now,notice,{main:0,notes:0,measure:true,mainItems:mainItems,noteItems:noteItems}),available=64-canvasCost(base).hits,
 main=s.ui.left==='list'?mainItems:[],notes=s.ui.right==='list'?noteItems:[],
 caps={main:0,notes:0,mainItems:mainItems,noteItems:noteItems},weights={main:4,notes:s.type==='task'?5:4};
 if(s.ui.right==='list'&&s.type==='task'&&s.ui.menuId)available-=2;
 // A pin needs one fixed row plus a scrollable row when there are others.
 ['main','notes'].forEach(function(key){var items=key==='main'?main:notes,pin=key==='main'?s.pins.main:s.pins[s.type],fixed=items.some(function(e){return e.id===pin;});caps[key]=Math.min(items.length,fixed?2:1);available-=caps[key]*weights[key];});
 for(var j=0;j<32;j++){
  var canMain=caps.main<Math.min(16,main.length)&&available>=weights.main,canNotes=caps.notes<Math.min(16,notes.length)&&available>=weights.notes;
  if(!canMain&&!canNotes)break;
  var key=canMain&&(!canNotes||caps.main*weights.main<=caps.notes*weights.notes)?'main':'notes';caps[key]++;available-=weights[key];
 }
 return renderPage(s,i,now,notice,caps);
}
function refresh(i){var now=nowAt(i),s=load(i,now),notice=reconcile(s,now);return render(s,i,now,notice);}
function action(i){var now=nowAt(i),s=load(i,now);settleTimer(s,now);handle(s,i,now);var notice=reconcile(s,now);return render(s,i,now,notice);}
