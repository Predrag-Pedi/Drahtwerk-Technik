// Estimate the local shade of paper, so that a slight shadow on one side
// of a scan does not turn into a grey rectangle in the document.
function paperLevels({data,width,height}){
 const size=Math.max(32,Math.ceil(Math.max(width,height)/20));
 const cols=Math.ceil(width/size),rows=Math.ceil(height/size);
 const tiles=Array.from({length:cols*rows},()=>new Uint32Array(256));
 const stride=Math.max(1,Math.floor(size/32));
 let total=0,paper=0,border=0,lightBorder=0;
 for(let y=0;y<height;y+=stride)for(let x=0;x<width;x+=stride){
  const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];
  const edge=x<width*.1||x>=width*.9||y<height*.1||y>=height*.9;
  total++;if(edge)border++;
  const low=Math.min(r,g,b);
  if(data[i+3]<245||low<193||Math.max(r,g,b)-low>20)continue;
  paper++;if(edge)lightBorder++;
  tiles[Math.floor(y/size)*cols+Math.floor(x/size)][(r+2*g+b)>>2]++;
 }
 // Leave transparent cutouts, coloured backgrounds and uncertain photos alone.
 if(paper<total*.5||lightBorder<border*.55)return null;
 const levels=tiles.map(hist=>{
  const n=hist.reduce((sum,count)=>sum+count,0);
  if(n<10)return 0;
  let seen=0;
  for(let v=255;v>=193;v--)if((seen+=hist[v])>=n*.3)return v;
  return 0;
 });
 const good=levels.filter(Boolean).sort((a,b)=>a-b);
 if(!good.length)return null;
 const median=good[Math.floor(good.length/2)];
 return {size,cols,rows,levels:levels.map(level=>level||median)};
}

// Mutate a copy of the pixels only. The caller retains an unprocessed option.
// Interpolate between tiles, keep the ink opaque and soften only pale edges.
export function removePaper(pixels){
 const paper=paperLevels(pixels);
 if(!paper)return null;
 const {data,width,height}=pixels,{size,cols,rows,levels}=paper;
 const xGrid=Array.from({length:width},(_,x)=>Math.min(cols-1,Math.max(0,(x+.5)/size-.5)));
 let left=width,right=-1,top=height,bottom=-1;
 for(let y=0;y<height;y++){
  const gy=Math.min(rows-1,Math.max(0,(y+.5)/size-.5)),row=Math.floor(gy);
  const a=row*cols,b=Math.min(rows-1,row+1)*cols,dy=gy-row;
  for(let x=0;x<width;x++){
   const i=(y*width+x)*4;
   if(!data[i+3])continue;
   const gx=xGrid[x],c=Math.floor(gx),d=Math.min(cols-1,c+1),dx=gx-c;
   const bg=(1-dy)*((1-dx)*levels[a+c]+dx*levels[a+d])+dy*((1-dx)*levels[b+c]+dx*levels[b+d]);
   const red=data[i],green=data[i+1],blue=data[i+2];
   const contrast=bg-(red+2*green+blue)/4;
   const colour=Math.max(red,green,blue)-Math.min(red,green,blue);
   const opacity=Math.min(1,Math.max(0,(contrast-6)/24,(colour-20)/25));
   if(!opacity){data[i]=data[i+1]=data[i+2]=data[i+3]=0;continue;}
   if(opacity<1){
    // Remove the paper mixed into anti-aliased pixels to keep thin strokes visible.
    for(let k=i;k<i+3;k++)data[k]=255-(255-data[k])/opacity;
    data[i+3]*=opacity;
   }
   if(data[i+3]<32)continue;
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
 }
 if(right<left)throw Error('Das Bild ist zu blass oder leer. Bitte ein deutlicheres Bild wählen.');
 const pad=Math.max(3,Math.ceil(Math.max(right-left,bottom-top)*.025));
 const x=Math.max(0,left-pad),y=Math.max(0,top-pad);
 return {x,y,width:Math.min(width,right+pad+1)-x,height:Math.min(height,bottom+pad+1)-y};
}

function png(source,rect){
 const {x,y,width,height}=rect;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 let scale=Math.min(1,960/width,480/height);
 for(let attempt=0;attempt<4;attempt++){
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,x,y,width,height,0,0,canvas.width,canvas.height);
  const image=canvas.toDataURL('image/png');
  if(image.length<=700000)return image;
  scale*=.8;
 }
 throw Error('Das Bild ist zu gross. Bitte enger zuschneiden.');
}

export async function prepareScan(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)
  throw Error('Bitte PNG, JPEG oder WebP bis 5 MB wählen.');
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('Ungültige Bilddatei.');});
 try{
  // Find the boundaries before shrinking to the PDF template dimensions.
  const scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height));
  const work=document.createElement('canvas');
  work.width=Math.max(1,Math.round(bitmap.width*scale));
  work.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=work.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0,work.width,work.height);
  const original=png(bitmap,{x:0,y:0,width:bitmap.width,height:bitmap.height});
  const pixels=ctx.getImageData(0,0,work.width,work.height);
  const bounds=removePaper(pixels);
  if(!bounds)return {original,cleaned:null};
  ctx.putImageData(pixels,0,0);
  return {original,cleaned:png(work,bounds)};
 }finally{bitmap.close();}
}
