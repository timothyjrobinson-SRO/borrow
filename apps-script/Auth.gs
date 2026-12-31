/** Google authorization-code flow; credentials remain in script properties. */
function secret_(){return id_().replace(/-/g,'')+id_().replace(/-/g,'');}
function hash_(v){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(v))).replace(/=+$/,'');}
function storeAuth_(kind,key,obj){CacheService.getScriptCache().put(kind+hash_(key),JSON.stringify(obj),kind==='session:'?21600:600);}
function fetchAuth_(kind,key,consume=false){assert_(typeof key==='string'&&key.length>=32&&key.length<=150,'Invalid authentication.');const c=CacheService.getScriptCache(),k=kind+hash_(key),v=c.get(k);if(consume)c.remove(k);assert_(v,'Sign-in expired. Please sign in again.');return JSON.parse(v);}
function beginLogin(invite){assert_(prop_('OAUTH_CLIENT_ID')&&prop_('OAUTH_CLIENT_SECRET')&&prop_('WEB_APP_URL'),'OAuth is not configured.');const state=secret_(),pollKey=secret_(),verifier=secret_()+secret_().slice(0,16);storeAuth_('oauth:',state,{verifier,pollHash:hash_(pollKey),invite:(/^[a-f0-9]{64}$/.test(String(invite))?String(invite):'')});const p={client_id:prop_('OAUTH_CLIENT_ID'),redirect_uri:prop_('WEB_APP_URL'),response_type:'code',scope:'openid email profile',state,code_challenge:hash_(verifier),code_challenge_method:'S256',prompt:'select_account'};return {state,pollKey,url:'https:\/\/accounts.google.com/o/oauth2/v2/auth?'+Object.entries(p).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')};}
function finishOAuth_(p){return lock_(()=>{assert_(!p.error&&p.code,'Google sign-in cancelled.');const o=fetchAuth_('oauth:',String(p.state||''),true);const resp=UrlFetchApp.fetch('https:\/\/oauth2.googleapis.com/token',{method:'post',payload:{code:String(p.code),client_id:prop_('OAUTH_CLIENT_ID'),client_secret:prop_('OAUTH_CLIENT_SECRET'),redirect_uri:prop_('WEB_APP_URL'),grant_type:'authorization_code',code_verifier:o.verifier},muteHttpExceptions:true});assert_(resp.getResponseCode()===200,'Token exchange failed.');const token=JSON.parse(resp.getContentText());assert_(token.access_token,'No identity access token.');const info=UrlFetchApp.fetch('https:\/\/openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token.access_token},muteHttpExceptions:true});assert_(info.getResponseCode()===200,'Identity verification failed.');const google=JSON.parse(info.getContentText());assert_(google.sub&&google.email&&google.email_verified===true,'Verified Google account required.');const session=secret_();storeAuth_('session:',session,{sub:google.sub,email:email_(google),name:String(google.name||''),picture:safeGooglePicture_(google.picture),expires:Date.now()+21600000});const result={session,invite:o.invite};if(o.pollHash)storeAuth_('loginResult:',o.pollHash,result);return result;});}
function identity_(session){const a=fetchAuth_('session:',session);assert_(a.expires>Date.now(),'Sign-in expired.');return a;}
function member_(session){const a=identity_(session),m=all_('Members').find(x=>x.googleSub===a.sub);assert_(m&&m.status!=='Removed','Membership required.');m.googlePicture=a.picture||'';if(effectiveStatus_(m)==='Active'&&m.status!=='Active'){return Object.assign({},m,{status:'Active'});}return m;}
function loginState(session){const a=identity_(session),m=all_('Members').find(x=>x.googleSub===a.sub);return {registered:!!m,identity:{name:a.name,email:a.email},bootstrap:!all_('Members').some(x=>x.role==='Admin')&&a.email===prop_('ADMIN_EMAIL').toLowerCase(),agreement:agreement_()};}
function agreement_(){const v=String(settings_().agreementVersion);return find_('Agreement History',v);}
function signOut(session){if(typeof session==='string')CacheService.getScriptCache().remove('session:'+hash_(session));return true;}
function register(session,input){return lock_(()=>{const a=identity_(session);assert_(!all_('Members').some(x=>x.googleSub===a.sub||email_(x)===a.email),'Account already registered or email already in use.');let role,inv;
  if(!all_('Members').some(x=>x.role==='Admin')&&a.email===prop_('ADMIN_EMAIL').toLowerCase()){
    assert_(prop_('ADMIN_SETUP_CODE')&&input.setupCode===prop_('ADMIN_SETUP_CODE'),'Incorrect initial setup code.');role='Admin';
  }else{
    inv=all_('Invitations').find(x=>x.tokenHash===hash_(input.invite||'')&&!x.usedAt&&new Date(x.expiresAt)>new Date()&&email_(x)===a.email);
    assert_(inv,'Valid invitation for this Google account required.');role=inv.role;
  }
  assert_(input.accept===true&&String(input.version)===String(settings_().agreementVersion),'Accept current agreement.');
  const m={id:id_(),googleSub:a.sub,email:a.email,name:requiredText_(input.name,100),phone:requiredText_(input.phone,40),city:requiredText_(input.city,100),role,status:'Active',agreementVersion:String(input.version),acceptedAt:now_(),invitedBy:inv?.createdBy||''};
  write_('Members',m);write_('Acceptances',{id:id_(),memberId:m.id,version:m.agreementVersion,timestamp:m.acceptedAt});if(inv){inv.usedAt=now_();write_('Invitations',inv);}else PropertiesService.getScriptProperties().deleteProperty('ADMIN_SETUP_CODE');
  log_(m,'Registered',m.id);return true;
});}
function requiredText_(v,max=300){v=String(v||'').trim();assert_(v&&v.length<=max,'Required text missing or too long.');return v;}
function optionalText_(v,max=3000){v=String(v||'').trim();assert_(v.length<=max,'Text too long.');return v;}

function loginPopupStatus(key){
 assert_(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key),'Invalid login request.');
 return lock_(()=>{const cache=CacheService.getScriptCache(),k='loginResult:'+hash_(hash_(key)),v=cache.get(k);if(!v)return {pending:true};cache.remove(k);return JSON.parse(v);});
}

function safeGooglePicture_(v){return /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\/[^\s<>\x22]{1,1000}$/i.test(String(v||''))?String(v):'';}
