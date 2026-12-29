/** Read-only v1.8 analytics. Never return raw rows to guests. */
function analytics(session,kind,filters){
 assertSchema_();const m=member_(session);
 assert_(['community','core'].includes(kind),'Invalid report.');
 assert_(kind==='community'||core_(m),'Active core membership required.');
 return analyticsReport_(m,kind,filters||{});
}
function reportDate_(v){if(!v)return '';const d=new Date(v);return isNaN(d)?'':Utilities.formatDate(d,'America/Toronto','yyyy-MM-dd');}
function analyticsReport_(m,kind,f){
 const core=kind==='core',now=today_(),from=String(f.from||''),to=String(f.to||'');
 if(from)day_(from);if(to)day_(to);assert_(!from||!to||from<=to,'End date must not precede start date.');
 const inPeriod=d=>!!d&&(!from||d>=from)&&(!to||d<=to);
 const allGear=all_('Inventory'),members=all_('Members'),reservations=all_('Reservations'),history=all_('Loan History'),activity=all_('Activity Log');
 const count=(a,key)=>a.reduce((n,x)=>n+key(x),0),name=id=>members.find(x=>x.id===id)?.name||'Former or unknown member';
 // Private owner-only equipment is excluded from shared reporting; archived
 // shared cards may still contribute completed historical loans.
 const shared=allGear.filter(g=>['All','Core'].includes(g.access));
 const options={owners:[...new Set(shared.map(g=>g.ownerId))].map(id=>({value:id,label:name(id)})),items:shared.map(g=>({value:g.id,label:g.manufacturer+' '+g.product})),categories:[...new Set(shared.map(g=>g.category))].filter(Boolean).sort()};
 const gear=shared.filter(g=>!core||(!f.owner||g.ownerId===f.owner)&&(!f.item||g.id===f.item)&&(!f.category||g.category===f.category));
 const ids=new Set(gear.map(g=>g.id)),current=gear.filter(g=>!g.archived),memberMap=new Map(members.map(x=>[x.id,x]));
 const roleOK=id=>!core||!f.borrower|| (f.borrower==='Core'?['Core','Admin'].includes(memberMap.get(id)?.role):memberMap.get(id)?.role===f.borrower);
 const rs=reservations.filter(r=>ids.has(r.gearId)&&roleOK(r.borrowerId));
 const map=new Map(history.filter(h=>ids.has(h.gearId)&&roleOK(h.borrowerId)&&h.reservationId).map(h=>[h.reservationId,{...h,id:h.reservationId,actualCheckout:h.checkoutAt,actualReturn:h.returnAt}]));
 rs.filter(r=>r.status==='Returned'&&r.actualReturn).forEach(r=>map.set(r.id,{...(map.get(r.id)||{}),...r}));
 const completed=[...map.values()].filter(r=>inPeriod(reportDate_(r.actualReturn)));
 function duration(r){const a=reportDate_(r.actualCheckout),b=reportDate_(r.actualReturn);return a&&b&&a<=b?day_(b)-day_(a)+1:null;}
 const days=r=>{const n=duration(r);return n===null?0:n*qty_(r);};
 function summarize(list){const valid=list.filter(r=>duration(r)!==null);return {loans:list.length,units:count(list,qty_),unitDays:count(valid,days),durationRecords:valid.length,averageDays:valid.length?Math.round(count(valid,duration)/valid.length*10)/10:null};}
 const totals=summarize(completed),personal=summarize(completed.filter(r=>r.borrowerId===m.id)),monthly={};
 for(const r of completed){const month=reportDate_(r.actualReturn).slice(0,7);const obj=monthly[month]||(monthly[month]={month,loans:0,unitDays:0,newMembers:0});obj.loans++;obj.unitDays+=days(r);}
 // Registration logs (not agreement acceptance dates, which can be overwritten).
 const registrations=new Map();activity.filter(a=>a.action==='Registered').forEach(a=>{const d=reportDate_(a.timestamp);if(d&&(!registrations.has(a.recordId)||d<registrations.get(a.recordId)))registrations.set(a.recordId,d);});
 let joined=0;for(const d of registrations.values())if(inPeriod(d)){joined++;const month=d.slice(0,7);(monthly[month]||(monthly[month]={month,loans:0,unitDays:0,newMembers:0})).newMembers++;}
 const categories=[...new Set(gear.map(g=>g.category))].map(category=>{const gs=gear.filter(g=>g.category===category),ids=new Set(gs.map(x=>x.id));return {label:category||'Uncategorized',units:count(gs.filter(g=>!g.archived),qty_),...summarize(completed.filter(r=>ids.has(r.gearId)))};}).sort((a,b)=>b.loans-a.loans||a.label.localeCompare(b.label));
 const result={totals,personal,inventory:{cards:current.length,units:count(current,qty_),owners:new Set(current.map(g=>g.ownerId)).size},community:{activeMembers:members.filter(x=>effectiveStatus_(x)==='Active').length,joined},monthly:Object.values(monthly).sort((a,b)=>a.month.localeCompare(b.month)),categories};
 // Community view exposes only aggregate counts and the caller's own totals,
 // never role rankings, financial values, identities or disciplinary records.
 if(!core){
  // First recorded save is the best available addition timestamp. No
  // historical inventory creation field exists; only show visible shared cards.
  const first=new Map();activity.filter(a=>a.action==='Equipment saved').forEach(a=>{const d=reportDate_(a.timestamp);if(d&&(!first.has(a.recordId)||d<first.get(a.recordId)))first.set(a.recordId,d);});
  result.community.recent=current.filter(g=>visible_(m,g)&&first.has(g.id)).sort((a,b)=>first.get(b.id).localeCompare(first.get(a.id))).slice(0,4).map(g=>({id:g.id,recorded:first.get(g.id)}));
  return result;
 }
 const requests=rs.filter(r=>inPeriod(reportDate_(r.createdAt))),dueById=new Map(rs.map(r=>[r.id,r]));
 const comparable=completed.filter(r=>{const orig=dueById.get(r.id);return orig&&orig.end&&r.actualReturn;});
 const onTime=comparable.filter(r=>{const orig=dueById.get(r.id);return orig.returnAt?Date.parse(r.actualReturn)<=Date.parse(orig.returnAt):reportDate_(r.actualReturn)<=orig.end;}).length;
 const values=current.filter(g=>g.replacementCAD!==''&&g.replacementCAD!=null&&Number.isFinite(Number(g.replacementCAD)));
 const active=rs.filter(activeLoan_),overdue=active.filter(r=>r.returnAt?Date.parse(r.returnAt)<Date.now():r.end<now);
 const perItem=gear.map(g=>({label:(g.manufacturer+' '+g.product).trim(),owner:name(g.ownerId),category:g.category,stock:g.archived?0:qty_(g),requests:requests.filter(r=>r.gearId===g.id).length,...summarize(completed.filter(r=>r.gearId===g.id))})).sort((a,b)=>b.loans-a.loans||a.label.localeCompare(b.label));
 const owners=[...new Set(gear.map(g=>g.ownerId))].map(id=>{const gs=gear.filter(g=>g.ownerId===id),ids=new Set(gs.map(g=>g.id));return {label:name(id),stock:count(gs.filter(g=>!g.archived),qty_),...summarize(completed.filter(r=>ids.has(r.gearId)))};}).sort((a,b)=>b.stock-a.stock);
 const demand=categories.map(c=>({...c,requests:requests.filter(r=>gear.find(g=>g.id===r.gearId)?.category===c.label).length}));
 return {...result,options,owners,items:perItem,categories:demand,operations:{requests:requests.length,approved:requests.filter(r=>!!r.approvedAt).length,declined:requests.filter(r=>r.status==='Declined').length,cancelled:requests.filter(r=>r.status==='Cancelled').length,pending:requests.filter(r=>r.status==='Pending').length,active:active.length,overdue:overdue.length,onTime,late:comparable.length-onTime,comparable:comparable.length,maintenance:count(current,maintenanceQty_),maintenanceReturned:count(completed,r=>Number(r.maintenanceReturned||0)),conditionRecords:completed.filter(r=>!!r.returnCondition).length,conditionChanged:completed.filter(r=>r.checkoutCondition&&r.returnCondition&&CONDITIONS.indexOf(r.returnCondition)>CONDITIONS.indexOf(r.checkoutCondition)).length,suspendedNow:members.filter(x=>x.role==='Guest'&&effectiveStatus_(x)==='Suspended').length,bannedNow:members.filter(x=>x.role==='Guest'&&x.status==='Banned').length,value:count(values,g=>Number(g.replacementCAD)*qty_(g)),valuedCards:values.length,strikes:all_('Strikes').filter(s=>inPeriod(reportDate_(s.timestamp))&&rs.some(r=>r.id===s.reservationId)).length}};
}
