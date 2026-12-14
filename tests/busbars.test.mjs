import test from 'node:test';
import assert from 'node:assert/strict';
import {
  busbarTable, copperArea, copperAreaLabel, copperDimensions, selectCopper, selectSmissline, standardBusbars,
} from '../platform/busbars.mjs';

test('ABB SMISSLINE TP 1.1/36 preserves all base combinations and measured lengths', () => {
  const {rows} = busbarTable('smissline', standardBusbars('smissline'));
  assert.equal(rows.length, 51);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.slots, i < 2 ? 6 + 2 * i : 8 + 2 * i);
    assert.equal(row.slots, row.e908 * 8 + row.e906 * 6);
    assert.equal(row.code100, 'ZLS201E' + row.slots);
    assert.equal(row.code40, 'ZLS203E' + row.slots);
    assert.ok(row.e906 <= 3);
    if (i) assert.ok(row.length > rows[i - 1].length && row.rail > rows[i - 1].rail);
  }
  for (const [units, expected] of [
    [6, [0, 1, 148, 103]], [8, [1, 0, 186, 139]], [14, [1, 1, 292, 247]],
    [18, [0, 3, 364, 319]], [22, [2, 1, 437, 391]], [26, [1, 3, 509, 463]],
    [52, [5, 2, 977, 932]], [100, [11, 2, 1843, 1796]], [106, [11, 3, 1951, 1904]],
    [108, [12, 2, 1987, 1940]],
  ]) {
    const row = selectSmissline(rows, units);
    assert.deepEqual([row.e908, row.e906, row.length, row.rail], expected);
  }
  const special = selectSmissline(rows, 23.5);
  assert.equal(special.order100, '2CCF800666R0001');
  assert.equal(special.ean40, '7612270017607');
  assert.equal(selectSmissline(rows, 10).slots, 12);
  for (const units of [0, -2, NaN, 108.5]) assert.equal(selectSmissline(rows, units), undefined);
});

test('company rows are validated and ordered before lookup without changing the source', () => {
  const {rows} = standardBusbars('smissline');
  const eighteen = rows.find(r => r.slots === 18);
  for (const invalid of [{e908: 2, e906: 1}, {e908: 3, e906: -1}, {e908: 1.5, e906: 1},
    {length: 319}, {rail: 0}, {code100: 'ZLS203E18'}, {code40: ''}, {ean100: '7612270016359'}]) {
    assert.throws(() => busbarTable('smissline', {rows: [{...eighteen, ...invalid}]}));
  }
  assert.throws(() => busbarTable('smissline', {rows: [eighteen, {...eighteen, id: 'second'}]}));
  const updated = busbarTable('smissline', {rows: [rows[6], {...eighteen, rail: 318.5}]});
  assert.equal(selectSmissline(updated.rows, 17).rail, 318.5);
  assert.equal(selectSmissline(rows, 17).rail, 319);
});

test('copper lookup respects dimensions, minimum area and company current ratings', () => {
  const {rows} = standardBusbars('copper');
  assert.equal(rows.length, 26);
  const selected = selectCopper(rows, 400);
  assert.deepEqual([selected.width, selected.thickness, selected.amps], [20, 10, 427]);
  assert.equal(selectCopper(rows, NaN, selected.id), selected);
  assert.equal(selectCopper(rows, 2691), undefined);
  const changed = busbarTable('copper', {rows: [{...selected, amps: 390}, {id: 'extra', width: 35, thickness: 6.5, amps: 401}]});
  assert.equal(selectCopper(changed.rows, 400).id, 'extra');
  for (const invalid of [{width: 0}, {thickness: null}, {amps: -1}, {amps: '400'}]) {
    assert.throws(() => busbarTable('copper', {rows: [{...selected, ...invalid}]}));
  }
  assert.throws(() => busbarTable('copper', {rows: [selected, {...selected, id: 'duplicate'}]}));
  assert.throws(() => busbarTable('copper', {rows: []}));
});

test('copper visibility preserves legacy positions and excludes hidden sizes from both searches', () => {
  const legacy = {id: 'legacy', width: 40, thickness: 5, amps: 482};
  const hidden = {id: 'hidden', width: 20, thickness: 10, amps: 427, visible: false};
  const {rows} = busbarTable('copper', {rows: [legacy, hidden]});
  assert.ok(standardBusbars('copper').rows.every(row => row.visible));
  assert.equal(rows.length, 2);
  assert.equal(rows[1].visible, true);
  assert.equal(selectCopper(rows, 400).id, legacy.id);
  assert.equal(selectCopper(rows, NaN, hidden.id), undefined);
  rows[1].visible = false;
  assert.equal(selectCopper(rows, 400), undefined);
  rows[0].visible = true;
  assert.equal(selectCopper(rows, 400).id, hidden.id);
  for (const visible of ['false', 0, null]) {
    assert.throws(() => busbarTable('copper', {rows: [{...legacy, visible}]}));
  }
});

test('round copper uses its diameter for display and area, and its stored current rating for lookup', () => {
  const legacy = {id: 'flat', width: 10, thickness: 10, amps: 150};
  const round = {id: 'round', shape: 'round', diameter: 10, amps: 120};
  const small = {...round, id: 'small', diameter: 8.5, visible: false};
  const {rows} = busbarTable('copper', {rows: [round, legacy, small]});
  assert.deepEqual(rows.map(row => row.id), ['flat', 'small', 'round']);
  assert.equal(copperDimensions(rows[0]), '10 × 10 mm');
  assert.equal(copperDimensions(rows[1]), 'Ø 8.5 mm');
  assert.equal(copperArea(rows[2]), 25 * Math.PI);
  assert.equal(copperAreaLabel(rows[2]), '78.54 mm²');
  assert.equal(selectCopper(rows, 120).id, 'round');
  assert.equal(selectCopper(rows, 121).id, 'flat');
  assert.equal(selectCopper(rows, NaN, 'round').diameter, 10);
  assert.equal(selectCopper(rows, NaN, 'small'), undefined);
  for (const invalid of [{shape: 'other'}, {diameter: undefined}, {diameter: 0}, {diameter: -1},
    {diameter: '10'}, {amps: null}, {amps: 0}]) {
    assert.throws(() => busbarTable('copper', {rows: [{...round, ...invalid}]}));
  }
  assert.throws(() => busbarTable('copper', {rows: [round, {...round, id: 'duplicate'}]}));
  const switched = busbarTable('copper', {rows: [{...legacy, ...round}]}).rows[0];
  assert.deepEqual(switched, {...round, visible: true});
  assert.equal('diameter' in busbarTable('copper', {rows: [{...legacy, diameter: 10}]}).rows[0], false);
});
