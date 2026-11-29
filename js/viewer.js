/* ==========================================================================
   LALAHOUSE — Visualiseur 3D & Configurateur de commande WhatsApp
   · Mode 3D réel (Three.js r187 local) : rotation 360° + inclinaison + zoom,
     texturation textile procédurale, teinte dynamique par coloris, sans cadre
     artificiel autour du vêtement.
   · Bascule transparente vers « Photos studio » (vues Face / Dos / Profil /
     Détail ou vraie séquence frames360) — jamais de fausse 3D CSS sur photo.
   · Commande directe WhatsApp désactivée tant que taille et coloris ne sont
     pas sélectionnés, avec confirmation visuelle avant/après ouverture.
   ========================================================================== */
import { escapeHTML, formatPrice } from './catalog.js';
import { showToast, flyCloth, openWhatsApp, buildProductWhatsAppMessage, WHATSAPP_NUMBER } from './ui.js';
import { is3DCapable } from './three-viewer.js';

export function initViewer({ catalog, onClose }) {
  const root = document.getElementById('viewer');
  if (!root) return null;

  const panel = root.querySelector('.viewer-panel');
  const stage = root.querySelector('[data-viewer-stage]');
  const photoStage = root.querySelector('[data-photo-stage]');
  const photoImg = root.querySelector('[data-photo-img]');
  const flash = root.querySelector('[data-viewer-flash]');
  const badge = root.querySelector('[data-viewer-badge]');
  const readout = root.querySelector('[data-viewer-readout] span');
  const zoomLevel = root.querySelector('[data-zoom-level]');
  const hint = root.querySelector('[data-viewer-hint]');
  const emptyMsg = root.querySelector('[data-viewer-empty]');
  const modeSwitch = root.querySelector('[data-mode-switch]');

  const config = {
    statusTag: root.querySelector('[data-config-status]'),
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
    colorBlock: root.querySelector('[data-block-colorways]'),
    orderBtn: root.querySelector('[data-order-whatsapp]'),
    orderLabel: root.querySelector('[data-order-label]'),
    orderSummary: root.querySelector('[data-order-summary]'),
    orderHint: root.querySelector('[data-order-hint]')
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const whatsappNumber = catalog?.brand?.whatsapp || WHATSAPP_NUMBER;

  let product = null;
  let colorway = null;
  let size = null;
  let zoom = 1;
  let currentView = 'front';
  let displayMode = 'photo'; // '3d' | 'photo' | 'sequence'
  let frames = null;
  let frameIndex = 0;
  let three = null;
  let threeLoadToken = 0;
  let lastFocus = null;

  // Geste photo / séquence 360
  let dragging = false;
  let pointerId = null;
  let startX = 0;
  let lastX = 0;

  /* ---------- Utilitaires de disponibilité visuelle ----------------------- */
  function imageFor(view) {
    if (!product) return null;
    const cImgs = colorway?.images || {};
    if (Object.prototype.hasOwnProperty.call(cImgs, view)) {
      return cImgs[view] || null;
    }
    return product.images?.[view] || null;
  }

  function anyStudioPhoto() {
    if (!product) return null;
    return imageFor('front') || imageFor('back') || imageFor('side') || imageFor('detail')
      || product.images?.front || product.images?.back || null;
  }

  function hasModel3D() {
    return Boolean(product?.model3d && is3DCapable());
  }

  /* ---------- Ouverture & fermeture --------------------------------------- */
  function open(nextProduct, sourceNode) {
    if (!nextProduct) return;
    product = nextProduct;
    colorway = product.colorways[0] || null;
    size = null;
    zoom = 1;
    currentView = 'front';
    frames = Array.isArray(product.frames360) && product.frames360.length >= 2 ? product.frames360 : null;

    lastFocus = document.activeElement;
    root.classList.add('is-open', 'is-entering');
    root.setAttribute('aria-hidden', 'false');
    document.body.classList.add('viewer-open');

    // Priorité au vrai modèle 3D dès qu'il est supporté ; sinon séquence 360 ou photos studio.
    displayMode = hasModel3D() ? '3d' : frames ? 'sequence' : 'photo';

    renderConfig();
    syncModeSwitcher();
    paintPhotoOrSequence();
    applyZoom();
    updateViewButtons();
    updateReadoutAndHint();
    updateOrderState();

    if (displayMode === '3d') {
      prepare3D();
    } else {
      dispose3D();
    }

    const finishOpening = () => {
      panel?.focus({ preventScroll: true });
      window.setTimeout(() => root.classList.remove('is-entering'), 580);
    };

    const flySrc = imageFor('front') || product.images?.front;
    if (sourceNode && flySrc && !reduceMotion) {
      const fromRect = sourceNode.getBoundingClientRect();
      const toRect = stage.getBoundingClientRect();
      flyCloth({
        src: flySrc,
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
  }

  function close() {
    threeLoadToken += 1;
    dispose3D();
    root.classList.remove('is-open', 'is-entering', 'has-3d', 'has-sequence');
    root.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('viewer-open');
    onClose?.();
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
    if (event.key === 'Escape' && root.classList.contains('is-open')) {
      close();
      return;
    }
    if (!root.classList.contains('is-open')) return;
    if (event.target.closest('input, select, textarea')) return;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (displayMode === '3d' && three) three.rotateBy(-Math.PI * 0.25);
      else stepPhotoView(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (displayMode === '3d' && three) three.rotateBy(Math.PI * 0.25);
      else stepPhotoView(-1);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      setZoom(zoom + 0.2);
    } else if (event.key === '-') {
      event.preventDefault();
      setZoom(zoom - 0.2);
    }
  });

  /* ---------- Bascule Modèle 3D ↔ Photos Studio -------------------------- */
  function syncModeSwitcher() {
    if (!modeSwitch) return;
    const can3d = hasModel3D();
    const hasPhotos = Boolean(anyStudioPhoto() || frames);
    modeSwitch.hidden = !(can3d && hasPhotos);

    modeSwitch.querySelectorAll('[data-stage-mode]').forEach((btn) => {
      const m = btn.dataset.stageMode;
      const active = (m === '3d' && displayMode === '3d') || (m === 'photo' && displayMode !== '3d');
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  modeSwitch?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-stage-mode]');
    if (!btn || !product) return;
    const targetMode = btn.dataset.stageMode;
    if (targetMode === '3d') {
      if (!hasModel3D()) return;
      displayMode = '3d';
      syncModeSwitcher();
      prepare3D();
      updateViewButtons();
      updateReadoutAndHint();
    } else {
      threeLoadToken += 1;
      dispose3D();
      displayMode = frames ? 'sequence' : 'photo';
      syncModeSwitcher();
      paintPhotoOrSequence();
      updateViewButtons();
      updateReadoutAndHint();
    }
  });

  /* ---------- Rendu 3D WebGL (Three.js) ----------------------------------- */
  async function prepare3D() {
    const myToken = ++threeLoadToken;
    dispose3D();
    if (!product?.model3d || !is3DCapable()) return;

    root.classList.remove('has-3d');
    let loader = stage.querySelector('.viewer-loader');
    if (!loader) {
      loader = document.createElement('div');
      loader.className = 'viewer-loader';
      loader.setAttribute('aria-label', 'Chargement du modèle 3D');
      stage.appendChild(loader);
    }

    try {
      const { createThreeViewer } = await import('./three-viewer.js');
      if (myToken !== threeLoadToken || !root.classList.contains('is-open') || displayMode !== '3d') return;

      const host = document.createElement('div');
      host.className = 'viewer-3d';
      stage.appendChild(host);

      three = await createThreeViewer(host, product.model3d, {
        initialColor: colorway?.hex || null,
        onAngleChange: (deg) => {
          if (readout && displayMode === '3d') readout.textContent = `${deg}°`;
        },
        onZoomChange: (z) => {
          zoom = z;
          if (zoomLevel && displayMode === '3d') zoomLevel.textContent = `${Math.round(zoom * 100)} %`;
        }
      });

      if (myToken !== threeLoadToken || !root.classList.contains('is-open') || displayMode !== '3d') {
        three.dispose();
        three = null;
        return;
      }

      root.classList.add('has-3d');
      if (emptyMsg) emptyMsg.hidden = true;
      updateViewButtons();
      updateReadoutAndHint();
    } catch (error) {
      console.warn('LalaHouse — repli vers visuel studio :', error);
      displayMode = frames ? 'sequence' : 'photo';
      dispose3D();
      syncModeSwitcher();
      paintPhotoOrSequence();
      updateViewButtons();
      updateReadoutAndHint();
    } finally {
      stage.querySelector('.viewer-loader')?.remove();
    }
  }

  function dispose3D() {
    if (!three) {
      stage.querySelector('.viewer-3d')?.remove();
      stage.querySelector('.viewer-loader')?.remove();
      root.classList.remove('has-3d');
      return;
    }
    try { three.dispose(); } catch (_) { /* déjà libéré */ }
    three = null;
    root.classList.remove('has-3d');
    stage.querySelector('.viewer-3d')?.remove();
    stage.querySelector('.viewer-loader')?.remove();
  }

  /* ---------- Rendu Photo Studio / Séquence 360 --------------------------- */
  function paintPhotoOrSequence() {
    if (!product || !photoImg) return;

    root.classList.toggle('has-sequence', displayMode === 'sequence' && Boolean(frames));

    if (displayMode === 'sequence' && frames) {
      const idx = ((frameIndex % frames.length) + frames.length) % frames.length;
      photoImg.src = frames[idx];
      photoImg.alt = `${product.name}, vue ${idx + 1} sur ${frames.length}`;
      if (emptyMsg) emptyMsg.hidden = true;
      return;
    }

    const src = imageFor(currentView) || product.images?.[currentView] || anyStudioPhoto();
    if (!src) {
      photoImg.removeAttribute('src');
      if (photoStage) photoStage.hidden = true;
      if (emptyMsg) {
        emptyMsg.hidden = false;
        const msgNode = emptyMsg.querySelector('p');
        if (msgNode) {
          msgNode.textContent = product?.model3d
            ? (is3DCapable()
                ? 'Ce prototype est exclusivement disponible en vue 3D interactive.'
                : 'Ce modèle 3D nécessite WebGL pour l’affichage interactif.')
            : 'Visuel studio non encore photographié pour cette pièce.';
        }
      }
      return;
    }

    if (photoStage) photoStage.hidden = false;
    if (emptyMsg) emptyMsg.hidden = true;
    photoImg.alt = currentView === 'back'
      ? `${product.name}, vue de dos`
      : currentView === 'detail'
        ? `${product.name}, détail matière`
        : product.alt || product.name;
    photoImg.src = src;
  }

  function setView(view) {
    if (!product) return;

    if (displayMode === '3d' && three) {
      currentView = view;
      three.setView(view);
      updateViewButtons();
      return;
    }

    const available = imageFor(view);
    if (!available) {
      const labels = { back: 'la vue dos', side: 'la vue profil', detail: 'le détail' };
      showToast(`Photo studio indisponible pour ${labels[view] || 'cet angle'} sur ce coloris.`);
      return;
    }

    currentView = view;
    if (reduceMotion || !flash) {
      paintPhotoOrSequence();
    } else {
      flash.classList.add('is-on');
      window.setTimeout(() => {
        paintPhotoOrSequence();
        flash.classList.remove('is-on');
      }, 160);
    }
    updateViewButtons();
    updateReadoutAndHint();
  }

  function stepPhotoView(dir) {
    if (displayMode === 'sequence' && frames) {
      frameIndex = ((frameIndex + dir) % frames.length + frames.length) % frames.length;
      paintPhotoOrSequence();
      updateReadoutAndHint();
      return;
    }
    const order = ['front', 'back', 'side', 'detail'].filter((v) => Boolean(imageFor(v)));
    if (order.length <= 1) return;
    const idx = Math.max(0, order.indexOf(currentView));
    const nextIdx = (idx + dir + order.length) % order.length;
    setView(order[nextIdx]);
  }

  function updateViewButtons() {
    root.querySelectorAll('[data-view]').forEach((button) => {
      const view = button.dataset.view;
      const enabled = displayMode === '3d'
        ? true // En 3D véritable, Face / Dos / Profil / Détail orientent la caméra librement
        : Boolean(imageFor(view));
      button.disabled = !enabled;
      const selected = view === currentView;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    });
  }

  function updateReadoutAndHint() {
    if (!product) return;

    if (displayMode === '3d') {
      if (badge) badge.textContent = 'Modèle 3D · Rotation 360° réelle';
      if (hint) hint.textContent = 'Glissez librement pour inspecter sous tous les angles · molette ou pincement pour zoomer';
      return;
    }

    if (displayMode === 'sequence' && frames) {
      if (badge) badge.textContent = `Séquence 360° · ${frames.length} photos`;
      if (readout) readout.textContent = `${Math.round((frameIndex / frames.length) * 360)}°`;
      if (hint) hint.textContent = 'Glissez horizontalement pour parcourir les angles photographiés';
      return;
    }

    const angleLabels = { front: 'Face', back: 'Dos', side: 'Profil', detail: 'Détail' };
    const hasBack = Boolean(imageFor('back'));
    if (badge) badge.textContent = hasBack ? 'Photos studio · Multi-vues' : 'Photo studio · Vue face';
    if (readout) readout.textContent = angleLabels[currentView] || 'Face';
    if (hint) {
      hint.textContent = hasBack
        ? 'Glissez ou utilisez Face / Dos pour changer d’angle photo'
        : 'Vue studio unique pour ce coloris';
    }
  }

  /* ---------- Gestes en mode photo / séquence (la 3D utilise OrbitControls) */
  stage.addEventListener('pointerdown', (event) => {
    if (displayMode === '3d') return;
    if (event.target.closest('button, input, select, a')) return;
    dragging = true;
    pointerId = event.pointerId;
    startX = lastX = event.clientX;
    stage.classList.add('is-dragging');
    stage.setPointerCapture?.(event.pointerId);
  });

  stage.addEventListener('pointermove', (event) => {
    if (!dragging || event.pointerId !== pointerId || displayMode === '3d') return;
    const dx = event.clientX - lastX;
    if (displayMode === 'sequence' && frames && Math.abs(dx) > 12) {
      stepPhotoView(dx > 0 ? 1 : -1);
      lastX = event.clientX;
    }
  });

  const endPhotoDrag = (event) => {
    if (!dragging) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointerId) return;
    dragging = false;
    stage.classList.remove('is-dragging');
    try { stage.releasePointerCapture?.(pointerId); } catch (_) { /* déjà relâché */ }
    if (displayMode === 'photo' && Math.abs(event.clientX - startX) > 42) {
      stepPhotoView(event.clientX - startX < 0 ? 1 : -1);
    }
  };
  stage.addEventListener('pointerup', endPhotoDrag);
  stage.addEventListener('pointercancel', endPhotoDrag);

  stage.addEventListener('wheel', (event) => {
    if (displayMode === '3d') return; // OrbitControls gère le zoom natif en 3D
    if (!event.ctrlKey && !event.metaKey && Math.abs(event.deltaY) < 14) return;
    event.preventDefault();
    setZoom(zoom + (event.deltaY > 0 ? -0.12 : 0.12));
  }, { passive: false });

  function setZoom(value) {
    zoom = Math.max(1, Math.min(2.3, Math.round(value * 100) / 100));
    applyZoom();
  }

  function applyZoom() {
    if (displayMode === '3d' && three) {
      three.setZoom(zoom);
    } else if (photoStage) {
      photoStage.style.setProperty('--zoom', String(zoom));
    }
    if (zoomLevel) zoomLevel.textContent = `${Math.round(zoom * 100)} %`;
  }

  root.querySelectorAll('[data-zoom]').forEach((button) => {
    button.addEventListener('click', () => setZoom(zoom + (button.dataset.zoom === 'in' ? 0.25 : -0.25)));
  });
  root.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });

  /* ---------- Configurateur & Commande directe WhatsApp ------------------- */
  function renderConfig() {
    if (!product) return;
    const isIllustrative = product.catalogType === 'illustrative';
    const priceText = formatPrice(product.price, product.currency, product.priceLabel || 'Modèle illustratif');

    if (config.statusTag) {
      config.statusTag.textContent = isIllustrative
        ? 'Modèle illustratif · Aperçu collection'
        : 'Pièce boutique · Commande directe WhatsApp';
      config.statusTag.className = `config-status-pill ${isIllustrative ? 'is-illustrative' : 'is-boutique'}`;
    }

    config.name.textContent = product.name;
    config.index.textContent = `Nº ${product.sku || '—'}`;
    config.category.textContent = product.categoryLabel;
    config.price.textContent = priceText;
    config.desc.textContent = product.story || product.description;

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
      ['Statut', isIllustrative ? 'Modèle illustratif (aperçu)' : 'Pièce réelle en boutique'],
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
      ? 'Sélectionnez une taille disponible pour activer le bouton WhatsApp. Les tailles barrées ne sont pas proposées.'
      : 'Tailles à confirmer directement sur WhatsApp avec la boutique.';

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
        updateOrderState();
      });
    });

    setColorwayChrome(colorway);
    updateOrderState();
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
    updateOrderState();

    // Mise à jour en direct du modèle 3D dans la nuance sélectionnée
    if (three && next.hex) {
      three.setColor(next.hex);
    }

    if (displayMode !== '3d') {
      const hasColorPhoto = Boolean(imageFor('front'));
      if (!hasColorPhoto && hasModel3D()) {
        // Ce coloris n'a pas sa propre photo studio : bascule naturelle vers le modèle 3D teinté
        displayMode = '3d';
        syncModeSwitcher();
        prepare3D();
        updateViewButtons();
        updateReadoutAndHint();
        showToast(`Coloris ${next.name} appliqué sur le modèle 3D interactif.`);
        return;
      }
      currentView = 'front';
      if (reduceMotion || !flash) {
        paintPhotoOrSequence();
      } else {
        flash.classList.add('is-on');
        window.setTimeout(() => {
          paintPhotoOrSequence();
          flash.classList.remove('is-on');
        }, 180);
      }
      updateViewButtons();
      updateReadoutAndHint();
    }
  }

  function updateOrderState() {
    if (!product || !config.orderBtn) return;
    const isIllustrative = product.catalogType === 'illustrative';
    const hasOfferedSizes = product.sizes.some((s) => s.offered && (s.stock === null || s.stock === undefined || s.stock > 0));
    const ready = Boolean(colorway || !product.colorways.length) && (Boolean(size) || !hasOfferedSizes);

    config.orderBtn.disabled = !ready;
    config.orderBtn.classList.remove('is-confirmed');

    if (config.orderLabel) {
      config.orderLabel.textContent = isIllustrative
        ? 'Demander sur WhatsApp'
        : 'Commander sur WhatsApp';
    }

    if (config.orderSummary) {
      config.orderSummary.textContent = ready
        ? `${colorway?.name || ''} · ${size || 'Taille libre'}`
        : 'Choisir taille';
    }

    if (config.orderHint) {
      if (!ready) {
        config.orderHint.textContent = 'Sélectionnez une taille disponible pour activer la commande directe sur WhatsApp.';
        config.orderHint.classList.remove('is-ready');
      } else {
        const pricePart = product.price
          ? ` · ${formatPrice(product.price, product.currency)}`
          : '';
        config.orderHint.textContent = `Sélection prête : ${product.name} (${colorway?.name || 'coloris'}, taille ${size || 'à préciser'}${pricePart}).`;
        config.orderHint.classList.add('is-ready');
      }
    }
  }

  config.orderBtn?.addEventListener('click', () => {
    if (!product) return;
    if (!size && product.sizes.some((s) => s.offered)) {
      showToast('Veuillez d’abord sélectionner une taille disponible.');
      config.sizes.querySelector('[data-size]:not([disabled])')?.focus();
      return;
    }

    const chosenSize = size || 'À confirmer';
    const message = buildProductWhatsAppMessage({ product, colorway, size: chosenSize });

    config.orderBtn.classList.add('is-confirmed');
    if (config.orderLabel) config.orderLabel.textContent = 'Ouverture de WhatsApp…';

    showToast(`Message prêt pour ${product.name} (${colorway?.name || 'coloris'} · ${chosenSize}).`);
    openWhatsApp(message, whatsappNumber);

    window.setTimeout(() => {
      if (config.orderBtn) config.orderBtn.classList.remove('is-confirmed');
      updateOrderState();
    }, 2800);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && three && displayMode === '3d') {
      three.wake?.();
    }
  });

  return { open, close, setView, get product() { return product; } };
}
