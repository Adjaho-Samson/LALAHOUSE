/* ==========================================================================
   LALAHOUSE — Primitives d'interface partagées
   Notifications, liens WhatsApp directs, balises <picture> AVIF/WebP, transitions.
   ========================================================================== */
import { escapeHTML, formatPrice } from './catalog.js';

export { escapeHTML };

export const WHATSAPP_NUMBER = '2290144603910';

export const messages = {
  general: 'Bonjour LalaHouse, je souhaite découvrir vos pièces et connaître les modalités de commande. Merci !',
  delivery: 'Bonjour LalaHouse, pourriez-vous me préciser les modalités et délais de livraison ou de retrait, s’il vous plaît ?',
  size: 'Bonjour LalaHouse, j’aimerais un conseil de taille avant de commander une pièce. Merci !'
};

export const cleanPhoneDigits = (value) => String(value || WHATSAPP_NUMBER).replace(/[^0-9]/g, '') || WHATSAPP_NUMBER;

export const whatsappLink = (message, number = WHATSAPP_NUMBER) =>
  `https://wa.me/${cleanPhoneDigits(number)}?text=${encodeURIComponent(message)}`;

/**
 * Ouvre WhatsApp de manière fiable sur desktop, iOS Safari et Android.
 * Retourne vrai si une fenêtre s'est ouverte ou si la navigation a été déclenchée.
 */
export function openWhatsApp(message, number = WHATSAPP_NUMBER) {
  const url = whatsappLink(message, number);
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    // Repli mobile si l'environnement bloque window.open après un délai asynchrone
    window.location.href = url;
  }
  return url;
}

/**
 * Construit le message WhatsApp structuré pour une commande directe depuis la fiche produit.
 */
export function buildProductWhatsAppMessage({ product, colorway, size }) {
  if (!product) return messages.general;
  const isIllustrative = product.catalogType === 'illustrative';
  const colorName = colorway?.name || product.colorways?.[0]?.name || 'Non précisé';
  const priceText = product.price
    ? formatPrice(product.price, product.currency)
    : (product.priceLabel || 'Modèle illustratif — tarif sur demande');
  const refText = product.sku ? `Nº ${product.sku} (${product.id})` : product.id;

  const lines = isIllustrative
    ? [
        'Bonjour LalaHouse,',
        'J’ai consulté ce modèle illustratif sur votre showroom numérique et je souhaite vérifier s’il existe une pièce disponible ou réalisable :',
        `• Pièce : ${product.name}`,
        `• Référence : ${refText}`,
        `• Coloris souhaité : ${colorName}`,
        `• Taille souhaitée : ${size}`,
        `• Statut : ${priceText}`,
        'Merci de me tenir informé(e) !'
      ]
    : [
        'Bonjour LalaHouse,',
        'Je souhaite commander la pièce suivante :',
        `• Pièce : ${product.name}`,
        `• Référence : ${refText}`,
        `• Coloris : ${colorName}`,
        `• Taille : ${size}`,
        `• Prix indiqué : ${priceText}`,
        'Pouvez-vous me confirmer la disponibilité ainsi que les modalités de livraison ou de retrait ? Merci !'
      ];

  return lines.join('\n');
}

/**
 * Génère un bloc <picture> optimisé (.avif + .webp + .jpg) pour tout chemin rack/éditorial local.
 */
export function pictureMarkup(src, {
  alt = '',
  width = 896,
  height = 1200,
  sizes = '(max-width: 720px) 62vw, 320px',
  loading = 'lazy',
  draggable = true,
  useSmall = true,
  className = ''
} = {}) {
  if (!src) return '';
  const match = src.match(/^(assets\/images\/.+)\.(jpe?g|png)$/i);
  const imgAttrs = `src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" width="${width}" height="${height}" loading="${loading}" decoding="async"${draggable ? '' : ' draggable="false"'}${className ? ` class="${escapeHTML(className)}"` : ''}`;

  if (!match) {
    return `<img ${imgAttrs}>`;
  }

  const base = match[1];
  const ext = match[2];
  const avifFull = `${base}.avif`;
  const webpFull = `${base}.webp`;
  const webpSmall = useSmall ? `${base}-560.webp` : null;
  const jpgSmall = useSmall ? `${base}-560.${ext}` : null;

  const webpSrcset = webpSmall ? `${webpSmall} 560w, ${webpFull} 896w` : webpFull;
  const jpgSrcset = jpgSmall ? ` srcset="${escapeHTML(jpgSmall)} 560w, ${escapeHTML(src)} 896w" sizes="${escapeHTML(sizes)}"` : '';

  return `<picture>
    <source type="image/avif" srcset="${escapeHTML(avifFull)}">
    <source type="image/webp" srcset="${escapeHTML(webpSrcset)}" sizes="${escapeHTML(sizes)}">
    <img ${imgAttrs}${jpgSrcset}>
  </picture>`;
}

let toastTimer;
export function showToast(message, duration = 3600) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), duration);
}

/** Images qui ne se chargent pas : on garde la mise en page et on signale. */
export function watchBrokenImages() {
  document.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement) {
      event.target.classList.add('image-unavailable');
      const empty = event.target.closest('[data-viewer-stage]')?.querySelector('[data-viewer-empty]');
      if (empty) empty.hidden = false;
    }
  }, true);
}

/** Transition fluide : la pièce quitte le portant et rejoint le visualiseur. */
export function flyCloth({ src, from, to, onDone, duration = 640 }) {
  const layer = document.querySelector('[data-flying]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!layer || typeof layer.animate !== 'function' || !src || !from || !to || from.width < 4 || to.width < 4 || reduce) {
    onDone?.();
    return;
  }
  const fromW = Math.max(60, from.width);
  const toW = Math.max(40, to.width);
  if (layer._animation) {
    try { layer._animation.cancel(); } catch (_) { /* déjà terminée */ }
    layer._animation = null;
  }
  layer.style.backgroundImage = `url("${src}")`;
  layer.style.left = '0px';
  layer.style.top = '0px';
  layer.style.width = `${fromW}px`;
  layer.style.height = `${from.height}px`;
  layer.style.transform = `translate(${from.left}px, ${from.top}px)`;
  layer.style.opacity = '1';
  layer.classList.add('is-on');
  const dx = to.left + (to.width - fromW) / 2 - from.left;
  const dy = to.top + (to.height - from.height) / 2 - from.top;
  const scale = toW / fromW;
  const durationMs = Math.max(300, Math.min(duration, 780));
  layer._animation = layer.animate([
    { transform: `translate(${from.left}px, ${from.top}px) scale(1)`, opacity: 1 },
    { transform: `translate(${from.left + dx * 0.7}px, ${from.top + dy * 0.7}px) scale(${1 + (scale - 1) * 0.6})`, opacity: 0.92, offset: 0.7 },
    { transform: `translate(${from.left + dx}px, ${from.top + dy}px) scale(${scale})`, opacity: 0.08 }
  ], { duration: durationMs, easing: 'cubic-bezier(0.2, 0.7, 0.25, 1)', fill: 'forwards' });

  layer._animation.finished.then(() => {
    layer._animation = null;
    layer.classList.remove('is-on');
    layer.style.backgroundImage = '';
    onDone?.();
  }).catch(() => {
    layer._animation = null;
    layer.classList.remove('is-on');
    layer.style.backgroundImage = '';
    onDone?.();
  });
}
