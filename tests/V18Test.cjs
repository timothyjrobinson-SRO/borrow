process.chdir(require('path').join(__dirname,'..'));const read_=require('fs').readFileSync;require('fs').readFileSync=(f,e)=>read_(({'Scripts.html':'js/app.js','FeedbackUI.html':'js/feedback.js','AnalyticsUI.html':'js/analytics.js'})[f]||(/\.gs$/.test(f)?'apps-script/'+f:f),e);
/* Local v1.8 tests: photo changes, migration-independent analytics and authorization. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const cache=new Map(),ctx=vm.createContext({console,Date,Math,Set,Map,Number,Array,Object,String,Error,Utilities:{formatDate(d){return new Date(d).toISOString().slice(0,10)},getUuid(){return crypto.randomUUID()},computeDigest(_,v){return crypto.createHash('sha256').update(v).digest()},base64EncodeWebSafe(b){return b.toString('base64url')},DigestAlgorithm:{SHA_256:1}},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})}});
for(const f of ['Schema.gs','Code.gs','Auth.gs','Inventory.gs','Reservations.gs','Analytics.gs'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
const run=x=>vm.runInContext(x,ctx);
run(`var db={
 Inventory:[{id:'g',ownerId:'o',product:'Tent',manufacturer:'SRO',category:'Shelters',quantity:3,maintenanceQuantity:1,replacementCAD:100,access:'All',photoId:'one',photoId2:'two',photoId3:'three'},{id:'private',ownerId:'o',product:'Hidden',access:'Private',quantity:100,replacementCAD:999999}],
 Members:[{id:'o',name:'Owner Secret Name',role:'Core',status:'Active'},{id:'b',name:'Guest Secret Name',role:'Guest',status:'Active'}],
 Reservations:[{id:'r',gearId:'g',borrowerId:'b',status:'Returned',start:'2027-01-01',end:'2027-01-03',createdAt:'2026-12-20T12:00:00Z',approvedAt:'2026-12-21T12:00:00Z',actualCheckout:'2027-01-01T12:00:00Z',actualReturn:'2027-01-03T12:00:00Z',quantity:2,checkoutCondition:'Good',returnCondition:'Fair',maintenanceReturned:1},{id:'r2',gearId:'g',borrowerId:'o',status:'Returned',start:'2027-01-04',end:'2027-01-04',createdAt:'2027-01-02T12:00:00Z',approvedAt:'2027-01-02T13:00:00Z',actualCheckout:'2027-01-04T12:00:00Z',actualReturn:'2027-01-04T13:00:00Z',quantity:1}],
 'Loan History':[{reservationId:'r',gearId:'g',ownerId:'o',borrowerId:'b',checkoutAt:'2027-01-01T12:00:00Z',returnAt:'2027-01-03T12:00:00Z',quantity:2}],
 'Activity Log':[{recordId:'b',action:'Registered',timestamp:'2026-12-01T12:00:00Z'}],Strikes:[{reservationId:'r',timestamp:'2027-01-03T12:00:00Z'}]};
 all_=n=>db[n]||[];today_=()=> '2027-01-05';write_=(n,v)=>{let i=db[n].findIndex(x=>x.id===v.id);db[n][i]={...v};};assertSchema_=()=>{};member_=s=>db.Members.find(x=>x.id===s);lock_=f=>f();var deleted=[],created=0;createPhoto_=(id,d)=>'new'+(++created);trashPhoto_=id=>deleted.push(id);`);
const get=x=>JSON.parse(run('JSON.stringify('+x+')'));
const guest=get("analytics('b','community',{})");
assert.equal(guest.totals.loans,2);assert.equal(guest.totals.unitDays,7);assert.equal(guest.personal.loans,1);assert.equal(guest.personal.unitDays,6);assert.equal(guest.inventory.units,3);assert.equal(guest.community.joined,1);
for(const restricted of ['operations','options','owners','items'])assert(!Object.hasOwn(guest,restricted));
assert(!JSON.stringify(guest).includes('Secret Name'));assert(!JSON.stringify(guest).includes('Hidden'));
assert.throws(()=>run("analytics('b','core',{})"),/core membership/);
const core=get("analytics('o','core',{from:'2027-01-01',to:'2027-01-31'})");
assert.equal(core.operations.value,300);assert.equal(core.operations.requests,1);assert.equal(core.totals.loans,2);assert.equal(core.operations.onTime,2);assert.equal(core.operations.conditionChanged,1);
assert.equal(get("analytics('o','core',{borrower:'Guest'})").totals.loans,1);
assert.equal(get("analytics('b','community',{owner:'invalid',borrower:'Core'})").totals.loans,2);
assert.equal(get("analytics('o','community',{})").totals.loans,guest.totals.loans);
run("commitGearPhotos_({...db.Inventory[0]},{photos:[{slot:2},{slot:0},{data:'newbytes'}]})");
assert.equal(run("db.Inventory[0].photoId"),'three');assert.equal(run("db.Inventory[0].photoId2"),'one');assert.equal(run("db.Inventory[0].photoId3"),'new1');assert.deepEqual(get('deleted'),['two']);
assert.throws(()=>run("commitGearPhotos_({...db.Inventory[0]},{photos:[{slot:1},{slot:1}]})"),/existing photo/);
assert.throws(()=>run("commitGearPhotos_({...db.Inventory[0]},{photos:[{slot:0},{slot:1},{slot:2},{data:'x'}]})"),/Maximum/);
assert.throws(()=>run("securePhoto_(db.Members[1],'private',0)"),/Not permitted/);
run("var originalWrite=write_;write_=()=>{throw Error('write failure')};");
assert.throws(()=>run("commitGearPhotos_({...db.Inventory[0]},{photos:[{data:'x'}]})"),/write failure/);
assert.deepEqual(get('deleted'),['two','new2']);run('write_=originalWrite');
run("var key=secret_();storeAuth_('loginResult:',hash_(key),{session:'example',invite:''})");
assert.equal(get("loginPopupStatus(secret_())").pending,true);assert.equal(get("loginPopupStatus(key)").session,'example');assert.equal(get("loginPopupStatus(key)").pending,true);
console.log('PASS: shared aggregate and own statistics, no private data or guest access to core, date and role filtering, deduplicated loan history, quantity-days, photo reorder/replace/rollback/limit/authorization, one-use independent login polling secret.');
