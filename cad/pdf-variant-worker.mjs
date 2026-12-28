// Large, tightly constrained cabinets can take several seconds to rule out.
// Keep the comparison responsive and stop the search when the dialog closes.
import {cachedDispoBuild,calculateDispoVariant} from './dispo-variants.mjs?v=20261222';

const build=cachedDispoBuild(path=>fetch('/'+path,{credentials:'same-origin'}));
let doc,page;
self.onmessage=async({data})=>{
 if(data.doc){doc=data.doc;page=data.page;}
 const result=await calculateDispoVariant(doc,page,data.variant,build);
 self.postMessage(result);
};
