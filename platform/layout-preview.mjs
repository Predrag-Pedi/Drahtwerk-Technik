import {companyProfile} from './client.mjs';
import {offer,plant} from '../offerten/core.mjs?v=20261111-16';
import {renderOfferPages,renderReportPages} from '../offerten/offer-pdf.mjs';
import {renderProofPages} from './proof-pages.mjs';
import {newProofs,proofKinds,methodsFor,checks} from './proof-model.mjs';
import {offerConditions} from './document-layout.mjs';

// Local, disposable sample. No customer data, number reservation or personal signature.
export async function layoutPreview(kind,layout,templates){
 const profile={...companyProfile(),documentLayout:layout};
 const order=kind==='order',config=order?templates.order:templates.offer;
 const p={...plant('HV · Hauptverteilung'),type:'Standverteiler',typeNumber:'T-2027-0001',width:'1600',height:'2000',depth:'600',ip:'IP54',colour:'RAL 7035'};
 p.parts[0].name='Einspeisung und Abgänge';
 p.parts[0].items=[['Standverteiler, zweifeldrig',1,3150],['Hauptschalter 250 A',1,610],['Abgänge',6,165],['Verdrahtung und Prüfung',1,2380]]
  .map(([name,qty,price],i)=>({id:String(i),name,qty,price,unit:'Stk.',minutes:0,type:'Artikel'}));
 const d={...offer(),companyProfile:profile,plants:[p],number:kind==='offer'?'AN-0100-100000':'AU-0100-100000',project:'Erweiterung Werkhalle',
  customer:'SchaltBase Demo',customerNumber:'KD-00034',recipientAddress:'Industriestrasse 12\n5400 Baden',contact:'Projektleitung Elektro',
  date:'2027-01-08',validUntil:'2027-02-08',deliveryDate:'2027-03-12',sourceOfferNumber:'AN-0100-100000',reference:'Werkhalle · Etappe 2',
  documentType:order?'order':'offer',intro:config.intro,closing:offerConditions(templates.offer.closing,layout)||config.closing};
 if(!proofKinds.includes(kind)){
  const env={profile,leader:'SchaltBase Demo',maxPages:16};
  if(layout[kind+'Signature']){
   env.signedBy='SchaltBase Demo';
   env.signature='Muster';
   if(layout.stamp)env.stamp='STEMPEL';
   env.loadImage=async src=>{
    if(src.startsWith('data:')){const image=new Image();image.src=src;await image.decode();return image;}
    const canvas=document.createElement('canvas');canvas.width=360;canvas.height=120;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#46658a';
    ctx.font=src==='Muster'?'italic 72px serif':'bold 42px sans-serif';ctx.fillText(src,24,76);
    if(src!=='Muster'){ctx.strokeStyle='#46658a';ctx.lineWidth=3;ctx.strokeRect(8,9,272,96);}
    return canvas;
   };
  }
  if(kind==='report')return renderReportPages({...d,number:'RR-2027-0041',orderNumber:'AU-0100-100000',
   customerAddress:d.recipientAddress,employee:'SchaltBase Demo',location:'Werkhalle · Hauptverteilung',intro:'',status:'draft',
   work:[{employee:'SchaltBase Demo',date:d.date,activity:'Abgänge verdrahtet und beschriftet',hours:3.5},
    {employee:'SchaltBase Demo',date:d.date,activity:'Funktion geprüft und dokumentiert',hours:1.25}],
   materials:[{article:'K-02',description:'Durchgangsklemme 2,5 mm²',unit:'Stk.',quantity:12}],
   completed:true,notes:'Funktionskontrolle gemeinsam durchgeführt.',travelHours:.75,km:34,expenses:18},env);
  return renderOfferPages(d,'detail',env);
 }
 const forms=newProofs(d,p);d.plantProofs=[forms];
 Object.assign(forms.common,{manufactured:'2027-02-01',productStandard:'SN EN IEC 61439-2:2021',ratedCurrent:'250',voltage:'400',frequency:'50'});
 for(const key of proofKinds){
  Object.assign(forms[key],{person:'SchaltBase Demo',place:'Zürich',date:'2027-02-03',notes:'MUSTER · Ausschliesslich zur Ansicht.'});
  forms[key].rows?.forEach((r,i)=>Object.assign(r,{result:'pass',method:key==='design'?Object.keys(methodsFor(checks.design[i][0]))[0]:'',reference:'Musterbeleg '+(i+1)}));
 }
 forms.routine.measurements=[{circuit:'Hauptstromkreis',method:'ac',testVoltage:'1890',reading:'Musterwert',instrument:'Demo PG-01'}];
 Object.assign(forms.declaration,{role:'Prüfleitung',legislation:'NEV (SR 734.26) und VEMV (SR 734.5)'});
 return renderProofPages(d,p,kind);
}
