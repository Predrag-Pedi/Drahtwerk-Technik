// JSON is also the format used by the server. Keep an independent baseline
// for each editor and advance it only after an acknowledged save.
export function offerEdits(before,after){
 const index=new Map(before.map(row=>[row.id,row])),changes=[];
 for(const row of after){
  const previous=index.get(row.id)??null;
  if(JSON.stringify(row)!==JSON.stringify(previous))changes.push({id:row.id,before:previous,after:row});
  index.delete(row.id);
 }
 for(const [id,row] of index)changes.push({id,before:row,after:null});
 return changes;
}

// Offers load independently of the article catalogue. A failed/incomplete read
// must never be treated as an empty collection that can overwrite saved work.
export function offerCollection({read, write, patch}) {
  let saved = [], epoch = 0, failed=false, documents = [], ready = false, loading, queue = Promise.resolve(), pending = 0;
  const requireReady = () => {
    if (!ready) throw Error('Die Offerten sind noch nicht geladen. Bitte zuerst erneut laden.');
  };
  return {
    get documents() { return documents; },
    get ready() { return ready; },
    whenSaved() { return queue; },
    get pending() { return pending; },
    async load() {
      if (ready) return documents;
      if (loading) return loading;
      loading = (async () => {
        const value = await read();
        const next = value === undefined ? [] : value;
        if (!Array.isArray(next) || next.some(d => !d || typeof d.id !== 'string' || !Array.isArray(d.plants) || !d.plants.length || d.plants.some(p => !p || !Array.isArray(p.parts) || !p.parts.length || p.parts.some(s => !s || !Array.isArray(s.items))))) {
          throw Error('Die gespeicherten Offerten konnten nicht vollständig gelesen werden. Bestehende Daten bleiben erhalten.');
        }
        documents = next;
        saved = structuredClone(next);
        ready = true;
        return documents;
      })();
      try { return await loading; } finally { loading = undefined; }
    },
    async refresh(allowed = ()=>true) {
      if(!ready||pending||failed||!allowed())return false;
      const start=epoch;
      const latest=(await read())??[];
      if(!Array.isArray(latest)||pending||failed||epoch!==start||!allowed())return false;
      if(JSON.stringify(saved)===JSON.stringify(latest))return true;
      documents=latest;
      saved=structuredClone(latest);
      epoch++;
      return true;
    },
    get failed(){return failed;},
    add(document) {
      requireReady();
      if (documents.some(d => d.id === document.id)) throw Error('Diese Offerte ist bereits vorhanden.');
      documents.push(document);
    },
    remove(id) {
      requireReady();
      documents = documents.filter(d => d.id !== id);
    },
    save() {
      requireReady();
      const snapshot = structuredClone(documents);
      epoch++; pending++;
      const saving = queue.catch(() => {}).then(async()=>{
        try{
          if(patch){
            const changes=offerEdits(saved,snapshot);
            if(changes.length)await patch(changes);
          }else await write(snapshot);
          saved=snapshot;
          failed=false;
        }catch(e){failed=true;throw e;}
      });
      queue = saving;
      return saving.finally(() => { pending--; });
    }
  };
}
