/* ---------- dossier van de casus (database-update 023) ----------
   1. versiegeschiedenis (casus_versies): bij inleveren, feedback en eindcontrole een momentopname, plus vergelijken
   2. feedbackbibliotheek (feedback_blokken): standaardfeedback per stap kiezen, en veelgemaakte punten als aandachtspunt voor kandidaten
   3. status per stap (casussen.stap_status) voor het overzicht Kandidaten
   7. vrijstellingschecklist met werkvorm (leden.werkvorm, leden.vrij_stappen)
   Is update 023 nog niet uitgevoerd, dan werkt de site zoals voorheen en tonen deze onderdelen een melding. */
APP.d23=null;/* null = nog niet bekend, true = update 023 aanwezig, false = ontbreekt */
const d23Mist=e=>!!e&&(dbOntbreekt(e)||/PGRST202|Could not find the function|function .* does not exist/i.test(String(e.message||'')+' '+String(e.code||'')));
const D23_MELDING='Dit werkt pas als database-update 023 is uitgevoerd in Supabase (SQL Editor).';

/* status per stap, voor het overzicht: done (af), part (deels), todo (leeg) */
function stapStatusNu(C){C=C||checks();const o={};STEPS.forEach(s=>{if(s.id==='controle')return;const cs=C.filter(c=>c.step===s.id);const ok=cs.filter(c=>c.ok).length;o[s.id]=!cs.length?'todo':ok===cs.length?'done':ok?'part':'todo'});return o}
/* medewerker of leermeester opent een casus zonder (actuele) status per stap: één keer bijwerken */
async function stapStatusBijwerken(id,oud){if(APP.d23===false||APP.role!=='staff'||!APP.isStaff||!APP.exists)return;const nu=stapStatusNu();if(oud&&stableStr(oud)===stableStr(nu))return;
  const {error}=await APP.sb.from('casussen').update({stap_status:nu}).eq('kandidaat_id',id);if(error&&d23Mist(error))APP.d23=false}

/* ---------- 1. versies ---------- */
const VERSIE_AANL={inlevering:'Ingeleverd',feedback:'Feedback gegeven',eindcontrole:'Eindcontrole',handmatig:'Handmatig vastgelegd'};
async function versieVastleggen(kid,aanleiding,stil){if(!APP.sb||!kid||APP.d23===false)return null;try{const {data,error}=await APP.sb.rpc('versie_vastleggen',{p_kandidaat:kid,p_aanleiding:aanleiding});
    if(error){if(d23Mist(error))APP.d23=false;else if(!stil)toast('De versie kon niet worden vastgelegd: '+(error.message||''),true);return null}APP.d23=true;return data}catch(e){return null}}
/* één rij per kandidaat voor het overzicht: aantal inleveringen en de laatste versie */
function versieInfo(r){const vs=(APP.versies||{})[r.id]||[];const inl=vs.filter(v=>v.aanleiding==='inlevering');const laatsteInl=inl.length?inl[inl.length-1]:null;
  const naInl=laatsteInl?vs.filter(v=>v.nummer>laatsteInl.nummer&&v.aanleiding!=='handmatig'):[];
  return{n:vs.length,inleveringen:inl.length,klaarVoorControle:r.status==='ingeleverd'&&!!laatsteInl&&!naInl.length,laatste:vs.length?vs[vs.length-1]:null}}
const STAP_SLEUTELS={kandidaat:['kandidaat','opstap','schip','waterstand','snelheid','manTijd','toelichting.waterstand'],route:['route'],bruggen:['brughoogtes','toelichting.brughoogte'],aandacht:['aandacht'],borden:['borden'],manoeuvres:['manoeuvres'],
  marifoon:['meldpunten','toelichting.mariWaarom','toelichting.mariWaar','toelichting.calamiteit'],teksten:['teksten'],veiligheid:['veiligheid'],milieu:['milieu']};
const VELD_NAAM={kandidaat:'gegevens',opstap:'opstaplocatie',schip:'schip',waterstand:'waterstand',snelheid:'vaarsnelheid',manTijd:'tijd per manoeuvre',route:'route',brughoogtes:'brughoogtes',aandacht:'aandachtspunten',borden:'verkeerstekens',manoeuvres:'manoeuvres',meldpunten:'meldpunten',teksten:'teksten',veiligheid:'veiligheid',milieu:'milieu',toelichting:'toelichting',
  naam:'naam',geboortedatum:'geboortedatum',cbr:'CBR-relatienummer',lengte:'lengte',breedte:'breedte',hoogte:'hoogte',diepgang:'diepgang',pax:'passagiers',wps:'routepunten',motivatie:'motivatie',eenrichting:'eenrichtingsverkeer',welkomNL:'welkomstwoord (NL)',welkomEN:'welkomstwoord (EN)',slotNL:'slotwoord (NL)',slotEN:'slotwoord (EN)',bez:'bezienswaardigheden',
  tekst:'beschrijving',titel:'titel',uitleg:'uitleg',locatie:'locatie',pos:'plek op de kaart',melding:'melding',maatregelen:'vraag 12',elektrisch:'vraag 13',nul:'vraag 14',ontw:'vraag 15',vesten:'reddingsvesten',vestenLoc:'plaats reddingsvesten',boeien:'reddingsboeien',picto:'pictogram',blusType:'type blusser',werking:'blussende werking',peil:'streefpeil',h:'doorvaarthoogte',
  keren:'keren',aanmeren:'aanmeren',vijfLengtes:'vijf scheepslengtes achteruit',mariWaarom:'3a',mariWaar:'3b',calamiteit:'4a',brughoogte:'brughoogtes (toelichting)',cat:'categorie',foto:'foto',nl:'Nederlands',en:'Engels'};
const veldNaam=k=>VELD_NAAM[k]||k;
const kort=v=>{if(v==null||v==='')return'(leeg)';if(typeof v==='string'){const s=v.replace(/\s+/g,' ').trim();return s.length>90?s.slice(0,88)+'…':s}if(typeof v==='number'||typeof v==='boolean')return String(v);if(Array.isArray(v))return v.length+' item'+(v.length===1?'':'s');return'(gegevens)'};
const pad=(o,p)=>p.split('.').reduce((x,k)=>x==null?undefined:x[k],o);
/* verschillen tussen twee waarden, als lijst regels [soort, omschrijving] */
function verschil(a,b,naam,out,diepte){diepte=diepte||0;if(stableStr(a)===stableStr(b))return out;
  if(Array.isArray(a)||Array.isArray(b)){const A=Array.isArray(a)?a:[],B=Array.isArray(b)?b:[];
    if(naam==='routepunten'||A.some(x=>Array.isArray(x))||B.some(x=>Array.isArray(x))){out.push(['gewijzigd',naam+': '+A.length+' → '+B.length+' punten']);return out}
    const sleutel=x=>x&&typeof x==='object'&&x.id!=null?String(x.id):null;
    if(A.concat(B).every(x=>sleutel(x)!=null)){const mA=new Map(A.map(x=>[sleutel(x),x])),mB=new Map(B.map(x=>[sleutel(x),x]));let erbij=0,weg=0;const gew=[];
      mB.forEach((x,k)=>{if(!mA.has(k))erbij++;else if(stableStr(mA.get(k))!==stableStr(x))gew.push(x)});mA.forEach((x,k)=>{if(!mB.has(k))weg++});
      if(erbij)out.push(['toegevoegd',naam+': '+erbij+' toegevoegd']);if(weg)out.push(['verwijderd',naam+': '+weg+' verwijderd']);
      gew.slice(0,6).forEach(x=>{const o=mA.get(sleutel(x));const sub=[];verschil(o,x,'',sub,diepte+1);out.push(['gewijzigd',naam+(x.titel?' “'+kort(x.titel)+'”':'')+': '+sub.map(s=>s[1]).join('; ')])});
      if(gew.length>6)out.push(['gewijzigd',naam+': nog '+(gew.length-6)+' gewijzigd']);return out}
    if(A.length!==B.length)out.push([B.length>A.length?'toegevoegd':'verwijderd',naam+': '+A.length+' → '+B.length]);else out.push(['gewijzigd',naam+' aangepast']);return out}
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&diepte<3){new Set(Object.keys(a).concat(Object.keys(b))).forEach(k=>{if(k==='id')return;verschil(a[k],b[k],(naam?naam+' › ':'')+veldNaam(k),out,diepte+1)});return out}
  const leegA=a==null||a==='',leegB=b==null||b==='';
  out.push([leegA?'toegevoegd':leegB?'verwijderd':'gewijzigd',(naam||'waarde')+(leegA?': '+kort(b):leegB?' leeggemaakt':': '+kort(a)+' → '+kort(b))]);return out}
function versieVerschil(cA,cB){const per={};Object.keys(STAP_SLEUTELS).forEach(st=>{const out=[];STAP_SLEUTELS[st].forEach(p=>{const top=p.split('.').pop();verschil(pad(cA||{},p),pad(cB||{},p),veldNaam(top),out)});if(out.length)per[st]=out});return per}
async function versiesOpen(r){if(!r)return;if(APP.d23===false){toast(D23_MELDING,true);return}
  const {data,error}=await APP.sb.from('casus_versies').select('nummer,aanleiding,voortgang,gemaakt,gemaakt_door').eq('kandidaat_id',r.id).order('nummer');
  if(error){if(d23Mist(error)){APP.d23=false;toast(D23_MELDING,true)}else toast(foutTekst(error,'Laden'),true);return}APP.d23=true;const vs=data||[];
  const door=v=>v.gemaakt_door?(APP.staffNames[v.gemaakt_door]||(v.aanleiding==='inlevering'?r.naam:'')):'';
  const lijst=vs.length?'<div class="tbl-wrap"><table class="tbl vstbl"><thead><tr><th>Versie</th><th>Moment</th><th>Voortgang</th><th>A</th><th>B</th></tr></thead><tbody>'+vs.map((v,i)=>'<tr><td><b>'+v.nummer+'</b> <span class="note">'+esc(VERSIE_AANL[v.aanleiding]||v.aanleiding)+'</span>'+(door(v)?'<small>'+esc(door(v))+'</small>':'')+'</td><td class="c-date">'+esc(fmtDate(v.gemaakt))+'</td><td class="num">'+(v.voortgang||0)+'%</td><td><input type="radio" name="vsA" value="'+v.nummer+'"'+(i===vs.length-2||(vs.length===1&&i===0)?' checked':'')+' aria-label="Versie '+v.nummer+' als A"></td><td><input type="radio" name="vsB" value="'+v.nummer+'"'+(i===vs.length-1?' checked':'')+' aria-label="Versie '+v.nummer+' als B"></td></tr>').join('')+
    '<tr><td><b>Nu</b> <span class="note">huidige casus</span></td><td class="c-date">'+esc(r.cas&&r.cas.bijgewerkt?fmtDate(r.cas.bijgewerkt):'')+'</td><td class="num">'+((r.cas&&r.cas.voortgang)||0)+'%</td><td></td><td><input type="radio" name="vsB" value="nu" aria-label="Huidige casus als B"></td></tr></tbody></table></div>'
    :'<p class="note">Er zijn nog geen versies. Een versie wordt vanzelf vastgelegd als de kandidaat inlevert, als er feedback wordt verstuurd en bij het markeren als geslaagd.</p>';
  const body=lijst+'<div class="row vsrow">'+(vs.length?'<button type="button" class="btn sm primary" data-vs="vergelijk">Vergelijk A met B</button>':'')+'<button type="button" class="btn sm" data-vs="nu">Huidige stand vastleggen</button></div><div id="vsUit" aria-live="polite"></div>';
  const card=$('#modal .modal-card');card.classList.add('wide');APP.vsFor=r;
  await modalBox('Versies van '+r.naam,'Elke inlevering, feedbackronde en eindcontrole wordt bewaard. Kies twee versies om te zien wat er per stap is veranderd.',body,'Sluiten',null);card.classList.remove('wide');APP.vsFor=null}
async function versieLaad(kid,nr){if(nr==='nu'){const {data}=await APP.sb.from('casussen').select('casus').eq('kandidaat_id',kid).maybeSingle();return data?{casus:data.casus,feedback:null,nummer:'nu'}:null}
  const {data}=await APP.sb.from('casus_versies').select('nummer,casus,feedback,aanleiding,gemaakt').eq('kandidaat_id',kid).eq('nummer',nr).maybeSingle();return data}
$('#modal').addEventListener('click',async e=>{const b=e.target.closest('[data-vs]');if(!b||!APP.vsFor)return;const r=APP.vsFor;
  if(b.dataset.vs==='nu'){b.disabled=true;const n=await versieVastleggen(r.id,'handmatig');b.disabled=false;if(n){toast('Vastgelegd als versie '+n);$('#modalNo')&&$('#modalNo').click();await laadVersies();versiesOpen(r)}return}
  const a=(document.querySelector('input[name="vsA"]:checked')||{}).value,bb=(document.querySelector('input[name="vsB"]:checked')||{}).value;const uit=$('#vsUit');
  if(!a||!bb){uit.innerHTML='<p class="note">Kies een versie A en een versie B.</p>';return}if(a===bb){uit.innerHTML='<p class="note">Kies twee verschillende versies.</p>';return}
  uit.innerHTML='<p class="note">Vergelijken…</p>';const [A,B]=await Promise.all([versieLaad(r.id,+a),versieLaad(r.id,bb==='nu'?'nu':+bb)]);if(!A||!B){uit.innerHTML='<p class="note">Een van de versies kon niet worden geladen.</p>';return}
  const per=versieVerschil(A.casus,B.casus);const fbA=A.feedback||{};
  const stappen=STEPS.filter(s=>s.id!=='controle');const n=Object.keys(per).length;
  uit.innerHTML='<h3 class="vsh">Versie '+esc(String(A.nummer))+' → '+(B.nummer==='nu'?'huidige casus':'versie '+esc(String(B.nummer)))+'</h3>'+(n?'':'<p class="note">Geen verschillen in de casus.</p>')+
    stappen.map(s=>{const d=per[s.id],f=fbA[s.id];if(!d&&!(f&&f.status==='aanpassen'))return'';
      return'<section class="vsstap'+(d?' anders':'')+'"><div class="vsstap-h"><b>'+esc(s.t)+'</b>'+(d?'<span class="pill acc">'+d.length+' wijziging'+(d.length===1?'':'en')+'</span>':'<span class="pill unk">Niet gewijzigd</span>')+(f&&f.status?'<span class="pill '+(f.status==='ok'?'ok':'warn')+'">Feedback bij versie '+esc(String(A.nummer))+': '+(f.status==='ok'?'akkoord':'aanpassen')+'</span>':'')+'</div>'+
        (f&&(f.tekst||'').trim()?'<p class="vsfb">'+esc(f.tekst)+'</p>':'')+(d?'<ul class="vslist">'+d.map(x=>'<li class="'+x[0]+'"><span>'+(x[0]==='toegevoegd'?'+':x[0]==='verwijderd'?'−':'~')+'</span>'+esc(x[1])+'</li>').join('')+'</ul>':'')+'</section>'}).join('')});
document.addEventListener('click',e=>{const b=e.target.closest('[data-versies]');if(!b)return;const id=b.dataset.versies;const r=(APP.roster||[]).find(x=>x.id===id)||{id,naam:APP.targetNaam||'de kandidaat',cas:{voortgang:APP.meta&&APP.meta.voortgang,bijgewerkt:APP.meta&&APP.meta.bijgewerkt}};versiesOpen(r)});
async function laadVersies(){if(!APP.sb||APP.d23===false||!(APP.isStaff||APP.isLm))return;const {data,error}=await APP.sb.from('casus_versies').select('kandidaat_id,nummer,aanleiding,gemaakt').order('nummer');
  if(error){if(d23Mist(error))APP.d23=false;return}APP.d23=true;const o={};(data||[]).forEach(v=>{(o[v.kandidaat_id]=o[v.kandidaat_id]||[]).push(v)});APP.versies=o}

/* ---------- 2. feedbackbibliotheek ---------- */
APP.fbb=null;
async function fbbLaad(force){if(!APP.sb||APP.d23===false){APP.fbb=APP.fbb||[];return APP.fbb}if(APP.fbb&&!force)return APP.fbb;const {data,error}=await APP.sb.from('feedback_blokken').select('*').order('stap').order('titel');
  if(error){if(d23Mist(error))APP.d23=false;APP.fbb=[];return[]}APP.d23=true;APP.fbb=data||[];return APP.fbb}
const fbbVoor=(stap,gebied)=>(APP.fbb||[]).filter(b=>b.actief&&b.stap===stap&&(!b.gebied||b.gebied===gebied));
/* keuzelijst onder het feedbackveld (medewerkers en leermeesters) */
function fbbKeuze(stap){if(APP.role!=='staff')return'';const bs=fbbVoor(stap,APP.targetStad||CITY.id);
  return'<div class="fbb row">'+(bs.length?'<label class="sr" for="fbb-'+stap+'">Standaardfeedback</label><select id="fbb-'+stap+'" data-fbb="'+stap+'"><option value="">Standaardfeedback invoegen…</option>'+bs.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.titel)+'</option>').join('')+'</select>':'')+(APP.isStaff&&APP.d23!==false?'<button type="button" class="linkbtn" data-fbb-bewaar="'+stap+'">Bewaar als standaardfeedback</button>':'')+'</div>'}
document.addEventListener('change',async e=>{const s=e.target.closest&&e.target.closest('select[data-fbb]');if(!s||!s.value)return;const stap=s.dataset.fbb,b=(APP.fbb||[]).find(x=>x.id===s.value);s.value='';if(!b)return;
  const ta=document.querySelector('textarea[data-fb="'+stap+'"]');if(!ta)return;const oud=ta.value.replace(/\s+$/,'');ta.value=(oud?oud+'\n':'')+b.tekst;ta.dispatchEvent(new Event('input',{bubbles:true}));ta.focus();
  const f=fbStep(stap);if(!f||!f.status)setFb(stap,{status:'aanpassen'});
  if(APP.target){const {error}=await APP.sb.rpc('feedback_blok_gebruikt',{p_blok:b.id,p_kandidaat:APP.target});if(!error)b.gebruikt=(b.gebruikt||0)+1}});
document.addEventListener('click',async e=>{const b=e.target.closest('[data-fbb-bewaar]');if(!b||!APP.isStaff)return;const stap=b.dataset.fbbBewaar;const ta=document.querySelector('textarea[data-fb="'+stap+'"]');const tekst=((ta&&ta.value)||'').trim();
  if(!tekst){toast('Schrijf eerst de feedback die je wilt bewaren.',true);return}fbbBewerk({stap,tekst,titel:'',gebied:null,als_controle:false,actief:true})});
async function fbbBewerk(b){const nieuw=!b.id;const stappen=STEPS.filter(s=>s.id!=='controle'&&s.id!=='algemeen');
  const body='<div class="field"><label for="fbbStap">Stap</label><select id="fbbStap">'+stappen.map(s=>'<option value="'+s.id+'"'+(s.id===b.stap?' selected':'')+'>'+esc(s.t)+'</option>').join('')+'</select></div>'+
    '<div class="field"><label for="fbbTitel">Korte titel</label><input id="fbbTitel" maxlength="80" value="'+esc(b.titel||'')+'" placeholder="Bijvoorbeeld: Route te kort"></div>'+
    '<div class="field"><label for="fbbTekst">Feedbacktekst</label><textarea id="fbbTekst" rows="5" maxlength="2000">'+esc(b.tekst||'')+'</textarea></div>'+
    '<div class="field"><label for="fbbGebied">Vaargebied</label><select id="fbbGebied"><option value="">Alle vaargebieden</option>'+STADS.map(s=>'<option value="'+s+'"'+(s===b.gebied?' selected':'')+'>'+esc(STAD_NAAM[s]||s)+'</option>').join('')+'</select></div>'+
    '<label class="kopt"><input type="checkbox" id="fbbControle"'+(b.als_controle?' checked':'')+'> <span><b>Ook als aandachtspunt tonen aan kandidaten</b><small>De kandidaat ziet de titel en tekst bij deze stap en bij Controle. Het telt niet mee voor het percentage en blokkeert inleveren niet.</small></span></label>';
  const y=await modalBox(nieuw?'Standaardfeedback toevoegen':'Standaardfeedback bewerken','',body,'Opslaan','Annuleren',()=>{const t=$('#fbbTitel');t.focus()});if(!y)return;
  const rij={stap:$('#fbbStap').value,titel:$('#fbbTitel').value.trim().slice(0,80),tekst:$('#fbbTekst').value.trim().slice(0,2000),gebied:$('#fbbGebied').value||null,als_controle:$('#fbbControle').checked,bijgewerkt:nowIso()};
  if(!rij.titel||!rij.tekst){toast('Vul een titel en een tekst in.',true);return}
  const q=nieuw?APP.sb.from('feedback_blokken').insert(Object.assign(rij,{aangemaakt_door:APP.uid})):APP.sb.from('feedback_blokken').update(rij).eq('id',b.id);
  const {error}=await q;if(error){toast(d23Mist(error)?D23_MELDING:foutTekst(error,'Opslaan'),true);return}toast(nieuw?'Standaardfeedback bewaard':'Opgeslagen');await fbbLaad(true);if(APP.mode==='dash'&&APP.dashView==='feedback')renderFbBib();else if(APP.mode==='edit')renderPanel()}
async function renderFbBib(){const el=$('#dash');let h='<div class="dash-in fbbib"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="eyebrow">Hulpmiddelen</div><h1 class="pagetitle">Feedbackbibliotheek</h1></div>'+(APP.d23===false?'':'<button type="button" class="btn primary" data-fbbact="nieuw">+ Standaardfeedback toevoegen</button>')+'</div>';
  if(APP.d23===false){el.innerHTML=h+'<section class="lsec"><p>'+D23_MELDING+'</p></section></div>';return}
  if(APP.fbb==null){el.innerHTML=h+'<p class="note">Laden…</p></div>';await fbbLaad();if(APP.fbb!=null&&APP.dashView==='feedback'&&APP.mode==='dash')renderFbBib();return}
  if(!APP.fbbGebruik){APP.fbbGebruik=[];APP.sb.from('feedback_blok_gebruik').select('blok_id,ronde,op').then(({data})=>{APP.fbbGebruik=data||[];if(APP.dashView==='feedback'&&APP.mode==='dash')renderFbBib()})}
  const bs=APP.fbb||[];const per={};(APP.fbbGebruik||[]).forEach(g=>{const x=per[g.blok_id]=per[g.blok_id]||{n:0,r:{}};x.n++;x.r[g.ronde]=(x.r[g.ronde]||0)+1});
  h+='<p class="note">Kies bij het geven van feedback een standaardtekst uit de keuzelijst onder het feedbackveld, en pas hem daarna aan. Zo zie je ook welke feedback vaak terugkomt. Zet een blok op <b>Aandachtspunt</b> om kandidaten er bij die stap zelf op te wijzen.</p>';
  const top=bs.filter(b=>(per[b.id]||{}).n).sort((a,b)=>per[b.id].n-per[a.id].n).slice(0,8);
  if(top.length)h+='<section class="lsec"><div class="lsec-h"><h2>Komt het vaakst terug</h2></div><ol class="fbbtop">'+top.map(b=>{const x=per[b.id];return'<li><b>'+esc(b.titel)+'</b> <span class="note">'+esc((STEPS.find(s=>s.id===b.stap)||{}).t||b.stap)+' · '+x.n+'× gebruikt'+(Object.keys(x.r).length?' ('+Object.keys(x.r).sort().map(k=>(+k?'na inlevering '+k:'voor de eerste inlevering')+': '+x.r[k]).join(', ')+')':'')+'</span>'+(b.als_controle?' <span class="pill ok">Aandachtspunt</span>':'')+'</li>'}).join('')+'</ol></section>';
  STEPS.filter(s=>s.id!=='controle').forEach(s=>{const lijst=bs.filter(b=>b.stap===s.id);
    h+='<section class="lsec"><div class="lsec-h"><h2>'+esc(s.t)+'</h2><span class="note">'+lijst.length+'</span></div>'+(lijst.length?'<div class="tbl-wrap"><table class="tbl dtbl"><thead><tr><th>Titel</th><th>Tekst</th><th>Vaargebied</th><th>Gebruikt</th><th></th></tr></thead><tbody>'+lijst.map(b=>'<tr'+(b.actief?'':' class="dim"')+'><td><b>'+esc(b.titel)+'</b>'+(b.als_controle?' <span class="pill ok">Aandachtspunt</span>':'')+(b.actief?'':' <span class="pill unk">Uit</span>')+'</td><td data-l="Tekst" class="c-wide"><small>'+esc(kort(b.tekst))+'</small></td><td data-l="Vaargebied">'+esc(b.gebied?(STAD_NAAM[b.gebied]||b.gebied):'Alle')+'</td><td data-l="Gebruikt" class="num">'+((per[b.id]||{}).n||b.gebruikt||0)+'×</td><td class="c-act"><div class="acts"><button type="button" class="btn sm" data-fbbact="edit" data-id="'+esc(b.id)+'">Bewerken</button><button type="button" class="btn sm" data-fbbact="actief" data-id="'+esc(b.id)+'">'+(b.actief?'Uitzetten':'Aanzetten')+'</button><button type="button" class="btn sm danger" data-fbbact="weg" data-id="'+esc(b.id)+'">Verwijderen</button></div></td></tr>').join('')+'</tbody></table></div>':'<p class="note">Nog geen standaardfeedback voor deze stap.</p>')+'</section>'});
  el.innerHTML=h+'</div>'}
$('#dash').addEventListener('click',async e=>{const b=e.target.closest('[data-fbbact]');if(!b||APP.dashView!=='feedback'||!APP.isStaff)return;const a=b.dataset.fbbact,x=(APP.fbb||[]).find(y=>y.id===b.dataset.id);
  if(a==='nieuw')return fbbBewerk({stap:'route',tekst:'',titel:'',gebied:null,als_controle:false,actief:true});if(!x)return;
  if(a==='edit')return fbbBewerk(x);
  if(a==='actief'){const {error}=await APP.sb.from('feedback_blokken').update({actief:!x.actief,bijgewerkt:nowIso()}).eq('id',x.id);if(error){toast(foutTekst(error,'Opslaan'),true);return}await fbbLaad(true);renderFbBib();return}
  if(a==='weg'){const y=await confirmBox('Standaardfeedback verwijderen?','“'+x.titel+'” verdwijnt uit de bibliotheek, samen met de telling van hoe vaak hij is gebruikt. Feedback die al aan kandidaten is gegeven blijft staan. Wil je de telling bewaren? Zet hem dan uit in plaats van verwijderen.','Verwijderen');if(!y)return;
    const {error}=await APP.sb.from('feedback_blokken').delete().eq('id',x.id);if(error){toast(foutTekst(error,'Verwijderen'),true);return}toast('Verwijderd');APP.fbbGebruik=null;await fbbLaad(true);renderFbBib()}});
/* kandidaat: veelgemaakte punten bij een stap (alleen blokken die als aandachtspunt aanstaan) */
function fbbAandacht(stap){if(APP.role!=='kandidaat'||!APP.fbb)return'';const bs=(stap==='controle'?(APP.fbb||[]).filter(b=>b.actief&&b.als_controle&&(!b.gebied||b.gebied===CITY.id)):fbbVoor(stap,CITY.id).filter(b=>b.als_controle));if(!bs.length)return'';
  return'<section class="fbbhint"><b>Let op: hier gaat het vaak mis</b><ul>'+bs.map(b=>'<li>'+(stap==='controle'?'<span class="note">'+esc((STEPS.find(s=>s.id===b.stap)||{}).t||'')+':</span> ':'')+'<b>'+esc(b.titel)+'</b> '+esc(b.tekst)+'</li>').join('')+'</ul></section>'}

/* ---------- 3. overzicht: statusvlakjes per stap ---------- */
const STAP_KORT={kandidaat:'Gegevens',route:'Route',bruggen:'Bruggen',aandacht:'Aandachtspunten',borden:'Verkeerstekens',manoeuvres:'Manoeuvres',marifoon:'Marifoon',teksten:'Teksten',veiligheid:'Veiligheid',milieu:'Milieu'};
function stapVlakken(r){const s=r.cas&&r.cas.stap_status;if(!s)return'';const t={done:'af',part:'deels',todo:'leeg'};
  return'<div class="stapvl" role="img" aria-label="'+esc(STEPS.filter(x=>x.id!=='controle').map(x=>(STAP_KORT[x.id]||x.t)+': '+(t[s[x.id]]||'onbekend')).join(', '))+'">'+STEPS.filter(x=>x.id!=='controle').map(x=>'<span class="sv '+(s[x.id]||'todo')+'" title="'+esc((STAP_KORT[x.id]||x.t)+': '+(t[s[x.id]]||'onbekend'))+'"></span>').join('')+'</div>'}
function versiePill(r){const v=versieInfo(r);return(v.inleveringen?'<span class="pill unk" title="Aantal keer ingeleverd">Versie '+v.inleveringen+'</span>':'')+(v.klaarVoorControle?'<span class="pill acc">Klaar voor controle</span>':'')}
/* filters boven de lijst */
const EXAM_BINNEN=[['','Alle examendatums'],['7','Examen binnen 7 dagen'],['14','Examen binnen 14 dagen'],['30','Examen binnen 30 dagen'],['geen','Nog geen examendatum']];
const STATUS_FILTER=[['','Alle statussen'],['uitgenodigd','Nog niet gestart'],['bezig','Bezig'],['ingeleverd','Ingeleverd'],['controle','Klaar voor controle']];
function dashFilters(map){const gs=(APP.groepen||[]).filter(g=>map==='alle'||g.stad===map);
  return'<div class="dfilters"><label class="sr" for="dfStatus">Status</label><select id="dfStatus" data-dsel="dashStatus">'+STATUS_FILTER.map(o=>'<option value="'+o[0]+'"'+((APP.dashStatus||'')===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select>'+
    '<label class="sr" for="dfGroep">Groep</label><select id="dfGroep" data-dsel="dashGroep"><option value="">Alle groepen</option><option value="geen"'+(APP.dashGroep==='geen'?' selected':'')+'>Zonder groep</option>'+gs.map(g=>'<option value="'+esc(g.id)+'"'+(APP.dashGroep===g.id?' selected':'')+'>'+esc(g.naam)+'</option>').join('')+'</select>'+
    (trajectZichtbaar()?'<label class="sr" for="dfExam">Examen</label><select id="dfExam" data-dsel="dashExam">'+EXAM_BINNEN.map(o=>'<option value="'+o[0]+'"'+((APP.dashExam||'')===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select>':'')+
    ((APP.dashStatus||APP.dashGroep||APP.dashExam)?'<button type="button" class="linkbtn" data-dsel-wis>Filters wissen</button>':'')+'</div>'}
function dashFilterToe(list){const st=APP.dashStatus||'',gr=APP.dashGroep||'',ex=APP.dashExam||'';
  return list.filter(r=>{if(st==='controle'){if(!versieInfo(r).klaarVoorControle)return false}else if(st&&r.status!==st)return false;
    if(gr==='geen'&&r.groep_id)return false;if(gr&&gr!=='geen'&&r.groep_id!==gr)return false;
    if(ex){const t=traject(r);if(ex==='geen')return!t.exam;if(!t.exam)return false;const d=dDiff(t.exam);if(d<0||d>+ex)return false}return true})}
$('#dash').addEventListener('change',e=>{const s=e.target.closest&&e.target.closest('[data-dsel]');if(!s)return;APP[s.dataset.dsel]=s.value;renderDash()});
$('#dash').addEventListener('click',e=>{if(!e.target.closest('[data-dsel-wis]'))return;APP.dashStatus='';APP.dashGroep='';APP.dashExam='';renderDash()});

/* ---------- 7. vrijstellingschecklist met werkvorm ---------- */
const WERKVORMEN=[['flagship','In loondienst bij Flagship'],['extern','In loondienst bij een andere werkgever'],['zzp','Zzp'],['eigen','Eigen bedrijf'],['vrijwilliger','Vrijwilliger']];
const werkvormNaam=k=>(WERKVORMEN.find(w=>w[0]===k)||[,''])[1];
const ALLE_VORMEN=WERKVORMEN.map(w=>w[0]);
/* veld: bestaand datumveld in leden; anders staat de datum in leden.vrij_stappen[k]. wie: wie de stap afvinkt */
const VRIJ_STAPPEN=[
  {k:'formulieren',n:'Formulieren van Flagship',vorm:['flagship'],wie:'flagship',veld:'vrij_verstuurd_op',t:'Flagship mailt je het vaartijdenformulier en de werkgeversverklaring.'},
  {k:'werkgever',n:'Formulieren van je werkgever',vorm:['extern'],wie:'kandidaat',t:'Laat je werkgever het vaartijdenformulier en de werkgeversverklaring invullen en ondertekenen.'},
  {k:'bewijs_zzp',n:'Bewijs zzp',vorm:['zzp'],wie:'kandidaat',t:'Verzamel je bewijs: een verklaring van opdracht van je opdrachtgever(s) en je facturen.'},
  {k:'bewijs_eigen',n:'Bewijs eigen bedrijf',vorm:['eigen'],wie:'kandidaat',t:'Verzamel je bewijs: contracten of je ticketregistratie, een uittreksel van de KvK van maximaal 3 maanden oud en, als je die hebt, de vergunning van de gemeente.'},
  {k:'bewijs_vrijwilliger',n:'Bewijs vrijwilliger',vorm:['vrijwilliger'],wie:'kandidaat',t:'Verzamel je bewijs: een verklaring van de organisatie waarvoor je als vrijwilliger vaart, met je vaardagen.'},
  {k:'sab_aangevraagd',n:'Aanvragen in de SAB-webshop',vorm:ALLE_VORMEN,wie:'kandidaat',t:w=>'Vraag in de webshop van het SAB je vaartijdverklaring aan: <b>Vaartijdenverklaring</b> → <b>Aanvraagverklaring vaartijd open rondvaartboot</b> → kies <b>'+(w==='zzp'||w==='eigen'?'zzp':w==='vrijwilliger'?'de optie die bij jou past':'loondienst')+'</b>. Voeg je formulieren of bewijs toe.'},
  {k:'sab_ontvangen',n:'SAB-verklaring ontvangen',vorm:ALLE_VORMEN,wie:'kandidaat',t:'Je SAB-vaartijdverklaring is binnen. Hij wordt thuisbezorgd; dat duurt meestal ongeveer 2 weken.'},
  {k:'cbr_aangevraagd',n:'Vrijstelling aanvragen bij het CBR',vorm:ALLE_VORMEN,wie:'kandidaat',veld:'vrij_geupload_op',t:'Vul op cbr.nl het <a href="https://www.cbr.nl/nl/service/nl/formulier/aanvraagformulier-vrijstelling-praktijktoetsen-1-en-2-schipper-open-rondvaartboot-beperkt-vaargebied" target="_blank" rel="noopener">aanvraagformulier vrijstelling praktijktoetsen 1 en 2</a> in en stuur het met je SAB-vaartijdverklaring naar het CBR.'},
  {k:'cbr_bevestiging',n:'CBR-bevestiging uploaden',vorm:ALLE_VORMEN,wie:'kandidaat',veld:'vrij_geregistreerd_op',t:'Het CBR mailt je het besluit. Dat duurt maximaal 6 weken. Upload de bevestiging hier: de pdf, of de mail als pdf of schermafbeelding.'}];
const vrijKolommen=r=>!!r&&Object.prototype.hasOwnProperty.call(r,'werkvorm');
const vrijStappenVoor=w=>VRIJ_STAPPEN.filter(s=>s.vorm.includes(w||'flagship'));
const vrijDatum=(r,s)=>s.veld?dParse(r[s.veld]):dParse(((r.vrij_stappen||{})[s.k])||null);
/* een stap van de kandidaat telt ook als gedaan als een latere stap al is afgerond (bijvoorbeeld de CBR-aanvraag) */
function vrijGedaan(r,s){if(vrijDatum(r,s))return true;if(s.wie==='flagship')return false;const ss=vrijStappenVoor(r.werkvorm);const i=ss.indexOf(s);return ss.slice(i+1).some(x=>x.veld&&x.wie!=='flagship'&&vrijDatum(r,x))}
/* huidige stap en sinds wanneer die openstaat (voor het overzicht en de herinneringen) */
function vrijStand(r){const ss=vrijStappenVoor(r.werkvorm);let vorige=null;for(const s of ss){if(!vrijGedaan(r,s))return{stap:s,sinds:vorige,klaar:false};vorige=vrijDatum(r,s)||vorige}return{stap:null,sinds:vorige,klaar:true}}
const VRIJ_TRAAG={sab_ontvangen:10};/* na zoveel dagen openstaan een waarschuwing (SAB duurt ongeveer 2 weken) */
function vrijLinks(k){const v=((APP.inst||{}).vrijstelling||{})[k]||{};const a=[];if(/^https:\/\//.test(v.video||''))a.push('<a href="'+esc(v.video)+'" target="_blank" rel="noopener">Bekijk het filmpje</a>');if(/^https:\/\//.test(v.voorbeeld||''))a.push('<a href="'+esc(v.voorbeeld)+'" target="_blank" rel="noopener">Zo ziet het eruit</a>');return a.length?'<span class="vrlinks">'+a.join(' · ')+'</span>':''}
/* de checklist in "Jouw traject" van de kandidaat */
function vrijChecklist(r,pv){const w=r.werkvorm||null;const kies=!pv&&vrijKolommen(r);
  const s=(ok,txt,datum,btn)=>'<li class="'+(ok?'ok':'')+'"><span aria-hidden="true">'+(ok?'✓':'○')+'</span><span>'+txt+(datum?' <small>'+esc(datum)+'</small>':'')+'</span>'+(btn||'')+'</li>';
  let h=kies||pv?'<div class="field vrwv"><label for="vrWerkvorm">Hoe vaar je je vaardagen?</label><select id="vrWerkvorm" data-vrwv'+(pv?' disabled':'')+'><option value="">Kies je werkvorm…</option>'+WERKVORMEN.map(x=>'<option value="'+x[0]+'"'+(x[0]===w?' selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select><small class="note">De stappen hieronder passen zich aan je werkvorm aan.</small></div>':'';
  const up=dParse(r.vrij_geupload_op),reg=dParse(r.vrij_geregistreerd_op);
  h+='<ol class="tj-stappen">'+vrijStappenVoor(w).map(st=>{const d=vrijDatum(r,st),ok=vrijGedaan(r,st);const tekst=(typeof st.t==='function'?st.t(w):st.t)+vrijLinks(st.k);let btn='';
    if(st.k==='cbr_bevestiging')btn=cbrKnop(!!reg,!!up);
    else if(st.k==='cbr_aangevraagd')btn=reg?'':up?'<button type="button" class="linkbtn" data-lact="tj" data-stap="geupload" data-aan="0">Ongedaan maken</button>':'<button type="button" class="btn sm" data-lact="tj" data-stap="geupload" data-aan="1">Ik heb hem aangevraagd</button>';
    else if(st.wie==='kandidaat'&&(kies||pv))btn=d?'<button type="button" class="linkbtn" data-vrst="'+st.k+'" data-aan="0">Ongedaan maken</button>':'<button type="button" class="btn sm" data-vrst="'+st.k+'" data-aan="1">Gedaan</button>';
    const datum=d?(st.wie==='flagship'?'verstuurd op ':'gedaan op ')+dFmt(d):st.wie==='flagship'?'nog niet verstuurd':'';
    return s(ok,tekst,datum,ok&&!d?'':btn)}).join('')+'</ol>';return h}
async function vrijZetten(werkvorm,stap,aan){if(isPreview()){const r=trajectVoorbeeld();if(werkvorm)r.werkvorm=werkvorm;if(stap){r.vrij_stappen=Object.assign({},r.vrij_stappen||{});if(aan)r.vrij_stappen[stap]=dIso(dToday());else delete r.vrij_stappen[stap]}renderLeer();return}
  const {data,error}=await APP.sb.rpc('vrijstelling_zetten',{p_werkvorm:werkvorm||null,p_stap:stap||null,p_aan:!!aan});if(error){toast(d23Mist(error)?'Opslaan lukt nog niet. Vraag Flagship Academy om de database bij te werken.':foutTekst(error,'Opslaan'),true);return}
  const row=Array.isArray(data)?data[0]:data;if(row)Object.assign(APP.lid,row);toast(werkvorm?'Werkvorm opgeslagen':aan?'Opgeslagen. Je opleider ziet het direct.':'Teruggezet');renderLeer()}
$('#leer').addEventListener('change',e=>{const s=e.target.closest&&e.target.closest('[data-vrwv]');if(s&&s.value)vrijZetten(s.value,null,null)});
$('#leer').addEventListener('click',e=>{const b=e.target.closest('[data-vrst]');if(b)vrijZetten(null,b.dataset.vrst,b.dataset.aan==='1')});
/* medewerker: werkvorm en stappen in "Traject en datums" */
function vrijEditHtml(r){if(!vrijKolommen(r))return'';const w=r.werkvorm||'';
  return'<div class="field"><label for="tjWerkvorm">Werkvorm</label><select id="tjWerkvorm"><option value="">Nog niet gekozen</option>'+WERKVORMEN.map(x=>'<option value="'+x[0]+'"'+(x[0]===w?' selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select></div>'+
    '<div id="tjVrijExtra">'+VRIJ_STAPPEN.filter(s=>!s.veld).map(s=>{const d=((r.vrij_stappen||{})[s.k])||'';return'<div class="tjstap" data-vrk="'+s.k+'" data-vorm="'+s.vorm.join(' ')+'"><label class="kopt"><input type="checkbox" id="tjVS_'+s.k+'c"'+(d?' checked':'')+'> <span>Kandidaat: '+(typeof s.t==='function'?s.t(w||'flagship').replace(/<[^>]+>/g,''):s.t)+'</span></label><input type="date" id="tjVS_'+s.k+'" value="'+esc(d)+'" aria-label="Datum"></div>'}).join('')+'</div>'}
function vrijEditLees(r){if(!vrijKolommen(r)||!$('#tjWerkvorm'))return null;const st=Object.assign({},r.vrij_stappen||{});VRIJ_STAPPEN.filter(s=>!s.veld).forEach(s=>{const el=$('#tjVS_'+s.k);if(!el)return;if(el.value)st[s.k]=el.value;else delete st[s.k]});return{werkvorm:$('#tjWerkvorm').value||null,vrij_stappen:st}}
function vrijEditKoppel(){const sel=$('#tjWerkvorm');if(!sel)return;const upd=()=>{const w=sel.value||'flagship';$$('#tjVrijExtra .tjstap').forEach(x=>{x.hidden=!x.dataset.vorm.split(' ').includes(w)})};sel.addEventListener('change',upd);upd();
  $$('#tjVrijExtra .tjstap').forEach(s=>{const c=s.querySelector('input[type=checkbox]'),d=s.querySelector('input[type=date]');c.addEventListener('change',()=>{if(c.checked&&!d.value)d.value=dIso(dToday());if(!c.checked)d.value=''});d.addEventListener('change',()=>{c.checked=!!d.value})})}
/* Voortgang → Vrijstelling: wie staat waar */
function vrijOverzicht(kand){const lijst=kand.filter(r=>r.vrij_nodig!==false);if(!lijst.some(vrijKolommen))return'<p class="note">'+D23_MELDING+'</p>';
  const rij=r=>{const v=vrijStand(r);const open=v.sinds&&v.stap?dDiff(v.sinds)*-1:null;const traag=v.stap&&VRIJ_TRAAG[v.stap.k]&&open!=null&&open>=VRIJ_TRAAG[v.stap.k];
    const stapTxt=v.klaar?'<span class="pill ok">Rond</span>':v.stap?esc(v.stap.n):'';
    return'<tr><td class="c-person"><b>'+esc(r.naam)+'</b> <span class="pill stad '+esc(r.stad||'amsterdam')+'">'+esc(STAD_NAAM[r.stad||'amsterdam']||r.stad)+'</span></td><td data-l="Werkvorm">'+(r.werkvorm?esc(werkvormNaam(r.werkvorm)):'<span class="note">Nog niet gekozen</span>')+'</td><td data-l="Staat bij">'+stapTxt+(v.stap&&v.stap.wie==='flagship'?' <span class="pill acc">Actie Flagship</span>':'')+'</td><td data-l="Sinds" class="c-date">'+(open!=null?(open===0?'vandaag':open+' dag'+(open===1?'':'en'))+(traag?' <span class="pill warn">Lang open</span>':''):'–')+'</td><td class="c-act"><button type="button" class="btn sm" data-dact="traject" data-id="'+esc(r.id)+'">Bijwerken</button></td></tr>'};
  const volgorde=r=>{const v=vrijStand(r);return v.klaar?999:vrijStappenVoor(r.werkvorm).indexOf(v.stap)};
  return lijst.length?'<div class="tbl-wrap"><table class="tbl dtbl"><thead><tr><th>Kandidaat</th><th>Werkvorm</th><th>Staat bij</th><th>Open sinds</th><th></th></tr></thead><tbody>'+lijst.slice().sort((a,b)=>(volgorde(a)-volgorde(b))||a.naam.localeCompare(b.naam)).map(rij).join('')+'</tbody></table></div>':'<p class="note">Geen kandidaten met een vrijstelling.</p>'}

/* Instellingen → Vrijstellingschecklist: filmpje en voorbeeld per stap */
function vrijInstSectie(){const v=(APP.inst&&APP.inst.vrijstelling)||{};
  return'<section class="lsec" id="instVrij"><div class="lsec-h"><h2>Vrijstellingschecklist</h2></div><p class="note">Zet per stap een link naar een kort filmpje (bijvoorbeeld een schermopname van de SAB-webshop of het CBR-formulier) of naar een voorbeeld van het ingevulde formulier. Kandidaten zien de link bij die stap. Alleen links die met https:// beginnen worden getoond.</p><form id="instVrijForm" class="instgrid">'+
    VRIJ_STAPPEN.map(st=>{const x=v[st.k]||{};return'<div class="field"><label for="vr_'+st.k+'_video">'+esc(st.n)+': filmpje</label><input type="url" id="vr_'+st.k+'_video" name="'+st.k+'|video" value="'+esc(x.video||'')+'" placeholder="https://" maxlength="400"></div><div class="field"><label for="vr_'+st.k+'_voorbeeld">'+esc(st.n)+': voorbeeld</label><input type="url" id="vr_'+st.k+'_voorbeeld" name="'+st.k+'|voorbeeld" value="'+esc(x.voorbeeld||'')+'" placeholder="https://" maxlength="400"></div>'}).join('')+
    '<div class="row instrow"><button type="submit" class="btn primary">Opslaan</button></div></form></section>'}
$('#dash').addEventListener('submit',async e=>{if(e.target.id!=='instVrijForm'||!APP.isStaff)return;e.preventDefault();const w={};let fout=false;
  new FormData(e.target).forEach((val,key)=>{const [k,veld]=key.split('|');const v=String(val||'').trim();if(!v)return;if(!/^https:\/\//.test(v)){fout=true;return}(w[k]=w[k]||{})[veld]=v.slice(0,400)});
  if(fout){toast('Gebruik alleen links die met https:// beginnen.',true);return}if(await instSave('vrijstelling',w))toast('Opgeslagen');renderInstellingen()});
