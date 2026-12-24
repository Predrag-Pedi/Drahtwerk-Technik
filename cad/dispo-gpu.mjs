import {boxWorldPoint} from './box-transform.mjs?v=20261119-7';
import {boxMesh} from './dispo-mesh.mjs?v=20261224';
import {vertex,fragment,depthFragment,materials} from './dispo-light.mjs';
// Allocate each WebGL buffer once, even on large panels with thousands of
// fasteners. Mesh coordinates and picking indices share the same vertex format.
export function prepareGeometry(boxes,center,indices){
 const meshes=boxes.map(boxMesh),labels=[];
 let count=0,lines=0;
 for(const [i,m] of meshes.entries()){
  for(const face of m.surfaces)count+=3*(face.length-2);
  if(!boxes[i].shape)lines+=24;
 }
 const triangles=new Float32Array(13*count),edges=new Float32Array(13*lines);
 let tri=0,line=0;
 const edgePairs=[0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7];
 for(let index=0;index<boxes.length;index++){
  const b=boxes[index],{vertices,surfaces}=meshes[index];
  const world=point=>boxWorldPoint(b,point,center),points=vertices.map(world);
  const [r,g,blue]=b.color.match(/\w\w/g).map(c=>parseInt(c,16)/255);
  const id=(indices?.[index]??index)+1,redId=(id&255)/255,greenId=((id>>8)&255)/255,blueId=((id>>16)&255)/255;
  const flags=2*(materials[b.material]||0)+(b.plate?1:0);
  let nx=0,ny=0,nz=1;
  function write(out,offset,i){
   const p=points[i];
   out[offset++]=p[0];out[offset++]=p[1];out[offset++]=p[2];
   out[offset++]=nx;out[offset++]=ny;out[offset++]=nz;
   out[offset++]=r;out[offset++]=g;out[offset++]=blue;
   out[offset++]=redId;out[offset++]=greenId;out[offset++]=blueId;
   out[offset++]=flags;return offset;
  }
  // Curved surfaces use the facet normals without extra polygon outlines.
  if(!b.shape)for(const i of edgePairs)line=write(edges,line,i);
  for(const face of surfaces){
   const a=points[face[0]],p=points[face[1]],q=points[face[2]];
   const ux=p[0]-a[0],uy=p[1]-a[1],uz=p[2]-a[2],vx=q[0]-a[0],vy=q[1]-a[1],vz=q[2]-a[2];
   nx=uy*vz-uz*vy;ny=uz*vx-ux*vz;nz=ux*vy-uy*vx;
   const length=Math.hypot(nx,ny,nz)||1;
   nx/=length;ny/=length;nz/=length;
   for(let i=1;i<face.length-1;i++){
    tri=write(triangles,tri,face[0]);tri=write(triangles,tri,face[i]);tri=write(triangles,tri,face[i+1]);
   }
  }
  if(b.label)labels.push({index:id-1,point:world([b.w/2,b.h/2,b.d]),text:b.label,width:b.w,plate:b.plate});
 }
 return {triangles,edges,labels};
}
export function createGpuRenderer(boxes,center,extent){
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{antialias:true,alpha:true,preserveDrawingBuffer:true});if(!gl)return null;
 const resources=[];let destroyed=false,lost=false,pickReady=false,view;
 function shader(type,src){
  const s=gl.createShader(type);resources.push(()=>gl.deleteShader(s));
  gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  return s;
 }
 function program(fragmentSource,names){
  const p=gl.createProgram();resources.push(()=>gl.deleteProgram(p));
  gl.attachShader(p,shader(gl.VERTEX_SHADER,vertex));
  gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fragmentSource));
  for(const [i,k]of ['position','normal','color','identity','plate'].entries())gl.bindAttribLocation(p,i,k);
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const keys=['angles','viewport','pan','scale','extent','plates','lightPass',...names];
  return {p,u:Object.fromEntries(keys.map(k=>[k,gl.getUniformLocation(p,k)]))};
 }
 try{
 const main=program(fragment,['picking','outline','studio','lightMap','cameraMap','lightStep','shadows','ambient']);
 const depthProgram=program(depthFragment,[]);
 const groups=[];
 function group(dynamic,glass=false){
  const indices=boxes.flatMap((b,i)=>(b.hingeX!==undefined)===dynamic&&(b.material==='glass')===glass?[i]:[]);
  if(!indices.length)return;
  const buffers=[0,1].map(()=>{
   const buffer=gl.createBuffer();resources.push(()=>gl.deleteBuffer(buffer));return {buffer};
  });
  const g={dynamic,glass,indices,buffers};upload(g);groups.push(g);
 }
 function upload(g){
  const data=prepareGeometry(g.indices.map(i=>boxes[i]),center,g.indices);
  g.labels=data.labels;
  [data.triangles,data.edges].forEach((values,i)=>{
   gl.bindBuffer(gl.ARRAY_BUFFER,g.buffers[i].buffer);
   gl.bufferData(gl.ARRAY_BUFFER,values,g.dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
   g.buffers[i].count=values.length/13;
  });
 }
 group(false);group(true);group(true,true);
 function objects(edges=false,glass=false){
  // Draw the doors first so the depth test can discard concealed fittings.
  for(let i=groups.length-1;i>=0;i--){
   const g=groups[i];
   if(glass!==g.glass)continue;
   const b=g.buffers[edges?1:0];
   if(!b.count)continue;
   gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);
   for(let i=0;i<5;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===4?1:3,gl.FLOAT,false,52,i*12);}
   gl.drawArrays(edges?gl.LINES:gl.TRIANGLES,0,b.count);
  }
 }
 function target(){
  const fb=gl.createFramebuffer(),texture=gl.createTexture(),depth=gl.createRenderbuffer();
  resources.push(()=>gl.deleteFramebuffer(fb),()=>gl.deleteTexture(texture),()=>gl.deleteRenderbuffer(depth));
  let width=0,height=0;
  function begin(w,h){
   gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
   if(width!==w||height!==h){
    width=w;height=h;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
   }
   gl.viewport(0,0,w,h);
  }
  return {begin,texture,fb};
 }
 const pick=target(),light=target(),cameraDepth=target();
 let lightKey='',lightSize=0;
 function camera({p,u},lightPass=false){
  gl.useProgram(p);
  gl.uniform2f(u.angles,view.camera.yaw,view.camera.pitch);
  gl.uniform2f(u.viewport,view.width,view.height);gl.uniform2f(u.pan,...view.pan);
  gl.uniform1f(u.scale,view.scale);gl.uniform1f(u.extent,extent*3);
  gl.uniform1i(u.plates,view.plates);gl.uniform1i(u.lightPass,lightPass);
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);
 }
 function depthPass(target,w,h,isLight){
  target.begin(w,h);camera(depthProgram,isLight);
  gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  objects();
 }
 function paint(picking){
  const shadows=!picking&&!!view.mode,ao=shadows&&!view.moving;
  const w=canvas.width,h=canvas.height;
  gl.disable(gl.DITHER);
  if(shadows){
   const size=view.compact?1024:1536,key=size+'-'+view.plates;
   // The light is fixed in model space. Orbit, pan and zoom reuse its map.
   if(lightKey!==key){depthPass(light,size,size,true);lightKey=key;lightSize=size;}
   if(ao)depthPass(cameraDepth,w,h,false);
  }
  if(picking)pick.begin(w,h);else gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,w,h);
  camera(main);const {u}=main;
  gl.uniform1i(u.picking,picking);gl.uniform1i(u.outline,false);
  gl.uniform1i(u.studio,view.mode==='presentation');
  gl.uniform1i(u.shadows,shadows);gl.uniform1i(u.ambient,ao);
  gl.uniform1f(u.lightStep,1/(lightSize||1));
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,cameraDepth.texture);gl.uniform1i(u.cameraMap,1);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,light.texture);gl.uniform1i(u.lightMap,0);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  if(!picking){gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);}
  objects();
  gl.disable(gl.POLYGON_OFFSET_FILL);
  if(!picking){
   gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.depthMask(false);
   if(!view.moving){gl.uniform1i(u.outline,true);objects(true);}
   gl.uniform1i(u.outline,false);objects(false,true);
   gl.depthMask(true);gl.disable(gl.BLEND);
  }
  gl.enable(gl.DITHER);
 }
 const pixel=new Uint8Array(4);
 function hit(x,y){
  if(!view||destroyed||lost||x<0||y<0||x>=view.width||y>=view.height)return -1;
  if(!pickReady){paint(true);pickReady=true;}
  gl.bindFramebuffer(gl.FRAMEBUFFER,pick.fb);
  gl.readPixels(Math.floor(x*canvas.width/view.width),canvas.height-1-Math.floor(y*canvas.height/view.height),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return pixel[0]+pixel[1]*256+pixel[2]*65536-1;
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;});
 return {canvas,get labels(){return groups.flatMap(g=>g.labels);},
  updateDoors(){if(destroyed||lost)return;for(const g of groups)if(g.dynamic)upload(g);pickReady=false;lightKey='';},
  get lost(){return lost;},
  draw(next){
   if(destroyed||lost)return false;
   view=next;const dpr=Math.min(2,next.dpr||1),w=Math.max(1,Math.round(next.width*dpr)),h=Math.max(1,Math.round(next.height*dpr));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   paint(false);pickReady=false;return true;
  },
  hit,destroy(){if(destroyed)return;destroyed=true;resources.reverse().forEach(f=>f());gl.getExtension('WEBGL_lose_context')?.loseContext();}
 };
 }catch(error){resources.reverse().forEach(f=>f());console.warn('3D WebGL',error);return null;}
}
