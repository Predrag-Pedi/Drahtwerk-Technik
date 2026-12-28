import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseSchema,validatePdfSchema,pdfDevices,blockedReason} from '../cad/pdf-schema.mjs';
import {readSchemaPdf} from '../cad/pdf-reader.mjs';
import {dispoVariants,cachedDispoBuild,calculateDispoVariant} from '../cad/dispo-variants.mjs';
import {defaultConfig,schemaDevices} from '../cad/dispo.mjs';
import {validateProject,project,addStandardPages} from '../cad/model.mjs';
import {addDistribution,unpackProject,switchDistribution} from '../cad/distributions.mjs';
import {checkPlan} from '../cad/plan-check.mjs';
import {planTables} from '../cad/plan-data.mjs';
import {fetcher} from './fixtures/smissline-project.mjs';

const item=(str,x=180,y=250)=>({str,x,y,w:20});
const sheet=(number,...items)=>({number,items});
const sample=()=>analyseSchema([
 sheet(1,item('Disposition'),item('1F2'),item('9Q8')),
 sheet(2,item('Stückliste'),item('1F2'),item('8K1')),
 sheet(3,item('1Q0 Hauptschalter 63 A 3P'),item('1F2',430),item('C16',420,265),item('30 mA',420,285),
   item('1',460,210),item('2',460,270),item('N',480,270),item('1F4 LS B 13 3P+N',690)),
 sheet(4,item('-F106 LS C10 1PN'),item('P1 kWh',495),item('Q4',740)),
 sheet(5,item('F106')),
 sheet(6),sheet(7,item('Schriftfeld ohne Kennzeichen'))
]);
test('PDF groups separate fields, recognises alternative BMKs, and omits accompanying pages and duplicates',()=>{
 const info=validatePdfSchema(sample());
 assert.equal(info.excluded,2);assert.deepEqual(info.empty,[6]);assert.deepEqual(info.unmatched,[7]);
 assert.deepEqual(info.rows.map(r=>r.tag),['1F2','1F4','1Q0','F106','P1','Q4']);
 assert.deepEqual(info.rows.map(r=>[r.kind,r.current,r.poles,r.neutral]).slice(0,4),[
  ['fils',16,1,true],['ls',13,3,true],['switch',63,3,false],['ls',10,1,true]
 ]);
 assert.match(info.rows[3].note,/mehrfach/);
 assert.equal(info.rows[4].kind,'meter');assert.equal(info.rows[5].include,false);
 assert.equal(pdfDevices(info).devices.length,5);
 assert.doesNotMatch(JSON.stringify(info),/Schriftfeld/);
});
test('missing fuse ratings stay visible without blocking other devices and without guessing a supply',()=>{
 const info=analyseSchema([sheet(3,item('22F3 DIN00'),item('22F4 LS 13 A',400),item('22F8 DIN1 400 A',720))]);
 assert.match(blockedReason(info.rows[0],info.rows),/Strom fehlt/);
 assert.match(blockedReason(info.rows[2],info.rows),/Baugrösse/);
 assert.deepEqual(pdfDevices(info).devices.map(d=>d.tag),['22F4']);
 assert.match(info.rows[1].note,/Polzahl/);
 info.rows[0].current=160;
 assert.equal(pdfDevices(info).devices.length,2);
 info.rows[0].include=false;
 assert.equal(pdfDevices(info).devices.length,1);
});
test('meter feeders stay linked to the correct source and are flagged when the meter is omitted',()=>{
 const info=analyseSchema([sheet(8,item('10F1 40 A DIII'),item('10P1 kWh',190,500),item('10F2 LS 13 A',230,670))]);
 const devices=pdfDevices(info).devices;
 assert.equal(devices.length,3);
 for(const d of devices.filter(d=>d.kind!=='meter'))assert.deepEqual(d.meterSource,devices.find(d=>d.kind==='meter').source);
 info.rows.find(r=>r.tag==='10P1').include=false;
 assert.equal(pdfDevices(info).devices.length,0);
});
test('PDF devices create real editable templates, checked parts and legend entries scoped to one distribution',async()=>{
 const d=addStandardPages({...project('PDF'),distribution:{id:'one',name:'HV'},pdfSchema:sample()});
 d.pages=d.pages.filter(p=>p.type!=='schema'||p.standardType);
 const p=d.pages.find(p=>p.type==='dispo');
 p.dispoConfig={...defaultConfig(),maxWidth:3000,maxHeight:2200,autoSize:true};
 const before=JSON.stringify(d);
 const {result:g,error}=await calculateDispoVariant(d,p,dispoVariants(p)[0],cachedDispoBuild(fetcher));
 assert.ok(g,error);assert.equal(JSON.stringify(d),before);
 assert.ok(g.elements.some(e=>e.template&&e.tag==='1F2'&&e.dispoSource.key==='1F2'));
 Object.assign(p,{elements:g.elements,scale:g.scale,dispoConfig:g.config,grid:false});
 const record=validateProject(JSON.parse(JSON.stringify(d)));
 assert.deepEqual(record.pdfSchema,d.pdfSchema);
 assert.equal(checkPlan(record).matched,5);
 const lists=planTables(record);
 assert.ok(lists.legend.rows.some(row=>row[0]==='1F2'&&row[4]==='PDF 3'));
 assert.ok(lists.parts.rows.some(row=>row[6].includes('1F4')));
 assert.ok(!lists.legend.rows.some(row=>row[0]==='Q4'));
 const second=unpackProject(validateProject(addDistribution(record,[],'UV',project())));
 assert.equal(second.doc.pdfSchema,undefined);
 assert.equal(schemaDevices(second.doc).devices.length,0);
 const first=validateProject(switchDistribution(second.doc,second.others,'one'));
 assert.equal(first.otherDistributions[0].pdfSchema,undefined);
 assert.deepEqual(first.pdfSchema,d.pdfSchema);
});
test('invalid PDF metadata and oversized or wrong input files are rejected',async()=>{
 const bad=sample();bad.rows[1].tag=bad.rows[0].tag.toLowerCase();
 assert.throws(()=>validateProject({...project(),pdfSchema:bad}),/eindeutig/);
 for(const patch of [{kind:'toString'},{tag:'<svg>'},{current:-1},{page:601},{poles:7},{hint:'a'.repeat(100)}]){
  const s=sample();Object.assign(s.rows[0],patch);assert.throws(()=>validatePdfSchema(s));
 }
 await assert.rejects(readSchemaPdf({size:42*1024*1024}),/40 MB/);
 await assert.rejects(readSchemaPdf(new Blob(['not a pdf'])),/kein PDF/);
});

test('an RSE schematic with an embedded legend is not a legend page',()=>{
 const s=analyseSchema([sheet(1,item('Legende'),item('1F1 10A')),
  sheet(2,item('Legende',640),item('1F1 10A'),item('1P1',190,370),item('RSE',213,399)),
  sheet(3,item('Artikelstückliste'),item('2K3',240))]);
 assert.equal(s.excluded,2);
 assert.deepEqual(s.rows.map(r=>r.kind),['rse-fuse','rse']);
 assert.equal(s.rows[0].meter,'1P1');
});

test('industrial drawings separate current ratios, relay coils, surge protection and unsupported devices',()=>{
 const result=analyseSchema([sheet(515,item('-8T1'),item('800/5A',170,260),item('8P5 kWh',465,470),
  item('-8K1',380),item('A1',430,240),item('A2',430,263),item('24V DC',390,260),
  item('8F3',615),item('FLT-CP-3S-350',658,392),item('-8Q1',805),item('NSX 160B Compact',800,271))]);
 const schema=validatePdfSchema(result);
 const byTag=Object.fromEntries(schema.rows.map(r=>[r.tag,r]));
 assert.equal(byTag['8T1'].current,800);
 assert.equal(byTag['8T1'].meter,'8P5');
 assert.equal(byTag['8K1'].kind,'relay');
 assert.match(byTag['8K1'].note,/Breite/);
 assert.equal(byTag['8F3'].kind,'spd');
 assert.equal(byTag['8Q1'].include,false);
 assert.match(blockedReason(byTag['8Q1'],schema.rows),/Leistungsschalter/);
});
