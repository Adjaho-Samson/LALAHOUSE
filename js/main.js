/* ==========================================================================
   LALAHOUSE — Entrée du showroom
   Charge le catalogue, monte le portant interactif, le visualiseur 3D et
   le configurateur de commande directe WhatsApp (sans panier ni paiement).
   ========================================================================== */
import { loadCatalog, escapeHTML } from './catalog.js';
import { initRack } from './rack.js';
import { initViewer } from './viewer.js';
import { openWhatsApp, messages, showToast, watchBrokenImages, pictureMarkup, WHATSAPP_NUMBER } from './ui.js';
import {
  revealOnScroll,
  scrollTriggerRefresh,
  animateRackEntrance,
  hasGSAP,
  prefersReducedMotion,
  gsapLib,
  ScrollTriggerLib
} from './lib/motion.js';

const menuToggle = document.querySelector('.menu-toggle');
const nav = document.getElementById('primary-nav');
const header = document.querySelector('.site-header');
const pageRegions = ['main', '.site-footer', '.whatsapp-float']
  .map((selector) => document.querySelector(selector))
  .filter(Boolean);

/* ---------- Menu mobile --------------------------------------------------- */
function setMenu(open) {
  if (!menuToggle || !nav) return;
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  menuToggle.classList.toggle('is-open', open);
  nav.classList.toggle('is-open', open);
  document.body.classList.toggle('menu-open', open);
  const label = menuToggle.querySelector('.menu-toggle-label');
  if (label) label.textContent = open ? 'Fermer' : 'Menu';
  pageRegions.forEach((region) => {
    if (open) region.setAttribute('inert', '');
    else region.removeAttribute('inert');
  });
  if (open) {
    window.requestAnimationFrame(() => {
      if (nav.classList.contains('is-open')) nav.querySelector('.nav-list a')?.focus();
    });
  } else if (nav.contains(document.activeElement)) {
    menuToggle.focus();
  }
}

menuToggle?.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
document.querySelector('.brand')?.addEventListener('click', () => setMenu(false));
nav?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && document.body.classList.contains('menu-open')) setMenu(false);
});
window.addEventListener('resize', () => {
  if (window.innerWidth > 900 && document.body.classList.contains('menu-open')) setMenu(false);
});

/* ---------- En-tête au défilement --------------------------------------- */
const updateHeader = () => header?.classList.toggle('is-scrolled', window.scrollY > 8);
window.addEventListener('scroll', updateHeader, { passive: true });
updateHeader();

/* ---------- Lien de navigation actif ------------------------------------ */
const navAnchors = [...document.querySelectorAll('.nav-list a[href^="#"]')].filter((link) => (link.getAttribute('href') || '').length > 1);
const sections = navAnchors.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
const markActive = () => {
  if (!sections.length) return;
  const offset = window.scrollY + 140;
  let current = sections[0];
  sections.forEach((section) => { if (section.offsetTop <= offset) current = section; });
  navAnchors.forEach((link) => {
    const active = link.getAttribute('href') === `#${current.id}`;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
};
window.addEventListener('scroll', markActive, { passive: true });

/* ---------- Rendu des capsules 3D (hors portant) ------------------------ */
function renderCapsules3D(catalog) {
  const host = document.querySelector('[data-capsules-grid]');
  if (!host) return;
  const capsules = catalog.products.filter((p) => !p.showOnRack && p.model3d);
  if (!capsules.length) {
    host.closest('[data-capsules-wrap]')?.setAttribute('hidden', '');
    return;
  }
  host.innerHTML = capsules.map((product) => {
    const poster = product.images?.front;
    const visual = poster
      ? pictureMarkup(poster, {
          alt: product.alt,
          width: 928,
          height: 1152,
          sizes: '(max-width: 720px) 90vw, 280px',
          loading: 'lazy',
          useSmall: true
        })
      : `<div class="capsule-3d-stage" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="44" height="44"><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 3"/><ellipse cx="32" cy="32" rx="22" ry="9" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="32" cy="32" r="3" fill="currentColor"/></svg>
          <span>Objet 3D · 360°</span>
        </div>`;

    return `<article class="capsule-card reveal">
      <button class="capsule-card__media" type="button" data-open-product="${escapeHTML(product.id)}" aria-label="Explorer ${escapeHTML(product.name)} en 3D">
        ${visual}
        <span class="capsule-card__pill">Modèle 3D · Illustratif</span>
      </button>
      <div class="capsule-card__body">
        <span class="capsule-card__cat">Nº ${escapeHTML(product.sku || '—')} · ${escapeHTML(product.categoryLabel)}</span>
        <h3>${escapeHTML(product.name)}</h3>
        <p>${escapeHTML(product.description)}</p>
        <button class="order-btn" type="button" data-open-product="${escapeHTML(product.id)}">Explorer en 3D <span aria-hidden="true">↗</span></button>
      </div>
    </article>`;
  }).join('');
}

/* ---------- Initialisation ---------------------------------------------- */
async function boot() {
  const catalog = await loadCatalog();
  const whatsappNumber = catalog?.brand?.whatsapp || WHATSAPP_NUMBER;

  // Compteurs de filtres
  document.querySelectorAll('[data-count]').forEach((node) => {
    const filter = node.dataset.count;
    let total = 0;
    if (filter === 'all') total = catalog.products.filter((p) => p.showOnRack).length;
    else if (filter === 'boutique') total = catalog.products.filter((p) => p.catalogType === 'boutique').length;
    else total = catalog.products.filter((p) => p.category === filter).length;
    node.textContent = String(total).padStart(2, '0');
  });

  if (!catalog.products.length) {
    const status = document.getElementById('shop-status');
    if (status) status.textContent = 'Le vestiaire se prépare';
  }

  let rack = null;
  const viewer = initViewer({
    catalog,
    onClose: () => rack?.clearLeaving?.()
  });

  rack = initRack({
    catalog,
    onSelect: (product, node) => viewer?.open(product, node?.querySelector('.rack-garment__cloth'))
  });

  renderCapsules3D(catalog);

  // Liens sociaux dynamiques s'ils sont renseignés dans data/products.json
  const socialHost = document.querySelector('[data-footer-socials]');
  if (socialHost && Array.isArray(catalog.brand?.socials) && catalog.brand.socials.length) {
    socialHost.innerHTML = catalog.brand.socials
      .filter((s) => s && s.url && s.label)
      .map((s) => `<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)} ↗</a>`)
      .join('');
    socialHost.hidden = false;
  }

  // Ouverture des fiches (index, capsules 3D) & filtres collections
  document.addEventListener('click', (event) => {
    const openButton = event.target.closest('[data-open-product]');
    if (openButton) {
      const product = catalog.products.find((item) => item.id === openButton.dataset.openProduct);
      const media = openButton.closest('.creation-image, .capsule-card__media') || openButton;
      viewer?.open(product, media);
      return;
    }

    const categoryLink = event.target.closest('[data-category-link]');
    if (categoryLink) {
      rack?.setCategory(categoryLink.dataset.categoryLink);
      return;
    }

    if (event.target.closest('[data-size-guide]')) {
      event.preventDefault();
      const dialog = document.getElementById('size-dialog');
      if (!dialog) return;
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      return;
    }

    if (event.target.closest('[data-size-close]')) {
      const dialog = document.getElementById('size-dialog');
      if (!dialog) return;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  });

  // Tous les déclencheurs WhatsApp génériques
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-whatsapp]');
    if (!link) return;
    event.preventDefault();
    openWhatsApp(messages[link.dataset.whatsapp] || messages.general, whatsappNumber);
    if (document.body.classList.contains('menu-open')) setMenu(false);
  });

  // Révélations GSAP
  if (!prefersReducedMotion()) document.documentElement.classList.add('js-anim');
  revealOnScroll(document);
  animateRackEntrance(document.querySelector('[data-rack-track]'));
  document.addEventListener('lalahouse:index-rendered', () => revealOnScroll(document));

  window.addEventListener('error', () => {
    document.documentElement.classList.remove('js-anim');
    document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  }, { once: true });

  if (hasGSAP && !prefersReducedMotion()) {
    const lines = document.querySelectorAll('.hero-line > span');
    if (lines.length) {
      gsapLib.from(lines, { yPercent: 112, duration: 1.1, ease: 'power4.out', stagger: 0.1, delay: 0.1 });
    }
    const fades = document.querySelectorAll('.hero-fade');
    if (fades.length) {
      gsapLib.from(fades, { opacity: 0, y: 20, duration: 0.85, ease: 'power3.out', stagger: 0.08, delay: 0.42 });
    }
    const heroImg = document.querySelector('.hero-media img');
    if (heroImg && ScrollTriggerLib) {
      gsapLib.to(heroImg, {
        yPercent: 10,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true }
      });
    }
    scrollTriggerRefresh();
  }

  // Données structurées SEO honnêtes (prix uniquement pour les pièces réelles à prix public)
  const schema = document.createElement('script');
  schema.type = 'application/ld+json';
  schema.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Vestiaire LalaHouse',
    itemListElement: catalog.products
      .filter((p) => p.catalogType === 'boutique' && p.price)
      .map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: {
          '@type': 'Product',
          name: product.name,
          sku: product.sku || product.id,
          image: product.images.front ? new URL(product.images.front, document.baseURI).href : undefined,
          description: product.description,
          brand: { '@type': 'Brand', name: 'LalaHouse' },
          offers: {
            '@type': 'Offer',
            price: product.price,
            priceCurrency: product.currency,
            availability: 'https://schema.org/PreOrder',
            url: new URL('#boutique', document.baseURI).href
          }
        }
      }))
  });
  document.head.appendChild(schema);

  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  watchBrokenImages();
  markActive();
  scrollTriggerRefresh();
}

boot().catch((error) => {
  console.error('LalaHouse — initialisation partielle', error);
  const status = document.getElementById('shop-status');
  if (status) status.textContent = 'Catalogue indisponible';
  document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  showToast('Le catalogue n’a pas pu être chargé. Écrivez-nous sur WhatsApp pour recevoir la sélection.');
});
