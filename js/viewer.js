/* ==========================================================================
   LALAHOUSE — Visualiseur de vêtement
   Deux modes, annoncés sans ambiguïté :
     · séquence 360 réelle  → si la fiche contient des vues `frames360` ;
     · rotation simulée     → rotation 3D entre photos face / dos (ou fondu
                              si le navigateur ne gère pas la 3D).
   Aucune rotation 3D réelle n'est annoncée lorsque seules des photos existent.
   ========================================================================== */
import { escapeHTML, formatPrice } from './catalog.js';
import { showToast, flyCloth } from './ui.js';
import { addItem } from './cart.js';
import { is3DCapable } from './three-viewer.js';

export function initViewer({ catalog, onAdd }) {
  const root = document.getElementById('viewer');
  if (!root) return null;

  const panel = root.querySelector('.viewer-panel');
  const stage = root.querySelector('[data-viewer-stage]');
  const turntable = root.querySelector('[data-turntable]');
  const frontFace = root.querySelector('[data-face="front"]');
  const backFace = root.querySelector('[data-face="back"]');
  const flash = root.querySelector('[data-viewer-flash]');
  const badge = root.querySelector('[data-viewer-badge]');
  const readout = root.querySelector('[data-viewer-readout] span');
  const zoomLevel = root.querySelector('[data-zoom-level]');
  const hint = root.querySelector('[data-viewer-hint]');

  const config = {
    name: root.querySelector('[data-config-name]'),
    index: root.querySelector('[data-config-index]'),
    category: root.querySelector('[data-config-category]'),
    price: root.querySelector('[data-config-price]'),
    desc: root.querySelector('[data-config-desc]'),
    colorValue: root.querySelector('[data-config-color]'),
    swatches: root.querySelector('[data-swatches]'),
    sizes: root.querySelector('[data-sizes]'),
    sizeNote: root.querySelector('[data-size-note]'),
    specs: root.querySelector('[data-config-specs]'),
    addPrice: root.querySelector('[data-add-price]'),
    qty: root.querySelector('[data-qty-input]'),
    addButton: root.querySelector('[data-add-to-cart]'),
    colorBlock: root.querySelector('[data-block-colorways]')
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const supports3D = typeof CSS === 'undefined' ? true : Boolean(CSS.supports?.('transform-style', 'preserve-3d'));

  // Couche de zoom : elle isole le scale de la rotation 3D du plateau.
  const zoomLayer = document.createElement('div');
  zoomLayer.className = 'viewer-zoom-layer';
  zoomLayer.appendChild(frontFace);
  zoomLayer.appendChild(backFace);
  turntable.appendChild(zoomLayer);

  root.classList.toggle('is-flat', !supports3D);

  let product = null;
  let colorway = null;
  let size = null;
  let quantity = 1;
  let rotY = 0;
  let targetRotY = 0;
  let zoom = 1;
  let currentView = 'front';
  let detailImage = null;
  let dragging = false;
  let pointerId = null;
  let lastX = 0;
  let lastT = 0;
  let velocity = 0;
  let rafId = null;
  let lastFocus = null;
  let frames = null;
  let frameIndex = -1;
  let three = null;
  let threeLoading = false;

  /* ---------- Cycle de vie ------------------------------------------------ */
  function open(nextProduct, sourceNode) {
    if (!nextProduct) return;
    product = nextProduct;
    colorway = product.colorways[0] || null;
    size = null;
    quantity = 1;
    rotY = targetRotY = 0;
    zoom = 1;
    currentView = 'front';
    detailImage = null;

    lastFocus = document.activeElement;
    root.classList.add('is-open', 'is-entering');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('viewer-open');

    renderConfig();
    paintFaces();
    paintSequence();
    applyZoom();
    paintRotation();
    updateViewButtons();
    prepare3D();

    const finishOpening = () => {
      panel?.focus({ preventScroll: true });
      window.setTimeout(() => root.classList.remove('is-entering'), 720);
    };

    if (sourceNode && !reduceMotion) {
      const fromRect = sourceNode.getBoundingClientRect();
      const toRect = stage.getBoundingClientRect();
      flyCloth({
        src: colorway?.images.front || product.images.front,
        from: fromRect,
        to: {
          left: toRect.left + toRect.width * 0.28,
          top: toRect.top + toRect.height * 0.12,
          width: toRect.width * 0.44,
          height: toRect.height * 0.76
        },
        onDone: finishOpening
      });
    } else {
      finishOpening();
    }
    startLoop();
  }

  function close() {
    dispose3D();
    root.classList.remove('is-open', 'is-entering');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('viewer-open');
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
    const target = lastFocus;
    if (target && typeof target.focus === 'function') {
      window.setTimeout(() => target.focus({ preventScroll: true }), 30);
    }
  }

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-viewer-close]')) close();
    if (event.target === root) close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root.classList.contains('is-open')) { close(); return; }
    if (!root.classList.contains('is-open')) return;
    if (event.target.closest('input, select, textarea')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); rotateBy(-45); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); rotateBy(45); }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(zoom + 0.2); }
    if (event.key === '-') { event.preventDefault(); setZoom(zoom - 0.2); }
  });

  /* ---------- Images disponible par vue ---------------------------------- */
  // Les images de coloris sont déjà résolues par le catalogue : une vue absente
  // reste absente (`null`) et l'interface l'annonce.
  function imageFor(view) {
    if (!product) return null;
    const colorImages = colorway?.images || {};
    if (Object.prototype.hasOwnProperty.call(colorImages, view)) return colorImages[view] || null;
    return product.images?.[view] || null;
  }

  const hasBack = () => Boolean(product && imageFor('back'));

  function paintFaces() {
    if (!product) return;
    const frontSrc = detailImage || imageFor('front');
    const backSrc = imageFor('back');
    frontFace.innerHTML = frontSrc
      ? `<img src="${escapeHTML(frontSrc)}" alt="${escapeHTML(product.alt)}" draggable="false" decoding="async">`
      : '';
    backFace.innerHTML = backSrc && backSrc !== frontSrc
      ? `<img src="${escapeHTML(backSrc)}" alt="${escapeHTML(`${product.name}, vue de dos`)}" draggable="false" decoding="async">`
      : '';
  }

  /* ---------- Séquence 360 ------------------------------------------------ */
  function paintSequence() {
    frames = Array.isArray(product?.frames360) && product.frames360.length >= 2 ? product.frames360 : null;
    root.classList.toggle('has-sequence', Boolean(frames));
    let sequence = zoomLayer.querySelector('.viewer-sequence');
    if (!frames) {
      sequence?.remove();
      frameIndex = -1;
      return;
    }
    if (!sequence) {
      sequence = document.createElement('div');
      sequence.className = 'viewer-sequence';
      sequence.innerHTML = '<img alt="" draggable="false">';
      zoomLayer.appendChild(sequence);
    }
    frameIndex = -1;
    const img = sequence.querySelector('img');
    img.alt = `${product.name}, série de ${frames.length} vues à 360°`;
    paintFrame(0);
    if (badge) badge.textContent = `Rotation 360° · ${frames.length} vues photographiées`;
    turntable.style.transform = 'none';
  }

  function paintFrame(next) {
    if (!frames) return;
    const count = frames.length;
    const index = ((next % count) + count) % count;
    if (index === frameIndex) return;
    frameIndex = index;
    const img = zoomLayer.querySelector('.viewer-sequence img');
    if (img) img.src = frames[index];
  }

  /* ---------- Rotation ---------------------------------------------------- */
  function paintRotation() {
    if (!product) return;
    const normalized = ((rotY % 360) + 360) % 360;

    if (three) {
      // Le modèle 3D tourne réellement : aucune image n'est substituée.
    } else if (frames) {
      paintFrame(Math.round((normalized / 360) * frames.length));
    } else if (supports3D) {
      const angle = hasBack() ? rotY : Math.max(-52, Math.min(52, rotY));
      turntable.style.transform = `rotateY(${angle}deg)`;
    } else {
      const showBack = hasBack() && normalized > 90 && normalized < 270;
      root.classList.toggle('show-back', showBack);
    }

    if (readout) readout.textContent = `${Math.round(normalized)}°`;
    root.classList.toggle('is-flipped', hasBack() && normalized > 135 && normalized < 225);
    if (hint) {
      hint.textContent = three
        ? 'Modèle 3D : glissez pour tourner · molette pour zoomer'
        : frames
        ? 'Glissez horizontalement pour tourner la pièce · molette pour zoomer'
        : hasBack()
          ? 'Glissez horizontalement pour tourner la pièce · molette pour zoomer'
          : 'Glissez horizontalement · la vue dos n’est pas encore photographiée pour ce coloris';
    }
  }

  function startLoop() {
    if (rafId) return;
    const tick = () => {
      if (!root.classList.contains('is-open')) { rafId = null; return; }
      if (!dragging) {
        if (Math.abs(velocity) > 0.08) {
          targetRotY += velocity;
          velocity *= 0.92;
        }
        const delta = targetRotY - rotY;
        if (Math.abs(delta) > 0.04) {
          rotY += delta * 0.16;
          paintRotation();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
  }

  function rotateBy(delta) {
    targetRotY += delta;
    startLoop();
  }

  function setView(view) {
    if (!product) return;
    if (view !== 'front' && !imageFor(view)) {
      const labels = { back: 'la vue dos', side: 'la vue profil', detail: 'le détail' };
      showToast(`Photo indisponible : ${labels[view] || 'cette vue'} n’est pas encore documentée pour cette pièce.`);
      return;
    }
    currentView = view;
    detailImage = view === 'side' || view === 'detail' ? imageFor(view) : null;

    if (view === 'front' || view === 'back') {
      targetRotY = Math.round(rotY / 360) * 360 + (view === 'back' ? 180 : 0);
      rotY = targetRotY;
      paintRotation();
    } else {
      targetRotY = rotY = Math.round(rotY / 360) * 360;
      paintRotation();
    }

    if (reduceMotion) {
      paintFaces();
    } else {
      flash?.classList.add('is-on');
      window.setTimeout(() => {
        paintFaces();
        flash?.classList.remove('is-on');
      }, 200);
    }
    updateViewButtons();
    startLoop();
  }

  function updateViewButtons() {
    root.querySelectorAll('[data-view]').forEach((button) => {
      const view = button.dataset.view;
      button.disabled = view !== 'front' && !imageFor(view);
      const selected = view === currentView;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    });
  }

  /* ---------- Pointeur & zoom -------------------------------------------- */
  stage.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button, input, select, a')) return;
    dragging = true;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastT = performance.now();
    velocity = 0;
    detailImage = null;
    stage.classList.add('is-dragging');
    stage.setPointerCapture?.(event.pointerId);
    startLoop();
  });

  stage.addEventListener('pointermove', (event) => {
    if (!dragging || event.pointerId !== pointerId) return;
    const now = performance.now();
    const delta = event.clientX - lastX;
    const elapsed = Math.max(1, now - lastT);
    rotY += delta * (supports3D && !frames ? 0.75 : 0.9);
    targetRotY = rotY;
    velocity = (delta / elapsed) * 8;
    lastX = event.clientX;
    lastT = now;
    if (three) three.setRotation((rotY * Math.PI) / 180);
    paintRotation();
  });

  const stopDrag = (event) => {
    if (!dragging) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    try { stage.releasePointerCapture?.(pointerId); } catch (_) { /* déjà relâché */ }
    velocity = Math.max(-16, Math.min(16, velocity));
  };
  stage.addEventListener('pointerup', stopDrag);
  stage.addEventListener('pointercancel', stopDrag);

  stage.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) < Math.abs(event.deltaX)) {
      // Geste horizontal : rotation au trackpad.
      event.preventDefault();
      rotateBy(-event.deltaX * 1.4);
      return;
    }
    if (!event.ctrlKey && !event.metaKey && Math.abs(event.deltaY) < 12) return;
    event.preventDefault();
    setZoom(zoom + (event.deltaY > 0 ? -0.08 : 0.08));
  }, { passive: false });

  function setZoom(value) {
    zoom = Math.max(1, Math.min(2.4, Math.round(value * 100) / 100));
    applyZoom();
  }

  function applyZoom() {
    zoomLayer.style.setProperty('--zoom', String(zoom));
    three?.setZoom(zoom);
    if (zoomLevel) zoomLevel.textContent = `${Math.round(zoom * 100)} %`;
  }

  root.querySelectorAll('[data-zoom]').forEach((button) => {
    button.addEventListener('click', () => setZoom(zoom + (button.dataset.zoom === 'in' ? 0.25 : -0.25)));
  });
  root.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });

  /* ---------- Modèle 3D (facultatif) ------------------------------------- */
  async function prepare3D() {
    dispose3D();
    if (!product?.model3d || reduceMotion || !is3DCapable()) return;
    threeLoading = true;
    let loader = zoomLayer.querySelector('.viewer-loader');
    if (!loader) {
      loader = document.createElement('div');
      loader.className = 'viewer-loader';
      loader.setAttribute('aria-hidden', 'true');
      zoomLayer.appendChild(loader);
    }
    try {
      const { createThreeViewer } = await import('./three-viewer.js');
      if (!root.classList.contains('is-open')) return;
      const host = document.createElement('div');
      host.className = 'viewer-3d';
      zoomLayer.appendChild(host);
      three = await createThreeViewer(host, product.model3d, { background: 0xefe8dc });
      root.classList.add('has-3d');
      if (badge) badge.textContent = 'Modèle 3D · rotation réelle';
      paintRotation();
    } catch (error) {
      console.warn('LalaHouse — modèle 3D indisponible', error);
      root.classList.remove('has-3d');
      zoomLayer.querySelector('.viewer-3d')?.remove();
    } finally {
      threeLoading = false;
      zoomLayer.querySelector('.viewer-loader')?.remove();
    }
  }

  function dispose3D() {
    if (!three) return;
    try { three.dispose(); } catch (_) { /* déjà libéré */ }
    three = null;
    root.classList.remove('has-3d');
    zoomLayer.querySelector('.viewer-3d')?.remove();
  }

  // La boucle du visualiseur s'arrête aussi lorsque l'onglet passe en arrière-plan.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
    } else if (root.classList.contains('is-open')) {
      startLoop();
    }
  });

  /* ---------- Configuration --------------------------------------------- */
  function renderConfig() {
    if (!product) return;
    config.name.textContent = product.name;
    config.index.textContent = `Nº ${product.sku || '—'}`;
    config.category.textContent = product.categoryLabel;
    config.price.textContent = formatPrice(product.price, product.currency);
    config.desc.textContent = product.story || product.description;
    config.addPrice.textContent = formatPrice(product.price, product.currency);

    config.colorBlock.hidden = !product.colorways.length;

    config.swatches.innerHTML = product.colorways.map((color) => `
      <button class="swatch" type="button" role="radio" aria-checked="false" data-color="${escapeHTML(color.id)}" style="--swatch-color:${escapeHTML(color.hex)}" aria-label="Coloris ${escapeHTML(color.name)}">
        <i aria-hidden="true"></i><span>${escapeHTML(color.name)}</span>
      </button>`).join('');

    config.sizes.innerHTML = product.sizes.map((entry) => {
      const soldOut = entry.stock !== null && entry.stock !== undefined && entry.stock <= 0;
      const available = entry.offered && !soldOut;
      const label = !entry.offered ? `${entry.label} — non proposée` : soldOut ? `${entry.label} — épuisée` : `Taille ${entry.label}`;
      return `<button class="size-option" type="button" role="radio" aria-checked="false" data-size="${escapeHTML(entry.label)}" ${available ? '' : 'disabled'} aria-label="${escapeHTML(label)}">${escapeHTML(entry.label)}</button>`;
    }).join('');

    const specs = [
      ['Composition', product.composition],
      ['Coupe', product.cut],
      ['Entretien', product.care?.length ? product.care.join(' · ') : null],
      ['Origine', product.origin],
      ['Disponibilité', product.availability],
      ['Référence', product.sku ? `Nº ${product.sku} · ${product.id}` : product.id]
    ];
    config.specs.innerHTML = specs.map(([label, value]) => `
      <div><dt>${escapeHTML(label)}</dt><dd class="${value ? '' : 'is-pending'}">${escapeHTML(value || 'À confirmer auprès de la boutique')}</dd></div>`).join('');

    config.sizeNote.textContent = product.sizes.some((entry) => entry.offered)
      ? 'Tailles proposées par la boutique. Les tailles barrées ne sont pas proposées pour cette pièce ; la disponibilité finale est confirmée par message.'
      : 'Les tailles ne sont pas encore renseignées pour cette pièce. Écrivez-nous : nous vous confirmons les tailles disponibles.';

    if (config.qty) config.qty.value = String(quantity);
    config.addButton.classList.remove('is-confirmed');
    config.addButton.querySelector('.add-to-cart__label').textContent = 'Ajouter à la sélection';

    size = null;
    config.swatches.querySelectorAll('[data-color]').forEach((button) => {
      button.addEventListener('click', () => {
        const next = product.colorways.find((color) => color.id === button.dataset.color);
        if (next) setColorway(next);
      });
    });
    config.sizes.querySelectorAll('[data-size]').forEach((button) => {
      button.addEventListener('click', () => {
        size = button.dataset.size;
        config.sizes.querySelectorAll('[data-size]').forEach((node) => {
          const selected = node === button;
          node.classList.toggle('is-active', selected);
          node.setAttribute('aria-checked', String(selected));
        });
      });
    });

    setColorwayChrome(colorway);
    paintSequence();
    if (badge) {
      badge.textContent = frames
        ? `Rotation 360° · ${frames.length} vues photographiées`
        : hasBack() ? 'Rotation simulée · 2 vues' : 'Vue face · rotation limitée';
    }
  }

  function setColorwayChrome(next) {
    if (!next) return;
    if (config.colorValue) config.colorValue.textContent = next.name;
    config.swatches.querySelectorAll('[data-color]').forEach((button) => {
      const selected = button.dataset.color === next.id;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-checked', String(selected));
    });
  }

  function setColorway(next) {
    colorway = next;
    setColorwayChrome(next);
    const apply = () => {
      detailImage = null;
      currentView = 'front';
      paintFaces();
      paintSequence();
      updateViewButtons();
      paintRotation();
      if (badge) {
        badge.textContent = frames
          ? `Rotation 360° · ${frames.length} vues photographiées`
          : hasBack() ? 'Rotation simulée · 2 vues' : 'Vue face · rotation limitée';
      }
    };
    if (reduceMotion) { apply(); return; }
    flash?.classList.add('is-on');
    window.setTimeout(() => {
      apply();
      flash?.classList.remove('is-on');
    }, 210);
  }

  /* ---------- Quantité & sélection --------------------------------------- */
  root.querySelector('[data-qty-increase]')?.addEventListener('click', () => {
    quantity = Math.min(10, quantity + 1);
    if (config.qty) config.qty.value = String(quantity);
  });
  root.querySelector('[data-qty-decrease]')?.addEventListener('click', () => {
    quantity = Math.max(1, quantity - 1);
    if (config.qty) config.qty.value = String(quantity);
  });
  config.qty?.addEventListener('change', () => {
    quantity = Math.max(1, Math.min(10, Number(config.qty.value) || 1));
    config.qty.value = String(quantity);
  });

  function ensureSize() {
    if (size) return true;
    showToast('Choisissez une taille. Vous pouvez aussi nous demander conseil par message.');
    config.sizes.querySelector('[data-size]:not([disabled])')?.focus();
    return false;
  }

  config.addButton.addEventListener('click', () => {
    if (!product || !ensureSize()) return;
    if (!addItem({ productId: product.id, colorId: colorway?.id, size, quantity })) {
      showToast('Cette pièce n’est plus disponible dans le catalogue.');
      return;
    }
    const button = config.addButton;
    button.classList.add('is-confirmed');
    button.querySelector('.add-to-cart__label').textContent = 'Ajouté à la sélection';
    showToast(`${product.name} · ${colorway?.name || 'coloris'} · ${size} ajouté à la sélection.`);

    const cartTarget = document.querySelector('[data-cart-open]');
    if (cartTarget && !reduceMotion) {
      const inner = turntable.getBoundingClientRect();
      const toRect = cartTarget.getBoundingClientRect();
      flyCloth({
        src: detailImage || imageFor('front'),
        from: { left: inner.left + inner.width * 0.25, top: inner.top + inner.height * 0.15, width: inner.width * 0.5, height: inner.height * 0.7 },
        to: { left: toRect.left, top: toRect.top, width: toRect.width * 1.6, height: toRect.height * 1.6 },
        duration: 620
      });
    }
    window.setTimeout(() => {
      button.classList.remove('is-confirmed');
      button.querySelector('.add-to-cart__label').textContent = 'Ajouter à la sélection';
    }, 2600);
    onAdd?.(product, { colorway, size, quantity });
  });

  root.querySelector('[data-order-now]')?.addEventListener('click', () => {
    if (!product || !ensureSize()) return;
    addItem({ productId: product.id, colorId: colorway?.id, size, quantity });
    document.querySelector('[data-cart-open]')?.click();
  });

  return { open, close, setView, get product() { return product; } };
}
