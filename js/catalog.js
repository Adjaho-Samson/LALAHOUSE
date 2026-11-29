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
const DRAFT_KEY = 'lalahouse.catalog.draft.v3';
const REMOTE_TABLE = 'store_products';

/* ---------- Validation : une fiche invalide ne casse jamais le catalogue --- */
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

const normaliseSizes = (sizes, allSizes) => {
  if (!Array.isArray(sizes) || !sizes.length) return allSizes.map((label) => ({ label, offered: false }));
  const map = new Map();
  sizes.forEach((entry) => {
    const item = typeof entry === 'string' ? { label: entry, offered: true } : entry;
    if (item && item.label) {
      map.set(item.label, {
        label: String(item.label),
        offered: Boolean(item.offered ?? true),
        stock: Number.isFinite(item.stock) ? item.stock : null
      });
    }
  });
  return allSizes.map((label) => map.get(label) || { label, offered: false });
};

// Une clé explicitement `null` indique « pas de photo pour ce coloris » et
// n'emprunte jamais la photo d'un autre coloris.
const pickImage = (images, key, fallbackImages) => {
  if (images && Object.prototype.hasOwnProperty.call(images, key)) return images[key] || null;
  return fallbackImages?.[key] || null;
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
      side: pickImage(images, 'side', fallbackImages),
      detail: pickImage(images, 'detail', fallbackImages)
    }
  };
};

export function normaliseProduct(raw, allSizes = SIZE_ORDER) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return null;
  const images = raw.images && typeof raw.images === 'object' ? raw.images : {};
  const front = images.front || raw.image || null;
  const model3d = raw.model3d || null;
  const frames360 = Array.isArray(raw.frames360) && raw.frames360.length >= 2 ? raw.frames360 : null;
  if (!front && !model3d && !frames360) return null;

  const baseImages = {
    front,
    back: images.back || null,
    side: images.side || null,
    detail: images.detail || null
  };
  const colorways = Array.isArray(raw.colorways) && raw.colorways.length
    ? raw.colorways.filter(Boolean).map((colorway) => normaliseColorway(colorway, baseImages))
    : [{ id: raw.id, name: 'Coloris proposé', hex: raw.hex || '#d8cdb9', images: baseImages }];

  const catalogType = raw.catalogType === 'illustrative' ? 'illustrative' : 'boutique';
  const showOnRack = raw.showOnRack === undefined ? Boolean(front) : Boolean(raw.showOnRack && front);
  const priceNum = raw.price === null || raw.price === undefined || raw.price === '' ? null : Number(raw.price);

  return {
    id: String(raw.id),
    sku: String(raw.sku || ''),
    catalogType,
    showOnRack,
    name: String(raw.name),
    category: String(raw.category || 'autres'),
    categoryLabel: String(raw.categoryLabel || raw.category || 'Autres'),
    collection: raw.collection || null,
    price: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null,
    priceLabel: raw.priceLabel ? String(raw.priceLabel) : null,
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
    model3d,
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
  const products = (data.products || [])
    .map((item) => normaliseProduct(item, allSizes))
    .filter(Boolean)
    .sort((a, b) => a.rack - b.rack);

  return {
    version: data.version || 3,
    brand: data.brand || {
      name: 'LalaHouse',
      city: 'Porto-Novo',
      whatsapp: '2290144603910',
      phone: '+229 01 44 60 39 10',
      socials: []
    },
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
    version: 3,
    products: legacy
  }, 'fallback');
}

const PREVIEW_KEY = 'lalahouse.catalog.preview';
const previewEnabled = () => {
  try { return window.localStorage.getItem(PREVIEW_KEY) === '1'; } catch (_) { return false; }
};

export async function loadCatalog({ previewDraft = previewEnabled() } = {}) {
  if (cached && !previewDraft) return cached;

  let catalog = null;
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from(REMOTE_TABLE)
        .select('payload, updated_at')
        .eq('id', 'catalog')
        .maybeSingle();
      if (!error && data && data.payload) catalog = buildCatalog(data.payload, 'supabase');
    } catch (_) {
      catalog = null;
    }
  }
  if (!catalog) {
    try {
      catalog = buildCatalog(await fetchSource(), 'json');
    } catch (_) {
      catalog = bundledFallback();
    }
  }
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

export const formatPrice = (value, currency = 'XOF', fallbackLabel = 'À confirmer') => {
  if (value === null || value === undefined || Number(value) <= 0) {
    return fallbackLabel || 'Sur demande';
  }
  const amount = money.format(Number(value));
  return currency === 'XOF' ? `${amount} FCFA` : `${amount} ${currency}`;
};

export const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

export const SIZE_ORDER_LABELS = SIZE_ORDER;

export { supabase, REMOTE_TABLE };
