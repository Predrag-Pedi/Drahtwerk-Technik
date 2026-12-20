import {api,canTool,serverMode} from './client.mjs';
import {initialFavourites,tools} from './tools.mjs';

const localKey = 'schaltbase.favourites';
export async function loadWorkspace({starsOnly=false}={}) {
  let favourites, recent = [];
  if (serverMode) {
    ({favourites,recent} = await api('/company/workspace'+(starsOnly?'?view=favourites':''),{timeoutMs:8000}));
  } else {
    try { favourites = JSON.parse(localStorage.getItem(localKey)); } catch {}
  }
  const allowed = k => Object.prototype.hasOwnProperty.call(tools,k) && canTool(k);
  return {favourites:Array.isArray(favourites) ? favourites.filter(allowed) : initialFavourites(allowed),recent};
}
export async function saveFavourites(favourites) {
  if (serverMode) await api('/company/workspace',{method:'PUT',body:{favourites},timeoutMs:8000});
  else localStorage.setItem(localKey,JSON.stringify(favourites));
}
