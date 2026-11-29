/* ==========================================================================
   LALAHOUSE — Le portant interactif
   Objet physique simulé : barre, montants, cintres en bois, inertie naturelle.
   Souris, trackpad, molette horizontale, clavier et gestes tactiles.
   ========================================================================== */
import { escapeHTML, formatPrice } from './catalog.js';
import { showToast } from './ui.js';

// Hauteur du crochet de chaque visuel, mesurée sur les photos (0 = haut de l'image).
const HOOK_RATIO = {
  'rack-tee': 0.089,
  'rack-trousers': 0.058,
  'rack-set': 0.079
};

const BASE_TEE = HOOK_RATIO['rack-tee'];
const DEFAULT_HOOK = 0.08;

function hookFor(image) {
  if (!image) return DEFAULT_HOOK;
  const match = image.match(/rack-(tee|trousers|set)/);
  return match ? HOOK_RATIO[`rack-${match[1]}`] : DEFAULT_HOOK;
}

/** Le crochet des visuels est normalisé sur celui du t-shirt : la barre reste alignée. */
function hookOffsetFor(image) {
  return hookFor(image) - BASE_TEE;
}

export function initRack({ catalog, onSelect }) {
  const stage = document.querySelector('[data-rack-stage]');
  const track = document.querySelector('[data-rack-track]');
  const shell = document.querySelector('[data-rack-shell]');
  const caption = document.querySelector('[data-rack-caption]');
  const progress = document.querySelector('[data-rack-progress] i');
  const status = document.getElementById('shop-status');
  const hint = document.getElementById('rack-hint');
  const prev = document.querySelector('[data-rack-prev]');
  const next = document.querySelector('[data-rack-next]');
  const indexView = document.querySelector('[data-index-view]');
  const grid = document.getElementById('product-grid');
  const viewToggle = document.querySelector('[data-view-toggle]');
  if (!stage || !track) return null;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let products = [];
  let nodes = [];
  let category = 'all';
  let activeId = null;
  let x = 0;
  let targetX = 0;
  let velocity = 0;
  let itemW = 220;
  let step = 240;
  let clothH = 294;
  let stageW = 0;
  let maxScroll = 0;
  let dragging = false;
  let pointerId = null;
  let lastPointerX = 0;
  let lastMoveTime = 0;
  let pressedNode = null;
  let moved = 0;
  let rafId = null;
  let hasInteracted = false;
  let indexMode = false;
  let saveIndex = null;

  /* ---------- Mise en page ------------------------------------------------ */
  // Ratio réel des photographies (896 × 1200). La hauteur du vêtement en découle
  // exactement : le crochet reste donc aligné sur la barre, sans recadrage.
  const PHOTO_RATIO = 1200 / 896;

  function measure() {
    stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const railY = Math.round(Math.min(92, Math.max(46, stageH * 0.13)));
    const perView = stageW < 640 ? 1.62 : stageW < 1024 ? 2.5 : 3.4;
    const maxByHeight = (stageH - railY - 54) / PHOTO_RATIO;
    itemW = Math.round(Math.max(132, Math.min(stageW / perView, maxByHeight, 420)));
    clothH = Math.round(itemW * PHOTO_RATIO);
    step = Math.round(itemW * 1.1);
    const totalWidth = products.length * step + stageW * 0.4;
    maxScroll = Math.max(0, totalWidth - stageW - stageW * 0.18);
    stage.style.setProperty('--rack-item', `${itemW}px`);
    stage.style.setProperty('--cloth-h', `${clothH}px`);
    stage.style.setProperty('--rail-y', `${railY}px`);
    nodes.forEach((node) => { node.style.width = `${itemW}px`; });
    clampTarget();
    if (!dragging) { x = targetX; render(true); }
  }

  function clampTarget() {
    targetX = Math.min(0, Math.max(-maxScroll, targetX));
  }

  /* ---------- Rendu ------------------------------------------------------- */
  function render(immediate = false) {
    if (immediate) track.style.transform = `translate3d(${Math.round(x)}px,0,0)`;
    else track.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
  }

  function paintPositions() {
    nodes.forEach((node, index) => {
      node.style.setProperty('--x', `${Math.round(index * step + stageW * 0.16)}px`);
    });
  }

  function updateChrome() {
    if (!nodes.length) {
      if (status) status.textContent = 'Aucune pièce dans cette famille';
      if (caption) caption.textContent = '';
      if (progress) progress.style.transform = 'scaleX(0)';
      if (prev) prev.disabled = true;
      if (next) next.disabled = true;
      return;
    }
    if (status) {
      status.textContent = `${products.length} pièce${products.length > 1 ? 's' : ''} sur le portant`;
    }
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, -x / maxScroll)) : 0;
    if (progress) {
      progress.style.transform = `translateX(${ratio * (progress.parentElement.clientWidth * (1 - 0.28))}px)`;
    }
    if (prev) prev.disabled = x >= -4;
    if (next) next.disabled = x <= -maxScroll + 4;

    const active = products.find((product) => product.id === activeId) || products[0];
    if (caption && active) {
      const color = active.colorways[0];
      caption.textContent = `${active.name} — ${formatPrice(active.price, active.currency)} · ${color ? color.name : 'coloris à préciser'} · Nº ${active.sku || '—'}`;
    }
    nodes.forEach((node) => {
      const isActive = node.dataset.productId === active?.id;
      node.classList.toggle('is-active', isActive);
    });
  }

  /* ---------- Boucle inertielle ------------------------------------------ */
  const FRICTION = 0.9;
  const MIN_VELOCITY = 0.06;

  function loop() {
    if (!dragging) {
      if (Math.abs(velocity) > MIN_VELOCITY) {
        targetX += velocity;
        velocity *= FRICTION;
        clampTarget();
      } else {
        velocity = 0;
      }
      // Retour élastique si l'on a dépassé les extrémités.
      if (targetX > 0) { targetX = 0; velocity = 0; }
      if (targetX < -maxScroll) { targetX = -maxScroll; velocity = 0; }
      const delta = targetX - x;
      if (Math.abs(delta) > 0.15) {
        x += delta * 0.14;
        render();
      } else if (x !== targetX) {
        x = targetX;
        render();
      }
    }
    updateChromeSoft();
    rafId = window.requestAnimationFrame(loop);
  }

  function restartRig() {
    if (rafId !== null) { window.cancelAnimationFrame(rafId); rafId = null; }
    ensureLoop();
  }

  // Mise à jour légère pendant le défilement (progression, flèches).
  let chromeTick = 0;
  function updateChromeSoft() {
    chromeTick += 1;
    if (chromeTick % 6 !== 0) return;
    if (progress && maxScroll > 0) {
      const width = progress.parentElement.clientWidth;
      const ratio = Math.min(1, Math.max(0, -x / maxScroll));
      progress.style.transform = `translateX(${ratio * (width * 0.72)}px)`;
    }
    if (prev) prev.disabled = x >= -4;
    if (next) next.disabled = x <= -maxScroll + 4;
    if (!dragging && Math.abs(Math.abs(velocity) - 0) < 0.5 && saveIndex !== null && Math.abs(targetX - x) < 1) {
      try {
        window.sessionStorage.setItem('lalahouse.rack.index', String(products[saveIndex]?.id || ''));
      } catch (_) { /* stockage indisponible */ }
      saveIndex = null;
    }
  }

  function ensureLoop() {
    if (rafId === null) rafId = window.requestAnimationFrame(loop);
  }

  /* ---------- Défilement ------------------------------------------------ */
  function scrollBy(amount) {
    markInteraction();
    velocity = 0;
    targetX = Math.max(-maxScroll, Math.min(0, targetX + amount));
  }

  function snapTo(index) {
    targetX = Math.max(-maxScroll, Math.min(0, -(index * step - stageW * 0.18)));
    activeId = products[index]?.id || activeId;
    saveIndex = index;
    updateChrome();
  }

  function markInteraction() {
    saveIndex = null;
    if (hasInteracted) return;
    hasInteracted = true;
    hint?.classList.add('is-hidden');
  }

  /* ---------- Pointeur --------------------------------------------------- */
  function onPointerDown(event) {
    if (indexMode) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true;
    pointerId = event.pointerId;
    lastPointerX = event.clientX;
    lastMoveTime = performance.now();
    velocity = 0;
    targetX = x;
    moved = 0;
    pressedNode = event.target.closest('.rack-garment');
    stage.classList.add('is-dragging');
    stage.setPointerCapture?.(event.pointerId);
    markInteraction();
    ensureLoop();
  }

  function onPointerMove(event) {
    if (!dragging || event.pointerId !== pointerId) return;
    const now = performance.now();
    const delta = event.clientX - lastPointerX;
    const elapsed = Math.max(1, now - lastMoveTime);
    moved += Math.abs(delta);
    x += delta;
    // Résistance au-delà des extrémités.
    if (x > 0) x *= 0.7;
    if (x < -maxScroll) x = -maxScroll + (x + maxScroll) * 0.7;
    targetX = x;
    velocity = (delta / elapsed) * 16;
    lastPointerX = event.clientX;
    lastMoveTime = now;
    render();
  }

  function endDrag(event) {
    if (!dragging) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    try { stage.releasePointerCapture?.(pointerId); } catch (_) { /* déjà relâché */ }
    velocity = Math.max(-38, Math.min(38, velocity));
  }

  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', (event) => { if (dragging && !stage.hasPointerCapture?.(pointerId)) endDrag(event); });

  stage.addEventListener('wheel', (event) => {
    if (indexMode) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!horizontal) return; // le défilement vertical de la page reste prioritaire
    event.preventDefault();
    markInteraction();
    scrollBy(-event.deltaX);
  }, { passive: false });

  stage.addEventListener('keydown', (event) => {
    if (indexMode) return;
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    if (event.key === 'ArrowRight') { event.preventDefault(); markInteraction(); snapTo(Math.min(products.length - 1, currentIndex + 1)); focusNode(currentIndex + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); markInteraction(); snapTo(Math.max(0, currentIndex - 1)); focusNode(currentIndex - 1); }
    if (event.key === 'Home') { event.preventDefault(); snapTo(0); focusNode(0); }
    if (event.key === 'End') { event.preventDefault(); snapTo(products.length - 1); focusNode(products.length - 1); }
  });

  function focusNode(index) {
    const node = nodes[index];
    if (node) node.focus({ preventScroll: true });
  }

  prev?.addEventListener('click', () => {
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    snapTo(Math.max(0, currentIndex - 1));
  });
  next?.addEventListener('click', () => {
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    snapTo(Math.min(products.length - 1, currentIndex + 1));
  });

  /* ---------- Sélection d'une pièce ------------------------------------- */
  function activate(node) {
    activeId = node.dataset.productId;
    updateChrome();
    const index = nodes.indexOf(node);
    if (index >= 0) snapToKeepFocus(index);
    const product = products.find((item) => item.id === activeId);
    if (product && onSelect) onSelect(product, node);
  }

  function snapToKeepFocus(index) {
    targetX = Math.max(-maxScroll, Math.min(0, -(index * step - stageW * 0.18)));
  }

  track.addEventListener('click', (event) => {
    const node = event.target.closest('.rack-garment');
    if (!node || indexMode) return;
    if (moved > 8) { moved = 0; return; } // un glissement n'ouvre pas la pièce
    activate(node);
  });

  /* ---------- Construction --------------------------------------------- */
  function garmentMarkup(product) {
    const color = product.colorways[0] || null;
    const image = color?.images?.front || product.images.front;
    const hook = hookOffsetFor(image);
    return `<button class="rack-garment" type="button" data-product-id="${escapeHTML(product.id)}"
        style="--hook:${hook.toFixed(3)}"
        aria-label="Examiner ${escapeHTML(product.name)}, ${escapeHTML(formatPrice(product.price, product.currency))}">
      <span class="rack-garment__cloth">
        <img src="${escapeHTML(image)}" alt="" width="896" height="1200" loading="lazy" decoding="async" draggable="false">
      </span>
      <span class="rack-garment__tag" aria-hidden="true">
        <span>Nº ${escapeHTML(product.sku || '—')}</span>
        <b>${escapeHTML(product.name)}</b>
        <i>${escapeHTML(formatPrice(product.price, product.currency))}</i>
      </span>
    </button>`;
  }

  function cardMarkup(product) {
    const color = product.colorways[0] || null;
    const image = product.images.front || color?.images?.front;
    const small = image.replace(/\.(jpg|jpeg|png)$/i, '-560.$1');
    return `<article class="creation-card reveal" data-product-id="${escapeHTML(product.id)}">
      <button class="creation-image" type="button" data-open-product="${escapeHTML(product.id)}" aria-label="Examiner ${escapeHTML(product.name)}">
        <img src="${escapeHTML(image)}" srcset="${escapeHTML(small)} 560w, ${escapeHTML(image)} 896w" sizes="(max-width: 720px) 92vw, (max-width: 900px) 45vw, 400px" alt="${escapeHTML(product.alt)}" width="896" height="1200" loading="lazy" decoding="async">
        <span class="category-label">${escapeHTML(product.categoryLabel)}</span>
        <span class="creation-zoom" aria-hidden="true">Examiner <b>↗</b></span>
      </button>
      <div class="creation-info">
        <div class="creation-top">
          <span>Nº ${escapeHTML(product.sku || '—')}</span>
          <span class="creation-avail"><i aria-hidden="true"></i>${escapeHTML(product.availability)}</span>
        </div>
        <h3>${escapeHTML(product.name)}</h3>
        <p>${escapeHTML(product.description)}</p>
        <div class="creation-actions">
          <p class="price-note"><span>Prix</span><strong>${escapeHTML(formatPrice(product.price, product.currency))}</strong></p>
          <button class="order-btn" type="button" data-open-product="${escapeHTML(product.id)}">Examiner <span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </article>`;
  }

  function renderRack() {
    if (!products.length) {
      track.innerHTML = `<div class="empty-state" style="position:absolute;inset:auto 24px 24px;border:1px solid var(--border-default);">
        <span class="empty-mark" aria-hidden="true">—</span>
        <h3>Rien sur ce portant</h3>
        <p>Cette famille n’a pas encore de pièce publiée. Écrivez-nous : nous vous envoyons la sélection du moment.</p>
        <a class="reset-filters" href="#" data-whatsapp="general">Écrire sur WhatsApp</a>
      </div>`;
      nodes = [];
      updateChrome();
      return;
    }
    track.innerHTML = products.map(garmentMarkup).join('');
    nodes = [...track.querySelectorAll('.rack-garment')];
    activeId = products[0].id;
    x = targetX = stageW * 0.16 > 0 ? 0 : 0;
    measure();
    paintPositions();
    render(true);
    // Préchargement des pièces voisines pour un glissement sans à-coup.
    nodes.slice(0, 4).forEach((node) => {
      const img = node.querySelector('img');
      if (img) img.loading = 'eager';
    });
    restorePosition();
    updateChrome();
  }

  // On revient là où le visiteur avait laissé le portant (même onglet).
  function restorePosition() {
    try {
      const saved = window.sessionStorage.getItem('lalahouse.rack.index');
      const index = products.findIndex((product) => product.id === saved);
      if (index > 0) {
        activeId = products[index].id;
        x = targetX = Math.max(-maxScroll, Math.min(0, -(index * step - stageW * 0.18)));
      }
    } catch (_) { /* stockage indisponible */ }
  }

  function renderIndex() {
    if (!grid) return;
    if (!products.length) {
      grid.innerHTML = `<div class="empty-state"><span class="empty-mark" aria-hidden="true">—</span><h3>Aucune pièce publiée</h3><p>Le vestiaire de cette famille est vide pour le moment.</p><a class="reset-filters" href="#" data-whatsapp="general">Demander la sélection</a></div>`;
      return;
    }
    grid.innerHTML = products.map(cardMarkup).join('');
  }

  /* ---------- Filtres --------------------------------------------------- */
  function setCategory(nextCategory) {
    category = nextCategory;
    products = category === 'all' ? catalog.products : catalog.products.filter((product) => product.category === category);
    document.querySelectorAll('.filter-button').forEach((button) => {
      const selected = button.dataset.filter === category;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    renderRack();
    if (indexMode) renderIndex();
    restartRig();
  }

  function setIndexMode(next) {
    indexMode = next;
    if (indexView) indexView.hidden = !next;
    if (next) {
      dragging = false;
      velocity = 0;
      stage.classList.remove('is-dragging');
    }
    const controls = document.querySelector('[data-rack-controls]');
    const footer = document.querySelector('.rack-foot');
    if (shell) shell.hidden = next;
    if (controls) controls.hidden = next;
    if (footer) footer.hidden = next;
    viewToggle?.setAttribute('aria-pressed', String(next));
    if (viewToggle) viewToggle.textContent = next ? 'Revenir au portant' : 'Voir en index';
    if (next) {
      renderIndex();
      window.dispatchEvent(new CustomEvent('lalahouse:index-rendered'));
    }
  }

  viewToggle?.addEventListener('click', () => setIndexMode(!indexMode));

  document.querySelectorAll('.filter-button').forEach((button) => {
    button.addEventListener('click', () => setCategory(button.dataset.filter));
  });

  document.addEventListener('lalahouse:open-product', (event) => {
    if (!event.detail?.id) return;
    const product = catalog.products.find((item) => item.id === event.detail.id);
    if (!product) return;
    if (category !== 'all' && product.category !== category) setCategory('all');
    activeId = product.id;
    updateChrome();
    const index = products.findIndex((item) => item.id === product.id);
    if (index >= 0) snapTo(index);
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (indexMode) return;
      measure();
      paintPositions();
      render(true);
    }, 140);
  });

  setCategory('all');
  restartRig();

  // Premier rendu : si la scène n'a pas encore de largeur (polices, mise en page),
  // on remesure sur quelques images avant de figer la géométrie.
  let bootstrapFrames = 0;
  const bootstrap = () => {
    bootstrapFrames += 1;
    const valid = stage.clientWidth > 0;
    if (valid) {
      measure();
      paintPositions();
      render(true);
      updateChrome();
    }
    if (!valid && bootstrapFrames < 40) window.requestAnimationFrame(bootstrap);
  };
  window.requestAnimationFrame(bootstrap);
  window.addEventListener('load', () => {
    measure();
    paintPositions();
    render(true);
    updateChrome();
  });

  if (hint && !reduceMotion) {
    window.setTimeout(() => hint.classList.add('is-hidden'), 9000);
  }

  // Rien ne tourne en arrière-plan : on suspend la boucle quand l'onglet est masqué.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId !== null) { window.cancelAnimationFrame(rafId); rafId = null; }
    } else {
      ensureLoop();
    }
  });

  return {
    setCategory,
    setIndexMode,
    get activeProduct() { return products.find((product) => product.id === activeId) || products[0] || null; },
    stage
  };
}
