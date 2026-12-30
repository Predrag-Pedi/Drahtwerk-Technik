import {api} from './client.mjs';
import {proofKinds,proofsFor,proofTitles} from './proof-model.mjs';
import {renderProofPages} from './proof-pages.mjs';
import {imagePdf} from '../offerten/image-pdf.mjs?v=20261111-4';

function isSigned(order,plant,kind){
 const data=proofsFor(order,plant);
 return (kind==='all'?proofKinds:[kind]).some(key=>data[key].signed);
}

export async function downloadPdf(order,plant,kind){
 try{
  const {pdf}=await api('/company/orders/'+encodeURIComponent(order.id)+'/proofs/preview',{
   method:'POST',body:{plantId:plant.id,revision:order._revision,kind}
  });
  return new Blob([Uint8Array.from(atob(pdf),v=>v.charCodeAt(0))],{type:'application/pdf'});
 }catch(error){
  if(error.status!==503||isSigned(order,plant,kind))throw error;
  // Same fallback as quotations on hosts without the optional native PDF binding.
  const pages=[];
  for(const canvas of await renderProofPages(order,plant,kind)){
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
   if(!blob)throw Error('PDF-Seite konnte nicht erstellt werden.');
   pages.push({width:canvas.width,height:canvas.height,bytes:new Uint8Array(await blob.arrayBuffer())});
   canvas.width=canvas.height=1;
  }
  return imagePdf(pages);
 }
}

function printPages(pages,name){
 // A separate printable document keeps order prices, notes and the editor off the paper.
 const frame=document.createElement('iframe');
 frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;right:0;border:0;opacity:0;pointer-events:none';
 frame.setAttribute('aria-hidden','true');document.body.append(frame);
 const doc=frame.contentDocument,win=frame.contentWindow;
 doc.title=name;
 const style=doc.createElement('style');
 style.textContent='@page{size:A4;margin:0}body{margin:0}canvas{display:block;width:210mm;height:296.8mm;break-inside:avoid}canvas+canvas{break-before:page}';
 doc.head.append(style);
 doc.body.append(...pages);
 const dispose=()=>setTimeout(()=>frame.remove(),1000);
 win.addEventListener('afterprint',dispose,{once:true});
 setTimeout(dispose,120000);
 win.focus();win.print();
}

export async function outputProofs(order,plant,kind,action){
 const name=[order.number,plant.typeNumber||plant.name,proofTitles[kind]||'Anlagennachweise'].filter(Boolean).join(' - ').replace(/[^\p{L}\p{N} ._-]/gu,'_');
 if(action==='print'){
  if(isSigned(order,plant,kind)){
   const {pages}=await api('/company/orders/'+encodeURIComponent(order.id)+'/proofs/preview',{
    method:'POST',body:{plantId:plant.id,revision:order._revision,kind,print:true}
   });
   const sheets=[];
   for(const src of pages){
    const img=new Image();img.src=src;await img.decode();
    const sheet=document.createElement('canvas');sheet.width=img.width;sheet.height=img.height;
    sheet.getContext('2d').drawImage(img,0,0);sheets.push(sheet);
   }
   return printPages(sheets,name);
  }
  const saved=await api('/company/orders/'+encodeURIComponent(order.id)+'/proofs');
  if(saved.revision!==order._revision)throw Error('Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
  return printPages(await renderProofPages(order,plant,kind),name);
 }
 const blob=await downloadPdf(order,plant,kind),a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download=name+'.pdf';a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
