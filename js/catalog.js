/* ==========================================================================
   LALAHOUSE — Couche catalogue
   Source de vérité : data/products.json (publiée avec le site).
   Le back-office enregistre un brouillon local, isolé par navigateur, qui
   n'écrase jamais la source publiée tant qu'il n'est pas exporté.
   Aucune donnée commerciale n'est inventée : les champs inconnus restent nuls
   et l'interface affiche « à confirmer » plutôt qu'une valeur fictive.
   ========================================================================== */

import { supabase } from './config/supabase.js';

const SOURCE_URL = 'data/products.json';
const DRAFT_KEY = 'lalahouse.catalog.draft.v2';
const REMOTE_TABLE = 'store_products';

/* ---------- Validation : une fiche invalide ne casse jamais le catalogue --- */
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

const normaliseSizes = (sizes, allSizes) => {
  if (!Array.isArray(sizes) || !sizes.length) return allSizes.map((label) => ({ label, offered: false }));
  // Accepte ["S","M"] ou [{label, offered, stock}]
  const map = new Map();
  sizes.forEach((entry) => {
    const item = typeof entry === 'string' ? { label: entry, offered: true } : entry;
    if (item && item.label) map.set(item.label, {
      label: String(item.label),
      offered: Boolean(item.offered ?? true),
      stock: Number.isFinite(item.stock) ? item.stock : null
    });
  });
  return allSizes.map((label) => map.get(label) || { label, offered: false });
};

// Une clé absente hérite du visuel de la pièce ; une clé explicitement nulle
// signifie « pas de photo pour ce coloris » et ne doit jamais emprunter la vue
// d'un autre coloris (on n'affiche pas un dos blanc pour un t-shirt noir).
const pickImage = (images, key, fallbackImages) => {
  if (images && images[key] !== undefined) return images[key] || null;
  return fallbackImages?.[key] || fallbackImages?.front || null;
};

const normaliseColorway = (colorway, fallbackImages) => {
  const images = colorway.images || {};
  return {
    id: String(colorway.id || (colorway.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')),
    name: String(colorway.name || 'Coloris'),
    hex: colorway.hex || '#d8cdb9',
    images: {
      front: pickImage(images, 'front', fallbackImages),
      back: pickImage(images, 'back', fallbackImages),
      side: pickImage(images, 'side', fallbackImages) || null,
      detail: pickImage(images, 'detail', fallbackImages) || null
    }
  };
};

export function normaliseProduct(raw, allSizes = SIZE_ORDER) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return null;
  const images = raw.images && typeof raw.images === 'object' ? raw.images : {};
  const front = images.front || raw.image || null;
  if (!front) return null;
  const baseImages = {
    front,
    back: images.back || null,
    side: images.side || null,
    detail: images.detail || null
  };
  const colorways = Array.isArray(raw.colorways) && raw.colorways.length
    ? raw.colorways.filter(Boolean).map((colorway) => normaliseColorway(colorway, baseImages))
    : [{ id: raw.id, name: 'Coloris proposé', hex: raw.hex || '#d8cdb9', images: baseImages }];

  // `normaliseProduct` est aussi appelé par le back-office sur des données brutes.
  const frames360 = Array.isArray(raw.frames360) && raw.frames360.length >= 2 ? raw.frames360 : null;

  return {
    id: String(raw.id),
    sku: String(raw.sku || ''),
    name: String(raw.name),
    category: String(raw.category || 'autres'),
    categoryLabel: String(raw.categoryLabel || raw.category || 'Autres'),
    collection: raw.collection || null,
    price: Number(raw.price) || 0,
    currency: raw.currency || 'XOF',
    description: raw.description || '',
    story: raw.story || '',
    composition: raw.composition || null,
    cut: raw.cut || null,
    care: Array.isArray(raw.care) ? raw.care.filter(Boolean) : [],
    origin: raw.origin || null,
    availability: raw.availability || 'À confirmer',
    badge: raw.badge || null,
    alt: raw.alt || raw.name,
    images: baseImages,
    colorways,
    sizes: normaliseSizes(raw.sizes, allSizes),
    frames360,
    model3d: raw.model3d || null,
    rack: raw.rack === undefined ? 0 : Number(raw.rack) || 0
  };
}

/* ---------- Stockage local (brouillon/admin) ------------------------------ */
const storage = {
  read(key) {
    try {
      const value = window.localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (_) {
      return null;
    }
  },
  write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  },
  remove(key) {
    try { window.localStorage.removeItem(key); } catch (_) { /* stockage indisponible */ }
  }
};

export const draftStorage = {
  load: () => storage.read(DRAFT_KEY),
  save: (catalog) => storage.write(DRAFT_KEY, { ...catalog, savedAt: new Date().toISOString() }),
  clear: () => storage.remove(DRAFT_KEY)
};

/* ---------- Chargement ---------------------------------------------------- */
let cached = null;

async function fetchSource() {
  const response = await fetch(SOURCE_URL, { headers: { Accept: 'application/json' }, cache: 'no-cache' });
  if (!response.ok) throw new Error(`Catalogue indisponible (${response.status})`);
  return response.json();
}

function buildCatalog(data, origin) {
  const allSizes = Array.isArray(data.sizes) && data.sizes.length ? data.sizes : SIZE_ORDER;
  const products = (data.products || []).map((item) => normaliseProduct(item, allSizes)).filter(Boolean);
  return {
    version: data.version || 1,
    brand: data.brand || { name: 'LalaHouse', city: 'Porto-Novo', whatsapp: '2290144603910' },
    collections: Array.isArray(data.collections) ? data.collections : [],
    sizes: allSizes,
    products,
    origin,
    loadedAt: new Date().toISOString()
  };
}

function bundledFallback() {
  const legacy = Array.isArray(window.LALAHOUSE_PRODUCTS) ? window.LALAHOUSE_PRODUCTS : [];
  return buildCatalog({
    version: 1,
    products: legacy.map((product) => ({
      ...product,
      images: { front: product.image },
      colorways: (product.colors || []).map((name, index) => ({ name, id: `c-${index}` })),
      sizes: product.sizes,
      rack: 0
    }))
  }, 'fallback');
}

const PREVIEW_KEY = 'lalahouse.catalog.preview';
const previewEnabled = () => {
  try { return window.localStorage.getItem(PREVIEW_KEY) === '1'; } catch (_) { return false; }
};

export async function loadCatalog({ previewDraft = previewEnabled() } = {}) {
  if (cached && !previewDraft) return cached;

  let catalog = null;
  // 1. Supabase (si configuré) — la table est publique en lecture, écriture réservée à l'admin.
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from(REMOTE_TABLE)
        .select('payload, updated_at')
        .eq('id', 'catalog')
        .maybeSingle();
      if (!error && data && data.payload) catalog = buildCatalog(data.payload, 'supabase');
    } catch (_) {
      catalog = null; // On retombe silencieusement sur le fichier publié.
    }
  }
  // 2. Fichier JSON publié.
  if (!catalog) {
    try {
      catalog = buildCatalog(await fetchSource(), 'json');
    } catch (_) {
      catalog = bundledFallback();
    }
  }
  // 3. Aperçu local du back-office (jamais appliqué aux visiteurs).
  if (previewDraft) {
    const draft = draftStorage.load();
    if (draft && Array.isArray(draft.products)) catalog = buildCatalog(draft, 'draft');
  }
  cached = catalog;
  return catalog;
}

export function invalidateCatalog() {
  cached = null;
}

export function setPreviewMode(enabled) {
  try {
    if (enabled) window.localStorage.setItem(PREVIEW_KEY, '1');
    else window.localStorage.removeItem(PREVIEW_KEY);
  } catch (_) { /* stockage indisponible */ }
}

export function getCatalogSync() {
  return cached;
}

/* ---------- Utilitaires partagés ----------------------------------------- */
export const money = new Intl.NumberFormat('fr-FR');

export const formatPrice = (value, currency = 'XOF') => {
  const amount = money.format(Number(value) || 0);
  return currency === 'XOF' ? `${amount} FCFA` : `${amount} ${currency}`;
};

export const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

export const SIZE_ORDER_LABELS = SIZE_ORDER;

export { supabase, REMOTE_TABLE };
