import {confirmMessage as confirm} from '../ui/locale-text.mjs';
import {api,account} from './client.mjs';
import {numberTitles,documentDefaults,eligible,formatDocumentNumber,scoped,validateNumberSetting} from './number-format.mjs';
import {leaderText} from './project-leader-picker.mjs';
import {swissDay} from './model.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const check=(name,label,on)=>`<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''}><span>${label}</span></label>`;
const pick=(name,label,choices,value)=>`<label>${label}<select name="${name}">${choices.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(value)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const modes=[['plain','Firmenweit'],['leader','Projektleiternummer'],['centerLeader','Kostenstelle + Projektleiter']];
const titles={...numberTitles,customer:'Kundennummer'};
const separators=[['.','Punkt (.)'],['-','Bindestrich (-)'],['/','Schrägstrich (/)'],['_','Unterstrich (_)'],[' ','Leerzeichen'],['','Kein Trennzeichen']];
const examples={order:'A.',offer:'OF.',report:'RR.',customer:'KD.',plant:'T.',delivery:'LS.'};
const defaults=documentDefaults();

export async function mountDocumentSettings(root){
 root.dataset.uiText='';
 root.textContent='Dokumentvorlagen werden geladen …';
 try{
  let saved=await api('/company/document-settings');
  if(!root.isConnected)return;
  let layout=saved.layout?{reportSignature:false,...saved.layout}:null,sample=saved.editable.includes('offer')?'offer':'report';
  let kind=layout&&new URLSearchParams(location.search).get('view')==='layout'?'layout':saved.editable[0],draft=structuredClone(saved.value),selected='',timer,sequence=0,dirty=false;
  const inactive=()=>!root.isConnected;
  const render=()=>{
   const tabs=`<div role="group" class="number-tabs" aria-label="Dokumenttyp">${[...(layout?['layout']:[]),...saved.editable].map(k=>`<button type="button" data-kind="${k}" aria-pressed="${k===kind}">${k==='layout'?'Firmenvorlagen':titles[k]}</button>`).join('')}</div>`;
   const actions=`<div class="number-actions"><button class="primary" type="submit">Vorlagen speichern</button>
    <button type="button" data-reload>Neu laden</button><span role="status" data-status>${dirty?'Ungespeicherte Änderungen':''}</span></div>`;
   const s=draft[kind],optional=['report','customer','plant'].includes(kind);
   if(kind==='layout'){
    ++sequence;clearTimeout(timer);
    root.innerHTML=tabs+`<form id="documentSettingsForm">
     <div class="layout-grid">
      <section class="card layout-settings">
       <h2>Briefkopf & Gestaltung</h2>
       <div class="grid">
        <label>Akzentfarbe<input type="color" name="accent" value="${layout.accent}"></label>
        ${pick('font','Schriftart',[['open-sans','Open Sans'],['lato','Lato']],layout.font)}
        ${pick('logoSide','Logoposition',[['left','Links'],['right','Rechts']],layout.logoSide)}
        <label>Logogrösse<input type="range" min="32" max="64" step="1" name="logoSize" value="${layout.logoSize}"></label>
       </div>
       <label>Zusatz in der Fusszeile<input name="footer" translate="no" maxlength="145" value="${esc(layout.footer)}"></label>
       <p class="number-help">Logo, Adresse und MWST-Nummer stammen aus den Firmendaten.</p>
       <h3>Bedingungen für neue Offerten</h3>
       <div class="grid">
        <label>Zahlungsbedingungen<textarea translate="no" name="payment" rows="3" maxlength="600">${esc(layout.payment)}</textarea></label>
        <label>Lieferbedingungen<textarea translate="no" name="delivery" rows="3" maxlength="600">${esc(layout.delivery)}</textarea></label>
       </div>
       <p class="number-help">Die Bedingungen ergänzen den Schlusstext. Bestehende Aufträge behalten ihre Vorlage.</p>
       <h3>Unterschrift & Firmenstempel</h3>
       ${check('offerSignature','Bei Offerten nach Unterschrift fragen',layout.offerSignature)}
       ${check('orderSignature','Bei Auftragsbestätigungen nach Unterschrift fragen',layout.orderSignature)}
       ${check('reportSignature','Eigene Unterschrift beim Regierapport anbieten',layout.reportSignature)}
       ${check('stamp','Firmenstempel zur Unterschrift ergänzen',layout.stamp)}
       <p class="number-help">Bei Offerten und Auftragsbestätigungen zeichnet die zugeteilte Projektleitung. Beim Rapport bestätigt der angemeldete Mitarbeiter seine eigene Unterschrift vor der Kundenbestätigung.</p>
       <div class="layout-links"><a href="/portal.html?section=personal" target="_blank" rel="noopener">Meine Unterschrift</a><a href="/portal.html?section=${account.company.internalWorkspace?'personal':'company'}" target="_blank" rel="noopener">Firmenstempel</a></div>
       ${actions}
      </section>
      <section class="card layout-sample">
       <div class="layout-controls">${pick('sample','Live-Vorschau',[['offer','Offerte'],['order','Auftragsbestätigung'],['report','Regierapport'],['routine','Stücknachweis'],['design','Bauartnachweis'],['declaration','Konformitätserklärung']],sample)}
        <button type="button" data-zoom>Vergrössern</button></div>
       <div data-layout-paper aria-live="polite"></div>
       <p class="number-help">Muster mit Beispieldaten. Die Vorschau reserviert keine Nummer.</p>
      </section>
     </div></form>`;
    const paper=root.querySelector('[data-layout-paper]');
    const preview=()=>{
     const seq=++sequence;
     clearTimeout(timer);
     timer=setTimeout(async()=>{
      try{
       const {layoutPreview}=await import('./layout-preview.mjs');
       const pages=await layoutPreview(sample,layout,draft);
       if(!inactive()&&seq===sequence)paper.replaceChildren(...pages);
      }catch(error){if(seq===sequence)paper.textContent=error.message;}
     },115);
    };
    root.querySelector('[data-zoom]').onclick=()=>{
     const modal=document.createElement('dialog');
     modal.className='layout-zoom';modal.dataset.uiText='';
     modal.innerHTML='<button type="button">Schliessen</button>';
     document.body.append(modal);
     const parent=paper.parentNode;
     modal.append(paper);modal.onclose=()=>{parent.insertBefore(paper,parent.lastElementChild);modal.remove();};
     modal.querySelector('button').onclick=()=>modal.close();modal.showModal();
    };
    wire(root.querySelector('form'),root.querySelector('[data-status]'));
    root.querySelector('form').oninput=event=>{
     const input=event.target,key=input.name;
     if(key==='sample')sample=input.value;
     else if(Object.hasOwn(layout,key)){
      layout[key]=input.type==='range'?Number(input.value):input.type==='checkbox'?input.checked:input.value;
      dirty=true;root.querySelector('[data-status]').textContent='Ungespeicherte Änderungen';
     }
     preview();
    };
    preview();return;
   }
   const leaders=saved.leaders.filter(l=>eligible(s,l));
   if(!leaders.some(l=>l.id===selected))selected=leaders[0]?.id||'';
   const active=s.enabled;
   root.innerHTML=tabs+`
   <form id="documentSettingsForm">
   <div class="number-layout">
    <section class="card number-config">
     <h2>${kind==='order'?'Auftrag / Auftragsbestätigung':titles[kind]}</h2>
     ${optional?check('enabled',kind==='plant'?'Typennummer je Anlage automatisch vergeben':'Automatische Laufnummer verwenden',active):''}
     ${kind==='plant'?'<p class="number-help">Erst beim Erstellen des Auftrags aus einer Offerte erhält jede Anlage eine eigene Nummer. Bestehende Aufträge bleiben unverändert.</p>':''}
     ${!active?`<p class="muted">${kind==='plant'?'Neue Anlagen erhalten keine automatische Typennummer.':kind==='report'?'Die bisherige Rapportnummer aus Datum und Zufallscode bleibt aktiv.':'Die Kundennummer kann weiterhin von Hand eingetragen werden.'}</p>`:`
     <div class="grid">
      ${pick('mode','Nummernkreis',modes,s.mode)}
      <label>Stellen der Laufnummer<input name="digits" type="number" min="1" max="10" step="1" required value="${s.digits}"></label>
      ${s.fromOffer?'':`<label>${scoped(s)?'Startwert je neuem Nummernkreis':'Nächste Laufnummer'}<input name="next" type="number" min="0" step="1" max="9999999999" required value="${s.next}"></label>`}
      <label>Präfix<input type="text" name="prefix" maxlength="20" placeholder="A." value="${esc(s.prefix)}"></label>
      ${pick('year','Jahreszahl',[[0,'Ohne Jahr'],[2,'Zweistellig'],[4,'Vierstellig']],s.includeYear?s.yearDigits:0)}
      ${s.includeYear||s.mode==='centerLeader'?pick('separator','Trennzeichen nach Jahr oder Kostenstelle',separators,s.separator):''}
     </div>
     ${s.includeYear&&!s.fromOffer?check('annual','Zum Jahreswechsel neu starten',s.annual):''}
     ${kind==='order'?check('fromOffer','Laufnummer der Offerte übernehmen',s.fromOffer):''}
     <p class="number-help">${s.fromOffer?'Die Laufnummer stammt aus der genehmigten Offerte. Bei einer bereits vergebenen Auftragsnummer wird kein Auftrag erstellt.':s.mode!=='plain'?'Jeder Nummernkreis zählt separat. Bei voller Stellenzahl wird die Vergabe gestoppt. Bestehende Zähler laufen weiter.':s.annual?'Am 1. Januar beginnt ein neuer Zähler mit dem gewählten Startwert.':'Die Laufnummer zählt über den Jahreswechsel hinaus weiter.'}</p>
     ${optional||kind==='delivery'?'':`<details class="number-texts"><summary>Einleitung und Schlusstext</summary>
      <label>Einleitung<textarea translate="no" name="intro" maxlength="10000" rows="4">${esc(s.intro)}</textarea></label>
      <label>Schlusstext / Bedingungen<textarea translate="no" name="closing" maxlength="10000" rows="4">${esc(s.closing)}</textarea></label>
      ${kind==='order'?'<p class="muted">Aufträge übernehmen vorhandene Bedingungen der genehmigten Offerte.</p>':''}
     </details>`}`}
    </section>
    <section class="card number-preview" aria-live="polite">
     <h2>Vorschau</h2>
     ${active&&s.mode!=='plain'?leaders.length?pick('previewLeader','Projektleiter für die Vorschau',leaders.map(l=>[l.id,leaderText(l)]),selected):'<p class="number-warning">Bitte zuerst unter Mitarbeitende einen aktiven Projektleiter mit den erforderlichen Nummern einrichten.</p>':''}
     <div class="number-sample" translate="no" data-number="${kind}"></div>
     <p class="number-help" data-format></p>
     <div data-history></div>
     <p class="number-help" data-check></p>
    </section>
   </div>
   ${actions}
   <p class="number-help">Bestehende Nummern und Texte bleiben erhalten. Die Vorschau reserviert keine Nummer.</p></form>`;
   const form=root.querySelector('form'),status=root.querySelector('[data-status]');
   const el=name=>form.elements.namedItem(name);
   if(el('previewLeader'))el('previewLeader').translate=false;
   const preview=()=>{
    const seq=++sequence;
    clearTimeout(timer);
    const sample=root.querySelector('[data-number]'),hint=root.querySelector('[data-format]'),history=root.querySelector('[data-history]'),check=root.querySelector('[data-check]');
    sample.textContent='';history.replaceChildren();check.textContent='';hint.textContent='';
    if(!s.enabled){hint.textContent='Automatische Laufnummer ausgeschaltet.';return;}
    const leader=leaders.find(l=>l.id===selected);
    if(s.mode!=='plain'&&!leader)return;
    try{
     validateNumberSetting(kind,s);
     sample.textContent=formatDocumentNumber(s,swissDay().slice(0,4),leader,s.fromOffer?1:s.next);
    }catch(e){check.textContent=e.message;return;}
    hint.textContent=s.fromOffer?'Beispiel mit Laufnummer 1':s.mode==='centerLeader'?'Kostenstelle · Projektleiternummer + Laufnummer':s.mode==='leader'?'Projektleiternummer + Laufnummer':'Nächste freie Nummer';
    timer=setTimeout(async()=>{
     if(inactive()||seq!==sequence)return;
     try{
      const data=await api('/company/numbering/'+kind+'/preview',{method:'POST',body:{setting:s,leaderId:selected}});
      if(inactive()||seq!==sequence)return;
      if(!s.fromOffer)sample.textContent=data.next[0]||'–';
      const group=(label,values)=>`<div class="number-history"><strong>${label}</strong>${values.length?values.map(n=>`<span translate="no">${esc(n)}</span>`).join(''):'<span>Keine Nummer vergeben</span>'}</div>`;
      history.innerHTML=group('Zuletzt vergeben',data.last)+(!s.fromOffer&&data.next.length?group('Nächste freie Nummern',data.next):'');
      if(!s.fromOffer&&s.mode!=='plain'&&data.next.length){
       const left=10**s.digits-data.start;
       if(left<=Math.min(50,Math.ceil(10**s.digits/10)))check.textContent='Noch höchstens '+left+' Nummern verfügbar. Bitte die Stellenzahl prüfen.';
      }
      if(!s.fromOffer&&!data.next.length)check.textContent='Nummernkreis ausgeschöpft. Bitte in den Dokumentvorlagen mehr Stellen wählen.';
     }catch(error){if(seq===sequence){sample.textContent='–';check.textContent=error.message;}}
    },180);
   };
   preview();
   wire(form,status);
   form.oninput=event=>{
    const input=event.target,key=input.name;
    if(!key)return;
    if(key==='previewLeader'){selected=input.value;preview();return;}
    dirty=true;status.textContent='Ungespeicherte Änderungen';
    if(key==='mode'){
     if(s.mode==='plain'&&input.value!=='plain'){
      if(s.prefix===defaults[kind].prefix)s.prefix=examples[kind];
      s.separator='.';s.digits=3;s.next=0;
     }else if(input.value==='plain'&&s.mode!=='plain'){
      const old=saved.value[kind];
      Object.assign(s,{next:old.next,digits:old.digits,prefix:old.prefix,separator:old.separator});
     }
    }
    if(key==='year'){
     s.includeYear=Boolean(Number(input.value));s.yearDigits=Number(input.value)||4;
     if(!s.includeYear)s.annual=false;
    }else s[key]=input.type==='number'?(input.value===''?NaN:Number(input.value)):input.type==='checkbox'?input.checked:input.value;
    if(key==='fromOffer'&&s.fromOffer)s.annual=false;
    if(['enabled','mode','year','annual','fromOffer'].includes(key)){
     render();root.querySelector(`[name="${key}"]`)?.focus({preventScroll:true});
    }else if(!['intro','closing'].includes(key))preview();
   };
  };
  function wire(form,status){
   root.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;render();});
   form.onsubmit=async event=>{
    event.preventDefault();root.inert=true;
    try{
     const result=await api('/company/document-settings',{method:'PUT',body:{value:draft,revision:saved.revision,layout}});
     if(inactive())return;
     saved={...saved,...result};layout=structuredClone(saved.layout);if(layout)account.company.profile.documentLayout=layout;draft=structuredClone(saved.value);dirty=false;render();
     root.querySelector('[data-status]').textContent='Dokumentvorlagen gespeichert.';
    }catch(error){status.textContent=error.message;}
    finally{root.inert=false;}
   };
   root.querySelector('[data-reload]').onclick=()=>{if(!dirty||confirm('Ungespeicherte Änderungen verwerfen und Vorlagen neu laden?')){++sequence;mountDocumentSettings(root);}};
  };
  render();
 }catch(error){root.textContent=error.message;}
}
