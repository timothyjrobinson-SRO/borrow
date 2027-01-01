/* Frontend exceptions and crop geometry; no network, no live records. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
class TestDate extends Date{constructor(...a){super(...(a.length?a:['2027-07-10T16:00:00Z']))}static now(){return +new TestDate()}}
const els={},ctx=vm.createContext({console,Date:TestDate,Intl,window:{addEventListener(){}},document:{getElementById:id=>els[id]||(els[id]={}),addEventListener(){}}});
vm.runInContext(fs.readFileSync(require('path').join(__dirname,'../js/app.js'),'utf8').replace(/\nboot\(\);\s*$/,''),ctx);
const run=x=>vm.runInContext(x,ctx),html=x=>run(x+';html');
run(`var r={id:'R',gearId:'G',gearName:'Tent',gearOwner:'O',borrowerId:'B',ownerName:'Owner',borrowerName:'Borrower',status:'Approved',start:'2027-07-08',end:'2027-07-12',quantity:2,pickupAt:'2027-07-08T16:00:00Z',timeline:[]},html='';
data={schemaVersion:22,today:'2027-07-10',me:{id:'O',role:'Core',status:'Active',agreementVersion:'1'},settings:{cancelHours:24,maxDays:14,agreementVersion:'1'},reservations:[r],gear:[],members:[]};openDrawer=(t,h)=>html=h;form=(t,h,cb)=>html=h;`);
assert(run('missedPickup(r)'));
let h=html('reservationDetail(r)');assert(h.includes('Reschedule pickup'));assert(h.includes('Missed pickup'));assert(!h.includes('Arrange pickup'));
h=run('reservationList([r])');assert(h.includes('Missed pickups'));assert(!h.includes('Upcoming reservations'));
run("r.cancellationStatus='Pending';r.cancellationNote='<script>private</script>'");
h=html('reservationDetail(r)');assert(h.includes('Approve cancellation'));assert(h.includes('Decline cancellation'));assert(!h.includes('Reschedule pickup'));assert(!h.includes('<script>private'));
run("data.me={id:'B',role:'Guest',status:'Active',agreementVersion:'1'}");
h=html('reservationDetail(r)');assert(h.includes('Withdraw cancellation request'));assert(!h.includes('Approve cancellation'));
run("r.cancellationStatus='';r.pickupAt='';r.start='2027-07-10'");
assert(!run('missedPickup(r)'));assert(run('lateCancellation(r)'));
h=html('reservationDetail(r)');assert(h.includes('Request cancellation'));
run("r.start='2027-07-13'");assert(!run('lateCancellation(r)'));
h=html('reservationDetail(r)');assert(h.includes('Cancel request'));assert(!h.includes('Request cancellation'));
assert(run("lateCancellation({...r,start:'2027-07-11'})")); // Toronto midnight is 16 hours away
assert(!run("missedPickup({...r,start:'2027-07-08',missedPickup:false})"));
const rect=x=>JSON.parse(JSON.stringify(run(x)));
assert.deepEqual(rect('cropFit(1200,600,4/3)'),{x:200,y:0,w:800,h:600});
assert.deepEqual(rect('cropFit(600,1200,1)'),{x:0,y:300,w:600,h:600});
assert.deepEqual(rect('cropFit(1200,600,null)'),{x:0,y:0,w:1200,h:600});
assert.deepEqual(rect('cropMove({x:200,y:0,w:800,h:600},999,999,1200,600)'),{x:400,y:0,w:800,h:600});
const cropped=rect("cropResize({x:100,y:100,w:400,h:300},-200,-150,'se',1000,800,4/3)");assert.equal(cropped.w/cropped.h,4/3);assert(cropped.w<400&&cropped.h<300);
assert(run("photoEditor({}).includes('multiple')"));assert(run("photoEditor({}).includes('paste a copied image')"));
console.log('PASS: missed pickup, cancellation owner/borrower controls, Toronto cutoff, grouped exceptions, crop geometry, batch input and paste hint.');
