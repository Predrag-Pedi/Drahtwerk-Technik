import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {renderDeliveryPages} from '../offerten/offer-pdf.mjs';
import {splitLocation,addressText} from '../platform/delivery-model.mjs';

const mm=72/25.4;
const sample={
 number:'LS-10428',orderNumber:'AU-0104',date:'2027-01-08',customer:'Elektro Linde AG',contact:'Mia Muster',
 customerAddress:'Rechnungsadresse',location:'Haupteingang\nParkstrasse 17\n5400 Baden\nSchweiz',recipientAddress:{},
 plants:[],items:[{description:'Klemmleiste',quantity:4.25,unit:'m'}],notes:'Abgabe am Empfang',requiresSignature:false
};
async function layout(data){
 return renderDeliveryPages(data,{
  createCanvas:()=>createCanvas(1,1),profile:{name:'Werkstatt AG',street:'Teststrasse 1',city:'Zug',postcode:'6300'},
  render:pages=>pages.map(commands=>{
   const texts=[],rects=[],ctx=createCanvas(1,1).getContext('2d');
   ctx.fillText=(value,x,y)=>{
    const m=ctx.getTransform(),p=m.transformPoint({x,y});
    texts.push({value,x:p.x/mm,y:p.y/mm,w:ctx.measureText(value).width/mm,rotation:m.b});
   };
   ctx.fillRect=(x,y,w,h)=>rects.push({x:(x+w/2)/mm,y:(y+h/2)/mm,w:w/mm,h:h/mm});
   for(const draw of commands)draw(ctx);
   return {texts,rects};
  })
 });
}
test('all six lines fit the lower left window after folding, including the quarter turn for C6',async()=>{
 for(const [format,marks] of [['dl',[99,198]],['c5',[148.5]],['c6',[148.5]]]){
  const [{texts,rects}]=await layout({...sample,format});
  const horizontal=rects.filter(r=>Math.abs(r.w-6)<.01);
  assert.deepEqual(horizontal.map(r=>Math.round(r.y*10)/10),marks.flatMap(n=>[n,n]));
  assert.ok(horizontal.every(r=>r.x<12||r.x>198));
  const vertical=rects.filter(r=>Math.abs(r.h-6)<.01);
  assert.deepEqual(vertical.map(r=>Math.round(r.x)),format==='c6'?[105,105]:[]);
  const find=s=>texts.find(t=>t.value===s);
  const recipient=[sample.customer,sample.contact,...sample.location.split('\n')].map(value=>{
   const r=find(value);
   assert.equal(r.rotation,format==='c6'?-1:0);
   return format==='c6'?{...r,x:148.5-r.y,y:r.x}:r;
  });
  const [left,top,right,bottom]=format==='c5'?[36,73,116,109]:[28,49,90,77];
  assert.ok(recipient.every(r=>Math.abs(r.x-left)<.01&&r.x+r.w<=right+.01&&r.y>=top&&r.y+3.5<=bottom));
  assert.ok(recipient.every((r,i)=>!i||r.y>recipient[i-1].y));
  for(const line of ['Lieferschein LS-10428','Klemmleiste','4.25 m','Abgabe am Empfang']){
   assert.ok(find(line).y>marks[0]);
   assert.equal(find(line).rotation,0);
  }
  assert.ok(texts.every(t=>!/Unterschrift|Bestätigung|Rechnungsadresse|Gelieferte Anlagen/.test(t.value)));
 }
});
test('plain A4 keeps legacy receipt wording and only shows the signature section when required',async()=>{
 const [{texts,rects}]=await layout({...sample,format:'none',requiresSignature:true});
 assert.ok(texts.some(t=>t.value==='Unterschrift ausstehend'));
 assert.ok(texts.some(t=>t.value==='Ich bestätige den Empfang der aufgeführten Lieferung.'));
 assert.ok(!rects.some(r=>Math.abs(r.w-6)<.01||Math.abs(r.h-6)<.01));
 const [old]=await layout({number:'LS-001',date:'2026-11-01',customer:'Alt AG',location:'Werk 1',plants:[{name:'UV Halle'}]});
 assert.ok(old.texts.some(t=>t.value==='Ich bestätige den Empfang der oben aufgeführten Anlagen.'));
 assert.ok(old.texts.some(t=>t.value==='Lieferadresse: Werk 1'));
});
test('multi-page contents preserve every quantity, repeat headings and keep the recipient off continuation pages',async()=>{
 const items=Array.from({length:100},(_,i)=>({description:'Position '+i,quantity:i+1,unit:'Stk.'}));
 const pages=await layout({...sample,format:'c5',items,notes:''});
 assert.ok(pages.length>=3);
 assert.ok(pages.every(p=>p.texts.some(t=>t.value==='Menge / Einheit')));
 assert.equal(pages.flatMap(p=>p.texts).filter(t=>t.value===sample.contact).length,1);
 assert.deepEqual(pages.flatMap(p=>p.texts).map(t=>t.value).filter(s=>s.endsWith(' Stk.')),items.map(x=>x.quantity+' Stk.'));
});
test('order addresses retain delivery location and postal code when split for the editor',()=>{
 assert.equal(addressText(splitLocation(sample.location)),sample.location);
 assert.equal(addressText(splitLocation('Werkstrasse 4, 5000 Aarau')),'Werkstrasse 4\n5000 Aarau');
 assert.equal(addressText(splitLocation('Abholung Tor 3')),'Abholung Tor 3');
});
