import * as THREE from 'three';
import { createSkyGradient } from './textures.js';

const CAMERA_MODES = [
  {
    name: 'perto',
    position: new THREE.Vector3(0, 2.65, -5.9),
    target: new THREE.Vector3(0, 1.05, 8.0),
    fov: 68,
  },
  {
    name: 'longe',
    position: new THREE.Vector3(0, 5.1, -11.2),
    target: new THREE.Vector3(0, 1.2, 9.5),
    fov: 64,
  },
  {
    name: 'capô',
    // Above and just ahead of the vehicle origin: an over-dash / driver's view.
    position: new THREE.Vector3(0, 1.42, 0.72),
    target: new THREE.Vector3(0, 1.28, 28),
    fov: 72,
  },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Creates the shared scene, renderer and driving camera.
 * Vehicle convention: local +Z is forward; negative Y rotation turns right.
 */
export function createCore(canvas) {
  if (!canvas) throw new TypeError('createCore(canvas) requires a canvas element.');

  const scene = new THREE.Scene();
  scene.background = createSkyGradient();
  scene.fog = new THREE.FogExp2(0xc5dce5, 0.006);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const camera = new THREE.PerspectiveCamera(CAMERA_MODES[0].fov, 1, 0.1, 320);
  camera.position.set(0, CAMERA_MODES[0].position.y, -8);
  camera.lookAt(0, 1, 5);

  const hemisphere = new THREE.HemisphereLight(0xdaf0ff, 0x77715e, 1.55);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(0xfff1d3, 2.05);
  sun.position.set(-38, 58, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 125;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  const smoothedPosition = new THREE.Vector3();
  const smoothedTarget = new THREE.Vector3();
  const desiredPosition = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const turboFov = { value: camera.fov };
  const modeState = { index: 0, initialized: false };

  function toWorld(root, localVector, destination) {
    destination.copy(localVector);
    return root.localToWorld(destination);
  }

  function updateCamera(root, dt = 1 / 60, turbo = false) {
    if (!root || typeof root.localToWorld !== 'function') return;
    if (typeof root.updateWorldMatrix === 'function') root.updateWorldMatrix(true, false);
    else if (typeof root.updateMatrixWorld === 'function') root.updateMatrixWorld(true);

    const mode = CAMERA_MODES[modeState.index];
    toWorld(root, mode.position, desiredPosition);
    toWorld(root, mode.target, desiredTarget);

    const frameSeconds = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 1 / 60;
    // Exponential damping is stable across different mobile frame rates.
    const follow = 1 - Math.exp(-frameSeconds * 6.2);
    if (!modeState.initialized) {
      smoothedPosition.copy(desiredPosition);
      smoothedTarget.copy(desiredTarget);
      modeState.initialized = true;
    } else {
      smoothedPosition.lerp(desiredPosition, follow);
      smoothedTarget.lerp(desiredTarget, follow);
    }

    const baseFov = mode.fov;
    const targetFov = baseFov + (turbo ? 10 : 0);
    const fovBlend = 1 - Math.exp(-frameSeconds * 4.5);
    turboFov.value += (targetFov - turboFov.value) * fovBlend;
    camera.fov = turboFov.value;
    camera.position.copy(smoothedPosition);
    camera.lookAt(smoothedTarget);
    camera.updateProjectionMatrix();
  }

  function nextCamera() {
    modeState.index = (modeState.index + 1) % CAMERA_MODES.length;
    // Keep motion smooth while still allowing the existing position to blend to the new view.
    return CAMERA_MODES[modeState.index].name;
  }

  function resize() {
    const width = Math.max(1, canvas.clientWidth || window.innerWidth || 1);
    const height = Math.max(1, canvas.clientHeight || window.innerHeight || 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  resize();
  return { scene, renderer, camera, updateCamera, nextCamera, resize };
}
