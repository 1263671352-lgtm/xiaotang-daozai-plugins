// Deterministic virtual files and HTTP responses. No real logs, sockets or child processes.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const MiB = 1024 * 1024, now = Date.now();
const event = (type, payload, at=now) => JSON.stringify({timestamp:new Date(at).toISOString(),type,payload})+'\n';
const msg = payload => event('event_msg', payload);
const count = n => msg({type:'token_count',info:{total_token_usage:{input_tokens:n,output_tokens:0,cached_input_tokens:n/2,total_tokens:n},last_token_usage:{total_tokens:500},model_context_window:272000}});
const started = msg({type:'task_started'}), complete = msg({type:'task_complete'});
function file(id, text, size) {
    const bytes=Buffer.from(text);
    return {size:size||bytes.length,parts:[{at:(size||bytes.length)-bytes.length,bytes}],mtime:now,ino:id};
}
function append(f,text,gap=0) {
    const bytes=Buffer.from(text);f.parts.push({at:f.size+gap,bytes});f.size+=gap+bytes.length;f.mtime++;
}
function harness(files, entryCount=files.length, boot=now, extraFiles=[]) {
    const home=path.resolve('synthetic-only');
    const sessions=path.join(home,'sessions');
    const folder=path.join(sessions,...new Date(now).toISOString().slice(0,10).split('-'));
    const name=i=>'rollout-'+String(i).padStart(3,'0')+'.jsonl';
    const map=new Map(files.map((f,i)=>[path.join(folder,name(i)),f]));
    for (const [relative,f] of extraFiles) map.set(path.join(sessions,relative),f);
    const directories=new Set([home,sessions]),visited=new Set();
    for(const file of map.keys()) {
        for(let dir=path.dirname(file);dir.startsWith(home)&&dir!==home;dir=path.dirname(dir)) directories.add(dir);
    }
    let handler,timer,metrics,reads,watchChange,pending;
    function reset(){metrics={bytes:0,max:0};reads=new Map();}reset();
    const virtualFs={
        opendirSync(dir){
            visited.add(dir);
            if(dir!==folder)throw Object.assign(Error('missing'),{code:'ENOENT'});
            let i=0;
            return {readSync(){if(i>=entryCount)return null;return {name:i<files.length?name(i++):'ignored-'+i++,isFile:()=>true};},closeSync(){}};
        },
        lstatSync(name){
            if(directories.has(name))return {isDirectory:()=>true,isFile:()=>false,isSymbolicLink:()=>false};
            const f=map.get(name);if(!f)throw Error('not synthetic');
            return {size:f.size,mtimeMs:f.mtime,ino:f.ino,dev:1,isFile:()=>true,isDirectory:()=>false,isSymbolicLink:()=>false};
        },
        openSync(name){assert(map.has(name),'Unexpected log path');return name;},closeSync(){},
        readSync(fd,buffer,offset,length,position){
            const f=map.get(fd),n=Math.min(length,f.size-position);buffer.fill(32,offset,offset+n);
            for(const part of f.parts){const start=Math.max(position,part.at),end=Math.min(position+n,part.at+part.bytes.length);if(end>start)part.bytes.copy(buffer,offset+start-position,start-part.at,end-part.at);}
            metrics.bytes+=n;reads.set(fd,(reads.get(fd)||0)+n);metrics.max=Math.max(metrics.max,reads.get(fd));return n;
        },
        watch(dir,options,callback){
            assert.equal(dir,sessions);assert.equal(options.recursive,true);watchChange=callback;
            return {on(){},close(){}};
        }
    };
    const virtualHttp={createServer(fn){handler=fn;return {on(){},listen(port,host,fn){assert.equal(host,'127.0.0.1');fn();},close(){}};}};
    const context={Buffer,Date:class extends Date {static now(){return boot;}},Map,Set,console:{log(){},error(){}},
        process:{argv:['node','main.js','--bridge','--home',home,'--port','17864'],env:{},pid:12345,on(){}},
        require(name){return {'node:fs':virtualFs,'node:path':path,'node:os':{homedir:()=>home},'node:http':virtualHttp}[name];},
        setInterval(fn){timer=fn;return 1;},clearInterval(){},setTimeout(fn){pending=fn;return 2;},clearTimeout(){pending=null;}};
    vm.runInNewContext(main,context);
    function get(url,headers={}) {
        let status,data;
        handler({url,method:'GET',headers:{host:'127.0.0.1:17864',...headers}}, {writeHead(s){status=s;},end(text){data=text;}});
        return {status,data:data&&JSON.parse(data)};
    }
    return {get,metrics:()=>metrics,visited:dir=>visited.has(path.join(sessions,dir)),
        change(relative){watchChange('change',relative);},
        tick(){reset();const update=pending||timer;pending=null;update();return get('/codex').data;}};
}
let f=file(1,started+count(100)+complete+started+count(150)),h=harness([f]);
assert.equal(h.get('/codex').data.tasks[0].turnUsage.totalTokens,50);
append(f,count(175));assert.equal(h.tick().tasks[0].turnUsage.totalTokens,75);
console.log('PASS complete replay and contiguous increment preserve round deltas');
append(f,'\n'+started+count(10000),4*MiB);
let out=h.tick();assert.equal(out.tasks[0].turnUsage,null);assert.equal(out.tasks[0].usage.totalTokens,10000);
assert(h.metrics().max<=2*MiB);assert.equal(h.get('/health').data.scan.maxFileBytes,h.metrics().max);
console.log('PASS oversized increment invalidates baseline without cumulative fallback');
append(f,complete+started+count(10025));out=h.tick();assert.equal(out.tasks[0].turnUsage.totalTokens,25);assert.equal(out.error,'');
console.log('PASS later observed start after known counter restores accounting');
h=harness([file(2,count(9000))]);assert.equal(h.get('/codex').data.tasks[0].turnUsage,null);
console.log('PASS missing round start is unknown');
h=harness([file(3,'\n'+started+count(8000)+complete,64*MiB)]);
out=h.get('/codex').data;assert.equal(out.tasks[0].turnUsage,null);assert(h.metrics().max<=2*MiB);assert(out.error);
console.log('PASS virtual 64 MiB cold start obeys 2 MiB limit');
const many=Array.from({length:32},(_,i)=>file(i+20,'\n'+started+count(90000+i),64*MiB));h=harness(many);
for(let i=0;i<8;i++){
    if(i)h.tick();assert(h.metrics().bytes<=8*MiB);assert(h.metrics().max<=2*MiB);
    assert.equal(h.get('/health').data.scan.bytesRead,h.metrics().bytes);
}
assert(h.get('/codex').data.tasks.every(t=>t.usage));assert(h.get('/codex').data.tasks.every(t=>t.turnUsage===null));
console.log('PASS 32 x 64 MiB virtual logs: 8 MiB per scan, deferred files eventually read');
const burst=Array.from({length:5},(_,i)=>file(i+60,started+count(100)));
h=harness(burst);
for(let i=0;i<5;i++)append(burst[i],'\n'+started+count(5000),i<3?3*MiB:i===3?1.5*MiB:MiB);
out=h.tick();assert.equal(h.metrics().bytes,8*MiB);assert.equal(out.tasks.find(t=>t.id==='rollout-004').turnUsage,null);
console.log('PASS aggregate budget clips an otherwise small increment without using its prior baseline');
f=file(4,started+count(100));h=harness([f]);append(f,'x'.repeat(70*1024)+'\n'+count(200));
out=h.tick();assert.equal(out.tasks[0].turnUsage,null);assert(out.error);
append(f,complete+started+count(220));out=h.tick();assert.equal(out.tasks[0].turnUsage.totalTokens,20);assert.equal(out.error,'');
console.log('PASS oversized line invalidates accounting until next known round');
f=file(5,started+count(100));h=harness([f]);append(f,'{bad json}\n'+count(200));assert.equal(h.tick().tasks[0].turnUsage,null);
console.log('PASS malformed line cannot retain a previous baseline');
f=file(6,started+count(100));h=harness([f]);
const unicode=Buffer.from(event('turn_context',{cwd:'D:/合成项目'})),cut=unicode.indexOf(Buffer.from('合'))+1;
f.parts.push({at:f.size,bytes:unicode.subarray(0,cut)});f.size+=cut;f.mtime++;h.tick();
f.parts.push({at:f.size,bytes:unicode.subarray(cut)});f.size+=unicode.length-cut;f.mtime++;
assert.equal(h.tick().tasks[0].project,'合成项目');console.log('PASS split UTF-8 event survives an increment boundary');
h=harness([],5000);assert.equal(h.get('/health').data.scan.entriesExamined,4096);console.log('PASS bounded directory enumeration');
const message='SYNTHETIC_MESSAGE_SENTINEL',argumentsText='SYNTHETIC_ARGUMENT_SENTINEL';
f=file(7,event('session_meta',{id:'synthetic-id',cwd:'D:/private/short-name'})+started+msg({type:'user_message',message})+
    event('response_item',{type:'message',content:[{text:message}]})+
    event('response_item',{type:'function_call',name:'shell',arguments:JSON.stringify({command:argumentsText})})+
    event('response_item',{type:'function_call',name:'update_plan',arguments:JSON.stringify({plan:[{status:'completed',step:message}]})})+count(120)+
    msg({type:'task_complete',last_agent_message:message,arguments:argumentsText}));
h=harness([f]);
for(const url of ['/codex','/health']){const text=JSON.stringify(h.get(url).data);assert(!text.includes(message));assert(!text.includes(argumentsText));assert(!text.includes('D:/private'));}
assert.deepEqual(Object.keys(h.get('/codex').data.tasks[0]).sort(),['id','project','status','updatedAt','startedAt','completedAt','done','total','usage','turnUsage','usageAt'].sort());
assert.deepEqual(h.get('/codex').data.completions,[{id:'synthetic-id',project:'short-name',at:now}]);
assert.equal(h.get('/codex').status,200);assert.equal(h.get('/codex',{origin:'https://synthetic.example'}).status,403);
console.log('PASS output excludes message/tool/full-path sentinels; same-machine client can read port');
f=file(8,event('event_msg',{type:'task_started'},now-3600000));
h=harness([f]);assert.equal(h.get('/codex').data.tasks[0].updatedAt,now-3600000);
f.mtime++;assert.equal(h.tick().tasks[0].updatedAt,now-3600000);
console.log('PASS copying or touching a log does not make an old task active');

const quota=(primary,at)=>event('event_msg',{type:'token_count',rate_limits:{limit_id:'codex',primary,secondary:null}},at);
f=file(9,started+quota({window_minutes:300,used_percent:12,resets_at:Math.floor(now/1000)+3600},now-5000));h=harness([f]);
append(f,quota(null,now)+quota({used_percent:200},now)+quota({used_percent:77},now-6000));out=h.tick();
assert.equal(out.windows[0].remainingPct,88);assert.equal(out.quotaAt,now-5000);
append(f,quota({window_minutes:300,used_percent:14,resets_at:argumentsText},now));out=h.tick();
assert.equal(out.windows[0].remainingPct,86);assert.equal(out.quotaAt,now);assert.equal(out.windows[0].resetAt,null);
console.log('PASS empty or older quota reports preserve the last valid sample and timestamp');

const meta=event('session_meta',{id:'demo',cwd:'X:/private/project'});
const finish=at=>event('event_msg',{type:'turn_complete'},at);
f=file(10,meta+started);const copy=file(11,meta+event('event_msg',{type:'task_started'},now-3000));
h=harness([f,copy]);const initial=h.get('/codex').data;
assert.equal(h.get('/health').data.version,'1.12.0');assert.equal(initial.bridgeVersion,'1.12.0');
assert.equal(initial.tasks[0].startedAt,now);assert.equal(initial.completionCursor,0);assert.equal(typeof initial.completionEpoch,'string');
append(f,finish(now-1000)+started+finish(now-2000)+started);
append(copy,finish(now-1000));out=h.tick();
assert.equal(out.tasks[0].status,'running');assert.equal(out.completionEpoch,initial.completionEpoch);
assert.equal(out.completionCursor,2);assert.deepEqual(out.completions.map(e=>e.at),[now-1000,now-2000]);
assert.equal(h.tick().completionCursor,2);
assert.notEqual(harness([f,copy],2,now+1).get('/codex').data.completionEpoch,initial.completionEpoch);
console.log('PASS late completions and multiple rounds use an arrival cursor, deduplicated across copies');

append(f,Array.from({length:600},(_,i)=>finish(now+i+1)).join(''));out=h.tick();
assert.equal(out.completionCursor,602);assert.equal(out.completions.length,32);
assert.deepEqual(out.completions.map(e=>e.at),Array.from({length:32},(_,i)=>now+569+i));
f.mtime++;assert.equal(h.tick().completionCursor,602);
append(f,'\n'+finish(now+601),3*MiB);out=h.tick();
assert.equal(out.completionCursor,603);assert.deepEqual(out.completions.at(-1),{id:'demo',project:'project',at:now+601});
console.log('PASS bounded completion queue survives full replays and oversized increments');

const delayed=file(16,meta+finish(now-3000));
h=harness([...Array.from({length:4},(_,i)=>file(i+12,'\n'+started,3*MiB)),delayed]);
assert.equal(h.get('/health').data.scan.deferredFiles,1);out=h.tick();
assert.equal(out.tasks.find(t=>t.id==='demo').completedAt,now-3000);assert.equal(out.completionCursor,0);
append(delayed,started+finish(now-500));assert.equal(h.tick().completionCursor,1);
console.log('PASS deferred cold history does not create a new notification');

// A session's directory is its creation date, not necessarily its last activity.
const oldDate=new Date(now-11*86400000).toISOString().slice(0,10);
const oldDir=path.join(...oldDate.split('-')),oldId='01900000-0000-7000-8000-000000000001';
const oldName=path.join(oldDir,'rollout-'+oldDate+'T12-30-00-'+oldId+'.jsonl');
const outside=path.join('..',oldName),inactive=oldName.replace('0001.jsonl','0002.jsonl');
const oldFile=file(17,'\n'+finish(now-11*86400000),64*MiB);
h=harness([],0,now,[[oldName,oldFile],[inactive,file(18,started)],[outside,file(19,started)]]);
assert.deepEqual(h.get('/codex').data.tasks,[]);assert.equal(h.metrics().bytes,0);assert(!h.visited(oldDir));
h.change(outside);assert.deepEqual(h.tick().tasks,[]);assert.equal(h.metrics().bytes,0);
append(oldFile,started+count(325));h.change(oldName);h.change(oldName);out=h.tick();
assert.equal(out.tasks.length,1);assert.equal(out.tasks[0].id,oldId);assert.equal(out.tasks[0].status,'running');
assert.equal(out.completionCursor,0);assert(!h.visited(oldDir));
assert(h.metrics().bytes>0&&h.metrics().max<=2*MiB&&h.metrics().bytes<=8*MiB);
assert.equal(h.get('/health').data.scan.bytesRead,h.metrics().bytes);
append(oldFile,finish(now+1000));h.change(oldName);out=h.tick();
assert.equal(out.tasks[0].status,'completed');assert.equal(out.completionCursor,1);
assert.deepEqual(out.completions.map(e=>[e.id,e.at]),[[oldId,now+1000]]);
h.change(oldName);assert.equal(h.tick().completionCursor,1);assert.equal(h.metrics().bytes,0);
console.log('PASS recursive watch tracks only the changed 11-day-old session within scan budgets');
console.log('All 18 synthetic bridge checks passed; no real log, socket or child process used.');
