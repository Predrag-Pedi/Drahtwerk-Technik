import {fileURLToPath} from 'node:url';
import {renderOfferPages,a4} from '../offerten/offer-pdf.mjs';
import {documentTitle} from '../offerten/document-data.mjs';

let driver;
async function graphics(){
 const canvas=await import('@napi-rs/canvas');
 for(const weight of ['400Regular','700Bold']){
  const path=fileURLToPath(import.meta.resolve(`@expo-google-fonts/open-sans/${weight}/OpenSans_${weight}.ttf`));
  if(!canvas.GlobalFonts.registerFromPath(path,weight==='400Regular'?'SBRegular':'SBBold'))throw Error('Dokumentschrift konnte nicht geladen werden.');
 }
 return canvas;
}

// Only load the PDF engine for this tool. Browser downloads remain usable on
// hosts without the optional native binding, including local offline copies.
export async function documentPdf(doc,mode,profile){
 return renderPdf(documentTitle(doc),profile,env=>renderOfferPages(doc,mode,env));
}
export async function proofPdf(order,plant,kind){
 const {renderProofPages}=await import('../platform/proof-pages.mjs');
 return renderPdf('Anlagennachweise · '+order.number,order.companyProfile||{},env=>renderProofPages(order,plant,kind,env));
}
async function renderPdf(title,profile,renderPages){
 const {createCanvas,PDFDocument,loadImage}=await (driver??=graphics());
 return renderPages({
  profile,font:bold=>bold?'SBBold, sans-serif':'SBRegular, sans-serif',createCanvas:()=>createCanvas(1,1),
  loadImage:src=>loadImage(Buffer.from(src.split(',')[1],'base64')),
  render(pages){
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
