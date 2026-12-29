export function workspace({onClose=()=>{}}={}){
 const ids=['offerDrawer','plantDrawer','partDrawer','catalogDrawer','productDrawer','articleDrawer'];
 const dialogs=ids.map(id=>document.getElementById(id));
 function closeFrom(index){for(let i=dialogs.length-1;i>=index;i--)if(dialogs[i].open)dialogs[i].close();onClose();}
 function open(id,trail=''){const index=ids.indexOf(id),d=dialogs[index];closeFrom(index+1);document.getElementById(id+'Trail').textContent=trail;if(!d.open)d.showModal();}
 for(let i=0;i<dialogs.length;i++){const d=dialogs[i];d.querySelector('.close-drawer').onclick=()=>closeFrom(i);d.addEventListener('cancel',e=>{e.preventDefault();closeFrom(i);});const status=document.createElement('p');status.className='drawer-notice';status.setAttribute('role','status');d.querySelector('.drawer-head').after(status);}
 function tab(id){for(const b of document.querySelectorAll('[data-tab]')){b.classList.toggle('selected',b.dataset.tab===id);b.setAttribute('aria-pressed',String(b.dataset.tab===id));document.getElementById(b.dataset.tab).hidden=b.dataset.tab!==id;}}
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
 function notify(text,failed=false){
  const top=[...dialogs].reverse().find(d=>d.open);
  const visible=top?.querySelector('.drawer-notice')||document.getElementById('notice');
  for(const target of [document.getElementById('notice'),...dialogs.map(d=>d.querySelector('.drawer-notice'))]){
   const error=target===visible&&failed;
   target.classList.toggle('sb-save-error',error);
   target.setAttribute('role',error?'alert':'status');
   target.textContent=target===visible?text:'';
   if(error&&document.getElementById('saved').classList.contains('sb-save-error')){
    const recover=document.createElement('button');
    recover.type='button';recover.textContent='Entwurf sichern';
    recover.onclick=()=>document.getElementById('backup').click();
    target.append(recover);
   }
  }
 }
 return {open,close:id=>closeFrom(ids.indexOf(id)),tab,notify,isOpen:id=>document.getElementById(id).open};
}
