// Zoeken op naam: zoekopdrachten opstellen en resultaten ordenen. Geen netwerk, dus apart te testen.
// Veel Belgische producten staan met een Franse, Duitse of Engelse naam in de databank.
const SYNONYMS = {
  vruchtenkorf: ['früchtekorb', 'multivruchten'], vruchten: ['fruits', 'früchte', 'multifruit'], bosvruchten: ['fruits rouges', 'waldfrucht', 'forest'],
  appel: ['pomme', 'apfel', 'apple'], appelsap: ['jus de pomme', 'apfelsaft', 'apple juice'], sinaasappel: ['orange'], sinaasappelsap: ['jus d orange', 'orangensaft', 'orange juice'],
  citroen: ['citron', 'zitrone', 'lemon'], limoen: ['lime', 'citron vert'], pompelmoes: ['pamplemousse', 'grapefruit'], perzik: ['pêche', 'pfirsich', 'peach'],
  aardbei: ['fraise', 'erdbeer', 'strawberry'], framboos: ['framboise', 'himbeer', 'raspberry'], kers: ['cerise', 'kirsche', 'cherry'], banaan: ['banane', 'banana'],
  melk: ['lait', 'milch', 'milk'], chocomelk: ['lait chocolaté', 'cacao', 'chocolate milk'], karnemelk: ['babeurre', 'lait battu', 'buttermilk'], kaas: ['fromage', 'käse', 'cheese'],
  boter: ['beurre', 'butter'], room: ['crème', 'sahne', 'cream'], ei: ['oeuf', 'eier', 'egg'], eieren: ['oeufs', 'eier', 'eggs'], water: ['eau', 'wasser'], bier: ['bière', 'beer'],
  brood: ['pain', 'brot', 'bread'], koekjes: ['biscuits', 'kekse', 'cookies'], wafel: ['gaufre', 'waffel', 'waffle'], havermout: ['flocons d avoine', 'haferflocken', 'oats'],
  kip: ['poulet', 'hähnchen', 'chicken'], kipfilet: ['filet de poulet', 'hähnchenbrust', 'chicken breast'], gehakt: ['haché', 'hackfleisch', 'mince'], ham: ['jambon', 'schinken'], zalm: ['saumon', 'lachs', 'salmon'], tonijn: ['thon', 'thunfisch', 'tuna'],
  rijst: ['riz', 'reis', 'rice'], aardappel: ['pomme de terre', 'kartoffel', 'potato'], frieten: ['frites', 'pommes frites', 'fries'], tomaat: ['tomate', 'tomato'], wortel: ['carotte', 'karotte', 'carrot'], erwten: ['petits pois', 'erbsen', 'peas'],
  pindakaas: ['beurre de cacahuète', 'erdnussbutter', 'peanut butter'], noten: ['noix', 'nüsse', 'nuts'], suiker: ['sucre', 'zucker', 'sugar'], honing: ['miel', 'honig', 'honey'], soep: ['soupe', 'suppe', 'soup'], saus: ['sauce'], yoghurt: ['yaourt', 'joghurt', 'yogurt'],
};
const STOP = new Set(['de', 'het', 'een', 'en', 'van', 'met', 'in', 'and', 'or', 'not']);

/** Kleine letters, zonder accenten: "Tönissteiner" wordt "tonissteiner". */
export const fold = (s) => String(s ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');

export function searchWords(term) {
  const all = String(term).toLowerCase().normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [];
  const useful = all.filter((w) => !STOP.has(w));
  return (useful.length ? useful : all).slice(0, 6);
}
function synonyms(word) {
  const f = fold(word);
  if (SYNONYMS[f]) return SYNONYMS[f];
  // Half getypt: "vruchtenk" is al genoeg.
  const key = f.length >= 5 && Object.keys(SYNONYMS).filter((k) => k.startsWith(f));
  return key && key.length === 1 ? SYNONYMS[key[0]] : [];
}
const UMLAUT = { a: 'ä', o: 'ö', u: 'ü' };
/** De index behandelt ö en o niet overal gelijk, dus we vragen beide. */
function spellings(word) {
  const plain = fold(word);
  return [...new Set([word, plain, plain.length >= 4 ? plain.replace(/[aou]/, (v) => UMLAUT[v]) : plain])];
}
const other = (s) => (/\s/.test(s) ? `"${s}"` : `${s}*`);

/** Van streng naar soepel: alle woorden; alle woorden met typfout; minstens één woord. */
export function buildQueries(term) {
  const words = searchWords(term);
  const group = (w, fuzzy) => `(${[...spellings(w).map((s) => `${s}*`), ...(fuzzy && w.length >= 5 ? [`${w}~1`] : []), ...synonyms(w).map(other)].join(' OR ')})`;
  const strict = words.map((w) => group(w, false)).join(' AND ');
  const fuzzy = words.map((w) => group(w, true)).join(' AND ');
  const loose = words.filter((w) => w.length >= 4).map((w) => group(w, true)).join(' OR ');
  return { strict, relaxed: [...new Set([fuzzy, loose])].filter((q) => q && q !== strict) };
}

/** Hoogstens één letter verschil, ook als het langere woord nog doorloopt. */
function near(a, b) {
  if (a.length < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = a.slice(i);
  return b.slice(i + 1).startsWith(rest.slice(1)) || b.slice(i).startsWith(rest.slice(1)) || b.slice(i + 1).startsWith(rest);
}

export function rankHits(hits, term, limit) {
  const words = searchWords(term).map((w) => ({ w: fold(w), syn: synonyms(w).map(fold) }));
  const seen = new Set();
  return hits.map((o) => {
    const text = fold([o.product_name_nl, o.product_name, o.product_name_fr, [].concat(o.brands ?? []).join(' ').replace(/\b[a-z]{2}:/g, '')].join(' '));
    const tokens = text.match(/[\p{L}\p{N}]+/gu) ?? [];
    let score = 0;
    for (const { w, syn } of words) {
      if (tokens.includes(w)) score += 30;
      else if (tokens.some((t) => t.startsWith(w))) score += 25;
      else if (syn.some((s) => text.includes(s))) score += 25;
      else if (tokens.some((t) => near(w, t))) score += 15;
    }
    const matched = score > 0;
    score += 2 * Math.log2(1 + (Number(o.unique_scans_n) || 0));
    if (/^54\d{11}$/.test(o.code)) score += 6; // barcode uitgegeven in België of Luxemburg
    if (o.product_name_nl) score += 2;
    return { o, score, matched };
  }).filter((x) => x.matched).sort((a, b) => b.score - a.score).map((x) => x.o).filter((o) => {
    const key = fold([o.product_name_nl || o.product_name, [].concat(o.brands ?? [])[0], o.quantity].join('|'));
    if (seen.has(o.code) || seen.has(key)) return false;
    seen.add(o.code); seen.add(key);
    return true;
  }).slice(0, limit);
}
