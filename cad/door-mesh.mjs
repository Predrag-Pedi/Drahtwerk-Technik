// Local coordinates in the closed door leaf. Rotation around the hinge is
// handled by the same transform as the lock, pocket and window frames.
export function doorMesh({w,h,d,openings}){
 const vertices=[],surfaces=[];
 const face=points=>{
  const i=vertices.length;vertices.push(...points);
  surfaces.push(points.map((_,k)=>i+k));
 };
 const skins=points=>{
  face(points.map(([x,y])=>[x,y,d]));
  face(points.map(([x,y])=>[x,y,0]).reverse());
 };
 const rim=points=>points.forEach(([x,y],i)=>{
  const [a,b]=points[(i+1)%points.length];
  face([[x,y,0],[a,b,0],[a,b,d],[x,y,d]]);
 });
 const rect=(x,y,a,b)=>[[x,y],[a,y],[a,b],[x,b]];
 rim(rect(0,0,w,h));
 let panels=[[0,0,w,h]];
 for(const cut of openings){
  const {x,y,width,height}=cut,r=width/2,left=x-r,right=x+r,top=y-height/2,bottom=y+height/2;
  // Clip the solid areas, leaving only the outside perimeter and actual
  // machined edges with depth. Internal cell seams have no side faces.
  const next=[];
  for(const [l,t,a,b] of panels){
   if(a<=left||l>=right||b<=top||t>=bottom){next.push([l,t,a,b]);continue;}
   if(t<top)next.push([l,t,a,top]);
   if(b>bottom)next.push([l,bottom,a,b]);
   if(l<left)next.push([l,Math.max(t,top),left,Math.min(b,bottom)]);
   if(a>right)next.push([right,Math.max(t,top),a,Math.min(b,bottom)]);
  }
  panels=next;
  if(cut.type!=='hole'){rim(rect(left,top,right,bottom).reverse());continue;}
  // Fill the corners of a bore's bounding square with a faceted annulus.
  const ring=[],outer=[],n=32;
  for(let i=0;i<n;i++){
   const angle=i*2*Math.PI/n,c=Math.cos(angle),s=Math.sin(angle);
   const k=r/Math.max(Math.abs(c),Math.abs(s));
   ring.push([x+c*r,y+s*r]);outer.push([x+c*k,y+s*k]);
  }
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   const points=[outer[i],outer[j]];
   if(j%(n/4))points.push(ring[j]);
   if(i%(n/4))points.push(ring[i]);
   skins(points);
  }
  rim(ring.reverse());
 }
 for(const panel of panels)skins(rect(...panel));
 return {vertices,surfaces};
}
