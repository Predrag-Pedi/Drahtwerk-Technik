import {pathHash} from './template-text.mjs?v=20261119-7';

const bodyWidth=6606;

// The library restores the side caption when a project is reopened. Derive
// the compact label from the actual viewBox and edited text on every render.
export function horizontalCTCaption(t,field,lines){
 if(t.id!=='tl-0849'||t.category!=='Dispo'||t.viewWidth!==bodyWidth||field.text.trim()!=='BMK')return null;
 // Leave a gutter between neighbouring tags. Reserve a full em for custom
 // characters outside the usual numeric transformer designations.
 const widths=lines.map(line=>[...line].reduce((w,c)=>w+(/[0-9.T-]/.test(c) ? .64 : 1),0));
 const fontSize=Math.min(1400/lines.length,bodyWidth*.86/Math.max(1,...widths));
 // In template units the test terminal ends at -413 and the body starts
 // at 1132. Centre the capitals in the gap, including multi-line edits.
 return lines.map((text,i)=>({
  text,fontSize,matrix:[1,0,0,1,bodyWidth/2,360+(.35+(i-(lines.length-1)/2)*1.1)*fontSize]
 }));
}

// Keep the small original CT horizontal and at its original physical scale.
// Its 121.1 mm library envelope includes the BMK to the right; the actual
// drawing ends at x=6605 (about 80 mm). Move the editable caption above the
// body instead, so three bodies fit on the 250 mm measurement plate.
export function horizontalCT(original){
 const t=structuredClone(original),captionHashes=new Set((t.details?.texts||[]).flatMap(l=>l.hashes));
 t.paths=t.paths.filter(p=>!captionHashes.has(pathHash(p.d)));
 t.width=original.width*bodyWidth/original.viewWidth;t.viewWidth=bodyWidth;
 for(const field of t.details?.texts||[])field.runs=horizontalCTCaption(t,field,[field.text])||field.runs;
 return t;
}
