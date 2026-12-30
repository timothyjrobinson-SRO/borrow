/** Link with the Split Rock Trip Planner's gear shed. Added in v1.11.
 *
 * A member can list gear from their planner gear shed here (the page's "Open Personal gear shed"
 * opens the planner's picker in a window), and the two copies then stay in step. The planner's own
 * Apps Script calls plannerSync with one change at a time:
 *   create  - list a gear shed item here, owned by the member with that Google email
 *   update  - change an item that member owns and that carries the same link
 *   unlink  - stop keeping an item in step (it stays listed)
 * Changes made here reach the planner because the planner reads this Sheet (view access only).
 *
 * There's no member session on these calls, so instead each one is signed: an HMAC-SHA256 of
 * "<time>.<body>" with the secret in Script Properties PLANNER_SECRET (the planner keeps the same secret).
 * Unsigned, old (over 5 minutes) or repeated requests are refused. Everything else goes through
 * saveGear_, so the library's own rules (core membership, agreement, handover centre, categories,
 * quantities, photos) all still apply.
 */
const PLANNER_FIELDS_=['manufacturer','product','category','size','description','condition','access','replacementCAD','storage','components','instructions','notes','quantity'];
function plannerSameText_(a,b){a=String(a);b=String(b);if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function plannerItem_(g){const o={link:String(g.plannerLink||'')};PLANNER_FIELDS_.forEach(k=>o[k]=g[k]===null||g[k]===undefined?'':String(g[k]));o.photoKey=[g.photoId,g.photoId2,g.photoId3].map(x=>String(x||'')).join(',');return o;}
/** What saveGear_ needs, from the planner's fields, with the item's current values for anything missing. */
function plannerParams_(b,g){
 const f=b.fields&&typeof b.fields==='object'?b.fields:{},pick=k=>f[k]!==undefined&&f[k]!==null?f[k]:g[k],cats=all_('Categories').map(c=>c.name);
 let category=String(pick('category')||'');if(!cats.includes(category))category=cats.includes('Other')?'Other':cats[0];
 let condition=String(pick('condition')||'Good');if(!CONDITIONS.includes(condition))condition='Good';
 let access=String(pick('access')||'Core');if(!['Private','Core','All'].includes(access))access='Core';
 const value=pick('replacementCAD');
 const p={manufacturer:pick('manufacturer'),product:pick('product'),category,size:pick('size'),description:pick('description'),condition,access,
  replacementCAD:value===''||value===null||value===undefined?'':Number(value),storage:pick('storage'),components:pick('components'),instructions:pick('instructions'),notes:pick('notes'),
  quantity:Number(pick('quantity')||1)};
 if(g.id)p.id=g.id;
 if(Array.isArray(b.photos))p.photos=b.photos.slice(0,3).map(d=>({data:String(d)}));
 return p;
}
function plannerSync_(req){
 const secret=prop_('PLANNER_SECRET');assert_(secret,'The planner link is not set up.');
 assert_(req&&typeof req==='object'&&typeof req.body==='string'&&typeof req.sig==='string'&&/^\d{13}$/.test(String(req.ts)),'Invalid request.');
 assert_(Math.abs(Date.now()-Number(req.ts))<300000,'Request expired.');
 const want=Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(req.ts)+'.'+req.body,secret));
 assert_(plannerSameText_(want,req.sig),'Not permitted.');
 const cache=CacheService.getScriptCache(),used='plannerSig:'+hash_(req.sig);assert_(!cache.get(used),'Request already used.');cache.put(used,'1',600);
 const b=JSON.parse(req.body);
 return lock_(()=>{assertSchema_();
  const email=String(b.email||'').trim().toLowerCase();assert_(email,'Not permitted.');
  const found=all_('Members').find(x=>String(x.email||'').trim().toLowerCase()===email);
  assert_(found&&found.status!=='Removed','This Google account is not a library member. Use the same Google account in the planner and the library.');
  const m=effectiveStatus_(found)==='Active'&&found.status!=='Active'?Object.assign({},found,{status:'Active'}):found;
  const link=String(b.link||'');assert_(/^[\w-]{4,40}\/[\w-]{1,60}$/.test(link),'Invalid link.');
  if(b.op==='create'){
   const existing=all_('Inventory').find(g=>g.plannerLink===link&&g.ownerId===m.id&&!g.archived);
   if(existing)return {gearId:existing.id,item:plannerItem_(existing)};
   const id=saveGear_(m,plannerParams_(b,{}));
   const g=find_('Inventory',id);g.plannerLink=link;write_('Inventory',g);log_(m,'Listed from planner gear shed',id);
   return {gearId:id,item:plannerItem_(g)};
  }
  const g=find_('Inventory',String(b.gearId||''));
  assert_(g.ownerId===m.id&&g.plannerLink===link,'Not permitted.');
  if(b.op==='unlink'){g.plannerLink='';write_('Inventory',g);log_(m,'Unlinked from planner gear shed',g.id);return {gearId:g.id};}
  assert_(b.op==='update','Invalid request.');assert_(!g.archived,'This item is archived in the library.');
  saveGear_(m,plannerParams_(b,g));
  return {gearId:g.id,item:plannerItem_(find_('Inventory',g.id))};
 });
}
