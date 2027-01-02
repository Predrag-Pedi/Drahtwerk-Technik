// A live VSAS snapshot supersedes the previous VSAS CSV, including withdrawn
// items. Never write the snapshot back into the company's manual catalogue.
export function combinedCatalog(imported,own,live){
  if(!live.length)return [...imported,...own];
  return [...live,...imported.filter(item=>item.source!=='vsas'),...own];
}

export async function readVSAS(api,previous){
  const base='/company/catalog/vsas';
  for(let attempt=0;attempt<2;attempt++){
    const state=await api(base,{timeoutMs:15000});
    if(!state.connected||!state.snapshot)return {state,items:[]};
    if(previous?.state.snapshot===state.snapshot)return {state,items:previous.items};
    const items=[];
    try{
      for(let i=0;i<state.chunks;i++){
        const page=await api(base+'/'+state.snapshot+'/'+i,{timeoutMs:30000});
        for(const item of page)items.push(item);
      }
      if(items.length!==state.count||!items.length)throw Error('Der Katalog ist unvollständig. Bitte neu laden.');
      return {state,items};
    }catch(e){if(e.status!==409||attempt)throw e;}
  }
}

export function watchVSAS({api,drawer,summary,onChange}){
  let previous,loading=false,timer;
  function display(state){
    summary.hidden=!state.connected;
    if(summary.hidden)return;
    const label=document.createElement('strong'),detail=document.createElement('span');
    label.textContent='VSAS · API';
    const stamp=state.updated?new Date(state.updated).toLocaleString('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'}):'';
    const time=document.createElement('time');
    time.translate=false;
    time.textContent=stamp;
    summary.dataset.warning=String(state.stale);
    detail.textContent=state.busy?'Artikel werden abgerufen …':state.stale?
      (stamp?'Aktualisierung ausstehend. Letzter Stand':'VSAS-Katalog momentan nicht verfügbar.'):
      stamp?'Automatisch aktualisiert':'Artikel werden abgerufen …';
    summary.replaceChildren(label,detail,time);
  }
  async function refresh(){
    if(loading)return;
    clearTimeout(timer);
    if(document.hidden){timer=setTimeout(refresh,300000);return;}
    loading=true;
    try{
      const result=await readVSAS(api,previous);
      const changed=result.state.snapshot!==(previous?.state.snapshot??null);
      if(changed)onChange(result.items);
      previous=result;
      display(result.state);
    }catch(e){
      if(previous?.state.connected){
        if([401,403,409].includes(e.status)){previous=null;onChange([]);}
        display({...previous?.state,busy:false,stale:true,connected:true});
      }else if(![401,403,404].includes(e.status))display({connected:true,stale:true});
    }finally{
      loading=false;
      timer=setTimeout(refresh,previous?.state.busy?10000:300000);
    }
  }
  drawer.addEventListener('toggle',()=>{if(drawer.open)refresh();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  refresh();
}
