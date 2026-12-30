import {layoutFor} from '../platform/document-layout.mjs';
import {offerItemName} from './sbr.mjs?v=20261111-8';
import {companyProfile,addressLines} from '../platform/client.mjs';
import {safeLogo} from '../platform/branding.mjs';
import {visibleInTotals,description,money} from './core.mjs?v=20261111-16';
import {documentData} from './document-data.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lines=v=>esc(v).replace(/\n/g,'<br>');
const ink='#142f4a',slate='#485f76',tint='#eef4fb',line='#d2deea';
const table='width:100%;border-collapse:collapse;color:'+ink+';font-size:inherit;line-height:1.45;';
const cell='padding:7px 8px;border-bottom:1px solid '+line+';vertical-align:top;';
const td=(v,right=false)=>`<td style="${cell}${right?'text-align:right;white-space:nowrap;':'text-align:left;'}">${v}</td>`;


// Keep the key formatting inline when copying HTML into another application.
export function offerHTML(doc,value='plant',editing=false,brand=companyProfile(),leader=''){
 const layout=layoutFor(brand),blue=layout.inkAccent,right=layout.logoSide==='right';
 const label='font-size:13px;font-weight:700;color:'+blue+';';
 const {mode,detail,pricing,title,recipient,facts,totals}=documentData(doc,value);
 if(leader)facts.push(['Projektleitung',leader]);
 const count=detail?5:3,logo=safeLogo(brand.logo),company=addressLines(brand);
 const editable=(text,key)=>editing?`<span data-offer-text="${key}" contenteditable="plaintext-only" role="textbox" aria-label="Angebotstext ${key}" style="display:block;white-space:pre-wrap;min-height:1.5em;padding:6px;border:1px dashed #7297c6;background:#f4f8ff;">${esc(text)}</span>`:lines(text);
 const total=(name,n)=>`<tr class="document-total" style="background:${tint};"><td colspan="${count-1}" style="${cell}font-weight:700;">${esc(name)}</td>${td('<strong>CHF '+money(n)+'</strong>',true)}</tr>`;
 const contact=[brand.phone,brand.website].filter(Boolean).map(esc).join(' &nbsp; · &nbsp; ');
 let html=`<article class="quote-document" style="font:14px/1.5 ${layout.font==='lato'?'Lato':'Open Sans'},Arial,sans-serif;color:${ink};background:white;">
 <header><table class="letterhead" style="${table}border-bottom:1px solid ${line};">
 <tr style="direction:${right?'rtl':'ltr'}"><td style="direction:ltr;text-align:${right?'right':'left'};width:51%;vertical-align:middle;padding:0 0 16px;">
 ${logo?`<img src="${esc(logo)}" alt="Firmenlogo" style="display:block;width:auto;max-width:95%;max-height:${layout.logoSize*1.33}px;object-fit:contain;margin-${right?'left':'right'}:auto;"/>`:`<strong style="font-size:21px;">${esc(brand.name)}</strong>`}
 </td><td style="direction:ltr;text-align:${right?'left':'right'};vertical-align:middle;font-size:12px;padding:0 0 16px;color:${slate};">${[brand.email?' <strong>'+esc(brand.email)+'</strong>':'',contact].filter(Boolean).join('<br>')}</td></tr></table>
 <div style="height:2px;width:92px;background:${layout.accent};margin-top:-2px;margin-${right?'left':'right'}:auto;"></div>
 <table class="letterhead" style="${table}margin:22px 0 20px;"><tr>
 <td style="width:54%;vertical-align:top;padding:0 12px 0 0;">${recipient.map((s,i)=>i?lines(s):'<strong>'+lines(s)+'</strong>').join('<br>')}</td>
 <td style="vertical-align:top;padding:0;"><table class="letterhead" style="${table}font-size:13px;">${facts.map(([k,v])=>`<tr><td style="padding:1px 8px 1px 0;color:${slate};">${k}</td><td style="padding:1px 0;text-align:right;font-weight:bold;">${lines(v)}</td></tr>`).join('')}</table></td>
 </tr></table>
 <h1 style="font-size:26px;line-height:1.25;margin:0 0 5px;color:${ink};">${esc(title)}</h1>
 ${doc.project?`<p style="font-size:17px;color:${blue};font-weight:700;margin:0 0 4px;">${lines(doc.project)}</p>`:''}
 ${doc.address?`<p style="margin:0;color:${slate};font-size:13px;">Objektadresse: ${lines(doc.address)}</p>`:''}</header>
 <p style="margin:20px 0;">${editable(doc.intro,'intro')}</p>`;
 doc.plants.forEach((p,pi)=>{
  const plant=pricing.totals.plants[pi];
  const headers=['Pos.','Artikelbezeichnung','Menge / Einheit',...(detail?['Einzelpreis','Betrag']:[])];
  html+=`<section class="document-plant"><h2 style="font-size:18px;color:${ink};border-top:1px solid ${blue};padding-top:10px;margin:22px 0 4px;">${pi+1}. ${editable(p.name,'p'+pi+'name')}</h2>`;
  if(description(p)||editing)html+=`<p style="font-size:13px;margin:0 0 10px;color:${slate};">${editable(description(p),'p'+pi+'desc')}</p>`;
  html+=`<table class="quote-lines" style="${table}margin-top:10px;font-size:13px;">`;
  if(mode!=='totals')html+=`<thead><tr style="background:${tint};">${headers.map((v,i)=>`<th style="${cell}color:${slate};text-align:${i>1?'right':'left'};font-size:12px;white-space:nowrap;">${v}</th>`).join('')}</tr></thead>`;
  html+='<tbody>';
  p.parts.forEach((s,si)=>{
   const pos=`${pi+1}.${si+1}`,key=`p${pi}s${si}`;
   html+=`<tr><td colspan="${count}" style="${label}padding:10px 0 5px;">${pos} ${editable(s.name,key+'name')}${s.notes||editing?`<div style="font-weight:400;color:${slate};">${editable(s.notes,key+'notes')}</div>`:''}</td></tr>`;
   s.items.forEach((item,ii)=>{
    if(mode==='totals'&&!visibleInTotals(item))return;
    const price=pricing.line(item);
    html+='<tr>'+td(pos+'.'+(ii+1))+td(editable(offerItemName(item),key+'i'+ii))+td(esc(item.qty)+' '+esc(item.unit||'Stk.'),true)+(detail?td(money(price.unit),true)+td(money(price.total),true):'')+'</tr>';
   });
   if((mode==='summary'||detail)&&p.parts.length>1)html+=total('Total '+s.name,plant.parts[si].total);
  });
  html+=total('Total '+p.name,plant.total)+'</tbody></table></section>';
 });
 html+=`<section class="document-summary" style="margin-top:20px;padding-top:12px;border-top:1px solid ${line};">`;
 if(doc.plants.length>1)html+=`<h2 style="margin:0 0 8px;font-size:17px;">Zusammenstellung</h2><table style="${table}">${doc.plants.map((p,i)=>'<tr>'+td(esc((i+1)+'. '+p.name))+td('CHF '+money(pricing.totals.plants[i].total),true)+'</tr>').join('')}</table>`;
 html+=`<table class="quote-balance" style="${table}margin-top:8px;"><tr><td style="width:36%;font-size:12px;vertical-align:top;padding:6px 0;color:${slate};"><strong>Alle Preise in CHF</strong><br>Positionspreise exkl. MWST</td>
 <td style="padding:0;"><table style="${table}">${totals.map(([k,v],i)=>{
  const last=i===totals.length-1,style=`padding:${last?10:5}px 9px;color:${last?blue:ink};${last?'font-weight:bold;border-top:2px solid '+blue+';':''}`;
  return `<tr><td style="${style}">${esc(k)}</td><td style="${style}text-align:right;white-space:nowrap;">CHF &nbsp;<strong>${money(v)}</strong></td></tr>`;
 }).join('')}</table></td></tr></table></section>`;
 if(doc.customerMaterials?.length)html+='<section><h2 style="font-size:17px;margin:24px 0 6px;">Angeliefertes Material</h2><p>Vom Kunden bereitzustellen. Nicht im Angebotspreis enthalten.</p><ul>'+doc.customerMaterials.map(r=>'<li>'+esc(r.qty)+' '+esc(r.unit)+' · '+esc(r.article?r.article+' – ':'')+esc(r.name)+(r.notes?' · '+lines(r.notes):'')+'</li>').join('')+'</ul></section>';
 if(doc.closing||editing)html+='<p style="margin-top:22px;">'+editable(doc.closing,'closing')+'</p>';
 const footer=[company.map(esc).join(' · '),[esc(brand.email),contact].filter(Boolean).join(' · '),brand.vat?'MWST-Nr. '+esc(brand.vat):'',esc(layout.footer)].filter(Boolean);
 return html+`<footer style="margin-top:34px;padding-top:12px;border-top:1px solid ${line};font-size:11px;color:${slate};">${footer.join('<br>')}</footer></article>`;
}
