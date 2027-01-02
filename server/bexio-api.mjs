import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {token,fail} from './security.mjs';

const issuer='https://auth.bexio.com/realms/bexio';
const oidc=issuer+'/protocol/openid-connect/';
const api='https://api.bexio.com';
const scopes='openid company_profile offline_access contact_show kb_offer_edit kb_order_edit';
const params=obj=>new URLSearchParams(obj).toString();
export const validId=id=>Number.isSafeInteger(id)&&id>0;
export function problem(reason,detail){throw Object.assign(Error('bexio'),{reason,detail});}

// Never persist or display provider messages. They can include contact details
// or submitted values. Only recognise known field names and the HTTP status.
async function rejection(response){
 const detail={http:response.status};
 if(![400,409,422].includes(response.status))return detail;
 try{
  const error=await response.json();
  const message=JSON.stringify([error?.message,error?.errors,error?.validation_errors]).slice(0,8192);
  const fields={
   numbering:/\b(document_nr|document_number|document number)\b/i,
   state:/\b(kb_item_status_id|quote status|quote state|document status|document state)\b/i,
   positions:/\b(positions?|unit_price|kb_position_custom)\b/i,
   contact:/\b(contact_id|contact_address|contact_sub_id)\b/i,
   tax:/\b(tax_id|mwst_type|mwst_is_net)\b/i
  };
  for(const [key,pattern] of Object.entries(fields))if(pattern.test(message)){detail.field=key;break;}
 }catch{}
 return detail;
}

// Infomaniak stores this pair separately from the existing drive credentials.
// Only read the documented file for the production site, never for a preview.
export function bexioSettings(env=process.env,request=globalThis.fetch,root){
 let cfg=env;
 if(!env.SCHALTBASE_BEXIO_CLIENT_ID&&!env.SCHALTBASE_BEXIO_CLIENT_SECRET&&root&&['https://schaltbase.ch','https://schaltbase.ch/'].includes(env.APP_ORIGIN)){
  try{
   const file=resolve(root,'../.schaltbase-cloud/bexio.env');
   const info=lstatSync(file);
   if(!info.isFile()||info.size>8192||(info.mode&0o077)||info.uid!==process.getuid())return null;
   cfg=parseEnv(readFileSync(file,'utf8'));
  }catch{return null;}
 }
 const id=cfg.SCHALTBASE_BEXIO_CLIENT_ID,secret=cfg.SCHALTBASE_BEXIO_CLIENT_SECRET;
 const master=Buffer.from(env.SCHALTBASE_BEXIO_KEY||env.SCHALTBASE_DRIVE_KEY||'','base64');
 if(!id||!secret||master.length!==32)return null;
 const key=hkdfSync('sha256',master,Buffer.from(id),Buffer.from('SchaltBase/bexio/v1'),32);
 function seal(company,remote,data){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(JSON.stringify([company,remote])));
  return Buffer.concat([iv,cipher.update(JSON.stringify(data)),cipher.final(),cipher.getAuthTag()]).toString('base64');
 }
 function open(connection){
  try{
   const b=Buffer.from(connection.secret,'base64');
   const cipher=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
   cipher.setAAD(Buffer.from(JSON.stringify([connection.company_id,connection.remote])));
   cipher.setAuthTag(b.subarray(-16));
   return JSON.parse(Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString());
  }catch{problem('auth');}
 }
 return {id,secret,request,seal,open};
}

async function call(settings,url,{method='GET',access,body,form,guard,beforeSend}={}){
 const headers={Accept:'application/json'};
 if(access)headers.Authorization='Bearer '+access;
 if(form)headers['Content-Type']='application/x-www-form-urlencoded';
 if(body!==undefined)headers['Content-Type']='application/json';
 const options={headers,method,redirect:'error',signal:AbortSignal.timeout(15000),
  body:form?params(form):body!==undefined?JSON.stringify(body):undefined};
 guard?.();
 beforeSend?.();
 let response;
 try{response=await settings.request(url,options);}catch{problem('network');}
 if(!response.ok){
  if(response.status===401||form&&response.status===400)problem('auth');
  if(response.status===429)problem('limit');
  if(response.status===403)problem('rights');
  if(response.status>=500||response.status===408)problem('network');
  problem('rejected',await rejection(response));
 }
 if(response.status===204)return null;
 if(method==='DELETE'){
  const text=await response.text();
  if(!text)return null;
  if(JSON.parse(text)?.success===false)problem('rejected');
  return null;
 }
 try{return await response.json();}catch{problem('network');}
}

export function bexioAPI({db,settings,origin,clock}){
 const flows=new Map(),refreshing=new Map(),callback=new URL('/api/bexio-return',origin).href;
 const removeExpired=()=>{for(const [k,f] of flows)if(f.until<=clock())flows.delete(k);};
 function begin(s,deliveries=false){
  removeExpired();
  for(const [k,f] of flows)if(f.session===s.hash)flows.delete(k);
  const state=token(),verifier=token();
  flows.set(state,{session:s.hash,company:s.company.id,verifier,deliveries,until:clock()+600000});
  return {url:oidc+'auth?'+params({client_id:settings.id,response_type:'code',redirect_uri:callback,scope:scopes+(deliveries?' kb_delivery_edit':''),state,
   code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})};
 }
 function returned(url,res){
  removeExpired();
  const k=url.searchParams.get('state'),f=flows.get(k),iss=url.searchParams.get('iss');
  if(!f||f.returned||iss&&iss!==issuer)fail(400,'Die bexio-Anmeldung ist abgelaufen. Bitte erneut verbinden.');
  f.returned=true;
  f.code=url.searchParams.get('code')||'';
  // Return via the same origin so the session cookie can stay SameSite=Strict.
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer'});
  res.end('<!doctype html><title>SchaltBase</title><script>location.replace("/portal.html?section=bexio#'+k+'")</script>');
 }
 function flowFor(s,state){
  removeExpired();
  const f=flows.get(state);
  if(!f||f.session!==s.hash||f.company!==s.company.id||!f.returned)fail(409,'Die bexio-Anmeldung ist abgelaufen. Bitte erneut verbinden.');
  return f;
 }
 async function exchange(fields,deliveries=false){
  const t=await call(settings,oidc+'token',{method:'POST',form:{...fields,client_id:settings.id,client_secret:settings.secret}});
  if(!t?.access_token||!(t.refresh_token||fields.refresh_token))problem('auth');
  if(deliveries&&t.scope&&!String(t.scope).split(/\s+/).includes('kb_delivery_edit'))problem('rights');
  return {access:t.access_token,refresh:t.refresh_token||fields.refresh_token,expires:clock()+(Number(t.expires_in)||120)*1000};
 }
 async function preview(s,state,guard){
  const f=flowFor(s,state);
  if(!f.code)fail(409,'bexio-Anmeldung abgebrochen oder bereits verwendet.');
  const code=f.code;
  delete f.code;
  const check=()=>{guard();flowFor(s,state);};
  const tokens=await exchange({grant_type:'authorization_code',code,code_verifier:f.verifier,redirect_uri:callback},f.deliveries);
  const user=await call(settings,oidc+'userinfo',{access:tokens.access,guard:check});
  if(!user?.company_id||typeof user.company_name!=='string'||!user.company_name.trim())problem('identity');
  const remote=String(user.company_id),name=String(user.company_name).slice(0,200);
  const get=path=>call(settings,api+path,{access:tokens.access,guard:check});
  const owner=Number(user.company_user_id)||(await get('/3.0/users/me'))?.id;
  if(!validId(owner))problem('identity');
  const [currencies,taxes]=await Promise.all([get('/3.0/currencies'),get('/3.0/taxes?scope=active&types=sales_tax')]);
  const currency=currencies.find(c=>c.name==='CHF')?.id;
  if(!validId(currency))problem('currency');
  const rates=taxes.filter(t=>validId(t.id)&&t.type==='sales_tax'&&t.is_active!==false&&t.value!=null&&Number.isFinite(Number(t.value)))
    .map(t=>({id:t.id,label:String(t.display_name||t.code||t.value+' %').slice(0,100),rate:Number(t.value),code:t.code}));
  check();
  f.proposal={remote,name,owner,currency,rates,deliveries:f.deliveries,secret:settings.seal(s.company.id,remote,tokens)};
  return {name,rates,...(f.deliveries?{deliveries:true}:{})};
 }
 function take(s,state){
  const f=flowFor(s,state);
  if(!f.proposal)fail(409,'Bitte zuerst die bexio-Firma prüfen.');
  flows.delete(state);
  return f.proposal;
 }
 function invalidate(company){for(const [k,f] of flows)if(f.company===company)flows.delete(k);}
 async function access(connection){
  const {company_id:c,remote,generation}=connection;
  if(refreshing.has(generation))return refreshing.get(generation);
  const current=db.prepare('SELECT * FROM bexio_connections WHERE company_id=? AND generation=? AND secret IS NOT NULL').get(c,generation);
  if(!current||current.auth_error)problem('auth');
  const t=settings.open(current);
  if(t.expires>clock()+45000)return t.access;
  const refresh=exchange({grant_type:'refresh_token',refresh_token:t.refresh}).then(next=>{
   if(!db.prepare('UPDATE bexio_connections SET secret=? WHERE company_id=? AND generation=? AND secret=?')
     .run(settings.seal(c,remote,next),c,generation,current.secret).changes)problem('auth');
   return next.access;
  }).finally(()=>refreshing.delete(generation));
  refreshing.set(generation,refresh);
  return refresh;
 }
 async function request(connection,path,options={}){
  try{
   options.guard?.();
   const bearer=await access(connection);
   return await call(settings,api+path,{...options,access:bearer});
  }catch(e){
   if(e.reason==='auth'&&db.isOpen)db.prepare('UPDATE bexio_connections SET auth_error=1 WHERE company_id=? AND generation=?').run(connection.company_id,connection.generation);
   throw e;
  }
 }
 return {begin,returned,preview,take,invalidate,request,removeExpired,clear:()=>flows.clear()};
}
