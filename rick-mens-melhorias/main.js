import * as THREE from 'three';
import { createCore } from './engine/core.js';
import { createVehicle, getVehicleCatalog } from './engine/vehicles.js';
import { createPlayer } from './engine/player.js';
import { createWorld } from './engine/world.js';
import { createInteractions } from './engine/interactions.js';
import { createAudioSystem } from './engine/audio.js';

// +Z is forward; the existing car, turbo and camera controls remain intact.
const canvas = document.querySelector('#game');
const core = createCore(canvas);
const { scene, renderer, camera } = core;
const car = createVehicle(scene);
const isMobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
const coreSun = scene.children.find(object => object.isDirectionalLight);
if (isMobile) {
  if (coreSun) coreSun.castShadow = false;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
}
const world = createWorld(scene, {}, { qualityPreset: isMobile ? 'low' : 'medium', seed: 84017 });
const player = createPlayer(scene, { vehicle: car });
const interactions = createInteractions(scene);
const audio = createAudioSystem();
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
const touch = { steer: 0, moveZ: 0, throttle: false, brake: false, turbo: false, jump: false };
const joystick = document.querySelector('#joystick');
const knob = document.querySelector('#knob');
const slider = document.querySelector('#sensitivity');
const sensitivityValue = document.querySelector('#sensitivityValue');
const speedDisplay = document.querySelector('#speed');
const locationDisplay = document.querySelector('#location');
const actionButton = document.querySelector('#action');
const notice = document.querySelector('#notice');
const cityStatus = document.querySelector('#city-status');
const garagePanel = document.querySelector('#garage-panel');
const vehicleSelect = document.querySelector('#vehicle-select');
const vehicleColor = document.querySelector('#vehicle-color');
const garageStatus = document.querySelector('#garage-status');
let joystickPointer = null;
let noticeTimer = 0;
let actionKind = null;
let nearbyGarage = null;

function showNotice(message, duration = 2400) {
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), duration);
}
function moveStick(event) {
  const rect = joystick.getBoundingClientRect();
  const radius = Math.max(1, rect.width * 0.32);
  let x = event.clientX - (rect.left + rect.width / 2);
  let y = event.clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(x, y);
  if (distance > radius) { x *= radius / distance; y *= radius / distance; }
  knob.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
  touch.steer = THREE.MathUtils.clamp(x / radius, -1, 1);
  touch.moveZ = THREE.MathUtils.clamp(-y / radius, -1, 1);
}
joystick.addEventListener('pointerdown', event => {
  if (joystickPointer !== null) return;
  event.preventDefault(); joystickPointer = event.pointerId;
  joystick.setPointerCapture(event.pointerId); moveStick(event);
});
joystick.addEventListener('pointermove', event => { if (event.pointerId === joystickPointer) moveStick(event); });
function releaseStick(event) {
  if (event.pointerId !== joystickPointer) return;
  joystickPointer = null; touch.steer = 0; touch.moveZ = 0;
  knob.style.transform = 'translate(-50%, -50%)';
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
const soundButton = document.querySelector('#sound');
soundButton.addEventListener('click', () => {
  const nextEnabled = !audio.enabled;
  if (!audio.setEnabled(nextEnabled)) {
    soundButton.textContent = 'SOM: INDISP.';
    soundButton.setAttribute('aria-label', 'Áudio indisponível neste navegador');
    showNotice('Áudio não está disponível neste navegador.');
    return;
  }
  soundButton.textContent = `SOM: ${audio.enabled ? 'LIGADO' : 'DESLIGADO'}`;
  soundButton.setAttribute('aria-pressed', String(audio.enabled));
});
function changeCamera() { cameraButton.textContent = `CÂMERA: ${core.nextCamera().toUpperCase()}`; }
cameraButton.addEventListener('click', changeCamera);
document.querySelector('#fullscreen').addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch (_) { showNotice('Tela cheia não está disponível neste navegador.'); }
});
slider.addEventListener('input', () => { sensitivityValue.textContent = `${Number(slider.value).toFixed(1)}×`; });

const catalog = getVehicleCatalog();
for (const item of catalog) {
  const option = document.createElement('option');
  option.value = item.id;
  option.textContent = item.label;
  vehicleSelect.append(option);
}
vehicleSelect.value = car.variant?.id || 'saloon-road-none-ocean';
vehicleColor.value = '#2366a8';
vehicleSelect.addEventListener('change', () => {
  if (!car.setVariant(vehicleSelect.value)) {
    garageStatus.textContent = 'Não foi possível aplicar esta configuração.';
    return;
  }
  const selected = catalog.find(item => item.id === vehicleSelect.value);
  if (selected) {
    vehicleColor.value = `#${Number(selected.color).toString(16).padStart(6, '0')}`;
    car.setColor(selected.color);
  }
  garageStatus.textContent = `Aplicado: ${selected?.label || vehicleSelect.value}`;
});
vehicleColor.addEventListener('input', () => {
  car.setColor(vehicleColor.value);
  garageStatus.textContent = 'Cor aplicada ao veículo.';
});

function activePosition() {
  const state = player.getState();
  return state.inVehicle ? car.root.position : player.root.position;
}
function nearestPoint(type, position, maxDistance = Infinity) {
  let best = null, distance = maxDistance;
  for (const poi of points) {
    if (type && poi.type !== type) continue;
    const d = Math.hypot(position.x - poi.x, position.z - poi.z);
    if (d <= distance) { best = poi; distance = d; }
  }
  return best ? { poi: best, distance } : null;
}
function currentAction() {
  const state = player.getState();
  if (state.inVehicle) return { kind: 'exit-car', label: 'SAIR DO CARRO' };
  const activeInterior = world.getActiveInterior();
  if (activeInterior) return { kind: 'exit-interior', label: 'SAIR DO INTERIOR' };
  const position = player.root.position;
  const cityAction = interactions.getPrompt(position, false, false);
  if (cityAction) return cityAction;
  const portal = nearestPoint('portal', position, 7);
  if (portal) return { kind: 'enter-interior', label: 'ENTRAR: ' + portal.poi.label, poi: portal.poi };
  const dx = car.root.position.x - position.x, dz = car.root.position.z - position.z;
  if (Math.hypot(dx, dz) <= 4.2) return { kind: 'enter-car', label: 'ENTRAR NO CARRO' };
  return null;
}
function triggerAction() {
  const action = currentAction();
  if (!action) { showNotice('Chegue mais perto do carro ou de um portal.'); return false; }
  if (action.kind === 'mission-start' || action.kind === 'mission-finish' || action.kind === 'incident') {
    const result = interactions.interact(action.kind, activePosition());
    showNotice(result.message);
    if (result.ok) audio.playInteraction();
    return result.ok;
  }
  if (action.kind === 'exit-car') {
    if (Math.abs(car.speed) > 2.2) { showNotice('Pare o carro para sair com segurança.'); return false; }
    const ok = player.exitVehicle(car, world);
    showNotice(ok ? 'Você saiu do carro. Use o joystick para caminhar.' : 'Não há espaço seguro para sair aqui.');
    if (ok) audio.playInteraction();
    return ok;
  }
  if (action.kind === 'enter-car') {
    const ok = player.enterVehicle(car);
    showNotice(ok ? 'Você entrou no carro.' : 'O carro precisa estar parado e mais perto.');
    if (ok) audio.playInteraction();
    return ok;
  }
  if (action.kind === 'enter-interior') {
    const destination = world.enterInterior(action.poi.interiorType, player.root.position);
    if (!destination) { showNotice('Chegue mais perto da entrada e tente novamente.'); return false; }
    player.root.position.set(destination.x, destination.y, destination.z);
    showNotice(`Você entrou: ${action.poi.label.replace('Entrar no ', '')}.`);
    audio.playInteraction();
    return true;
  }
  const destination = world.exitInterior(player.root.position);
  if (!destination) { showNotice('Não foi possível sair do interior agora.'); return false; }
  player.root.position.set(destination.x, destination.y, destination.z);
  showNotice('Você voltou para a rua.');
  audio.playInteraction();
  return true;
}
actionButton.addEventListener('click', triggerAction);

const gameKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyE', 'Space']);
window.addEventListener('keydown', event => {
  if (!gameKeys.has(event.code)) return;
  event.preventDefault();
  if (event.code === 'KeyC' && !event.repeat) changeCamera();
  if (event.code === 'KeyE' && !event.repeat) triggerAction();
  keys.add(event.code);
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear();
  for (const name of Object.keys(touch)) touch[name] = name === 'steer' || name === 'moveZ' ? 0 : false;
  joystickPointer = null; knob.style.transform = 'translate(-50%, -50%)';
  document.querySelectorAll('.active').forEach(button => button.classList.remove('active'));
});
window.addEventListener('resize', core.resize);

function updateHud() {
  const state = player.getState();
  const position = activePosition();
  const action = currentAction();
  actionKind = action?.kind || null;
  actionButton.hidden = !action;
  if (action) actionButton.textContent = action.label;
  const garage = !state.inVehicle && !world.getActiveInterior() ? nearestPoint('garage', player.root.position) : null;
  nearbyGarage = garage && garage.distance <= garage.poi.radius ? garage.poi : null;
  garagePanel.hidden = !nearbyGarage;
  if (nearbyGarage && !garageStatus.textContent) garageStatus.textContent = 'Escolha uma das 360 configurações.';
  if (world.getActiveInterior()) locationDisplay.textContent = `INTERIOR: ${world.getActiveInterior() === 'bank' ? 'BANCO CENTRAL' : 'CASA SEGURA'}`;
  else {
    const nearest = nearestPoint(null, position);
    locationDisplay.textContent = nearest && nearest.distance <= nearest.poi.radius ? `PONTO: ${nearest.poi.label}` : (state.inVehicle ? 'DIRIGINDO' : 'A PÉ · CIDADE ABERTA');
  }
  const city = interactions.getState();
  cityStatus.textContent = `${city.missionText} · Procurado: ${'★'.repeat(city.wanted)}${'☆'.repeat(3 - city.wanted)}`;
  document.body.classList.toggle('on-foot', !state.inVehicle);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
  last = now;
  const keyboardSteer = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const keyboardForward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const input = {
    steer: THREE.MathUtils.clamp(keyboardSteer + touch.steer, -1, 1),
    throttle: Number(touch.throttle || keys.has('KeyW') || keys.has('ArrowUp')),
    brake: Number(touch.brake || keys.has('KeyS') || keys.has('ArrowDown')),
    turbo: touch.turbo || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    sensitivity: Number(slider.value),
  };
  const state = player.getState();
  if (state.inVehicle) {
    // Delegated to the existing vehicle update through player.update.
    player.update(dt, input, world);
  } else {
    const moveX = THREE.MathUtils.clamp(keyboardSteer + touch.steer, -1, 1);
    const moveZ = THREE.MathUtils.clamp(keyboardForward + touch.moveZ + Number(touch.throttle), -1, 1);
    player.update(dt, {
      moveX, moveZ,
      sprint: touch.throttle || keys.has('ShiftLeft') || keys.has('ShiftRight'),
      jump: touch.jump || keys.has('Space'),
    }, world);
  }
  const followRoot = player.getState().inVehicle ? car.root : player.root;
  world.update(dt, followRoot.position, isMobile ? 'low' : 'medium');
  interactions.update(dt, followRoot.position, player.getState().inVehicle, !!world.getActiveInterior());
  const audioPlayerState = player.getState();
  audio.update(dt, {
    inVehicle: audioPlayerState.inVehicle,
    vehicleSpeed: car.speed,
    throttle: input.throttle,
    walkX: audioPlayerState.velocity.x,
    walkZ: audioPlayerState.velocity.z,
    running: touch.throttle || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    swimming: audioPlayerState.swimming,
    wanted: interactions.getState().wanted,
  });
  core.updateCamera(followRoot, dt, player.getState().inVehicle && input.turbo && input.throttle > 0);
  speedDisplay.textContent = String(Math.round(Math.abs(car.speed) * 3.6));
  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Small public hooks for later modular integrations and deterministic browser tests.
window.rickMensGame = Object.freeze({
  player, car, world, core,
  getVehicleCatalog,
  interact: triggerAction,
  getState: () => ({ player: player.getState(), activeInterior: world.getActiveInterior(), garageVisible: !garagePanel.hidden, city: interactions.getState() }),
});
requestAnimationFrame(frame);
