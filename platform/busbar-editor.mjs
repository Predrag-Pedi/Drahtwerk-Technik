import {busbarTable, copperAreaLabel, copperDimensions, copperVisible} from './busbars.mjs';
import {templateId} from './workshop-model.mjs';

export function newBusbar(tool) {
  const id = templateId();
  return tool === 'smissline'
    ? {id, slots: null, e908: 0, e906: 0, length: null, rail: null, code100: '', code40: ''}
    : {id, shape: 'rectangular', width: null, thickness: null, diameter: null, amps: null, visible: true};
}

function summary(tool, row) {
  const fmt = value => value == null ? '–' : value.toLocaleString('de-CH', {maximumFractionDigits: 6});
  return tool === 'smissline'
    ? [fmt(row.slots) + ' PE', fmt(row.e908) + ' × ZLS908', fmt(row.e906) + ' × ZLS906']
    : [copperDimensions(row), copperAreaLabel(row), fmt(row.amps) + ' A'];
}

export function busbarEditor(tool, rows, editable, esc, btn) {
  const abb = tool === 'smissline';
  const positions = rows.map((row, index) => {
    const field = (key, label, type = 'number') => {
      const attr = type === 'number'
        ? (['slots', 'e908', 'e906'].includes(key) ? 'min="0" step="1"' : 'min="0.001" max="10000" step="0.001"')
        : 'maxlength="80"';
      return `<label>${label}<input data-ws-path="rows.${index}.${key}" type="${type}" ${attr} value="${esc(row[key])}"></label>`;
    };
    const article = type => `<fieldset><legend>${type} A</legend>
      ${field('code' + type, 'Typ', 'text')}${field('order' + type, 'Bestellnummer', 'text')}${field('ean' + type, 'EAN', 'text')}
    </fieldset>`;
    const round = row.shape === 'round';
    const fields = abb ? `<div class="ws-measures">
      ${field('slots', 'Platzeinheiten')}${field('e908', 'ZLS908 × 8 PE')}${field('e906', 'ZLS906 × 6 PE')}
      ${field('length', 'Länge inkl. Endstücke (mm)')}${field('rail', 'Schienenlänge (mm)')}
    </div>${article('100')}${article('40')}` : `<div class="ws-measures">
      <label>Abmessung<select data-ws-path="rows.${index}.shape">
        <option value="rectangular" ${round ? '' : 'selected'}>Rechteckig</option>
        <option value="round" ${round ? 'selected' : ''}>Rund</option>
      </select></label>
      <div data-ws-shape="rectangular" ${round ? 'hidden' : ''}>
        ${field('width', 'Breite (mm)')}${field('thickness', 'Dicke (mm)')}
      </div>
      <div data-ws-shape="round" ${round ? '' : 'hidden'}>
        ${field('diameter', 'Durchmesser (mm)')}
      </div>
      ${field('amps', 'Strombelastbarkeit (A)')}
    </div>`;
    const [size, ...values] = summary(tool, row);
    const position = `<details class="ws-position"><summary>
      <span id="ws-size-${index}" translate="no">${size}</span>
      ${values.map(text => `<span translate="no">${text}</span>`).join('')}
      <span data-ui-text>${editable ? 'Bearbeiten' : 'Anzeigen'}</span>
    </summary><div class="ws-position-body">
      <p role="alert" class="ws-message ws-error"></p>${fields}
      ${editable ? btn('Position entfernen', 'position-remove', index) : ''}
    </div></details>`;
    if (abb) return position;
    return `<div class="ws-copper-row">
      <label class="ws-visibility"><input type="checkbox" data-ws-visible="${index}"
        aria-describedby="ws-size-${index}" ${copperVisible(row) ? 'checked' : ''}>Sichtbar</label>
      ${position}
    </div>`;
  });
  return `<div class="ws-table-heading">
    ${abb ? '' : '<label class="ws-visibility"><input type="checkbox" data-ws-all-visible>Alle sichtbar</label>'}
    <a data-ui-text href="technik.html#${abb ? 'abb' : 'kupfer'}">Zur Tabelle</a>
    ${editable ? btn('Position hinzufügen', 'position-add') : ''}
  </div><div class="ws-positions">${positions.join('')}</div>`;
}

export function syncCopperVisibility(root, rows) {
  const all = root.querySelector('[data-ws-all-visible]');
  const count = rows.filter(copperVisible).length;
  all.checked = count === rows.length;
  all.indeterminate = count > 0 && count < rows.length;
}

export function updatePosition(input, tool, draft) {
  const position = input.closest('.ws-position');
  const row = draft.rows[Number(input.dataset.wsPath.split('.')[1])];
  if (input.dataset.wsPath.endsWith('.shape')) {
    for (const fields of position.querySelectorAll('[data-ws-shape]')) {
      fields.hidden = fields.dataset.wsShape !== row.shape;
    }
  }
  position.querySelector('[role=alert]').textContent = '';
  const fields = position.querySelectorAll('summary span');
  summary(tool, row).forEach((text, index) => { fields[index].textContent = text; });
}

export function checkPositions(root, tool, draft) {
  try {
    busbarTable(tool, draft);
    return true;
  } catch (error) {
    const position = root.querySelectorAll('.ws-position')[error.rowIndex];
    if (!position) {
      root.querySelector('[data-ws-message]').textContent = error.message;
      return false;
    }
    position.open = true;
    const alert = position.querySelector('[role=alert]');
    alert.textContent = error.message;
    alert.scrollIntoView({block: 'center'});
    return false;
  }
}
