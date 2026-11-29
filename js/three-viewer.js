/* ==========================================================================
   LALAHOUSE — Visualiseur 3D WebGL (Three.js local r187)
   Chargé à la demande dès qu'une pièce possède un modèle `.glb`.
   Aucune dépendance CDN : Three.js, GLTFLoader, OrbitControls et
   RoomEnvironment sont servis localement depuis `assets/vendor/three/`.
   ========================================================================== */

const VENDOR_BASE = new URL('../assets/vendor/three/', import.meta.url).href;

let webglCapability = null;
export function is3DCapable() {
  if (webglCapability !== null) return webglCapability;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    webglCapability = Boolean(gl);
    if (gl && typeof gl.getExtension === 'function') {
      gl.getExtension('WEBGL_lose_context')?.loseContext?.();
    }
  } catch (_) {
    webglCapability = false;
  }
  return webglCapability;
}

const weaveTextureCache = new Map();

function createFabricTextures(THREE, weave = 'cotton') {
  if (weaveTextureCache.has(weave)) return weaveTextureCache.get(weave);

  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const ctx = bumpCanvas.getContext('2d');

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Bruit déterministe léger pour simuler le grain textile réel sans artefact.
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let v = 128;

      if (weave === 'linen') {
        const warp = Math.sin(x * 0.75) * 14 + (rand() - 0.5) * 26;
        const weft = Math.sin(y * 0.72) * 14 + (rand() - 0.5) * 22;
        const slub = ((y % 17 === 0) ? 14 : 0) + ((x % 23 === 0) ? -10 : 0);
        v = 128 + warp + weft + slub;
      } else if (weave === 'denim' || weave === 'twill') {
        const diag = Math.sin((x + y * 1.15) * 0.85) * 24;
        const cross = Math.sin((x - y) * 0.35) * 8;
        v = 128 + diag + cross + (rand() - 0.5) * 18;
      } else if (weave === 'pique') {
        const cell = Math.sin(x * 1.1) * Math.sin(y * 1.1) * 26;
        v = 128 + cell + (rand() - 0.5) * 12;
      } else if (weave === 'fleece') {
        v = 128 + (rand() - 0.5) * 34 + Math.sin(x * 0.25) * Math.cos(y * 0.25) * 10;
      } else if (weave === 'silk' || weave === 'bazin') {
        const fine = Math.sin(x * 1.6) * 5 + Math.sin(y * 1.6) * 5;
        v = 128 + fine + (rand() - 0.5) * 8;
      } else if (weave === 'suiting') {
        const weaveAlt = (((x >> 1) + (y >> 1)) & 1) ? 12 : -12;
        v = 128 + weaveAlt + (rand() - 0.5) * 12;
      } else {
        // Jersey de coton
        const rib = Math.sin(x * 1.25) * 12 + Math.cos(y * 0.9) * 8;
        v = 128 + rib + (rand() - 0.5) * 14;
      }

      const c = Math.max(0, Math.min(255, Math.round(v)));
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  const repeat = weave === 'linen' || weave === 'denim' ? 6 : weave === 'silk' ? 10 : 8;
  bumpMap.repeat.set(repeat, repeat);
  bumpMap.anisotropy = 4;

  const result = { bumpMap };
  weaveTextureCache.set(weave, result);
  return result;
}

function createContactShadowTexture(THREE) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.46);
  grad.addColorStop(0, 'rgba(26, 24, 19, 0.22)');
  grad.addColorStop(0.45, 'rgba(26, 24, 19, 0.09)');
  grad.addColorStop(1, 'rgba(26, 24, 19, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Monte le visualiseur 3D interactif dans `container`.
 * @param {HTMLElement} container
 * @param {string} modelUrl
 * @param {object} [options]
 */
export async function createThreeViewer(container, modelUrl, {
  initialColor = null,
  onAngleChange = null,
  onZoomChange = null
} = {}) {
  if (!container || !modelUrl) throw new Error('Modèle 3D indisponible');
  if (!is3DCapable()) throw new Error('WebGL indisponible sur cet appareil');

  const [THREE, { GLTFLoader }, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
    import(/* @vite-ignore */ `${VENDOR_BASE}three.module.js`),
    import(/* @vite-ignore */ `${VENDOR_BASE}GLTFLoader.js`),
    import(/* @vite-ignore */ `${VENDOR_BASE}OrbitControls.js`),
    import(/* @vite-ignore */ `${VENDOR_BASE}RoomEnvironment.js`)
  ]);

  const scene = new THREE.Scene();
  // Fond transparent : s'intègre directement à la scène studio sans cadre fermé.
  scene.background = null;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'default'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.domElement.className = 'three-canvas';
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  // Éclairage atelier doux et naturel
  scene.add(new THREE.HemisphereLight(0xfdf9f0, 0xa89b86, 1.05));

  const keyLight = new THREE.DirectionalLight(0xfff6e7, 1.65);
  keyLight.position.set(2.4, 3.6, 3.4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xf2ebe0, 0.72);
  fillLight.position.set(-2.6, 1.4, 2.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xe5d6bf, 0.85);
  rimLight.position.set(-1.4, 2.2, -3.2);
  scene.add(rimLight);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(modelUrl);
  const model = gltf.scene;

  // Normalisation de l'échelle et centrage exact
  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);
  model.position.sub(rawCenter);

  const pivot = new THREE.Group();
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z) || 1;
  const targetHeight = 2.35;
  const scaleFactor = targetHeight / (rawSize.y || maxDim);
  pivot.scale.setScalar(scaleFactor);
  pivot.add(model);
  scene.add(pivot);

  // Calcul des bornes après mise à l'échelle pour un cadrage sans coupure
  pivot.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(pivot);
  const scaledSize = new THREE.Vector3();
  scaledBox.getSize(scaledSize);

  const baseDistance = Math.max(4.5, scaledSize.y * 2.15, scaledSize.x * 2.55);
  camera.position.set(0, 0.04, baseDistance);

  // Ombre douce au sol sous le vêtement
  const shadowTex = createContactShadowTexture(THREE);
  const shadowGeo = new THREE.PlaneGeometry(Math.max(1.5, scaledSize.x * 1.45), Math.max(1.1, scaledSize.z * 2.6 + 0.9));
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.78
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, scaledBox.min.y - 0.14, 0);
  scene.add(shadowMesh);

  // Application des textures de tissage et recensement des matériaux colorables
  const tintTargets = {
    main: [],
    trim: [],
    inner: []
  };

  model.traverse((node) => {
    if (!node.isMesh || !node.material) return;
    const mat = node.material;
    const mName = String(mat.name || '');

    if (mName.startsWith('fabric_main_')) {
      const weave = mName.replace('fabric_main_', '') || 'cotton';
      const { bumpMap } = createFabricTextures(THREE, weave);
      mat.bumpMap = bumpMap;
      mat.bumpScale = weave === 'silk' || weave === 'bazin' ? 0.004 : weave === 'linen' || weave === 'denim' ? 0.015 : 0.01;
      mat.envMapIntensity = weave === 'silk' || weave === 'bazin' ? 0.55 : 0.25;
      mat.needsUpdate = true;
      tintTargets.main.push(mat);
    } else if (mName === 'fabric_trim') {
      const { bumpMap } = createFabricTextures(THREE, 'cotton');
      mat.bumpMap = bumpMap;
      mat.bumpScale = 0.01;
      mat.envMapIntensity = 0.25;
      mat.needsUpdate = true;
      tintTargets.trim.push(mat);
    } else if (mName === 'fabric_inner') {
      mat.envMapIntensity = 0.18;
      tintTargets.inner.push(mat);
    } else if (mName === 'hanger_wood' || mName === 'button_hardware' || mName === 'hanger_hook') {
      mat.envMapIntensity = 0.72;
    }
  });

  // Contrôles tactiles & souris : 360° horizontal + inclinaison verticale douce + zoom
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.02, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.enablePan = false;
  controls.rotateSpeed = 0.82;
  controls.zoomSpeed = 0.75;
  controls.minPolarAngle = Math.PI * 0.26;
  controls.maxPolarAngle = Math.PI * 0.74;
  controls.minDistance = baseDistance * 0.44;
  controls.maxDistance = baseDistance * 1.12;
  controls.update();

  let disposed = false;
  let rafId = null;
  let needsRender = true;
  let lastReportedDeg = -1;
  let lastReportedZoom = -1;

  // Animations douces vers un angle cible ou un coloris cible
  let camAnim = null;
  let colorAnim = null;

  const spherical = new THREE.Spherical();
  const tempVec = new THREE.Vector3();

  const wake = () => {
    needsRender = true;
    if (!disposed && rafId === null) {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  controls.addEventListener('change', () => {
    wake();
  });
  controls.addEventListener('start', () => {
    camAnim = null; // Le geste de l'utilisateur prend immédiatement la main
    wake();
  });

  function applyColorImmediate(hex) {
    if (!hex) return;
    const base = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const trimColor = new THREE.Color().setHSL(hsl.h, Math.max(0, hsl.s * 0.92), Math.max(0.05, Math.min(0.95, hsl.l * 0.95)));
    const innerColor = new THREE.Color().setHSL(hsl.h, Math.max(0, hsl.s * 0.78), Math.max(0.04, hsl.l * 0.68));
    tintTargets.main.forEach((m) => m.color.copy(base));
    tintTargets.trim.forEach((m) => m.color.copy(trimColor));
    tintTargets.inner.forEach((m) => m.color.copy(innerColor));
  }

  if (initialColor) applyColorImmediate(initialColor);

  function setColor(hex) {
    if (!hex) return;
    const targetMain = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    targetMain.getHSL(hsl);
    const targetTrim = new THREE.Color().setHSL(hsl.h, Math.max(0, hsl.s * 0.92), Math.max(0.05, Math.min(0.95, hsl.l * 0.95)));
    const targetInner = new THREE.Color().setHSL(hsl.h, Math.max(0, hsl.s * 0.78), Math.max(0.04, hsl.l * 0.68));

    colorAnim = {
      progress: 0,
      mainFrom: tintTargets.main.map((m) => m.color.clone()),
      trimFrom: tintTargets.trim.map((m) => m.color.clone()),
      innerFrom: tintTargets.inner.map((m) => m.color.clone()),
      targetMain,
      targetTrim,
      targetInner
    };
    wake();
  }

  function animateToSpherical({ azimuth = null, polar = null, radius = null, duration = 420 }) {
    tempVec.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(tempVec);

    let targetAz = azimuth !== null ? azimuth : spherical.theta;
    // Choisit le plus court chemin angulaire
    while (targetAz - spherical.theta > Math.PI) targetAz -= Math.PI * 2;
    while (targetAz - spherical.theta < -Math.PI) targetAz += Math.PI * 2;

    camAnim = {
      startTime: performance.now(),
      duration,
      fromTheta: spherical.theta,
      fromPhi: spherical.phi,
      fromRadius: spherical.radius,
      toTheta: targetAz,
      toPhi: polar !== null ? polar : spherical.phi,
      toRadius: radius !== null ? Math.max(controls.minDistance, Math.min(controls.maxDistance, radius)) : spherical.radius
    };
    wake();
  }

  function setView(view) {
    if (view === 'front') animateToSpherical({ azimuth: 0, polar: Math.PI * 0.49, radius: baseDistance });
    else if (view === 'back') animateToSpherical({ azimuth: Math.PI, polar: Math.PI * 0.49, radius: baseDistance });
    else if (view === 'side') animateToSpherical({ azimuth: Math.PI * 0.5, polar: Math.PI * 0.49, radius: baseDistance });
    else if (view === 'detail') animateToSpherical({ azimuth: 0.36, polar: Math.PI * 0.45, radius: baseDistance * 0.58 });
  }

  function setZoom(zoomFactor) {
    const z = Math.max(1, Math.min(2.3, zoomFactor));
    const targetRadius = baseDistance / z;
    animateToSpherical({ radius: targetRadius, duration: 220 });
  }

  function rotateBy(deltaRad) {
    tempVec.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(tempVec);
    animateToSpherical({ azimuth: spherical.theta + deltaRad, duration: 280 });
  }

  const resize = () => {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Adapte la focale pour les écrans étroits en portrait
    camera.fov = width / height < 0.85 ? 36 : 30;
    camera.updateProjectionMatrix();
    wake();
  };

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  resize();

  let lastFrameTime = performance.now();
  function tick(now) {
    if (disposed) { rafId = null; return; }
    const dt = Math.min(50, Math.max(4, now - lastFrameTime));
    lastFrameTime = now;

    let activeWork = false;

    if (camAnim) {
      const t = Math.min(1, (now - camAnim.startTime) / camAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      spherical.theta = camAnim.fromTheta + (camAnim.toTheta - camAnim.fromTheta) * ease;
      spherical.phi = camAnim.fromPhi + (camAnim.toPhi - camAnim.fromPhi) * ease;
      spherical.radius = camAnim.fromRadius + (camAnim.toRadius - camAnim.fromRadius) * ease;
      tempVec.setFromSpherical(spherical).add(controls.target);
      camera.position.copy(tempVec);
      camera.lookAt(controls.target);
      if (t >= 1) camAnim = null;
      activeWork = true;
    }

    if (colorAnim) {
      colorAnim.progress = Math.min(1, colorAnim.progress + dt / 240);
      const e = colorAnim.progress;
      tintTargets.main.forEach((m, i) => m.color.lerpColors(colorAnim.mainFrom[i], colorAnim.targetMain, e));
      tintTargets.trim.forEach((m, i) => m.color.lerpColors(colorAnim.trimFrom[i], colorAnim.targetTrim, e));
      tintTargets.inner.forEach((m, i) => m.color.lerpColors(colorAnim.innerFrom[i], colorAnim.targetInner, e));
      if (colorAnim.progress >= 1) colorAnim = null;
      activeWork = true;
    }

    const dampingChanged = controls.update();
    if (dampingChanged) activeWork = true;

    renderer.render(scene, camera);

    // Mise à jour de l'angle et du zoom pour la barre d'interface
    tempVec.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(tempVec);
    const deg = ((Math.round((spherical.theta * 180) / Math.PI) % 360) + 360) % 360;
    if (deg !== lastReportedDeg) {
      lastReportedDeg = deg;
      onAngleChange?.(deg);
    }
    const zRatio = Math.round((baseDistance / Math.max(0.5, spherical.radius)) * 100) / 100;
    if (Math.abs(zRatio - lastReportedZoom) >= 0.02) {
      lastReportedZoom = zRatio;
      onZoomChange?.(zRatio);
    }

    if (activeWork || needsRender) {
      needsRender = false;
      rafId = window.requestAnimationFrame(tick);
    } else {
      rafId = null;
    }
  }

  wake();

  return {
    model,
    controls,
    setView,
    setZoom,
    rotateBy,
    setColor,
    wake,
    dispose() {
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      observer?.disconnect();
      controls.dispose();
      envTex?.dispose?.();
      pmrem?.dispose?.();
      shadowTex?.dispose?.();
      shadowGeo?.dispose?.();
      shadowMat?.dispose?.();
      scene.traverse((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose?.());
          else node.material?.dispose?.();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
