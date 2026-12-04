// Real Daozai --plugin-test capacity replay. Node built-ins only; synthetic data.
// node fixtures/native-capacity.cjs --host C:/path/daozai.exe --out C:/Temp/replay --repeat 20
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const opts={};
for(let n=2;n<process.argv.length;n+=2)opts[process.argv[n].replace(/^--/,'')]=process.argv[n+1];
if(!opts.host||!opts.out)throw Error('Required: --host <official daozai.exe> --out <new synthetic output directory>');
const host=path.resolve(opts.host),root=path.resolve(opts['plugin-root']||path.join(__dirname,'..')),outdir=path.resolve(opts.out),repeat=Number(opts.repeat||12);
assert(Number.isInteger(repeat)&&repeat>=1&&repeat<=100);
assert(!fs.existsSync(outdir),'Use a new output directory so results cannot overwrite another run');
fs.mkdirSync(outdir,{recursive:true});fs.mkdirSync(path.join(outdir,'inputs'));fs.mkdirSync(path.join(outdir,'failures'));
const source=fs.readFileSync(path.join(root,'main.js'),'utf8'),manifest=JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8')),ctx=vm.createContext({});
vm.runInContext(source,ctx);const clone=v=>JSON.parse(JSON.stringify(v)),T=Date.parse('2026-12-04T02:00:00Z'),settings={focus_minutes:'25',side_minutes:'10',rest_minutes:'5'};
const proxy=path.join(outdir,'action-probe');fs.mkdirSync(proxy);
for(const f of ['plugin.json','cover.png','settings.svg'])fs.copyFileSync(path.join(root,f),path.join(proxy,f));
const byteVectors=()=>['\ud800','\udc00','\ud800X\udc00','😀','aé中😀\ud800\n"\\',{['\ud800X']:'\udc00😀'}];
const proxyTail=[
 'var __capacityRefresh=refresh;',
 'refresh=function(i){var probe=i.storage&&i.storage.__capacityProbe;if(!probe)return __capacityRefresh(i);delete i.storage.__capacityProbe;',
 'if(probe.id==="__bytes"){var vectors=["\\ud800","\\udc00","\\ud800X\\udc00","😀","aé中😀\\ud800\\n\\"\\\\"];var obj={};obj["\\ud800X"]="\\udc00😀";vectors.push(obj);var output=__capacityRefresh(i);output.status.summary=JSON.stringify(vectors.map(bytes));return output;}',
 'i.action=probe;return action(i);};'
].join('\n');
fs.writeFileSync(path.join(proxy,'main.js'),source+'\n'+proxyTail);
function seed(count,type='task',emoji=false){
 const s=clone(ctx.initial());s.ui.left='list';s.ui.listExpanded=true;s.selectedMain='n1';s.type=type;s.nextId=2000;
 function entry(j,note){
  const prefix='合成事项'+String(j).padStart(3,'0').replace(/\d/g,c=>'〇一二三四五六七八九'[Number(c)]);
  const text=emoji?('😀'.repeat(79)+'甲'):(prefix+'中文内容'.repeat(18)+'文');
  assert.equal(Array.from(text).length,80);
  return Object.assign({id:'n'+(note?1001+j:1+j),type:note?type:'task',text,done:false,deletedAt:0,createdAt:T-j},
   note?{atMs:type==='reminder'?T+3600000+j*60000:0,leadMinutes:0,earlySentAt:0,dueSentAt:0}:{savedMs:0,savedDuration:0});
 }
 s.mainTasks=Array.from({length:count},(_,j)=>entry(j,false));s.notes=Array.from({length:count},(_,j)=>entry(j,true));return s;
}
function flatten(output){const list=[];function visit(ns){for(const n of ns){list.push(n);if(n.group)visit(n.group);}}visit(output.canvas.nodes);return list;}
function actions(output){return flatten(output).filter(n=>n.hit).map(n=>n.hit.action);}
function preserved(before,after,allowedDrops=new Set(),allowedTextChanges=new Set()){
 for(const key of ['mainTasks','notes']){
  const found=new Map(after[key].map(e=>[e.id,e]));
  for(const e of before[key])if(!allowedDrops.has(e.id)){assert(found.has(e.id),'lost '+e.id);if(!allowedTextChanges.has(e.id))assert.equal(found.get(e.id).text,e.text,'changed text '+e.id);}
 }
}
const reports=[],failures=[];
function native(name,s,probe,keepInput=false){
 const input=clone(s);if(probe)input.__capacityProbe=probe;
 const filename=path.join(outdir,'inputs',keepInput?name+'.json':'current-action.json');
 fs.writeFileSync(filename,JSON.stringify({now:T,settings,storage:input}));
 const packageRoot=probe?proxy:root,start=Date.now();
 const run=cp.spawnSync(host,['--plugin-test',path.join(packageRoot,'plugin.json'),'--input',filename],{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
 const text=run.stdout||'',match=/([0-9]+(?:\.[0-9]+)?) ms/.exec(text),record={name,exit:run.status,elapsedMs:match?Number(match[1]):null,wallMs:Date.now()-start,storageBeforeBytes:Buffer.byteLength(JSON.stringify(s))};
 reports.push(record);
 try{
  assert.equal(run.status,0,(run.stderr||String(run.error||'native test failed')).split(/\r?\n/)[0]);
  const line=text.split(/\r?\n/).find(v=>v.startsWith('{'));assert(line,'no native JSON output');
  const output=JSON.parse(line),nodes=flatten(output);
  assert(nodes.filter(n=>n.hit).length<=64,'hit budget');assert(nodes.length<=1500,'node budget');
  const payload={...output};delete payload.storage;assert(Buffer.byteLength(JSON.stringify(payload))<=65536,'canvas payload budget');
  assert(Buffer.byteLength(JSON.stringify(output.storage))<=256*1024,'storage hard limit');
  record.storageAfterBytes=Buffer.byteLength(JSON.stringify(output.storage));
  record.mainCount=output.storage.mainTasks.length;record.noteCount=output.storage.notes.length;
  return output;
 }catch(error){
  record.error=error.message;failures.push(record);
  fs.writeFileSync(path.join(outdir,'failures',name+'.stdout.txt'),text);
  fs.writeFileSync(path.join(outdir,'failures',name+'.stderr.txt'),run.stderr||String(run.error||error));
  console.error('FAIL '+name+': '+error.message);return null;
 }
}
function checked(name,s,probe,options={}){
 const output=native(name,s,probe,options.keepInput);
 if(output){
  try{preserved(s,output.storage,options.allowedDrops,options.allowedTextChanges);if(options.check)options.check(output);}
  catch(error){const record=reports[reports.length-1];record.error=error.message;failures.push(record);console.error('FAIL '+name+': '+error.message);return null;}
 }
 return output;
}
for(const count of [150,270,295,300,310,330]){
 const initial=seed(count);
 for(let j=0;j<repeat;j++)checked('open-'+count+'-'+j,initial,null,{keepInput:j===0});
 console.log('open '+count+' x '+repeat+' completed');
}
for(const type of ['reminder','idea']){
 const initial=seed(270,type);
 for(let j=0;j<Math.max(3,Math.ceil(repeat/2));j++)checked('type-'+type+'-'+j,initial,null,{keepInput:j===0});
}
for(let j=0;j<Math.max(3,Math.ceil(repeat/2));j++)checked('emoji-'+j,seed(270,'task',true),null,{keepInput:j===0});
{
 const initial=seed(270),expected=byteVectors().map(v=>Buffer.byteLength(JSON.stringify(v)));
 checked('native-utf8-vectors',initial,{id:'__bytes',form:{}},{check:output=>assert.deepEqual(JSON.parse(output.status.summary),expected)});
}
function moveAll(name,initial,side){
 let output=initial;const seen=new Set(),list=side==='main'?'mainTasks':'notes',next=side==='main'?'main-more':'notes-more';
 for(let n=0;n<200;n++){
  const ids=new Set(output.storage[list].map(e=>e.id));
  for(const id of actions(output))if(id.startsWith('toggle-done-')&&ids.has(id.slice(12)))seen.add(id.slice(12));
  if(!actions(output).includes(next)){assert.equal(seen.size,ids.size,'inaccessible '+side+' records');return output;}
  output=checked(name+'-'+n,output.storage,{id:next,form:{}});if(!output)return null;
 }
 throw Error('batch replay did not terminate');
}
try{
 let output=checked('legacy-open',seed(330),null);
 if(output)output=moveAll('legacy-notes-batch',output,'notes');
 if(output)output=moveAll('legacy-main-batch',output,'main');
 if(output)console.log('Both legacy lists: every record reached through native batch actions');
}catch(error){failures.push({name:'legacy-batch-pipeline',error:error.message});console.error(error.message);}
try{
 let output=checked('cleanup-open',seed(330),null),recoveredSpace=false;
 if(output){
  const state=output.storage;
  output=checked('legacy-reject-add',state,{id:'add-note',form:{capture:'新合成事项'}},{check:o=>{assert.equal(o.storage.notes.length,state.notes.length);assert.equal(o.storage.drafts.capture,'新合成事项');}});
 }
 if(output)output=checked('cleanup-delete-1',output.storage,{id:'delete-n1001',form:{}},{check:o=>assert(o.storage.notes.find(e=>e.id==='n1001').deletedAt)});
 if(output)output=checked('cleanup-undo-1',output.storage,{id:'undo-delete',form:{}},{check:o=>assert(!o.storage.notes.find(e=>e.id==='n1001').deletedAt)});
 let previous=null;
 for(let j=0;output&&j<80;j++){
  const id='n'+(1001+j),allow=previous?new Set([previous]):new Set();
  output=checked('cleanup-remove-'+j,output.storage,{id:'delete-'+id,form:{}},{allowedDrops:allow});
  previous=id;
  // Once below the soft admission budget with room for an item and its draft,
  // verify real native add/undo keeps both existing and newly-added records.
  if(output&&Buffer.byteLength(JSON.stringify(output.storage))<218*1024){
   const before=output.storage;
   output=checked('cleanup-new-space',before,{id:'add-note',form:{capture:'清理后的合成新事项'}},{check:o=>assert(o.storage.notes.some(e=>e.text==='清理后的合成新事项'))});
   if(output)output=checked('cleanup-undo-after-new',output.storage,{id:'undo-delete',form:{}},{check:o=>{assert(!o.storage.notes.find(e=>e.id===previous).deletedAt);assert(o.storage.notes.some(e=>e.text==='清理后的合成新事项'));assert.equal(o.storage.undo,null);}});
   recoveredSpace=Boolean(output);break;
  }
 }
 if(output){assert(recoveredSpace,'cleanup never recovered enough space for a new record');console.log('Legacy cleanup: delete, undo, free space, add and undo-after-new completed');}
}catch(error){failures.push({name:'cleanup-pipeline',error:error.message});console.error(error.message);}
try{
 let output=checked('admission-open',seed(298),null),blocked=false;
 for(let j=0;output&&j<10;j++){
  const before=output.storage,body='边界新增'.repeat(20);
  output=checked('admission-add-'+j,before,{id:'add-note',form:{capture:body}});
  if(output&&output.storage.notes.length===before.notes.length){
   assert.equal(output.storage.drafts.capture,body);blocked=true;break;
  }
 }
 if(output){
  assert(blocked,'soft admission limit was not enforced');
  const ids=new Set(output.storage.notes.filter(e=>!e.deletedAt).map(e=>e.id));
  const deleteId=actions(output).find(id=>id.startsWith('delete-')&&ids.has(id.slice(7)));
  assert(deleteId,'no visible note available for cleanup');
  output=checked('admission-delete',output.storage,{id:deleteId,form:{}});
  if(output){
   const before=output.storage;
   output=checked('admission-add-after-delete',before,{id:'add-note',form:{capture:'恢复空间后的新记录'}},{check:o=>assert.equal(o.storage.notes.length,before.notes.length+1)});
   if(output)output=checked('admission-undo-after-new',output.storage,{id:'undo-delete',form:{}},{check:o=>{assert(o.storage.notes.some(e=>e.text==='恢复空间后的新记录'));const restored=o.storage.notes.find(e=>e.id===deleteId.slice(7));assert(restored&&!restored.deletedAt);assert.equal(o.storage.undo,null);}});
  }
 }
}catch(error){failures.push({name:'admission-pipeline',error:error.message});console.error(error.message);}
for(const kind of ['add','edit','delete']){
 for(let j=0;j<Math.max(6,Math.ceil(repeat/2));j++){
  const initial=seed(270);let probe;
  if(kind==='add')probe={id:'add-note',form:{capture:'新增合成事项'}};
  else if(kind==='delete')probe={id:'delete-n1',form:{}};
  else{initial.ui.left='edit';initial.ui.leftEditId='n1';probe={id:'save-main-edit',form:{main:'编辑后的合成事项'}};}
  checked('action-'+kind+'-'+j,initial,probe,{allowedTextChanges:kind==='edit'?new Set(['n1']):new Set(),check:o=>{
   if(kind==='add')assert(o.storage.notes.some(e=>e.text==='新增合成事项'));
   else if(kind==='delete')assert(o.storage.mainTasks.find(e=>e.id==='n1').deletedAt);
   else assert.equal(o.storage.mainTasks.find(e=>e.id==='n1').text,'编辑后的合成事项');
  }});
 }
}
const successful=reports.filter(r=>!r.error&&r.elapsedMs!=null),values=successful.map(r=>r.elapsedMs).sort((a,b)=>a-b);
const summary={version:manifest.version,host,hostSha256:crypto.createHash('sha256').update(fs.readFileSync(host)).digest('hex'),repeat,invocations:reports.length,failures:failures.length,
 elapsedMs:{min:values[0],median:values[Math.floor(values.length/2)],p95:values[Math.min(values.length-1,Math.ceil(values.length*.95)-1)],max:values[values.length-1]},reports,errors:failures};
fs.writeFileSync(path.join(outdir,'report.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify({version:summary.version,invocations:summary.invocations,failures:summary.failures,elapsedMs:summary.elapsedMs,report:path.join(outdir,'report.json')}));
if(failures.length)process.exitCode=1;
