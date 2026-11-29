/* ==========================================================================
   LALAHOUSE — Primitives d'interface partagées
   Notifications, liens WhatsApp, images responsives, focus.
   ========================================================================== */
import { escapeHTML } from './catalog.js';

export { escapeHTML };

export const WHATSAPP_NUMBER = '2290144603910';

export const messages = {
  general: 'Bonjour LalaHouse, je souhaite découvrir vos articles et connaître les modalités de commande. Merci !',
  delivery: 'Bonjour LalaHouse, pourriez-vous me préciser les modalités et délais de livraison ou de retrait, s’il vous plaît ?',
  size: 'Bonjour LalaHouse, j’aimerais un conseil de taille avant de réserver une pièce. Merci !'
};

export const whatsappLink = (message) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

export function openWhatsApp(message) {
  window.open(whatsappLink(message), '_blank', 'noopener,noreferrer');
}

let toastTimer;
export function showToast(message, duration = 3400) {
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

/** Transition cinématographique : la pièce quitte le portant et rejoint sa cible. */
export function flyCloth({ src, from, to, onDone, duration = 760 }) {
  const layer = document.querySelector('[data-flying]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!layer || !src || !from || !to || reduce) {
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
  const durationMs = Math.max(320, Math.min(duration, 900));
  layer._animation = layer.animate([
    { transform: `translate(${from.left}px, ${from.top}px) scale(1)`, opacity: 1 },
    { transform: `translate(${from.left + dx * 0.7}px, ${from.top + dy * 0.7}px) scale(${1 + (scale - 1) * 0.6})`, opacity: 0.96, offset: 0.7 },
    { transform: `translate(${from.left + dx}px, ${from.top + dy}px) scale(${scale})`, opacity: 0.1 }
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
