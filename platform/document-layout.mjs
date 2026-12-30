// One set of print settings per company. Never store signature images in a layout.
export const layoutDefaults=()=>({
 accent:'#1e55b6',font:'open-sans',logoSize:48,logoSide:'left',footer:'',
 payment:'',delivery:'',offerSignature:false,orderSignature:false,reportSignature:false,stamp:false
});
export function validatedLayout(raw){
 const fail=()=>{throw Object.assign(Error('Bitte die Einstellungen der Dokumentvorlage prüfen.'),{status:400});};
 if(!raw||typeof raw!=='object')fail();
 const value=layoutDefaults();
 for(const key of Object.keys(value)){
  if(key==='reportSignature'&&raw[key]===undefined)continue;
  if(typeof raw[key]!==typeof value[key])fail();
  value[key]=typeof raw[key]==='string'?raw[key].trim():raw[key];
 }
 if(!/^#[0-9a-f]{6}$/i.test(value.accent)||!['open-sans','lato'].includes(value.font)
   ||!['left','right'].includes(value.logoSide)||!Number.isInteger(value.logoSize)||value.logoSize<32||value.logoSize>64
   ||value.footer.length>145||/[\r\n]/.test(value.footer)||value.payment.length>600||value.delivery.length>600)fail();
 return value;
}
export function layoutFor(profile){
 let value=layoutDefaults();
 if(profile?.documentLayout){
  try{value=validatedLayout({...value,...profile.documentLayout});}catch{/* old/corrupt layout uses print defaults */}
 }
 const rgb=value.accent.slice(1).match(/../g).map(v=>parseInt(v,16));
 // Keep light company colours for rules, darken text on white for readability.
 const luminance=(r,g,b)=>[r,g,b].reduce((n,v,i)=>n+[.2126,.7152,.0722][i]*(v/255<=.04045?v/3294.6:((v/255+.055)/1.055)**2.4),0);
 while(luminance(...rgb)>.18)for(let i=0;i<3;i++)rgb[i]=Math.floor(rgb[i]*.95);
 return {...value,inkAccent:'#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')};
}
export function offerConditions(closing,layout){
 return [closing,layout?.payment&&'Zahlung: '+layout.payment,layout?.delivery&&'Lieferung: '+layout.delivery].filter(Boolean).join('\n');
}
export const deliveryConflict=(doc,date=doc.deliveryDate)=>Boolean(date&&/liefer(?:ung|frist|termin|datum|zeit)?\s*[:\-]?\s*(?:nach|gemäss|auf)\s+(?:absprache|vereinbarung)/i.test(doc.closing||''));

const fonts=new Map();
export async function printFont(layout,env){
 if(env.font)return env.font;
 if(typeof FontFace==='undefined'||!globalThis.__companyMode)return ()=>'Arial, sans-serif';
 const name=layout.font;
 if(!fonts.has(name))fonts.set(name,Promise.all([false,true].map(async bold=>{
  const face=new FontFace('SB-'+name,`url("/platform/${name}${bold?'-bold':''}.ttf")`,{weight:bold?'700':'400'});
  document.fonts.add(await face.load());
 })));
 try{await fonts.get(name);}catch{return ()=>'Arial, sans-serif';}
 return ()=>`"SB-${name}", sans-serif`;
}
