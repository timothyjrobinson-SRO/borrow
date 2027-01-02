'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST={'Available':'#10b981','Checked out':'#3b82f6','Return pending':'#f59e0b','Maintenance':'#f97316','Unavailable':'#64748b','Pending':'#f59e0b','Approved':'#8b5cf6','Returned':'#15803d','Declined':'#64748b','Cancelled':'#64748b','Active':'#15803d','Suspended':'#c62828','Banned':'#c62828'};
const phases=['Available','Checked out','Return pending','Maintenance','Unavailable'],conditions=['New','Excellent','Good','Fair','Poor','Requires repair'];
let session='',data=null,view='Home',basket=new Set(),basketQuantities=new Map(),basketCentres=new Map(),basketPurpose='',tripConfirmation=null,pics=new Map(),busy=false,back=null,drawerAction=null,month=new Date(),filter=blankFilters(),viewFilters={},requestDates={start:'',end:''},photoDraft=null,photoGeneration=0,returnToGear=false,lastHomeView='',heroIndex=-1;
function blankFilters(){return {q:'',category:'',owner:'',size:'',condition:'',centre:'',access:'',start:'',end:''};}
function switchView(next){viewFilters[view]={...filter};view=next;filter={...(viewFilters[next]||blankFilters())};}
// rpc() lives in connection.js: it calls the functions in apps-script/.
const err=e=>e?.message||String(e);
const isCore=()=>['Core','Admin'].includes(data?.me.role)&&data?.me.status==='Active';
const admin=()=>isCore()&&data.me.role==='Admin';
const agreementAccepted=()=>String(data?.me.agreementVersion)===String(data?.settings.agreementVersion);
const eligible=()=>data?.me.status==='Active'&&agreementAccepted();
const status=s=>'<span class="statusline"><span class="dot" style="background:'+ (ST[s]||'#a1a1b0')+'"></span>'+esc(s)+'</span>';
const btn=(label,action,id='',cls='')=>'<button class="btn '+cls+'" type="button" data-act="'+esc(action)+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
const field=(label,name,value='',type='text',req=false)=>'<label class="f"><span>'+esc(label)+'</span><input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+(req?'required':'')+'></label>';
const numberField=(label,name,value,min=1,max=10000,req=true)=>field(label,name,value,'number',req).replace('type="number"','type="number" min="'+esc(min)+'" max="'+esc(max)+'" step="1"');
const area=(label,name,value='',req=false)=>'<label class="f wide"><span>'+esc(label)+'</span><textarea name="'+esc(name)+'" '+(req?'required':'')+'>'+esc(value)+'</textarea></label>';
const select=(label,name,opts,value='',req=false)=>'<label class="f"><span>'+esc(label)+'</span><select name="'+esc(name)+'" '+(req?'required':'')+'>'+opts.map(o=>{const a=typeof o==='string'?{label:o,value:o}:o;return '<option value="'+esc(a.value)+'" '+(String(a.value)===String(value)?'selected':'')+'>'+esc(a.label)+'</option>'}).join('')+'</select></label>';
const check=(label,name,on=false)=>'<label class="row"><input type="checkbox" name="'+esc(name)+'" '+(on?'checked':'')+'>'+esc(label)+'</label>';
const slots=g=>g?.photoSlots||(g?.photo?[0]:[]);
const photo=(g,slot=0,retry=false)=>slots(g).includes(slot)?'<span class="gear-photo-frame"><span class="photo-wait sro-loader" role="status" aria-label="Loading photo"><svg viewBox="0 0 132 44" aria-hidden="true">'+[12,24,36].map((y,i)=>'<path class="lw '+['','b','c'][i]+'" d="M-4,'+y+' q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/>').join('')+'</svg></span><img hidden class="gear-photo" data-photo="'+esc(g.id)+'" data-slot="'+slot+'" alt="'+esc(g.product)+'"><span class="photo-failed" hidden>Photo unavailable'+(retry?' '+btn('Retry','retryPhoto'):'')+'</span></span>':'<div class="gear-photo placeholder">No photo</div>';
function gallery(g){const list=slots(g);return list.length?'<div class="photo-gallery" tabindex="0" aria-label="Equipment photos (swipe or scroll)">'+list.map(i=>'<figure>'+photo(g,i,true)+'<figcaption class="caption">Photo '+(list.indexOf(i)+1)+' of '+list.length+'</figcaption></figure>').join('')+'</div>':photo(g);}

const itemCategories=g=>[...new Set([g.category,...(Array.isArray(g.categories)?g.categories:[])].filter(Boolean))];
const categoryPill=name=>{const c=data.categories.find(x=>x.name===name);return '<span class="pill gear-category-pill" '+(c&&[c.textColour,c.backgroundColour,c.borderColour].every(x=>/^#[a-fA-F0-9]{6}$/.test(x))?'style="color:'+c.textColour+';background:'+c.backgroundColour+';border-color:'+c.borderColour+'"':'')+'>'+esc(name)+'</span>';};
const pill=g=>itemCategories(g).map(categoryPill).join('');
function toast(msg,bad=false){const t=$('toast');t.textContent=msg;t.className='on'+(bad?' err':'');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.className='',bad?6000:2600);}
function loading(on){busy=on;$('loading').hidden=!on;const dl=$('drawerLoading');if(dl)dl.hidden=!on||!$('drawer').classList.contains('on');document.querySelectorAll('button,input,select,textarea').forEach(x=>{if(on){if(!x.disabled){x.disabled=true;x.dataset.busyDisabled='1';}}else if(x.dataset.busyDisabled){x.disabled=false;delete x.dataset.busyDisabled;}});}
async function refresh(){const token=session,next=await rpc('snapshot',token);if(token!==session)return;data=next;savedAt=0;const {lendingOverview,...offlineData}=data;savedCopy.set(offlineData);pics.clear();if(savedCopy.prunePhotos)await savedCopy.prunePhotos(data);if(token===session)render();}
async function perform(name,p,msg='Saved',next=''){
 if(busy)return;loading(true);
 try{await rpc('action',session,name,p);await refresh();loading(false);
  const updated=['reservation','transfer'].includes(name)?res(p.id):null;
  if(updated){if(name==='reservation'&&['Approve','Reschedule pickup','Approve reschedule'].includes(p.action)&&pickupByMe(updated))arrange(updated,'pickup',true);else if(name==='reservation'&&p.action==='Approve extension'&&returnByMe(updated))arrange(updated,'return',true);else if(name==='reservation'&&p.action==='Arrange'&&next==='return'&&updated.status==='Approved'&&updated.pickupAt&&!updated.returnAt&&returnByMe(updated))arrange(updated,'return',true);else reservationDetail(updated);}
  else closeDrawer();if(name==='profile'&&returnToGear&&data.centres.length){returnToGear=false;gearForm();}toast(msg);
 }catch(e){toast(err(e),true);}finally{loading(false);}
}
function openDrawer(title,html,handler){finishPickerPopup(pickerPopup);photoGeneration++;photoDraft=null;back=document.activeElement;$('dTitle').textContent=title;$('dBody').innerHTML=html;$('dFoot').innerHTML=handler?'<button class="btn primary" type="submit" form="drawerForm">Save</button><button class="btn ghost" type="button" data-act="close">Cancel</button>':'<button class="btn" data-act="close">Close</button>';$('drawer').classList.add('on');$('scrim').classList.add('on');drawerAction=handler||null;if(handler){$('drawerForm').onsubmit=e=>{e.preventDefault();if(busy)return;handler(values(e.target));};}const f=$('drawer').querySelector('input,select,textarea,button');f?.focus();loadPhotos();}
function closeDrawer(){if(busy)return;finishPickerPopup(pickerPopup);photoGeneration++;photoDraft=null;$('dBody').querySelectorAll?.('[data-map-details]').forEach(el=>el.replaceChildren());$('drawer').classList.remove('on');$('scrim').classList.remove('on');drawerAction=null;back?.focus();}
function values(form){const fd=new FormData(form),p=Object.fromEntries(fd);form.querySelectorAll('input[type=checkbox]').forEach(x=>{if(x.name!=='additionalCategories')p[x.name]=x.checked;});if(form.querySelector('.gear-category-extra'))p.additionalCategories=fd.getAll('additionalCategories').filter(x=>x!==p.category);return p;}
function form(title,fields,cb,extra=''){openDrawer(title,'<form id="drawerForm" class="fieldgroup"><div class="grid">'+fields+'</div>'+extra+'</form>',cb);}
function eq(id){return data?.gear.find(g=>g.id===id);}
function res(id){return data?.reservations.find(r=>r.id===id);}
function own(g){return isCore()&&g.ownerId===data.me.id;}
function loadPhotos(){document.querySelectorAll('img[data-photo]').forEach(async img=>{
 if(img.dataset.loading||img.dataset.loaded)return;
 const frame=img.closest('.gear-photo-frame'),wait=frame?.querySelector('.photo-wait'),failed=frame?.querySelector('.photo-failed');
 const token=session,id=img.dataset.photo,slot=Number(img.dataset.slot||0),member=data?.me?.id,version=eq(id)?.photoVersions?.[slot]||'';
 const current=()=>img.isConnected&&token===session&&member===data?.me?.id&&(eq(id)?.photoVersions?.[slot]||'')===version&&!!eq(id);
 img.dataset.loading='1';if(wait)wait.hidden=false;if(failed)failed.hidden=true;
 const fail=()=>{if(!current())return;img.hidden=true;if(wait)wait.hidden=true;if(failed)failed.hidden=false;delete img.dataset.loading;};
 try{const p=await gearPhoto(id,slot);if(!current())return;if(!p){fail();return;}img.onload=()=>{if(current()){img.hidden=false;if(wait)wait.hidden=true;img.dataset.loaded='1';delete img.dataset.loading;}};img.onerror=fail;img.src=p;if(img.complete&&img.naturalWidth)img.onload();}catch(_){fail();}
});}
/* ---------- sign-in ----------
 * 1. beginSiteLogin gives a Google address. This browser keeps a secret key (loginKeep).
 * 2. Google sends the person to the script, which shows a Continue button back to this page with a one-time #login= code.
 * 3. This page swaps the code plus its own key for a session. Neither works without the other, so a sign-in link that
 *    someone else sends can't give them your account.
 * Sign-in stays in the same tab on every device.
 */
let loginAttempt=0,loginPopup=null;
const loginKeep={get(){try{const v=JSON.parse(store.get('login')||'null');return v&&v.until>Date.now()?v:null;}catch(_){return null;}},set(v){store.set('login',JSON.stringify({...v,until:Date.now()+600000}));},clear(){store.remove('login');}};
function login(message=''){
 const attempt=++loginAttempt;session='';$('app').hidden=false;$('loading').hidden=true;$('topActions').innerHTML='';
 $('app').innerHTML='<section class="panel profile"><h2>Sign in</h2><p>Access is restricted to invited SRO Gear Lending Library members.</p>'+(message?'<p class="note" role="alert">'+esc(message)+'</p>':'')+'<div id="loginReady" aria-live="polite"></div></section>'+installRow();
 prepareLogin(attempt);
}
async function prepareLogin(attempt){
 const holder=$('loginReady');if(!holder||attempt!==loginAttempt)return;
 pickerProgress(holder,'Preparing Google sign-in…');
 try{
  const a=await rpc('beginSiteLogin',INITIAL.invite);
  if(attempt!==loginAttempt||!holder.isConnected)return;
  holder.innerHTML='';const link=document.createElement('a');link.className='btn primary';link.href=a.url;link.textContent='Sign in with Google';holder.appendChild(link);
  const expiry=setTimeout(()=>{if(attempt===loginAttempt&&holder.isConnected)prepareLogin(attempt);},480000);
  link.onclick=()=>{clearTimeout(expiry);loginKeep.set({key:a.key});};
 }catch(e){if(attempt===loginAttempt&&holder.isConnected){holder.textContent=err(e)+' ';const retry=document.createElement('button');retry.className='btn';retry.textContent='Retry';retry.onclick=()=>prepareLogin(attempt);holder.appendChild(retry);}}
}
/** Back from Google: swap the one-time code for a session. Returns true if this is the small sign-in window. */
async function finishLogin(){
 const code=INITIAL.login;if(!code)return false;INITIAL.login='';
 const keep=loginKeep.get();
 if(!keep)throw Error('Please start sign-in again from this page.');
 const r=await rpc('finishSiteLogin',code,keep.key);loginKeep.clear();
 session=r.session;INITIAL.invite=r.invite||'';store.set('session',session);
 return !!keep.popup;
}
// Another tab or the sign-in window finished signing in, or signed out.
window.addEventListener('storage',e=>{
 if(e.key!==STORE+'session')return;
 if(e.newValue&&!session){loginAttempt++;session=e.newValue;try{loginPopup?.close();}catch(_){}loginPopup=null;$('loading').hidden=false;$('app').hidden=true;boot(true);}
 else if(session&&e.newValue!==session){data=null;session='';savedCopy.clear().finally(()=>location.reload());}
});
async function enterLibrary(){const l=await rpc('loginState',session);if(!l.registered){register(l);return;}await refresh();$('app').hidden=false;$('loading').hidden=true;}
/** Shows the copy saved on this device, for looking things up without a connection. */
function openSavedCopy(){
 const c=savedCopy.get();if(!c)return false;
 data=c.data;savedAt=c.at;$('loading').hidden=true;render();return true;
}
async function boot(again=false){
 try{
  if(!again){
   if(INITIAL.feedback===true)sessionStorage.setItem('sro-feedback-route','1');else if(INITIAL.feedback===false)sessionStorage.removeItem('sro-feedback-route');
   if(await finishLogin()){$('loading').hidden=true;$('app').hidden=false;$('app').innerHTML='<section class="panel profile"><h2>You\'re signed in</h2><p>You can close this window and go back to the Gear Lending Library.</p></section>';window.close();return;}
   session=store.get('session');
  }
  if(!session){if(!navigator.onLine&&openSavedCopy())return;await savedCopy.clear();login();return;}
  await enterLibrary();
 }catch(e){
  if(e.offline&&openSavedCopy())return;
  if(!e.offline){session='';data=null;store.remove('session');await savedCopy.clear();}
  login(err(e));
 }
}
// Back online while looking at the saved copy: load the real thing, unless something is open.
window.addEventListener('online',()=>{if(savedAt&&!$('drawer').classList.contains('on')&&!document.querySelector('dialog[open]'))boot(true);});
function register(l){$('loading').hidden=true;$('app').hidden=false;$('app').innerHTML='<section class="panel profile"><h2>'+ (l.bootstrap?'Administrator registration':'Member registration')+'</h2><p>'+esc(l.identity.email)+'</p><form id="register" class="fieldgroup">'+field('First and last name','name',l.identity.name,'text',true)+field('Phone','phone','','tel',true)+field('Home city or region','city','','text',true)+(l.bootstrap?field('Initial administrator setup code','setupCode','','password',true):field('Invitation code','invite',INITIAL.invite,'text',true))+'<div class="agreement">'+esc(l.agreement.text)+'</div>'+check('I accept the borrowing agreement','accept')+'<button class="btn primary" type="submit">Activate membership</button></form></section>';$('register').onsubmit=async e=>{e.preventDefault();const registration=values(e.target);loading(true);try{await rpc('register',session,{...registration,version:l.agreement.version});await refresh();toast('Membership activated');}catch(e){toast(err(e),true);}finally{loading(false);}};}
function tabs(){return ['Home','Dashboard','Catalogue',...(isCore()?['Lending board','Calendar','My equipment','Incoming requests']:[]),'Basket','My reservations',...(isCore()?['Members']:[]),'Community impact',...(isCore()?['Analytics']:[]),'My profile',...(admin()?['Settings']:[])];}
const MOBILE_PRIMARY=['Home','Catalogue','Basket','Dashboard'];
function mobileNav(){
 const groups=navigationGroups(),activeMore=!MOBILE_PRIMARY.includes(view);
 const others=groups.filter(([name])=>['Borrow','Lend','Community'].includes(name)).map(([name,items])=>[name,items.filter(t=>!MOBILE_PRIMARY.includes(t))]).filter(([,items])=>items.length);
 return '<nav class="mobile-nav" aria-label="Quick navigation">'+MOBILE_PRIMARY.map((t,i)=>'<button class="mobile-tab '+(view===t?'active':'')+'" data-act="tab" data-id="'+esc(t)+'" '+(view===t?'aria-current="page"':'')+'>'+['Home','Borrow','Basket','Dashboard'][i]+(t==='Basket'&&basket.size?' ('+basket.size+')':'')+'</button>').join('')+'<details class="mobile-more" id="mobileMore"><summary class="mobile-tab '+(activeMore?'active':'')+'">More</summary><div class="mobile-more-menu" aria-label="More destinations">'+others.map(([name,items])=>'<div class="mobile-menu-group"><strong>'+esc(name)+'</strong>'+items.map(t=>'<button type="button" data-act="tab" data-id="'+esc(t)+'" '+(view===t?'aria-current="page"':'')+'>'+esc(t)+'</button>').join('')+'</div>').join('')+'<div class="mobile-menu-group"><strong>Account</strong>'+['My profile',...(admin()?['Settings']:[])].map(t=>'<button type="button" data-act="tab" data-id="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div></div></details></nav>';
}
function googleAvatarUrl(m){const url=String(m?.googlePicture||'');return /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\/[^\s<>\x22]{1,1000}$/i.test(url)?url:'';}
function profileAvatar(){
 const initials=String(data.me.name||'').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'M';
 return '<span class="avatar-initials">'+esc(initials)+'</span>'+(data.me.profilePhoto||googleAvatarUrl(data.me)?'<img class="profile-picture" data-avatar alt="" referrerpolicy="no-referrer" hidden>':'');
}
async function loadAvatar(){
 const m=data?.me,token=session;if(!m)return;
 const imgs=[...document.querySelectorAll('img[data-avatar]')];if(!imgs.length)return;
 const current=()=>token===session&&data?.me.id===m.id;
 const fallback=googleAvatarUrl(m);
 // Install handlers before setting src. Keep initials visible until the image has really loaded.
 const show=(img,src,canFallback=false)=>{
  if(!current()||!img.isConnected||!src)return;
  img.hidden=true;
  img.onload=()=>{if(current()&&img.isConnected)img.hidden=false;};
  img.onerror=()=>{img.hidden=true;if(canFallback&&fallback&&current())show(img,fallback);};
  img.src=src;
  if(img.complete&&img.naturalWidth>0)img.onload();
 };
 let photo='';
 if(m.profilePhoto&&!savedAt){try{const src=await rpc('profilePhoto',token);if(/^data:image\/(jpeg|png|webp);base64,/.test(src))photo=src;}catch(_){}}
 if(!current())return;
 imgs.forEach(img=>show(img,photo||fallback,!!photo));
}
function homeAccount(){
 return '<button class="profile-avatar" type="button" data-act="tab" data-id="My profile" aria-label="My profile" title="My profile">'+profileAvatar()+'</button><details class="home-account" id="homeAccount"><summary aria-label="Account menu" title="Account menu">⋮</summary><div class="home-account-menu"><strong>'+esc(data.me.name)+'</strong>'+btn('My profile','tab','My profile')+(admin()?btn('Settings','tab','Settings'):'')+(typeof fbMenu==='function'?fbMenu():'')+btn('Sign out','logout')+'</div></details>';
}
function navigationGroups(){return [['Home',['Home']],['Dashboard',['Dashboard']],['Borrow',['Catalogue','My reservations']],['Basket',['Basket']],...(isCore()?[['Lend',['My equipment','Incoming requests','Lending board','Calendar']]]:[]),['Community',['Members','Community impact','Analytics']]].map(([name,items])=>[name,items.filter(t=>tabs().includes(t))]).filter(([,items])=>items.length);}
function viewNavigation(){
 const groups=navigationGroups(),active=groups.find(([,items])=>items.includes(view));
 return '<nav class="sectabs" aria-label="Main navigation">'+groups.map(([name,items])=>'<button class="'+(items.includes(view)?'active':'')+'" data-act="tab" data-id="'+esc(items[0])+'" '+(items.includes(view)?'aria-current="page"':'')+'>'+esc(name)+(name==='Basket'?' ('+basket.size+')':'')+'</button>').join('')+'</nav>'+(active?.[1].length>1?'<nav class="group-nav" aria-label="'+esc(active[0])+' navigation">'+active[1].map(t=>'<button class="btn '+(view===t?'group-active':'')+'" type="button" data-act="tab" data-id="'+esc(t)+'" '+(view===t?'aria-current="page"':'')+'>'+esc(t)+'</button>').join('')+'</nav>':'')+mobileNav();
}
const HEROES=[['home-hero.webp','65% 60%','73% 58%'],['home-misty-lake.webp','center 52%','55% 50%'],['home-riverside-camp.webp','center 60%','65% 60%'],['home-sunset-camp.webp','center 56%','70% 55%'],['home-portage-gear.webp','center 55%','64% 55%'],['home-camp-kitchen.webp','center 60%','70% 60%'],['home-beach-camp.webp','center 52%','44% 53%']];
function selectHomeHero(home){
 if(home&&lastHomeView!=='Home'){
  let previous=heroIndex;try{const stored=sessionStorage.getItem('sro-last-hero');if(previous<0&&stored!==null)previous=Number(stored);}catch(_){}
  const choices=HEROES.map((_,i)=>i).filter(i=>i!==previous);heroIndex=choices[Math.floor(Math.random()*choices.length)];try{sessionStorage.setItem('sro-last-hero',String(heroIndex));}catch(_){}
  const [file,desktop,mobile]=HEROES[heroIndex];const style=document.documentElement?.style;if(style){style.setProperty('--home-image','url("../images/'+file+'")');style.setProperty('--home-position',desktop);style.setProperty('--home-position-mobile',mobile);}
 }
 lastHomeView=home?'Home':view;
}
function render(){if(typeof fbMount==='function'&&fbMount()){lastHomeView='feedback';return;}if(!tabs().includes(view))view='Home';$('app').hidden=false;const home=view==='Home';selectHomeHero(home);if(home){const dest=isCore()?'My equipment':'My reservations',secondary=$('homeSecondary');secondary.textContent=dest;secondary.dataset.id=dest;const dashboardButton=$('homeDashboard');dashboardButton.textContent='My dashboard'+(dashboardTaskCount()?' ('+dashboardTaskCount()+')':'');}
 $('topActions').innerHTML=(home?installRow():'')+homeAccount();$('app').innerHTML=(home?'<section id="homeDates" class="home-dates panel" aria-label="Borrow equipment"><h2>Find available gear</h2><form id="homeTripForm" class="trip-form home-trip-form" aria-label="Find gear for your trip"></form></section>'+homeImpactScreen():viewNavigation())+(savedAt?'<div class="note" role="status">You\'re offline. You can look things up, but not make changes. Saved copy from '+esc(new Date(savedAt).toLocaleString('en-CA',{dateStyle:'medium',timeStyle:'short'}))+' '+btn('Try again','reconnect')+'</div>':'')+(eligible()?'':'<div class="note">'+esc(data.me.status==='Active'?'Accept the current borrowing agreement before requesting equipment.':'Borrowing privileges: '+data.me.status)+ ' '+btn('View agreement','agreement')+'</div>')+'<section id="content"></section>';if(home)$('homeTripForm').innerHTML=tripDateFields()+'<button class="btn primary" type="submit">Find available gear</button>';content();if(typeof document.querySelectorAll==='function')loadAvatar();if(home)fetchHomeImpact();}
function content(){const c=$('content');if(!c)return;let html='';switch(view){case'Home':html=homePersonal();break;case'Dashboard':html=dashboard();break;case'Catalogue':case'My equipment':html=gearView();break;case'Lending board':html=lendingBoard();break;case'Calendar':html=masterCalendar();break;case'Basket':html=basketView();break;case'My reservations':html=confirmationView()+reservationList(data.reservations.filter(r=>r.borrowerId===data.me.id||r.transferOutgoingName&&r.transferFrom),'My reservations and loans');break;case'Incoming requests':html=incomingView();break;case'Members':html=membersView();break;case'My profile':html=profileView();break;case'Settings':html=settingsView();break;case'Community impact':case'Analytics':html=reportScreen();break;}c.innerHTML=html;loadPhotos();if(['Analytics','Community impact'].includes(view))fetchReport();}
function pickupByMe(r){return isCore()&&(r.pickupCustodianId||r.gearOwner)===data.me.id;}
function returnByMe(r){return isCore()&&r.returnCustodyState!=='Requested'&&(r.returnCustodianId||r.pickupCustodianId||r.gearOwner)===data.me.id;}
function involvedCustody(r){return pickupByMe(r)||returnByMe(r)||isCore()&&r.returnCustodyState==='Requested'&&r.returnCustodianId===data.me.id;}
function dashboardTasks(){
 const mine=data.reservations||[],owner=r=>isCore()&&r.gearOwner===data.me.id,borrower=r=>r.borrowerId===data.me.id;
 return mine.filter(r=>reschedulePending(r)?owner(r):(reservationException(r)?(cancellationPending(r)?owner(r):owner(r)||borrower(r)||pickupByMe(r)):
 isCore()&&r.returnCustodyState==='Requested'&&r.returnCustodianId===data.me.id||returnByMe(r)&&r.status==='Return pending'||pickupByMe(r)&&r.status==='Approved'&&!r.pickupAt||owner(r)&&(r.status==='Pending'||reservationActive(r)&&r.extensionStatus==='Pending'||r.status==='Return pending'||r.status==='Approved'&&!r.pickupAt&&!r.transferFrom||reservationActive(r)&&!r.returnAt||r.status==='Approved'&&r.transferReleased&&r.transferReceived)||borrower(r)&&['Checked out','Return pending'].includes(r.status)&&!r.borrowerAcknowledged));
}
function dashboardTaskCount(){return dashboardTasks().length+(data.gear||[]).filter(g=>g.custodyMove&&(g.custodyMove.state==='Requested'&&g.custodyMove.from===data.me.id||g.custodyMove.state==='Released'&&g.custodyMove.to===data.me.id)).length;}
function homePersonal(){
 const mine=(data.reservations||[]).filter(r=>r.borrowerId===data.me.id),active=r=>['Checked out','Return pending'].includes(r.status);
 const stats=[['Upcoming reservations',mine.filter(r=>r.status==='Approved'&&!reservationException(r)).length,'My reservations'],['Active loans',mine.filter(active).length,'My reservations'],['Actions required',dashboardTaskCount(),'Dashboard'] ];
 if(isCore())stats.push(['Incoming requests',data.reservations.filter(r=>r.gearOwner===data.me.id&&(r.status==='Pending'||cancellationPending(r)||reschedulePending(r))).length,'Incoming requests']);
 const recent=[...data.gear].reverse().filter(g=>g.access!=='Private'||g.ownerId===data.me.id).slice(0,4);
 const late=mine.filter(r=>active(r)&&(r.end<data.today||r.returnAt&&Date.parse(r.returnAt)<Date.now()));
 return (late.length?'<div class="note">'+esc(late.length)+' overdue loan'+(late.length===1?'':'s')+' '+btn('View loans','tab','My reservations')+'</div>':'')+'<h2 class="page-title">My activity</h2><div class="home-personal-grid">'+stats.map(([label,n,dest])=>'<button class="stat" data-act="tab" data-id="'+esc(dest)+'"><span class="n">'+n+'</span><span class="l">'+esc(label)+'</span></button>').join('')+'</div><div class="row"><h2 class="page-title">Recently added equipment</h2><span class="spacer"></span>'+btn('Browse all gear','browseAll')+'</div>'+(recent.length?'<div class="catalog">'+recent.map(card).join('')+'</div>':'<p class="empty">No equipment listed yet.</p>');
}
function dashboard(){
 const mine=data.reservations.filter(r=>r.borrowerId===data.me.id||r.gearOwner===data.me.id||involvedCustody(r)),owner=r=>r.gearOwner===data.me.id&&isCore(),active=r=>['Checked out','Return pending'].includes(r.status),soon=addDate(data.today,7);
 const attention=mine.filter(r=>!reservationException(r)&&owner(r)&&(r.status==='Pending'||r.extensionStatus==='Pending'&&reservationActive(r)||r.status==='Return pending'||r.transferReleased&&r.transferReceived&&r.status==='Approved')).map(r=>({r,label:r.status==='Pending'?'Review request':r.extensionStatus==='Pending'?'Review extension':r.status==='Return pending'?'Confirm return':'Review transfer'}));
 attention.push(...mine.filter(r=>r.gearOwner!==data.me.id&&isCore()&&r.returnCustodyState==='Requested'&&r.returnCustodianId===data.me.id).map(r=>({r,label:'Respond to return request'})),...mine.filter(r=>r.gearOwner!==data.me.id&&returnByMe(r)&&r.status==='Return pending').map(r=>({r,label:'Confirm return'})));
 const borrowerTasks=mine.filter(r=>r.borrowerId===data.me.id&&active(r)&&!r.borrowerAcknowledged).map(r=>({r,label:'Acknowledge receipt'}));attention.push(...borrowerTasks);
 attention.unshift(...mine.filter(r=>owner(r)&&reschedulePending(r)).map(r=>({r,label:'Review reschedule request'})),...mine.filter(r=>owner(r)&&cancellationPending(r)).map(r=>({r,label:'Review cancellation'})),...mine.filter(r=>missedPickup(r)&&!cancellationPending(r)&&!reschedulePending(r)&&(owner(r)||r.borrowerId===data.me.id||pickupByMe(r))).map(r=>({r,label:'Review missed pickup'})));
 const arrangements=mine.filter(r=>!reservationException(r)&&!reschedulePending(r)&&reservationActive(r)&&(pickupByMe(r)&&r.status==='Approved'&&!r.pickupAt&&!r.transferFrom||returnByMe(r)&&!r.returnAt)).map(r=>({r,label:pickupByMe(r)&&r.status==='Approved'&&!r.pickupAt&&!r.transferFrom?'Arrange pickup':'Arrange return',kind:pickupByMe(r)&&r.status==='Approved'&&!r.pickupAt&&!r.transferFrom?'pickup':'return'}));
 const pickups=mine.filter(r=>!reservationException(r)&&r.status==='Approved'&&(r.pickupAt||r.transferAt)&&r.start<=soon).map(r=>({r,label:'View pickup'}));
 const returns=mine.filter(r=>active(r)&&r.end>=data.today&&r.end<=soon&&(!r.returnAt||Date.parse(r.returnAt)>=Date.now())).map(r=>({r,label:'View return'}));
 const overdue=mine.filter(r=>active(r)&&(r.end<data.today||r.returnAt&&Date.parse(r.returnAt)<Date.now())).map(r=>({r,label:'Review overdue loan'}));
 const votes=(data.nominations||[]).filter(n=>n.status==='Pending'&&!(data.votes||[]).some(v=>v.nominationId===n.id&&v.voterId===data.me.id));
 function group(title,items){return '<h3 class="section-title">'+title+'</h3><div class="list">'+(items.map(({r,label,kind})=>'<div class="panel task-row"><div><strong>'+esc(r.gearName)+' · '+itemQty(r)+' ×</strong><p class="caption">'+esc(owner(r)?r.borrowerName:r.ownerName)+' · <span class="mono">'+esc(r.start)+' – '+esc(r.end)+'</span></p></div>'+btn(label,kind?'arrangeKind':'reservation',kind?r.id+'|'+kind:r.id)+'</div>').join('')||'<p class="empty">Nothing to do here.</p>')+'</div>';}
 const stats=[['Items in library',data.gear.length,'Catalogue'],['My reservations',mine.filter(r=>r.borrowerId===data.me.id&&(reservationActive(r)||r.status==='Pending')).length,'My reservations'],...(isCore()?[['Incoming requests',mine.filter(r=>owner(r)&&(r.status==='Pending'||cancellationPending(r)||reschedulePending(r)||reservationActive(r)&&r.extensionStatus==='Pending')).length,'Incoming requests'],['Nominations awaiting vote',votes.length,'Members']]:[])];
 return '<h2 class="page-title home-dashboard-title">My dashboard</h2><div class="stats">'+stats.map(t=>'<button class="stat" data-act="tab" data-id="'+t[2]+'"><span class="n">'+t[1]+'</span><span class="l">'+t[0]+'</span></button>').join('')+'</div>'+group('Needs your attention',attention)+(votes.length?'<div class="panel"><strong>Guest nominations awaiting your vote</strong><div class="row">'+votes.map(n=>btn(n.name,'nomination',n.id)).join('')+'</div></div>':'')+batchArrangements(mine)+group('Arrangements required',arrangements)+group('Upcoming pickups',pickups)+group('Upcoming returns',returns)+group('Overdue',overdue)+(isCore()?'<h3 class="section-title">Custody transfers</h3>'+ (data.gear.filter(g=>g.custodyMove).map(g=>'<div class="panel row"><strong>'+esc(g.product)+'</strong>'+custodyMoveControls(g)+'</div>').join('')||'<p class="empty">No transfers waiting.</p>'):'')+(isCore()?'<h3 class="section-title">Equipment in my temporary custody</h3>'+ (data.gear.filter(g=>!own(g)&&g.custodians?.some(c=>c.memberId===data.me.id&&c.quantity)).map(g=>'<div class="panel row"><strong>'+esc(g.product)+'</strong><span class="caption">'+g.custodians.find(c=>c.memberId===data.me.id).quantity+' units</span>'+btn('View equipment','gear',g.id)+'</div>').join('')||'<p class="empty">No equipment in your temporary custody.</p>'):'');
}
function dayNumber(d){return Date.parse(d+'T00:00:00Z')/86400000;}
function addDate(d,n){return new Date((dayNumber(d)+n)*86400000).toISOString().slice(0,10);}
function torontoDate(v){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v)).filter(x=>['year','month','day'].includes(x.type)).reduce((o,x)=>(o[x.type]=x.value,o),{});}
function returnDate(v){const p=torontoDate(v);return p.year+'-'+p.month+'-'+p.day;}
function itemQty(x){return Number(x?.quantity||1);}
function usableQty(g){return g.lendableQuantity!==undefined?Number(g.lendableQuantity):(['Unavailable','Maintenance'].includes(g.status)?0:itemQty(g)-Number(g.maintenanceQuantity||0));}
function dateCounts(g,d){
 const total=itemQty(g),usable=usableQty(g);
 const reserved=data.calendar.filter(r=>r.gearId===g.id&&r.start<=d&&(d<=r.end||r.overdue)).reduce((n,r)=>n+itemQty(r),0);
 const blocked=data.blocks.filter(r=>r.gearId===g.id&&r.start<=d&&d<=r.end).reduce((n,r)=>n+itemQty(r),0);
 return {total,usable,reserved,blocked,free:Math.max(0,usable-reserved-blocked)};
}
function cooldownConflict(g,a,b){
 const cd=Number(data.settings.cooldownDays);
 return !own(g)&&data.reservations.some(r=>r.gearId===g.id&&r.borrowerId===data.me.id&&['Approved','Checked out','Return pending','Returned'].includes(r.status)&&
 (['Checked out','Return pending'].includes(r.status)&&r.end<data.today?b>=addDate(r.start,-cd):a<=addDate(r.actualReturn?returnDate(r.actualReturn):r.end,cd)&&b>=addDate(r.start,-cd)));
}
function dateStatus(g,d,borrower=false){
 if(d<data.today)return 'Past';
 if(borrower&&cooldownConflict(g,d,d))return 'Cooldown';
 const c=dateCounts(g,d);
 if(c.free===c.total)return 'Available';
 if(c.free>0)return 'Partial';
 if(c.usable===0)return 'Unavailable';
 if(c.reserved>0)return 'Reserved';
 if(c.blocked>0)return 'Blackout';
 return 'Unavailable';
}
function holderCapacity(g,c,a,b){if(!c.active||!a||!b||!usableQty(g))return 0;const rs=data.calendar.filter(r=>r.gearId===g.id&&(r.custodianId||g.ownerId)===c.memberId);const blocks=data.blocks.filter(x=>x.gearId===g.id);const dates=new Set([a]);for(const r of [...rs,...blocks]){if(r.start>=a&&r.start<=b)dates.add(r.start);if(r.end>=a&&r.end<b)dates.add(addDate(r.end,1));}return Math.max(0,Math.min(...[...dates].map(d=>c.quantity-c.maintenance-Number(c.moving||0)-rs.filter(r=>r.start<=d&&(d<=r.end||r.overdue)||r.custodyOutgoing&&r.end<d).reduce((n,r)=>n+itemQty(r),0)-blocks.filter(r=>r.start<=d&&d<=r.end).reduce((n,r)=>n+itemQty(r),0))));}
function rangeCapacity(g,a,b,borrower=true){
 if(!g||!a||!b||a<data.today||b<a||!Number.isFinite(dayNumber(a))||!Number.isFinite(dayNumber(b)))return 0;
 if(borrower&&cooldownConflict(g,a,b))return 0;
 const boundaries=new Set([a]);
 for(const r of [...data.calendar,...data.blocks]){
  if(r.gearId!==g.id||r.start>b||(!r.overdue&&r.end<a))continue;
  if(r.start>=a&&r.start<=b)boundaries.add(r.start);
  if(!r.overdue&&r.end>=a&&r.end<b)boundaries.add(addDate(r.end,1));
 }
 const total=Math.min(...[...boundaries].map(d=>dateCounts(g,d).free));return g.custodians?.length?Math.min(total,Math.max(0,...g.custodians.map(c=>holderCapacity(g,c,a,b)))):total;
}
function available(g,a,b,quantity=1){if(!a&&!b)return true;a=a||b;b=b||a;return rangeCapacity(g,a,b)>=quantity;}
function requestRangeValid(g,a,b,quantity=1){return Number.isSafeInteger(Number(quantity))&&Number(quantity)>=1&&a>=data.earliestPickup&&b>=a&&dayNumber(b)-dayNumber(a)+1<=Number(data.settings.maxDays)&&available(g,a,b,Number(quantity));}
function quantityLine(g){const c=dateCounts(g,data.today);return '<span class="caption"><span class="mono">'+c.free+' / '+c.total+'</span> available today'+(g.activeQuantity?' · '+Number(g.activeQuantity)+' checked out':'')+(g.maintenanceQuantity?' · '+Number(g.maintenanceQuantity)+' in maintenance':'')+'</span>'+(g.stockShortage?'<span class="note">Potential stock shortage; review confirmed bookings and blackouts.</span>':'');}
function tripDateError(a,b){
 if(!a||!b)return 'Choose both pickup and return dates.';
 if(!Number.isFinite(dayNumber(a))||!Number.isFinite(dayNumber(b))||a<data.earliestPickup)return 'Choose a pickup date on or after '+(data.earliestPickup||data.today)+'.';
 if(b<a)return 'Return must not precede pickup.';
 if(dayNumber(b)-dayNumber(a)+1>Number(data.settings.maxDays))return 'Loans can be up to '+data.settings.maxDays+' days.';
 return '';
}
function setTripDates(a='',b=''){
 requestDates={start:a,end:b};
 const dates=a&&b?requestDates:{start:'',end:''};
 viewFilters.Catalogue={...(viewFilters.Catalogue||blankFilters()),...dates};
 if(view==='Catalogue')Object.assign(filter,dates);
}
function tripDateFields(){
 const earliest=data.earliestPickup||data.today;
 return dateField('Pickup date','start',requestDates.start,earliest)+dateField('Return date','end',requestDates.end,requestDates.start||earliest,requestDates.start?addDate(requestDates.start,Number(data.settings.maxDays)-1):'');
}
function tripBar(){
 return '<section class="panel trip-context"><div class="row"><h3>Your borrowing dates</h3><span class="spacer"></span>'+btn('View basket ('+basket.size+')','tab','Basket')+'</div><form class="trip-form" id="catalogueTripForm">'+tripDateFields()+'<button class="btn primary" type="submit">Find available gear</button></form><div class="row"><p class="caption">'+(filter.start&&filter.end?'Showing equipment available throughout your dates.':'Choose your trip dates to see available equipment.')+'</p><span class="spacer"></span>'+btn('Browse all gear','browseAll')+'</div></section>';
}
function pendingConflict(g,a,b){return data.reservations.some(r=>r.gearId===g.id&&r.borrowerId===data.me.id&&r.status==='Pending'&&r.start<=b&&r.end>=a);}
function basketStockText(g,a,b,q=1){
 if(!a||!b)return 'Total stock: '+itemQty(g)+'; choose dates to check availability.';
 const cap=rangeCapacity(g,a,b);
 if(pendingConflict(g,a,b))return 'Conflict: you already have a pending request for these dates.';
 return cap+' available for these dates'+(!requestRangeValid(g,a,b,q)?' — Conflict: adjust dates or quantity.':'');
}
function tripAvailability(g,a=filter.start,b=filter.end){
 const cap=rangeCapacity(g,a,b);
 return '<span class="statusline"><span class="dot" style="background:'+ST[cap?'Available':'Unavailable']+'"></span>'+ (cap?'Available for your dates':'Unavailable for your dates')+'</span><span class="caption mono">'+cap+' / '+itemQty(g)+' units available</span>';
}
function updateBasketAvailability(form){
 const a=form.elements.start.value,b=form.elements.end.value;
 for(const id of basket){const gear=eq(id),input=form.elements['qty_'+id],label=$('stock_'+id);if(!gear||!input||!label)continue;
 const max=a&&b?rangeCapacity(gear,a,b):itemQty(gear);
 input.max=String(Math.max(1,max));label.textContent=basketStockText(gear,a,b,input.value);label.classList.toggle('trip-conflict',!!a&&!!b&&(!requestRangeValid(gear,a,b,input.value)||pendingConflict(gear,a,b)));
 }
}
function dateField(label,name,value,min,max='',required=true){return field(label,name,value,'date',required).replace('type="date"','type="date" min="'+esc(min)+'"'+(max?' max="'+esc(max)+'"':''));}
function filtered(){return data.gear.filter(g=>(view!=='My equipment'||g.ownerId===data.me.id)&&(!filter.q||[g.product,g.manufacturer,g.description].join(' ').toLowerCase().includes(filter.q.toLowerCase()))&&(!filter.category||itemCategories(g).includes(filter.category))&&(!filter.owner||g.ownerName===filter.owner)&&(!filter.size||String(g.size).toLowerCase().includes(filter.size.toLowerCase()))&&(!filter.condition||g.condition===filter.condition)&&(!filter.centre||g.centres.includes(filter.centre)&&(!filter.start||!g.custodians?.length||g.custodians.some(c=>c.centres.includes(filter.centre)&&holderCapacity(g,c,filter.start,filter.end)>0)))&&(!filter.access||g.access===filter.access)&&(view!=='Catalogue'||(!filter.start&&!filter.end)||(!own(g)&&requestRangeValid(g,filter.start,filter.end)&&!pendingConflict(g,filter.start,filter.end))));}
function toolbar(){return '<form id="filter" class="toolbar">'+field('Search','q',filter.q)+select('Category','category',['',...data.categories.map(c=>c.name)],filter.category)+select('Owner','owner',['',...new Set(data.gear.map(g=>g.ownerName).filter(Boolean))],filter.owner)+field('Size','size',filter.size)+select('Condition','condition',['',...conditions],filter.condition)+select('Handover centre','centre',['',...new Set(data.gear.flatMap(g=>g.centres))],filter.centre)+(isCore()?select('Lending access','access',[{label:'All eligible',value:''},{label:'Guest accessible',value:'All'},{label:'Core only',value:'Core'},{label:'Private',value:'Private'}],filter.access):'')+'<button class="btn" type="submit">Apply filters</button>'+btn('Clear','clearFilter')+'</form>';}
function card(g){const dated=view==='Catalogue'&&filter.start&&filter.end;const next=data.calendar.filter(r=>r.gearId===g.id&&r.start>=data.today).sort((a,b)=>a.start.localeCompare(b.start))[0];return '<article class="card"><button class="card" style="border:0;padding:0" data-act="gear" data-id="'+esc(g.id)+'">'+photo(g)+'<b>'+esc(g.manufacturer+' '+g.product)+'</b><span class="row">'+pill(g)+'</span><span class="row"><span class="who">Owner: '+esc(g.ownerName)+'</span></span>'+(g.custodians?.some(c=>c.memberId!==g.ownerId)?'<span class="row caption">Pickup: '+esc(g.centres.join(', '))+'</span>':'')+'<span class="row">'+(dated?tripAvailability(g)+' <span class="muted">'+esc(g.condition)+'</span>':status(g.status)+' <span class="muted">'+esc(g.condition)+'</span></span><span class="row">'+quantityLine(g))+'</span>'+(next&&!dated?'<span class="row caption">Next reservation <span class="mono">'+esc(next.start)+'</span></span>':'')+'</button>'+(eligible()&&!own(g)&&(basket.has(g.id)||usableQty(g)>0)?'<div class="row" style="margin-top:8px">'+btn(basket.has(g.id)?'Remove from basket':'Add to basket','basketToggle',g.id)+'</div>':'')+'</article>';}
function gearView(){const list=filtered();return '<div class="row"><h2 class="page-title">'+esc(view)+'</h2><span class="spacer"></span>'+(isCore()?btn('Add equipment','newGear','','primary'):'')+'</div>'+(view==='Catalogue'?tripBar():'')+toolbar()+'<div class="catalog">'+(list.map(card).join('')||'<div class="empty">'+(view==='Catalogue'&&filter.start&&filter.end?'No equipment available for these dates and filters. Try changing them.':'No equipment matches.')+'</div>')+'</div>';}
const LENDING_STAGES=['Awaiting approval','Pickup arrangements','Ready for pickup','Checked out','Return pending'];
let lendingMode='personal',lendingScope='all',lendingStage='all',lendingSearch='',lendingOwner='',lendingCustodian='';
function lendingPhase(r){return r.status==='Pending'?LENDING_STAGES[0]:r.status==='Approved'?(r.pickupAt||r.transferAt?LENDING_STAGES[2]:LENDING_STAGES[1]):['Checked out','Return pending'].includes(r.status)?r.status:'';}
function lendingRelevant(r){return isCore()&&(r.gearOwner===data.me.id||involvedCustody(r));}
function lendingCommunityAvailable(){return isCore()&&!savedAt&&Array.isArray(data.lendingOverview);}
function lendingRows(){
 const personal=(data.reservations||[]).filter(r=>lendingRelevant(r)&&lendingPhase(r));
 if(lendingMode!=='community'||!lendingCommunityAvailable())return personal;
 const rows=new Map(data.lendingOverview.filter(r=>lendingPhase(r)).map(r=>[r.id,{...r,overviewOnly:true}]));
 for(const r of personal)rows.set(r.id,r);
 return [...rows.values()];
}
function lendingDeadline(r){const phase=lendingPhase(r);return String(phase===LENDING_STAGES[0]?r.start:phase===LENDING_STAGES[1]||phase===LENDING_STAGES[2]?r.pickupAt||r.transferAt||r.start:r.returnAt||r.end);}
function lendingLate(r){return missedPickup(r)|| ['Checked out','Return pending'].includes(r.status)&&(r.end<data.today||r.returnAt&&Date.parse(r.returnAt)<Date.now());}
function lendingGroups(rs){
 const groups=new Map();
 for(const r of rs){const phase=lendingPhase(r);if(!phase)continue;const key=JSON.stringify([phase,r.gearOwner,r.borrowerId,r.basketId||r.id]);if(!groups.has(key))groups.set(key,{phase,items:[]});groups.get(key).items.push(r);}
 return [...groups.values()].map(g=>({...g,items:g.items.sort((a,b)=>lendingDeadline(a).localeCompare(lendingDeadline(b))),overdue:g.items.some(lendingLate)})).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||lendingDeadline(a.items[0]).localeCompare(lendingDeadline(b.items[0])));
}
function lendingHolder(r){return ['Pending','Approved'].includes(r.status)?r.pickupCustodianId||r.gearOwner:r.returnCustodyState==='Requested'?r.returnCustodianId||r.pickupCustodianId||r.gearOwner:r.returnCustodianId||r.pickupCustodianId||r.gearOwner;}
function lendingCard(group){
 const {items,phase,overdue}=group,r=items[0],qty=items.reduce((n,x)=>n+itemQty(x),0),dates=[...new Set(items.map(x=>x.start+' – '+x.end))];
 return '<article class="lending-card"><details><summary><strong>'+esc(r.borrowerName||'Borrower')+'</strong>'+(r.purpose?'<span class="caption">'+esc(r.purpose)+'</span>':'')+'<span class="caption">'+esc(dates.length===1?dates[0]:'Different reservation dates')+' · '+qty+' units · '+items.length+' listing'+(items.length===1?'':'s')+'</span><span class="caption">Owner: '+esc(r.ownerName)+'</span>'+(items.some(missedPickup)?'<span class="pill danger">Missed pickup</span>':'')+(items.some(cancellationPending)?'<span class="pill warn">Cancellation requested</span>':'')+(items.some(reschedulePending)?'<span class="pill warn">Reschedule requested</span>':'')+(items.some(x=>!missedPickup(x)&&lendingLate(x))?'<span class="pill danger">Overdue return</span>':'')+(items.some(x=>x.extensionStatus==='Pending')?'<span class="pill warn">Extension requested</span>':'')+(items.some(x=>x.returnCustodyState==='Requested')?'<span class="pill warn">Return recipient pending</span>':'')+'<span class="lending-preview">'+items.map(x=>esc(x.gearName)+' × '+itemQty(x)).join(' · ')+'</span></summary><div class="lending-lines">'+items.map(x=>'<div class="lending-line"><strong>'+esc(x.gearName)+' × '+itemQty(x)+'</strong><span class="caption">'+esc(x.start)+' – '+esc(x.end)+'</span>'+(x.pickupCustodianName?'<span class="caption">Pickup: '+esc(x.pickupCustodianName)+(meaningfulCentre(x.pickupCentre)?' · '+esc(meaningfulCentre(x.pickupCentre)):'')+'</span>':'')+(x.returnCustodianName?'<span class="caption">Return: '+esc(x.returnCustodianName)+(meaningfulCentre(x.returnCentre)?' · '+esc(meaningfulCentre(x.returnCentre)):'')+'</span>':'')+((x.pickupAt||x.transferAt)&&phase===LENDING_STAGES[2]?'<span class="caption">'+esc(formatHandoverDate(x.pickupAt||x.transferAt))+(x.transferFrom?' · Direct transfer':'')+'</span>':'')+(x.returnAt&&['Checked out','Return pending'].includes(phase)?'<span class="caption">'+esc(formatHandoverDate(x.returnAt))+'</span>':'')+(missedPickup(x)?'<span class="pill danger">Missed pickup</span>':'')+(cancellationPending(x)?'<span class="pill warn">Cancellation requested</span>':'')+(reschedulePending(x)?'<span class="pill warn">Reschedule requested</span>':'')+(!missedPickup(x)&&lendingLate(x)?'<span class="pill danger">Overdue</span>':'')+(x.overviewOnly?'<span class="caption">Read only · Managed by the owner or designated handover member</span>':btn('View reservation','reservation',x.id))+'</div>').join('')+'</div></details></article>';
}
function lendingBoard(){
 if(!isCore())return '';
 const community=lendingMode==='community'&&lendingCommunityAvailable(),relevant=lendingRows(),names=(data.members||[]),label=id=>names.find(m=>m.id===id)?.name||relevant.find(r=>r.gearOwner===id)?.ownerName||id,opts=ids=>[...new Set(ids.filter(Boolean))].map(id=>({value:id,label:label(id)}));
 const rs=relevant.filter(r=>(community||lendingScope==='all'||lendingScope==='owned'&&r.gearOwner===data.me.id||lendingScope==='custody'&&involvedCustody(r)&&r.gearOwner!==data.me.id)&&(!lendingOwner||lendingOwner===r.gearOwner)&&(!lendingCustodian||lendingCustodian===lendingHolder(r))&&(!lendingSearch||[r.borrowerName,r.gearName,r.purpose,r.ownerName].join(' ').toLowerCase().includes(lendingSearch.toLowerCase())));
 const groups=lendingGroups(rs);
 return '<h2 class="page-title">Lending board</h2><div class="lending-view-selector">'+select('View','lendingMode',[{label:'Personal lending',value:'personal'},...(lendingCommunityAvailable()?[{label:'All lending',value:'community'}]:[])],community?'community':'personal')+'</div><p class="caption">'+(community?'Active lending across the shared library. Other members’ reservations are read only.':'Active lending and handovers for equipment you own or help manage.')+'</p><form id="lendingFilter" class="toolbar">'+(community?'':select('Responsibility','scope',[{label:'All my lending activity',value:'all'},{label:'My equipment',value:'owned'},{label:'Other members’ gear I handle',value:'custody'}],lendingScope))+field('Search','q',lendingSearch)+select('Owner','owner',[{label:'All owners',value:''},...opts(relevant.map(r=>r.gearOwner))],lendingOwner)+select('Handover member','custodian',[{label:'All handover members',value:''},...opts(relevant.map(lendingHolder))],lendingCustodian)+'<button class="btn" type="submit">Apply filters</button>'+btn('Clear','clearLendingFilter')+'</form><div class="lending-stage-selector">'+select('Lending stage','lendingStage',[{label:'All stages',value:'all'},...LENDING_STAGES],lendingStage)+'</div><div class="board lending-board">'+LENDING_STAGES.map((phase,i)=>{const list=groups.filter(g=>g.phase===phase);return '<section class="col lending-lane '+(lendingStage==='all'||lendingStage===phase?'':'lending-mobile-hidden')+'"><div class="col-h">'+'<span class="statusline"><span class="dot" style="background:'+ST[['Pending','Approved','Available','Checked out','Return pending'][i]]+'"></span>'+esc(phase)+'</span>'+'<span class="mono">'+list.length+'</span></div><div class="col-body">'+(list.map(lendingCard).join('')||'<p class="empty">No reservations</p>')+'</div></section>';}).join('')+'</div>';
}
// v1.11: a new item can come from the member's planner gear shed; a linked item says it stays in step.
function shedBlock(g){return g.id?(g.linked?'<p class="caption wide shed-note">Linked to your planner gear shed. Changes you save here show there too.</p>':''):'<div class="wide shed-pick"><p><strong>Already in your planner gear shed?</strong> Pick it from there and it stays in step with the planner.</p>'+btn('Open Personal gear shed','openShed')+'</div>';}
/* Opens the planner's gear shed picker in a large window. The planner tells this page when it's done or
   closed with postMessage; only messages from the planner's address and from this window's frame count. */
function openShed(){
 const d=document.createElement('dialog');d.className='shed-dialog';d.setAttribute('aria-label','Your personal gear shed');
 d.innerHTML='<iframe src="'+PLANNER_URL+'/#/shed-pick" title="Your personal gear shed"></iframe>';
 document.body.appendChild(d);d.showModal();const frame=d.querySelector('iframe');
 const done=()=>{window.removeEventListener('message',onMessage);if(d.open)d.close();d.remove();};
 function onMessage(e){if(e.origin!==PLANNER_URL||e.source!==frame.contentWindow)return;const m=e.data||{};
  if(m.sroShed==='close')done();
  if(m.sroShed==='done'){const n=Number(m.count)||0;done();closeDrawer();toast(n===1?'1 item added from your gear shed':n+' items added from your gear shed');refresh().catch(()=>{});}}
 window.addEventListener('message',onMessage);d.addEventListener('cancel',e=>{e.preventDefault();done();});
}
// Keep the primary category compatible with the planner; extra categories are library-only.
function gearCategoryFields(g){
 const names=data.categories.map(c=>c.name),primary=names.includes(g.category)?g.category:names[0];
 const chooser=select(data.schemaVersion>=21?'Primary category':'Category','category',names,primary,true);
 if(!(data.schemaVersion>=21))return chooser;
 const selected=itemCategories(g);
 return chooser+'<fieldset class="gear-category-extra"><legend>Additional categories (optional)</legend><div class="gear-category-choices">'+names.map(name=>'<label'+(name===primary?' hidden':'')+'><input type="checkbox" name="additionalCategories" value="'+esc(name)+'" '+(name===primary?'disabled':selected.includes(name)?'checked':'')+'><span>'+esc(name)+'</span></label>').join('')+'</div></fieldset>';
}
function syncGearCategoryChoices(form){
 for(const input of form.querySelectorAll('.gear-category-extra input')){
  const primary=input.value===form.elements.category.value;input.disabled=primary;if(primary)input.checked=false;input.closest('label').hidden=primary;
 }
}
function gearForm(g={}){if(!g.id&&isCore()&&!data.centres?.length){returnToGear=true;openDrawer('Set up your exchange point','<p>Before listing equipment, add at least one handover centre in your profile. This tells borrowers where pickup and return can take place.</p>'+btn('Set up exchange point','gearSetup','','primary'));return;}form(g.id?'Edit equipment':'Add equipment',shedBlock(g)+field('Manufacturer','manufacturer',g.manufacturer,'text',true)+field('Product name','product',g.product,'text',true)+gearCategoryFields(g)+field('Size','size',g.size)+numberField('Total quantity','quantity',itemQty(g),1,10000)+numberField('Units in maintenance','maintenanceQuantity',Number(g.maintenanceQuantity||0),0,10000)+select('Condition of lendable units','condition',conditions,g.condition||'Good',true)+select('Lending access','access',[{label:'Owner only',value:'Private'},{label:'Core members',value:'Core'},{label:'Core and guests',value:'All'}],g.access||'Core',true)+field('Replacement value (CAD)','replacementCAD',g.replacementCAD,'number')+field('Storage location (private)','storage',g.storage)+area('Description','description',g.description)+area('Included components (one per line)','components',g.components)+area('Lending instructions','instructions',g.instructions)+area('Private notes','notes',g.notes),p=>saveGearWithPhoto(g,p),photoEditor(g));initPhotoEditor(g);}
function calendar(g){
 const y=month.getFullYear(),m=month.getMonth(),days=new Date(y,m+1,0).getDate(),first=new Date(y,m,1).getDay(),borrower=!own(g)&&eligible();
 return '<div class="calendar-nav">'+btn('Previous','prevMonth',g.id)+'<strong>'+month.toLocaleDateString('en-CA',{month:'long',year:'numeric'})+'</strong>'+btn('Next','nextMonth',g.id)+'</div><div class="calendar">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>'<div class="caption">'+d+'</div>').join('')+Array.from({length:first},()=>'<div></div>').join('')+Array.from({length:days},(_,i)=>{
 const d=y+'-'+String(m+1).padStart(2,'0')+'-'+String(i+1).padStart(2,'0'),phase=dateStatus(g,d,borrower),selectingEnd=!!requestDates.start&&!requestDates.end&&d>=requestDates.start;
 const valid=borrower&&['Available','Partial'].includes(phase)&&(selectingEnd?requestRangeValid(g,requestDates.start,d):d>=data.earliestPickup);
 const selected=borrower&&requestDates.start&&d>=requestDates.start&&d<=(requestDates.end||requestDates.start);
 const c=dateCounts(g,d),label=phase==='Past'?'':c.total>1&&phase!=='Cooldown'?c.free+'/'+c.total:phase,reason=phase==='Past'?'Past date':phase==='Cooldown'?'Borrower cooldown':c.free+' of '+c.total+' available'+(!valid&&borrower?' (not selectable for requested dates)':'');
 const cls='day date-'+phase.toLowerCase()+(selected?' selected':'')+(d===data.today?' today':'');
 return '<button type="button" class="'+cls+'" data-act="pickDay" data-id="'+esc(g.id+'|'+d)+'" '+(!valid?'disabled':'')+' aria-label="'+esc(d+' '+reason)+'" title="'+esc(reason)+'"><span class="mono">'+String(i+1)+'</span>'+(label?'<span class="day-label">'+esc(label)+'</span>':'')+'</button>';
 }).join('')+'</div><p class="caption">Numbers show available / total units. Partial stock can be reserved.</p>';
}
function custodyMoveControls(g){if(!data.schemaVersion||data.schemaVersion<20)return '';const m=g.custodyMove;if(!m)return own(g)?btn('Request custody transfer','moveCustody',g.id):'';return '<div class="note">Custody transfer: '+esc(m.state)+' · '+m.quantity+' units '+(m.from===data.me.id&&m.state==='Requested'?btn('Confirm release','moveCustodyAct',g.id+'|Release'):'')+(m.to===data.me.id&&m.state==='Released'?btn('Confirm receipt','moveCustodyAct',g.id+'|Receive'):'')+(m.state==='Requested'?btn('Cancel transfer','moveCustodyAct',g.id+'|Cancel'):'')+'</div>'; }
function custodyLocations(g){return (g.custodians||[]).map(c=>'<p class="caption">'+esc(c.name)+' · '+c.quantity+' units'+(c.maintenance?' · '+c.maintenance+' in maintenance':'')+' · '+esc(c.centres.join(', ')||'By arrangement')+'</p>').join('');}
function gearDetail(g){const manage=own(g);openDrawer(g.manufacturer+' '+g.product,gallery(g)+'<div class="row">'+pill(g)+status(g.status)+'</div><p>Owner: '+esc(g.ownerName)+' · '+esc(g.condition)+'</p><p>'+quantityLine(g)+'</p><p>'+esc(g.description)+'</p><p><strong>Included components</strong><br>'+esc(g.components||'None listed').replace(/\n/g,'<br>')+'</p><p><strong>Lending instructions</strong><br>'+esc(g.instructions||'None listed')+'</p>'+ (g.replacementCAD!==''?'<p>Replacement value: CAD $'+esc(g.replacementCAD)+'</p>':'')+'<p>Handover centres by arrangement: '+esc(g.centres.join(', '))+'</p>'+custodyLocations(g)+custodyMoveControls(g)+'<h3 class="section-title">Availability calendar</h3>'+calendar(g)+(!manage?'<p class="caption">Borrowing dates: '+esc(requestDates.start||'Choose pickup')+' – '+esc(requestDates.end||'Choose return')+'</p>'+btn('Clear selected dates','clearRequestDates',g.id):'')+(manage?'<h3 class="section-title">Manage equipment</h3><div class="row">'+btn('Edit','editGear',g.id,'primary')+btn('Photos','photo',g.id)+btn('Blackout dates','blackout',g.id)+btn('Change status','gearStatus',g.id)+'</div>'+data.blocks.filter(x=>x.gearId===g.id).map(x=>'<div class="row"><span class="mono">'+esc(x.start)+' – '+esc(x.end)+' · '+itemQty(x)+' blocked</span>'+btn('Remove blackout','clearBlackout',x.id)+'</div>').join(''):eligible()?'<div class="form-actions">'+btn(basket.has(g.id)?'Remove from basket':'Add to basket','basketToggle',g.id,'primary')+'</div>':''));}
function groupByOwner(items){
 const grouped=new Map();
 for(const g of items){if(!grouped.has(g.ownerId))grouped.set(g.ownerId,{name:g.ownerName,items:[]});grouped.get(g.ownerId).items.push(g);}
 return [...grouped.values()];
}
function centreOptions(g){if(!g.custodians?.length)return ['No preference',...g.centres,'Other by arrangement'];return g.custodians.filter(c=>c.active&&c.quantity>c.maintenance).flatMap(c=>['No preference',...c.centres,'Other by arrangement'].map(centre=>({label:c.name+' — '+centre,value:JSON.stringify([c.memberId,centre])})));}
function decodeCentre(g,value){if(!g.custodians?.length)return {centre:value};try{const [id,centre]=JSON.parse(value);return {id,centre};}catch(_){return {id:g.ownerId,centre:'No preference'};}}
function basketView(){
 const gs=[...basket].map(eq).filter(Boolean),missing=[...basket].filter(id=>!eq(id));
 return '<h2 class="page-title">Borrowing basket</h2><form id="basketForm" class="fieldgroup profile"><section class="panel trip-context"><h3>Your borrowing dates</h3><div class="grid">'+tripDateFields()+'</div><p class="caption">Changing dates keeps your equipment in the basket. Check any conflicts before submitting.</p>'+btn('Find more gear','basketBrowse')+'</section>'+missing.map(id=>'<div class="note err row">An item is no longer available in the library. '+btn('Remove item','basketToggle',id)+'</div>').join('')+(!gs.length?'<p class="muted">Add equipment from the catalogue.</p>':groupByOwner(gs).map(group=>'<section class="panel basket-owner"><h3>'+esc(group.name)+'</h3><p class="caption">Each item requires owner approval.</p>'+group.items.map(g=>{const q=basketQuantities.get(g.id)||1,a=requestDates.start,b=requestDates.end,conflict=a&&b&&(!requestRangeValid(g,a,b,q)||pendingConflict(g,a,b));return '<div class="basket-item"><div class="row"><strong>'+esc(g.product)+'</strong><span class="spacer"></span>'+btn('Remove','basketToggle',g.id)+'</div>'+numberField('Quantity requested','qty_'+g.id,q,1,Math.max(1,a&&b?rangeCapacity(g,a,b):itemQty(g)))+'<p class="caption '+(conflict?'trip-conflict':'')+'" id="stock_'+esc(g.id)+'" aria-live="polite">'+esc(basketStockText(g,a,b,q))+'</p>'+select('Preferred centre (by arrangement)','centre_'+g.id,centreOptions(g),basketCentres.get(g.id)||'')+'</div>';}).join('')+'</section>').join('')+area('Trip or purpose','purpose',basketPurpose,true)+'<button class="btn primary" type="submit" '+(!eligible()||savedAt?'disabled':'')+'>Submit borrowing requests</button>')+'</form>';
}
function confirmationView(){
 if(!tripConfirmation)return '';
 const {start,end,items}=tripConfirmation;
 return '<section class="panel trip-confirmation" role="status"><h2 class="page-title">Borrowing requests submitted</h2><p class="mono">'+esc(start)+' – '+esc(end)+'</p><p>'+status('Pending')+' · Awaiting owner approval for each item.</p>'+groupByOwner(items).map(group=>'<h3>'+esc(group.name)+'</h3><ul>'+group.items.map(g=>'<li>'+esc(g.product)+' · '+esc(g.quantity)+' ×</li>').join('')+'</ul>').join('')+'<p>Track each request below. Once approved, your equipment owners will arrange pickup and return with you.</p>'+btn('Dismiss confirmation','dismissTripConfirmation')+'</section>';
}
function masterCalendar(){const y=month.getFullYear(),m=month.getMonth(),n=new Date(y,m+1,0).getDate();return '<h2 class="page-title">Reservation calendar</h2><div class="calendar-nav">'+btn('Previous','prevMaster')+'<strong>'+month.toLocaleDateString('en-CA',{month:'long',year:'numeric'})+'</strong>'+btn('Next','nextMaster')+'</div><div class="table-wrap"><table><thead><tr><th>Equipment</th>'+Array.from({length:n},(_,i)=>'<th class="mono">'+(i+1)+'</th>').join('')+'</tr></thead><tbody>'+data.gear.map(g=>'<tr><td>'+esc(g.product)+'</td>'+Array.from({length:n},(_,i)=>{const d=y+'-'+String(m+1).padStart(2,'0')+'-'+String(i+1).padStart(2,'0');const phase=dateStatus(g,d,false),c=dateCounts(g,d);return '<td title="'+esc(phase+': '+c.free+' of '+c.total+' available')+'" class="master-date date-'+phase.toLowerCase()+(d===data.today?' today':'')+'">'+(phase==='Past'?'':c.free)+'</td>';}).join('')+'</tr>').join('')+'</tbody></table></div><p class="caption">Numbers show available units per day; past dates are grey.</p><h3 class="section-title">My handover appointments</h3>'+reservationList(data.reservations.filter(r=>r.pickupAt||r.returnAt),'',true);}
// Keep the status in the database unchanged; missed pickup is a derived exception.
function uncollected(r){return ['Pending','Approved'].includes(r.status)&&!r.actualCheckout&&!r.transferReleased&&!r.transferReceived;}
function missedPickup(r){const at=r.transferFrom&&r.transferAt?r.transferAt:r.pickupAt||r.transferAt;return r.status==='Approved'&&uncollected(r)&&Boolean(typeof r.missedPickup==='boolean'?r.missedPickup:r.start<data.today||at&&Date.parse(at)<Date.now());}
function cancellationPending(r){return uncollected(r)&&r.cancellationStatus==='Pending';}
function reschedulePending(r){return r.status==='Approved'&&uncollected(r)&&r.rescheduleStatus==='Pending';}
function canRequestReschedule(r){return data.schemaVersion>=23&&r.borrowerId===data.me.id&&eligible()&&r.status==='Approved'&&uncollected(r)&&!r.transferFrom&&!cancellationPending(r)&&!reschedulePending(r)&&r.extensionStatus!=='Pending';}
function reservationException(r){return cancellationPending(r)||missedPickup(r);}
function lateCancellation(r){
 // Match server Toronto midnight cutoff for an unscheduled pickup, including DST.
 let at=Date.parse(r.pickupAt);
 if(!r.pickupAt){const utc=Date.parse(r.start+'T00:00:00Z');at=[4,5].map(h=>utc+h*3600000).find(t=>returnDate(t)===r.start&&torontoTime(t)==='00:00');}
 return at-Date.now()<Number(r.policyCancel||data.settings.cancelHours)*3600000;
}
function reservationActive(r){return ['Approved','Checked out','Return pending'].includes(r.status);}
function reservationBadge(r){return status(r.status)+(cancellationPending(r)?' <span class="pill warn">Cancellation requested</span>':'')+(reschedulePending(r)?' <span class="pill warn">Reschedule requested</span>':'')+(missedPickup(r)?' <span class="pill danger">Missed pickup</span>':'')+(r.extensionStatus==='Pending'&&reservationActive(r)?' <span class="pill warn">Extension requested</span>':'');}
function incomingBatches(rs){
 const b=new Map();for(const r of rs){const key=JSON.stringify([r.borrowerId,r.basketId||r.id,r.start,r.end]);if(!b.has(key))b.set(key,[]);b.get(key).push(r);}return [...b.values()];
}
function arrangementBatches(rs,k){return incomingBatches(rs.filter(r=>!reservationException(r)&&!reschedulePending(r)&&reservationActive(r)&&!r[k+'At']&&!r.transferFrom&&(k==='pickup'?r.status==='Approved'&&pickupByMe(r):returnByMe(r)))).filter(g=>g.length>1);}
function batchArrangements(rs){return ['pickup','return'].flatMap(k=>arrangementBatches(rs,k).map(group=>'<div class="panel row"><strong>'+esc(group[0].borrowerName)+' · '+group.length+' items</strong><span class="caption mono">'+esc(k==='pickup'?group[0].start:group[0].end)+'</span>'+btn('Arrange shared '+k,'arrangeBatch',group[0].id+'|'+k)+'</div>')).join('');}
function incomingView(){
 const rs=data.reservations.filter(r=>r.gearOwner===data.me.id),pending=rs.filter(r=>r.status==='Pending'&&!cancellationPending(r));
 return '<h2 class="page-title">Incoming requests and loans</h2>'+(pending.length?'<h3 class="section-title">Awaiting approval</h3>'+incomingBatches(pending).map(group=>{const r=group[0];return '<section class="panel request-batch"><h3>'+esc(r.borrowerName)+'</h3><p class="caption mono">'+esc(r.start)+' – '+esc(r.end)+'</p><p>'+esc(r.purpose)+'</p>'+group.map(x=>'<div class="row batch-line"><strong>'+esc(x.gearName)+' × '+itemQty(x)+'</strong><span class="spacer"></span>'+btn('Review','reservation',x.id)+btn('Decline','resAct',x.id+'|Decline')+'</div>').join('')+btn(group.length===1?'Approve request':'Approve all '+group.length+' requests','approveBatch',r.id,'primary')+'</section>';}).join(''):'<p class="empty">No requests awaiting approval.</p>')+batchArrangements(data.reservations.filter(r=>r.gearOwner===data.me.id||involvedCustody(r)))+reservationList(rs.filter(r=>r.status!=='Pending'||cancellationPending(r)||involvedCustody(r)&&r.gearOwner!==data.me.id));
}
async function approveBatch(id){
 const pending=data.reservations.filter(r=>r.gearOwner===data.me.id&&r.status==='Pending'&&!cancellationPending(r)),group=incomingBatches(pending).find(g=>g.some(r=>r.id===id));
 if(!isCore()||!group||savedAt||busy)return;
 if(!confirm('Approve '+group.length+' request(s) for '+group[0].borrowerName+'? Each item is checked against the current availability.'))return;
 const failures=[];let succeeded=0;loading(true);
 try{for(const r of group){try{await rpc('action',session,'reservation',{id:r.id,action:'Approve'});succeeded++;}catch(e){failures.push(r.gearName+': '+err(e));}}await refresh();if(failures.length)openDrawer('Approval results','<p>'+succeeded+' approved. '+failures.length+' could not be approved.</p><ul>'+failures.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>');else toast(succeeded+' request(s) approved');}
 catch(e){toast('Refresh failed. Check your requests before retrying. '+err(e),true);}finally{loading(false);}
}
function reservationList(rs,title='',compact=false){
 const card=r=>'<div class="panel"><div class="row"><strong>'+esc(r.gearName)+' <span class="mono">× '+itemQty(r)+'</span></strong><span class="spacer"></span>'+reservationBadge(r)+'</div><p class="caption">'+esc(r.gearOwner===data.me.id?'Borrower: '+r.borrowerName:'Owner: '+r.ownerName)+' · <span class="mono">'+esc(r.start)+' – '+esc(r.end)+'</span></p>'+(r.pickupAt?'<p>Pickup: '+esc(formatHandoverDate(r.pickupAt))+' '+esc(meaningfulCentre(r.pickupCentre))+'</p>':'')+(r.returnAt?'<p>Return: '+esc(formatHandoverDate(r.returnAt))+' '+esc(meaningfulCentre(r.returnCentre))+'</p>':'')+btn('View reservation','reservation',r.id)+'</div>';
 const groups=[['Cancellation requests',['Pending','Approved'],false,cancellationPending],['Reschedule requests',['Approved'],false,reschedulePending],['Missed pickups',['Approved'],false,r=>missedPickup(r)&&!cancellationPending(r)&&!reschedulePending(r)],['Pending requests',['Pending'],false],['Upcoming reservations',['Approved'],false],['Active loans',['Checked out','Return pending'],false],['Completed reservations',['Returned'],true],['Cancelled and declined',['Cancelled','Declined'],true]];
 return (title?'<h2 class="page-title">'+esc(title)+'</h2>':'')+(rs.length?groups.map(([label,states,collapsed,include])=>{const group=rs.filter(r=>states.includes(r.status)&&(include?include(r):!reservationException(r)&&!reschedulePending(r))).sort((a,b)=>String(a.start).localeCompare(String(b.start)));if(!group.length)return '';const items='<div class="list">'+group.map(card).join('')+'</div>';return collapsed?'<details class="reservation-group"><summary>'+label+' <span class="mono">('+group.length+')</span></summary>'+items+'</details>':'<h3 class="section-title">'+label+' <span class="mono">('+group.length+')</span></h3>'+items;}).join(''):'<p class="empty">Nothing here.</p>');
}
function reservationEmail(r){return String(((r.gearOwner===data.me.id||involvedCustody(r))?r.borrowerEmail:r.ownerEmail)||'').trim();}
function nativeLinks(r){
 const owner=r.gearOwner===data.me.id||involvedCustody(r),role=owner?'borrower':'owner',phone=String(owner?r.borrowerPhone:r.ownerPhone).replace(/[^+0-9]/g,''),email=reservationEmail(r),encoded=encodeURIComponent(email).replace(/%40/g,'@');
 const pickupPhone=String(r.pickupCustodianPhone||'').replace(/[^+0-9]/g,''),returnPhone=String(r.returnCustodianPhone||'').replace(/[^+0-9]/g,'');
 return '<div class="row">'+(!owner&&pickupPhone&&r.pickupCustodianId!==r.gearOwner?'<a class="btn" href="sms:'+esc(pickupPhone)+'">Text pickup member</a>':'')+(!owner&&returnPhone&&r.returnCustodianId!==r.gearOwner&&r.returnCustodianId!==r.pickupCustodianId&&r.returnCustodyState!=='Requested'?'<a class="btn" href="sms:'+esc(returnPhone)+'">Text return member</a>':'')+(phone?'<a class="btn" href="sms:'+esc(phone)+'">Text '+role+'</a>':'')+(email?'<details class="contact-options"><summary class="btn">Email '+role+'</summary><div class="row"><a class="btn" href="https:\/\/mail.google.com/mail/?view=cm&amp;fs=1&amp;to='+esc(encodeURIComponent(email))+'" target="_blank" rel="noopener noreferrer">Gmail</a><a class="btn" href="mailto:'+esc(encoded)+'">Default email app</a>'+btn('Copy email address','copyReservationEmail',r.id)+'</div><label class="f"><span>Email address</span><input type="text" readonly value="'+esc(email)+'"></label></details>':'')+'</div>';
}
async function copyReservationEmail(r){
 const email=reservationEmail(r);if(!email)return;
 try{await navigator.clipboard.writeText(email);toast('Email address copied');}
 catch(e){const input=document.querySelector('.contact-options input');if(input){input.focus();input.select();try{if(document.execCommand('copy')){toast('Email address copied');return;}}catch(_){}toast('Email address selected. Use your device’s copy command.');}}
}
function isMapsLink(value){return /^https:\/\/(?:maps\.app\.goo\.gl\/[^\s]+|goo\.gl\/maps\/[^\s]+|(?:www\.)?google\.(?:com|ca)\/maps(?:[/?#][^\s]*)?|maps\.google\.(?:com|ca)(?:[/?#][^\s]*)?)$/i.test(String(value||'').trim());}
function mapsHref(location,centre){
 const value=String(location||'').trim();if(!value)return '';
 if(isMapsLink(value))return value;
 if(/^https?:\/\//i.test(value))return ''; // legacy non-Maps URL remains plain text
 const city=String(centre||'').trim();
 const query=city&&!['No preference','Other by arrangement'].includes(city)&&!value.toLowerCase().includes(city.toLowerCase())?value+', '+city:value;
 return 'https:\/\/www.google.com/maps/search/?api=1&query='+encodeURIComponent(query);
}
function meaningfulCentre(v){const t=String(v||'').trim();return /^(?:no preference|other by arrangement|by arrangement)$/i.test(t)?'':t;}
function meaningfulMeeting(v){const t=String(v||'').trim();return isMapsLink(t)||/^(?:selected google maps location|selected meeting pin|saved google maps location)$/i.test(t)?'':t;}
function mapDisplayAllowed(r){return data.schemaVersion>=23&&reservationActive(r)&&!r.overviewOnly&&(r.borrowerId===data.me.id||isCore()&&(r.gearOwner===data.me.id||pickupByMe(r)||returnByMe(r)));}
function arrangementView(r,k){
 const at=r[k+'At'],location=r[k+'Location'],centre=meaningfulCentre(r[k+'Centre']),place=r[k+'PlaceId'],pin=r[k+'Pin'],notes=k==='return'?r.returnHandoverNotes:r.pickupNotes;
 let link=at?mapsHref(location,centre):'',direct=isMapsLink(location);
 if(at&&place){link='https:\/\/www.google.com/maps/search/?api=1&query='+encodeURIComponent(meaningfulMeeting(location)||centre||'Meeting location')+'&query_place_id='+encodeURIComponent(place);direct=true;}
 if(at&&pin){link='https:\/\/www.google.com/maps/search/?api=1&query='+encodeURIComponent(pin);direct=true;}
 const canEdit=!reservationException(r)&&(k==='pickup'?pickupByMe(r):returnByMe(r))&&reservationActive(r)&&(k==='return'||r.status==='Approved');
 const description=meaningfulMeeting(location),structured=!!(place||pin),lookup=at&&structured&&mapDisplayAllowed(r);
 return '<section class="handover-summary"><div class="row"><h3>'+esc(k==='pickup'?'Pickup':'Return')+'</h3><span class="spacer"></span>'+(canEdit&&at?btn('Edit','arrangeKind',r.id+'|'+k,'small'):'')+'</div>'+(at?'<p class="mono handover-time">'+esc(formatHandoverDate(at))+'</p>'+(description?'<p class="handover-name"><strong>'+esc(description)+'</strong></p>':'')+(centre&&centre!==description?'<p class="caption">Handover centre: '+esc(centre)+'</p>':'')+(pin?'<p class="caption mono">Meeting pin: '+esc(pin)+'</p>':'')+(lookup?'<div class="map-details" data-map-details="'+k+'" aria-live="polite"><p class="caption">Map location details available online.</p></div>':!description&&direct&&!pin?'<p class="caption">Saved map location — open the link for directions.</p>':''):'<p>Not arranged</p>')+(notes?'<p class="handover-notes"><strong>Instructions</strong><br>'+esc(notes)+'</p>':'')+(link?'<a class="btn" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">'+(direct?'Open in Google Maps':'Search in Google Maps')+'</a>':'')+'</section>';
}
// Google-provided fields are transient UI content, never part of the snapshot, form or offline cache.
async function lookupMeeting(place,pin){
 if(place){
  const {Place}=await google.maps.importLibrary('places'),p=new Place({id:place});
  await p.fetchFields({fields:['displayName','formattedAddress']});
  return {name:p.displayName||'',address:p.formattedAddress||'',attributions:p.attributions||[]};
 }
 const [lat,lng]=String(pin).split(',').map(Number);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error('Invalid meeting pin');
 const {Geocoder}=await google.maps.importLibrary('geocoding'),result=await new Geocoder().geocode({location:{lat,lng}});
 return {name:'',address:result.results?.[0]?.formatted_address||'',nearby:true,attributions:[]};
}
function meetingDetailsHtml(info){
 if(!info.name&&!info.address)return '<p class="caption">Address unavailable. Use the map link or confirm with the handover member.</p>';
 const attributions=(info.attributions||[]).map(a=>{
  const provider=typeof a==='string'?a:a?.provider,uri=typeof a==='object'?a?.providerURI:'';
  return provider?(/^https?:\/\//i.test(uri||'')?'<a href="'+esc(uri)+'" target="_blank" rel="noopener noreferrer">'+esc(provider)+'</a>':esc(provider)):'';
 }).filter(Boolean);
 return '<div class="map-result">'+(info.name?'<strong>'+esc(info.name)+'</strong>':'')+(info.address?'<div>'+(info.nearby?'Nearby address: ':'')+esc(info.address)+'</div>':'')+'<div class="map-attribution" translate="no">Google Maps'+(attributions.length?' · '+attributions.join(' · '):'')+'</div></div>';
}
async function resolveMeetingDetails(r){
 if(!mapDisplayAllowed(r)||typeof savedAt==='undefined'||savedAt||typeof navigator==='undefined'||!navigator.onLine)return;
 const host=$('dBody'),gen=photoGeneration,currentSession=session,slots=['pickup','return'].map(k=>({k,el:host.querySelector?.('[data-map-details="'+k+'"]')})).filter(x=>x.el);
 if(!slots.length)return;
 const valid=el=>gen===photoGeneration&&session===currentSession&&el.isConnected;
 const failed=el=>{if(valid(el))el.innerHTML=meetingDetailsHtml({});};
 for(const {el} of slots)el.innerHTML='<div class="sro-loader loading-inline" role="status" aria-label="Looking up map location"><svg viewBox="0 0 132 44" aria-hidden="true"><path class="lw" d="M-4,12 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/><path class="lw b" d="M-4,24 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/><path class="lw c" d="M-4,36 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/></svg></div>';
 try{
  const cfg=await rpc('getMapsDisplayConfig',currentSession,r.id);if(!slots.some(x=>valid(x.el)))return;
  await loadMaps(cfg.key);
  // Avoid a duplicate billable lookup for identical pickup and return locations within this one drawer.
  const pending=new Map();
  await Promise.all(slots.map(async({k,el})=>{
   if(!valid(el))return;
   const place=r[k+'PlaceId']||'',pin=r[k+'Pin']||'',key=JSON.stringify([place,pin]);
   if(!pending.has(key))pending.set(key,lookupMeeting(place,pin));
   try{const info=await pending.get(key);if(valid(el))el.innerHTML=meetingDetailsHtml(info);}catch(_){failed(el);}
  }));
 }catch(_){slots.forEach(x=>failed(x.el));}
}
function formatHandoverDate(v){return new Date(v).toLocaleString('en-CA',{timeZone:'America/Toronto',dateStyle:'medium',timeStyle:'short'})+' ET';}
function torontoTime(v){if(!v)return '';const d=new Date(v);if(isNaN(d))return '';return new Intl.DateTimeFormat('en-GB',{timeZone:'America/Toronto',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);}
function reservationProgress(r){
 if(['Cancelled','Declined'].includes(r.status))return '';
 const reached=[true,!!r.approvedAt||reservationActive(r)||r.status==='Returned',!!r.pickupAt||!!r.transferAt||!!r.actualCheckout,!!r.actualCheckout||['Checked out','Return pending','Returned'].includes(r.status),!!r.returnAt||r.status==='Returned',r.status==='Returned'];
 const labels=['Requested','Approved','Pickup arranged','Checked out','Return arranged','Returned'];
 const next=reached.indexOf(false);
 return '<ol class="reservation-progress" aria-label="Reservation progress">'+labels.map((x,i)=>'<li class="'+(reached[i]?'done':i===next?'current':'')+'" '+(i===next?'aria-current="step"':'')+'><span class="progress-dot" aria-hidden="true">'+(reached[i]?'✓':i+1)+'</span>'+esc(x)+'</li>').join('')+'</ol>';
}
function reservationTimeline(r){return '<h3 class="section-title">Activity history</h3><ol class="reservation-history">'+((r.timeline||[]).map(e=>'<li><strong>'+esc(e.label)+(e.actor?' · '+esc(e.actor):'')+'</strong><span class="caption mono">'+esc(formatHandoverDate(e.at))+(e.date?' · '+esc(e.date):'')+'</span></li>').join('')||'<li class="caption">No history recorded.</li>')+'</ol>';}
function extensionPossible(r){return reservationActive(r)&&r.end>=data.today&&(!r.returnAt||Date.parse(r.returnAt)>=Date.now())&&r.end<addDate(r.start,Number(r.policyMax||data.settings.maxDays)-1);}
function reservationDetail(r){
 const o=r.gearOwner===data.me.id&&isCore(),b=r.borrowerId===data.me.id,active=['Checked out','Return pending'].includes(r.status),pending=r.status==='Pending',approved=r.status==='Approved',ext=reservationActive(r)&&r.extensionStatus==='Pending',canExtend=b&&eligible()&&extensionPossible(r)&&!reschedulePending(r);
 let primary='',more='',notice='',secondary='';
 if(o&&pending){primary=btn('Approve request','resAct',r.id+'|Approve','primary');secondary=btn('Decline','resAct',r.id+'|Decline');}
 if(b&&pending)notice='Awaiting owner approval.';
 if((o||pickupByMe(r))&&approved){if(o&&r.transferFrom&&r.transferReleased&&r.transferReceived)primary=btn('Finalize transfer','transferFinalize',r.id,'primary');else if(r.transferFrom)notice='Awaiting borrower transfer confirmations.';else if(!pickupByMe(r))notice='The designated pickup member arranges handover.';else if(!r.pickupAt)primary=btn('Arrange pickup','arrangeKind',r.id+'|pickup','primary');else if(r.start===data.today)primary=btn('Confirm checkout','checkout',r.id,'primary');else notice=r.start>data.today?'Checkout is available on the reserved pickup date.':'The pickup date has passed. Contact the borrower.';if(returnByMe(r)&&!r.returnAt)more+=btn('Arrange return','arrangeKind',r.id+'|return');if(o&&!r.transferFrom&&!reschedulePending(r))more+=btn('Authorize direct transfer','transferAuth',r.id);}
 if(b&&approved)notice=r.pickupAt||r.transferAt?'View the agreed pickup details below.':'Awaiting pickup arrangements.';
 if(returnByMe(r)&&active){if(r.status==='Return pending'||r.returnAt){primary=btn('Confirm return','return',r.id,'primary');if(!r.returnAt)more+=btn('Arrange return','arrangeKind',r.id+'|return');}else{primary=btn('Arrange return','arrangeKind',r.id+'|return','primary');more+=btn('Confirm return','return',r.id);}}
 if(b&&active){if(!r.borrowerAcknowledged)primary=btn('Acknowledge receipt','resAct',r.id+'|Acknowledge','primary');else if(r.status==='Checked out')primary=btn('Request return','resAct',r.id+'|Return pending','primary');if(r.status==='Return pending')notice='Awaiting owner confirmation of return.';}
 if(canExtend&&!ext){if(b&&approved){primary=btn('Request extension','requestExtension',r.id,'primary');}else more+=btn('Request extension','requestExtension',r.id);}
 if(b&&ext)more+=btn('Withdraw extension','resAct',r.id+'|Withdraw extension');
 if(o&&ext){if(primary)more+=primary.replace('btn primary','btn ');primary=btn('Approve extension','resAct',r.id+'|Approve extension','primary');secondary=btn('Decline extension','resAct',r.id+'|Decline extension');}
 if(b&&uncollected(r)&&!cancellationPending(r)){const late=data.schemaVersion>=22&&lateCancellation(r);more+=late?btn('Request cancellation','requestCancellation',r.id):btn('Cancel request','resAct',r.id+'|Cancel');}
 if(o&&(pending||approved))more+=btn('Owner cancellation','ownerCancel',r.id);
 if(r.transferFrom&&approved){if(b&&r.transferReleased&&!r.transferReceived)primary=btn('Confirm transfer receipt','transferReceive',r.id,'primary');if(!b&&!o&&!r.transferReleased)primary=btn('Confirm handover','transferRelease',r.id,'primary');}
 if(o&&r.actualCheckout&&!r.strikeId&&data.members?.some(m=>m.id===r.borrowerId&&m.role==='Guest'))more+=btn('Record disrupted reservation','strike',r.id,'danger');
 if(!o&&!b&&!involvedCustody(r)&&r.transferFrom){openDrawer(r.gearName,'<p>'+reservationBadge(r)+'</p><p>Direct transfer: '+esc(r.transferLocation)+' · '+esc(formatHandoverDate(r.transferAt))+'</p><p>Quantity: '+itemQty(r)+'</p>'+nativeLinks(r)+'<div class="row">'+primary+'</div>');return;}
 if(o&&active&&data.schemaVersion>=20&&!(r.returnCustodyState==='Accepted'&&r.returnAt)){more+=btn(['Requested','Accepted'].includes(r.returnCustodyState)?'Cancel alternate return recipient':'Authorize alternate return recipient',['Requested','Accepted'].includes(r.returnCustodyState)?'cancelCustody':'authorizeCustody',r.id);}
 if(isCore()&&active&&r.returnCustodyState==='Requested'&&r.returnCustodianId===data.me.id){primary=btn('Accept return responsibility','respondCustody',r.id+'|Accept','primary');secondary=btn('Decline','respondCustody',r.id+'|Decline');}
 if(r.returnCustodyState==='Requested')notice='Awaiting acceptance by the designated core member.';
 const exception=cancellationPending(r)?'<section class="note"><strong>Cancellation requested</strong>'+(r.cancellationNote?'<p>'+esc(r.cancellationNote)+'</p>':'')+'<p class="caption">The reservation remains in effect until the owner approves cancellation.</p></section>':missedPickup(r)?'<section class="note"><strong>Missed pickup</strong><p>The equipment has not been checked out. Agree new dates or cancel the reservation; it has not been automatically cancelled.</p></section>':'';
 if(data.schemaVersion>=22&&reservationException(r)){
  primary='';secondary='';more='';
  if(cancellationPending(r)){notice='';if(o){primary=btn('Approve cancellation','resAct',r.id+'|Approve cancellation','primary');secondary=btn('Decline cancellation','resAct',r.id+'|Decline cancellation');}else if(b)primary=btn('Withdraw cancellation request','resAct',r.id+'|Withdraw cancellation','primary');}
  else {notice='';if(o&&!r.transferFrom){if(!reschedulePending(r))primary=btn('Reschedule pickup','reschedulePickup',r.id,'primary');secondary=btn('Cancel reservation','ownerCancel',r.id);}
  else if(o){primary=btn('Cancel reservation','ownerCancel',r.id,'primary');notice='Direct transfers must be cancelled and rebooked.';}
  else if(b)primary=lateCancellation(r)?btn('Request cancellation','requestCancellation',r.id,'primary'):btn('Cancel request','resAct',r.id+'|Cancel','primary');
  if(pickupByMe(r)&&r.start===data.today&&!r.transferFrom&&r.pickupAt){if(!primary)primary=btn('Confirm checkout','checkout',r.id,'primary');else more+=btn('Confirm checkout','checkout',r.id);}}
 }
 const proposed=reschedulePending(r)?'<section class="note"><strong>Reschedule requested</strong><p>Current dates: <span class="mono">'+esc(r.start)+' – '+esc(r.end)+'</span><br>Proposed dates: <strong class="mono">'+esc(r.rescheduleStart)+' – '+esc(r.rescheduleEnd)+'</strong></p><p class="caption">The original reservation remains active until the owner approves. Approval clears the old handover arrangements.</p></section>':'';
 if(reschedulePending(r)&&!cancellationPending(r)){
  if(o||b){more=primary.replace('btn primary','btn ')+secondary+more;primary=o?btn('Approve reschedule','resAct',r.id+'|Approve reschedule','primary'):btn('Withdraw reschedule request','resAct',r.id+'|Withdraw reschedule','primary');secondary=o?btn('Decline reschedule','resAct',r.id+'|Decline reschedule'):'';notice='';
  }
 }else if(canRequestReschedule(r)){if(primary)more=primary.replace('btn primary','btn ')+more;primary=btn('Request reschedule','requestReschedule',r.id,'primary');}
 const extension=ext?'<section class="note"><strong>Extension requested</strong><p>Proposed return: <span class="mono">'+esc(r.extensionEnd)+'</span></p>'+(r.extensionNote?'<p>'+esc(r.extensionNote)+'</p>':'')+'<p class="caption">The current return date remains in effect until approved.</p></section>':'';
 const used=new Set();let hasPrimary=false;const actions=(primary+secondary+more).replace(/<button[^>]*data-act="([^"]*)" data-id="([^"]*)"[^>]*>[^<]*<\/button>/g,(html,act,id)=>{const key=act+'|'+id;if(used.has(key))return '';used.add(key);const destructive=['ownerCancel','requestCancellation','cancelCustody','strike'].includes(act)||act==='resAct'&&/\|(Cancel|Decline|Withdraw)/.test(id);if(destructive)html=html.replace(/class="btn [^"]*"/,'class="btn danger"');else if(html.includes('btn primary')){if(hasPrimary)html=html.replace('btn primary','btn ');else hasPrimary=true;}return html;});
 openDrawer(r.gearName,'<div class="row">'+reservationBadge(r)+'</div><p>Quantity booked: <strong class="mono">'+itemQty(r)+'</strong></p><p>Borrower: '+esc(r.borrowerName)+'<br>Owner: '+esc(r.ownerName)+(r.pickupCustodianId&&r.pickupCustodianId!==r.gearOwner?'<br>Pickup with: '+esc(r.pickupCustodianName):'')+(r.returnCustodianName&&r.returnCustodianId!==r.gearOwner&&r.returnCustodyState!=='Requested'?'<br>Return to: '+esc(r.returnCustodianName):'')+'</p><p class="mono">'+esc(r.start)+' – '+esc(r.end)+'</p>'+reservationProgress(r)+exception+extension+proposed+(notice?'<p class="caption">'+esc(notice)+'</p>':'')+'<div class="row reservation-primary">'+actions+'</div><p>Purpose: '+esc(r.purpose)+(meaningfulCentre(r.preferredCentre)?'<br>Preferred centre: '+esc(meaningfulCentre(r.preferredCentre)):'')+'</p>'+nativeLinks(r)+'<h3 class="section-title">Agreed arrangements</h3>'+['pickup','return'].map(k=>arrangementView(r,k)).join('')+(r.transferFrom?'<p>Direct transfer: '+esc(r.transferLocation)+' · '+esc(r.transferAt)+'<br>Outgoing: '+esc(r.transferOutgoingName)+'<br>'+esc(r.transferReleased?'Handover confirmed':'Handover pending')+' · '+esc(r.transferReceived?'Receipt confirmed':'Receipt pending')+'</p>':'')+(r.actualCheckout?'<p>Checked out: '+esc(formatHandoverDate(r.actualCheckout))+' · '+esc(r.checkoutCondition)+'</p>':'')+(r.actualReturn?'<p>Returned: '+esc(formatHandoverDate(r.actualReturn))+' · '+esc(r.returnCondition)+(r.maintenanceReturned!==''&&r.maintenanceReturned!=null?' · '+Number(r.maintenanceReturned)+' placed in maintenance':'')+'</p>':'')+reservationTimeline(r));
 void resolveMeetingDetails(r);
}
function localDateTime(v){if(!v)return '';const d=new Date(v),z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes());}
function arrangementFields(r,k){
 const title=k==='pickup'?'Pickup':'Return',date=k==='pickup'?r.start:r.end,notes=k==='return'?r.returnHandoverNotes:r.pickupNotes;
 const loc=r[k+'Location']||(k==='return'&&!r.returnAt&&(!r.returnCustodianId||r.returnCustodianId===(r.pickupCustodianId||r.gearOwner))?r.pickupLocation:'')||'';
 return '<section class="handover-editor wide"><h3>'+title+'</h3><div class="grid"><div class="f fixed-date"><span class="caption">Reservation date (fixed)</span><span class="mono">'+esc(date)+'</span></div>'+field('Meeting time (Eastern)',k+'Time',torontoTime(r[k+'At']),'time',true)+field('Handover centre',k+'Centre',r[k+'Centre']||(k==='return'&&!r.returnAt&&(!r.returnCustodianId||r.returnCustodianId===(r.pickupCustodianId||r.gearOwner))?r.pickupCentre:'')||r.preferredCentre,'text',true)+field('Meeting name or address (your own description)',k+'Location',loc,'text',true).replace('class="f"','class="f wide"').replace('type="text"','type="text" maxlength="2048"')+'<input type="hidden" name="'+k+'PlaceId" value="'+esc(r[k+'PlaceId']||(k==='return'&&!r.returnAt&&(!r.returnCustodianId||r.returnCustodianId===(r.pickupCustodianId||r.gearOwner))&&!r.returnLocation?r.pickupPlaceId:'')||'')+'"><input type="hidden" name="'+k+'Pin" value="'+esc(r[k+'Pin']||(k==='return'&&!r.returnAt&&(!r.returnCustodianId||r.returnCustodianId===(r.pickupCustodianId||r.gearOwner))&&!r.returnLocation?r.pickupPin:'')||'')+'"><div class="wide"><div class="row">'+btn('Choose on Google Maps','openMapPicker',r.id+'|'+k)+btn('Use manual location','clearMapSelection',k)+'</div><p class="caption">Optional: Google Maps receives search terms when you use the picker. '+(data.mapsPolicyUrl?'<a href="'+esc(data.mapsPolicyUrl)+'" target="_blank" rel="noopener noreferrer">Maps terms and privacy</a>':'')+'</p><p id="mapSelection" class="caption">'+esc(r[k+'PlaceId']?'Google Maps place saved':r[k+'Pin']?'Meeting pin saved':isMapsLink(loc)?'Existing Maps link retained':'Manual location')+'</p><div id="mapPicker" hidden class="map-picker"></div></div>'+area('Additional instructions',k+'Notes',notes)+'</div></section>';
}
function arrange(r,k='pickup',guided=false){
 if(k==='pickup'&&r.status!=='Approved')k='return';
 const title=(r[k+'At']?'Edit ':'Arrange ')+k;
 // A first pickup arrangement leads to the return form only if a return
 // has not already been agreed. Editing existing arrangements stays local.
 const continueToReturn=k==='pickup'&&!r.pickupAt&&!r.returnAt;
 const finishing=k==='return'&&guided;
 form(title,arrangementFields(r,k),p=>{
  const loc=String(p[k+'Location']||'').trim();
  if(/^https?:\/\//i.test(loc)&&!isMapsLink(loc)){toast('Enter a meeting name or address.',true);return;}
  if(!loc||!p[k+'Time']||!String(p[k+'Centre']||'').trim()){toast('Enter the centre, meeting location and time.',true);return;}
  perform('reservation',{...p,id:r.id,action:'Arrange'},(k==='pickup'?'Pickup':'Return')+' arrangements saved',continueToReturn?'return':'');
 });
 const saveLabel=continueToReturn?'Save & continue':finishing?'Save & finish':'Save '+k+' arrangements';
 $('dFoot').innerHTML='<button class="btn primary" type="submit" form="drawerForm">'+esc(saveLabel)+'</button>'+btn(guided||!r[k+'At']?'Arrange later':'Back to reservation','reservation',r.id,'ghost');
}
let mapsLoad=null,mapPickerGeneration=0;
function loadMaps(key){
 if(window.google?.maps?.importLibrary)return Promise.resolve();
 if(mapsLoad)return mapsLoad;
 mapsLoad=new Promise((resolve,reject)=>{
  const script=document.createElement('script'),callback='sroMapsReady',timer=setTimeout(()=>fail('Google Maps did not load. Use manual entry.'),18000);
  function finish(){clearTimeout(timer);delete window[callback];}
  function fail(message){finish();script.remove();mapsLoad=null;reject(Error(message));}
  window[callback]=()=>{finish();resolve();};
  window.gm_authFailure=()=>{fail('Google Maps authorization failed. Check the API key restrictions.');if($('mapPicker'))$('mapPicker').textContent='Google Maps authorization failed. Use manual entry or review the key settings.';};
  script.src='https:\/\/maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&v=weekly&loading=async&callback='+callback;
  script.async=true;script.referrerPolicy='strict-origin-when-cross-origin';script.onerror=()=>fail('Unable to load Google Maps. Use manual entry.');
  document.head.appendChild(script);
 });
 return mapsLoad;
}
function mapCentre(centre){
 const c=String(centre||'').toLowerCase();
 const places=[['niagara falls',43.0896,-79.0849],['cambridge',43.3616,-80.3144],['stoney creek',43.218,-79.763],['hamilton',43.2557,-79.8711],['burlington',43.3255,-79.799],['kitchener',43.4516,-80.4925],['toronto',43.6532,-79.3832],['oakville',43.4675,-79.6877],['waterloo',43.4643,-80.5204]];
 const match=places.find(x=>c.includes(x[0]));return match?{center:{lat:match[1],lng:match[2]},zoom:12,radius:25000}:{center:{lat:43.50,lng:-79.90},zoom:8,radius:140000};
}
function chooseMapValue(k,place,pin,label){
 const f=$('drawerForm');if(!f?.elements[k+'PlaceId'])return;
 f.elements[k+'PlaceId'].value=place||'';f.elements[k+'Pin'].value=pin||'';$('mapSelection').textContent=label;
 const loc=f.elements[k+'Location'];if((place||pin)&&loc&&(!loc.value.trim()||isMapsLink(loc.value)||['Selected Google Maps location','Selected meeting pin'].includes(loc.value)))loc.value=place?'Selected Google Maps location':'Selected meeting pin';
}
function clearMapSelection(k){
 mapPickerGeneration++;chooseMapValue(k,'','','Manual location');
 const f=$('drawerForm');if(f?.elements[k+'Location']&&(isMapsLink(f.elements[k+'Location'].value)||['Selected Google Maps location','Selected meeting pin'].includes(f.elements[k+'Location'].value)))f.elements[k+'Location'].value='';
 if($('mapPicker')){$('mapPicker').hidden=true;$('mapPicker').replaceChildren();}
}
async function openLocationPicker(r,k){
 const host=$('mapPicker'),formEl=$('drawerForm'),gen=photoGeneration;
 if(!host||!formEl||!r)return;
 if(!host.hidden&&host.children.length)return;
 const attempt=++mapPickerGeneration;host.hidden=false;host.innerHTML='<div class="sro-loader loading-inline" role="status" aria-label="Loading map"><svg viewBox="0 0 132 44" aria-hidden="true"><path class="lw" d="M-4,12 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/><path class="lw b" d="M-4,24 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/><path class="lw c" d="M-4,36 q11,-8 22,0 t22,0 t22,0 t22,0 t22,0 t22,0"/></svg></div>';
 const valid=()=>gen===photoGeneration&&attempt===mapPickerGeneration&&host.isConnected&&!host.hidden;
 try{
  const cfg=await rpc('getMapsPickerConfig',session,r.id);if(!valid())return;
  await loadMaps(cfg.key);if(!valid())return;
  const [{Map,Circle},{PlaceAutocompleteElement}]=await Promise.all([google.maps.importLibrary('maps'),google.maps.importLibrary('places')]);if(!valid())return;
  host.replaceChildren();
  const search=new PlaceAutocompleteElement();search.setAttribute('aria-label','Search Google Maps for a meeting place');search.includedRegionCodes=['ca'];
  const description=document.createElement('p');description.className='caption';description.textContent='Search for a place, or move the map and select a pin. Add your own meeting description if useful, especially for a pin (for example, the parking lot entrance).';
  const mapDiv=document.createElement('div');mapDiv.className='meeting-map';mapDiv.setAttribute('aria-label','Google Maps meeting location picker');
  const mapControls=document.createElement('div');mapControls.className='row';
  const pinBtn=document.createElement('button');pinBtn.type='button';pinBtn.className='btn';pinBtn.textContent='Use map centre as pin';mapControls.append(pinBtn);
  const privacy=document.createElement('p');privacy.className='caption';const a=document.createElement('a');a.href=cfg.policyUrl;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Maps terms and privacy';privacy.append(a);
  host.append(search,description,mapDiv,mapControls,privacy);
  const bias=mapCentre(formEl.elements[k+'Centre'].value);
  const map=new Map(mapDiv,{center:bias.center,zoom:bias.zoom,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'cooperative',clickableIcons:false});
  search.locationBias={center:bias.center,radius:bias.radius};
  let marker=null,selection=0;function highlight(pos){if(marker)marker.setMap(null);marker=new Circle({map,center:pos,radius:35,strokeColor:'#EA2088',strokeWeight:2,fillColor:'#EA2088',fillOpacity:.18,clickable:false});}
  const pin=pos=>{if(!valid()||!pos)return;selection++;const coord=pos.lat().toFixed(6)+','+pos.lng().toFixed(6);highlight(pos);chooseMapValue(k,'',coord,'Meeting pin selected');};
  map.addListener('click',e=>pin(e.latLng));pinBtn.onclick=()=>pin(map.getCenter());
  map.addListener('idle',()=>{if(valid()&&map.getBounds())search.locationBias=map.getBounds();});
  let biasSerial=0;
  async function rebias(){
   const serial=++biasSerial,centre=String(formEl.elements[k+'Centre'].value||'').trim(),initial=mapCentre(centre),before=selection;
   search.locationBias={center:initial.center,radius:initial.radius};map.setCenter(initial.center);map.setZoom(initial.zoom);
   if(initial.zoom!==8||!centre||/^(?:no preference|other by arrangement|my (?:home|place|location)|home|by arrangement)$/i.test(centre))return;
   try{
    const {Geocoder}=await google.maps.importLibrary('geocoding');if(!valid()||serial!==biasSerial||selection!==before)return;
    const result=await new Geocoder().geocode({address:centre,region:'ca',componentRestrictions:{country:'CA'}});
    const location=result.results?.[0]?.geometry?.location;
    if(location&&valid()&&serial===biasSerial&&selection===before){search.locationBias={center:location,radius:25000};map.setCenter(location);map.setZoom(12);}
   }catch(_){/* Optional centre lookup unavailable; map and search remain usable. */}
  }
  formEl.elements[k+'Centre'].addEventListener('change',()=>{if(valid())rebias();});
  if(!r[k+'Pin']&&bias.zoom===8)rebias();

  if(r[k+'Pin']){const [lat,lng]=r[k+'Pin'].split(',').map(Number);if(Number.isFinite(lat)&&Number.isFinite(lng)){map.setCenter({lat,lng});map.setZoom(15);highlight({lat,lng});}}
  search.addEventListener('gmp-select',async ({placePrediction})=>{
   const serial=++selection;try{
    const place=placePrediction.toPlace();await place.fetchFields({fields:['location']});
    if(!valid()||serial!==selection)return;
    if(!(place.id||placePrediction.placeId)||!place.location)throw Error('No map location returned.');
    map.setCenter(place.location);map.setZoom(16);highlight(place.location);
    chooseMapValue(k,place.id||placePrediction.placeId,'','Google Maps place selected. Save with your own meeting description.');
    const loc=formEl.elements[k+'Location'];if(isMapsLink(loc.value))loc.value='';
   }catch(e){if(valid()&&serial===selection)toast('Location selection failed. Try another place or enter manually.',true);}
  });
  search.addEventListener('gmp-error',()=>{if(valid())toast('Google Maps search unavailable. Use manual entry.',true);});
 }catch(e){if(valid()){host.textContent=err(e);toast(err(e),true);}}
}

function requestExtension(r){
 if(!eligible()||!extensionPossible(r)){toast('No extension is available under the current borrowing rules.',true);return;}
 const min=addDate(r.end,1),max=addDate(r.start,Number(r.policyMax||data.settings.maxDays)-1);
 form('Request extension',dateField('Proposed return date','end',min,min,max)+area('Reason or note (optional)','note'),p=>perform('reservation',{...p,id:r.id,action:'Request extension'},'Extension requested'));
 $('dFoot').innerHTML='<button class="btn primary" type="submit" form="drawerForm">Submit request</button>'+btn('Back to reservation','reservation',r.id,'ghost');
}
function checkCondition(r,action){
 const g=eq(r.gearId),q=itemQty(r),labels=String(g?.components||'').split(/\n/).map(s=>s.trim()).filter(Boolean);
 form(action+' · '+q+' '+(q===1?'unit':'units'),select(action==='Return'?'Condition of serviceable units (or overall condition if none)':'Condition','condition',conditions,action==='Return'?(r.checkoutCondition||g?.condition||'Good'):(g?.condition||'Good'),true)+(labels.length?'<div class="wide"><strong>Components present in all units</strong>'+labels.map((x,i)=>check(x,'component_'+i,action==='Return'&&String(r.checkoutComponents||'').split('\n').includes('Present: '+x))).join('')+'</div>':'')+area('Condition, missing components and damage notes','notes')+(action==='Return'?numberField('Units requiring maintenance','maintenanceQuantity',0,0,q):'')+check(action==='Return'?'I confirm all '+q+' units have been returned':action==='Receive'?'I confirm receipt of all '+q+' units':'I confirm all '+q+' units are checked out together','confirmAll'),p=>{
 if(!p.confirmAll){toast('Confirm the full booking quantity first.',true);return;}
 p.components=labels.length?labels.map((x,i)=>(p['component_'+i]?'Present: ':'Missing: ')+x).join('\n'):'None listed';
 perform(action==='Receive'?'transfer':'reservation',{...p,id:r.id,action});
 });
}
function membersView(){return '<h2 class="page-title">Member management</h2><div class="row">'+btn('Nominate guest','nominate','','primary')+(admin()?btn('Invite core member','inviteCore'):'')+'</div><h3 class="section-title">Guest nominations</h3>'+ (data.nominations.map(n=>'<article class="panel"><div class="row"><strong>'+esc(n.name)+'</strong>'+status(n.status)+'</div><p>'+esc(n.reason)+'</p><p class="caption">'+data.votes.filter(v=>v.nominationId===n.id&&v.decision==='Approve').length+' approvals</p>'+btn('Review nomination','nomination',n.id)+'</article>').join('')||'<p class="empty">No nominations.</p>')+'<h3 class="section-title">Members</h3>'+data.members.map(m=>'<div class="panel"><div class="row"><strong>'+esc(m.name)+'</strong><span class="spacer"></span>'+status(m.status)+'</div><p class="caption">'+esc(m.role)+' · '+m.strikes+' strikes</p>'+(m.role==='Guest'&&m.status==='Active'?btn('Suspend','suspend',m.id,'danger'):'')+(m.role==='Guest'&&m.status==='Suspended'&&!m.suspendedUntil?btn('Vote to reinstate','reinstate',m.id):'')+(admin()&&m.role==='Core'&&m.status==='Active'?btn('Remove core member','removeCore',m.id,'danger'):'')+'</div>').join('')+(admin()?'<h3 class="section-title">Invitations</h3>'+data.invitations.filter(i=>!i.usedAt).map(i=>'<div class="panel">'+esc(i.email)+' '+esc(i.role)+' '+btn('Resend','resend',i.id)+'</div>').join(''):'');}
function nominationForm(){form('Nominate a guest',field('Name','name','','text',true)+field('Email','email','','email',true)+field('Home city or region','city','','text',true)+field('Relationship','relationship','','text',true)+field('Length known','knownFor','','text',true)+area('Outdoor experience together','outdoorsTogether','',true)+area('Previous gear lending experience','lentBefore','',true)+area('Reason for nomination','reason','',true)+area('Additional considerations','notes')+check('I recommend this person','endorse'),p=>perform('nominate',p));}
function nominationDetail(n){const votes=data.votes.filter(v=>v.nominationId===n.id);openDrawer(n.name,'<p>'+status(n.status)+'</p>'+['email','city','relationship','knownFor','outdoorsTogether','lentBefore','reason','notes'].map(k=>'<p><strong>'+esc(k.replace(/([A-Z])/g,' $1'))+'</strong><br>'+esc(n[k])+'</p>').join('')+'<h3>Core member votes</h3>'+data.members.filter(m=>['Core','Admin'].includes(m.role)&&m.status==='Active').map(m=>'<p>'+esc(m.name)+': '+esc(votes.find(v=>v.voterId===m.id)?.decision||'Pending')+'</p>').join('')+(n.status==='Pending'?'<div class="row">'+btn('Approve','vote',n.id+'|Approve','primary')+btn('Decline','vote',n.id+'|Decline','danger')+'</div>':''));}
function profileView(){return '<h2 class="page-title">My profile</h2>'+(returnToGear?'<div class="note">Add at least one exchange point and save your profile to continue listing equipment.</div>':'')+'<section class="panel profile">'+(data.schemaVersion>=20?'<div class="row profile-photo-row"><div class="profile-avatar profile-large">'+profileAvatar()+'</div>'+btn('Edit profile photo','editProfilePhoto')+'</div>':'')+'<form id="profileForm" class="fieldgroup"><div class="grid">'+field('Name','name',data.me.name,'text',true)+field('Phone','phone',data.me.phone,'tel',true)+field('Home city or region','city',data.me.city,'text',true)+(isCore()?area('Preferred handover centres (one per line)','centres',data.centres.join('\n'))+area('Handover instructions','notes',data.me.handoverNotes):'')+'</div><button class="btn primary" type="submit">Save profile</button></form><p>'+esc(data.me.email)+'</p>'+ (agreementAccepted()?'<span class="pill ok">Agreement accepted</span> '+btn('View accepted agreement','agreement'):btn('Accept borrowing agreement','agreement'))+'</section>'+(typeof appearancePanel==='function'?appearancePanel():'')+(data.myStrikes.length?'<h3>Your strikes</h3>'+data.myStrikes.map(s=>'<div class="panel">'+esc(s.reason)+' · '+esc(s.timestamp)+'</div>').join(''):'');}
const CATEGORY_PALETTE=['Pink','Blue','Green','Amber','Teal','Purple','Sky blue','Red','Olive','Magenta','Orange','Slate'];
const CATEGORY_TEXT=['#c4116e','#1d4ed8','#047857','#b45309','#0f766e','#6d28d9','#0369a1','#be123c','#4d7c0f','#a21caf','#c2410c','#475569'];
function categoryAdminPanel(){if(!data.categoryManagement)return '<p>Category management requires the updated Apps Script.</p>';return btn('Add category','category','','primary')+'<div class="category-admin-list">'+data.categories.map((c,i)=>'<div class="category-admin-row"><div>'+categoryPill(c.name)+'<p class="caption">'+c.itemCount+' listing(s)'+(c.linkedPrimaryCount?' · '+c.linkedPrimaryCount+' linked primary':'')+'</p></div><div class="row">'+btn('Edit','category',c.name)+(i?btn('Move up','categoryMove','-1|'+i):'')+(i<data.categories.length-1?btn('Move down','categoryMove','1|'+i):'')+(data.categories.length>1?btn('Merge or remove','categoryRemove',c.name,'danger'):'')+'</div></div>').join('')+'</div>';}
function categoryForm(name){const c=data.categories.find(c=>c.name===name);const index=Math.max(0,CATEGORY_TEXT.indexOf(c?.textColour));form(c?'Edit category':'Add category',field('Category name','name',name,'text',true)+select('SRO colour','palette',CATEGORY_PALETTE.map((label,i)=>({label,value:String(i)})),String(index),true),p=>perform('category',{...p,original:name,operation:'save'}),c?.linkedPrimaryCount?'<p class="note">Linked Trip Planner primary categories cannot be renamed until integration changes are coordinated. You can change the colour.</p>':'');}
function categoryRemoveForm(name){const c=data.categories.find(c=>c.name===name);if(!c||c.linkedPrimaryCount){toast('This category has linked Trip Planner primary listings and cannot be removed yet.',true);return;}form('Merge or remove '+name,select('Replacement category','target',[{label:'None (only if not a primary category)',value:''},...data.categories.filter(x=>x.name!==name).map(x=>x.name)],''),p=>{if(confirm('Remove '+name+(p.target?' and reassign its listings to '+p.target:' and remove it from additional categories')+'?'))perform('category',{original:name,target:p.target,operation:p.target?'merge':'delete'});},'<p class="note">'+esc(c.itemCount)+' listing(s) currently use this category. No equipment is deleted. A primary category requires a replacement.</p>');}
function settingsView(){const names={maxDays:'Maximum loan days',cooldownDays:'Same-item cooldown days',advanceHours:'Advance notice hours',cancelHours:'Cancellation notice hours',strikeMonths:'Suspension months',banStrikes:'Strikes before ban',returnReminderHours:'Return reminder hours',pickupReminderHours:'Pickup reminder hours',nominationReminderHours:'Nomination reminder hours'};return '<h2 class="page-title">System settings</h2><p class="caption">App v'+APP_VERSION+' · Database schema '+esc(data.schemaVersion||'—')+'</p><section class="panel profile"><form id="settingsForm" class="fieldgroup"><div class="grid">'+Object.entries(names).map(([k,v])=>field(v,k,data.settings[k],'number',true)).join('')+'</div><button class="btn primary" type="submit">Save settings</button></form></section><section class="panel"><h2>Borrowing agreement</h2><p>Current version: '+esc(data.settings.agreementVersion)+'</p>'+btn('Publish revised agreement','publishAgreement')+'</section><section class="panel"><h2>Categories</h2>'+categoryAdminPanel()+'</section><h3 class="section-title">Recent activity</h3>'+data.activity.map(a=>'<p class="caption">'+esc(a.timestamp)+' · '+esc(a.action)+' · '+esc(a.recordId)+'</p>').join('');}
document.addEventListener('change',e=>{
 const el=e.target,f=el.form;if(!f)return;
 if(f.id==='drawerForm'&&el.name==='category'&&f.querySelector('.gear-category-extra'))syncGearCategoryChoices(f);
 if(el.name==='start'&&['basketForm','drawerForm','homeTripForm','catalogueTripForm'].includes(f.id)){
  const end=f.elements.end;
  if(end&&end.type==='date'){end.min=el.value||data.today;if(f.id!=='drawerForm')end.max=el.value?addDate(el.value,Number(data.settings.maxDays)-1):'';if(end.value&&(end.value<end.min||end.max&&end.value>end.max))end.value='';}
 }
 if(f.id==='basketForm'){
  if(el.name.startsWith('qty_')){basketQuantities.set(el.name.slice(4),el.value);updateBasketAvailability(f);}
  if(el.name.startsWith('centre_'))basketCentres.set(el.name.slice(7),el.value);
  if(['start','end'].includes(el.name)){setTripDates(f.elements.start.value,f.elements.end.value);updateBasketAvailability(f);}
 }
});
document.addEventListener('input',e=>{if(e.target.form?.id==='basketForm'){if(e.target.name==='purpose')basketPurpose=e.target.value;if(e.target.name.startsWith('qty_')){basketQuantities.set(e.target.name.slice(4),e.target.value);updateBasketAvailability(e.target.form);}}});
document.addEventListener('submit',e=>{const f=e.target;if(f.id==='lendingFilter'){e.preventDefault();const p=values(f);lendingScope=p.scope||'all';lendingSearch=p.q;lendingOwner=p.owner;lendingCustodian=p.custodian;content();}else if(f.id==='reportFilter'){e.preventDefault();reportState[reportKind()].filters=values(f);fetchReport();}else if(['homeTripForm','catalogueTripForm'].includes(f.id)){e.preventDefault();const p=values(f),problem=tripDateError(p.start,p.end);if(problem){toast(problem,true);return;}setTripDates(p.start,p.end);switchView('Catalogue');render();}else if(f.id==='filter'){e.preventDefault();filter={...blankFilters(),start:filter.start,end:filter.end,...values(f)};content();}else if(f.id==='basketForm'){e.preventDefault();const p=values(f),ids=[...basket];setTripDates(p.start,p.end);if(!ids.length||!eligible()||savedAt)return;const quantities=Object.fromEntries(ids.map(id=>[id,Number(p['qty_'+id])]));if(tripDateError(p.start,p.end)||ids.some(id=>!eq(id)||!requestRangeValid(eq(id),p.start,p.end,quantities[id])||pendingConflict(eq(id),p.start,p.end))){toast('Check requested quantities, dates, availability, advance notice and borrowing cooldown.',true);return;}const choices=ids.map(id=>[id,decodeCentre(eq(id),p['centre_'+id])]);if(choices.some(([id,c])=>c.id&&holderCapacity(eq(id),eq(id).custodians.find(x=>x.memberId===c.id)||{active:false},p.start,p.end)<quantities[id])){toast('The selected pickup member has insufficient stock. Choose another pickup location or quantity.',true);return;}const centres=Object.fromEntries(choices.map(([id,c])=>[id,c.centre])),custodians=Object.fromEntries(choices.filter(([,c])=>c.id).map(([id,c])=>[id,c.id]));(async()=>{if(busy)return;loading(true);try{const items=ids.map(id=>{const g=eq(id);return {ownerId:g.ownerId,ownerName:g.ownerName,product:g.product,quantity:quantities[id]};});await rpc('action',session,'basket',{ids,start:p.start,end:p.end,purpose:p.purpose,centres,quantities,...(Object.keys(custodians).length?{custodians}:{})});tripConfirmation={start:p.start,end:p.end,items};basket.clear();basketQuantities.clear();basketCentres.clear();basketPurpose='';setTripDates();switchView('My reservations');render();try{await refresh();}catch(e){toast('Requests submitted. Could not refresh the reservation list; try again later.',true);}}catch(e){toast(err(e),true);}finally{loading(false);}})();}else if(f.id==='profileForm'){e.preventDefault();perform('profile',values(f));}else if(f.id==='settingsForm'){e.preventDefault();perform('settings',values(f));}});
document.addEventListener('change',e=>{if(e.target.name==='lendingMode'&&view==='Lending board'){lendingMode=e.target.value==='community'&&lendingCommunityAvailable()?'community':'personal';lendingScope='all';lendingSearch=lendingOwner=lendingCustodian='';lendingStage='all';content();document.querySelector('[name=lendingMode]')?.focus();}else if(e.target.name==='lendingStage'&&view==='Lending board'){lendingStage=e.target.value;content();document.querySelector('[name=lendingStage]')?.focus();}});
document.addEventListener('click',e=>{for(const id of ['homeAccount','mobileMore']){const menu=$(id);if(menu?.open&&!menu.contains(e.target))menu.open=false;}});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b||busy)return;const a=b.dataset.act,id=b.dataset.id||'',g=eq(id),r=res(id);try{switch(a){
 case 'reportReset':reportState[reportKind()].filters={from:'',to:'',owner:'',item:'',category:'',borrower:''};fetchReport();break;
 case 'reportExport':reportCSV();break;
 case 'clearLendingFilter':lendingScope='all';lendingSearch=lendingOwner=lendingCustodian='';lendingStage='all';content();break;
 case 'tab':if(id!=='My profile')returnToGear=false;if(id==='Lending board'&&view!==id){lendingMode='personal';lendingScope='all';lendingSearch=lendingOwner=lendingCustodian='';lendingStage='all';}if(id!=='My reservations')tripConfirmation=null;switchView(id);closeDrawer();render();break;
 case 'close':closeDrawer();break;
 case 'logout':finishPickerPopup(pickerPopup);{const token=session;session='';data=null;try{await rpc('clearDrivePicker',token);}catch(_){}try{await rpc('signOut',token);}catch(_){}}store.remove('session');await savedCopy.clear();location.href=INITIAL.url;break;
 case 'reconnect':$('app').hidden=true;$('loading').hidden=false;await boot(true);break;
 case 'clearFilter':filter={...blankFilters(),start:filter.start,end:filter.end};content();break;
 case 'browseAll':setTripDates();switchView('Catalogue');render();break;
 case 'basketBrowse':if(requestDates.start&&requestDates.end&&tripDateError(requestDates.start,requestDates.end)){toast(tripDateError(requestDates.start,requestDates.end),true);break;}switchView('Catalogue');render();break;
 case 'dismissTripConfirmation':tripConfirmation=null;content();break;
 case 'newGear':gearForm();break;
 case 'gearSetup':closeDrawer();switchView('My profile');render();$('profileForm')?.elements.centres?.focus();break;
 case 'homeBorrow':$('homeDates')?.scrollIntoView({block:'nearest'});$('homeTripForm')?.elements.start?.focus({preventScroll:true});break;
 case 'retryPhoto':{const frame=b.closest('.gear-photo-frame');const img=frame?.querySelector('img');if(img){delete img.dataset.loaded;delete img.dataset.loading;loadPhotos();}break;}
 case 'openShed':openShed();break;
 case 'editGear':gearForm(g);break;
 case 'gear':gearDetail(g);break;
 case 'basketToggle':if(basket.has(id)){basket.delete(id);basketQuantities.delete(id);basketCentres.delete(id);}else{if(!requestDates.start&&view==='Catalogue'&&filter.start)setTripDates(filter.start,filter.end);basket.add(id);basketQuantities.set(id,1);}closeDrawer();render();break;
 case 'pickDay':{const [gid,d]=id.split('|');if(!requestDates.start||requestDates.end||d<requestDates.start){if(d<data.earliestPickup)break;setTripDates(d,'');}else{if(!requestRangeValid(eq(gid),requestDates.start,d))break;setTripDates(requestDates.start,d);}content();gearDetail(eq(gid));break;}
 case 'clearRequestDates':setTripDates();content();gearDetail(g);break;
 case 'prevMonth':case 'nextMonth':month=new Date(month.getFullYear(),month.getMonth()+(a==='prevMonth'?-1:1),1);gearDetail(g);break;
 case 'prevMaster':case 'nextMaster':month=new Date(month.getFullYear(),month.getMonth()+(a==='prevMaster'?-1:1),1);content();break;
 case 'editProfilePhoto':{form('Edit profile photo','',()=>{const entry=photoDraft?.entries[0];if(!entry?.data||photoDraft.processing){toast('Choose a photo and wait for it to finish preparing.',true);return;}perform('profilePhoto',{data:entry.data});},photoEditor({}).replace('Equipment photos','Profile photo')+(data.me.profilePhoto?btn('Remove custom photo','removeProfilePhoto','','danger'):''));initPhotoEditor({});photoDraft.profile=true;renderPhotoDraft();break;}
 case 'removeProfilePhoto':if(confirm('Remove your custom profile photo and use the Google photo or initials?'))perform('profilePhoto',{remove:true});break;
 case 'photo':gearForm(g);$('photoEditor').scrollIntoView({block:'start'});break;
 case 'chooseDevice':pickerAttempt++;finishPickerPopup(pickerPopup);$('pickerConsent').textContent='';$('devicePhoto').click();break;
 case 'takePhoto':pickerAttempt++;finishPickerPopup(pickerPopup);$('pickerConsent').textContent='';$('cameraPhoto').click();break;
 case 'coverPhoto':case 'movePhoto':case 'removeDraftPhoto':case 'replacePhoto':if(photoDraft&&!photoDraft.processing){pickerAttempt++;finishPickerPopup(pickerPopup);$('pickerConsent').textContent='';const i=Number(id),p=photoDraft;if(a==='replacePhoto')p.target=i;else{const x=p.entries.splice(i,1)[0];if(a!=='removeDraftPhoto')p.entries.splice(a==='coverPhoto'?0:i-1,0,x);p.target=null;}renderPhotoDraft();}break;
 case 'cropDraftPhoto':await editDraftPhoto(Number(id));break;
 case 'pickDrive':await beginPickerUI();break;
 case 'blackout':form('Blackout dates',dateField('From','start','',data.today)+dateField('Until','end','',data.today)+numberField('Quantity to block','quantity',itemQty(g),1,itemQty(g))+area('Reason','reason'),p=>perform('blackout',{...p,gearId:id}));break;
 case 'clearBlackout':perform('clearBlackout',{id});break;
 case 'gearStatus':form('Equipment status',select('Status (whole card)','status',[{label:'Available (clear maintenance)',value:'Available'},{label:'All units in maintenance',value:'Maintenance'},{label:'All units unavailable',value:'Unavailable'},{label:'Archive',value:'Archive'}],g.status,true),p=>perform('gearStatus',{...p,id}));break;
 case 'reservation':reservationDetail(r);break;
 case 'approveBatch':await approveBatch(id);break;
 case 'moveCustody':{const from=(g.custodians||[]).filter(c=>c.quantity>0).map(c=>({label:c.name+' — '+c.quantity+' units',value:c.memberId})),to=(data.members||[]).filter(m=>['Core','Admin'].includes(m.role)&&m.status==='Active').map(m=>({label:m.name,value:m.id}));form('Request custody transfer',select('Current custodian','from',from,'',true)+select('Receiving core member','to',to,'',true)+numberField('Quantity','quantity',1,1,itemQty(g))+numberField('Of these, units in maintenance','maintenance',0,0,itemQty(g)),p=>perform('custodyMove',{...p,id,action:'Request'}));break;}
 case 'moveCustodyAct':{const [gid,action]=id.split('|'),move=eq(gid)?.custodyMove;if(move&&confirm(action+' custody transfer of all '+move.quantity+' units?'))perform('custodyMove',{id:gid,moveId:move.id,action,confirmAll:true});break;}
 case 'authorizeCustody':{const opts=(data.members||[]).filter(m=>['Admin','Core'].includes(m.role)&&m.status==='Active'&&m.id!==r.borrowerId&&m.id!==(r.pickupCustodianId||r.gearOwner)).map(m=>({label:m.name,value:m.id}));if(!opts.length)throw Error('No eligible alternate recipient.');form('Authorize alternate return recipient',select('Receiving core member','memberId',opts,'',true),p=>perform('custody',{...p,id,action:'Authorize'}),'<p class="caption">The selected member must accept before they can receive and inspect the equipment. Ownership does not change.</p>');break;}
 case 'cancelCustody':if(confirm('Cancel alternate return recipient?'))perform('custody',{id,action:'Cancel'});break;
 case 'respondCustody':{const [rid,action]=id.split('|');if(confirm(action+' responsibility for this return?'+(action==='Accept'&&res(rid)?.returnAt?' The existing return appointment remains in effect.':'')))perform('custody',{id:rid,action,confirmAppointment:true});break;}
 case 'resAct':{const [rid,action]=id.split('|');if(['Decline','Cancel','Decline extension','Withdraw extension','Approve cancellation','Decline cancellation','Withdraw cancellation','Approve reschedule','Decline reschedule','Withdraw reschedule'].includes(action)&&!confirm(action==='Approve cancellation'?'Approve cancellation and release the reserved equipment?':action==='Approve reschedule'?'Approve the proposed dates and clear the old pickup and return arrangements?':action+' this request?'))break;perform('reservation',{id:rid,action});break;}
 case 'requestCancellation':form('Request cancellation',area('Reason (optional)','note').replace('<textarea','<textarea maxlength="500"'),p=>perform('reservation',{id,action:'Request cancellation',note:p.note},'Cancellation requested'),'<p class="caption">The owner must approve your request. Until then, the reservation remains active.</p>');break;
 case 'requestReschedule':{
  if(!canRequestReschedule(r)||savedAt)break;
  const max=Number(r.policyMax||data.settings.maxDays),start=r.start<data.today?data.today:r.start,end=addDate(start,Math.min(max-1,Math.max(0,dayNumber(r.end)-dayNumber(r.start))));
  form('Request reschedule',dateField('Proposed pickup date','start',start,data.today)+dateField('Proposed return date','end',end,data.today),p=>{
   const days=dayNumber(p.end)-dayNumber(p.start)+1;
   if(!Number.isFinite(days)||p.start<data.today||days<1||days>max||p.start===r.start&&p.end===r.end){toast('Choose different valid dates within the maximum loan duration.',true);return;}
   perform('reservation',{id,action:'Request reschedule',start:p.start,end:p.end},'Reschedule requested');
  },'<p class="caption">Current dates: '+esc(r.start)+' – '+esc(r.end)+'. The owner must approve the new dates. Your existing reservation stays in effect until then.</p>');
  $('dFoot').innerHTML='<button class="btn primary" type="submit" form="drawerForm">Send request</button>'+btn('Back to reservation','reservation',r.id,'ghost');break;}
 case 'reschedulePickup':{
  const start=data.today,max=Number(r.policyMax||data.settings.maxDays),end=addDate(start,Math.min(max-1,Math.max(0,dayNumber(r.end)-dayNumber(r.start))));
  form('Reschedule pickup',dateField('New pickup date','start',start,data.today)+dateField('New return date','end',end,start)+check('The borrower has agreed to these new dates','confirmAgreed'),p=>{if(!p.confirmAgreed||p.start<data.today||p.end<p.start||dayNumber(p.end)-dayNumber(p.start)+1>max){toast('Confirm the agreed dates, within the maximum loan duration.',true);return;}perform('reservation',{...p,id,action:'Reschedule pickup'},'Pickup rescheduled');},'<p class="caption">Current dates: '+esc(r.start)+' – '+esc(r.end)+'. Existing pickup and return arrangements will be cleared. Stock and conflicts are checked before saving.</p>');break;}
 case 'ownerCancel':form('Cancel reservation',area('Reason','reason','',true),p=>perform('reservation',{...p,id,action:'Owner cancel'}));break;
 case 'arrangeBatch':{const [rid,k]=id.split('|'),group=arrangementBatches(data.reservations,k).find(g=>g.some(r=>r.id===rid));if(!group)throw Error('No matching unarranged handovers.');form('Arrange shared '+k,arrangementFields(group[0],k),async p=>{if(busy||savedAt)return;const failed=[];loading(true);try{for(const row of group){try{await rpc('action',session,'reservation',{...p,id:row.id,action:'Arrange',onlyIfBlank:true});}catch(e){failed.push(row.gearName+': '+err(e));}}await refresh();loading(false);closeDrawer();if(failed.length)openDrawer('Shared arrangement results','<p>'+(group.length-failed.length)+' saved.</p><ul>'+failed.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>');else toast('Shared arrangements saved');}catch(e){toast(err(e),true);}finally{loading(false);}},'<p class="caption">Only currently unarranged items are updated. Existing appointments remain unchanged.</p>');break;}
 case 'arrange':arrange(r);break;
 case 'arrangeKind':{const [rid,k]=id.split('|');arrange(res(rid),k);break;}
 case 'requestExtension':requestExtension(r);break;
 case 'openMapPicker':{const [rid,k]=id.split('|');await openLocationPicker(res(rid),k);break;}
 case 'clearMapSelection':clearMapSelection(id);break;
 case 'copyReservationEmail':await copyReservationEmail(r);break;
 case 'extend':toast('The borrower must request an extension first.',true);break;
 case 'checkout':checkCondition(r,'Checkout');break;
 case 'return':checkCondition(r,'Return');break;
 case 'transferAuth':{const options=data.reservations.filter(x=>x.gearId===r.gearId&&['Checked out','Return pending'].includes(x.status)&&x.borrowerId!==r.borrowerId&&itemQty(x)===itemQty(r)).map(x=>({label:x.borrowerName+' · '+itemQty(x)+' units',value:x.id}));if(!options.length)throw Error('No outgoing loan with matching quantity.');form('Authorize direct transfer',select('Current borrower','from',options,'',true)+field('Meeting location','location','','text',true)+field('Date and time','at','','datetime-local',true),p=>perform('transfer',{...p,at:new Date(p.at).toISOString(),id,action:'Authorize'}));break;}
 case 'transferRelease':if(confirm('Confirm handover of all '+itemQty(r)+' units?'))perform('transfer',{id,action:'Release'});break;
 case 'transferReceive':checkCondition(r,'Receive');break;
 case 'transferFinalize':perform('transfer',{id,action:'Finalize'});break;
 case 'strike':{const opts=data.reviewReservations.filter(x=>x.gearId===r.gearId&&x.id!==r.id&&x.start>r.end&&(x.start<=data.today||x.status==='Cancelled'&&x.cancelledAt)).map(x=>({value:x.id,label:x.start+' – '+x.end+' · '+itemQty(x)+' units ('+x.status+')'}));if(!opts.length)throw Error('No subsequent approved reservation.');form('Record guest strike',select('Affected confirmed reservation','affectedId',opts,'',true)+area('How this reservation was disrupted','reason','',true)+check('I confirm the stock figures reflect this pickup and the overdue units actually prevented fulfillment','confirmImpact'),p=>perform('strike',{...p,id}));break;}
 case 'nominate':nominationForm();break;
 case 'nomination':nominationDetail(data.nominations.find(x=>x.id===id));break;
 case 'vote':{const [nid,decision]=id.split('|');if(decision==='Decline')form('Decline nomination',area('Private reason','reason'),p=>perform('vote',{...p,id:nid,decision}));else perform('vote',{id:nid,decision});break;}
 case 'inviteCore':form('Invite core member',field('Google account email','email','','email',true),p=>perform('inviteCore',p));break;
 case 'resend':perform('resend',{id});break;
 case 'suspend':form('Suspend guest',area('Reason','reason','',true),p=>perform('guestStatus',{...p,id,action:'Suspend'}));break;
 case 'reinstate':form('Vote to reinstate',select('Decision','decision',['Approve','Decline']),p=>perform('reinstate',{...p,id}));break;
 case 'removeCore':if(confirm('Remove this core member? Resolve all loans first.'))perform('removeCore',{id});break;
 case 'agreement':if(agreementAccepted()){openDrawer('Accepted borrowing agreement','<p class="pill ok">Accepted · version '+esc(data.settings.agreementVersion)+'</p><div class="agreement">'+esc(data.agreement.text)+'</div>');break;}form('Borrowing agreement','<div class="agreement wide">'+esc(data.agreement.text)+'</div>'+check('I accept this agreement','accept'),p=>perform('accept',{...p,version:data.agreement.version}));break;
 case 'publishAgreement':form('Publish agreement',field('Version','version','','text',true)+area('Agreement text','text',data.agreement.text,true),p=>perform('agreement',p));break;
 case 'category':categoryForm(id);break;
 case 'categoryMove':{const [direction,index]=id.split('|'),order=data.categories.map(c=>c.name),i=Number(index),j=i+Number(direction);if(j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];perform('category',{operation:'reorder',order});}break;}
 case 'categoryRemove':categoryRemoveForm(id);break;
 }}catch(e){toast(err(e),true);}});
$('dClose').onclick=$('scrim').onclick=closeDrawer;
document.addEventListener('keydown',e=>{const menu=$('mobileMore')?.open?$('mobileMore'):$('homeAccount');if(e.key==='Escape'&&menu?.open){menu.open=false;menu.querySelector('summary').focus();return;}if(document.querySelector?.('dialog.fb-dialog[open],dialog.shed-dialog[open],dialog.photo-crop-dialog[open]'))return;if(e.key==='Escape'&&$('drawer').classList.contains('on'))closeDrawer();if(e.key==='Tab'&&$('drawer').classList.contains('on')){const f=[...$('drawer').querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]')];if(f.length){if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===f.at(-1)){e.preventDefault();f[0].focus();}}}});
/* Three staged images, first entry is always the cover. */
function photoEditor(g){return '<section class="panel photo-editor" id="photoEditor"><h3>Equipment photos</h3><div id="photoPreview"></div><div id="photoControls" class="row">'+btn('Upload from device','chooseDevice')+btn('Google Drive','pickDrive')+btn('Take photo','takePhoto')+'</div><input hidden type="file" id="devicePhoto" multiple accept="image/*,.heic,.heif"><input hidden type="file" id="cameraPhoto" accept="image/*,.heic,.heif" capture="environment"><div id="photoPasteHint" class="caption">You can also paste a copied image here.</div><p class="caption" id="photoStatus"></p><div id="pickerConsent" aria-live="polite"></div></section>';}
function initPhotoEditor(g){const gen=photoGeneration;photoDraft={id:g.id||'',entries:slots(g).map(slot=>({slot})),target:null,processing:false,revision:0};for(const id of ['devicePhoto','cameraPhoto'])$(id).onchange=async e=>{const files=Array.from(e.target.files||[]);e.target.value='';await stageImages(files,gen);};renderPhotoDraft();}
function renderPhotoDraft(){if(!photoDraft||!$('photoPreview'))return;const p=photoDraft,g=eq(p.id);if(p.profile){$('devicePhoto').multiple=false;if($('photoPasteHint'))$('photoPasteHint').hidden=true;$('photoPreview').innerHTML=p.entries[0]?.data?'<img class="profile-preview" alt="Square crop preview" src="'+esc(p.entries[0].data)+'"><p class="caption">Centre crop preview. Save to use this photo.</p>':'';$('photoStatus').textContent=p.processing?'Preparing photo…':'Choose a photo from your device or Google Drive.';$('photoControls').hidden=false;$('photoEditor').querySelectorAll('button').forEach(b=>b.disabled=p.processing);return;}$('photoPreview').innerHTML=p.entries.map((x,i)=>'<div class="photo-entry">'+(x.data?'<img class="gear-photo" alt="Photo preview" src="'+esc(x.data)+'">':photo(g,x.slot,true))+'<strong>'+(i===0?'Cover photo':'Photo '+(i+1))+'</strong><div class="row">'+(i?btn('Set as cover','coverPhoto',i):'')+(i>0?btn('Move earlier','movePhoto',i):'')+btn('Crop / rotate','cropDraftPhoto',i)+btn('Replace','replacePhoto',i)+btn('Remove','removeDraftPhoto',i,'danger')+'</div></div>').join('')||'<p class="muted">No photos yet.</p>';
 $('photoStatus').textContent=p.processing?'Preparing photo…':p.target!==null?'Choose a source to replace photo '+(p.target+1)+'.':p.entries.length+' of 3 photos. Save the equipment to keep changes.';
 $('photoControls').hidden=p.entries.length>=3&&p.target===null;if($('photoPasteHint'))$('photoPasteHint').hidden=$('photoControls').hidden;
 $('photoEditor').querySelectorAll('button').forEach(b=>b.disabled=p.processing);loadPhotos();}
// HEIC/HEIF support. Prefer native browser decoding; load the integrity-pinned
// open-source decoder only if a HEIF file cannot be decoded locally.
const PHOTO_MIME_TYPES='image/jpeg,image/png,image/webp,image/heic,image/heif,image/heic-sequence,image/heif-sequence';
let heicDecoderLoad;
function photoTimeout(p,ms,message){
  let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer));
}
function loadHeicDecoder(){
  if(typeof window.HeicTo==='function')return Promise.resolve(window.HeicTo);
  if(heicDecoderLoad)return heicDecoderLoad;
  const script=document.createElement('script');
  script.src='https:\/\/cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js';
  script.integrity='sha384-f0j56i/85T2+bZ9Y5sSaw7lvxHImEr3LuncAm2tNkfvJdhfcNBPj7ES//QWvXCYC';
  script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';
  heicDecoderLoad=photoTimeout(new Promise((resolve,reject)=>{
    script.onload=()=>typeof window.HeicTo==='function'?resolve(window.HeicTo):reject(Error('HEIC converter did not initialize.'));
    script.onerror=()=>reject(Error('HEIC converter could not load. Check your connection and try again.'));
    document.head.appendChild(script);
  }),20000,'HEIC converter timed out. Check your connection and try again.').catch(e=>{script.remove();heicDecoderLoad=null;throw e;});
  return heicDecoderLoad;
}
async function isHeifPhoto(file){
  if(/^image\/(?:heic|heif)(?:-sequence)?$/i.test(file.type||'')||/\.(?:heic|heif)$/i.test(file.name||''))return true;
  const bytes=new Uint8Array(await file.slice(0,128).arrayBuffer());
  const tag=i=>String.fromCharCode(...bytes.slice(i,i+4));
  if(bytes.length<16||tag(4)!=='ftyp')return false;
  const brands=new Set(['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1']);
  const boxSize=new DataView(bytes.buffer).getUint32(0);
  for(let i=8;i+4<=Math.min(bytes.length,boxSize);i+=4){if(i!==12&&brands.has(tag(i)))return true;}
  return false;
}
async function decodePhoto(file){
  const url=URL.createObjectURL(file);
  try{
    const im=new Image();im.src=url;
    await photoTimeout(im.decode(),20000,'Photo decoding timed out.');
    if(!im.naturalWidth||!im.naturalHeight)throw Error('Invalid photo dimensions.');
    return {image:im,width:im.naturalWidth,height:im.naturalHeight,release:()=>{}};
  }catch(e){
    if(!await isHeifPhoto(file))throw Error('Could not read this photo. Choose a JPEG, PNG, WebP or HEIC/HEIF image.');
    const convert=await loadHeicDecoder();
    const pending=convert({blob:file,type:'bitmap'});
    let timedOut=false;
    pending.then(bitmap=>{if(timedOut)bitmap.close();},()=>{});
    let bitmap;try{bitmap=await photoTimeout(pending,60000,'HEIC conversion timed out. Try a smaller photo.');}catch(e){timedOut=true;throw Error('Could not convert this HEIC/HEIF photo. Try again or choose a JPEG copy.');}
    return {image:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()};
  }finally{URL.revokeObjectURL(url);}
}
// All cropping happens locally, after native or HEIC decoding and before upload.
const CROP_RATIOS={free:null,square:1,'4:3':4/3,'16:9':16/9};
function cropFit(w,h,ratio){
 const cw=ratio?Math.min(w,h*ratio):w,ch=ratio?cw/ratio:h;
 return {x:(w-cw)/2,y:(h-ch)/2,w:cw,h:ch};
}
function cropMove(r,dx,dy,w,h){return {...r,x:Math.max(0,Math.min(w-r.w,r.x+dx)),y:Math.max(0,Math.min(h-r.h,r.y+dy))};}
function cropResize(r,dx,dy,mode,w,h,ratio){
 const left=mode.includes('w'),top=mode.includes('n'),ax=left?r.x+r.w:r.x,ay=top?r.y+r.h:r.y;
 const maxW=left?ax:w-ax,maxH=top?ay:h-ay,min=Math.min(24,w,h);
 let cw=Math.min(maxW,Math.max(min,r.w+(left?-dx:dx))),ch=Math.min(maxH,Math.max(min,r.h+(top?-dy:dy)));
 if(ratio){if(cw/ch>ratio)cw=ch*ratio;else ch=cw/ratio;}
 return {x:left?ax-cw:ax,y:top?ay-ch:ay,w:cw,h:ch};
}
function encodeGearCrop(source,r){
 const c=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(r.w,r.h));
 c.width=Math.max(1,Math.round(r.w*scale));c.height=Math.max(1,Math.round(r.h*scale));
 try{const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';ctx.drawImage(source,r.x,r.y,r.w,r.h,0,0,c.width,c.height);
 let result=c.toDataURL('image/jpeg',.83);for(let q=.72;q>=.24&&result.length>1300000;q-=.12)result=c.toDataURL('image/jpeg',q);
 if(!result.startsWith('data:image/jpeg;base64,')||result.length>1300000)throw Error('Photo is too large after compression.');return result;
 }finally{c.width=c.height=1;}
}
function cropGearPhoto(decoded){
 return new Promise((resolve,reject)=>{
  let source=document.createElement('canvas');
  const scale=Math.min(1,2400/Math.max(decoded.width,decoded.height));
  source.width=Math.max(1,Math.round(decoded.width*scale));source.height=Math.max(1,Math.round(decoded.height*scale));source.getContext('2d').drawImage(decoded.image,0,0,source.width,source.height);
  let shape='4:3',rect=cropFit(source.width,source.height,CROP_RATIOS[shape]),drag=null;
  const dlg=document.createElement('dialog');dlg.className='photo-crop-dialog';dlg.setAttribute('aria-label','Crop the photo');
  dlg.innerHTML='<div class="crop-head"><h2>Crop the photo</h2><button type="button" class="btn ghost" data-crop="cancel" aria-label="Cancel photo">×</button></div><div class="crop-stage"><div class="crop-image-wrap"><canvas tabindex="0" aria-label="Crop area. Arrow keys move the crop. Plus and minus resize it."></canvas><div class="crop-frame" aria-hidden="true"><span class="crop-grid"></span><i data-corner="nw"></i><i data-corner="ne"></i><i data-corner="sw"></i><i data-corner="se"></i></div></div></div><p class="caption crop-hint">Drag the frame or corners. Use arrow keys to move and + / − to resize.</p><div class="crop-tools"><label class="f"><span>Shape</span><select aria-label="Crop shape"><option value="free">Free</option><option value="square">Square</option><option selected value="4:3">4:3</option><option value="16:9">16:9</option></select></label><button type="button" class="btn" data-crop="rotate">Rotate 90°</button></div><div class="crop-foot"><button type="button" class="btn ghost" data-crop="cancel">Cancel</button><button type="button" class="btn" data-crop="whole">Keep whole photo</button><button type="button" class="btn primary" data-crop="use">Use photo</button></div>';
  document.body.appendChild(dlg);
  const canvas=dlg.querySelector('canvas'),frame=dlg.querySelector('.crop-frame'),wrap=dlg.querySelector('.crop-image-wrap');
  function paint(){
   canvas.width=source.width;canvas.height=source.height;canvas.getContext('2d').drawImage(source,0,0);
   // Constrain the preview to both viewport axes without changing source coordinates.
   const s=Math.min(1,(Math.min(640,window.innerWidth-56))/source.width,Math.max(120,window.innerHeight*.42)/source.height);
   wrap.style.width=Math.max(1,Math.round(source.width*s))+'px';
   position();
  }
  function position(){Object.assign(frame.style,{left:100*rect.x/source.width+'%',top:100*rect.y/source.height+'%',width:100*rect.w/source.width+'%',height:100*rect.h/source.height+'%'});}
  let done=false;
  function finish(mode){if(done)return;done=true;try{const result=mode==='cancel'?null:encodeGearCrop(source,mode==='whole'?cropFit(source.width,source.height,null):rect);resolve(result);}catch(e){reject(e);}finally{window.removeEventListener('resize',paint);dlg.close();dlg.remove();source.width=source.height=1;}}
  dlg.querySelector('select').onchange=e=>{shape=e.target.value;rect=cropFit(source.width,source.height,CROP_RATIOS[shape]);position();};
  dlg.addEventListener('click',e=>{const act=e.target.closest('[data-crop]')?.dataset.crop;if(!act)return;if(act==='rotate'){const next=document.createElement('canvas');next.width=source.height;next.height=source.width;const ctx=next.getContext('2d');ctx.translate(next.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(source,0,0);source.width=source.height=1;source=next;rect=cropFit(source.width,source.height,CROP_RATIOS[shape]);paint();}else finish(act);});
  frame.addEventListener('pointerdown',e=>{e.preventDefault();frame.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,r:{...rect},mode:e.target.dataset.corner||'move'};});
  frame.addEventListener('pointermove',e=>{if(!drag)return;const box=canvas.getBoundingClientRect(),dx=(e.clientX-drag.x)*source.width/box.width,dy=(e.clientY-drag.y)*source.height/box.height;rect=drag.mode==='move'?cropMove(drag.r,dx,dy,source.width,source.height):cropResize(drag.r,dx,dy,drag.mode,source.width,source.height,CROP_RATIOS[shape]);position();});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])frame.addEventListener(event,()=>drag=null);
  canvas.addEventListener('keydown',e=>{const step=(e.shiftKey?20:4)*source.width/Math.max(1,canvas.clientWidth);if(e.key.startsWith('Arrow')){e.preventDefault();rect=cropMove(rect,e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,source.width,source.height);position();}else if(['+','=','-','_'].includes(e.key)){e.preventDefault();const d=['+','='].includes(e.key)?step:-step;rect=cropResize(rect,d,d,'se',source.width,source.height,CROP_RATIOS[shape]);position();}});
  dlg.addEventListener('cancel',e=>{e.preventDefault();finish('cancel');});
  window.addEventListener('resize',paint);dlg.showModal();paint();canvas.focus();
 });
}

async function stageImages(files,gen){
 const d=photoDraft;if(!d||gen!==photoGeneration||d.processing)return;
 const room=d.profile||d.target!==null?1:Math.max(0,3-d.entries.length);
 if(files.length>room)toast('Only '+room+' more photo'+(room===1?'':'s')+' can be added.',true);
 for(const f of files.slice(0,room)){if(photoDraft!==d||gen!==photoGeneration)break;await stageImage(f,gen);}
}
async function stageImage(file,gen){
  if(!photoDraft||gen!==photoGeneration)return;
  if(!photoDraft.profile&&photoDraft.target===null&&photoDraft.entries.length>=3){toast('Maximum three photos.',true);return;}
  const draft=photoDraft,revision=++draft.revision;
  const current=()=>gen===photoGeneration&&photoDraft===draft&&draft.revision===revision;
  draft.processing=true;renderPhotoDraft();
  let decoded,c;
  try{
    if(file.size>30*1024*1024)throw Error('Choose an image smaller than 30 MB.');
    if(!file.size)throw Error('This photo is empty.');
    decoded=await decodePhoto(file);
    if(!current())return;
    if(!draft.profile){
      const result=await cropGearPhoto(decoded);
      if(current()&&result){if(draft.target===null)draft.entries.push({data:result});else draft.entries[draft.target]={data:result};draft.target=null;}
      return;
    }
    const scale=Math.min(1,1400/Math.max(decoded.width,decoded.height));
    c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(decoded.width*scale));c.height=Math.max(1,Math.round(decoded.height*scale));
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);if(draft.profile){c.width=c.height=320;const side=Math.min(decoded.width,decoded.height);ctx.drawImage(decoded.image,(decoded.width-side)/2,(decoded.height-side)/2,side,side,0,0,320,320);}else ctx.drawImage(decoded.image,0,0,c.width,c.height);
    let result=c.toDataURL('image/jpeg',.83);
    for(let q=.72;q>=.24&&result.length>1300000;q-=.12)result=c.toDataURL('image/jpeg',q);
    if(!result.startsWith('data:image/jpeg;base64,')||result.length>1300000)throw Error('Photo is too large after compression.');
    if(draft.profile)draft.entries=[{data:result}];else if(draft.target===null)draft.entries.push({data:result});else draft.entries[draft.target]={data:result};draft.target=null;
  }catch(e){if(current())toast(e.message||'Could not read this photo.',true);}
  finally{
    if(decoded)decoded.release();
    if(c){c.width=1;c.height=1;}
    if(current()){draft.processing=false;renderPhotoDraft();}
  }
}
document.addEventListener('paste',e=>{
 const d=photoDraft;if(!d||d.profile||d.processing||!$('photoEditor')||document.querySelector('dialog[open]'))return;
 const files=Array.from(e.clipboardData?.items||[]).filter(x=>x.kind==='file'&&x.type.startsWith('image/')).map(x=>x.getAsFile()).filter(Boolean);
 if(files.length){e.preventDefault();pickerAttempt++;finishPickerPopup(pickerPopup);$('pickerConsent').textContent='';stageImages(files,photoGeneration);}
});
async function editDraftPhoto(i){
 const d=photoDraft,gen=photoGeneration,entry=d?.entries[i];if(!entry||d.processing||d.profile)return;
 d.processing=true;renderPhotoDraft();let decoded;
 try{const src=entry.data||await gearPhoto(d.id,entry.slot);if(!src)throw Error('Photo unavailable');const im=new Image();im.src=src;await photoTimeout(im.decode(),20000,'Photo decoding timed out.');
 decoded={image:im,width:im.naturalWidth,height:im.naturalHeight};if(photoDraft!==d||gen!==photoGeneration)return;
 const result=await cropGearPhoto(decoded);if(result&&photoDraft===d&&gen===photoGeneration)d.entries[i]={data:result};
 }catch(e){if(photoDraft===d)toast(err(e),true);}finally{if(photoDraft===d){d.processing=false;renderPhotoDraft();}}
}
function saveGearWithPhoto(g,p){if(photoDraft?.processing){toast('Wait for the photo to finish preparing.',true);return;}const payload={...p,id:g.id};if(photoDraft)payload.photos=photoDraft.entries;if(g.id)for(const k of pics.keys())if(k.startsWith(g.id+'|'))pics.delete(k);perform('saveGear',payload);}
let pickerLoad,pickerAttempt=0,pickerPopup=null;
function loadPicker(){
  if(pickerLoad)return pickerLoad;
  pickerLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https:\/\/apis.google.com/js/api.js';
    script.onload=()=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Google Picker did not load.')),timeout:10000,ontimeout:()=>reject(Error('Google Picker timed out.'))});
    script.onerror=()=>reject(Error('Google Picker did not load.'));document.head.appendChild(script);
  }).catch(e=>{pickerLoad=null;throw e;});
  return pickerLoad;
}
function pickerCurrent(gen,attempt){return !!photoDraft&&gen===photoGeneration&&attempt===pickerAttempt&&!!$('pickerConsent');}
function finishPickerPopup(popup){
  if(!popup)return;
  try{popup.close();}catch(_){}
  if(pickerPopup===popup)pickerPopup=null;
}
function launchPickerPopup(url){
  // Run synchronously inside the authorization link's click event. Browsers
  // can block new windows opened after an asynchronous Apps Script RPC.
  let popup=null;
  try{
    const w=Math.min(520,screen.availWidth||520),h=Math.min(680,screen.availHeight||680);
    const left=Math.max(0,Math.round((screen.availWidth-w)/2+(screen.availLeft||0)));
    const top=Math.max(0,Math.round((screen.availHeight-h)/2+(screen.availTop||0)));
    popup=window.open('about:blank','_blank','popup=yes,width='+w+',height='+h+',left='+left+',top='+top+',resizable=yes,scrollbars=yes');
    if(!popup)return null;
    // Detach the opener before navigating to Google's sign-in origin. Retain
    // the parent-side handle only for best-effort close; no cross-origin data access.
    popup.opener=null;
    popup.location.replace(url);
    try{popup.focus();}catch(_){}
    pickerPopup=popup;return popup;
  }catch(e){finishPickerPopup(popup);return null;}
}
function pickerProgress(container,message){
  container.textContent='';
  const original=$('drawerLoading');
  if(original){
    const waves=original.cloneNode(true);waves.removeAttribute('id');waves.hidden=false;
    waves.style.padding='12px 0';waves.setAttribute('aria-label',message);
    container.appendChild(waves);
  }
  const p=document.createElement('p');p.className='caption';p.textContent=message;container.appendChild(p);
}
async function beginPickerUI(){
  const gen=photoGeneration,container=$('pickerConsent');
  if(!photoDraft||!container)return;
  if(photoDraft.processing){toast('Wait for the photo to finish preparing.',true);return;}
  const attempt=++pickerAttempt;
  finishPickerPopup(pickerPopup);
  pickerProgress(container,'Preparing Google Drive…');
  try{
    const a=await rpc('beginDrivePicker',session,photoDraft.profile?'profile':'equipment');
    if(!pickerCurrent(gen,attempt))return;
    if(a.ready){
      await loadPicker();
      if(!pickerCurrent(gen,attempt))return;
      container.textContent='';openPicker(a.config,gen,attempt);return;
    }
    container.textContent='';
    const note=document.createElement('p');note.className='caption';
    note.textContent='Google Drive thumbnail browsing requires read-only access to all files in your Drive. Gear Lending Library downloads only the photo you select. You can use device upload or camera instead.';
    container.appendChild(note);
    const link=document.createElement('a');link.href=a.url;link.target='_blank';link.rel='noopener noreferrer';link.className='btn';link.textContent='Authorize Google Drive';
    container.appendChild(link);
    link.onclick=e=>{
      if(!pickerCurrent(gen,attempt)||link.dataset.started){e.preventDefault();return;}
      const popup=launchPickerPopup(a.url);
      // Native link opens a new tab if a scripted popup is blocked. The
      // same session-bound polling works when mobile browsers switch tabs.
      if(popup)e.preventDefault();
      link.dataset.started='1';link.setAttribute('aria-disabled','true');link.textContent='Waiting for authorization…';
      const wait=document.createElement('div');container.appendChild(wait);
      pickerProgress(wait,'Complete Google authorization, then return here if your browser keeps the window open.');
      const cancel=document.createElement('button');cancel.type='button';cancel.className='btn ghost';cancel.textContent='Cancel authorization';
      container.appendChild(cancel);
      cancel.onclick=()=>{if(pickerCurrent(gen,attempt)){pickerAttempt++;finishPickerPopup(popup);container.textContent='Authorization cancelled. Select Google Drive to try again.';}};
      pollPicker(a.state,gen,attempt,popup);
    };
  }catch(e){if(pickerCurrent(gen,attempt))container.textContent=err(e);}
}
async function pollPicker(state,gen,attempt,popup){
  try{
    for(let i=0;i<100&&pickerCurrent(gen,attempt);i++){
      await new Promise(ok=>setTimeout(ok,3000));if(!pickerCurrent(gen,attempt))return;
      // Never infer success or failure from popup.closed: cross-origin
      // opener policies may sever the reference during a valid OAuth flow.
      const r=await rpc('drivePickerStatus',session,state,photoDraft?.profile?'profile':'equipment');
      if(r.pending)continue;if(r.error)throw Error(r.error);
      if(!pickerCurrent(gen,attempt))return;
      finishPickerPopup(popup);
      const container=$('pickerConsent');pickerProgress(container,'Opening Google Drive…');
      await loadPicker();if(!pickerCurrent(gen,attempt))return;
      container.textContent='';openPicker(r,gen,attempt);
      return;
    }
    if(pickerCurrent(gen,attempt))throw Error('Drive authorization timed out. Select Google Drive to try again.');
  }catch(e){if(pickerCurrent(gen,attempt))$('pickerConsent').textContent=err(e);}
  finally{finishPickerPopup(popup);}
}
function openPicker(config,gen,attempt){
  if(!pickerCurrent(gen,attempt))return;
  if(!(config.expiresAt>Date.now()+30000)){ $('pickerConsent').textContent='Drive permission expired. Select Google Drive again.';return;}
  try{
    const view=new google.picker.DocsView(google.picker.ViewId.DOCS_IMAGES)
      .setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(PHOTO_MIME_TYPES)
      .setMode(google.picker.DocsViewMode.GRID);
    const limit=photoDraft.profile||photoDraft.target!==null?1:Math.max(1,3-photoDraft.entries.length);
    const builder=new google.picker.PickerBuilder().setAppId(config.projectNumber).setDeveloperKey(config.apiKey).setOAuthToken(config.token)
      .setOrigin(location.origin).setSelectableMimeTypes(PHOTO_MIME_TYPES).setMaxItems(limit).addView(view);
    if(limit>1)builder.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
    const picker=builder.setCallback(async result=>{
        if(!pickerCurrent(gen,attempt)||result.action!==google.picker.Action.PICKED)return;
        const draft=photoDraft;
        const valid=()=>pickerCurrent(gen,attempt)&&photoDraft===draft;
        draft.processing=true;renderPhotoDraft();
        try{
          const files=[];for(const doc of result.docs.slice(0,limit)){const headers={Authorization:'Bearer '+config.token};
          if(doc.resourceKey)headers['X-Goog-Drive-Resource-Keys']=doc.id+'/'+doc.resourceKey;
          const response=await fetch('https:\/\/www.googleapis.com/drive/v3/files/'+encodeURIComponent(doc.id)+'?alt=media&supportsAllDrives=true',{headers});
          if(response.status===401){
            try{await rpc('clearDrivePicker',session);}catch(_){}
            throw Error('Drive permission expired or was revoked. Select Google Drive again.');
          }
          if(!response.ok)throw Error('Could not retrieve the selected Drive image.');
          const blob=await response.blob();
          if(!valid())return;
          files.push(new File([blob],doc.name||'photo',{type:doc.mimeType||blob.type}));}
          draft.processing=false;
          await stageImages(files,gen);
          if(pickerCurrent(gen,attempt))$('pickerConsent').textContent='';
        }catch(e){if(valid())toast(err(e),true);}
        finally{if(valid()){draft.processing=false;renderPhotoDraft();}}
      }).build();
    picker.setVisible(true);
  }catch(e){if(pickerCurrent(gen,attempt))toast(err(e),true);}
}

boot();
