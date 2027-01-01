process.chdir(require('path').join(__dirname,'..'));
/* Local tests for the planner gear shed link (Planner.gs): node tests/PlannerTest.cjs. No Google account required. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const cache=new Map(),props={PLANNER_SECRET:'test-secret'};
const ctx=vm.createContext({console,Date,Math,Set,Map,JSON,Number,Array,Object,String,Error,
 Utilities:{formatDate(d){return new Date(d).toISOString().slice(0,10)},getUuid(){return crypto.randomUUID()},computeDigest(_,v){return crypto.createHash('sha256').update(v).digest()},base64EncodeWebSafe(b){return Buffer.from(b).toString('base64url')},base64Encode(b){return Buffer.from(b).toString('base64')},computeHmacSha256Signature(v,k){return crypto.createHmac('sha256',k).update(v).digest()},DigestAlgorithm:{SHA_256:1}},
 CacheService:{getScriptCache:()=>({get:k=>cache.get(k)??null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null})}});
for(const f of ['Schema.gs','Code.gs','Auth.gs','Inventory.gs','Reservations.gs','Planner.gs'])vm.runInContext(fs.readFileSync('apps-script/'+f,'utf8'),ctx);
const run=x=>vm.runInContext(x,ctx),get=x=>JSON.parse(run('JSON.stringify('+x+')'));
run(`var db={Inventory:[{id:'other',ownerId:'x',product:'Stove',manufacturer:'MSR',category:'Camp kitchen',condition:'Good',access:'Core',quantity:1,plannerLink:'prof9/i9'}],
 Members:[{id:'o',email:'Tim@Example.com',name:'Tim',role:'Core',status:'Active',agreementVersion:'1.0'},{id:'x',email:'bill@example.com',role:'Core',status:'Active',agreementVersion:'1.0'},{id:'g',email:'guest@example.com',role:'Guest',status:'Active',agreementVersion:'1.0'}],
 Categories:[{name:'Shelters'},{name:'Other'},{name:'Safety'},{name:'Paddling'}],'Handover Centres':[{memberId:'o',centre:'Toronto'}],Reservations:[],Blackouts:[],'Activity Log':[]};
 all_=n=>db[n]||[];today_=()=>'2027-01-05';assertSchema_=()=>{};lock_=f=>f();settings_=()=>({agreementVersion:'1.0'});
 write_=(n,v)=>{const i=db[n].findIndex(x=>x.id===v.id);if(i<0)db[n].push({...v});else db[n][i]={...v};};log_=()=>{};
 var made=0;createPhoto_=()=>'photo'+(++made);trashPhoto_=()=>{};`);
function req(o,{secret='test-secret',ts=Date.now()}={}){const body=JSON.stringify(o);return {ts:String(ts),body,sig:crypto.createHmac('sha256',secret).update(ts+'.'+body).digest('base64')};}
const call=r=>get('plannerSync_('+JSON.stringify(r)+')');
const fields={manufacturer:'MSR',product:'Hubba Hubba tent',category:'Shelters',size:'2P',description:'Two-person tent',condition:'Good',access:'Core',replacementCAD:'650',storage:'Garage',components:'Fly',instructions:'Dry it',notes:'Private',quantity:'1'};
// Create: owned by the member with that email (any case), with the link and photos.
const c=call(req({op:'create',email:'tim@example.com',link:'prof1/i1',fields,photos:['data:image/jpeg;base64,AAAA']}));
assert.equal(get(`db.Inventory.find(g=>g.id==='${c.gearId}').ownerId`),'o');assert.equal(c.item.link,'prof1/i1');assert.equal(c.item.product,'Hubba Hubba tent');assert.equal(c.item.photoKey,'photo1,,');
// Repeating a create returns the same item instead of a second one.
assert.equal(call(req({op:'create',email:'tim@example.com',link:'prof1/i1',fields})).gearId,c.gearId);assert.equal(get('db.Inventory.length'),2);
// Unknown categories fall back to Other; bad access/condition to safe values.
const c2=call(req({op:'create',email:'tim@example.com',link:'prof1/i2',fields:{...fields,product:'Hammock',category:'Hammocks',access:'Everyone',condition:'Shiny'}}));
assert.equal(c2.item.category,'Other');assert.equal(c2.item.access,'Core');assert.equal(c2.item.condition,'Good');
// Library-only categories: one listing, one primary, validated and deduplicated extras.
const local=(p)=>get('saveGear_(db.Members[0],'+JSON.stringify({...fields,id:c.gearId,...p})+')');
local({additionalCategories:['Safety','Paddling','Safety','Shelters']});
assert.deepEqual(get(`gearCategories_(find_('Inventory','${c.gearId}'))`),['Shelters','Safety','Paddling']);
assert.throws(()=>local({additionalCategories:['Not a category']}),/valid additional/);
assert.throws(()=>local({additionalCategories:'Safety'}),/valid additional/);
assert.equal(get('db.Inventory.length'),3);
// Update: fields change, photos kept unless sent.
const u=call(req({op:'update',email:'tim@example.com',link:'prof1/i1',gearId:c.gearId,fields:{...fields,description:'Tent with footprint',quantity:'2'}}));
assert.equal(u.item.description,'Tent with footprint');assert.equal(u.item.quantity,'2');assert.equal(u.item.photoKey,'photo1,,');
assert.deepEqual(get(`gearCategories_(find_('Inventory','${c.gearId}'))`),['Shelters','Safety','Paddling'],'older planner updates preserve local categories');
assert.equal(u.item.category,'Shelters');assert(!('additionalCategories' in u.item),'planner wire format unchanged');
local({quantity:'2',additionalCategories:[]});assert.deepEqual(get(`gearCategories_(find_('Inventory','${c.gearId}'))`),['Shelters']);
local({quantity:'2',additionalCategories:['Safety','Paddling']});
const changed=call(req({op:'update',email:'tim@example.com',link:'prof1/i1',gearId:c.gearId,fields:{...fields,category:'Safety',quantity:'2'}}));
assert.equal(changed.item.category,'Safety');assert.deepEqual(get(`gearCategories_(find_('Inventory','${c.gearId}'))`),['Safety','Paddling']);

// Someone else's item, or a different link, is refused.
assert.throws(()=>call(req({op:'update',email:'tim@example.com',link:'prof9/i9',gearId:'other',fields})),/Not permitted/);
assert.throws(()=>call(req({op:'update',email:'tim@example.com',link:'prof1/i2',gearId:c.gearId,fields})),/Not permitted/);
// Guests can't list gear (saveGear_'s own rule); strangers aren't members.
assert.throws(()=>call(req({op:'create',email:'guest@example.com',link:'prof2/i1',fields})),/Core membership/);
assert.throws(()=>call(req({op:'create',email:'nobody@example.com',link:'prof3/i1',fields})),/not a library member/);
// Signature, age and replay.
assert.throws(()=>call(req({op:'create',email:'tim@example.com',link:'prof1/i3',fields},{secret:'wrong'})),/Not permitted/);
assert.throws(()=>call(req({op:'create',email:'tim@example.com',link:'prof1/i3',fields},{ts:Date.now()-600000})),/expired/);
const once=req({op:'create',email:'tim@example.com',link:'prof1/i4',fields});call(once);assert.throws(()=>call(once),/already used/);
const forged=req({op:'create',email:'tim@example.com',link:'prof1/i5',fields});forged.body=forged.body.replace('tim@','bill@');assert.throws(()=>call(forged),/Not permitted/);
// Unlink keeps the item but drops the link.
call(req({op:'unlink',email:'tim@example.com',link:'prof1/i1',gearId:c.gearId}));assert.equal(get(`db.Inventory.find(g=>g.id==='${c.gearId}').plannerLink`),'');
assert.throws(()=>call(req({op:'update',email:'tim@example.com',link:'prof1/i1',gearId:c.gearId,fields})),/Not permitted/);
// Not set up: refused.
delete props.PLANNER_SECRET;assert.throws(()=>call(req({op:'create',email:'tim@example.com',link:'prof1/i6',fields})),/not set up/);
console.log('PASS: planner link create (email owner, photos, no duplicates, safe fallbacks), update, owner and link checks, guest and stranger refused, signature/age/replay/tamper checks, unlink, needs a secret.');
