export const templateTools = {
  rails: 'Schienenregeln', wireColors: 'Drahtfarben', ew: 'EW-Unterlagen', spacing: 'Aufbauabstände',
  smissline: 'ABB Smissline', copper: 'Kupferschienen',
};

// Templates only contain JSON data. Avoid structuredClone, which is absent on
// older tablets even though their browsers can run the rest of the workshop.
export const cloneTemplate = value => JSON.parse(JSON.stringify(value));
export function templateId() {
  if (typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return 'entry-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// Existing workshop dimensions; quantities belong to the current calculation.
export const standardRails = [
  ['side', 'Seitenprof', 'h', 40], ['middle', 'N5 Mittelabstützung', 'h', 40],
  ['top-rail', 'Schiene Oben', 'w', 40], ['bottom-rail', 'Schiene Unten', 'w', 40],
  ['bottom-profile', 'Prof Unten', 'w', 40], ['din', 'Din', 'w', 15],
  ['n5', 'N5', 'w', 15], ['galip', 'Galip', 'w', 30], ['din-terminals', 'Din Klemmen', 'w', 30],
  ['n5-tube', 'N5 Rohr', 'w', 30], ['zps', 'ZPS', 'w', 35],
  ['din-short', 'Din nicht durchgezogen', 'w', 258], ['n5-short', 'N5 nicht durchgezogen', 'w', 258],
  ['terminals-short', 'Din klemmen nicht durchgezogen', 'w', 268], ['smissline', 'Smissline', 'h', 90],
].map(([id, label, dimension, deduction]) => ({id, label, dimension, deduction}));

// Pre-depth templates belong to 165 mm. Reading them never changes stored data.
export function railProfiles(value = {rows: standardRails}) {
  const normalized = Array.isArray(value?.profiles) ? value : {
    version: 2, profiles: [{id: 'depth-165', depth: 165, rows: value?.rows}],
  };
  if (!normalized.profiles.length || normalized.profiles.some(p =>
    !p || typeof p.id !== 'string' || !Number.isInteger(p.depth) || p.depth <= 0 ||
    !Array.isArray(p.rows) || !p.rows.length || p.rows.some(r => !r || typeof r.id !== 'string' ||
      typeof r.label !== 'string' || !['w','h','d'].includes(r.dimension) || !Number.isFinite(r.deduction))
  )) throw Error('Die Schienenvorlage ist unvollständig oder hat ein unbekanntes Format. Bitte erneut laden.');
  return cloneTemplate(normalized);
}
export function railProfileForDepth(value, depth) {
  const mm = Number(depth);
  return Number.isInteger(mm) && mm > 0 ? railProfiles(value).profiles.find(p => p.depth === mm) ?? null : null;
}

export function parseWireColors(source) {
  const groups = [];
  let current;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      current = {id: 'group-' + groups.length, name: line.slice(1, -1), rows: []};
      groups.push(current);
    } else if (current) {
      const fields = line.split('|').map(s => s.trim());
      if (fields.length < 4) continue;
      const [name, size, wire] = fields, color = fields.slice(3).join('|');
      current.rows.push({id: current.id + '-row-' + current.rows.length, name, size, wire, color});
    }
  }
  return {groups};
}

export function standardDocuments(tool, manifest) {
  return {folders: manifest.folders.map((folder, i) => ({
    id: 'folder-' + i, name: folder.name, info: folder.info || '',
    [tool === 'ew' ? 'files' : 'images']: (tool === 'ew' ? folder.files : folder.images).map((file, j) => {
      const path = typeof file === 'string' ? file : file.path;
      return {id: 'document-' + i + '-' + j, name: typeof file === 'string' ? path.split('/').pop() : file.name, path};
    }),
  }))};
}

// Empty rows are unused. Never round a fractional quantity into a different order.
export function railQuantity(raw) {
  if (raw == null || raw === '') return 0;
  if (!/^[0-9]+$/.test(String(raw))) return null;
  const count = Number(raw);
  return Number.isSafeInteger(count) ? count : null;
}
// Invalid quantities and missing dimensions must remain correctable under any filter.
export function railRowVisible(label, count, validDimensions, term, usedOnly) {
  if (count === null || (count > 0 && !validDimensions)) return true;
  return (!usedOnly || count > 0) && label.toLowerCase().includes(term.trim().toLowerCase());
}

export const railLength = (row, dimensions) => Math.max(0, (Number(dimensions[row.dimension]) || 0) - row.deduction);
export const csvCell = value => '"' + String(value).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""') + '"';

// Cross-section, normal wire label, short-circuit-proof label, normal ampacity.
export const wireRows = [
  ['0.75','bis Steuersicherung 8A',null,null],
  ['1.0','Ab Steuersicherung 8A',null,null],
  ['1.5','Ab Steuersicherung 10A',null,null],
  ['1.5','13 A',null,13],
  ['2.5','16 A','30 A',16],
  ['4','20 A','41 A',20],
  ['6','25 A','53 A',25],
  ['10','32 / 40 A','63 A',40],
  ['16','63 A','100 A',63],
  ['25','80 A','125 A',80],
  ['35','100 A','160 A',100],
  ['50','125 A','200 A',125],
  ['70','160 A','250 A',160],
  ['95','200 A','300 A',200],
  ['120','250 A','350 A',250],
  ['150','280 A','400 A',280],
  ['185','315 A','450 A',315],
  ['240',null,'540 A',null],
  ['300',null,'630 A',null],
];
export function selectWire(type, amps) {
  if (!Number.isFinite(amps) || amps <= 0) return null;
  if (type === 'normal') return wireRows.find(row => row[3] !== null && row[3] >= amps) ?? null;
  if (type === 'short') return wireRows.find(row => row[2] && Number.parseInt(row[2], 10) >= amps) ?? null;
  return null;
}
