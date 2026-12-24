import test from 'node:test';import assert from 'node:assert/strict';import{project,validateProject}from '../cad/model.mjs';import{moveSelection}from '../cad/selection.mjs';import{swapDispoDrop,arrowStep,dispoGroup}from '../cad/dispo-move.mjs';import{sceneBoxes}from '../cad/dispo-3d.mjs';import{boxMesh}from '../cad/dispo-mesh.mjs';
function page(){return {type:'dispo',scale:10,wires:[],elements:[{id:'c',kind:'cabinet',x:0,y:0,width:1000,height:1500,dispoStructure:[{kind:'plate',plateType:'meter',x:0,y:400,width:250,height:400},{kind:'plate',plateType:'meter',x:250,y:400,width:250,height:400}]},...[0,1].map(i=>({id:'m'+i,kind:'template',template:{id:'tl-0740'},dispoGeometryKind:'module',dispoKind:'meter',meterState:'prepared',x:i*250/3.5,y:400/3.5,width:250,height:400,depth:120,rotation:0,dispoSource:{page:'s',element:'e'+i,key:'$'}}))]};}
test('dropping meter plate onto another swaps complete plates and preserves structural positions',()=>{const p=page(),before=structuredClone(p),items=[{kind:'element',id:'m0'}];moveSelection(p,items,250/3.5,0);assert.equal(swapDispoDrop(p,before,items),true);assert.equal(p.elements[1].x,250/3.5);assert.equal(p.elements[2].x,0);assert.deepEqual(p.elements[0].dispoStructure.map(e=>Math.round(e.x)||0).sort((a,b)=>a-b),[0,250]);});
test('moving several plates translates each backing plate once and arrow movement is physical millimetres',()=>{const p=page(),items=[{kind:'element',id:'m0'},{kind:'element',id:'m1'}];moveSelection(p,items,250/3.5,0);assert.deepEqual(p.elements[0].dispoStructure.map(e=>e.x),[250,500]);for(const [shift,alt,mm]of[[false,false,1],[true,false,10],[false,true,.1]])assert.ok(Math.abs(arrowStep(p,'ArrowRight',shift,alt).dx*3.5-mm)<1e-10);});
test('device group preserves adjacent positions during a swap',()=>{const p=page();p.elements=p.elements.slice(0,1);for(let i=0;i<4;i++)p.elements.push({id:'d'+i,kind:'module',dispoKind:'fils',frameStyle:'recessed',circuitName:i<2?'A':'B',x:(i<2?i*36:200+(i-2)*36)/3.5,y:20,width:36,height:90,dispoSource:{element:'s'+i,page:'s',key:'$'}});const before=structuredClone(p),group=dispoGroup(p,'d0').map(e=>({kind:'element',id:e.id}));assert.equal(group.length,2);moveSelection(p,group,200/3.5,0);assert.equal(swapDispoDrop(p,before,group),true);assert.ok(Math.abs(p.elements[2].x-p.elements[1].x-36/3.5)<1e-8);assert.equal(p.elements[3].x,0);});
test('plate-off leaves exactly one open conduit per meter and hides all plate-mounted hardware',()=>{const p=page(),boxes=sceneBoxes(p).filter(b=>b.id==='m0');assert.ok(boxes.some(b=>b.plate));const inside=boxes.filter(b=>!b.plate);assert.equal(inside.length,1);assert.equal(inside[0].shape,'meterTube');const mesh=boxMesh(inside[0]);assert.ok(mesh.surfaces.length>50);assert.ok(mesh.vertices.every(v=>v.every(Number.isFinite)));assert.ok(!mesh.surfaces.some(face=>face.length!==4));});
test('meter bay swaps with populated half of 500 mm apparatus panel including all rows',()=>{const p=page(),f=1/3.5;p.elements[0].dispoStructure.push({kind:'plate',plateType:'slots',x:0,y:0,width:500,height:400},{kind:'rail',profile:'AS35',x:20,y:80,width:460,height:35},{kind:'plate',plateType:'blank',x:56,y:60,width:424,height:46});for(let i=0;i<2;i++)p.elements.push({id:'fi'+i,kind:'template',dispoKind:'fils',x:20*f,y:(40+125*i)*f,width:36,height:90,dispoSource:{page:'s',element:'f'+i,key:'$'}});const before=structuredClone(p),items=[{kind:'element',id:'m0'}];moveSelection(p,items,0,-400*f);assert.ok(swapDispoDrop(p,before,items));assert.equal(p.elements[1].y,0);for(let i=0;i<2;i++)assert.ok(Math.abs(p.elements.find(e=>e.id==='fi'+i).y-(440+125*i)*f)<1e-8);const parts=p.elements[0].dispoStructure;assert.ok(parts.some(s=>s.plateType==='slots'&&s.x===250&&s.y===0&&s.width===250));assert.ok(parts.some(s=>s.plateType==='slots'&&Math.abs(s.y-400)<1e-8&&s.width===250));assert.ok(parts.some(s=>s.profile==='AS35'&&Math.abs(s.y-480)<1e-8));});
test('a device crossing the bay boundary prevents partial equipment swaps',()=>{const p=page(),f=1/3.5;p.elements[0].dispoStructure.push({kind:'plate',plateType:'slots',x:0,y:0,width:500,height:400});p.elements.push({id:'wide',dispoKind:'fils',x:230*f,y:40*f,width:72,height:90,dispoSource:{page:'s',element:'f',key:'$'}});const before=structuredClone(p),items=[{kind:'element',id:'m0'}];moveSelection(p,items,0,-400*f);assert.throws(()=>swapDispoDrop(p,before,items),/Plattengrenze/);assert.equal(p.elements.at(-1).y,40*f);});
test('two vertically adjacent meter places get two 740 mm pipes with opposite cutouts',async()=>{const {meterConduits}=await import('../cad/dispo-mesh.mjs');const p=page();p.elements[2].x=0;p.elements[2].y=800/3.5;const tubes=meterConduits(p);assert.equal(tubes.length,2);assert.ok(tubes.every(t=>t.length===740));assert.deepEqual(tubes.map(t=>t.cutout),['upper','lower']);assert.equal(tubes[0].y,tubes[1].y);assert.equal(tubes[1].x-tubes[0].x,44);const boxes=sceneBoxes(p).filter(b=>b.shape==='meterTube');assert.ok(boxes.every(b=>b.h===740));assert.notDeepEqual(boxMesh(boxes[0]).vertices,boxMesh(boxes[1]).vertices);});

test('a partial drop short of the centre cannot leave two devices overlapping',()=>{
 const p=page();p.elements.splice(1);
 for(let i=0;i<2;i++)p.elements.push({id:'a'+i,kind:'module',rotation:0,x:i*100/3.5,y:20,width:36,height:90});
 const before=structuredClone(p),items=[{kind:'element',id:'a0'}];
 moveSelection(p,items,80/3.5,0,true);
 assert.throws(()=>swapDispoDrop(p,before,items,{preview:true}),/überlappen/);
 assert.deepEqual(p,before);
 moveSelection(p,items,100/3.5,0,true);
 assert.ok(swapDispoDrop(p,before,items,{preview:true}));
 assert.equal(p.elements[2].x,0);assert.equal(p.elements[1].x,100/3.5);
});
test('dragging past a neighbouring meter does not pick up its plate',()=>{
 const p=page(),before=structuredClone(p),items=[{kind:'element',id:'m0'}];
 for(let i=0;i<2;i++)moveSelection(p,items,250/3.5,0,true);
 assert.equal(swapDispoDrop(p,before,items,{preview:true}),false);
 assert.deepEqual(p.elements[0].dispoStructure.map(e=>Math.round(e.x)),[500,250]);
});

test('two transformer bays exchange the correct backing panels and equipment across cabinets',()=>{
 const p=page(),f=1/3.5;
 p.elements=[];
 for(const id of ['a','b']){
  const x=id==='a'?0:300*f;
  p.elements.push({kind:'cabinet',id,x,y:0,width:250,height:1200,dispoStructure:[
   {kind:'plate',plateType:'meter',x:0,y:0,width:250,height:400},
   {kind:'plate',plateType:'slots',frameStyle:'measurement:'+id,x:0,y:400,width:250,height:400},
   {kind:'rail',profile:'AS35',x:5,y:450,width:240,height:35},
   {kind:'plate',plateType:'cover',x:0,y:800,width:250,height:400}
  ]});
  p.elements.push({kind:'module',dispoKind:'meter',measurementOwner:id,id:id+'-meter',x,y:0,width:250,height:400});
  p.elements.push({kind:'module',dispoKind:'transformer',measurementOwner:id,id:id+'-ct',x:x+50*f,y:550*f,width:50,height:50});
 }
 const before=structuredClone(p),items=[{kind:'element',id:'a-ct'}];
 moveSelection(p,items,297*f,0,true);
 assert.ok(swapDispoDrop(p,before,items,{preview:true}));
 for(const id of ['a','b']){
  const cabinet=p.elements.find(e=>e.id===id),owner=id==='a'?'b':'a';
  assert.equal(cabinet.dispoStructure.find(s=>s.frameStyle)?.frameStyle,'measurement:'+owner);
  assert.equal(cabinet.dispoStructure.length,4);
  assert.equal(p.elements.find(e=>e.id===owner+'-meter').x,cabinet.x);
  assert.ok(Math.abs(p.elements.find(e=>e.id===owner+'-ct').x-cabinet.x-50*f)<.01);
 }
 // An unassigned module may not be dropped in a gap between the CT components.
 p.elements.push({kind:'module',id:'free',x:650*f,y:650*f,width:36,height:90});
 const old=structuredClone(p),single=[{kind:'element',id:'free'}];
 moveSelection(p,single,-600*f,0,true);
 assert.throws(()=>swapDispoDrop(p,old,single,{preview:true}),/überlappen/);
 assert.deepEqual(p,old);
});

test('manual device templates can swap inside a manually drawn cabinet from the same library',()=>{
 const p=page(),f=1/3.5;
 const raw=(id,catalog,x,width,height)=>({id,x:x*f,y:0,width,height,kind:'template',template:{
  category:'Dispo',source:'Symbole TinLine/184-Aufbauplan '+catalog+'/'+id+'.dwg'
 }});
 p.elements=[raw('cabinet',2,0,500,1000),raw('A',1,10,36,90),raw('B',1,72,36,90)];
 const before=structuredClone(p),items=[{kind:'element',id:'A'}];
 moveSelection(p,items,62*f,0,true);
 assert.equal(swapDispoDrop(p,before,items,{preview:true}),true);
 assert.equal(p.elements[0].x,0);
 assert.ok(Math.abs(p.elements[2].x-10*f)<.01);
 assert.ok(Math.abs(p.elements[1].x-72*f)<.01);
});

test('swapping direct meters across cabinets keeps each plate in its original cabinet',()=>{
 const p=page(),c=p.elements[0],d=structuredClone(c);
 c.width=d.width=250;d.x=300/3.5;d.id='second';
 for(const cabinet of [c,d])cabinet.dispoStructure.length=1;
 p.elements[2].x=d.x;p.elements.push(d);
 const before=structuredClone(p),items=[{kind:'element',id:'m0'}];
 moveSelection(p,items,d.x,0,true);
 assert.ok(swapDispoDrop(p,before,items,{preview:true}));
 assert.equal(p.elements[1].x,d.x);assert.equal(p.elements[2].x,0);
 for(const cabinet of [c,d])assert.equal(cabinet.dispoStructure[0].x,0);
});
