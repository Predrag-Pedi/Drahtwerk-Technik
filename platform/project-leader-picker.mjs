import {account,api} from './client.mjs';
import {numberTitles} from './number-format.mjs';

export function leaderText(leader){
 return [leader.name,[leader.costCenter,leader.leaderNumber].filter(Boolean).join(' / ')].join(' · ');
}

// No number is reserved until the user confirms the selection.
export async function pickLeader(kind,source){
 const state=await api('/company/numbering/'+kind,{timeoutMs:15000});
 if(!state.choose&&!state.leaders.length)return {enabled:state.enabled};
 if(!state.leaders.length)throw Error('Kein passender Projektleiter. Bitte die Nummern unter «Mitarbeitende» prüfen.');
 const dialog=document.createElement('dialog');
 dialog.className='sb-leader-picker';
 dialog.setAttribute('aria-labelledby','leaderPickerTitle');
 dialog.dataset.uiText='';
 dialog.innerHTML='<form method="dialog"><h2 id="leaderPickerTitle">Projektleiter wählen</h2>'+
  '<p><span></span> · <span>Kostenstelle und Projektleiternummer</span></p>'+
  '<label>Projektleiter<select name="leaderId" required><option value="">Bitte auswählen …</option></select></label>'+
  '<p class="leader-selected" translate="no" aria-live="polite"></p>'+
  '<div class="leader-actions"><button type="button">Abbrechen</button><button type="submit" value="ok">Übernehmen</button></div></form>';
 dialog.querySelector('p span').textContent=numberTitles[kind];
 const select=dialog.querySelector('select');
 if(!state.choose){
  select.required=false;
  select.options[0].textContent='Ohne Zuordnung';
 }
 const original=source&&state.leaders.find(l=>l.id===source.id);
 if(source){
  const info=document.createElement('p');
  info.textContent='Projektleitung der Offerte · '+leaderText(source);
  info.translate=false;
  select.closest('label').before(info);
  if(original){
   const use=document.createElement('button');
   use.type='button';use.textContent='Aus Offerte übernehmen';
   use.onclick=()=>{select.value=original.id;showSelected();};
   info.after(use);
  }
 }
 for(const leader of state.leaders){
  const opt=new Option(leaderText(leader),leader.id,false,leader.id===(state.leaders.some(l=>l.id===account.user.id)?account.user.id:original?.id));
  opt.translate=false;
  select.add(opt);
 }
 const showSelected=()=>{
  const leader=state.leaders.find(l=>l.id===select.value);
  dialog.querySelector('.leader-selected').textContent=leader?[leader.costCenter,leader.leaderNumber].filter(Boolean).join(' · '):'';
 };
 select.onchange=showSelected;
 showSelected();
 dialog.querySelector('.leader-actions [type=button]').onclick=()=>dialog.close();
 document.body.append(dialog);
 return new Promise(resolve=>{
  dialog.onclose=()=>{
   const result=dialog.returnValue==='ok'?{enabled:true,leaderId:select.value}:null;
   dialog.remove();resolve(result);
  };
  dialog.showModal();
 });
}
