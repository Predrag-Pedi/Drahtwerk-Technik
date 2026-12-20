import {tableExcerpt} from './table-excerpt.mjs';
import {selectWire, wireRows} from './workshop-model.mjs';
import {can, serverMode} from './client.mjs';
import {loadWorkshop} from './workshop-client.mjs';
import {copperAreaLabel, copperDimensions, copperVisible, selectCopper, selectSmissline} from './busbars.mjs';

const byId = id => document.getElementById(id);
const fmt = value => value.toLocaleString('de-CH', {maximumFractionDigits: 6});

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function values(items) {
  const list = document.createElement('dl');
  list.className = 'uniway-values';
  for (const [label, value] of items) {
    const pair = document.createElement('div');
    pair.append(element('dt', label), element('dd', value));
    list.append(pair);
  }
  return list;
}

function showRows(table, rows, cells) {
  for (const row of rows) {
    const tr = table.insertRow();
    tr.translate = false;
    for (const value of cells(row)) tr.insertCell().textContent = value;
  }
  const refresh = tableExcerpt(table);
  return pick => {
    const index = rows.indexOf(pick);
    for (const tr of table.rows) {
      tr.classList.toggle('selected', tr.sectionRowIndex === index);
    }
    refresh();
    if (index < 0) return;
    const wrap = table.closest('.tablewrap');
    if (wrap.scrollHeight <= wrap.clientHeight) return;
    const row = table.rows[index].getBoundingClientRect(), box = wrap.getBoundingClientRect();
    const top = box.top + wrap.querySelector('thead').getBoundingClientRect().height;
    if (row.top < top || row.bottom > box.bottom) wrap.scrollTop += row.top - top;
  };
}

function smissline(rows, result) {
  const units = byId('abbSlots'), type = byId('abbType'), jump = byId('abbJump');
  jump.onclick = () => {
    const row = byId('abbRows').querySelector('.selected');
    row?.scrollIntoView({block: 'center', inline: 'nearest'});
    row?.closest('.tablewrap').focus({preventScroll: true});
  };
  const highlight = showRows(byId('abbRows'), rows, r =>
    [r.slots, r.code100, r.code40, r.e908 || '–', r.e906 || '–', fmt(r.length) + ' mm', fmt(r.rail) + ' mm']);
  function draw() {
    const invalid = !units.validity.valid;
    const row = invalid ? undefined : selectSmissline(rows, units.valueAsNumber);
    highlight(row);
    jump.disabled = !row;
    units.setAttribute('aria-invalid', String(invalid || Boolean(units.value && !row)));
    if (!row) {
      result.textContent = invalid ? 'Bitte eine positive Anzahl Platzeinheiten in Schritten von 0,5 eingeben.' :
        units.value ? 'Keine passende Stromschiene in der Tabelle.' :
        'Platzeinheiten eingeben, um die nächste passende Schiene zu finden.';
      return;
    }
    const selection = element('strong', row['code' + type.value] + ' · ' + type.value + ' A · ' + row.slots + ' PE');
    selection.translate = false;
    const details = [row['order' + type.value], row['ean' + type.value] && 'EAN ' + row['ean' + type.value]];
    result.replaceChildren(selection);
    if (details.some(Boolean)) {
      const references = element('small', details.filter(Boolean).join(' · '));
      references.translate = false;
      result.append(references);
    }
    result.append(values([
      ['ZLS908', row.e908 + ' × 8 PE'], ['ZLS906', row.e906 + ' × 6 PE'],
      ['Länge inkl. Endstücke', fmt(row.length) + ' mm'], ['Schienenlänge', fmt(row.rail) + ' mm'],
    ]));
  }
  units.oninput = type.onchange = draw;
  units.disabled = type.disabled = false;
  draw();
}

function copper(positions, result) {
  const amps = byId('cuAmp'), size = byId('cuSize');
  const rows = positions.filter(copperVisible);
  if (!rows.length) {
    result.textContent = 'In der Firmenvorlage sind alle Kupferschienen ausgeblendet.';
    byId('cuRows').closest('.tablewrap').hidden = true;
    return;
  }
  if (rows.some(row => row.shape === 'round')) {
    document.querySelector('#panel-kupfer .intro').textContent =
      'Die Strombelastbarkeit je Abmessung ist in der Firmenvorlage hinterlegt.';
  }
  for (const row of rows) size.add(new Option(copperDimensions(row), row.id));
  const highlight = showRows(byId('cuRows'), rows, r => [copperDimensions(r), copperAreaLabel(r), fmt(r.amps) + ' A']);
  function draw() {
    const invalid = !amps.validity.valid || amps.valueAsNumber <= 0;
    const row = invalid ? undefined : selectCopper(rows, amps.valueAsNumber, size.value);
    highlight(row);
    amps.setAttribute('aria-invalid', String(invalid));
    result.classList.toggle('cu-insufficient', Boolean(row && amps.valueAsNumber > row.amps));
    if (!row) {
      result.textContent = invalid ? 'Bitte einen positiven Strom eingeben.' :
        amps.value ? 'Keine passende Dimension in der Tabelle vorhanden.' :
        'Strom eingeben oder Schienendimension auswählen.';
      return;
    }
    result.replaceChildren(element('strong', copperDimensions(row) + ' · ' + copperAreaLabel(row) + ' · ' + fmt(row.amps) + ' A'));
    if (amps.valueAsNumber > row.amps) result.append(element('span', 'Die gewählte Schiene liegt unter dem gesuchten Strom.'));
  }
  amps.oninput = size.onchange = draw;
  amps.disabled = size.disabled = false;
  draw();
}

async function mount(tool, prefix, render) {
  if (!can(tool)) return;
  const result = byId(prefix + 'Result');
  try {
    const template = await loadWorkshop(tool, byId(prefix + 'Source'));
    render(template.value.rows, result);
  } catch (error) {
    // loadWorkshop shows the error and retry action. Never substitute standard data on a failed company read.
    result.hidden = true;
    console.error(error);
  }
}

let refreshWire;
function drawWire() {
  const input = byId('litAmp'), type = byId('litType').value, amps = input.valueAsNumber;
  const empty = !input.value && !input.validity.badInput;
  const invalid = !empty && (!Number.isFinite(amps) || amps <= 0);
  const pick = selectWire(type, amps), result = byId('litResult');
  input.setAttribute('aria-invalid', String(invalid));
  if (empty) result.textContent = 'Strom eingeben, um passende Tabellenwerte anzuzeigen.';
  else if (invalid) result.textContent = 'Bitte einen positiven Strom eingeben.';
  else if (!pick) result.textContent = 'Kein eindeutiger passender Tabellenwert vorhanden. Steuerstrom-Angaben separat prüfen.';
  else result.replaceChildren(`Kleinster tabellierter Querschnitt für ${fmt(amps)} A`,
    element('strong', pick[0] + ' mm²'), element('small', pick[type==='normal'?1:2] + ' · nur Tabellenvergleich'));
  byId('litRows').innerHTML = wireRows.map(([area, normal, special], i) =>
    `<tr class="${pick===wireRows[i]?'selected':''}"><td><b>${area} mm²</b></td><td class="${normal?'':'na'}">${normal||'–'}</td><td class="${special?'':'na'}">${special||'–'}</td></tr>`).join('');
  refreshWire();
}
if (can('wires')) {
  refreshWire = tableExcerpt(byId('litRows'));
  byId('litType').onchange = byId('litAmp').oninput = drawWire;
  drawWire();
}

void mount('smissline', 'abb', smissline);
void mount('copper', 'cu', copper);
window.addEventListener('pageshow', event => {
  if (event.persisted && serverMode) location.reload();
});
