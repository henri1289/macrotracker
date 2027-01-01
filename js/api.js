import { productFromOff } from './logic.js';
import { buildQueries, rankHits, searchWords } from './zoek.js';

// Open Food Facts: gratis, zonder sleutel. Enkel de barcode of zoekterm wordt verstuurd.
const FIELDS = 'code,product_name,product_name_nl,product_name_fr,brands,nutriments,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit,quantity,serving_size,categories_tags';

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Product of null (niet gevonden). Gooit een fout als de databank onbereikbaar is. */
export async function fetchProduct(code) {
  const data = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  return data?.product ? productFromOff({ ...data.product, code }) : null;
}

const SEARCH_FIELDS = `${FIELDS},unique_scans_n,image_front_small_url`;
async function searchHits(q) {
  const params = new URLSearchParams({ q, langs: 'nl,fr,en,de', page_size: '50', sort_by: '-unique_scans_n', fields: SEARCH_FIELDS });
  return (await getJson(`https://search.openfoodfacts.org/search?${params}`))?.hits ?? [];
}
const IMAGES = 'https://images.openfoodfacts.org/';
const cache = new Map();
/** Zoekt op naam, best passende eerst. Pas bij weinig resultaten zoeken we soepeler. */
export async function searchProducts(term) {
  const key = searchWords(term).join(' ');
  if (!key) return [];
  if (!cache.has(key)) {
    const { strict, relaxed } = buildQueries(term);
    let hits = await searchHits(strict);
    if (hits.length < 4) hits = hits.concat(...await Promise.all(relaxed.map(searchHits)));
    const products = rankHits(hits, term, 25).map((o) => {
      const p = productFromOff(o);
      const img = String(o.image_front_small_url ?? '');
      return { ...p, size: String(o.quantity ?? '').slice(0, 20), thumb: img.startsWith(IMAGES) ? img : null };
    }).filter((p) => p.name);
    if (cache.size > 60) cache.clear();
    cache.set(key, products);
  }
  return cache.get(key);
}
