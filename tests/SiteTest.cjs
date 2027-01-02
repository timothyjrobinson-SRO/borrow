/* Runs the real page against the real .gs files, with stand-ins for Google. Needs Playwright:
 *   npm install playwright && npx playwright install chromium && node tests/SiteTest.cjs [folder for screenshots] */
const fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto'),assert=require('assert');
const {chromium}=require('playwright');
process.chdir(path.join(__dirname,'..'));const shots=process.argv[2];
const VERSION=/APP_VERSION = '([^']+)'/.exec(fs.readFileSync('js/config.js','utf8'))[1];
const EXEC=/SCRIPT_URL = '([^']+)'/.exec(fs.readFileSync('js/config.js','utf8'))[1],SITE='https://borrow.splitrockoutdoors.ca/';
const cache={},mail=[],props={OAUTH_CLIENT_ID:'c',OAUTH_CLIENT_SECRET:'s',WEB_APP_URL:EXEC,ADMIN_EMAIL:'owner@example.com'};let who='owner';
const html=t=>({t,setTitle(){return this},addMetaTag(){return this}});
const ctx=vm.createContext({console:{...console,error(){}},Date,Logger:console,
 Utilities:{formatDate:d=>new Date(d).toISOString().slice(0,10),parseDate:s=>new Date(s),getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{},computeDigest:(a,v)=>crypto.createHash('sha256').update(v).digest(),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url')},
 CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>{cache[k]=v},remove:k=>{delete cache[k]}})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{props[k]=v}})},
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},MailApp:{sendEmail:(...a)=>mail.push(a)},
 UrlFetchApp:{fetch:u=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(u.includes('token')?{access_token:'t'}:{sub:who,email:who+'@example.com',email_verified:true,name:who})})},
 HtmlService:{createHtmlOutput:html,createTemplateFromFile:()=>({evaluate:()=>html('OLD APP')})},
 ContentService:{MimeType:{},createTextOutput:t=>({t,setMimeType(){return this}})}});
for(const f of fs.readdirSync('apps-script').filter(f=>f.endsWith('.gs')))vm.runInContext(fs.readFileSync('apps-script/'+f,'utf8'),ctx,{filename:f});
vm.runInContext(`var memory={};all_=n=>(memory[n]||[]).map(x=>({...x}));write_=(n,o)=>{const a=memory[n]||(memory[n]=[]),k=SCHEMA[n][0],i=a.findIndex(x=>x[k]===o[k]);if(i<0)a.push({...o});else a[i]={...o};return o};
memory.Settings=[{key:'schemaVersion',value:SCHEMA_VERSION}];memory.Categories=CATEGORY_DEFAULTS.map(x=>({...x}));memory['Agreement History']=[{version:'1.0',text:AGREEMENT_1}];
memory.Members=[{id:'O',googleSub:'owner',email:'owner@example.com',name:'Olive Owner',phone:'555-0100',city:'Hamilton',role:'Admin',status:'Active',agreementVersion:'1.0'},{id:'G',googleSub:'guest',email:'guest@example.com',name:'Gus Guest',phone:'555-0101',city:'Guelph',role:'Guest',status:'Active',agreementVersion:'1.0'}];
memory['Handover Centres']=[{id:'H',memberId:'O',centre:'Hamilton'}];
memory.Inventory=[{id:'T',ownerId:'O',manufacturer:'Acme',product:'Tent <b>',category:'Shelters',size:'3P',description:'Roomy',condition:'Good',status:'Available',access:'All',archived:false,quantity:2,maintenanceQuantity:0,photoId:'p1'},{id:'S',ownerId:'O',manufacturer:'Acme',product:'Secret stove',category:'Tools',condition:'Good',status:'Available',access:'Private',archived:false,quantity:1}];
securePhoto_=(m,id,slot)=>'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';`,ctx);
const post=(call,...args)=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify({call,args})}}).t);
const get=p=>ctx.doGet({parameter:p}).t;
// ---- server rules
for(const c of ['snapshot','action','photo','analytics','loginState','getMapsPickerConfig','getMapsDisplayConfig','beginDrivePicker'])assert(!post(c,'x'.repeat(64)).ok,c+' needs a session');
for(const c of ['setupLibrary_','prop_','constructor','toString','__proto__','doGet','loginPopupStatus','member_'])assert.equal(post(c).error,'Unknown request.',c);
{const a=post('beginSiteLogin','').result,state=new URL(a.url).searchParams.get('state'),b=post('beginSiteLogin','').result;
 const page=get({code:'x',state}),code=/#login=([a-f0-9]{64})/.exec(page)[1];
 assert(!post('finishSiteLogin',code,b.key).ok,'another browser cannot finish the sign-in');assert(!post('finishSiteLogin',code,a.key).ok,'a code works once');
 assert(get({code:'x',state}).includes("didn&#39;t work"),'state works once');assert(get({error:'access_denied',state:new URL(b.url).searchParams.get('state')}).includes('Go back'));}
assert.equal(get({}),'OLD APP');assert.equal(vm.runInContext('siteUrl_()',ctx),EXEC);
props.USE_NEW_SITE='yes';const inv='a'.repeat(64);assert(get({invite:inv}).includes(SITE+'?invite='+inv));assert(get({invite:'"><script>'}).includes('href="'+SITE+'"'));assert(get({policy:'maps'})!==undefined);
vm.runInContext("invite_(memory.Members[0],'new@example.com','Guest')",ctx);assert(mail.pop()[2].includes(SITE+'?invite='));delete props.USE_NEW_SITE;
console.log('PASS: only listed calls, sessions required, sign-in codes work once and only in the browser that asked, old address and emails switch together.');
// ---- the page
(async()=>{
 const type={html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',webp:'image/webp',webmanifest:'application/manifest+json'};
 const srv=require('http').createServer((q,r)=>{let f=new URL(q.url,'http://x').pathname.slice(1)||'index.html';if(!fs.existsSync(f)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':type[f.split('.').pop()]||'text/plain'});r.end(fs.readFileSync(f));}).listen(0);
 const port=srv.address().port,base='http://localhost:'+port+'/';let down=false,calls=[];
 const browser=await chromium.launch({args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const make=async o=>{const c=await browser.newContext(o);
  await c.route(u=>!u.href.startsWith(base),async r=>{const u=new URL(r.request().url());
   if(u.href.startsWith(EXEC)){if(down)return r.abort();if(r.request().method()==='POST'){calls.push(JSON.parse(r.request().postData()).call);return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:ctx.doPost({postData:{contents:r.request().postData()}}).t});}return r.fulfill({contentType:'text/html; charset=utf-8',body:get(Object.fromEntries(u.searchParams)).replaceAll(SITE,base)});}
   if(u.host==='accounts.google.com')return r.fulfill({contentType:'text/html',body:'<a id=ok href="'+EXEC+'?code=x&state='+u.searchParams.get('state')+'">ok</a>'});
   return r.abort();});return c;};
 const checkVersion=async p=>{const v=p.locator('#appVersion');await v.waitFor();assert.equal(await v.textContent(),'v'+VERSION);assert(await v.evaluate(el=>{const r=el.getBoundingClientRect(),h=el.closest('header').getBoundingClientRect(),b=el.closest('header').querySelector(document.getElementById('homeImpact')?'.home-brand-label':'.brand h1').getBoundingClientRect();return r.right<=h.right&&h.right-r.right<=24&&r.top>=h.top&&r.top-h.top<=40&&r.left>=b.right&&document.documentElement.scrollWidth<=innerWidth;}),'version is at the top right without overlapping the title');};
 const checkHome=async(p,core)=>{
  await p.getByRole('heading',{name:'Gear lending library',exact:true}).waitFor();
  await p.locator('#homeImpact .home-impact-values').waitFor();
  assert.deepEqual(await p.locator('#homeImpact .home-impact-values strong').allTextContents(),['2','2','0','0'],'live public aggregates, not private gear');
  assert.equal(await p.locator('#homeSecondary').textContent(),core?'My equipment':'My reservations');
  assert(await p.locator('.top').evaluate(el=>/home-(hero|misty-lake|riverside-camp|sunset-camp|portage-gear|camp-kitchen|beach-camp)\.webp/.test(getComputedStyle(el).backgroundImage)),'one of the seven hero assets is used');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'homepage has no sideways scroll');
  assert.equal(await p.locator('.sectabs,.mobile-nav').count(),0,'home has no navigation tabs');
  assert(await p.locator('#homeTripForm').evaluate(form=>{
   const [a,b]=[...form.querySelectorAll('label')];
   const boxes=[a,b].map(l=>({label:l.querySelector('span').getBoundingClientRect(),input:l.querySelector('input').getBoundingClientRect()}));
   return boxes.every(({label,input})=>label.bottom+3<=input.top&&input.height>=48&&(innerWidth>760||input.height<=50)&&input.left>=0&&input.right<=innerWidth)
    &&(innerWidth<=330?boxes[0].input.bottom<boxes[1].label.top:boxes[0].input.right<boxes[1].input.left);
  }),'date fields have clear labels and separate boxes on phone and desktop');
  if(await p.evaluate(()=>innerWidth<=760))assert(await p.locator('#homeTripForm').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'all date controls visible without scrolling on phone');
  await p.getByLabel('Account menu').click();await p.getByRole('button',{name:'Sign out'}).waitFor();await p.keyboard.press('Escape');
  assert(!await p.locator('#homeAccount').evaluate(el=>el.open),'Escape closes the account menu');
 };
 const watch=p=>p.on('pageerror',e=>{console.error('PAGE ERROR',e);process.exitCode=1;});
 try{
 // phone, same page
 const phone=await make({viewport:{width:390,height:844},colorScheme:'light',isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604'});
 const p=await phone.newPage();watch(p);await p.goto(base);
 await p.getByText('Sign in with Google').waitFor();await checkVersion(p);if(shots)await p.screenshot({path:shots+'/signin.png'});
 await p.getByText('Install the app').click();await p.getByText('Add to Home Screen').waitFor();if(shots)await p.waitForTimeout(400),await p.screenshot({path:shots+'/install.png'});
 await p.locator('#dClose').click();
 await p.getByText('Sign in with Google').click();await p.locator('#ok').click();await p.getByText('Continue',{exact:true}).waitFor();if(shots)await p.screenshot({path:shots+'/continue.png'});await p.getByText('Continue',{exact:true}).click();
 await p.getByRole('heading',{name:'My activity',exact:true}).waitFor();await checkVersion(p);await checkHome(p,true);assert(!p.url().includes('login='),'code is gone from the address');
 // Appearance applies immediately without submitting a profile or changing the homepage photo.
 await p.getByRole('button',{name:'My profile',exact:true}).click();
 const mode=p.locator('#appearanceMode');await mode.waitFor();
 const currentMode=()=>p.locator('html').getAttribute('data-mode');
 await p.emulateMedia({colorScheme:'dark'});await p.waitForFunction(()=>document.documentElement.dataset.mode==='dark');
 await mode.selectOption('light');assert.equal(await currentMode(),'light');
 await p.emulateMedia({colorScheme:'dark'});assert.equal(await currentMode(),'light');
 await mode.selectOption('dark');assert.equal(await currentMode(),'dark');
 assert.equal(await p.locator('.appearance-panel').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(27, 29, 39)');
 assert.equal(await p.locator('#appearanceMode').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(27, 29, 39)');
 await p.reload();await p.locator('#homeImpact').waitFor();assert.equal(await currentMode(),'dark');
 await p.getByRole('button',{name:'My profile',exact:true}).click();await mode.selectOption('auto');
 await p.emulateMedia({colorScheme:'light'});await p.waitForFunction(()=>document.documentElement.dataset.mode==='light');
 await p.locator('.mobile-nav').getByText('Home',{exact:true}).click();
 if(shots)await p.waitForTimeout(300),await p.screenshot({path:shots+'/dashboard.png'});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');
 // v1.11: Add equipment offers the planner gear shed, in a large window that closes back to the panel.
 await p.locator('#homeDashboard').click();await p.getByRole('heading',{name:'My dashboard',exact:true}).waitFor();assert(!await p.locator('#homeImpact').count());assert(!await p.locator('.sectabs').isVisible());assert(await p.locator('.mobile-nav').isVisible());await p.locator('#mobileMore summary').click();await p.locator('#mobileMore').getByRole('button',{name:'Lending board',exact:true}).click();await p.getByRole('heading',{name:'Lending board',exact:true}).waitFor();await p.locator('.mobile-nav').getByText('Home',{exact:true}).click();await p.locator('#homeSecondary').click();await p.getByRole('button',{name:'Add equipment'}).first().click();
 const shedBtn=p.getByRole('button',{name:'Open Personal gear shed'});await shedBtn.waitFor();if(shots)await p.waitForTimeout(300),await p.screenshot({path:shots+'/add-gear.png'});
 await shedBtn.click();const sd=p.locator('dialog.shed-dialog');await sd.waitFor();assert.equal(await sd.locator('iframe').getAttribute('src'),'https://planner.splitrockoutdoors.ca/#/shed-pick');
 await p.evaluate(()=>window.postMessage({sroShed:'done',count:3},'*'));await p.waitForTimeout(200);assert(await sd.count(),'messages from anywhere but the planner are ignored');
 if(shots)await p.screenshot({path:shots+'/shed-window.png'});
 await sd.evaluate(d=>d.dispatchEvent(new Event('cancel',{cancelable:true})));await sd.waitFor({state:'detached'});assert(await p.locator('#drawer.on').count(),'the Add equipment panel stays open');
 // Create and edit a multi-category listing on the real phone UI, through the real server.
 const gf=p.locator('#drawerForm'),extras=gf.locator('.gear-category-extra');
 await gf.locator('[name=manufacturer]').fill('Acme');

 // Exercise the real crop dialog on a phone without writing any test pictures to Drive.
 const image=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=80;const g=c.getContext('2d');g.fillStyle='red';g.fillRect(0,0,60,80);g.fillStyle='blue';g.fillRect(60,0,60,80);return c.toDataURL('image/png').split(',')[1];});
 const payload={name:'test.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')};
 await p.locator('#devicePhoto').setInputFiles([payload,payload]);
 const crop=p.locator('dialog.photo-crop-dialog');await crop.waitFor();
 assert.equal(await crop.getByLabel('Crop shape').inputValue(),'4:3');
 assert(await crop.evaluate(el=>el.scrollWidth<=el.clientWidth),'crop controls fit the phone');
 await crop.getByLabel('Crop shape').selectOption('square');
 await crop.getByRole('button',{name:'Rotate 90°'}).click();
 await crop.getByRole('button',{name:'Use photo'}).click();
 await crop.waitFor();await crop.getByRole('button',{name:'Keep whole photo'}).click();
 await crop.waitFor({state:'detached'});
 assert.equal(await p.locator('#photoPreview .photo-entry').count(),2);
 assert.equal(await p.locator('#photoPreview img').first().evaluate(async im=>{await im.decode();return im.naturalWidth/im.naturalHeight;}),1);
 await p.getByRole('button',{name:'Set as cover',exact:true}).click();
 await p.locator('#photoPreview .photo-entry').first().getByRole('button',{name:'Crop / rotate'}).click();
 await crop.waitFor();await crop.getByRole('button',{name:'Cancel',exact:true}).click();await crop.waitFor({state:'detached'});
 assert.equal(await p.locator('#photoPreview .photo-entry').count(),2);
 while(await p.locator('#photoPreview .photo-entry').count())await p.locator('#photoPreview').getByRole('button',{name:'Remove',exact:true}).first().click();
 console.log('PASS: sequential photo cropping, default ratio, rotation, cover reorder, cancel preserves photo, and narrow mobile dialog.');
 await gf.locator('[name=product]').fill('Test throw bag');
 await gf.locator('[name=category]').selectOption('Paddling');
 await gf.locator('[name=access]').selectOption('Private');
 await extras.getByLabel('Safety',{exact:true}).check();
 await extras.getByLabel('Tools',{exact:true}).check();
 assert(!await extras.getByLabel('Paddling',{exact:true}).isVisible(),'primary is not selectable twice');
 assert(await extras.evaluate(el=>el.scrollWidth<=el.clientWidth),'category controls fit the phone');
 await p.locator('#dFoot button[type=submit]').click();
 await p.locator('#drawer').waitFor({state:'hidden'});
 const created=ctx.memory.Inventory.find(g=>g.product==='Test throw bag');
 assert(created,'listing saved');
 assert.equal(created.category,'Paddling');
 assert.deepEqual(JSON.parse(created.additionalCategories),['Safety','Tools']);
 const listing=p.locator('.catalog article.card').filter({hasText:'Test throw bag'});
 assert.equal(await listing.count(),1);
 assert.deepEqual(await listing.locator('.gear-category-pill').allTextContents(),['Paddling','Safety','Tools']);
 for(const category of ['Paddling','Safety','Tools']){
  await p.locator('#filter [name=category]').selectOption(category);
  await p.locator('#filter button[type=submit]').click();assert.equal(await listing.count(),1,'matches '+category+' exactly once');
 }
 await p.locator('#filter [name=category]').selectOption('Shelters');
 await p.locator('#filter button[type=submit]').click();assert.equal(await listing.count(),0,'unselected category excludes listing');
 await p.locator('#filter [name=category]').selectOption('Safety');
 await p.locator('#filter button[type=submit]').click();await listing.locator('button[data-act=gear]').click();
 await p.getByRole('button',{name:'Edit',exact:true}).click();
 assert(await extras.getByLabel('Safety',{exact:true}).isChecked());assert(await extras.getByLabel('Tools',{exact:true}).isChecked());
 await gf.locator('[name=category]').selectOption('Safety');
 assert(!await extras.getByLabel('Safety',{exact:true}).isVisible(),'changing primary excludes duplicate');
 await extras.getByLabel('Tools',{exact:true}).uncheck();await extras.getByLabel('Paddling',{exact:true}).check();
 await p.locator('#dFoot button[type=submit]').click();await p.locator('#drawer').waitFor({state:'hidden'});
 const edited=ctx.memory.Inventory.find(g=>g.id===created.id);
 assert.equal(edited.category,'Safety');assert.deepEqual(JSON.parse(edited.additionalCategories),['Paddling']);
 assert.deepEqual(await listing.locator('.gear-category-pill').allTextContents(),['Safety','Paddling']);
 console.log('PASS: multi-category add, edit, primary changes, display, filtering and narrow phone layout.');
 await p.goto(base);await p.getByRole('heading',{name:'My activity',exact:true}).waitFor();
 await p.locator('#homeTripForm input[name=start]').fill(''+new Date(Date.now()+2*86400000).toISOString().slice(0,10));await p.locator('#homeTripForm input[name=end]').fill(''+new Date(Date.now()+4*86400000).toISOString().slice(0,10));await p.locator('#homeTripForm button').click();assert(!await p.locator('#homeImpact').count(),'hero is only on the home page');await p.getByRole('button',{name:'Browse all gear',exact:true}).first().click();await p.getByText('Tent <b>').first().waitFor();await p.locator('img.gear-photo[src^="data:image"]').first().waitFor();if(shots)await p.screenshot({path:shots+'/catalogue.png'});
 // reload stays signed in, then offline
 await p.reload();await p.getByRole('heading',{name:'My activity',exact:true}).waitFor();
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForTimeout(500);
 srv.close();srv.closeAllConnections();down=true;await phone.setOffline(true);await p.reload();
 await p.getByText("You're offline.",{exact:false}).first().waitFor();await p.getByText('Community statistics are available online.').waitFor();if(shots)await p.waitForTimeout(300),await p.screenshot({path:shots+'/offline.png'});
 await p.locator('.home-hero-actions').getByRole('button',{name:'Browse all gear'}).click();await p.locator('img.gear-photo[src^="data:image"]').first().waitFor();
 await p.evaluate(()=>perform('profile',{}));assert((await p.locator('#toast').textContent()).includes("You're offline"));
 srv.listen(port);down=false;await phone.setOffline(false);await p.getByText("Saved copy from",{exact:false}).waitFor({state:'detached'});
 // sign out wipes the device
 await p.evaluate(()=>document.querySelector('[data-act=logout]').click());await p.getByText('Sign in with Google').waitFor();
 assert.deepEqual(await p.evaluate(async()=>[localStorage.getItem('sro-gear:session'),localStorage.getItem('sro-gear:copy'),await caches.has('gear-photos')]),[null,null,false]);
 console.log('PASS: phone sign-in, install steps, photos, stays signed in, opens offline with the saved copy, blocks changes offline, recovers, and sign-out clears the device.');
 // computer, same tab, guest account; board in a second tab
 who='guest';const desk=await make({viewport:{width:1280,height:800}}),d=await desk.newPage();watch(d);await d.goto(base+'?feedback=0');
 await d.getByText('Sign in with Google').click();await d.locator('#ok').click();await d.getByText('Continue',{exact:true}).click();assert.equal(desk.pages().length,1,'desktop sign-in stays in the same tab');
 await d.getByRole('heading',{name:'My activity',exact:true}).waitFor();await checkVersion(d);await checkHome(d,false);await d.getByRole('button',{name:'My profile',exact:true}).click();await d.locator('#appearanceMode').selectOption('dark');assert.equal(await d.locator('html').getAttribute('data-mode'),'dark');await d.locator('#appearanceMode').selectOption('auto');await d.locator('.sectabs').getByRole('button',{name:'Home',exact:true}).click();await d.waitForTimeout(500);
 if(shots)await d.screenshot({path:shots+'/desktop.png'});
 assert(!(await d.content()).includes('Secret stove'),'guest cannot see private gear');
 const bugs=await desk.newPage();watch(bugs);await bugs.goto(base+'?feedback=1');await bugs.getByText('restricted to active core members',{exact:false}).waitFor();
 // expired session goes back to sign-in with a message
 for(const k in cache)delete cache[k];await d.reload();await d.getByText('Sign-in expired').first().waitFor();await d.getByText('Sign in with Google').waitFor();
 // Chrome-style install offer
 await d.evaluate(()=>{const e=new Event('beforeinstallprompt');e.prompt=async()=>{window.asked=1};dispatchEvent(e);});await d.getByText('Install the app').click();assert.equal(await d.evaluate(()=>window.asked),1);
 console.log('PASS: computer same-tab sign-in works, guests see no private gear or board, second tab is already signed in, expired sessions ask again, browser install offer.');
 }finally{await browser.close();srv.close();srv.closeAllConnections();}
})().catch(e=>{console.error(e);process.exit(1)});
