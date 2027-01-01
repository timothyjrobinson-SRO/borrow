/* Reschedule UI and ephemeral Maps lookup against stub API; no network or live data. */
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const els={},handlers={};
class TestDate extends Date{constructor(...a){super(...(a.length?a:['2027-07-10T16:00:00Z']))}static now(){return +new TestDate()}}
const context=vm.createContext({console,Date:TestDate,Intl,savedAt:0,window:{addEventListener(){}},navigator:{onLine:true},document:{getElementById:id=>els[id]||(els[id]={}),addEventListener:(event,fn)=>handlers[event]=fn}});
vm.runInContext(fs.readFileSync(require('path').join(__dirname,'../js/app.js'),'utf8').replace(/\nboot\(\);\s*$/,''),context);
const run=x=>vm.runInContext(x,context),html=()=>run('reservationDetail(r);html');
run(`var r={id:'R',gearId:'G',gearName:'Tent',gearOwner:'O',borrowerId:'B',ownerName:'Owner',borrowerName:'Borrower',status:'Approved',start:'2027-07-12',end:'2027-07-15',quantity:2,pickupAt:'2027-07-12T16:00:00Z',pickupLocation:'Selected Google Maps location',pickupCentre:'No preference',pickupPlaceId:'FakePlace',returnAt:'2027-07-15T16:00:00Z',returnCentre:'No preference',returnLocation:'Selected Google Maps location',returnPlaceId:'FakePlace',pickupNotes:'Meet at the gate',timeline:[]},html='',callback,sent,tip;data={schemaVersion:23,today:'2027-07-10',me:{id:'B',role:'Guest',status:'Active',agreementVersion:'1'},settings:{maxDays:14,cancelHours:24,agreementVersion:'1'},reservations:[r],gear:[],members:[],nominations:[]};openDrawer=(t,h)=>html=h;form=(t,h,cb)=>{html=h;callback=cb};perform=(n,p)=>sent=p;toast=t=>tip=t;`);
let h=html();assert(h.includes('Request reschedule'));assert(!h.includes('Approve reschedule'));assert(!h.includes('No preference'));assert(!h.includes('Selected Google Maps location'));assert(h.includes('Meet at the gate'));assert(h.includes('query_place_id=FakePlace'));
(async()=>{
 await handlers.click({target:{closest:()=>({dataset:{act:'requestReschedule',id:'R'}})}});
 assert(run("html.includes('Proposed pickup date')"));
 run("callback({start:'2027-07-12',end:'2027-07-15'})");assert(run("tip.includes('different valid dates')"));assert.equal(run('sent'),undefined);
 run("callback({start:'2027-07-18',end:'2027-07-21'})");assert.equal(run('sent.action'),'Request reschedule');assert.equal(run('sent.start'),'2027-07-18');assert.equal(run('r.start'),'2027-07-12');
 run("r.rescheduleStart='2027-07-18';r.rescheduleEnd='2027-07-21';r.rescheduleStatus='Pending'");h=html();assert(h.includes('Withdraw reschedule request'));assert(!h.includes('Request extension'));assert(!h.includes('Approve reschedule'));assert(h.includes('2027-07-18'));assert(h.includes('2027-07-12'));assert(run("reservationList([r]).includes('Reschedule requests')"));
 run("data.me={id:'O',role:'Core',status:'Active',agreementVersion:'1'}");h=html();assert(h.includes('Approve reschedule'));assert(h.includes('Decline reschedule'));assert(!h.includes('Authorize direct transfer'));assert.equal(run('dashboardTasks().length'),1);assert(run("dashboard().includes('Review reschedule request')"));assert(run("lendingCard(lendingGroups([r])[0]).includes('Reschedule requested')"));
 run("r.start='2027-07-08';r.pickupAt='2027-07-08T16:00:00Z'");h=html();assert(!h.includes('data-act="reschedulePickup"'));assert(h.includes('Approve reschedule'));
 run("data.me={id:'X',role:'Core',status:'Active'}");assert(!run('mapDisplayAllowed(r)'));assert(!run("arrangementView({...r,overviewOnly:true},'pickup').includes('data-map-details')"));
 run("data.me={id:'B',role:'Guest',status:'Active',agreementVersion:'1'};r.rescheduleStatus='Declined';r.transferFrom='X'");assert(!run('canRequestReschedule(r)'));run("r.transferFrom='';data.schemaVersion=22");assert(!run('canRequestReschedule(r)'));
 run("data.schemaVersion=23;var count=0,configCalls=0,google={maps:{importLibrary:async k=>k==='places'?{Place:class{constructor(opts){this.id=opts.id;}async fetchFields(){count++;this.displayName='Park <script>';this.formattedAddress='100 Example Road';this.attributions=[{provider:'Provider',providerURI:'https://example.test'}];}}}:{Geocoder:class{async geocode(){return {results:[{formatted_address:'Nearby road'}]};}}}}};loadMaps=async()=>{};rpc=async(name,sess,id)=>{configCalls++;if(name!=='getMapsDisplayConfig'||id!=='R')throw Error('unexpected RPC');return {key:'mock'};};");
 const pickup={isConnected:true,innerHTML:''},ret={isConnected:true,innerHTML:''};els.dBody={querySelector:s=>s.includes('pickup')?pickup:ret};
 await run('resolveMeetingDetails(r)');assert.equal(run('count'),1);assert.equal(run('configCalls'),1);assert(pickup.innerHTML.includes('100 Example Road'));assert(pickup.innerHTML.includes('Park &lt;script&gt;'));assert(pickup.innerHTML.includes('Google Maps'));assert(ret.innerHTML.includes('Provider'));assert(!JSON.stringify(run('r')).includes('100 Example Road'));
 run('savedAt=1');await run('resolveMeetingDetails(r)');assert.equal(run('configCalls'),1);run('savedAt=0');
 const info=await run("lookupMeeting('','43.1,-79.2')");assert(info.nearby);assert.equal(info.address,'Nearby road');
 // A lookup completing after the drawer was replaced cannot reinsert its results.
 run("var finishLookup;rpc=async()=>({key:'mock'});lookupMeeting=()=>new Promise(resolve=>{finishLookup=resolve});");
 const outstanding=run('resolveMeetingDetails(r)');await new Promise(resolve=>setImmediate(resolve));
 run("photoGeneration++;finishLookup({name:'Stale private result',address:'Old address'})");await outstanding;
 assert(!pickup.innerHTML.includes('Stale private result'));assert(!ret.innerHTML.includes('Stale private result'));
 run("rpc=async()=>{throw Error('unavailable')}");await run('resolveMeetingDetails(r)');assert(pickup.innerHTML.includes('Address unavailable'));
 console.log('PASS: borrower form and decision controls, original dates, dashboard, schema gating, private map display, duplicate lookup prevention, stale/offline fallbacks and safe attribution.');
})().catch(e=>{console.error(e);process.exitCode=1;});
