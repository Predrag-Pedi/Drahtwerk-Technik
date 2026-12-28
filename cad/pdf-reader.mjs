import {maxPdfPages} from './pdf-schema.mjs';

// Read text locally. The source bytes and the full text never go into a CAD record.
export async function readSchemaPdf(file,onProgress=()=>{},signal){
 if(!file?.size||file.size>40*1024*1024)throw Error('Bitte ein PDF mit maximal 40 MB wählen.');
 const data=new Uint8Array(await file.arrayBuffer());
 if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw Error('Die Datei ist kein PDF.');
 const root=globalThis.__companyMode?'/cad/pdfjs/':'/node_modules/pdfjs-dist/legacy/build/';
 const pdf=await import(root+'pdf.min.mjs').catch(()=>{throw Error('PDF-Leser konnte nicht geladen werden. Installation von PDF.js prüfen.');});
 pdf.GlobalWorkerOptions.workerSrc=root+'pdf.worker.min.mjs';
 signal?.throwIfAborted();
 const task=pdf.getDocument({data,isEvalSupported:false,disableFontFace:true,useSystemFonts:true,enableXfa:false,verbosity:0});
 const cancel=()=>task.destroy().catch(()=>{});
 signal?.addEventListener('abort',cancel,{once:true});
 try{
  const doc=await task.promise;
  if(doc.numPages>maxPdfPages)throw Error('Maximal '+maxPdfPages+' Seiten pro Import. Bitte die gewünschte Verteilung als eigenes PDF auswählen.');
  const pages=[];
  let total=0;
  for(let number=1;number<=doc.numPages;number++){
   signal?.throwIfAborted();
   onProgress(number,doc.numPages);
   const page=await doc.getPage(number);
   const v=page.getViewport({scale:1});
   const content=await page.getTextContent(),items=[];
   total+=content.items.length;
   if(total>350000||content.items.length>30000)throw Error('Zu viele Textelemente. Bitte das PDF auf die Schemablätter beschränken.');
   for(const i of content.items){
    if(!i.str?.trim())continue;
    const [x,y]=v.convertToViewportPoint(i.transform[4],i.transform[5]);
    items.push({str:i.str.trim(),x:Math.round(x/v.width*1000),y:Math.round(y/v.height*1000),w:Math.round(i.width/v.width*1000)});
   }
   pages.push({number,items});page.cleanup();
  }
  return pages;
 }catch(error){
  if(error.name==='PasswordException')throw Error('Das PDF ist geschützt. Bitte eine freigegebene Kopie verwenden.');
  if(error.name==='InvalidPDFException')throw Error('Dieses PDF ist beschädigt oder nicht lesbar.');
  throw error;
 }finally{
  signal?.removeEventListener('abort',cancel);
  if(!signal?.aborted)await task.destroy();
 }
}
