/* ==========================================================================
   LALAHOUSE — Sélection (panier)
   La sélection est mémorisée localement, puis transformée en message WhatsApp
   structuré : le site ne réalise aucun paiement et n'envoie aucune commande.
   ========================================================================== */
import { formatPrice, escapeHTML } from './catalog.js';
import { openWhatsApp, showToast } from './ui.js';

const KEY = 'lalahouse.cart.v1';

let items = [];
let catalogRef = null;
const listeners = new Set();

const read = () => {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.productId) : [];
  } catch (_) {
    return [];
  }
};

const persist = () => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch (_) { /* mode privé : la sélection reste en mémoire */ }
  listeners.forEach((listener) => listener(items.slice()));
};

export function initCart(catalog) {
  catalogRef = catalog;
  items = read();
  // On écarte les références qui n'existent plus dans le catalogue publié.
  items = items.filter((item) => catalog.products.some((product) => product.id === item.productId));
  persist();
  return items;
}

export function onCartChange(listener) {
  listeners.add(listener);
  listener(items.slice());
  return () => listeners.delete(listener);
}

export const getCart = () => items.slice();
export const cartCount = () => items.reduce((total, item) => total + (item.quantity || 1), 0);

function findProduct(productId) {
  return catalogRef?.products.find((product) => product.id === productId) || null;
}

function resolveColor(product, colorId) {
  if (!product) return null;
  return product.colorways.find((colorway) => colorway.id === colorId) || product.colorways[0] || null;
}

export const lineTotal = (item) => {
  const product = findProduct(item.productId);
  return product ? product.price * (item.quantity || 1) : 0;
};

export const cartTotal = () => items.reduce((total, item) => total + lineTotal(item), 0);

export function addItem({ productId, colorId, size, quantity = 1 }) {
  const product = findProduct(productId);
  if (!product) return false;
  const existing = items.find((item) => item.productId === productId && item.colorId === colorId && item.size === size);
  if (existing) existing.quantity = Math.min(10, (existing.quantity || 1) + quantity);
  else items.push({ productId, colorId, size, quantity: Math.min(10, Math.max(1, quantity)), addedAt: Date.now() });
  persist();
  return true;
}

export function updateQuantity(index, quantity) {
  const item = items[index];
  if (!item) return;
  const next = Math.max(0, Math.min(10, quantity));
  if (next === 0) items.splice(index, 1);
  else item.quantity = next;
  persist();
}

export function removeItem(index) {
  items.splice(index, 1);
  persist();
}

export function clearCart() {
  items = [];
  persist();
}

/** Message WhatsApp : la référence, la couleur et la taille restent vérifiables. */
export function buildOrderMessage(extra = '') {
  if (!items.length) return '';
  const lines = items.map((item) => {
    const product = findProduct(item.productId);
    if (!product) return '';
    const color = resolveColor(product, item.colorId);
    const qty = item.quantity || 1;
    return `• ${product.name} — réf. ${product.sku || product.id}\n  Couleur : ${color ? color.name : 'à préciser'} · Taille : ${item.size || 'à préciser'} · Quantité : ${qty}\n  Prix unitaire : ${formatPrice(product.price, product.currency)}\n  Photo : ${new URL(color?.images?.front || product.images.front, document.baseURI).href}`;
  }).filter(Boolean);

  return `Bonjour LalaHouse,\n\nJe souhaite réserver les pièces suivantes :\n\n${lines.join('\n\n')}\n\nTotal indicatif : ${formatPrice(cartTotal())}\n\nMerci de me confirmer la disponibilité, les tailles et les modalités de livraison ou de retrait.${extra ? `\n\n${extra}` : ''}\n\nAucun paiement n’a été effectué sur le site.`;
}

export function checkout() {
  if (!items.length) return;
  const message = buildOrderMessage();
  showToast('Ouverture de WhatsApp avec votre sélection…');
  openWhatsApp(message);
}

/* --------------------------------------------------------------------------
   Rendu du tiroir
   -------------------------------------------------------------------------- */
export function initCartUI({ onOpenViewer } = {}) {
  const drawer = document.getElementById('cart-drawer');
  const panel = drawer?.querySelector('.cart-panel');
  const body = drawer?.querySelector('[data-cart-body]');
  const foot = drawer?.querySelector('[data-cart-foot]');
  const trigger = document.querySelector('[data-cart-open]');
  const countBadge = document.querySelector('[data-cart-count]');
  if (!drawer || !body || !foot) return;

  let lastFocus = null;

  function render() {
    const count = cartCount();
    if (countBadge) {
      countBadge.textContent = String(count);
      countBadge.hidden = count === 0;
      trigger?.setAttribute('aria-label', `Ouvrir le panier, ${count} article${count > 1 ? 's' : ''}`);
    }

    if (!items.length) {
      body.innerHTML = `<div class="cart-empty">
        <span aria-hidden="true">✦</span>
        <p>Votre sélection est vide.<br>Décrochez une pièce du portant pour commencer.</p>
        <a class="link-arrow" href="#boutique" data-cart-close-link>Voir le portant <span aria-hidden="true">→</span></a>
      </div>`;
      foot.innerHTML = '';
      return;
    }

    body.innerHTML = items.map((item, index) => {
      const product = findProduct(item.productId);
      if (!product) return '';
      const color = resolveColor(product, item.colorId);
      const image = color?.images?.front || product.images.front;
      const total = lineTotal(item);
      return `<article class="cart-item" data-index="${index}">
        <div class="cart-item__media"><img src="${escapeHTML(image)}" alt="${escapeHTML(`${product.name}, coloris ${color?.name || ''}`)}" width="68" height="88" loading="lazy" decoding="async"></div>
        <div class="cart-item__info">
          <b>${escapeHTML(product.name)}</b>
          <span>Réf. ${escapeHTML(product.sku || product.id)}</span>
          <span>Couleur · ${escapeHTML(color?.name || 'à préciser')}</span>
          <span>Taille · ${escapeHTML(item.size || 'à préciser')}</span>
          <span class="cart-item__price">${formatPrice(total, product.currency)}</span>
        </div>
        <div class="cart-item__actions">
          <div class="cart-item__qty">
            <button type="button" data-cart-dec="${index}" aria-label="Diminuer la quantité de ${escapeHTML(product.name)}">−</button>
            <span aria-live="polite">${item.quantity}</span>
            <button type="button" data-cart-inc="${index}" aria-label="Augmenter la quantité de ${escapeHTML(product.name)}">+</button>
          </div>
          <button type="button" class="cart-item__remove" data-cart-remove="${index}">Retirer</button>
        </div>
      </article>`;
    }).join('');

    foot.innerHTML = `
      <div class="cart-total"><span>Total indicatif</span><strong>${formatPrice(cartTotal())}</strong></div>
      <p>Les prix sont ceux affichés sur le site. La disponibilité, la livraison et le règlement sont confirmés sur WhatsApp — aucun paiement n’est effectué ici.</p>
      <button class="btn btn-solid" type="button" data-cart-checkout>Envoyer la sélection sur WhatsApp <span aria-hidden="true">↗</span></button>
      <button class="btn btn-line" type="button" data-cart-continue>Continuer la sélection</button>`;
  }

  function open() {
    lastFocus = document.activeElement;
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('cart-open');
    render();
    window.requestAnimationFrame(() => panel?.focus());
  }

  function close() {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('cart-open');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  trigger?.addEventListener('click', open);
  drawer.addEventListener('click', (event) => {
    if (event.target === drawer) { close(); return; }
    if (event.target.closest('[data-cart-close]')) { close(); return; }
    if (event.target.closest('[data-cart-close-link]')) { close(); return; }
    if (event.target.closest('[data-cart-continue]')) { close(); return; }
    if (event.target.closest('[data-cart-checkout]')) { checkout(); return; }

    const inc = event.target.closest('[data-cart-inc]');
    if (inc) { const i = Number(inc.dataset.cartInc); updateQuantity(i, (items[i]?.quantity || 0) + 1); return; }
    const dec = event.target.closest('[data-cart-dec]');
    if (dec) { const i = Number(dec.dataset.cartDec); updateQuantity(i, (items[i]?.quantity || 1) - 1); return; }
    const remove = event.target.closest('[data-cart-remove]');
    if (remove) {
      const i = Number(remove.dataset.cartRemove);
      const product = findProduct(items[i]?.productId);
      removeItem(i);
      showToast(product ? `${product.name} retiré de la sélection.` : 'Pièce retirée de la sélection.');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drawer.classList.contains('is-open')) close();
  });

  onCartChange(render);

  return { open, close, render, panel };
}

export { findProduct, resolveColor };
