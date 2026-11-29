/* ==========================================================================
   LALAHOUSE — Back-office
   · Lit le catalogue (Supabase si configuré, sinon data/products.json).
   · Édite les pièces : statut réel vs illustratif, affichage sur le portant,
     images (face, dos, profil, détail), modèles 3D .glb, séquence 360°,
     coloris, tailles et stock, prix, composition, coupe, collection.
   · Enregistre un brouillon local, prévisualisable sur le site.
   · Exporte le JSON publié, importe un JSON, ou publie dans Supabase.
   ========================================================================== */
import {
  normaliseProduct,
  escapeHTML,
  draftStorage,
  invalidateCatalog,
  setPreviewMode,
  supabase,
  REMOTE_TABLE
} from '../js/catalog.js';

const ALL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const CATEGORIES = [
  { id: 'hauts', label: 'Hauts, Chemises & Polos' },
  { id: 'bas', label: 'Pantalons & Jeans' },
  { id: 'vestes', label: 'Vestes & Blazers' },
  { id: 'ensembles', label: 'Ensembles' },
  { id: 'robes', label: 'Robes' },
  { id: 'casual', label: 'Sweats & Casual' },
  { id: 'traditionnel', label: 'Tenues Traditionnelles' },
  { id: 'accessoires', label: 'Accessoires' },
  { id: 'autres', label: 'Autres' }
];
const IMAGE_SLOTS = [
  { key: 'front', label: 'Face', hint: 'Vue principale affichée sur le portant (896 × 1200)' },
  { key: 'back', label: 'Dos', hint: 'Vue arrière studio' },
  { key: 'side', label: 'Profil', hint: 'Vue latérale' },
  { key: 'detail', label: 'Détail', hint: 'Matière, couture, finition' }
];

const state = {
  source: null,
  catalog: null,
  selectedId: null,
  dirty: false,
  session: null,
  preview: false
};

const el = {
  list: document.querySelector('[data-product-list]'),
  countProducts: document.querySelector('[data-count-products]'),
  editor: document.querySelector('[data-editor]'),
  editorEmpty: document.querySelector('[data-editor-empty]'),
  stats: document.querySelector('[data-stats]'),
  sourceBadge: document.querySelector('[data-source-badge]'),
  saveState: document.querySelector('[data-save-state]'),
  toast: document.querySelector('[data-admin-toast]'),
  supabaseAuth: document.querySelector('[data-supabase-auth]'),
  supabaseActions: document.querySelector('[data-supabase-actions]'),
  supabaseNote: document.querySelector('[data-supabase-note]')
};

let toastTimer;
function toast(message) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.toast.classList.remove('is-visible'), 3600);
}

/* ---------- Chargement --------------------------------------------------- */
async function loadPublished() {
  if (supabase) {
    try {
      const { data, error } = await supabase.from(REMOTE_TABLE).select('payload, updated_at').eq('id', 'catalog').maybeSingle();
      if (!error && data?.payload) {
        return { payload: data.payload, source: 'supabase', updatedAt: data.updated_at };
      }
    } catch (_) { /* repli sur le fichier */ }
  }
  try {
    const response = await fetch('../data/products.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(String(response.status));
    return { payload: await response.json(), source: 'json', updatedAt: null };
  } catch (_) {
    return {
      payload: {
        version: 3,
        products: Array.isArray(window.LALAHOUSE_PRODUCTS) ? window.LALAHOUSE_PRODUCTS : [],
        sizes: ALL_SIZES
      },
      source: 'fallback',
      updatedAt: null
    };
  }
}

const blankProduct = () => ({
  id: `piece-${Date.now().toString(36)}`,
  sku: String((state.catalog?.products?.length || 0) + 1).padStart(2, '0'),
  catalogType: 'boutique',
  showOnRack: true,
  name: 'Nouvelle pièce',
  category: 'hauts',
  categoryLabel: 'Hauts, Chemises & Polos',
  collection: 'essentiels',
  price: null,
  priceLabel: '',
  currency: 'XOF',
  description: '',
  story: '',
  composition: '',
  cut: '',
  care: [],
  origin: '',
  availability: 'À confirmer',
  badge: 'En boutique',
  alt: '',
  images: { front: '', back: '', side: '', detail: '' },
  colorways: [{ id: 'coloris-1', name: 'Coloris 1', hex: '#d8cdb9', images: { front: '', back: '' } }],
  sizes: ALL_SIZES.map((label) => ({ label, offered: false, stock: null })),
  frames360: null,
  model3d: '',
  rack: state.catalog?.products?.length || 0
});

function toEditable(raw) {
  const product = normaliseProduct(raw, ALL_SIZES);
  if (!product) return null;
  const source = raw || {};
  return {
    ...product,
    rack: Number(source.rack ?? product.rack ?? 0),
    images: { ...product.images },
    colorways: product.colorways.map((colorway) => ({
      ...colorway,
      images: {
        front: colorway.images.front || '',
        back: colorway.images.back || '',
        side: colorway.images.side || '',
        detail: colorway.images.detail || ''
      }
    })),
    sizes: product.sizes.map((entry) => ({ ...entry })),
    frames360: product.frames360 ? [...product.frames360] : null,
    care: [...product.care],
    _raw: raw
  };
}

function toPayload() {
  return {
    ...state.catalog,
    version: 3,
    updatedAt: new Date().toISOString().slice(0, 10),
    products: state.catalog.products.map(({ _raw, ...product }) => ({
      ...product,
      images: Object.fromEntries(Object.entries(product.images).map(([k, v]) => [k, v || null])),
      colorways: product.colorways.map((colorway) => ({
        ...colorway,
        images: Object.fromEntries(Object.entries(colorway.images).map(([k, v]) => [k, v || null]))
      })),
      price: product.price !== null && Number(product.price) > 0 ? Number(product.price) : null,
      priceLabel: product.priceLabel || undefined,
      composition: product.composition || null,
      cut: product.cut || null,
      origin: product.origin || null,
      model3d: product.model3d || null,
      frames360: product.frames360 && product.frames360.length ? product.frames360 : null
    }))
  };
}

/* ---------- Liste -------------------------------------------------------- */
function renderList() {
  const products = state.catalog?.products || [];
  if (el.countProducts) el.countProducts.textContent = String(products.length).padStart(2, '0');
  if (!el.list) return;
  el.list.innerHTML = products.map((product) => {
    const image = product.colorways[0]?.images.front || product.images.front || '';
    const thumb = image
      ? `<img src="../${escapeHTML(image)}" alt="" width="44" height="56" loading="lazy">`
      : '<span class="admin-item__3d">3D</span>';
    const typeLabel = product.catalogType === 'illustrative' ? 'Illustratif' : 'Boutique';
    return `<li draggable="true" data-drag-id="${escapeHTML(product.id)}">
      <button class="admin-item ${product.id === state.selectedId ? 'is-active' : ''}" type="button" data-select="${escapeHTML(product.id)}">
        ${thumb}
        <span class="admin-item__text">
          <b>${escapeHTML(product.name)}</b>
          <span>Nº ${escapeHTML(product.sku || '—')} · ${typeLabel} · ${escapeHTML(product.categoryLabel)}</span>
        </span>
        <span class="admin-item__grip" aria-hidden="true">⠿</span>
      </button>
    </li>`;
  }).join('') || '<li class="admin-empty"><p>Aucune pièce. Créez la première.</p></li>';

  renderStats();
  setupDrag();
}

function renderStats() {
  const products = state.catalog?.products || [];
  const realCount = products.filter((p) => p.catalogType === 'boutique').length;
  const with3d = products.filter((p) => Boolean(p.model3d)).length;
  const withBack = products.filter((p) => p.images.back || p.colorways.some((c) => c.images.back)).length;
  if (el.stats) {
    el.stats.innerHTML = [
      ['Pièces', String(products.length).padStart(2, '0')],
      ['Boutique', String(realCount).padStart(2, '0')],
      ['Modèles 3D', `${with3d}/${products.length}`],
      ['Vues dos', `${withBack}/${products.length}`]
    ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  }
  if (el.sourceBadge) {
    const labels = { supabase: 'Supabase', json: 'data/products.json', fallback: 'repli local' };
    el.sourceBadge.textContent = `Source : ${labels[state.source] || state.source}`;
  }
}

/* ---------- Formulaire --------------------------------------------------- */
function categoryLabelFor(id) {
  return CATEGORIES.find((category) => category.id === id)?.label || id;
}

function renderEditor() {
  const product = state.catalog?.products.find((item) => item.id === state.selectedId);
  if (!el.editor) return;
  if (!product) {
    el.editor.innerHTML = `<div class="admin-empty" data-editor-empty>
      <h2>Sélectionnez une pièce</h2>
      <p>Choisissez une pièce dans la liste pour renseigner ses photographies, modèle 3D, coloris, tailles et informations.</p></div>`;
    return;
  }
  const cover = product.colorways[0]?.images.front || product.images.front || '';

  el.editor.innerHTML = `<form class="admin-form" data-form novalidate>
    <div class="admin-form__head">
      <div>
        <h2>${escapeHTML(product.name)}</h2>
        <p>Référence ${escapeHTML(product.sku || '—')} · ${escapeHTML(product.id)}</p>
      </div>
      <button class="admin-danger" type="button" data-delete>Supprimer la pièce</button>
    </div>

    <fieldset class="admin-fieldset">
      <legend>Statut &amp; Informations</legend>
      <div class="admin-fields">
        <div class="admin-field admin-field--wide">
          <label for="f-name">Nom de la pièce</label>
          <input id="f-name" type="text" data-bind="name" value="${escapeHTML(product.name)}" required>
        </div>
        <div class="admin-field">
          <label for="f-type">Type de fiche</label>
          <select id="f-type" data-bind="catalogType">
            <option value="boutique" ${product.catalogType === 'boutique' ? 'selected' : ''}>Pièce boutique (réelle en vente)</option>
            <option value="illustrative" ${product.catalogType === 'illustrative' ? 'selected' : ''}>Modèle illustratif (aperçu / 3D)</option>
          </select>
        </div>
        <div class="admin-field admin-field--check" style="align-self:end;min-height:38px">
          <input id="f-rack" type="checkbox" data-bind-check="showOnRack" ${product.showOnRack ? 'checked' : ''}>
          <label for="f-rack">Suspendre sur le portant (requiert une photo face sur cintre)</label>
        </div>
        <div class="admin-field">
          <label for="f-sku">Numéro éditorial</label>
          <input id="f-sku" type="text" data-bind="sku" value="${escapeHTML(product.sku)}" placeholder="01">
        </div>
        <div class="admin-field">
          <label for="f-id">Identifiant (URL/WhatsApp)</label>
          <input id="f-id" type="text" data-bind="id" value="${escapeHTML(product.id)}">
        </div>
        <div class="admin-field">
          <label for="f-category">Famille</label>
          <select id="f-category" data-bind="category">
            ${CATEGORIES.map((category) => `<option value="${category.id}" ${category.id === product.category ? 'selected' : ''}>${category.label}</option>`).join('')}
          </select>
        </div>
        <div class="admin-field">
          <label for="f-collection">Collection</label>
          <input id="f-collection" type="text" data-bind="collection" value="${escapeHTML(product.collection || '')}" placeholder="essentiels">
        </div>
        <div class="admin-field">
          <label for="f-price">Prix (FCFA, laisser vide si illustratif)</label>
          <input id="f-price" type="number" min="0" step="500" data-bind="price" value="${product.price ?? ''}" placeholder="Sur demande">
        </div>
        <div class="admin-field">
          <label for="f-price-label">Mention tarifaire (si pas de prix)</label>
          <input id="f-price-label" type="text" data-bind="priceLabel" value="${escapeHTML(product.priceLabel || '')}" placeholder="Modèle illustratif">
        </div>
        <div class="admin-field">
          <label for="f-availability">Disponibilité affichée</label>
          <select id="f-availability" data-bind="availability">
            ${['Disponible', 'Sur commande', 'À confirmer', 'Modèle illustratif', 'Prototype 3D illustratif', 'Épuisé'].map((value) => `<option value="${value}" ${value === product.availability ? 'selected' : ''}>${value}</option>`).join('')}
          </select>
        </div>
        <div class="admin-field">
          <label for="f-cut">Coupe</label>
          <input id="f-cut" type="text" data-bind="cut" value="${escapeHTML(product.cut || '')}" placeholder="Droite, fluide…">
        </div>
        <div class="admin-field admin-field--wide">
          <label for="f-description">Description courte (index, SEO)</label>
          <textarea id="f-description" data-bind="description">${escapeHTML(product.description)}</textarea>
        </div>
        <div class="admin-field admin-field--wide">
          <label for="f-story">Texte du visualiseur</label>
          <textarea id="f-story" data-bind="story">${escapeHTML(product.story || '')}</textarea>
        </div>
        <div class="admin-field">
          <label for="f-composition">Composition</label>
          <input id="f-composition" type="text" data-bind="composition" value="${escapeHTML(product.composition || '')}" placeholder="À confirmer">
        </div>
        <div class="admin-field">
          <label for="f-origin">Origine</label>
          <input id="f-origin" type="text" data-bind="origin" value="${escapeHTML(product.origin || '')}" placeholder="Porto-Novo">
        </div>
        <div class="admin-field admin-field--wide">
          <label for="f-care">Entretien (séparé par « · »)</label>
          <input id="f-care" type="text" data-bind="care" value="${escapeHTML(product.care.join(' · '))}" placeholder="Lavage à 30° · Séchage à plat">
        </div>
        <div class="admin-field admin-field--wide">
          <label for="f-alt">Texte alternatif de l’image principale</label>
          <input id="f-alt" type="text" data-bind="alt" value="${escapeHTML(product.alt)}">
        </div>
      </div>
    </fieldset>

    <fieldset class="admin-fieldset">
      <div class="admin-fieldset__title">Photographies studio
        <span class="admin-tag">face · dos · profil · détail</span>
      </div>
      <p class="admin-fieldset__hint">Chemin relatif (ex. <code>assets/images/rack-tee.jpg</code>). Sans vue dos, seule la vue face ou le modèle 3D est proposé.</p>
      <div class="admin-fields">
        ${IMAGE_SLOTS.map((slot) => imageField(slot, product.images[slot.key] || '')).join('')}
      </div>
      ${cover ? `<div class="admin-live"><img src="../${escapeHTML(cover)}" alt=""><span>Aperçu de la vue face affichée sur le portant.</span></div>` : ''}
    </fieldset>

    <fieldset class="admin-fieldset">
      <div class="admin-fieldset__title">Coloris
        <button class="admin-add" type="button" data-add-colorway>+ Ajouter un coloris</button>
      </div>
      <p class="admin-fieldset__hint">En mode 3D, la nuance <code>hex</code> teinte dynamiquement le tissu en temps réel. Ne liez des photos que si elles montrent réellement ce coloris.</p>
      <div class="admin-colorways">
        ${product.colorways.map((colorway, index) => colorwayField(colorway, index)).join('')}
      </div>
    </fieldset>

    <fieldset class="admin-fieldset">
      <div class="admin-fieldset__title">Tailles &amp; stock</div>
      <p class="admin-fieldset__hint">Cochez les tailles proposées. Un stock à 0 marque la taille comme épuisée ; laissez vide si confirmé sur WhatsApp.</p>
      <div class="admin-sizes">
        ${product.sizes.map((entry) => `
          <div class="admin-size ${entry.offered ? '' : 'is-off'}" data-size-row="${escapeHTML(entry.label)}">
            <label class="admin-size__toggle">
              <input type="checkbox" data-size-offered="${escapeHTML(entry.label)}" ${entry.offered ? 'checked' : ''}>
              <span class="admin-size__label">${escapeHTML(entry.label)}</span>
            </label>
            <input type="number" min="0" step="1" data-size-stock="${escapeHTML(entry.label)}" value="${entry.stock ?? ''}" placeholder="stock" aria-label="Stock ${escapeHTML(entry.label)}">
          </div>`).join('')}
      </div>
    </fieldset>

    <fieldset class="admin-fieldset">
      <div class="admin-fieldset__title">Modèle 3D &amp; Séquence 360° <span class="admin-tag">WebGL / Photos</span></div>
      <p class="admin-fieldset__hint">Le visualiseur charge en priorité le modèle <code>.glb</code> Three.js, ou bascule sur la séquence de photos si renseignée.</p>
      <div class="admin-field" style="margin-bottom:12px">
        <label for="f-model3d">Modèle 3D (.glb)</label>
        <input id="f-model3d" type="text" data-bind="model3d" value="${escapeHTML(product.model3d || '')}" placeholder="assets/models/tshirt.glb">
        <small>${product.model3d ? 'Modèle 3D actif dans le visualiseur.' : 'Aucun modèle 3D configuré.'}</small>
      </div>
      <div class="admin-field">
        <label>Séquence photographique 360° (une URL par ligne, facultatif)</label>
        <textarea data-bind="frames360" rows="4" placeholder="assets/images/piece-360/01.jpg&#10;assets/images/piece-360/02.jpg">${escapeHTML((product.frames360 || []).join('\n'))}</textarea>
        <small>${product.frames360?.length ? `${product.frames360.length} vues chargées.` : 'Aucune séquence photo.'}</small>
      </div>
    </fieldset>
  </form>`;

  bindForm(product);
}

function imageField(slot, value) {
  return `<div class="admin-image" data-image-slot="${slot.key}">
    <div class="admin-image__preview">${value ? `<img src="../${escapeHTML(value)}" alt="">` : '<span>Aucune image</span>'}</div>
    <div class="admin-image__body">
      <label for="img-${slot.key}">Vue ${slot.label}</label>
      <input id="img-${slot.key}" type="text" data-base-image="${slot.key}" value="${escapeHTML(value)}" placeholder="assets/images/…">
      <div class="admin-image__tools"><span>${slot.hint}</span></div>
    </div>
  </div>`;
}

function colorwayField(colorway, index) {
  return `<div class="admin-colorway" data-colorway-index="${index}">
    <div class="admin-colorway__head">
      <span class="admin-colorway__title">
        <span class="admin-colorway__dot" style="background:${escapeHTML(colorway.hex)}"></span>
        Coloris ${index + 1}
      </span>
      ${index > 0 ? '<button class="admin-remove" type="button" data-remove-colorway>Supprimer</button>' : ''}
    </div>
    <div class="admin-fields admin-fields--3">
      <div class="admin-field">
        <label>Nom</label>
        <input type="text" data-colorway-field="name" value="${escapeHTML(colorway.name)}">
      </div>
      <div class="admin-field">
        <label>Identifiant</label>
        <input type="text" data-colorway-field="id" value="${escapeHTML(colorway.id)}">
      </div>
      <div class="admin-field">
        <label>Teinte (3D &amp; pastille)</label>
        <input type="color" data-colorway-field="hex" value="${escapeHTML(colorway.hex)}">
      </div>
      <div class="admin-field">
        <label>Image face</label>
        <input type="text" data-colorway-image="front" value="${escapeHTML(colorway.images.front || '')}" placeholder="aucune (utilise la 3D)">
      </div>
      <div class="admin-field">
        <label>Image dos</label>
        <input type="text" data-colorway-image="back" value="${escapeHTML(colorway.images.back || '')}" placeholder="aucune">
      </div>
      <div class="admin-field">
        <label>Image détail</label>
        <input type="text" data-colorway-image="detail" value="${escapeHTML(colorway.images.detail || '')}" placeholder="—">
      </div>
    </div>
  </div>`;
}

/* ---------- Liaison des champs ------------------------------------------ */
let saveTimer;
function markDirty() {
  state.dirty = true;
  if (el.saveState) {
    el.saveState.textContent = 'Modifications non enregistrées.';
    el.saveState.classList.add('is-dirty');
  }
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => persistDraft(true), 900);
}

function persistDraft(silent = false) {
  if (!state.catalog) return;
  const ok = draftStorage.save(toPayload());
  state.dirty = false;
  if (el.saveState) {
    el.saveState.textContent = ok
      ? `Brouillon enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.`
      : 'Stockage local indisponible : exportez le JSON.';
    el.saveState.classList.toggle('is-dirty', !ok);
  }
  if (!silent) toast(ok ? 'Brouillon enregistré dans ce navigateur.' : 'Stockage local indisponible.');
}

function bindForm(product) {
  const form = el.editor.querySelector('[data-form]');
  if (!form) return;

  form.addEventListener('input', (event) => {
    const target = event.target;
    if (target.matches('[data-bind-check]')) {
      product[target.dataset.bindCheck] = target.checked;
      markDirty();
      return;
    }
    if (target.matches('[data-bind]')) {
      const key = target.dataset.bind;
      const value = target.value;
      if (key === 'care') {
        product.care = value.split('·').map((item) => item.trim()).filter(Boolean);
      } else if (key === 'frames360') {
        const lines = value.split('\n').map((item) => item.trim()).filter(Boolean);
        product.frames360 = lines.length >= 2 ? lines : null;
      } else if (key === 'price') {
        const num = Number(value);
        product.price = value.trim() === '' || num <= 0 ? null : num;
      } else if (key === 'category') {
        product.category = value;
        product.categoryLabel = categoryLabelFor(value);
      } else {
        product[key] = value;
      }
      markDirty();
      if (key === 'name' || key === 'price' || key === 'category' || key === 'catalogType') {
        renderList();
      }
      return;
    }
    if (target.matches('[data-base-image]')) {
      product.images[target.dataset.baseImage] = target.value.trim();
      const preview = target.closest('.admin-image')?.querySelector('.admin-image__preview');
      if (preview) {
        const val = target.value.trim();
        preview.innerHTML = val ? `<img src="../${escapeHTML(val)}" alt="">` : '<span>Aucune image</span>';
      }
      markDirty();
      renderList();
      return;
    }
    if (target.matches('[data-colorway-field]')) {
      const index = Number(target.closest('[data-colorway-index]').dataset.colorwayIndex);
      const colorway = product.colorways[index];
      if (!colorway) return;
      colorway[target.dataset.colorwayField] = target.value;
      if (target.dataset.colorwayField === 'hex') {
        const dot = target.closest('.admin-colorway')?.querySelector('.admin-colorway__dot');
        if (dot) dot.style.background = target.value;
      }
      markDirty();
      return;
    }
    if (target.matches('[data-colorway-image]')) {
      const index = Number(target.closest('[data-colorway-index]').dataset.colorwayIndex);
      const colorway = product.colorways[index];
      if (!colorway) return;
      colorway.images[target.dataset.colorwayImage] = target.value.trim();
      markDirty();
      return;
    }
    if (target.matches('[data-size-offered]')) {
      const entry = product.sizes.find((size) => size.label === target.dataset.sizeOffered);
      if (entry) entry.offered = target.checked;
      target.closest('.admin-size')?.classList.toggle('is-off', !target.checked);
      markDirty();
      return;
    }
    if (target.matches('[data-size-stock]')) {
      const entry = product.sizes.find((size) => size.label === target.dataset.sizeStock);
      if (entry) entry.stock = target.value === '' ? null : Math.max(0, Number(target.value) || 0);
      markDirty();
    }
  });

  form.addEventListener('change', (event) => {
    if (event.target.matches('[data-bind], [data-bind-check], [data-base-image], [data-colorway-field], [data-colorway-image], [data-size-offered], [data-size-stock]')) {
      persistDraft(true);
    }
  });

  form.addEventListener('click', (event) => {
    if (event.target.closest('[data-add-colorway]')) {
      product.colorways.push({
        id: `coloris-${Date.now().toString(36)}`,
        name: `Coloris ${product.colorways.length + 1}`,
        hex: '#d8cdb9',
        images: { front: '', back: '', side: '', detail: '' }
      });
      markDirty();
      renderEditor();
      return;
    }
    const removeButton = event.target.closest('[data-remove-colorway]');
    if (removeButton) {
      const index = Number(removeButton.closest('[data-colorway-index]').dataset.colorwayIndex);
      product.colorways.splice(index, 1);
      markDirty();
      renderEditor();
      return;
    }
    if (event.target.closest('[data-delete]')) {
      if (!window.confirm(`Supprimer « ${product.name} » ? Cette action retire la pièce du catalogue exporté.`)) return;
      state.catalog.products = state.catalog.products.filter((item) => item.id !== product.id);
      state.selectedId = state.catalog.products[0]?.id || null;
      markDirty();
      renderList();
      renderEditor();
    }
  });
}

/* ---------- Ordre sur le portant --------------------------------------- */
function setupDrag() {
  if (!el.list) return;
  let dragId = null;
  el.list.querySelectorAll('[draggable]').forEach((node) => {
    node.addEventListener('dragstart', (event) => {
      dragId = node.dataset.dragId;
      event.dataTransfer.effectAllowed = 'move';
      try { event.dataTransfer.setData('text/plain', dragId); } catch (_) { /* Safari */ }
      node.style.opacity = '0.5';
    });
    node.addEventListener('dragend', () => { node.style.opacity = ''; });
    node.addEventListener('dragover', (event) => { event.preventDefault(); });
    node.addEventListener('drop', (event) => {
      event.preventDefault();
      const targetId = node.dataset.dragId;
      if (!dragId || dragId === targetId) return;
      const products = state.catalog.products;
      const from = products.findIndex((product) => product.id === dragId);
      const to = products.findIndex((product) => product.id === targetId);
      if (from < 0 || to < 0) return;
      const [moved] = products.splice(from, 1);
      products.splice(to, 0, moved);
      products.forEach((product, index) => { product.rack = index; });
      markDirty();
      renderList();
      toast('Ordre du catalogue mis à jour.');
    });
  });
}

/* ---------- Actions globales ------------------------------------------- */
function addProduct() {
  const product = blankProduct();
  state.catalog.products.push(product);
  state.selectedId = product.id;
  markDirty();
  renderList();
  renderEditor();
  el.editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function exportJson() {
  const payload = toPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'products.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Fichier products.json exporté — remplacez data/products.json dans le dépôt.');
}

async function importJson(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.products)) throw new Error('Format inattendu');
    const products = data.products.map(toEditable).filter(Boolean);
    if (!products.length) throw new Error('Aucune pièce valide');
    state.catalog = {
      version: data.version || 3,
      brand: data.brand || state.catalog.brand,
      collections: data.collections || state.catalog.collections || [],
      sizes: data.sizes || ALL_SIZES,
      products
    };
    state.selectedId = products[0].id;
    markDirty();
    renderList();
    renderEditor();
    toast(`${products.length} pièce(s) importée(s).`);
  } catch (error) {
    toast(`Import impossible : ${error.message}`);
  }
}

function discardDraft() {
  if (!window.confirm('Revenir à la version publiée ? Les modifications non exportées seront perdues.')) return;
  draftStorage.clear();
  invalidateCatalog();
  loadPublished().then(({ payload, source }) => {
    state.source = source;
    state.catalog = {
      version: payload.version || 3,
      brand: payload.brand || { name: 'LalaHouse', city: 'Porto-Novo', whatsapp: '2290144603910' },
      collections: payload.collections || [],
      sizes: payload.sizes || ALL_SIZES,
      products: (payload.products || []).map(toEditable).filter(Boolean)
    };
    state.selectedId = state.catalog.products[0]?.id || null;
    state.dirty = false;
    if (el.saveState) { el.saveState.textContent = 'Version publiée chargée.'; el.saveState.classList.remove('is-dirty'); }
    renderList();
    renderEditor();
    toast('Catalogue publié rechargé.');
  });
}

/* ---------- Supabase --------------------------------------------------- */
function renderSupabase() {
  if (!el.supabaseAuth) return;
  if (!supabase) {
    el.supabaseAuth.innerHTML = '<p class="admin-auth-status">Non configuré. Renseignez <code>js/config/supabase.js</code> (URL + clé <em>anon</em>) et exécutez <code>supabase/schema.sql</code>.</p>';
    return;
  }
  if (state.session) {
    el.supabaseAuth.innerHTML = `<p class="admin-auth-status">Connecté : <strong>${escapeHTML(state.session.user?.email || 'administrateur')}</strong></p>`;
    el.supabaseActions.hidden = false;
    return;
  }
  el.supabaseAuth.innerHTML = `<form class="admin-auth-form" data-auth-form>
    <input type="email" name="email" placeholder="Adresse e-mail" autocomplete="username" required>
    <input type="password" name="password" placeholder="Mot de passe" autocomplete="current-password" required>
    <button class="admin-solid-btn admin-btn--full" type="submit">Se connecter</button>
  </form>
  <p class="admin-auth-status">La publication est réservée aux comptes authentifiés (RLS).</p>`;
  el.supabaseAuth.querySelector('[data-auth-form]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const { data: session, error } = await supabase.auth.signInWithPassword({
      email: String(data.get('email')),
      password: String(data.get('password'))
    });
    if (error) { toast(`Connexion impossible : ${error.message}`); return; }
    state.session = session.session;
    toast('Connexion réussie.');
    renderSupabase();
  });
  el.supabaseActions.hidden = true;
}

async function publishSupabase() {
  if (!supabase) return;
  const payload = toPayload();
  const { error } = await supabase.from(REMOTE_TABLE).upsert({ id: 'catalog', payload, updated_at: new Date().toISOString() });
  if (error) { toast(`Publication refusée : ${error.message}`); return; }
  toast('Catalogue publié sur Supabase.');
}

async function loadFromSupabase() {
  if (!supabase) return;
  const { data, error } = await supabase.from(REMOTE_TABLE).select('payload').eq('id', 'catalog').maybeSingle();
  if (error || !data?.payload) { toast('Aucun catalogue distant trouvé.'); return; }
  state.catalog = {
    ...state.catalog,
    ...data.payload,
    products: (data.payload.products || []).map(toEditable).filter(Boolean)
  };
  state.source = 'supabase';
  state.selectedId = state.catalog.products[0]?.id || null;
  renderList();
  renderEditor();
  toast('Catalogue distant rechargé.');
}

/* ---------- Démarrage -------------------------------------------------- */
async function boot() {
  const { payload, source } = await loadPublished();
  state.source = source;
  const draft = draftStorage.load();
  const base = draft && Array.isArray(draft.products) ? draft : payload;
  state.catalog = {
    version: base.version || 3,
    brand: base.brand || { name: 'LalaHouse', city: 'Porto-Novo', whatsapp: '2290144603910' },
    collections: base.collections || [],
    sizes: base.sizes || ALL_SIZES,
    products: (base.products || []).map(toEditable).filter(Boolean)
  };
  state.selectedId = state.catalog.products[0]?.id || null;
  if (draft) {
    if (el.saveState) { el.saveState.textContent = 'Brouillon local restauré.'; el.saveState.classList.add('is-dirty'); }
  } else if (el.saveState) {
    el.saveState.textContent = 'Aucune modification.';
  }

  renderList();
  renderEditor();
  renderSupabase();

  if (supabase) {
    const { data } = await supabase.auth.getSession();
    state.session = data?.session || null;
    renderSupabase();
  }

  el.list?.addEventListener('click', (event) => {
    const select = event.target.closest('[data-select]');
    if (!select) return;
    state.selectedId = select.dataset.select;
    renderList();
    renderEditor();
    if (window.innerWidth < 880) el.editor?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.querySelector('[data-add-product]')?.addEventListener('click', addProduct);
  document.querySelectorAll('[data-export]').forEach((button) => button.addEventListener('click', exportJson));
  document.querySelector('[data-save]')?.addEventListener('click', () => persistDraft(false));
  document.querySelector('[data-discard]')?.addEventListener('click', discardDraft);
  document.querySelector('[data-import]')?.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) importJson(file);
    event.target.value = '';
  });
  document.querySelector('[data-supabase-publish]')?.addEventListener('click', publishSupabase);
  document.querySelector('[data-supabase-load]')?.addEventListener('click', loadFromSupabase);
  document.querySelector('[data-supabase-signout]')?.addEventListener('click', async () => {
    await supabase?.auth.signOut();
    state.session = null;
    renderSupabase();
    toast('Déconnecté.');
  });

  const previewToggle = document.querySelector('[data-preview-toggle]');
  previewToggle?.addEventListener('click', () => {
    state.preview = !state.preview;
    setPreviewMode(state.preview);
    previewToggle.setAttribute('aria-pressed', String(state.preview));
    toast(state.preview
      ? 'Aperçu local activé : la boutique affiche votre brouillon dans ce navigateur.'
      : 'Aperçu local désactivé : la boutique affiche la version publiée.');
  });
  if (window.localStorage.getItem('lalahouse.catalog.preview') === '1') {
    state.preview = true;
    previewToggle?.setAttribute('aria-pressed', 'true');
  }

  window.addEventListener('beforeunload', (event) => {
    if (!state.dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

boot().catch((error) => {
  console.error(error);
  toast('Le back-office n’a pas pu charger le catalogue.');
});
