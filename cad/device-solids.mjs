// Visual subdivisions of existing devices, in the original local mm envelope.
// Every detail shares the device's transform, plate visibility and selection id.
export function deviceSolids(e,x,y,mount,add){
 if(e.kind!=='module'||e.incoming||e.manualPart)return false;
 const {width:w,height:h,dispoKind:kind}=e,d=e.depth||80;
 if(w<6||h<12||d<4)return false;
 const z=e.mountZ??mount,front=z+d;
 const ice='#e2e5e4',white='#f2f3ef',ink='#23323e',satin='#abb5be',black='#293039';
 const detail={...e,tag:''};
 function part(dx,dy,dz,width,height,depth,color,shape,body=false){
  if(width<=0||height<=0||depth<=0)return;
  add({...(body?e:detail),shape},x+dx,y+dy,dz,width,height,depth,color);
 }
 // Recessed rows have a 46 mm front opening in the cover. Keep the lever in
 // front of the cover even when the depth behind the DIN rail changes.
 const recessed=e.frameStyle==='recessed';
 if(['ls','fi','fils','switch'].includes(kind)){
  const large=kind==='switch'&&(w>=85||h>125);
  const top=recessed?Math.min(20,h*.24):h*.21;
  const faceH=recessed?Math.min(46,h-top):h*.59;
  const faceZ=recessed?0:front-Math.min(d*.25,16),rise=recessed?8:front-faceZ;
  const cap=faceZ+rise;
  part(0,0,z,w,h,recessed?Math.max(1,d-8):d,ice,recessed?undefined:'stepped',true);
  if(recessed)part(.4,top,faceZ,w-.8,faceH,rise,white,'chamfer');
  const poles=large?(w>=100?4:3):Math.min(6,Math.max(1,Math.round(w/18))),pitch=w/poles;
  for(let i=0;i<poles;i++){
   const col=pitch*i;
   if(i)part(col-.35,top+1,cap,.7,faceH-2,.35,'#89919a');
   for(const yy of [top*.48,h-(h-top-faceH)*.5]){
    const r=Math.min(large?6:3,pitch*.29,top*.28);
    part(col+pitch/2-r,yy-r,faceZ,r*2,r*2,.6,'#5b6670','cylinder');
    part(col+pitch/2-r*.72,yy-r*.16,faceZ+.6,r*1.44,r*.32,.35,satin);
   }
  }
  if(large){
   part(w*.08,top+3,cap,w*.84,faceH-6,2,ink,'chamfer');
   part(w*.14,top+6,cap+2,w*.72,faceH*.09,1,'#649bae');
   const r=Math.min(w*.19,faceH*.28),cy=top+faceH*.55;
   part(w/2-r,cy-r,cap+2,2*r,2*r,5,'#111b24','cylinder');
   part(w*.43,cy-r*.9,cap+7,w*.14,r*1.8,6,'#485465','chamfer');
   part(w*.46,cy-r*.74,cap+13,w*.08,r*.35,1,'#f1f3f3');
  }else{
   const residual=kind==='fils'||kind==='fi';
   part(w*.08,top+faceH*.08,cap,w*.84,faceH*.105,.7,residual?'#187e91':'#285d89');
   part(w*.12,top+faceH*.25,cap,w*.32,faceH*.06,.6,'#606f7d');
   part(w*.13,top+faceH*.39,cap,w*.74,faceH*.43,1,ink);
   part(w*.12,top+faceH*.44,cap+1,w*.76,faceH*.21,5,kind==='switch'?'#bb4831':'#364351','chamfer');
   part(w*.12,top+faceH*.44,cap+6,w*.76,1,.4,'#738593');
   if(residual&&w>=27)part(w*.7,top+faceH*.21,cap,w*.16,faceH*.14,1.6,'#e4a831','chamfer');
  }
  return true;
 }
 if(kind==='terminal'&&w>=8){
  const n=Math.max(1,Math.round(w/8)),pitch=w/n;
  const pe=/(^|[\s./-])PE([\s./-]|$)/i.test(e.tag||e.text||'');
  const neutral=/(^|[\s./-])N([\s./-]|$)/i.test(e.tag||e.text||'');
  for(let i=0;i<n;i++){
   const col=i*pitch,color=pe?'#167d61':neutral||i>=n-2&&n>3?'#398ec0':'#b8bfbf';
   part(col+.3,0,z,pitch-.6,h,d,color,undefined,i===0);
   part(col+.45,h*.42,front,pitch-.9,h*.16,1.5,pe?'#edd65a':white);
   for(const yy of [.17,.69])part(col+pitch*.21,h*yy,front,pitch*.58,h*.14,.6,'#58616a');
  }
  return true;
 }
 if(kind==='meter'&&e.meterState!=='prepared'&&w>=65&&h>=95){
  const rim=Math.min(16,d*.3);
  part(0,0,z,w,h,d-rim,ice,'chamfer',true);
  part(3,3,front-rim,w-6,h*.74,rim,white,'chamfer');
  part(w*.09,h*.13,front,w*.82,h*.24,2,ink,'chamfer');
  part(w*.16,h*.17,front+2,w*.58,h*.13,1,'#9daea5');
  for(let i=0;i<6;i++)part(w*(.21+i*.08),h*.21,front+3,w*.04,h*.055,1,'#566463');
  part(w*.12,h*.44,front,w*.46,4,1,'#268496');
  part(w*.73,h*.45,front,w*.105,w*.105,3,black,'cylinder');
  part(5,h*.78,front-rim,w-10,h*.21,rim*.72,'#c6d0d4','chamfer');
  for(let i=0;i<6;i++)part(w*(.15+i*.13),h*.89,front-rim*.27,w*.06,w*.06,1,'#596772','cylinder');
  return true;
 }
 if(kind==='fuse'&&/^NH/.test(e.fuseType||'')&&w>=40){
  const span=e.neutral&&e.fuseType==='NH00'?Math.min(90,w):w;
  const rim=Math.min(28,d*.48);
  part(0,0,z,w,h,d-rim,'#dadcda',undefined,true);
  const rows=h>2.55*span?3:1;
  for(let i=0;i<rows;i++){
   const size=h/rows,y0=i*size;
   part(3,y0+2,front-rim,span-6,size-4,rim,'#aeb9bf','chamfer');
   part(span*.13,y0+size*.14,front,span*.74,size*.21,1,'#425564');
   part(span*.19,y0+size*.18,front+1,span*.62,size*.11,1,'#7594a3');
   part(span*.12,y0+size*.55,front,span*.76,size*.23,5,black,'chamfer');
   part(span*.16,y0+size*.58,front+5,span*.68,size*.055,1,'#9aa2a6');
  }
  if(w>span)part(span+2,2,front-rim,w-span-4,h-4,rim,'#3186b8','chamfer');
  return true;
 }
 return false;
}
