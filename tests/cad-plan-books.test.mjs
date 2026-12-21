import test from 'node:test';
import assert from 'node:assert/strict';
import {project,createElement,validateProject,addStandardPages} from '../cad/model.mjs';
import {addDistribution,packProject,switchDistribution,unpackProject,projectSummary,distributionName} from '../cad/distributions.mjs';
import {terminalAssembly} from '../cad/schema-assembly.mjs';
import {planTables} from '../cad/plan-data.mjs';
import {planSections,printBook,sheetSvg} from '../cad/planning-sheets.mjs';
import {checkCuts,builtFields} from '../cad/door-layout.mjs';
import {cabinetOptions} from '../cad/cabinet-options.mjs';
import {checkPlan} from '../cad/plan-check.mjs';
import {sceneBoxes} from '../cad/dispo-3d.mjs';
import {boxMesh} from '../cad/dispo-mesh.mjs';
import {boxWorldPoint} from '../cad/box-transform.mjs';
import {standardFrame} from '../cad/standard-render.mjs';

function board(name){
 const d=project('SchaltBase Demo');
 d.order='AU-0100-100000';d.distribution={id:d.id,name};
 d.ratedCurrent='80 A';d.schema='S-'+name;
 const p=d.pages[1],q=createElement(p,'switch',100,150),f=createElement(p,'ls',400,190);
 Object.assign(q,{tag:'Q106',value:d.ratedCurrent});
 Object.assign(f,{tag:'F104',value:'16 A'});
 p.elements.push(q,f);
 return d;
}
function cable(d){
 const p=d.pages[1],group=terminalAssembly(d,p,{name:'X1',start:3,count:1,spacing:20,labels:['L1']},{x:400,y:585},p.elements[1]);
 group.wires[0].cable={code:'W10',destination:'Licht Nord',type:'FE0',section:'3 × 1,5 mm²',length:'20.5'};
 p.elements.push(...group.elements);p.wires.push(...group.wires);
 return group.wires[0];
}
test('HV and UV share the order but isolate sheets, checking, identifiers, spec, history inputs and exports',()=>{
 const a=board('HV');a.contact='SchaltBase Demo';cable(a);
 a.planning={enabled:{parts:false},cuts:[],spec:{feed:'Unten'}};
 const b=board('UV');b.ratedCurrent='125 A';
 b.pages[1].elements[0].value='125 A';
 const packed=addDistribution(a,[],'UV',b);
 assert.deepEqual(projectSummary(packed),{count:2,names:'HV · UV',pages:6});
 const uv=unpackProject(validateProject(packed));
 assert.equal(uv.doc.ratedCurrent,'125 A');
 assert.equal(uv.doc.schema,'S-UV');
 assert.equal(uv.doc.planning,undefined);
 assert.equal(uv.doc.pages[1].wires.length,0);
 assert.equal(uv.doc.otherDistributions,undefined);
 assert.equal(uv.others[0].order,undefined);
 assert.deepEqual(checkPlan(uv.doc).issues.map(r=>r.title),['Fehlt in der Dispo','Fehlt in der Dispo']);
 assert.equal(planTables(uv.doc).legend.rows.length,2);
 assert.match(standardFrame(uv.doc,uv.doc.pages[0]),/SchaltBase Demo · UV/);
 assert.doesNotMatch(standardFrame(uv.doc,uv.doc.pages[0]),/S-HV/);
 uv.doc.address='Nord';uv.doc.pages[1].title='UV Änderungen';
 const hv=unpackProject(validateProject(switchDistribution(uv.doc,uv.others,a.id)));
 assert.equal(hv.doc.address,'Nord');assert.equal(hv.doc.contact,'SchaltBase Demo');
 assert.equal(hv.doc.ratedCurrent,'80 A');assert.equal(hv.doc.schema,'S-HV');
 assert.notEqual(hv.doc.pages[1].title,'UV Änderungen');
 assert.equal(hv.doc.planning.spec.feed,'Unten');
 assert.equal(hv.doc.pages[1].wires[0].cable.destination,'Licht Nord');
 assert.equal(packProject(hv.doc,hv.others).otherDistributions[0].pages[1].title,'UV Änderungen');
 assert.equal(planTables(hv.doc).legend.rows.length,2);
 assert.deepEqual(printBook(hv.doc).pages.slice(3).map(p=>p.sheet.kind),['spec','terminals','cables','legend']);
 assert.equal(hv.doc.pages.length,3);
});
test('legacy projects stay readable, names are unique, and every inactive drawing is validated',()=>{
 const saved=validateProject(project());
 const {doc,others}=unpackProject(saved);
 assert.equal(doc.distribution.name,'Verteilung 1');
 assert.equal(saved.distribution,undefined);
 assert.deepEqual(others,[]);
 assert.throws(()=>distributionName(' verteilung 1 ',[doc]),/bereits/);
 assert.throws(()=>distributionName('  '));
 assert.throws(()=>distributionName('a'.repeat(65)));
 const ok=addDistribution(doc,others,'UV',project());
 for(const corrupt of [
  o=>o.distribution.id=ok.distribution.id,o=>o.distribution.name='uv',
  o=>o.otherDistributions=[],o=>o.pages[0].type='report',
  o=>o.planning={enabled:{cables:'y'}},o=>o.pages[1].wires=[{id:1}]
 ]){
  const bad=structuredClone(ok);corrupt(bad.otherDistributions[0]);
  assert.throws(()=>validateProject(bad));
 }
 assert.throws(()=>switchDistribution(doc,others,'missing'));
});
test('same visible identifier on the same board is reported with its location',()=>{
 const d=board('HV'),p=d.pages[1],clone=createElement(p,'switch',700,120);
 clone.tag='Q106';p.elements.push(clone);
 const issue=checkPlan(d).issues.find(r=>r.title==='Doppelt im Schema');
 assert.equal(issue.tag,'Q106');assert.equal(issue.schema.element,clone);
});
test('wire cable data feeds terminals, device legend and cable schedule without inventing phases as cables',()=>{
 const d=board('HV'),w=cable(d);
 const {terminals,cables,parts,legend}=planTables(validateProject(d));
 assert.deepEqual(terminals.rows,[['X1','3','L1','','F104','W10','Licht Nord','10']]);
 assert.deepEqual(cables.rows,[['W10','F104','Licht Nord','FE0','3 × 1,5 mm²','20.5','10']]);
 assert.equal(legend.rows.find(r=>r[0]==='F104')[3],'Licht Nord');
 assert.equal(parts.rows.find(r=>r[2]==='Klemme')[6],'X1:3');
 delete w.cable;w.label='L1';assert.equal(planTables(d).cables.rows.length,0);
 w.cable={destination:'a'.repeat(121)};assert.throws(()=>validateProject(d));
});
test('appendices are opt-out, nonempty, paginated, escaped and generated without changing the drawing',()=>{
 const d=addStandardPages(project('SchaltBase Demo'));
 assert.deepEqual(printBook(d).pages,d.pages);
 const p=d.pages.find(p=>p.number===10);
 d.distribution={id:d.id,name:'HV <A>'};
 for(let i=0;i<86;i++){
  const e=createElement(p,'ls',300,260);e.tag='F'+(100+i);e.value='16 A';
  e.functions={'$':{role:'none',description:i===0?'<script>&':'Abgang '+i}};
  p.elements.push(e);
 }
 const before=structuredClone(d),sections=planSections(d),book=printBook(d,sections);
 assert.ok(sections.legend.length>=4);
 const legend=book.pages.filter(p=>p.sheet?.kind==='legend');
 assert.equal(legend.flatMap(p=>p.sheet.table.rows).length,86);
 assert.equal(book.pages[d.pages.length].number,11);
 const svg=sheetSvg(book,legend[0]);
 assert.match(svg,/&lt;script&gt;&amp;/);assert.match(svg,/HV &lt;A&gt;/);assert.doesNotMatch(svg,/<script>|NaN/);
 assert.equal(planTables(d).parts.rows[0][0],'86');
 assert.deepEqual(d,before);
 d.planning={enabled:{parts:false,legend:false}};
 assert.equal(printBook(d).pages.length,d.pages.length);
});
test('door machining coordinates follow the field including plinth, leaf gap, handles and removed cabinets',()=>{
 const d=board('HV'),p=d.pages[2],e=createElement(p,'cabinet',340,100);
 const options=cabinetOptions({},100);
 Object.assign(e,{width:1000,height:2100,depth:400,plinthHeight:100,cabinetOptions:{...options,fields:[{...options.fields[0],wings:'2-flüglig',door:true}]}});
 p.elements.push(e);
 const fields=builtFields(d),f=fields[0],cut={page:p.id,field:1,type:'hole',x:130,y:300,width:22,height:22,label:'H1'};
 assert.equal(f.body,2000);assert.equal(f.leaves.length,2);
 assert.deepEqual(checkCuts(fields,[cut]),[]);
 assert.match(checkCuts(fields,[cut,cut])[0].message,/überschneiden/);
 assert.match(checkCuts(fields,[{...cut,x:500}])[0].message,/Fuge/);
 assert.match(checkCuts(fields,[{...cut,y:2050}])[0].message,/ausserhalb/);
 const handle=f.leaves[0].handle;
 assert.match(checkCuts(fields,[{...cut,x:handle.x+8,y:handle.y+10}])[0].message,/Verschluss/);
 assert.match(checkCuts([],[cut])[0].message,/fehlt/);
 d.planning={enabled:{},cuts:[cut],spec:{protection:'IP gemäss Vorgabe'}};
 const book=printBook(d),door=book.pages.find(p=>p.sheet?.kind==='door');
 const svg=sheetSvg(book,door);
 assert.match(svg,/Ø 22/);assert.match(svg,/H1/);assert.match(svg,/M 1:15/);assert.doesNotMatch(svg,/NaN/);
 assert.match(sheetSvg(book,book.pages[3]),/IP gemäss Vorgabe/);
 d.planning.cuts[0].width=-3;assert.throws(()=>validateProject(d));
});

test('3D cutouts have through openings on the right leaf and rotate with the frame',()=>{
 const d=board('HV'),p=d.pages[2],e=createElement(p,'cabinet',340,100);
 const options=cabinetOptions({},100);
 Object.assign(e,{width:1000,height:2100,depth:400,plinthHeight:100,frameStyle:'almatec-an',cabinetOptions:{...options,fields:[{...options.fields[0],wings:'2-flüglig',door:true,pocket:'Ohne'}]}});
 p.elements.push(e);
 const hole={page:p.id,field:1,type:'hole',x:640,y:300,width:22,height:22,label:'H1'};
 const window={...hole,type:'window',x:800,y:800,width:190,height:350,label:'Anzeige'};
 const cutBoxes=a=>sceneBoxes(p,{[e.id]:a},[hole,window]);
 const closed=cutBoxes(0),open=cutBoxes(90);
 assert.equal(closed.filter(b=>b.door).length,2);
 const leaf=closed.find(b=>b.shape==='doorPanel'),moved=open.find(b=>b.shape==='doorPanel');
 assert.equal(leaf.doorDirection,-1);assert.equal(leaf.openings.length,2);
 assert.deepEqual(leaf.openings,moved.openings);
 const {vertices,surfaces}=boxMesh(leaf);
 let area=0;
 for(const face of surfaces){
  const points=face.map(i=>vertices[i]);assert.ok(points.flat().every(Number.isFinite));
  if(points.some(p=>p[2]!==leaf.d))continue;
  const cross=points.reduce((sum,[x,y],i)=>{
   const [u,v]=points[(i+1)%points.length];return sum+x*v-y*u;
  },0);
  area+=Math.abs(cross)/2;
 }
 const holeArea=16*11*11*Math.sin(2*Math.PI/32);
 assert.ok(Math.abs(leaf.w*leaf.h-area-window.width*window.height-holeArea)<.001);
 const center=leaf.openings[1],point=[center.x,center.y,0];
 assert.equal(boxWorldPoint(leaf,point)[1],boxWorldPoint(moved,point)[1]);
 assert.ok(boxWorldPoint(moved,point)[2]>boxWorldPoint(leaf,point)[2]+100);
 const pocket={...hole,x:770,y:1820};
 e.cabinetOptions.fields[0].pocket='Kunststoff A4 Hoch';
 assert.match(checkCuts(builtFields(d),[pocket])[0].message,/Schematasche/);
});
