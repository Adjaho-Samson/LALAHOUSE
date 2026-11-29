/* ==========================================================================
   LALAHOUSE — Le portant interactif
   Barre architecturale, cintres bois/laiton, accroche exacte au rail via
   HOOK_RATIO, inertie normalisée au temps (dt) sur multi-échantillons,
   mise en veille automatique du RAF pour les mobiles Android/iOS.
   ========================================================================== */
import { escapeHTML, formatPrice } from './catalog.js';
import { pictureMarkup } from './ui.js';

// Hauteur mesurée du sommet exact de chaque crochet (y / 1200 px).
const HOOK_RATIO = {
  'rack-tee': 0.0892,
  'rack-trousers': 0.0567,
  'rack-set': 0.0783,
  'rack-shirt-men': 0.1025,
  'rack-shirt-women': 0.0967,
  'rack-polo': 0.0775,
  'rack-jeans': 0.0583,
  'rack-jacket': 0.0858
};

const DEFAULT_HOOK = 0.085;

function hookFor(image) {
  if (!image) return DEFAULT_HOOK;
  const match = image.match(/assets\/images\/(rack-[a-z-]+?)(?:-noir|-neutre|-dos)?\.(?:jpe?g|png|webp|avif)$/i);
  if (match && Object.prototype.hasOwnProperty.call(HOOK_RATIO, match[1])) {
    return HOOK_RATIO[match[1]];
  }
  const prefixMatch = image.match(/(rack-(?:shirt-men|shirt-women|tee|trousers|set|polo|jeans|jacket))/i);
  return prefixMatch && HOOK_RATIO[prefixMatch[1]] ? HOOK_RATIO[prefixMatch[1]] : DEFAULT_HOOK;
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

  let rackProducts = [];
  let indexProducts = [];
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
  let startPointerX = 0;
  let startPointerY = 0;
  let lastPointerX = 0;
  let pointerSamples = []; // { x, t } sur ~75 ms pour vélocité tactile fiable
  let moved = 0;
  let lockAxis = null; // 'x' | 'y' | null

  let rafId = null;
  let lastRafTime = 0;
  let hasInteracted = false;
  let indexMode = false;
  let saveIndex = null;

  /* ---------- Mise en page ------------------------------------------------ */
  const PHOTO_RATIO = 1200 / 896;

  function measure() {
    stageW = stage.clientWidth || 1;
    const stageH = stage.clientHeight || 480;
    const railY = Math.round(Math.min(96, Math.max(56, stageH * 0.14)));
    const perView = stageW < 640 ? 1.55 : stageW < 1024 ? 2.45 : 3.5;
    const maxByHeight = (stageH - railY - 46) / PHOTO_RATIO;
    itemW = Math.round(Math.max(138, Math.min(stageW / perView, maxByHeight, 390)));
    clothH = Math.round(itemW * PHOTO_RATIO);
    step = Math.round(itemW * 1.12);
    const leftPad = Math.round(stageW * 0.12);
    const totalWidth = rackProducts.length * step + leftPad + stageW * 0.18;
    maxScroll = Math.max(0, totalWidth - stageW);

    stage.style.setProperty('--rack-item', `${itemW}px`);
    stage.style.setProperty('--cloth-h', `${clothH}px`);
    stage.style.setProperty('--rail-y', `${railY}px`);
    nodes.forEach((node) => { node.style.width = `${itemW}px`; });
    clampTarget();
    if (!dragging) {
      x = targetX;
      render(true);
    }
  }

  function clampTarget() {
    targetX = Math.min(0, Math.max(-maxScroll, targetX));
  }

  /* ---------- Rendu ------------------------------------------------------- */
  function render(immediate = false) {
    track.style.transform = immediate
      ? `translate3d(${Math.round(x)}px,0,0)`
      : `translate3d(${x.toFixed(1)}px,0,0)`;
  }

  function paintPositions() {
    const leftPad = Math.round(stageW * 0.12);
    nodes.forEach((node, index) => {
      node.style.setProperty('--x', `${Math.round(index * step + leftPad)}px`);
    });
  }

  function updateChrome() {
    if (!nodes.length) {
      if (status) status.textContent = 'Aucune pièce suspendue dans cette famille';
      if (caption) caption.textContent = '';
      if (progress) progress.style.transform = 'scaleX(0)';
      if (prev) prev.disabled = true;
      if (next) next.disabled = true;
      return;
    }
    if (status) {
      status.textContent = `${rackProducts.length} pièce${rackProducts.length > 1 ? 's' : ''} sur le portant`;
    }
    if (progress && progress.parentElement) {
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, -x / maxScroll)) : 0;
      const trackWidth = progress.parentElement.clientWidth || 120;
      progress.style.transform = `translateX(${ratio * (trackWidth * 0.72)}px)`;
    }
    if (prev) prev.disabled = x >= -4;
    if (next) next.disabled = x <= -maxScroll + 4;

    const active = rackProducts.find((product) => product.id === activeId) || rackProducts[0];
    if (caption && active) {
      const color = active.colorways[0];
      const priceStr = formatPrice(active.price, active.currency, active.priceLabel || 'Modèle illustratif');
      const kind = active.catalogType === 'illustrative' ? 'Modèle illustratif' : 'Pièce boutique';
      caption.textContent = `${active.name} — ${priceStr} · ${color ? color.name : 'coloris'} · Nº ${active.sku || '—'} (${kind})`;
    }
    nodes.forEach((node) => {
      const isActive = node.dataset.productId === active?.id;
      node.classList.toggle('is-active', isActive);
    });
  }

  /* ---------- Boucle inertielle (normalisée dt + sommeil auto) ------------ */
  const BASE_FRICTION = 0.92;
  const MIN_VELOCITY = 0.05;

  function loop(now) {
    if (!lastRafTime) lastRafTime = now;
    const dt = Math.min(48, Math.max(4, now - lastRafTime));
    lastRafTime = now;
    const frameScale = dt / 16.6667;

    let moving = false;

    if (!dragging) {
      if (Math.abs(velocity) > MIN_VELOCITY) {
        targetX += velocity * frameScale;
        velocity *= Math.pow(BASE_FRICTION, frameScale);
        clampTarget();
        moving = true;
      } else {
        velocity = 0;
      }

      if (targetX > 0) { targetX = 0; velocity = 0; }
      if (targetX < -maxScroll) { targetX = -maxScroll; velocity = 0; }

      const delta = targetX - x;
      if (Math.abs(delta) > 0.12) {
        const alpha = 1 - Math.pow(0.84, frameScale);
        x += delta * alpha;
        render();
        moving = true;
      } else if (x !== targetX) {
        x = targetX;
        render(true);
      }
    } else {
      moving = true;
    }

    updateChromeSoft();

    if (moving) {
      rafId = window.requestAnimationFrame(loop);
    } else {
      rafId = null;
      lastRafTime = 0;
    }
  }

  function ensureLoop() {
    if (rafId === null && !indexMode) {
      lastRafTime = 0;
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function restartRig() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastRafTime = 0;
    ensureLoop();
  }

  let chromeTick = 0;
  function updateChromeSoft() {
    chromeTick += 1;
    if (chromeTick % 4 !== 0 && Math.abs(velocity) > MIN_VELOCITY) return;
    if (progress && maxScroll > 0 && progress.parentElement) {
      const width = progress.parentElement.clientWidth || 120;
      const ratio = Math.min(1, Math.max(0, -x / maxScroll));
      progress.style.transform = `translateX(${ratio * (width * 0.72)}px)`;
    }
    if (prev) prev.disabled = x >= -4;
    if (next) next.disabled = x <= -maxScroll + 4;
    if (!dragging && velocity === 0 && saveIndex !== null && Math.abs(targetX - x) < 1) {
      try {
        window.sessionStorage.setItem('lalahouse.rack.index', String(rackProducts[saveIndex]?.id || ''));
      } catch (_) { /* stockage indisponible */ }
      saveIndex = null;
    }
  }

  /* ---------- Défilement ------------------------------------------------ */
  function scrollBy(amount) {
    markInteraction();
    velocity = 0;
    targetX = Math.max(-maxScroll, Math.min(0, targetX + amount));
    ensureLoop();
  }

  function snapTo(index) {
    if (!rackProducts.length) return;
    const clamped = Math.max(0, Math.min(rackProducts.length - 1, index));
    const leftPad = Math.round(stageW * 0.12);
    targetX = Math.max(-maxScroll, Math.min(0, -(clamped * step + leftPad - stageW * 0.16)));
    activeId = rackProducts[clamped]?.id || activeId;
    saveIndex = clamped;
    updateChrome();
    ensureLoop();
  }

  function markInteraction() {
    saveIndex = null;
    if (hasInteracted) return;
    hasInteracted = true;
    hint?.classList.add('is-hidden');
  }

  /* ---------- Pointeur & tactile optimisés ------------------------------ */
  function onPointerDown(event) {
    if (indexMode) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true;
    pointerId = event.pointerId;
    startPointerX = lastPointerX = event.clientX;
    startPointerY = event.clientY;
    lockAxis = null;
    const now = performance.now();
    pointerSamples = [{ x: event.clientX, t: now }];
    velocity = 0;
    targetX = x;
    moved = 0;
    stage.classList.add('is-dragging');
    stage.setPointerCapture?.(event.pointerId);
    markInteraction();
    ensureLoop();
  }

  function onPointerMove(event) {
    if (!dragging || event.pointerId !== pointerId) return;
    const dxTotal = event.clientX - startPointerX;
    const dyTotal = event.clientY - startPointerY;

    if (!lockAxis && (Math.abs(dxTotal) > 6 || Math.abs(dyTotal) > 6)) {
      lockAxis = Math.abs(dxTotal) >= Math.abs(dyTotal) ? 'x' : 'y';
      if (lockAxis === 'y' && event.pointerType === 'touch') {
        // Laisse le défilement vertical naturel de la page sur mobile
        endDrag(event);
        return;
      }
    }

    const now = performance.now();
    const delta = event.clientX - lastPointerX;
    moved += Math.abs(delta);
    x += delta;
    if (x > 0) x *= 0.65;
    if (x < -maxScroll) x = -maxScroll + (x + maxScroll) * 0.65;
    targetX = x;
    lastPointerX = event.clientX;

    pointerSamples.push({ x: event.clientX, t: now });
    const cutoff = now - 75;
    while (pointerSamples.length > 2 && pointerSamples[0].t < cutoff) {
      pointerSamples.shift();
    }
    render();
  }

  function endDrag(event) {
    if (!dragging) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    try { stage.releasePointerCapture?.(pointerId); } catch (_) { /* déjà relâché */ }

    const now = performance.now();
    const recent = pointerSamples.filter((s) => now - s.t <= 90);
    if (recent.length >= 2) {
      const first = recent[0];
      const last = recent[recent.length - 1];
      const elapsed = Math.max(8, last.t - first.t);
      const rawV = ((last.x - first.x) / elapsed) * 16.6667;
      velocity = Math.max(-42, Math.min(42, rawV));
    } else {
      velocity = 0;
    }

    if (x > 0) { x = targetX = 0; velocity = 0; }
    if (x < -maxScroll) { x = targetX = -maxScroll; velocity = 0; }
    ensureLoop();
  }

  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', (event) => {
    if (dragging && !stage.hasPointerCapture?.(pointerId)) endDrag(event);
  });

  stage.addEventListener('wheel', (event) => {
    if (indexMode) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!horizontal) return;
    event.preventDefault();
    markInteraction();
    scrollBy(-event.deltaX * 1.15);
  }, { passive: false });

  stage.addEventListener('keydown', (event) => {
    if (indexMode || !rackProducts.length) return;
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    if (event.key === 'ArrowRight') { event.preventDefault(); markInteraction(); snapTo(Math.min(rackProducts.length - 1, currentIndex + 1)); focusNode(Math.min(rackProducts.length - 1, currentIndex + 1)); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); markInteraction(); snapTo(Math.max(0, currentIndex - 1)); focusNode(Math.max(0, currentIndex - 1)); }
    if (event.key === 'Home') { event.preventDefault(); snapTo(0); focusNode(0); }
    if (event.key === 'End') { event.preventDefault(); snapTo(rackProducts.length - 1); focusNode(rackProducts.length - 1); }
  });

  function focusNode(index) {
    nodes[index]?.focus({ preventScroll: true });
  }

  prev?.addEventListener('click', () => {
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    snapTo(Math.max(0, currentIndex - 1));
  });
  next?.addEventListener('click', () => {
    const currentIndex = Math.max(0, nodes.findIndex((node) => node.dataset.productId === activeId));
    snapTo(Math.min(rackProducts.length - 1, currentIndex + 1));
  });

  /* ---------- Sélection d'une pièce ------------------------------------- */
  function activate(node) {
    activeId = node.dataset.productId;
    updateChrome();
    const index = nodes.indexOf(node);
    if (index >= 0) snapToKeepFocus(index);
    const product = rackProducts.find((item) => item.id === activeId);
    if (product && onSelect) {
      stage.classList.add('is-leaving');
      node.classList.add('is-source');
      onSelect(product, node);
    }
  }

  function clearLeaving() {
    stage.classList.remove('is-leaving');
    nodes.forEach((n) => n.classList.remove('is-source'));
  }

  function snapToKeepFocus(index) {
    const leftPad = Math.round(stageW * 0.12);
    targetX = Math.max(-maxScroll, Math.min(0, -(index * step + leftPad - stageW * 0.16)));
    ensureLoop();
  }

  track.addEventListener('click', (event) => {
    const node = event.target.closest('.rack-garment');
    if (!node || indexMode) return;
    if (moved > 10) { moved = 0; return; }
    activate(node);
  });

  /* ---------- Construction DOM ------------------------------------------ */
  function garmentMarkup(product, index) {
    const color = product.colorways[0] || null;
    const image = color?.images?.front || product.images.front;
    const hook = hookFor(image);
    const isIllustrative = product.catalogType === 'illustrative';
    const priceStr = formatPrice(product.price, product.currency, product.priceLabel || 'Modèle illustratif');

    return `<button class="rack-garment" type="button" data-product-id="${escapeHTML(product.id)}"
        style="--hook:${hook.toFixed(4)};--stagger:${index}"
        aria-label="Examiner ${escapeHTML(product.name)}, ${escapeHTML(priceStr)}">
      <span class="rack-garment__hook" aria-hidden="true">
        <svg viewBox="0 0 24 14" width="24" height="14" focusable="false"><path d="M5 10c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="11.5" r="2" fill="currentColor"/></svg>
      </span>
      <span class="rack-garment__cloth">
        ${pictureMarkup(image, {
          alt: '',
          width: 896,
          height: 1200,
          sizes: '(max-width: 720px) 62vw, 320px',
          loading: index < 4 ? 'eager' : 'lazy',
          draggable: false,
          useSmall: true
        })}
      </span>
      <span class="rack-garment__tag" aria-hidden="true">
        <span class="rack-garment__sku">Nº ${escapeHTML(product.sku || '—')}${isIllustrative ? ' · Illustratif' : ' · Boutique'}</span>
        <b>${escapeHTML(product.name)}</b>
        <i>${escapeHTML(priceStr)}</i>
      </span>
    </button>`;
  }

  function cardMarkup(product) {
    const color = product.colorways[0] || null;
    const image = product.images.front || color?.images?.front || null;
    const isIllustrative = product.catalogType === 'illustrative';
    const priceStr = formatPrice(product.price, product.currency, product.priceLabel || 'Aperçu 3D');

    const mediaInner = image
      ? pictureMarkup(image, {
          alt: product.alt,
          width: 896,
          height: 1200,
          sizes: '(max-width: 720px) 92vw, (max-width: 900px) 45vw, 400px',
          loading: 'lazy',
          useSmall: true
        })
      : `<div class="creation-3d-placeholder">
          <span class="creation-3d-icon" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="42" height="42"><circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 3"/><path d="M14 24c4-7 16-7 20 0-4 7-16 7-20 0Z" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="24" cy="24" r="3" fill="currentColor"/></svg>
          </span>
          <strong>Modèle 3D interactif</strong>
          <span>Rotation 360° temps réel</span>
        </div>`;

    return `<article class="creation-card reveal ${isIllustrative ? 'is-illustrative' : 'is-boutique'}" data-product-id="${escapeHTML(product.id)}">
      <button class="creation-image" type="button" data-open-product="${escapeHTML(product.id)}" aria-label="Examiner ${escapeHTML(product.name)}">
        ${mediaInner}
        <span class="category-label">${escapeHTML(product.categoryLabel)}</span>
        <span class="kind-pill ${isIllustrative ? 'is-illus' : 'is-real'}">${isIllustrative ? 'Modèle illustratif' : 'Pièce boutique'}</span>
        <span class="creation-zoom" aria-hidden="true">${product.model3d ? 'Explorer en 3D' : 'Examiner'} <b>↗</b></span>
      </button>
      <div class="creation-info">
        <div class="creation-top">
          <span>Nº ${escapeHTML(product.sku || '—')}</span>
          <span class="creation-avail"><i aria-hidden="true"></i>${escapeHTML(product.availability)}</span>
        </div>
        <h3>${escapeHTML(product.name)}</h3>
        <p>${escapeHTML(product.description)}</p>
        <div class="creation-actions">
          <p class="price-note"><span>${isIllustrative ? 'Statut' : 'Prix'}</span><strong>${escapeHTML(priceStr)}</strong></p>
          <button class="order-btn" type="button" data-open-product="${escapeHTML(product.id)}">${product.model3d ? 'Voir en 3D' : 'Examiner'} <span aria-hidden="true">↗</span></button>
        </div>
      </div>
    </article>`;
  }

  function renderRack() {
    if (!rackProducts.length) {
      track.innerHTML = `<div class="empty-state" style="position:absolute;inset:auto 24px 24px;">
        <span class="empty-mark" aria-hidden="true">—</span>
        <h3>${indexProducts.length ? 'Pièces disponibles en aperçu 3D' : 'Rien sur ce portant'}</h3>
        <p>${indexProducts.length ? 'Cette famille regroupe nos prototypes 3D sans visuel cintre. Ouvrez la vue index pour les manipuler en 3D.' : 'Cette famille n’a pas encore de pièce publiée.'}</p>
        ${indexProducts.length ? '<button class="reset-filters" type="button" data-force-index>Explorer les modèles 3D</button>' : '<a class="reset-filters" href="#" data-whatsapp="general">Écrire sur WhatsApp</a>'}
      </div>`;
      track.querySelector('[data-force-index]')?.addEventListener('click', () => setIndexMode(true));
      nodes = [];
      updateChrome();
      return;
    }

    track.innerHTML = rackProducts.map(garmentMarkup).join('');
    nodes = [...track.querySelectorAll('.rack-garment')];
    activeId = rackProducts[0].id;
    x = targetX = 0;
    measure();
    paintPositions();
    render(true);
    restorePosition();
    updateChrome();
    ensureLoop();
  }

  function restorePosition() {
    try {
      const saved = window.sessionStorage.getItem('lalahouse.rack.index');
      const index = rackProducts.findIndex((product) => product.id === saved);
      if (index > 0) {
        activeId = rackProducts[index].id;
        const leftPad = Math.round(stageW * 0.12);
        x = targetX = Math.max(-maxScroll, Math.min(0, -(index * step + leftPad - stageW * 0.16)));
        render(true);
      }
    } catch (_) { /* stockage indisponible */ }
  }

  function renderIndex() {
    if (!grid) return;
    if (!indexProducts.length) {
      grid.innerHTML = `<div class="empty-state"><span class="empty-mark" aria-hidden="true">—</span><h3>Aucune pièce dans cette sélection</h3><p>Explorez toute la collection ou contactez-nous sur WhatsApp.</p><a class="reset-filters" href="#" data-whatsapp="general">Demander la sélection</a></div>`;
      return;
    }
    grid.innerHTML = indexProducts.map(cardMarkup).join('');
  }

  /* ---------- Filtres --------------------------------------------------- */
  function matchesFilter(product, filter) {
    if (filter === 'all') return true;
    if (filter === 'boutique') return product.catalogType === 'boutique';
    if (filter === 'illustrative') return product.catalogType === 'illustrative';
    return product.category === filter;
  }

  function setCategory(nextCategory) {
    category = nextCategory;
    indexProducts = catalog.products.filter((p) => matchesFilter(p, category));
    rackProducts = indexProducts.filter((p) => p.showOnRack && (p.images.front || p.colorways[0]?.images?.front));

    document.querySelectorAll('.filter-button').forEach((button) => {
      const selected = button.dataset.filter === category;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    renderRack();
    if (indexMode) {
      renderIndex();
      document.dispatchEvent(new CustomEvent('lalahouse:index-rendered'));
    }
  }

  function setIndexMode(next) {
    indexMode = next;
    if (indexView) indexView.hidden = !next;
    if (next) {
      dragging = false;
      velocity = 0;
      stage.classList.remove('is-dragging');
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
    const footer = document.querySelector('.rack-foot');
    if (shell) shell.hidden = next;
    if (footer) footer.hidden = next;
    viewToggle?.setAttribute('aria-pressed', String(next));
    if (viewToggle) viewToggle.textContent = next ? 'Revenir au portant' : 'Tout voir (index & 3D)';
    if (next) {
      renderIndex();
      document.dispatchEvent(new CustomEvent('lalahouse:index-rendered'));
    } else {
      measure();
      paintPositions();
      render(true);
      ensureLoop();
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
    if (category !== 'all' && !matchesFilter(product, category)) setCategory('all');
    activeId = product.id;
    updateChrome();
    const index = rackProducts.findIndex((item) => item.id === product.id);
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
    }, 120);
  });

  setCategory('all');

  let bootstrapFrames = 0;
  const bootstrap = () => {
    bootstrapFrames += 1;
    if (stage.clientWidth > 0) {
      measure();
      paintPositions();
      render(true);
      updateChrome();
    } else if (bootstrapFrames < 36) {
      window.requestAnimationFrame(bootstrap);
    }
  };
  window.requestAnimationFrame(bootstrap);
  window.addEventListener('load', () => {
    measure();
    paintPositions();
    render(true);
    updateChrome();
  });

  if (hint && !reduceMotion) {
    window.setTimeout(() => hint.classList.add('is-hidden'), 8500);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId !== null) { window.cancelAnimationFrame(rafId); rafId = null; }
    } else if (!indexMode) {
      ensureLoop();
    }
  });

  return {
    setCategory,
    setIndexMode,
    clearLeaving,
    get activeProduct() { return rackProducts.find((product) => product.id === activeId) || rackProducts[0] || null; },
    stage
  };
}
