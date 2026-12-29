/** Ideas and bugs board: storage in this Google Sheet, pictures in a private Drive folder.
 * Adapted from SRO feedback specification for existing OAuth, private spreadsheet,
 * persistent counters and editor-only setup. All other application tables untouched. */
var FB_APP_NAME = 'SRO Gear Lending Library';
var FB_FOLDER_NAME = 'SRO Gear Lending Library feedback pictures';
var FB_SHEET = 'Feedback';
var FB_HEADERS = ['ID','Type','Status','Title','Text','Severity','Votes','From','Created','Updated','Version','Page','Where','Device','Picture','Fixed in','Duplicate of','Comments','From email'];
var FB_STATUS = ['new','planned','maybe','info','check','done','rejected','dup'];
var FB_SEV = ['', 'breaking', 'annoying', 'small'];
/** Run from editor via temporary wrapper only. Digest disabled until administrator opts in. */
function fbSetup_() {
  assertSchema_();
  return fbLocked_(function(){fbSheet_(true); fbFolder_(true); Logger.log('SUCCESS: Feedback tab and private picture folder ready. Existing membership sign-in controls access.');return 'SUCCESS: Feedback ready';});
}
function fbApi(body) {
  var acts = { fbList: fbList_, fbAdd: fbAdd_, fbVote: fbVote_, fbComment: fbComment_, fbImage: fbImage_,
    fbUpdate: fbUpdate_, fbBulk: fbBulk_, fbDelete: fbDelete_, fbSetDigest: fbSetDigest_ };
  try {
    body = body || {};
    if (!Object.prototype.hasOwnProperty.call(acts,body.action)) throw new Error('Unknown action');
    return acts[body.action](body);
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
}
/** Trust only verified membership; the admin owns this board, not equipment owners. */
function fbWho_(b) {
  assertSchema_();
  var m=member_(b.session);
  var reader=core_(m),owner=reader&&m.role==='Admin';
  return { name: fbName_(m.name), email: String(m.email||''), owner: owner, reader: reader, id: String(m.id) };
}
function fbNeedReader_(b) { var a = fbWho_(b); if (!a.reader) throw new Error('ACCESS: Active core membership required.'); return a; }
function fbNeedOwner_(b) { var a = fbWho_(b); if (!a.owner) throw new Error('Only the administrator can do that.'); return a; }
/** Global flood guard. Call within the mutation lock. */
function fbLimit_(kind, max) {
  var c = CacheService.getScriptCache(), k = 'fb' + kind + Math.floor(Date.now() / 60000), n = Number(c.get(k) || 0) + 1;
  if (n > max) throw new Error('Too many at once. Please try again in a minute.');
  c.put(k, String(n), 120);
}
function fbList_(b) {
  var a = fbNeedReader_(b);
  return { ok: true, items: fbRead_().map(fbPublic_), owner: a.owner, digest: a.owner ? fbDigestOn_() : false, name:a.name };
}
function fbAdd_(b) {
  var a = fbWho_(b), item = b.item || {};
  var type = item.type === 'idea' ? 'idea' : 'bug';
  var text = fbClean_(item.text, 5000, true), title = fbClean_(item.title, 120);
  if (!text && !title) throw new Error('Write something first.');
  return fbLocked_(function () {
    fbLimit_('add', 20);
    var sh = fbSheet_(), pre = type === 'bug' ? 'B-' : 'I-';
    // Never recycle a deleted ID, even after deleting the highest numbered card.
    var props=PropertiesService.getScriptProperties(), key='FB_COUNTER_'+pre;
    var n = Math.max(Number(props.getProperty(key)||0), fbRead_().reduce(function(m,it){return it.id.indexOf(pre)===0?Math.max(m,parseInt(it.id.slice(2),10)||0):m;},0))+1;
    var now = Date.now(), pic='';
    try {
      if(item.img)pic=fbSavePic_(item.img,type);
      var it = { id: pre + n, type: type, status: 'new', title: title, text: text,
        sev: type === 'bug' && FB_SEV.indexOf(item.sev) > 0 ? item.sev : '', votes: [], from: a.name, created: now, updated: now,
        ver: fbClean_(item.ver, 30), page: fbClean_(item.page, 120), where: fbClean_(item.where, 200), device: fbClean_(item.device, 160),
        pic: pic, fixedIn: '', dupOf: '', comments: [], email: a.email };
      var row=sh.getLastRow()+1;
      if(row>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),200);
      props.setProperty(key,String(n));
      fbWrite_(sh,row,it);
      return {ok:true,item:a.reader?fbPublic_(it):{id:it.id}};
    }catch(err){if(pic)try{DriveApp.getFileById(pic).setTrashed(true);}catch(_){}throw err;}
  });
}
function fbVote_(b) {
  var a = fbNeedReader_(b);
  return fbEdit_(b.id, function (it) {
    // Votes use verified member display names, as specified by the sheet format.
    var v = it.votes.filter(function (x) { return x.toLowerCase() !== a.name.toLowerCase(); });
    if (v.length === it.votes.length) v.push(a.name);
    it.votes = v;
  });
}
function fbComment_(b) {
  var a = fbNeedReader_(b);
  var kind = b.kind === 'works' || b.kind === 'broken' ? b.kind : 'comment';
  var text = fbClean_(b.text, 1000, true);
  if (!text && kind === 'comment') throw new Error('Write a comment first.');
  return fbEdit_(b.id, function (it) {
    fbLimit_('comment',40);
    if(kind!=='comment'&&it.status!=='check')throw new Error('This fix is not waiting for a check.');
    it.comments.push({ by: a.name, at: Date.now(), text: text, kind: kind, owner: a.owner });
    if (JSON.stringify(it.comments).length > 45000) throw new Error('This card has no room for more comments.');
  });
}
function fbImage_(b) {
  fbNeedReader_(b);
  var id = String(b.file || '');
  if (!id || !fbRead_().some(function (it) { return it.pic === id; })) throw new Error('No such picture');
  var blob = DriveApp.getFileById(id).getBlob();
  return { ok: true, data: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
function fbUpdate_(b) {
  fbNeedOwner_(b);
  return fbEdit_(b.id, function (it) { fbPatch_(it, b.patch); });
}
function fbBulk_(b) {
  fbNeedOwner_(b);
  var want = fbWanted_(b.ids);
  return fbLocked_(function () {
    var sh = fbSheet_(), out = [];
    fbRows_(sh).forEach(function (r, i) {
      if (!want[String(r[0]).toUpperCase()]) return;
      var it = fbRow_(r); fbPatch_(it, b.patch); it.updated = Date.now();
      fbWrite_(sh, i + 2, it); out.push(fbPublic_(it));
    });
    return { ok: true, items: out };
  });
}
function fbDelete_(b) {
  fbNeedOwner_(b);
  var want = fbWanted_(b.ids);
  return fbLocked_(function () {
    var sh = fbSheet_(), rows = fbRows_(sh), out = [];
    for (var i = rows.length - 1; i >= 0; i--) {
      if (!want[String(rows[i][0]).toUpperCase()]) continue;
      if (rows[i][14]) { try { DriveApp.getFileById(String(rows[i][14])).setTrashed(true); } catch (e) { /* already gone */ } }
      sh.deleteRow(i + 2); out.push(String(rows[i][0]));
    }
    return { ok: true, ids: out };
  });
}
function fbSetDigest_(b) {
  fbNeedOwner_(b);
  return fbLocked_(function(){
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'fbDigest_') ScriptApp.deleteTrigger(t); });
    if (b.on===true) ScriptApp.newTrigger('fbDigest_').timeBased().everyDays(1).atHour(7).create();
    return { ok: true, digest: fbDigestOn_() };
  });
}
function fbDigestOn_() { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'fbDigest_'; }); }
function fbDigest_() {
  var since = Date.now() - 24 * 3600 * 1000, items = fbRead_();
  var news = function (it) { return it.comments.filter(function (c) { return c.at > since && !c.owner; }); };
  var fresh = items.filter(function (it) { return it.created > since; });
  var talk = items.filter(function (it) { return it.created <= since && news(it).length; });
  if (!fresh.length && !talk.length) return;
  var h = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var count = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
  var bugs = fresh.filter(function (it) { return it.type === 'bug'; }).length, parts = [];
  if (fresh.length - bugs) parts.push(count(fresh.length - bugs, 'new idea'));
  if (bugs) parts.push(count(bugs, 'new bug'));
  if (talk.length) parts.push(count(talk.length, 'card') + ' with new comments');
  var card = function (it) {
    return '<div style="border:1px solid #e8e8ef;border-radius:12px;padding:14px 16px;margin:0 0 12px">' +
      '<div style="color:#6c6c7a;font-size:12px">' + h(it.id) + ' &middot; ' + (it.type === 'bug' ? 'Bug' : 'Idea') + '</div>' +
      '<div style="font-weight:bold;font-size:15px;margin:4px 0">' + h(fbHead_(it)) + '</div>' +
      (it.title && it.text ? '<div style="white-space:pre-wrap">' + h(it.text.slice(0, 600)) + '</div>' : '') +
      '<div style="color:#6c6c7a;font-size:12px;margin-top:6px">' + h(['From ' + it.from, it.page, it.ver].filter(String).join(' · ')) + '</div>' +
      news(it).map(function (c) { return '<div style="border-top:1px solid #e8e8ef;margin-top:8px;padding-top:8px"><b>' + h(c.by) + '</b>: ' +
        h(c.text || (c.kind === 'works' ? 'Works now' : 'Still broken')) + '</div>'; }).join('') + '</div>';
  };
  var boardUrl=siteUrl_()+'?feedback=1';
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1c1c24;max-width:600px">' +
    '<p>New on the board: <b>' + h(parts.join(', ')) + '</b>.</p>' + fresh.concat(talk).map(card).join('') +
    '<p><a href="' + h(boardUrl) + '" style="display:inline-block;background:#EA2088;color:#fff;text-decoration:none;padding:10px 20px;border-radius:999px;font-weight:bold">Open the board</a></p></div>';
  var plain = fresh.concat(talk).map(function (it) { return it.id + '  ' + fbHead_(it); }).join('\n') + '\n\n' + boardUrl;
  var owner=all_('Members').find(function(m){return m.role==='Admin'&&core_(m);});
  if(owner&&owner.email)MailApp.sendEmail({ to: owner.email, subject: FB_APP_NAME + ': ' + parts.join(', '), body: plain, htmlBody: html });
}
// Existing standalone app uses stored spreadsheet ID, not getActiveSpreadsheet.
function fbSheet_(setup) {
  var ss=db_(),sh=ss.getSheetByName(FB_SHEET);
  if(!sh&&setup){
    sh=ss.insertSheet(FB_SHEET);
    sh.getRange(1,1,sh.getMaxRows(),FB_HEADERS.length).setNumberFormat('@');
    sh.getRange(1,1,1,FB_HEADERS.length).setValues([FB_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  if(!sh)throw new Error('Feedback setup has not been run. Contact the administrator.');
  if(sh.getRange(1,1,1,FB_HEADERS.length).getValues()[0].join('|')!==FB_HEADERS.join('|'))throw new Error('Feedback headers do not match. Contact the administrator.');
  return sh;
}
function fbRows_(sh) { var n = sh.getLastRow() - 1; return n > 0 ? sh.getRange(2, 1, n, FB_HEADERS.length).getValues() : []; }
function fbRead_() { return fbRows_(fbSheet_()).filter(function (r) { return r[0]; }).map(fbRow_); }
function fbRow_(r) {
  var s = function (i) { return String(r[i] == null ? '' : r[i]).trim(); }, comments = [];
  try { comments = JSON.parse(s(17) || '[]'); if(!Array.isArray(comments))comments=[]; } catch (e) { /* leave empty */ }
  return { id: s(0), type: s(1) === 'idea' ? 'idea' : 'bug', status: FB_STATUS.indexOf(s(2)) >= 0 ? s(2) : 'new', title: s(3), text: s(4), sev: s(5),
    votes: s(6).split('|').filter(String), from: s(7), created: Number(s(8)) || 0, updated: Number(s(9)) || 0, ver: s(10), page: s(11), where: s(12),
    device: s(13), pic: s(14), fixedIn: s(15), dupOf: s(16), comments: comments, email: s(18) };
}
function fbWrite_(sh, row, it) {
  var v = [it.id, it.type, it.status, it.title, it.text, it.sev, it.votes.join('|'), it.from, it.created, it.updated, it.ver, it.page, it.where,
    it.device, it.pic, it.fixedIn, it.dupOf, JSON.stringify(it.comments), it.email];
  // Plain-text format plus the spreadsheet apostrophe escape for formula-like values.
  sh.getRange(row,1,1,v.length).setNumberFormat('@').setValues([v.map(function(x){x=String(x==null?'':x);return /^[=+\-@]/.test(x)?"'"+x:x;})]);
}
function fbPublic_(it) { var o = {}; for (var k in it) if (k !== 'email') o[k] = it[k]; return o; }
function fbLocked_(fn) { var lock = LockService.getScriptLock(); lock.waitLock(20000); try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); } }
function fbEdit_(id, fn) {
  return fbLocked_(function () {
    var sh = fbSheet_(), rows = fbRows_(sh);
    for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === String(id)) {
      var it = fbRow_(rows[i]); fn(it); it.updated = Date.now();
      fbWrite_(sh, i + 2, it);
      return { ok: true, item: fbPublic_(it) };
    }
    throw new Error('That card is gone. It may have been deleted.');
  });
}
function fbPatch_(it, p) {
  p = p || {};
  if (FB_STATUS.indexOf(p.status) >= 0) it.status = p.status;
  if (p.type === 'bug' || p.type === 'idea') it.type = p.type;
  if (p.sev != null && FB_SEV.indexOf(p.sev) >= 0) it.sev = p.sev;
  if(it.type==='idea')it.sev='';
  if (p.title != null) it.title = fbClean_(p.title, 120);
  if (p.text != null) it.text = fbClean_(p.text, 5000, true);
  if(!it.title&&!it.text)throw new Error('Write something first.');
  if (p.fixedIn != null) it.fixedIn = fbClean_(p.fixedIn, 30);
  if (p.dupOf != null) it.dupOf = fbClean_(p.dupOf, 12).toUpperCase();
  if(it.dupOf===it.id)throw new Error('A card cannot duplicate itself.');
}
function fbWanted_(ids) { var w = Object.create(null); (Array.isArray(ids)?ids:[]).forEach(function (x) { w[String(x).trim().toUpperCase()] = true; }); return w; }
function fbClean_(v, max, lines) {
  var s = String(v == null ? '' : v).replace(/\r/g, '');
  return (lines ? s.replace(/\n{4,}/g, '\n\n\n') : s.replace(/\s+/g, ' ')).trim().slice(0, max);
}
function fbName_(v) { return fbClean_(v, 100).replace(/[<>|]/g, '') || 'Someone'; }
function fbHead_(it) { return it.title || it.text.split('\n')[0].slice(0, 90); }
function fbFolder_(setup) {
  var p=PropertiesService.getScriptProperties(),id=p.getProperty('FB_FOLDER_ID');
  if(id)return DriveApp.getFolderById(id);
  if(!setup)throw new Error('Feedback picture folder not configured.');
  var folder=DriveApp.createFolder(FB_FOLDER_NAME);folder.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);p.setProperty('FB_FOLDER_ID',folder.getId());return folder;
}
function fbSavePic_(dataUrl, type) {
  var m = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new Error('Picture format not supported.');
  if(m[3].length>5592412)throw new Error('That picture is too big (4 MB at most).');
  var bytes = Utilities.base64Decode(m[3]);
  if (bytes.length > 4 * 1024 * 1024) throw new Error('That picture is too big (4 MB at most).');
  var ok=m[2]==='jpeg'?bytes[0]===-1&&bytes[1]===-40:m[2]==='png'?bytes[0]===-119&&bytes[1]===80:bytes[0]===82&&bytes[1]===73&&bytes[8]===87&&bytes[9]===69;
  if(!ok)throw new Error('Invalid picture.');
  var name = type + '-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd-HHmmss') + '-' + Utilities.getUuid().slice(0,8)+'.' + (m[2] === 'jpeg' ? 'jpg' : m[2]);
  return fbFolder_().createFile(Utilities.newBlob(bytes, m[1], name)).getId();
}
