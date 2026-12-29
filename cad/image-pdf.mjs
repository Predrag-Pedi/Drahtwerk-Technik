export function imagePdf(pages){
 const enc=new TextEncoder(),chunks=[],offsets=[0];let length=0;
 const push=x=>{const b=typeof x==='string'?enc.encode(x):x;chunks.push(b);length+=b.length;};
 const obj=(n,body)=>{offsets[n]=length;push(n+' 0 obj\n');body();push('\nendobj\n');};
 const width=1190.55,height=841.89;let next=3+pages.length*3;
 const annotations=pages.map(p=>(p.links||[]).filter(l=>Number.isInteger(l.target)&&l.target>=0&&l.target<pages.length&&['x','y','width','height'].every(k=>Number.isFinite(l[k]))&&l.width>0&&l.height>0&&l.x>=0&&l.y>=0&&l.x+l.width<=1.000001&&l.y+l.height<=1.000001).map(l=>({...l,id:next++})));
 const font=pages.some(p=>p.labels?.length)?next++:null;
 const outlineRoot=pages.some(p=>p.title)?next++:null,outlineItems=outlineRoot?pages.map(()=>next++):[];
 const pdfText=value=>'<FEFF'+Array.from({length:String(value).length},(_,i)=>String(value).charCodeAt(i).toString(16).padStart(4,'0')).join('')+'>';
 push('%PDF-1.4\n');
 obj(1,()=>push(`<< /Type /Catalog /Pages 2 0 R${outlineRoot?` /Outlines ${outlineRoot} 0 R /PageMode /UseOutlines`:''} >>`));
 obj(2,()=>push('<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>'));
 if(font)obj(font,()=>push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
 pages.forEach((page,i)=>{
  const n=3+i*3,links=annotations[i];
  obj(n,()=>push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << ${font?`/Font << /F1 ${font} 0 R >> `:''}/XObject << /Im ${n+1} 0 R >> >> /Contents ${n+2} 0 R${links.length?' /Annots ['+links.map(l=>l.id+' 0 R').join(' ')+']':''} >>`));
  obj(n+1,()=>{push(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`);push(page.bytes);push('\nendstream');});
  obj(n+2,()=>{const stream=`q ${width} 0 0 ${height} 0 0 cm /Im Do Q`+textLayer(page.labels,width,height);push('<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'\nendstream');});
 });
 for(const l of annotations.flat())obj(l.id,()=>{
  const rect=[l.x*width,(1-l.y-l.height)*height,(l.x+l.width)*width,(1-l.y)*height].map(n=>n.toFixed(3)).join(' ');
  push(`<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /Dest [${3+l.target*3} 0 R /Fit] >>`);
 });
 if(outlineRoot){
  obj(outlineRoot,()=>push(`<< /Type /Outlines /First ${outlineItems[0]} 0 R /Last ${outlineItems.at(-1)} 0 R /Count ${pages.length} >>`));
  pages.forEach((p,i)=>obj(outlineItems[i],()=>push(`<< /Title ${pdfText(p.title||String(i+1))} /Parent ${outlineRoot} 0 R${i?` /Prev ${outlineItems[i-1]} 0 R`:''}${i<pages.length-1?` /Next ${outlineItems[i+1]} 0 R`:''} /Dest [${3+i*3} 0 R /Fit] >>`)));
 }
 const xref=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const offset of offsets.slice(1))push(String(offset).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(chunks,{type:'application/pdf'});
}

// PDF text rendering mode 3 keeps the layer invisible. WinAnsi hex strings
// avoid syntax injection and preserve umlauts, accents and units such as mm².
function textLayer(labels,width,height){
 if(!labels?.length)return '';
 const ctx=globalThis.document?.createElement('canvas').getContext('2d');
 if(ctx)ctx.font='100px Arial, sans-serif';
 const extras='€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•–—˜™š›œ\u0000žŸ';
 const commands=['\nBT /F1 1 Tf 3 Tr'];
 for(const {text,x,y,size,length,angle} of labels){
  const s=Math.sin(angle),c=Math.cos(angle);
  const h=size*height,w=length*width/(ctx?ctx.measureText(text).width/100:text.length*.52);
  const matrix=[c*w,s*w,-s*h,c*h,x*width,(1-y)*height];
  if(!matrix.every(Number.isFinite))continue;
  const hex=Array.from(text,ch=>{
   const code=ch.charCodeAt(0),index=extras.indexOf(ch);
   return (code<=255?code:index>=0?128+index:63).toString(16).padStart(2,'0');
  }).join('');
  commands.push(matrix.map(n=>n.toFixed(4)).join(' ')+' Tm <'+hex+'> Tj');
 }
 return commands.join('\n')+'\nET';
}
