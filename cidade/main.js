import * as THREE from 'three';
import { createCore } from './engine/core.js';
import { createVehicle } from './engine/vehicles.js';
import { createWorld } from './engine/world.js';

// Convenção preservada do Passo 1: +Z é frente; rotação Y negativa vira à direita.
const canvas = document.querySelector('#game');
const core = createCore(canvas);
const { scene, renderer, camera } = core;
const car = createVehicle(scene);
const isMobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
// A cidade já fornece luz própria. Em celular, desativar shadow-map economiza GPU.
const coreSun = scene.children.find(object => object.isDirectionalLight);
if (isMobile) {
  if (coreSun) coreSun.castShadow = false;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
}
const world = createWorld(scene, {}, { qualityPreset: isMobile ? 'low' : 'medium', seed: 84017 });
const colliders = world.getColliders();
const points = world.getPointsOfInterest();
const collisionRadius = 1.18;

function isBlocked(x, z) {
  for (const box of colliders) {
    if (box.type !== 'building' && box.type !== 'solid') continue;
    const nearestX = THREE.MathUtils.clamp(x, box.minX, box.maxX);
    const nearestZ = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
    const dx = x - nearestX, dz = z - nearestZ;
    if (dx * dx + dz * dz < collisionRadius * collisionRadius) return true;
  }
  return false;
}

const keys = new Set();
const touch = { steer: 0, throttle: false, brake: false, turbo: false };
const joystick = document.querySelector('#joystick');
const knob = document.querySelector('#knob');
const slider = document.querySelector('#sensitivity');
const sensitivityValue = document.querySelector('#sensitivityValue');
const speedDisplay = document.querySelector('#speed');
const locationDisplay = document.querySelector('#location');
let joystickPointer = null;
function moveStick(event) {
  const rect = joystick.getBoundingClientRect();
  const radius = rect.width * 0.32;
  let x = event.clientX - (rect.left + rect.width / 2);
  let y = event.clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(x, y);
  if (distance > radius) { x *= radius / distance; y *= radius / distance; }
  knob.style.transform = `translate(${x}px, ${y}px)`;
  touch.steer = THREE.MathUtils.clamp(x / radius, -1, 1);
}
joystick.addEventListener('pointerdown', event => {
  if (joystickPointer !== null) return;
  event.preventDefault(); joystickPointer = event.pointerId;
  joystick.setPointerCapture(event.pointerId); moveStick(event);
});
joystick.addEventListener('pointermove', event => { if (event.pointerId === joystickPointer) moveStick(event); });
function releaseStick(event) {
  if (event.pointerId !== joystickPointer) return;
  joystickPointer = null; touch.steer = 0; knob.style.transform = '';
}
joystick.addEventListener('pointerup', releaseStick);
joystick.addEventListener('pointercancel', releaseStick);
joystick.addEventListener('lostpointercapture', releaseStick);
for (const button of document.querySelectorAll('[data-key]')) {
  let pointer = null;
  const name = button.dataset.key;
  button.addEventListener('pointerdown', event => {
    if (pointer !== null) return;
    event.preventDefault(); pointer = event.pointerId;
    button.setPointerCapture(pointer); touch[name] = true; button.classList.add('active');
  });
  const release = event => {
    if (pointer !== event.pointerId) return;
    pointer = null; touch[name] = false; button.classList.remove('active');
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}
const cameraButton = document.querySelector('#camera');
function changeCamera() { cameraButton.textContent = `CÂMERA: ${core.nextCamera().toUpperCase()}`; }
cameraButton.addEventListener('click', changeCamera);
document.querySelector('#fullscreen').addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch (_) { /* Tela cheia depende do navegador. */ }
});
slider.addEventListener('input', () => { sensitivityValue.textContent = `${Number(slider.value).toFixed(1)}×`; });
const gameKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyC']);
window.addEventListener('keydown', event => {
  if (!gameKeys.has(event.code)) return;
  event.preventDefault();
  if (event.code === 'KeyC' && !event.repeat) changeCamera();
  keys.add(event.code);
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear(); touch.steer = 0; touch.throttle = false; touch.brake = false; touch.turbo = false;
  joystickPointer = null; knob.style.transform = '';
  document.querySelectorAll('.active').forEach(button => button.classList.remove('active'));
});
window.addEventListener('resize', core.resize);

function updateNearby() {
  let nearest = null, distance = Infinity;
  for (const poi of points) {
    const d = Math.hypot(car.root.position.x - poi.x, car.root.position.z - poi.z);
    if (d <= poi.radius && d < distance) { nearest = poi; distance = d; }
  }
  locationDisplay.textContent = nearest ? `PONTO: ${nearest.label}` : 'Cidade aberta';
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
  last = now;
  const keyboardSteer = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const input = {
    steer: THREE.MathUtils.clamp(keyboardSteer + touch.steer, -1, 1),
    throttle: Number(touch.throttle || keys.has('KeyW') || keys.has('ArrowUp')),
    brake: Number(touch.brake || keys.has('KeyS') || keys.has('ArrowDown')),
    turbo: touch.turbo || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    sensitivity: Number(slider.value),
  };
  car.update(dt, input, isBlocked, (x, z) => world.getGroundInfo(x, z).height);
  world.update(dt, car.root.position, isMobile ? 'low' : 'medium');
  core.updateCamera(car.root, dt, input.turbo && input.throttle > 0);
  speedDisplay.textContent = String(Math.round(Math.abs(car.speed) * 3.6));
  updateNearby();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
