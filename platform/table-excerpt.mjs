// Show the selected technical value in context, with access to the complete table.
export function tableExcerpt(body) {
  const wrap = body.closest('.tablewrap');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'table-expand';
  toggle.setAttribute('aria-controls',body.id);
  wrap.after(toggle);
  let expanded = false;
  function refresh() {
    const rows = [...body.rows];
    const index = rows.findIndex(row=>row.classList.contains('selected'));
    const start = Math.max(0,Math.min(index-2,rows.length-5));
    for (const [i,row] of rows.entries()) {
      row.classList.toggle('outside-excerpt',!expanded && (i<start || i>=start+5));
    }
    toggle.hidden = rows.length<=5;
    toggle.setAttribute('aria-expanded',String(expanded));
    toggle.textContent = expanded ? 'Auszug zeigen' : 'Ganze Tabelle anzeigen';
    if (!expanded) wrap.scrollTop = 0;
  }
  toggle.onclick = ()=>{
    expanded = !expanded;
    refresh();
    const row = body.querySelector('.selected');
    if (expanded && row) wrap.scrollTop = Math.max(0,row.offsetTop - wrap.clientHeight/2);
    if (expanded) wrap.scrollIntoView({block:'nearest'});
  };
  return refresh;
}
