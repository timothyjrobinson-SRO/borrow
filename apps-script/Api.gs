/** All mutations route through a verified session, a role check, and a script lock. */
function snapshot(session){assertSchema_();const m=member_(session),core=core_(m),admin=core&&m.role==='Admin',members=all_('Members'),allGear=all_('Inventory'),reservations=all_('Reservations'),gear=allGear.filter(g=>visible_(m,g)),gids=new Set(gear.map(g=>g.id)),centres=all_('Handover Centres'),mine=reservations.filter(r=>r.borrowerId===m.id||allGear.some(g=>g.id===r.gearId&&(g.ownerId===m.id||core&&(pickupCustodian_(g,r)===m.id||r.returnCustodianId===m.id&&['Requested','Accepted'].includes(r.returnCustodyState))))),related=new Set(mine.map(r=>r.id));
 const ownG=allGear.filter(g=>g.ownerId===m.id),allBlocks=all_('Blackouts'),today=today_();
 const transfers=reservations.filter(r=>r.transferFrom&&(related.has(r.id)||related.has(r.transferFrom)));
 const me={id:m.id,name:m.name,email:m.email,phone:m.phone,city:m.city,role:m.role,status:m.status,agreementVersion:m.agreementVersion,handoverNotes:m.handoverNotes,suspendedUntil:m.suspendedUntil,profilePhoto:!!m.profilePhotoId,googlePicture:m.googlePicture||''};
 const publicGear=gear.map(g=>{const owner=members.find(x=>x.id===g.ownerId)||{},own=g.ownerId===m.id;return {id:g.id,ownerId:g.ownerId,ownerName:owner.name,manufacturer:g.manufacturer,product:g.product,category:g.category,categories:gearCategories_(g),size:g.size,description:g.description,condition:g.condition,status:stockStatus_(g,reservations.filter(r=>r.gearId===g.id)),quantity:qty_(g),maintenanceQuantity:maintenanceQty_(g),lendableQuantity:lendableQty_(g),activeQuantity:activeQty_(reservations.filter(r=>r.gearId===g.id)),availableToday:Math.max(0,capacityAvailable_(g,today,today,reservations,allBlocks)),access:g.access,replacementCAD:g.replacementCAD,components:g.components,instructions:g.instructions,photo:!!g.photoId,photoSlots:photoSlots_(g),photoVersions:photoVersions_(g),custodians:custodyPublic_(g,m,members,centres),custodyMove:(()=>{const move=custodyMove_(g);return move&&[g.ownerId,move.from,move.to].includes(m.id)?move:null;})(),centres:[...new Set(custodyPublic_(g,m,members,centres).filter(c=>c.active).flatMap(c=>c.centres))],...(own?{storage:g.storage,notes:g.notes,linked:!!g.plannerLink,stockShortage:stockShortage_(g,reservations,allBlocks)}:{}),hasPending:own&&reservations.some(r=>r.gearId===g.id&&r.status==='Pending')};});
 const activity=all_('Activity Log');
 const privateReservations=[...new Map([...mine,...transfers].map(r=>[r.id,r])).values()].map(r=>{const g=allGear.find(x=>x.id===r.gearId)||{},owner=members.find(x=>x.id===g.ownerId)||{},b=members.find(x=>x.id===r.borrowerId)||{},allowed=['Approved','Checked out','Return pending','Returned'].includes(r.status)||r.transferFrom;const from=transfers.find(x=>x.id===r.id),prev=from&&reservations.find(x=>x.id===from.transferFrom),out=prev&&members.find(x=>x.id===prev.borrowerId);const pickupId=pickupCustodian_(g,r),returnId=returnCustodian_(g,r),pickupMember=members.find(x=>x.id===pickupId)||{},returnMember=members.find(x=>x.id===returnId)||{};const isTransferOnly=!related.has(r.id);const safe=isTransferOnly?{id:r.id,gearId:r.gearId,borrowerId:r.borrowerId,status:r.status,quantity:qty_(r),start:r.start,end:r.end,transferFrom:r.transferFrom,transferReleased:r.transferReleased,transferReceived:r.transferReceived,transferLocation:r.transferLocation,transferAt:r.transferAt}:r;return {...safe,...(!isTransferOnly?{timeline:reservationTimeline_(r,activity,members)}:{}),quantity:qty_(r),gearName:g.product,gearOwner:g.ownerId,ownerName:owner.name,pickupCustodianId:pickupId,pickupCustodianName:pickupMember.name,returnCustodianId:r.returnCustodyState==='Requested'?r.returnCustodianId:returnId,returnCustodianName:returnMember.name,pickupCustodianPhone:allowed?pickupMember.phone:'',returnCustodianPhone:allowed?returnMember.phone:'',borrowerName:b.name,borrowerStatus:effectiveStatus_(b),ownerEmail:allowed?owner.email:'',ownerPhone:allowed?owner.phone:'',borrowerEmail:allowed?b.email:'',borrowerPhone:allowed?b.phone:'',transferOutgoingName:out?.name||'',transferOutgoingPhone:out?.phone||'',transferOutgoingEmail:out?.email||''};});
 const calendar=reservations.filter(r=>gids.has(r.gearId)&&blocking_(r)).map(r=>({gearId:r.gearId,start:r.start,end:r.end,status:r.status,quantity:qty_(r),custodianId:pickupCustodian_(allGear.find(g=>g.id===r.gearId),r),custodyOutgoing:['Requested','Accepted'].includes(r.returnCustodyState)&&!!r.returnCustodianId,overdue:activeLoan_(r)&&day_(r.end)<day_(today_())}));const blocks=allBlocks.filter(x=>gids.has(x.gearId)).map(x=>({id:x.id,gearId:x.gearId,start:x.start,end:x.end,quantity:qty_(x)}));
 const coreData=core?{lendingOverview:lendingOverview_(m,reservations,allGear,members),members:members.map(x=>({id:x.id,name:x.name,role:x.role,status:effectiveStatus_(x),suspendedUntil:x.suspendedUntil,strikes:all_('Strikes').filter(t=>t.borrowerId===x.id).length})),nominations:all_('Guest Nominations'),votes:all_('Membership Votes'),strikes:all_('Strikes'),reviewReservations:reservations.filter(r=>ownG.some(g=>g.id===r.gearId)&&r.approvedAt).map(r=>({id:r.id,gearId:r.gearId,start:r.start,end:r.end,status:r.status,quantity:qty_(r),cancelledAt:r.cancelledAt||''}))}:{};
 return {schemaVersion:SCHEMA_VERSION,mapsPolicyUrl:mapsPolicyUrl_(),me,gear:publicGear,reservations:privateReservations,calendar,blocks,categories:orderedCategories_(admin?allGear:null),categoryManagement:admin,centres:centres.filter(c=>c.memberId===m.id).map(c=>c.centre),settings:settings_(),agreement:agreement_(),today:today_(),earliestPickup:Utilities.formatDate(new Date(Date.now()+Number(settings_().advanceHours)*3600000),'America/Toronto','yyyy-MM-dd'),...coreData,...(admin?{activity:activity.slice(-100).reverse(),invitations:all_('Invitations').map(({tokenHash,...i})=>i),agreements:all_('Agreement History')}:{}),myStrikes:all_('Strikes').filter(s=>s.borrowerId===m.id)};
}
/** Community lending status is a read-only projection, separate from party-specific reservations.
 * No contact details, trip purpose, private notes, exact meeting addresses, inspection data or history.
 */
function lendingOverview_(m,reservations,gear,members){
 if(!core_(m))return [];
 const gearById=new Map(gear.map(g=>[g.id,g])),nameById=new Map(members.map(x=>[x.id,x.name])),name=id=>nameById.get(id)||'Former or unknown member';
 return reservations.filter(r=>['Pending','Approved','Checked out','Return pending'].includes(r.status)&&gearById.has(r.gearId)&&visible_(m,gearById.get(r.gearId))).map(r=>{
  const g=gearById.get(r.gearId),pickup=pickupCustodian_(g,r),ret=r.returnCustodyState==='Requested'&&r.returnCustodianId?r.returnCustodianId:returnCustodian_(g,r);
  return {id:r.id,basketId:r.basketId||'',gearName:g.product,gearOwner:g.ownerId,ownerName:name(g.ownerId),borrowerId:r.borrowerId,borrowerName:name(r.borrowerId),quantity:qty_(r),status:r.status,start:r.start,end:r.end,pickupAt:r.pickupAt||'',transferAt:r.transferAt||'',returnAt:r.returnAt||'',pickupCustodianId:pickup,pickupCustodianName:name(pickup),returnCustodianId:ret,returnCustodianName:name(ret),returnCustodyState:r.returnCustodyState||'',extensionStatus:r.extensionStatus||'',cancellationStatus:r.cancellationStatus||'',rescheduleStatus:r.rescheduleStatus||'',missedPickup:missedPickup_(r)};
 });
}
function action(session,name,p){return lock_(()=>{assertSchema_();const m=member_(session);p=p||{};assert_(typeof p==='object'&&!Array.isArray(p),'Invalid request.');const admin=core_(m)&&m.role==='Admin';switch(name){
 case 'saveGear':return saveGear_(m,p);
 case 'photo':return setPhoto_(m,p);
 case 'gearStatus':return gearStatus_(m,p);
 case 'blackout':return blackout_(m,p);
 case 'clearBlackout':return clearBlackout_(m,p);
 case 'basket':return basket_(m,p);
 case 'reservation':return reservation_(m,p);
 case 'transfer':return transfer_(m,p);
 case 'nominate':return nominate_(m,p);
 case 'vote':return vote_(m,p);
 case 'strike':return strike_(m,p);
 case 'guestStatus':return guestStatus_(m,p);
 case 'reinstate':return reinstateVote_(m,p);
 case 'profile':return saveProfile_(m,p);
 case 'profilePhoto':return saveProfilePhoto_(m,p);
 case 'custody':return authorizeCustody_(m,p);
 case 'custodyMove':return moveCustody_(m,p);
 case 'accept':return accept_(m,p);
 case 'inviteCore':assert_(admin,'Administrator required.');return invite_(m,p.email,'Core');
 case 'resend':assert_(admin||core_(m),'Core required.');{const i=find_('Invitations',p.id);assert_(i.role==='Guest'||admin,'Administrator required.');assert_(!i.usedAt,'Already used.');i.expiresAt=now_();write_('Invitations',i);return invite_(m,i.email,i.role,i.nominationId);}
 case 'removeCore':assert_(admin,'Administrator required.');{const b=find_('Members',p.id);assert_(b.role==='Core'&&b.id!==m.id,'Only other core members can be removed.');assert_(!all_('Inventory').some(g=>{const move=custodyMove_(g);return move&&[move.from,move.to].includes(b.id);}), 'Resolve outstanding custody transfers first.');assert_(!all_('Inventory').some(g=>custody_(g).some(c=>c.memberId===b.id&&c.memberId!==g.ownerId&&c.quantity)),'Resolve temporary equipment custody first.');assert_(!all_('Reservations').some(r=>r.returnCustodianId===b.id&&['Requested','Accepted'].includes(r.returnCustodyState)&&activeLoan_(r)),'Resolve authorized returns first.');assert_(!all_('Reservations').some(r=>activeLoan_(r)&&(r.borrowerId===b.id||all_('Inventory').some(g=>g.id===r.gearId&&g.ownerId===b.id))),'Resolve all active loans first.');assert_(!all_('Reservations').some(r=>['Pending','Approved'].includes(r.status)&&(r.borrowerId===b.id||all_('Inventory').some(g=>g.id===r.gearId&&g.ownerId===b.id))),'Resolve all reservations first.');b.status='Removed';write_('Members',b);all_('Inventory').filter(g=>g.ownerId===b.id).forEach(g=>{g.archived=true;g.status='Unavailable';write_('Inventory',g);});log_(m,'Core member removed',b.id);return true;}
 case 'settings':assert_(admin,'Administrator required.');{const current=settings_();Object.entries(p).forEach(([k,v])=>{assert_(Object.prototype.hasOwnProperty.call(DEFAULTS,k)&&k!=='agreementVersion'&&Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=365,'Invalid setting.');});Object.entries(p).forEach(([key,value])=>write_('Settings',{key,value:Number(value),description:'Administrator setting'}));log_(m,'Settings updated','Settings',JSON.stringify(p));return true;}
 case 'category':assert_(admin,'Administrator required.');return manageCategory_(m,p);
 case 'agreement':assert_(admin,'Administrator required.');{const version=requiredText_(p.version,30),text=requiredText_(p.text,40000);assert_(!all_('Agreement History').some(x=>String(x.version)===version),'Version exists.');write_('Agreement History',{version,text,publishedAt:now_()});write_('Settings',{key:'agreementVersion',value:version,description:'Current agreement version'});log_(m,'Agreement published',version);return true;}
 default:throw Error('Unsupported operation.');
}});}
function reminders_(){const cfg=settings_(),now=Date.now(),members=all_('Members'),gear=all_('Inventory'),rs=all_('Reservations');for(const r of rs){const g=gear.find(g=>g.id===r.gearId);if(!g)continue;const b=members.find(m=>m.id===r.borrowerId),o=members.find(m=>m.id===g.ownerId);
 if(missedPickup_(r,now)&&r.cancellationStatus!=='Pending'){const holder=members.find(m=>m.id===pickupCustodian_(g,r));[...new Set([b,o,holder])].filter(Boolean).forEach(m=>notify_(m,'Missed pickup',qty_(r)+' × '+g.product+' has not been checked out. Review the reservation to reschedule or cancel.',r.id+':missed-pickup:'+(r.transferAt||r.pickupAt||r.start)));}
 if(r.status==='Approved'&&r.pickupAt){const h=(new Date(r.pickupAt)-now)/3600000;if(h>=0&&h<=Number(cfg.pickupReminderHours)){[b,o].forEach(m=>notify_(m,'Upcoming pickup',qty_(r)+' × '+g.product+' pickup is approaching.',r.id+':pickup:'+r.pickupAt));}}
 if(activeLoan_(r)){const due=r.returnAt?new Date(r.returnAt):Utilities.parseDate(r.end+' 23:59','America/Toronto','yyyy-MM-dd HH:mm'),h=(due-now)/3600000;
 if(h>=0&&h<=Number(cfg.returnReminderHours))notify_(b,'Upcoming return',qty_(r)+' × '+g.product+' return is approaching.',r.id+':return:'+r.end);
 if(h<0){[b,o].forEach(m=>notify_(m,'Overdue equipment',qty_(r)+' × '+g.product+' is overdue.',r.id+':overdue:'+today_()));}}
 }for(const n of all_('Guest Nominations').filter(x=>x.status==='Pending'))if((now-new Date(n.createdAt))/3600000>=Number(cfg.nominationReminderHours)){const votes=all_('Membership Votes').filter(v=>v.nominationId===n.id);members.filter(core_).filter(m=>!votes.some(v=>v.voterId===m.id)).forEach(m=>notify_(m,'Nomination reminder','A guest nomination awaits your vote.',n.id+':reminder:'+today_()));}}

function reservationTimeline_(r,activity,members){
 const labels={'Borrowing request':'Request submitted','Approve':'Request approved','Decline':'Request declined','Cancel':'Borrower cancelled','Owner cancel':'Owner cancelled','Request cancellation':'Cancellation requested','Approve cancellation':'Cancellation approved','Decline cancellation':'Cancellation declined','Withdraw cancellation':'Cancellation withdrawn','Reschedule pickup':'Pickup rescheduled','Request reschedule':'Reschedule requested','Approve reschedule':'Reschedule approved','Decline reschedule':'Reschedule declined','Withdraw reschedule':'Reschedule withdrawn','Arrange':'Handover arrangements updated','Checkout':'Equipment checked out','Acknowledge':'Receipt acknowledged','Return pending':'Return requested','Return':'Return confirmed','Extend':'Extension approved','Request extension':'Extension requested','Approve extension':'Extension approved','Decline extension':'Extension declined','Withdraw extension':'Extension withdrawn','Transfer Authorize':'Direct transfer authorized','Transfer Release':'Transfer released','Transfer Receive':'Transfer received','Transfer Finalize':'Transfer finalized','Custody Authorize':'Alternate return recipient requested','Custody Accept':'Alternate return recipient accepted','Custody Decline':'Alternate return recipient declined','Custody Cancel':'Alternate return recipient cancelled','Custody transferred':'Equipment custody transferred'};
 const events=activity.filter(a=>a.recordId===r.id&&Object.prototype.hasOwnProperty.call(labels,a.action)).map(a=>({at:a.timestamp,label:labels[a.action],actor:members.find(m=>m.id===a.actorId)?.name||'',date:['Request extension','Approve extension','Decline extension','Withdraw extension'].includes(a.action)&&/^\d{4}-\d{2}-\d{2}$/.test(a.detail)?a.detail:''}));
 for(const [k,label] of [['createdAt','Request submitted'],['approvedAt','Request approved'],['actualCheckout','Equipment checked out'],['actualReturn','Return confirmed']])if(r[k]&&!events.some(e=>e.label===label))events.push({at:r[k],label,actor:'',date:''});
 return events.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
}
function getMapsPickerConfig(session,id){
 assertSchema_();const m=member_(session),r=find_('Reservations',id),g=find_('Inventory',r.gearId);assert_(core_(m)&&(g.ownerId===m.id||pickupCustodian_(g,r)===m.id||returnCustodian_(g,r)===m.id),'Only authorized handover members can use the location picker.');assert_(blocking_(r),'Only active reservations have a location picker.');
 const key=prop_('MAPS_BROWSER_KEY');assert_(key,'Google Maps is not configured. Enter the meeting location manually.');
 return {key,policyUrl:mapsPolicyUrl_()};
}
// Read-only map lookup for the parties who already have access to agreed arrangements.
function getMapsDisplayConfig(session,id){
 assertSchema_();const m=member_(session),r=find_('Reservations',id),g=find_('Inventory',r.gearId);
 assert_(r.borrowerId===m.id||core_(m)&&(g.ownerId===m.id||pickupCustodian_(g,r)===m.id||returnCustodian_(g,r)===m.id),'Only reservation participants can view map details.');
 assert_(blocking_(r),'Only active reservations have map details.');
 assert_((r.pickupAt&&(r.pickupPlaceId||r.pickupPin))||(r.returnAt&&(r.returnPlaceId||r.returnPin)),'No saved map location.');
 const key=prop_('MAPS_BROWSER_KEY');assert_(key,'Google Maps is not configured.');
 return {key,policyUrl:mapsPolicyUrl_()};
}
function mapsPolicyUrl_(){const configured=prop_('MAPS_POLICY_URL');return /^https:\/\/[^\s]+$/.test(configured)?configured:newSiteOn_()?SITE_ADDRESS+'maps-policy.html':prop_('WEB_APP_URL')+'?policy=maps';}
function mapsPolicyPage_(){
 const logo=include_('Index').match(/<img[^>]+src="data:image\/[^"]+"[^>]*>/)?.[0]||'';
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SRO Gear Lending Library — Maps terms and privacy</title><link href="https://fonts.googleapis.com/css2?family=Lexend:wght@500;600;700&family=Open+Sans:wght@400;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">'+include_('Styles')+'</head><body><header class="top"><div class="brand">'+logo+'<div><h1>SRO Gear Lending Library</h1><p>Maps terms and privacy</p></div></div></header><main style="max-width:920px"><h2 class="page-title">Maps terms and privacy</h2><h3>Terms of use</h3><p>The Gear Lending Library is a private community lending service. Members must comply with the borrowing agreement. The optional Google Maps location picker is subject to <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">Google Maps additional terms</a> and <a href="https://policies.google.com/terms" target="_blank" rel="noopener">Google Terms of Service</a>. Confirm meeting details directly with the equipment owner. Map results may be inaccurate.</p><h3>Privacy</h3><p>When the owner elects to use the optional map picker, search terms and interactions are sent to Google Maps, which handles them under the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a>. The Gear Lending Library stores the owner-entered meeting description and either a Google Place ID or a meeting pin chosen by the owner. When reservation participants view an agreed map location, its stored place ID or pin is sent to Google Maps to retrieve the current name or address. Google-provided results are displayed temporarily and are not stored by the library. The reservation parties can see those arrangements; the administrator maintains the private database. Manual entry is available without using the picker. Contact the Gear Lending Library administrator about access or corrections to your information.</p></main></body></html>';
 return HtmlService.createHtmlOutput(html).setTitle('SRO Gear Lending Library — Maps terms and privacy');
}


// Category names are the existing sheet keys. Keep the integration's primary
// category untouched on linked equipment until both apps agree on a mapping.
function orderedCategories_(inventory){
 const categories=all_('Categories');let order=[];
 try{order=JSON.parse(String(settings_().categoryOrder||'[]'));if(!Array.isArray(order))order=[];}catch(_){}
 const rank=name=>{const i=order.indexOf(name);return i<0?Number.MAX_SAFE_INTEGER:i;};
 return categories.sort((a,b)=>rank(a.name)-rank(b.name)).map(c=>inventory?{...c,
  itemCount:inventory.filter(g=>gearCategories_(g).includes(c.name)).length,
  linkedPrimaryCount:inventory.filter(g=>g.category===c.name&&g.plannerLink).length}:c);
}
function manageCategory_(m,p){
 const list=orderedCategories_(null),names=list.map(c=>c.name),op=p.operation||'save';
 const palette=CATEGORY_DEFAULTS.map(c=>[c.textColour,c.backgroundColour,c.borderColour]);
 const saveOrder=order=>write_('Settings',{key:'categoryOrder',value:JSON.stringify(order),description:'Library category display order'});
 if(op==='reorder'){
  assert_(Array.isArray(p.order)&&p.order.length===names.length&&new Set(p.order).size===names.length&&p.order.every(n=>names.includes(n)),'Category list changed. Refresh and try again.');
  saveOrder(p.order);log_(m,'Categories reordered','Categories');return true;
 }
 const old=String(p.original||''),existing=list.find(x=>x.name===old);
 if(old)assert_(existing,'Category no longer exists. Refresh and try again.');
 assert_(['save','merge','delete'].includes(op),'Unknown category operation.');
 let name='',colour;
 if(op==='save'){
  name=requiredText_(p.name,50).trim();
  assert_(!names.some(n=>n!==old&&n.toLowerCase()===name.toLowerCase())||(!Object.prototype.hasOwnProperty.call(p,'original')&&!old&&names.includes(name)),'A category with that name already exists.');
  colour=palette[Number(p.palette)];assert_(colour,'Choose an approved palette colour.');
  // Existing clients use a save without an original name to update a colour.
  if(!old||old===name){write_('Categories',{name,textColour:colour[0],backgroundColour:colour[1],borderColour:colour[2]});log_(m,'Category updated',name);return true;}
 }else{
  assert_(existing&&names.length>1,'Keep at least one category.');
  name=String(p.target||'');assert_(!name||name!==old&&names.includes(name),'Choose a different existing category.');
  if(op==='merge')assert_(name,'Choose a category to merge into.');
 }
 const affected=all_('Inventory').filter(g=>gearCategories_(g).includes(old));
 assert_(!affected.some(g=>g.category===old&&g.plannerLink),'This category is the primary category of linked Trip Planner equipment. Coordinate changes with the Trip Planner first.');
 assert_(name||!affected.some(g=>g.category===old),'Choose a replacement category for equipment using this primary category.');
 // Every validation happens before writes. Add replacement first, then
 // reassign records, then remove old category so references stay valid.
 if(op==='save')write_('Categories',{name,textColour:colour[0],backgroundColour:colour[1],borderColour:colour[2]});
 for(const g of affected){
  const extras=extraCategories_(g).map(x=>x===old?name:x).filter(Boolean);
  if(g.category===old)g.category=name;
  g.additionalCategories=JSON.stringify([...new Set(extras.filter(x=>x!==g.category))]);
  write_('Inventory',g);
 }
 const sheet=tab_('Categories'),rows=sheet.getRange(6,2,sheet.getLastRow()-5,1).getValues(),index=rows.findIndex(r=>String(r[0])===old);
 assert_(index>=0,'Category no longer exists.');sheet.deleteRow(index+6);
 saveOrder(names.map(n=>n===old?(op==='save'?name:''):n).filter(Boolean));
 log_(m,'Category '+op,old,name);return true;
}
