(() => {
  'use strict';

  const products = Array.isArray(window.LALAHOUSE_PRODUCTS) ? window.LALAHOUSE_PRODUCTS : [];
  const WHATSAPP_NUMBER = '2290144603910'; // Numéro WhatsApp confirmé par la propriétaire.

  const grid = document.getElementById('product-grid');
  const dialog = document.getElementById('product-dialog');
  const dialogContent = document.getElementById('dialog-content');
  const toast = document.getElementById('toast');
  const menuToggle = document.querySelector('.menu-toggle');
  const nav = document.getElementById('primary-nav');
  const header = document.querySelector('.site-header');
  const status = document.getElementById('shop-status');
  const pageRegions = ['main', '.site-footer', '.whatsapp-float']
    .map((selector) => document.querySelector(selector))
    .filter(Boolean);

  const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const money = new Intl.NumberFormat('fr-FR');

  let activeCategory = 'all';
  let toastTimer;
  let shareFile = null;
  let productRequest = 0;

  const formatPrice = (price) => `${money.format(price)} FCFA`;
  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const whatsappLink = (message) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  const messages = {
    general: 'Bonjour LalaHouse, je souhaite découvrir vos articles et connaître les modalités de commande. Merci !',
    delivery: 'Bonjour LalaHouse, pourriez-vous me préciser les modalités et délais de livraison ou de retrait, s’il vous plaît ?'
  };

  function openWhatsApp(message) {
    window.open(whatsappLink(message), '_blank', 'noopener,noreferrer');
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  /* ---------- Apparitions au défilement ---------- */
  let revealObserver = null;
  try {
    if ('IntersectionObserver' in window && !reduceMotion) {
      revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    }
  } catch (_) {
    revealObserver = null;
  }

  function observeReveals(scope = document) {
    if (!revealObserver) {
      scope.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
      return;
    }
    scope.querySelectorAll('.reveal:not(.is-visible)').forEach((node) => revealObserver.observe(node));
  }

  // Les animations ne masquent le contenu que lorsque l'observateur est réellement disponible.
  if (revealObserver) {
    document.documentElement.classList.add('js-anim');
    window.addEventListener('error', () => document.documentElement.classList.remove('js-anim'), { once: true });
  }

  /* ---------- Catalogue ---------- */
  function cardTemplate(product) {
    return `<article class="creation-card reveal" data-product-id="${escapeHTML(product.id)}">
      <button class="creation-image" type="button" data-open-product="${escapeHTML(product.id)}" aria-label="Voir le détail de ${escapeHTML(product.name)}">
        <img src="${escapeHTML(product.image)}" srcset="${escapeHTML(product.image.replace('.jpg', '-560.jpg'))} 560w, ${escapeHTML(product.image)} 928w" sizes="(max-width: 720px) 92vw, (max-width: 900px) 45vw, 420px" alt="${escapeHTML(product.alt)}" width="928" height="1152" loading="lazy" decoding="async">
        <span class="category-label">${escapeHTML(product.categoryLabel)}</span>
        <span class="creation-zoom" aria-hidden="true">Voir la pièce <b>↗</b></span>
      </button>
      <div class="creation-info">
        <div class="creation-top">
          <span>Nº ${escapeHTML(product.sku || '—')}</span>
          <span class="creation-avail"><i aria-hidden="true"></i>${escapeHTML(product.availability)}</span>
        </div>
        <h3>${escapeHTML(product.name)}</h3>
        <p>${escapeHTML(product.description)}</p>
        <div class="creation-actions">
          <p class="price-note"><span>Prix</span><strong>${formatPrice(product.price)}</strong></p>
          <button class="order-btn" type="button" data-open-product="${escapeHTML(product.id)}">Commander <span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </article>`;
  }

  function filteredProducts() {
    let result = products.filter((product) => activeCategory === 'all' || product.category === activeCategory);
    const price = document.getElementById('price-filter')?.value || 'all';
    if (price === 'under-10000') result = result.filter((product) => product.price < 10000);
    if (price === '10000-15000') result = result.filter((product) => product.price >= 10000 && product.price <= 15000);
    if (price === 'over-15000') result = result.filter((product) => product.price > 15000);
    const availability = document.getElementById('availability-filter')?.value || 'all';
    if (availability === 'available') result = result.filter((product) => product.availability === 'Disponible');
    if (availability === 'confirm') result = result.filter((product) => product.availability === 'À confirmer');
    const sort = document.getElementById('sort-products')?.value || 'featured';
    if (sort === 'price-asc') result = result.slice().sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') result = result.slice().sort((a, b) => b.price - a.price);
    return result;
  }

  function renderProducts() {
    if (!grid) return;
    const visible = filteredProducts();
    if (!visible.length) {
      grid.innerHTML = '<div class="empty-state"><span class="empty-mark" aria-hidden="true">—</span><h3>Aucun article dans cette sélection</h3><p>Essayez un autre filtre ou contactez-nous : nous vous aidons à trouver la pièce idéale.</p><button class="reset-filters" type="button">Réinitialiser les filtres</button></div>';
    } else {
      grid.innerHTML = visible.map(cardTemplate).join('');
      observeReveals(grid);
    }
    if (status) {
      const count = visible.length;
      status.textContent = `${count} pièce${count > 1 ? 's' : ''} affichée${count > 1 ? 's' : ''}`;
    }
  }

  function syncCounts() {
    document.querySelectorAll('[data-count]').forEach((node) => {
      const category = node.dataset.count;
      const total = category === 'all'
        ? products.length
        : products.filter((product) => product.category === category).length;
      node.textContent = String(total).padStart(2, '0');
    });
  }

  function syncFilterButtons(category) {
    document.querySelectorAll('.filter-button').forEach((button) => {
      const selected = button.dataset.filter === category;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function resetFilters() {
    activeCategory = 'all';
    syncFilterButtons('all');
    ['price-filter', 'availability-filter', 'sort-products'].forEach((id) => {
      const control = document.getElementById(id);
      if (control) control.value = id === 'sort-products' ? 'featured' : 'all';
    });
    renderProducts();
  }

  /* ---------- Fiche produit ---------- */
  function openProduct(id) {
    const product = products.find((item) => item.id === id);
    if (!product || !dialog || !dialogContent) return;

    shareFile = null;
    const request = ++productRequest;

    dialogContent.innerHTML = `<div class="modal-media">
        <img src="${escapeHTML(product.image)}" srcset="${escapeHTML(product.image.replace('.jpg', '-560.jpg'))} 560w, ${escapeHTML(product.image)} 928w" sizes="(max-width: 900px) 92vw, 480px" alt="${escapeHTML(product.alt)}" width="928" height="1152" decoding="async">
      </div>
      <div class="modal-body">
        <span class="category-label">${escapeHTML(product.categoryLabel)} · Nº ${escapeHTML(product.sku || '—')}</span>
        <h2 id="dialog-title">${escapeHTML(product.name)}</h2>
        <p class="modal-price">${formatPrice(product.price)}</p>
        <p class="modal-description">${escapeHTML(product.description)}</p>
        <ul class="modal-meta">
          <li><i aria-hidden="true">✦</i> Commande confirmée par WhatsApp</li>
          <li><i aria-hidden="true">↗</i> Livraison Porto-Novo &amp; Cotonou</li>
          <li><i aria-hidden="true">↘</i> Aucun paiement sur le site</li>
        </ul>
        <p class="modal-stock"><i aria-hidden="true"></i> Disponibilité à confirmer auprès de la boutique</p>
        <form class="order-form" id="order-form" data-product-id="${escapeHTML(product.id)}">
          <div class="form-row">
            <label class="field" for="order-size">Taille
              <select id="order-size" name="size" required>
                <option value="">Choisir</option>
                ${product.sizes.map((size) => `<option value="${escapeHTML(size)}">${escapeHTML(size)}</option>`).join('')}
                <option value="Autre">Autre / à préciser</option>
              </select>
            </label>
            <label class="field" for="order-color">Couleur
              <select id="order-color" name="color" required>
                <option value="">Choisir</option>
                ${product.colors.map((color) => `<option value="${escapeHTML(color)}">${escapeHTML(color)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="quantity-row">
            <label for="order-quantity">Quantité</label>
            <div class="quantity-control">
              <button type="button" data-quantity="minus" aria-label="Diminuer la quantité">−</button>
              <input id="order-quantity" name="quantity" type="number" min="1" max="10" value="1" inputmode="numeric">
              <button type="button" data-quantity="plus" aria-label="Augmenter la quantité">+</button>
            </div>
          </div>
          <p class="visual-disclaimer">Les visuels sont des images d’ambiance. Le modèle, la taille, la couleur et la disponibilité sont à confirmer par message.</p>
          <button class="btn btn-solid dialog-order" type="submit" data-intent="commander">Commander sur WhatsApp <span aria-hidden="true">↗</span></button>
          <button class="btn btn-line dialog-reserve" type="submit" data-intent="reserver">Réserver cet article <span aria-hidden="true">↗</span></button>
          <button class="btn btn-line dialog-share" type="submit" data-intent="share" hidden>Partager avec la photo <span aria-hidden="true">↗</span></button>
          <a class="photo-download" href="${escapeHTML(product.image)}" download="${escapeHTML(product.id)}.jpg">Télécharger la photo ↓</a>
          <p class="share-help">La commande WhatsApp inclut le lien de la photo, pas de pièce jointe automatique. Si le partage photo est proposé, choisissez WhatsApp puis le contact LalaHouse : +229 01 44 60 39 10. Selon l’appareil, le texte peut devoir être envoyé séparément.</p>
          <p class="no-payment">Aucun paiement n’est effectué sur le site.</p>
        </form>
      </div>`;

    // Préparer le fichier avant le clic pour préserver l’activation utilisateur du partage natif.
    if (navigator.canShare && navigator.share) {
      fetch(product.image).then((response) => {
        if (!response.ok) throw new Error('Photo indisponible');
        return response.blob();
      }).then((blob) => {
        const file = new File([blob], `${product.id}.jpg`, { type: blob.type || 'image/jpeg' });
        if (request !== productRequest || !navigator.canShare({ files: [file] })) return;
        shareFile = file;
        const button = dialogContent.querySelector('.dialog-share');
        if (button) button.hidden = false;
      }).catch(() => { /* Le lien photo et le téléchargement restent disponibles. */ });
    }

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    document.body.classList.add('dialog-open');
    dialog.querySelector('.modal-close')?.focus();
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    document.body.classList.remove('dialog-open');
  }

  async function handleOrder(event) {
    event.preventDefault();
    const form = event.target.closest('#order-form');
    if (!form || !form.reportValidity()) return;
    const product = products.find((item) => item.id === form.dataset.productId);
    if (!product) return;
    const data = new FormData(form);
    const intent = event.submitter?.dataset.intent || 'commander';
    if (intent === 'share' && shareFile) {
      const message = `Bonjour LalaHouse,\n\nJe souhaite commander cet article :\n\nProduit : ${product.name}\nRéférence : ${product.id}\nTaille : ${data.get('size')}\nCouleur : ${data.get('color')}\nQuantité : ${data.get('quantity')}\n\nMerci de me confirmer sa disponibilité et les modalités de livraison.`;
      try {
        await navigator.share({ files: [shareFile], text: message, title: product.name });
      } catch (error) {
        if (error.name !== 'AbortError') showToast('Partage indisponible. Utilisez la commande WhatsApp ou téléchargez la photo.');
      }
      return;
    }
    const verb = intent === 'reserver' ? 'réserver' : 'commander';
    const message = `Bonjour LalaHouse,\n\nJe souhaite ${verb} cet article :\n\nProduit : ${product.name}\nRéférence : ${product.id}\nPrix : ${formatPrice(product.price)}\nTaille : ${data.get('size')}\nCouleur : ${data.get('color')}\nQuantité : ${data.get('quantity')}\n\nPhoto de l’article : ${new URL(product.image, document.baseURI).href}\n\nMerci de me confirmer sa disponibilité et les modalités de livraison.\n\nJe note que la photo est un visuel d’ambiance et peut différer de l’article proposé.`;
    showToast('Ouverture de WhatsApp avec le lien de la photo…');
    closeDialog();
    openWhatsApp(message);
  }

  /* ---------- Menu mobile ---------- */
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

  /* ---------- Interactions globales ---------- */
  document.addEventListener('click', (event) => {
    const whatsapp = event.target.closest('[data-whatsapp]');
    if (whatsapp) {
      event.preventDefault();
      openWhatsApp(messages[whatsapp.dataset.whatsapp] || messages.general);
      if (document.body.classList.contains('menu-open')) setMenu(false);
      return;
    }

    const productButton = event.target.closest('[data-open-product]');
    if (productButton) {
      openProduct(productButton.dataset.openProduct);
      return;
    }

    const categoryLink = event.target.closest('[data-category-link]');
    if (categoryLink) {
      activeCategory = categoryLink.dataset.categoryLink;
      syncFilterButtons(activeCategory);
      renderProducts();
    }

    if (event.target.closest('.reset-filters')) resetFilters();
    if (event.target.closest('.modal-close')) closeDialog();

    const quantityButton = event.target.closest('[data-quantity]');
    if (quantityButton) {
      const input = document.getElementById('order-quantity');
      if (!input) return;
      const next = Number(input.value || 1) + (quantityButton.dataset.quantity === 'plus' ? 1 : -1);
      input.value = Math.max(1, Math.min(10, next));
    }

    if (event.target === dialog) closeDialog();
  });

  document.addEventListener('submit', (event) => {
    if (event.target.matches('#order-form')) handleOrder(event);
  });

  dialog?.addEventListener('close', () => document.body.classList.remove('dialog-open'));
  dialog?.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });

  document.querySelectorAll('.filter-button').forEach((button) => button.addEventListener('click', () => {
    activeCategory = button.dataset.filter;
    syncFilterButtons(activeCategory);
    renderProducts();
  }));
  ['price-filter', 'availability-filter', 'sort-products'].forEach((id) => document.getElementById(id)?.addEventListener('change', renderProducts));

  /* ---------- En-tête au défilement ---------- */
  const updateHeader = () => header?.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();

  /* ---------- Lien de navigation actif ---------- */
  const navAnchors = [...document.querySelectorAll('.nav-list a[href^="#"]')]
    .filter((link) => (link.getAttribute('href') || '').length > 1);
  const sections = navAnchors
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);
  const markActive = () => {
    if (!sections.length) return;
    const offset = window.scrollY + (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-h'), 10) || 76) + 80;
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
  markActive();

  /* ---------- Initialisation ---------- */
  syncCounts();
  renderProducts();
  observeReveals(document);
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  // Une image manquante ne doit jamais effacer le texte qui l'entoure.
  document.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement) event.target.classList.add('image-unavailable');
  }, true);
})();
