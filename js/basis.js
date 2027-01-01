// Gewoon eten zonder barcode, met het gemiddelde eetbare gewicht van één stuk.
// Waarden per 100 g: afgerond uit USDA FoodData Central; koolhydraten zonder vezels, zoals op Europese etiketten.
// [id, naam, andere zoekwoorden, gram per stuk, kcal, eiwit, koolhydraten, vet, naam van een stuk]
const LIST = [
  ['banaan', 'Banaan', 'bananen', 120, 89, 1.1, 20.2, 0.3],
  ['appel', 'Appel', 'appels', 150, 52, 0.3, 11.4, 0.2],
  ['peer', 'Peer', 'peren', 160, 57, 0.4, 12.1, 0.1],
  ['sinaasappel', 'Sinaasappel', 'sinaasappels appelsien appelsienen', 140, 47, 0.9, 9.4, 0.1],
  ['mandarijn', 'Mandarijn', 'mandarijnen clementine clementines', 75, 53, 0.8, 11.5, 0.3],
  ['kiwi', 'Kiwi', "kiwi's kiwis", 70, 61, 1.1, 11.7, 0.5],
  ['perzik', 'Perzik', 'perziken', 130, 39, 0.9, 8, 0.3],
  ['nectarine', 'Nectarine', 'nectarines', 130, 44, 1.1, 8.9, 0.3],
  ['pruim', 'Pruim', 'pruimen', 65, 46, 0.7, 10, 0.3],
  ['abrikoos', 'Abrikoos', 'abrikozen', 35, 48, 1.4, 9.1, 0.4],
  ['aardbei', 'Aardbei', 'aardbeien', 12, 32, 0.7, 5.7, 0.3],
  ['druif', 'Druif', 'druiven', 5, 69, 0.7, 17.2, 0.2],
  ['avocado', 'Avocado', "avocado's avocados", 140, 160, 2, 1.8, 14.7],
  ['dadel', 'Dadel (medjool)', 'dadels', 24, 277, 1.8, 68.3, 0.2],
  ['ei', 'Ei', 'eieren eitje eitjes gekookt', 50, 143, 12.6, 0.7, 9.5],
  ['tomaat', 'Tomaat', 'tomaten', 120, 18, 0.9, 2.7, 0.2],
  ['kerstomaat', 'Kerstomaat', 'kerstomaten kerstomaatjes', 17, 18, 0.9, 2.7, 0.2],
  ['wortel', 'Wortel', 'wortels wortelen', 60, 41, 0.9, 6.8, 0.2],
  ['paprika', 'Rode paprika', "paprika's paprikas", 120, 26, 1, 3.9, 0.3],
  ['komkommer', 'Komkommer', 'komkommers', 300, 15, 0.7, 3.1, 0.1],
  ['ui', 'Ui', 'uien ajuin ajuinen', 110, 40, 1.1, 7.6, 0.1],
  ['aardappel', 'Aardappel, gekookt', 'aardappelen aardappels patat patatten', 135, 87, 1.9, 18.3, 0.1],
  ['champignon', 'Champignon', 'champignons paddenstoel paddenstoelen', 18, 22, 3.1, 2.3, 0.3],
  ['witbrood', 'Wit brood', 'boterham boterhammen sneetje sneetjes snee', 30, 266, 8.9, 46.7, 3.3, 'sneetje'],
  ['bruinbrood', 'Volkoren brood', 'bruin boterham boterhammen sneetje sneetjes snee', 32, 252, 12.5, 36.7, 3.5, 'sneetje'],
  ['croissant', 'Croissant', 'croissants', 57, 406, 8.2, 43.2, 21],
  ['rijstwafel', 'Rijstwafel', 'rijstwafels', 9, 387, 8.2, 77.3, 2.8],
  ['amandel', 'Amandel', 'amandelen', 1.2, 579, 21.2, 9.1, 49.9],
  ['walnoot', 'Walnoot', 'walnoten okkernoot okkernoten', 4, 654, 15.2, 7, 65.2],
];
export const BASICS = LIST.map(([id, name, words, piece, kcal, p, c, f, pieceName]) => ({
  code: `basis-${id}`, name, brand: '', unit: 'g', drink: false, serving: null, pack: null, source: 'basis', words,
  piece, pieceName: pieceName ?? 'stuk', byPiece: true, per100: { kcal, p, c, f },
}));

const NUMBERS = { een: 1, één: 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, halve: 0.5, half: 0.5, '½': 0.5 };
/** "2 bananen" wordt { count: 2, rest: 'bananen' }. */
export function splitCount(term) {
  const m = /^\s*(\d{1,2}(?:[.,]\d)?|½|\p{L}+)\s+(.+)$/u.exec(term);
  const word = m?.[1].toLowerCase();
  const count = m && (NUMBERS[word] ?? (/^\d/.test(word) ? Number(word.replace(',', '.')) : null));
  return count > 0 ? { count, rest: m[2] } : { count: 1, rest: term };
}
/** Zoekt in de eigen lijst. fold maakt tekst vergelijkbaar (zie zoek.js). */
export function searchBasics(term, fold) {
  const { count, rest } = splitCount(term);
  const words = fold(rest).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length || words.join('').length < 2) return { count, items: [] };
  const rank = (b) => (fold(b.name).startsWith(words[0]) ? 0 : 1);
  const items = BASICS.filter((b) => {
    const own = fold(`${b.name} ${b.words}`).split(/[^\p{L}\p{N}]+/u);
    return words.every((w) => own.some((o) => o.startsWith(w)));
  }).sort((a, b) => rank(a) - rank(b));
  return { count, items: items.slice(0, 5) };
}

// Verse producten die soms wel een barcode hebben: de laatste (meest precieze) categorie telt.
const TAGS = { 'en:bananas': 'banaan', 'en:apples': 'appel', 'en:pears': 'peer', 'en:oranges': 'sinaasappel', 'en:kiwis': 'kiwi', 'en:avocados': 'avocado', 'en:eggs': 'ei', 'en:chicken-eggs': 'ei', 'en:fresh-eggs': 'ei', 'en:free-range-chicken-eggs': 'ei' };
const PIECE_WORD = /^(piece|pieces|pièce|pièces|stuk|stuks|stück|biscuits?|cookies?|koek|koekje|koekjes|keks|bars?|barres?|reep|riegel|eggs?|oeufs?|œufs?|ei|eieren|slices?|tranches?|snee|sneetjes?|plakjes?|wafels?|waffles?|gaufres?|gaufrettes?|bonbons?|pralines?|galettes?|burgers?|wraps?|tortillas?|bolletjes?|bolletje|boules?|croissants?|pots?|potje|potjes|yaourts?)$/i;
/** Haalt het gewicht per stuk uit "2 biscuits (25 g)", of uit de categorie. Geeft null als het niet duidelijk is. */
export function pieceOf(o, serving) {
  const m = /^\s*(\d{1,2})?\s*(\p{L}+)/u.exec(o.serving_size ?? '');
  if (m && PIECE_WORD.test(m[2]) && serving > 0) {
    const grams = serving / Number(m[1] || 1);
    if (grams >= 0.5 && grams <= 500) return Math.round(grams * 10) / 10;
  }
  const tags = Array.isArray(o.categories_tags) ? o.categories_tags : [];
  const id = TAGS[tags[tags.length - 1]];
  return id ? BASICS.find((b) => b.code === `basis-${id}`).piece : null;
}
