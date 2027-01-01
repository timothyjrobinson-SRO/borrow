/** SRO Gear Lending Library pilot. Configure script properties using setup instructions. */
function doGet(e) {
  try {
    if(e?.parameter?.policy==='maps')return mapsPolicyPage_();
    if(/^drive_[a-f0-9]{64}$/.test(String(e?.parameter?.state||'')))return finishDrivePicker_(e.parameter);
    if(/^site_[a-f0-9]{64}$/.test(String(e?.parameter?.state||'')))return finishSitePage_(e.parameter);
    if(newSiteOn_()&&!e?.parameter?.code)return movedPage_(e?.parameter||{});
    const t=HtmlService.createTemplateFromFile('Index');
    t.feedbackRoute=e?.parameter?.feedback==='1'?true:e?.parameter?.feedback==='0'?false:null; t.appUrl=prop_('WEB_APP_URL'); t.initialSession=''; t.initialInvite=''; t.initialState=''; t.authError='';
    if(e?.parameter?.code || e?.parameter?.error){try{const a=finishOAuth_(e.parameter);t.initialSession=a.session;t.initialInvite=a.invite||'';t.initialState=/^[a-f0-9]{64}$/.test(String(e.parameter.state))?e.parameter.state:'';}catch(err){t.authError='Sign-in unsuccessful. Please start again.';console.error(err.message);}}
    else if(e?.parameter?.invite)t.initialInvite=(/^[a-f0-9]{64}$/.test(String(e.parameter.invite))?String(e.parameter.invite):'');
    return t.evaluate().setTitle('SRO Gear Lending Library').addMetaTag('viewport','width=device-width, initial-scale=1');
  } catch(err){return HtmlService.createHtmlOutput('Unable to open Gear Lending Library. Contact the administrator.');}
}
function include_(name){return HtmlService.createHtmlOutputFromFile(name).getContent();}
function prop_(key){return PropertiesService.getScriptProperties().getProperty(key)||'';}
function db_(){const id=prop_('SPREADSHEET_ID');if(!id)throw Error('Set SPREADSHEET_ID in Script properties.');return SpreadsheetApp.openById(id);}
function tab_(name){const s=db_().getSheetByName(name);if(!s)throw Error('Missing sheet: '+name);return s;}
function all_(name){const s=tab_(name),h=SCHEMA[name],n=s.getLastRow();if(n<6)return [];return s.getRange(6,2,n-5,h.length).getValues().map(r=>Object.fromEntries(h.map((k,i)=>[k,['start','end','extensionEnd','rescheduleStart','rescheduleEnd'].includes(k)&&r[i] instanceof Date?Utilities.formatDate(r[i],'America/Toronto','yyyy-MM-dd'):r[i] instanceof Date?r[i].toISOString():r[i]]))).filter(r=>String(r[h[0]])!=='');}
function write_(name, obj) {
  const s = tab_(name);
  const h = SCHEMA[name];
  const key = h[0];
  const rows = all_(name);
  const i = rows.findIndex(
    x => String(x[key]) === String(obj[key])
  );
  let row = s.getLastRow() + 1;
  if (i >= 0) {
    const ids = s.getRange(
      6, 2, Math.max(s.getLastRow() - 5, 1), 1
    ).getValues();
    row = 6 + ids.findIndex(
      x => String(x[0]) === String(obj[key])
    );
  }
  row = Math.max(6, row);
  if (row > s.getMaxRows()) {
    s.insertRowsAfter(s.getMaxRows(), 1);
  }
  // Preserve agreement version identifiers as text.
  const versionField =
    name === 'Members' ? 'agreementVersion' :
    name === 'Agreement History' ? 'version' :
    name === 'Acceptances' ? 'version' :
    name === 'Settings' && obj.key === 'agreementVersion'
      ? 'value' : '';
  if(name==='Members')s.getRange(row,h.indexOf('googleSub')+2).setNumberFormat('@');
  for(const k of ['start','end','extensionEnd','rescheduleStart','rescheduleEnd','pickupPin','returnPin'])if(h.includes(k))s.getRange(row,h.indexOf(k)+2).setNumberFormat('@');
  if (versionField) {
    const col = h.indexOf(versionField) + 2;
    s.getRange(row, col).setNumberFormat('@');
  }
  s.getRange(row, 2, 1, h.length).setValues(
    [h.map(k => literal_(obj[k]))]
  );
  return obj;
}
function literal_(v){if(v===undefined||v===null)return '';if(typeof v==='string'&&/^[=+\-@]/.test(v))return "'"+v;return v;}
function find_(name,id){const k=SCHEMA[name][0],r=all_(name).find(x=>String(x[k])===String(id));if(!r)throw Error('Record not found.');return r;}
function id_(){return Utilities.getUuid();}
function now_(){return new Date().toISOString();}
function lock_(fn){const l=LockService.getScriptLock();l.waitLock(30000);try{return fn();}finally{l.releaseLock();}}
function assert_(x,msg){if(!x)throw Error(msg);}
function settings_(){return Object.assign({},DEFAULTS,Object.fromEntries(all_('Settings').map(r=>[r.key,r.value])));}
function log_(actor,action,recordId,detail=''){write_('Activity Log',{id:id_(),timestamp:now_(),actorId:actor.id||actor,action,recordId,detail:String(detail).slice(0,1000)});}
function core_(m){return ['Admin','Core'].includes(m.role)&&m.status==='Active';}
function effectiveStatus_(m){return m.status==='Suspended'&&m.suspendedUntil&&new Date(m.suspendedUntil)<=new Date()?'Active':m.status;}
function eligible_(m){return effectiveStatus_(m)==='Active'&&String(m.agreementVersion)===String(settings_().agreementVersion);}
function owner_(m,g){assert_(core_(m)&&g.ownerId===m.id,'Only the equipment owner may do this.');}
function email_(m){return String(m.email||'').trim().toLowerCase();}
function setupLibrary_(){
 const ss=db_();Object.keys(SCHEMA).forEach(name=>{let s=ss.getSheetByName(name);if(!s){s=ss.insertSheet(name);s.getRange(2,2).setValue(name);s.getRange(5,2,1,SCHEMA[name].length).setValues([SCHEMA[name]]);s.setFrozenRows(5);}else{const h=s.getRange(5,2,1,SCHEMA[name].length).getValues()[0];assert_(h.join('|')===SCHEMA[name].join('|'),'Header mismatch: '+name);}});
 if(!all_('Settings').length)Object.entries(DEFAULTS).forEach(([key,value])=>write_('Settings',{key,value}));
 if(!all_('Categories').length)CATEGORY_DEFAULTS.forEach(x=>write_('Categories',x));
 if(!all_('Agreement History').length)write_('Agreement History',{version:'1.0',text:AGREEMENT_1,publishedAt:now_()});
 assert_(prop_('ADMIN_EMAIL')&&prop_('ADMIN_SETUP_CODE'),'Set ADMIN_EMAIL and ADMIN_SETUP_CODE before running setup.');
 write_('Settings',{key:'schemaVersion',value:SCHEMA_VERSION,description:'Gear Lending Library database schema'});
 console.log('Schema verified. Set OAuth credentials, deploy, then sign in with the administrator account and setup code.');
}
function installReminders_(){ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='runReminders_').forEach(t=>ScriptApp.deleteTrigger(t));ScriptApp.newTrigger('runReminders_').timeBased().everyHours(1).create();}
function runReminders_(){return lock_(()=>{assertSchema_();return reminders_();});}


/** Existing schema 17 -> 18. Run once from the editor, not from the web app. */
function schemaVersion_(){return Number(all_('Settings').find(r=>r.key==='schemaVersion')?.value||0);}
// v1.11: a schema-18 Sheet gets its new column by itself on the first request (migrateToV19Steps_ only adds an empty column, and is safe to repeat).
function assertSchema_(){if(schemaVersion_()===18&&SCHEMA_VERSION===19)migrateToV19Steps_();assert_(schemaVersion_()===SCHEMA_VERSION,'Gear Lending Library database needs a migration (now schema '+SCHEMA_VERSION+'). Contact the administrator.');}
function migrateToV18_(){return lock_(()=>{
 const ss=db_(),version=schemaVersion_(),SCHEMA=schemaWithout_(mergeColumnSets_(mergeColumnSets_(mergeColumnSets_(V19_COLUMNS,V20_COLUMNS),V21_COLUMNS),mergeColumnSets_(V22_COLUMNS,V23_COLUMNS)));
 assert_([17,18].includes(version),'Expected schema 17 or 18. Stop and check your backup.');
 for(const [name,h] of Object.entries(SCHEMA)){
  const sh=ss.getSheetByName(name);assert_(sh,'Missing sheet: '+name);
  const original=h.length-(V18_COLUMNS[name]?.length||0),count=Math.min(h.length,sh.getMaxColumns()-1);
  assert_(count>=original,'Missing original columns: '+name);
  const headers=sh.getRange(5,2,1,count).getValues()[0];
  assert_(h.slice(0,original).every((v,i)=>v===headers[i]),'Original header mismatch: '+name);
  const n=Math.max(0,sh.getLastRow()-5);
  for(let i=original;i<h.length;i++){
   assert_(!headers[i]||headers[i]===h[i],'Unexpected new header: '+h[i]);
   if(!headers[i]&&i<count&&n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}
  }
 }
 const sh=ss.getSheetByName('Inventory'),h=SCHEMA.Inventory,need=h.length+1-sh.getMaxColumns();
 if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);
 for(let i=h.length-2;i<h.length;i++)sh.getRange(5,i+2).setValue(h[i]);
 SpreadsheetApp.flush();
 write_('Settings',{key:'schemaVersion',value:18,description:'Gear Lending Library database schema'});
 SpreadsheetApp.flush();console.log('SUCCESS: schema 18; existing photos remain covers.');return 'SUCCESS: schema version 18';
});}

/** The one to pick in the editor's function list (names ending in _ don't show there). Runs migrateToV19_ below. */
function runMigrationV19(){return migrateToV19_();}
/** Existing schema 18 -> 19: adds Inventory.plannerLink at the end. Happens by itself on the first request (see assertSchema_); can also be run from the editor. Safe to run again. */
function migrateToV19_(){return lock_(migrateToV19Steps_);}
function migrateToV19Steps_(){
 const ss=db_(),version=schemaVersion_();
 assert_([18,19].includes(version),'Expected schema 18 or 19. Stop and check your backup.');
 const sh=ss.getSheetByName('Inventory');assert_(sh,'Missing sheet: Inventory');
 const h=schemaWithout_(mergeColumnSets_(mergeColumnSets_(V20_COLUMNS,V21_COLUMNS),mergeColumnSets_(V22_COLUMNS,V23_COLUMNS))).Inventory,original=h.length-V19_COLUMNS.Inventory.length,count=Math.min(h.length,sh.getMaxColumns()-1);
 assert_(count>=original,'Missing original columns: Inventory');
 const headers=sh.getRange(5,2,1,count).getValues()[0];
 assert_(h.slice(0,original).every((v,i)=>v===headers[i]),'Original header mismatch: Inventory');
 const n=Math.max(0,sh.getLastRow()-5);
 for(let i=original;i<h.length;i++){
  assert_(!headers[i]||headers[i]===h[i],'Unexpected new header: '+h[i]);
  if(!headers[i]&&i<count&&n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}
 }
 const need=h.length+1-sh.getMaxColumns();if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);
 for(let i=original;i<h.length;i++)sh.getRange(5,i+2).setValue(h[i]);
 SpreadsheetApp.flush();
 write_('Settings',{key:'schemaVersion',value:19,description:'Gear Lending Library database schema'});
 SpreadsheetApp.flush();console.log('SUCCESS: schema 19; Inventory has plannerLink.');return 'SUCCESS: schema version 19';
}

function mergeColumnSets_(a,b){const out={};for(const key of new Set([...Object.keys(a),...Object.keys(b)]))out[key]=[...(a[key]||[]),...(b[key]||[])];return out;}
/** Run from editor after a backup, before deploying v20. Validates every header and target before writing anything. */
function runMigrationV20(){return lock_(()=>{
 const version=schemaVersion_();assert_([19,20].includes(version),'Expected schema 19 or 20. Stop and check your backup.');
 const ss=db_(),SCHEMA=schemaWithout_(mergeColumnSets_(V21_COLUMNS,mergeColumnSets_(V22_COLUMNS,V23_COLUMNS)));
 for(const [name,h] of Object.entries(SCHEMA)){
  const sh=ss.getSheetByName(name),old=h.length-(V20_COLUMNS[name]?.length||0);assert_(sh,'Missing sheet: '+name);
  const count=Math.min(h.length,sh.getMaxColumns()-1);assert_(count>=old,'Missing original columns: '+name);
  const headers=sh.getRange(5,2,1,count).getValues()[0];assert_(h.slice(0,old).every((v,i)=>v===headers[i]),'Original header mismatch: '+name);
  const n=Math.max(0,sh.getLastRow()-5);
  for(let i=old;i<h.length;i++){
   assert_((version===20?headers[i]===h[i]:!headers[i]||headers[i]===h[i]),'Unexpected new header: '+h[i]);
   if(!headers[i]&&i<count&&n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}
  }
 }
 if(version===20)return 'SUCCESS: schema version 20';
 for(const [name,extra] of Object.entries(V20_COLUMNS)){const sh=ss.getSheetByName(name),h=SCHEMA[name],need=h.length+1-sh.getMaxColumns();
  if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);for(let i=h.length-extra.length;i<h.length;i++)sh.getRange(5,i+2).setValue(h[i]);}
 SpreadsheetApp.flush();write_('Settings',{key:'schemaVersion',value:20,description:'Gear Lending Library database schema'});SpreadsheetApp.flush();
 console.log('SUCCESS: schema 20; existing gear defaults to owner custody.');return 'SUCCESS: schema version 20';
});}

/** Append a single library-only category column. Run after backing up the Sheet, before deploying. */
function runMigrationV21(){return lock_(()=>{
 const version=schemaVersion_();assert_([20,21].includes(version),'Expected schema 20 or 21. Stop and check your backup.');
 const ss=db_(),SCHEMA=schemaWithout_(mergeColumnSets_(V22_COLUMNS,V23_COLUMNS));
 for(const [name,h] of Object.entries(SCHEMA)){
  const sh=ss.getSheetByName(name),old=h.length-(V21_COLUMNS[name]?.length||0);assert_(sh,'Missing sheet: '+name);
  const count=Math.min(h.length,sh.getMaxColumns()-1);assert_(count>=old,'Missing original columns: '+name);
  const headers=sh.getRange(5,2,1,count).getValues()[0];assert_(h.slice(0,old).every((v,i)=>v===headers[i]),'Original header mismatch: '+name);
  const n=Math.max(0,sh.getLastRow()-5);
  for(let i=old;i<h.length;i++){
   assert_((version===21?headers[i]===h[i]:!headers[i]||headers[i]===h[i]),'Unexpected new header: '+h[i]);
   if(!headers[i]&&i<count){assert_(!sh.getRange(5,i+2).getFormulas()[0][0],'New column would overwrite header formula: '+h[i]);if(n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}}
  }
 }
 if(version===21)return 'SUCCESS: schema version 21';
 const sh=ss.getSheetByName('Inventory'),h=SCHEMA.Inventory,need=h.length+1-sh.getMaxColumns();
 if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);
 sh.getRange(5,h.length+1).setValue('additionalCategories');
 SpreadsheetApp.flush();write_('Settings',{key:'schemaVersion',value:21,description:'Gear Lending Library database schema'});SpreadsheetApp.flush();
 console.log('SUCCESS: schema 21; existing categories and planner links preserved.');return 'SUCCESS: schema version 21';
});}

/** Append reservation cancellation tracking columns. Run after backing up the Sheet, before deploying. */
function runMigrationV22(){return lock_(()=>{
 const version=schemaVersion_();assert_([21,22].includes(version),'Expected schema 21 or 22. Stop and check your backup.');
 const ss=db_(),SCHEMA=schemaWithout_(V23_COLUMNS);
 for(const [name,h] of Object.entries(SCHEMA)){
  const sh=ss.getSheetByName(name),old=h.length-(V22_COLUMNS[name]?.length||0);assert_(sh,'Missing sheet: '+name);
  const count=Math.min(h.length,sh.getMaxColumns()-1);assert_(count>=old,'Missing original columns: '+name);
  const headers=sh.getRange(5,2,1,count).getValues()[0];assert_(h.slice(0,old).every((v,i)=>v===headers[i]),'Original header mismatch: '+name);
  const n=Math.max(0,sh.getLastRow()-5);
  for(let i=old;i<h.length;i++){
   assert_((version===22?headers[i]===h[i]:!headers[i]||headers[i]===h[i]),'Unexpected new header: '+h[i]);
   if(!headers[i]&&i<count){assert_(!sh.getRange(5,i+2).getFormulas()[0][0],'New column would overwrite header formula: '+h[i]);if(n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}}
  }
 }
 if(version===22)return 'SUCCESS: schema version 22';
 const sh=ss.getSheetByName('Reservations'),h=SCHEMA.Reservations,need=h.length+1-sh.getMaxColumns();
 if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);
 for(let i=h.length-V22_COLUMNS.Reservations.length;i<h.length;i++)sh.getRange(5,i+2).setValue(h[i]);
 SpreadsheetApp.flush();write_('Settings',{key:'schemaVersion',value:22,description:'Gear Lending Library database schema'});SpreadsheetApp.flush();
 console.log('SUCCESS: schema 22; existing reservations preserved.');return 'SUCCESS: schema version 22';
});}

/** Append reservation reschedule tracking columns. Run after backing up the Sheet, before deploying. */
function runMigrationV23(){return lock_(()=>{
 const version=schemaVersion_();assert_([22,23].includes(version),'Expected schema 22 or 23. Stop and check your backup.');
 const ss=db_();
 for(const [name,h] of Object.entries(SCHEMA)){
  const sh=ss.getSheetByName(name),old=h.length-(V23_COLUMNS[name]?.length||0);assert_(sh,'Missing sheet: '+name);
  const count=Math.min(h.length,sh.getMaxColumns()-1);assert_(count>=old,'Missing original columns: '+name);
  const headers=sh.getRange(5,2,1,count).getValues()[0];assert_(h.slice(0,old).every((v,i)=>v===headers[i]),'Original header mismatch: '+name);
  const n=Math.max(0,sh.getLastRow()-5);
  for(let i=old;i<h.length;i++){
   assert_((version===23?headers[i]===h[i]:!headers[i]||headers[i]===h[i]),'Unexpected new header: '+h[i]);
   if(!headers[i]&&i<count){assert_(!sh.getRange(5,i+2).getFormulas()[0][0],'New column would overwrite header formula: '+h[i]);if(n){const r=sh.getRange(6,i+2,n,1);assert_(r.getValues().every(x=>x[0]==='')&&r.getFormulas().every(x=>!x[0]),'New column would overwrite data: '+h[i]);}}
  }
 }
 if(version===23)return 'SUCCESS: schema version 23';
 const sh=ss.getSheetByName('Reservations'),h=SCHEMA.Reservations,need=h.length+1-sh.getMaxColumns();
 if(need>0)sh.insertColumnsAfter(sh.getMaxColumns(),need);
 for(let i=h.length-V23_COLUMNS.Reservations.length;i<h.length;i++)sh.getRange(5,i+2).setValue(h[i]);
 SpreadsheetApp.flush();write_('Settings',{key:'schemaVersion',value:23,description:'Gear Lending Library database schema'});SpreadsheetApp.flush();
 console.log('SUCCESS: schema 23; existing reservations preserved.');return 'SUCCESS: schema version 23';
});}
