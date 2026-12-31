/** Optional, per-member Drive selection. Tokens are short-lived and session-bound;
 * never use the deployer's OAuth token for a member's Picker. */
// Retain the v1.3 thumbnail cache key so an unexpired authorization still works.
const PICKER_SCOPE_='https://www.googleapis.com/auth/drive.readonly';
const PICKER_MODE_='thumbnails';
function pickerCacheKey_(session){return 'pickerToken:'+hash_(session)+':'+PICKER_MODE_;}
function pickerConfig_(r){return {token:r.token,expiresAt:r.expiresAt,apiKey:prop_('PICKER_API_KEY'),projectNumber:prop_('PICKER_PROJECT_NUMBER')};}
function cachedPicker_(session,a){
  const c=CacheService.getScriptCache(),key=pickerCacheKey_(session),v=c.get(key);
  if(!v)return null;
  const r=JSON.parse(v);
  if(r.sub!==a.sub||r.mode!==PICKER_MODE_||r.sessionHash!==hash_(session)||!r.token||!(r.expiresAt>Date.now()+60000)){
    c.remove(key);return null;
  }
  return pickerConfig_(r);
}
function beginDrivePicker(session,purpose){
  const m=member_(session),a=identity_(session);
  assert_(eligible_(m)&&(core_(m)||purpose==='profile'),'Active core membership required for equipment photos.');
  assert_(prop_('PICKER_API_KEY')&&/^\d+$/.test(prop_('PICKER_PROJECT_NUMBER')),'Google Drive selection is not configured. Use device or camera for now.');
  const cached=cachedPicker_(session,a);
  if(cached)return {ready:true,config:cached};
  const state='drive_'+secret_(), verifier=secret_()+secret_().slice(0,16);
  storeAuth_('picker:',state,{sub:a.sub,sessionHash:hash_(session),mode:PICKER_MODE_,purpose:purpose==='profile'?'profile':'equipment',verifier});
  // No forced consent: Google prompts when the requested permission needs approval.
  // Do not request offline access or combine unrelated previously granted scopes.
  const p={client_id:prop_('OAUTH_CLIENT_ID'),redirect_uri:prop_('WEB_APP_URL'),response_type:'code',scope:'openid email profile '+PICKER_SCOPE_,state,code_challenge:hash_(verifier),code_challenge_method:'S256',login_hint:a.email,include_granted_scopes:'false'};
  return {ready:false,state,url:'https:\/\/accounts.google.com/o/oauth2/v2/auth?'+Object.entries(p).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')};
}
function finishDrivePicker_(p){
  const state=String(p.state||'');
  const o=fetchAuth_('picker:',state,true);
  const result={sessionHash:o.sessionHash,sub:o.sub,mode:o.mode,purpose:o.purpose};
  try{
    assert_(!p.error&&p.code,'Drive consent cancelled.');
    assert_(o.mode===PICKER_MODE_,'Invalid Drive authorization. Select Google Drive again.');
    const response=UrlFetchApp.fetch('https:\/\/oauth2.googleapis.com/token',{method:'post',payload:{code:String(p.code),client_id:prop_('OAUTH_CLIENT_ID'),client_secret:prop_('OAUTH_CLIENT_SECRET'),redirect_uri:prop_('WEB_APP_URL'),grant_type:'authorization_code',code_verifier:o.verifier},muteHttpExceptions:true});
    assert_(response.getResponseCode()===200,'Drive consent unsuccessful.');
    const t=JSON.parse(response.getContentText());
    const allowed=['openid','email','profile','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile',PICKER_SCOPE_];
    const scopes=String(t.scope||'').split(/\s+/).filter(Boolean);
    assert_(t.access_token&&scopes.includes(PICKER_SCOPE_)&&scopes.every(x=>allowed.includes(x)),'Read-only Drive permission was not granted, or additional permissions were returned. Review your Google permissions and try again.');
    const expiresIn=Number(t.expires_in);
    assert_(Number.isFinite(expiresIn)&&expiresIn>60,'Drive permission expired. Try again.');
    const expiresAt=Date.now()+Math.min(expiresIn,3600)*1000;
    const info=UrlFetchApp.fetch('https:\/\/openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token},muteHttpExceptions:true});
    assert_(info.getResponseCode()===200,'Account verification failed.');
    const user=JSON.parse(info.getContentText());
    assert_(user.email_verified===true&&user.sub===o.sub,'Use the same Google account as Gear Lending Library.');
    result.token=t.access_token;
    result.expiresAt=expiresAt;
  }catch(e){result.error=String(e.message||'Drive consent unsuccessful.');}
  storeAuth_('pickerResult:',state,result);
  // The opener also closes its own popup when the authenticated poll completes.
  // COOP, mobile browsers and Apps Script iframe behavior can prevent it, so
  // this confirmation page attempts self-close and provides a manual fallback.
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:24px;background:#fff;color:#1c1c24;font:14px/1.5 "Open Sans",system-ui,sans-serif}h2{font:600 17px Lexend,"Open Sans",system-ui,sans-serif;margin:0}button{font:600 13px "Open Sans",system-ui,sans-serif;color:#1c1c24;background:#fff;border:1px solid #e8e8ef;border-radius:999px;padding:7px 14px;min-height:44px;cursor:pointer}button:focus-visible{outline:2px solid #EA2088;outline-offset:2px}</style><body><h2>Google Drive authorization</h2><p>'+ (result.token?'Permission received. Return to Gear Lending Library if this window stays open.':'Permission was not granted. Return to Gear Lending Library to try again.')+'</p><button type="button" onclick="try{window.top.close()}catch(e){}">Close window</button>'+ (result.token?'<script>setTimeout(function(){try{window.top.close()}catch(e){}},500);</script>':'')+'</body></html>').setTitle('Gear Lending Library – Google Drive');
}
function drivePickerStatus(session,state,purpose){
  const m=member_(session),a=identity_(session);
  assert_(eligible_(m)&&(core_(m)||purpose==='profile')&&/^drive_[a-f0-9]{64}$/.test(String(state)),'Invalid request.');
  const key='pickerResult:'+hash_(state),c=CacheService.getScriptCache(),value=c.get(key);
  if(!value)return {pending:true};
  const r=JSON.parse(value);
  assert_(r.sub===a.sub&&r.sessionHash===hash_(session)&&r.mode===PICKER_MODE_&&(r.purpose||'equipment')===(purpose==='profile'?'profile':'equipment'),'Invalid request.');
  c.remove(key);
  if(r.error)return {error:r.error};
  const ttl=Math.floor((Math.min(r.expiresAt,a.expires)-Date.now())/1000)-60;
  if(!r.token||!Number.isFinite(ttl)||ttl<=0)return {error:'Drive permission expired. Try again.'};
  c.put(pickerCacheKey_(session),JSON.stringify(r),Math.min(ttl,3540));
  return pickerConfig_(r);
}
function clearDrivePicker(session){
  // The caller can only remove its own session's cache entries.
  identity_(session);
  const c=CacheService.getScriptCache();
  c.remove(pickerCacheKey_(session));
  c.remove('pickerToken:'+hash_(session)+':list'); // retire the v1.3 list cache
  return true;
}
