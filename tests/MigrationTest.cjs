process.chdir(require('path').join(__dirname,'..'));const read_=require('fs').readFileSync;require('fs').readFileSync=(f,e)=>read_(({'Scripts.html':'js/app.js','FeedbackUI.html':'js/feedback.js','AnalyticsUI.html':'js/analytics.js'})[f]||(/\.gs$/.test(f)?'apps-script/'+f:f),e);
/* Local migration simulation: node MigrationTest.cjs. No Google connection. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Sheet{
 constructor(name,cols){this.name=name;this.cols=cols;this.rows=Array.from({length:100},()=>Array(cols).fill(''));this.formulas={};this.writes=0;}
 getName(){return this.name}getMaxColumns(){return this.cols}getMaxRows(){return this.rows.length}
 getLastRow(){for(let i=this.rows.length-1;i>=0;i--)if(this.rows[i].some(v=>v!==''))return i+1;return 0;}
 insertColumnsAfter(col,n){assert.equal(col,this.cols);this.cols+=n;for(const row of this.rows)row.push(...Array(n).fill(''));}
 insertRowsAfter(row,n){for(let i=0;i<n;i++)this.rows.push(Array(this.cols).fill(''))}
 getRange(r,c,n=1,m=1){const self=this;assert(r>=1&&c>=1&&r+n-1<=self.rows.length&&c+m-1<=self.cols);
  return {getValues(){return self.rows.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+m))},getFormulas(){return Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>self.formulas[(r+i)+','+(c+j)]||''))},setValues(values){assert.equal(values.length,n);for(let i=0;i<n;i++){assert.equal(values[i].length,m);for(let j=0;j<m;j++){self.rows[r-1+i][c-1+j]=values[i][j];delete self.formulas[(r+i)+','+(c+j)];self.writes++}}return this},setValue(v){return this.setValues([[v]])},setNumberFormat(){return this}};
 }
}
const sheets={};const ss={getSheetByName:n=>sheets[n]||null};
const ctx=vm.createContext({console,Date,Math,Number,Array,Object,String,Error,SpreadsheetApp:{openById:()=>ss,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'id'})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})}});
for(const f of ['Schema.gs','Code.gs'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
const run=x=>vm.runInContext(x,ctx),schema=JSON.parse(run('JSON.stringify(schemaWithout_(mergeColumnSets_(mergeColumnSets_(mergeColumnSets_(V19_COLUMNS,V20_COLUMNS),V21_COLUMNS),mergeColumnSets_(V22_COLUMNS,V23_COLUMNS))))')),extra=JSON.parse(run('JSON.stringify(V18_COLUMNS)'));

const originals={};
for(const [name,h] of Object.entries(schema)){
 const original=h.slice(0,h.length-(extra[name]?.length||0)),sh=new Sheet(name,original.length+1);
 sheets[name]=sh;sh.getRange(5,2,1,original.length).setValues([original]);originals[name]=original;
}
function add(name,row,data){const h=originals[name];sheets[name].getRange(row,2,1,h.length).setValues([h.map(k=>data[k]??'')]);}
add('Inventory',6,{id:'G',ownerId:'O',product:'Barrel',quantity:6,maintenanceQuantity:1,photoId:'PHOTO',status:'Available'});
add('Reservations',6,{id:'R',gearId:'G',status:'Approved',borrowerId:'B',quantity:2,start:'2027-01-01',end:'2027-01-04',pickupAt:'2027-01-01T15:00:00Z',pickupLocation:'My house',returnAt:'2027-01-04T19:00:00Z',returnLocation:'Park',returnNotes:'Meet at gate'});
add('Reservations',7,{id:'H',gearId:'G',status:'Returned',borrowerId:'B',quantity:1,returnAt:'2026-12-10T15:00:00Z',returnNotes:'Condition notes'});
add('Settings',6,{key:'agreementVersion',value:'1.0'});add('Settings',7,{key:'schemaVersion',value:17});
const before=JSON.stringify(Object.fromEntries(Object.entries(sheets).map(([n,sh])=>[n,sh.rows.slice(0,8).map(r=>r.slice(0,sh.cols))])));
assert.throws(()=>run('assertSchema_()'),/migration/);
sheets['Loan History'].rows[4][2]='BAD';
let writes=Object.values(sheets).reduce((n,s)=>n+s.writes,0);
assert.throws(()=>run('migrateToV18_()'),/Original header mismatch/);assert.equal(Object.values(sheets).reduce((n,s)=>n+s.writes,0),writes);
sheets['Loan History'].rows[4][2]=schema['Loan History'][1];
const sh=sheets.Inventory;sh.insertColumnsAfter(sh.cols,1);sh.rows[5][sh.cols-1]='Unrelated data';
assert.throws(()=>run('migrateToV18_()'),/overwrite data/);sh.rows[5][sh.cols-1]='';
assert.equal(run('migrateToV18_()'),'SUCCESS: schema version 18');assert.equal(run('schemaVersion_()'),18);
run('migrateToV19_()');assert.equal(run('schemaVersion_()'),19);assert.equal(run('migrateToV19_()'),'SUCCESS: schema version 19');assert.equal(run('runMigrationV20()'),'SUCCESS: schema version 20');assert.equal(run('runMigrationV20()'),'SUCCESS: schema version 20');assert.equal(run('schemaVersion_()'),20);
// A populated target must be refused without overwriting the original sheet.
sh.insertColumnsAfter(sh.cols,1);sh.rows[5][sh.cols-1]='Unrelated category data';
assert.throws(()=>run('runMigrationV21()'),/overwrite data/);assert.equal(run('schemaVersion_()'),20);sh.rows[5][sh.cols-1]='';
assert.equal(run('runMigrationV21()'),'SUCCESS: schema version 21');assert.equal(run('runMigrationV21()'),'SUCCESS: schema version 21');
const res=sheets.Reservations;res.insertColumnsAfter(res.cols,1);res.rows[5][res.cols-1]='unrelated';
assert.throws(()=>run('runMigrationV22()'),/overwrite data/);assert.equal(run('schemaVersion_()'),21);res.rows[5][res.cols-1]='';
res.formulas['6,'+res.cols]='=""';assert.throws(()=>run('runMigrationV22()'),/overwrite data/);delete res.formulas['6,'+res.cols];
assert.equal(run('runMigrationV22()'),'SUCCESS: schema version 22');
res.insertColumnsAfter(res.cols,1);res.rows[5][res.cols-1]='unrelated';
assert.throws(()=>run('runMigrationV23()'),/overwrite data/);assert.equal(run('schemaVersion_()'),22);res.rows[5][res.cols-1]='';
res.formulas['6,'+res.cols]='=""';assert.throws(()=>run('runMigrationV23()'),/overwrite data/);delete res.formulas['6,'+res.cols];
assert.equal(run('runMigrationV23()'),'SUCCESS: schema version 23');assert.equal(run("find_('Reservations','R').rescheduleStatus"),'');assert.equal(run("find_('Reservations','R').cancellationStatus"),'');
assert.equal(run("find_('Inventory','G').plannerLink"),'');assert.equal(run("find_('Inventory','G').additionalCategories"),'');
assert.equal(run("find_('Inventory','G').quantity"),6);
assert.equal(run("find_('Inventory','G').photoId"),'PHOTO');
assert.equal(run("find_('Reservations','R').quantity"),2);
assert.equal(run("find_('Reservations','R').returnLocation"),'Park');
assert.equal(run("find_('Reservations','R').returnHandoverNotes"),'');
assert.equal(run("find_('Reservations','R').extensionStatus"),'');
assert.equal(run("find_('Reservations','H').returnHandoverNotes"),'');
assert.equal(run("settings_().agreementVersion"),'1.0');
const initial=JSON.parse(before);
for(const [name,rows] of Object.entries(initial))for(let i=0;i<rows.length;i++){if(name==='Settings'&&i===6)continue;assert.deepEqual(sheets[name].rows[i].slice(0,rows[i].length),rows[i],name+' row '+i);}
run("write_('Reservations',{...find_('Reservations','R'),returnHandoverNotes:'New instructions',extensionEnd:'2027-01-06',extensionStatus:'Pending'})");run("write_('Inventory',{...find_('Inventory','G'),photoId2:'SECOND',photoId3:'THIRD'})");
run("write_('Inventory',{...find_('Inventory','G'),plannerLink:'p1/i1'})");assert.equal(run("find_('Inventory','G').plannerLink"),'p1/i1');assert.equal(run("find_('Reservations','R').returnHandoverNotes"),'New instructions');assert.equal(run("find_('Reservations','R').extensionStatus"),'Pending');
assert.equal(run("find_('Inventory','G').photoId2"),'SECOND');assert.equal(run("find_('Inventory','G').photoId3"),'THIRD');assert.equal(run('runMigrationV23()'),'SUCCESS: schema version 23');assert.equal(run('schemaVersion_()'),23);assert.equal(run("find_('Inventory','G').plannerLink"),'p1/i1');assert.equal(run("find_('Inventory','G').custodyJson"),'');run("write_('Inventory',{...find_('Inventory','G'),category:'Paddling',additionalCategories:'[\"Safety\"]'})");assert.equal(run('runMigrationV23()'),'SUCCESS: schema version 23');assert.equal(run("find_('Inventory','G').additionalCategories"),'[\"Safety\"]');console.log('PASS: append-only migration through schema 23; existing records, planner links, photos and categories preserved.');
