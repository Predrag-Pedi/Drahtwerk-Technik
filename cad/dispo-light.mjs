// Orthographic depth passes use RG8 packing, including on WebGL 1 devices
// without renderable depth textures. Camera and light share the same axes.
export const materials={plastic:0,paint:1,metal:2,copper:3,base:4,glass:5};
const projection=`
vec3 rotateView(vec3 v,vec2 angles){
 vec2 c=cos(angles),s=sin(angles);
 float z=v.z*c.x-v.x*s.x;
 return vec3(v.x*c.x+v.z*s.x,v.y*c.y-z*s.y,v.y*s.y+z*c.y);
}
vec3 lightSpace(vec3 v){return rotateView(v,vec2(0.42,-0.55));}
`;
export const vertex=`
attribute vec3 position,normal,color,identity;
attribute float plate;
uniform vec2 angles,viewport,pan;
uniform float scale,extent;
uniform bool lightPass,plates;
varying vec3 rgb,pick,n,world;
varying float flags;
${projection}
void main(){
 vec3 p=rotateView(position,angles);
 vec2 xy=lightPass?lightSpace(position).xy*3.0/extent:(p.xy*scale+pan)*2.0/viewport;
 gl_Position=vec4(xy.x,-xy.y,-(lightPass?lightSpace(position).z:p.z)/extent,1.);
 if(!plates&&mod(plate,2.)>.5)gl_Position=vec4(2.,2.,2.,1.);
 rgb=color;pick=identity;n=normal;flags=plate;world=position;
}`;
export const depthFragment=`precision highp float;
void main(){
 float t=gl_FragCoord.z*255.;
 gl_FragColor=vec4(floor(t)/255.,fract(t),0.,1.);
}`;
export const fragment=`precision highp float;
varying vec3 rgb,pick,n,world;
varying float flags;
uniform bool picking,outline,studio,shadows,ambient;
uniform sampler2D lightMap,cameraMap;
uniform vec2 angles,viewport,pan;
uniform float scale,extent,lightStep;
${projection}
float depthAt(sampler2D tex,vec2 xy){
 return dot(texture2D(tex,xy).rg,vec2(1.,1./255.));
}
float castShadow(vec3 normal){
 // Offset away from the receiving face to keep the surface from shadowing itself.
 vec3 p=lightSpace(world+normal*(extent*lightStep*0.68));
 vec2 uv=.5+p.xy*vec2(1.5,-1.5)/extent;
 float z=.5-p.z*.5/extent-.00009;
 if(min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)return 0.;
 float gap=(z-depthAt(lightMap,uv))*extent*2.;
 if(!ambient)return smoothstep(0.,5.,gap);
 float radius=clamp(max(gap,0.)*.045,1.0,4.2);
 vec2 dir=vec2(.87,.5);
 float blocked=0.;
 for(int i=0;i<12;i++){
  float r=sqrt((float(i)+.5)/12.);
  float delta=z-depthAt(lightMap,uv+dir*lightStep*r*radius);
  blocked+=smoothstep(0.,.00045,delta);
  dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
 }
 return blocked/12.;
}
float contact(vec3 p,vec3 normal){
 vec2 center=.5+vec2(1.,-1.)*(p.xy*scale+pan)/viewport;
 vec2 dir=vec2(.4,.9165);
 float sum=0.;
 // Screen-space neighbours closer to the surface than its tangent plane.
 for(int i=0;i<16;i++){
  float t=(float(i)+.5)/16.;
  vec2 stepPx=dir*(2.+t*t*clamp(52.*scale,8.,36.));
  vec2 uv=center+stepPx*vec2(1.,-1.)/viewport;
  float dz=(1.-2.*depthAt(cameraMap,uv))*extent-p.z;
  vec3 ray=vec3(stepPx/scale,dz);
  sum+=max(dot(normal,normalize(ray))-.085,0.)*(1.-smoothstep(14.,118.,length(ray)));
  dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
 }
 return min(sum*.123,.51);
}
void main(){
 float bits=floor(flags+.5);
 if(picking){gl_FragColor=vec4(pick,1.);return;}
 if(outline){gl_FragColor=vec4(rgb*.53+vec3(.095,.119,.145),studio?.18:.6);return;}
 float mat=floor(bits*.5);
 vec3 normal=normalize(n);
 if(rotateView(normal,angles).z<0.)normal=-normal;
 vec3 cam=rotateView(normal,angles);
 vec3 p=rotateView(world,angles);
 float v=cam.z;
 float height=-world.y*3./extent;
 float band=(p.x-.4*p.y)*3./extent+cam.x*.55;
 float sheen=exp(-pow(abs(band+.12)*5.,2.))+.45*exp(-pow(abs(band-.47)*11.,2.));
 if(mat==5.){
  float glare=.09+.3*pow(1.-v,3.)+.19*sheen;
  gl_FragColor=vec4(mix(vec3(.15,.37,.49),vec3(.94,.99,1.),.27+.46*sheen),glare+.08);return;
 }
 float key=max(0.,lightSpace(normal).z);
 float fill=max(0.,dot(normal,vec3(.89,-.41,-.19)));
 float occlusion=ambient?contact(p,cam):0.;
 float shadow=shadows&&key>0.?castShadow(normal):0.;
 float strength=studio?1.:.57;
 float diffuse=.54+.49*key+.145*fill-.08*normal.y+.17*height;
 diffuse-=strength*shadow*(.31*key+.044);
 vec3 c=rgb*diffuse;
 c+=vec3(.032,.045,.073)*(1.-key);
 float rim=pow(1.-v,3.);
 if(mat==3.||mat==2.){
  float highlight=.52+.24*cos(8.*band+3.*cam.x)+.27*sheen;
  c*=.77+.37*highlight+.07*key;
  c+=vec3(1.,.985,.93)*(.09*sheen+.054*rim);
 }else if(mat==1.){
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
  c+=vec3(.047*sheen+.06*rim+.014*grain);
 }else if(mat==4.)c+=vec3(.025,.035,.043)*(.6+sheen);
 else c+=vec3(.04,.048,.06)*(.53*sheen+rim);
 c*=1.-occlusion*strength;
 // Roll off the brightest reflections to keep light grey parts distinct.
 vec3 high=max(c-.84,vec3(0.));
 c=c-high+.16*(1.-exp(-high*6.25));
 gl_FragColor=vec4(c,1.);
}`;
