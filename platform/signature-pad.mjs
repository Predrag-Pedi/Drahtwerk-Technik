// Normalised vector strokes survive resizing and remain crisp in the PDF/print output.
export function makeSignature(canvas,isBusy=()=>false){let paths=[],active=null,pointer=null;const ctx=canvas.getContext('2d');
 function draw(){const box=canvas.getBoundingClientRect(),ratio=devicePixelRatio||1;canvas.width=Math.round(box.width*ratio);canvas.height=Math.round(box.height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#122b40';for(const path of paths){ctx.beginPath();path.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p[0]*box.width,p[1]*box.height));ctx.stroke();}}
 const point=e=>{const b=canvas.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))];};
 canvas.onpointerdown=e=>{if(pointer!==null||isBusy()||e.button!==0)return;e.preventDefault();pointer=e.pointerId;active=[point(e)];paths.push(active);canvas.setPointerCapture(pointer);draw();};
 canvas.onpointermove=e=>{if(e.pointerId!==pointer||!active)return;e.preventDefault();if(paths.reduce((n,p)=>n+p.length,0)<15000){active.push(point(e));draw();}};
 const end=e=>{if(e.pointerId===pointer){active=null;pointer=null;}};canvas.onpointerup=end;canvas.onpointercancel=end;canvas.onlostpointercapture=end;
 const observer=new ResizeObserver(draw);observer.observe(canvas);draw();return {get paths(){return structuredClone(paths);},get aspectRatio(){const b=canvas.getBoundingClientRect();return b.width/b.height;},clear(){paths=[];draw();},undo(){paths.pop();draw();},dispose(){observer.disconnect();canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=null;}};
}
