/* ==========================================================================
   LALAHOUSE — Entrée du site
   Charge le catalogue, monte le portant, le visualiseur, le panier, puis les
   interactions éditoriales. Aucun état n'est simulé : si une donnée manque,
   l'interface l'indique et propose WhatsApp.
   ========================================================================== */
import { loadCatalog } from './catalog.js';
import { initRack } from './rack.js';
import { initViewer } from './viewer.js';
import { initCart, initCartUI, onCartChange, cartCount } from './cart.js';
import { openWhatsApp, messages, showToast, watchBrokenImages } from './ui.js';
import { revealOnScroll, scrollTriggerRefresh, hasGSAP, prefersReducedMotion, gsapLib, ScrollTriggerLib } from './lib/motion.js';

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

/* ---------- Initialisation ---------------------------------------------- */
async function boot() {
  const catalog = await loadCatalog();

  // Compteurs de famille
  document.querySelectorAll('[data-count]').forEach((node) => {
    const category = node.dataset.count;
    const total = category === 'all' ? catalog.products.length : catalog.products.filter((product) => product.category === category).length;
    node.textContent = String(total).padStart(2, '0');
  });

  if (!catalog.products.length) {
    const status = document.getElementById('shop-status');
    if (status) status.textContent = 'Le vestiaire se prépare';
  }

  initCart(catalog);
  const cartUI = initCartUI();

  const viewer = initViewer({ catalog });
  const rack = initRack({
    catalog,
    onSelect: (product, node) => viewer?.open(product, node?.querySelector('.rack-garment__cloth'))
  });

  // Vue index : chaque carte ouvre le visualiseur avec la même transition.
  document.addEventListener('click', (event) => {
    const openButton = event.target.closest('[data-open-product]');
    if (openButton) {
      const product = catalog.products.find((item) => item.id === openButton.dataset.openProduct);
      const media = openButton.closest('.creation-image') || openButton;
      viewer?.open(product, media);
      return;
    }
    const categoryLink = event.target.closest('[data-category-link]');
    if (categoryLink) {
      rack?.setCategory(categoryLink.dataset.categoryLink);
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
    if (event.target.closest('[data-cart-close]') || event.target.closest('[data-cart-close-link]')) {
      cartUI?.close();
    }
  });

  // WhatsApp : un seul point d'entrée pour tous les liens [data-whatsapp].
  document.addEventListener('click', (event) => {
    const link = event.target.closest('[data-whatsapp]');
    if (!link) return;
    event.preventDefault();
    openWhatsApp(messages[link.dataset.whatsapp] || messages.general);
    if (document.body.classList.contains('menu-open')) setMenu(false);
  });

  // Badge du panier
  onCartChange(() => {
    const badge = document.querySelector('[data-cart-open]');
    if (badge && cartCount() > 0) badge.dataset.hasItems = 'true';
  });

  // Révélations au défilement
  if (!prefersReducedMotion()) document.documentElement.classList.add('js-anim');
  revealOnScroll(document);
  document.addEventListener('lalahouse:index-rendered', () => revealOnScroll(document));
  window.addEventListener('error', () => {
    document.documentElement.classList.remove('js-anim');
    document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  }, { once: true });

  // Hero : entrée séquencée si GSAP est disponible.
  if (hasGSAP && !prefersReducedMotion()) {
    const lines = document.querySelectorAll('.hero-line > span');
    if (lines.length) {
      gsapLib.from(lines, { yPercent: 112, duration: 1.25, ease: 'power4.out', stagger: 0.12, delay: 0.15 });
    }
    const fades = document.querySelectorAll('.hero-fade');
    if (fades.length) {
      gsapLib.from(fades, { opacity: 0, y: 22, duration: 0.9, ease: 'power3.out', stagger: 0.1, delay: 0.5 });
    }
    const heroImg = document.querySelector('.hero-media img');
    if (heroImg && ScrollTriggerLib) {
      gsapLib.to(heroImg, {
        yPercent: 12,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true }
      });
    }
    scrollTriggerRefresh();
  }

  // SEO : données structurées produit cohérentes avec le catalogue publié.
  const schema = document.createElement('script');
  schema.type = 'application/ld+json';
  schema.textContent = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Sélection LalaHouse',
    itemListElement: catalog.products.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Product',
        name: product.name,
        sku: product.sku || product.id,
        image: new URL(product.images.front, document.baseURI).href,
        description: product.description,
        brand: { '@type': 'Brand', name: 'LalaHouse' },
        offers: {
          '@type': 'Offer',
          price: product.price,
          priceCurrency: product.currency,
          availability: 'https://schema.org/PreOrder',
          url: new URL(`#boutique`, document.baseURI).href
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
  // Le site reste lisible : on signale et on propose WhatsApp.
  console.error('LalaHouse — initialisation partielle', error);
  const status = document.getElementById('shop-status');
  if (status) status.textContent = 'Catalogue indisponible';
  document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  showToast('Le catalogue n’a pas pu être chargé. Écrivez-nous sur WhatsApp pour recevoir la sélection.');
});
