import test from 'node:test';
import assert from 'node:assert/strict';
import {removePaper} from '../platform/proof-scan.mjs';

function scan(colour,width=300,height=160){
 const data=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(colour(x,y),4*(y*width+x));
 const at=(x,y)=>Array.from(data.slice(4*(y*width+x),4*(y*width+x+1)));
 return {width,height,data,at};
}

test('Paper removal preserves thin pencil strokes and blue ink on a shaded scan',()=>{
 const paper=scan((x,y)=>{
  const v=215+Math.floor(x/9)+(x+y)%3;
  if(x>=60&&x<240&&y===78)return [11,48,158,255];
  if(x>=60&&x<240&&y===79)return [v-18,v-18,v-18,255];
  return [v,v,v-2,255];
 });
 const box=removePaper(paper);
 assert.ok(box.x>=50&&box.x<60&&box.y>=68&&box.y<78);
 assert.ok(box.x+box.width>240&&box.width<210&&box.height<25);
 for(const x of [0,60,150,245,299])assert.equal(paper.at(x,15)[3],0);
 assert.deepEqual(paper.at(200,78),[11,48,158,255]);
 const [r,,,a]=paper.at(200,79);
 assert.ok(a>0&&a<255);
 assert.ok(Math.abs(255-(255-r)*a/255-(215+Math.floor(200/9)-18))<3);
});

test('A red stamp keeps its colour and becomes transparent inside the frame as well as outside',()=>{
 const paper=scan((x,y)=>x>=60&&x<=220&&y>=30&&y<=90&&(x===60||x===220||y===30||y===90)?
  [201,37,30,255]:[255,255,255,255]);
 const box=removePaper(paper);
 assert.deepEqual(box,{x:56,y:26,width:169,height:69});
 assert.deepEqual(paper.at(110,30),[201,37,30,255]);
 assert.equal(paper.at(100,48)[3],0);assert.equal(paper.at(0,0)[3],0);
});

test('Already transparent ink and ambiguous backgrounds are left unmodified',()=>{
 for(const back of [[255,255,255,0],[225,245,255,255],[42,39,38,255]]){
  const pixels=scan((x,y)=>y===50&&x>5?[0,20,10,255]:back);
  const before=pixels.data.slice();
  assert.equal(removePaper(pixels),null);
  assert.deepEqual(pixels.data,before);
 }
 const photo=scan((x,y)=>x<30||x>=270||y<16||y>=144?[30,30,30,255]:[250,250,250,255]);
 assert.equal(removePaper(photo),null);
});

test('Edge strokes are bounded by the original image and empty paper is rejected',()=>{
 const page=scan((x,y)=>x===0||y===159?[13,13,13,255]:[255,255,255,255]);
 assert.deepEqual(removePaper(page),{x:0,y:0,width:300,height:160});
 assert.throws(()=>removePaper(scan(()=>[253,254,255,255])),/deutlicheres Bild/);
});
