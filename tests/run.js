// Open /tests/ via een lokale webserver. Geen npm nodig.
import * as L from '../js/logic.js';
import { decode } from '../js/scanner.js';
import { drawEan } from './ean.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b) => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`kreeg ${x}, verwachtte ${y}`);
};
const per = { kcal: 62, p: 11, c: 4, f: 0.5 };
const entry = (o = {}) => ({ id: '1', date: '2026-12-31', meal: 'lunch', code: 'x', name: 'Skyr', brand: '', unit: 'g', amount: 200, per100: per, ts: 1, ...o });

test('parseNum: komma, punt, leeg, onzin', () => {
  eq(['12,5', '12.5', '', 'abc', '-3', '1.200,5', '0', '1,2,3'].map(L.parseNum), [12.5, 12.5, null, null, null, 1200.5, 0, null]);
});
test('macros schalen per hoeveelheid', () => eq(L.macrosFor(per, 200), { kcal: 124, p: 22, c: 8, f: 1 }));
test('optellen van een dag', () => eq(L.sumMacros([entry(), entry({ amount: 100 })]), { kcal: 186, p: 33, c: 12, f: 1.5 }));
test('barcodes: geldig, fout controlecijfer, UPC-A, EAN-8', () => {
  eq(['5400117585899', '5400117585898', '036000291452', '96385074', '123', '5400 1175 85899'].map(L.normalizeCode),
    ['5400117585899', null, '0036000291452', '96385074', null, '5400117585899']);
});
test('weegschaalcode herkennen, Lidl EAN-8 niet', () => eq([L.isShopCode('2100000000005'), L.isShopCode('20000004')], [true, false]));
test('OFF: Nederlandse naam, merk, ml en portie', () => {
  const p = L.productFromOff({ code: '1', product_name: 'Lait', product_name_nl: 'Melk', brands: 'Boni, Colruyt', serving_quantity: '250', serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 46, proteins_100g: 3.4, carbohydrates_100g: 4.8, fat_100g: 1.5 } });
  eq([p.name, p.brand, p.unit, p.serving, p.per100.kcal], ['Melk', 'Boni', 'ml', 250, 46]);
});
test('OFF: zoekresultaat met merkprefix', () => eq(L.productFromOff({ code: '1', brands: ['xx:DELHAIZE'] }).brand, 'DELHAIZE'));
test('OFF: kcal uit kJ, ontbrekend blijft null (nooit 0)', () => {
  const p = L.productFromOff({ code: '1', nutriments: { energy_100g: 418.4 } });
  eq([p.per100, L.isComplete(p.per100)], [{ kcal: 100, p: null, c: null, f: null }, false]);
});
test('onmogelijke waarden signaleren', () => {
  eq([L.looksWrong(per), L.looksWrong({ kcal: 2578, p: 28, c: 11, f: 50 }), L.looksWrong({ kcal: 100, p: 50, c: 50, f: 50 }), L.looksWrong({ kcal: 622, p: 28, c: 11, f: 50 })], [false, true, true, false]);
});
test('datums over jaar- en uurwissel', () => eq([L.addDays('2026-12-31', 1), L.addDays('2026-03-29', -1), L.addDays('2026-10-25', 1)], ['2027-01-01', '2026-03-28', '2026-10-26']));
test('weekgemiddelde telt enkel gelogde dagen', () => {
  const w = L.weekSummary([entry(), entry({ date: '2026-12-29', amount: 400 }), entry({ date: '2026-12-01' })], '2026-12-31');
  eq([w.days.length, w.loggedCount, w.average.kcal], [7, 2, 186]);
});
test('back-up: heen en terug', () => {
  const r = L.readBackup(JSON.parse(JSON.stringify({ app: 'macrotracker', entries: [entry()], products: [], templates: [], goals: { kcal: 2000, p: 1, c: 1, f: 1 } })));
  eq([r.entries.length, r.goals.kcal, r.skipped], [1, 2000, 0]);
});
test('back-up: vreemd bestand geweigerd, kapotte regels overgeslagen', () => {
  let threw = false;
  try { L.readBackup({ entries: [] }); } catch { threw = true; }
  const r = L.readBackup({ app: 'macrotracker', entries: [entry(), entry({ date: '2026-02-31' }), entry({ amount: 'x' }), null] });
  eq([threw, r.entries.length, r.skipped], [true, 1, 3]);
});
for (const code of ['5400117585899', '3017620422003', '96385074']) {
  test(`scanner leest ${code}`, async () => {
    const cv = drawEan(code);
    eq(await decode(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height)), code);
  });
}
test('scanner leest een gekantelde, wazige code', async () => {
  const src = drawEan('5400117585899');
  const cv = Object.assign(document.createElement('canvas'), { width: 900, height: 600 });
  const g = cv.getContext('2d');
  g.fillStyle = '#ccc'; g.fillRect(0, 0, 900, 600);
  g.filter = 'blur(1px)'; g.translate(450, 300); g.rotate(0.15); g.drawImage(src, -src.width / 2, -src.height / 2);
  eq(await decode(g.getImageData(0, 0, 900, 600)), '5400117585899');
});
test('scanner geeft null zonder barcode', async () => eq(await decode(new ImageData(300, 200)), null));

const lines = await Promise.all(tests.map(async ([name, fn]) => {
  try { await fn(); return `OK    ${name}`; } catch (e) { return `FOUT  ${name}: ${e.message}`; }
}));
const bad = lines.filter((l) => l.startsWith('FOUT')).length;
document.getElementById('out').textContent = `${lines.length - bad}/${lines.length} geslaagd\n\n${lines.join('\n')}`;
