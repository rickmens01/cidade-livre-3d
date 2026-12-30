import * as THREE from 'three';

/**
 * Standalone, lightweight procedural city module. It deliberately does not alter
 * or replace world.js. Buildings occupy block centers, sidewalks stay on block
 * edges and traffic stays on road lanes. The vehicle forward axis is +Z.
 */
export class WorldCityPro {
  constructor(scene, userConfig = {}) {
    if (!scene || typeof scene.add !== 'function' || typeof scene.remove !== 'function') {
      throw new TypeError('WorldCityPro requires a THREE.Scene-like object.');
    }
    const cfg = userConfig && typeof userConfig === 'object' ? userConfig : {};
    const number = (value, fallback, min, max) => Number.isFinite(Number(value))
      ? THREE.MathUtils.clamp(Number(value), min, max) : fallback;
    this.config = {
      blockSize: number(cfg.blockSize, 44, 24, 100),
      streetWidth: number(cfg.streetWidth, 13, 8, 26),
      sidewalkWidth: number(cfg.sidewalkWidth, 3.4, 1.5, 8),
      gridX: Math.round(number(cfg.gridX, 6, 1, 12)),
      gridZ: Math.round(number(cfg.gridZ, 6, 1, 12)),
      maxPeds: Math.round(number(cfg.maxPeds, 140, 0, 350)),
      maxCars: Math.round(number(cfg.maxCars, 42, 0, 100)),
      // Smaller caller steps are honored; this can never exceed 50 ms.
      maxDt: Math.min(.05, number(cfg.maxDt, .05, .001, 10)),
      forwardAxisZ: 1,
      seed: Number.isFinite(Number(cfg.seed)) ? (Number(cfg.seed) >>> 0) : 84017,
    };
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'rick-city-pro-world';
    scene.add(this.root);
    this.colliders = [];
    this.portals = [];
    this.ownedGeometries = new Set();
    this.ownedMaterials = new Set();
    this.ownedTextures = new Set();
    this.ownedLights = new Set();
    this.disposed = false;
    this.elapsed = 0;
    this.randomState = this.config.seed || 1;
    this.pedestrians = [];
    this.cars = [];
    this.instancedMeshes = [];
    this.originalFog = scene.fog;
    this.ownsFog = !scene.fog;
    this.worldFog = scene.fog || new THREE.FogExp2(0xb8d1d9, .0031);
    if (this.ownsFog) scene.fog = this.worldFog;
    this.originalFogColor = this.worldFog?.color?.clone?.() || null;
    this._build();
  }

  _rand() {
    this.randomState = (this.randomState * 1664525 + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }
  _range(a, b) { return a + this._rand() * (b - a); }
  _geometry(g) { this.ownedGeometries.add(g); return g; }
  _material(m) { this.ownedMaterials.add(m); return m; }
  _makeMat(color, opts = {}) {
    return this._material(new THREE.MeshStandardMaterial({ color, roughness: .82, ...opts }));
  }
  _canvasTexture(width, height, paint) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) return null;
      paint(ctx, width, height);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 2;
      this.ownedTextures.add(texture);
      return texture;
    } catch (_) { return null; }
  }
  _facadeTexture(seed, tone) {
    let n = seed >>> 0;
    const rand = () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296);
    return this._canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = tone; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(32,46,53,.34)';
      for (let y = 9; y < h; y += 48) c.fillRect(0, y, w, 3);
      for (let y = 17; y < h - 12; y += 48) for (let x = 12; x < w - 12; x += 38) {
        const lit = rand() > .63;
        c.fillStyle = lit ? (rand() > .5 ? '#f5d998' : '#b9e8ec') : '#314e5b';
        c.fillRect(x, y, 25, 25);
        c.strokeStyle = 'rgba(24,39,48,.72)'; c.lineWidth = 2; c.strokeRect(x, y, 25, 25);
        c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x + 2, y + 2, 4, 19);
      }
      c.fillStyle = 'rgba(18,34,41,.62)'; c.fillRect(0, h - 12, w, 12);
    });
  }
  _signTexture(text, background, accent) {
    return this._canvasTexture(512, 128, (c, w, h) => {
      c.fillStyle = background; c.fillRect(0, 0, w, h);
      c.fillStyle = accent; c.fillRect(7, 7, w - 14, h - 14);
      c.fillStyle = background; c.fillRect(13, 13, w - 26, h - 26);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '900 58px system-ui, sans-serif'; c.shadowColor = accent; c.shadowBlur = 9;
      c.fillStyle = '#fff5db'; c.fillText(text, w / 2, h / 2 + 2, w - 38); c.shadowBlur = 0;
    });
  }
  _box(name, position, size, material, parent = this.root) {
    const mesh = new THREE.Mesh(this._geometry(new THREE.BoxGeometry(1, 1, 1)), material);
    mesh.name = name; mesh.position.set(position.x, position.y, position.z);
    mesh.scale.set(size.x, size.y, size.z); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }
  _instanced(name, geometry, material, records) {
    if (!records.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, records.length);
    mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true;
    const helper = new THREE.Object3D();
    records.forEach((r, i) => {
      helper.position.set(r.x, r.y, r.z); helper.rotation.set(0, r.rot || 0, 0);
      helper.scale.set(r.sx ?? 1, r.sy ?? 1, r.sz ?? 1); helper.updateMatrix();
      mesh.setMatrixAt(i, helper.matrix);
      if (r.color && mesh.setColorAt) mesh.setColorAt(i, r.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.root.add(mesh); this.instancedMeshes.push(mesh); return mesh;
  }
  _addBuilding(x, z, w, h, d, index, label = 'Edifício') {
    const tones = ['#aab8b9', '#c2b39d', '#9caeb0', '#c8c3b1', '#a98d82', '#a6b8a5'];
    const tone = tones[index % tones.length];
    const texture = this._facadeTexture(this.config.seed + index * 101, tone);
    const material = this._makeMat(texture ? 0xffffff : new THREE.Color(tone), { map: texture, roughness: .76, metalness: .02 });
    this._box(`building-${index}`, { x, y: h / 2, z }, { x: w, y: h, z: d }, material);
    this.colliders.push({ type: 'building', label, minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: h, minZ: z - d / 2, maxZ: z + d / 2, x, y: h / 2, z });
  }
  _build() {
    const { blockSize: B, streetWidth: R, sidewalkWidth: S, gridX: NX, gridZ: NZ } = this.config;
    const pitch = B + R + 2 * S;
    const startX = -(NX - 1) * pitch / 2, startZ = -(NZ - 1) * pitch / 2;
    const roadMat = this._makeMat(0x34393c, { roughness: .98 });
    const groundMat = this._makeMat(0x58675e, { roughness: 1 });
    // A continuous base closes the space between the roads and sidewalks.
    this._box('city-ground', { x: 0, y: -.21, z: 0 },
      { x: pitch * NX + R + 100, y: .18, z: pitch * NZ + R + 100 }, groundMat);
    const walkMat = this._makeMat(0xb8b9b2, { roughness: 1 });
    const neonMat = this._makeMat(0x29e0e0, { emissive: 0x058f9b, emissiveIntensity: .8, roughness: .35 });
    const windowMat = this._makeMat(0x79c6d0, { emissive: 0x18515b, emissiveIntensity: .35, metalness: .08, roughness: .3 });
    const streetLightMat = this._makeMat(0xffe8ad, { emissive: 0xd29b3d, emissiveIntensity: .5 });
    const trunkMat = this._makeMat(0x73543b, { roughness: .98 });
    const leafMat = this._makeMat(0x367a58, { roughness: .9, side: THREE.DoubleSide });

    // Grid-boundary streets are continuous; both axes share the same coordinates.
    for (let i = 0; i <= NX; i++) {
      const x = startX - pitch / 2 + i * pitch;
      this._box(`street-z-${i}`, { x, y: -.06, z: 0 }, { x: R, y: .12, z: pitch * NZ + R }, roadMat);
    }
    for (let j = 0; j <= NZ; j++) {
      const z = startZ - pitch / 2 + j * pitch;
      this._box(`street-x-${j}`, { x: 0, y: -.06, z }, { x: pitch * NX + R, y: .12, z: R }, roadMat);
    }
    // Sidewalks remain inside each block and outside the buildable central lot.
    const walkRecords = [], halfWalk = B / 2 + S / 2;
    for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) {
      const cx = startX + ix * pitch, cz = startZ + iz * pitch;
      for (const side of [-1, 1]) {
        walkRecords.push({ x: cx + side * halfWalk, y: .035, z: cz, sx: S, sy: .12, sz: B });
        walkRecords.push({ x: cx, y: .035, z: cz + side * halfWalk, sx: B, sy: .12, sz: S });
      }
    }
    this._instanced('city-sidewalks', this._geometry(new THREE.BoxGeometry(1, 1, 1)), walkMat, walkRecords);

    const buildingColors = [0x9caaa8, 0xb9ad9b, 0x72898b, 0xc3beb1, 0xa6a59b, 0x9d8073];
    let buildingIndex = 0;
    // Exact center cell also works for even grids (including the requested 6x6).
    const shopX = Math.floor(NX / 2), shopZ = Math.floor(NZ / 2);
    for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) {
      const cx = startX + ix * pitch, cz = startZ + iz * pitch;
      if (ix === shopX && iz === shopZ) {
        const w = Math.min(B - 8, 34), d = Math.min(B - 8, 31), h = 16;
        this._addBuilding(cx, cz, w, h, d, buildingIndex++, 'Shopping Leonida');
        const signTexture = this._signTexture('SHOPPING LEONIDA', '#132832', '#22e4df');
        const signMat = this._makeMat(0xffffff, { map: signTexture, emissive: 0x12353c, emissiveIntensity: .65, roughness: .4 });
        const sign = this._box('shopping-leonida-sign', { x: cx, y: 12, z: cz + d / 2 + .1 }, { x: Math.min(25, w - 4), y: 2.5, z: .18 }, signMat);
        sign.userData.label = 'SHOPPING LEONIDA';
        this.portals.push({ id: 'shopping-leonida-portal', type: 'portal', label: 'Entrar no Shopping Leonida', x: cx, y: 0, z: cz + d / 2 + 3.8, radius: 3.2, interiorType: 'mall', action: 'enterInterior' });
        for (const dx of [-10, -5, 5, 10]) this._box('shopping-vitrine', { x: cx + dx, y: 2.5, z: cz + d / 2 + .09 }, { x: 3.2, y: 4.2, z: .14 }, windowMat);
      } else {
        const margin = Math.max(4.5, S + 1.5);
        const maxSize = Math.max(12, B - margin * 2);
        const w = Math.min(maxSize, this._range(B * .48, B * .66));
        const d = Math.min(maxSize, this._range(B * .47, B * .65));
        const x = cx + this._range(-1.7, 1.7), z = cz + this._range(-1.7, 1.7), h = this._range(8, 29);
        this._addBuilding(x, z, w, h, d, buildingIndex++, 'Edifício');
        if (buildingIndex % 3 === 0) {
          const paneWidth = Math.min(7, w * .48);
          this._box('vitrine', { x, y: 1.8, z: z + d / 2 + .08 }, { x: paneWidth, y: 2.7, z: .14 }, windowMat);
          if (buildingIndex % 2 === 0) this._box('neon-façade', { x, y: 3.55, z: z + d / 2 + .15 }, { x: paneWidth * .8, y: .16, z: .12 }, neonMat);
        }
      }
    }

    // Palm rows are instanced and stay in the block corners, away from building footprints.
    const palmGeo = this._geometry(new THREE.CylinderGeometry(.24, .36, 1, 7));
    const crownGeo = this._geometry(new THREE.SphereGeometry(.5, 8, 6));
    const palmTrunks = [], palmCrowns = [];
    for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) {
      if ((ix + iz) % 2 !== 0) continue;
      const cx = startX + ix * pitch, cz = startZ + iz * pitch;
      for (const sx of [-1, 1]) {
        const x = cx + sx * (B / 2 - 3.8), z = cz + (this._rand() > .5 ? 1 : -1) * (B / 2 - 3.8);
        palmTrunks.push({ x, y: 2, z, sx: 1, sy: 4, sz: 1 });
        palmCrowns.push({ x, y: 4.25, z, sx: 2.8, sy: 2.6, sz: 2.8, color: new THREE.Color(0x43875a) });
      }
    }
    this._instanced('city-palms-trunks', palmGeo, trunkMat, palmTrunks);
    this._instanced('city-palms-crowns', crownGeo, leafMat, palmCrowns);

    // Street lamps sit at sidewalk corners, not in the vehicle lanes.
    const poleGeo = this._geometry(new THREE.CylinderGeometry(.09, .14, 1, 6));
    const lampGeo = this._geometry(new THREE.SphereGeometry(.28, 8, 6));
    const poles = [], lamps = [];
    for (let ix = 0; ix <= NX; ix++) for (let iz = 0; iz <= NZ; iz++) {
      const x = startX - pitch / 2 + ix * pitch, z = startZ - pitch / 2 + iz * pitch;
      const off = R / 2 + S * .68;
      for (const [px, pz] of [[x + off, z + off], [x - off, z - off]]) {
        poles.push({ x: px, y: 3, z: pz, sx: 1, sy: 6, sz: 1 });
        lamps.push({ x: px, y: 6.1, z: pz, sx: 1.25, sy: .55, sz: 1.25 });
      }
    }
    this._instanced('streetlight-poles', poleGeo, this._makeMat(0x4c5960, { metalness: .36 }), poles);
    this._instanced('streetlight-lamps', lampGeo, streetLightMat, lamps);
    this._buildTraffic(startX, startZ, pitch);
    this._buildPedestrians(startX, startZ, pitch);

    const hemi = new THREE.HemisphereLight(0xd8edff, 0x66594b, 1.15);
    hemi.name = 'rick-city-pro-hemisphere'; this.root.add(hemi); this.ownedLights.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe8c7, 1.35);
    sun.name = 'rick-city-pro-sun'; sun.position.set(-60, 90, 35); sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512); sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
    sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
    this.root.add(sun); this.root.add(sun.target); this.ownedLights.add(sun); this.ownedLights.add(sun.target);
    this.hemi = hemi; this.sun = sun; this.streetLightMat = streetLightMat; this.neonMat = neonMat;
  }

  _buildTraffic(startX, startZ, pitch) {
    const bodyGeo = this._geometry(new THREE.BoxGeometry(1.85, .8, 4.1));
    const roofGeo = this._geometry(new THREE.BoxGeometry(1.48, .54, 2.25));
    const tireGeo = this._geometry(new THREE.BoxGeometry(.18, .55, .58));
    const colors = [0xb64035, 0x367b92, 0xd6b64b, 0x53645b, 0xe0e4e0, 0x604c81];
    const bodyMat = this._makeMat(0xffffff, { metalness: .12, roughness: .58 });
    const roofMat = this._makeMat(0x6eafb7, { metalness: .1, roughness: .35 });
    const tireMat = this._makeMat(0x202426, { roughness: 1 });
    const bodies = [], roofs = [], tires = [];
    for (let i = 0; i < this.config.maxCars; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z', direction = i % 4 < 2 ? 1 : -1;
      const roadCount = axis === 'x' ? this.config.gridZ + 1 : this.config.gridX + 1;
      const roadIndex = Math.floor(i / 2) % roadCount;
      const coordinate = axis === 'x' ? startZ - pitch / 2 + roadIndex * pitch : startX - pitch / 2 + roadIndex * pitch;
      const lane = direction > 0 ? -2.6 : 2.6;
      const limitX = (this.config.gridX * pitch + this.config.streetWidth) / 2;
      const limitZ = (this.config.gridZ * pitch + this.config.streetWidth) / 2;
      const limit = axis === 'x' ? limitX : limitZ;
      const car = { axis, direction, coordinate, lane, distance: this._range(-limit, limit), limitX, limitZ, speed: this._range(5.2, 8.8), yaw: 0 };
      this._setCarPosition(car);
      const color = new THREE.Color(colors[i % colors.length]);
      bodies.push({ x: car.x, y: .73, z: car.z, rot: car.yaw, color });
      const roofOffset = this._rotateLocal(0, -.05, car.yaw);
      roofs.push({ x: car.x + roofOffset.x, y: 1.38, z: car.z + roofOffset.z, rot: car.yaw });
      for (const sx of [-.82, .82]) for (const sz of [-1.25, 1.25]) {
        const offset = this._rotateLocal(sx, sz, car.yaw);
        tires.push({ x: car.x + offset.x, y: .35, z: car.z + offset.z, rot: car.yaw });
      }
      this.cars.push(car);
    }
    this.carBodyMesh = this._instanced('traffic-car-bodies', bodyGeo, bodyMat, bodies);
    this.carRoofMesh = this._instanced('traffic-car-roofs', roofGeo, roofMat, roofs);
    this.carWheelMesh = this._instanced('traffic-car-wheels', tireGeo, tireMat, tires);
  }
  _rotateLocal(x, z, yaw) {
    return { x: Math.cos(yaw) * x + Math.sin(yaw) * z, z: -Math.sin(yaw) * x + Math.cos(yaw) * z };
  }
  _setCarPosition(car) {
    car.x = car.axis === 'x' ? car.distance : car.coordinate + car.lane;
    car.z = car.axis === 'z' ? car.distance : car.coordinate + car.lane;
    // A +Z-facing body needs +pi/2 to face +X and -pi/2 to face -X.
    car.yaw = car.axis === 'z' ? (car.direction > 0 ? 0 : Math.PI) : (car.direction > 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  _buildPedestrians(startX, startZ, pitch) {
    if (!this.config.maxPeds) return;
    const bodyGeo = this._geometry(new THREE.CylinderGeometry(.22, .29, 1.1, 6));
    const headGeo = this._geometry(new THREE.SphereGeometry(.22, 8, 6));
    const bodyMat = this._makeMat(0xffffff, { roughness: .84 });
    const headMat = this._makeMat(0xd6a37b, { roughness: .9 });
    const records = [], max = this.config.maxPeds;
    for (let i = 0; i < max; i++) {
      const ix = i % this.config.gridX, iz = Math.floor(i / this.config.gridX) % this.config.gridZ;
      const cx = startX + ix * pitch, cz = startZ + iz * pitch;
      const side = i % 4, along = this._range(-this.config.blockSize * .30, this.config.blockSize * .30);
      const inset = this.config.blockSize / 2 + this.config.sidewalkWidth / 2;
      let x = cx, z = cz, rot = 0;
      if (side === 0) { x += inset; z += along; rot = Math.PI; }
      else if (side === 1) { x -= inset; z += along; rot = 0; }
      else if (side === 2) { z += inset; x += along; rot = Math.PI / 2; }
      else { z -= inset; x += along; rot = -Math.PI / 2; }
      this.pedestrians.push({ x, z, baseX: x, baseZ: z, rot, phase: this._rand() * Math.PI * 2, pathAxis: side < 2 ? 'z' : 'x', meshIndex: i });
      records.push({ x, y: .72, z, rot, color: new THREE.Color([0x416a82, 0x7a5748, 0x626f42, 0x805b82, 0x506970][i % 5]) });
    }
    this.pedBodyMesh = this._instanced('pedestrian-bodies', bodyGeo, bodyMat, records);
    this.pedHeadMesh = this._instanced('pedestrian-heads', headGeo, headMat, records.map(r => ({ ...r, y: 1.48, sx: .92, sy: .95, sz: .92 })));
  }

  update(rawDt, playerPos = { x: 0, z: 0 }) {
    if (this.disposed) return;
    const dt = Number.isFinite(rawDt) ? THREE.MathUtils.clamp(rawDt, 0, Math.min(.05, this.config.maxDt)) : 0;
    this.elapsed += dt;
    const pos = playerPos && typeof playerPos === 'object' ? playerPos : {};
    const px = Number.isFinite(Number(pos.x)) ? Number(pos.x) : 0;
    const pz = Number.isFinite(Number(pos.z)) ? Number(pos.z) : 0;
    const phase = this.elapsed / 180 * Math.PI * 2 - Math.PI / 2;
    const daylight = .18 + .82 * (.5 + .5 * Math.sin(phase));
    if (this.sun) {
      this.sun.intensity = .2 + 1.45 * daylight;
      this.sun.position.set(px - 60, 35 + 65 * daylight, pz + 35);
      this.sun.target.position.set(px, 0, pz);
    }
    if (this.hemi) this.hemi.intensity = .38 + 1.12 * daylight;
    if (this.streetLightMat) this.streetLightMat.emissiveIntensity = .16 + (1 - daylight) * 1.4;
    if (this.neonMat) this.neonMat.emissiveIntensity = .22 + (1 - daylight) * 1.55;

    if (this.cars.length && this.carBodyMesh && this.carRoofMesh && this.carWheelMesh) {
      const helper = new THREE.Object3D();
      this.cars.forEach((car, index) => {
        car.distance += car.speed * car.direction * dt;
        const limit = car.axis === 'x' ? car.limitX : car.limitZ;
        if (car.distance > limit) car.distance -= limit * 2;
        if (car.distance < -limit) car.distance += limit * 2;
        this._setCarPosition(car);
        helper.position.set(car.x, .73, car.z); helper.rotation.set(0, car.yaw, 0); helper.scale.set(1, 1, 1);
        helper.updateMatrix(); this.carBodyMesh.setMatrixAt(index, helper.matrix);
        const roofOffset = this._rotateLocal(0, -.05, car.yaw);
        helper.position.set(car.x + roofOffset.x, 1.38, car.z + roofOffset.z);
        helper.rotation.set(0, car.yaw, 0); helper.updateMatrix(); this.carRoofMesh.setMatrixAt(index, helper.matrix);
        let wheelIndex = index * 4;
        for (const sx of [-.82, .82]) for (const sz of [-1.25, 1.25]) {
          const offset = this._rotateLocal(sx, sz, car.yaw);
          helper.position.set(car.x + offset.x, .35, car.z + offset.z);
          helper.rotation.set(0, car.yaw, 0); helper.updateMatrix();
          this.carWheelMesh.setMatrixAt(wheelIndex++, helper.matrix);
        }
      });
      this.carBodyMesh.instanceMatrix.needsUpdate = true;
      this.carRoofMesh.instanceMatrix.needsUpdate = true;
      this.carWheelMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.pedBodyMesh && this.pedHeadMesh) {
      const helper = new THREE.Object3D();
      for (const p of this.pedestrians) {
        const walkPhase = this.elapsed * .28 + p.phase;
        const sway = Math.sin(walkPhase) * Math.min(5, this.config.blockSize * .1);
        const x = p.baseX + (p.pathAxis === 'x' ? sway : 0), z = p.baseZ + (p.pathAxis === 'z' ? sway : 0);
        p.x = x; p.z = z;
        const facing = p.pathAxis === 'x' ? (Math.cos(walkPhase) >= 0 ? Math.PI / 2 : -Math.PI / 2) : (Math.cos(walkPhase) >= 0 ? 0 : Math.PI);
        helper.position.set(x, .72 + Math.abs(Math.sin(this.elapsed * 4 + p.phase)) * .035, z);
        helper.rotation.set(0, facing, 0); helper.scale.set(1, 1, 1); helper.updateMatrix();
        this.pedBodyMesh.setMatrixAt(p.meshIndex, helper.matrix);
        helper.position.set(x, 1.48 + Math.abs(Math.sin(this.elapsed * 4 + p.phase)) * .035, z);
        helper.scale.set(.92, .95, .92); helper.updateMatrix(); this.pedHeadMesh.setMatrixAt(p.meshIndex, helper.matrix);
      }
      this.pedBodyMesh.instanceMatrix.needsUpdate = true; this.pedHeadMesh.instanceMatrix.needsUpdate = true;
    }
  }

  getColliders() { return this.colliders; }
  getPortals() { return this.portals; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.root);
    for (const light of this.ownedLights) {
      light.parent?.remove(light);
      light.dispose?.();
    }
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
    if (this.ownsFog && this.scene.fog === this.worldFog) this.scene.fog = this.originalFog;
    else if (!this.ownsFog && this.originalFogColor && this.scene.fog === this.worldFog && this.worldFog?.color) this.worldFog.color.copy(this.originalFogColor);
    this.ownedLights.clear(); this.ownedGeometries.clear(); this.ownedMaterials.clear(); this.ownedTextures.clear();
    this.instancedMeshes.length = 0; this.pedestrians.length = 0; this.cars.length = 0;
    this.colliders.length = 0; this.portals.length = 0;
  }
}
