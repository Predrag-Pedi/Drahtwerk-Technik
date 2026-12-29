import {confirmMessage as confirm} from '../ui/locale-text.mjs';
import {account, serverMode, localScope} from './client.mjs';
import {loadWorkshop, templateNotice} from './workshop-client.mjs';
import {railQuantity, railRowVisible, railLength, railProfiles, railProfileForDepth, csvCell} from './workshop-model.mjs';
const $ = id => document.getElementById(id);
try {
  const {value, source} = await loadWorkshop('rails'), template = railProfiles(value);
  const storageKey = (serverMode ? localScope() : '') + 'workshop-rails-v3';
  const empty = () => ({width: '', height: '', depth: template.profiles.some(p => p.depth === 165) ? '165' : String(template.profiles[0].depth), qtyByProfile: {}});
  let state = empty();
  try {
    const saved = account?.practice ? null : JSON.parse(localStorage.getItem(storageKey));
    if (saved && typeof saved === 'object') {
      state = {...state, width: saved.width ?? '', height: saved.height ?? '', depth: saved.depth || state.depth, qtyByProfile: saved.qtyByProfile || {}};
      // The old single list is now the 165 mm profile, even if another depth was typed before.
      const legacy = template.profiles.find(p => p.depth === 165);
      if (!saved.qtyByProfile && legacy) state.qtyByProfile[legacy.id] = saved.qty || {};
    } else if (!serverMode) {
      const legacy = JSON.parse(localStorage.getItem('dw_schienen_v2')), profile = template.profiles.find(p => p.depth === 165);
      if (legacy && profile) state = {...state, width: legacy.width || '', height: legacy.height || '', depth: legacy.depth || '165', qtyByProfile: {[profile.id]: Object.fromEntries(profile.rows.map((s, i) => [s.id, legacy.qty?.[i] || '']))}};
    }
  } catch {}
  let profile, specs = [];
  const dimensions = () => ({w: state.width, h: state.height, d: state.depth});
  const quantities = () => profile ? (state.qtyByProfile[profile.id] ||= {}) : {};
  const qty = row => railQuantity(quantities()[row.id]);
  const persist = () => {if(account?.practice)return;try {localStorage.setItem(storageKey, JSON.stringify(state));} catch {}};
  const basis = row => dimensions()[row.dimension];
  const valid = row => Number(basis(row)) > 0 && railLength(row, dimensions()) > 0;
  // Filters change the screen only. Totals, validation, CSV and printing use all rows.
  function filterRows() {
    const term = $('railSearch').value, usedOnly = $('railUsed').checked;
    let visible = 0;
    specs.forEach((row, i) => {
      const input = $('qty' + i);
      const show = document.activeElement === input || railRowVisible(row.label, qty(row), valid(row), term, usedOnly);
      input.closest('tr').classList.toggle('rail-filtered', !show);
      if (show) visible++;
    });
    $('railFilterNote').hidden = !specs.length || visible > 0;
    $('railAll').hidden = !specs.length || visible === specs.length;
  }
  $('railSearch').oninput = $('railUsed').onchange = filterRows;
  function clearFilters() {
    $('railSearch').value = '';
    $('railUsed').checked = false;
  }
  function updateTotals() {
    let totalQ = 0, totalL = 0, active = 0, badQuantity = false, missingDimension = false;
    for (const [i, row] of specs.entries()) {
      const q = qty(row), len = railLength(row, dimensions());
      const input = $('qty' + i);
      input.setAttribute('aria-invalid', String(q === null));
      if (q === null) badQuantity = true;
      if (q && !valid(row)) missingDimension = true;
      if (q) {totalQ += q; active++; if (valid(row)) totalL += len * q;}
      $('sum' + i).textContent = q && valid(row) ? (len * q).toLocaleString('de-CH') : '–';
    }
    const error = badQuantity ? 'Stückzahlen müssen ganze Zahlen ab 0 sein.' :
      missingDimension ? 'Für die gewählten Schienen fehlen gültige Masse. Bitte die Eingaben prüfen.' : '';
    $('railError').textContent = error;
    filterRows();
    $('export').disabled = $('printRails').disabled = !profile || !!error;
    if (error) {
      for (const id of ['totalQty', 'totalLen', 'meters', 'active']) $(id).textContent = '–';
      return;
    }
    $('totalQty').textContent = totalQ.toLocaleString('de-CH'); $('totalLen').textContent = totalL.toLocaleString('de-CH');
    $('meters').textContent = (totalL / 1000).toLocaleString('de-CH', {maximumFractionDigits: 3}) + ' m'; $('active').textContent = active;
  }
  function render() {
    // Width and height edits reuse the existing profile, including large templates.
    if (!profile || profile.depth !== Number(state.depth)) profile = railProfileForDepth(template, state.depth);
    specs = profile?.rows || [];
    $('rows').replaceChildren();
    $('railProfileStatus').textContent = profile ? `Vorlage für ${profile.depth} mm · ${specs.length} ${specs.length===1?'Schiene':'Schienen'}` : state.depth === '' ? 'Bitte eine Verteilungstiefe eingeben.' : `Für ${state.depth} mm ist keine Schienenliste eingerichtet.`;
    if (picker) picker.value = profile ? String(profile.depth) : '';
    for (const button of $('depthChoices').querySelectorAll('button')) button.setAttribute('aria-pressed', String(Number(button.dataset.depth) === profile?.depth));
    if (!profile) {
      const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 4; td.className = 'rails-empty';
      td.textContent = 'Wähle eine eingerichtete Tiefe. Mitarbeitende mit Schreibrecht können weitere Schienenlisten unter «Firmenvorlage bearbeiten» ergänzen.'; tr.append(td); $('rows').append(tr);
    }
    specs.forEach((row, i) => {
      const tr = document.createElement('tr'); tr.className = qty(row) ? 'active' : 'inactive';
      const name = document.createElement('td'); name.className = 'rail-name'; if(source==='standard')name.dataset.uiText='';else name.translate=false; name.textContent = row.label;
      const length = document.createElement('td'); length.className = 'num';
      length.textContent = basis(row) === '' ? '–' : valid(row) ? railLength(row, dimensions()).toLocaleString('de-CH') : 'Ungültig';
      const quantity = document.createElement('td'); quantity.className = 'qty';
      const input = document.createElement('input'); input.id = 'qty' + i;
      input.type = 'text'; input.inputMode = 'numeric'; input.pattern = '[0-9]*';
      input.setAttribute('aria-describedby', 'railError');
      input.value = quantities()[row.id] ?? '';
      input.setAttribute('aria-label', 'Stückzahl ' + row.label);
      input.onblur = () => {
        if ($('railUsed').checked && !qty(row)) requestAnimationFrame(filterRows);
      };
      input.oninput = () => {quantities()[row.id] = input.value; tr.className = qty(row) ? 'active' : 'inactive'; persist(); updateTotals();}; quantity.append(input);
      const sum = document.createElement('td'); sum.className = 'num'; sum.id = 'sum' + i;
      tr.append(name, length, quantity, sum); $('rows').append(tr);
    }); updateTotals();
  }
  const depths = [...template.profiles].sort((a, b) => a.depth - b.depth);
  function chooseDepth(value) {
    state.depth = $('depth').value = String(value);
    clearFilters(); persist(); render();
  }
  const picker = depths.length > 4 ? document.createElement('select') : null;
  if (picker) {
    picker.setAttribute('aria-label', 'Eingerichtete Verteilungstiefen');
    picker.add(new Option('Vorlage wählen', ''));
    picker.options[0].disabled = true;
    for (const p of depths) picker.add(new Option(p.depth + ' mm', String(p.depth)));
    picker.onchange = () => chooseDepth(picker.value);
    $('depthChoices').append(picker);
  } else {
    for (const p of depths) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary';
      button.dataset.depth = p.depth; button.textContent = p.depth + ' mm';
      button.onclick = () => chooseDepth(p.depth); $('depthChoices').append(button);
    }
  }
  for (const key of ['width', 'height', 'depth']) {
    $(key).value = state[key]; $(key).oninput = () => {if (key === 'depth') clearFilters(); state[key] = $(key).value; persist(); render();};
  }
  $('reset').onclick = () => {
    if (!confirm('Masse und Stückzahlen aller Tiefen in dieser persönlichen Berechnung leeren? Die Firmenvorlagen bleiben erhalten.')) return;
    clearFilters(); state = empty(); for (const key of ['width', 'height', 'depth']) $(key).value = state[key]; persist(); render();
  };
  $('export').onclick = () => {
    if ($('export').disabled) return;
    const lines = [['Schienenrechner', source === 'company' ? account.company.name : 'Standard'], ['Breite (mm)', state.width], ['Höhe (mm)', state.height], ['Tiefe / Vorlage (mm)', profile.depth], [], ['Schiene', 'Basis', 'Abzug (mm)', 'Länge (mm)', 'Stück', 'Gesamt (mm)']];
    for (const row of specs) {
      const count = qty(row), len = railLength(row, dimensions()), used = String(quantities()[row.id] ?? '') !== '';
      lines.push([row.label, {w:'Breite',h:'Höhe',d:'Tiefe'}[row.dimension], row.deduction,
        valid(row) ? len : '', used ? count : '', valid(row) ? len * count : '']);
    }
    const csv = '\ufeff' + lines.map(r => r.map(csvCell).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = `Schienenliste-${profile.depth}mm.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  render();
} catch (error) {
  templateNotice('rails', null, error.message);
  $('rows').replaceChildren();
  for (const key of ['width', 'height', 'depth', 'export', 'reset', 'printRails', 'railSearch', 'railUsed']) $(key).disabled = true;
  console.error(error);
}
