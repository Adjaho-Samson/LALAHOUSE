/* ==========================================================================
   LALAHOUSE — Visualiseur 3D (facultatif, chargé à la demande)
   Activé uniquement lorsqu'une pièce déclare un `model3d` (.glb/.gltf) et que
   l'appareil peut le supporter. Three.js n'est jamais téléchargé pour une pièce
   photographiée : le visualiseur photo reste le comportement par défaut.
   ========================================================================== */

const THREE_VERSION = '0.160.0';
const LOADER_URL = `https://unpkg.com/three@${THREE_VERSION}/build/three.module.js`;
const GLTF_URL = `https://unpkg.com/three@${THREE_VERSION}/examples/jsm/loaders/GLTFLoader.js`;

const canRun3D = () => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  return Boolean(gl);
};

/**
 * Monte un modèle 3D dans `container`.
 * @returns {Promise<{rotateBy, setZoom, dispose, model}>}
 */
export async function createThreeViewer(container, modelUrl, { background = 0xefe8dc } = {}) {
  if (!container || !modelUrl) throw new Error('Modèle 3D indisponible');
  if (!canRun3D()) throw new Error('WebGL indisponible sur cet appareil');

  const THREE = await import(/* @vite-ignore */ LOADER_URL);
  const { GLTFLoader } = await import(/* @vite-ignore */ GLTF_URL);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.15, 4.4);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.className = 'three-canvas';

  scene.add(new THREE.HemisphereLight(0xfbf6ec, 0x8d7f6b, 1.35));
  const key = new THREE.DirectionalLight(0xfff4e2, 2.1);
  key.position.set(2.6, 3.4, 3.2);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xd9c4a6, 0.9);
  rim.position.set(-3, 1.4, -2.4);
  scene.add(rim);

  const pivot = new THREE.Group();
  scene.add(pivot);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(modelUrl);
  const model = gltf.scene;

  // Cadrage automatique : le vêtement occupe la scène quelle que soit l'échelle du fichier.
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  model.position.sub(center);
  const maxDimension = Math.max(size.x, size.y, size.z) || 1;
  pivot.scale.setScalar(2.5 / maxDimension);
  pivot.add(model);

  let rotation = 0;
  let targetRotation = 0;
  let zoom = 1;
  let disposed = false;
  let rafId = null;

  const resize = () => {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  resize();

  const tick = () => {
    if (disposed) return;
    rotation += (targetRotation - rotation) * 0.14;
    pivot.rotation.y = rotation;
    camera.position.z = 4.4 / zoom;
    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(tick);
  };
  tick();

  return {
    model,
    rotateBy(delta) { targetRotation += delta; },
    setRotation(value) { targetRotation = value; },
    setZoom(value) { zoom = Math.max(1, Math.min(2.6, value)); },
    setColor(hex) {
      model.traverse((node) => {
        if (node.isMesh && node.material && 'color' in node.material) {
          node.material = node.material.clone();
          node.material.color.set(hex);
        }
      });
    },
    dispose() {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      scene.traverse((node) => {
        if (node.isMesh) {
          node.geometry?.dispose?.();
          if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose?.());
          else node.material?.dispose?.();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}

export const is3DCapable = canRun3D;
