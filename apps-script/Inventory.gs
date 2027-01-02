const CONDITIONS=['New','Excellent','Good','Fair','Poor','Requires repair'];
const PHASES=['Available','Checked out','Return pending','Maintenance','Unavailable'];
function visible_(m,g){return !g.archived&&(g.ownerId===m.id||g.access==='All'||(g.access==='Core'&&core_(m)));}
function activeLoan_(r){return ['Checked out','Return pending'].includes(r.status);}
// All quantities count interchangeable, complete units on one owner-specific card.
function integerQty_(v,min=1,max=10000,label='Quantity'){
 assert_(v!==''&&v!==null&&v!==undefined&&['string','number'].includes(typeof v)&&Number.isSafeInteger(Number(v))&&Number(v)>=min&&Number(v)<=max,label+' must be a whole number between '+min+' and '+max+'.');
 return Number(v);
}
function qty_(x){return integerQty_(x.quantity===''||x.quantity==null?1:x.quantity);}
function maintenanceQty_(g){return integerQty_(g.maintenanceQuantity===''||g.maintenanceQuantity==null?(g.status==='Maintenance'?qty_(g):0):g.maintenanceQuantity,0,qty_(g),'Maintenance quantity');}
function lendableQty_(g){return g.archived||g.status==='Unavailable'?0:qty_(g)-maintenanceQty_(g);}
function activeQty_(rs){return rs.filter(activeLoan_).reduce((n,r)=>n+qty_(r),0);}
function stockStatus_(g,rs){
 if(g.archived||g.status==='Unavailable')return 'Unavailable';
 if(lendableQty_(g)>activeQty_(rs))return 'Available';
 if(rs.some(activeLoan_))return rs.some(r=>r.status==='Checked out')?'Checked out':'Return pending';
 return 'Maintenance';
}
// Event boundaries, not a sum of all overlapping intervals: only simultaneous use counts.
function usagePeak_(g,start,end,rs,blocks,exclude='',today=today_()){
 const first=day_(start),last=day_(end),events=new Map();
 function add(a,b,n){a=Math.max(first,a);b=Math.min(last,b);if(a>b)return;events.set(a,(events.get(a)||0)+n);events.set(b+1,(events.get(b+1)||0)-n);}
 for(const r of rs){if(r.gearId!==g.id||r.id===exclude||!blocking_(r))continue;
  const a=day_(r.start),b=activeLoan_(r)&&day_(r.end)<day_(today)?last:day_(r.end);
  add(a,b,qty_(r));
 }
 for(const b of blocks)if(b.gearId===g.id)add(day_(b.start),day_(b.end),qty_(b));
 let current=0,peak=0;[...events].sort((a,b)=>a[0]-b[0]).forEach(([,n])=>{current+=n;peak=Math.max(peak,current);});return peak;
}
function capacityAvailable_(g,start,end,rs=all_('Reservations'),blocks=all_('Blackouts'),exclude=''){
 return lendableQty_(g)-usagePeak_(g,start,end,rs,blocks,exclude);
}
function validateStockChange_(old,g,rs,blocks){
 const ownRs=rs.filter(r=>r.gearId===g.id),today=today_();
 assert_(qty_(g)>=maintenanceQty_(g)+activeQty_(ownRs),'Total quantity cannot be below checked-out plus maintenance units.');
 if(!old||lendableQty_(g)>=lendableQty_(old))return;
 const ends=[today,...ownRs.filter(blocking_).map(r=>r.end),...blocks.filter(b=>b.gearId===g.id).map(b=>b.end)].sort();
 assert_(capacityAvailable_(g,today,ends[ends.length-1],rs,blocks)>=0,'Stock change conflicts with a confirmed reservation or blackout.');
}
function stockShortage_(g,rs,blocks){
 const today=today_(),ends=[today,...rs.filter(r=>r.gearId===g.id&&blocking_(r)).map(r=>r.end),...blocks.filter(b=>b.gearId===g.id).map(b=>b.end)].sort();
 return capacityAvailable_(g,today,ends[ends.length-1],rs,blocks)<0;
}
function updateStockStatus_(g,rs=all_('Reservations')){
 g.status=stockStatus_(g,rs.filter(r=>r.gearId===g.id));write_('Inventory',g);
}
const PHOTO_FIELDS_=['photoId','photoId2','photoId3'];
function photoVersions_(g){return PHOTO_FIELDS_.map((k,i)=>g[k]?hash_(g.id+'|'+i+'|'+g[k]):'');}
function photoSlots_(g){return PHOTO_FIELDS_.map((k,i)=>g[k]?i:null).filter(i=>i!==null);}
function securePhoto_(m,id,slot=0){const g=find_('Inventory',id);assert_(visible_(m,g),'Not permitted.');assert_(Number.isInteger(slot)&&slot>=0&&slot<3,'Invalid photo slot.');const file=g[PHOTO_FIELDS_[slot]];if(!file)return '';try{const f=DriveApp.getFileById(file),blob=f.getBlob();return 'data:'+blob.getContentType()+';base64,'+Utilities.base64Encode(blob.getBytes());}catch(e){return '';}}
function photo(session,id,slot=0){assertSchema_();return securePhoto_(member_(session),id,slot);}
// Every retained slot references a photo already attached to this exact item.
// No arbitrary Drive IDs accepted. New files roll back when the row write fails.
function commitGearPhotos_(g,p){
 const old=PHOTO_FIELDS_.map(k=>g[k]||''),created=[];
 try{
  if(p.photos!==undefined){
   assert_(Array.isArray(p.photos)&&p.photos.length<=3,'Maximum three photos.');
   const retained=new Set(),next=p.photos.map(x=>{
    assert_(x&&typeof x==='object','Invalid photo.');
    if(Number.isInteger(x.slot)){assert_(old[x.slot]&&!retained.has(x.slot),'Invalid existing photo.');retained.add(x.slot);return old[x.slot];}
    assert_(typeof x.data==='string','Invalid photo upload.');const id=createPhoto_(g.id,x.data);created.push(id);return id;
   });
   PHOTO_FIELDS_.forEach((k,i)=>g[k]=next[i]||'');
  }else if(p.photoData||p.removePhoto===true){g.photoId=p.photoData?createPhoto_(g.id,p.photoData):'';if(g.photoId)created.push(g.photoId);const next=PHOTO_FIELDS_.map(k=>g[k]).filter(Boolean);PHOTO_FIELDS_.forEach((k,i)=>g[k]=next[i]||'');}
  write_('Inventory',g);
 }catch(e){created.forEach(trashPhoto_);throw e;}
 const current=new Set(PHOTO_FIELDS_.map(k=>g[k]));old.filter(id=>id&&!current.has(id)).forEach(trashPhoto_);
}
// The primary category remains exactly as before. Extra categories are local to the library.
function extraCategories_(g){
 try{const a=JSON.parse(String(g.additionalCategories||'[]'));return Array.isArray(a)?[...new Set(a.filter(x=>typeof x==='string'&&x&&x!==g.category))]:[];}catch(_){return [];}
}
function gearCategories_(g){return [...new Set([g.category,...extraCategories_(g)].filter(Boolean))];}
function nextExtraCategories_(g,p,allowed){
 const additions=p.additionalCategories===undefined?extraCategories_(g):p.additionalCategories;
 if(p.additionalCategories!==undefined)assert_(Array.isArray(additions)&&additions.length<=allowed.length&&additions.every(x=>typeof x==='string'&&allowed.includes(x)),'Choose valid additional categories.');
 return JSON.stringify([...new Set(additions.filter(x=>x!==p.category&&allowed.includes(x)))]);
}
function saveGear_(m,p){assert_(core_(m)&&eligible_(m),'Core membership and agreement required.');let g=p.id?find_('Inventory',p.id):{id:id_(),ownerId:m.id,status:'Available',archived:false,quantity:1,maintenanceQuantity:0};owner_(m,g);
 assert_(!g.archived,'Item archived.');const before={...g},rs=all_('Reservations'),blocks=all_('Blackouts');const allowed=all_('Categories').map(c=>c.name);assert_(allowed.includes(p.category),'Choose category.');const additionalCategories=nextExtraCategories_(g,p,allowed);assert_(CONDITIONS.includes(p.condition),'Invalid condition.');assert_(['Private','Core','All'].includes(p.access),'Invalid access.');
 if(p.replacementCAD!==''&&p.replacementCAD!=null)assert_(Number.isFinite(Number(p.replacementCAD))&&Number(p.replacementCAD)>=0,'Invalid value.');
 Object.assign(g,{manufacturer:requiredText_(p.manufacturer,100),product:requiredText_(p.product,150),category:p.category,additionalCategories,size:optionalText_(p.size,80),description:optionalText_(p.description),condition:p.condition,access:p.access,replacementCAD:p.replacementCAD===''?'':Number(p.replacementCAD),components:optionalText_(p.components),instructions:optionalText_(p.instructions),storage:optionalText_(p.storage,100),notes:optionalText_(p.notes)});
 const centres=all_('Handover Centres').filter(x=>x.memberId===m.id);assert_(centres.length,'Add at least one handover centre in your profile.');
 g.quantity=integerQty_(p.quantity===undefined?qty_(g):p.quantity);
 g.maintenanceQuantity=integerQty_(p.maintenanceQuantity===undefined?maintenanceQty_(before):p.maintenanceQuantity,0,g.quantity,'Maintenance quantity');
 if(g.condition==='Requires repair'){g.maintenanceQuantity=g.quantity;g.status='Maintenance';}
 if(g.condition==='Poor')g.status='Unavailable';
 if(g.status==='Maintenance'&&g.maintenanceQuantity<g.quantity)g.status='Available';
 assert_(!custodyMove_(before)||g.quantity===qty_(before)&&g.maintenanceQuantity===maintenanceQty_(before)&&g.access===before.access,'Complete custody transfer before changing stock or access.');
 if(before.custodyJson&&custody_(before).some(c=>c.memberId!==before.ownerId&&c.quantity)){assert_(g.access!=='Private','Resolve temporary custody before making gear private.');assert_(g.quantity===qty_(before)&&g.maintenanceQuantity===maintenanceQty_(before),'Resolve temporary custody before changing quantity or maintenance stock.');}
 validateStockChange_(p.id?before:null,g,rs,blocks);
 g.status=stockStatus_(g,rs.filter(r=>r.gearId===g.id));
 commitGearPhotos_(g,p);
 log_(m,'Equipment saved',g.id);return g.id;
}
function createPhoto_(id,data){const match=String(data||'').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);assert_(match&&match[2].length<=1400000,'Upload a JPEG, PNG or WebP under 1 MB.');const bytes=Utilities.base64Decode(match[2]);const ok=match[1]==='jpeg'?bytes[0]===-1&&bytes[1]===-40:match[1]==='png'?bytes[0]===-119&&bytes[1]===80:bytes[0]===82&&bytes[1]===73&&bytes[8]===87&&bytes[9]===69;assert_(ok,'Invalid image.');return DriveApp.getFolderById(prop_('PHOTO_FOLDER_ID')).createFile(Utilities.newBlob(bytes,'image/'+match[1],id+'.'+match[1])).getId();}
function trashPhoto_(id){try{DriveApp.getFileById(id).setTrashed(true);}catch(e){}}
function setPhoto_(m,p){const g=find_('Inventory',p.id);owner_(m,g);assert_(!g.archived,'Archived equipment.');commitGearPhotos_(g,{photoData:p.remove?'':p.data,removePhoto:p.remove===true});log_(m,'Photo updated',g.id);}
function gearStatus_(m,p){
 const g=find_('Inventory',p.id),before={...g},rs=all_('Reservations'),blocks=all_('Blackouts');owner_(m,g);
 assert_(!g.archived,'Item archived.');assert_(!custodyMove_(g),'Complete outstanding custody transfer first.');assert_(!custody_(g).some(c=>c.memberId!==g.ownerId&&c.quantity),'Resolve temporary custody before changing whole-card status.');assert_(['Available','Maintenance','Unavailable','Archive'].includes(p.status),'Invalid equipment status.');
 if(p.status==='Archive'){
  assert_(!rs.some(r=>r.gearId===g.id&&(activeLoan_(r)||['Pending','Approved'].includes(r.status))),'Resolve existing loans and requests first.');
  g.archived=true;g.status='Unavailable';
 }else{
  assert_(!(p.status==='Available'&&['Poor','Requires repair'].includes(g.condition)),'Update equipment condition first.');
  if(p.status!=='Available')assert_(!rs.some(r=>r.gearId===g.id&&activeLoan_(r)),'Return all checked-out units before changing the whole card status.');
  g.status=p.status;
  if(p.status==='Maintenance')g.maintenanceQuantity=qty_(g);
  if(p.status==='Available')g.maintenanceQuantity=0;
  validateStockChange_(before,g,rs,blocks);
  g.status=stockStatus_(g,rs.filter(r=>r.gearId===g.id));
 }
 write_('Inventory',g);log_(m,'Equipment status',g.id,p.status);
}
function blackout_(m,p){
 const g=find_('Inventory',p.gearId);owner_(m,g);assert_(!g.archived,'Item archived.');
 range_(p.start,p.end);assert_(day_(p.start)>=day_(today_()),'Blackout cannot start in the past.');
 const q=integerQty_(p.quantity===undefined?qty_(g):p.quantity,1,qty_(g),'Blackout quantity');
 assert_(capacityAvailable_(g,p.start,p.end)>=q,'Blackout conflicts with a confirmed loan, existing blackout or maintenance quantity.');
 write_('Blackouts',{id:id_(),gearId:g.id,start:p.start,end:p.end,quantity:q,reason:optionalText_(p.reason,200),createdBy:m.id});log_(m,'Blackout added',g.id,String(q));
}
function clearBlackout_(m,p){const b=find_('Blackouts',p.id),g=find_('Inventory',b.gearId);owner_(m,g);const s=tab_('Blackouts'),ids=s.getRange(6,2,s.getLastRow()-5,1).getValues();s.deleteRow(6+ids.findIndex(r=>r[0]===b.id));log_(m,'Blackout removed',g.id);}
/** Off-owner allocations are stored on Inventory. The owner's balance is implicit.
 * Quantity includes units out on loan from that holder; maintenance is counted separately.
 * All actions run under action()'s script lock. Existing records have blank fields and default to owner. */
function custody_(g){
 const off=g.custodyJson?JSON.parse(g.custodyJson):[];
 assert_(Array.isArray(off),'Invalid custody records.');
 const seen=new Set([g.ownerId]);let q=0,d=0;
 for(const c of off){assert_(typeof c.memberId==='string'&&!seen.has(c.memberId),'Invalid custody holder.');seen.add(c.memberId);
  c.quantity=integerQty_(c.quantity,1,qty_(g));c.maintenance=integerQty_(c.maintenance,0,c.quantity);q+=c.quantity;d+=c.maintenance;}
 assert_(q<=qty_(g)&&d<=maintenanceQty_(g)&&maintenanceQty_(g)-d<=qty_(g)-q,'Custody stock mismatch. Contact the administrator.');
 return [{memberId:g.ownerId,quantity:qty_(g)-q,maintenance:maintenanceQty_(g)-d},...off];
}
function custodyRow_(g,id){return custody_(g).find(c=>c.memberId===id)||{memberId:id,quantity:0,maintenance:0};}
function pickupCustodian_(g,r){return r.pickupCustodianId||g.ownerId;}
function returnCustodian_(g,r){return r.returnCustodyState==='Accepted'&&r.returnCustodianId?r.returnCustodianId:pickupCustodian_(g,r);}
function activeCustodian_(m){return core_(m);}
function custodyCapacity_(g,id,start,end,rs=all_('Reservations'),blocks=all_('Blackouts'),exclude=''){
 const c=custodyRow_(g,id);if(g.archived||g.status==='Unavailable')return 0;
 // Global blackouts count conservatively at every holder; never promise stock that could be blocked.
 const scoped=rs.filter(r=>r.gearId===g.id&&pickupCustodian_(g,r)===id);
 // An outgoing authorized return cannot silently take units away from a later booking.
 const outbound=scoped.filter(r=>r.id!==exclude&&activeLoan_(r)&&['Requested','Accepted'].includes(r.returnCustodyState)&&r.returnCustodianId&&r.returnCustodianId!==id&&day_(end)>day_(r.end))
  .map(r=>({gearId:g.id,start:r.end<today_()?today_():Utilities.formatDate(new Date((day_(r.end)+1)*86400000+43200000),'America/Toronto','yyyy-MM-dd'),end,quantity:qty_(r),status:'Approved'}));
 // Use a virtual reservation for the stock moved away, starting the day after the planned return.
 const move=custodyMove_(g);const moving=move&&move.from===id?move.quantity-move.maintenance:0;return c.quantity-c.maintenance-moving-usagePeak_(g,start,end,scoped.concat(outbound),blocks,exclude);
}
function assertCustodyMove_(g,r,recipient){
 const source=pickupCustodian_(g,r);if(source===recipient)return;
 const row=custodyRow_(g,source),q=qty_(r);
 assert_(row.quantity-row.maintenance>=q,'Return source has insufficient custody stock.');
 const next=all_('Reservations').filter(x=>x.gearId===g.id&&x.id!==r.id&&pickupCustodian_(g,x)===source&&blocking_(x));
 const today=today_(),ends=[today,...next.map(x=>x.end),...all_('Blackouts').filter(b=>b.gearId===g.id).map(b=>b.end)].sort();
 assert_(custodyCapacity_(g,source,today,ends[ends.length-1],all_('Reservations'),all_('Blackouts'),r.id)>=q,'This transfer could disrupt an existing reservation or blackout.');
}
function authorizeCustody_(m,p){
 const r=find_('Reservations',p.id),g=find_('Inventory',r.gearId),source=pickupCustodian_(g,r);
 assert_(activeLoan_(r),'Only an active loan can change return recipient.');
 if(p.action==='Authorize'){
  owner_(m,g);assert_(!['Requested','Accepted'].includes(r.returnCustodyState),'Resolve the existing alternate recipient first.');
  assert_(!all_('Reservations').some(x=>x.transferFrom===r.id&&x.status==='Approved'),'Direct borrower transfer already authorized.');
  const recipient=find_('Members',p.memberId);assert_(activeCustodian_(recipient)&&recipient.id!==r.borrowerId&&recipient.id!==source,'Select another active core member.');
  assert_(all_('Handover Centres').some(c=>c.memberId===recipient.id),'Recipient needs an exchange point.');
  assertCustodyMove_(g,r,recipient.id);r.returnCustodianId=recipient.id;r.returnCustodyState='Requested';
  notify_(recipient,'Return recipient request','The owner would like you to receive '+qty_(r)+' × '+g.product+'. Existing return appointments stay in effect; review the reservation before accepting.');
 }else if(p.action==='Accept'||p.action==='Decline'){
  assert_(activeCustodian_(m)&&m.id===r.returnCustodianId&&r.returnCustodyState==='Requested','Only the designated core member can respond.');
  if(p.action==='Accept'){assert_(p.confirmAppointment===true||!r.returnAt,'Confirm the existing return appointment before accepting.');assertCustodyMove_(g,r,m.id);assert_(all_('Handover Centres').some(c=>c.memberId===m.id),'Add an exchange point first.');r.returnCustodyState='Accepted';}
  else {r.returnCustodianId='';r.returnCustodyState='Declined';}
  notify_(find_('Members',g.ownerId),'Return recipient '+p.action.toLowerCase(),g.product+' — '+m.name);if(p.action==='Accept')notify_(find_('Members',r.borrowerId),'Return recipient confirmed','Return '+g.product+' to '+m.name+'. Existing appointments remain unchanged.');
 }else if(p.action==='Cancel'){
  owner_(m,g);assert_(r.returnCustodyState==='Requested'||r.returnCustodyState==='Accepted'&&!r.returnAt,'Cannot change an accepted recipient with a confirmed return appointment.');
  r.returnCustodianId='';r.returnCustodyState='Cancelled';
 }else throw Error('Invalid custody action.');
 write_('Reservations',r);log_(m,'Custody '+p.action,r.id,String(r.returnCustodianId||source));return true;
}
/** Reassign the returned quantity and any damage to the receiving holder when a return closes. */
function applyCustodyReturn_(g,next,r,damaged,transfer){
 const source=pickupCustodian_(g,r),dest=transfer?source:returnCustodian_(g,r);
 const rows=custody_(g),a=rows.find(x=>x.memberId===source),q=qty_(r);
 assert_(a&&a.quantity-a.maintenance>=q,'Custody stock mismatch.');
 if(source!==dest){a.quantity-=q;let b=rows.find(x=>x.memberId===dest);if(!b){b={memberId:dest,quantity:0,maintenance:0};rows.push(b);}b.quantity+=q;b.maintenance+=damaged;}
 else a.maintenance+=damaged;
 const off=rows.filter(x=>x.memberId!==g.ownerId&&x.quantity>0);next.custodyJson=off.length?JSON.stringify(off):'';
 custody_(next);
}
function custodyPublic_(g,m,members,centres){
 return custody_(g).filter(c=>c.quantity>0).map(c=>{const holder=members.find(x=>x.id===c.memberId)||{};
  return {memberId:c.memberId,name:holder.name||'',quantity:c.quantity,maintenance:c.maintenance,moving:(custodyMove_(g)?.from===c.memberId?custodyMove_(g).quantity-custodyMove_(g).maintenance:0),centres:centres.filter(x=>x.memberId===c.memberId).map(x=>x.centre),active:core_(holder)};});
}

function custodyMove_(g){return g.custodyMoveJson?JSON.parse(g.custodyMoveJson):null;}
function custodyMoveValid_(g,move){
 const c=custodyRow_(g,move.from),q=move.quantity-move.maintenance;
 assert_(c.quantity>=move.quantity&&c.maintenance>=move.maintenance,'Insufficient stock at source.');
 const plain={...g,custodyMoveJson:''},today=today_(),rs=all_('Reservations'),blocks=all_('Blackouts'),ends=[today,...rs.filter(r=>r.gearId===g.id&&blocking_(r)).map(r=>r.end),...blocks.filter(b=>b.gearId===g.id).map(b=>b.end)].sort();
 // Even after removing stock, every existing booking at the source must still fit.
 assert_(q===0||custodyCapacity_(plain,move.from,today,ends[ends.length-1],rs,blocks)>=q,'Move conflicts with an existing reservation or blackout.');
}
function moveCustody_(m,p){
 const g=find_('Inventory',p.id);let move=custodyMove_(g);
 if(p.action==='Request'){
  owner_(m,g);assert_(!g.archived&&!move&&g.access!=='Private','Complete existing transfer first and make equipment accessible to core members.');const from=String(p.from||''),to=String(p.to||'');
  assert_(from!==to&&core_(find_('Members',from))&&core_(find_('Members',to)),'Choose two active core members.');
  assert_(all_('Handover Centres').some(c=>c.memberId===to),'Receiving member needs an exchange point.');
  const quantity=integerQty_(p.quantity,1,qty_(g)),maintenance=integerQty_(p.maintenance??0,0,quantity);
  move={id:id_(),from,to,quantity,maintenance,state:'Requested'};custodyMoveValid_(g,move);
  notify_(find_('Members',from),'Equipment transfer requested',g.product+' — agree on a handover with the receiving member.');
  notify_(find_('Members',to),'Equipment transfer requested',g.product+' — agree on a handover with the current custodian.');
 }else{
  assert_(move&&move.id===p.moveId,'No matching custody transfer.');
  if(p.action==='Release'){assert_(core_(m)&&m.id===move.from&&move.state==='Requested'&&p.confirmAll===true,'Current custodian must confirm release of all units.');custodyMoveValid_(g,move);move.state='Released';}
  else if(p.action==='Receive'){
   assert_(core_(m)&&m.id===move.to&&move.state==='Released'&&p.confirmAll===true,'Receiving member must confirm receipt after release.');
   custodyMoveValid_(g,move);
   const rows=custody_(g),a=rows.find(c=>c.memberId===move.from);let b=rows.find(c=>c.memberId===move.to);if(!b){b={memberId:move.to,quantity:0,maintenance:0};rows.push(b);}
   a.quantity-=move.quantity;a.maintenance-=move.maintenance;b.quantity+=move.quantity;b.maintenance+=move.maintenance;
   const off=rows.filter(c=>c.memberId!==g.ownerId&&c.quantity>0);g.custodyJson=off.length?JSON.stringify(off):'';custody_(g);
   log_(m,'Idle custody transferred',g.id,move.from+' -> '+move.to+'; '+move.quantity+' units');notify_(find_('Members',g.ownerId),'Custody transferred',g.product+' — '+move.quantity+' units changed custody.');move=null;
  }else if(p.action==='Cancel'){assert_(core_(m)&&[g.ownerId,move.from,move.to].includes(m.id)&&move.state==='Requested','Cannot cancel after release.');move=null;}
  else throw Error('Invalid custody transfer action.');
 }
 g.custodyMoveJson=move?JSON.stringify(move):'';write_('Inventory',g);log_(m,'Idle custody '+p.action,g.id);return true;
}
