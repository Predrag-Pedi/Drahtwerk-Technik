export function printPages(pages,name){
 // A separate printable document keeps order prices, notes and the editor off the paper.
 const frame=document.createElement('iframe');
 frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;right:0;border:0;opacity:0;pointer-events:none';
 frame.setAttribute('aria-hidden','true');document.body.append(frame);
 const doc=frame.contentDocument,win=frame.contentWindow;
 doc.title=name;
 const style=doc.createElement('style');
 style.textContent='@page{size:A4;margin:0}body{margin:0}canvas{display:block;width:210mm;height:296.8mm;break-inside:avoid}canvas+canvas{break-before:page}';
 doc.head.append(style);
 doc.body.append(...pages);
 const dispose=()=>setTimeout(()=>frame.remove(),1000);
 win.addEventListener('afterprint',dispose,{once:true});
 setTimeout(dispose,120000);
 win.focus();win.print();
}

export async function printImages(pages,name){
   const sheets=[];
   for(const src of pages){
    const img=new Image();img.src=src;await img.decode();
    const sheet=document.createElement('canvas');sheet.width=img.width;sheet.height=img.height;
    sheet.getContext('2d').drawImage(img,0,0);sheets.push(sheet);
   }
   return printPages(sheets,name);
}
