process.chdir(require('path').join(__dirname,'..'));const read_=require('fs').readFileSync;require('fs').readFileSync=(f,e)=>read_(({'Scripts.html':'js/app.js','FeedbackUI.html':'js/feedback.js','AnalyticsUI.html':'js/analytics.js'})[f]||(/\.gs$/.test(f)?'apps-script/'+f:f),e);
/* The actual client JavaScript, exercised against mocked Apps Script responses. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const els={};const context=vm.createContext({INITIAL:{url:'https://example.test/'},APP_VERSION:'test',savedAt:0,installRow:()=>'',store:{get:()=>'',set(){},remove(){}},savedCopy:{get:()=>null,set(){}},STORE:'',window:{addEventListener(){}},console,Date,Intl,document:{getElementById:id=>els[id]||(els[id]={}),addEventListener:()=>{}}});
const source=fs.readFileSync('Scripts.html','utf8').replace(/^<script>\s*/,'').replace(/\nboot\(\);\s*$/,"");
vm.runInContext(source,context);
const run=s=>vm.runInContext(s,context);
run(`var sample={id:'r',gearId:'g',gearName:'Tent',gearOwner:'o',borrowerId:'b',borrowerName:'Casey',ownerName:'Bill',quantity:2,status:'Pending',start:'2027-07-10',end:'2027-07-12',createdAt:'2027-07-02T10:00Z',preferredCentre:'Cambridge',timeline:[],policyMax:14};
data={me:{id:'o',role:'Core',status:'Active',agreementVersion:'1.0'},settings:{maxDays:14,agreementVersion:'1.0'},today:'2027-07-10',gear:[{id:'g',components:'Stakes',condition:'Good'}],reservations:[sample],members:[],nominations:[],votes:[]};var html,save,callback,tip;
openDrawer=(t,h)=>html=h;form=(t,h,cb)=>{html=h;callback=cb};toast=m=>tip=m;`);
let h=run("reservationDetail(sample);html");assert(h.includes('Approve request'));assert(!h.includes('Approve extension'));
h=run("sample.status='Approved';sample.approvedAt='2027-07-02T12:00:00Z';reservationDetail(sample);html");assert(h.includes('Arrange pickup'));assert(h.includes('reservation-progress'));assert(!h.includes('Approve extension'));
h=run("sample.extensionStatus='Pending';sample.extensionEnd='2027-07-15';reservationDetail(sample);html");assert(h.includes('Approve extension'));assert(h.includes('Decline extension'));
h=run("data.me={id:'b',role:'Guest',status:'Active',agreementVersion:'1.0'};reservationDetail(sample);html");assert(!h.includes('Approve extension'));assert(h.includes('Withdraw extension'));
h=run("sample.extensionStatus='Declined';reservationDetail(sample);html");assert(h.includes('Request extension'));
h=run("requestExtension(sample);html");assert(h.includes('min="2027-07-13"'));assert(h.includes('max="2027-07-23"'));
h=run("data.me={id:'o',role:'Core',status:'Active',agreementVersion:'1.0'};sample.status='Checked out';sample.checkoutCondition='Excellent';sample.checkoutComponents='Present: Stakes';checkCondition(sample,'Return');html");assert(h.includes('value="Excellent" selected'));assert(h.includes('name="component_0" checked'));assert(h.includes('name="confirmAll" '));
h=run("reservationList([sample,{...sample,id:'closed',status:'Returned'}]);");assert(h.includes('Active loans'));assert(h.includes('<details class="reservation-group"><summary>Completed reservations'));
h=run("dashboard()");assert(h.includes('Needs your attention'));assert(h.includes('Arrangements required'));assert(h.includes('Upcoming pickups'));assert(h.includes('Upcoming returns'));assert(h.includes('Overdue'));
// v1.7.1: button wording and navigation intent are local, not sent to server.
run(`var originalPerform=perform,captured;perform=(...args)=>captured=args;sample.status='Approved';sample.pickupAt='';sample.returnAt='';arrange(sample,'pickup',true);`);
assert(run("$('dFoot').innerHTML.includes('Save &amp; continue')"));
assert(run("$('dFoot').innerHTML.includes('Arrange later')"));
run("callback({pickupLocation:'Park',pickupTime:'17:00',pickupCentre:'Cambridge'})");
assert.equal(run("captured[3]"),'return');
assert.equal(run("captured[1].next"),undefined);
run("sample.pickupAt='2027-07-10T21:00:00Z';arrange(sample,'pickup',false);callback({pickupLocation:'Park',pickupTime:'17:00',pickupCentre:'Cambridge'})");
assert.equal(run("captured[3]"),'');
assert(run("$('dFoot').innerHTML.includes('Save pickup arrangements')"));
run("sample.pickupAt='';sample.returnAt='2027-07-12T20:00:00Z';arrange(sample,'pickup',false);callback({pickupLocation:'Park',pickupTime:'17:00',pickupCentre:'Cambridge'})");
assert.equal(run("captured[3]"),'');
run("sample.returnAt='';arrange(sample,'return',true);callback({returnLocation:'Park',returnTime:'16:00',returnCentre:'Cambridge'})");
assert(run("$('dFoot').innerHTML.includes('Save &amp; finish')"));
assert.equal(run("captured[3]"),'');
run("perform=originalPerform");
(async()=>{
 // Stand in for rpc() and capture navigation.
 context.rpc=async()=>true;
 run(`var nav=[];loading=()=>{};refresh=async()=>{};closeDrawer=()=>nav.push('closed');arrange=(r,k,guided)=>nav.push(k+':'+guided);reservationDetail=r=>nav.push('detail:'+r.id);toast=()=>{};`);
 await run("perform('reservation',{id:'r',action:'Approve'})");assert.deepEqual(Array.from(run('nav')),['pickup:true']);
 await run("perform('reservation',{id:'r',action:'Arrange'})");assert.deepEqual(Array.from(run('nav')),['pickup:true','detail:r']);
 await run("perform('reservation',{id:'r',action:'Approve extension'})");assert.equal(run('nav[2]'),'return:true');
 // A successful first pickup save refreshes the actual reservation before
 // advancing; a pre-existing return arrangement is never reopened.
 run("sample.status='Approved';sample.pickupAt='2027-07-10T21:00:00Z';sample.returnAt=''");
 await run("perform('reservation',{id:'r',action:'Arrange'},'Saved','return')");assert.equal(run('nav[3]'),'return:true');
 await run("perform('reservation',{id:'r',action:'Arrange'},'Saved','')");assert.equal(run('nav[4]'),'detail:r');
 run("sample.returnAt='2027-07-12T20:00:00Z'");
 await run("perform('reservation',{id:'r',action:'Arrange'},'Saved','return')");assert.equal(run('nav[5]'),'detail:r');
 console.log('PASS: initial pickup -> return form, return completion -> reservation, edits and pre-arranged return do not reopen form, Arrange later retained.');
 console.log('PASS: role-specific primary actions, borrower-only extension request, pending approval, grouped list/dashboard, prefilled return inspection, approval opens pickup, save returns to reservation, approved extension opens return.');
})().catch(e=>{console.error(e);process.exit(1)});
