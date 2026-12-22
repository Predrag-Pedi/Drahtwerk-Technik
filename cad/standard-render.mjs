import {companyProfile,addressLines} from '../platform/client.mjs';
import {neutralArtwork,safeLogo} from '../platform/branding.mjs';
import {localizeSheet} from './sheet-language.mjs';
import {cadTerm,drawingPageTitle,validLanguage} from './template-language.mjs';
import {DRAW} from './geometry.mjs?v=20261119-7';
import artwork from './standard-pages.mjs?v=20261119-7';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const t=(x,y,value,size=8)=>`<text x="${x}" y="${y}" fill="#000" stroke="none" font-family="Arial" font-size="${size}">${esc(value)}</text>`;
const backgrounds=new Map();
const labels={
 de:['Projekt','Anlage','Gezeichnet','Datum','Dokumentation'],
 en:['Project','Installation','Drawn by','Date','Documentation'],
 fr:['Projet','Installation','Dessiné par','Date','Documentation'],
 it:['Progetto','Impianto','Disegnato da','Data','Documentazione']
};

// Keep the reference artwork and variable fields in their original coordinates.
// The frame and title block are separate so a blank drawing never embeds a
// hidden copy of the full symbol catalogue.
function documentBody(d,p,kind,language,title,logo,lines){
 if(!kind||!Object.hasOwn(artwork,kind))return '';
 const cacheKey=kind+'-'+language;
 if(!backgrounds.has(cacheKey)){
  const clean=neutralArtwork(artwork[kind],kind==='cover').replaceAll('#ff0000','#000000');
  backgrounds.set(cacheKey,localizeSheet(clean,language));
 }
 let body=backgrounds.get(cacheKey);
 if(kind==='cover'){
  body+='<defs><clipPath id="companyBrand"><rect x="65" y="474" width="390" height="74"/></clipPath></defs><g clip-path="url(#companyBrand)">';
  if(logo)body+=`<image x="71" y="476" width="194" height="71" preserveAspectRatio="xMidYMid meet" href="${esc(logo)}"/>`;
  body+=lines.map((line,i)=>t(287,494+i*12,line)).join('')+'</g>';
  body+=t(348,150,title,Math.min(12,640/Math.max(1,title.length)))+t(348,213,d.address,12)+t(348,305,d.customer,12)+t(348,404,d.order,12)+t(348,451,d.schema,12)+t(714,497,d.date,8)+t(714,527,p.number,8)+t(598,556,d.pages.length,8);
 }else if(kind==='index'){
  const columns=Math.ceil(d.pages.length/29),rows=Math.ceil(d.pages.length/columns);
  d.pages.forEach((q,i)=>{
   const col=Math.floor(i/rows),y=120+(i%rows)*13.9,x=70+col*700/columns;
   body+=t(x,y,q.number,columns===1?8:6)+t(x+47/columns,y,drawingPageTitle(q,language).slice(0,columns===1?65:20),columns===1?8:5);
   if(columns===1)body+=t(616,y,d.date,7)+t(678,y,d.author,7);
  });
 }else if(kind==='conditions')body+=t(267,210,d.ratedCurrent||'',9);
 // The cover also contains the revision table and sheet count below y=548.
 const transform=kind==='cover'?'translate(-35.85 -47) scale(1.52116 1.425)':'translate(-35.85 -51.65) scale(1.52116 1.53307)';
 return `<defs><clipPath id="sheetContent"><rect x="29" y="28" width="1142" height="${kind==='cover'?738:759}"/></clipPath></defs>
 <g clip-path="url(#sheetContent)"><g transform="${transform}" fill="#000" stroke="none">${body}</g></g>`;
}

// Fit unusually long names to the available width by scaling their glyphs
// into the cell, without truncating the actual project or order identifier.
function caption(x,y,value,width,size=10,bold=false,center=false){
 if(value==null||value==='')return '';
 const units=Array.from(String(value)).reduce((sum,c)=>sum+(/[ilI .,:|]/.test(c)?.3:/[MW@%]/.test(c)?.95:/[a-z0-9]/.test(c)?.58:.76),0);
 const fit=units*size>width?` textLength="${width}" lengthAdjust="spacingAndGlyphs"`:'';
 return `<text x="${x}" y="${y}" fill="${bold?'#182c42':'#364354'}" font-size="${size}" font-weight="${bold?700:400}"${fit}${center?' text-anchor="middle"':''}>${esc(value)}</text>`;
}
function branding(logo,lines){
 let left=27,body='';
 if(!lines.length&&!logo){
  return '<rect x="31" y="798" width="31" height="31" rx="7" fill="#1d5bb5"/><path d="M54 806H39v8h15v7H39" fill="none" stroke="#f1f6ff" stroke-width="2.1"/><circle cx="54" cy="806" r="2" fill="#f1f6ff"/><circle cx="39" cy="821" r="2" fill="#f1f6ff"/>'+caption(73,820,'SchaltBase',155,20,true);
 }
 if(logo){
  body=`<image x="23" y="793" width="${lines.length?77:206}" height="41" preserveAspectRatio="xMidYMid meet" href="${esc(logo)}"/>`;
  left=108;
 }
 const step=lines.length>=5?8.4:11;
 return body+lines.map((line,i)=>caption(left,818+(i-(lines.length-1)/2)*step,line,230-left,i?8:Math.min(16,21-lines.length*2),!i)).join('');
}
function titleBlock(d,p,language,kind,logo,lines){
 const [project,installation,author,date,docs]=labels[language],term=s=>cadTerm(s,language);
 const type=kind?docs:term(p.type==='dispo'?'Disposition':'Elektroschema');
 const sheet=drawingPageTitle(p,language),distribution=d.distribution?.name;
 const scale=p.type==='dispo'?`1 : ${p.scale}`:'—';
 const value=(x,y,label,v,width)=>caption(x,y,label,width,8.5)+caption(x,y+12,v,width,11,true);
 return `<path d="M12 788H1188 M240 788V839 M483 788V839 M792 788V839 M904 788V839 M985 788V839 M1104 788V839 M792 813.5H1104"/>
 <g stroke="none">`+branding(logo,lines)
  +caption(254,800,project,215)+caption(254,817,d.name,215,15,true)+caption(254,832,d.order,215,12)
  +caption(498,800,type,275)+caption(498,817,sheet,275,16,true)
  +caption(498,832,[distribution,p.type==='dispo'?term('Masse in mm'):''].filter(Boolean).join(' · '),275,11)
  +value(801,797,installation,distribution,94)+value(801,823,term('Schema'),d.schema,94)
  +value(913,797,'Format','A3',63)+value(913,823,term('Massstab'),scale,63)
  +value(994,797,author,d.author,101)+value(994,823,date,d.date,101)
  +caption(1146,802,term('Blatt'),74,10,false,true)
  +caption(1146,829,String(p.number).padStart(2,'0'),74,24,true,true)+'</g>';
}

export function standardFrame(d,p,brand=companyProfile()){
 const kind=p.standardType||(['cover','index'].includes(p.type)?p.type:'');
 const language=validLanguage(d.drawingLanguage),logo=safeLogo(brand.logo);
 const lines=[...addressLines(brand),[brand.email,brand.phone].filter(Boolean).join(' · ')].filter(Boolean);
 const title=[d.name,d.distribution?.name].filter(Boolean).join(' · ');
 let content=documentBody(d,p,kind,language,title,logo,lines);
 // The column centres must match pathAt() and existing cross-references (0–9).
 const step=(DRAW.right-DRAW.left)/10;
 for(let i=0;i<10;i++){
  const x=DRAW.left+i*step;
  if(i)content+=`<path d="M${x} 9V27"/>`;
  content+=caption(x+step/2,22,i,64,12,true,true);
 }
 for(let i=0;i<6;i++){
  const y=27+i*761/6,label='ABCDEF'[i];
  if(i)content+=`<path d="M12 ${y}H28 M1172 ${y}H1188"/>`;
  for(const x of [20,1180])content+=caption(x,y+67,label,15,11,true,true);
 }
 return `<g class="sheet-frame" stroke="#182c42" stroke-width=".95" fill="none" pointer-events="none"><title>${esc(title)}</title>
 <rect x="12" y="9" width="1176" height="830"/><path d="M12 27H1188 M28 9V788 M1172 9V788"/>
 ${content}${titleBlock(d,p,language,kind,logo,lines)}</g>`;
}
