process.chdir(require('path').join(__dirname,'..'));const read_=require('fs').readFileSync;require('fs').readFileSync=(f,e)=>read_(({'Scripts.html':'js/app.js','FeedbackUI.html':'js/feedback.js','AnalyticsUI.html':'js/analytics.js'})[f]||(/\.gs$/.test(f)?'apps-script/'+f:f),e);
/** Mock Google services: no live database or Drive writes. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const props=new Map(),cache=new Map(),files=new Map(),folders=new Map(),triggers=[],sent=[];
let rows=[[]],sheet=null,folder=null,n=0;
function range(row,col,num=1,width=1){
 return {getValues(){return Array.from({length:num},(_,i)=>Array.from({length:width},(_,j)=>rows[row+i-1]?.[col+j-1]??''))},
 setValues(v){v.forEach((r,i)=>{rows[row+i-1]??=[];r.forEach((x,j)=>rows[row+i-1][col+j-1]=typeof x==='string'&&/^'[=+\-@]/.test(x)?x.slice(1):x)});return this},setNumberFormat(){return this},setFontWeight(){return this}};
}
const sh={getRange:range,getLastRow:()=>rows.length,getMaxRows:()=>100,insertRowsAfter(){},setFrozenRows(){},deleteRow(i){rows.splice(i-1,1)}};
const ss={getSheetByName:()=>sheet,insertSheet:()=>sheet=sh},p={getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v)};
const members={admin:{id:'a',name:'Bill',email:'owner@example.com',role:'Admin',status:'Active'},core:{id:'c',name:'Tim',email:'core@example.com',role:'Core',status:'Active'},guest:{id:'g',name:'Guest',email:'guest@example.com',role:'Guest',status:'Active'},suspended:{id:'s',name:'Suspended',email:'s@example.com',role:'Core',status:'Suspended'}};
const ctx=vm.createContext({siteUrl_:()=>'https://example.test/',console,Date,Math,Number,Object,String,Array,Set,Map,Error,JSON,
 SpreadsheetApp:{flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},PropertiesService:{getScriptProperties:()=>p},
 DriveApp:{Access:{PRIVATE:'private'},Permission:{NONE:'none'},createFolder:()=>folder={getId:()=> 'folder',setSharing:(a,b)=>{assert.equal(a,'private');assert.equal(b,'none')},createFile:blob=>{const id='photo'+(++n);const f={getId:()=>id,getBlob:()=>blob,setTrashed:v=>f.trashed=v};files.set(id,f);return f}},getFolderById:()=>folder,getFileById:id=>files.get(id)},
 Utilities:{base64Decode:s=>[...Buffer.from(s,'base64')].map(i=>i>127?i-256:i),base64Encode:b=>Buffer.from(b).toString('base64'),newBlob:(bytes,type)=>({getBytes:()=>bytes,getContentType:()=>type}),formatDate:()=> 'date',getUuid:()=> '12345678-aaaa-bbbb-cccc'},
 Session:{getScriptTimeZone:()=> 'America/Toronto'},Logger:{log(){}},
 ScriptApp:{getProjectTriggers:()=>triggers,deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),newTrigger:n=>({timeBased(){return this},everyDays(){return this},atHour(){return this},create(){triggers.push({getHandlerFunction:()=>n})}})},MailApp:{sendEmail:m=>sent.push(m)},
 db_:()=>ss,assertSchema_:()=>{},member_:s=>{if(!members[s])throw Error('Invalid authentication');return members[s]},core_:m=>['Admin','Core'].includes(m.role)&&m.status==='Active',all_:()=>Object.values(members),prop_:()=> 'https://example.test/exec'});
vm.runInContext(fs.readFileSync('Feedback.gs','utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
const api=(session,action,data={})=>JSON.parse(run('JSON.stringify(fbApi('+JSON.stringify({session,action,...data})+'))'));
assert.equal(run('fbSetup_()'),'SUCCESS: Feedback ready');assert.equal(run('fbSetup_()'),'SUCCESS: Feedback ready');assert.equal(rows[0].length,19);assert.equal(props.get('FB_FOLDER_ID'),'folder');
const bug=api('guest','fbAdd',{item:{type:'bug',title:'=1+1',text:'<b>hi</b>',img:'data:image/jpeg;base64,/9j/AA==',ver:'v1.8.1',page:'Catalogue',device:'iOS · Safari · 390×844'}});
assert.deepEqual(bug,{ok:true,item:{id:'B-1'}});assert.equal(rows[1][3],'=1+1');assert.equal(rows[1][4],'<b>hi</b>');assert.equal(rows[1][18],'guest@example.com');
const idea=api('core','fbAdd',{item:{type:'idea',text:'An idea'}});assert.equal(idea.item.id,'I-1');assert(!Object.hasOwn(idea.item,'email'));
for(const a of ['fbList','fbImage','fbVote','fbComment','fbUpdate','fbBulk','fbDelete','fbSetDigest'])assert.equal(api('guest',a,{id:'B-1',file:'photo1',code:'fake',owner:true}).ok,false,a);
assert.equal(api('suspended','fbList').ok,false);assert.equal(api('invalid','fbAdd',{item:{text:'test'}}).ok,false);
const board=api('core','fbList');assert.equal(board.owner,false);assert.equal(board.items.length,2);assert(!JSON.stringify(board).includes('@example.com'));
assert.equal(api('core','fbImage',{file:'photo1'}).ok,true);assert.equal(api('core','fbImage',{file:'unknown'}).ok,false);
assert.deepEqual(api('core','fbVote',{id:'B-1',name:'Fake'}).item.votes,['Tim']);assert.deepEqual(api('core','fbVote',{id:'B-1'}).item.votes,[]);
assert.equal(api('core','fbComment',{id:'B-1',kind:'works'}).ok,false);
assert.equal(api('core','fbComment',{id:'B-1',text:'<img onerror=bad>'}).item.comments[0].by,'Tim');
for(const a of ['fbUpdate','fbBulk','fbDelete','fbSetDigest'])assert.equal(api('core',a,{ids:['B-1'],id:'B-1',owner:true}).ok,false,a);
assert.equal(api('admin','fbUpdate',{id:'B-1',patch:{type:'idea',status:'check',fixedIn:'v1.9'}}).item.id,'B-1');
assert.equal(api('core','fbComment',{id:'B-1',kind:'works'}).item.comments.at(-1).kind,'works');
assert.equal(api('admin','fbBulk',{ids:['B-1','I-1'],patch:{status:'done'}}).items.length,2);
assert.equal(api('admin','fbDelete',{ids:['B-1']}).ids[0],'B-1');assert(files.get('photo1').trashed);
assert.equal(api('guest','fbAdd',{item:{type:'bug',text:'next'}}).item.id,'B-2');
assert.equal(api('admin','fbSetDigest',{on:true}).digest,true);run('fbDigest_()');assert.equal(sent[0].to,'owner@example.com');assert.equal(api('admin','fbSetDigest',{on:false}).digest,false);
assert.equal(api('guest','fbAdd',{item:{type:'bug',img:'data:image/jpeg;base64,bad',text:'bad'}}).ok,false);
console.log('PASS: setup idempotence, exact header order, separate non-reused IDs, literal formula-like and HTML text, authenticated guest submit only, core vote/comment/image access, admin edits/bulk/delete/digest, verified identity, no private email in list, fix checks, restricted image IDs.');
// UI markup tests: use actual code in a minimal simulated DOM.
const client=vm.createContext({console,Date,Intl,INITIAL:{url:'https://example.test/exec'},APP_VERSION:'test',savedAt:0,installRow:()=>'',store:{get:()=>'',set(){},remove(){}},savedCopy:{get:()=>null,set(){}},STORE:'',window:{addEventListener(){}},document:{getElementById:()=>({}),addEventListener(){}},URL});
for(const f of ['FeedbackUI.html','Scripts.html'])vm.runInContext(fs.readFileSync(f,'utf8').replace(/^\s*<script>\s*/,'').replace(/\nboot\(\);/,'').replace(/<\/script>\s*$/,''),client);
const ui=s=>vm.runInContext(s,client);
ui(`data={me:{role:'Guest',status:'Active'}};FBS.items=[{id:'B-1',type:'bug',status:'new',title:'<b>hi</b>',text:'=1+1',sev:'breaking',from:'Guest',votes:[],comments:[],created:Date.now(),updated:Date.now()}];`);
assert.equal(ui('fbMenu()'),'');assert(ui('fbCard(FBS.items[0])').includes('&lt;b&gt;hi&lt;/b&gt;'));assert(!ui('fbCard(FBS.items[0])').includes('Move to'));
ui("data.me.role='Core'");assert(ui('fbMenu()').includes('feedback=1'));assert(!ui('fbCard(FBS.items[0])').includes('Move to'));
ui('FBS.owner=true');assert(ui('fbCard(FBS.items[0])').includes('Move to'));assert(ui('fbBoardHTML(FBS.items)').includes('Closed cards hidden'));assert(ui('fbCopyText()').includes('=1+1'));
console.log('PASS: role-specific menu and controls, escaping, closed-card drop column and copy text.');
