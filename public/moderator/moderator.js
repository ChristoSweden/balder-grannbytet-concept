'use strict';
// Owner-only moderator page. The key comes from the URL fragment (#k=...) or the form,
// is remembered in localStorage on this device only (so the daily reminder e-mail opens the page
// directly), can be forgotten with one button, and is checked inside the database functions kb_moderator_*.
const API='https://dlidcuaiirypinjzlbsd.supabase.co/rest/v1/rpc/';
const PUBLISHABLE='sb_publishable_k40vye_YXbZ5nZXsvQU2jg_SyfAIBrw';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=d=>d?new Date(d).toLocaleString('sv-SE',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'–';
const companies={all:'alla hyresvärdar',finnvedsbostader:'Finnvedsbostäder',balder:'Balder',nivika:'Nivika',heimstaden:'Heimstaden',other:'annan hyresvärd'};
let key=localStorage.getItem('kbmod')||sessionStorage.getItem('kbmod')||'';
const remember=k=>{try{localStorage.setItem('kbmod',k);}catch{sessionStorage.setItem('kbmod',k);}};
let impact=null;
const frag=new URLSearchParams(location.hash.slice(1)).get('k');
if(frag){key=frag;remember(key);history.replaceState(null,'',location.pathname);}
async function rpc(fn,args={}){
 const r=await fetch(API+fn,{method:'POST',headers:{apikey:PUBLISHABLE,'Content-Type':'application/json'},body:JSON.stringify({p_key:key,...args})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(/nyckel/i.test(d.message||'')?'Nyckeln stämmer inte.':(d.message||'Något gick fel. Försök igen.'));
 return d;
}
function say(t){$('#msg').textContent=t||'';}
async function load(){
 say('');
 try{
  const v=await rpc('kb_moderator_view');
  $('#locked').hidden=true;$('#panel').hidden=false;
  const st=$('#state');st.classList.toggle('off',!v.open);
  st.innerHTML=(v.open?'<strong>Piloten är öppen</strong> för '+esc(companies[v.company]||v.company)+' i Värnamo.':'<strong>Piloten är pausad.</strong> Nya annonser och kontakter är stängda.')+
   '<br>Pågår till '+esc(when(v.ends_at))+'. Nästa kontroll senast '+esc(when(v.review_due))+'.<br>'+esc(v.participants)+' av '+esc(v.participant_limit)+' deltagare · '+esc(v.live_listings)+' aktiva annonser.';
  $('#rc').textContent='('+v.reports.length+')';$('#sc').textContent='('+v.support.length+')';
  $('#reports').innerHTML=v.reports.length?v.reports.map(r=>'<div class="card"><p><strong>'+esc(r.listing_title)+'</strong></p><p>'+esc(r.listing_description)+'</p><p><small>Anmälan '+esc(when(r.created_at))+':</small> '+esc(r.reason)+'</p><div class="row"><button class="warn" data-hide="'+esc(r.id)+'">Ta bort annonsen</button><button class="ghost" data-keep="'+esc(r.id)+'">Annonsen är okej</button></div></div>').join(''):'<p class="fine">Inga anmälningar att granska.</p>';
  $('#support').innerHTML=v.support.length?v.support.map(s=>'<div class="card"><p><small>'+esc(s.category)+' · '+esc(when(s.created_at))+'</small></p><p>'+esc(s.body)+'</p><label for="a'+esc(s.id)+'">Ditt svar (syns bara för personen som frågade)</label><textarea id="a'+esc(s.id)+'" rows="3"></textarea><button data-answer="'+esc(s.id)+'">Skicka svar</button></div>').join(''):'<p class="fine">Inga öppna ärenden.</p>';
 }catch(e){$('#locked').hidden=false;$('#panel').hidden=true;if(key)say(e.message);}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
  if(b.id==='unlock'){key=$('#key').value.trim();remember(key);return load();}
  if(b.id==='forget'){localStorage.removeItem('kbmod');sessionStorage.removeItem('kbmod');key='';location.reload();return;}
  if(b.id==='checkin'){b.disabled=true;await rpc('kb_moderator_checkin');say('');await load();b.disabled=false;$('#state').focus?.();return;}
  if(b.id==='pause'){if(!confirm('Pausa nya annonser och kontakter nu?'))return;await rpc('kb_moderator_pause');return load();}
  if(b.dataset.hide){await rpc('kb_moderator_resolve',{p_type:'report',p_id:b.dataset.hide,p_answer:'Borttagen av moderator',p_remove:true});return load();}
  if(b.dataset.keep){await rpc('kb_moderator_resolve',{p_type:'report',p_id:b.dataset.keep,p_answer:'Granskad, annonsen får vara kvar',p_remove:false});return load();}
  if(b.id==='impactShow'){b.disabled=true;say('');impact=await rpc('kb_moderator_impact',{p_from:$('#ifrom').value,p_to:$('#ito').value});$('#impactReport').innerHTML=KBImpact.html(impact);$('#impactPrint').disabled=false;$('#impactCsv').disabled=false;b.disabled=false;return;}
  if(b.id==='impactPrint'){document.body.classList.add('print-impact');window.print();return;}
  if(b.id==='impactCsv'&&impact){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([KBImpact.csv(impact)],{type:'text/csv;charset=utf-8'}));a.download='kvartersbyte-hallbarhetsrapport-'+impact.from+'-'+impact.to+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;}
  if(b.dataset.answer){const t=$('#a'+CSS.escape(b.dataset.answer)).value.trim();if(t.length<3)return say('Skriv ett svar först.');await rpc('kb_moderator_resolve',{p_type:'support',p_id:b.dataset.answer,p_answer:t});return load();}
 }catch(err){say(err.message);b.disabled=false;}
});
{const p=KBImpact.defaultPeriod();$('#ifrom').value=p.from;$('#ito').value=p.to;}
window.addEventListener('afterprint',()=>document.body.classList.remove('print-impact'));
if(key)load();
