import {api,account,can} from './client.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

export const signingPath='/company/orders/signing';
export const canSign=()=>Boolean(account?.company&&!account.support&&can('orders',true));

async function prepare(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024)
  throw Error('Bitte PNG, JPEG oder WebP bis 5 MB wählen.');
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('Ungültige Bilddatei.');});
 try{
  const scale=Math.min(1,960/bitmap.width,480/bitmap.height);
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const src=canvas.toDataURL('image/png');
  if(src.length>700000)throw Error('Das Bild ist zu gross. Bitte enger zuschneiden.');
  return src;
 }finally{bitmap.close();}
}

export function mountProofImage(parent,kind){
 if(!canSign())return;
 const stamp=kind==='stamp',path=signingPath+'/'+kind;
 const card=document.createElement('section');
 card.className='card proof-template';card.dataset.uiText='';
 card.innerHTML=`<h2>${stamp?'Firmenstempel':'Meine Unterschrift'}</h2>
  <p class="muted">${stamp?'Beim Unterschreiben eines Anlagennachweises wird der Firmenstempel automatisch ergänzt.':'Nur du kannst diese Vorlage zum Unterschreiben deiner Anlagennachweise verwenden. Das Bild ist keine qualifizierte elektronische Signatur.'}</p>
  <img hidden alt="${stamp?'Firmenstempel':'Meine Unterschrift'}">
  <label>Bild auswählen<input type="file" accept="image/png,image/jpeg,image/webp" disabled></label>
  <p class="muted small">PNG, JPEG oder WebP bis 5 MB. Für den Druck das Bild eng zuschneiden und einen weissen oder transparenten Hintergrund verwenden.</p>
  <div><button class="primary" type="button" disabled>${stamp?'Stempel speichern':'Unterschrift speichern'}</button>
   <button type="button" hidden>Entfernen</button></div>
  <p role="status"></p>`;
 parent.append(card);
 const file=card.querySelector('input'),img=card.querySelector('img'),out=card.querySelector('[role=status]');
 const [save,remove]=card.querySelectorAll('button');
 let current,pending;
 function refresh(message='',error=false){
  const src=pending||current?.image;
  if(src)img.src=src;else img.removeAttribute('src');
  img.hidden=!src;
  file.disabled=!current;save.disabled=!pending;
  remove.hidden=!current?.image;remove.disabled=Boolean(pending);
  out.textContent=message;out.classList.toggle('error',error);
 }
 async function update(removeImage){
  if(removeImage&&!confirmMessage('Vorlage entfernen? Bereits unterschriebene Unterlagen behalten ihr bisheriges Bild.'))return;
  file.disabled=save.disabled=remove.disabled=true;
  try{
   current=await api(path,{method:'PUT',body:{id:current.id,image:removeImage?null:pending}});
   pending=null;file.value='';
   refresh(removeImage?'Vorlage entfernt.':'Vorlage gespeichert.');
  }catch(e){refresh(e.message,true);}
 }
 save.onclick=()=>update(false);remove.onclick=()=>update(true);
 file.onchange=async()=>{
  const chosen=file.files[0];pending=null;
  if(!chosen)return refresh();
  file.disabled=save.disabled=remove.disabled=true;
  try{pending=await prepare(chosen);refresh('Vorschau vor dem Speichern prüfen.');}
  catch(e){file.value='';refresh(e.message,true);}
 };
 api(path).then(data=>{current=data;refresh();}).catch(e=>refresh(e.message,true));
}
