process.chdir(require('path').join(__dirname,'..'));const read_=require('fs').readFileSync;require('fs').readFileSync=(f,e)=>read_(({'Scripts.html':'js/app.js','FeedbackUI.html':'js/feedback.js','AnalyticsUI.html':'js/analytics.js'})[f]||(/\.gs$/.test(f)?'apps-script/'+f:f),e);
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const format=(d,pattern)=>{
 const a=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
 return a.year+'-'+a.month+'-'+a.day+(pattern.includes('HH')?' '+a.hour+':'+a.minute:'');
};
const ctx=vm.createContext({console,Date,Intl,Utilities:{formatDate:(d,tz,p)=>format(d,p),parseDate:s=>{const utc=new Date(s.replace(' ','T')+':00Z');for(const offset of [4,5]){const d=new Date(+utc+offset*3600000);if(format(d,'yyyy-MM-dd HH:mm')===s)return d;}return new Date(+utc+5*3600000);}}});
for(const f of ['Schema.gs','Code.gs','Auth.gs','Inventory.gs','Reservations.gs'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
run(`var record={id:'r',gearId:'g',borrowerId:'b',status:'Approved',start:'2027-07-10',end:'2027-07-12',createdAt:'2027-07-01T00:00:00Z'}, owner={id:'o',role:'Core',status:'Active'}, borrower={id:'b',role:'Guest',status:'Active'}, gear={id:'g',ownerId:'o',product:'Tent'}, events=[];find_=(n,id)=>({...({Reservations:record,Inventory:gear,Members:borrower}[n])});settings_=()=>DEFAULTS;write_=(n,r)=>{record={...r};};log_=(...a)=>events.push(a);notify_=()=>events.push('notified');`);
const payload={id:'r',action:'Arrange',pickupTime:'17:30',pickupCentre:'Cambridge',pickupLocation:'https://maps.app.goo.gl/Example',pickupNotes:'Meet at entrance',returnTime:'10:00',returnCentre:'Hamilton',returnLocation:'100 Example Rd',returnNotes:'Call on arrival'};
const act=(p,actor='owner')=>run('reservation_('+actor+','+JSON.stringify(p)+')');
assert.equal(act(payload),true);
assert.equal(run('record.pickupAt'),'2027-07-10T21:30:00.000Z');
assert.equal(run('record.returnAt'),'2027-07-12T14:00:00.000Z');
assert.equal(run('record.pickupLocation'),payload.pickupLocation);
assert.equal(run('record.returnLocation'),payload.returnLocation);
assert.equal(run('record.start'),'2027-07-10');assert.equal(run('record.end'),'2027-07-12');
assert.throws(()=>act({...payload,pickupTime:'25:30'}),/Invalid meeting time/);
assert.throws(()=>act({...payload,pickupLocation:'https://google.com.evil.test/maps'}),/Google Maps/);
assert.throws(()=>act(payload,'borrower'),/Only an authorized handover participant/);
assert.throws(()=>act({id:'r',action:'Arrange',pickupAt:'2027-07-11T17:00:00Z',pickupCentre:'Cambridge',pickupLocation:'Park'}),/must match/);
act({...payload,pickupTime:'18:15'});assert.equal(run('record.pickupAt'),'2027-07-10T22:15:00.000Z');
// The booking date already satisfied advance notice. A morning handover
// on that approved date may be less than 24 hours after request creation.
run("record.createdAt='2027-07-09T23:00:00Z'");
act({...payload,pickupTime:'08:00'});assert.equal(run('record.pickupAt'),'2027-07-10T12:00:00.000Z');
act({...payload,pickupTime:'18:15'});
run("record.status='Checked out'");
assert.throws(()=>act(payload),/Pickup already completed/);
act({id:'r',action:'Arrange',returnTime:'11:00',returnCentre:'Hamilton',returnLocation:'https://www.google.ca/maps/place/Test'});
assert.equal(run('record.pickupAt'),'2027-07-10T22:15:00.000Z');
assert.equal(run('record.returnAt'),'2027-07-12T15:00:00.000Z');
run("record.status='Returned'");assert.throws(()=>act(payload),/Only an authorized handover participant/);
console.log('PASS: owner-only edits, locked dates, Toronto times, independent handovers, Maps and address values, invalid links, unchanged booking, pickup locked after checkout, return locked after return.');
