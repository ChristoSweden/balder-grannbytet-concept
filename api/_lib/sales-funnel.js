import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
export const products={reuse:{name:'Kvartersbyte',offer:'en avgränsad återbrukspilot med utsedd lokal ansvarig',resource:'https://kvartersbyte-independent.vercel.app/for-arrangorer/pilotchecklista.txt'},pilotspeak:{name:'PilotSpeak',offer:'an instructor-reviewed radio-practice pilot',resource:'https://www.pilotspeak.se/schools/radio-practice-review.txt'},peacekeepers:{name:'Peacekeepers',offer:'a teacher-led classroom pilot',resource:'https://peacekeepers-mission-academy.vercel.app/teachers/first-lesson.txt'}};
export function validate(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Please check the form.');
 const p={};for(const [k,max]of [['name',100],['email',254],['organisation',150],['need',1500]]){
 if(typeof input[k]!=='string')throw Error('Please complete every required field.');p[k]=input[k].trim();
 if(!p[k]||p[k].length>max||/[\u0000-\u001f\u007f]/.test(p[k]))throw Error('Please use plain text within the field limits.');}
 p.email=p.email.toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)||p.need.length<10)throw Error('Enter a valid email and at least 10 characters about your needs.');
 if(input.replyRequested!==true)throw Error('Please confirm that you want a reply to this enquiry.');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId||''))throw Error('Please reload the form and try again.');
 p.replyRequested=true;p.followUp=input.followUp===true;p.privacyVersion='2026-11-26';
 p.campaign=typeof input.campaign==='string'&&/^[a-zA-Z0-9_-]{0,80}$/.test(input.campaign)?input.campaign:'';
 return p;
}
export function drafts(p,product){return [{subject:'Din förfrågan om '+product.name,body:'Hej '+p.name+',\n\nTack för din förfrågan om Kvartersbyte. Du beskrev: '+p.need+'\n\nKan vi diskutera en avgränsad återbrukspilot för '+p.organisation+'? Vi behöver först komma överens om omfattning, lokal ansvarig, tillgänglighet och eventuellt pris.\n\nPilotchecklistan finns på '+product.resource+'.\n\nChristo',state:'awaiting_owner_approval'},...(p.followUp?[{subject:'Uppföljning om Kvartersbyte',body:'Hej '+p.name+',\n\nÄr det fortfarande aktuellt att diskutera en lokal återbrukspilot? Säg gärna till om du vill avsluta förfrågan.\n\nChristo',state:'awaiting_owner_approval'}]:[])];}
function equal(a,b){const x=createHash('sha256').update(a).digest(),y=createHash('sha256').update(b).digest();return timingSafeEqual(x,y);}
export async function handle(req,{env=process.env,fetchImpl=fetch}={}){
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
 const app=env.SALES_FUNNEL_APP,product=products[app];
 const purge=req.method==='GET'&&env.CRON_SECRET&&equal(req.headers.get('authorization')||'',`Bearer ${env.CRON_SECRET}`);
 if(req.method!=='POST'&&!purge)return json({error:'Method not allowed'},405);
 let url;try{url=new URL(req.url);if(!purge&&req.headers.get('origin')!==url.origin)return json({error:'Origin not allowed'},403);}catch{return json({error:'Invalid request'},400);}
 if(!purge&&!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return json({error:'JSON required'},415);
 const mode=env.SALES_FUNNEL_MODE;
 const expectedRef=mode==='production'?'eyzaqgpefauwwjhghncv':mode==='staging'?'giflyzmiddgkegibipvi':null;
 if(!product||!expectedRef||env.SALES_FUNNEL_URL!==`https://${expectedRef}.supabase.co`||!env.SALES_FUNNEL_ANON_KEY||!env.SALES_FUNNEL_SUBMIT_SECRET||!env.SALES_FUNNEL_OWNER_SECRET||env.SALES_FUNNEL_ENABLED!=='true')return json({error:'Enquiries are temporarily unavailable. Please try again later.'},503);
 if(env.VERCEL_ENV==='preview'&&mode!=='staging'||env.VERCEL_ENV==='production'&&mode!=='production')return json({error:'Environment mismatch'},503);
 if(Number(req.headers.get('content-length')||0)>12000)return json({error:'Form is too large'},413);
 let input;try{const raw=purge?'{}':await req.text();if(Buffer.byteLength(raw)>12000)return json({error:'Form is too large'},413);input=JSON.parse(raw);}catch{return json({error:'Please check the form'},400);}
 if(!input||typeof input!=='object'||Array.isArray(input))return json({error:'Please check the form'},400);
 let rpc,args;
 if(purge){rpc='sf_purge';args={p_app:app,p_secret:env.SALES_FUNNEL_SUBMIT_SECRET};}
 else if(input.action==='inbox'||input.action==='status'){
   const bearer=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
   if(!bearer||!equal(bearer,env.SALES_FUNNEL_OWNER_SECRET))return json({error:'Owner access required'},401);
   if(input.action==='status'&&(!/^[a-f0-9-]{36}$/i.test(input.id||'')||!['new','qualified','pilot_agreed','replied','closed','suppressed'].includes(input.status)))return json({error:'Invalid update'},400);
   if(input.before&&!Number.isFinite(Date.parse(input.before)))return json({error:'Invalid page'},400);
   rpc='sf_inbox';args={p_app:app,p_secret:env.SALES_FUNNEL_OWNER_SECRET,p_action:input.action==='inbox'?'list':'status',p_id:input.id||null,p_status:input.status||null,p_before:input.before||null};
 }else{
   if(input.website)return json({error:'Please leave the website field empty'},400);
   let p;try{p=validate(input);}catch(e){return json({error:e.message},400);}
   p.draftStatus='awaiting_owner_approval';p.drafts=drafts(p,product);
   const ip=(req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim().slice(0,100);
   const digest=createHmac('sha256',env.SALES_FUNNEL_SUBMIT_SECRET).update(ip).digest('hex');
   rpc='sf_submit';args={p_app:app,p_secret:env.SALES_FUNNEL_SUBMIT_SECRET,p_request:input.requestId,p_ip:digest,p_payload:p};
 }
 try{
  const r=await fetchImpl(`${env.SALES_FUNNEL_URL}/rest/v1/rpc/${rpc}`,{method:'POST',headers:{apikey:env.SALES_FUNNEL_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000),redirect:'error'});
  const result=await r.json();if(!r.ok){if(result.code==='54000')return json({error:'Please wait before submitting another enquiry.'},429);if(result.code==='23505')return json({error:'This request changed. Reload the form before submitting a new enquiry.'},409);return json({error:'We could not save your enquiry. Your form is still here; please retry.'},503);}
  if(rpc==='sf_submit'&&(!result?.id||result.status!=='received'))return json({error:'Save could not be confirmed. Please retry.'},503);
  return json(result,rpc==='sf_submit'?201:200);
 }catch{return json({error:'We could not confirm the save. Please retry this same form.'},503);}
}
export default async function handler(req,res){
 // Vercel Node functions supply parsed bodies; the core uses standard Request/Response.
 const host=req.headers.host;const request=new Request(`https://${host}${req.url}`,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:typeof req.body==='string'?req.body:JSON.stringify(req.body)}:{})});
 const result=await handle(request);res.statusCode=result.status;result.headers.forEach((v,k)=>res.setHeader(k,v));res.end(await result.text());
}
