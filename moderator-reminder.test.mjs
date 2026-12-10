import test from 'node:test';import assert from 'node:assert/strict';
import {handle,buildReminder,TO,SUBJECT} from './api/_lib/moderator-reminder.js';
const key='k'.repeat(40);
const env={CRON_SECRET:'c'.repeat(64),KB_MODERATOR_KEY:key,RESEND_API_KEY:'re_synthetic'};
const now=new Date('2026-12-11T06:00:00Z');
const view={active:true,open:false,company:'finnvedsbostader',ends_at:'2026-12-22T20:10:39Z',review_due:'2026-12-09T20:10:39Z',participants:1,participant_limit:30,live_listings:2,reports:[{id:1}],support:[]};
const cron=(auth='Bearer '+env.CRON_SECRET,method='GET')=>new Request('https://x.example/api/moderator-reminder',{method,headers:{authorization:auth}});
test('only Vercel Cron with the secret can trigger it',async()=>{
 for(const r of [cron(''),cron('Bearer wrong'),cron(undefined,'POST')])assert.notEqual((await handle(r,{env,fetchImpl:()=>{throw Error('must not call')}})).status,200);
});
test('sends one e-mail to the owner with the one-tap link and paused warning',async()=>{
 const calls=[];
 const r=await handle(cron(),{env,now,fetchImpl:async(u,o)=>{calls.push([u,o]);return u.includes('kb_moderator_view')?Response.json(view):Response.json({id:'em_1'});}});
 assert.equal(r.status,200);assert.equal(calls.length,2);
 assert.equal(JSON.parse(calls[0][1].body).p_key,key);
 const mail=JSON.parse(calls[1][1].body);
 assert.deepEqual(mail.to,[TO]);assert(mail.subject.startsWith(SUBJECT));assert.match(mail.subject,/paused/);
 assert(mail.text.includes('https://kvartersbyte-independent.vercel.app/moderator/#k='+key));
 assert.match(mail.text,/PAUSAD/);assert.match(mail.text,/1 anmälda/);
 assert.equal(calls[1][1].headers['Idempotency-Key'],'kb-moderator-2026-12-11');
});
test('open pilot says when it pauses; never checks in by itself',async()=>{
 const m=buildReminder({...view,open:true,review_due:'2026-12-11T08:00:00Z'},key,now);
 assert.equal(m.send,true);assert.equal(m.subject,SUBJECT);assert.match(m.text,/pausas/);
 const r=await handle(cron(),{env,now,fetchImpl:async(u,o)=>{assert(!u.includes('checkin'));return u.includes('kb_moderator_view')?Response.json(view):Response.json({id:'em_2'});}});
 assert.equal(r.status,200);
});
test('no e-mail after the pilot ended or when it is switched off',()=>{
 assert.equal(buildReminder(view,key,new Date('2026-12-23T06:00:00Z')).send,false);
 assert.equal(buildReminder({...view,active:false},key,now).send,false);
});
test('html escapes and failures are reported, not hidden',async()=>{
 assert(!buildReminder({...view,participants:'<b>'},key,now).html.includes('<b>'));
 assert.equal((await handle(cron(),{env:{...env,RESEND_API_KEY:''}})).status,503);
 assert.equal((await handle(cron(),{env,now,fetchImpl:async u=>u.includes('kb_moderator_view')?Response.json(view):Response.json({message:'x'},{status:403})})).status,502);
 assert.equal((await handle(cron(),{env,now,fetchImpl:async()=>Response.json({},{status:401})})).status,502);
});
