import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createCanvas,loadImage,GlobalFonts} from '@napi-rs/canvas';
import {validateProject} from '../cad/model.mjs';
import {unpackProject,switchDistribution} from '../cad/distributions.mjs';
import {enrichedDetails} from '../cad/template.mjs';
import {svgPage} from '../cad/render.mjs';
import {drawingPageTitle} from '../cad/template-language.mjs';
import {imagePdf} from '../cad/image-pdf.mjs';
import {cleanPart,maxFile} from '../platform/filing-model.mjs';
import {digest,fail} from './security.mjs';

// A job can run after the editor has closed. Reuse the CAD sheet renderer
// with the owning company's profile and a bundled font on headless hosts.
for(const weight of ['400Regular','700Bold']){
 const path=fileURLToPath(import.meta.resolve(`@expo-google-fonts/open-sans/${weight}/OpenSans_${weight}.ttf`));
 GlobalFonts.registerFromPath(path,'Open Sans');
}
let details;
// The server SVG reader ignores textLength. Use its font metrics to keep
// long company names and drawing numbers inside the title block.
function fitCaptions(svg,ctx){
 return svg.replace(/<text ([^<>]*?font-size="([\d.]+)" font-weight="(400|700)") textLength="([\d.]+)" lengthAdjust="spacingAndGlyphs"([^<>]*)>([^<>]*)<\/text>/g,
  (tag,attrs,size,weight,max,rest,label)=>{
   ctx.font=weight+' 100px "Open Sans"';
   const width=ctx.measureText(label.replace(/&(amp|lt|gt|apos|quot|#39);/g,'M')).width;
   if(!width||width*Number(size)<=100*max)return tag;
   const fitted=attrs.replace('font-size="'+size+'"','font-size="'+(100*max/width).toFixed(3)+'"');
   return '<text '+fitted+rest+'>'+label+'</text>';
  });
}
async function render(doc,pages,brand,check){
 const width=2400,height=Math.round(width*297/420),images=[];
 const canvas=createCanvas(width,height),ctx=canvas.getContext('2d');
 let total=0;
 try{
  for(const original of pages){
   check();
   // Hydration must not alter the input used to compare the two PDF drafts.
   const page=original.elements.some(e=>e.template&&!e.template.details)?structuredClone(original):original;
   for(const {template} of page.elements){
    if(!template||template.details)continue;
    details??=JSON.parse(await readFile(new URL('../cad/template-details.json',import.meta.url),'utf8'));
    if(Object.hasOwn(details,template.id))template.details=enrichedDetails(template.id,details[template.id]);
   }
   // Only the sheet index is narrowed to the current PDF. References and
   // device group colours still need access to the full drawing.
   const visible=page.type==='index'?pages:doc.pages;
   const svg=svgPage({...doc,pages:visible.map(p=>p===original?page:p)},page,{brand})
    .replace('width="420mm" height="297mm"',`width="${width}" height="${height}"`)
    .replace('font-family:Arial,sans-serif','font-family:Arial,Open Sans,sans-serif');
   const image=await loadImage(Buffer.from(fitCaptions(svg,ctx)));
   ctx.fillStyle='white';ctx.fillRect(0,0,width,height);ctx.drawImage(image,0,0,width,height);
   const bytes=await canvas.encode('jpeg',94);
   total+=bytes.length;
   if(total>maxFile)fail(413,'Die CAD-PDF ist grösser als 20 MB. Bitte die Verteilung aufteilen.');
   images.push({title:page.number+' · '+drawingPageTitle(page,doc.drawingLanguage),width,height,bytes});
  }
  return new Uint8Array(await imagePdf(images).arrayBuffer());
 }finally{canvas.width=canvas.height=1;}
}

export async function fileDrawings(source,order,profile,store,check){
 let project;
 try{project=validateProject(source);}catch{fail(400,'Ungültige CAD-Projektdatei.');}
 const {doc,others}=unpackProject(project);
 const brand=Object.fromEntries(['name','street','postcode','city','country','email','phone','logo'].map(k=>[k,profile[k]]));
 for(const book of [doc,...others]){
  check();
  const id=book.distribution.id;
  const plant=order.plants.find(p=>p.id===source.plantIds?.[id]);
  if(!plant)fail(409,'Bitte für jede Verteilung eine Anlage des Auftrags wählen.');
  const active=book===doc?doc:switchDistribution(doc,others,id);
  const {updated,otherDistributions,pages,...fields}=active;
  // Switching boards changes property insertion order, not the PDF.
  const header=Object.fromEntries(Object.keys(fields).sort().map(k=>[k,fields[k]]));
  // Stable file names across edits, renames and changes of the active board.
  const suffix=cleanPart(order.number,94)+' – '+digest(JSON.stringify([source.id,id])).slice(0,10)+'.pdf';
  for(const kind of ['schema','dispo']){
   // A PDF import contains extracted devices, not the original schema pages.
   if(!pages.some(p=>p.type===kind&&!p.standardType))continue;
   const sheets=pages.filter(p=>kind==='dispo'?p.type==='dispo':p.type!=='dispo');
   const name=(kind==='schema'?'Schema ':'Dispo ')+suffix;
   const content=[brand,header,kind==='schema'?sheets:pages];
   await store(kind,plant,name,content,()=>render(active,sheets,brand,check));
  }
 }
}
