function day_(v){const s=String(v||'').slice(0,10);assert_(/^\d{4}-\d{2}-\d{2}$/.test(s),'Invalid date.');const d=new Date(s+'T00:00:00Z');assert_(!isNaN(d)&&d.toISOString().slice(0,10)===s,'Invalid date.');return d.getTime()/86400000;}
function today_(){return Utilities.formatDate(new Date(),'America/Toronto','yyyy-MM-dd');}
function range_(a,b){assert_(day_(b)>=day_(a),'Return must not precede pickup.');return day_(b)-day_(a)+1;}
function overlap_(a,b,c,d){return day_(a)<=day_(d)&&day_(b)>=day_(c);}
function blocking_(r){return ['Approved','Checked out','Return pending'].includes(r.status);}
function checkCooldown_(g,b,start,end,rs,exclude,policy){
 for(const r of rs.filter(x=>x.gearId===g.id&&x.id!==exclude&&x.borrowerId===b.id&&(blocking_(x)||x.status==='Returned'))){
  const previous=r.actualReturn?Utilities.formatDate(new Date(r.actualReturn),'America/Toronto','yyyy-MM-dd'):r.end,cd=Number(policy.cooldownDays);
  const priorOverdue=activeLoan_(r)&&day_(r.end)<day_(today_());
  assert_((!priorOverdue&&day_(start)>day_(previous)+cd)||day_(end)+cd<day_(r.start),'Same-item borrower cooldown conflicts.');
 }
}
function daysConflict_(g,b,start,end,exclude='',policy=settings_(),checkAdvance=true,quantity=1){
 const n=range_(start,end),q=integerQty_(quantity,1,qty_(g));
 assert_(n<=Number(policy.maxDays),'Loan exceeds maximum duration.');
 if(checkAdvance){const earliest=new Date(Date.now()+Number(policy.advanceHours)*3600000);assert_(day_(start)>=day_(Utilities.formatDate(earliest,'America/Toronto','yyyy-MM-dd')),'Pickup must be on or after the earliest available pickup date.');}
 assert_(lendableQty_(g)>0,'Equipment unavailable.');
 const rs=all_('Reservations'),blocks=all_('Blackouts'),first=start<today_()?today_():start;
 assert_(first<=end,'Reservation is in the past.');
 assert_(capacityAvailable_(g,first,end,rs,blocks,exclude)>=q,'Quantity conflicts with another reservation, owner blackout, maintenance or overdue loan.');
 checkCooldown_(g,b,start,end,rs,exclude,policy);
}
function checkoutCapacity_(g,r,excludeActive=''){
 const rs=all_('Reservations'),today=today_();
 const holder=pickupCustodian_(g,r),c=custodyRow_(g,holder);
 const active=activeQty_(rs.filter(x=>x.gearId===g.id&&x.id!==r.id&&x.id!==excludeActive&&pickupCustodian_(g,x)===holder));
 const blocked=all_('Blackouts').filter(x=>x.gearId===g.id&&x.start<=today&&today<=x.end).reduce((n,x)=>n+qty_(x),0);
 const move=custodyMove_(g),moving=move&&move.from===holder?move.quantity-move.maintenance:0;
 assert_(Math.min(lendableQty_(g),c.quantity-c.maintenance-moving)-active-blocked>=qty_(r),'Insufficient physical stock for the full booking. Resolve overdue loans or maintenance first.');
}
function basket_(m,p){assert_(eligible_(m),'Active membership and current agreement required.');const ids=[...new Set(p.ids||[])];assert_(ids.length&&ids.length<=200,'Select equipment.');const batch=id_(),s=settings_(),requests=[];ids.forEach(id=>{const g=find_('Inventory',id);assert_(visible_(m,g)&&g.ownerId!==m.id,'Equipment unavailable to you.');const q=integerQty_((p.quantities||{})[id]??1,1,qty_(g));daysConflict_(g,m,p.start,p.end,'',s,true,q);assert_(!all_('Reservations').some(r=>r.gearId===id&&r.borrowerId===m.id&&r.status==='Pending'&&overlap_(p.start,p.end,r.start,r.end)),'Duplicate pending request.');const centre=String((p.centres||{})[id]||'No preference');const holder=String((p.custodians||{})[id]||g.ownerId);assert_(core_(find_('Members',holder))&&custodyCapacity_(g,holder,p.start,p.end)>=q,'The selected custodian does not have enough stock for these dates.');assert_(['No preference','Other by arrangement'].includes(centre)||all_('Handover Centres').some(c=>c.memberId===holder&&c.centre===centre),'Invalid handover preference.');requests.push({pickupCustodianId:holder===g.ownerId?'':holder,id:id_(),basketId:batch,gearId:id,quantity:q,borrowerId:m.id,start:p.start,end:p.end,purpose:requiredText_(p.purpose,300),preferredCentre:centre,status:'Pending',createdAt:now_(),policyMax:s.maxDays,policyCooldown:s.cooldownDays,policyCancel:s.cancelHours});});requests.forEach(r=>{write_('Reservations',r);log_(m,'Borrowing request',r.id);const g=find_('Inventory',r.gearId);notify_(find_('Members',g.ownerId),'Borrowing request',m.name+' requested '+qty_(r)+' × '+g.product+' for '+r.start+' to '+r.end+'.',r.id+':request');});return batch;}
// An explicit appointment becomes missed at its scheduled time; an unscheduled pickup
// is missed only after its Toronto calendar date. No stock or loan status is changed.
function missedPickup_(r,now=Date.now(),today=today_()){
 if(r.status!=='Approved'||!uncollected_(r))return false;
 const date=r.transferFrom&&r.transferAt?r.transferAt:r.pickupAt;
 return Boolean(r.start&&r.start<today||date&&Number.isFinite(Date.parse(date))&&Date.parse(date)<now);
}
function cancellationDeadlinePassed_(r,s,now=Date.now()){
 const pickup=r.pickupAt?Date.parse(r.pickupAt):Utilities.parseDate(r.start+' 00:00','America/Toronto','yyyy-MM-dd HH:mm').getTime();
 return pickup-now<Number(r.policyCancel||s.cancelHours)*3600000;
}
function uncollected_(r){return ['Pending','Approved'].includes(r.status)&&!r.actualCheckout&&!r.transferReleased&&!r.transferReceived;}
function resolveCancellation_(r,status){if(r.cancellationStatus==='Pending'){r.cancellationStatus=status;r.cancellationResolvedAt=now_();}}
function notifyPickupMember_(g,r,subject,body){
 const holder=pickupCustodian_(g,r);if(holder!==g.ownerId)notify_(find_('Members',holder),subject,body);
}
function reschedulePickup_(m,r,g,b,p,policy){
 assert_(core_(m)&&m.id===g.ownerId&&uncollected_(r)&&missedPickup_(r),'Only the owner may reschedule an uncollected missed pickup.');
 assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request before rescheduling.');
 assert_(!r.transferFrom,'Cancel the uncollected direct-transfer booking and make a new reservation instead.');
 assert_(r.rescheduleStatus!=='Pending','Resolve the reschedule request first.');
 assert_(p.confirmAgreed===true,'Confirm the new dates were agreed with the borrower.');
 validatePickupDates_(r,g,b,p,policy);return applyPickupDates_(m,r,g,b,p,'Reschedule pickup');
}
function validatePickupDates_(r,g,b,p,policy){
 assert_(eligible_(b)&&visible_(b,g),'Borrower is not eligible for this equipment.');
 assert_(typeof p.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.start)&&typeof p.end==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(p.end),'Enter valid pickup and return dates.');
 assert_(day_(p.start)>=day_(today_()),'Choose a pickup date of today or later.');
 daysConflict_(g,b,p.start,p.end,r.id,policy,false,qty_(r));
 const holder=pickupCustodian_(g,r);
 assert_(core_(find_('Members',holder)),'Pickup custodian inactive.');
 assert_(custodyCapacity_(g,holder,p.start,p.end,all_('Reservations'),all_('Blackouts'),r.id)>=qty_(r),'Custodian stock conflicts with another booking.');
 assert_(p.start!==r.start||p.end!==r.end,'Choose different reservation dates.');
}
function closeReschedule_(r,status='Closed'){if(r.rescheduleStatus==='Pending'){r.rescheduleStatus=status;r.rescheduleResolvedAt=now_();}}
function applyPickupDates_(m,r,g,b,p,action){
 const previous=r.start+' – '+r.end;
 r.start=p.start;r.end=p.end;closeExtension_(r);
 for(const k of ['pickupAt','pickupCentre','pickupLocation','pickupNotes','pickupPlaceId','pickupPin','returnAt','returnCentre','returnLocation','returnHandoverNotes','returnPlaceId','returnPin'])r[k]='';
 write_('Reservations',r);log_(m,action,r.id,previous+' → '+r.start+' – '+r.end);
 const message=g.product+' — new dates '+r.start+' to '+r.end+'. Arrange new pickup and return appointments.';
 notify_(b,'Pickup rescheduled',message);notifyPickupMember_(g,r,'Pickup rescheduled',message);return true;
}
function reservation_(m,p){const r=find_('Reservations',p.id),g=find_('Inventory',r.gearId),b=find_('Members',r.borrowerId),isOwner=core_(m)&&g.ownerId===m.id,isBorrower=r.borrowerId===m.id,isPickup=core_(m)&&pickupCustodian_(g,r)===m.id,isReturn=core_(m)&&returnCustodian_(g,r)===m.id;assert_(isOwner||isBorrower||isPickup||isReturn,'Not authorized.');const s=settings_(),policy={maxDays:r.policyMax||s.maxDays,cooldownDays:r.policyCooldown||s.cooldownDays,advanceHours:s.advanceHours};
 switch(p.action){
 case 'Approve':assert_(isOwner&&r.status==='Pending'&&eligible_(b)&&visible_(b,g),'Only owner can approve eligible requests.');assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request first.');daysConflict_(g,b,r.start,r.end,r.id,policy,false,qty_(r));assert_(custodyCapacity_(g,pickupCustodian_(g,r),r.start,r.end,all_('Reservations'),all_('Blackouts'),r.id)>=qty_(r),'Custodian stock conflicts with another booking.');assert_(core_(find_('Members',pickupCustodian_(g,r))),'Pickup custodian inactive.');assert_(day_(r.start)>=day_(today_()),'Pickup date has passed.');r.status='Approved';r.approvedAt=now_();if(pickupCustodian_(g,r)!==g.ownerId)notify_(find_('Members',pickupCustodian_(g,r)),'Pickup arrangements required',g.product+' has an approved reservation.');notify_(b,'Reservation approved',qty_(r)+' × '+g.product+' approved. Coordinate handover with owner.',r.id+':approved');break;
 case 'Decline':assert_(isOwner&&r.status==='Pending','Only owner can decline.');r.status='Declined';notify_(b,'Request declined',g.product+' request declined.');break;
 case 'Cancel':assert_(isBorrower&&uncollected_(r),'Cannot cancel a loan in possession.');assert_(!cancellationDeadlinePassed_(r,s),'Cancellation deadline passed; contact owner.');r.status='Cancelled';r.cancelledAt=now_();notify_(find_('Members',g.ownerId),'Reservation cancelled',g.product+' reservation cancelled.');break;
 case 'Owner cancel':assert_(isOwner&&uncollected_(r),'Only owner can cancel an uncollected reservation.');resolveCancellation_(r,'Approved');requiredText_(p.reason,500);r.status='Cancelled';r.cancelledAt=now_();notify_(b,'Reservation cancelled',g.product+' cancelled: '+p.reason);break;
 case 'Request cancellation':{
  assert_(isBorrower&&uncollected_(r),'Only the borrower can request cancellation of an uncollected reservation.');
  assert_(cancellationDeadlinePassed_(r,s),'Use automatic cancellation before the deadline.');
  assert_(r.cancellationStatus!=='Pending','A cancellation request is already pending.');
  closeReschedule_(r);r.cancellationStatus='Pending';r.cancellationRequestedAt=now_();r.cancellationResolvedAt='';r.cancellationNote=optionalText_(p.note,500);
  write_('Reservations',r);log_(m,p.action,r.id);notify_(find_('Members',g.ownerId),'Cancellation requested',g.product+' — the borrower requested cancellation. Review the reservation.');return true;
 }
 case 'Approve cancellation':
 case 'Decline cancellation':
 case 'Withdraw cancellation':{
  assert_(uncollected_(r)&&r.cancellationStatus==='Pending','No pending cancellation request.');
  assert_(p.action==='Withdraw cancellation'?isBorrower:isOwner,'Only the borrower can withdraw; only the owner can decide.');
  const decision=p.action==='Approve cancellation'?'Approved':p.action==='Decline cancellation'?'Declined':'Withdrawn';
  resolveCancellation_(r,decision);
  if(decision==='Approved'){r.status='Cancelled';r.cancelledAt=now_();closeExtension_(r);closeReschedule_(r);}
  write_('Reservations',r);log_(m,p.action,r.id);
  notify_(decision==='Withdrawn'?find_('Members',g.ownerId):b,'Cancellation '+decision.toLowerCase(),g.product+' — '+(decision==='Approved'?'reservation cancelled.':'reservation remains in effect.'));
  if(decision==='Approved'){notifyPickupMember_(g,r,'Reservation cancelled',g.product+' — pickup is no longer required.');if(r.transferFrom){const prev=find_('Reservations',r.transferFrom);notify_(find_('Members',prev.borrowerId),'Direct transfer cancelled',g.product+' — contact the owner to arrange return.');}}
  return true;
 }
 case 'Reschedule pickup':return reschedulePickup_(m,r,g,b,p,policy);
 case 'Request reschedule':{
  assert_(isBorrower&&r.status==='Approved'&&uncollected_(r)&&!r.transferFrom,'Only the borrower can request new dates for an approved, uncollected reservation without direct transfer.');
  assert_(r.cancellationStatus!=='Pending'&&r.extensionStatus!=='Pending'&&r.rescheduleStatus!=='Pending','Resolve the existing request first.');
  validatePickupDates_(r,g,b,p,policy);
  r.rescheduleStart=p.start;r.rescheduleEnd=p.end;r.rescheduleStatus='Pending';r.rescheduleRequestedAt=now_();r.rescheduleResolvedAt='';
  write_('Reservations',r);log_(m,p.action,r.id,p.start+' – '+p.end);
  notify_(find_('Members',g.ownerId),'Reschedule requested',g.product+' — proposed dates '+p.start+' to '+p.end+'. Original reservation remains in effect until approved.');return true;
 }
 case 'Approve reschedule':
 case 'Decline reschedule':
 case 'Withdraw reschedule':{
  assert_(r.status==='Approved'&&uncollected_(r)&&r.rescheduleStatus==='Pending','No pending reschedule request.');
  assert_(p.action==='Withdraw reschedule'?isBorrower:isOwner,'Only the borrower can withdraw; only the owner can decide.');
  const proposed={start:r.rescheduleStart,end:r.rescheduleEnd};
  if(p.action==='Approve reschedule'){
   assert_(!r.transferFrom&&r.cancellationStatus!=='Pending'&&r.extensionStatus!=='Pending','Resolve the existing request first.');
   validatePickupDates_(r,g,b,proposed,policy);closeReschedule_(r,'Approved');return applyPickupDates_(m,r,g,b,proposed,p.action);
  }
  closeReschedule_(r,p.action==='Withdraw reschedule'?'Withdrawn':'Declined');
  write_('Reservations',r);log_(m,p.action,r.id,proposed.start+' – '+proposed.end);
  notify_(p.action==='Withdraw reschedule'?find_('Members',g.ownerId):b,'Reschedule '+r.rescheduleStatus.toLowerCase(),g.product+' — original reservation remains in effect.');return true;
 }
 case 'Request extension':{
  assert_(r.rescheduleStatus!=='Pending','Resolve the reschedule request first.');
  assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request first.');
  assert_(isBorrower&&eligible_(b)&&blocking_(r),'Only the current borrower can request an extension.');
  assert_(r.extensionStatus!=='Pending','An extension request is already pending.');
  validateExtension_(r,g,b,p.end,policy);
  r.extensionEnd=p.end;r.extensionStatus='Pending';r.extensionRequestedAt=now_();r.extensionResolvedAt='';r.extensionNote=optionalText_(p.note,500);
  write_('Reservations',r);log_(m,p.action,r.id,r.extensionEnd);notify_(find_('Members',g.ownerId),'Extension requested',g.product+' — proposed return '+r.extensionEnd+'.');return true;
 }
 case 'Withdraw extension':
 case 'Decline extension':
 case 'Approve extension':{
  assert_(blocking_(r)&&r.extensionStatus==='Pending','No pending extension request.');
  assert_(p.action==='Withdraw extension'?isBorrower:isOwner,'Only the borrower can withdraw; only the owner can decide.');
  const requested=r.extensionEnd;
  if(p.action==='Approve extension'){
   assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request first.');
   assert_(eligible_(b),'Borrower is not eligible.');
   validateExtension_(r,g,b,requested,policy);
   r.end=requested;
   if(r.status==='Return pending')r.status='Checked out';
   for(const k of ['returnAt','returnLocation','returnCentre','returnHandoverNotes','returnPlaceId','returnPin'])r[k]='';
   r.extensionStatus='Approved';
  }else r.extensionStatus=p.action==='Withdraw extension'?'Withdrawn':'Declined';
  r.extensionResolvedAt=now_();write_('Reservations',r);if(p.action==='Approve extension')updateStockStatus_(g);log_(m,p.action,r.id,requested);
  notify_(p.action==='Withdraw extension'?find_('Members',g.ownerId):b,'Extension '+r.extensionStatus.toLowerCase(),g.product+' — '+requested+'. Current return date: '+r.end+'.');return true;
 }
 case 'Extend':throw Error('The borrower must request an extension first.');
 case 'Arrange':{
  assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request first.');
  assert_((isOwner||isPickup||isReturn)&&['Approved','Checked out','Return pending'].includes(r.status),'Only an authorized handover participant records arrangements.');
  const changes={};
  for(const prefix of ['pickup','return']){
   const time=p[prefix+'Time'],legacy=p[prefix+'At'];
   if(!time&&!legacy){if(time!==undefined)assert_(!r[prefix+'At']&&!p[prefix+'Location']&&!p[prefix+'Notes'],'Enter the '+prefix+' meeting time.');continue;}
   assert_(!p.onlyIfBlank||!r[prefix+'At'],'This appointment was already arranged. Review it individually.');
   assert_(prefix==='pickup'?isPickup:isReturn,'Only the designated handover member records this arrangement.');
   assert_(prefix==='return'||r.status==='Approved','Pickup already completed.');
   if(prefix==='return')assert_(r.returnCustodyState!=='Requested','Wait for return recipient to answer.');
   const day=prefix==='pickup'?r.start:r.end;
   let dt;
   if(time!==undefined){assert_(/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'Invalid meeting time.');const wall=day+' '+time;dt=Utilities.parseDate(wall,'America/Toronto','yyyy-MM-dd HH:mm');assert_(Utilities.formatDate(dt,'America/Toronto','yyyy-MM-dd HH:mm')===wall,'Invalid Eastern meeting time.');}
   else dt=new Date(legacy);
   assert_(!isNaN(dt),'Invalid appointment.');
   assert_(Utilities.formatDate(dt,'America/Toronto','yyyy-MM-dd')===day,'Appointment must match reservation date.');
   // Advance notice is enforced when the reservation dates are requested.
   // The agreed time only needs to be on the approved pickup date.
   const location=requiredText_(p[prefix+'Location'],2048);
   if(/^https?:\/\//i.test(location))assert_(/^https:\/\/(?:maps\.app\.goo\.gl\/[^\s]+|goo\.gl\/maps\/[^\s]+|(?:www\.)?google\.(?:com|ca)\/maps(?:[/?#][^\s]*)?|maps\.google\.(?:com|ca)(?:[/?#][^\s]*)?)$/i.test(location),'Use a Google Maps share link or enter a meeting location.');
   const placeId=optionalText_(p[prefix+'PlaceId']??r[prefix+'PlaceId'],256),pin=optionalText_(p[prefix+'Pin']??r[prefix+'Pin'],80);
   assert_(!placeId||/^[A-Za-z0-9_-]{1,256}$/.test(placeId),'Invalid Google place ID.');
   assert_(!pin||validPin_(pin),'Invalid map pin coordinates.');
   assert_(!placeId||!pin,'Select either a Google place or a meeting pin.');
   changes[prefix+'At']=dt.toISOString();changes[prefix+'Centre']=requiredText_(p[prefix+'Centre'],100);changes[prefix+'Location']=location;changes[prefix==='return'?'returnHandoverNotes':'pickupNotes']=optionalText_(p[prefix+'Notes'],500);changes[prefix+'PlaceId']=placeId;changes[prefix+'Pin']=pin;
  }
  const changed=Object.keys(changes).filter(k=>String(r[k]||'')!==String(changes[k]||''));
  if(!changed.length)return true;
  Object.assign(r,changes);write_('Reservations',r);log_(m,'Arrange',r.id,'Updated: '+changed.join(', '));notify_(b,'Handover arrangements updated',g.product+' — open your reservation for agreed details.');return true;
 }
 case 'Checkout':
  assert_(isPickup&&r.status==='Approved'&&eligible_(b),'Only the designated pickup member can check out equipment.');
  assert_(r.cancellationStatus!=='Pending','Resolve the cancellation request first.');
  assert_(day_(today_())===day_(r.start),'Checkout must be on approved pickup date.');
  checkCooldown_(g,b,r.start,r.end,all_('Reservations'),r.id,policy);
  checkoutCapacity_(g,r);
  assert_(CONDITIONS.includes(p.condition)&&!['Poor','Requires repair'].includes(p.condition),'Unsafe condition.');
  assert_(p.confirmAll===true,'Confirm the entire quantity is being checked out.');
  closeReschedule_(r);r.status='Checked out';r.actualCheckout=now_();r.checkoutCondition=p.condition;r.checkoutComponents=requiredText_(p.components||'None listed',3000);r.checkoutNotes=optionalText_(p.notes);break;
 case 'Acknowledge':assert_(isBorrower&&activeLoan_(r)&&!r.borrowerAcknowledged,'Borrower acknowledgment unavailable.');r.borrowerAcknowledged=now_();break;
 case 'Return pending':assert_(isBorrower&&r.status==='Checked out','Only current borrower may mark return pending.');r.status='Return pending';notify_(find_('Members',returnCustodian_(g,r)),'Return pending',g.product+' return requested.');break;
 case 'Return':assert_(isReturn&&activeLoan_(r)&&r.returnCustodyState!=='Requested','Only the designated return member confirms return.');assert_(p.confirmAll===true,'Confirm the entire booked quantity has been returned.');closeLoan_(r,g,p);log_(m,p.action,r.id);return true;
 default:throw Error('Invalid reservation action.');
 }if(['Cancelled','Declined'].includes(r.status)){closeExtension_(r);closeReschedule_(r);resolveCancellation_(r,r.status==='Cancelled'?'Approved':'Closed');}write_('Reservations',r);if(['Checkout','Return pending'].includes(p.action))updateStockStatus_(g);log_(m,p.action,r.id);return true;
}
function validPin_(v){if(!/^-?\d{1,3}(?:\.\d{1,7})?,-?\d{1,3}(?:\.\d{1,7})?$/.test(v))return false;const [lat,lng]=v.split(',').map(Number);return Math.abs(lat)<=90&&Math.abs(lng)<=180;}
function validateExtension_(r,g,b,end,policy){
 assert_(typeof end==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&day_(end)>day_(r.end),'Choose a later return date.');
 assert_(day_(today_())<=day_(r.end)&&(!r.returnAt||new Date(r.returnAt).getTime()>=Date.now()),'The existing return deadline has passed. Contact the owner.');
 assert_(!all_('Reservations').some(next=>next.transferFrom===r.id&&next.status==='Approved'&&day_(end)>=day_(next.start)),'Extension conflicts with an authorized direct transfer.');
 daysConflict_(g,b,r.start,end,r.id,policy,false,qty_(r));assert_(custodyCapacity_(g,pickupCustodian_(g,r),r.start,end,all_('Reservations'),all_('Blackouts'),r.id)>=qty_(r),'Custodian stock conflicts with the extension.');
}
function closeExtension_(r){if(r.extensionStatus==='Pending'){r.extensionStatus='Closed';r.extensionResolvedAt=now_();}}
function closeLoan_(r,g,p,transfer=false){
 assert_(CONDITIONS.includes(p.condition),'Select return condition.');
 const q=qty_(r),damaged=transfer?0:integerQty_(p.maintenanceQuantity??(p.maintenance? q:0),0,q,'Units requiring maintenance');
 // Poor/repair applies to all serviceable units in this return; unsafe units must all be withheld.
 assert_(!['Poor','Requires repair'].includes(p.condition)||damaged===q,'If the whole returned booking is unsafe, mark all units for maintenance. For mixed conditions select the condition of the serviceable units and enter damaged quantity.');
 const before={...g},oldR={...r},next={...g,maintenanceQuantity:maintenanceQty_(g)+damaged};
 assert_(next.maintenanceQuantity<=qty_(g),'Maintenance stock exceeds inventory.');
 if(damaged===q&&qty_(g)===q){next.condition=p.condition;}
 else if(damaged===0||!['Poor','Requires repair'].includes(p.condition))next.condition=p.condition;
 closeExtension_(r);r.status='Returned';r.actualReturn=transfer?p.actualTransferAt:now_();r.returnCondition=p.condition;r.returnComponents=requiredText_(p.components||'None listed',3000);r.returnNotes=optionalText_(p.notes);r.maintenanceReturned=damaged;
 // Store the complete booking return, with a single history row.
 applyCustodyReturn_(g,next,r,damaged,transfer);
 const rs=all_('Reservations').filter(x=>x.id!==r.id).concat([r]);
 next.status=stockStatus_(next,rs.filter(x=>x.gearId===g.id));
 try{write_('Inventory',next);write_('Reservations',r);}catch(e){try{write_('Inventory',before);write_('Reservations',oldR);}catch(_){}throw e;}
 Object.assign(g,next);
 if(!all_('Loan History').some(x=>x.reservationId===r.id))write_('Loan History',{id:id_(),reservationId:r.id,gearId:g.id,ownerId:g.ownerId,borrowerId:r.borrowerId,quantity:q,maintenanceReturned:damaged,checkoutAt:r.actualCheckout,returnAt:r.actualReturn,checkoutCondition:r.checkoutCondition,returnCondition:r.returnCondition,checkoutComponents:r.checkoutComponents,returnComponents:r.returnComponents,notes:r.returnNotes});
 notify_(find_('Members',r.borrowerId),'Return confirmed',q+' × '+g.product+' returned.');
 if(!transfer&&returnCustodian_(g,r)!==pickupCustodian_(g,r)){log_(returnCustodian_(g,r),'Custody transferred',r.id,pickupCustodian_(g,r)+' -> '+returnCustodian_(g,r)+'; '+q+' units');notify_(find_('Members',g.ownerId),'Custody transferred',q+' × '+g.product+' returned to the designated core member.');}
 // Discovery of damage must never prevent recording the actual return; alert owner if future commitments are affected.
 if(damaged){const today=today_(),future=rs.filter(x=>x.gearId===g.id&&blocking_(x)&&x.end>=today).map(x=>x.end).sort();
  if(future.length&&capacityAvailable_(g,today,future[future.length-1],rs,all_('Blackouts'))<0)notify_(find_('Members',g.ownerId),'Stock shortage','Maintenance after return of '+g.product+' may affect confirmed reservations. Review dates and quantities.',r.id+':stock-shortage');
 }
}
function transfer_(m,p){const next=find_('Reservations',p.id),g=find_('Inventory',next.gearId);assert_(next.cancellationStatus!=='Pending','Resolve the cancellation request first.');if(p.action==='Authorize'){assert_(next.rescheduleStatus!=='Pending','Resolve the reschedule request first.');owner_(m,g);const prev=find_('Reservations',p.from);assert_(activeLoan_(prev)&&prev.gearId===g.id&&prev.borrowerId!==next.borrowerId&&next.status==='Approved','Transfer requires active and approved loans.');assert_(qty_(prev)===qty_(next),'Direct transfer requires matching entire booking quantities.');assert_(pickupCustodian_(g,prev)===pickupCustodian_(g,next)&&!['Requested','Accepted'].includes(prev.returnCustodyState),'Resolve alternate custody before authorizing direct transfer.');assert_(!all_('Reservations').some(x=>x.id!==next.id&&x.transferFrom===prev.id&&x.status==='Approved'),'Outgoing loan already has an approved transfer.');assert_(day_(next.start)>day_(prev.end),'Conflicting reservation.');const time=new Date(p.at);assert_(!isNaN(time)&&Utilities.formatDate(time,'America/Toronto','yyyy-MM-dd')===next.start,'Transfer date must equal pickup.');next.transferFrom=prev.id;next.transferLocation=requiredText_(p.location,300);next.transferAt=time.toISOString();next.transferReleased='';next.transferReceived='';notify_(find_('Members',prev.borrowerId),'Direct transfer','Owner authorized a direct handover.');notify_(find_('Members',next.borrowerId),'Direct transfer','Owner authorized a direct handover.');}
 else{assert_(next.transferFrom&&next.status==='Approved','No approved transfer.');const prev=find_('Reservations',next.transferFrom);assert_(activeLoan_(prev)&&prev.gearId===g.id&&qty_(prev)===qty_(next),'Original loan closed or transfer quantities differ.');if(p.action==='Release'){assert_(m.id===prev.borrowerId,'Only outgoing borrower confirms.');next.transferReleased=now_();}else if(p.action==='Receive'){assert_(m.id===next.borrowerId&&eligible_(m)&&next.transferReleased,'Outgoing borrower must confirm first.');assert_(day_(today_())===day_(next.start),'Transfer must occur on reservation date.');assert_(CONDITIONS.includes(p.condition),'Select condition.');assert_(p.confirmAll===true,'Confirm the entire transferred quantity.');const borrower=find_('Members',next.borrowerId),settings=settings_();checkCooldown_(g,borrower,next.start,next.end,all_('Reservations'),next.id,{cooldownDays:next.policyCooldown||settings.cooldownDays});next.transferReceived=now_();next.transferCondition=p.condition;next.transferComponents=requiredText_(p.components||'None listed',3000);next.transferNotes=optionalText_(p.notes);notify_(find_('Members',g.ownerId),'Transfer awaiting confirmation','Both borrowers confirmed transfer. Review condition and finalize.');}else if(p.action==='Finalize'){owner_(m,g);assert_(next.transferReleased&&next.transferReceived&&eligible_(find_('Members',next.borrowerId))&&!['Poor','Requires repair'].includes(next.transferCondition),'Transfer incomplete or condition unsafe.');closeLoan_(prev,g,{condition:next.transferCondition,components:next.transferComponents,notes:next.transferNotes,actualTransferAt:next.transferReceived},true);next.actualCheckout=next.transferReceived;next.checkoutCondition=next.transferCondition;next.checkoutComponents=next.transferComponents;next.checkoutNotes=next.transferNotes;next.status='Checked out';}else throw Error('Invalid transfer action.');}
 write_('Reservations',next);if(p.action==='Finalize')updateStockStatus_(g);log_(m,'Transfer '+p.action,next.id);
}
