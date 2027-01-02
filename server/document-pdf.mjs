import {fileURLToPath} from 'node:url';
import {renderOfferPages,renderReportPages,renderDeliveryPages,parcelAddressFits,a4} from '../offerten/offer-pdf.mjs';
import {documentTitle} from '../offerten/document-data.mjs';

let driver;
async function graphics(){
 const canvas=await import('@napi-rs/canvas');
 for(const weight of ['400Regular','700Bold']){
  const path=fileURLToPath(import.meta.resolve(`@expo-google-fonts/open-sans/${weight}/OpenSans_${weight}.ttf`));
  if(!canvas.GlobalFonts.registerFromPath(path,weight==='400Regular'?'SBRegular':'SBBold'))throw Error('Dokumentschrift konnte nicht geladen werden.');
 }
 for(const weight of ['400Regular','700Bold']){
  const path=fileURLToPath(import.meta.resolve(`@expo-google-fonts/lato/${weight}/Lato_${weight}.ttf`));
  if(!canvas.GlobalFonts.registerFromPath(path,weight==='400Regular'?'LatoRegular':'LatoBold'))throw Error('Dokumentschrift konnte nicht geladen werden.');
 }
 return canvas;
}

// Only load the PDF engine for this tool. Browser downloads remain usable on
// hosts without the optional native binding, including local offline copies.
export async function documentPdf(doc,mode,profile,author={}){
 return renderPdf(documentTitle(doc),profile,env=>renderOfferPages(doc,mode,{...env,...author}));
}
const pdfFont=profile=>bold=>(profile.documentLayout?.font==='lato'?'Lato':'SB')+(bold?'Bold':'Regular')+', sans-serif';
// Load the PDF fonts before entering the synchronous issue transaction.
export async function prepareParcelCheck(){
 const {createCanvas}=await (driver??=graphics());
 return (note,profile)=>parcelAddressFits(note,()=>createCanvas(1,1),pdfFont(profile));
}
export function deliveryPdf(note,profile,print=false){
 return renderPdf('Lieferschein '+note.number,profile,env=>renderDeliveryPages(note,env),print);
}
export async function reportPdf(report,profile,author={},print=false){
 return renderPdf('Regierapport '+report.number,report.company||profile,env=>renderReportPages(report,{...env,...author}),print);
}
export async function proofPdf(order,plant,kind,images={},print=false){
 const {renderProofPages}=await import('../platform/proof-pages.mjs');
 return renderPdf('Anlagennachweise · '+order.number,order.companyProfile||{},env=>renderProofPages(order,plant,kind,{...env,images}),print);
}
async function renderPdf(title,profile,renderPages,print=false){
 const {createCanvas,PDFDocument,loadImage}=await (driver??=graphics());
 return renderPages({
  profile,font:pdfFont(profile),createCanvas:()=>createCanvas(1,1),
  loadImage:src=>loadImage(Buffer.from(src.split(',')[1],'base64')),
  render(pages){
   // Print signed pages as a single flattened image per sheet. The user's
   // original template is never delivered through the order API.
   if(print){
    let size=0;
    const canvas=createCanvas(1488,2105),ctx=canvas.getContext('2d');
    ctx.scale(2.5,2.5);
    return pages.map(page=>{
     ctx.fillStyle='#fff';ctx.fillRect(0,0,596,842);
     for(const draw of page)draw(ctx);
     const src=canvas.toDataURL('image/jpeg',.95);
     size+=src.length;
     if(size>24*1024*1024)throw Error('Zu viele Druckseiten.');
     return src;
    });
   }
   const pdf=new PDFDocument({title,author:profile.name||'',creator:'SchaltBase',rasterDPI:216});
   for(const page of pages){
    const ctx=pdf.beginPage(...a4);
    for(const draw of page)draw(ctx);
    pdf.endPage();
   }
   return pdf.close();
  }
 });
}
