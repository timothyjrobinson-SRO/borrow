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
function saveGear_(m,p){assert_(core_(m)&&eligible_(m),'Core membership and agreement required.');let g=p.id?find_('Inventory',p.id):{id:id_(),ownerId:m.id,status:'Available',archived:false,quantity:1,maintenanceQuantity:0};owner_(m,g);
 assert_(!g.archived,'Item archived.');const before={...g},rs=all_('Reservations'),blocks=all_('Blackouts');assert_(all_('Categories').some(c=>c.name===p.category),'Choose category.');assert_(CONDITIONS.includes(p.condition),'Invalid condition.');assert_(['Private','Core','All'].includes(p.access),'Invalid access.');
 if(p.replacementCAD!==''&&p.replacementCAD!=null)assert_(Number.isFinite(Number(p.replacementCAD))&&Number(p.replacementCAD)>=0,'Invalid value.');
 Object.assign(g,{manufacturer:requiredText_(p.manufacturer,100),product:requiredText_(p.product,150),category:p.category,size:optionalText_(p.size,80),description:optionalText_(p.description),condition:p.condition,access:p.access,replacementCAD:p.replacementCAD===''?'':Number(p.replacementCAD),components:optionalText_(p.components),instructions:optionalText_(p.instructions),storage:optionalText_(p.storage,100),notes:optionalText_(p.notes)});
 const centres=all_('Handover Centres').filter(x=>x.memberId===m.id);assert_(centres.length,'Add at least one handover centre in your profile.');
 g.quantity=integerQty_(p.quantity===undefined?qty_(g):p.quantity);
 g.maintenanceQuantity=integerQty_(p.maintenanceQuantity===undefined?maintenanceQty_(before):p.maintenanceQuantity,0,g.quantity,'Maintenance quantity');
 if(g.condition==='Requires repair'){g.maintenanceQuantity=g.quantity;g.status='Maintenance';}
 if(g.condition==='Poor')g.status='Unavailable';
 if(g.status==='Maintenance'&&g.maintenanceQuantity<g.quantity)g.status='Available';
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
 assert_(!g.archived,'Item archived.');assert_(['Available','Maintenance','Unavailable','Archive'].includes(p.status),'Invalid equipment status.');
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
