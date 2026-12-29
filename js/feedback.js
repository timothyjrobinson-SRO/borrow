/* Ideas & bugs, using the existing app's authenticated Apps Script RPC. */
const FB_VERSION='v'+APP_VERSION,FB_URL=INITIAL.url||'';
const FB_LABEL={new:'New',planned:'Planned',maybe:'Maybe later',info:'Needs info',check:'Fixed: please check',done:'Done',rejected:"Won't do",dup:'Duplicate'};
const FB_COLOUR={new:'#EA2088',planned:'#0F1253',maybe:'#b45309',info:'#1f6fb2',check:'#15803d',done:'#6c6c7a',rejected:'#c62828',dup:'#9a9aa8'};
const FB_SEVERITY={breaking:'Stops me',annoying:'Annoying',small:'Small'};
const fbStore={get(k){try{return localStorage.getItem('fb:'+k)||'';}catch{return '';}},set(k,v){try{localStorage.setItem('fb:'+k,v);}catch{}}};
const FBS={items:[],owner:false,digest:false,name:'',tab:'Cards',type:'',q:'',sort:'newest',closed:false,selected:new Set(),copyStatuses:new Set(['new','planned']),copyType:'',copyComments:true,copyContext:true,dialog:null,loading:false,route:false,undo:null,timer:null};
const fbE=s=>document.getElementById(s),fbHead=i=>i.title||String(i.text||'').split('\n')[0].slice(0,90),fbClosed=s=>['done','rejected','dup'].includes(s);
const fbBoardURL=()=>FB_URL+'?feedback=1';
const fbCanRead=()=>typeof isCore==='function'&&isCore();
async function fbCall(action,data={}){
 let out;
 try{out=await rpc('fbApi',{...data,action,session});}catch(e){throw e.offline?Error('Could not send. Check your connection and try again.'):e;}
 if(!out||!out.ok)throw Error(out?.error||'The feedback Sheet did not answer properly. Try again.');
 return out;
}
function fbContext(pageName){
 const u=navigator.userAgent;
 const os=/iPhone|iPad/.test(u)?'iOS':/Android/.test(u)?'Android':/CrOS/.test(u)?'Chromebook':/Mac/.test(u)?'Mac':/Win/.test(u)?'Windows':/Linux/.test(u)?'Linux':'';
 const br=/Edg\//.test(u)?'Edge':/Firefox\/|FxiOS/.test(u)?'Firefox':/Chrome\/|CriOS/.test(u)?'Chrome':/Safari\//.test(u)?'Safari':'';
 const app=matchMedia('(display-mode: standalone)').matches?'installed app':'';
 return {ver:FB_VERSION,page:pageName||document.title,where:FB_URL?new URL(FB_URL).pathname:'',device:[os,br,app,innerWidth+'×'+innerHeight].filter(Boolean).join(' · ')};
}
async function fbPageContext(page){
 const info=fbContext(page);
 if(FBS.route)info.where+='?feedback=1';
 return info;
}
async function fbCapture(){
 try{
  const {domToCanvas}=await import('https:\/\/cdn.jsdelivr.net/npm/modern-screenshot@4.7.0/dist/index.mjs');
  const W=innerWidth,H=innerHeight,sx=scrollX,sy=scrollY,scale=Math.min(1,1400/W);
  const full=await domToCanvas(document.documentElement,{scale,backgroundColor:'#ffffff',timeout:8000,filter:n=>!(n instanceof HTMLElement&&n.classList.contains('fb-skip'))});
  const out=document.createElement('canvas');out.width=Math.round(W*scale);out.height=Math.round(H*scale);
  const g=out.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,out.width,out.height);
  g.drawImage(full,Math.round(sx*scale),Math.round(sy*scale),out.width,out.height,0,0,out.width,out.height);
  return out.toDataURL('image/jpeg',0.8);
 }catch{return null;}
}
function fbShrink(file){
 return new Promise((done,fail)=>{
  const img=new Image();
  img.onload=()=>{const k=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(img.src);done(c.toDataURL('image/jpeg',0.82));};
  img.onerror=()=>{URL.revokeObjectURL(img.src);fail(Error('That picture could not be read.'));};
  img.src=URL.createObjectURL(file);
 });
}
function fbMenu(){return fbCanRead()?'<a class="btn" target="_blank" rel="noopener" href="'+esc(fbBoardURL())+'">Ideas &amp; bugs</a>':'';}
function fbMount(){
 let route=false;try{route=sessionStorage.getItem('sro-feedback-route')==='1';}catch{}
 FBS.route=route;
 let float=fbE('fbFloat');
 if(!float){float=document.createElement('button');float.id='fbFloat';float.className='fb-float fb-skip';float.type='button';float.setAttribute('aria-label','Send an idea or report a bug');float.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8 8.6 8.6 0 0 1-3.1-.6L4 21l1.4-4.6A8 8 0 1 1 20 11.5Z"/><path d="M8 12h8m-8-4h8"/></svg>';float.onclick=()=>fbNew(true);document.body.appendChild(float);}
 float.hidden=route||!!FBS.dialog;
 if(!route)return false;
 document.body.classList.add('fb-board-mode');
 $('app').hidden=false;$('topActions').innerHTML='<a class="btn" href="'+esc(FB_URL+'?feedback=0')+'" target="_top">Back to library</a>'+btn('Sign out','logout');
 $('app').innerHTML='<section id="fbBoardRoot"><h2 class="page-title">Ideas &amp; bugs</h2><div id="fbBoardNotice" aria-live="polite"></div><div id="fbBoardBody"></div></section>';
 if(!fbCanRead()){fbE('fbBoardBody').innerHTML='<p class="note">The feedback board is restricted to active core members.</p>'+ '<button class="btn primary" id="fbGuestNew">Send an idea or bug</button>';fbE('fbGuestNew').onclick=()=>fbNew(false);return true;}
 fbReload(true);clearInterval(FBS.timer);FBS.timer=setInterval(()=>{if(!FBS.dialog&&!FBS.loading&&!FBS.moving&&!document.activeElement?.closest('#fbAfterFix'))fbReload(false);},60000);
 return true;
}
function fbLoader(box,message){pickerProgress(box,message);}
function fbError(box,e){box.textContent=e?.message||String(e);box.className='fb-error';}
function fbDialog(title){
 const d=document.createElement('dialog');d.className='fb-dialog fb-skip';d.innerHTML='<div class="fb-dhead"><h2>'+esc(title)+'</h2><button type="button" class="btn ghost" aria-label="Close">×</button></div><div class="fb-dbody"></div><div class="fb-dfoot"></div>';
 document.body.appendChild(d);FBS.dialog=d;let before=document.activeElement;
 if(fbE('fbFloat'))fbE('fbFloat').hidden=true;
 const close=()=>{if(d.dataset.sending==='1')return;d.close();d.remove();FBS.dialog=null;if(fbE('fbFloat'))fbE('fbFloat').hidden=FBS.route;before?.focus();if(FBS.route&&fbCanRead())fbRenderBoard();};
 d.querySelector('.fb-dhead button').onclick=close;d.addEventListener('cancel',e=>{e.preventDefault();close();});
 d.showModal();return {d,body:d.querySelector('.fb-dbody'),foot:d.querySelector('.fb-dfoot'),close};
}
async function fbNew(capture){
 if(FBS.dialog||FBS.capturing||busy)return;
 FBS.capturing=true;const float=fbE('fbFloat');
 const page=FBS.route?'Ideas & bugs':view+($('drawer').classList.contains('on')?' > '+$('dTitle').textContent:'');
 const ctx=await fbPageContext(page);
 let pic=null;
 if(capture&&float){float.disabled=true;float.setAttribute('aria-busy','true');const label=float.getAttribute('aria-label');float.setAttribute('aria-label','Taking a picture');const old=float.innerHTML;const loader=$('drawerLoading').cloneNode(true);loader.hidden=false;loader.removeAttribute('id');float.replaceChildren(loader);try{pic=await Promise.race([fbCapture(),new Promise(r=>setTimeout(()=>r(null),10000))]);}finally{float.innerHTML=old;float.disabled=false;float.removeAttribute('aria-busy');float.setAttribute('aria-label',label);}}
 FBS.capturing=false;
 const box=fbDialog('Ideas & bugs'),{d,body,foot}=box;let type=fbStore.get('type')==='idea'?'idea':'bug',sev='',included=!!pic,preparing=false;
 body.innerHTML='<form id="fbSendForm" class="fieldgroup">'+
 '<div class="fb-choice" role="group" aria-label="Feedback type"><button type="button" data-kind="bug">🐞 Bug</button><button type="button" data-kind="idea">💡 Idea</button></div>'+
 '<div id="fbSev"><p class="caption">How bad is it? (optional)</p><div class="fb-choice" role="group" aria-label="Severity">'+Object.entries(FB_SEVERITY).map(([v,l])=>'<button type="button" data-sev="'+v+'">'+l+'</button>').join('')+'</div></div>'+
 '<label class="f"><span>Title (optional)</span><input id="fbTitle" maxlength="120"></label><label class="f"><span id="fbTextLabel"></span><textarea id="fbText" maxlength="5000" rows="5"></textarea></label>'+
 '<div id="fbPicture"></div><input id="fbFile" type="file" hidden accept="image/*"><p class="caption">Review the picture before sending. Active core members can see it. Remove it if it contains information you do not want to share.</p><p class="caption">Also sent: '+esc([ctx.ver,ctx.page,ctx.device].join(' · '))+'</p><p id="fbSendError" role="alert" class="fb-error"></p></form>';
 foot.innerHTML='<button type="button" class="btn" id="fbCancel">Cancel</button><span class="spacer"></span><button type="submit" class="btn primary" form="fbSendForm" id="fbSend">Send</button>';
 const form=fbE('fbSendForm');
 function sync(){
  d.querySelectorAll('[data-kind]').forEach(b=>{b.classList.toggle('active',b.dataset.kind===type);b.setAttribute('aria-pressed',String(b.dataset.kind===type));});
  d.querySelectorAll('[data-sev]').forEach(b=>{b.classList.toggle('active',b.dataset.sev===sev);b.setAttribute('aria-pressed',String(b.dataset.sev===sev));});
  fbE('fbSev').hidden=type!=='bug';fbE('fbTextLabel').textContent=type==='bug'?'What went wrong?':'Your idea';fbE('fbText').placeholder=type==='bug'?'What you did, what happened, and what you expected':'What would you like to see?';
 }
 function renderPic(){
  const p=fbE('fbPicture');p.innerHTML=(pic?'<img class="fb-picture '+(included?'':'fb-faded')+'" alt="Picture to include" src="'+esc(pic)+'"><label class="row"><input id="fbInclude" type="checkbox" '+(included?'checked':'')+'> Include this picture</label>':'')+'<button type="button" class="btn" id="fbChoose">'+(pic?'Use a different picture':'+ Add a picture')+'</button>';
  if(pic)fbE('fbInclude').onchange=e=>{included=e.target.checked;p.querySelector('img').classList.toggle('fb-faded',!included);};fbE('fbChoose').onclick=()=>fbE('fbFile').click();
 }
 async function choose(file){if(!file||preparing||d.dataset.sending==='1')return;preparing=true;fbE('fbSend').disabled=true;try{pic=await fbShrink(file);if(d.isConnected){included=true;renderPic();}}catch(e){if(d.isConnected)fbError(fbE('fbSendError'),e);}finally{preparing=false;if(d.isConnected)fbE('fbSend').disabled=false;}}
 d.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{type=b.dataset.kind;fbStore.set('type',type);sync();});d.querySelectorAll('[data-sev]').forEach(b=>b.onclick=()=>{sev=sev===b.dataset.sev?'':b.dataset.sev;sync();});fbE('fbCancel').onclick=box.close;
 fbE('fbFile').onchange=e=>choose(e.target.files[0]);d.addEventListener('paste',e=>{const f=[...e.clipboardData.items].find(x=>x.type.startsWith('image/'))?.getAsFile();if(f){e.preventDefault();choose(f);}});
 form.onsubmit=async e=>{e.preventDefault();if(d.dataset.sending==='1'||preparing)return;const title=fbE('fbTitle').value.trim(),text=fbE('fbText').value.trim();if(!title&&!text){fbError(fbE('fbSendError'),Error('Write something first.'));return;}
  d.dataset.sending='1';fbE('fbSend').disabled=true;fbE('fbSend').textContent='Sending…';fbE('fbSendError').textContent='';
  try{const out=await fbCall('fbAdd',{item:{type,title,text,sev:type==='bug'?sev:'',img:included?pic:'',...ctx}});d.dataset.sending='';box.close();toast('Thanks! Sent as '+out.item.id+'.');if(FBS.route&&fbCanRead())await fbReload(false);else if(fbCanRead()){const n=document.createElement('div');n.className='fb-sent fb-skip';n.innerHTML='Thanks! Sent as '+esc(out.item.id)+'. <a target="_blank" rel="noopener" href="'+esc(fbBoardURL())+'">See the board</a>';document.body.appendChild(n);setTimeout(()=>n.remove(),7000);}}
  catch(e){fbError(fbE('fbSendError'),e);}finally{d.dataset.sending='';if(d.isConnected){fbE('fbSend').disabled=false;fbE('fbSend').textContent='Send';}}
 };
 form.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&['TEXTAREA','INPUT'].includes(e.target.tagName)&&e.target.type!=='checkbox'&&e.target.type!=='file'){e.preventDefault();form.requestSubmit();}});
 sync();renderPic();fbE('fbText').focus();
}
function fbStatus(s){return '<span class="statusline"><span class="dot" style="background:'+FB_COLOUR[s]+'"></span>'+esc(FB_LABEL[s])+'</span>';}
function fbSeverity(i){return i.sev&&FB_SEVERITY[i.sev]?'<span class="statusline"><span class="dot" style="background:'+({breaking:'#c62828',annoying:'#b45309',small:'#6c6c7a'}[i.sev])+'"></span>'+FB_SEVERITY[i.sev]+'</span>':'';}
function fbDate(t){return t?new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Toronto'}):'—';}
function fbAgo(t){const n=Math.max(0,Date.now()-t),m=Math.floor(n/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h ago':Math.floor(m/1440)+' d ago';}
const fbOpts=(current,values)=>Object.entries(values).map(([v,l])=>'<option value="'+esc(v)+'" '+(v===current?'selected':'')+'>'+esc(l)+'</option>').join('');
function fbFiltered(){
 const q=FBS.q.toLowerCase(),rank={breaking:3,annoying:2,small:1};
 const sorts={newest:(a,b)=>b.created-a.created,oldest:(a,b)=>a.created-b.created,votes:(a,b)=>b.votes.length-a.votes.length,worst:(a,b)=>(rank[b.sev]||0)-(rank[a.sev]||0),changed:(a,b)=>b.updated-a.updated,id:(a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true})};
 return FBS.items.filter(i=>(!FBS.type||i.type===FBS.type)&&(!q||[i.id,i.title,i.text,i.from,i.page].join(' ').toLowerCase().includes(q))).sort(sorts[FBS.sort]||sorts.newest);
}
function fbCard(i){
 return '<article class="card fb-card" data-fb-id="'+esc(i.id)+'"><button type="button" class="fb-card-open" data-open="'+esc(i.id)+'"><span class="row"><span class="mono">'+esc(i.id)+'</span>'+fbSeverity(i)+(i.pic?'<span aria-label="Has picture">▧</span>':'')+'</span><b>'+(i.type==='bug'?'🐞 ':'💡 ')+esc(fbHead(i))+'</b><span class="who">'+esc(i.from)+' · '+esc(fbAgo(i.created))+'</span><span class="row caption">'+i.votes.length+' me too · '+i.comments.length+' comments'+(i.fixedIn?' · fixed in '+esc(i.fixedIn):'')+'</span></button>'+
 (FBS.owner?'<div class="row fb-card-controls"><label class="f"><span>Move to</span><select data-move="'+esc(i.id)+'">'+fbOpts(i.status,FB_LABEL)+'</select></label>'+(i.status!=='done'?'<button class="btn small" data-done="'+esc(i.id)+'">✓ Done</button>':'')+'</div>':'')+'</article>';
}
function fbBoardHTML(list){
 const statuses=Object.keys(FB_LABEL).filter(s=>!fbClosed(s)||FBS.closed||(FBS.owner&&s==='done'));
 return '<div class="board fb-board">'+statuses.map(s=>{const rows=list.filter(i=>i.status===s),show=!fbClosed(s)||FBS.closed;return '<section class="col" data-fb-status="'+s+'"><div class="col-h">'+fbStatus(s)+'<span class="mono">'+rows.length+'</span></div><div class="col-body">'+(show?(rows.map(fbCard).join('')||'<p class="empty">Nothing here</p>'):'<p class="empty">Closed cards hidden</p>')+'</div></section>';}).join('')+'</div>';
}
function fbListHTML(list){
 return (FBS.owner?'<div class="row fb-bulk"><label class="f"><span>Move selected to</span><select id="fbBulkStatus">'+fbOpts('planned',FB_LABEL)+'</select></label><button class="btn" id="fbBulkMove">Move selected</button><button class="btn danger" id="fbBulkDelete">Delete selected</button></div>':'')+'<div class="table-wrap"><table><thead><tr>'+(FBS.owner?'<th><input type="checkbox" id="fbAllRows" aria-label="Select all visible cards"></th>':'')+'<th>ID</th><th>Card</th><th>Status</th><th>From</th><th>Votes</th><th>Added</th></tr></thead><tbody>'+list.map(i=>'<tr data-row="'+esc(i.id)+'">'+(FBS.owner?'<td><input type="checkbox" data-check="'+esc(i.id)+'" aria-label="Select '+esc(i.id)+'" '+(FBS.selected.has(i.id)?'checked':'')+'></td>':'')+'<td class="mono">'+esc(i.id)+'</td><td><button class="link" data-open="'+esc(i.id)+'">'+(i.type==='bug'?'🐞 ':'💡 ')+esc(fbHead(i))+'</button></td><td>'+fbStatus(i.status)+'</td><td>'+esc(i.from)+'</td><td class="mono">'+i.votes.length+'</td><td class="mono">'+esc(fbDate(i.created))+'</td></tr>').join('')+'</tbody></table></div>';
}
function fbCopyText(){
 return FBS.items.filter(i=>FBS.copyStatuses.has(i.status)&&(!FBS.copyType||i.type===FBS.copyType)).map(i=>i.id+' ['+(i.type==='bug'?'Bug':'Idea')+(i.sev?', '+FB_SEVERITY[i.sev]:'')+', '+i.votes.length+' me too] '+fbHead(i)+(i.text?'\n  '+i.text:'')+'\n  ('+['from '+i.from,...(FBS.copyContext?[i.page,i.ver,i.device,i.where]:[]),i.pic?'has a picture':''].filter(Boolean).join(' · ')+')'+(FBS.copyComments?i.comments.map(c=>'\n  - '+c.by+': '+(c.text||(c.kind==='works'?'Works now':'Still broken'))).join(''):'')).join('\n\n');
}
function fbCopyHTML(){
 return '<section class="panel"><h3>Choose cards to copy</h3><div class="fb-checks">'+Object.entries(FB_LABEL).map(([s,l])=>'<label class="row"><input type="checkbox" data-copy-status="'+s+'" '+(FBS.copyStatuses.has(s)?'checked':'')+'>'+esc(l)+'</label>').join('')+'</div><label class="f"><span>Type</span><select id="fbCopyType">'+fbOpts(FBS.copyType,{'':'All',bug:'Bugs',idea:'Ideas'})+'</select></label><label class="row"><input id="fbCopyComments" type="checkbox" '+(FBS.copyComments?'checked':'')+'> Include comments</label><label class="row"><input id="fbCopyContext" type="checkbox" '+(FBS.copyContext?'checked':'')+'> Include page and device details</label><p class="caption">Review the text and remove personal information before sharing it externally. Pictures are not copied.</p><label class="f"><span>Feedback text</span><textarea id="fbCopyOut" rows="12" readonly>'+esc(fbCopyText())+'</textarea></label><button class="btn primary" id="fbCopyAll">Copy all</button></section><section class="panel"><h3>After a fix</h3><form id="fbAfterFix" class="fieldgroup"><label class="f"><span>Card IDs (e.g. B-3, I-7)</span><input name="ids" required></label><label class="f"><span>Status</span><select name="status">'+fbOpts('check',FB_LABEL)+'</select></label><label class="f"><span>Fixed in version</span><input name="fixedIn" maxlength="30" required></label><button class="btn primary" type="submit">Apply</button></form></section>';
}
async function fbReload(show){
 if(FBS.loading)return;FBS.loading=true;const root=fbE('fbBoardBody');if(!root)return;
 if(show)fbLoader(root,'Loading feedback…');
 try{const out=await fbCall('fbList');FBS.items=out.items;FBS.owner=out.owner;FBS.digest=out.digest;FBS.name=out.name;FBS.selected=new Set([...FBS.selected].filter(id=>FBS.items.some(x=>x.id===id)));if(!FBS.dialog)fbRenderBoard();}
 catch(e){if(show||String(e.message).includes('ACCESS:')||String(e.message).includes('Sign-in')){FBS.items=[];FBS.owner=false;root.textContent=err(e);const b=document.createElement('button');b.className='btn';b.textContent='Retry';b.onclick=()=>fbReload(true);root.appendChild(b);}else fbNotice(err(e),true);}
 finally{FBS.loading=false;}
}
function fbNotice(message,bad=false,undo){
 const n=fbE('fbBoardNotice');if(!n)return;n.textContent=message;n.className=bad?'fb-error':'note';if(undo){const b=document.createElement('button');b.className='btn small';b.textContent='Undo';b.onclick=()=>{n.textContent='';undo();};n.append(' ',b);}
}
function fbRenderBoard(){
 const root=fbE('fbBoardBody');if(!root||!fbCanRead())return;
 if(FBS.tab==='Copy for ChatGPT'&&!FBS.owner)FBS.tab='Cards';
 const focus=document.activeElement?.id,scroll=root.querySelector('.fb-board')?.scrollLeft||0;
 root.innerHTML='<div class="row fb-board-header"><p>Share feedback, vote on issues and help check fixes.</p><span class="spacer"></span><button class="btn primary" id="fbNewCard">+ New card</button></div>'+
 (FBS.owner?'<label class="row"><input id="fbDigest" type="checkbox" '+(FBS.digest?'checked':'')+'> Email me new cards once a day</label>':'')+
 '<div class="sectabs" role="tablist" aria-label="Feedback views">'+['Cards','List',...(FBS.owner?['Copy for ChatGPT']:[])].map(t=>'<button type="button" role="tab" aria-selected="'+(FBS.tab===t)+'" class="'+(FBS.tab===t?'active':'')+'" data-fb-tab="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div>'+
 (FBS.tab==='Copy for ChatGPT'?fbCopyHTML():'<div class="toolbar fb-toolbar"><label class="f"><span>Type</span><select id="fbType">'+fbOpts(FBS.type,{'':'All',bug:'Bugs',idea:'Ideas'})+'</select></label><label class="f"><span>Search</span><input type="search" id="fbSearch" value="'+esc(FBS.q)+'"></label><label class="f"><span>Sort</span><select id="fbSort">'+fbOpts(FBS.sort,{newest:'Newest',oldest:'Oldest',votes:'Most votes',worst:'Worst first',changed:'Recently changed',id:'By ID'})+'</select></label><label class="row"><input id="fbClosed" type="checkbox" '+(FBS.closed?'checked':'')+'> Show closed</label></div><div id="fbResults"></div>');
 fbE('fbNewCard').onclick=()=>fbNew(false);root.querySelectorAll('[data-fb-tab]').forEach(b=>b.onclick=()=>{FBS.tab=b.dataset.fbTab;fbRenderBoard();});
 if(FBS.owner)fbE('fbDigest').onchange=async e=>{const el=e.target;el.disabled=true;try{const o=await fbCall('fbSetDigest',{on:el.checked});FBS.digest=o.digest;el.checked=o.digest;}catch(e){el.checked=FBS.digest;fbNotice(err(e),true);}finally{el.disabled=false;}};
 if(FBS.tab==='Copy for ChatGPT'){
  root.querySelectorAll('[data-copy-status]').forEach(el=>el.onchange=()=>{el.checked?FBS.copyStatuses.add(el.dataset.copyStatus):FBS.copyStatuses.delete(el.dataset.copyStatus);fbE('fbCopyOut').value=fbCopyText();});
  for(const [id,key] of [['fbCopyType','copyType'],['fbCopyComments','copyComments'],['fbCopyContext','copyContext']])fbE(id).onchange=e=>{FBS[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;fbE('fbCopyOut').value=fbCopyText();};
  fbE('fbCopyAll').onclick=async()=>{const el=fbE('fbCopyOut');el.select();try{await navigator.clipboard.writeText(el.value);fbNotice('Copied.');}catch{try{if(document.execCommand('copy'))fbNotice('Copied.');else fbNotice('Select the text and copy it manually.');}catch{fbNotice('Select the text and copy it manually.');}}};
  fbE('fbAfterFix').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),ids=[...new Set((f.ids.toUpperCase().match(/[BI]-\d+/g)||[]))];if(!ids.length){fbNotice('Enter valid card IDs.',true);return;}await fbBulk(ids,{status:f.status,fixedIn:f.fixedIn});};
 }else{
  for(const [id,k] of [['fbType','type'],['fbSort','sort'],['fbClosed','closed']])fbE(id).onchange=e=>{FBS[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;fbResults();};
  fbE('fbSearch').oninput=e=>{FBS.q=e.target.value;fbResults();};fbResults();
  if(root.querySelector('.fb-board'))root.querySelector('.fb-board').scrollLeft=scroll;
 }
 if(focus)fbE(focus)?.focus();
}
function fbResults(){
 const box=fbE('fbResults');if(!box)return;const list=fbFiltered();box.innerHTML=FBS.tab==='Cards'?fbBoardHTML(list):fbListHTML(list.filter(i=>FBS.closed||!fbClosed(i.status)));
 box.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{if(!FBS.justDragged)fbDetail(b.dataset.open);});
 box.querySelectorAll('[data-row]').forEach(row=>row.onclick=e=>{if(!e.target.closest('button,input,select,label'))fbDetail(row.dataset.row);});
 box.querySelectorAll('[data-move]').forEach(b=>b.onchange=()=>fbMove(b.dataset.move,b.value));
 box.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>fbMove(b.dataset.done,'done',true));
 box.querySelectorAll('[data-check]').forEach(b=>b.onchange=()=>{b.checked?FBS.selected.add(b.dataset.check):FBS.selected.delete(b.dataset.check);});
 if(fbE('fbAllRows'))fbE('fbAllRows').onchange=e=>{box.querySelectorAll('[data-check]').forEach(b=>{b.checked=e.target.checked;b.onchange();});};
 if(fbE('fbBulkMove'))fbE('fbBulkMove').onclick=()=>fbBulk([...FBS.selected],{status:fbE('fbBulkStatus').value});
 if(fbE('fbBulkDelete'))fbE('fbBulkDelete').onclick=()=>fbDelete([...FBS.selected]);
 if(FBS.owner&&FBS.tab==='Cards')fbDrag(box);
}
function fbReplace(item){const idx=FBS.items.findIndex(i=>i.id===item.id);if(idx>=0)FBS.items[idx]=item;else FBS.items.push(item);}
async function fbMove(id,status,undo){
 if(FBS.moving)return;const it=FBS.items.find(i=>i.id===id);if(!it||it.status===status)return;
 FBS.moving=true;const old=it.status;it.status=status;fbResults();
 try{const o=await fbCall('fbUpdate',{id,patch:{status}});fbReplace(o.item);fbResults();fbNotice(id+' moved to '+FB_LABEL[status]+'.',false,undo?()=>fbMove(id,old):null);}
 catch(e){it.status=old;fbResults();fbNotice(err(e),true);}finally{FBS.moving=false;}
}
async function fbBulk(ids,patch){
 if(!ids.length){fbNotice('Select at least one card.',true);return;}if(FBS.moving)return;FBS.moving=true;
 try{const o=await fbCall('fbBulk',{ids,patch});o.items.forEach(fbReplace);FBS.selected.clear();fbRenderBoard();fbNotice('Updated '+o.items.length+' of '+ids.length+' cards.');}catch(e){fbNotice(err(e),true);await fbReload(false);}finally{FBS.moving=false;}
}
async function fbDelete(ids,close){
 if(!ids.length){fbNotice('Select at least one card.',true);return;}if(!confirm('Delete '+ids.length+' feedback '+(ids.length===1?'card':'cards')+' and their pictures?'))return;
 try{const o=await fbCall('fbDelete',{ids});FBS.items=FBS.items.filter(i=>!o.ids.includes(i.id));FBS.selected.clear();if(close)close();fbRenderBoard();fbNotice('Deleted '+o.ids.length+' cards.');}catch(e){if(FBS.dialog)fbError(fbE('fbDetailError'),e);else fbNotice(err(e),true);}
}
function fbDrag(box){
 box.querySelectorAll('.fb-card-open').forEach(el=>el.onpointerdown=e=>{
  if(e.pointerType!=='mouse'||e.button!==0)return;
  const id=el.dataset.open,x=e.clientX,y=e.clientY;let active=false,target=null;
  function move(ev){if(!active&&Math.hypot(ev.clientX-x,ev.clientY-y)<8)return;active=true;FBS.justDragged=true;ev.preventDefault();el.closest('.fb-card')?.classList.add('fb-dragging');const t=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-fb-status]');if(t!==target){target?.classList.remove('fb-drop');target=t;target?.classList.add('fb-drop');}}
  function end(ev){document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',cancel);target?.classList.remove('fb-drop');el.closest('.fb-card')?.classList.remove('fb-dragging');if(active&&target&&ev.type!=='pointercancel')fbMove(id,target.dataset.fbStatus);setTimeout(()=>FBS.justDragged=false,200);}
  function cancel(e){end(e);}
  document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('pointercancel',cancel);
 });
}
async function fbDetail(id){
 if(FBS.dialog)return;let i=FBS.items.find(x=>x.id===id);if(!i)return;
 const box=fbDialog(i.id+' · '+(i.type==='bug'?'Bug':'Idea')),{d,body,foot}=box;let imageData='',imageError='',working=false;
 function draw(){
  const voted=i.votes.some(n=>n.toLowerCase()===FBS.name.toLowerCase());
  body.innerHTML='<div class="row">'+fbStatus(i.status)+fbSeverity(i)+(i.fixedIn?'<span class="pill">Fixed in '+esc(i.fixedIn)+'</span>':'')+(i.dupOf?'<span class="pill">Same as '+esc(i.dupOf)+'</span>':'')+'</div><h3>'+esc(fbHead(i))+'</h3><p class="fb-pre">'+esc(i.text)+'</p><div id="fbDetailPic"></div><p class="caption">'+esc([i.from,fbDate(i.created),i.ver,i.page,i.device,i.where].filter(Boolean).join(' · '))+'</p>'+
  '<div class="row"><button class="btn '+(voted?'fb-selected':'')+'" id="fbVote" aria-pressed="'+voted+'">Me too ('+i.votes.length+')</button><span class="caption">'+esc(i.votes.join(', '))+'</span></div>'+
  (i.status==='check'?'<div class="row"><button class="btn" id="fbWorks">Works now</button><button class="btn" id="fbBroken">Still broken</button></div>':'')+
  '<h3>Comments</h3><div class="fb-comments">'+(i.comments.slice().sort((a,b)=>a.at-b.at).map(c=>'<div><strong>'+esc(c.by)+'</strong> '+(c.owner?'<span class="pill">Owner</span>':'')+' <span class="caption mono">'+esc(fbDate(c.at))+'</span><p class="fb-pre">'+esc((c.kind==='works'?'Works now: ':c.kind==='broken'?'Still broken: ':'')+c.text)+'</p></div>').join('')||'<p class="empty">No comments yet.</p>')+'</div><form id="fbCommentForm" class="fieldgroup"><label class="f"><span>Comment</span><textarea name="text" maxlength="1000" rows="3"></textarea></label><button type="submit" class="btn">Add comment</button></form>'+
  (FBS.owner?'<details class="panel fb-owner-edit"><summary>Manage card</summary><form id="fbEditForm" class="fieldgroup"><label class="f"><span>Status</span><select name="status">'+fbOpts(i.status,FB_LABEL)+'</select></label><label class="f"><span>Type</span><select name="type">'+fbOpts(i.type,{bug:'Bug',idea:'Idea'})+'</select></label><label class="f"><span>Severity</span><select name="sev">'+fbOpts(i.sev,{'':'None',...FB_SEVERITY})+'</select></label><label class="f"><span>Fixed in</span><input name="fixedIn" maxlength="30" value="'+esc(i.fixedIn)+'"></label><label class="f"><span>Same as (card ID)</span><input name="dupOf" value="'+esc(i.dupOf)+'" maxlength="12"></label><label class="f"><span>Title</span><input name="title" maxlength="120" value="'+esc(i.title)+'"></label><label class="f"><span>Text</span><textarea name="text" maxlength="5000">'+esc(i.text)+'</textarea></label><div class="row"><button class="btn primary" type="submit">Save changes</button><button class="btn danger" id="fbDeleteCard" type="button">Delete card</button></div></form></details>':'')+'<p id="fbDetailError" class="fb-error" role="alert"></p>';
  foot.innerHTML='<button type="button" class="btn" id="fbDetailClose">Close</button>';fbE('fbDetailClose').onclick=box.close;
  if(imageData)picture();else if(imageError)fbError(fbE('fbDetailPic'),Error(imageError));else if(i.pic)fbLoader(fbE('fbDetailPic'),'Loading picture…');
  fbE('fbVote').onclick=()=>mutate('fbVote',{id});
  const comment=(kind,text)=>mutate('fbComment',{id,kind,text});
  if(fbE('fbWorks'))fbE('fbWorks').onclick=()=>comment('works','');
  if(fbE('fbBroken'))fbE('fbBroken').onclick=()=>comment('broken','');
  fbE('fbCommentForm').onsubmit=e=>{e.preventDefault();comment('comment',new FormData(e.target).get('text'));};
  if(fbE('fbEditForm')){fbE('fbEditForm').onsubmit=e=>{e.preventDefault();mutate('fbUpdate',{id,patch:Object.fromEntries(new FormData(e.target))});};fbE('fbDeleteCard').onclick=()=>fbDelete([id],box.close);}
 }
 function picture(){const el=fbE('fbDetailPic');if(!el)return;el.innerHTML='<button class="fb-image-button" type="button" aria-label="Enlarge picture" aria-expanded="false"><img class="fb-picture" src="'+esc(imageData)+'" alt="Submitted picture"></button>';const b=el.querySelector('button');b.onclick=()=>{const expanded=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!expanded));b.setAttribute('aria-label',expanded?'Enlarge picture':'Reduce picture');b.classList.toggle('expanded',!expanded);};}
 async function mutate(action,payload){if(working)return;working=true;const buttons=[...d.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{const draft=fbE('fbCommentForm')?.elements.text.value||'';const o=await fbCall(action,payload);i=o.item;fbReplace(i);if(d.isConnected){draw();if(action!=='fbComment'||payload.kind!=='comment')fbE('fbCommentForm').elements.text.value=draft;}}catch(e){if(d.isConnected)fbError(fbE('fbDetailError'),e);}finally{working=false;buttons.forEach(b=>b.disabled=false);}}
 draw();if(i.pic){try{const o=await fbCall('fbImage',{file:i.pic});if(d.isConnected){imageData=o.data;picture();}}catch(e){imageError=err(e);if(d.isConnected)fbError(fbE('fbDetailPic'),e);}}
}
