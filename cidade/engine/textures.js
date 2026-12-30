import * as THREE from 'three';

const SIZE = 512;

function makeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  return canvas;
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function addNoise(ctx, { count = 11500, alpha = 0.12, seed = 1, colors = ['#ffffff', '#111111'] } = {}) {
  const random = seededRandom(seed);
  for (let i = 0; i < count; i += 1) {
    const color = colors[(random() * colors.length) | 0];
    const size = random() > 0.92 ? 2 : 1;
    ctx.globalAlpha = alpha * (0.35 + random() * 0.65);
    ctx.fillStyle = color;
    ctx.fillRect((random() * SIZE) | 0, (random() * SIZE) | 0, size, size);
  }
  ctx.globalAlpha = 1;
}

function canvasTexture(canvas, repeatX = 1, repeatY = 1) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Fine asphalt grain with restrained, repeating lane/edge paint. */
export function createAsphaltTexture() {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#34383b';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Very low-contrast aggregate flecks keep the road from reading as a flat slab.
  addNoise(ctx, { count: 16500, alpha: 0.19, seed: 711, colors: ['#aeb3b4', '#16191b', '#707679'] });

  // Narrow edge guides and a dashed center divider. The longitudinal direction
  // follows canvas Y so the standard road UV layout can repeat along its length.
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = '#d8d6c9';
  ctx.fillRect(17, 0, 4, SIZE);
  ctx.fillRect(SIZE - 21, 0, 4, SIZE);
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#e6bd47';
  for (let y = 12; y < SIZE; y += 112) {
    ctx.fillRect(SIZE / 2 - 3, y, 6, 54);
  }
  ctx.globalAlpha = 1;
  return canvasTexture(canvas, 1, 1);
}

/** Concrete sidewalk slabs with subtle seams and worn surface variation. */
export function createSidewalkTexture() {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#858b8d';
  ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(ctx, { count: 13000, alpha: 0.13, seed: 292, colors: ['#ffffff', '#343a3c', '#b9bdbd'] });

  ctx.globalAlpha = 0.38;
  ctx.strokeStyle = '#4e5557';
  ctx.lineWidth = 3;
  // Repeating square paving joints, softened so they do not dominate at distance.
  for (let p = 0; p <= SIZE; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, SIZE);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(SIZE, p);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#e5e8e7';
  ctx.lineWidth = 1;
  for (let p = 8; p < SIZE; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, SIZE);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvasTexture(canvas, 2, 2);
}

/** Varied grass green with fine, non-directional foliage flecks. */
export function createGrassTexture() {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#477a3d';
  ctx.fillRect(0, 0, SIZE, SIZE);
  addNoise(ctx, { count: 20500, alpha: 0.18, seed: 1049, colors: ['#a0bd58', '#244f32', '#6f9b45', '#d0c67a'] });

  const random = seededRandom(9812);
  for (let i = 0; i < 950; i += 1) {
    const x = random() * SIZE;
    const y = random() * SIZE;
    const h = 2 + random() * 7;
    ctx.globalAlpha = 0.12 + random() * 0.16;
    ctx.strokeStyle = random() > 0.5 ? '#c4d977' : '#21452d';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (random() - 0.5) * 3, y - h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvasTexture(canvas, 4, 4);
}

/** Soft daytime sky backdrop, usable directly as scene.background. */
export function createSkyGradient() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#4e9ed8');
  gradient.addColorStop(0.46, '#93c9e8');
  gradient.addColorStop(0.78, '#d5e7e8');
  gradient.addColorStop(1, '#f0e8d5');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // A faint atmospheric band gives the horizon a little depth without adding geometry.
  const haze = ctx.createLinearGradient(0, canvas.height * 0.68, 0, canvas.height);
  haze.addColorStop(0, 'rgba(255,255,255,0)');
  haze.addColorStop(1, 'rgba(255,245,220,0.24)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, canvas.height * 0.68, canvas.width, canvas.height * 0.32);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
