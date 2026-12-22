import {cabinetField,ralColors} from './cabinet-options.mjs?v=20261119-7';
import {plateOpenings} from './frame-layout.mjs?v=20261119-7';
import {bounds,DRAW,MM} from './geometry.mjs?v=20261119-7';
import {cadTerm} from './template-language.mjs';

function plinth(w,body,base,f){
 if(!base)return '';
 const inset=Math.min(9*f,base/4);
 return `<rect y="${body}" width="${w}" height="${base}" fill="#111111"/>
 <rect x="${inset}" y="${body+inset}" width="${w-2*inset}" height="${base-2*inset}" fill="#26374b" stroke="#71859b"/>
 <path d="M${33*f} ${body+inset}v${base-2*inset} M${w-33*f} ${body+inset}v${base-2*inset}" stroke="#92a2b4"/>`;
}

// Front view with the door open: the enclosure surrounds a separate interior.
// Dimensions here are the same millimetres used by the assembly and 3D model.
export function cabinetShell(e,f,fieldNumber){
 const w=e.width*f,h=e.height*f,base=(e.plinthHeight||0)*f,body=h-base,jamb=20*f;
 const options=e.cabinetOptions,field=cabinetField(options),color=ralColors[options?.ral||'7035'][1];
 let out=`<g class="cabinet-shell" data-enclosure="${e.frameStyle==='almatec-an'?'standing':'wall'}" stroke-width=".85">
 <rect width="${w}" height="${body}" fill="${color}"/>
 <rect x="${jamb/2}" y="${jamb/2}" width="${w-jamb}" height="${body-jamb}" fill="#e2ebee" stroke="#72859a" stroke-width=".55"/>
 <rect x="${jamb}" y="${jamb}" width="${w-2*jamb}" height="${body-2*jamb}" fill="white"/>`;
 // The hinge-side flange belongs to the enclosure, including without a plinth.
 if(field.door)for(const side of field.wings==='2-flüglig'?['Links','Rechts']:[field.hinge]){
  for(const y of [body*.12,body*.5,body*.85]){
   const x=side==='Links'?3*f:w-15*f,length=Math.min(70*f,body*.05);
   out+=`<rect x="${x}" y="${y}" width="${12*f}" height="${length}" rx="${2*f}" fill="#aab8c9" stroke="#52677e"/><path d="M${x+4*f} ${y+2*f}v${length-4*f}" stroke="#eaf1fa"/>`;
  }
 }
 out+=plinth(w,body,base,f);
 if(fieldNumber&&base>=14&&w>50)out+=`<text x="${w/2}" y="${body+base/2}" dominant-baseline="middle" font-size="${Math.min(11,base*.48)}" font-weight="bold" text-anchor="middle" fill="#f1f6ff">F${fieldNumber}</text>`;
 return out+'</g>';
}

export function cabinetPanels(e,f){
 const parts=e.dispoStructure||[],rect=(x,y,w,h,fill)=>`<rect x="${x*f}" y="${y*f}" width="${w*f}" height="${h*f}" fill="${fill}"/>`;
 let out='<g class="cabinet-panels" stroke="#677583" stroke-width=".5">';
 for(const p of parts.filter(p=>p.kind==='plate'&&p.plateType!=='blank'&&p.plateType!=='rear')){
  out+=rect(p.x,p.y,p.width,p.height,'#f3f5f7');
  if(p.width>20&&p.height>20)out+=rect(p.x+6,p.y+6,p.width-12,p.height-12,'white');
  if(p.plateType==='slots')for(const y of p.height===525?[60,185,310,435]:p.height>=400?[60,185,310]:[60])for(const a of plateOpenings(p.width,p.cutCenterBridge)){
   out+=rect(p.x+a.x,p.y+y,a.width,46,'#bfc6cd')+rect(p.x+a.x+2,p.y+y+4,a.width-4,38,'#e2ebee');
  }
 }
 return out+'</g>';
}

// A side elevation is an annotation, never a second item in the parts list.
// Limit it to aligned, like-sized generated fields with a clear strip on the
// sheet. In particular, don't move notes or cover additions on existing plans.
export function cabinetSide(page,language,size){
 const fields=page.elements.filter(e=>e.kind==='cabinet'),first=fields[0];
 if(!Number.isFinite(first?.depth)||page.wires.length||page.connectionPoints?.length||!page.elements.some(e=>e.dispoDescription))return '';
 if(fields.some(e=>!e.generatedDispo||e.frameStyle!=='almatec-an'||e.rotation||
  e.y!==first.y||e.depth!==first.depth||e.height!==first.height||e.plinthHeight!==first.plinthHeight))return '';
 const f=MM/page.scale,w=first.depth*f,h=first.height*f,base=(first.plinthHeight||0)*f,body=h-base;
 const x=Math.max(...fields.map(e=>e.x+e.width*f))+40,y=first.y;
 if(w<50||x<DRAW.left||x+w>DRAW.right||y-35<DRAW.top||y+h+16>DRAW.bottom)return '';
 for(const e of page.elements){
  const box=bounds(e,...size(e,page));
  if(box.left<x+w+12&&box.right>x-12&&box.top<y+h+22&&box.bottom>y-44)return '';
 }
 const inset=18*f;
 return `<g class="cabinet-side" transform="translate(${x} ${y})" stroke="#52677e" stroke-width=".75" pointer-events="none">
 <path d="M0 0V-25 M${w} 0V-25 M0 -20H${w} M-3 -17L3 -23 M${w-3} -17L${w+3} -23"/>
 <text x="${w/2}" y="-26" text-anchor="middle" font-size="11">${first.depth}</text>
 <rect width="${w}" height="${body}" fill="#f3f5f7"/>
 <rect x="${inset}" y="${inset}" width="${w-2*inset}" height="${body-2*inset}" fill="#e2ebee" stroke="#8c9cae"/>
 ${plinth(w,body,base,f)}<text x="${w/2}" y="${h+14}" font-size="10" text-anchor="middle">${cadTerm('Seitenansicht',language)}</text></g>`;
}
